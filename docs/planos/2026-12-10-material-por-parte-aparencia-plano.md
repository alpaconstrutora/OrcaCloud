# Aparência por material da esquadria (fachada, corte, 3D) — Plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o material da biblioteca (cor, hachura, opacidade) decide a aparência de cada parte da esquadria na fachada, no corte (com o perfil cortado) e no 3D.

**Architecture:** a peça continua guardando só o código do material por parte (`esquadria.materiais`, passo anterior). Uma
função pura (`utils/blueprintAparenciaDaParte.ts`) resolve código → aparência e produz o que pintar; tela, PDF, DXF e 3D só
executam. A geometria das partes sai de `retangulosDasPartes` (a mesma do 3D e do orçamento). Sem kernel, sem migration.

**Tech Stack:** TypeScript, React, Canvas 2D, three/r3f, Vitest + Testing Library.

**Spec:** `docs/planos/2026-12-10-material-por-parte-aparencia.md`

## Pedido original

*"Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor de …
família e materiais"* — frente 3a, ordem *"comece pelo orçamento (o código do material de cada parte) depois hachura e
3d"*. Em 10/12/2026: *"iniciar as próximas etapas"*; decisões: 2D = **(b) fachada e corte**; aparência = **caminho 1**
(material da biblioteca, lido na hora de desenhar); PDF de revisão = **(a) aceitar** a biblioteca do momento.

## Global Constraints

- Repositório PÚBLICO: testes só com dados sintéticos.
- Sem migration (hachura e opacidade em `blueprint_materials.propriedades`), sem bump de kernel, nenhum golden/marco do kernel muda.
- Parte sem código, código fora da biblioteca, ou material sem cor E sem hachura → fachada e 3D exatamente como hoje.
- Cor e hachura valem cada uma sozinha (só hachura = hachura sobre o branco do vão).
- Biblioteca da aparência = a da ORG DONA DO ESTUDO (`study.organization_id`), incluindo inativos.
- DXF: só contornos (nunca preenchimento/hachura).
- UI: rótulos sem caixa alta, campo `h-9`, `bg-white border-gray-300`; `bash scripts/check-ui-standard.sh components/blueprint/TelaMateriais.tsx` limpo.
- Português em tudo que o usuário lê. Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Editar arquivos CRLF sem gravar `\r\r\n` (usar o `editar.py` do scratchpad ou o Edit).

## Review Focus

1. Esquadria num pavimento ELEVADO (nível a +3000): partes da fachada e perfil do corte somam a cota do nível — teste nas Tasks 3 e 4.
2. `hingeAtStart: false`: partes da fachada espelham como as folhas (`folhasNaFachada`) — teste na Task 3.
3. Corte com o plano passando no MONTANTE entre duas folhas: aparece o montante (CAIXILHO), não vidro — teste na Task 4.
4. Hachura densa (escala 10 %) num vidro grande: `linhasDoPadrao` respeita `LIMITE_DE_SEGMENTOS` — teste na Task 2.
5. Material INATIVO continua pintando (o mapa inclui inativos; `aparenciaDaParte` não filtra por `active`) — teste na Task 2.

---

### Task 1: Aparência no material da biblioteca

**Files:**
- Modify: `utils/blueprintMateriais.ts` (`validarMaterial` ~79; leitores novos)
- Modify: `components/blueprint/TelaMateriais.tsx` (formulário ~150–180)
- Test: `__tests__/blueprintMateriais.test.ts` (acrescentar), `__tests__/components/TelaMateriaisAparencia.test.tsx` (novo — `ls` antes)

**Interfaces:**
- Produces: `hachuraDoMaterial(m: Pick<Material,'propriedades'>): HachuraDaCamada | null`;
  `opacidadeDoMaterial(m: Pick<Material,'propriedades'>): number | null` (0–1, de `propriedades.opacidadePct` 10–100);
  chaves `propriedades.hachura` e `propriedades.opacidadePct`; `validarMaterial` aceita `propriedades?`.

