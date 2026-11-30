import re
"""Análise de carteiras (CDA): ativo a ativo, permanência, alfa por ativo/categoria, sobreposição e correlação.

Uso: python carteiras.py --raw DADOS --web ../web/data
Lê data/index.json e data/funds/*.json gerados por build.py e acrescenta:
  - campo "cart" em cada data/funds/<id>.json
  - data/carteiras.json com a visão consolidada, sobreposição e correlação
"""
import argparse
import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

import cda as cda_mod
import espelhos
import universo
import precos

SEM_ALFA = {"Derivativos", "Caixa e outros"}  # sem preço unitário confiável
CAIXA_CDI = {"Compromissadas"}
EXCL_SOBREP = {"Caixa e outros", "Derivativos", "Compromissadas"}


def r4(x, n=5):
    if x is None:
        return None
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if (math.isnan(v) or math.isinf(v)) else round(v, n)


def lista(s, n=5):
    return [r4(v, n) for v in s]


# ------------------------------------------------------------------ posições

def posicoes(df):
    pl = df[df.key == "__PL__"].groupby(["cnpj", "dt"]).vl.sum()
    h = df[df.key != "__PL__"].copy()
    h = h[h.vl.notna() & (h.vl != 0)]
    meta = h.sort_values("dt").groupby("key").agg(nome=("nome", "last"), cat=("cat", "last"), sub=("tp_ativo", "last"),
                                                  emissor=("emissor", "last"), blk=("blk", "last"), venc=("venc", "last"))
    # posições vendidas e passivos entram com sinal negativo
    neg = h.tp_aplic.fillna("").str.contains("vendidas|lançadas|a pagar|passivas|recebidos em empréstimo", case=False)
    h.loc[neg, "vl"] = -h.loc[neg, "vl"].abs()
    g = h.groupby(["cnpj", "dt", "key"]).agg(vl=("vl", "sum"), qt=("qt", "sum")).reset_index()
    g["pl"] = g.set_index(["cnpj", "dt"]).index.map(pl)
    soma = g.groupby(["cnpj", "dt"]).vl.transform(lambda s: s.clip(lower=0).sum())
    g["pl"] = g.pl.fillna(soma)
    g = g[g.pl > 0]
    g["w"] = g.vl / g.pl
    return g, meta, pl


def look_through(g, meta, depth=3):
    """Abre cotas de fundos que também têm carteira na base (masters da XP)."""
    tem = set(zip(g.cnpj, g.dt))
    por = {k: v[["key", "w"]].values for k, v in g.groupby(["cnpj", "dt"])}
    cache = {}

    def abre(cnpj, dt, d):
        ck = (cnpj, dt, d)
        if ck in cache:
            return cache[ck]
        out = {}
        for key, w in por.get((cnpj, dt), []):
            alvo = key[3:] if key.startswith("FD:") else None
            if alvo and d > 0 and (alvo, dt) in tem and alvo != cnpj:
                for k2, w2 in abre(alvo, dt, d - 1).items():
                    out[k2] = out.get(k2, 0.0) + w * w2
            else:
                out[key] = out.get(key, 0.0) + w
        cache[ck] = out
        return out

    rows = []
    for (cnpj, dt) in por:
        for k, w in abre(cnpj, dt, depth).items():
            rows.append((cnpj, dt, k, w))
    return pd.DataFrame(rows, columns=["cnpj", "dt", "key", "w"])


# ------------------------------------------------------------------ retornos dos ativos

