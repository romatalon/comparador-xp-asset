"""Termômetro de aceitação: sinais de demanda e atenção a partir de dados que já estão no pipeline, sem APIs novas.

Camada 1, aceitação (o investidor entra ou sai?):
  cot12  crescimento do número de cotistas em 12 meses (base de pelo menos 100 cotistas)
  cot3   crescimento do número de cotistas em 3 meses
  cap12  captação líquida de 12 meses / PL de 12 meses atrás (fundos abertos com PL base de R$ 10 mi ou mais)
  cap3   captação líquida de 3 meses / PL de 3 meses atrás (fundos abertos)
  cons   fração dos últimos 12 meses com captação líquida positiva (fundos abertos)

Camada 2, atenção (quanto o produto está sendo procurado/negociado?):
  liq    volume financeiro médio diário em bolsa nos últimos 3 meses (ETFs e FIIs, Yahoo já baixado)
  acel   volume médio dos últimos 3 meses / média dos 12 meses - 1
  picos  fração dos últimos 63 pregões com volume acima de 2x a mediana de 12 meses
  busca  interesse de busca (Google Trends), só se houver CSV exportado à mão em raw/social/
         (trends.google.com > Explorar > baixar CSV; colunas com o ticker ou o nome do fundo)

Cada sinal vira percentil (0 a 100) entre os produtos que têm o dado. A nota da camada é a média
dos percentis disponíveis; produto com menos de 2 sinais na camada fica sem nota.
"""
import argparse
import glob
import json
from pathlib import Path

import numpy as np
import pandas as pd

INICIO = "2019-01"


def _ultimo(s, d0, meses):
    """valor da série na data mais próxima de (d0 - meses)."""
    alvo = d0 - pd.DateOffset(months=meses)
    s = s[s.index <= alvo]
    return s.iloc[-1] if len(s) else np.nan


