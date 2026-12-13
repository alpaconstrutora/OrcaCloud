# Planta Inteligente → Espelho do comprador (unidade, andar e prédio exatos)

## Contexto

Pedido do usuário (11/12/2026): *"A planta inteligente consegue gerar a planta exata das unidades, do pavimento e do
prédio inteiro. Verifique como poderia ser feito essa integração"*.

Respostas do usuário:
- **Escopo:** as três peças: planta da unidade, planta do andar e prédio exato no 3D.
  - Sem nada gerado pela Planta, continua a torre extrudada de um contorno.
  - Com a Planta, há um **botão para escolher a versão**.
- **Estilo:** **os três**, humanizada, técnica com cotas e humanizada com cotas gerais, para o usuário escolher.

### O que existe hoje (conferido em `origin/main` e no banco, 11/12)

- **Ficha da unidade:** a "planta" é uma imagem **enviada à mão por tipologia**.
  - Tabela `empreendimento_tipologia_plantas` (`tipologia_chave`, `imagem_url`, `imagem_path`), bucket `empreendimento-midia`.
  - Casa com a unidade em `utils/espelhoPlantaDaTipologia.ts` (`chaveDaTipologia`, `plantaDaUnidade`).
  - Aparece em `components/espelho3d/FichaDaUnidade.tsx:116-127`.
- **3D:** `utils/espelhoDeVendas3d.ts` extruda **um anel por torre** (`contorno_na_planta`, enviado pela Planta) ou um
  retângulo esquemático, e fatia por unidade. O `PrismaDoEspelho` já aceita um anel qualquer por unidade e por andar
  (`anel`, `baseMm`, `topoMm`, `unitId`).
- **Andar:** não há planta de pavimento nem de prédio no Espelho. O andar é só agrupamento na lista "Unidades por andar".
- **Padrão das pontes:** os portais nunca abrem o estudo. A Planta **envia** dados já prontos ao Empreendimento.
  - Contorno da torre: `BlueprintEditor.tsx:10080-10111`, `espelhoDeVendasService.gravarContornos`.
  - Entorno: `gravarEntorno`.
  - Corte 3D por tipologia: `EnviarCorteDaUnidade.tsx`, `gravarCorteDaPlanta`, com `planta_assinatura` para avisar quando está desatualizado.
  - Este plano segue o mesmo padrão.
- **O que a Planta já sabe desenhar:**
  - `desenharPlanta(d, model, opcoes, enq)` (`utils/blueprintExport.ts:554`) com `humanizada: true`.
  - O recorte por pavimento é `modeloDoPavimento` (`utils/blueprintPranchas.ts:352`).
  - O recorte por retângulo é `OpcoesExportacao.recorte` (`blueprintExport.ts:361`).
  - Os desenhistas são SVG, Canvas/PNG e PDF.
  - Cotas: `cotasDeAmbiente`/`cadeiasPorLado` (`utils/blueprintCotas.ts`).
  - Unidades:
    - `unidadesDoPredio` (`utils/blueprintUnidadesDoPredio.ts:136`) dá a chave por unidade, `uid` ou `uid:levelUid` nas cópias do pavimento-tipo, junto com o `levelId`.
    - `medirUnidade` dá os ambientes com nome, área e anel.
    - `contornoDasUnidades(model, levelId)` dá o contorno de cada unidade num pavimento.
- **O que não existe e este plano cria:**
  - "Planta da unidade X", recortada pela unidade.
  - Humanizada com só as cotas externas.
  - Imagem do pavimento com o polígono de cada unidade.
  - Geometria por pavimento no Espelho.
- **Garden hoje:**
  - Estudo "Planta 06/12/2026", rascunho com 16 pavimentos das duas torres.
  - 8 unidades reais na Planta, uma por tipologia, Tipos 1 a 8.
  - Só **8 das 38** unidades do Empreendimento estão ligadas (`blueprint_unidade_chave`), as do 1º andar.
  - As cópias do pavimento-tipo não estão ligadas.
  - 8 plantas de tipologia enviadas à mão. O decorado só existe no Tipo 3.

## Decisões assumidas (corrigir se discordar)

1. **Quem escolhe o estilo é quem vê o Espelho:** comprador, corretor e investidor.
   - A Planta envia os três estilos de uma vez.
   - A ficha e a planta do andar ganham o seletor **Humanizada | Técnica | Com medidas**, que abre em Humanizada.
   - O selo "Imagem ilustrativa" continua sempre ligado.
