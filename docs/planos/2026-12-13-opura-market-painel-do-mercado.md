# ÒPURA Market — aba "📈 Painel do mercado"

## Pedido original

Sessão de 13/12/2026 (Claude Code, VSCode):

> crie uma tela com dashcard com analises das mais variadas com os dados que temos coletados.
> Sugira

Respostas às perguntas da sugestão (mesma sessão):

- Análises: "Preço e tipologia", "Oportunidades", "Tempo no ar e fontes", "Qualidade dos dados", e:
  > Pesquise na interna todas as metricas utilizadas com foco em viabilidade de empreendimentos imobiliairios.
  > pesquise também as feitos pelo FIP/Zap
- Local: "Aba nova (Recomendado)".

O plano foi aprovado no plan mode em 13/12/2026.

### Pedido posterior (mesma sessão, 13/12/2026, depois do #1059)

> Pontos para você saber:
> 1. Limite de 1.000 anúncios: Corrigir com paginacao
> 2. Duplicados da Planilha Importada: identificar itens duplicados e perguntar o usuário quer remover
> 3. Segunda etapa, ainda não feita: iniciar

## O que a pesquisa trouxe e como entra

| Métrica de mercado | Fonte | Com os nossos dados |
|---|---|---|
| R$/m² **mediano por estrato** (bairro × tipo × dormitórios); a média ponderada é feita só depois | FipeZap (descrição do BCB, 2011) | ✅ base de todos os cards de preço |
| Variação do preço no tempo | FipeZap | ⏳ Fase 2: precisa de foto mensal |
| Rentabilidade = aluguel ÷ venda | FipeZap | ❌ não coletamos aluguel |
| Tempo de oferta: anúncio com mais de 90 dias tende a ter desconto maior | Pesquisa FipeZap, 3º tri/2025 | ✅ faixas de dias no ar (só a Sul Minas publica a data) |
| Desconto ou redução do preço anunciado | FipeZap / DataZap | ⏳ Fase 2: não guardamos o preço anterior |
| Velocidade de vendas (VSO = vendas ÷ oferta) e meses de estoque | Viabilidade (FGV, Sienge) | ✅ aproximada: o anúncio que sai do ar ganha `removed_at`; é dita como estimativa |
| Preço de venda × custo (CUB) e valor do terreno (método involutivo) | Viabilidade / IBAPE | ✅ venda ÷ CUB via `cubDoPadrao`; R$/m² do terreno ao lado do de casa e apartamento |
| Produto típico: dormitórios, área e ticket | Estudos de mercado | ✅ |

Fontes:
- https://downloads.fipe.org.br/indices/fipezap/fipezap-202512-residencial-venda-pub.pdf
- https://www.bcb.gov.br/htms/relinf/port/2011/03/ri201103b3p.pdf
- https://www.infomoney.com.br/?p=3103082
- https://www.suno.com.br/artigos/vso/?noamp=mobile
- https://sienge.com.br/wp-content/uploads/2025/01/guia-estudo-de-viabilidade.pdf

## Dados (banco, 13/12/2026)

- Uma cidade e 810 anúncios ativos: Terreno 412, Casa 226, Apartamento 144, Outro 17, Comercial 11.
- Cobertura dos campos:
  - R$/m²: ~98 %;
  - bairro: ~62 % (é o que falta nos 279 da Sul Minas, que estão sendo preenchidos à mão);
  - padrão construtivo: ~44 %;
  - condomínio: só 2 anúncios (fica fora).
- Os 28 anúncios com "preço oculto na fonte" **têm preço real**, lido dos dados da página.
  Por isso entram nas contas; o card de qualidade só informa quantos são.
  O plano aprovado dizia para excluí-los: corrigido depois de conferir o banco.
- Nenhum anúncio saiu do ar até agora, então o card de velocidade nasce vazio e explica o porquê.

**Regras de cálculo:**
- Nunca misturar tipos de imóvel no R$/m².
- Usar sempre a mediana.
- Grupo com menos de 5 anúncios aparece como "amostra pequena".

