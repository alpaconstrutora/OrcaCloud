/**
 * Unidades e política numérica do kernel geométrico (Spike A, braço TypeScript).
 *
 * Regra única do PRD §9.2: comprimento persiste em MILÍMETROS INTEIROS. Ponto
 * flutuante só existe dentro de um cálculo intermediário e nunca sobrevive a ele —
 * toda saída volta a inteiro por `roundToMm`.
 *
 * Por que inteiros: o critério do Spike A é igualdade bit a bit do payload canônico
 * entre navegador e servidor. Com float, duas somas na mesma ordem lógica mas em
 * ordem de avaliação diferente já divergem no último bit, e o hash muda sem que a
 * geometria tenha mudado. Com inteiro, a igualdade é estrutural.
 *
 * Faixa segura: uma edificação cabe em ±100.000 mm (100 m). Produtos vetoriais em
 * `geom.ts` chegam a ~1e10, muito abaixo de Number.MAX_SAFE_INTEGER (~9e15), então
 * os predicados de orientação são EXATOS — não aproximados.
 */

/**
 * Identifica a implementação e a política numérica. Entra no hash do snapshot.
 *
 * 0.2.0 — o payload canônico passou a referenciar nível e parede por ÍNDICE em vez
 * de `levelId`/`wallId`. A geometria não mudou; a serialização sim, e por isso todo
 * hash anterior é incompatível por construção. Snapshot gravado com 0.1.0 continua
 * legível pelo `kernel_version` que carrega — é para isso que ele existe.
 *
 * 0.4.0 (14/08/2026) — `Opening` ganhou `hingeAtStart`/`swingReversed` (girar e
 * espelhar o símbolo de porta). Payload gravado sob 0.3.0 não tem os dois campos;
 * `modelFromCanonicalPayload` os lê com `?? true`/`?? false`, o mesmo padrão de
 * `labels` na entrada 0.3.0 — snapshot antigo continua legível, só não recalcula
 * hash igual ao de hoje.
 *
 * 0.5.0 (21/08/2026) — `Boundary` ganhou `kind` (TERRENO/DIVISA) e `papel`
 * (frente/fundos/laterais), para a ferramenta de terreno. Os atributos viajam no
 * PAYLOAD, e não numa tabela ao lado, porque `modelFromCanonicalPayload`
 * reconstrói os limites com ids `bnd_` NOVOS — id de limite não sobrevive a
 * publicar+recarregar, então referência externa por id se perderia no primeiro
 * publish. Payload sob 0.4.0 não tem os campos; lidos como `'DIVISA'`/`null`,
 * que é o que aquele desenho significava.
 *
 * 0.6.0 (21/08/2026) — a ESCRITURA entrou no modelo: `Boundary` ganhou
 * `medidaEscrituraMm` e `confrontante`, e o modelo ganhou `areaEscrituraMm2`. É a
 * mesma razão da entrada 0.5.0 levada ao dado da matrícula — e vale também para o
 * RASCUNHO, não só para o snapshot: `blueprint_branches.draft_payload` guarda este
 * mesmo payload canônico, então o que não está aqui se perde já no autosave, sem
 * publicação nenhuma. Payload sob 0.5.0 não tem os campos; lidos como `null`, que
 * é "ninguém informou" — e não se compara desenho com escritura que ninguém deu.
 *
 * 0.7.0 (23/08/2026) — a PORTA DE CORRER: `Opening` ganhou o tipo `sliding` e o
 * campo `embutida` (folha no bolso da parede ou sobre a face). A entrada estava
 * FALTANDO nesta lista — a constante subiu e o histórico não, e quem viesse
 * depois leria "0.6.0" como a última mudança. Registrada aqui em 30/08/2026, ao
 * subir para 0.8.0. `embutida` é emitida só em abertura de correr, então nenhum
 * desenho sem porta de correr mudou de forma.
 *
 * 0.8.0 (30/08/2026) — `Wall` ganhou `alinhamento` (`EIXO`/`DIREITA`/`ESQUERDA`):
 * de que lado do eixo estava o traço que o usuário clicou. O campo não move nada
 * e não muda a topologia — `a`/`b` continuam sendo o eixo, e a conexão continua
 * pelo eixo. Ele existe porque o lado era estado só da FERRAMENTA de desenho,
 * aplicado uma vez no clique e esquecido: mudar a espessura depois crescia a
 * parede para os dois lados e a face apontada andava meia espessura. Emitido
 * SÓ quando difere de `'EIXO'` — pela razão da entrada 0.6.0 levada à parede:
 * a chave entraria em toda parede do acervo, mudando a forma canônica de
 * desenhos que não têm nada a ver com traçado pela face. Ausente = `'EIXO'`,
 * que é exatamente o que aquelas paredes sempre significaram.
 *
 * 0.9.0 (30/08/2026) — a ESTRUTURA entrou no modelo: `structures`, uma família com
 * seis tipos (pilar, viga, laje, estaca, bloco de coroamento, viga de fundação) e
 * três formas geométricas. É a primeira família nova desde `Boundary`, e entra no
 * payload pela razão da entrada 0.5.0 — `modelFromCanonicalPayload` reatribui ids
 * `str_` novos, então referência externa por id se perderia no primeiro publish.
 *
 * A chave `structures` é emitida SÓ quando há alguma estrutura, e não como `[]`:
 * é o mesmo cuidado de `areaEscrituraMm2` (0.6.0) e `alinhamento` (0.8.0) levado a
 * uma família inteira. Emitir o array vazio acrescentaria a chave a todo desenho
 * do acervo — nenhum deles tem um pilar, e nenhum deles deveria mudar de forma
 * canônica por causa disso. Ausente e `[]` são a mesma coisa na volta.
 *
 * ⚠️ As estruturas NÃO entram no arranjo planar: `Space` continua saindo só de
 * paredes e limites. Um pilar no meio da sala não parte o ambiente. Isso não é
 * detalhe de render — é o que garante que acrescentar estrutura a uma planta não
 * mexe em área de piso, rodapé nem revestimento.
 *
 * 0.10.0 (01/09/2026) — `cedeSobreposicao` entrou em `Wall` e em `Structural`: a
 * decisão de quem abre mão do volume que dois componentes dividem. Pedido do
 * usuário depois de ver, no 3D, um pilar atravessando uma parede — e o que
 * estava errado não era a imagem (pilar embutido é normal na obra), era o
 * quantitativo pagando o mesmo metro cúbico duas vezes.
 *
 * Guarda a DECISÃO, nunca o volume: o número é recalculado a cada leitura
 * (`sobreposicao.ts`), senão mover o pilar deixaria para trás um desconto
 * obsoleto — que não some da tela, vira número plausível.
 *
 * A chave é emitida SÓ quando `true`, nos dois lados, pela razão das entradas
 * 0.6.0 e 0.8.0: emitir `false` acrescentaria a chave a toda parede e a toda
 * peça do acervo, mudando a forma canônica de desenhos que nunca tiveram um
 * pilar embutido. Ausente e `false` são a mesma coisa na volta.
 *
 * 0.11.0 (01/09/2026) — a PAREDE VIROU MULTICAMADA: `Wall` ganhou `camadas`,
 * uma lista de faixas com espessura, função construtiva e código de catálogo.
 * Uma parede real não é homogênea — bloco 140 com reboco 25 de cada lado são
 * três materiais, três preços e três serviços —, e sem isso o quantitativo só
 * sabia dizer "2,4 m³ de alvenaria", que não compra bloco nem argamassa.
 *
 * ⚠️ `thicknessMm` CONTINUA sendo a única espessura que a geometria lê. As
 * camadas são uma decomposição dela, e a soma é invariante
 * (`LAYERS_THICKNESS_MISMATCH`). Foi a decisão mais importante da entrada: se
 * as duas pudessem divergir, a parede seria desenhada com uma medida e orçada
 * com outra, e nada na tela diria qual das duas está errada. Para o usuário a
 * soma é que manda — `SetWallLayers` recalcula a espessura, e `SetThickness`
 * numa parede com camadas é recusado em vez de redistribuir os milímetros em
 * silêncio.
 *
 * ⚠️ O material é um CÓDIGO OPACO (`itemCode`), nunca um item resolvido.
 * Resolver exigiria consultar o catálogo no banco, e o payload deixaria de ser
 * função só do desenho: o mesmo traço geraria hashes diferentes conforme o
 * catálogo do dia. `descricao` viaja junto como cache de rótulo, e por isso
 * fica FORA da assinatura que compara composições — o catálogo pode mudar a
 * grafia sem que a parede tenha mudado.
 *
 * A chave `camadas` é emitida SÓ quando existe, pela razão das entradas 0.6.0,
 * 0.8.0, 0.9.0 e 0.10.0: emitir sempre acrescentaria a chave a toda parede do
 * acervo, mudando a forma canônica de desenhos homogêneos que não têm nada a
 * ver com composição. Ausente = homogênea, que é o que todos eles significavam.
 * Lista VAZIA, ao contrário de `structures: []`, é ERRO e não sinônimo de
 * ausente: aqui as duas escritas conviveriam no mesmo campo e o round-trip
 * pararia de fechar byte a byte.
 *
 * Entrou junto um desempate novo na ORDEM CANÔNICA das paredes, por assinatura
 * de camadas. Sem ele, duas paredes de mesma geometria e mesma espessura total
 * com composições diferentes ficavam em ordem indefinida, e o hash mudava sem a
 * geometria ter mudado.
 *
 * ─── 04/09/2026 — IDENTIDADE DE ELEMENTO, SEM BUMP ─────────────────────────
 *
 * Todo elemento ganhou `uid` (ver `identity.ts`), e o payload ganhou a chave de
 * topo `identity`. A versão NÃO subiu, de propósito: esta string versiona a
 * FORMA HASHEADA do payload, e a forma hasheada não mudou — `identity` fica
 * fora do hash por construção (`canonical.ts`). Subir a versão mudaria o hash
 * de todo o acervo por um dado que não é conteúdo, e os goldens provam que
 * nada mudou: passaram sem recaptura. O sidecar tem a própria marca
 * (`identity.v = 1`).
 *
 * ─── 0.11.0 → 0.12.0 (04/09/2026) — O TELHADO ──────────────────────────────
 *
 * `roofs` entrou no modelo: a ÁGUA, um plano inclinado de cobertura (ver
 * `telhado.ts`). É CONTEÚDO — muda o que o desenho afirma e o que o orçamento
 * compra —, então entra no hash, e por isso a versão sobe.
 *
 * A chave é emitida SÓ quando há alguma água, pela disciplina de `structures`,
 * `areaEscrituraMm2` e `alinhamento`: emitir `"roofs":[]` sempre acrescentaria
 * a chave a TODO desenho do acervo e mudaria a forma canônica de plantas que
 * não têm um telhado sequer.
 *
 * ⚠️ Mesma prova, refeita ANTES de tocar num hash: com a string em 0.11.0 e
 * todo o resto do telhado já no lugar, os SETE testes dos goldens passaram sem
 * nenhuma alteração — o que só acontece se os seis payloads continuarem byte a
 * byte iguais, e portanto se a chave `roofs` de fato não aparece em desenho sem
 * cobertura. As contagens de ambientes (9/49/144/3/78/4) foram afirmadas na
 * linha ANTES do hash e não falharam em momento nenhum.
 *
 * ─── 0.12.0 → 0.13.0 (05/09/2026) — A LINHA DE CORTE ───────────────────────
 *
 * `sections` entrou no modelo: o plano vertical por onde a edificação é
 * seccionada (ver `Corte` em `model.ts`). É CONTEÚDO — onde cortar é escolha do
 * usuário, e o snapshot precisa reproduzir o MESMO corte anos depois —, então
 * entra no hash, e por isso a versão sobe.
 *
 * A chave é emitida SÓ quando há algum corte, pela disciplina de `structures`,
 * `roofs`, `areaEscrituraMm2` e `alinhamento`.
 *
 * ⚠️ Mesma prova, refeita ANTES de tocar num hash: com a string em 0.12.0 e
 * todo o corte já no lugar — entidade, comandos, canônico —, os goldens
 * passaram sem nenhuma alteração, o que só acontece se a chave `sections` de
 * fato não aparece em desenho sem corte.
 *
 * ─── 0.13.0 → 0.14.0 (05/09/2026) — ESCADA E RAMPA ─────────────────────────
 *
 * `stairs` entrou no modelo: o percurso que vence um desnível (ver `Escada` em
 * `model.ts` e `escada.ts`). É CONTEÚDO, então entra no hash.
 *
 * ⚠️ O que entra é só o que o usuário DECIDE — percurso, largura, tipo e alvo
 * de espelho. O número de degraus, o espelho real e o piso ficam de FORA porque
 * são derivados do desnível entre pavimentos: gravados, fariam o payload
 * discordar de si mesmo no dia em que alguém mudasse a cota de um pavimento, e
 * a escada continuaria afirmando 22 degraus enquanto o desenho mostra 24.
 *
 * A chave é emitida SÓ quando há alguma escada, pela disciplina de `structures`,
 * `roofs`, `sections`, `areaEscrituraMm2` e `alinhamento`.
 *
 * ⚠️ Mesma prova, refeita ANTES de tocar num hash: com a string em 0.13.0 e
 * toda a escada já no lugar — entidade, comandos, canônico, invariantes —, os
 * sete testes dos goldens passaram sem nenhuma alteração, o que só acontece se
 * a chave `stairs` de fato não aparece em desenho sem circulação vertical.
 *
 * ─── 0.15.0 → 0.16.0 (06/09/2026) — A SEÇÃO EM T ──────────────────────────
 *
 * A peça estrutural ganhou `secaoT` (mesa + alma). É CONTEÚDO — muda o volume
 * de concreto, e portanto o preço —, então entra no hash e a versão sobe.
 *
 * Medido antes de escolher: das vigas com perfil poligonal dos dois modelos
 * estruturais reais, 219 são T e ZERO são L, I, U ou cruz. Por isso entrou uma
 * SEÇÃO T e não um polígono arbitrário — representar exatamente o que se sabe,
 * e recusar o resto.
 *
 * `larguraMm` e `alturaMm` NÃO mudaram de significado: continuam a largura em
 * planta (que numa T é a da mesa) e a altura total. Redefinir um campo conforme
 * o valor de outro faria todo lugar que já lê largura ficar sutilmente errado.
 *
 * A chave é emitida SÓ quando declarada, pela disciplina de `esquadria` e
 * `camadas`: toda peça do acervo é de seção cheia, e emitir `secaoT: undefined`
 * em cada uma mudaria a forma canônica por um campo que não as descreve.
 *
 * ⚠️ Mesma prova, refeita ANTES de tocar no hash: com a string em 0.15.0 e o
 * campo já no lugar, os goldens passaram intactos.
 *
 * ─── 0.16.0 → 0.17.0 (07/09/2026) — A GEORREFERÊNCIA ──────────────────────
 *
 * O modelo ganhou `georreferencia`: latitude, longitude, elevação, rotação do
 * norte e, quando um topógrafo a mediu, a coordenada projetada com o CRS.
 *
 * É CONTEÚDO — muda o que o desenho afirma sobre onde a obra fica —, então
 * entra no hash e a versão sobe.
 *
 * Precisou de campo novo porque não havia de onde ler: procurado em todo o
 * sistema, `latitude`/`longitude` só existem em Market Intelligence e nas
 * cidades do Dados Mestres, e nada ligado ao estudo nem ao terreno.
 *
 * Lat/long e projetada convivem em vez de uma derivar da outra: converter para
 * UTM aqui dependeria do fuso e do hemisfério, e errar o fuso põe o modelo a
 * centenas de quilômetros do lugar COM A FORMA PERFEITA. Cada uma sai no IFC
 * pelo caminho que lhe cabe.
 *
 * A chave é emitida SÓ quando declarada — e os campos internos também, senão
 * dois desenhos iguais teriam formas canônicas diferentes conforme por qual
 * caminho a georreferência foi gravada.
 *
 * ⚠️ Mesma prova, refeita ANTES de tocar no hash: com a string em 0.16.0 e o
 * campo já no lugar — entidade, comando, canônico, ida e volta —, os sete
 * testes dos goldens passaram intactos, o que só acontece se a chave de fato
 * não aparece em desenho sem lugar.
 *
 * ─── 0.14.0 → 0.15.0 (05/09/2026) — O TIPO DE ESQUADRIA ────────────────────
 *
 * A abertura ganhou `esquadria` (ver `Esquadria` em `model.ts`): nome, item de
 * catálogo e descrição. É CONTEÚDO — muda o que se compra —, então entra no
 * hash, e por isso a versão sobe.
 *
 * A chave é emitida SÓ quando declarada, pela disciplina de `camadas`: emitir
 * `esquadria: undefined` em toda abertura sem tipo mudaria a forma canônica de
 * cada porta do acervo por um campo que não a descreve.
 *
 * ⚠️ Mesma prova, refeita ANTES de tocar num hash: com a string em 0.14.0 e o
 * tipo já no lugar — entidade, comando, canônico, invariante —, os sete testes
 * dos goldens passaram sem alteração, o que só acontece se a chave de fato não
 * aparece em abertura sem tipo.
 */
