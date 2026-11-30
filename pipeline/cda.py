"""Carteiras mensais (CDA da CVM): extrai e normaliza as posições dos fundos da XP Asset.

Cada linha vira um ativo com chave estável entre meses:
  título público  -> ISIN
  cota de fundo   -> CNPJ do fundo investido
  ação/derivativo -> código de negociação
  título bancário -> CNPJ do emissor + tipo + vencimento
  crédito privado -> CNPJ do emissor + tipo + vencimento
  exterior        -> código na bolsa ou descrição
  outros          -> descrição
"""
import glob
import re
import zipfile
from concurrent.futures import ProcessPoolExecutor

import pandas as pd


def _d(s):
    return s.fillna("").astype(str).str.replace(r"\D", "", regex=True)


def _num(s):
    return pd.to_numeric(s, errors="coerce")


CAT_APLIC = {
    "Títulos Públicos": "Títulos públicos",
    "Operações Compromissadas": "Compromissadas",
    "Cotas de Fundos": "Cotas de fundos",
    "Ações": "Ações",
    "Brazilian Depository Receipt": "BDRs",
    "Debêntures": "Crédito privado",
    "Depósitos a prazo e outros títulos de IF": "Títulos bancários",
    "Títulos de Crédito Privado": "Crédito privado",
    "Investimento no Exterior": "Exterior",
    "Disponibilidades": "Caixa e outros",
    "Valores a receber": "Caixa e outros",
    "Valores a pagar": "Caixa e outros",
    "Mercado Futuro - Posições compradas": "Derivativos",
    "Mercado Futuro - Posições vendidas": "Derivativos",
    "Opções - Posições lançadas": "Derivativos",
    "Opções - Posições titulares": "Derivativos",
    "DIFERENCIAL DE SWAP A PAGAR": "Derivativos",
    "DIFERENCIAL DE SWAP A RECEBER": "Derivativos",
    "Ações e outros TVM cedidos em empréstimo": "Ações",
    "Obrigações por ações e outros TVM recebidos em empréstimo": "Derivativos",
    "Outras operações passivas e exigibilidades": "Caixa e outros",
    "Outras aplicações": "Caixa e outros",
}


# formato anterior à Resolução 175 (até 2023): mesmos campos com outro nome
RENOMEAR = {"CNPJ_FUNDO": "CNPJ_FUNDO_CLASSE", "TP_FUNDO": "TP_FUNDO_CLASSE", "CNPJ_FUNDO_COTA": "CNPJ_FUNDO_CLASSE_COTA",
            "NM_FUNDO_COTA": "NM_FUNDO_CLASSE_SUBCLASSE_COTA"}


def _cat(tp_aplic, tp_ativo, blk):
    c = CAT_APLIC.get(tp_aplic)
    if c:
        if c == "Crédito privado" and isinstance(tp_ativo, str) and re.search(r"CRI|CRA|Certificado", tp_ativo, re.I):
            return "Crédito estruturado"
        return c
    return {1: "Títulos públicos", 2: "Cotas de fundos", 3: "Derivativos", 4: "Ações", 5: "Títulos bancários",
            6: "Crédito privado", 7: "Exterior", 8: "Caixa e outros"}.get(blk, "Caixa e outros")