## Fase 1: o painel (sem migration, sem deploy de função)

Cada item traz o que muda e, na linha "Pronto", como sei que terminou.

- [x] **`utils/opuraMarketPainel.ts`** (novo, funções puras): mediana e percentil, filtros,
  resumo, por bairro, faixas de preço, produto típico, faixas de área do terreno, padrão,
  viabilidade por bairro, oportunidades, tempo no ar, velocidade, fontes, comodidades e
  qualidade dos dados.
  - Pronto: `__tests__/opuraMarketPainel.test.ts` verde, cobrindo mediana; tipos que não se
    misturam; amostra pequena; oportunidade só no mesmo bairro e tipo; faixas; limite de 90
    dias; venda ÷ CUB; velocidade sem saídas do ar.
- [x] **`components/market/MarketPainelMercado.tsx`** (novo):
  - filtros de tipo (o padrão é Apartamento), padrão construtivo e bairro, todos persistidos,
    mais a fonte, que é a mesma da Tabela;
  - indicadores do topo com `KpiCard destaque` (§4.5);
  - cards de gráfico do §28 com o `chartKit`.
  - Pronto: `__tests__/components/MarketPainelMercado.test.tsx` verde,
    `check-ui-standard.sh` limpo e conferência visual com dados reais.
- [x] **`components/OpuraMarketModule.tsx`**: aba "📈 Painel do mercado" entre Tabela e
  Fontes, que abre o Detalhes e a Tabela já filtrada.
  - Pronto: a aba aparece, o clique numa oportunidade abre o Detalhes, e "Ver na tabela"
    leva à Tabela com o filtro certo.
- [x] **`services/opuraMarketService.ts`**: `listarSaidasDoAr(cityId)`, que lê os anúncios
  inativos com `removed_at`, e o mapeamento de `preco_oculto_na_fonte`.
  - Pronto: tsc limpo, e o card de velocidade mostra o estado vazio com a frase.
- [x] **Medianas conferidas**: comparar com `percentile_cont` no banco.
  - Pronto: o R$/m² mediano de um bairro, na tela, bate com o SQL.

### Registro da execução (13/12/2026)

- Testes: `__tests__/opuraMarketPainel.test.ts` (19) e
  `__tests__/components/MarketPainelMercado.test.tsx` (5), ambos verdes.
- Conferência visual: harness `docs/spikes/market-painel/`, com os 810 anúncios reais
  num arquivo fora do repositório e a largura útil do app (1600 − 260). Portões:
  - nenhum card estoura na horizontal;
  - sem erro no console;
  - CUB lido da tabela (12/2025);
  - no celular (390 px), a página não rola na horizontal.
- O que os prints mostraram e foi corrigido:
  - **Nome longo da fonte cortado no eixo:** passou a ser encurtado no eixo, com o nome inteiro no tooltip.
  - **Oportunidades de terreno eram glebas comparadas a lotes urbanos** (18.000 m² a
    R$ 22/m² contra a mediana de lotes). Agora o terreno só se compara com terrenos do
    mesmo bairro e da mesma faixa de lote. As faixas são até 360, 360–1.000,
    1.000–10.000 e acima de 10.000 m², com medianas de R$ 717, 317, 122 e 22/m².
- Medianas da tela × `percentile_cont` no banco: iguais.
  - Apartamento: 5.696, P25 4.839, P75 6.732, n = 142.
  - Casa: 3.227, n = 224.
  - Terreno: 320, n = 403.
  - Centro: apartamento 6.143 (74), casa 4.248 (25), terreno 1.485 (12).
- Padrão novo documentado no guia: §28.9, quadro de leitura dentro de card analítico.

## Fase 1b: paginação e cópias repetidas (pedido posterior, itens 1 e 2)

