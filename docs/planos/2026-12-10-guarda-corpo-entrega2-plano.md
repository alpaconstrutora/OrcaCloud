# Guarda-corpo por peças — entrega 2 (fachada, corte, PDF e DXF) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o guarda-corpo passa a aparecer na fachada, no corte, no PDF (planta, fachada e corte) e no DXF (planta,
fachada e corte) — com lista, peça por peça pela aparência do material; sem lista, num desenho simples.

**Architecture:** as vistas leem a MESMA conta da entrega 1 (`solidosDoGuardaCorpo`). Um módulo novo projeta cada
sólido no plano da vista (retângulo `u × v` com profundidade) e diz como pintá-lo; `projetarElevacao` e
`projetarCorte` levam o resultado num campo opcional `guardaCorpos`, e a tela, o PDF e o DXF só desenham o que vem
ali. Sem guarda-corpo, as projeções e as saídas não mudam (o campo nem aparece).

**Tech Stack:** TypeScript, canvas 2D, `Desenhista` do PDF, DXF R12, Vitest.

**Spec:** `docs/planos/2026-12-10-guarda-corpo-pecas.md` (aprovado em 10/12/2026), seção "Entrega 2 — fachada, corte
e exportação". A entrega 1 está no ar (#1014, kernel 0.119.0).

## Pedido original

*"Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor de …
família e materiais"* → na 3a, *"partes do guarda-corpo"*; em 10/12/2026 o usuário decidiu as vistas — *fachada, corte
e 3D, "também planta"* —, as peças e o caminho A em duas entregas. A entrega 1 (peças, planta, 3D, orçamento, cadastro)
saiu no #1014; em 10/12/2026: *"inicie escrever o plano da entrega"* (a 2).

## Global Constraints

- **Sem mudança de kernel** (nem versão, nem hash, nem golden): só leitura de `GuardaCorpo.pecas`.
- Os sólidos vêm de `solidosDoGuardaCorpo(g, paredesDoNivel)` com `paredesDoNivel = model.walls.filter(w => w.levelId === g.levelId)`
  — a mesma chamada do 3D e do orçamento. Desenha por peças só quando `desenhaPorPecas(g)`; senão, o desenho simples.
- **Desenho simples** (sem lista, ou nenhuma peça com tamanho): uma caixa por trecho dos pontos desenhados, largura
  `g.espessuraMm ?? 50` (a do 3D de hoje), do piso à altura do guarda-corpo.
- Fachada: com lista, cada sólido é um retângulo pintado como a esquadria (cor declarada do material + hachura +
  contorno; peça sem material = só contorno); sem lista, **um retângulo só** (envelope das caixas simples), sem
  preenchimento. Na frente das paredes quando está à frente delas (algoritmo do pintor, por sólido).
- Corte: sólido atravessado = seção cheia na cor do material (sem material: a cor padrão da entrega 1 por vedação,
  `aparenciaDaPeca(...).cor`), por cima de tudo, como a face cortada da parede; atrás do plano = só contorno; à frente
  do plano = não aparece.
- 2D sem transparência: o papel não compõe alfa — preenchimento opaco, como a esquadria na fachada.
- DXF: só contorno, três camadas novas `PLANTA-GUARDA-CORPO`, `ELEVACAO-GUARDA-CORPO`, `CORTE-GUARDA-CORPO` (cor ACI 40).
- `ProjecaoElevacao`/`ProjecaoCorte` ganham `guardaCorpos?:` **só quando há** guarda-corpo no recorte (molde de `massa?`).
- Repositório público: só dados sintéticos. Sem migration. Nunca `supabase db push`.

## Review Focus

1. Altura baixada sem nenhuma peça com tamanho → as quatro saídas usam o desenho simples, nunca somem (teste na Task 1).
2. Guarda-corpo inteiro à frente do plano de corte → não aparece no corte; atrás → só contorno (teste na Task 2).
3. Terraço cujo guarda-corpo passa da silhueta das paredes → entra no enquadramento da fachada e do corte (`bbox`,
   `bboxVisivel`) e não sai cortado (testes nas Tasks 1, 2 e 3).
