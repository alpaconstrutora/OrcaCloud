# ÒPURA Market — fonte "Site de imobiliária (Arbo)"

## Pedido original

Sessão de 28/11/2026 → 11/12/2026 (Claude Code, VS Code), mensagens do usuário em ordem:

> ÒPURA Market Intelligence: como é feito o scraping?

> Vou te falar o que preciso.
> quero colar o link de uma imobiliaria por exemplo: https://imobiliariasulminas.com.br/ e fazer o scrapping.
> compare com o que temos implementado

> por que voce nao consegue simplesmente fazer uma raspagem?

> se trata de imobililaria do interior e nao enviam para o zap/viva real
> Verifique os termos de usos destes sites:
> https://www.almeidacorretordeimoveis.com/
> https://www.imobiliariafonsecapa.com.br/
> https://www.diascorretoradeimoveis.com/
> https://www.torresimoveis.com.br/
> https://yasminaparecidadacosta.site.arboimoveis.com.br/

> sim

O "sim" respondeu à pergunta: *"Quer que eu comece pela Yasmin (a mais rápida,
reaproveita o leitor da Arbo)? A ideia seria um tipo de fonte novo, 'Site de
imobiliária', com coleta diária só para sites sem proibição."*

## Contexto (levantado em 11/12/2026)

Termos de uso e robots.txt dos sites pedidos:

| Site | Plataforma | Proíbe coleta automatizada? |
|---|---|---|
| Sul Minas | WordPress + Houzez | **Sim** — termos ("raspagem automatizada sem autorização; copiar bases de imóveis") e robots.txt |
| Almeida | Next.js próprio | **Sim** — termos, item 4 |
| Fonseca | Kenlo | **Sim** — termos 3.5 "Não mineração" e robots.txt `User-agent: * Disallow: /` |
| Dias | WordPress | Não — sem termos; robots libera |
| Torres | Wix | Não — sem termos; robots libera |
| Yasmin | Arbo | Não — sem termos (`/termos-de-uso` volta à página inicial); robots libera `/imovel/` |

Os sites que proíbem ficam fora deste plano (só com autorização da imobiliária).

Site Arbo, medido em 11/12/2026:

- `sitemap.xml` aponta para `/api/listing-routes/<hash>.xml` — **194 anúncios**, cada um com
  `lastmod`. O caminho do anúncio diz finalidade, cidade e UF:
  `/imovel/<tipo>/<venda|locacao|venda-e-locacao>/<cidade>/<uf>/<bairro>/<código>`.
- A página do anúncio, pedida com o User-Agent identificado do app, traz o `imovel` completo
  no `__NEXT_DATA__` (o leitor `lerArbo` já existe, do "Colar link"). `url_amiga` = o link do
  mapa do site = canônica.
- A página de BUSCA devolve lista vazia a robô (`checkBot: true`). Não contornamos: a lista
  vem do mapa do site, que o próprio site publica para robôs.

## Decisões

- **D1 — tipo `site_arbo`, rótulo "Site de imobiliária (Arbo)".** Um só conector por
  plataforma; o nome diz qual. Dias (WordPress) e Torres (Wix) ficam para depois, cada um com
  o seu leitor.
- **D2 — coleta diária permitida** (o site não proíbe). O conector **lê o robots.txt** antes
  de cada rodada e recusa se ele barrar `/imovel/` para `*` ou para o nosso agente.
- **D3 — mesmo molde da Conexão 381:** lista completa pelo mapa do site (sem ela não há
  saídas), detalhe só do que precisa, até `config.max_detalhes` (padrão 60, hipótese
  editável na tela) e ~55 s por rodada, 1 requisição por segundo.
- **D4 — o que precisa de detalhe:** anúncio novo; anúncio já gravado cujo `lastmod` é igual
  ou posterior à data até onde a fonte já leu (`ultimo_resultado.lidoAte`). O resto é
  "presente": só ganha `last_seen_at`, sem mexer no preço.
