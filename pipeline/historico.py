"""Séries para os filtros de período e de fundos da aba Carteiras (calculadas no navegador).

sem:    retornos semanais (sexta-feira) da cota de cada fundo, desde o início da série do informe diário.
        O navegador calcula a correlação de qualquer período e de qualquer grupo de fundos.
sobrep: sobreposição entre fundos no fim de cada ano e no mês de referência, com a mesma regra da
        aba (sem caixa, compromissadas, derivativos e posições confidenciais, pesos renormalizados).
        Fundo com mais de 10% em posições confidenciais naquele mês usa a carteira mais recente
        sem esse problema, até 6 meses antes. Matriz guardada só no triângulo superior, em milésimos.

bench:  índices diários desde 2021 (web/bench.json), para o seletor "comparar com" da página de cada fundo.

Lê web/funds/*.json (campo cart, gerado por carteiras.py), web/carteiras.json e RAW/bench.parquet.
Escreve web/historico.json e web/bench.json.
Uso: python historico.py --web WEB [--raw RAW]
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

EXCL = {"Caixa e outros", "Derivativos", "Compromissadas"}


def pesos(cart, t):
    """pesos renormalizados no índice de mês t, ou None se confidencial demais."""
    conf, x = 0.0, {}
    for a in cart["ativos"]:
        w = a["w"][t] if t < len(a["w"]) else 0
        if not w or a.get("cat") in EXCL:
            continue
        if a["k"].startswith("CONFID"):
            conf += max(w, 0)
        elif w > 0:
            x[a["k"]] = x.get(a["k"], 0) + w
    s = sum(x.values())
    if s <= 0 or conf / (conf + s) >= 0.1:
        return None
    return {k: v / s for k, v in x.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--web", required=True)
    ap.add_argument("--raw", default=None)
    a = ap.parse_args()
    web = Path(a.web)
    idx = json.load(open(web / "index.json"))
    C = json.load(open(web / "carteiras.json"))
    fundos = {f["id"]: f for f in idx["fundos"]}
    carts, rets = {}, {}
    for fid in fundos:
        fp = web / "funds" / f"{fid}.json"
        if not fp.exists():
            continue
        j = json.load(open(fp))
        if j.get("cart") and j["cart"].get("ativos"):
            carts[fid] = j["cart"]
        s = j["s"]
        ser = pd.Series(s["cota"], index=pd.to_datetime(s["d"]), dtype=float).dropna()
        if len(ser) > 30:
            w = ser.resample("W-FRI").last().pct_change()
            rets[fid] = w
    R = pd.DataFrame(rets).iloc[1:]
    R = R.loc[:, R.std() > 1e-6]
    ordem = [i for i in C["corr"]["ids"] if i in R.columns]
    ordem += sorted([i for i in R.columns if i not in ordem], key=lambda i: (fundos[i]["cat"], -(fundos[i].get("pl") or 0)))
    sem = {"d": [d.strftime("%Y-%m-%d") for d in R.index], "ids": ordem,
           "r": [[None if pd.isna(v) else round(float(v), 5) for v in R[i].values] for i in ordem]}

    meses_all = C["meses"]
    alvo = sorted({m for m in meses_all if m.endswith("-12")} | {C["mes_ref"]})
    sob = {}
    for mes in alvo:
        W = {}
        for fid, c in carts.items():
            if mes not in c["meses"]:
                continue
            t = c["meses"].index(mes)
            for back in range(0, 7):
                if t - back < 0:
                    break
                p = pesos(c, t - back)
                if p:
                    W[fid] = p
                    break
        ids = sorted(W, key=lambda i: -(fundos[i].get("pl") or 0))
        if len(ids) < 3:
            continue
        M = pd.DataFrame({i: W[i] for i in ids}).fillna(0)[ids].values
        tri = []
        for i in range(len(ids)):
            ov = np.minimum(M[:, [i]], M[:, i + 1:]).sum(axis=0) if i + 1 < len(ids) else []
            tri.extend(int(round(v * 1000)) for v in ov)
        sob[mes] = {"ids": ids, "tri": tri}
    if a.raw and (Path(a.raw) / "bench.parquet").exists():
        import benchmarks as bm
        b = pd.read_parquet(Path(a.raw) / "bench.parquet").ffill()
        b = b[b.index >= "2021-01-01"].dropna(how="all")
        ks = [k for k in b.columns if k in bm.DEFS]
        json.dump({"d": [d.strftime("%Y-%m-%d") for d in b.index], "nomes": {k: bm.DEFS[k][0] for k in ks}, "fontes": {k: bm.DEFS[k][2] for k in ks},
                   "s": {k: [None if pd.isna(v) else round(float(v), 6) for v in b[k].values] for k in ks}},
                  open(web / "bench.json", "w"), ensure_ascii=False, separators=(",", ":"))
    out = {"sem": sem, "sobrep": sob}
    json.dump(out, open(web / "historico.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"ok histórico: {len(ordem)} fundos com retornos semanais ({sem['d'][0]} a {sem['d'][-1]}); sobreposição em {', '.join(sob)}")


if __name__ == "__main__":
    main()
