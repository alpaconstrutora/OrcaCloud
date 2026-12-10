# Guarda-corpo por peças — entrega 1 (peças, planta, 3D, orçamento, cadastro) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o guarda-corpo ganha uma lista editável de peças (Contínua, Repetida, Painel), cada uma com material da
biblioteca, desenhada na planta e no 3D pela aparência do material e orçada por peça.

**Architecture:** a peça continua uma (`GuardaCorpo`), com `pecas?: PecaDoGuardaCorpo[]` opcional no kernel 0.119.0.
Uma função pura (`solidosDoGuardaCorpo`) transforma a peça em sólidos; planta, 3D e orçamento leem dela. Sem lista,
tudo como hoje.

**Tech Stack:** TypeScript, React, canvas 2D, three.js / r3f, Vitest.

**Spec:** `docs/planos/2026-12-10-guarda-corpo-pecas.md` (aprovado em 10/12/2026). Entrega 2 (fachada, corte, PDF,
DXF) tem plano próprio depois.

## Pedido original

*"Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor de …
família e materiais"* → na 3a, *"partes do guarda-corpo"*; em 10/12/2026: também planta; incluir rodapé, travessa e
chapim; *"Faça de uma forma que se for necessário incluir uma peça seja possível"*; caminho A em duas entregas.

## Global Constraints

- Kernel **0.119.0**; `pecas` opcional, omitido no canônico quando ausente — desenho sem lista tem o hash de hoje.
- Até **12** peças; `id` `p1`, `p2`… único, nunca reaproveitado; nome 1–40 aparado; mm inteiros; `espacamentoMm ≥ 50`.
- Kernel valida só a FORMA (`BAD_GUARD_PART`); `de < ate` resolvido é conferido pelo drawer, não pelo kernel.
- Guarda-corpo sem `pecas` desenha, orça e hasheia exatamente como hoje.
- Linhas `COMPRIMENTO_GUARDA_CORPO` / `AREA_GUARDA_CORPO` / `COMPRIMENTO_CORRIMAO` não mudam; as de peça SOMAM.
- Percurso das peças = `pontosDesenhadosDoGuardaCorpo` (ponta presa para na face da parede).
- UI: StandardTable, drawer padrão §26, `check-ui-standard.sh`, rótulos sem caixa alta, botão desligado diz o motivo,
  campo h-9 `bg-white border-gray-300`.
- Repositório público: só dados sintéticos. Sem migration. Nunca `supabase db push`.

## Review Focus

1. Trecho mais curto que o espaçamento da Repetida → só as peças das pontas, sem NaN nem peça duplicada (teste na Task 2).
2. Código de material que não está na biblioteca (ou biblioteca ainda carregando) → aparência padrão, sem quebrar a
   planta nem o 3D (teste na Task 3).
3. Altura do guarda-corpo baixada depois de detalhar → a peça sem tamanho some do desenho e do orçamento, e o painel
   avisa; as outras seguem editáveis (testes nas Tasks 1, 2, 5 e 7).
4. Aplicar um modelo do cadastro **sem** lista num guarda-corpo **com** lista → a lista fica (teste na Task 6).
5. Guarda-corpo sugerido (tracejado, 0,45) com lista → as peças também a 0,45 no 3D e tracejadas na planta (teste na
   Task 3/4).

---

### Task 1: Kernel — peças no guarda-corpo (0.119.0)

**Files:**
- Modify: `utils/blueprintKernel/model.ts` (perto de `GuardaCorpo`, ~2470–2520)
- Modify: `utils/blueprintKernel/commands.ts` (tipos ~742/756; `AddGuardaCorpo` ~2876; `SetGuardaCorpoProps` ~2901)
- Modify: `utils/blueprintKernel/canonical.ts` (~671, ~1767, leitura ~2417)
- Modify: `utils/blueprintKernel/units.ts` (`KERNEL_VERSION` + nota 0.118.0 → 0.119.0)
- Test: `__tests__/blueprintKernelGuardaCorpoPecas.test.ts` (novo)

**Interfaces:**
- Produces (exportados por `utils/blueprintKernel`): `ARRANJOS_DE_PECA`, `ArranjoDePeca`, `AlturaDaPeca`,
  `PecaDoGuardaCorpo` (forma do spec), `MAX_PECAS_DO_GUARDA_CORPO = 12`, `MAX_NOME_DA_PECA = 40`,
  `normalizarPecasDoGuardaCorpo(p: unknown, onde: string): PecaDoGuardaCorpo[] | undefined` (lista vazia → `undefined`),
  `GuardaCorpo.pecas?`, `AddGuardaCorpo.pecas?: PecaDoGuardaCorpo[]`,
  `SetGuardaCorpoProps.pecas?: PecaDoGuardaCorpo[] | null`.

