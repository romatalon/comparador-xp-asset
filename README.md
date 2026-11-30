# Comparador XP Asset

Painel web estático que compara os fundos abertos, fundos de previdência, ETFs (Trend) e FIIs listados
geridos pela XP Asset contra seus benchmarks e o CDI, com linha do tempo diária desde janeiro de 2021,
custos e receita estimada da gestora. Só usa dados públicos e gratuitos.

> **Aviso:** a receita da gestora é uma **estimativa** feita com taxa de administração e de performance.
> Não é número divulgado pela XP Asset. Receita não é lucro: custos da gestora não são públicos.

## O que tem no app

Menu: Visão geral, Fundos (Lista e Comparar), Análises (Conclusões, Carteiras, Sobreposição, Correlação, Termômetro)
e Receita da gestora;
Metodologia fica no link ao lado da busca. A busca no topo leva a qualquer fundo de qualquer aba. Toda tabela tem um
botão "Baixar CSV" (separador ponto e vírgula).

- **Visão geral:** destaques das Conclusões, patrimônio por categoria ao longo do tempo, captação líquida mensal,
  mapa do patrimônio, custo contra resultado, risco contra retorno, quem bateu o benchmark.
- **Conclusões:** leituras automáticas recalculadas a cada atualização: fundos com a mesma proposta e riscos muito
  diferentes, fundos com muita carteira em comum, mesma carteira com taxa diferente, fundos abaixo do benchmark em
  12 e 36 meses, mais risco que o CDI com menos retorno, taxa alta sem resultado, estratégias diferentes que andam
  juntas, para onde vai o dinheiro, receita concentrada, fundos pequenos demais e o melhor risco-retorno por categoria.
  Organizadas em cinco blocos que abrem e fecham: Produtos parecidos, Desempenho, Liquidez e prazos, Dinheiro e
  cotistas, Gestora. Liquidez e prazos traz a distribuição do patrimônio por prazo de resgate (cotização mais
  pagamento, em dias úteis), se prazo longo paga retorno extra dentro de cada categoria, fundos de prazo longo sem
  prêmio e pares com a mesma carteira e prazo diferente.
- **Fundos:** tabela filtrável e ordenável (patrimônio, taxas, retornos, volatilidade, pior queda, Sharpe, captação,
  prazo de resgate, receita estimada), 50 por página, com opção de agrupar por categoria e de mostrar a descrição
  (que também aparece ao parar o mouse no nome); busca também pela descrição.
- **Página de cada fundo:** "Sobre o fundo" (objetivo e política da lâmina, público, classe de risco, aplicação
  mínima, prazos de resgate, limites, classificação ANBIMA), cota base 100 contra benchmark e CDI com zoom e períodos (1, 2, 3, 5 anos, tudo), retorno por
  janela, drawdown, retorno móvel de 12 meses, volatilidade móvel, retorno anual, diferença mensal contra o benchmark,
  patrimônio e cotistas, captação mensal, receita estimada mensal, dividend yield (FIIs), mapa de calor mês a mês e ficha.
- **Página do fundo, Relações com outros fundos:** em quais leituras das Conclusões o fundo aparece, os quatro
  fundos com mais carteira em comum e os quatro mais correlacionados (com atalho para comparar) e um resumo da carteira.
- **Comparar:** até 6 produtos e qualquer índice, lado a lado. Com exatamente dois, mostra o embate: carteira em comum,
  correlação, dias em que um rendeu mais, tabela com o melhor de cada linha, patrimônio e cotistas. Os botões
  "Comparar os dois" das Conclusões abrem esta tela.
- **Receita da gestora:** controles para a parte da taxa que fica com a gestora, receita por categoria, por CNPJ de
  gestora, taxa média ponderada, receita anual e ranking.
