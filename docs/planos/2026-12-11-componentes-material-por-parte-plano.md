# Material por parte em móveis, louças e escadas — plano da entrega 2 (frente 3c)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Pedido original

> "Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor
> de … família e materiais"

**Goal:** o modelo de móvel/louça e o de escada ganham material por parte (cor e hachura da biblioteca), que chega à
peça, pinta o 3D e a planta, e orça a escada por parte.

**Architecture:** códigos por parte na peça (kernel 0.121.0, campo opcional); tabela de partes por tipo e aparência em
utils (uma fonte para 3D, planta e prévia); orçamento da escada por parte no molde de `gerarLancamentosDasPartesDeEsquadria`.

**Tech Stack:** TypeScript, React, three.js (`@react-three/fiber`), Vitest + Testing Library.

**Spec:** `docs/planos/2026-12-11-componentes-material-por-parte.md`

## Global Constraints

- Kernel: campo opcional, omitido no canônico quando vazio; desenhos antigos não mudam de hash além do bump. Bump para
  `blueprint-kernel-ts-0.121.0` (`utils/blueprintKernel/units.ts:870`) pela receita: suíte antes, sed da versão,
  `node scripts/build-planta-api-kernel.mjs`, goldens e marcos, `__tests__/plantaApi.test.ts` por último.
- Sem migration: materiais do modelo em `propriedades.materiais` de `blueprint_element_types`.
- Código de material: aparado, sem espaço (mesma regra de `normalizarMateriaisDaEsquadria`).
- Uma operação, um lugar: material da parte só se edita no editor de modelos.
- Orçamento só do desenho publicado; unidade errada ou código fora do catálogo = divergência, nunca linha.
- UI: campo `h-9 bg-white border-gray-300`, botão desligado diz o motivo, rótulos sem caixa alta, `check-ui-standard.sh`.
- Repositório público: só dados sintéticos nos testes. Nunca `supabase db push`.

## Review Focus

1. Peça sem material fica idêntica a hoje — hash, cor do 3D (cor do `.glb` / da família) e fundo da planta.
2. O material do `.glb` vem de cache compartilhado: pintar uma peça não pode pintar as outras do mesmo tipo.
3. Rampa com `ESPELHO` guardado: não pinta nem orça espelho; voltar para escada o traz de volta.
4. Torneira, puxador e vidro não pegam a cor da parte (só as fatias "de corpo" e os pedaços declarados).
5. Trocar o tipo de base no editor (ao criar) e o tipo da peça no painel limpam materiais de partes que o tipo novo não tem.

---

### Task 1: Kernel — partes, materiais na peça, 0.121.0

**Files:**
- Modify: `utils/blueprintKernel/model.ts` (perto de `PARTES_DA_ESQUADRIA`, `interface Escada` ~2095, `interface Componente` ~2430, invariantes ~7135)
- Modify: `utils/blueprintKernel/commands.ts` (`AddComponente`, `SetComponenteProps`, `AddEscada`, `SetEscadaProps`)
- Modify: `utils/blueprintKernel/canonical.ts` (escrita ~609/~677, leitura ~2411/~2453)
- Modify: `utils/blueprintKernel/index.ts`, `utils/blueprintKernel/units.ts`
- Test: `__tests__/blueprintKernelMaterialPorParte.test.ts` (novo)

**Interfaces:**
- Produces:
  - `PARTES_DO_COMPONENTE_LISTA = ['CORPO','FRENTE','ASSENTO','TAMPO','CUBA'] as const`; `type ParteDoComponente`.
  - `PARTES_DO_COMPONENTE: Record<TipoDeComponente, readonly ParteDoComponente[]>` — conjuntos `[]`; todo outro tipo
    começa por `CORPO`; `VASO` + `ASSENTO`; `BANCADA` + `TAMPO`,`CUBA`,`FRENTE`; `BANCADA_SECA`,`ARMARIO`,`CRIADO`,`ESCRIVANINHA` + `FRENTE`;
    `GELADEIRA`,`FOGAO`,`MAQUINA`,`BOX` + `FRENTE`.
  - `PARTES_DA_ESCADA = ['DEGRAU','ESPELHO'] as const`; `type ParteDaEscada`.
  - `type MateriaisDaPeca<P extends string> = Partial<Record<P, string>>`.
  - `normalizarMateriaisDaPeca<P extends string>(m: unknown, partes: readonly P[], onde: string, erro: 'BAD_COMPONENT' | 'BAD_STAIR'): MateriaisDaPeca<P> | undefined`
    (mesmo contrato de `normalizarMateriaisDaEsquadria`; ordem = `partes`).
  - `Componente.materiais?: MateriaisDaPeca<ParteDoComponente>`; `Escada.materiais?: MateriaisDaPeca<ParteDaEscada>`.
  - Comandos aceitam `materiais?: Record<string, string> | null` (`null` limpa).