- [ ] **Passo 1:** testes que falham:
  - `AddGuardaCorpo` com 3 peças grava `pecas` normalizadas (nome aparado); sem `pecas` a peça não tem a chave;
  - recusa `BAD_GUARD_PART`: 13 peças; `id` repetido; nome vazio ou 41 caracteres; `REPETIDA` sem `espacamentoMm`;
    `espacamentoMm: 40`; `CONTINUA` com `espacamentoMm`; `larguraMm: 0`; `mm: 1.5`;
  - **aceita** peça com `de` acima de `ate` (o kernel não resolve alturas — Review Focus 3);
  - `SetGuardaCorpoProps { pecas: null }` remove a chave; `{ pecas: [...] }` troca; trocar `alturaMm` não mexe nas peças;
  - `MoveGuardaCorpo` preserva `pecas`;
  - `snapshotHash` de um desenho sem lista é igual antes e depois desta task (fixture existente de guarda-corpo);
    com lista, difere; ida e volta pelo canônico (`modelFromCanonicalPayload`) devolve as mesmas `pecas`.
  Run: `npx vitest run __tests__/blueprintKernelGuardaCorpoPecas.test.ts` → FAIL (export inexistente).
- [ ] **Passo 2:** implementar no molde de `normalizarMateriaisDaEsquadria` (model.ts:524): a ordem da lista é a do
  usuário; `material` aparado, sem espaço, ausente quando vazio. Canônico: `pecas` só quando presente, chaves em ordem
  fixa, `material`/`comprimentoMm`/`espacamentoMm` só quando presentes.
- [ ] **Passo 3:** a suíte do kernel passa: `npx vitest run __tests__/blueprintKernelGuardaCorpoPecas.test.ts
  __tests__/blueprintGuardaCorpo.test.ts __tests__/blueprintComandos.test.ts` → PASS.
- [ ] **Passo 4:** bump 0.119.0 pela receita do 0.118.0: suíte do kernel antes, `KERNEL_VERSION` + nota em `units.ts`,
  goldens e marcos de versão (`grep -rln "0\.118\.0" __tests__`), `node scripts/build-planta-api-kernel.mjs`, e
  `npx vitest run __tests__/plantaApi.test.ts` por último. Esperado: só os goldens de versão mudam.
- [ ] **Passo 5:** commit `feat(planta): peças do guarda-corpo no kernel (0.119.0)`.

### Task 2: A conta única — sólidos, peças padrão e medidas

**Files:**
- Create: `utils/blueprintGuardaCorpoPecas.ts`
- Modify: `utils/blueprintGuardaCorpoNaParede.ts:17` (exportar `ParedeDaLinha`)
- Test: `__tests__/blueprintGuardaCorpoPecas.test.ts` (novo)

**Interfaces:**
- Consumes: `PecaDoGuardaCorpo`, `GuardaCorpo` (Task 1); `pontosDesenhadosDoGuardaCorpo`, `ParedeDaLinha`.
- Produces:
  ```ts
  export interface SolidoDaPeca { pecaId: string; arranjo: ArranjoDePeca; trecho: number; centro: Point; direcao: Point;
    comprimentoMm: number; larguraMm: number; zMinMm: number; zMaxMm: number }
  export function alturaResolvida(a: AlturaDaPeca, alturaDoGuardaCorpoMm: number): number;
  export function pecaTemTamanho(p: PecaDoGuardaCorpo, alturaMm: number): boolean;   // 0 ≤ de < ate ≤ alturaMm
  export function solidosDoGuardaCorpo(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): SolidoDaPeca[];
  export function pecasPadrao(tipo: TipoDeGuardaCorpo, vedacao: MaterialDeGuardaCorpo, alturaMm: number, espessuraMm?: number): PecaDoGuardaCorpo[];
  export interface MedidaDaPeca { comprimentoM: number; areaM2: number; unidades: number }
  export function medidasDasPecas(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): Map<string, MedidaDaPeca>; // por pecaId
  ```