/*
 * ─── 0.30.0 → 0.31.0 (15/09/2026) — VÁRIOS CIRCUITOS POR ELETRODUTO ─────────
 *
 * O trecho deixou de apontar para UM circuito (`circuito`, índice) e passou a
 * carregar a LISTA (`circuitos`, índices crescentes sem repetição). A norma
 * admite compartilhar o eletroduto; o tronco que sai do quadro é compartilhado
 * por construção. É conteúdo — muda condutores, ocupação e agrupamento —,
 * então entra no hash e a versão sobe. O escalar antigo é lido como lista de
 * um; a chave só é emitida quando há circuito, então desenho sem rede elétrica
 * mantém a forma canônica (os goldens, só de paredes, mudam apenas pela
 * string da versão).
 */
/*
 * ─── 0.31.0 → 0.32.0 (18/09/2026) — A TAXONOMIA HIDRÁULICA ─────────────────
 *
 * O terminal ganhou `tipoHidraulico` (campo fechado, irmão do `tipoEletrico`:
 * torneira, chuveiro, lavatório, vaso, reservatório, ralo, caixa sifonada,
 * registro, conexão…) e `volumeL` (litros do reservatório). É conteúdo — muda
 * o que se compra e o que o lançamento automático dimensiona —, então entra no
 * hash e a versão sobe. As duas chaves só são emitidas quando declaradas; os
 * goldens (só paredes) mudam apenas pela string da versão.
 */
/**
 * ─── 0.57.0 → 0.58.0 (25/09/2026) — O LOTEAMENTO ──────────────────────
 *
 * Quatro famílias novas para o parcelamento do solo (Lei 6.766/79): `quadras`,
 * `lotes`, `vias` (pelo EIXO, com a caixa e o passeio) e `areasPublicas`. São
 * desenho — têm ferramenta, vértice arrastável e desfazer —, então entram no
 * payload canônico e no hash. A gleba continua sendo o anel de `Boundary`: lote
 * não é divisa, porque `medirTerreno` assume UM anel.
 *
 * O lote aponta a quadra por ÍNDICE na ordem canônica, nunca por id — id é
 * reatribuído ao recarregar o payload. As quatro listas são OMITIDAS quando
 * vazias, então desenho sem loteamento não ganha chave nova e só muda de hash
 * pela string da versão. Isso foi provado antes do bump.
 */
/**
 * ─── 0.58.0 → 0.59.0 (26/09/2026) — VÉRTICES NOMEADOS DO TERRENO ──────────────
 *
 * `verticesDoTerreno`: nome (e, opcionalmente, tipo M/P/V, sigma e método) por
 * vértice do lote, ancorado no PONTO — não no índice do anel, que é derivado e
 * renumera ao apagar uma divisa. É o que amarra o memorial, a tabela de
 * coordenadas e a planta ao mesmo vértice. Nome é conteúdo (muda o hash); a
 * lista é omitida quando vazia, então desenho sem vértice nomeado só muda de
 * hash pela string da versão — provado antes do bump.
 */