2. **A versão do prédio no 3D também é escolhida por quem vê:** **Forma: Planta | Simplificada**.
   - Abre em Planta quando ela existe.
   - Sem planta enviada, o botão Planta fica desligado, com o motivo.
3. **A planta da unidade continua por tipologia:** é a mesma chave e a mesma tela de hoje.
   - A gerada pela Planta substitui a imagem enviada à mão.
   - A seção mostra "Gerada pela Planta em <data>" e o aviso "desatualizada" quando o desenho mudou, pela assinatura,
     como no corte.
   - Enviar à mão continua possível, porque vale para empreendimento sem Planta. Nesse caso a origem volta a ENVIADA.
4. **Os pinos por cômodo (E6) saem sozinhos da Planta:** um por ambiente da unidade, no ponto da etiqueta, com nome e m².
   - O pino de ambiente com o mesmo nome de uma legenda do **decorado publicado** abre aquela foto.
   - Os três estilos usam o **mesmo enquadramento**, então os pinos servem aos três.
5. **Unidade sem ligação** (`blueprint_unidade_chave`) não entra na planta do andar nem no 3D exato. O envio diz quantas
   faltam e aponta para "Trazer unidades do Empreendimento", que já existe.

## Fases (uma por PR; cada migration com autorização própria, ensaiada e aplicada por `db query -f`, nunca `db push`)

### P0: prova do desenho, sem gravar nada

- **Saída:** funções puras novas em `utils/espelhoPlantaDaPlanta.ts`, todas com o mesmo enquadramento.
  - `plantaDaUnidade(model, chave, estilo)` recorta pelo retângulo dos ambientes da unidade, mais uma margem.
  - `plantaDoPavimento(model, levelId, estilo)`.
- **Técnica:** `desenharPlanta` sem `humanizada`.
- **Humanizada:** `humanizada: true`.
- **Com medidas:** uma opção nova `cotasExternas` em `OpcoesExportacao`, que pinta só a cadeia externa
  (`cadeiasPorLado`) sobre a humanizada.
- **Pinos:** a posição da etiqueta de cada ambiente vira fração do enquadramento (x, y de 0 a 1), com nome e área.
- **Polígonos das unidades no pavimento:** vêm de `contornoDasUnidades`, em fração do enquadramento e por chave.
- **Prova:**
  - Testes puros com modelo de fixture.
  - Um script de harness que desenha o Tipo 3 e o Pavimento 1 do Garden a partir do rascunho (só leitura) nos três
    estilos, em PNG.
  - Mostro as imagens ao usuário **antes** da P1. É pedido visual, e o certo é mostrar cedo.

### P1: planta da unidade em três estilos, com pinos (cobre a E6)

- **Migration `aplicar_<prefixo>_planta_da_planta_unidade.sql`:**
  - Em `empreendimento_tipologia_plantas`:
    - `origem` (ENVIADA | PLANTA), `planta_assinatura`, `planta_estudo_id`;
    - `variantes jsonb` `{tecnica_url, tecnica_path, cotas_url, cotas_path}`; a `imagem_url` atual é a humanizada.
  - Em `empreendimento_mapa_pinos`: `rotulo`, `area_m2`, porque o pino de TIPOLOGIA não aponta para área comum.
  - Helper `fn_espelho_mapas_das_tipologias(emp)`, só para o `service_role`.
  - Reescrever, a partir do `pg_get_functiondef` vivo, `fn_broker_portal_get_espelho` e `fn_espelho_de_vendas_das_obras`:
    - as plantas passam a levar `variantes`;
    - entra a chave `mapas_das_tipologias`.
  - Repetir o `REVOKE`/`GRANT` em cada reescrita.
  - `fn_espelho_publico_get` só repassa os dados, então conferir.
- **Planta:** `components/blueprint/TelaUnidades.tsx` e `EnviarCorteDaUnidade.tsx` ganham o botão
  **"Enviar planta ao Espelho"**, ao lado do corte. O botão:
  - gera os três PNGs com `DesenhistaCanvas` (`services/blueprintExportService.ts:250`);
  - sobe os arquivos ao bucket `empreendimento-midia`;
  - grava a planta e o mapa TIPOLOGIA com os pinos;
  - relê do banco para mostrar o que ficou gravado.
- **Serviços:** `empreendimentoTipologiaPlantasService.gravarPlantaDaPlanta` e
  `empreendimentoMapasService.substituirPinosDaTipologia`. Toda escrita confere a linha devolvida.