- [x] **Paginação** (`services/opuraMarketService.ts`): `listListings`, `listarSaidasDoAr` e `anunciosNoRaio`
  passam a usar `fetchAllPages` (de `lib/supabasePaginate.ts`), ordenados por `id`.
  - O `anunciosNoRaio` tinha `.limit(500)` sem ordem: devolvia um subconjunto arbitrário da caixa.
  - Pronto: `__tests__/opuraMarketPaginacao.test.ts` (1.005 anúncios → 2 páginas, todos voltam). Ele falha
    com o serviço antigo e passa com o novo.
  - As leituras sem página da FUNÇÃO de importação (marcar saídas do ar etc.) vão na Fase 2,
    que já precisa de deploy dela.
- [x] **Cópias repetidas**:
  - **Causa:** a mesma planilha foi importada 4 vezes (76 linhas = 18 imóveis: 17 com 4 cópias e 1 com 8) em 13/06/2026 (19:33, 19:40, 19:45 e
    19:54), e a importação de planilha não confere o que já existe.
  - **Detecção:** `anunciosRepetidos` considera cópia o anúncio com todos os campos da fonte iguais,
    dentro da mesma organização. Os grupos parecidos da Conexão 381, da Sul Minas e da Yasmin têm link e
    descrição diferentes: são imóveis distintos e não entram.
  - **Onde aparece:** no Painel › Qualidade dos dados, na linha "N cópias repetidas", com o botão
    "Revisar e remover".
  - **A pergunta antes de remover:** a confirmação lista cada grupo, diz qual cópia fica (a que tem
    bairro ou posição no mapa; se alguma for concorrente monitorado num estudo, é ela que fica) e avisa
    que não dá para desfazer.
  - **A remoção:** `excluirAnuncios` conta o que o banco de fato apagou.
  - **Sem organização no topo:** o botão fica desligado e mostra o motivo.
  - Pronto: os testes de `anunciosRepetidos` e `idsParaRemover` e os do componente estão verdes.
- [x] **Causa raiz**: a importação de planilha passa a pular a linha que já existe (Fase 2, função; ver abaixo).

## Fase 2: medir o que ainda não guardamos (PR separado, com migration e deploy da função)

Pedido: o item 3 do "Pedido posterior" acima ("Segunda etapa, ainda não feita: iniciar").

**Mudança de desenho em relação ao rascunho** (que previa `previous_price`/`price_changed_at`
na importação e uma foto mensal em `opura_market_neighborhood_history`): uma tabela de
**histórico de preço gravada por gatilho no banco** dá as duas coisas de uma vez e não depende
de cada caminho de gravação (feed, link, lote, planilha, coleta diária, edição na tela) lembrar
de gravar. A foto mensal vira conta na leitura: o último preço visto até o fim de cada mês.

- [x] **Migration** `aplicar_20271213500000_opura_market_historico_de_preco.sql`:
  - tabela `opura_market_price_history` (anúncio, cidade, preço, R$/m², quando), com
    `ON DELETE CASCADE` (apagar a cópia repetida apaga o histórico dela);
  - leitura = a do anúncio (a policy passa pela RLS de `opura_market_listings`); nenhuma
    policy de escrita; anon sem acesso;
  - gatilho `AFTER INSERT OR UPDATE OF price`: uma linha quando o anúncio nasce e uma a cada
    mudança de preço; função `SECURITY DEFINER` com `REVOKE EXECUTE` de PUBLIC, anon e authenticated;
  - semeadura: o preço atual de cada anúncio, datado do `last_seen_at`. A série começa aí; não
    se inventa preço anterior.
- [x] **Função de importação:**
  - planilha pula a linha igual a um anúncio já importado da organização (ou repetida na própria
    planilha) ANTES de localizar o endereço, e devolve `repetidas`; a tela de importação mostra
    "Já importados antes (pulados)". Conferido com as 76 linhas reais: a chave as junta em 18
    imóveis, e a reimportação da mesma planilha pularia 58;
  - a chave é UMA só, `chaveDeRepeticao` em `logica.ts`, usada também pelo Painel;
  - marcação de saídas do ar paginada (feed com mais de 1000 ativos perdia o resto).