/**
 * ─── 0.59.0 → 0.60.0 (26/09/2026) — O QUE O SIGEF PEDE ────────────────────────
 *
 * Vértice do terreno com sigma por eixo (E, N, h) e altitude elipsoidal; divisa
 * com tipo de limite (LA1…LN6, Manual Técnico de Limites e Confrontações do
 * INCRA) e documentos do confrontante; nomeação `<credenciado>-<tipo>-<seq>`.
 * Campos omitidos do canônico quando ausentes — provado antes do bump.
 */
/**
 * ─── 0.60.0 → 0.61.0 (26/09/2026) — OS TEMAS DO CAR ───────────────────────────
 *
 * A família "área" aceita os temas ambientais do SICAR (APP, Reserva Legal,
 * vegetação nativa, área consolidada, servidão, hidrografia), que ficam fora das
 * contas do loteamento (`ehAreaDoLoteamento`). Vocabulário novo, forma igual.
 */
/**
 * ─── 0.61.0 → 0.62.0 (28/09/2026) — AS PEÇAS HIDRÁULICAS QUE FALTAVAM ─────────
 *
 * O ponto hidráulico aceita bidê, banheira, mictório, válvula de descarga, ponto
 * de espera, torneira de boia, ralo linear, registro de esfera e VRP (E0.4 do
 * roadmap hidrossanitário, `docs/planos/2026-09-28-hidrossanitario-roadmap.md`).
 * Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.62.0 → 0.63.0 (28/09/2026) — O MATERIAL DO CANO ────────────────────────
 *
 * `Trecho.material` (PVC soldável, CPVC, PPR, cobre) em água fria e quente, para
 * a perda de carga (E1.1 do roadmap hidrossanitário). Omitido quando ausente —
 * o padrão da rede não se grava. Provado antes do bump.
 */
/**
 * ─── 0.63.0 → 0.64.0 (29/09/2026) — PAPEL E FORMA DO RESERVATÓRIO ─────────────
 *
 * `Terminal.papelReservatorio` (SUPERIOR/INFERIOR) e `Terminal.formaReservatorio`
 * (PRISMA/CILINDRO), só em RESERVATORIO (E4.2 do roadmap hidrossanitário). O
 * INFERIOR não distribui; o CILINDRO tem volume e 3D de cilindro. Omitidos
 * quando ausentes. Provado antes do bump.
 */
/**
 * ─── 0.64.0 → 0.65.0 (29/09/2026) — A LIGAÇÃO À REDE PÚBLICA ─────────────────
 *
 * O ponto hidráulico aceita `LIGACAO_ESGOTO` (E5.3 do roadmap hidrossanitário):
 * onde o coletor predial encontra a rede pública, com a cota da rede.
 * Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.65.0 → 0.66.0 (29/09/2026) — ÁGUAS PLUVIAIS ──────────────────────────
 *
 * A disciplina `PLUVIAL` (E6.1 do roadmap hidrossanitário, NBR 10844) e os
 * pontos dela: `RALO_PLUVIAL`, `CAIXA_AREIA` e `LIGACAO_PLUVIAL`; a espera e as
 * conexões forçadas passam a aceitar a pluvial, e a caixa de areia é caixa (a
 * ponta que termina dentro dela está ligada). Vocabulário novo, forma igual —
 * provado antes do bump.
 */
/**
 * ─── 0.66.0 → 0.67.0 (29/09/2026) — A CALHA ─────────────────────────────────
 *
 * `Trecho.secaoCalha` (SEMICIRCULAR/RETANGULAR) e `Trecho.alturaCalhaMm` (E6.2
 * do roadmap hidrossanitário): o trecho pluvial que é calha. Só em PLUVIAL; a
 * retangular exige altura. Omitidos quando ausentes — provado antes do bump.
 */
/**
 * ─── 0.67.0 → 0.68.0 (29/09/2026) — O TRATAMENTO INDIVIDUAL ─────────────────
 *
 * O ponto de esgoto aceita `TANQUE_SEPTICO`, `FILTRO_ANAEROBIO` e `SUMIDOURO`
 * (E7.1 do roadmap hidrossanitário, NBR 7229/13969), caixas cuja cota é a do
 * TUBO (`CAIXAS_DE_ESGOTO.cotaE = 'TUBO'`); `AddTerminal` aceita as medidas.
 * Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.68.0 → 0.69.0 (29/09/2026) — OS EQUIPAMENTOS ELÉTRICOS ───────────────
 *
 * `tipoEletrico` aceita `AR_CONDICIONADO`, `MOTOR_BOMBA`, `VENTILADOR_EXAUSTOR`,
 * `PORTAO`, `CARREGADOR_VE`, `CAMPAINHA`, `PONTO_ESPERA` e `ATERRAMENTO` (E1.1
 * do roadmap elétrico). Vocabulário novo, forma igual: nenhum desenho existente
 * muda de payload — provado antes do bump com a suíte inteira na string antiga.
 */
/**
 * ─── 0.69.0 → 0.70.0 (29/09/2026) — A CAIXA DE PASSAGEM ─────────────────────
 *
 * `tipoEletrico` aceita `CAIXA_PASSAGEM` (E1.2 do roadmap elétrico): a caixa
 * 4×4/octogonal como terminal com medidas — infraestrutura, não carga. A ficha
 * do componente ganhou `ligaAoPontoEletrico` (catálogo, não payload). Vocabulário
 * novo, forma igual — provado antes do bump com os goldens na string antiga.
 */
/**
 * ─── 0.70.0 → 0.71.0 (29/09/2026) — O COMANDO ENTRE PAVIMENTOS ──────────────
 *
 * `Terminal.comandoGlobal` (E2.1 do roadmap elétrico): a letra do comando vale
 * no desenho inteiro — a luz da escada acesa pelo paralelo de baixo e pelo de
 * cima. `true` ou ausente no canônico, como `sugerida`; nenhum desenho existente
 * muda de payload — provado antes do bump com os goldens na string antiga.
 */
/**
 * ─── 0.71.0 → 0.72.0 (29/09/2026) — NEUTRO E PE DECLARADOS ──────────────────
 *
 * `Circuito.secaoNeutroMm2` e `secaoPeMm2` (E2.3 do roadmap elétrico): o
 * projetista pode declarar seções diferentes da fase para o neutro e o terra;
 * ausentes, vale a conta da norma (neutro = fase, PE pela Tabela 58). Omitidas
 * no canônico quando ausentes — nenhum desenho muda de payload, provado antes
 * do bump com os goldens na string antiga.
 */
/**
 * ─── 0.72.0 → 0.73.0 (29/09/2026) — DR COMO PEÇA DO QUADRO ──────────────────
 *
 * `Quadro.drs[]` (E3.1 do roadmap elétrico): dispositivo DR com corrente
 * nominal, sensibilidade, polos e escopo (geral ou circuitos). No canônico é a
 * chave `drs`, omitida quando não há nenhum — nenhum desenho muda de payload,
 * provado antes do bump com os goldens na string antiga. `Circuito.protecaoDR`
 * continua lido como DR individual de 30 mA (legado).
 */
/**
 * ─── 0.73.0 → 0.74.0 (29/09/2026) — DPS NO QUADRO ──────────────────────────
 *
 * `Quadro.dps` (E3.2 do roadmap elétrico): classe, Up, In e disjuntor de
 * desconexão, declarados. Omitido no canônico quando ausente — nenhum desenho
 * muda de payload, provado antes do bump com os goldens na string antiga.
 */
/**
 * ─── 0.74.0 → 0.75.0 (29/09/2026) — CURVA E Icn DO DISJUNTOR ────────────────
 *
 * `Circuito.curva` (B/C/D) e `Quadro.icnKa` (E3.3 do roadmap elétrico),
 * declarados; omitidos no canônico quando ausentes — nenhum desenho muda de
 * payload, provado antes do bump com os goldens na string antiga.
 */
/**
 * ─── 0.75.0 → 0.76.0 (29/09/2026) — HIERARQUIA DE QUADROS ──────────────────
 *
 * `Quadro.tipo` (QD/QGBT/MEDICAO), `Quadro.quadroPaiId` (canônico: `pai` por
 * índice, num segundo passo depois da ordenação) e `Circuito.reserva` (E4.1
 * do roadmap elétrico). Omitidos quando ausentes — nenhum desenho muda de
 * payload, provado antes do bump com os goldens na string antiga.
 */
/**
 * ─── 0.76.0 → 0.77.0 (29/09/2026) — ENTRADA DE ENERGIA ─────────────────────
 *
 * Tipos `ENTRADA_SERVICO` e `MEDIDOR` (E4.3 do roadmap elétrico) e
 * `Terminal.quadroId` (canônico `quadro` por índice, omitido sem vínculo).
 * Nenhum desenho muda de payload — provado antes do bump com os goldens na
 * string antiga.
 */
/**
 * ─── 0.77.0 → 0.78.0 (29/09/2026) — USO COLETIVO ───────────────────────────
 *
 * `Quadro.unidadeId` e `Terminal.unidadeId` (MEDIDOR) — E4.4 do roadmap
 * elétrico; canônico `unidade` por índice, omitido sem vínculo. Nenhum
 * desenho muda de payload — provado antes do bump com os goldens na string
 * antiga.
 */