- **Carteiras:** composição declarada à CVM (CDA) mês a mês desde jan/2019. Quatro visões: toda a gestora (onde está
  o dinheiro, as 25 maiores posições mês a mês, retorno por tipo de ativo contra índices, alfa por tipo de ativo,
  subcategoria e categoria do fundo, ativos que mais somaram e tiraram), por fundo (composição, mapa ativo a ativo,
  permanência ponderada pelo tempo, alfa por ativo/tipo/subcategoria contra o benchmark do fundo), sobreposição
  (mapa, comparação de dois fundos, pares parecidos, grupos de fundos com a mesma carteira) e correlação (mapa
  agrupado, pares que andam juntos com carteiras diferentes, pares que se compensam). Filtro de fundos: escolha de 2 a
  60 fundos para somar as carteiras deles, ver quem tem cada ativo e restringir sobreposição e correlação a eles.
  Os gráficos de composição e de maiores posições ao longo do tempo podem ser vistos como áreas/mapa de calor ou
  como Ribbon (colunas por semestre ou trimestre, maior no topo, faixas ligando o mesmo item).
- **Filtro de período** (barra no topo): vale para as linhas do tempo da visão geral e da receita, para as carteiras,
  para a sobreposição (fim de ano mais próximo do fim do período, ou o mês de referência) e para a correlação
  (semanas do período; a série de cotas começa em 2021). Retornos de 12/36 meses e taxas seguem nas janelas fixas.
- **Termômetro:** nota de aceitação (cotistas e captação, CVM) e de atenção (volume em bolsa de ETFs e FIIs, e
  Google Trends se houver CSV exportado à mão), ranking, aceitação contra desempenho e séries por produto.
- **Metodologia e exclusões:** fontes, fórmulas e a lista completa do que ficou de fora, fundo a fundo.

## Universo

Classes em funcionamento no cadastro RCVM 175 da CVM cujo gestor é um dos CNPJs da XP Asset:

| Gestor | CNPJ |
| --- | --- |
| XP Gestão de Recursos | 07.625.200/0001-89 |
| XP Vista Asset Management | 16.789.525/0001-98 |
| XP Allocation Asset Management (inclui ETFs Trend) | 37.918.829/0001-88 |

O site da XP Asset recusa acesso automatizado, então a grade foi montada pelo gestor registrado na CVM, não pela
lista do site. Resultado: **244 produtos, R$ 142 bi** (86 renda fixa, 43 ações, 41 previdência, 36 multimercado,
27 ETFs, 6 FIIs, 3 FMP-FGTS, 2 cambiais).

### Previdência e fundos fechados: o que entrou

- **Previdência:** entram os FIE/FIFE geridos pela XP Asset (nomes com "Prev" ou "XP Seguros"). São exclusivos da
  seguradora por regra, mas são vendidos ao público dentro de PGBL/VGBL. A taxa de carregamento e a do plano não entram.
- **FIIs listados na B3:** retorno pelo preço de mercado com proventos reinvestidos; patrimônio, cotistas,
  dividend yield e despesa de taxa de administração pelo informe mensal da CVM.

## O que NÃO foi usado e por quê

Classes ligadas a CNPJs com "XP" no nome do gestor que ficaram de fora (patrimônio do cadastro da CVM):