- [ ] **Step 1: testes que falham** (`blueprintMateriais.test.ts`):
  - `hachuraDoMaterial({propriedades:{hachura:{padrao:'DIAGONAL',escalaPct:100,rotacaoGraus:0}}})` → o objeto; `{}` → `null`; hachura com padrão `'XYZ'` → `null` (tolerante na leitura).
  - `opacidadeDoMaterial({propriedades:{opacidadePct:30}})` → `0.3`; ausente → `null`.
  - `validarMaterial({...válido, propriedades:{hachura:{padrao:'XYZ',escalaPct:100,rotacaoGraus:0}}})` contém `'hachura inválida'`; `opacidadePct: 5` e `opacidadePct: 50.5` contêm `'opacidade tem de ser inteira entre 10 e 100 %'`; válidos → `[]`.
- [ ] **Step 2:** `npx vitest run __tests__/blueprintMateriais.test.ts` → FAIL (funções inexistentes).
- [ ] **Step 3:** implementar em `utils/blueprintMateriais.ts`; a validação de hachura usa `assertHachuraDaCamada` (captura o `KernelError`).
- [ ] **Step 4:** teste de componente `TelaMateriaisAparencia.test.tsx` (falha antes): abrir edição de um material com `propriedades: { outra: 1 }`; escolher "Diagonal" em `aria-label="Hachura do material"`; aparecem `"Escala da hachura (%)"` (valor 100) e `"Giro da hachura (°)"` (valor 0); digitar 30 em `"Opacidade no 3D (%)"`; salvar → `onAtualizar` recebe `propriedades` = `{ outra: 1, hachura: {padrao:'DIAGONAL',escalaPct:100,rotacaoGraus:0}, opacidadePct: 30 }`. Escolher "Nenhuma" e salvar → sem a chave `hachura`, `outra` preservada. Sem padrão escolhido, escala e giro não aparecem.
- [ ] **Step 5:** rodar → FAIL; implementar os campos (rótulos do padrão de `ROTULO_DO_PADRAO_DE_MATERIAL`, opção "Nenhuma"), rodar → PASS; `bash scripts/check-ui-standard.sh components/blueprint/TelaMateriais.tsx` → limpo.
- [ ] **Step 6:** commit `feat(planta): hachura e opacidade no material da biblioteca (3a aparência)`.

### Task 2: A aparência de uma parte (função única)

**Files:**
- Create: `utils/blueprintAparenciaDaParte.ts`
- Modify: `utils/blueprintFolhas.ts` (exportar o tipo `ParteNaVista`)
- Test: `__tests__/blueprintAparenciaDaParte.test.ts` (novo)

**Interfaces:**
- Consumes: Task 1 (`hachuraDoMaterial`, `opacidadeDoMaterial`); `linhasDoPadrao`, `LIMITE_DE_SEGMENTOS` (`utils/blueprintPadroes.ts`); `indicePorCodigo`/`Material` (`utils/blueprintMateriais.ts`); `MateriaisDaEsquadria`, `ParteDaEsquadria` (kernel).
- Produces:
  - `export interface ParteNaVista { parte: ParteDaEsquadria; uMin: number; uMax: number; vMin: number; vMax: number }` (em `blueprintFolhas.ts`).
  - `aparenciaDaParte(parte, codigo: string | undefined, porCodigo: ReadonlyMap<string, Material> | undefined): { cor: string | null; hachura: HachuraDaCamada | null; opacidade: number | null; doMaterial: boolean }`.
  - `export interface PinturaDaParte extends ParteNaVista { preenchimento: string | null; linhas: Segmento[]; contorno: boolean }` — `linhas` em `(u,v)` como `{x:u, y:v}`.
  - `pinturasDasPartes(partes: readonly ParteNaVista[], codigos: MateriaisDaEsquadria | undefined, porCodigo: ReadonlyMap<string, Material> | undefined, modo: 'FACHADA' | 'CORTE'): PinturaDaParte[]`.
  - `NEUTRO_DE_CORTE: Record<ParteDaEsquadria, string>` = `{ CAIXILHO: '#475569', TRAVESSA: '#334155', FOLHA: '#94a3b8', VIDRO: '#bae6fd' }`.
  - `corDaPeca3d(parte, ap: ReturnType<typeof aparenciaDaParte>): { cor: string; opacidade: number }` — padrões de hoje: VIDRO `#bae6fd`/0,4; FOLHA `#a16207`/1; TRAVESSA `#0f172a`/1; CAIXILHO `#475569`/1.

