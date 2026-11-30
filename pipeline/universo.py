"""Monta o universo de fundos geridos pela XP Asset a partir do cadastro da CVM (RCVM 175)."""
import re
import pandas as pd

GESTORES_XP_ASSET = {
    "07625200000189": "XP Gestão de Recursos",
    "16789525000198": "XP Vista Asset Management",
    "37918829000188": "XP Allocation Asset Management",
}
# Outros CNPJs com "XP" no nome do gestor que NÃO entram (motivo vai para o aviso)
GESTORES_FORA = {
    "15289957000177": "XP Advisory (gestão de patrimônio/consultoria; quase tudo exclusivo de clientes)",
    "02332886000104": "XP Investimentos CCTVM (veículos de crédito para investidor profissional, FIDCs e FIPs)",
    "29408732000105": "XP Vida e Previdência (FIEs de previdência com gestão de terceiros: Kinea, ARX, AZ Quest etc.)",
    "05389174000101": "XP Serviços Financeiros DTVM (administração fiduciária)",
    "36445381000160": "XP PE Gestão (private equity, FIP)",
    "19395898000172": "XP Sports Asset (fundo exclusivo)",
}
PREV_RE = re.compile(r"\bPREV|PREVIDENCI|\bFIE\b|\bFIFE\b|XP SEG", re.I)
MASTER_RE = re.compile(r"M[AÁ]STER", re.I)
ETF_RE = re.compile(r"\bETF\b|CLASSE DE [ÍI]NDICE", re.I)


def digits(s):
    return re.sub(r"\D", "", str(s or ""))


def montar(dir_raw):
    f = pd.read_csv(f"{dir_raw}/registro_fundo.csv", sep=";", encoding="latin1", dtype=str)
    c = pd.read_csv(f"{dir_raw}/registro_classe.csv", sep=";", encoding="latin1", dtype=str)
    f["cnpj_gestor"] = f.CPF_CNPJ_Gestor.map(digits)
    xp = f[f.cnpj_gestor.isin(list(GESTORES_XP_ASSET) + list(GESTORES_FORA))]
    m = c.merge(xp[["ID_Registro_Fundo", "cnpj_gestor", "CNPJ_Fundo", "Tipo_Fundo"]], on="ID_Registro_Fundo")
    m = m[m.Situacao.fillna("").str.contains("Funcionamento")].copy()
    m["cnpj_classe"] = m.CNPJ_Classe.map(digits)
    m["cnpj_fundo"] = m.CNPJ_Fundo.map(digits)
    m["pl"] = pd.to_numeric(m.Patrimonio_Liquido, errors="coerce")
    nome = m.Denominacao_Social.fillna("")
    m["is_prev"] = nome.str.contains(PREV_RE)
    m["is_etf"] = nome.str.contains(ETF_RE)
    m["is_master"] = nome.str.contains(MASTER_RE)
    tipo = m.Tipo_Classe.fillna("")
    m["tipo"] = tipo.str.replace("Classes de Cotas de Fundos ", "", regex=False)

    motivo = pd.Series("", index=m.index)
    fora_g = ~m.cnpj_gestor.isin(GESTORES_XP_ASSET)
    motivo[fora_g] = "Gestor fora da XP Asset: " + m.cnpj_gestor.map(GESTORES_FORA).fillna("")
    sem = motivo == ""
    motivo[sem & m.tipo.eq("FIP")] = "FIP: cota contábil e trimestral, sem marcação diária comparável"
    motivo[sem & m.tipo.eq("FIDC")] = "FIDC: oferta restrita/profissional e cotas sênior/subordinada sem cota pública comparável"
    motivo[sem & m.tipo.eq("FIAGRO")] = "FIAGRO: informe próprio da CVM ainda não integrado nesta versão"
    sem = motivo == ""
    motivo[sem & m.is_master] = "Fundo master: só recebe dinheiro dos fundos feeder (já incluídos); evitaria contar em dobro"
    sem = motivo == ""
    excl = m.Exclusivo.eq("S")
    motivo[sem & excl & ~m.is_prev] = "Fundo exclusivo de um cliente, fechado ao público"
    sem = motivo == ""
    prof = m.Publico_Alvo.eq("Profissional")
    motivo[sem & prof & ~m.is_prev & ~m.is_etf & m.tipo.eq("FIF")] = "Restrito a investidor profissional (veículo de carteira, não é produto de prateleira)"
    sem = motivo == ""
    motivo[sem & m.tipo.eq("FIF") & m.Forma_Condominio.eq("Fechado")] = "FIF fechado sem cota diária comparável (em geral crédito estruturado/infra de oferta restrita)"
    m["motivo_exclusao"] = motivo
    m["gestor"] = m.cnpj_gestor.map({**GESTORES_XP_ASSET, **GESTORES_FORA})
    return m


if __name__ == "__main__":
    import sys
    m = montar(sys.argv[1])
    inc = m[m.motivo_exclusao == ""]
    print(len(m), "classes XP;", len(inc), "incluídas")
    print(inc.groupby(["tipo", "is_prev", "is_etf"]).size())
    print(m[m.motivo_exclusao != ""].motivo_exclusao.str[:60].value_counts())