- [ ] **Passo 1:** testes que falham (guarda-corpo reto de (0,0) a (3000,0), altura 1100, sem paredes, salvo dito):
  - Repetida a cada 1200 → 4 sólidos com centro.x 0/1000/2000/3000;
  - polilinha em L (0,0)→(3000,0)→(3000,2000), Repetida a cada 5000 → 3 sólidos (o canto uma vez só);
  - **trecho de 800 com espaçamento 1200 → só as 2 pontas, sem NaN** (Review Focus 1);
  - `{ref:'TOPO',mm:40}` vira 1060 em 1100 e 1160 em 1200; `{ref:'PISO',mm:100}` fica 100;
  - peça `de` P+0 `ate` T−1000 numa altura de 300 → `pecaTemTamanho` false e nenhum sólido dela (Review Focus 3);
  - Contínua e Painel: um sólido por trecho, comprimento = trecho, centro no meio, `direcao` unitária;
  - ponta presa numa parede (fixture de `blueprintGuardaCorpoNaParede.test.ts`): o sólido começa na face, não no eixo;
  - `medidasDasPecas`: Contínua 3,0 m; Painel de 100→1060 = 3,0 × 0,96 m²; Repetida 4 un; Contínua `unidades` = trechos;
  - `pecasPadrao` para cada vedação de `MATERIAIS_DE_GUARDA_CORPO` com tipo GUARDA_CORPO a 1100, e para CORRIMAO a 920:
    nomes e quantidade da tabela do spec, ids `p1…pn`, todas com `pecaTemTamanho` true; a 300 mm as que não cabem somem;
    mureta usa `espessuraMm` (ou 150) e chapim `espessura + 50`.
  Run: `npx vitest run __tests__/blueprintGuardaCorpoPecas.test.ts` → FAIL (módulo inexistente).
- [ ] **Passo 2:** implementar. Repetida: por trecho de comprimento L, `n = ceil(L / espacamentoMm)` vãos iguais;
  posições internas `i·L/n` (i = 1…n−1) + um em cada vértice da polilinha; direção do vértice = trecho que chega (o
  primeiro usa o primeiro trecho). Trecho < 1 mm não gera nada (como `paineisDaPolilinha`). Valores de `pecasPadrao`:
  exatamente a tabela "Peças padrão" do spec.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprintGuardaCorpoPecas.test.ts __tests__/blueprintGuardaCorpoNaParede.test.ts` → PASS.
- [ ] **Passo 4:** commit `feat(planta): sólidos, peças padrão e medidas das peças do guarda-corpo`.

### Task 3: Aparência e planta

**Files:**
- Modify: `utils/blueprintGuardaCorpoPecas.ts` (aparência e pegadas)
- Create: `utils/blueprintPegadasNaTela.ts` (pintura em canvas, molde de `blueprintPinturaNaTela.ts`)
- Modify: `components/blueprint/BlueprintCanvas.tsx` (prop `materiaisPorCodigo?`; laço dos guarda-corpos ~8865)
- Modify: `components/blueprint/BlueprintEditor.tsx` (passar `bibliotecaDaAparencia.porCodigo` ao `<BlueprintCanvas>` ~18599)
- Test: `__tests__/blueprintGuardaCorpoPecas.test.ts` (append), `__tests__/blueprintPegadasNaTela.test.ts` (novo)

**Interfaces:**
- Consumes: `solidosDoGuardaCorpo` (Task 2); `aparenciaDaParte` lógica de `utils/blueprintAparenciaDaParte.ts`
  (`hachuraDoMaterial`, `opacidadeDoMaterial`, `linhasDoPadrao`).
- Produces:
  ```ts
  export function aparenciaDaPeca(p: PecaDoGuardaCorpo, vedacao: MaterialDeGuardaCorpo, porCodigo?: ReadonlyMap<string, Material>):
    { cor: string; opacidade: number; hachura: HachuraDaCamada | null; doMaterial: boolean };
  export interface PegadaDaPeca { pecaId: string; contorno: Point[]; preenchimento: string | null; linhas: Segmento[]; zMaxMm: number }
  export function pegadasDoGuardaCorpo(g: GuardaCorpo, paredes: readonly ParedeDaLinha[], porCodigo?: ReadonlyMap<string, Material>): PegadaDaPeca[]; // ordem zMax crescente
  export function pintarPegadasNaTela(ctx: CanvasRenderingContext2D, pegadas: readonly PegadaDaPeca[], paraTela: (p: Point) => Point, estilo: { contorno: string; tracejado: boolean }): void;
  ```
- [ ] **Passo 1:** testes que falham:
  - `aparenciaDaPeca`: com material na biblioteca → cor/opacidade/hachura dele, `doMaterial` true; **código fora da
    biblioteca ou mapa ausente → padrão do spec** (Painel vidro `#bae6fd`/0,4; Painel madeira `#a16207`; Painel alvenaria
    `#e7e5e4`; demais `#334155`; Contínua/Repetida `#334155`, `#a16207` na vedação madeira), `doMaterial` false
    (Review Focus 2);
  - `pegadasDoGuardaCorpo`: em L, a Contínua é **um** polígono com junta em meia-esquadria (o canto externo em
    (3000 + w/2, −w/2) para largura w); Repetida = retângulo comprimento × largura por sólido; ordem por `zMax`
    crescente (corrimão por último); sem material → `preenchimento: null`; com hachura → `linhas` não vazias;
  - `pintarPegadasNaTela` com contexto falso: `save`/`restore` pareados; `fillStyle` igual à cor do material antes do
    `fill`; `setLineDash([6,4])` quando `tracejado` (Review Focus 5).
  Run: `npx vitest run __tests__/blueprintGuardaCorpoPecas.test.ts __tests__/blueprintPegadasNaTela.test.ts` → FAIL.