- **Empreendimento:** `PlantasPorTipologiaSecao.tsx` mostra a origem, a data, o aviso de desatualizada e os três estilos.
- **Espelho:**
  - `FichaDaUnidade.tsx` ganha o seletor de estilo e mostra os pinos com `components/ui/ImagemComPinos.tsx` em modo
    leitura (já existe, da E5).
  - O pino abre o cartão do cômodo (nome, m² e a foto do decorado, quando houver).
  - A leitura vem de `utils/espelhoPlantaDaTipologia.ts`, `espelhoDoEstoque.ts` e `espelhoDoInvestidor.ts`.
- **Testes:**
  - a trava de texto da migration;
  - `leitoresDoDecorado` se a função nova ler o decorado;
  - testes de componente da ficha e do envio;
  - o harness `docs/spikes/espelho-vendas-3d/passeio.mjs`.

### P2: planta do andar

- **Migration:** `empreendimento_towers.espelho_planta jsonb` e `espelho_planta_em`, devolvidos pelas duas RPCs do
  Espelho como já acontece com o contorno. O formato:
  ```
  {versao:1, assinatura, pavimentos:[{andares:[1,2,3], nome, elevacaoMm, alturaMm,
     imagens:{humanizada, tecnica, cotas}, unidades:[{unit_id, poligono:[[x,y]…] em fração}],
     comuns:[{nome, poligono}]}]}
  ```
- **O pavimento-tipo** gera **uma** imagem para vários andares. Cada andar tem as próprias unidades, pelas chaves
  `uid:levelUid` ligadas.
- **Planta:** o botão **"Enviar prédio ao Espelho"** gera as imagens de todos os pavimentos das torres ligadas e grava o
  jsonb.
  - Fica no mesmo painel do envio de contorno, `BlueprintEditor.tsx:12839`, e do corte na Tela Unidades.
  - Diz "N unidades sem ligação" antes de enviar.
  - O andar com a unidade da tipologia, mas sem ligação, fica de fora, com o motivo.
- **Espelho:**
  - Na lista "Unidades por andar" de `Espelho3D.tsx`, cada andar ganha **"Planta do andar"**, desligado com o motivo
    quando falta.
  - Abre um componente novo, `components/espelho3d/PlantaDoAndar.tsx`, num Modal com a imagem.
  - Sobre a imagem vai um SVG com os polígonos pintados pela situação, usando a mesma paleta do 3D e só
    Disponível/Reservada/Vendida.
  - Tocar na unidade abre a ficha. O seletor de estilo é o mesmo da P1.
- **Testes:**
  - os polígonos em fração;
  - o andar do pavimento-tipo;
  - a unidade sem ligação, que fica fora;
  - o componente, com Esc no `document` (o Modal escuta lá);
  - o harness.

### P3: prédio exato no 3D, com botão de versão

- **Dados:** o mesmo `espelho_planta` da P2 ganha, por pavimento, a pegada e o anel de cada unidade em mm, nas
  coordenadas do contorno que já existe. Assim o sol, o entorno e as vistas continuam alinhados.
  - Sai de `contornoDasUnidades` e `medirUnidade`.
  - Entra no envio da P2, então **sem migration nova**.
- **Cena:** em `utils/espelhoDeVendas3d.ts`, `montarCenaDoEspelho({…, forma: 'PLANTA' | 'SIMPLIFICADA'})`.
  - Com `espelho_planta` e forma PLANTA, cada unidade ligada vira um prisma com o anel real, no pavimento real.
  - As áreas comuns e as garagens viram prismas neutros, com `unitId: null`.
  - Sem `espelho_planta`, a cena é a de hoje, sem mudança.
- **Espelho:** `Espelho3D.tsx` ganha o botão **Forma: Planta | Simplificada** na linha de controles, ao lado de Sol e
  Lazer. Sem planta, o botão Planta fica desligado e diz "A Planta deste prédio ainda não foi enviada ao Espelho".
- **Testes:**
  - a cena com e sem planta;
  - a unidade sem ligação, que cai para a fatia simplificada só naquele andar, ou o andar inteiro simplificado (a
    decidir na P0, conforme o resultado no Garden);
  - o harness;
  - o celular, por desempenho com 16 pavimentos.

### Depois das três fases: caso real

