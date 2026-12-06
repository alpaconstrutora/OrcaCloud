# Tela de Ambientes (tela inteira) + duplo clique no cômodo — plano

## Pedido original

Sessão `474ee34d`, Planta Inteligente (horário de Brasília):

- 05/12/2026 21:12 — *"Antes disse. Analise o painel ambiente. Tem mais de 100 ambientes em uma painel lateral estreito.
  Ficou muito confuso e de dificil navegação. UX ruim
  Analise"*
- 05/12/2026 21:15 — *"tela inteira"* (escolhida entre "tela inteira" e "lista compacta no painel")
- 06/12/2026 04:19 — *"Qual a sua sugestão ?"* (sobre tirar os cartões do painel lateral)
- 06/12/2026 04:25 — *"De acordo, mas inclua o duplo clique para abrir a tela de ambientes com ele selecionado"*

## O que foi combinado (design aprovado no chat)

1. **Painel lateral › Ambientes** fica só com: a linha de resumo (N ambientes · m² úteis · m² construídos),
   os avisos de pontas soltas / guarda-corpo (inalterados) e o botão **"Abrir tela Ambientes"**. Os
   cartões (nome, uso, unidade, área, acabamentos, grafo, disciplinas) **saem** — "uma operação, um
   lugar" (guia §18.1).
2. **Tela Ambientes** (tela inteira, como Unidades): tabela padrão (`StandardTable`) do pavimento ativo
   com busca, **Agrupar** (Unidade / Uso), filtro rápido (Todos / Sem unidade / Sem uso / Pequenos
   < 1 m²), nome / uso / unidade editáveis na linha, **seleção em lote** com barra azul fixa (§10) →
   "Editar em lote" (Sheet: unidade, inclusive nova, e uso). À direita, a **MiniPlanta** do pavimento
   com os selecionados realçados; clicar num cômodo nela marca/desmarca a linha. Clicar na linha abre
   a **gaveta de detalhes** (acabamentos, liga-se a / fachada / saída, disciplinas).
3. **Duplo clique** num cômodo no desenho (ferramenta Selecionar, sem peça por cima) abre a tela
   Ambientes **com ele selecionado** (caixa marcada, linha à vista, realçado na miniatura).

Abordagens consideradas: (a) lista compacta no painel lateral — recusada pelo usuário ("tela inteira");
(b) tela inteira mantendo os cartões no painel — viola §18.1 (dois lugares editando o mesmo);
(c) **tela inteira, painel só com resumo** — escolhida.

Decisões minhas (o usuário pode corrigir):
- "Nova unidade" continua possível a partir dos ambientes (o cartão já tinha), mas só na gaveta
  "Editar em lote" — campo Número, sem `window.prompt`.
- A ferramenta "Ambiente" (nomear com um clique no desenho) continua: é ferramenta de desenho, não
  formulário. Na barra dela a área passa a ser a útil (hoje mostra a de eixo).
- "Selecionado" = caixa marcada na tabela. Ao abrir pelo duplo clique, a busca e o filtro da tela são
  limpos, para a linha não ficar escondida.
- O seletor de pavimento da tela troca o pavimento ativo do editor (o mesmo estado, `setNivelAtivoId`).

---

# Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tirar a lista de 100+ cartões do painel lateral e dar aos ambientes uma tela inteira com tabela, ação em lote e miniatura, aberta também por duplo clique no cômodo.

**Architecture:** lógica de lote/filtro em util puro testável (`utils/blueprintAmbientesEmLote.ts`); a tela é um componente próprio (`TelaAmbientes.tsx`) que recebe as linhas já derivadas pelo editor e devolve comandos do kernel por `onRunBatch`; o canvas ganha `onAbrirAmbiente`; o editor só liga as pontas.

**Tech Stack:** React + TypeScript, Vitest + Testing Library, `StandardTable`, `FilterPopover`, `Sheet`, kernel da planta (`utils/blueprintKernel`).

**Spec:** a seção "O que foi combinado" acima.

## Global Constraints

