# Imovib × Ópura Market: Premissas › Mercado lê o Painel do mercado

**Pedido literal (14/12/2026):** "Fsca plano para conexao entre incorporacao > intelugencia de mercado e incorporacao > estudos de viabilidade > aba premissas > aba mercado"

**Escolhas do usuário:**
- Itens: "Leitura do bairro", "Importar anúncios como comparáveis", "Concorrência no padrão",
  "Foto datada no relatório" e "Tudo do paibel do mercado, inclusive cruzamentos. O usuario
  escolhe o que ele quer importar /importar entao pose ser feito nas duas pintas".
- Bairro: "Do Empreendimento; seletor se não houver".

**O que já existe** (origin/main d8cb72dc8):
- `components/ImovibPremisesForm.tsx`, sub-aba "1. Mercado", com:
  - textos livres;
  - VSO da região;
  - `ImovibComparaveisCard`, com tabela e a importação `ImovibImportarDoMarketSheet`, que só lê
    os concorrentes de um estudo de terreno;
  - `ImovibMercadoDeOrigemCard`, que só aparece se o estudo nasceu de um estudo de terreno do
    Market.
- Nada disso lê o Painel do mercado: régua da praça, medianas por bairro, cruzamentos, tempo no ar.

**Caso real (Garden Cambuhy):**
- É o único estudo do banco, na mesma organização do Market (Construção do Edifício Garden
  Cambuhy SPE, com 808 anúncios).
- Está ligado ao Empreendimento "011 - Garden Cambuhy", no Centro de Cambuí, e não nasceu de
  estudo de terreno.
- Os 9 comparáveis foram digitados à mão a partir de anúncios que o Market já coletou.
- O preço do estudo é R$ 8.000/m². Pela régua da praça, isso é Luxo (acima de 7.400). A mediana
  dos apartamentos do Centro é R$ 6.198/m² (49 anúncios).

**Decisão de implementação (14/12):** as leituras entram no relatório interno (PDF e Excel) e na
versão congelada, mas NÃO na edição do investidor por enquanto: o portal do investidor é montado
no banco (`fn_investor_portal_get_versao`) e as leituras citam anúncios de imobiliárias. Levar ao
investidor é uma decisão a pedir ao usuário.

**Decisão do usuário (14/12, depois da F2):** "Sim, mas o usuário decide quais devem aparecer no
portal do investidor". Vira a F5: cada leitura gravada ganha a escolha "mostrar ao investidor"
(desligada por padrão); só as marcadas entram na edição do investidor.

## Desenho

**Uma leitura = uma tabela congelada.** Cada card do Painel vira uma `TabelaDoRelatorio`
(`utils/imovibRelatorio.ts:28`, com `colunas` e `linhas` de texto). O relatório, o Excel e a tela já
desenham esse formato. A leitura gravada guarda:
- o recorte: praça, bairro, tipo, padrão, fonte e, no cruzamento, linha × coluna × medida;
- a data e o número de anúncios.

Ela não muda quando o Market atualiza. Isso também resolve a visibilidade: quem vê o estudo vê a
leitura, mesmo sem ser membro da organização que detém os anúncios, porque o RLS de
`opura_market_listings` é por membro.

**Um conversor só, usado pelas duas pontas:** `utils/opuraMarketLeituras.ts` (novo, puro).
- `CATALOGO_DE_LEITURAS`: id, título e uma função `(dados, recorte) => TabelaDoRelatorio`.
- Ele chama as mesmas funções do Painel (`utils/opuraMarketPainel.ts`,
  `utils/opuraMarketCruzamento.ts`), então os números batem com a tela do Market.
- Conta que hoje vive dentro de `MarketPainelMercado.tsx` (CUB por bairro, série mês a mês,
  reduções de preço) desce para utils, para não ficar duplicada.