- [ ] **Step 1: testes que falham:**
  - `aparenciaDaParte`: achou (cor, hachura, opacidade do material); código desconhecido / `undefined` / mapa `undefined` → `doMaterial:false` e tudo `null`; material com `active:false` → aplica (Review Focus 5).
  - `pinturasDasPartes` FACHADA: parte sem material → ausente do resultado; só cor → `preenchimento` = cor, `linhas: []`, `contorno: true`; só hachura → `preenchimento: null`, `linhas.length > 0`, toda linha dentro do retângulo (tolerância 1e-6); ordem de saída VIDRO, FOLHA, TRAVESSA, CAIXILHO independente da ordem de entrada.
  - `pinturasDasPartes` CORTE: parte sem material → `preenchimento` = `NEUTRO_DE_CORTE[parte]`, presente.
  - Hachura `escalaPct: 10` num VIDRO de 4000×3000 → `linhas.length <= LIMITE_DE_SEGMENTOS` (Review Focus 4).
  - `corDaPeca3d`: sem material = os padrões acima; material com cor `#ffffff` e opacidade 0,3 num CAIXILHO → `{cor:'#ffffff', opacidade:0.3}`; VIDRO com cor e sem opacidade → opacidade 0,4.
- [ ] **Step 2:** `npx vitest run __tests__/blueprintAparenciaDaParte.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** implementar; hachura com `linhasDoPadrao(h, anelDoRetangulo, [], 0)`.
- [ ] **Step 4:** rodar → PASS. **Step 5:** commit `feat(planta): aparência da parte da esquadria pelo material`.

### Task 3: Fachada (projeção, tela, PDF)

**Files:**
- Modify: `utils/blueprintElevation.ts` (`AberturaElevacao` ~119; `folhasNaFachada` ~95; push ~478)
- Modify: `utils/blueprintExport.ts` (`OpcoesExportacao` ~330; `desenharElevacao` vãos ~1591)
- Modify: `components/blueprint/ElevationCanvas.tsx` (Props ~45; vãos ~595)
- Test: `__tests__/blueprintElevation.test.ts`, `__tests__/blueprintElevationExport.test.ts` (acrescentar)

**Interfaces:**
- Consumes: Task 2 (`ParteNaVista`, `pinturasDasPartes`).
- Produces: `AberturaElevacao.partes?: ParteNaVista[]` e `AberturaElevacao.materiais?: MateriaisDaEsquadria` (ausentes sem `configuracao` ou em `passage`; `materiais` ausente sem `esquadria.materiais`); `OpcoesExportacao.materiaisPorCodigo?: ReadonlyMap<string, Material>`; prop `ElevationCanvas.materiaisPorCodigo?: ReadonlyMap<string, Material>`.

- [ ] **Step 1: testes que falham** (`blueprintElevation.test.ts`): janela de 2 folhas de correr com `esquadria.materiais = { VIDRO: 'V-1' }` numa parede de pavimento a +3000:
  - `aberturas[0].partes` tem as partes de `retangulosDasPartes` levadas ao plano: a união em `u` é `[uMin, uMax]` da abertura, `vMin` mínimo = `3000 + sillMm` (Review Focus 1); os VIDRO coincidem em `u` com o trecho de cada `folhas[i]` a menos do perfil/montante.
  - Mesma janela com `hingeAtStart: false`: os `u` das partes são o espelho dentro do vão (Review Focus 2).
  - `aberturas[0].materiais` = `{ VIDRO: 'V-1' }`; abertura sem configuração → sem `partes`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar `partesNaFachada(o, wall, eixo, projU, elevacaoDoNivelMm)` ao lado de `folhasNaFachada`, com a MESMA conversão `origem`/`sentido`; espessura = `wall.thicknessMm`.
- [ ] **Step 4: testes PDF que falham** (`blueprintElevationExport.test.ts`, `DesenhistaDeProva`): com `materiaisPorCodigo` contendo `V-1` cor `#00ff00` → há `retangulo` com preenchimento `#00ff00` dentro do vão, ANTES das linhas do símbolo; sem `materiaisPorCodigo`, e com mapa sem `V-1`, a lista de chamadas é idêntica à de hoje (comparar as duas gravações).
- [ ] **Step 5:** implementar no PDF (dentro do laço dos vãos, após o branco e antes do símbolo: preenchimento → linhas da hachura → contorno fino) e espelhar na tela (`ctx.fillRect`/linhas/`strokeRect`), lendo de `pinturasDasPartes(a.partes ?? [], a.materiais, mapa, 'FACHADA')`. Rodar → PASS.
- [ ] **Step 6:** commit `feat(planta): fachada pinta as partes da esquadria pelo material`.