4. Código de material fora da biblioteca, ou PDF sem biblioteca → fachada só com contorno, corte na cor padrão; nada
   quebra (testes nas Tasks 3 e 4).
5. Trecho visto de topo (perpendicular à fachada) → as peças viram faixas da largura delas; o que tiver menos de
   `DEFAULT_TOLERANCE_MM` (5 mm) em `u` não é desenhado e não gera retângulo degenerado (teste na Task 1).

---

### Task 1: Projeção na fachada

**Files:**
- Create: `utils/blueprintGuardaCorpoNaVista.ts`
- Modify: `utils/blueprintElevation.ts` (`ProjecaoElevacao` ~277; `projetarElevacao` ~409, fim do laço e `bbox` ~690)
- Test: `__tests__/blueprintGuardaCorpoNaVista.test.ts` (novo)

**Interfaces:**
- Consumes: `solidosDoGuardaCorpo`, `desenhaPorPecas`, `SolidoDaPeca` (`utils/blueprintGuardaCorpoPecas.ts`);
  `pontosDesenhadosDoGuardaCorpo`, `ParedeDaLinha` (`utils/blueprintGuardaCorpoNaParede.ts`); `BaseElevacao` (só
  `import type` de `blueprintElevation` — o módulo novo não importa valores de `blueprintElevation` nem de `blueprintCorte`).
- Produces:
  ```ts
  export interface RetanguloDoGuardaCorpo {
    pecaId: string | null;            // null = desenho simples
    arranjo: ArranjoDePeca | null;
    material: string | null;          // código da biblioteca, copiado da peça
    uMin: number; uMax: number; vMin: number; vMax: number;   // v absoluto (com a cota do pavimento), mm inteiros
    profundidade: number;             // round(dot(centro, d))
    cortado: boolean;                 // só o corte põe true
  }
  export interface GuardaCorpoNaVista { guardaCorpoId: ObjectId; levelId: ObjectId; vedacao: MaterialDeGuardaCorpo; simples: boolean; retangulos: RetanguloDoGuardaCorpo[] }
  export function solidosDaVista(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): SolidoDaPeca[];   // peças, ou as caixas simples (pecaId '')
  export function cantosDoSolido(s: SolidoDaPeca): Point[];                                             // 4 cantos em planta
  export function retanguloDoSolido(s: SolidoDaPeca, base: Pick<BaseElevacao, 'u' | 'd'>, elevacaoDoNivelMm: number): Omit<RetanguloDoGuardaCorpo, 'pecaId' | 'arranjo' | 'material' | 'cortado'>;
  export function guardaCorposNaFachada(model: BlueprintModel, levelIds: readonly ObjectId[], base: Pick<BaseElevacao, 'u' | 'd'>): GuardaCorpoNaVista[];
  // ProjecaoElevacao ganha: guardaCorpos?: GuardaCorpoNaVista[]
  ```

Cenário dos testes (sintético): pavimento a 3000 mm; parede de fundo de (0, 4000) a (6000, 4000); guarda-corpo de
(1000, 0) a (4000, 0), altura 1100, `pecas = pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100)`. Sem divisa → base de eixos
fixos: FRENTE olha `d = (0, 1)`, `u = (1, 0)`.