/**
 * ─── 0.78.0 → 0.79.0 (30/09/2026) — A REDE DE INCÊNDIO ──────────────────────
 *
 * A disciplina `INCENDIO` (E1.1 do roadmap de incêndio) e os pontos dela:
 * `HIDRANTE_SIMPLES`, `HIDRANTE_DUPLO`, `MANGOTINHO`, `HIDRANTE_RECALQUE`,
 * `SPRINKLER`, `VGA`, `CHAVE_FLUXO`, `BOMBA_INCENDIO`, `BOMBA_JOCKEY` e
 * `PRESSOSTATO`; gaveta, retenção, espera e conexões forçadas passam a aceitar
 * a rede de incêndio. No sprinkler, `Terminal.fatorK` (L/min/bar^½, inteiro) e
 * `Terminal.posicaoSprinkler` (PENDENTE/EM_PE/LATERAL), omitidos do canônico
 * quando ausentes. Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.79.0 → 0.80.0 (30/09/2026) — OS TUBOS DA REDE DE INCÊNDIO ────────────
 *
 * `MATERIAIS_DE_TUBO` ganha `ACO_GALVANIZADO`, `ACO_CARBONO` e `CPVC_INCENDIO`
 * (E1.2 do roadmap de incêndio), e `MATERIAIS_DA_DISCIPLINA` diz o que cada
 * rede admite: a invariante passa a aceitar material na rede de INCENDIO. O
 * padrão do incêndio é o aço galvanizado (derivado, não gravado). Vocabulário
 * novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.80.0 → 0.81.0 (30/09/2026) — A RESERVA TÉCNICA DE INCÊNDIO ───────────
 *
 * `RESERVATORIO` passa a existir na rede de `INCENDIO` (a caixa só de incêndio,
 * fonte por gravidade sem bomba), e a caixa de ÁGUA FRIA ganha
 * `Terminal.volumeRtiL` — os litros reservados para o incêndio (E3.2 do roadmap
 * de incêndio), inteiro, ≤ `volumeL`, omitido do canônico quando ausente.
 * Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.81.0 → 0.82.0 (30/09/2026) — A BOMBA DE INCÊNDIO ─────────────────────
 *
 * Nas bombas de incêndio (E4.1 do roadmap de incêndio): `Terminal.curvaBomba`
 * (pontos [L/min, mm] com vazão crescente e altura que não sobe, ≥ 3) e
 * `Terminal.npshrMm`; na jockey, `Terminal.bombaPrincipalId` — no canônico por
 * ÍNDICE (`principal`), num segundo passo, e limpa quando a principal some
 * (`limparBombasOrfas`). Tudo omitido quando ausente. Vocabulário novo, forma
 * igual — provado antes do bump.
 */
/**
 * ─── 0.82.0 → 0.83.0 (01/10/2026) — A ÁREA DE OPERAÇÃO ──────────────────────
 *
 * Nos sprinklers (E5.2 do roadmap de incêndio): `model.areasDeOperacao` — o
 * contorno (>= 3 vértices inteiros) em que os sprinklers abrem juntos no
 * cálculo, com o risco próprio e o nome opcionais. Os sprinklers dela são
 * DERIVADOS (os do pavimento com o ponto dentro). No canônico, pavimento por
 * índice e omitida quando não há; some com o pavimento. `RISCOS_DE_SPRINKLER`
 * passou a morar no kernel. Coleção nova, forma igual — provado antes do bump.
 */
/**
 * ─── 0.83.0 → 0.84.0 (01/10/2026) — ESCADA E PORTA DE EMERGÊNCIA ────────────
 *
 * Nas saídas de emergência (E6.2 do roadmap de incêndio): `Escada.protecao`
 * (NE, EP, PF, PRESSURIZADA) e `Opening.emergencia` (SAIDA, CORTA_FOGO,
 * ANTIPANICO — sem repetição, na ordem da lista, nunca vazia; comando
 * `SetOpeningEmergencia`). Os dois omitidos do canônico quando ausentes.
 * Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.84.0 → 0.85.0 (01/10/2026) — O EXTINTOR ──────────────────────────────
 *
 * Nos preventivos de incêndio (E7.1 do roadmap de incêndio): o tipo `EXTINTOR`
 * na lista de pontos da disciplina INCENDIO (não liga em tubo) e, só nele,
 * `Terminal.agenteExtintor` (AGUA, ESPUMA, PQS_BC, PQS_ABC, CO2),
 * `cargaExtintorKg` e `capacidadeExtintora` ("2-A:20-B:C"). Omitidos do
 * canônico quando ausentes. Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.85.0 → 0.86.0 (01/10/2026) — A PLACA DE SINALIZAÇÃO ──────────────────
 *
 * Nos preventivos de incêndio (E7.2 do roadmap de incêndio): o tipo `PLACA` e,
 * só nele, `Terminal.codigoPlaca` (NBR 13434: "E5", "S12") e `alvoId` (o
 * equipamento sinalizado) — no canônico por ÍNDICE (`alvo`), num segundo passo;
 * apagar o equipamento deixa a placa sem alvo (`limparPlacasOrfas`). A direção
 * da placa de rota é a `rotacaoGraus`. Omitidos quando ausentes. Vocabulário
 * novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.86.0 → 0.87.0 (01/10/2026) — A LUMINÁRIA DE EMERGÊNCIA ───────────────
 *
 * Nos preventivos de incêndio (E7.3 do roadmap de incêndio): o tipo
 * `LUMINARIA_EMERGENCIA` e, só nele, `Terminal.autonomiaMin` (inteiro, 1–600).
 * Omitida quando ausente. Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.87.0 → 0.88.0 (01/10/2026) — DETECÇÃO E ALARME ───────────────────────
 *
 * Nos preventivos de incêndio (E7.4 do roadmap de incêndio): os tipos
 * DETECTOR_FUMACA, DETECTOR_TEMPERATURA, ACIONADOR_MANUAL, AVISADOR,
 * CENTRAL_ALARME e PREVENTIVO_PERSONALIZADO; e, só nos do laço,
 * `Terminal.centralAlarmeId` — no canônico por ÍNDICE (`central`), num segundo
 * passo; apagar a central solta o laço (`limparLacosOrfos`). Omitido quando
 * ausente. Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.88.0 → 0.89.0 (01/10/2026) — MANÔMETRO E DETECTOR DE CHAMA ───────────
 *
 * Incêndio pós-roadmap, Fase F (plano `2026-10-01-incendio-backlog-pos-roadmap.md`):
 * os tipos `MANOMETRO` (sobre o trecho — o kit da VGA e da casa de bombas) e
 * `DETECTOR_CHAMA` (do laço de alarme, `TIPOS_DO_LACO_DE_ALARME`; cobertura por
 * cone pela rotação da peça). Vocabulário novo, forma igual — provado antes do bump.
 */
/**
 * ─── 0.89.0 → 0.90.0 (01/10/2026) — O BLOCO DE MASSA ────────────────────────
 *
 * Estudo de Massa, fase M1 (plano `2026-10-01-estudo-de-massa.md`): família
 * nova `blocos` — contorno em planta, cota da base relativa ao pavimento de
 * referência, pavimentos, piso a piso e uso. É desenho (ferramenta, vértice
 * arrastável, desfazer), então entra no payload e no hash; fica fora do arranjo
 * planar. Chave e identidade omitidas sem bloco — desenho antigo só muda pela
 * string da versão. Provado antes do bump: com a string em 0.89.0 os goldens
 * passaram sem outra alteração.
 */
/**
 * ─── 0.90.0 → 0.91.0 (04/10/2026) — VIDRO E PROTEÇÃO SOLAR DA ABERTURA ──────
 *
 * Climatização, E1.1 (plano `2026-10-04-climatizacao-benchmark-altoqi-e-roadmap.md`):
 * `Opening.vidro` — fator solar, U do conjunto e a proteção solar (película,
 * cortina, refletiva, fator declarado). É o que a carga térmica (E2) lê de cada
 * janela e que nenhuma medida dela diz. Declaração, logo entra no payload e no
 * hash; omitida quando ausente — desenho antigo só muda pela string da versão.
 * Provado antes do bump: com a string em 0.90.0 os goldens e os testes de
 * esquadria passaram sem outra alteração.
 *
 * A MESMA 0.91.0 leva também (E1.2, antes de publicar) `Agua.camadas` e
 * `Structural.camadas` (só LAJE): a composição de cima para baixo, de onde sai
 * o U da cobertura e da laje. Omitidas quando ausentes; os seis goldens não têm
 * telhado nem estrutura, então nada neles mudou.
 */
/**
 * ─── 0.91.0 → 0.92.0 (04/10/2026) — O EQUIPAMENTO DE CLIMATIZAÇÃO COMO PEÇA DA REDE ──
 *
 * Climatização, E3 (plano `2026-10-04-climatizacao-benchmark-altoqi-e-roadmap.md`):
 *  - 20 tipos novos em `TIPOS_DE_PONTO_HIDRAULICO` (evaporadoras, condensadoras
 *    split/VRF, derivador, exaustor, bomba e ponto de dreno, caixa de distribuição,
 *    terminais de ar com taxonomia, equipamento personalizado);
 *  - as disciplinas `FRIGORIGENA` e `DRENO_AC` em `DisciplinaDeRede` (a MECANICA
 *    continua sendo o ar);
 *  - `Terminal.capacidadeBtuH` (declarada) e `Terminal.condensadoraId` (o sistema;
 *    no canônico vai por ÍNDICE, `condensadora`, como `central` e `principal`);
 *  - `Trecho.bitolaSuccaoMm` (a linha frigorígena é UM trecho com dois diâmetros)
 *    e `Trecho.isolamentoMm`.
 * Tudo é declaração e entra no payload e no hash; omitido quando ausente —
 * desenho antigo só muda pela string da versão. Provado antes do bump: com a
 * string em 0.91.0 os goldens e os testes de climatização passaram sem outra
 * alteração.
 */
/**
 * ─── 0.92.0 → 0.93.0 (05/10/2026) — O DUTO RETANGULAR E A VAZÃO DO TERMINAL ──
 *
 * Climatização, E7 (plano `2026-10-04-climatizacao-benchmark-altoqi-e-roadmap.md`):
 *  - `Trecho.alturaDutoMm`: com ela o duto é RETANGULAR e `bitolaMm` é a largura
 *    (só MECANICA, não no flexível); ausente = redondo, como sempre. Campo próprio
 *    e não `secaoCalha`, que sete módulos do pluvial leem sem olhar a disciplina;
 *  - `Terminal.vazaoM3h`: a vazão de ar declarada (`TIPOS_COM_VAZAO`);
 *  - os materiais de duto CHAPA_GALVANIZADA, PAINEL_PREISOLADO e DUTO_FLEXIVEL,
 *    SEM padrão de disciplina (o duto já desenhado não muda de chave no
 *    quantitativo).
 * Declarações, omitidas quando ausentes — desenho antigo só muda pela string da
 * versão. Provado antes do bump: com a string em 0.92.0 os goldens e os testes
 * de climatização e de duto passaram sem outra alteração.
 */