- **D5 — erro não apaga `ultimo_resultado`** (só grava `ultimo_erro`): senão o `lidoAte` se
  perderia e as alterações daquele intervalo nunca seriam relidas.
- **D6 — só venda:** finalidade `locacao` não é lida (conta em "não gravado: só aluguel");
  anúncio de outra cidade não é lido (filtrado pelo caminho, antes de baixar).

## Itens

### 1. `supabase/migrations/aplicar_20271211100000_opura_market_fonte_site_arbo.sql`
- **Muda:** CHECK `opura_market_feeds_tipo_chk` passa a aceitar `site_arbo`.
- **Pronto quando:** `select pg_get_constraintdef(...)` no banco remoto mostra `site_arbo`.
  Aplicação com `npx supabase db query --linked -f` (nunca `db push`).

### 2. `supabase/functions/opura-market-import/logica.ts`
- **Muda:** `TIPOS_DE_FONTE.site_arbo`; funções puras `rotasDeAnunciosArbo` (sitemap → links
  das listas), `anunciosDoMapaArbo` (lista → itens da cidade, venda), `robotsPermite`,
  `escolherDetalhesArbo` (D4 + limite) e `fonteEhSiteArbo`.
- **Pronto quando:** testes do item 5 passam.

### 3. `supabase/functions/opura-market-import/index.ts`
- **Muda:** conector `lerSiteArbo`; `executarFonte` chama ele; `gravarFeed` aceita
  `presentes` (links na fonte sem releitura: contam para saídas e ganham `last_seen_at`);
  `registrarExecucao` não apaga o resultado anterior em erro (D5).
- **Pronto quando:** "Importar agora" na fonte da Yasmin grava os anúncios de venda de
  Cambuí com preço, área e bairro; segunda rodada não duplica.

### 4. `services/opuraMarketService.ts` e `components/market/MarketFeedPanel.tsx`
- **Muda:** tipo e rótulo novos; opção no seletor; exemplo de link; ajuste "detalhes por
  rodada" também para `site_arbo`; texto de ajuda.
- **Pronto quando:** `check-ui-standard.sh` limpo no painel; a opção aparece na tela.

### 5. `__tests__/opuraMarketSiteArbo.test.ts`
- **Muda:** testes das funções do item 2 com trechos reais do site da Yasmin (11/12/2026).
- **Pronto quando:** `npx vitest run __tests__/opuraMarketSiteArbo.test.ts
  __tests__/opuraMarketImportLogica.test.ts __tests__/opuraMarketConexao381.test.ts` verde.

### 6. Publicação
- Migration aplicada (item 1), Edge Function `opura-market-import` publicada, PR mesclado
  com todos os jobs verdes; prova de 401 sem header na function.
- **Pronto quando:** fonte da Yasmin cadastrada e importada na tela de produção.

## Andamento

- 11/12/2026 — plano criado.
- 11/12/2026 — itens 1 a 5 escritos. Provas:
  - item 5: `npx vitest run Guard guard __tests__/segurancaMigrations.test.ts __tests__/opuraMarket`
    → 35 arquivos, 385 testes verdes;
  - item 2 contra o site REAL (script local, sem gravar): robots.txt permite `/imovel/`; 1 lista
    no mapa; **149 anúncios de venda em Cambuí** (33 de outra cidade, 12 só aluguel); 3 páginas
    lidas pelo leitor `arbo` com tipo, preço, área e bairro, sem campo faltando;
  - item 3: `index.ts` (fora do `tsc` do projeto, é Deno) checado com tsconfig temporário e
    os imports de URL declarados → 0 erros (a mesma checagem acusa um erro injetado);
  - item 4: `check-ui-standard.sh` limpo; `tsc --noEmit` do projeto, 0 erros.
- Pendente: item 1 aplicado no banco, item 3 publicado (Edge Function), item 6.
- Primeira carga: 149 anúncios a 60 por rodada = 3 rodadas ("Importar agora" 3 vezes, ou 3 dias
  de coleta diária). Endereço escondido pelo anunciante (`imv_hide_address_wl`) → localização
  pelo bairro.