**Catálogo** (todo card do Painel, menos Qualidade dos dados, que é manutenção do Market):
Indicadores · R$/m² por bairro · Anúncios por bairro · Faixas de preço · Produto típico · Padrão
pela régua da praça · Viabilidade por bairro (terreno × produto × CUB) · Cruzamento (linha ×
coluna × medida escolhidos) · Oportunidades · Tempo no ar · Velocidade de saída · R$/m² mês a mês ·
Reduções de preço · Participação por fonte · Comodidades.

**Dados de uma praça fora do Market:** `hooks/useDadosDoMercado.ts` (novo). Lê anúncios,
bairros, Regras da Praça, saídas do ar, histórico de preço e CUB, com os mesmos métodos de
`services/opuraMarketService.ts` que o Market usa.

**Praça e bairro do estudo:** `utils/imovibLugarDoMercado.ts` (novo).
- Com Empreendimento vinculado, usa o endereço dele: `terreno_city`/`terreno_neighborhood`, ou
  `endereco_*` se esses estiverem vazios. Compara com as praças e os bairros do Market pelo nome
  normalizado (sem acento e sem caixa). Esse endereço se edita no Empreendimento, e só lá.
- Sem vínculo, ou se o nome não bater, o card mostra seletores de praça e bairro, gravados no
  estudo (colunas novas). O texto diz por que o seletor apareceu.

## Migration única (o usuário aplica antes do 1º merge; nunca `db push`)
`supabase/migrations/aplicar_<prefixo livre, conferido contra todos os nomes>_imovib_leituras_do_mercado.sql`:
1. `imovib_studies`: duas colunas, ambas com FK `on delete set null`:
   - `market_city_id uuid`;
   - `market_neighborhood_id uuid`.
2. `imovib_market_readings`, com:
   - `id`;
   - `study_id`, com FK em cascata;
   - `leitura` (o id do catálogo) e `titulo`;
   - `recorte jsonb`, `tabela jsonb` e `nota text`;
   - `n_anuncios int`, `lida_em timestamptz`, `criado_por text` e `ordem int`.

   RLS igual à de `imovib_market_comparables`: `imovib_unit_instance_org_check(study_id)` em
   SELECT, UPDATE e DELETE, e WITH CHECK no INSERT. Sem acesso anônimo.
3. `imovib_market_comparables.market_listing_id uuid`, com FK `on delete set null` e índice único
   parcial `(study_id, market_listing_id)`. Ele impede importar o mesmo anúncio duas vezes, nas
   duas pontas.

Não há função nova, então não há REVOKE. Rodar `verificar-views-anon.sh` mesmo assim.

## Fases (uma frente e um PR por fase; merge só com todos os jobs verdes)

### F1: leitura ao vivo e leituras gravadas, na ponta da viabilidade
- **Card "Leitura do bairro" (ao vivo)** em Premissas › Mercado:
  - praça e bairro do estudo; tipo Apartamento por padrão, num seletor;
  - KPIs com o R$/m² mediano do bairro e da cidade (P25–P75 e número de anúncios);
  - o preço do estudo (`r.produto.vgvPorM2Privativo`) com a faixa da régua, o percentil no bairro
    e o "% acima ou abaixo da mediana";
  - **Concorrência no padrão**: oferta ativa na mesma faixa (bairro e cidade), % com mais de 90
    dias no ar e o produto típico por dormitório dessa faixa;
  - botão "Registrar leitura", que grava a foto (vira uma leitura do catálogo).
- **Seção "Leituras do Painel do mercado"**:
  - fica recolhível, mostra a contagem e some quando vazia (`SecaoRecolhivel`);
  - lista as leituras gravadas, cada uma com título, recorte, a frase "lida em dd/mm/aaaa · N
    anúncios", a tabela e a opção de remover;
  - o botão **"Importar do Painel do mercado"** abre um Sheet com:
    - o recorte: bairro do estudo ou cidade toda, tipo e padrão;
    - a lista do catálogo com caixas de marcar e a prévia de cada tabela;
    - os seletores do Cruzamento (reaproveitando os de `MarketCruzamentos.tsx`).

    O usuário marca o que quer e clica em "Importar N leituras".