/**
 * ─── 0.93.0 → 0.94.0 (10/10/2026) — O COLETOR DO VRF E O SIFÃO DO DRENO ──────
 *
 * Climatização, pendências C4 e C6 (plano `2026-10-04-climatizacao-benchmark-altoqi-e-roadmap.md`):
 *  - `COLETOR_VRF`: o header do VRF, a divisão em 3 ou mais ramais num ponto só
 *    (o derivador "Y" divide em dois). Liga na condensadora como o derivador
 *    (`TIPOS_QUE_LIGAM_NA_CONDENSADORA`);
 *  - `SIFAO_DRENO`: o sifão do dreno de condensado, peça sobre o trecho DRENO_AC.
 * Dois valores novos de `TipoDePontoHidraulico`, sem campo novo — desenho antigo
 * só muda pela string da versão. Provado antes do bump: com a string em 0.93.0
 * os goldens e os testes de climatização passaram sem outra alteração.
 *
 * ─── 0.94.0 → 0.95.0 (11/10/2026) — A COTA LINEAR (SIMPLES E CONTÍNUA) ───────
 *
 * F5 do plano `2026-10-11-planta-recursos-video-synaps.md`: `TipoDeAnotacao`
 * ganhou `COTA_LINEAR` — pontos medidos em sequência + o ponto por onde passa a
 * linha (o último). Os números são DERIVADOS (`trechosDaCotaLinear`), como o
 * ângulo da cota angular. Um valor novo de enum, sem campo novo — desenho antigo
 * só muda pela string da versão. Provado antes do bump: com a string em 0.94.0
 * os goldens passaram (7/7) sem outra alteração.
 *
 * ─── 0.95.0 → 0.96.0 (11/10/2026) — HACHURA DE MATERIAL NA CAMADA ────────────
 *
 * F6 do plano `2026-10-11-planta-recursos-video-synaps.md`: `CamadaParede` ganhou
 * `hachura?: { padrao, escalaPct, rotacaoGraus }` (catálogo `PADROES_DE_MATERIAL`) —
 * na parede, a hachura dentro da faixa da camada; no piso, a da camada do topo.
 * Opcional e só emitida quando declarada (`camadaCanonica`, uma forma só para
 * parede, laje, cobertura, piso e forro): desenho antigo só muda pela string da
 * versão. Provado antes do bump: com a string em 0.95.0 e tudo no lugar, 411
 * testes de kernel/goldens/camadas/acabamentos/telhado/IFC passaram.
 *
 * ─── 0.96.0 → 0.97.0 (11/10/2026) — A REGIÃO HACHURADA COMO FORMA DE DESENHO ──
 *
 * F7 do plano `2026-10-11-planta-recursos-video-synaps.md`: `Anotacao` ganhou,
 * todos opcionais e só emitidos quando declarados, `material` (o padrão da F6
 * com escala e giro), `fundo` (cor opaca), `tracejadoMm` ([traço, espaço]),
 * `plano: 'FUNDO'` (desenhada abaixo das paredes e dos móveis) e `ordem`.
 * Material, fundo e plano só na região hachurada. Anotação antiga só muda pela
 * string da versão. Provado antes do bump: com a string em 0.96.0 e tudo no
 * lugar, 293 testes de kernel/goldens/anotações/nuvem/cotas/padrões passaram.
 *
 * ─── 0.97.0 → 0.98.0 (11/10/2026) — A ESQUADRIA CONFIGURÁVEL ───────────────
 *
 * F8 do plano `2026-10-11-planta-recursos-video-synaps.md`: `Opening` ganhou
 * `configuracao?` — as FOLHAS (mecanismo: fixa, de abrir, de correr, basculante,
 * maxim-ar, pivotante, camarão; largura em % inteiro somando 100) e a BANDEIRA
 * opcional (altura e mecanismo). Só porta e janela; virar correr/vão livre a
 * descarta (`SetOpeningKind`). Comando novo `SetOpeningConfiguracao`; `AddOpening`
 * a aceita. Entra na `assinaturaDaEsquadria` como sufixo SÓ quando há — a chave
 * de quem não tem não muda. Omitida do canônico quando ausente: desenho antigo só
 * muda pela string da versão. Provado antes do bump: com a string em 0.97.0 e
 * tudo no lugar, 318 testes de kernel/goldens/esquadria/quantitativo/igualar passaram.
 *
 * ─── 0.98.0 → 0.99.0 (12/10/2026) — A CÂMERA ───────────────────────────────
 *
 * F12 do plano `2026-10-11-planta-recursos-video-synaps.md`: família nova `cameras?` — o
 * ponto de vista salvo (pavimento, posição, alvo, altura do olho, focal equivalente a 35 mm,
 * nome), com `AddCamera`/`SetCameraProps`/`DeleteCamera`; `TranslateEntities` ganhou
 * `cameraIds` (posição e alvo andam juntos) e `RemoveLevel` leva as câmeras do pavimento.
 * Omitida do canônico (geometria e identidade) quando não há: desenho antigo só muda pela
 * string da versão. Provado antes do bump: com a string em 0.98.0 e tudo no lugar, 339 testes
 * de kernel/goldens/identidade/comentários/comandos/câmera/folhas/BCF passaram.
 *
 * ─── 0.99.0 → 0.100.0 (13/10/2026) — ÁREAS NBR 12721 NA PLANTA ─────────────
 *
 * Fase 2 do plano `2026-10-13-areas-nbr12721-na-planta.md` (o Motor de Áreas deixa de ser
 * módulo separado): `SpaceLabel.nbr12721?` (cobertura, coeficiente, natureza, divisão,
 * escopo), `Unidade.acessorios?` (vaga/etiqueta/declarado vinculado, com "afeta privativa"
 * e "afeta coeficiente") e a família nova `ambientesDeclarados?` (área digitada sem
 * geometria, para o estudo sem desenho). Comandos `SetNbr12721DoAmbiente` (lote),
 * `SetAcessoriosDaUnidade`, `Add/SetAmbienteDeclaradoProps/DeleteAmbienteDeclarado`;
 * `RemoveLevel` leva os declarados; a cauda `limparReferenciasNbr12721` tira o acessório
 * que morreu e deixa sem dona o declarado cuja unidade sumiu. Invariante: acessório de uma
 * unidade só e nunca privativo de alguém (contaria duas vezes). Tudo omitido do canônico
 * quando ausente: desenho antigo só muda pela string da versão. Provado antes do bump: com
 * a string em 0.99.0 e tudo no lugar, 4.191 testes de blueprint/planta/sync passaram
 * (4.216 = 4.191 + 25 pulados).
 *
 * ─── 0.100.0 → 0.101.0 (14/10/2026) — ACESSÓRIO DA UNIDADE DE ANDAR COPIADO ─
 *
 * Fase 6b do mesmo plano: `AcessorioDaUnidade.levelUid?` — o acessório (a vaga) é da unidade
 * DERIVADA daquele andar copiado (a "501" da "101"), que não existe no kernel. Invariante e
 * comando recusam pavimento que não é cópia; a cauda tira o acessório quando o andar some. No
 * canônico, `pavimento` (índice) só quando há. Provado antes do bump: com a string em 0.100.0,
 * 4.252 testes de blueprint/planta/sync/nbr12721 passaram (4.277 = 4.252 + 25 pulados).
 *
 * ─── 0.101.0 → 0.102.0 (14/10/2026) — O USO DO AMBIENTE ────────────────────
 *
 * Plano `2026-10-14-ambiente-uso-disciplinas.md` (F2): `SpaceLabel.uso?` — o que o cômodo É
 * (13 usos: sala, dormitório, suíte, banheiro, lavabo, área de serviço…), vocabulário que era
 * do Programa e agora mora no kernel (`USOS_DO_AMBIENTE`). O tipo NBR 5410 passa a ser
 * DERIVADO dele (`TIPO_NBR5410_DO_USO`), e a invariante recusa tipo que não é o do uso.
 * `NameSpace`, `PlaceSpaceLabel(s)` e `SetSpaceLabelProps` aceitam `uso`, numa regra só
 * (`classificacaoDoAmbiente`): uso manda; só tipo derruba o uso que não bate; nada pedido não
 * reclassifica. A cópia de grupo leva o uso. Omitido do canônico quando ausente: desenho antigo
 * só muda pela string da versão. Provado antes do bump: com a string em 0.101.0 e tudo no
 * lugar, 4.563 testes de blueprint/planta passaram (4.588 = 4.563 + 25 pulados).
 *
 * ─── 0.102.0 → 0.103.0 (18/10/2026) — A ESCADA DE ACESSO ──────────────────
 *
 * F25 da casa automática (decisão do usuário: "escada partindo do terreno"): `Escada.desdeCotaMm?` — a escada ou rampa
 * que liga o TERRENO (a calçada, nessa cota do zero do desenho) ao piso do pavimento. Desnível = |piso − calçada|; a
 * base do lance é a mais baixa das duas (`baseDaEscadaMm`, que o 3D, o corte, a elevação e o IFC somam ao piso); os
 * pontos vão do baixo para o alto, como em toda escada. Não fura laje, chega ao próprio pavimento (`nivelDeChegada`) e
 * as rotas de fuga/extintores/iluminação de emergência não a contam como ligação entre pavimentos. Não convive com
 * `ateLevelId`; a calçada na cota do piso é recusada (sem desnível). `AddEscada`/`SetEscadaProps` aceitam o campo
 * (`null` volta à escada entre pavimentos). Omitido do canônico quando ausente: desenho antigo só muda pela string.
 *
 * ─── 0.103.0 → 0.104.0 (18/10/2026) — O MURO E A RAMPA DE VEÍCULOS ───────
 *
 * F26 da casa automática (decisão do usuário: "família nova no kernel"): `muros?: Muro[]` — muro de divisa, grade ou
 * mureta com grade, com os PORTÕES (pedestre, garagem) como vãos ao longo do percurso. Fora do arranjo planar (não
 * fecha ambiente, não entra na TO); a base acompanha o terreno (`cotasDaBaseMm`, por vértice, do zero do desenho).
 * `AddMuro`/`SetMuroProps`/`DeleteMuro`, `TranslateEntities.muroIds`, `RemoveLevel` leva os muros do pavimento; a
 * geometria derivada em `muro.ts` (`trechosDoMuro`, `vaosDosPortoes`, `areasDoMuro`). E `Escada.veicular?` — a rampa
 * da garagem, só em `RAMPA`, sem o aviso da NBR 9050 (a inclinação é a do código de obras). Os dois omitidos do
 * canônico quando ausentes: desenho antigo só muda pela string.
 *
 * ─── 0.104.0 → 0.105.0 (24/10/2026) — O REGISTRO DO LANÇAMENTO ────────────
 *
 * Plano `2026-10-24-relancar-quando-escolha-muda.md` (F1): `registrosDeLancamento?: RegistroDeLancamento[]` — COM QUE
 * ESCOLHAS cada motor de lançamento (eletrodutos, água, esgoto, pluvial, circuitos automáticos) lançou a rede de um
 * alvo (`null` = a planta inteira, um quadro ou um pavimento). Os motores só olhavam a geometria; trocar a preferência
 * ("sem caixas de passagem") não acendia nada. `RegistrarLancamento` (upsert por motor+alvo, substitui as escolhas
 * inteiras) entra no MESMO lote do lançamento — o Ctrl+Z volta os dois; `ApagarRegistroDeLancamento` tira. Não é peça
 * (sem id, sem diff). No canônico o alvo vai por índice e a ordem é por motor e alvo; registro de alvo apagado não vai.
 * Omitido quando não há: desenho antigo só muda pela string. Provado antes do bump: com a string em 0.104.0 e tudo no
 * lugar, 1.652 testes dos 125 arquivos de kernel/payload/hash/versão passaram.
 *
 * ─── 0.107.0 → 0.108.0 (14/11/2026) — O HIDRÔMETRO DA UNIDADE ───────────────
 *
 * Prédio automático, PA6 (`docs/planos/2026-11-12-predio-automatico.md`): `Terminal.unidadeId` passa a valer também no
 * HIDRÔMETRO (o individual de cada unidade, no hall) — antes a invariante só aceitava no MEDIDOR. Só a invariante muda: o
 * canônico já levava a unidade de qualquer terminal. Desenho antigo só muda pela string. Provado antes do bump: com a
 * string em 0.107.0, os goldens, os dois marcos e o teste do uso coletivo passaram.
 */