- [x] **Painel:** cards "Reduções de preço" (preço atual × anterior, queda mediana com 5+
  reduções, as maiores quedas clicáveis) e "R$/m² mediano mês a mês" (lista até haver 4 meses
  com número; depois colunas). Sem a tabela (migration ainda não aplicada) os dois cards
  mostram "Não foi possível carregar" com "Tentar de novo"; o resto do painel segue.
- [ ] **No ar:** o usuário aplica a migration e faz o deploy da função; conferir 401 sem header,
  a semeadura e uma importação gravando a mudança de preço.
- O aluguel continua fora enquanto não houver fonte de locação.

## Pedido posterior 2 (13/12/2026): "Todos os tipos" no filtro

> no painel do mercado : o dropdown de tipo de imovel (apartamento, casa, comercial, terreno, outro), deve ter também todos os tipos

A regra "nunca misturar tipos no R$/m²" continua valendo (terreno ≈ R$ 320, apartamento ≈ R$ 5.700).
Com "Todos os tipos", o que é contagem soma tudo, e o que é R$/m² aparece por tipo ou pede um tipo:

- [x] KPI R$/m²: o valor é "por tipo", e embaixo vem a mediana de cada tipo. Preço mediano: o ticket da oferta inteira.
- [x] "R$/m² por bairro" vira "Anúncios por bairro" (`ofertaPorBairro`), e o clique na barra continua recortando pelo bairro.
- [x] Produto típico: uma linha por tipo (`produtoPorTipo`), cada um com a sua mediana.
- [x] Padrão construtivo: quantidade por padrão. Participação por fonte: sem o R$/m² no tooltip.
- [x] "R$/m² mês a mês": pede um tipo, porque a mediana mudaria só com a proporção de terrenos e apartamentos.
- [x] Oportunidades, viabilidade, tempo no ar, velocidade, reduções, comodidades e qualidade já
  comparavam por tipo ou são contagem: seguem iguais.
- [x] Conferido no harness com os 810 anúncios reais (`passeio.mjs` ganhou "Todos" e portões exatos).

## Pedido posterior 3 (13/12/2026): casa com terreno muito grande à parte

Ao entregar "Todos os tipos", eu apontei que as primeiras Oportunidades eram "casas" de 84.700 e
6.000 m², da Conexão 381, comparadas com a casa urbana do bairro (99,8% abaixo). Propus tratar a casa
com terreno muito grande como faixa à parte, como já fazemos com o terreno. O usuário respondeu:

> sim

- **Causa:** a Conexão 381 grava o tamanho do terreno como área privativa (103 das 104 casas têm a
  privativa igual à total). As 19 casas acima de 1.000 m² são chácaras, sítios e até um "terreno às
  margens da BR 381", com R$/m² de R$ 7 a R$ 600.
- [x] `tipoDoPainel`: casa com área acima de 1.000 m² vira "Casa acima de 1.000 m²". O filtro, o produto
  por tipo, a viabilidade (coluna Casa) e as oportunidades leem daqui. Os atalhos para a Tabela
  mandam "Casa", que é o tipo gravado.
- [x] Dados reais: a mediana da casa foi de R$ 3.227 para R$ 3.442/m² (205 casas); as 19 grandes têm
  mediana de R$ 103/m²; nenhuma chácara aparece mais como oportunidade.
- Fora daqui: os módulos que comparam por raio (Imovib, concorrentes) continuam lendo `property_type`.
  Corrigir na origem (a importação da Conexão 381 separar área construída de terreno, ou classificar
  "Chácara") pede reimportação e fica para quando o usuário pedir.

## Pedido posterior 4 (13/12/2026): corrigir a importação da Conexão 381

> Corrigir importacao da 381

**O que o banco e a API mostraram:**
- Os 277 anúncios da Conexão 381 vieram em 11–12/07/2026 por um caminho antigo: link
  `/imovel/<texto>-id-<código>`, sem fonte salva, com o TERRENO na área privativa (274 de 277 com
  privativa = total). A API diz, para o id-494, "Sítio", área útil vazia, terreno de 84.700 m².