- **Ordem da sub-aba** (regra "nada abaixo de tabela"): textos e VSO → Leitura do bairro →
  Leituras do Painel → Mercado de origem → Análise de concorrentes (texto) → Comparáveis (a tabela
  que cresce) por último. Hoje há dois cards abaixo da tabela de comparáveis.
- **Relatório e Excel** (`utils/imovibRelatorio.ts`, seção 4 "Mercado"): as leituras entram
  depois dos comparáveis, com a frase "Ópura Market, lido em …". O Excel vem da mesma seção.
  Conferir se o Portal do Investidor mostra a seção Mercado e manter a regra atual dele.
- `services/imovibService.ts`: `listarLeituras`, `salvarLeituras` e `removerLeitura`.

### F2: a ponta do Market
- Em Market › Painel do mercado, cada card ganha "Enviar ao estudo de viabilidade" (ícone no
  cabeçalho do `ChartCard`, com title). O topo ganha "Enviar ao estudo…", com a mesma lista do
  catálogo.
- O Sheet de destino lista os estudos da organização selecionada no topo. Estudo sem
  permissão de edição fica desligado e diz por quê (`useImovibPermissaoPorOrg`).
- Grava com o recorte atual do Painel (filtros do topo e o cruzamento como está na tela), pelo
  mesmo `salvarLeituras`.

**Como ficou (14/12, implementação):**
- **"Todas as organizações" NÃO desliga o envio** (o rascunho acima dizia o contrário). A REGRA #5
  manda que ler nunca bloqueie: com "Todas", o Sheet lista os estudos de todas as organizações do
  usuário, com o nome da organização ao lado. O destino é o estudo, que já tem dona; não há
  organização a perguntar.
- Um Sheet só (`components/market/MarketEnviarAoEstudoSheet.tsx`): o botão do topo abre sem
  nada marcado; o ícone do card abre com aquela leitura marcada. Com um estudo editável só, ele
  já vem escolhido.
- A lista do catálogo (marcar, prévia, motivo de indisponível) é uma peça só para as duas pontas:
  `components/market/ListaDeLeituras.tsx`, usada também pelo "Importar do Painel do mercado".
  A conversão leitura → linha do banco é `linhaDaLeitura` (`utils/opuraMarketLeituras.ts`).
- O estado do cruzamento (linha × coluna × medida) subiu para o Painel
  (`useEscolhaDoCruzamento`), para o envio levar o que está na tela.
- Recorte "Sem bairro" do Painel vai como bairro "Sem bairro" (mesma conta do Painel).
- O indicador "R$/m² mediano" do Painel passou a dizer "N com R$/m²" (como o card do estudo): a
  mediana conta só os anúncios com área, e "Anúncios ativos" ao lado conta todos.

### F3: anúncios viram comparáveis, nas duas pontas
- **Viabilidade:** `ImovibImportarDoMarketSheet` ganha a origem "Anúncios do bairro", do mesmo
  tipo, com filtro pela faixa da régua. Cada anúncio vira um comparável com nome, R$/m², área,
  fonte e link, e com `market_listing_id`. Os já importados aparecem marcados.
- **Market:** na Tabela de Ocorrências (seleção de linhas) e nas Oportunidades, o botão "Enviar
  como comparável…" abre o mesmo Sheet de destino da F2.
- A conversão anúncio → comparável fica numa função só, em `utils/marketConcorrentes.ts`, ao
  lado de `comparavelDoConcorrente`. A deduplicação passa a usar `market_listing_id` (e
  `jaEhComparavel`, por nome e endereço, para os antigos).