| Motivo | Classes | Patrimônio |
| --- | --- | --- |
| Gestor fora da XP Asset: XP Investimentos CCTVM (veículos de crédito para investidor profissional, FIDCs e FIPs) | 21.0 | R$ 94,1 bi |
| Fundo master: só recebe dinheiro dos fundos feeder (já incluídos); evitaria contar em dobro | 46.0 | R$ 59,8 bi |
| Gestor fora da XP Asset: XP Advisory (gestão de patrimônio/consultoria; quase tudo exclusivo de clientes) | 346.0 | R$ 52,3 bi |
| Gestor fora da XP Asset: XP Vida e Previdência (FIEs de previdência com gestão de terceiros: Kinea, ARX, AZ Quest etc.) | 105.0 | R$ 41,4 bi |
| Fundo exclusivo de um cliente, fechado ao público | 34.0 | R$ 12,2 bi |
| FII sem negociação em bolsa (oferta restrita), sem preço de mercado | 22.0 | R$ 9,9 bi |
| FIDC: oferta restrita/profissional e cotas sênior/subordinada sem cota pública comparável | 46.0 | R$ 8,7 bi |
| FIP: cota contábil e trimestral, sem marcação diária comparável | 30.0 | R$ 8,1 bi |
| Restrito a investidor profissional (veículo de carteira, não é produto de prateleira) | 25.0 | R$ 6,6 bi |
| Gestor fora da XP Asset: XP PE Gestão (private equity, FIP) | 3.0 | R$ 3,7 bi |
| Gestor fora da XP Asset: XP Sports Asset (fundo exclusivo) | 2.0 | R$ 0,6 bi |
| FIF fechado sem cota diária comparável (em geral crédito estruturado/infra de oferta restrita) | 2.0 | R$ 0,4 bi |
| Gestor fora da XP Asset: XP Serviços Financeiros DTVM (administração fiduciária) | 4.0 | R$ 0,2 bi |
| Informe diário parado há mais de 45 dias ou com menos de 20 dias de histórico | 4.0 | R$ 0,2 bi |
| Sem histórico de preço para REAL11 no Yahoo Finance | 1.0 | R$ 0,0 bi |
| ETF sem ticker encontrado na B3 | 1.0 | R$ 0,0 bi |
| Sem histórico de preço para XF3511 no Yahoo Finance | 1.0 | R$ 0,0 bi |
| Sem histórico de preço para XBIB11 no Yahoo Finance | 1.0 | R$ 0,0 bi |
| Sem histórico de preço para XBB511 no Yahoo Finance | 1.0 | R$ 0,0 bi |
| FIAGRO: informe próprio da CVM ainda não integrado nesta versão | 10.0 | R$ 0,0 bi |

Observações:
- **Fundos master** ficaram de fora para não contar o mesmo dinheiro duas vezes; os fundos que o investidor compra
  (feeders/FICs) estão incluídos.
- **XP Vida e Previdência** aparece na CVM como gestora de FIEs que aplicam em gestoras de terceiros (Kinea, ARX, AZ
  Quest, SPX etc.). Não são produtos da XP Asset.
- **XP Advisory** e **XP Investimentos CCTVM** são outras empresas do grupo, com fundos exclusivos e veículos para
  investidor profissional.
- **ETFs** não entregam informe diário à CVM: entram pelo preço na B3, sem série de patrimônio e sem taxa nos dados
  abertos. Por isso não têm receita estimada nesta versão.

## Fontes

| Dado | Fonte |
| --- | --- |
| Cadastro, gestor, classificação | CVM, `registro_fundo_classe.zip` |
| Cota, patrimônio, captação, resgate, cotistas (diário) | CVM, informe diário `inf_diario_fi_AAAAMM.zip` |
| Taxa de administração e performance | CVM, lâmina mensal, extrato anual e histórico do cadastro (a mais recente vence) |
| FIIs (patrimônio, cotistas, despesa de taxa, dividend yield) | CVM, informe mensal de FII |
| Tickers de ETFs e FIIs | B3, busca de fundos listados |
| Preços de ETFs, FIIs e índices | Yahoo Finance (gratuito) |
| CDI, IPCA, PTAX | Banco Central, SGS (séries 12, 433 e 1) |
| Carteiras mensais | CVM, composição e diversificação das aplicações `cda_fi_AAAAMM.zip` (blocos 1 a 8, confidenciais e PL) |