- [ ] **Passo 2:** implementar; no canvas, guarda-corpo **com** `pecas` desenha as pegadas (contorno na cor de hoje —
  `COR_SELECIONADA` / `COR_GUARDA_CORPO` —, meio-tom como hoje, `tracejado = !!g.sugerido`); **sem** `pecas`, o
  `desenharGuardaCorpo` de hoje, intocado. As pegadas ficam em `useMemo` por `[guardaCorpos, paredesDoNivel,
  materiaisPorCodigo]` (não recalcular a cada pan).
- [ ] **Passo 3:** os testes passam, e `npx vitest run __tests__/components/BlueprintCanvas` → PASS (nenhuma regressão).
- [ ] **Passo 4:** commit `feat(planta): peças do guarda-corpo na planta pela aparência do material`.

### Task 4: 3D

**Files:**
- Modify: `components/blueprint/Blueprint3DViewer.tsx` (`paineisDeGuardaCorpo` ~2102, render ~2246)
- Modify: `utils/blueprint3dPecas.ts` (função pura que monta as caixas de uma peça no mundo)
- Test: `__tests__/blueprint3dPecas.test.ts` (append)

**Interfaces:**
- Consumes: `solidosDoGuardaCorpo`, `aparenciaDaPeca` (Tasks 2–3); `pecaNoMundo`/`S_3D` de `blueprint3dPecas.ts`.
- Produces: `caixasDaPecaNoMundo(solidos: readonly SolidoDaPeca[], elevacaoDoNivelMm: number): { pos: [number,number,number]; rot: number; dims: [number,number,number] }[]`.
- [ ] **Passo 1:** teste que falha: um sólido em centro (1000, 500), direção (1,0), 3000 × 50, z 1060→1100, nível a
  3000 → pos `[1, 4.08, 0.5]`, rot 0, dims `[3, 0.04, 0.05]`; direção (0,1) → rot `−π/2` (o mesmo sinal de
  `paineisDaPolilinha`). Run: `npx vitest run __tests__/blueprint3dPecas.test.ts` → FAIL.
- [ ] **Passo 2:** implementar; no viewer, guarda-corpo com `pecas` vira **uma malha por (guarda-corpo, peça)**: as
  `BoxGeometry` da peça transladadas/giradas e unidas com `mergeGeometries` (`three/examples/jsm/utils/BufferGeometryUtils`),
  cor/opacidade de `aparenciaDaPeca`; selecionado `#2563eb`; sugerido opacidade 0,45 (Review Focus 5);
  `<meshStandardMaterial key={translúcida|opaca}>` como na esquadria. Sem `pecas`, o painel de hoje. Memo por
  `[model.guardaCorpos, model.walls, model.levels, levelIds, ocultos, materiaisPorCodigo]`.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprint3dPecas.test.ts __tests__/components/Blueprint3D` → PASS.
- [ ] **Passo 4:** commit `feat(planta): peças do guarda-corpo no 3D pela aparência do material`.

### Task 5: Editor de peças no painel do guarda-corpo

**Files:**
- Create: `components/blueprint/PecasDoGuardaCorpo.tsx` (seção reutilizada no painel e no cadastro)
- Modify: `components/blueprint/PainelGuardaCorpoSelecionado.tsx` (`onProps` aceita `pecas`; monta a seção)
- Modify: `components/blueprint/BlueprintEditor.tsx` (~12972: nada além do tipo do `onProps`, se preciso)
- Test: `__tests__/components/PecasDoGuardaCorpo.test.tsx` (novo, `// @vitest-environment jsdom`)

