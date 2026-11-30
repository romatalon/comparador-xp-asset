"""Gera os JSONs do app (web/data) a partir dos dados públicos baixados.

Uso:
    python build.py --raw /caminho/dados_brutos --out ../web/data
Os dados brutos são baixados por baixar.py.
"""
import argparse
import json
import math
import re
import zipfile
import glob
from pathlib import Path

import numpy as np
import pandas as pd

import universo
import informe
import taxas as taxas_mod
import benchmarks as bm
import precos

DU = 252
HOJE = None  # definido pela última data dos dados

ETF_TICKER_EXTRA = {"TREND ETF IFIX L": "XFIX"}  # não aparece na busca da B3

# ---------------------------------------------------------------- classificação

def categoria(r):
    if r.tipo == "FIIM":
        return "ETFs"
    if r.tipo == "FII":
        return "FIIs"
    if r.is_prev:
        return "Previdência"
    c = r.Classificacao if isinstance(r.Classificacao, str) else ""
    if "FGTS" in c:
        return "Ações (FGTS)"
    if not c:
        n = r.Denominacao_Social.upper()
        c = "Multimercado" if "MULTIMERCADO" in n else "Ações" if "AÇÕES" in n else "Renda Fixa" if "RENDA FIXA" in n else ""
    return {"Renda Fixa": "Renda fixa", "Multimercado": "Multimercado", "Ações": "Ações", "Cambial": "Cambial"}.get(c, c or "Outros")


def subcategoria(r, nome):
    n = nome.upper()
    if r["categ"] == "ETFs":
        if re.search(r"IDEX|SELIC|IMA|IRF|PREFIXADO|AGGREGATE|TESOURO", n):
            return "ETF de renda fixa"
        if re.search(r"BITCOIN|ETHEREUM", n):
            return "ETF de cripto"
        if re.search(r"OURO|PRATA|DOLAR|REALBRL", n):
            return "ETF de moedas e metais"
        if re.search(r"EXTERIOR|NASDAQ|S&P 500|CHINA|ALL COUNTRIES|US 3000", n):
            return "ETF de ações no exterior"
        return "ETF de ações Brasil"
    if r["categ"] == "FIIs":
        if re.search(r"CDI|CR[EÉ]DITO|CRI|RECEB|HABITAT|PULVERIZ", n):
            return "FII de papel (crédito imobiliário)"
        if re.search(r"SELECTION|FOF|FUNDO DE FUNDOS", n):
            return "FII de fundos"
        return "FII de tijolo"
    if re.search(r"INCENT|INFRA", n):
        return "Debêntures incentivadas"
    if re.search(r"IPCA|IMA-?B|INFLA", n):
        return "Inflação"
    if re.search(r"CR[EÉ]DITO|CORPORATE|HIGH YIELD|DEB", n):
        return "Crédito privado"
    if re.search(r"\bDI\b|CASH|LIQUIDEZ|P[OÓ]S|SIMPLES|SOBERANO|SELIC|24 HORAS|REFERENCIADO|RESERVA", n):
        return "Pós-fixado (caixa)"
    if re.search(r"S&P|NASDAQ|GLOBAL|EXTERIOR|BOLSA AMERICANA|USD", n):
        return "Exterior"
    if re.search(r"LONG BIASED|EQUITY HEDGE", n):
        return "Long biased"
    if re.search(r"DIVIDEND", n):
        return "Dividendos"
    if re.search(r"MACRO|STRATEGY|MULTI", n):
        return "Macro / multiestratégia"
    return r["categ"]