- [ ] **Passo 1:** testes que falham:
  - vidro, fachada FRENTE: 3 retângulos, todos `uMin 1000 / uMax 4000`, `profundidade 0`, `cortado false`; corrimão
    `v 4060→4100`, vidro `v 3100→4060`, perfil de base `v 3000→3100`; a parede do fundo tem `profundidade 4000`;
  - gradil (`'METALICO'`): os montantes (a cada 1500) são 3, em `u` 975→1025, 2475→2525, 3975→4025;
  - sem lista: `simples: true`, **um** retângulo `u 1000→4000`, `v 3000→4100`, `pecaId null`;
  - lista toda sem tamanho (rodapé 0→150 com altura 100) → `simples: true` (Review Focus 1);
  - trecho perpendicular (1000, 0)→(1000, 3000): o corrimão vira `u 975→1025`; uma peça de largura 4 não gera
    retângulo (Review Focus 5);
  - pavimento fora de `levelIds` → nada; projeção de modelo sem guarda-corpo **não tem** a chave `guardaCorpos`;
  - guarda-corpo de (−2000, 0) a (8000, 0) com paredes de 0 a 6000: `bbox.uMin −2000`, `bbox.uMax 8000` (Review Focus 3).
  Run: `npx vitest run __tests__/blueprintGuardaCorpoNaVista.test.ts` → FAIL (módulo não existe).
- [ ] **Passo 2:** implementar. O retângulo é o mín/máx de `u` dos 4 cantos e `v = elevação + zMin..zMax`, arredondados
  ao mm como as paredes; descarta `uMax − uMin < DEFAULT_TOLERANCE_MM`. Simples na fachada = o envelope dos retângulos
  das caixas simples, com a profundidade da média dos pontos desenhados. Em `projetarElevacao`, chamar
  `guardaCorposNaFachada(model, levelIds, base)`, espalhar `...(gs.length ? { guardaCorpos: gs } : {})` e somar os
  retângulos a `usU`/`topos`/`fundos` do `bbox`.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprintGuardaCorpoNaVista.test.ts __tests__/blueprintElevation` → PASS.
- [ ] **Passo 4:** commit `feat(planta): guarda-corpo projetado na fachada`.

### Task 2: Projeção no corte

**Files:**
- Modify: `utils/blueprintCorte.ts` (`ProjecaoCorte` ~215; `projetarCorte` ~449; `bboxDoCorte` ~1031)
- Test: `__tests__/blueprintGuardaCorpoNaVista.test.ts` (append, `describe('no corte')`)

**Interfaces:**
- Consumes: `solidosDaVista`, `cantosDoSolido`, `retanguloDoSolido`, `GuardaCorpoNaVista` (Task 1); `classificarNoCorte`,
  `trechosCortados` (já em `blueprintCorte.ts`).
- Produces: `export function guardaCorposNoCorte(model: BlueprintModel, levelIds: readonly ObjectId[], base: BaseElevacao, origem: Point): GuardaCorpoNaVista[]`
  em `blueprintCorte.ts`; `ProjecaoCorte` ganha `guardaCorpos?: GuardaCorpoNaVista[]`.

Cenário: o da Task 1 com o guarda-corpo **perpendicular**, (1000, 0)→(1000, 3000); `AddCorte` de (−1000, 1500) a
(7000, 1500) (base `u = (1, 0)`, `d = (0, 1)`).

- [ ] **Passo 1:** testes que falham:
  - vidro cortado: corrimão `cortado true`, `u 975→1025`, `v 4060→4100`; vidro `u 995→1005`, `v 3100→4060`;
  - gradil: o montante em y = 1500 sai `cortado true`; o de y = 3000 sai `cortado false` (atrás); o de y = 0 (à frente)
    não aparece;
  - guarda-corpo paralelo em y = 0 (todo à frente do plano) → sem entrada em `guardaCorpos` (Review Focus 2);
  - sem lista atravessado: retângulo `cortado true` de largura 50 (`u 975→1025`), `v 3000→4100`;
  - o `bbox` do corte inclui os retângulos (guarda-corpo que passa da parede, Review Focus 3).
  Run: `npx vitest run __tests__/blueprintGuardaCorpoNaVista.test.ts` → FAIL.
- [ ] **Passo 2:** implementar. Por sólido de `solidosDaVista`: `classificarNoCorte(cantos, base, origem)`; FRENTE
  descarta; ATRAS = `retanguloDoSolido`, `cortado false`; CORTADO = um retângulo por `trechosCortados(cantos, …)`,
  `cortado true`. No corte o simples fica **por trecho** (cada caixa se classifica sozinha). `projetarCorte` põe o
  resultado em `guardaCorpos` (só quando não vazio), no lugar do que veio de `projetarElevacao`.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprintGuardaCorpoNaVista.test.ts __tests__/blueprintCorte` → PASS.