- O conector atual (`api_conexao381`) já lê área útil e terreno separados, mas nunca rodou aqui
  (não há fonte da Conexão 381 cadastrada) e não reconhece o link antigo.
- O defeito do R$/m² do terreno não era só da Conexão 381: `price_per_m2` era sempre preço ÷
  privativa. Na Sul Minas, 8 lotes ficavam sem R$/m²; na Yasmin, uma chácara com 60 m² de casa
  em 4.500 m² virava "terreno" de R$ 17.666/m².

**Mudança:**
- [x] Migration `aplicar_20271213600000_opura_market_m2_do_terreno_e_links_c381.sql`:
  - `price_per_m2` passa a ser terreno → preço ÷ área total, e os demais tipos → preço ÷ privativa.
    Simulado nos dados reais: terrenos com R$/m² de 403 para 412, 14 mudam, nenhum outro tipo muda.
    O histórico de preço é recalculado pela mesma regra.
  - os 277 links antigos passam para `/imoveis/<código>` (conferido: 277 códigos distintos, nenhum
    concorrente monitorado).
- [x] Conector: a cada leitura, o anúncio já gravado tem tipo e áreas corrigidos pela API
  (`tipoEAreasDaFonte`). Bairro, descrição e posição, que o usuário completa à mão, ficam como estão.
- [x] Painel: `areaDo` mede o terreno pela total; "Casa com terreno acima de 1.000 m²" passa a olhar
  o terreno, e não mais a área construída.
- [x] **Com o usuário:** aplicar a migration, fazer o deploy da função, cadastrar a fonte "Conexão 381
  (API)" e clicar em "Importar agora" (essa fonte é só sob comando, pelos termos do site).
  - A fonte foi cadastrada na Garden SPE, e os 277 antigos estavam na Alpa. Como o conector só
    reconhece anúncios da organização da fonte, gravou 44 como novos (26 deles cópias). Com a
    escolha do usuário ("Tudo na Garden SPE"), as 26 cópias foram apagadas e os 277 levados para
    a Garden SPE. Na importação seguinte, 280 foram atualizados e 37 entraram como novos.
- [x] **Depois da importação:** 15 antigos não vêm mais na API. Com o "sim" do usuário, viraram
  "saiu do ar" com a data em que foram vistos pela última vez (11–12/07/2026).

### Pedido posterior 5 (13/12/2026): "De acordo com 1 e 2"
Proposta aceita: 7 anúncios da Conexão 381 (5 chácaras, uma "Casa de Alto Padrão" e uma
"Propriedade") ficavam como "Outro", sem R$/m², porque a API manda para eles um tipo que o conector
não conhece.
- [x] Lista da API: quando o tipo não é reconhecido, vale o tipo do título ("Chácara à venda…" →
  Terreno; "Casa de Alto Padrão…" → Casa). Sem pista no título, continua "Outro".