- [ ] **Step 1: Testes que falham** — `blueprintKernelMaterialPorParte.test.ts`:
  - `AddComponente` VASO com `materiais: { CORPO: ' LOU-1 ', ASSENTO: 'PP-2' }` → `c.materiais` = `{ CORPO: 'LOU-1', ASSENTO: 'PP-2' }`.
  - VASO com `{ TAMPO: 'X' }` → `KernelError` `BAD_COMPONENT` com "TAMPO"; código `'A B'` → `BAD_COMPONENT` "espaço".
  - `SetComponenteProps` `{ tipoId: 'LAVATORIO' }` numa peça com materiais → `materiais` some; `{ materiais: null }` limpa.
  - `AddEscada` RAMPA com `{ DEGRAU: 'GR', ESPELHO: 'GR' }` guarda os dois; `SetEscadaProps` tipo ESCADA→RAMPA→ESCADA mantém `ESPELHO`.
  - Hash: modelo sem materiais tem o mesmo `canonicalPayload` (exceto `kernel`) que antes; com materiais, ida e volta por
    `modelFromCanonicalPayload` devolve os materiais nas duas famílias; `{}` não aparece no canônico.
- [ ] **Step 2:** `npx vitest run __tests__/blueprintKernelMaterialPorParte.test.ts` → FAIL (campo não existe).
- [ ] **Step 3:** implementar. Trocar `tipoId` no `SetComponenteProps` apaga `materiais` (junto do bloco que apaga `modelo`/`itemCode`,
  fix I-1 da entrega 1) salvo se o comando trouxer `materiais`. Invariante: parte fora de `PARTES_DO_COMPONENTE[tipoId]` → `BAD_COMPONENT`.
- [ ] **Step 4:** teste passa; suíte do kernel: `npx vitest run blueprintKernel canonical` verde.
- [ ] **Step 5:** bump 0.121.0 pela receita (Global Constraints); `npx vitest run golden marcos plantaApi` verde.
- [ ] **Step 6:** commit `feat(planta): material por parte no componente e na escada (kernel 0.121.0)`.

### Task 2: Partes e aparência (utils)

**Files:**
- Create: `utils/blueprintPartesDoComponente.ts`
- Test: `__tests__/blueprintPartesDoComponente.test.ts`

**Interfaces:**
- Consumes: `PARTES_DO_COMPONENTE`, `ParteDoComponente`, `ParteDaEscada` (Task 1); `hachuraDoMaterial`, `opacidadeDoMaterial` (`utils/blueprintMateriais.ts`).
- Produces:
  - `rotuloDaParte(tipoId: TipoDeComponente, parte: ParteDoComponente): string` — `CORPO` = "Caixa" em ARMARIO/ESTANTE/RACK/CRIADO/ESCRIVANINHA/BANCADA_SECA, "Corpo" nos demais; "Frente", "Assento", "Tampo", "Cuba".
  - `ROTULO_DA_PARTE_DA_ESCADA: Record<ParteDaEscada, string>` = { DEGRAU: 'Degrau', ESPELHO: 'Espelho' } (rampa: `DEGRAU` se chama "Piso" — `rotuloDaParteDaEscada(tipo, parte)`).
  - `parteEmPlanta(tipoId): ParteDoComponente` — `TAMPO` na BANCADA, senão `CORPO`.
  - `parteDaFatia(tipoId, pedaco: string, fatia: string): ParteDoComponente | null` — regra-base da spec: pedaço `door*`/`drawer*` → `FRENTE` (se o tipo tiver); `cover` do VASO → `ASSENTO`; fatias `wood`,`woodDark`,`carpetWhite`,`carpet`,`_defaultMat` → `CORPO`; metal/vidro → `null`. Resultado sempre dentro de `PARTES_DO_COMPONENTE[tipoId]`.
  - `interface AparenciaDaParte { cor: string | null; opacidade: number; hachura: HachuraDoMaterial | null }`
  - `aparenciaDoMaterial(codigo: string | undefined, porCodigo?: ReadonlyMap<string, Material>): AparenciaDaParte | null` — `null` sem código ou sem material.