- [ ] **Passo 4:** commit `feat(planta): guarda-corpo no corte — seção e vista`.

### Task 3: Pintura e tela (fachada e corte)

**Files:**
- Modify: `utils/blueprintAparenciaDaParte.ts` (tipo genérico de pintura), `utils/blueprintPinturaNaTela.ts` (aceitar o genérico)
- Modify: `utils/blueprintGuardaCorpoNaVista.ts` (pinturas)
- Modify: `utils/blueprintGuardaCorpoPecas.ts` (`aparenciaDaPeca` aceita `Pick<PecaDoGuardaCorpo, 'arranjo' | 'material'>`)
- Modify: `components/blueprint/ElevationCanvas.tsx` (memo das pinturas ~250; fila do pintor ~597–733; cortados ~745; `bboxVisivel` ~156)
- Test: `__tests__/blueprintGuardaCorpoNaVista.test.ts` (append), `__tests__/blueprintPinturaNaTela.test.ts` (append)

**Interfaces:**
- Consumes: `GuardaCorpoNaVista` (Tasks 1–2); `aparenciaDaPeca`; `linhasDoPadrao`.
- Produces:
  ```ts
  // blueprintAparenciaDaParte.ts
  export interface PinturaNaVista { uMin: number; uMax: number; vMin: number; vMax: number; preenchimento: string | null; linhas: Segmento[]; contorno: boolean }
  // PinturaDaParte passa a ser ParteNaVista & PinturaNaVista (sem mudar campos)
  // blueprintPinturaNaTela.ts: pintarPartesNaTela(ctx, pinturas: readonly PinturaNaVista[], retangulo, paraTela)
  // blueprintGuardaCorpoNaVista.ts
  export interface PinturaDoGuardaCorpo extends PinturaNaVista { profundidade: number; cortado: boolean }
  export function pinturasDoGuardaCorpo(g: GuardaCorpoNaVista, porCodigo: ReadonlyMap<string, Material> | undefined, modo: 'FACHADA' | 'CORTE'): PinturaDoGuardaCorpo[];
  ```
- Regras de `pinturasDoGuardaCorpo` (na ordem de `retangulos`; `contorno` sempre true):
  - simples: sem preenchimento nem hachura; simples `cortado` → preenchimento = `aparenciaDaPeca({ arranjo: 'PAINEL' }, vedacao).cor`;
  - FACHADA, peça: preenchimento = `corDoMaterial` (null sem material), hachura do material recortada no retângulo;
  - CORTE, peça `cortado`: preenchimento = `aparenciaDaPeca(...).cor` (material ou padrão), hachura do material;
  - CORTE, peça atrás: só contorno.

- [ ] **Passo 1:** testes que falham:
  - FACHADA com biblioteca (`V-1` cor `#00ff00`, hachura qualquer) no vidro: o vidro sai `#00ff00` com `linhas` não
    vazias; corrimão sem material sai `preenchimento null`, `contorno true`;
  - código `X-9` fora da biblioteca, ou `porCodigo` ausente → FACHADA `null`; CORTE cortado → padrão (`#bae6fd` no
    painel de vidro, `#334155` no corrimão) (Review Focus 4);
  - CORTE atrás: `preenchimento null`, `linhas []`;
  - simples cortado da vedação madeira → `#a16207`;
  - `bboxVisivel(projecao, false)` (exportada de `ElevationCanvas`) da fachada com o guarda-corpo de −2000 a 8000 vai
    de −2000 a 8000 (Review Focus 3);
  - `pintarPartesNaTela` aceita um `PinturaNaVista` sem `parte` e continua devolvendo traço e preenchimento (o teste
    existente, com o objeto sem `parte`).
  Run: `npx vitest run __tests__/blueprintGuardaCorpoNaVista.test.ts __tests__/blueprintPinturaNaTela.test.ts` → FAIL.