**Como ficou (14/12, implementação):**
- Conversor único `comparavelDoAnuncio` (nome "Apartamento 3 dorm. · Centro", R$/m² e área os
  mesmos do Painel — `m2Do`/`areaDo` —, fonte, código e link nas notas, `market_listing_id`).
  Anúncio é uma unidade à venda, não um empreendimento: total, vendidas e lançamento ficam em
  branco, então ele entra no preço médio e não na VSO (o texto da tela diz isso).
- `comparavelDoConcorrente` também leva `market_listing_id` quando o concorrente é anúncio: o
  mesmo anúncio não entra duas vezes por origens diferentes.
- Deduplicação `anuncioJaEhComparavel`: pelo vínculo; só os comparáveis SEM vínculo caem no nome
  e endereço (dois anúncios do mesmo prédio são unidades diferentes).
- Gravação em lote `imovibService.salvarComparaveis` (um insert); o índice único recusa o anúncio
  que outra pessoa enviou no meio do caminho, com mensagem clara.
- Viabilidade: "Importar do Market" deixou de exigir estudo de terreno. O Sheet tem a origem
  (Anúncios do Market / Concorrentes do estudo de terreno); em Anúncios, tipo (a mesma escolha da
  Leitura do bairro), "Só no bairro X" e "Só a faixa do estudo (…)" ligados de início, do R$/m²
  mais perto do estudo ao mais longe, com "% vs. estudo".
- Praça, bairro e dados do Market do estudo saíram do card da F1 para `hooks/useMercadoDoEstudo.ts`
  (o card e o Sheet usam a mesma conta).
- Market: o campo "Estudo de destino" da F2 virou `components/market/EstudoDeDestino.tsx`
  (usado pelos dois Sheets). Tabela de Ocorrências ganhou seleção de linhas e "Enviar como
  comparável (N)…"; Oportunidades, um ícone de enviar por anúncio. Sheet
  `MarketEnviarComparaveisSheet`: lê os comparáveis do estudo escolhido e mostra o que já está lá.

### F4: "Atualizar leituras"
- Na seção de leituras, o botão relê todas com o mesmo recorte e grava a data nova. Não acumula
  versões: a anterior é substituída e o título diz "atualizada em".
- Se o recorte não existir mais (bairro apagado, por exemplo), avisa em vez de gravar vazio.
- Pedido do usuário (14/12): "Faça os dois [F4 e F5] na ordem que você achar melhor". F4 primeiro:
  não depende de migration (a policy de UPDATE de `imovib_market_readings` já existe desde a F1).

**Como ficou:**
- Conta: `releituraDa(gravada, dados, estudo)` em `utils/opuraMarketLeituras.ts` — o mesmo
  `montarLeitura` (ou `posicaoDoEstudo` + `leituraDaPosicao`, com o preço/m² de hoje) com o recorte
  gravado. Bairro some de `dados.nomes` → falha "O bairro X não existe mais no Market."; bairro
  renomeado leva o nome novo; recorte por fonte filtra os anúncios dela (fonte sem anúncios → falha);
  recorte que hoje dá vazio → a falha do próprio `montarLeitura`. Falha nunca grava.
- Dados: `lerDadosDoMercado` saiu de dentro de `useDadosDoMercado` (o hook chama ela); o botão lê
  uma vez por praça das leituras (podem ser de praças diferentes). Praça sem anúncio visível → motivo
  do RLS (só quem é membro da organização que coletou vê).
- Gravação: `imovibService.atualizarLeitura(id, …)` — UPDATE no lugar (mesmo id e ordem), `lida_em`
  = agora; `created_at` guarda quando foi gravada. A linha diz "atualizada em … (gravada em …)"
  quando `lida_em` passou `created_at` em mais de 1 min (`foiAtualizada`).
- Tela: botão "Atualizar leituras" no cabeçalho da seção recolhível (desligado com o motivo); as que
  não deram ficam num aviso âmbar ACIMA da seção, com o motivo de cada uma.