def _trends(raw):
    out = {}
    for f in glob.glob(str(raw / "social" / "*.csv")):
        try:
            df = pd.read_csv(f, skiprows=1)
        except Exception:
            continue
        if df.shape[1] < 2:
            continue
        df.iloc[:, 0] = pd.to_datetime(df.iloc[:, 0], errors="coerce")
        df = df.dropna(subset=[df.columns[0]]).set_index(df.columns[0])
        for c in df.columns:
            v = pd.to_numeric(df[c].astype(str).str.replace("<1", "0.5"), errors="coerce")
            termo = c.split(":")[0].strip().upper()
            out[termo] = v
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--web", required=True)
    a = ap.parse_args()
    raw, web = Path(a.raw), Path(a.web)
    idx = json.load(open(web / "index.json"))
    trends = _trends(raw)
    linhas, series = [], {}
    for f in idx["fundos"]:
        j = json.load(open(web / "funds" / f"{f['id']}.json"))
        s = j["s"]
        c = {}
        ser = {}
        # cotistas
        if s.get("cotistas") and s.get("pl_d"):
            cot = pd.Series(s["cotistas"], index=pd.to_datetime(s["pl_d"]), dtype=float).dropna()
            cot = cot[cot > 0]
            if len(cot) > 3:
                d0 = cot.index[-1]
                v0 = cot.iloc[-1]
                for k, m in (("cot12", 12), ("cot3", 3)):
                    b = _ultimo(cot, d0, m)
                    if b and b >= 100:  # base pequena distorce o crescimento
                        c[k] = v0 / b - 1
                cm = cot.resample("ME").last()
                cm = cm[cm.index >= INICIO]
                ser["m"] = [d.strftime("%Y-%m") for d in cm.index]
                ser["cot"] = [None if pd.isna(x) else int(x) for x in cm.values]
        # captação
        if s.get("fl_m") and s.get("pl_d"):
            fl = pd.Series(s["fl"], index=pd.PeriodIndex(s["fl_m"], freq="M"), dtype=float)
            pl = pd.Series(s["pl"], index=pd.to_datetime(s["pl_d"]), dtype=float).dropna()
            plm = pl.resample("ME").last()
            plm.index = plm.index.to_period("M")
            ult = fl.index.max()
            # o mês corrente costuma estar incompleto
            fl12 = fl[(fl.index > ult - 12) & (fl.index <= ult)]
            fl3 = fl[(fl.index > ult - 3) & (fl.index <= ult)]
            pl12 = plm.get(ult - 12, np.nan)
            pl3 = plm.get(ult - 3, np.nan)
            if pl12 and pl12 > 1e7 and len(fl12) >= 10:
                c["cap12"] = fl12.sum() / pl12
                c["cons"] = float((fl12 > 0).mean())
            if pl3 and pl3 > 1e7 and len(fl3) >= 3:
                c["cap3"] = fl3.sum() / pl3
            flm = fl[fl.index >= pd.Period(INICIO, "M")]
            plx = plm.reindex(flm.index - 1)
            ser["fl_m"] = [str(p) for p in flm.index]
            ser["fl"] = [round(float(x)) for x in flm.values]
            ser["fl_pct"] = [None if not (p and p > 1e6) else round(float(x / p), 5) for x, p in zip(flm.values, plx.values)]
        # bolsa
        tk = (f.get("ticker") or "").replace("11", "", 1) if f.get("ticker") else None
        yp = raw / f"y_{tk}.parquet" if tk else None
        if yp and yp.exists():
            y = pd.read_parquet(yp)
            fin = (y.close * y.volume).dropna()
            fin = fin[fin.index >= fin.index.max() - pd.DateOffset(months=12)]
            if len(fin) > 120:
                m3 = fin[fin.index >= fin.index.max() - pd.DateOffset(months=3)]
                c["liq"] = float(m3.mean())
                c["acel"] = float(m3.mean() / fin.mean() - 1)
                med = fin.median()
                c["picos"] = float((fin.tail(63) > 2 * med).mean())
            vm = (y.close * y.volume).resample("ME").mean()
            vm = vm[vm.index >= INICIO]
            ser["vol_m"] = [d.strftime("%Y-%m") for d in vm.index]
            ser["vol"] = [None if pd.isna(x) else round(float(x)) for x in vm.values]
        # busca (CSV manual)
        for termo in filter(None, [f.get("ticker"), f["nome"].upper()[:40]]):
            t = trends.get(termo.upper())
            if t is not None and t.notna().sum() > 8:
                t = t.dropna()
                c["busca"] = float(t.tail(13).mean() / max(t.mean(), 0.5) - 1)
                ser["busca_d"] = [d.strftime("%Y-%m-%d") for d in t.index]
                ser["busca"] = [float(x) for x in t.values]
                break
        linhas.append({"id": f["id"], "nome": f["nome"], "ticker": f.get("ticker"), "tipo": f["tipo"],
                       "cat": f["cat"], "pl": f.get("pl"), "cotistas": f.get("cotistas"), "raw": c})
        if ser:
            series[f["id"]] = ser

    df = pd.DataFrame([l["raw"] for l in linhas])
    pct = df.rank(pct=True) * 100
    C1, C2 = ["cot12", "cot3", "cap12", "cap3", "cons"], ["liq", "acel", "picos", "busca"]
    for i, l in enumerate(linhas):
        p = {k: round(float(pct.at[i, k]), 1) for k in pct.columns if pd.notna(pct.at[i, k])}
        l["pct"] = p
        l["raw"] = {k: round(float(v), 5) for k, v in l["raw"].items()}
        for nome, comps in (("ac", C1), ("at", C2)):
            v = [p[k] for k in comps if k in p]
            l[nome] = round(float(np.mean(v)), 1) if len(v) >= 2 else None
        # média de categoria para leitura relativa
    cat_med = pd.DataFrame(linhas).groupby("cat").ac.median().dropna().round(1).to_dict()
    out = {"linhas": linhas, "series": series, "cat_med_ac": cat_med,
           "tem_busca": bool(trends), "termos_busca": sorted(trends)[:50]}
    json.dump(out, open(web / "termometro.json", "w"), ensure_ascii=False, separators=(",", ":"))
    n1 = sum(l["ac"] is not None for l in linhas)
    n2 = sum(l["at"] is not None for l in linhas)
    print(f"ok termômetro: {n1} com nota de aceitação, {n2} com nota de atenção, busca={'sim' if trends else 'não'}")


if __name__ == "__main__":
    main()