Garden, por ordem:
1. Ligar as 30 unidades que faltam com "Trazer unidades", trabalho do usuário com a minha ajuda.
2. Enviar a planta das 8 tipologias e o prédio.
3. Abrir o link do geraldo num celular e passar por: ficha nos três estilos, pinos, planta do andar, Forma
   Planta/Simplificada.
4. Conferir no banco.

## Estado

- [x] **P0 (11/12/2026)** — `utils/espelhoPlantaDaPlanta.ts` + `__tests__/espelhoPlantaDaPlanta.test.ts`; `desenharPlanta` ganhou
  `semCarimbo` e `cotasGerais`; `pecasDaUnidade`/`comMobiliarioSugerido` saíram de `espelhoDecoradoDaPlanta.ts` (o corte usa
  os mesmos); `DesenhistaCanvas` exportado. Harness `docs/spikes/planta-no-espelho/` (o payload do estudo entra por arquivo
  LOCAL, nunca no repositório). Rodado no rascunho do Garden: as 8 tipologias nos 3 estilos e o Térreo com as 8 unidades,
  0 erro de console. Imagens mostradas ao usuário antes da P1.
- [x] **P1 (11–12/12/2026)** — planta da unidade nos 3 estilos com os pinos dos cômodos.
  - **Banco:** migration `aplicar_20271211200000_planta_da_planta_no_espelho.sql` (ensaiada e aplicada com autorização em
    11/12): colunas `origem`, `planta_assinatura`, `planta_estudo_id`, `tecnica_*`, `com_medidas_*`, `pinos` em
    `empreendimento_tipologia_plantas`, com os CHECKs; as duas funções do Espelho entregam origem, estilos e pinos (sem
    caminho de arquivo nem assinatura). `fn_espelho_publico_get` e `fn_investor_portal_get_espelho` repassam cada planta
    inteira (conferido no banco em 12/12).
  - **Planta:** Tela Unidades ganhou a coluna "Planta no Espelho" e o botão (`EnviarPlantaDaUnidade`): gera os 3 PNGs
    no navegador (`plantaEmPng`), mostra a prévia com os pinos e grava (`gravarPlantaDaPlanta`). A situação usa a
    assinatura da PLANTA (a do corte + os nomes de venda: renomear o cômodo desatualiza a planta, não o corte).
  - **Empreendimento:** a seção de plantas diz "Gerada pela Planta em … · 3 estilos · N cômodos" ou "Imagem enviada";
    trocar à mão a gerada pede confirmação (estilos e pinos saem).
  - **Portais:** a ficha abre `PlantaDaUnidadeNoEspelho` — seletor só com os estilos que existem, pinos, cartão do
    cômodo com área e a foto do decorado de mesmo nome ("Dormitório 1" acha "Dormitório"), selo de origem.
  - **Mesmo enquadramento nos 3 estilos** (`planejarOsTresEstilos`): os pinos valem para todos.
  - **Cotas:** os negativos vinham do CONTORNO com pontas de largura zero (vai e volta pela mesma reta) — o
    intermediário caía fora do lado. Corrigido na raiz (`ladosDoContorno` tira as pontas; vale também para as
    pranchas). As cotas de cada cômodo ainda se sobrepõem no desenho importado: a **técnica ficou só com as cotas
    gerais** (a decisão do usuário para esse caso), em linha, sem cor, com mobiliário.