- [x] **Com o usuário:** deploy da função e "Importar agora" (#1077). A importação ficou completa
  (341 lidos, 0 adiados), mas os 7 continuaram "Outro". Lidos os 7 detalhes na API, sob comando
  do usuário: o tipo é "Residential / Farm Ranch" e o título do DETALHE diz o tipo ("Chácara à
  venda…", "Casa de alto padrão…", "Casa à Venda…"). O título da LISTA não resolveu, ou a rodada
  pegou a versão anterior da função (o deploy entrou 2 minutos antes); não dá para saber sem ler a lista.
- [x] Correção que vale nos dois casos: o anúncio já gravado que a lista dá como "Outro" ganha a
  leitura do detalhe, e o tipo do título do detalhe vale quando a lista não disse o tipo.
  Conferido com os 7 detalhes reais: 5 → Terreno, #46 e #111 → Casa.
- [ ] **Com o usuário:** deploy da função e "Importar agora" (7 leituras de detalhe a mais por rodada,
  enquanto houver anúncio "Outro").


### Pedido posterior 6 (13/12/2026): "A aba regras da praca nao foi ldvada em consideradas?"
Resposta: não. O Painel não lia as Regras da Praça (faixas de R$/m² por padrão e tipologias
sugeridas); só a Vocação do terreno as usa. O banco não tem nenhuma regra salva, então valem as padrão.
Escolhas do usuário: "Padrão pelo preço", "Venda ÷ CUB pelo padrão", "Tipologias sugeridas" e, nas
sugestões ("Existem muitas combinacoes que voce pode fazer. Faca sugestoes"): "Calibrar regras pelos
dados", "Régua por tipo", "Padrão informado × preço" e "Lacuna de produto".

**Dados medidos (13/12/2026, anúncios ativos, sem cópias):**
- As faixas padrão (3.200 / 4.300 / 5.500 / 7.500) não servem para Cambuí. Põem 64 dos 101
  apartamentos em Alto ou Luxo e 84 das 203 casas em Econômico.
- Quartis e P90 do R$/m²:
  - apartamento: 5.008 / 5.726 / 6.545 / 7.357;
  - casa (terreno até 1.000 m²): 2.400 / 3.600 / 4.900 / 7.000.
- O "padrão informado" é quase todo ruído. 254 dos 262 padrões da Conexão 381 são "Médio" (169 deles
  em TERRENOS), e vieram da importação antiga de julho: a API da 381 não publica padrão. A planilha
  usa "Baixo" e "Alto", nomes que as regras não têm.

**Mudanças:**
1. **Régua por tipo.** `rules` continua sendo a régua do apartamento, que a Vocação do terreno já usa.
   A coluna nova `rules_casa` (jsonb, migration) guarda só os 4 limites da casa. Terreno não tem régua.
   Nas Regras da Praça, uma chave alterna entre Apartamento e Casa.
2. **Calibrar pelos dados.** O botão "Sugerir pelos anúncios" propõe P25/P50/P75/P90 do R$/m² do tipo
   na praça, ao lado dos limites atuais. Os percentis são a hipótese e ficam escritos na tela. O
   usuário edita e salva; nada é salvo sozinho.
3. **Padrão pelo preço + lacuna de produto.** No card "Padrão pela régua da praça", para cada faixa
   da régua (apartamento ou casa): oferta, R$/m² mediano, ticket mediano, dias no ar (mediana),
   % acima de 90 dias e o ticket sugerido pela regra (R$/m² × área ponderada das tipologias).
   O texto diz qual régua vale: a da praça ou a padrão.
4. **Venda ÷ CUB pelo padrão.** Quando o filtro de padrão está em "Todos", cada bairro usa o CUB
   do padrão em que cai o R$/m² mediano dele na régua (R8-B, R8-N ou R8-A), e não mais R8-N fixo.
5. **Tipologias sugeridas.** No "Produto típico" do apartamento, o mix de tipologias que a regra
   sugere para o padrão em que cai o R$/m² mediano, ao lado do que está ofertado por dormitório.
6. **Padrão informado × preço.**
   - Os nomes ficam unificados num lugar só: "Baixo" → Econômico, "Alto" → Alto Padrão. Valem no
     Painel, nos filtros e na importação.
   - Qualidade dos dados ganha o item "padrão informado fora da faixa de preço", com o botão que
     abre a Tabela filtrada.

**Dados corrigidos no banco antes do código (com o "sim" do usuário, 13/12):**
- os 356 anúncios da Conexão 381 ficaram sem padrão informado: 262 tinham padrão, quase todos "Médio" vindo da importação de julho;
- na planilha, "Baixo" virou Econômico (8 anúncios) e "Alto" virou Alto Padrão (3).

**Feito:**
- [x] Migration `aplicar_20271213700000_opura_market_regua_de_casa.sql` (coluna `rules_casa`). **O usuário
  aplica antes do merge:** sem a coluna, salvar a régua de casa falha.
- [x] Regras da Praça: chave Apartamento | Casa, sugestão pelos anúncios com "Usar sugestão", tipologias só
  no apartamento, régua da casa salva só se mexida. As contas ficam em `utils/opuraMarketVocacao.ts`
  (`reguaComLimites`, `limitesDaRegua`, `limitesValidos`) e em `utils/opuraMarketPainel.ts` (`sugerirLimites`).
- [x] Painel:
  - card "Padrão pela régua da praça" (meia largura, ao lado do Produto típico), com oferta, R$/m²,
    ticket (e o sugerido) e dias no ar por faixa;
  - Venda ÷ CUB com o código por bairro;
  - mix sugerido no Produto típico;
  - "padrão informado fora da faixa" em Qualidade dos dados.
- [x] `normalizarPadrao` (logica.ts) é a lista única de nomes: vale na importação da planilha, no filtro do
  Painel e no da Tabela. O card antigo de padrão informado (`porPadrao`) saiu, porque o padrão informado
  ficou raro (22 anúncios).
- [x] Conferência visual com os dados reais de 13/12 (810 anúncios) e régua de apartamento
  5.000/5.700/6.500/7.400. As faixas ficaram com 23/25/23/19/10 apartamentos; a régua padrão do sistema
  punha 64 de 101 em Alto ou Luxo.

### Pedido posterior 7 (13/12/2026): cruzamentos e Oportunidades melhores
Pedido literal: "sim, Não vi uma seria de analias possiveis. Me mostre se passou batido por mim. preco / m2
preco medio / padrao preco medio /  por bairro, preco medio / por bairro / padrão. entendeu como pode-se
fazer muitos cruzamentos de dados?". O "sim" aceita a melhoria proposta para as Oportunidades: separar
os preços suspeitos e comparar casa e apartamento com o mesmo número de dormitórios.
Escolhas do usuário: "Card Cruzamentos (Recomendado)" e, no filtro de padrão do topo, "Pela régua (Recomendado)".

**Mudanças:**
1. **Card "Cruzamentos"** (largura total, logo depois da Viabilidade). O usuário escolhe:
   - Linhas e Colunas entre bairro, padrão, dormitórios, faixa de área, faixa de preço, tempo no ar,
     fonte e tipo; a coluna pode ser "Nenhuma (só o total)";
   - a Medida: R$/m², preço, área ou dias no ar (todos pela mediana), ou o número de anúncios.

   O card mostra a linha e a coluna de total; o total é a mediana do grupo inteiro, e não a mediana das
   medianas. Célula com menos de 5 valores mostra só a contagem. Ficam no máximo 30 linhas e 10 colunas,
   e o que sobra é avisado. Em "Todos os tipos", R$/m² e área só aparecem se o tipo for linha ou coluna.
   As contas estão em `utils/opuraMarketCruzamento.ts`.
2. **Padrão pela régua em todo o Painel.** Casa e apartamento usam a faixa da régua da praça pelo R$/m²
   (`padraoEfetivo`); os outros tipos usam o padrão informado. Isso vale no filtro do topo, na
   Viabilidade e no Cruzamento.
3. **Oportunidades:**
   - Casa e apartamento são comparados com o mesmo bairro, tipo e faixa de dormitórios quando há pelo
     menos 5 anúncios iguais; senão, com bairro e tipo. O terreno continua na mesma faixa de lote.
   - O texto ao lado da mediana diz com o quê foi comparado.
   - Anúncio mais de 70% abaixo da mediana sai das oportunidades e vai para "com preço a conferir", em
     Qualidade dos dados (é provável erro de digitação, como o terreno de R$ 1.000 em 4.000 m²).

**Feito:**
- [x] Código, testes (`__tests__/opuraMarketCruzamento.test.ts` e o caso novo no teste de tela), tsc e
  check-ui-standard.
- [x] Passeio no harness com os dados de 13/12 e as regras salvas: o cruzamento bairro × padrão do
  apartamento fecha com 23/25/23/19/10, igual ao card da régua.