/**
 * ─── 0.108.0 → 0.109.0 (15/11/2026) — A DRENAGEM DA GARAGEM ─────────────────
 *
 * Prédio automático, PA8c (`docs/planos/2026-11-12-predio-automatico.md`): o ponto de esgoto aceita `CAIXA_SEPARADORA`
 * (separadora de água e óleo, cota do TUBO como o tanque séptico) e `POCO_DE_RECALQUE` (o poço das bombas de drenagem,
 * cota do FUNDO). Vocabulário novo, forma igual — desenho antigo só muda pela string.
 */
/**
 * ─── 0.109.0 → 0.110.0 (03/12/2026) — OS TRÊS MODELOS DE PORTA DE CORRER ──────
 *
 * Pedido do usuário (`docs/superpowers/specs/2026-12-02-modelos-de-porta-de-correr-design.md`): porta de correr
 * de duas folhas, de deslizar e embutida. A `sliding` passa a aceitar `configuracao` — só folhas CORRER e FIXA, ao
 * menos uma CORRER — e `configuracao` com `embutida` é recusado (comando e invariante). O modelo é DERIVADO
 * (`modeloDeCorrer`): embutida, de correr (com folhas) ou de deslizar (a "corre por fora" de sempre, renomeada).
 * A assinatura da esquadria ganha `|emb` só na embutida. Vocabulário novo, forma igual — desenho antigo só muda
 * pela string. Provado antes do bump: com a string em 0.109.0, goldens, marcos e os 495 testes de kernel/esquadria
 * passaram.
 */
/**
 * ─── 0.110.0 → 0.111.0 (05/12/2026) — O GUARDA-CORPO FECHA AMBIENTE ──────────────
 *
 * Pedido do usuário: "verifique por que onde existe guarda corpo o ambiente não esta sendo criado"; decisão:
 * fechar ambiente (plano `docs/planos/2026-12-05-guarda-corpo-fecha-ambiente.md`). O GUARDA_CORPO (não o
 * corrimão) preso nas DUAS pontas — numa parede (até a face + 50 mm; a ponta ganha ponte até o eixo) ou noutro
 * guarda-corpo preso — entra no arranjo planar (`trechosDoGuardaCorpo`): a varanda em U vira ambiente, com piso.
 * Mudar guarda-corpo passa a recalcular ambientes (`tocouPlanta`). Forma do payload igual; muda o DERIVADO
 * (`spaces`) só onde um guarda-corpo preso nas duas pontas fecha uma face nova — o preso numa ponta só não
 * entra (não põe vértice no contorno). Goldens e marcos de casa/prédio passaram com a string em 0.110.0.
 */
/**
 * ─── 0.111.0 → 0.112.0 (06/12/2026) — O USO DA ORGANIZAÇÃO NA ETIQUETA ──────────
 *
 * Pedido do usuário: *"posso usar outro nome entao preciso editar o existente e posso ter outros uso como por
 * exemplo, escritório ou home office, então preciso criar novo. Enfim o padrão, criar, editar, excluir"*. Decisão:
 * os usos valem NA ORGANIZAÇÃO (tabela `blueprint_usos_de_ambiente`). A etiqueta ganha `usoDoCatalogo` (o id dessa
 * linha), só junto com `uso` — o uso de base, que as disciplinas continuam lendo. `NameSpace`, `PlaceSpaceLabel(s)`
 * e `SetSpaceLabelProps` aceitam o campo; pedir um `uso` sem ele o derruba (volta ao rótulo padrão do uso). Forma
 * nova só quando usado — omitido no canônico quando ausente, desenho antigo só muda pela string.
 */
/**
 * ─── 0.112.0 → 0.113.0 (07/12/2026) — O SEPARADOR VEM DO PAVIMENTO TIPO ─────────
 *
 * Achado na conferência das ferramentas da tela Ambientes: o separador (`DIVISA`) não propagava do tipo para as cópias
 * — o tipo dividido em Closet e Sala dava UM cômodo em cada andar cópia, com as duas etiquetas dentro (valia a mais
 * antiga) — e na cópia ele se traçava, movia e apagava (a recusa `LEVEL_LINKED` não olhava separador). Agora o `DIVISA`
 * se copia como a parede (mesma reconciliação por uid; mexer no do tipo dispara a cópia) e, na cópia, todo comando de
 * separador é recusado. Terreno e faixa restrita continuam do pavimento — não se copiam nem se recusam. E "manter
 * junções" (MoveVertex, TranslateEntities) só procura vizinho no pavimento da seleção: antes esticava a parede de
 * outro andar com a ponta no mesmo x,y — e, com a cópia, levaria o tipo junto. Forma do payload
 * igual; muda o DERIVADO só em desenho com separador no tipo (no banco em 07/12: nenhum). Goldens, marcos de casa/prédio
 * e os testes de kernel passaram com a string em 0.112.0 (632).
 */
/**
 * ─── 0.113.0 → 0.114.0 (07/12/2026) — ESPESSURA DO GUARDA-CORPO ─────────
 *
 * Pedido: *"As varandas estão sendo geradas desalinhadas com a face externa do prédio. Ela deve ter a mesma largura da
 * parede que está inserida."* `GuardaCorpo.espessuraMm?` (mm inteiro > 0; ausente = os 50 mm nominais), aceito em
 * `AddGuardaCorpo` e `SetGuardaCorpoProps` (null tira). O guarda-corpo na linha da fachada leva a espessura da parede
 * (`utils/blueprintGuardaCorpoNaParede.ts`, na importação e no botão "Alinhar às paredes"). Forma nova só quando usada —
 * omitida no canônico quando ausente; desenho antigo só muda pela string. Goldens e marcos passaram com a string em
 * 0.113.0.
 */
/**
 * ─── 0.114.0 → 0.115.0 (08/12/2026) — PAREDE EM LINHA ENCOSTADA ESTÁ UNIDA ─────────
 *
 * Print do Banheiro Un. 103 depois do #999: parede de 20 cm continuando uma de 15 cm, alinhadas pela face, encostadas
 * ponta com ponta — eixos a 25 mm, o snap (5 mm) não unia. As pontas seguiam "soltas", o Juntar recusava e o ambiente
 * vazava pela fresta. `pontesEmLinha` (arrangement): a ponta encostada (no eixo, até a tolerância) na ponta de uma
 * paralela que segue para o outro lado, com a mais fina cabendo na largura da mais grossa, ganha ponte no arranjo e
 * no grau dos vértices. Forma do payload igual; muda o DERIVADO (`spaces`) só onde havia esse encontro — no rascunho
 * real, o Banheiro de 14,72 m² vira Banheiro 4,30 + Varanda 10,42 e nada mais muda. Goldens e marcos passaram com a
 * string em 0.114.0.
 */
/**
 * ─── 0.115.0 → 0.116.0 (09/12/2026) — A FINA ENTRANDO NA GROSSA TAMBÉM ESTÁ UNIDA ─────────
 *
 * No rascunho real, encostada arrastando, a parede de 15 cm entrou 18 mm no corpo da de 20 cm — e `pontesEmLinha`
 * só aceitava encosto até 5 mm: as bolinhas ficaram. Agora aceita a ponta entrando até uma espessura da grossa (mais
 * que isso é correr lado a lado). E `vertexDegrees` (as bolinhas) passa a usar os MESMOS segmentos do arranjo: a
 * parede que termina no guarda-corpo que fecha a varanda, ou no pilar, deixa de aparecer solta. Forma do payload
 * igual; muda o DERIVADO só onde há esse encontro. Rascunho real: pontas soltas 15 → 8. Goldens e marcos passaram
 * com a string em 0.115.0.
 */