**Interfaces:**
- Consumes: `pecasPadrao`, `pecaTemTamanho`, `alturaResolvida` (Task 2); `SeletorDeMaterial`; `useConfirm`.
- Produces:
  ```ts
  interface PropsPecas { pecas: readonly PecaDoGuardaCorpo[] | undefined; tipo: TipoDeGuardaCorpo; vedacao: MaterialDeGuardaCorpo;
    alturaMm: number; espessuraMm?: number; materiais: readonly Material[]; onMudar: (pecas: PecaDoGuardaCorpo[] | null) => void }
  export default function PecasDoGuardaCorpo(props: PropsPecas): JSX.Element;
  ```
- [ ] **Passo 1:** testes que falham:
  - sem lista: botão "Detalhar peças" chama `onMudar(pecasPadrao(...))`; "Incluir peça" desligado com `title` dizendo
    "Detalhe as peças primeiro";
  - com lista: StandardTable com nome, arranjo ("Contínua"/"Repetida"/"Painel"), medidas e material; o botão vira
    "Refazer pelo tipo" e pede confirmação antes de `onMudar(pecasPadrao(...))`;
  - "Incluir peça" abre o drawer; preencher nome "Suporte", arranjo Repetida, De 0 do piso, Até 40 abaixo do topo,
    largura 20, comprimento 20, espaçamento 600 → `onMudar` com a lista + `{ id: 'p<n+1>', … }` (id novo maior que o
    maior existente);
  - drawer recusa `De ≥ Até` na altura atual com a mensagem "A peça termina antes de começar com o guarda-corpo de
    110 cm" e não chama `onMudar`;
  - excluir pede confirmação e chama `onMudar` sem a peça; excluir a última chama `onMudar(null)`;
  - peça sem tamanho na altura atual mostra o aviso "Rodapé: sem altura com o guarda-corpo de 30 cm" (Review Focus 3);
  - "Voltar ao desenho simples" confirma e chama `onMudar(null)`.
  Run: `npx vitest run __tests__/components/PecasDoGuardaCorpo.test.tsx` → FAIL.
- [ ] **Passo 2:** implementar; o painel passa `onMudar={(pecas) => onProps({ pecas })}` (um `SetGuardaCorpoProps`, um
  desfazer). Material da peça pelo `SeletorDeMaterial` com `unidades` por arranjo (Contínua `['m','un']`, Repetida
  `['un']`, Painel `['m²','un']`).
- [ ] **Passo 3:** testes passam; `bash scripts/check-ui-standard.sh components/blueprint/PecasDoGuardaCorpo.tsx` e
  `… PainelGuardaCorpoSelecionado.tsx` → exit 0.
- [ ] **Passo 4:** commit `feat(planta): editor de peças no painel do guarda-corpo`.

### Task 6: Cadastro de modelos

**Files:**
- Modify: `utils/blueprintTipos.ts` (`PropriedadesDeGuardaCorpo.pecas?`; `propriedadesDoGuardaCorpo`;
  `camposDoGuardaCorpo`; `assinaturaDoTipo` ignora `pecas`)
- Modify: `utils/blueprintCatalogoDeTipos.ts:92-93` (semente com `pecasPadrao`)
- Modify: `components/blueprint/TelaCatalogoDeTipos.tsx` (prop opcional `secaoExtra` no drawer de propriedades)
- Modify: `components/blueprint/TelaModelosDeComponentes.tsx` (aba Guarda-corpos passa a seção `PecasDoGuardaCorpo`)
- Test: `__tests__/blueprintAplicarModelo.test.ts` (append), `__tests__/blueprintTipos*.test.ts` existente (append)

**Interfaces:**
- Consumes: `PecasDoGuardaCorpo` (Task 5), `pecasPadrao` (Task 2).
- Produces: `TelaCatalogoDeTipos` prop `secaoExtra?: (propriedades: PropriedadesDoTipo, mudar: (p: PropriedadesDoTipo) => void) => ReactNode`.
- [ ] **Passo 1:** testes que falham:
  - `propriedadesDoGuardaCorpo(g)` inclui `pecas` quando a peça tem; `assinaturaDoTipo` de duas propriedades que só
    diferem em `pecas` é igual;
  - `comandoDoModelo` com modelo que tem `pecas` → `SetGuardaCorpoProps.pecas` igual; **modelo sem `pecas` → o comando
    não tem a chave `pecas`** (a lista da peça fica — Review Focus 4);
  - `SEMENTES_DE_TIPOS` dos dois guarda-corpos trazem `pecas` = `pecasPadrao` da vedação a 1100.
  Run: `npx vitest run __tests__/blueprintAplicarModelo.test.ts` → FAIL.