- Versões já congeladas do estudo guardam os números antigos (a cópia é delas).

### F5: leituras no Portal do Investidor, as que o usuário escolher
- Pedido do usuário (14/12): "Sim, mas o usuário decide quais devem aparecer no portal do investidor".
- Coluna `imovib_market_readings.no_portal_investidor boolean default false` (migration aplicada
  pelo usuário); na lista de leituras do estudo, a escolha por leitura, com o motivo quando o
  usuário não pode editar.
- `fn_investor_portal_get_versao` (ou a versão congelada que ela lê) passa a levar só as marcadas;
  a edição do investidor mostra a seção com a mesma `TabelaDaLeitura`.

**Como ficou:**
- Migration `aplicar_20271214300000_imovib_leituras_no_portal_investidor.sql` (o usuário aplica antes do
  merge): coluna `no_portal_investidor boolean NOT NULL DEFAULT false` e o miolo do portal
  `fn_oportunidade_versao_do_investidor` recriado a partir da definição em produção (pg_get_functiondef de
  14/12) com uma chave nova, `relatorio.leituras`: só as marcadas, recortadas às colunas da tabela (sem
  `criado_por`). Mesmo REVOKE (sem EXECUTE para ninguém; `fn_investor_portal_get_versao` não muda).
  A landing pública (`fn_landing_resposta`) monta o próprio `relatorio` só com os riscos: não recebe leituras.
- A marca vale a partir da próxima versão publicada: a versão congelada copia a linha inteira
  (`snapshot.relatorio.leituras`) e o PDF do investidor sai de `calculo.investidor.secoes`, montado no
  congelamento — igual ao "Só uso interno" dos riscos.
- Front: `CAMPOS_PARA_O_INVESTIDOR.leituras` e `versaoPublicadaDoSnapshot` (prévia do gestor) com o mesmo
  filtro; `secoesDoRelatorio` na edição do investidor leva só as marcadas; Portal › Evidências do estudo
  ganha o bloco "Mercado: leituras dos anúncios da região" (recorte, data, nº de anúncios, tabela, nota).
- Estudo: caixa "Mostrar ao investidor" em cada leitura (desligada com o motivo sem permissão); o resumo
  da seção diz "N ao investidor". `imovibService.marcarLeituraParaInvestidor`.
- Testes de texto da função passaram a ler a última definição do MIOLO (as listas moram nele desde a landing).

## Verificação
- **Testes de utils:**
  - `__tests__/opuraMarketLeituras.test.ts`: cada item do catálogo dá a mesma conta da função do
    Painel com o mesmo recorte; cruzamento congelado; amostra menor que 5 sai "—".
  - `__tests__/imovibLugarDoMercado.test.ts`: casamento de nomes com acento e caixa; Empreendimento
    sem bairro cai no seletor.
- **Testes de tela** (`// @vitest-environment jsdom`):
  - card ao vivo;
  - Sheet de importação (marcar, prévia, gravar);
  - seção recolhível;
  - envio pelo Painel com "Todas" desligado e o motivo;
  - relatório com as leituras.
- `npm run -s typecheck`, `check-ui-standard.sh` nos componentes novos, `campoFundoBrancoGuard` e
  `verificar-views-anon.sh`.
- **Caso real (Garden):** harness com os dados de 13/12 e um estudo-fixture com as Torres a
  R$ 8.000. O card deve mostrar Centro / Apartamento, faixa Luxo, mediana R$ 6.198 (49) e o estudo
  29% acima. O cruzamento bairro × padrão importado deve bater com a tela do Market.
- Depois do merge, conferir na produção (`conferir-producao.sh`) e pedir ao usuário que importe
  as leituras no Garden de verdade.
- O plano do repositório vai em `docs/planos/2026-12-14-imovib-mercado-do-painel.md`, com o
  pedido literal (REGRA #6).