- 12/12/2026 — publicado (PR #1024, Edge Function v22). O usuário cadastrou a fonte da Yasmin e
  clicou "Importar agora" 3 vezes: **as 3 falharam, 0 anúncio gravado**. `ultimo_erro`:
  "Falha ao buscar anúncios já importados: … http2 error: stream error". Causa: o filtro
  `.in('source_url', …)` ia em lotes de 200 links; com os links da Arbo a URL da requisição ao
  PostgREST passava de 25 mil caracteres. Reproduzido com a chave pública (leitura): 200 links /
  URL de 29.302 → HTTP 400; 90 links / 13.346 → 200. Correção: `lotesDeLinks` (logica.ts) fecha
  o lote por tamanho codificado (6.000), nas 5 consultas por link da function — VRSync, Conexão
  381 e página de busca tinham o mesmo risco com links longos. Teste com 149 links.
- 12/12/2026 — com o #1027, 3 cliques gravaram **141 de 149** anúncios, sem duplicar (2ª rodada:
  47 novos, 94 "mantidos" sem releitura — leitura incremental conferida). Mas **1 de 141** com
  posição, e cada rodada passava de 2 min. Pedido do usuário:

  > cliquei 3x. como o usuário saberá quanta vezes clicar? Esta demorando muito a importação. E assim mesmo?

  Causas, lidas no `ultimo_resultado`: o Photon recusou/deixou sem resposta as chamadas da
  Supabase ("Signal timed out", depois "Connection refused"); cada anúncio esperava até 15 s; e
  com o geocodificador fora do ar a função deixava o anúncio pendente **sem usar o ponto do bairro
  cadastrado** (o plano B só valia para "não achei") — os 26 do Centro, bairro com ponto, ficaram
  sem posição. Só 4 bairros de Cambuí estão cadastrados.

  Correções (PR "importar até terminar"):
  - **tela**: "Importar agora" repete as rodadas sozinho no site Arbo, com progresso ("94 de 149
    anúncios do site lidos"), até 8 rodadas, parando se uma rodada não progride
    (`deveContinuarImportacao`). Conexão 381 continua uma rodada por clique (termos do site);
  - **geocodificador**: disjuntor — a 1ª falha desliga o Photon pelo resto da chamada;
  - anúncio só com bairro, de bairro cadastrado com ponto, usa o ponto direto (`pontoDoBairro`);
    com o Photon fora, o ponto do bairro também entra como plano B;
  - "Não informado"/"-"/"s/n" do site Arbo não vai mais ao geocodificador (`textoInformado`).
  - Pendente: bairros de Cambuí sem cadastro (Água Comprida, Edith Lopes, Santa Edwirges…)
    continuam sem posição enquanto o Photon recusar a Supabase — cadastrar os bairros com ponto.
- 12/12/2026 — #1028 mesclado (Edge Function v24). Um "Importar agora" leu os **8 anúncios que
  faltavam: 149 de 149, 0 adiados** (`ultimo_resultado`). O Photon passou a responder **HTTP 403**
  à Supabase (recusa, não mais queda) — geocodificar do servidor está fora de alcance.
  Levantamento dos 148 sem posição (lógica do modo `localizar` rodada localmente sobre as linhas
  reais, só leitura): **nenhum tem rua** — só bairro; os 27 do Centro (bairro cadastrado com
  ponto) ganham o ponto do cadastro no próximo "Localizar anúncios sem coordenada"; os outros 121
  estão em ~40 bairros sem cadastro (Água Comprida 9, Edith Lopes 6, Collen 5, Vazes 5…). Mesmo
  com o Photon, eles só ganhariam ponto de bairro: **o caminho é cadastrar os bairros com ponto**.
- 12/12/2026 — os 8 gravados pelo v24 saíram com endereço "Não informado, Colinas". Causa: com o
  endereço escondido (`imv_hide_address_wl`), o leitor `arbo` deixa a rua vazia e `juntar` a
  completava com o bloco schema.org da mesma página (`streetAddress: "Não informado"`; idem
  `postalCode` e `addressLocality`). Correção em `lerJsonLd`: `textoInformado` na rua, cidade, UF
  e CEP. Teste com a página real do TE0055_YASM, reduzida.
- 12/12/2026 — o usuário salvou os 85 bairros de Cambuí que faltavam (gaveta "Cadastrar praça"),
  **todos sem ponto**: com 89 bairros, o "Marcar" do fim da lista deixava o mini mapa fora da tela,
  e o clique ia para o mapa do módulo atrás da gaveta ("clico em marcar, depois recebo o aviso de
  clique no mapa, mas não é possível"). No print, o botão "Ver estudo da IA" do mapa do módulo
  (`z-[1000]`) aparecia por cima da gaveta. Correção: mini mapa fixo sob o título da gaveta, fora
  da rolagem; `isolate` no mapa do módulo. Teste `MarketPracaSheetMapaFixo` (falha sem a correção).
  Busca dos 85 no OpenStreetMap (desta máquina; o Photon recusa só a Supabase): 23 com lugar de
  mesmo nome perto de Cambuí; 62 rurais/desconhecidos precisam de ponto marcado por quem conhece.
- 12/12/2026 — #1032 no ar; função v25 publicada (correção do "Não informado"). Com o "sim" do
  usuário, gravados os **23 pontos do OpenStreetMap** (só em bairro ainda sem ponto, pelo `geom`,
  como o app grava): anúncios sem posição 280 → 231 (os 49 esperados). Os 62 restantes o usuário
  marca aos poucos na gaveta.
- 12/12/2026 — **trocar o geocodificador ficou para depois.** Medido no banco: dos 227 sem
  posição, **1** tem rua/número no endereço — o resto é só bairro, e para bairro o ponto do
  cadastro já resolve. O 403 do Photon só pesa quando entrar fonte que publique rua.
- 12/12/2026 — **Dias e Torres: sem leitor, por ora** (nenhuma publica rua):
  - Dias (WordPress, 61 imóveis em `wp-sitemap-posts-property-1.xml`): estoque parado — 3
    alterados em 2025, nenhum nos últimos 9 meses, o mais antigo de 2016 (vendidos seguem no
    site); sem rua nem coordenada (mapa vazio), bairro só no título; `/wp-json/wp/v2/property`
    responde 404.
  - Torres (Wix): atualizada (25/11/2026), mas ~25 imóveis só dentro das páginas de categoria
    (sem página por imóvel), sem bairro escrito ("centro", "bairro residencial"), outras cidades
    na mesma lista e imóveis "VENDIDO"; preço/área só em texto livre.
- 12/12/2026 — gaveta "Cadastrar praça": bairro **novo** sem ponto pede confirmação ao salvar
  ("Voltar e marcar" / "Salvar assim mesmo"); bairro já gravado sem ponto não pergunta (o usuário
  marca aos poucos), mas a gaveta mostra "N de M bairros sem ponto" e o aviso de salvo diz
  quantos continuam sem ponto. Teste `MarketPracaSheetSemPonto` (falha sem a correção).
- 12/12/2026 — **Imóveis Cambuí** (imoveiscambui.com.br, plataforma ImobiBrasil): sem termos
  próprios, mas os Termos de Uso da ImobiBrasil (§9 b) proíbem robôs; 54 imóveis em Cambuí, todos
  "Sem bairro definido". Não coletado. Facebook: robots.txt proíbe coleta automatizada sem
  permissão escrita da Meta. Não coletado.
- 12/12/2026 — **Sul Minas: fonte nova, por decisão do usuário.** Os anúncios podem aparecer em
  qualquer lugar (relatórios, apresentações, portais); o bairro que faltar o usuário preenche à
  mão. Só sob comando (`FONTES_SO_SOB_COMANDO` + CHECK `opura_market_feeds_sulminas_so_sob_comando`),
  1 página a cada 2 s, User-Agent identificado.
  - Site (medido): WordPress + Houzez, 557 imóveis no `property-sitemap.xml`, 523 alterados entre
    out. e dez./2026. Página com JSON-LD `RealEstateListing`: preço, cidade, venda/locação
    (`businessFunction`); o `floorSize` de cima é o do TERRENO e a área construída, quartos e
    banheiros vêm no `about` (casa 1740: 200 m² de lote, 70 m² construídos). **Sem rua, bairro nem
    coordenada**; o bairro só às vezes no título ("no Centro"; metade das menções ao Centro é
    "a X km do Centro"/"próximo ao Centro" e não conta).
  - Conector: `lerSiteArbo` virou `lerSitePorMapa` com `SITE_ARBO` e `SITE_SULMINAS` (listar +
    ler). Lista pelo mapa do site; o link que cita só OUTRA cidade do site (`property_city-sitemap`)
    fica de fora sem requisição (181 de 557); o resto (376) tem a página lida uma vez — aluguel,
    outra cidade e sem preço viram "pulados" e não são relidos enquanto o `lastmod` não mudar
    (`semPreco` → `pulados`; o estado antigo do site Arbo é lido pelos dois nomes). ~32 ganham
    bairro pelo título (`bairroDoTitulo`). "Colar link" de anúncio da Sul Minas usa o mesmo leitor.
  - Migration `aplicar_20271212300000_opura_market_fonte_sulminas.sql`.
- 12/12/2026 — **bairro à mão no anúncio** (para a Sul Minas, que não publica bairro): no detalhe
  do anúncio, "Escolher o bairro" (bairros cadastrados da cidade, "(sem ponto)" marcado) + "Gravar
  bairro". Grava `neighborhood_id` e o nome em `neighborhood_name_raw` (senão o gatilho do cadastro
  podia religar pelo nome antigo). Posição: só a do bairro (ou nenhuma) muda — vai para o ponto do
  bairro escolhido, ou fica sem posição se ele ainda não tem ponto; fonte/endereço/rua/manual não
  mudam (`atualizacaoDoBairro`). Ponto de bairro não entra na deduplicação
  (`fn_deduplicate_market_listing` só olha posição exata). Tabela: "Só sem bairro (N)" e ação
  "Detalhes" (antes o detalhe só abria pelo painel do mapa, inalcançável para anúncio sem posição).
- 12/12/2026 — **área vendida por m² (Sul Minas, #1043)**: o `price` do JSON-LD é o valor do m² e
  o total vem ao lado ("Total R$ …"); o preço passa a ser o total e a área sai de total ÷ m²
  (o `floorSize` desses vem com ponto de milhar).
- 12/12/2026 — **tabela de ocorrências: Agrupar e filtros + dados publicados pela fonte**.
  - Tabela: "Agrupar" padrão (§6.12) por Tipo, Bairro, Fonte ou Padrão, com contagem, preço médio
    e R$/m² médio no cabeçalho do grupo; filtros de Tipo e de Padrão (com "Sem padrão") ao lado da
    fonte; colunas "Publicado em" e "Código" (esta escondida por padrão); a busca acha pelo código.
    Banheiros e Suítes já eram gravados nas duas fontes (colunas escondidas por padrão, engrenagem).
  - Colunas novas `published_at`, `source_code`, `amenities` (migration
    `aplicar_20271212400000_opura_market_publicacao_codigo_comodidades.sql`). Sul Minas publica
    `datePosted` e `identifier`; Arbo publica `imv_cod_gaia` e `comodidades[].comodidade.cmd_nome`,
    mas NÃO a data do anúncio — a tela mostra a 1ª captura, marcada "(captura)". Detalhe do
    anúncio: código, "Publicado na fonte"/"No Market desde" com dias no ar, comodidades.
  - Gravados no anúncio novo e no já gravado relido (`dadosPublicadosDaFonte`: só o que veio — a
    fonte que não publica não apaga). Para preencher o que já estava gravado, o estado do site
    ganhou `leitura` (`VERSAO_DA_LEITURA` = 2): estado de leitura mais antiga relê, UMA vez, tudo o
    que já está gravado (`lidoAteDaLeitura` → '0000-01-01').