- [ ] **Step 1: Testes que falham:**
  - `parteDaFatia('VASO','cover','_defaultMat')` = `'ASSENTO'`; `('VASO','toilet','metalLight')` = `null`; `('LAVATORIO','bathroomSink','_defaultMat')` = `'CORPO'`.
  - `('ARMARIO','doorLeft','wood')` = `'FRENTE'`; `('ESTANTE','bookcaseOpen','wood')` = `'CORPO'`; `('MESA_JANTAR','table','wood')` = `'CORPO'`.
  - Para todo tipo e toda resposta não-nula: `PARTES_DO_COMPONENTE[tipo].includes(resposta)`.
  - `parteEmPlanta('BANCADA')` = `'TAMPO'`; `parteEmPlanta('VASO')` = `'CORPO'`; `rotuloDaParte('ARMARIO','CORPO')` = `'Caixa'`.
  - `aparenciaDoMaterial('GR', mapa com cor '#112233' e opacidadePct 50)` = `{ cor: '#112233', opacidade: 0.5, hachura: null }`; código ausente → `null`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5:** commit `feat(planta): partes dos móveis e louças e aparência do material`.

### Task 3: Modelo leva os materiais até a peça

**Files:**
- Modify: `utils/blueprintTipos.ts` (`PropriedadesDeComponente`, `PropriedadesDeEscada`, `camposDoComponente` :366, `camposDaEscada` :340)
- Modify: `utils/blueprintGravarModeloDoCatalogo.ts` (`comandoDoComponente`, comando da escada)
- Modify: `utils/blueprintVariacoesDoCatalogo.ts` (`ComumDoComponente`, `ComumDaEscada`, `propriedadesDasVariacoes`)
- Test: `__tests__/blueprintAplicarModelo*.test.ts` (existente), `__tests__/blueprintGravarModeloDoCatalogo.test.ts`, `__tests__/blueprintVariacoesDoCatalogo.test.ts`

**Interfaces:**
- Consumes: Task 1 (`materiais` nos comandos).
- Produces: `PropriedadesDeComponente.materiais?: Partial<Record<ParteDoComponente,string>>`; `PropriedadesDeEscada.materiais?: Partial<Record<ParteDaEscada,string>>`; `ComumDoComponente.materiais` e `ComumDaEscada.materiais` (objeto, `{}` = nenhum).