- [x] **P1b (12/12/2026) — humanizada externa.** Pedido do usuário: as plantas humanizadas do Garden são renders de
  altíssima qualidade feitos fora; o envio da P1 as trocaria pela gerada e apagaria o arquivo. Agora, no envio:
  - **Humanizada: Gerada pela Planta | Imagem externa** — a externa é a que a tipologia já tem (abre escolhida; o arquivo
    NUNCA é apagado) ou outra enviada na hora. A Técnica e a Com medidas seguem sempre geradas.
  - **Pinos na externa: opcionais, padrão ligado** (decisão do usuário). Primeira versão (#1035): alinhamento de 2
    pontos — no caso real (Tipo 3, print de 12/12) o usuário marcou dois cômodos vizinhos e o erro cresceu do outro
    lado da planta. **Trocado (sugestão do usuário) por pinos AUTOMÁTICOS + ajuste à mão:** o app acha o desenho
    dentro do render (`caixaDoConteudo`: o que não é o fundo liso dos cantos) e encaixa nele a caixa da unidade na
    gerada (`caixaDaUnidadeNaImagem` → `pinosNaCaixa`, eixo a eixo); quem envia arrasta na prévia os que ficaram fora
    do lugar. **Espelhar ↔/↕** vira a posição automática quando o render está invertido. Medido nos 8 renders do
    Garden: a caixa do desenho certa nos 8; os pinos no cômodo certo em 6, e nos Tipos 5 e 6 com Espelhar ↕. Com a
    mesma imagem, o próximo envio começa dos pinos gravados. A coluna `humanizada_alinhamento` ficou sem uso (null).
  - **Portais:** cada estilo tem os seus pinos e o seu selo — a externa sai como "Imagem ilustrativa"
    (`pinosDoEstilo`, `seloDoEstilo`).
  - **Banco:** migration `aplicar_20271212200000_planta_humanizada_externa.sql` (ensaiada e aplicada com autorização em
    12/12): `humanizada_externa`, `pinos_humanizada`, `humanizada_alinhamento` com CHECKs (só na origem PLANTA); as
    duas funções do Espelho entregam os dois primeiros (o alinhamento fica só no cadastro). ACL igual à de antes.
- [x] **P2 (12/12/2026) — planta do andar: no ar (#1046, merge 3a1411a em 13/12/2026).** A migration foi ensaiada e aplicada com autorização em 12/12, e depois RENOMEADA para `aplicar_20271212600000_…` (o prefixo colidia com a do Market; não rodar de novo).
  Pedido do usuário (12/12/2026), à pergunta "A P2 precisa de uma alteração nova no banco, que só aplico com a sua
  autorização": *"autorizado"*. Quem aplica é o agente que coordena, depois de ler.
  - **Banco:** `aplicar_20271212600000_planta_do_andar_no_espelho.sql` — `empreendimento_towers.espelho_planta jsonb` e
    `espelho_planta_em timestamptz`, com CHECK (objeto da versão 1, lista de pavimentos, até 2 MB; a data anda junto). As
    funções que MONTAM as torres — `fn_broker_portal_get_espelho` e `fn_espelho_de_vendas_das_obras` — reescritas a partir
    das definições vivas (as chaves da P1/P1b todas, conferidas por teste) e entregando a planta sem `arquivos`,
    `assinatura` e `estudo_id`. `fn_espelho_publico_get`, `fn_investor_portal_get_espelho` e `fn_investor_get_espelho`
    repassam as torres inteiras (conferido no banco), então não mudam. Gravação: o UPDATE da torre pela RLS de hoje
    (como o contorno), sem função nova. ACL repetida igual à de antes. Ensaio com ROLLBACK em 12/12: as 2 colunas, os 2
    CHECKs, as duas funções com a chave nova e as da P1b, ACL igual, chamadas de prova ok; depois, 0 coluna no banco.
  - **Planta:** no painel do bloco, abaixo do contorno, "Planta dos andares no Espelho: nunca enviada / em dia /
    desatualizada" (pela assinatura do desenho dos pavimentos + andares + ligações), "N unidades sem ligação ficam fora"
    e o botão **"Enviar prédio ao Espelho"** (desligado com o motivo). O diálogo (`EnviarPredioAoEspelho`) mostra por
    torre os pavimentos e os andares, a lista das sem ligação com o motivo, as duplex e os pavimentos fora, e a prévia
    de cada pavimento nos 3 estilos (os mesmos PNGs que vão). Grava uma torre por vez (`gravarPlantaDoPredio`): sobe os
    PNGs em `<org>/<empreendimento>/predio/<torre>/`, confere a linha que voltou, e só então apaga os do envio anterior.
  - **Portais:** cada andar da lista "Unidades por andar" ganhou o botão da planta (desligado com o motivo: prédio sem
    planta enviada, ou andar que ela não cobre). `PlantaDoAndar` abre num Modal: a imagem, o SVG com as unidades do
    andar pintadas pela paleta, a legenda com as contagens, a lista das unidades (o caminho do teclado), o seletor de
    estilo e o selo. Tocar na unidade fecha e seleciona a ficha. Vale para os três portais (público, corretor,
    investidor), pela leitura da coluna em `espelhoDoEstoque` e `espelhoDoInvestidor`.
  - **Decisão minha:** `poligonos` (a lista de cômodos da unidade) no lugar de um `poligono` só — a unidade é a soma dos
    cômodos e nem sempre é um anel; e cada unidade leva o `andar` dela (o pavimento-tipo cobre vários).
  - **Decisão minha:** com duas torres no mesmo pavimento do desenho, cada torre recebe o RECORTE das unidades dela com
    1,5 m de folga; o cômodo que atravessa (o hall) é cortado no retângulo.
  - **Decisão minha:** permutada conta como Vendida (não está à venda); "outro status" fica só com o contorno cinza.
    Selo "Gerada do projeto · imagem ilustrativa".
  - **Decisão minha:** o botão fica só no painel do bloco (uma operação, um lugar) — não na Tela Unidades, que é da
    planta da unidade.
  - **Decisão minha:** o botão da planta na lista fica fora do Tab (a lista já tem o roving): chega-se a ele pela seta →
    no fim da linha; ← volta às unidades.
  - **Decisão minha:** o lado maior da imagem do pavimento vai até 5.000 px (menos px/mm quando o andar é grande) e cada
    imagem até 10 MB.
  - **Decisão minha:** a unidade duplex (cômodos em dois pavimentos) fica fora, com o motivo; o Espelho montado só pelo
    estoque (sem torres do Empreendimento) fica sem planta do andar; unidade sem `floor` no Empreendimento não se liga.
  - **Testes:** `espelhoPlantaDoAndar.test.ts`, `espelhoPlantaDoPredioService.test.ts`,
    `plantaDoAndarNoEspelhoMigration.test.ts`, `components/PlantaDoAndar.test.tsx`,
    `components/EnviarPredioAoEspelho.test.tsx` (sintéticos). O harness `passeio.mjs` não foi rodado. Roteiro de
    conferência no app, para depois da migration: `c:/tmp/pwtest/conferencia-espelho-p2.cjs`.
- [ ] **P3 (13/12/2026) — prédio exato no 3D: NO AR (#1058, 13/12); celular medido; falta o caso real.** Pedido do usuário (13/12/2026): *"Inicie p3"*; depois, *"Fica com p3"*.
  - **Dados (sem migration):** o envio do prédio (P2) leva, por unidade, `anelMm` — o contorno em mm do desenho, a
    UNIÃO dos cômodos dela (`contornosDaUniao`, `utils/espelhoContornoDaUnidade.ts`) — e, por pavimento, `comunsMm`: o
    resto do andar (tudo o que não é das unidades enviadas, com nome ou sem), unido, neutro no 3D. Os cômodos da Planta
    saem do arranjo dos EIXOS das paredes, então os de uma unidade se encostam sem fresta; a união tira os lados comuns
    (partidos antes nos vértices do outro lado, o "T") e emenda o resto, ao milímetro inteiro.
  - **Leitura:** `plantaDoPredioDaColuna` lê `anelMm` e `comunsMm` (o torto sai sem derrubar a planta do andar); a
    unidade que não se mostra a quem lê sai da planta do andar, mas a forma dela fica em `ocultasMm`, para guardar o
    lugar no 3D, neutra. `temFormaExata` diz se o envio é da P3.
  - **Cena:** `montarCenaDoEspelho` devolve `prismas` (na forma da Planta quando alguma torre a tem) e
    `prismasSimplificados` (a de sempre), e `motivoSemFormaDaPlanta`. Por andar: com o pavimento enviado e TODAS as
    unidades visíveis com forma, cada unidade vira um prisma no contorno dela, as ocultas e o resto do andar neutros; o
    pavimento e a altura continuam os do Empreendimento (sol e vistas não mudam).
  - **Espelho:** `Espelho3D` ganhou "Forma: Planta | Simplificada" na linha do Lazer e do Sol (só com o desenho 3D).
    Sem a forma, "Planta" fica desligada com o motivo escrito: nunca enviada / enviada antes da P3 (reenviar) / torre sem
    contorno.
  - **Decisão minha:** a cena traz as DUAS formas (no lugar de `montarCenaDoEspelho({forma})` do plano): o botão troca
    sem os três portais remontarem a cena; as unidades são as mesmas nas duas, então legenda, lista, ficha e planta do
    andar não mudam.
  - **Decisão minha:** um prisma por unidade (o contorno unido), não um por cômodo — a lista, as contagens e a seleção
    contam uma vez cada unidade.
  - **Decisão minha (a "decidir na P0"):** o andar com alguma unidade visível sem forma (sem ligação, ou duplex) cai
    INTEIRO no simplificado, com o aviso "o Pavimento N aparece simplificado — K unidades sem a forma" — misturar fatias
    e contornos sobreporia.
  - **Decisão minha:** a fachada fica no EIXO da parede (o arranjo da Planta): meia parede menor que o contorno do
    bloco, uns 10 cm — invisível na escala do prédio.
  - **Decisão minha:** a forma exata só vale para a torre com contorno da Planta (a esquemática não está nas
    coordenadas do desenho).
  - **Decisão minha:** a assinatura do envio passou à v2: os prédios enviados antes aparecem "desatualizada" na Planta,
    para o reenvio trazer a forma.
  - **Decisão minha:** o Espelho abre na forma da Planta quando ela existe.
  - **Testes:** `espelhoContornoDaUnidade.test.ts` (união: lado comum, T, L, sentido, pedaços, pátio, 1 mm),
    `espelhoPredioExato.test.ts` (envio, leitura, cena), `components/Espelho3D.test.tsx` (o botão). Conferência no app
    (`c:/tmp/pwtest/conferencia-espelho-p3.cjs`, 13/12): 26 ok — envio com a 101 de dois cômodos num contorno só e o
    hall neutro; o Espelho de verdade abrindo na forma da Planta, trocando para a simplificada, a 101 escolhida pela
    lista; o 2º andar (a 202 sem ligação) simplificado com o aviso.
  - **Celular com 16 pavimentos (13/12, medido):** "prédio como o Garden", o andar real das 8 unidades como tipo de
    2 torres × 16 andares (128 unidades; roteiro fora do repo, `c:/tmp/pwtest/conferencia-garden-espelho-16.cjs`).
    Pixel 7 emulado num navegador próprio, CPU 4× mais lenta: 1º quadro ~0,85–1 s, giro a 60 quadros/s, toque na
    unidade 0,2 s. O harness `passeio.mjs` não foi rodado (o roteiro acima cobriu o mesmo caminho).
  - **Achados do teste do Garden (13/12):** só 37/128 unidades saíram com a forma. Causas e consertos:
    - [x] a cópia do pavimento tipo não levava os guarda-corpos e a varanda sumia nas cópias: kernel 0.124.0, PR #1061
      (`docs/planos/2026-12-13-guarda-corpo-na-copia-do-tipo.md`). O #1061 e o #1062 estão no ar em 13/12 (aefdd5e);
    - [x] o pedaço solto de 0,19–0,29 m² (shaft/nicho da unidade) dava dois pedaços na união e a forma era
      descartada. Agora `contornoDaUnidade` ignora o pedaço abaixo de 1 m² (`AREA_MINIMA_DO_PEDACO_MM2`); dois
      pedaços de verdade continuam sem contorno (andar simplificado, com o aviso). Testes: `contornoDaUnidade` (4) e
      a 101 com shaft solto no hall (`espelhoPredioExato.test.ts`). Pedido do usuário (13/12/2026), sobre
      *"Ataco o 1 primeiro, depois o 2?"*: **"sim"**.
    - [x] rodar de novo o teste do Garden com os dois consertos no ar (13/12, `main` aefdd5e): **128/128 com a
      forma** (64 por torre). Cada posição de unidade tem a mesma área nos 16 andares, então a cópia agora é igual
      ao tipo, com a varanda. O celular foi medido sozinho, com CPU 4×: giro entre 57 e 61 quadros/s, 1º quadro em
      1,2 s. Na rodada junto do navegador do computador deu 5 quadros/s, mas era a disputa entre os dois navegadores,
      como na 1ª medida.
    - [x] as geometrias da GPU do Espelho subiam a cada reconstrução da cena (forma, luz, seleção), +2 a +10 por
      vez. O defeito era anterior à P3: a geometria antiga recebia `dispose()` fora do `<Canvas>` e um quadro ainda a
      desenhava, então o renderer a registrava de novo. Consertado no PR #1067, no ar em 13/12 (cdb6dc6): criar e
      liberar dentro do `<Canvas>` (`docs/planos/2026-12-13-espelho-vazamento-de-geometria.md`).
- [ ] caso real

### Pendências (atualizado em 13/12/2026, `main` cdb6dc6)

As fases P0, P1, P1b, P2 e P3 estão no ar. O que falta é o caso real (Garden), e ele depende de trabalho no desenho
real:
- [ ] **Andares do Garden desenhados.** Só o Térreo e o Pavimento 1 têm paredes. Caminho mais curto: marcar o andar
  das unidades como pavimento tipo dos demais. O teste "prédio como o Garden" (13/12) mostrou 128/128 unidades com a
  forma nesse arranjo.
- [ ] **Planta de fundo no pavimento certo.** A única prancha do Garden ("fundo · tipo limpa.dwg") está no
  `lvl_0001` ("Torre B · Estacionamento 2"), conferido por SELECT em 13/12. Desde o #1068 (13/12) se move pelo
  seletor "Pavimento" na linha da prancha (`docs/planos/2026-12-13-mover-prancha-de-pavimento.md`, item 6). Quem
  move é o usuário; eu confiro por SELECT.
- [ ] **Ligar as unidades e enviar.** Os passos 1 a 4 de "Depois das três fases: caso real": ligar as unidades,
  enviar as 8 tipologias e o prédio, passar pelo link do geraldo no celular e conferir no banco.
- [ ] **Entorno do Garden (fora destas fases):** norte, latitude e vizinhos, para ligar o "Sol do lugar". Nenhum
  Empreendimento tem `espelho_entorno` hoje (SELECT, 13/12).

Resolvidos depois de listados como pendência:
- o texto de recusa do envio da planta falava "o corte…": corrigido no #1042;
- os três testes instáveis (TelaDeAssinatura, SeletorDeTipoLote, EnviarPlantaDaUnidade): resolvidos no #1057.

### Decisões tomadas na P0 (para o usuário corrigir se discordar)

- **Escala 1:100, 12 px/mm.** Em 1:50 o texto (tamanho fixo de papel) sumia no celular: a unidade dava 2.800 px para 13 px
  de letra.
- **Só a unidade:** as paredes da unidade são APARADAS na caixa dela (a fachada que atravessa o prédio para na face de
  fora da última parede da unidade); os vãos fora do trecho saem.
- **Nome de venda:** "Ambiente 73" (o genérico da importação) vira o rótulo do USO ("Banheiro"), numerado quando repete
  na unidade ("Dormitório 1/2/3"); nome dado no estudo fica; uso "Outro" genérico fica sem nome e sem pino. O rótulo do
  uso vem do catálogo da organização quando o editor o dá (`RotuloDoUsoNoDesenho`).
- **Pino à esquerda do nome** (o nome sai do centro do cômodo para a direita).
- **Unidade sem móvel** recebe o kit sugerido numa cópia, como o corte 3D (24 móveis no Tipo 3 do Garden).

### O que a P0 mostrou do Garden

- Só **2 pavimentos desenhados** ("Térreo" e "Pavimento 1", 185 paredes cada); os outros 14 estão vazios e nenhum é cópia
  de pavimento-tipo. As 8 unidades estão no "Térreo". A planta do andar (P2) e o prédio exato (P3) dependem de o estudo
  ter os andares desenhados (ou de o andar-tipo ser marcado como tipo dos demais).
- Os cômodos vêm todos como "Ambiente NN" (por isso o nome de venda pelo uso).
- As cotas da técnica e da "com medidas" saem com pedaços de 0,05–0,08 m e alguns valores negativos ("-1,68") — o motor
  de cadeias (`cadeiasPorLado`) é o mesmo da prancha; a investigar na P1. **Resolvido na P1** (ver Estado).

## Riscos

- **Desenho:** a Planta é a fonte única. Se o desenho estiver errado, por exemplo com uma parede faltando no DXF, o
  comprador vê o erro. O aviso "desatualizada" e o seletor de versão mitigam, sem resolver.
- **Peso:** o jsonb do prédio e as imagens, 3 estilos × 16 pavimentos no Garden, mais as 8 tipologias. As imagens ficam
  no bucket, e no JSON vão só as URLs.
- **Duplex** (unidade em dois pavimentos): o corte já recusa. A planta da unidade gera uma imagem por pavimento da
  unidade, como abas, ou fica fora na primeira versão. A P0 decide, conforme houver no Garden. Hoje não há.

## Verificação

- Para cada fase:
  - `node --max-old-space-size=12288 node_modules/typescript/bin/tsc --noEmit -p .`;
  - os testes vizinhos e de guarda;
  - `check-ui-standard.sh` nos componentes;
  - o harness `passeio.mjs` com 0 erro de console;
  - o CI todo verde antes do merge.
- **Migrations:** ensaio com `BEGIN … RAISE EXCEPTION 'ENSAIO' … ROLLBACK`. Depois de aplicar:
  - ACLs iguais às de antes;
  - anon sem SELECT nas tabelas;
  - `check-rls-postura.sh` limpo.
- **Fim de cada fase:** `conferir-producao.sh` e a conferência no banco do que o usuário enviar do Garden.