- [ ] **Passo 2:** implementar; no drawer de propriedades do catálogo, `secaoExtra` aparece abaixo dos campos
  numéricos e o que ela muda vai junto ao salvar (`aplicarCamposAoTipo` já preserva chaves não numéricas).
- [ ] **Passo 3:** testes passam; `npx vitest run __tests__/components/TelaModelosDeComponentes __tests__/components/TelaCatalogoDeTipos` → PASS;
  `check-ui-standard.sh` nos dois arquivos → exit 0.
- [ ] **Passo 4:** commit `feat(planta): peças do guarda-corpo no cadastro de modelos`.

### Task 7: Orçamento por peça

**Files:**
- Modify: `utils/blueprintBudget.ts` (gerador novo perto de `gerarLancamentosDasPartesDeEsquadria`; `codigosDoQuantitativo`)
- Modify: `services/blueprintBudgetService.ts:269, ~315` (códigos e soma do gerador)
- Modify: `components/blueprint/PainelOrcamento.tsx:518` (grupo próprio na prévia)
- Test: `__tests__/blueprintBudgetPecasDoGuardaCorpo.test.ts` (novo)

**Interfaces:**
- Consumes: `medidasDasPecas`, `pecaTemTamanho` (Task 2).
- Produces: `GRUPO_DAS_PECAS_DO_GUARDA_CORPO = 'Guarda-corpos — peças'`;
  `gerarLancamentosDasPecasDeGuardaCorpo(model, itensPorCodigo, ctx, equivalencias?): ResultadoGeracao`;
  `codigosDasPecasDeGuardaCorpo(model): string[]`.
- [ ] **Passo 1:** testes que falham:
  - gradil reto de 3000 com montante a cada 1500 e material `MT-1` (item em `un`) → uma linha de 3 un, grupo
    `Guarda-corpos — peças`, id `bp:<study>:guarda-corpo-peca:REPETIDA:MT-1`;
  - Painel de vidro `VD-1` (item em `m²`) de 100→1060 em 3000 → 2,88 m²;
  - Contínua `AL-1` cotada em `m` em dois guarda-corpos → soma dos comprimentos numa linha só;
  - item em unidade que o arranjo não aceita (Repetida com item em `m²`) → divergência, nenhuma linha;
  - código fora do catálogo → divergência "não encontrado no catálogo";
  - peça sem material e peça sem tamanho não geram linha (Review Focus 3);
  - guarda-corpo sem `pecas` → nenhuma linha, e `gerarLancamentosDeGuardaCorpos` dá o mesmo resultado de antes.
  Run: `npx vitest run __tests__/blueprintBudgetPecasDoGuardaCorpo.test.ts` → FAIL.
- [ ] **Passo 2:** implementar no molde de `gerarLancamentosDasPartesDeEsquadria` (chave por arranjo + código;
  `DIMENSOES`: CONTINUA `['M','UN']`, PAINEL `['M2','UN']`, REPETIDA `['UN']`); o serviço soma as linhas ao resultado e
  inclui `codigosDasPecasDeGuardaCorpo(model)` nos códigos buscados; a prévia mostra o grupo das peças depois do das
  partes da esquadria, no mesmo padrão de cabeçalho.
- [ ] **Passo 3:** testes passam; `npx vitest run __tests__/blueprintBudget __tests__/components/PainelOrcamento` → PASS.
- [ ] **Passo 4:** commit `feat(planta): orçamento por peça do guarda-corpo`.

### Fechamento

- [ ] Typecheck `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck` → limpo; suíte completa (falhas só nas
  instáveis conhecidas, rodadas isoladas); restaurar snapshots só de EOL.
- [ ] Revisão final do ramo (revisor novo), passe único de correções.
- [ ] Conferência no app (planta descartável arquivada no fim, materiais só no navegador): detalhar um guarda-corpo
  de vidro e um de gradil, pôr material em duas peças, ver planta e 3D, baixar a altura e ver o aviso.
- [ ] PR em rascunho, CI todo verde, merge com a guarda, `conferir-producao.sh`, fechar a frente.
