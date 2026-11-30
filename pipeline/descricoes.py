"""Descrição de cada produto, a partir de fontes públicas da CVM e da B3, sem APIs novas.

Fontes, por ordem de preferência:
  lâmina (CVM, FI/DOC/LAMINA): objetivo, política de investimento, público, classe de risco 1 a 5,
      aplicação mínima, prazos de resgate, limites de exterior, crédito privado e alavancagem.
      Depois da Resolução CVM 175 (out/2024) quase nenhuma classe da XP entrega lâmina em dados
      abertos, por isso usamos a última lâmina de cada fundo, mesmo que antiga (a data aparece).
  extrato (CVM, FI/DOC/EXTRATO): classe ANBIMA, público, gestão ativa/passiva, aplicação mínima, prazos.
  cadastro de classes (CVM, registro_classe.csv): classificação ANBIMA, indicador de desempenho,
      tributação, público, ESG, 100% exterior.
  informe mensal do FII (CVM): mandato, segmento, tipo de gestão, público.
  ETFs: nome do índice no nome do fundo (B3).
Para todos, um resumo gerado a partir da última carteira declarada à CVM (CDA), marcado como gerado.

Uso: python descricoes.py --raw RAW --web WEB   (lâminas em RAW/lam/lamina_fi_AAAAMM.zip, baixadas por baixar.py)
"""
import argparse
import glob
import json
import re
import zipfile
from pathlib import Path

import pandas as pd

BOILER = re.compile(r"não conta com qualquer tipo de cobertura|conforme limites estabelecidos no regulamento", re.I)


def _num(x):
    try:
        v = float(str(x).replace(",", "."))
        return v if v == v else None
    except Exception:
        return None


def _txt(x, n=900):
    if x is None or (isinstance(x, float) and x != x):
        return None
    s = re.sub(r"\s+", " ", str(x)).strip()
    s = re.sub(r"^(?:\(?[0-9IVX]+(?:\.[0-9]+)*[.)-]\s*)+", "", s).strip()
    if not s or s.lower() in ("nan", "não há", "nao ha", "n/a", "-"):
        return None
    s = s[0].upper() + s[1:]
    return s if len(s) <= n else s[:n].rsplit(" ", 1)[0] + "…"


def _cnpj(s):
    return s.astype(str).str.replace(r"\D", "", regex=True)


def laminas(raw, ids):
    dfs, vistos = [], set()
    arqs = sorted(glob.glob(str(raw / "lamina" / "lamina_fi_2?????.csv")) + glob.glob(str(raw / "lam" / "lamina_fi_2?????.zip")) + glob.glob(str(raw / "lamina" / "lamina_fi_2?????.zip")))
    for f in arqs:
        ym = Path(f).stem[-6:]
        if ym in vistos:
            continue
        vistos.add(ym)
        if f.endswith(".zip"):
            with zipfile.ZipFile(f) as zf:
                n = [x for x in zf.namelist() if x == f"lamina_fi_{ym}.csv"]
                if not n:
                    continue
                d = pd.read_csv(zf.open(n[0]), sep=";", encoding="latin1", dtype=str, on_bad_lines="skip", engine="python")
        else:
            d = pd.read_csv(f, sep=";", encoding="latin1", dtype=str, on_bad_lines="skip", engine="python")
        d = d.rename(columns={"CNPJ_FUNDO": "CNPJ_FUNDO_CLASSE"})
        d["id"] = _cnpj(d.CNPJ_FUNDO_CLASSE)
        dfs.append(d[d.id.isin(ids)])
    if not dfs:
        return {}
    d = pd.concat(dfs).sort_values("DT_COMPTC").drop_duplicates("id", keep="last")
    out = {}
    for _, r in d.iterrows():
        pol = _txt(r.get("POLIT_INVEST"))
        if pol and BOILER.search(pol):
            pol = None
        out[r.id] = {
            "data": str(r.DT_COMPTC)[:10],
            "objetivo": _txt(r.get("OBJETIVO")),
            "politica": pol,
            "publico": _txt(r.get("PUBLICO_ALVO"), 300),
            "restricoes": _txt(r.get("RESTR_INVEST"), 300),
            "risco": _num(r.get("CLASSE_RISCO_ADMIN")),
            "aplic_min": _num(r.get("INVEST_INICIAL_MIN")),
            "conv_resg": _num(r.get("QT_DIA_CONVERSAO_COTA_RESGATE")),
            "pag_resg": _num(r.get("QT_DIA_PAGTO_RESGATE")),
            "conv_apl": _num(r.get("QT_DIA_CONVERSAO_COTA_COMPRA")),
            "carencia": _num(r.get("QT_DIA_CAREN")),
            "tipo_dia": _txt(r.get("TP_DIA_PAGTO_RESGATE"), 20),
            "resg_min": _num(r.get("RESGATE_MIN")),
            "lim_ext": _num(r.get("PR_PL_ATIVO_EXTERIOR")),
            "lim_cp": _num(r.get("PR_PL_ATIVO_CRED_PRIV")),
            "lim_alav": _num(r.get("PR_PL_ALAVANC")),
            "risco_perda": str(r.get("RISCO_PERDA")) == "S",
        }
    return out


