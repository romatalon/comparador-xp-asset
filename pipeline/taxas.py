"""Taxa de administração e de performance por CNPJ, juntando três fontes públicas da CVM.

Prioridade (a mais recente vence): lâmina mensal > extrato anual > histórico do cadastro.
Tudo em % ao ano. Taxa de performance em % do que excede o parâmetro.
"""
import glob
import re
import zipfile

import pandas as pd


def _d(s):
    return s.astype(str).str.replace(r"\D", "", regex=True)


def _num(s):
    return pd.to_numeric(s.astype(str).str.replace(",", ".", regex=False).str.extract(r"(-?\d+(?:\.\d+)?)")[0], errors="coerce")


def _read(f, **kw):
    return pd.read_csv(f, sep=";", encoding="latin1", dtype=str, on_bad_lines="skip", engine="python", **kw)


def carregar(dir_raw):
    linhas = []
    # 1) histórico do cadastro (fundos anteriores à RCVM 175)
    ta = _read(f"{dir_raw}/cad_fi_hist_taxa_adm.csv")
    ta["cnpj"] = _d(ta.CNPJ_FUNDO)
    ta["adm"] = _num(ta.TAXA_ADM).fillna(_num(ta.INF_TAXA_ADM))
    ta["data"] = pd.to_datetime(ta.DT_INI_TAXA_ADM, errors="coerce")
    tp = _read(f"{dir_raw}/cad_fi_hist_taxa_perfm.csv")
    tp["cnpj"] = _d(tp.CNPJ_FUNDO)
    tp["perf"] = _num(tp.VL_TAXA_PERFM)
    tp["data"] = pd.to_datetime(tp.DT_INI_TAXA_PERFM, errors="coerce")
    linhas.append(ta[["cnpj", "data", "adm"]].assign(fonte="cadastro CVM"))
    linhas.append(tp[["cnpj", "data", "perf"]].assign(fonte="cadastro CVM"))
    # 2) extrato anual de informações
    for f in sorted(glob.glob(f"{dir_raw}/extrato_fi_20*.csv")):
        ex = _read(f)
        col = "CNPJ_FUNDO_CLASSE" if "CNPJ_FUNDO_CLASSE" in ex.columns else "CNPJ_FUNDO"
        ex["cnpj"] = _d(ex[col])
        ex["data"] = pd.to_datetime(ex.DT_COMPTC, errors="coerce")
        ex["adm"] = _num(ex.TAXA_ADM)
        ex["perf"] = _num(ex.TAXA_PERFM).where(ex.EXISTE_TAXA_PERFM.eq("S"), 0.0)
        ex["perf_param"] = ex.PARAM_TAXA_PERFM
        ex["perf_pct"] = _num(ex.PR_INDICE_REFER_TAXA_PERFM)
        linhas.append(ex[["cnpj", "data", "adm", "perf", "perf_param", "perf_pct"]].assign(fonte="extrato CVM " + f[-8:-4]))
    # 3) lâminas mensais (fundos abertos ao público geral)
    for f in sorted(glob.glob(f"{dir_raw}/lam/lamina_fi_*.zip") + glob.glob(f"{dir_raw}/lamina_fi_*.zip")):
        z = zipfile.ZipFile(f)
        nome = [n for n in z.namelist() if re.match(r"lamina_fi_\d{6}\.csv", n)][0]
        la = _read(z.open(nome))
        col = "CNPJ_FUNDO_CLASSE" if "CNPJ_FUNDO_CLASSE" in la.columns else "CNPJ_FUNDO"
        la["cnpj"] = _d(la[col])
        la["data"] = pd.to_datetime(la.DT_COMPTC, errors="coerce")
        la["adm"] = _num(la.TAXA_ADM_MAX).fillna(_num(la.TAXA_ADM)) if "TAXA_ADM_MAX" in la else _num(la.TAXA_ADM)
        perf_txt = la.TAXA_PERFM.fillna("")
        la["perf"] = _num(perf_txt).where(~perf_txt.str.contains("Não|Nao|NÃO", regex=True), 0.0)
        la["despesa_total"] = _num(la.PR_PL_DESPESA)
        la["indice_refer"] = la.get("INDICE_REFER")
        linhas.append(la[["cnpj", "data", "adm", "perf", "despesa_total", "indice_refer"]].assign(fonte="lâmina CVM " + nome[10:16]))
    df = pd.concat(linhas, ignore_index=True)
    df = df.sort_values("data")
    out = {}
    for campo in ["adm", "perf", "perf_param", "perf_pct", "despesa_total", "indice_refer"]:
        sub = df.dropna(subset=[campo])
        if campo == "adm":
            sub = sub[(sub.adm >= 0) & (sub.adm < 10)]
        last = sub.groupby("cnpj").tail(1).set_index("cnpj")
        out[campo] = last[campo]
        if campo == "adm":
            out["fonte_adm"] = last["fonte"]
            out["data_adm"] = last["data"]
        if campo == "perf":
            out["fonte_perf"] = last["fonte"]
    return pd.DataFrame(out)