def benchmark_de(r, nome, perf_param):
    """Escolhe o benchmark mais próximo do mandato. Sempre mostramos o CDI ao lado."""
    n = nome.upper()
    p = (perf_param or "").upper()
    if r["categ"] == "ETFs":
        regras = [
            (r"IBOVESPA", "IBOV"), (r"NASDAQ", "NDX"), (r"S&P 500", "SPX"), (r"LBMA OURO|B3 OURO", "OURO"),
            (r"PRATA", "PRATA"), (r"BITCOIN", "BTC"), (r"ETHEREUM", "ETH"), (r"CHINA", "CHINA"),
            (r"ALL COUNTRIES", "ACWI"), (r"US 3000", "USTECH"), (r"AGGREGATE", "USAGG"), (r"DOLAR", "DOLAR"),
            (r"IMA-B5", "IMAB5"), (r"IMA-B", "IMAB"), (r"IRF-M", "IRFM"), (r"SMALL", "SMLL"),
            (r"DIVIDENDOS|VALOR", "IDIV"), (r"INFRAESTRUTURA", "IBOV"),
        ]
        for rx, b in regras:
            if re.search(rx, n):
                return b
        return "CDI"
    if r["categ"] == "FIIs" or "IFIX" in n:
        return "IFIX"
    temas = [(r"BITCOIN|CRIPTO", "BTC"), (r"ETHEREUM", "ETH"), (r"PRATA", "PRATA"), (r"\bOURO\b", "OURO"),
             (r"CHIN", "CHINA"), (r"NASDAQ", "NDX"), (r"TECNOLOGIA|INTELIG[EÊ]NCIA ARTIFICIAL|MEGATREND", "USTECH"),
             (r"S&P|BOLSA AMERICANA", "SPX"), (r"GLOBAL|MSCI|MUNDIAL", "ACWI")]
    if r["categ"] not in ("Renda fixa",) and not re.search(r"CDI|IMA", p):
        for rx, b in temas:
            if re.search(rx, n):
                return b
    if re.search(r"IBOV", p) or r["categ"] in ("Ações", "Ações (FGTS)"):
        if "DIVIDEND" in n:
            return "IDIV"
        if "SMALL" in n:
            return "SMLL"
        if re.search(r"S&P|BOLSA AMERICANA", n):
            return "SPX"
        return "IBOV"
    if re.search(r"S&P|BOLSA AMERICANA", n):
        return "SPX"
    if re.search(r"IMA", p) or re.search(r"IPCA|IMA-?B|INFLA", n):
        return "IMAB"
    if r["categ"] == "Cambial" or "DOLAR" in n:
        return "DOLAR"
    if "OURO" in n:
        return "OURO"
    return "CDI"

# ---------------------------------------------------------------- métricas

def janela_ret(s, dias=None, desde=None):
    s = s.dropna()
    if s.empty:
        return None
    fim = s.index[-1]
    if desde is not None:
        ini = s[s.index <= desde]
        if ini.empty:
            return None
        base = ini.iloc[-1]
    else:
        alvo = fim - pd.Timedelta(days=dias)
        ini = s[s.index <= alvo]
        if ini.empty or (alvo - s.index[0]).days < -5:
            return None
        base = ini.iloc[-1]
    return float(s.iloc[-1] / base - 1)


def anualiza(r, dias):
    if r is None:
        return None
    return (1 + r) ** (365.25 / dias) - 1


def metricas(cota, bench, cdi):
    out = {}
    fim = cota.index[-1]
    jan = {"1m": 30, "3m": 91, "6m": 182, "12m": 365, "24m": 730, "36m": 1095, "60m": 1826}
    for k, d in jan.items():
        out["r_" + k] = janela_ret(cota, d)
        out["b_" + k] = janela_ret(bench, d) if bench is not None else None
        out["c_" + k] = janela_ret(cdi, d)
    ano = pd.Timestamp(year=fim.year, month=1, day=1) - pd.Timedelta(days=1)
    out["r_ytd"] = janela_ret(cota, desde=ano)
    out["b_ytd"] = janela_ret(bench, desde=ano) if bench is not None else None
    out["c_ytd"] = janela_ret(cdi, desde=ano)
    out["r_total"] = float(cota.iloc[-1] / cota.iloc[0] - 1)
    dias_tot = (cota.index[-1] - cota.index[0]).days
    out["r_total_aa"] = anualiza(out["r_total"], dias_tot) if dias_tot > 365 else None
    if bench is not None:
        b = bench.reindex(cota.index).ffill()
        out["b_total"] = float(b.iloc[-1] / b.iloc[0] - 1) if b.notna().all() else None
    c = cdi.reindex(cota.index).ffill()
    out["c_total"] = float(c.iloc[-1] / c.iloc[0] - 1)
    rd = cota.pct_change().dropna()
    r12 = rd[rd.index > fim - pd.Timedelta(days=365)]
    out["vol_12m"] = float(r12.std() * math.sqrt(DU)) if len(r12) > 120 else None
    out["vol_total"] = float(rd.std() * math.sqrt(DU)) if len(rd) > 60 else None
    dd = cota / cota.cummax() - 1
    out["mdd"] = float(dd.min())
    dd12 = cota[cota.index > fim - pd.Timedelta(days=365)]
    out["mdd_12m"] = float((dd12 / dd12.cummax() - 1).min()) if len(dd12) > 20 else None
    if out["vol_12m"] and out["r_12m"] is not None and out["c_12m"] is not None and out["vol_12m"] > 1e-4:
        out["sharpe_12m"] = (out["r_12m"] - out["c_12m"]) / out["vol_12m"]
    else:
        out["sharpe_12m"] = None
    if out["r_12m"] is not None and out["c_12m"]:
        out["pct_cdi_12m"] = out["r_12m"] / out["c_12m"] if out["c_12m"] > 0 else None
    # meses positivos e acima do benchmark
    m = cota.resample("ME").last()
    rm = m.pct_change().dropna()
    out["meses"] = int(len(rm))
    out["meses_pos"] = int((rm > 0).sum())
    if bench is not None:
        bmm = bench.reindex(cota.index).ffill().resample("ME").last().pct_change().reindex(rm.index)
        out["meses_acima_bench"] = int((rm > bmm).sum())
    return out


