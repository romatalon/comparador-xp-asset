"""Baixa os dados públicos usados pelo comparador para uma pasta local.

Uso: python baixar.py /caminho/dados_brutos [ano_inicial]
"""
import subprocess, sys, zipfile, datetime as dt
from pathlib import Path

CVM = "https://dados.cvm.gov.br/dados"


def get(url, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return
    subprocess.run(["curl", "-s", "-f", "-o", str(dest), url], check=False)


def main(raw, ano0=2021):
    raw = Path(raw)
    hoje = dt.date.today()
    get(f"{CVM}/FI/CAD/DADOS/registro_fundo_classe.zip", raw / "registro_fundo_classe.zip")
    zipfile.ZipFile(raw / "registro_fundo_classe.zip").extractall(raw)
    get(f"{CVM}/FI/CAD/DADOS/cad_fi_hist.zip", raw / "cad_fi_hist.zip")
    zipfile.ZipFile(raw / "cad_fi_hist.zip").extract("cad_fi_hist_taxa_adm.csv", raw)
    zipfile.ZipFile(raw / "cad_fi_hist.zip").extract("cad_fi_hist_taxa_perfm.csv", raw)
    for y in range(ano0, hoje.year + 1):
        for m in range(1, 13):
            if (y, m) > (hoje.year, hoje.month):
                break
            ym = f"{y}{m:02d}"
            get(f"{CVM}/FI/DOC/INF_DIARIO/DADOS/inf_diario_fi_{ym}.zip", raw / "inf" / f"inf_diario_fi_{ym}.zip")
        get(f"{CVM}/FII/DOC/INF_MENSAL/DADOS/inf_mensal_fii_{y}.zip", raw / "fii" / f"inf_mensal_fii_{y}.zip")
    for y in range(ano0 - 2, hoje.year + 1):
        get(f"{CVM}/FI/DOC/EXTRATO/DADOS/extrato_fi_{y}.csv", raw / f"extrato_fi_{y}.csv")
    # lâminas trimestrais dos últimos 3 anos (a mais recente de cada fundo é usada)
    for y in range(hoje.year - 2, hoje.year + 1):
        for m in (1, 4, 7, 10):
            get(f"{CVM}/FI/DOC/LAMINA/DADOS/lamina_fi_{y}{m:02d}.zip", raw / "lam" / f"lamina_fi_{y}{m:02d}.zip")
    # descrições: a última lâmina antes da Resolução 175 (set/2024) cobre a maioria dos fundos da casa
    for ym in ("202406", "202409"):
        get(f"{CVM}/FI/DOC/LAMINA/DADOS/lamina_fi_{ym}.zip", raw / "lam" / f"lamina_fi_{ym}.zip")
    # carteiras mensais (CDA) desde 2019, para a aba Carteiras: até 2022 a CVM publica um arquivo por ano (HIST)
    for y in range(2019, 2023):
        get(f"{CVM}/FI/DOC/CDA/DADOS/HIST/cda_fi_{y}.zip", raw / "cda_hist" / f"cda_fi_{y}.zip")
    for y in range(2023, hoje.year + 1):
        for m in range(1, 13):
            if (y, m) >= (hoje.year, hoje.month):
                break
            get(f"{CVM}/FI/DOC/CDA/DADOS/cda_fi_{y}{m:02d}.zip", raw / "cda" / f"cda_fi_{y}{m:02d}.zip")
    # o mês mais recente do informe diário muda todo dia: baixa de novo
    ym = f"{hoje.year}{hoje.month:02d}"
    (raw / "inf" / f"inf_diario_fi_{ym}.zip").unlink(missing_ok=True)
    get(f"{CVM}/FI/DOC/INF_DIARIO/DADOS/inf_diario_fi_{ym}.zip", raw / "inf" / f"inf_diario_fi_{ym}.zip")


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 2021)