### Task 4: Corte (perfil cortado — projeção, tela, PDF, DXF)

**Files:**
- Modify: `utils/blueprintFolhas.ts` (nova função pura) · `utils/blueprintCorte.ts` (`ItemCortado.vaos` ~187; montagem dos vãos ~480)
- Modify: `utils/blueprintExport.ts` (vãos do corte ~1752) · `components/blueprint/ElevationCanvas.tsx` (~751) · `utils/blueprintDxf.ts` (`entidadesDeElevacao`, ~861)
- Test: `__tests__/blueprintCorte.test.ts` (ou `__tests__/blueprintCortePerfilDaEsquadria.test.ts` novo), `__tests__/blueprintElevationExport.test.ts`, teste de DXF existente do corte

**Interfaces:**
- Consumes: Task 2 (`ParteNaVista`, `pinturasDasPartes`, modo `'CORTE'`); Task 3 (`OpcoesExportacao.materiaisPorCodigo`, prop do canvas).
- Produces: `perfilDaEsquadriaNoCorte(o: AberturaComFolhas, parede: ParedeDaAbertura & { thicknessMm: number }, sNoEixo: number, trecho: { uMin: number; uMax: number }, dCorte: Point, elevacaoDoNivelMm: number): ParteNaVista[]`; `ItemCortado.vaos[i]` ganha `openingId: ObjectId`, `perfil?: ParteNaVista[]`, `materiais?: MateriaisDaEsquadria`.

Algoritmo (o que a assinatura não fixa):
- `uLocal = hingeAtStart ? sNoEixo − offsetMm : offsetMm + widthMm − sNoEixo`; partes de `retangulosDasPartes(o, thicknessMm)` com `u0 ≤ uLocal ≤ u1`.
- Lado: `n` = a MESMA normal que `referencial` usa para `atravessaMm`; `sinal = sign(n · dCorte)`; `k = (trecho.uMax − trecho.uMin) / thicknessMm` (corte oblíquo estica — decisão do spec).
- Centro do trecho `c = (uMin+uMax)/2`; parte → `u = c + sinal·k·atravessaMm ± k·espessuraMm/2`, `v = elevacaoDoNivelMm + v0…v1`.

- [ ] **Step 1: testes que falham:**
  - Janela 2 folhas de correr, corte perpendicular no meio da folha 1: perfil = marco de verga + marco de peitoril (CAIXILHO) + 1 VIDRO; o VIDRO tem largura `MEDIDAS_DO_CAIXILHO.vidroMm` e o `u` do centro igual à projeção em `dCorte` do centro da peça de `pecas3dDasFolhas` correspondente (amarra o sinal ao 3D).
  - Corte passando no montante entre as folhas → contém CAIXILHO de altura das folhas e nenhum VIDRO (Review Focus 3).
  - Porta de abrir cega → FOLHA; abertura sem configuração → `[]`; pavimento a +3000 → `vMin` do peitoril = `3000 + sillMm` (Review Focus 1).
  - `projetarCorte` de uma casa com o corte pela janela: `cortados[i].vaos[0]` tem `openingId`, `perfil` não vazio e `materiais` da peça.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar; ligar em `projetarCorte` (passa `base.d`, o nível e `sNoEixo`). Rodar → PASS.
- [ ] **Step 4: testes de saída que falham:** PDF (`DesenhistaDeProva`) — corte pela janela SEM biblioteca desenha retângulos com `NEUTRO_DE_CORTE` depois do branco do vão; com `V-1` cor `#00ff00` o VIDRO sai `#00ff00`. DXF — o texto do corte contém, na camada `CORTE_ABERTURAS`, uma polilinha por parte do perfil além do contorno do vão, e nenhuma entidade HATCH/SOLID nova.
- [ ] **Step 5:** implementar PDF, tela e DXF; rodar → PASS. Rodar `npx vitest run __tests__/blueprintCorte` (todos os arquivos de corte) → PASS.
- [ ] **Step 6:** commit `feat(planta): corte desenha o perfil cortado da esquadria`.

### Task 5: 3D e prévia do editor de modelo

