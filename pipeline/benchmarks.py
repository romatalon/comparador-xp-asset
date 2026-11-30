"""Benchmarks: índices diários em base 1, todos em reais."""
import pandas as pd
import precos

# código -> (nome exibido, como obter, observação de fonte)
DEFS = {
    "CDI": ("CDI", "sgs:12", "Banco Central (SGS 12)"),
    "IPCA": ("IPCA", "sgs:433", "Banco Central (SGS 433), mensal distribuído nos dias úteis"),
    "DOLAR": ("Dólar (PTAX)", "sgs:1", "Banco Central (SGS 1)"),
    "IBOV": ("Ibovespa", "y:^BVSP", "B3 via Yahoo Finance (índice de preço)"),
    "IMAB": ("IMA-B", "y:IMAB11.SA", "aproximado pelo ETF IMAB11 (iShares), líquido da taxa do ETF"),
    "IMAB5": ("IMA-B 5", "y:B5P211.SA", "aproximado pelo ETF B5P211 (It Now)"),
    "IRFM": ("IRF-M", "y:IRFM11.SA", "aproximado pelo ETF IRFM11 (It Now)"),
    "IFIX": ("IFIX", "b3:IFIX", "B3, índice oficial (retorno total)"),
    "IFIXL": ("IFIX-L", "b3:IFIL", "B3, índice oficial (retorno total, FIIs mais líquidos)"),
    "SMLL": ("Small caps (SMLL)", "y:SMAL11.SA", "aproximado pelo ETF SMAL11 (iShares)"),
    "IDIV": ("Dividendos (IDIV)", "y:DIVO11.SA", "aproximado pelo ETF DIVO11 (It Now)"),
    "SPX": ("S&P 500 em reais", "usd:^SP500TR", "S&P 500 Total Return (Yahoo) x PTAX"),
    "NDX": ("Nasdaq-100 em reais", "usd:^NDX", "Nasdaq-100 preço (Yahoo) x PTAX"),
    "OURO": ("Ouro em reais", "usd:GC=F", "ouro futuro COMEX (Yahoo) x PTAX"),
    "PRATA": ("Prata em reais", "usd:SI=F", "prata futuro COMEX (Yahoo) x PTAX"),
    "BTC": ("Bitcoin em reais", "usd:BTC-USD", "Yahoo x PTAX"),
    "ETH": ("Ethereum em reais", "usd:ETH-USD", "Yahoo x PTAX"),
    "CHINA": ("Ações China em reais", "usd:MCHI", "aproximado pelo ETF MCHI (iShares) x PTAX"),
    "ACWI": ("Ações globais em reais", "usd:ACWI", "aproximado pelo ETF ACWI (iShares) x PTAX"),
    "USTECH": ("Tecnologia EUA em reais", "usd:IXN", "aproximado pelo ETF IXN (iShares) x PTAX"),
    "USAGG": ("Títulos EUA em reais", "usd:AGG", "aproximado pelo ETF AGG (iShares) x PTAX"),
}


def carregar(inicio="2020-12-01"):
    out = {}
    cdi = precos.sgs(12)
    out["CDI"] = (1 + cdi / 100).cumprod()
    ptax = precos.sgs(1)
    out["DOLAR"] = ptax / ptax.iloc[0]
    ipca = precos.sgs(433)  # mensal, % no mês, datado no dia 1
    dias = cdi.index
    fat = pd.Series(index=dias, dtype=float)
    for d, v in ipca.items():
        mask = (dias.year == d.year) & (dias.month == d.month)
        n = mask.sum()
        if n:
            fat[mask] = (1 + v / 100) ** (1 / n)
    out["IPCA"] = fat.fillna(1).cumprod()
    for k, (_, src, _) in DEFS.items():
        if k in out:
            continue
        kind, t = src.split(":", 1)
        if kind == "b3":
            s = precos.b3_indice(t, inicio)
            if s is not None:
                out[k] = s
            continue
        s = precos.yahoo(t, inicio)
        if s is None:
            continue
        s = s.adj
        if kind == "usd":
            px = ptax.reindex(s.index.union(ptax.index)).ffill().reindex(s.index)
            s = s * px
        out[k] = s.dropna()
    df = pd.DataFrame(out).sort_index()
    df = df[df.index >= inicio]
    return df