/**
 * ─── 0.116.0 → 0.117.0 (09/12/2026) — MODELO NA PEÇA ─────────
 *
 * Pedido: "Criar Modelos de componentes … termos cadastrados os modelos de todos os componentes". Guarda-corpo, muro
 * e vaga ganham `modelo?: string` — o NOME do modelo do cadastro (tela Modelos de componentes), copiado para a peça
 * como `esquadria.nome`, para o Quantitativo mostrar o modelo. `Add…`/`Set…Props` aceitam `modelo` (null/'' limpa).
 * Ausente = o campo não existe e o hash é o de antes. Goldens e marcos passaram com a string em 0.116.0.
 * `AddOpening` aceita `vidro` (o mesmo de `SetOpeningVidro`): a importação DXF pareada com um modelo de esquadria
 * cria a abertura com o vidro do modelo, num comando só.
 */
/**
 * ─── 0.117.0 → 0.118.0 (09/12/2026) — MATERIAL POR PARTE DA ESQUADRIA ─────────
 *
 * Pedido (frente 3a): "comece pelo orçamento (o código do material de cada parte)"; e, sobre folha cega × vidro,
 * "estamos criando um editor de componentes … por que regra fixa?". `esquadria.materiais` (código por parte:
 * CAIXILHO, FOLHA, VIDRO, TRAVESSA) e `pano` (CEGO/VIDRO) na folha e na bandeira — `panoDaFolha` dá o padrão
 * (correr, fixa e janela: vidro). Ausentes = as chaves não existem e o payload é o de antes; a assinatura ganha sufixo
 * só quando há. Goldens e marcos passaram com a string em 0.117.0.
 */
/**
 * ─── 0.118.0 → 0.119.0 (10/12/2026) — PEÇAS DO GUARDA-CORPO ───────────────────
 *
 * Pedido (frente 3a): "partes do guarda-corpo", também na planta, com rodapé, travessa e chapim, e "se for necessário
 * incluir uma peça seja possível". `GuardaCorpo.pecas?` — a lista editável de peças de três arranjos (CONTINUA,
 * REPETIDA, PAINEL), cada uma com o código do material da biblioteca. `AddGuardaCorpo`/`SetGuardaCorpoProps` aceitam
 * `pecas` (`null` tira). O kernel valida só a forma (`BAD_GUARD_PART`). Ausente = a chave não existe e o payload é o de
 * antes. Goldens e marcos passaram com a string em 0.118.0.
 */
/**
 * ─── 0.119.0 → 0.120.0 (11/12/2026) — MÓVEIS, LOUÇAS E ESCADAS COM MODELO ─────
 *
 * Pedido (frente 3c): móveis, louças e escadas com modelo, "pronto para novas adições". `Componente` ganha `modelo`,
 * `itemCode`, `descricao` e — só no tipo novo `OUTRO` (genérico) — `ligaAoPonto`/`ligaAoPontoEletrico`; `Escada` ganha
 * `modelo`. `fichaDaPeca` é a leitura única do que a peça pede. A leitura do payload passa a devolver o `modelo` de
 * guarda-corpo, muro e vaga (gravado desde 0.117.0, perdido na volta). Ausentes = as chaves não existem e o payload é o
 * de antes. Goldens e marcos passaram com a string em 0.119.0.
 */
/**
 * ─── 0.120.0 → 0.121.0 (11/12/2026) — MATERIAL POR PARTE NO COMPONENTE E NA ESCADA ─────
 *
 * Pedido (frente 3c, entrega 2): material com cor e hachura por parte na louça, bancada, móvel e escada. `Componente`
 * ganha `materiais` (partes de `PARTES_DO_COMPONENTE[tipo]`: CORPO e, conforme o tipo, ASSENTO/FRENTE/TAMPO/CUBA);
 * `Escada` ganha `materiais` (DEGRAU/ESPELHO; a rampa guarda o espelho e o ignora). Trocar o tipo do componente tira os
 * materiais; escada ↔ rampa não. Ausente ou vazio = a chave não existe e o payload é o de antes. Goldens, marcos e
 * plantaApi passaram com a string em 0.120.0 (7 arquivos, 23 testes).
 */
/**
 * ─── 0.121.0 → 0.122.0 (12/12/2026) — TIPOS NOVOS DE COMPONENTE ─────────────
 *
 * Pedido: "Desenho próprio para os tipos que faltam … cada tipo novo é uma entrada na lista, com o desenho em planta, o
 * modelo 3D e as partes que recebem material" — "implementar 1". `TIPOS_DE_COMPONENTE` ganha BANHEIRA (ponto
 * BANHEIRA), BIDE (ponto BIDE), CUBA_APOIO (ponto LAVATORIO, nasce a 0,90 m) e CHURRASQUEIRA (sem ponto; partes CORPO e
 * FRENTE). O canônico não lista os tipos — o payload de todo desenho existente é o de antes —, mas um kernel 0.121.0
 * recusa uma peça BANHEIRA: a versão diz o que o kernel aceita. Goldens, marcos e plantaApi passaram com a string em
 * 0.121.0 (8 arquivos, 31 testes); depois, só hash.
 */
/**
 * ─── 0.122.0 → 0.123.0 (12/12/2026) — ÁGUA QUENTE DA BANHEIRA E DO BIDÊ ────────
 *
 * Pedido: "Água quente: a banheira e o bidê hoje pedem só água fria e esgoto. Devem pedir também água quente?" — "Sim, o
 * usuario decide". `Componente.aguaQuente?: boolean` — a escolha do usuário, só nos `TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE`
 * (banheira, bidê); `AddComponente`/`SetComponenteProps` aceitam (`null` tira; noutro tipo, `BAD_COMPONENT`; trocar o
 * tipo sem trazê-la a tira). Ausente = o padrão (a hipótese `aguaQuenteEm` dos pontos) e a chave não existe: o payload
 * é o de antes. Goldens, marcos e plantaApi passaram com a string em 0.122.0 (7 arquivos, 23 testes); depois, só hash.
 */
/**
 * ─── 0.123.0 → 0.124.0 (13/12/2026) — GUARDA-CORPO NA CÓPIA DO PAVIMENTO TIPO ────────
 *
 * Achado no teste "prédio como o Garden" (P3 do Espelho): desde o 0.111.0 o guarda-corpo FECHA a varanda, mas
 * `sincronizarPavimentosVinculados` não o copiava — a varanda do tipo sumia em cada andar cópia (no Garden, 8 varandas
 * de 5,7–15,3 m² por andar, e a área de cada unidade junto). Agora o guarda-corpo é do tipo, como o separador (0.113.0):
 * copiado com uid `uidDaCopia`, re-derivado quando muda no tipo (`tocouArquiteturaDeTipo`) e recusado na cópia
 * (`AddGuardaCorpo`/`SetGuardaCorpoProps`/`MoveGuardaCorpo`/`DeleteGuardaCorpo` → `LEVEL_LINKED`). Modelo sem tipo com
 * guarda-corpo: payload idêntico. Goldens, marcos e plantaApi passaram com a string em 0.123.0 (7 arquivos, 23 testes);
 * os 599 arquivos da Planta também. Plano: `docs/planos/2026-12-13-guarda-corpo-na-copia-do-tipo.md`.
 */
/**
 * ─── 0.124.0 → 0.125.0 (13/12/2026) — MODELOS DE PAREDE E DE COMPOSIÇÃO ────────────────
 *
 * O modelo vira família, como no Revit: a parede guarda o NOME do modelo (`Wall.modelo`) junto das camadas copiadas;
 * `SetWallLayers` grava camadas + modelo num comando só (um Ctrl+Z), `FlipWallLayers` inverte as faces mantendo a face
 * traçada; cópia do tipo, Duplicar, Igualar e Unir levam o nome. Laje, água e acabamentos do ambiente (piso, forro,
 * revestimento de parede) também guardam o nome, e o revestimento por TRECHO (`AddRevestimento`…) existe. Quantitativo
 * `quant-1.31.0`: `QuantidadeParede.modelo`, `QuantidadeEstrutural.itemCode/descricao` e `revestimentos` (só quando há).
 * Modelo sem nenhum desses campos: payload idêntico — goldens, marcos e plantaApi passaram com a string em 0.124.0.
 * Plano: `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`.
 */
/**
 * ─── 0.125.0 → 0.126.0 (14/12/2026) — PAREDE EM MILÍMETRO INTEIRO ─────────────────────────────────────────────
 *
 * `AddWall`/`AddWalls` e `MoveVertex` arredondam o ponto (como os outros comandos de ponto); o invariante passa a
 * recusar ponta de parede fracionada (como já recusava a do limite); ler um payload com ponta fracionada arredonda.
 * Caso real: o Importar "pela prancha" somava o deslocamento fracionado da prancha (−145,66… mm) e gravava 52542,09…;
 * no Garden as 3 varandas não viraram ambiente e ambientes separados por parede e porta viraram um só.
 * Modelo com pontas inteiras: payload idêntico. Plano: `docs/planos/2026-12-14-planta-parede-em-mm-inteiro.md`.
 */
/**
 * ─── 0.126.0 → 0.127.0 (14/12/2026) — PONTO DE ORIGEM DO PROJETO, COTA DO VÉRTICE, UM LOTE SÓ ───────────────────
 *
 * `origemDoProjeto` (+ `SetOrigemDoProjeto`): a coordenada do arquivo que cai no (0,0) do desenho e a cota absoluta do
 * zero — para uma importação cair sobre a outra e para o lote pela topografia trazer a elevação exata (a
 * `georreferencia` exige latitude/longitude, que o levantamento local não tem). `VerticeDoTerreno.cotaM`: a cota do
 * levantamento no vértice (não é a `altitudeM` elipsoidal do SIGEF). `DuplicateLevel` e colar deixam de copiar as
 * divisas do LOTE (`TERRENO`): o estudo tem um lote só. Modelo sem os campos novos: payload idêntico.
 * Plano: `docs/planos/2026-12-14-lote-topografia-e-origem.md`.
 */