- Frente: `/c/D/frentes/tela-ambientes`, branch `feat/tela-ambientes`. Nada no checkout de integração.
- Ler `CLAUDE.md` do projeto e **`docs/ui_ux_guia_unificado.md` inteiro** antes de editar `.tsx` (REGRA #1); `bash scripts/check-ui-standard.sh <arquivo>` em todo `.tsx` tocado, exit 0.
- Português em todo texto de tela; rótulos sem caixa alta; campo de formulário `h-9 bg-white border border-gray-300`; select dentro de `<td>` = `text-sm font-normal` (§7.1).
- Nada abaixo da tabela (§6.14) — a barra de lote é `fixed` (§10), a miniatura fica AO LADO.
- Botão desabilitado diz o motivo (`title`).
- Edição em lote = um `runBatch` (um Ctrl+Z); criar unidade + atribuir = dois passos (como hoje).
- Manter os nomes acessíveis já usados nos testes: `Unidade do ambiente <rótulo>`, `Uso do ambiente <rótulo>`, botão `Renomear <rótulo>`, campo `Nome do ambiente <rótulo>`, testids `acabamentos-do-ambiente-<id>` e `grafo-do-ambiente-<id>`.
- `AREA_PEQUENA_M2 = 1`.
- Typecheck: `npm run typecheck` (ler o exit por grep, não pelo tail).

## Review Focus

1. Duplo clique com a busca persistida da tela filtrando outra coisa → a linha do cômodo tem de aparecer marcada (busca e filtro limpos).
2. Lote com ambientes SEM etiqueta (nome derivado "Ambiente 7") → `SetUnidadeDoAmbiente` exige `nome`; `uso` sem etiqueta usa `NameSpace` — nenhum comando pode falhar por falta de etiqueta.
3. Duplo clique sobre parede, porta, ponto elétrico, móvel ou peça de grupo → comportamento atual (nada de abrir tela).
4. Ambiente de outro pavimento na seleção depois de trocar o pavimento na tela → a seleção é limpa ao trocar de pavimento (ids de outro nível não podem ir para o lote).
5. Erro do kernel no lote (ambiente travado por outro usuário, `KernelError`) → mensagem visível acima da tabela, gaveta continua aberta, nada aplicado pela metade (é um `runBatch`).

---

### Task 1: util de lote e filtro

**Files:**
- Create: `utils/blueprintAmbientesEmLote.ts`
- Test: `__tests__/blueprintAmbientesEmLote.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const AREA_PEQUENA_M2 = 1;
  export interface LinhaDoAmbiente {
    id: string; nome: string; rotulo: string;
    etiquetaId: string | null; unidadeId: string | null;
    uso: UsoDoAmbiente | null; tipoDeAmbiente: TipoDeAmbiente | null;
    areaM2: number; perimetroM: number;
  }
  export type FiltroDosAmbientes = 'TODOS' | 'SEM_UNIDADE' | 'SEM_USO' | 'PEQUENOS';
  export function filtrarAmbientes<L extends LinhaDoAmbiente>(linhas: readonly L[], filtro: FiltroDosAmbientes): L[];
  export function comandosDeUso(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, uso: UsoDoAmbiente | null): Command[];
  export function comandosDeUnidade(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, unidadeId: string | null): Command[];
  ```
  `comandosDeUso`: com `etiquetaId` → `SetSpaceLabelProps{labelId, uso}`; sem → `NameSpace{spaceId, name: rotulo, uso}` (a mesma regra do `seletorDoUso` de hoje). `comandosDeUnidade`: `SetUnidadeDoAmbiente{spaceId, unidadeId, nome: rotulo}`. `SEM_USO` = `uso == null`; `PEQUENOS` = `areaM2 < AREA_PEQUENA_M2`.

- [ ] **Step 1: testes** — modelo real do kernel: um nível, duas salas 4×3 m lado a lado (paredes 150 mm), sem etiqueta; uma unidade `AddUnidade{numero:'101'}`.
  - `comandosDeUnidade(linhas, {A,B}, u101)` aplicado com `applyBatch` → `quadroDeUnidades`/`unidadePorEtiqueta` dá as duas salas na 101 (prova que os ids continuam válidos dentro do mesmo lote).
  - `comandosDeUso(linhas, {A}, 'COZINHA')` sem etiqueta → um `NameSpace` com `name: 'Ambiente 1'`; com etiqueta → `SetSpaceLabelProps`.
  - `filtrarAmbientes`: linhas sintéticas → `SEM_UNIDADE` só `unidadeId null`; `PEQUENOS` pega 0,99 e não 1,00.
- [ ] **Step 2:** `npx vitest run __tests__/blueprintAmbientesEmLote.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5:** commit `Ambientes: util de lote e filtro`.

### Task 2: MiniPlanta clicável com seleção

**Files:**
- Modify: `components/blueprint/MiniPlanta.tsx`
- Test: `__tests__/components/MiniPlantaSelecaoDeAmbiente.test.tsx`

**Interfaces:**
- Produces (props novas, opcionais — telas atuais não mudam):
  `selecionados?: ReadonlySet<string>` (ids de ESPAÇO → preenchimento `#bfdbfe`, contorno `#2563eb`), `onClicarAmbiente?: (spaceId: string) => void` (com ela o polígono ganha `cursor-pointer`, `role="button"`, `aria-label="Ambiente <nome ou 'sem nome'>"`, `aria-pressed`).

- [ ] **Step 1: teste** — modelo de duas salas; `onClicarAmbiente` espião; `fireEvent.click(getByRole('button', {name: 'Ambiente Sala'}))` → chamado com o id da Sala; com `selecionados={new Set([idSala])}` o polígono tem `aria-pressed="true"` e `fill="#bfdbfe"`; sem `onClicarAmbiente` não há `role="button"`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** rodar → PASS; rodar também os testes que já usam MiniPlanta (`npx vitest run __tests__/components -t "Alternativas|Antes"` ou os arquivos de TelaAlternativas/TelaAntesDepois) → PASS.
- [ ] **Step 5:** `check-ui-standard.sh components/blueprint/MiniPlanta.tsx`; commit `MiniPlanta: ambiente clicável e selecionado`.

### Task 3: componente TelaAmbientes

**Files:**
- Create: `components/blueprint/TelaAmbientes.tsx`
- Test: `__tests__/components/TelaAmbientes.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`LinhaDoAmbiente`, `filtrarAmbientes`, `comandosDeUso`, `comandosDeUnidade`, `AREA_PEQUENA_M2`), Task 2 (`MiniPlanta` com `selecionados`/`onClicarAmbiente`, `caixaDosModelos`).
- Produces:
  ```ts
  export interface PropsDaTelaAmbientes {
    model: BlueprintModel;
    levelId: string | null;
    linhas: LinhaDoAmbiente[];                 // as do pavimento ativo (memo `ambientes` do editor)
    unidades: { id: string; rotulo: string }[]; // quadroDeUnidades + rotuloDaUnidade
    pavimentos: { id: string; nome: string }[];
    onTrocarPavimento: (levelId: string) => void;
    onRun: (c: Command) => void;
    onRunBatch: (cs: Command[]) => string[];   // devolve ids criados; pode lançar
    /** Abertura com foco (duplo clique): `seq` muda a cada abertura. */
    foco: { seq: number; ids: string[] } | null;
    detalhes: (linha: LinhaDoAmbiente) => React.ReactNode; // corpo da gaveta, montado pelo editor
    erro: string | null;
  }
  export default function TelaAmbientes(props: PropsDaTelaAmbientes): JSX.Element;
  ```
  Layout: resumo em texto (N ambientes · m² úteis · K pequenos) + seletor de pavimento; à esquerda `StandardTable` (storageKey `blueprint:tela-ambientes`, colunas Nome 220 · Uso 200 · Unidade 200 · Área (m²) 110 direita · Perímetro (m) 120 direita; `agrupamento` com opções Unidade/Uso, `padrao: 'unidade'`, sem valor → "Área comum / sem unidade" / "A classificar"; `filters` = `FilterPopover` "Situação"; busca CONTROLADA por `usePersistedState('blueprint:tela-ambientes:busca')`; `selection`; `onRowClick` abre a gaveta); à direita, `MiniPlanta` (largura fixa ~420 px, `sticky top-4`) com `selecionados`. Célula Nome: texto + botão lápis `Renomear X` → input `Nome do ambiente X` (Enter/blur grava `NameSpace`, Esc cancela). Uso e Unidade: `<select>` na célula (`text-sm font-normal`, nomes acessíveis da Global Constraints; Uso mantém a opção desabilitada "(antigo — escolha o uso)"); mudar a célula da linha = `onRunBatch(comandosDe…(linhas, {id}, v))`. Barra §10 com "N selecionado(s) · X m²", "Editar em lote", "Desmarcar". Gaveta "Editar em lote" (`Sheet`): Unidade (Não alterar · Área comum / sem unidade · unidades · + Nova unidade → campo Número), Uso (Não alterar · A classificar · usos); Aplicar desligado com `title` "Escolha a unidade ou o uso para aplicar" quando os dois estão em "Não alterar"; Nova unidade = `onRunBatch([{AddUnidade}])` e depois `onRunBatch(comandosDeUnidade(…, criados[0]))`; uso no mesmo lote da unidade quando não há nova. Exceção de `onRunBatch` → `role="alert"` acima da tabela, gaveta continua aberta. Gaveta de detalhes (`Sheet`): título = rótulo, corpo = `detalhes(linha)`. `foco` novo (seq diferente) → seleção = `foco.ids`, busca '' e filtro TODOS, e `scrollIntoView` na linha. Trocar de pavimento limpa a seleção.

- [ ] **Step 1: testes** (linhas sintéticas + modelo mínimo para a miniatura; `onRunBatch` espião devolvendo `['u9']`):
  - agrupa por unidade por padrão: cabeçalhos de grupo "101" e "Área comum / sem unidade";
  - filtro Situação › Pequenos mostra só a de 0,5 m²;
  - marcar 2 caixas → barra "2 selecionados"; Editar em lote › Unidade 101 › Aplicar → `onRunBatch` com 2 `SetUnidadeDoAmbiente` (unidadeId da 101);
  - Editar em lote › Nova unidade "305" → 1ª chamada `[{type:'AddUnidade', numero:'305'}]`, 2ª com `unidadeId:'u9'`;
  - Aplicar desligado com os dois em "Não alterar" e `title` com o motivo;
  - `onRunBatch` que lança `Error('travado')` → `role=alert` com "travado", gaveta aberta;
  - `selectOptions(getByLabelText('Uso do ambiente Sala'), 'COZINHA')` → `onRunBatch` com 1 comando;
  - `Renomear Sala` → digitar "Estar{Enter}" → `onRun({type:'NameSpace', spaceId, name:'Estar'})`;
  - `foco={seq:1, ids:[idCozinha]}` com busca persistida "xyz" → linha Cozinha visível e caixa marcada;
  - clicar "Ambiente Sala" na miniatura → caixa da Sala marcada; de novo → desmarcada;
  - clicar na linha → gaveta com o conteúdo de `detalhes`;
  - com 2 marcadas, trocar o pavimento no seletor → `onTrocarPavimento` chamado e a barra de lote some (seleção limpa).
- [ ] **Step 2:** `npx vitest run __tests__/components/TelaAmbientes.test.tsx` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** mesmo comando → PASS. `bash scripts/check-ui-standard.sh components/blueprint/TelaAmbientes.tsx` → exit 0.
- [ ] **Step 5:** commit `Ambientes: tela inteira com tabela, lote e miniatura`.

### Task 4: duplo clique no cômodo (canvas)

**Files:**
- Modify: `components/blueprint/BlueprintCanvas.tsx` (Props + `aoDuploClique`, ~11899)
- Test: `__tests__/components/BlueprintCanvasDuploCliqueAmbiente.test.tsx`

**Interfaces:**
- Produces: prop `onAbrirAmbiente?: (spaceId: string) => void`.
  Regra em `aoDuploClique`, só com `tool === 'selecionar'`, DEPOIS do teste da peça de grupo existente: `ambienteNoPonto(ambientesDoNivel, mundo)`; abre se houver ambiente e NADA disto sob o ponto: `paredeSob`, `aberturaSob` (na parede), `terminalSob`, `quadroSob`, `componenteSob`, `vagaSob`, `escadaSob`, `nucleoSob`, `anotacaoSob`, `guardaCorpoSob`, `trechoSob`, `cameraSob`. Laje, bloco, sub-região, água, medição, corte e eixo NÃO bloqueiam (são fundo/atravessam a planta).

- [ ] **Step 1: testes** (padrão de `BlueprintCanvasArrastoDeUnidade.test.tsx`: escala 0,05, margem 60): sala 4×3 m fechada por 4 paredes;
  - `dblClick` no centro → `onAbrirAmbiente(idDaSala)`;
  - `dblClick` em cima de uma parede → não chama;
  - `tool="parede"` → não chama;
  - com um terminal elétrico no centro → não chama;
  - `dblClick` fora da sala → não chama.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** rodar → PASS; rodar `__tests__/components/BlueprintCanvas*.test.tsx` → PASS.
- [ ] **Step 5:** commit `Planta: duplo clique no cômodo abre a tela Ambientes`.

### Task 5: ligar no editor e enxugar o painel lateral

**Files:**
- Modify: `components/blueprint/BlueprintEditor.tsx` (tipo `TelaDaEletrica` ~2194; seção Ambientes ~18480–18933; ribbon junto do botão Unidades ~15973; render das telas junto de `telaAberta === 'unidades'` ~14221; `<BlueprintCanvas` ~17897; barra da ferramenta Ambiente ~17072; subtítulo da tela Unidades)
- Modify: `__tests__/components/BlueprintEditor.test.tsx` (testes nas linhas ~1348, 2239, 2622, 2876/2913, 3278–3302, 4236–4261, 8063–8071)

**Interfaces:**
- Consumes: Task 3 (`TelaAmbientes`, `PropsDaTelaAmbientes`), Task 4 (`onAbrirAmbiente`).
- Produces: `'ambientes'` em `TelaDaEletrica`; estado `focoDosAmbientes: {seq, ids} | null`; `abrirTelaAmbientes(ids: string[] = [])` = seta o foco (seq+1) e `setTelaAberta('ambientes')`; `detalhesDoAmbiente(a)` = o JSX que sai do cartão (acabamentos + botão Piso/forro, linha do grafo, `SituacaoDoAmbiente`), com os botões fechando a tela antes de abrir a gaveta (`setTelaAberta(null)`).

- [ ] **Step 1: testes do editor** (novo `describe` + migração):
  - painel lateral › Ambientes NÃO tem `Unidade do ambiente …` e TEM o botão "Abrir tela Ambientes"; clicar abre `data-tela="ambientes"`;
  - ribbon › "Ambientes" abre a mesma tela;
  - migrar os testes listados: antes de procurar os campos, abrir a tela (helper `abrirTelaAmbientes(user)` no arquivo de teste); os de `grafo-do-ambiente`/`acabamentos-do-ambiente` também clicam na linha para abrir a gaveta; os de `within(cartao)` passam a usar a linha da tabela.
- [ ] **Step 2:** `npx vitest run __tests__/components/BlueprintEditor.test.tsx -t "<nomes dos testes novos>"` → FAIL.
- [ ] **Step 3:** implementar: tirar o `<ul>` de cartões e o estado `renomeando` se ficar sem uso; botão "Abrir tela Ambientes" depois da linha de resumo (desligado com `title` "Nenhum ambiente fechado ainda" quando a lista está vazia); botão do ribbon com `contagem`; render da tela com `cabecalhoDaTela('Ambientes', …, <ícone>, 'Analisar')`; `onAbrirAmbiente={(id) => abrirTelaAmbientes([id])}` no canvas principal; na barra da ferramenta Ambiente trocar `alvo.areaMm2` por `areaUtilDoAmbiente(alvo, editor.model.walls)`; subtítulo da tela Unidades: "(escolhidos na tela Ambientes)".
- [ ] **Step 4:** `npx vitest run __tests__/components/BlueprintEditor.test.tsx` → PASS inteiro; `npm run typecheck` → sem erro (grep `error TS`); `check-ui-standard.sh` no editor → exit 0.
- [ ] **Step 5:** commit `Ambientes: painel lateral só com resumo; tela inteira e duplo clique ligados`.

### Task 6: prova no app e fechamento

- [ ] Abrir a planta real do pavimento tipo (8 unidades) no preview local: duplo clique num cômodo abre a tela com ele marcado; marcar os cômodos de um apartamento e atribuir a uma unidade nova em um gesto; Ctrl+Z desfaz o lote inteiro. Print para o usuário.
- [ ] Suíte da Planta (`npx vitest run __tests__/components/Blueprint* __tests__/blueprint*`) → PASS.
- [ ] Atualizar este plano (itens marcados), PR, merge com o guard, `conferir-producao.sh`.

## Andamento

- [x] Task 1 · [x] Task 2 · [x] Task 3 · [x] Task 4 · [x] Task 5 · [x] Task 6 (suíte da Planta 6256/6256, typecheck 0, check-ui 0)
- [x] Revisão final (opus): 1 crítico + 1 importante + 3 menores regraduados corrigidos com teste RED→GREEN (commit c6a3f4c)
- [ ] Prova no app com a planta real do tipo de 8 unidades: **o usuário confere depois da publicação** (escolha de 06/12/2026 — sem estudo descartável no banco)
- Pendentes pequenos: botão do ribbon preso a `relatorioVisivel('quantitativos')`; seletor de uso duplicado com a tarefa Tomadas; renomear para vazio apaga a etiqueta (anterior).