def extratos(raw, ids):
    dfs = []
    for f in sorted(glob.glob(str(raw / "extrato_fi_20*.csv"))):
        d = pd.read_csv(f, sep=";", encoding="latin1", dtype=str, on_bad_lines="skip")
        d = d.rename(columns={"CNPJ_FUNDO": "CNPJ_FUNDO_CLASSE"})
        d["id"] = _cnpj(d.CNPJ_FUNDO_CLASSE)
        dfs.append(d[d.id.isin(ids)])
    d = pd.concat(dfs).sort_values("DT_COMPTC").drop_duplicates("id", keep="last")
    out = {}
    for _, r in d.iterrows():
        out[r.id] = {
            "data": str(r.DT_COMPTC)[:10],
            "anbima": _txt(r.get("CLASSE_ANBIMA"), 120),
            "publico": _txt(r.get("PUBLICO_ALVO"), 80),
            "gestao": _txt(r.get("POLIT_INVEST"), 60),
            "aplic_min": _num(r.get("APLIC_MIN")),
            "conv_resg": _num(r.get("QT_DIA_CONVERSAO_COTA")),
            "pag_resg": _num(r.get("QT_DIA_PAGTO_RESGATE")),
            "derivativos": _txt(r.get("FINALIDADE_OPER_DERIV"), 120),
            "tipo_dia": _txt(r.get("TP_DIA_PAGTO_RESGATE"), 20),
            "saida": _num(r.get("TAXA_SAIDA_PR")) if str(r.get("EXISTE_TAXA_SAIDA")) == "S" else None,
        }
    return out


def prazo(f, L, E):
    """Prazo de resgate: cotização (conversão) e pagamento, em dias, da fonte mais recente."""
    if f.get("tipo") in ("FIIM", "FII") or f.get("cat") in ("ETFs", "FIIs"):
        return {"bolsa": True, "conv": 0, "pag": 2, "tipo": "úteis", "fonte": "negociação em bolsa (D+2)"}
    cands = []
    for nome, x in (("lâmina", L), ("extrato", E)):
        if x and (x.get("pag_resg") is not None or x.get("conv_resg") is not None):
            cands.append((x.get("data") or "", nome, x))
    if not cands:
        return None
    data, nome, x = max(cands, key=lambda c: c[0])
    conv, pag = x.get("conv_resg"), x.get("pag_resg")
    tipo = (x.get("tipo_dia") or (L or {}).get("tipo_dia") or "").lower()
    out = {"conv": conv, "pag": max(v for v in (conv, pag) if v is not None),
           "tipo": "úteis" if "úte" in tipo or "ute" in tipo else "corridos" if "corr" in tipo else None,
           "fonte": nome + " de " + data[5:7] + "/" + data[:4]}
    car = (L or {}).get("carencia")
    if car:
        out["carencia"] = car
    if (L or {}).get("conv_apl") is not None:
        out["conv_apl"] = L["conv_apl"]
    if (E or {}).get("saida"):
        out["saida"] = E["saida"]
    return out


def cadastro(raw, ids):
    d = pd.read_csv(raw / "registro_classe.csv", sep=";", encoding="latin1", dtype=str, on_bad_lines="skip")
    d["id"] = _cnpj(d.CNPJ_Classe)
    d = d[d.id.isin(ids)].drop_duplicates("id", keep="last")
    out = {}
    for _, r in d.iterrows():
        out[r.id] = {
            "anbima": _txt(r.get("Classificacao_Anbima"), 120),
            "classe": _txt(r.get("Classificacao"), 60),
            "indicador": _txt(r.get("Indicador_Desempenho"), 60),
            "tributacao": _txt(r.get("Tributacao_Longo_Prazo"), 20),
            "publico": _txt(r.get("Publico_Alvo"), 60),
            "esg": _txt(r.get("Classe_ESG"), 10),
            "ext100": _txt(r.get("Permitido_Aplicacao_CemPorCento_Exterior"), 10),
        }
    return out