/**
 * ─── 0.127.0 → 0.128.0 (16/12/2026) — ESCADA: PISO ACABADO E PATAMAR REAL ─────────────────────────────────────────
 *
 * F1 do gerador de escadas (`docs/planos/2026-12-16-gerador-de-escadas.md`). (1) A altura da escada passa a ser de PISO
 * ACABADO a piso acabado: `desnivelDaEscada` soma as camadas do piso do ambiente em cada ponta (`pisosAcabadosDaEscada`),
 * e `baseDaEscadaMm` sobe o lance para o piso acabado da partida — sem camadas, 0 (altura em osso; nada de espessura
 * padrão). Desenho com camadas de piso nas pontas da escada MUDA de contagem (ex.: 17 → 18 espelhos) — é a correção.
 * (2) `Escada.comPatamares?` e `patamarMm?`: cada vértice interno do eixo vira patamar plano (na dobra, o quadrado da
 * largura; no alinhado, `patamarMm`, ausente = a largura); `medirEscada` devolve `lances[]` e `patamares[]`, e os
 * degraus de cada lance saem da geometria. `degrausDaEscada`/`fatiasDaEscada` desenham o patamar — as vistas e o IFC
 * seguem pela fonte única. Escada sem os campos e sem camadas de piso: payload e geometria idênticos.
 */
/**
 * ─── 0.128.0 → 0.129.0 (16/12/2026) — ESCADA NAS CÓPIAS VIVAS DO PAVIMENTO TIPO ───────────────────────────────────
 *
 * F4c-1 do gerador de escadas. `sincronizarPavimentosVinculados` passa a copiar a escada do TIPO para cada cópia viva
 * ("uma por andar": cada andar sobe do piso dele ao de cima). Não se copia a escada com outro destino (`ateLevelId`) nem
 * a de acesso (`desdeCotaMm`). Na cópia, a reconciliação só toca as escadas derivadas (uid de cópia de uma escada do
 * tipo) — a própria do andar fica e segue editável; a derivada recusa edição (`LEVEL_LINKED`). `DeleteEscada` no tipo
 * leva as cópias. Modelo sem escada em tipo com cópias: payload idêntico.
 */
/**
 * ─── 0.129.0 → 0.130.0 (16/12/2026) — CHEGADA DA ESCADA ENTRE TORRES NA MESMA COTA ─────────────────────────────────
 *
 * F4c-2a do gerador de escadas. (1) `nivelDeChegada`: entre pavimentos EMPATADOS na cota do próximo acima (duas torres
 * no mesmo desenho), vale o que tem ambiente ou laje sobre o fim da escada; nenhum cobre = o primeiro do desenho (o de
 * sempre). (2) `pavimentosDaEscada` (novo): os pavimentos que a escada serve — fonte única de rota de fuga, saídas,
 * extintores e iluminação de emergência, que contavam "o próximo da lista ordenada" e pegavam o pavimento de mesma cota
 * (o de referência da massa no subsolo do prédio; o da outra torre). Desenho sem pavimentos na mesma cota: idêntico.
 */
/**
 * ─── 0.132.0 → 0.133.0 (17/12/2026) — A PONTA NA FACE ANDA COM A FACE ───────────────────────────────────────────────
 *
 * F2-5 do plano das paredes BIM (`docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`). Desde a F2-4 a ponta que
 * morre na FACE de outra parede é ligação (fecha pelo vazio e não é mais levada ao eixo). `SetThickness` e
 * `SetWallLayers` levam as pontas de paredes e separadores que estavam numa face (±5 mm, dentro da extensão, cruzando)
 * para a face nova, pela própria reta; `pontasDeslocadas` (`TranslateEntities` com `manterJuncoes`, e a prévia do
 * arraste) idem. Sem isso, a parede que afina abria fresta e o ambiente sumia. Desenho sem ponta na face: idêntico.
 */
/**
 * ─── 0.133.0 → 0.134.0 (18/12/2026) — PAREDES INTEIRAS E A FAIXA DENTRO DA PAREDE ───────────────────────────────────
 *
 * (1) `SpaceLabel.paredesInteiras?: true` (NameSpace/SetSpaceLabelProps `paredesInteiras`): entre duas ÁREAS COMUNS a
 * parede divide pelo eixo; a marcada fica com ela toda (o contorno vai para a face do lado da outra). Decisão do
 * usuário: quem marca é o usuário — o app não adivinha qual área "cria" a parede. Contra unidade nada muda. Omitido no
 * canônico quando ausente. (2) Arranjo: ambiente de eixo SEM vazio, com lado sobre um separador e interior no corpo de
 * parede, sai — a faixa em U que separadores nas faces da escada fechavam com o eixo (Garden: 14 ambientes "a
 * classificar" de 0,5 m²). Nenhum outro ambiente muda (10 plantas do banco comparadas). (3) `interiorPoint`, plano B:
 * o candidato de maior folga até a borda (era a faixa mais larga — o nome do Corredor caía em cima da parede).
 */
/**
 * ─── 0.134.0 → 0.135.0 (18/12/2026) — FRESTA NÃO É AMBIENTE ─────────────────────────────────────────────────────────
 *
 * Vazio entre as paredes onde não cabe um círculo de 50 mm (`LARGURA_MINIMA_DO_AMBIENTE_MM`, "menos de 50 mm" —
 * decisão do usuário) não é ambiente: não conta como vazio do ambiente de eixo que o contém, não gera ambiente
 * derivado, e o ambiente de eixo cujos vazios eram todos fresta sai. Garden: afinar a wal_0285 (colada numa paralela)
 * de 150 para 100 criava 14 ambientes de 0,025 m² (784 → 798); agora fica em 784. Garden e Planta 06/12/2026 v2
 * carregados: nenhum ambiente muda. Golden `obliquos`: 78 → 67 (os 11 triângulos entre paredes que se cruzam, vazio de
 * 0,4 a 40 cm²).
 */
/*
 * ─── 0.135.0 → 0.136.0 (18/12/2026) — A ESCADA DESENHADA À MÃO: BLONDEL E A VOLTA DO U ──────────────────────────
 *
 * Pedido do usuário sobre a escada em U desenhada no Garden: (1) `Escada.alvoBlondelMm?` (AddEscada/SetEscadaProps):
 * o piso é `alvo − 2 × espelho`, os degraus encostam nos patamares e a sobra do eixo fica livre na partida e na
 * chegada (plana na cota de cima, `fatiasDaEscada`); eixo curto demais = a conta de sempre. Omitido no canônico quando
 * ausente. (2) Patamar: duas dobras seguidas para o MESMO lado (a volta do U) fazem um patamar só, por mais longo que
 * seja o trecho do meio — antes, com os lances afastados, o meio da volta ganhava degraus. Só na escada. As escadas do
 * gerador já juntavam (o vão de 10 cm é menor que meia largura): o desenho delas não muda.
 */
/*
 * ─── 0.136.0 → 0.137.0 (18/12/2026) — SEPARADOR SOBRE A PAREDE NÃO CONTA ─────────────────────────────────────────────
 *
 * O separador paralelo a paredes retas e inteiro sobre o corpo ou a face delas (no canto, até a face de fora da parede
 * que cruza a ponta) não entra na montagem dos ambientes: a parede já separa. Contado, ele fechava o ambiente pela
 * FACE — a Área Técnica do Garden ficava 100 mm afastada dos cômodos da própria unidade e o tracejado a cercava. O
 * separador continua no desenho e no canônico. Provado com a string 0.136.0: goldens e marcos idênticos. Nas 53 plantas
 * do banco com separador ou unidade, os vazios dos ambientes são os mesmos; muda o anel de eixo de quem tinha separador
 * rente à parede.
 *
 * ─── 0.137.0 → 0.138.0 (18/12/2026) — SEÇÃO DO PILAR POR ANDAR NO PAVIMENTO TIPO ─────────────────────────────────────
 *
 * O pilar do tipo ganha `porAndar`: a seção e o deslocamento do centro em cada andar repetido que difere dele. A cópia
 * do andar nasce com a seção dele, e a ponta da viga que encosta no pilar acompanha a face. Só existe quando há andar
 * diferente: o campo ausente não entra no canônico. Provado com a string 0.137.0: goldens e marcos idênticos.
 */
export const KERNEL_VERSION = 'blueprint-kernel-ts-0.138.0';

/**
 * Tolerância de junção/snap em milímetros.
 *
 * Dois vértices a até esta distância são considerados o mesmo ponto no arranjo
 * planar. Não é preferência de UI: muda o resultado topológico, portanto acompanha
 * a versão do kernel e entra no hash.
 */
export const DEFAULT_TOLERANCE_MM = 5;

/** Maior coordenada aceita, em mm. Além disso os predicados exatos perdem garantia. */
export const MAX_COORD_MM = 1_000_000;

export class KernelError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'KernelError';
  }
}

/**
 * Arredonda para milímetro inteiro com desempate LONGE DE ZERO.
 *
 * `Math.round` desempata para +Infinito (`Math.round(-0.5) === -0`), o que é
 * assimétrico entre um ponto e seu espelho. Meio-longe-de-zero é simétrico e é a
 * convenção que o braço Rust precisa reproduzir para o payload bater — `f64::round`
 * do Rust já é meio-longe-de-zero, então esta escolha alinha as duas linguagens
 * sem nenhuma tabela de conversão.
 */
export function roundToMm(value: number): number {
  if (!Number.isFinite(value)) {
    throw new KernelError('NON_FINITE', `Coordenada não finita: ${value}`);
  }
  // `+ 0` normaliza -0 para 0: -0 e 0 são iguais em ===, mas JSON.stringify os
  // escreve diferente ("0" × "-0") e isso vazaria para o payload canônico.
  return (value < 0 ? -Math.round(-value) : Math.round(value)) + 0;
}

export function isIntegerMm(value: number): boolean {
  return Number.isInteger(value) && Math.abs(value) <= MAX_COORD_MM;
}

export function assertIntegerMm(value: number, field: string): number {
  if (!isIntegerMm(value)) {
    throw new KernelError(
      'NOT_INTEGER_MM',
      `${field} deve ser milímetro inteiro dentro de ±${MAX_COORD_MM}; recebido ${value}`,
    );
  }
  return value + 0;
}

/**
 * Converte da unidade de exibição para o interior do kernel.
 * Só deve ser chamado na borda da aplicação (PRD §9.2).
 */
export function metersToMm(meters: number): number {
  return roundToMm(meters * 1000);
}

export function mmToMeters(mm: number): number {
  return mm / 1000;
}