**Files:**
- Modify: `components/blueprint/Blueprint3DViewer.tsx` (Props ~114; `pecasDeEsquadria` ~2130; mesh ~2248)
- Modify: `components/blueprint/Blueprint3DTab.tsx` (Props ~21, repasse)
- Modify: `utils/blueprintPreviaDaEsquadria.ts` (`EsquadriaDaPrevia` += `'materiais'`; `desenhoDaEsquadria` copia para `esquadria.materiais`; `elevacaoDaEsquadria` devolve `partes: ParteNaVista[]`)
- Modify: `components/blueprint/PreviaDaEsquadria.tsx` (prop `materiais?: readonly Material[]`; SVG pinta `pinturasDasPartes(..., 'FACHADA')`; 3D recebe o mapa) · `components/blueprint/EditorDeModeloDeEsquadria.tsx` (~326, repassa `materiais`)
- Test: `__tests__/components/PreviaDaEsquadria.test.tsx` (acrescentar), `__tests__/blueprintPreviaDaEsquadria*.test.ts` se existir (senão no do componente)

**Interfaces:**
- Consumes: Task 2 (`aparenciaDaParte`, `corDaPeca3d`, `pinturasDasPartes`), `indicePorCodigo`.
- Produces: prop `materiaisPorCodigo?: ReadonlyMap<string, Material>` em `Blueprint3DViewer` e `Blueprint3DTab`.

- [ ] **Step 1: testes que falham:** `PreviaDaEsquadria` com `materiais=[{codigo:'V-1', cor:'#00ff00', …}]` e `esquadria.materiais={VIDRO:'V-1'}` → o SVG `Elevação de <nome>` contém `rect` com `fill="#00ff00"`; sem `materiais` → nenhum `rect` além do vão (`fill="#ffffff"`). `desenhoDaEsquadria` com `materiais` → a abertura do modelo tem `esquadria.materiais` iguais.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar prévia; no viewer, cada item de `pecasDeEsquadria` leva `cor`/`opacidade` de `corDaPeca3d(p.material, aparenciaDaParte(p.material, o.esquadria?.materiais?.[p.material], materiaisPorCodigo))`; o mesh usa `transparent={opacidade < 1}`, `depthWrite={opacidade >= 1}`; seleção continua azul. Rodar → PASS.
- [ ] **Step 4:** commit `feat(planta): 3D e prévia do modelo com a aparência do material`.

### Task 6: Ligar a biblioteca da org do estudo no editor

**Files:**
- Modify: `components/blueprint/BlueprintEditor.tsx` (~3033 hook; `<Blueprint3DTab` ~13545; `<ElevationCanvas` ~18555; onde monta `OpcoesExportacao` para `exportar*`; `onCriar`/`onAtualizar`/desativar da TelaMateriais ~13894)

**Interfaces:**
- Consumes: Tasks 3–5 (props `materiaisPorCodigo`, `OpcoesExportacao.materiaisPorCodigo`).

- [ ] **Step 1:** `const bibliotecaDaAparencia = useBlueprintMateriais(study.organization_id, true);` passar `bibliotecaDaAparencia.porCodigo` ao `Blueprint3DTab`, ao `ElevationCanvas` e às `OpcoesExportacao` (PDF/PNG); após criar/atualizar/desativar material na TelaMateriais, `bibliotecaDaAparencia.recarregar()`.
- [ ] **Step 2:** `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck` → 0 erros. (Ligação sem teste unitário próprio: o `BlueprintEditor.test` é pesado; a prova é o typecheck + a conferência no app do fim.)
- [ ] **Step 3:** commit `feat(planta): editor passa a biblioteca da org do estudo para a aparência`.

### Fechamento

- [ ] Suíte: `npx vitest run` → só as instáveis conhecidas (PainelVersoes, TelaWebhooks, BlueprintEditor, blueprintSobreposicaoUI, AreasComunsSecao, sindicoPortalDocumentosEdital) podem falhar, e cada uma passa isolada. Restaurar os 2 snapshots só-EOL se aparecerem.
- [ ] Revisão final do ramo (revisor novo), correções com teste RED→GREEN.
- [ ] No app (Chrome): material "Alumínio branco" com cor, "Vidro" com hachura diagonal e opacidade 30 %, modelo de janela com os dois; fachada, corte pela janela, 3D; mudar a cor do alumínio na Materiais e ver os três mudarem.
- [ ] PR, CI todo verde, merge com a guarda, `conferir-producao.sh`, fechar a frente.