- [ ] **Passo 2:** implementar as pinturas e ligar no `ElevationCanvas`: memo `pinturasDosGuardaCorpos` por
  `[projecao, materiaisPorCodigo]` (`modo = ehCorte(projecao) ? 'CORTE' : 'FACHADA'`); cada pintura **não** cortada
  entra na fila do pintor com a própria `profundidade` (`pintar` = `pintarPartesNaTela(ctx, [p], retangulo, paraTela)`);
  as cortadas são pintadas logo depois do laço de `projecao.cortados`, por cima de tudo. `bboxVisivel` soma os
  retângulos dos guarda-corpos (fachada sem estrutura) — Review Focus 3. A ligação do canvas não tem teste de render
  (o mesmo do #1013): é conferida no app no fechamento.
- [ ] **Passo 3:** os testes passam, e `npx vitest run __tests__/components/ElevationCanvas __tests__/blueprintAparenciaDaParte` → PASS.
- [ ] **Passo 4:** commit `feat(planta): guarda-corpo pintado na fachada e no corte da tela`.

### Task 4: PDF — planta, fachada e corte

**Files:**
- Modify: `utils/blueprintGuardaCorpoPecas.ts` (traço simples da planta)
- Modify: `utils/blueprintExport.ts` (`desenharPlanta` ~545, logo depois de `desenharAberturas` ~701; `pintarPartesDaEsquadria` ~1472 aceita `PinturaNaVista`; `desenharElevacao` ~1508)
- Test: `__tests__/blueprintGuardaCorpoSaidas.test.ts` (novo)

**Interfaces:**
- Consumes: `pegadasDoGuardaCorpo`, `desenhaPorPecas` (entrega 1); `pinturasDoGuardaCorpo` (Task 3); `opcoes.materiaisPorCodigo`.
- Produces:
  ```ts
  // blueprintGuardaCorpoPecas.ts — sem lista: GUARDA_CORPO = a faixa fechada de largura `espessuraMm ?? 50`
  // (a `faixaDaPolilinha` da entrega 1, com meia-esquadria); CORRIMAO = a polilinha aberta.
  export function tracosSimplesDoGuardaCorpo(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): { pontos: Point[]; fechado: boolean }[];
  // blueprintExport.ts
  export function desenharGuardaCorpos(d: Desenhista, model: BlueprintModel, px: (x: number) => number, py: (y: number) => number, porCodigo?: ReadonlyMap<string, Material>): void;
  ```
- Planta no papel: com lista, cada pegada = `d.poligono` na cor do material (só se houver), hachura (0,06 mm,
  `COR_HACHURA_DE_MATERIAL`) e contorno em linhas `ESPESSURA_FINA_MM` / `COR_TRACO`; sem lista, os traços simples em
  linhas `ESPESSURA_FINA_MM`. Fachada e corte: as pinturas não cortadas entram em `itens` com a profundidade delas; as
  cortadas, depois do laço de `projecao.cortados`.

- [ ] **Passo 1:** testes que falham, com `DesenhistaDeProva` e o cenário da Task 1 (vidro, `V-1` verde no vidro):
  - planta com biblioteca: há um `poligono` com cor `#00ff00`; sem biblioteca: nenhum `poligono` dessa cor e o desenho
    não quebra (Review Focus 4);
  - planta sem lista: `tracosSimplesDoGuardaCorpo` de um trecho de 3000 com espessura ausente = 1 traço fechado de 4
    pontos com 50 mm de largura; corrimão (`tipo 'CORRIMAO'`) = 1 traço aberto com os pontos desenhados;
  - fachada com biblioteca: um preenchimento `#00ff00` **depois** do preenchimento da parede do fundo (a ordem das
    chamadas — guarda-corpo à frente);
  - corte do cenário da Task 2 sem biblioteca: os preenchimentos do guarda-corpo cortado (`#bae6fd`, `#334155`) vêm
    depois do preenchimento da parede do fundo (atrás do plano) — o cortado por cima de tudo.
  Run: `npx vitest run __tests__/blueprintGuardaCorpoSaidas.test.ts` → FAIL.
- [ ] **Passo 2:** implementar.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprintGuardaCorpoSaidas.test.ts __tests__/blueprintCortePerfilDaEsquadria.test.ts __tests__/blueprintCortePrancha.test.ts __tests__/blueprintAnotacoes.test.ts` → PASS.
- [ ] **Passo 4:** commit `feat(planta): guarda-corpo no PDF — planta, fachada e corte`.

### Task 5: DXF — planta, fachada e corte

**Files:**
- Modify: `utils/blueprintDxf.ts` (`CAMADAS` ~81, `COR_CAMADA` ~228, `gerarDxf` ~1021 junto de `entidadesDeMuro`, `entidadesDeElevacao` ~757)
- Test: `__tests__/blueprintGuardaCorpoSaidas.test.ts` (append, `describe('DXF')`)

**Interfaces:**
- Consumes: `pegadasDoGuardaCorpo`, `desenhaPorPecas`, `tracosSimplesDoGuardaCorpo` (Task 4); `guardaCorpos` das projeções (Tasks 1–2).
- Produces: `CAMADAS.GUARDA_CORPO = 'PLANTA-GUARDA-CORPO'`, `CAMADAS.ELEV_GUARDA_CORPO = 'ELEVACAO-GUARDA-CORPO'`,
  `CAMADAS.CORTE_GUARDA_CORPO = 'CORTE-GUARDA-CORPO'`, todas com cor 40; `function entidadesDeGuardaCorpo(model: BlueprintModel): string`.
- Planta: com lista, cada pegada = polilinha fechada (sem biblioteca: o DXF não leva cor nem hachura); sem lista, os
  traços simples (fechado → `polilinha`, aberto → `polilinhaAberta`). Elevação/corte: cada retângulo = polilinha
  fechada, em `CORTE-GUARDA-CORPO` quando `cortado`, senão em `ELEVACAO-GUARDA-CORPO`; os cortados escritos depois
  dos `cortados` das paredes.

- [ ] **Passo 1:** testes que falham (contar `\n8\n<CAMADA>\n` como o teste do perfil da esquadria):
  - planta do vidro: `PLANTA-GUARDA-CORPO` aparece, e um guarda-corpo de 3 peças escreve 3× o que um guarda-corpo
    simples de mesma polilinha escreve (cada faixa é um polígono de 4 vértices);
  - fachada do vidro: `ELEVACAO-GUARDA-CORPO` com 3 retângulos; nenhum `CORTE-GUARDA-CORPO`;
  - corte do gradil da Task 2: `CORTE-GUARDA-CORPO` presente; nenhum `HATCH` nem `SOLID` a mais que o mesmo DXF sem
    guarda-corpo;
  - a tabela `LAYER` declara as três camadas novas.
  Run: `npx vitest run __tests__/blueprintGuardaCorpoSaidas.test.ts` → FAIL.
- [ ] **Passo 2:** implementar.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprintGuardaCorpoSaidas.test.ts __tests__/blueprintMuro.test.ts __tests__/blueprintEscadaVistas.test.ts __tests__/blueprintCortePerfilDaEsquadria.test.ts` → PASS.
- [ ] **Passo 4:** commit `feat(planta): guarda-corpo no DXF — planta, fachada e corte`.

### Fechamento

- [ ] Typecheck `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck` → limpo; suíte completa (falhas só nas
  instáveis conhecidas, rodadas isoladas); restaurar snapshots só de EOL.
- [ ] Revisão final do ramo (revisor novo, opus), passe único de correções, cada uma RED→GREEN.
- [ ] Conferência no app (planta descartável arquivada no fim, materiais só no navegador): varanda com guarda-corpo de
  vidro (material verde no vidro) e um de gradil; ver a fachada, um corte atravessando o gradil, e baixar PDF e DXF.
- [ ] PR em rascunho, CI todo verde, merge com a guarda, `conferir-producao.sh`, fechar a frente.
