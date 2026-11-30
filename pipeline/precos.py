"""Preços de mercado (Yahoo Finance, gratuito) e séries do Banco Central (SGS)."""
import json, subprocess, time, base64, re, unicodedata
import pandas as pd

UA = "Mozilla/5.0 (comparador-fundos)"

def _get(url, tries=3):
    for i in range(tries):
        r = subprocess.run(["curl", "-s", "-m", "60", "-A", UA, url], capture_output=True, text=True)
        if r.stdout.strip():
            try:
                return json.loads(r.stdout)
            except json.JSONDecodeError:
                pass
        time.sleep(1.5 * (i + 1))
    return None

def yahoo(ticker, inicio="2020-12-01"):
    """Série diária de fechamento ajustado (proventos reinvestidos)."""
    p1 = int(pd.Timestamp(inicio).timestamp())
    p2 = int(time.time())
    d = _get(f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?period1={p1}&period2={p2}&interval=1d&events=div")
    try:
        r = d["chart"]["result"][0]
        ts = pd.to_datetime(r["timestamp"], unit="s").normalize()
        ind = r["indicators"]
        adj = ind.get("adjclose", [{}])[0].get("adjclose") or ind["quote"][0]["close"]
        vol = ind["quote"][0].get("volume")
        s = pd.DataFrame({"adj": adj, "close": ind["quote"][0]["close"], "volume": vol}, index=ts)
        s = s[~s.index.duplicated(keep="last")].dropna(subset=["adj"])
        return s
    except Exception:
        return None

def sgs(codigo, inicio="01/12/2020"):
    """Série do SGS/BCB. Consulta em blocos de 10 anos (limite da API)."""
    d = _get(f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json&dataInicial={inicio}")
    df = pd.DataFrame(d)
    df["data"] = pd.to_datetime(df.data, dayfirst=True)
    df["valor"] = pd.to_numeric(df.valor)
    return df.set_index("data").valor

def b3_indice(codigo, inicio="2020-12-01"):
    """Fechamento diário de um índice da B3 (IFIX, IFIL, IDIV, SMLL...), pela estatística pública do site da B3."""
    linhas = {}
    for ano in range(pd.Timestamp(inicio).year, pd.Timestamp.today().year + 1):
        q = base64.b64encode(json.dumps({"index": codigo, "language": "pt-br", "year": str(ano)}).encode()).decode()
        d = _get(f"https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetPortfolioDay/{q}")
        for r in (d or {}).get("results", []):
            for m in range(1, 13):
                v = r.get(f"rateValue{m}")
                if v:
                    try:
                        linhas[pd.Timestamp(ano, m, int(r["day"]))] = float(v.replace(".", "").replace(",", "."))
                    except ValueError:
                        pass
    if not linhas:
        return None
    s = pd.Series(linhas).sort_index()
    return s[s.index >= inicio]


def b3_listados():
    out = []
    for tf in ["ETF", "ETF-RF", "ETF-CRIPTO", "FII"]:
        for pg in range(1, 15):
            j = {"language": "pt-br", "typeFund": tf, "pageNumber": pg, "pageSize": 60}
            p = base64.b64encode(json.dumps(j, separators=(",", ":")).encode()).decode()
            r = _get(f"https://sistemaswebb3-listados.b3.com.br/fundsListedProxy/Search/GetListFunds/{p}")
            res = (r or {}).get("results", [])
            if not res:
                break
            for x in res:
                x["tf"] = tf
            out += res
    return out

def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().upper()
    s = re.sub(r"RESPONSABILIDADE LIMITADA|RESP\.? LIMITADA|FUNDO DE INVESTIMENTO IMOBILIARIO|FII|CLASSE DE INDICE|FUNDO DE INDICE|INVESTIMENTO NO EXTERIOR|[^A-Z0-9]", " ", s)
    return " ".join(s.split())
