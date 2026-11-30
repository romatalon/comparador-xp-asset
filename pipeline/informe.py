"""Extrai do informe diário da CVM (zips mensais) as linhas dos CNPJs do universo."""
import glob, io, re, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
import pandas as pd

def _digits(s):
    return s.str.replace(r"\D", "", regex=True)

def _ler(args):
    path, cnpjs = args
    with zipfile.ZipFile(path) as z:
        name = z.namelist()[0]
        df = pd.read_csv(z.open(name), sep=";", dtype=str, encoding="latin1")
    col = "CNPJ_FUNDO_CLASSE" if "CNPJ_FUNDO_CLASSE" in df.columns else "CNPJ_FUNDO"
    df["cnpj"] = _digits(df[col])
    df = df[df.cnpj.isin(cnpjs)]
    if "ID_SUBCLASSE" not in df.columns:
        df["ID_SUBCLASSE"] = ""
    out = df[["cnpj", "ID_SUBCLASSE", "DT_COMPTC", "VL_QUOTA", "VL_PATRIM_LIQ", "CAPTC_DIA", "RESG_DIA", "NR_COTST"]].copy()
    return out

def extrair(dir_zips, cnpjs, saida):
    files = sorted(glob.glob(f"{dir_zips}/inf_diario_fi_*.zip"))
    with ProcessPoolExecutor(6) as ex:
        parts = list(ex.map(_ler, [(f, set(cnpjs)) for f in files]))
    df = pd.concat(parts, ignore_index=True)
    df["ID_SUBCLASSE"] = df.ID_SUBCLASSE.fillna("")
    for c in ["VL_QUOTA", "VL_PATRIM_LIQ", "CAPTC_DIA", "RESG_DIA", "NR_COTST"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["DT_COMPTC"] = pd.to_datetime(df.DT_COMPTC)
    df = df.drop_duplicates(["cnpj", "ID_SUBCLASSE", "DT_COMPTC"], keep="last")
    df.to_parquet(saida)
    return df