- [ ] **Step 1: Testes que falham:**
  - aplicar modelo VASO com `materiais: { CORPO: 'LOU-1' }` → a peça fica com `materiais` `{ CORPO: 'LOU-1' }`; modelo sem materiais aplicado a peça com materiais → `materiais` some (o modelo copia tudo, como item/descrição).
  - atualizar as peças: material igual ao do modelo antigo segue o novo; material próprio da peça fica (`seguir`, mesmo objeto comparado por JSON).
  - `propriedadesDasVariacoes` só grava `materiais` quando não vazio; partes fora do tipo de base são descartadas.
  - escada: aplicar modelo com `{ DEGRAU: 'GR' }` grava na escada; lote "aplicar às N" idem.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npx vitest run blueprintAplicarModelo blueprintGravarModeloDoCatalogo blueprintVariacoesDoCatalogo` PASS.
- [ ] **Step 5:** commit `feat(planta): o modelo leva os materiais das partes até a peça`.

### Task 4: Editor — bloco "Materiais"

**Files:**
- Modify: `components/blueprint/EditorDeModeloDeComponente.tsx`, `EditorDeModeloDeEscada.tsx`, `TelaModelosDeComponentes.tsx`, `BlueprintEditor.tsx` (passa `biblioteca.materiais`/`porCodigo` como no editor de esquadria)
- Modify: `components/blueprint/PreviaDoComponente.tsx`, `PreviaDaEscada.tsx` (recebem `porCodigo`)
- Test: `__tests__/components/EditorDeModeloDeComponente.test.tsx`, `EditorDeModeloDeEscada.test.tsx`

**Interfaces:**
- Consumes: `rotuloDaParte`, `rotuloDaParteDaEscada` (Task 2); `PARTES_DO_COMPONENTE` (Task 1); `SeletorDeMaterial` (o mesmo uso do `EditorDeModeloDeEsquadria`); `ComumDoComponente.materiais` (Task 3).
- Produces: props novas `materiais?: readonly Material[]` nos dois editores (padrão `[]` constante, como `SEM_MATERIAIS` da esquadria).

- [ ] **Step 1: Testes que falham:**
  - VASO: aparecem os seletores "Material de Corpo" e "Material de Assento" (aria); OUTRO: só "Corpo"; ARMARIO: "Caixa" e "Frente".
  - escolher material no Corpo e gravar → `criar[0].propriedades.materiais` = `{ CORPO: <código> }`.
  - trocar o tipo de base de VASO para LAVATORIO ao criar → o `ASSENTO` some da gravação.
  - escada: "Degrau" e "Espelho"; tipo RAMPA → só "Piso" (o espelho escondido continua gravado).
- [ ] **Step 2:** FAIL. **Step 3:** implementar o bloco abaixo do item de orçamento. **Step 4:** PASS + `bash scripts/check-ui-standard.sh` nos dois editores.
- [ ] **Step 5:** commit `feat(planta): materiais das partes no editor de móveis, louças e escadas`.

### Task 5: 3D pintado por parte

**Files:**
- Modify: `components/blueprint/Blueprint3DViewer.tsx` (`ModeloGltf` ~429, caixa do componente ~2094/2256, `geometriaDaEscada` ~1049 e mesh ~2581)
- Create: `utils/blueprint3dPartes.ts` (a parte pura: `pinturaDoGltf`, `geometriasDaEscada`)
- Test: `__tests__/blueprint3dPartes.test.ts`

**Interfaces:**
- Consumes: `parteDaFatia`, `aparenciaDoMaterial` (Task 2); `Componente.materiais`, `Escada.materiais` (Task 1).
- Produces:
  - `pinturaDoGltf(cena: THREE.Object3D, tipoId, materiais, porCodigo): void` — percorre os `Mesh`; para cada material (ou item do array de materiais) com `parteDaFatia(tipoId, nomeDoPedaco, material.name)` ≠ null e aparência com cor, troca por `material.clone()` com a cor/opacidade; nunca altera o material original. Nome do pedaço = nome do mesh sem o prefixo "Mesh ".
  - `geometriasDaEscada(...mesmos parâmetros de geometriaDaEscada)`: `{ pisos: BufferGeometry; laterais: BufferGeometry }` — topo de cada fatia em `pisos`; o resto em `laterais`.
  - Cor da caixa: `aparenciaDoMaterial(c.materiais?.CORPO)?.cor ?? cor de hoje`.
  - **Bancada (decisão da spec):** `separarTampoECuba(mesh: THREE.Mesh): void` — no pedaço principal da BANCADA, os
    triângulos das fatias de metal são repartidos em dois grupos da geometria: normal com y > 0,9 e altura no nível do
    topo (± 5 mm da caixa) → `TAMPO`; abaixo do topo → `CUBA`. As fatias de corpo seguem a regra-base. Roda uma vez por
    cena clonada, antes de `pinturaDoGltf`.

- [ ] **Step 1: Testes que falham** (`blueprint3dPartes.test.ts`, cena montada à mão com `THREE.Mesh` nomeados):
  - cena VASO com meshes `toilet` (materiais `_defaultMat`,`metalLight`) e `cover` (`_defaultMat`), `materiais { ASSENTO: 'PP' }` → só o material do `cover` muda de cor; o `metalLight` e o `_defaultMat` do `toilet` mantêm a cor.
  - a mesma instância de material compartilhada entre duas cenas: pintar a 1ª não muda a 2ª (Review Focus 2).
  - sem `materiais` → nenhum material trocado (referências iguais).
  - `geometriasDaEscada` de uma escada reta de 16 degraus: `pisos` tem 16 topos (normais com y > 0,99); `laterais` não tem face com normal y > 0,99.
  - rampa com `ESPELHO` guardado: a cor das laterais é a padrão (Review Focus 3).
  - `separarTampoECuba` numa geometria sintética (placa de metal no topo + caixa de metal afundada): pintar `TAMPO`
    muda só a placa; pintar `CUBA` muda só a caixa afundada.
- [ ] **Step 2:** FAIL. **Step 3:** implementar o puro e ligar no viewer (dois meshes na escada).
- [ ] **Step 4:** `npx vitest run blueprint3dPartes Blueprint3DViewer` PASS.
- [ ] **Step 5:** commit `feat(planta): 3D dos móveis, louças e escadas pintado pelo material da parte`.

### Task 6: Planta pintada

**Files:**
- Create: função em `utils/blueprintPartesDoComponente.ts`: `pinturaEmPlanta`
- Modify: `components/blueprint/BlueprintCanvas.tsx` (componente ~8330, escada ~8265), `utils/blueprintHumanizada.ts`, `components/blueprint/PreviaDoComponente.tsx`, `PreviaDaEscada.tsx`
- Test: `__tests__/blueprintPartesDoComponente.test.ts` (+), `__tests__/components/BlueprintCanvas*.test.tsx` (um caso)

**Interfaces:**
- Consumes: Task 2; `linhasDoPadrao` (`utils/blueprintPadroes`).
- Produces: `pinturaEmPlanta(peca: { tipoId: TipoDeComponente; materiais?: … } | { escada: true; materiais?: … }, porCodigo?): { fundo: string; opacidade: number; hachura: HachuraDoMaterial | null } | null` — `null` = desenha como hoje.

- [ ] **Step 1: Testes que falham:**
  - BANCADA com `{ CORPO: 'MAD', TAMPO: 'GR' }` → fundo = cor de `GR`; VASO com `{ ASSENTO: 'PP' }` só → `null` (a parte em planta é o CORPO).
  - escada com `{ DEGRAU: 'GR' }` → fundo de `GR`; sem materiais → `null`.
  - canvas: componente com material pinta o polígono com a cor do material (o `fillStyle` gravado pelo mock do contexto inclui a cor) e os traços continuam por cima.
- [ ] **Step 2:** FAIL. **Step 3:** implementar; a hachura recortada ao polígono da peça (`ctx.clip`), embaixo dos traços.
- [ ] **Step 4:** PASS; snapshots da planta sem material inalterados (Review Focus 1).
- [ ] **Step 5:** commit `feat(planta): planta dos móveis, louças e escadas com a cor e a hachura do material`.

### Task 7: Orçamento da escada por parte

**Files:**
- Modify: `utils/blueprintBudget.ts` (novo gerador ao lado de `gerarLancamentosDasPartesDeEsquadria` ~2236; `GRUPO_DAS_PARTES_DA_ESCADA = 'Escadas — partes'`)
- Modify: `services/blueprintBudgetService.ts` (códigos ~277 e soma das linhas/divergências, como os componentes)
- Modify: o bloco da prévia do orçamento (onde "Esquadrias — partes" é listado)
- Test: `__tests__/blueprintBudgetPartesDaEscada.test.ts` (novo)

**Interfaces:**
- Consumes: `Escada.materiais` (Task 1); `QuantidadeEscada` (`quantities.ts:655`: `degraus`, `larguraM`, `pisoM`, `espelhoM`, `comprimentoInclinadoM`, `areaPlantaM2`); `resolverUnidadeDaMedida`, `comFator`, `memoriaComFator` (este último vem da frente dos pequenos adiados; se ainda não estiver no main, criar igual).
- Produces: `gerarLancamentosDasPartesDaEscada(model: BlueprintModel, quant: Quantitativos, itens: Map<string, SinapiItem>, ctx: ContextoGeracao, eq?: EquivalenciasPorItem): ResultadoGeracao`; `codigosDasPartesDaEscada(model): string[]`.

- [ ] **Step 1: Testes que falham** (escada reta sintética, 16 degraus, largura 1,20):
  - `DEGRAU: 'GR'` com item em m² → 1 linha, `quantity` = `areaPlantaM2` da escada, id `bp:st1:escada-parte:DEGRAU:GR`, grupo `Escadas — partes`.
  - `ESPELHO: 'GR2'` em m² → degraus × 1,20 × espelhoM; em m → degraus × 1,20; em UN → degraus.
  - `DEGRAU` em UN → nº de degraus; em M → degraus × largura.
  - rampa com `ESPELHO` guardado → nenhuma linha de espelho; `DEGRAU` em m² = comprimentoInclinadoM × largura.
  - item em kg → divergência com a parte e o código; código fora do catálogo → "não encontrado".
  - duas escadas com o mesmo código somam numa linha.
  - `codigosDasPartesDaEscada` devolve os códigos (entram na resolução do serviço).
- [ ] **Step 2:** FAIL. **Step 3:** implementar + serviço + bloco da prévia. **Step 4:** `npx vitest run blueprintBudget` PASS.
- [ ] **Step 5:** commit `feat(planta): escada no orçamento por parte (degrau e espelho)`.

### Task 8: Conferência no app

- [ ] Conferência por Playwright num estudo descartável (molde `c:/tmp/pwtest/conferencia-3c.cjs`, o usuário roda com `PW_SENHA`):
  materiais sintéticos ZZ (cor forte) respondidos por `page.route` (sem gravar na biblioteca), um modelo ZZ de VASO com
  Corpo/Assento, BANCADA com Tampo e um ARMARIO com Frente, uma escada com Degrau/Espelho; prints do 3D de cada tipo e
  contagem de pixels da cor; a tabela `parteDaFatia` conferida tipo a tipo (sobretudo bancada e cama) e corrigida se a
  cor cair fora do lugar. Limpeza no `finally`.