def _ler_mes(args):
    path, alvos = args
    z = zipfile.ZipFile(path)
    out = []
    for name in z.namelist():
        m = re.search(r"BLC_(\d)|CONFID|_PL_|cda_fie", name)
        if not m:
            continue
        if "cda_fie" in name:
            continue
        # arquivos anuais (HIST, até 2022) são grandes: lê em blocos e filtra pelos CNPJs da XP
        partes = []
        for ch in pd.read_csv(z.open(name), sep=";", encoding="latin1", dtype=str, on_bad_lines="skip", engine="c",
                              low_memory=False, quoting=3, chunksize=400_000):
            ch = ch.rename(columns=RENOMEAR)
            ch["cnpj"] = _d(ch.CNPJ_FUNDO_CLASSE)
            ch = ch[ch.cnpj.isin(alvos)]
            if len(ch):
                partes.append(ch)
        if not partes:
            continue
        df = pd.concat(partes, ignore_index=True)
        if df.empty:
            continue
        if "_PL_" in name:
            out.append(pd.DataFrame({"cnpj": df.cnpj, "dt": df.DT_COMPTC, "blk": 0, "key": "__PL__", "nome": "PL",
                                     "vl": _num(df.VL_PATRIM_LIQ), "qt": None, "tp_aplic": "PL", "tp_ativo": None,
                                     "cota": None, "venc": None, "emissor": None, "ligado": None}))
            continue
        if "CONFID" in name:
            out.append(pd.DataFrame({"cnpj": df.cnpj, "dt": df.DT_COMPTC, "blk": 9, "key": "CONFID:" + df.TP_APLIC.fillna(""),
                                     "nome": "Posições confidenciais (" + df.TP_APLIC.fillna("") + ")", "vl": _num(df.VL_MERC_POS_FINAL),
                                     "qt": None, "tp_aplic": df.TP_APLIC, "tp_ativo": "Confidencial", "cota": None, "venc": None,
                                     "emissor": None, "ligado": None}))
            continue
        blk = int(m.group(1))
        g = lambda c: df[c] if c in df.columns else pd.Series(None, index=df.index, dtype=object)
        venc = g("DT_VENC")
        if blk == 1:
            key = "TP:" + g("CD_ISIN").fillna(g("CD_SELIC").fillna("") + venc.fillna(""))
            nome = g("TP_TITPUB").fillna(g("TP_ATIVO")).fillna("Título público") + " " + venc.fillna("").str[:7]
            key = key.where(~g("TP_APLIC").eq("Operações Compromissadas"), "COMPROM")
            nome = nome.where(~g("TP_APLIC").eq("Operações Compromissadas"), "Operações compromissadas")
            emissor = pd.Series("Tesouro Nacional", index=df.index)
        elif blk == 2:
            key = "FD:" + _d(g("CNPJ_FUNDO_CLASSE_COTA"))
            nome = g("NM_FUNDO_CLASSE_SUBCLASSE_COTA").fillna("Cota de fundo")
            emissor = nome
        elif blk == 3:
            key = "SW:" + g("DS_SWAP").fillna("swap")
            nome = "Swap " + g("DS_SWAP").fillna("")
            emissor = pd.Series(None, index=df.index, dtype=object)
        elif blk == 4:
            key = "BV:" + g("CD_ATIVO").fillna(g("CD_ISIN")).fillna("")
            nome = g("CD_ATIVO").fillna("") + " · " + g("DS_ATIVO").fillna("").str.replace(r"\s+", " ", regex=True).str.strip()
            emissor = g("DS_ATIVO")
        elif blk == 5:
            key = "IF:" + _d(g("CNPJ_EMISSOR")) + ":" + g("TP_ATIVO").fillna("") + ":" + venc.fillna("")
            nome = g("TP_ATIVO").fillna("") + " " + g("EMISSOR").fillna("") + " " + venc.fillna("").str[:7]
            emissor = g("EMISSOR")
        elif blk == 6:
            key = "CP:" + _d(g("CPF_CNPJ_EMISSOR")) + ":" + g("TP_ATIVO").fillna("") + ":" + venc.fillna("")
            nome = g("TP_ATIVO").fillna("") + " " + g("EMISSOR").fillna("") + " " + venc.fillna("").str[:7]
            emissor = g("EMISSOR")
        elif blk == 7:
            cod = g("CD_ATIVO_BV_MERC").fillna(g("DS_ATIVO_EXTERIOR"))
            key = "EX:" + cod.fillna(g("EMISSOR")).fillna("")
            nome = g("EMISSOR").fillna(g("DS_ATIVO_EXTERIOR")).fillna("Ativo no exterior")
            emissor = g("EMISSOR")
        else:
            key = "OT:" + g("TP_APLIC").fillna("") + ":" + g("DS_ATIVO").fillna("")
            nome = g("DS_ATIVO").fillna(g("TP_APLIC"))
            emissor = g("EMISSOR")
        out.append(pd.DataFrame({"cnpj": df.cnpj, "dt": df.DT_COMPTC, "blk": blk, "key": key, "nome": nome,
                                 "vl": _num(g("VL_MERC_POS_FINAL")), "qt": _num(g("QT_POS_FINAL")),
                                 "tp_aplic": g("TP_APLIC"), "tp_ativo": g("TP_ATIVO"),
                                 "cota": _d(g("CNPJ_FUNDO_CLASSE_COTA")) if blk == 2 else None,
                                 "venc": venc, "emissor": emissor, "ligado": g("EMISSOR_LIGADO")}))
    if not out:
        return pd.DataFrame()
    r = pd.concat(out, ignore_index=True)
    return r


def extrair(dir_cda, alvos, saida, workers=4):
    files = sorted(glob.glob(f"{dir_cda}/cda_fi_*.zip")) + sorted(glob.glob(f"{dir_cda}_hist/cda_fi_*.zip"))
    # anuais primeiro (são os mais lentos), para equilibrar os processos
    files.sort(key=lambda f: (len(f.split("_")[-1]) > 8, f))
    with ProcessPoolExecutor(workers) as ex:
        parts = list(ex.map(_ler_mes, [(f, set(alvos)) for f in files]))
    parts = [p for p in parts if len(p)]
    df = pd.concat([p for p in parts if len(p)], ignore_index=True)
    df["dt"] = pd.to_datetime(df.dt).dt.to_period("M").dt.to_timestamp("M")
    df["cat"] = [_cat(a, t, b) for a, t, b in zip(df.tp_aplic, df.tp_ativo, df.blk)]
    for c in ["nome", "tp_aplic", "tp_ativo", "cota", "venc", "emissor", "ligado"]:
        df[c] = df[c].astype("string")
    df.to_parquet(saida)
    return df