def fiis(raw, ids):
    dfs = []
    for z in sorted(glob.glob(str(raw / "fii" / "inf_mensal_fii_20*.zip")))[-2:]:
        with zipfile.ZipFile(z) as zf:
            n = [x for x in zf.namelist() if "geral" in x][0]
            d = pd.read_csv(zf.open(n), sep=";", encoding="latin1", dtype=str, on_bad_lines="skip")
        d["id"] = _cnpj(d.CNPJ_Fundo_Classe)
        dfs.append(d[d.id.isin(ids)])
    d = pd.concat(dfs).sort_values("Data_Referencia").drop_duplicates("id", keep="last")
    return {r.id: {"data": str(r.Data_Referencia)[:10], "mandato": _txt(r.get("Mandato"), 80),
                   "segmento": _txt(r.get("Segmento_Atuacao"), 80), "gestao": _txt(r.get("Tipo_Gestao"), 40),
                   "publico": _txt(r.get("Publico_Alvo"), 60)} for _, r in d.iterrows()}


def resumo_carteira(j):
    """frase gerada da última carteira com pelo menos metade identificada."""
    c = j.get("cart")
    if not c or not c.get("cat_w"):
        return None
    meses = c["meses"]
    for k in range(len(meses) - 1, -1, -1):
        w = {cat: v[k] for cat, v in c["cat_w"].items() if v[k]}
        tot = sum(v for cat, v in w.items() if cat not in ("Confidencial",))
        if tot >= 0.5:
            break
    else:
        return None
    top = sorted(((v, cat) for cat, v in w.items() if cat != "Confidencial" and v >= 0.05), reverse=True)[:4]
    partes = [f"{cat.lower()} ({v * 100:.0f}%)" for v, cat in top]
    frase = "Na carteira de " + meses[k][5:] + "/" + meses[k][2:4] + ": " + ", ".join(partes)
    # maior posição, se for um fundo ou um ativo dominante
    best = None
    for a in c.get("ativos", []):
        v = a["w"][k] if k < len(a["w"]) else 0
        if v and "CONFIDENC" not in a["nome"].upper() and (best is None or v > best[0]):
            best = (v, a["nome"])
    if best and best[0] >= 0.3:
        frase += f". Maior posição: {best[1].title()[:70]} ({best[0] * 100:.0f}%)"
    return frase + "."


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--web", required=True)
    a = ap.parse_args()
    raw, web = Path(a.raw), Path(a.web)
    idx = json.load(open(web / "index.json"))
    ids = {f["id"] for f in idx["fundos"]}
    L, E, C, F = laminas(raw, ids), extratos(raw, ids), cadastro(raw, ids), fiis(raw, ids)
    out = {}
    for f in idx["fundos"]:
        i = f["id"]
        d = {}
        if i in L:
            d["lamina"] = {k: v for k, v in L[i].items() if v is not None}
        if i in E:
            d["extrato"] = {k: v for k, v in E[i].items() if v is not None}
        if i in C:
            d["cadastro"] = {k: v for k, v in C[i].items() if v is not None}
        if i in F:
            d["fii"] = {k: v for k, v in F[i].items() if v is not None}
        d["prazo"] = prazo(f, L.get(i), E.get(i))
        if d["prazo"] is None:
            del d["prazo"]
        try:
            j = json.load(open(web / "funds" / f"{i}.json"))
            r = resumo_carteira(j)
            if r:
                d["carteira"] = r
        except FileNotFoundError:
            pass
        # frase curta para a lista
        curta = None
        if i in L and L[i].get("objetivo"):
            curta = L[i]["objetivo"]
        elif f["tipo"] == "ETF" or (f.get("cat") == "ETFs"):
            m = re.search(r"(?:ETF|FUNDO DE ÍNDICE)\s+(.*?)(?:\s+-|\s+CLASSE|\s+FUNDO|$)", f["nome"], re.I)
            curta = "ETF que replica o índice " + (m.group(1).title() if m else f.get("bench_nome") or "")
        elif i in F:
            x = F[i]
            curta = "FII " + " · ".join(v for v in (x.get("mandato"), x.get("segmento"), x.get("gestao") and "gestão " + x["gestao"].lower()) if v)
        if not curta:
            base = (C.get(i) or {}).get("anbima") or (E.get(i) or {}).get("anbima") or f.get("sub") or f.get("cat")
            curta = base + (f", referência {f['bench_nome']}" if f.get("bench_nome") else "") + "."
            if d.get("carteira"):
                curta += " " + d["carteira"]
            d["curta_gerada"] = True
            d["curta"] = curta
            curta = None
        if curta:
            s = re.split(r"(?<=[.;])\s", curta)[0]
            d["curta"] = s if len(s) <= 220 else s[:220].rsplit(" ", 1)[0] + "…"
        out[i] = d
    json.dump(out, open(web / "descricoes.json", "w"), ensure_ascii=False, separators=(",", ":"))
    n = lambda k: sum(k in v for v in out.values())
    print(f"ok descrições: {len(out)} produtos; lâmina {n('lamina')}, extrato {n('extrato')}, cadastro {n('cadastro')}, FII {n('fii')}, carteira {n('carteira')}, frase curta {n('curta')}")


if __name__ == "__main__":
    main()