def retornos_ativos(g, meta, bench_m, cache_dir):
    """Retorno mensal de cada ativo.

    Base: preço unitário implícito (valor de mercado / quantidade), mediana entre os fundos da XP.
    Ações e BDRs: preço ajustado do Yahoo (inclui dividendos) quando disponível.
    NTN-B e NTN-F: soma o cupom semestral no mês de pagamento.
    Crédito e títulos bancários: meses com alta acima de 15% ou queda acima de 1,5% (juros/amortização) são descartados.
    Compromissadas: CDI.
    """
    p = g[(g.qt > 0) & (g.vl > 0)].assign(px=lambda d: d.vl / d.qt).groupby(["key", "dt"]).px.median().unstack()
    p = p.reindex(columns=sorted(p.columns))
    r = p.pct_change(axis=1)
    # cupons de títulos públicos
    for k in r.index:
        m = meta.loc[k] if k in meta.index else None
        if m is None or not isinstance(m.nome, str):
            continue
        nome = m.nome.upper()
        venc = pd.to_datetime(m.venc, errors="coerce")
        if pd.isna(venc):
            continue
        if "PRINCIPAL" in nome:
            continue
        nb = bool(re.search(r"NTN-?B|S[EÉ]RIE B", nome))
        nf = bool(re.search(r"NTN-?F|S[EÉ]RIE F", nome))
        cup = 0.029563 if nb else 0.048809 if nf else 0
        if not cup:
            continue
        meses_cupom = {venc.month, (venc.month + 6 - 1) % 12 + 1}
        for dt in r.columns:
            if dt.month in meses_cupom and pd.notna(r.at[k, dt]):
                r.at[k, dt] += cup * (1 if "NTN-F" in nome else 1)
    cats = meta.cat.reindex(r.index)
    cred = cats.isin(["Crédito privado", "Crédito estruturado", "Títulos bancários"])
    # PU cai no pagamento de juros/amortização (não informado na CDA): quedas acima de 1,5% no mês são tratadas como evento e descartadas
    r[cred.values] = r[cred.values].where((r[cred.values] <= 0.15) & (r[cred.values] >= -0.015))
    r = r.where(r.abs() <= 0.6)
    # ações: Yahoo
    acoes = [k for k in r.index if k.startswith("BV:") and meta.cat.get(k) in ("Ações", "BDRs")]
    tick = {k: k[3:].strip() for k in acoes if 4 <= len(k[3:].strip()) <= 7}
    cache_dir = Path(cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)

    def baixa(item):
        k, t = item
        f = cache_dir / f"m_{t}.parquet"
        if f.exists():
            return k, pd.read_parquet(f).iloc[:, 0]
        s = precos.yahoo(t + ".SA", "2018-11-01")
        if s is None or s.empty:
            return k, None
        m = s.adj.resample("ME").last()
        m.to_frame().to_parquet(f)
        return k, m

    with ThreadPoolExecutor(8) as ex:
        for k, m in ex.map(baixa, tick.items()):
            if m is None:
                continue
            rm = m.pct_change()
            rm.index = rm.index.to_period("M").to_timestamp("M")
            vals = rm.reindex(r.columns)
            ok = vals.notna()
            r.loc[k, ok] = vals[ok]
    for k in r.index:
        if meta.cat.get(k) in CAIXA_CDI:
            r.loc[k] = bench_m["CDI"].reindex(r.columns).values
    if "COMPROM" not in r.index:
        r.loc["COMPROM"] = bench_m["CDI"].reindex(r.columns).values
    return r