Benchmarks aproximados por ETF quando o índice não é público de graça: IMA-B (IMAB11), IMA-B 5 (B5P211), IRF-M (IRFM11),
small caps (SMAL11), dividendos (DIVO11), ações China (MCHI), ações globais (ACWI), tecnologia EUA
(IXN), títulos EUA (AGG). IFIX e IFIX-L vêm direto da B3 (estatística diária pública do índice). Índices em dólar são
convertidos pela PTAX. Na página de cada fundo dá para trocar o benchmark por qualquer um desses índices ("Comparar
com"); a escolha fica salva no navegador.

## Metodologia

- **Retorno:** cota líquida de taxas. Janelas de 1, 3, 6, 12, 24, 36, 60 meses, no ano e desde o início.
  Subclasses: cota da maior subclasse, patrimônio e fluxos somados.
- **Risco:** volatilidade anualizada dos retornos diários (raiz de 252), pior queda a partir do pico, Sharpe em 12
  meses contra o CDI.
- **Benchmark:** escolhido pelo mandato (nome, classificação ANBIMA/CVM e parâmetro da taxa de performance). O CDI
  aparece sempre ao lado.
- **Receita de administração:** patrimônio diário × taxa anual ÷ 252, somado por mês.
- **Receita de performance:** semestral (jun/dez), taxa × excedente bruto sobre o parâmetro × patrimônio médio do
  semestre, só acima da marca d'água relativa. Simplificação; cada regulamento tem regra própria.
- **FIIs:** despesa com taxa de administração informada mensalmente × patrimônio.
- **Fundos com taxa zero porque a cobrança é no master:** usamos a despesa total da lâmina.
- **Parte da gestora:** controle no app (padrão 50% da administração, 100% da performance). O resto fica com
  administrador, custodiante e distribuidor.
- **Limpeza de preços do Yahoo:** remove pontos fora da curva (mais de 40% da mediana de 11 dias) e corrige
  desdobramentos não ajustados.

### Carteiras (aba Carteiras)

- **Chave do ativo entre meses:** título público pelo ISIN, cota de fundo pelo CNPJ, ação e derivativo pelo código,
  título bancário e crédito privado pelo CNPJ do emissor + tipo + vencimento, exterior pelo código ou descrição.
- **Peso:** valor de mercado / patrimônio. Vendidos, opções lançadas e valores a pagar entram negativos. Fundos da casa
  que investem em outros fundos da casa são abertos até 3 níveis (look-through).
- **Permanência:** meses presentes e peso médio no período, contando zero nos meses ausentes.
- **Retorno do ativo:** preço unitário implícito (valor / quantidade, mediana entre os fundos). Ações e BDRs pelo preço
  ajustado do Yahoo. NTN-B (2,9563% ao semestre) e NTN-F (4,8809%) somam o cupom no mês de pagamento. Crédito e
  títulos bancários descartam meses com queda acima de 1,5% (juros e amortização) ou alta acima de 15%. Compromissadas
  rendem CDI.
- **Alfa:** peso no fim do mês anterior × (retorno do ativo − benchmark do fundo). Em reais, × patrimônio.
  Aproximado: não vê operações dentro do mês, custos e taxas.
- **Sobreposição:** soma do menor peso entre dois fundos, ativo a ativo, sem caixa, compromissadas, derivativos e
  posições confidenciais. Usa o último mês em que 90% dos fundos tinham menos de 20% em confidencial; fundos ainda com
  10% ou mais em confidencial usam a carteira mais recente sem isso (até 6 meses antes).
- **Correlação:** retornos semanais da cota nas últimas 104 semanas, ordenados por agrupamento hierárquico.

### Previdência: incluir, excluir ou juntar

Um seletor no topo do app vale para todas as abas (menos Comparar, onde você escolhe os fundos):
- **Incluir:** todos os produtos, cada um com o próprio patrimônio.
- **Excluir:** os fundos de previdência saem de todas as análises, inclusive da visão consolidada das carteiras.
- **Juntar com o fundo espelho:** um fundo de previdência que replica um fundo aberto da casa entra junto dele. É espelho
  quando aplica 50% ou mais do patrimônio em cotas do fundo aberto, ou quando a carteira aberta até o ativo final tem 85%
  ou mais em comum com ele. Neste modo, o dinheiro de um fundo da casa aplicado em outro fundo da casa (o espelho que
  compra cota do fundo aberto, por exemplo) é descontado do patrimônio agregado e da visão consolidada das carteiras,
  para não ser contado duas vezes.

### Termômetro

Cada sinal vira percentil (0 a 100) entre os produtos; a nota é a média dos percentis disponíveis (mínimo de 2).
Aceitação: cotistas em 12 e 3 meses (base de 100 cotistas ou mais), captação de 12 e 3 meses / patrimônio (base de
R$ 10 mi ou mais), fração de meses com captação positiva. Atenção: volume financeiro diário em bolsa nos últimos 3
meses, aceleração contra 12 meses, fração de pregões com volume acima do dobro da mediana, e Google Trends se houver
CSV em `raw/social/` (trends.google.com > Explorar > baixar CSV, com o ticker ou nome como termo). Comentários de redes
sociais e reclamações não entram nesta versão, que não usa APIs.

## Como abrir

Online, depois de ligar o GitHub Pages (Settings > Pages > Deploy from a branch > main / root): https://romatalon.github.io/comparador-xp-asset/
No computador: baixe o repositório, rode `python -m http.server` dentro de `web/` e abra http://localhost:8000.
Abrir o `index.html` direto do disco não funciona, porque o navegador bloqueia a leitura dos arquivos de `data/`.

## Como atualizar

```bash
pip install -r requirements.txt
cd pipeline
python baixar.py /tmp/dados_xp            # ~800 MB, CVM dados abertos
python build.py --raw /tmp/dados_xp --out ../web/data
python carteiras.py --raw /tmp/dados_xp --web ../web/data    # depois do build; apague cda_xp.parquet para reler a CDA
python termometro.py --raw /tmp/dados_xp --web ../web/data
python espelhos.py --web ../web/data          # opcional, já roda dentro de carteiras.py
python historico.py --web ../web/data --raw /tmp/dados_xp   # filtros de período/fundos e índices diários (bench.json)
python descricoes.py --raw /tmp/dados_xp --web ../web/data   # lâminas baixadas por baixar.py
```

Descrições: a CVM publica as lâminas em `FI/DOC/LAMINA/DADOS/lamina_fi_AAAAMM.zip`. Depois da Resolução 175 (out/2024)
quase nenhuma classe da XP aparece nesses arquivos, por isso o pipeline usa a última lâmina de cada fundo (a maioria de
set/2024) e, para quem não tem lâmina (cerca de metade), monta um resumo com a classificação ANBIMA do cadastro e a
última carteira, marcado como gerado.

Depois publique a pasta `web/` (é um site estático: `index.html`, `app.js` e `data/`). Para testar localmente:
`python -m http.server` dentro de `web/`. O `index.html` é um fragmento (o publicador de Artifacts adiciona o
`<html>`); navegadores abrem normalmente assim mesmo.

## Estrutura

```
pipeline/
  baixar.py       baixa os dados públicos
  universo.py     seleciona os fundos da XP Asset e registra o motivo de cada exclusão
  informe.py      extrai o informe diário dos CNPJs selecionados
  taxas.py        junta taxas de lâmina, extrato e cadastro
  precos.py       Yahoo Finance, Banco Central e lista de fundos listados da B3
  benchmarks.py   índices de referência em reais
  build.py        métricas, receita estimada e JSONs do app
  cda.py          lê e normaliza as carteiras mensais (CDA)
  carteiras.py    pesos, permanência, alfa, sobreposição e correlação (data/carteiras.json e campo cart dos fundos)
  termometro.py   termômetro de aceitação e atenção (data/termometro.json)
  espelhos.py     previdências que replicam um fundo aberto (modo "juntar")
  historico.py    retornos semanais e sobreposição por fim de ano (data/historico.json)
  descricoes.py   descrição e prazo de resgate de cada produto: lâmina, extrato, cadastro, informe de FII (data/descricoes.json)
web/
  index.html, app.js (ECharts 5.5)
  data/index.json, data/carteiras.json, data/termometro.json, data/historico.json, data/descricoes.json,
  data/funds/<CNPJ>.json
```

## Limitações conhecidas

- ETFs sem taxa e sem patrimônio histórico nos dados abertos (sem receita estimada).
- 91 produtos sem taxa de administração nos dados abertos da CVM (fundos novos sem lâmina ou extrato); aparecem como "n/d".
- Taxa de performance estimada de forma simplificada.
- Não é recomendação de investimento.