def para_lista(s, nd=6):
    return [None if (v is None or (isinstance(v, float) and (math.isnan(v) or math.isinf(v)))) else round(float(v), nd) for v in s]


def limpa(o):
    if isinstance(o, dict):
        return {k: limpa(v) for k, v in o.items()}
    if isinstance(o, list):
        return [limpa(v) for v in o]
    if isinstance(o, (np.floating, float)):
        v = float(o)
        return None if (math.isnan(v) or math.isinf(v)) else round(v, 8)
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, pd.Timestamp):
        return o.strftime("%Y-%m-%d")
    return o

# ---------------------------------------------------------------- receita estimada

def receita(pl, cota, bench, adm, perf, perf_bench):
    """Receita bruta estimada de taxas, por mês (R$).

    adm: PL diário x taxa/252 em cada dia com informe.
    perf: semestral (jan-jun, jul-dez), taxa x excesso bruto sobre o parâmetro x PL médio,
          só quando o fundo supera a marca d'água relativa (ratio fundo/benchmark).
    """
    pl = pl.dropna()
    res = pd.DataFrame(index=pl.index)
    res["adm"] = pl * ((adm or 0) / 100) / DU
    res["perf"] = 0.0
    if perf and perf > 0 and perf_bench is not None:
        b = perf_bench.reindex(cota.index).ffill()
        ratio = (cota / b).dropna()
        sem = ratio.groupby([ratio.index.year, (ratio.index.month - 1) // 6]).tail(1)
        hwm = ratio.iloc[0]
        ant_dt = ratio.index[0]
        tp = perf / 100
        for dt, v in sem.items():
            if v > hwm:
                exc_bruto = (v / hwm - 1) / (1 - tp)
                pl_med = pl[(pl.index > ant_dt) & (pl.index <= dt)].mean()
                alvo = res.index[res.index <= dt]
                if pd.notna(pl_med) and len(alvo):
                    res.loc[alvo[-1], "perf"] += tp * exc_bruto * pl_med
                hwm = v
            ant_dt = dt
    mens = res.resample("ME").sum()
    return mens

# ---------------------------------------------------------------- séries

def limpa_precos(s):
    """Corrige erros comuns do Yahoo: pontos fora da curva e desdobramentos não ajustados."""
    s = s.dropna()
    s = s[s > 0]
    med = s.rolling(11, center=True, min_periods=3).median()
    s = s[(s / med - 1).abs() < 0.4]
    r = s.pct_change()
    for dt in r[r.abs() > 0.45].index:  # salto persistente = desdobramento/grupamento sem ajuste
        fator = float(s.loc[dt] / s[s.index < dt].iloc[-1])
        s.loc[s.index < dt] = s[s.index < dt] * fator
    return s


def serie_semanal(s):
    return s.resample("W-FRI").last().dropna()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default=None)
    a = ap.parse_args()
    raw, out = a.raw, Path(a.out)
    cache = Path(a.cache or raw)
    (out / "funds").mkdir(parents=True, exist_ok=True)

    m = universo.montar(raw)
    inc = m[m.motivo_exclusao == ""].copy()
    inc["categ"] = inc.apply(categoria, axis=1)

    # informe diário
    p_inf = cache / "inf_xp.parquet"
    if p_inf.exists():
        inf = pd.read_parquet(p_inf)
    else:
        inf = informe.extrair(f"{raw}/inf", set(inc.cnpj_classe) | set(inc.cnpj_fundo), p_inf)
    # benchmarks
    p_b = cache / "bench.parquet"
    bench = pd.read_parquet(p_b) if p_b.exists() else bm.carregar()
    bench.to_parquet(p_b)
    bench = bench.ffill()
    cdi = bench["CDI"]
    tx = pd.read_parquet(cache / "taxas.parquet") if (cache / "taxas.parquet").exists() else taxas_mod.carregar(raw)

    # B3 (tickers de ETFs e FIIs)
    p_b3 = cache / "b3_fundos.json"
    b3 = json.load(open(p_b3)) if p_b3.exists() else precos.b3_listados()
    json.dump(b3, open(p_b3, "w"))
    idx_b3 = {precos.norm(x["fundName"]): x["acronym"] for x in b3}
    idx_b3.update(ETF_TICKER_EXTRA)

    # FII mensal
    fii = []
    for f in sorted(glob.glob(f"{raw}/fii/inf_mensal_fii_*.zip")):
        z = zipfile.ZipFile(f)
        n = [x for x in z.namelist() if "complemento" in x][0]
        d = pd.read_csv(z.open(n), sep=";", encoding="latin1", dtype=str)
        fii.append(d)
    fii = pd.concat(fii)
    fii["cnpj"] = fii.CNPJ_Fundo_Classe.str.replace(r"\D", "", regex=True)
    fii["data"] = pd.to_datetime(fii.Data_Referencia)
    for c in ["Patrimonio_Liquido", "Total_Numero_Cotistas", "Percentual_Despesas_Taxa_Administracao", "Percentual_Dividend_Yield_Mes", "Valor_Patrimonial_Cotas", "Percentual_Rentabilidade_Efetiva_Mes"]:
        fii[c] = pd.to_numeric(fii[c], errors="coerce")
    fii = fii.sort_values(["data", "Versao"]).drop_duplicates(["cnpj", "data"], keep="last")

    fim_dados = inf.DT_COMPTC.max()
    fundos, resumo = [], []
    excl_extra = []
    rev_total = []  # receita mensal por fundo para agregados
    pl_total = []
    flow_total = []

    for _, r in inc.iterrows():
        nome = r.Denominacao_Social.strip()
        fid = r.cnpj_classe
        t_adm = tx.adm.get(r.cnpj_classe, tx.adm.get(r.cnpj_fundo, np.nan))
        t_perf = tx.perf.get(r.cnpj_classe, tx.perf.get(r.cnpj_fundo, np.nan))
        f_adm = tx.fonte_adm.get(r.cnpj_classe, tx.fonte_adm.get(r.cnpj_fundo, None))
        p_param = tx.perf_param.get(r.cnpj_classe, tx.perf_param.get(r.cnpj_fundo, None))
        p_pct = tx.perf_pct.get(r.cnpj_classe, tx.perf_pct.get(r.cnpj_fundo, None))
        desp = tx.despesa_total.get(r.cnpj_classe, tx.despesa_total.get(r.cnpj_fundo, None))
        r_cat = r["categ"]
        bcode = benchmark_de(r, nome, p_param if isinstance(p_param, str) else "")
        ticker = None
        series = {}
        pl_s = cot_s = None
        flows = None

        if r.tipo == "FIF":
            d = inf[inf.cnpj == r.cnpj_classe]
            if d.empty:
                n_cls = (inc.cnpj_fundo == r.cnpj_fundo).sum()
                if n_cls == 1:
                    d = inf[inf.cnpj == r.cnpj_fundo]
            if d.empty:
                excl_extra.append((r, "Sem informe diário na CVM no período (fundo sem cotistas ou recém-criado)"))
                continue
            # agrega subclasses: cota da linha de classe (ou da maior subclasse); PL e fluxos somados
            if (d.ID_SUBCLASSE != "").any():
                cls = d[d.ID_SUBCLASSE == ""]
                sub = d[d.ID_SUBCLASSE != ""]
                agg = sub.groupby("DT_COMPTC")[["VL_PATRIM_LIQ", "CAPTC_DIA", "RESG_DIA", "NR_COTST"]].sum()
                maior = sub.groupby("ID_SUBCLASSE").VL_PATRIM_LIQ.last().idxmax()
                cota_sub = sub[sub.ID_SUBCLASSE == maior].set_index("DT_COMPTC").VL_QUOTA
                base = cls.set_index("DT_COMPTC")[["VL_QUOTA", "VL_PATRIM_LIQ", "CAPTC_DIA", "RESG_DIA", "NR_COTST"]]
                agg["VL_QUOTA"] = cota_sub
                d2 = pd.concat([base, agg[~agg.index.isin(base.index)]]).sort_index()
            else:
                d2 = d.set_index("DT_COMPTC")[["VL_QUOTA", "VL_PATRIM_LIQ", "CAPTC_DIA", "RESG_DIA", "NR_COTST"]].sort_index()
            d2 = d2[d2.VL_QUOTA > 0]
            # remove saltos absurdos de cota (erros de digitação no informe)
            ch = d2.VL_QUOTA.pct_change().abs()
            d2 = d2[~((ch > 0.5) & (ch.shift(-1) > 0.3))]
            if len(d2) < 20 or d2.index[-1] < fim_dados - pd.Timedelta(days=45):
                excl_extra.append((r, "Informe diário parado há mais de 45 dias ou com menos de 20 dias de histórico"))
                continue
            cot_s = d2.VL_QUOTA
            pl_s = d2.VL_PATRIM_LIQ
            flows = (d2.CAPTC_DIA - d2.RESG_DIA).resample("ME").sum()
            cotistas = d2.NR_COTST
            fonte_cota = "informe diário CVM (cota líquida de taxas)"
        elif r.tipo in ("FIIM", "FII"):
            ticker = idx_b3.get(precos.norm(nome))
            if not ticker:
                motivo = "FII sem negociação em bolsa (oferta restrita), sem preço de mercado" if r.tipo == "FII" else "ETF sem ticker encontrado na B3"
                excl_extra.append((r, motivo))
                continue
            p_y = cache / f"y_{ticker}.parquet"
            px = pd.read_parquet(p_y) if p_y.exists() else precos.yahoo(ticker + "11.SA")
            if px is None or len(px) < 20:
                excl_extra.append((r, f"Sem histórico de preço para {ticker}11 no Yahoo Finance"))
                continue
            px.to_parquet(p_y)
            cot_s = limpa_precos(px.adj)
            cotistas = None
            fonte_cota = f"preço de fechamento ajustado de {ticker}11 na B3 (Yahoo Finance), com proventos reinvestidos"
            if r.tipo == "FII":
                fm = fii[fii.cnpj == r.cnpj_classe].set_index("data")
                if not fm.empty:
                    pl_s = fm.Patrimonio_Liquido
                    cotistas = fm.Total_Numero_Cotistas
                    t_adm_fii = (fm.Percentual_Despesas_Taxa_Administracao.tail(12).mean())
                    series["dy_mensal"] = fm.Percentual_Dividend_Yield_Mes
                    series["vp_cota"] = fm.Valor_Patrimonial_Cotas
                    series["taxa_adm_mes"] = fm.Percentual_Despesas_Taxa_Administracao
            else:
                pl_s = None
            if bcode == "IFIX" and ticker == "XFIX":
                bcode = "CDI"
        cot_s = cot_s[cot_s.index >= "2021-01-01"]
        if len(cot_s) < 20:
            excl_extra.append((r, "Histórico curto demais"))
            continue
        bs = bench[bcode].reindex(cot_s.index.union(bench.index)).ffill().reindex(cot_s.index)
        cs = cdi.reindex(cot_s.index.union(cdi.index)).ffill().reindex(cot_s.index)
        met = metricas(cot_s, bs if bcode != "CDI" else None, cs)
        if bcode == "CDI":
            for k in list(met):
                if k.startswith("c_"):
                    met["b_" + k[2:]] = met[k]

        # receita estimada
        rev = None
        adm_pct = float(t_adm) if pd.notna(t_adm) else None
        perf_pct_val = float(t_perf) if pd.notna(t_perf) else None
        metodo_rev = None
        nota_taxa = None
        if r.tipo == "FIF" and (adm_pct is None or adm_pct == 0) and pd.notna(desp) and desp > 0:
            nota_taxa = f"Taxa de administração informada como {'zero' if adm_pct == 0 else 'ausente'}; usamos a despesa total da lâmina ({desp:.2f}% a.a.), que inclui a taxa cobrada no fundo master."
            adm_pct = float(desp)
            f_adm = "lâmina CVM (despesa total)"
        if r.tipo == "FIF" and adm_pct is not None:
            pb = bench[bcode] if bcode in bench else cdi
            if isinstance(p_param, str):
                pp = p_param.upper()
                pb = cdi if "CDI" in pp or "DI" == pp.strip() else bench.get("IBOV") if "IBOV" in pp else bench.get("IMAB") if "IMA" in pp else pb
            rev = receita(pl_s, cot_s, pb, adm_pct, perf_pct_val, pb)
            metodo_rev = "PL diário x taxa de adm/252; performance semestral estimada"
        elif r.tipo == "FII" and pl_s is not None and "taxa_adm_mes" in series:
            # despesa de taxa de administração informada pelo próprio FII (% do PL no mês)
            tam = series["taxa_adm_mes"].fillna(0)
            # o campo vem em % do PL; alguns fundos informam fração: normaliza
            fator = 100 if tam.median() > 0.02 else 1
            rev = pd.DataFrame({"adm": pl_s * tam / fator, "perf": 0.0})
            rev.index = rev.index + pd.offsets.MonthEnd(0)
            adm_pct = float(((1 + tam.tail(12).mean() / fator) ** 12 - 1) * 100) if tam.tail(12).notna().any() else None
            f_adm = "informe mensal do FII (despesa com taxa de administração realizada)"
            metodo_rev = "despesa de taxa de administração informada mensalmente pelo FII x PL"
        elif r.tipo == "FIIM" and adm_pct is not None and pd.notna(r.pl):
            metodo_rev = "PL atual x taxa (ETF não tem PL diário público)"
        if rev is not None:
            rev = rev[rev.index >= "2021-01-01"]

        pl_atual = float(pl_s.dropna().iloc[-1]) if pl_s is not None and pl_s.notna().any() else (float(r.pl) if pd.notna(r.pl) else None)
        pl_12 = None
        if pl_s is not None:
            p12 = pl_s[pl_s.index <= pl_s.index[-1] - pd.Timedelta(days=365)].dropna()
            pl_12 = float(p12.iloc[-1]) if len(p12) else None
        fl12 = float(flows[flows.index > flows.index[-1] - pd.Timedelta(days=365)].sum()) if flows is not None else None
        rev12 = None
        if rev is not None and len(rev):
            ult = rev[rev.index > rev.index[-1] - pd.Timedelta(days=360)]
            rev12 = {"adm": float(ult.adm.sum()), "perf": float(ult.perf.sum())}
        runrate = pl_atual * adm_pct / 100 if (pl_atual and adm_pct is not None) else None

        sub = subcategoria(r, nome)
        info = {
            "id": fid, "cnpj": fid, "nome": nome, "ticker": (ticker + "11") if ticker else None,
            "gestor": r.gestor, "cat": r_cat, "sub": sub, "tipo": r.tipo,
            "prev": bool(r.is_prev), "publico": r.Publico_Alvo if isinstance(r.Publico_Alvo, str) else None,
            "inicio": r.Data_Inicio, "bench": bcode, "bench_nome": bm.DEFS[bcode][0], "bench_fonte": bm.DEFS[bcode][2],
            "adm": adm_pct, "perf": perf_pct_val, "perf_param": p_param if isinstance(p_param, str) else None,
            "perf_pct_param": float(p_pct) if pd.notna(p_pct) else None, "fonte_taxa": f_adm,
            "despesa_total": float(desp) if pd.notna(desp) else None,
            "pl": pl_atual, "pl_12m_atras": pl_12, "captacao_12m": fl12,
            "cotistas": float(cotistas.dropna().iloc[-1]) if cotistas is not None and cotistas.notna().any() else None,
            "receita_12m": rev12, "receita_runrate_adm": runrate, "metodo_receita": metodo_rev,
            "fonte_cota": fonte_cota, "nota_taxa": nota_taxa, "ultima_data": cot_s.index[-1],
            **met,
        }
        resumo.append(info)

        # séries do fundo para os gráficos
        cs_n = cs / cs.iloc[0]
        bs_n = bs / bs.iloc[0]
        co_n = cot_s / cot_s.iloc[0]
        roll = lambda s: (s / s.shift(DU) - 1) if r.tipo == "FIF" else (s / s.shift(DU) - 1)
        rd = cot_s.pct_change()
        vol_roll = rd.rolling(63).std() * math.sqrt(DU)
        dd = cot_s / cot_s.cummax() - 1
        mensal = cot_s.resample("ME").last()
        mensal_b = bs.resample("ME").last()
        mensal_c = cs.resample("ME").last()
        first = cot_s.iloc[0]
        rm = mensal.pct_change()
        rm.iloc[0] = mensal.iloc[0] / first - 1
        rbm = mensal_b.pct_change()
        rbm.iloc[0] = mensal_b.iloc[0] / bs.iloc[0] - 1
        rcm = mensal_c.pct_change()
        rcm.iloc[0] = mensal_c.iloc[0] / cs.iloc[0] - 1
        ser = {
            "d": [x.strftime("%Y-%m-%d") for x in cot_s.index],
            "cota": para_lista(co_n * 100, 4), "bench": para_lista(bs_n * 100, 4), "cdi": para_lista(cs_n * 100, 4),
        }
        if pl_s is not None and pl_s.notna().any():
            pw = serie_semanal(pl_s) if r.tipo == "FIF" else pl_s.dropna()
            ser["pl_d"] = [x.strftime("%Y-%m-%d") for x in pw.index]
            ser["pl"] = para_lista(pw, 0)
            if cotistas is not None:
                cw = (serie_semanal(cotistas) if r.tipo == "FIF" else cotistas).reindex(pw.index)
                ser["cotistas"] = para_lista(cw, 0)
        if flows is not None:
            fl = flows[flows.index >= "2021-01-01"]
            ser["fl_m"] = [x.strftime("%Y-%m") for x in fl.index]
            ser["fl"] = para_lista(fl, 0)
        if rev is not None and len(rev):
            ser["rev_m"] = [x.strftime("%Y-%m") for x in rev.index]
            ser["rev_adm"] = para_lista(rev.adm, 0)
            ser["rev_perf"] = para_lista(rev.perf, 0)
        if "dy_mensal" in series:
            dy = series["dy_mensal"]
            ser["dy_m"] = [x.strftime("%Y-%m") for x in dy.index]
            ser["dy"] = para_lista(dy, 5)
        fundos.append({**info, "s": ser})

        if rev is not None and len(rev):
            rev_total.append(rev.assign(cat=r_cat, id=fid))
        if pl_s is not None and r.tipo == "FIF":
            pl_total.append(pl_s.resample("ME").last().rename(fid).to_frame().assign(cat=r_cat))
        elif pl_s is not None and r.tipo == "FII":
            pl_total.append(pl_s.resample("ME").last().rename(fid).to_frame().assign(cat=r_cat))
        if flows is not None:
            flow_total.append(flows.rename("fl").to_frame().assign(cat=r_cat))

    # agregados da gestora
    agg = {}
    if rev_total:
        rv = pd.concat(rev_total)
        rv = rv[rv.index >= "2021-01-01"]
        # mês corrente incompleto fica de fora dos agregados
        if fim_dados != fim_dados + pd.offsets.MonthEnd(0):
            rv = rv[rv.index < fim_dados + pd.offsets.MonthEnd(0)]
        g = rv.groupby([rv.index, "cat"])[["adm", "perf"]].sum().reset_index()
        meses = sorted(g.level_0.unique()) if "level_0" in g else sorted(g.iloc[:, 0].unique())
        g.columns = ["m", "cat", "adm", "perf"]
        agg["rev_m"] = [pd.Timestamp(x).strftime("%Y-%m") for x in sorted(g.m.unique())]
        agg["rev_cat"] = {}
        for c, gg in g.groupby("cat"):
            s = gg.set_index("m").reindex(sorted(g.m.unique())).fillna(0)
            agg["rev_cat"][c] = {"adm": para_lista(s.adm, 0), "perf": para_lista(s.perf, 0)}
    if pl_total:
        rows = []
        for df in pl_total:
            c = df.cat.iloc[0]
            s = df.drop(columns="cat").iloc[:, 0]
            rows.append(s.rename("pl").to_frame().assign(cat=c))
        # preenche meses sem informe (FII entrega o mensal com atraso) por até 2 meses
        mes_fim = fim_dados + pd.offsets.MonthEnd(0)
        rows = [x.reindex(pd.date_range(x.index.min(), mes_fim, freq="ME")).assign(cat=x.cat.iloc[0]).assign(pl=lambda d: d.pl.ffill(limit=2)) for x in rows]
        pl = pd.concat(rows)
        pl = pl[pl.index >= "2021-01-01"]
        pg = pl.groupby([pl.index, "cat"]).pl.sum().unstack().fillna(0)
        agg["pl_m"] = [x.strftime("%Y-%m") for x in pg.index]
        agg["pl_cat"] = {c: para_lista(pg[c], 0) for c in pg.columns}
        # série mensal por fundo para a "corrida" de patrimônio (os 40 que já foram maiores)
        por_fundo = {}
        for df, x in zip(pl_total, rows):
            por_fundo[df.columns[0]] = x.pl.reindex(pg.index)
        pf = pd.DataFrame(por_fundo)
        top = pf.max().sort_values(ascending=False).index
        agg["pl_fundo"] = {fid: para_lista(pf[fid], 0) for fid in top}
    if flow_total:
        fl = pd.concat(flow_total)
        fl = fl[fl.index >= "2021-01-01"]
        fg = fl.groupby([fl.index, "cat"]).fl.sum().unstack().fillna(0)
        agg["fl_m"] = [x.strftime("%Y-%m") for x in fg.index]
        agg["fl_cat"] = {c: para_lista(fg[c], 0) for c in fg.columns}

    # benchmarks para comparação livre
    bw = bench[(bench.index >= "2021-01-01") & (bench.index <= fim_dados)].resample("W-FRI").last()
    bw.index = bw.index.where(bw.index <= fim_dados, fim_dados)
    agg["bench_d"] = [x.strftime("%Y-%m-%d") for x in bw.index]
    agg["bench"] = {k: para_lista(bw[k] / bw[k].dropna().iloc[0] * 100, 3) for k in bw.columns}
    agg["bench_nomes"] = {k: v[0] for k, v in bm.DEFS.items()}
    agg["bench_fontes"] = {k: v[2] for k, v in bm.DEFS.items()}

    # exclusões
    exc = m[m.motivo_exclusao != ""].copy()
    exc_rows = [{"nome": x.Denominacao_Social.strip(), "cnpj": x.cnpj_classe, "gestor": x.gestor, "tipo": x.tipo, "pl": x.pl if pd.notna(x.pl) else None, "motivo": x.motivo_exclusao} for _, x in exc.iterrows()]
    exc_rows += [{"nome": x.Denominacao_Social.strip(), "cnpj": x.cnpj_classe, "gestor": x.gestor, "tipo": x.tipo, "pl": x.pl if pd.notna(x.pl) else None, "motivo": mot} for x, mot in excl_extra]

    index = {
        "gerado_em": pd.Timestamp.now(tz="America/Sao_Paulo").strftime("%Y-%m-%d %H:%M"),
        "ultima_data": fim_dados.strftime("%Y-%m-%d"),
        "fundos": resumo, "agregados": agg, "excluidos": exc_rows,
    }
    json.dump(limpa(index), open(out / "index.json", "w"), ensure_ascii=False, separators=(",", ":"))
    for f in fundos:
        json.dump(limpa(f), open(out / "funds" / f"{f['id']}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print(len(resumo), "fundos;", len(exc_rows), "excluídos")


if __name__ == "__main__":
    main()
