"""Fundos de previdência que replicam um fundo aberto da casa ("espelhos").

Regra (sobre a sobreposição de carteira já calculada em carteiras.json, com look-through):
  - 85% ou mais da carteira em comum com um fundo aberto: espelho, mesmo com nome diferente;
  - 50% ou mais em comum e nome parecido (tirando as palavras de previdência): espelho.
Fundos FGTS não servem de base, a menos que o nome bata.

Uso avulso (sem refazer carteiras.py): python espelhos.py --web ../web/data
"""
import argparse
import json
import re
import unicodedata
from pathlib import Path

RUIDO = r"\b(XP SEGUROS|XP SEG|SEGUROS|SEG|PREVIDENCIA|PREVIDENCIARIO|PREV|FIFE|FIE|FIC|FIF|FI|DE|DO|DA|EM|COTAS|FUNDOS?|INVESTIMENTOS?|" \
        r"FINANCEIRO|CLASSE|CLASSES|RESPONSABILIDADE|LIMITADA|RESP|LTDA|RENDA|FIXA|MULTIMERCADO|ACOES|CREDITO|PRIVADO|ADVISORY|ICATU|" \
        r"DISTRIBUIDORES|DOMINUS|UNICA|CI|CIC|RF|MULT|FC)\b"


def _toks(nome):
    s = unicodedata.normalize("NFKD", nome.upper()).encode("ascii", "ignore").decode()
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    s = re.sub(RUIDO, " ", s)
    return {t for t in s.split() if len(t) > 1}


def _sim_nome(a, b):
    ta, tb = _toks(a), _toks(b)
    return len(ta & tb) / max(1, len(ta | tb)) if ta and tb else 0.0


def detectar(sobrep, fundos):
    ids, M = sobrep["ids"], sobrep["m"]
    out = []
    for i, pid in enumerate(ids):
        p = fundos.get(pid)
        if not p or not p.get("prev"):
            continue
        cands = []
        for k, bid in enumerate(ids):
            b = fundos.get(bid)
            if k == i or not b or b.get("prev"):
                continue
            ov = M[i][k] / 1000
            sn = _sim_nome(p["nome"], b["nome"])
            if b.get("cat") == "Ações (FGTS)" and sn < 0.5:
                continue
            if ov >= 0.85 or (ov >= 0.5 and sn >= 0.5):
                cands.append((sn >= 0.5, ov + sn, ov, sn, bid))
        if cands:
            _, _, ov, sn, bid = max(cands)
            out.append({"prev": pid, "base": bid, "via": "carteira", "sim": round(ov, 3), "nome": round(sn, 2), "dup_rs": 0})
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--web", required=True)
    a = ap.parse_args()
    web = Path(a.web)
    idx = json.load(open(web / "index.json"))
    fundos = {f["id"]: f for f in idx["fundos"]}
    c = json.load(open(web / "carteiras.json"))
    c["espelhos"] = detectar(c["sobrep"], fundos)
    json.dump(c, open(web / "carteiras.json", "w"), ensure_ascii=False, separators=(",", ":"))
    for e in c["espelhos"]:
        print(f'{e["sim"]:.2f} {e["nome"]:.2f}  {fundos[e["prev"]]["nome"][:50]}  ->  {fundos[e["base"]]["nome"][:50]}')
    print(len(c["espelhos"]), "espelhos")