# ------------------------------------------------------------------ principal

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--web", required=True)
    a = ap.parse_args()
    raw, web = Path(a.raw), Path(a.web)
    idx = json.load(open(web / "index.json"))
    fundos = {f["id"]: f for f in idx["fundos"]}

    pq = raw / "cda_xp.parquet"
    if not pq.exists():
        m = universo.montar(str(raw))
        cda_mod.extrair(str(raw / "cda"), set(m.cnpj_classe) | set(m.cnpj_fundo), pq)
    df = pd.read_parquet(pq)
    g, meta, pl = posicoes(df)
    lt = look_through(g, meta)
    lt = lt.merge(meta[["cat"]], left_on="key", right_index=True, how="left")
    meses = sorted(lt.dt.unique())

    bench = pd.read_parquet(raw / "bench.parquet").ffill()
    bench_m = bench.resample("ME").last().pct_change()
    bench_m.index = bench_m.index.to_period("M").to_timestamp("M")
    ret = retornos_ativos(g, meta, bench_m, raw / "yahoo_m2019")

    # cobertura: último mês com carteira para a maioria dos fundos (CDA tem defasagem e itens confidenciais)
    cobertura = lt[lt.cnpj.isin(fundos)].groupby("dt").cnpj.nunique()
    mes_ref = cobertura[cobertura >= cobertura.max() * 0.8].index.max()
    # e sem muita posição confidencial: os últimos meses ficam parcialmente ocultos por até 90-180 dias
    _pl = df[df.key == "__PL__"].groupby(["cnpj", "dt"]).vl.sum()
    _cf = df[df.key.str.startswith("CONFID")].groupby(["cnpj", "dt"]).vl.sum()
    _ok = ((_cf / _pl).reindex(_pl.index).fillna(0) < 0.2).groupby(level=1).mean()
    _ok.index = pd.to_datetime(_ok.index).to_period("M").to_timestamp("M")
    _bons = _ok[_ok >= 0.9].index
    if len(_bons):
        mes_ref = min(mes_ref, _bons.max())

    consol = {"meses": [pd.Timestamp(x).strftime("%Y-%m") for x in meses], "mes_ref": pd.Timestamp(mes_ref).strftime("%Y-%m"),
              "cobertura": [int(cobertura.get(x, 0)) for x in meses]}
    alfa_rows = []
    rs_fundo, alfa_rs_fundo = {}, {}
    wl_ref = {}
    sob_mes = {}

    for fid, f in fundos.items():
        d = lt[lt.cnpj == fid]
        if d.empty:
            continue
        piv = d.pivot_table(index="key", columns="dt", values="w", aggfunc="sum").reindex(columns=meses)
        presentes = piv.notna().any(axis=0)
        mm = [c for c in meses if presentes.get(c, False)]
        piv = piv[mm].fillna(0)
        n = len(mm)
        # PL mensal do fundo para valores em R$
        plf = pl.xs(fid, level=0) if fid in pl.index.get_level_values(0) else pd.Series(dtype=float)
        plf = plf.reindex(mm).ffill().bfill()
        cats = meta.cat.reindex(piv.index).fillna("Caixa e outros")
        cat_w = piv.groupby(cats).sum()
        # permanência ponderada
        pres = (piv.abs() > 1e-5).sum(axis=1)
        wmed = piv.mean(axis=1)  # peso médio contando zeros = peso x tempo
        score = wmed.abs()
        top = score.sort_values(ascending=False)
        top = top[~cats.reindex(top.index).isin(["Caixa e outros"]) | (top > 0.02)]
        # até 200 ativos (todos, na maioria dos fundos) para o app poder agrupar e filtrar
        top_keys = list(score[score > 1e-6].sort_values(ascending=False).index[:200])
        # alfa por ativo: peso no fim do mês anterior x (retorno do ativo - benchmark)
        bcode = f.get("bench") or "CDI"
        rb = bench_m[bcode].reindex(mm) if bcode in bench_m else bench_m["CDI"].reindex(mm)
        rcdi = bench_m["CDI"].reindex(mm)
        wprev = piv.shift(1, axis=1)
        ra = ret.reindex(index=piv.index, columns=mm)
        semp = cats.isin(SEM_ALFA)
        contrib = (wprev * ra)
        alfa = (wprev * ra.sub(rb.values, axis=1))
        contrib[semp.values] = np.nan
        alfa[semp.values] = np.nan
        sub = meta["sub"].reindex(piv.index).fillna("Outros")
        a_ativo = alfa.sum(axis=1, min_count=1).dropna()
        c_ativo = contrib.sum(axis=1, min_count=1).dropna()
        cobertura_preco = float((wprev.where(ra.notna()).abs().sum().sum()) / max(1e-9, wprev.abs().sum().sum()))
        def agrupa(by):
            a = alfa.groupby(by).sum(min_count=1).sum(axis=1, min_count=1)
            c = contrib.groupby(by).sum(min_count=1).sum(axis=1, min_count=1)
            w = piv.groupby(by).sum().mean(axis=1)
            return [{"nome": k, "alfa": r4(a.get(k)), "contrib": r4(c.get(k)), "peso": r4(w.get(k))} for k in w.sort_values(ascending=False).index if abs(w.get(k, 0)) > 1e-4]
        # retorno de cada categoria de ativo no fundo, comparado ao benchmark
        cat_ret = {}
        for c in cat_w.index:
            if c in SEM_ALFA:
                continue
            ww = wprev[cats.values == c]
            rr = ra[cats.values == c]
            num = (ww * rr).sum(min_count=1)
            den = ww.where(rr.notna()).sum()
            rc = (num / den.replace(0, np.nan))
            if rc.notna().sum() >= 3:
                cat_ret[c] = lista((1 + rc.fillna(0)).cumprod() - 1)
        best = a_ativo.sort_values()
        asset_list = []
        for k in top_keys:
            mt = meta.loc[k] if k in meta.index else None
            asset_list.append({"k": k, "nome": (mt.nome if mt is not None else k), "cat": cats.get(k), "sub": sub.get(k),
                               "w": lista(piv.loc[k], 5), "meses": int(pres.get(k, 0)), "wmed": r4(wmed.get(k)),
                               "alfa": r4(a_ativo.get(k)), "contrib": r4(c_ativo.get(k))})
        def nm(k):
            return meta.nome.get(k, k) if k in meta.index else k
        cart = {
            "meses": [pd.Timestamp(x).strftime("%Y-%m") for x in mm], "n_ativos": [int((piv[c].abs() > 1e-5).sum()) for c in mm],
            "cat_w": {c: lista(cat_w.loc[c], 5) for c in cat_w.index},
            "ativos": asset_list,
            "perm": [{"nome": nm(k), "cat": cats.get(k), "meses": int(pres[k]), "de": n, "wmed": r4(wmed[k]), "wmax": r4(piv.loc[k].max())}
                     for k in top.index[:60]],
            "alfa_top": [{"nome": nm(k), "cat": cats.get(k), "alfa": r4(v), "contrib": r4(c_ativo.get(k))} for k, v in best.tail(15)[::-1].items()],
            "alfa_bot": [{"nome": nm(k), "cat": cats.get(k), "alfa": r4(v), "contrib": r4(c_ativo.get(k))} for k, v in best.head(15).items()],
            "alfa_cat": agrupa(cats), "alfa_sub": agrupa(sub),
            "cat_ret": cat_ret, "bench_ret": lista((1 + rb.fillna(0)).cumprod() - 1), "cdi_ret": lista((1 + rcdi.fillna(0)).cumprod() - 1),
            "bench": bcode, "cobertura_preco": r4(cobertura_preco, 3),
            "alfa_total": r4(a_ativo.sum()), "contrib_total": r4(c_ativo.sum()),
        }
        fp = web / "funds" / f"{fid}.json"
        if fp.exists():
            j = json.load(open(fp))
            j["cart"] = cart
            consol.setdefault("com_cart", []).append(fid)
            json.dump(j, open(fp, "w"), ensure_ascii=False, separators=(",", ":"))
        # consolidados
        plv = plf.values
        rs = piv.mul(plv, axis=1)
        rs_fundo[fid] = rs
        # alfa em R$ mês a mês (peso do mês anterior x PL do mês), para poder tirar a dupla contagem por mês
        alfa_rs_fundo[fid] = alfa.mul(plv, axis=1)
        for k in alfa.index:
            v = a_ativo.get(k)
            if v is None or pd.isna(v):
                continue
            alfa_rows.append((fid, f["cat"], cats.get(k), sub.get(k), k))
        # sobreposição no mês de referência
        # usa o mês mais recente (até 6 meses antes do mês de referência) em que as posições confidenciais
        # são menos de 10% da carteira; sem isso a parte visível seria renormalizada e distorceria a comparação
        for mm in sorted([m for m in d.dt.unique() if mes_ref - pd.DateOffset(months=6) <= m <= mes_ref], reverse=True):
            dm = d[(d.dt == mm) & ~d.cat.isin(EXCL_SOBREP)]
            conf = dm[dm.key.str.startswith("CONFID")].w.clip(lower=0).sum()
            x = dm[~dm.key.str.startswith("CONFID")].groupby("key").w.sum()
            x = x[x > 0]
            if x.sum() > 0 and conf / (conf + x.sum()) < 0.1:
                wl_ref[fid] = x / x.sum()
                sob_mes[fid] = pd.Timestamp(mm).strftime("%Y-%m")
                break

    # ---------------- dupla contagem: fundos da casa que investem em outros fundos da casa
    # (ex.: previdência que compra cota do fundo aberto). Posições diretas, sem look-through.
    cot = g[g.key.str.startswith("FD:") & g.cnpj.isin(fundos)].copy()
    cot["alvo"] = cot.key.str[3:]
    cot = cot[cot.alvo.isin(fundos) & (cot.alvo != cot.cnpj) & (cot.vl > 0)]
    cot["prev_dono"] = cot.cnpj.map(lambda c: bool(fundos[c].get("prev")))
    dup = cot.groupby(["alvo", "dt"]).vl.sum().unstack().reindex(columns=meses).fillna(0)
    pl_m = pl.unstack().reindex(columns=meses)
    dup_share = (dup / pl_m.reindex(dup.index)).clip(upper=1).fillna(0)

    def consolida(sel, dedup):
        """Visão consolidada (R$) para um conjunto de fundos; dedup tira a parte do PL que é de outro fundo da casa."""
        out = {}
        tc, ars, arows = [], [], []
        for fid in sel:
            rs = rs_fundo[fid]
            fator = 1 - dup_share.loc[fid].reindex(rs.columns).fillna(0).values if (dedup and fid in dup_share.index) else 1
            rs = rs.mul(fator, axis=1)
            cats_f = meta.cat.reindex(rs.index).fillna("Caixa e outros")
            tc.append(rs.groupby(cats_f).sum())
            ars.append(rs)
            ar_f = alfa_rs_fundo[fid].mul(fator, axis=1).sum(axis=1, min_count=1)
            arows.append(ar_f.rename("alfa_rs").to_frame().assign(fcat=fundos[fid]["cat"], cat=cats_f.reindex(ar_f.index).values,
                                                                    sub=meta["sub"].reindex(ar_f.index).fillna("Outros").values))
        tcx = pd.concat(tc).groupby(level=0).sum().reindex(columns=meses).fillna(0)
        out["cat_rs"] = {c: lista(tcx.loc[c], 0) for c in tcx.index}
        ar = pd.concat(ars).groupby(level=0).sum().reindex(columns=meses).fillna(0)
        media = ar.mean(axis=1)
        pres_all = (ar.abs() > 1).sum(axis=1)
        topk = media.sort_values(ascending=False)
        topk = topk[~meta.cat.reindex(topk.index).isin(["Caixa e outros", "Derivativos"]).values & ~topk.index.str.startswith("CONFID")].head(40)
        out["top_ativos"] = [{"nome": meta.nome.get(k, k), "cat": meta.cat.get(k), "rs_med": r4(media[k], 0), "meses": int(pres_all[k]),
                              "rs": lista(ar.loc[k], 0)} for k in topk.index]
        A = pd.concat(arows).dropna(subset=["alfa_rs"])
        A.index.name = "key"
        A = A.reset_index()
        out["alfa_fcat_acat"] = [{"fcat": a, "cat": b, "alfa_rs": r4(v, 0)} for (a, b), v in A.groupby(["fcat", "cat"]).alfa_rs.sum().items()]
        out["alfa_sub"] = [{"sub": s_, "alfa_rs": r4(v, 0)} for s_, v in A.groupby("sub").alfa_rs.sum().sort_values().items() if abs(v) > 1e5]
        aa = A.groupby("key").alfa_rs.sum().sort_values()
        out["alfa_ativos_top"] = [{"nome": meta.nome.get(k, k), "cat": meta.cat.get(k), "alfa_rs": r4(v, 0)} for k, v in aa.tail(20)[::-1].items()]
        out["alfa_ativos_bot"] = [{"nome": meta.nome.get(k, k), "cat": meta.cat.get(k), "alfa_rs": r4(v, 0)} for k, v in aa.head(20).items()]
        w_all = ar.shift(1, axis=1)
        r_all = ret.reindex(index=ar.index, columns=meses)
        cats_all = meta.cat.reindex(ar.index)
        comp = {}
        for c in cats_all.dropna().unique():
            if c in SEM_ALFA:
                continue
            msk = (cats_all == c).values
            num = (w_all[msk] * r_all[msk]).sum(min_count=1)
            den = w_all[msk].where(r_all[msk].notna()).sum()
            rc = num / den.replace(0, np.nan)
            if rc.notna().sum() >= 6:
                comp[c] = lista((1 + rc.fillna(0)).cumprod() - 1)
        out["cat_ret"] = comp
        return out

    todos = list(rs_fundo)
    consol.update(consolida(todos, False))
    consol["modos"] = {
        "excluir": consolida([f for f in todos if not fundos[f].get("prev")], False),
        "juntar": consolida(todos, True),
    }
    consol["bench_ret"] = {b: lista((1 + bench_m[b].reindex(meses).fillna(0)).cumprod() - 1) for b in ["CDI", "IBOV", "IMAB", "IFIX", "SPX", "IPCA"] if b in bench_m}
    # dupla contagem por categoria do fundo investido (para o app descontar do patrimônio agregado)
    dcat = dup.groupby(dup.index.map(lambda i: fundos[i]["cat"])).sum()
    consol["dup"] = {"cat": {c: lista(dcat.loc[c], 0) for c in dcat.index},
                     "fundo": {i: r4(dup.loc[i].replace(0, np.nan).ffill().iloc[-1], 0) for i in dup.index if dup.loc[i].abs().sum() > 0}}

    # sobreposição
    ids = sorted(wl_ref, key=lambda i: -(fundos[i].get("pl") or 0))
    mat = pd.DataFrame(wl_ref).fillna(0)[ids]
    ov = np.zeros((len(ids), len(ids)))
    M = mat.values
    for i in range(len(ids)):
        ov[i] = np.minimum(M[:, [i]], M).sum(axis=0)
    consol["sobrep"] = {"ids": ids, "m": [[int(round(v * 1000)) for v in row] for row in ov], "mes": [sob_mes[i] for i in ids]}
    # espelhos: previdência que replica um fundo aberto da casa (ver espelhos.py)
    esp = consol["espelhos"] = espelhos.detectar(consol["sobrep"], fundos)
    # ativos em comum (para o detalhe de um par): guardamos os 25 maiores de cada fundo
    consol["sobrep_ativos"] = {i: [[meta.nome.get(k, k), r4(v, 4)] for k, v in wl_ref[i].sort_values(ascending=False).head(25).items()] for i in ids}
    consol["sobrep_chaves"] = {i: list(wl_ref[i].sort_values(ascending=False).head(25).index) for i in ids}

    # correlação: retornos semanais dos últimos 104 semanas
    rets = {}
    for fid in fundos:
        fp = web / "funds" / f"{fid}.json"
        if not fp.exists():
            continue
        s = json.load(open(fp))["s"]
        ser = pd.Series(s["cota"], index=pd.to_datetime(s["d"])).dropna()
        w = ser.resample("W-FRI").last().pct_change().dropna()
        w = w[w.index > w.index.max() - pd.Timedelta(weeks=104)]
        if len(w) >= 52:
            rets[fid] = w
    R = pd.DataFrame(rets)
    R = R.loc[:, R.std() > 1e-6]
    C = R.corr(min_periods=40)
    ordem = list(C.columns)
    try:
        from scipy.cluster.hierarchy import linkage, leaves_list
        from scipy.spatial.distance import squareform
        Dm = (1 - C.fillna(0)).clip(lower=0).values
        np.fill_diagonal(Dm, 0)
        ordem = [C.columns[i] for i in leaves_list(linkage(squareform(Dm, checks=False), "average"))]
    except Exception:
        ordem = sorted(ordem, key=lambda i: (fundos[i]["cat"], -(fundos[i].get("pl") or 0)))
    C = C.loc[ordem, ordem]
    consol["corr"] = {"ids": ordem, "m": [[None if pd.isna(v) else int(round(v * 100)) for v in row] for row in C.values], "semanas": int(len(R))}

    json.dump(consol, open(web / "carteiras.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print("ok", len(wl_ref), "fundos com sobreposição;", len(ordem), "na correlação; mês ref", consol["mes_ref"], ";", len(esp), "espelhos")


if __name__ == "__main__":
    main()
