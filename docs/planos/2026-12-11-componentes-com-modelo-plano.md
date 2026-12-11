# Móveis, louças e escadas com modelo — entrega 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** móvel, louça e escada ganham modelo de verdade — nome na peça, editor com variações e prévia, tipo "Outro",
aplicar em lote, item de orçamento (móvel/louça) no orçamento.

**Architecture:** o kernel (0.120.0) guarda `modelo` e o item na peça; `fichaDaPeca` passa a ser a única leitura de
"o que este componente pede". Os modelos seguem em `blueprint_element_types`, com as variações por
`propriedades.grupo` (sem migration). O editor da 3b vira uma casca comum, e móvel/louça e escada plugam formulário
e prévia nela.

**Tech Stack:** TypeScript, React, canvas 2D, three.js / r3f (prévia preguiçosa), Vitest.

**Spec:** `docs/planos/2026-12-11-componentes-com-modelo.md` (aprovado em 11/12/2026). Entrega 2 (material por
parte) terá desenho e plano próprios.

## Pedido original

*"Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor de …
família e materiais"* → frente 3c. Em 11/12/2026: profundidade C em duas entregas; cada modelo parte de um tipo que
existe; *"Falta bastante. Mas vamos fazer essa primeira leva e deixe pronto para novas adições"*; um editor comum
(caminho 1); peças existentes recebem o modelo em lote pelo tipo (opção B).

## Global Constraints

- Kernel **0.120.0**. Campos novos opcionais, omitidos no canônico quando ausentes — desenho sem eles tem o hash de
  hoje.
- `modelo` como no guarda-corpo (`nomeDoModelo`/`comModelo`/`trocarModelo`, máx. `MAX_NOME_DO_MODELO`); `''`/`null`
  limpa.
- `ligaAoPonto`/`ligaAoPontoEletrico` na peça **só com `tipoId: 'OUTRO'`** (`BAD_COMPONENT` fora dele).
- **O tipo de base da peça nunca muda por modelo:** aplicar/atualizar não envia `tipoId`.
- Tipo novo = uma entrada em `TIPOS_DE_COMPONENTE`/`CATALOGO_DE_COMPONENTES` + o desenho em
  `blueprintSimbolosMobiliario`. Nenhum leitor de ponto/família lê `CATALOGO_DE_COMPONENTES[c.tipoId]` direto para
  decidir o ponto: lê `fichaDaPeca(c)`.
- Sem migration; nunca `supabase db push`. Variações = mesma família + mesmo `propriedades.grupo`.
- Editor da esquadria: comportamento igual — os testes atuais dele passam sem mudar asserção.
- "No desenho" e o "Atualizar" de móvel/louça/escada contam e alcançam só peças com `modelo` igual ao nome.
- Orçamento de componente: UN, por `itemCode`; só fase NOVO; conjunto (`CONJUNTO_*`) não conta.
- UI: drawer padrão §26, `check-ui-standard.sh`, rótulos sem caixa alta, botão desligado diz o motivo, campo h-9
  `bg-white border-gray-300`, nada abaixo de tabela.
- Repositório público: só dados sintéticos.

## Review Focus

1. Peça `OUTRO` com ponto trocada para outro tipo (`SetComponenteProps tipoId: 'VASO'`) → os campos de ponto somem; a
   peça nunca fica inválida (teste na Task 1).
2. Lote numa planta com conjunto → os filhos (VASO dentro de `CONJUNTO_BANHEIRO`) recebem o modelo; o pai nunca; peça
   que já tem modelo não muda (teste na Task 3).
3. Peça com `modelo` cujo modelo foi excluído ou renomeado no cadastro → o botão de lote fica desligado com o motivo; o
   Quantitativo continua mostrando o nome gravado (teste na Task 8).
4. Item do modelo cotado em m² ou inexistente no catálogo → divergência, nenhuma linha; peça EXISTENTE/DEMOLIDA com
   item não entra (teste na Task 9).
5. Gravar um modelo com 2 variações quando o desenho tem peça com a variação antiga ajustada à mão (largura própria) →
   a largura da peça fica; a altura igual à antiga segue a nova (teste na Task 5).

---

### Task 1: Kernel — modelo, item e o tipo "Outro" (0.120.0)

**Files:**
- Modify: `utils/blueprintKernel/model.ts` (`TIPOS_DE_COMPONENTE`/`CATALOGO_DE_COMPONENTES` ~2250; `Componente` ~2423;
  `Escada` ~2095; nova `fichaDaPeca` perto de `pontoHidraulicoDoComponente` ~5168)
- Modify: `utils/blueprintKernel/commands.ts` (tipos ~574/589/650/651; `AddComponente` ~2728; `SetComponenteProps`
  ~2797; `AddEscada` ~3812; `SetEscadaProps` ~4295)
- Modify: `utils/blueprintKernel/canonical.ts` (componentes ~656/1763/2409; escadas, onde `rotulo` da escada é
  serializado)
- Modify: `utils/blueprintKernel/units.ts` (`KERNEL_VERSION` + nota 0.119.0 → 0.120.0)
- Modify: `utils/blueprintModelos3d.ts` só se `modeloDoTipo('OUTRO')` não devolver `null` sozinho
- Test: `__tests__/blueprintKernelComponenteModelo.test.ts` (novo)

**Interfaces:**
- Produces: `'OUTRO'` em `TipoDeComponente` (ficha `{rotulo:'Outro', familia:'MOBILIARIO', larguraMm:600,
  profundidadeMm:600, alturaMm:900, simbolo:'CAIXA'}`); `Componente.modelo?`, `.itemCode?`, `.descricao?`,
  `.ligaAoPonto?: TipoDePontoHidraulico`, `.ligaAoPontoEletrico?: TipoDePontoEletrico`; `Escada.modelo?`;
  `AddComponente`/`SetComponenteProps` aceitam `modelo?: string|null`, `itemCode?: string|null`,
  `descricao?: string|null`, `ligaAoPonto?: TipoDePontoHidraulico|null`, `ligaAoPontoEletrico?: TipoDePontoEletrico|null`;
  `AddEscada`/`SetEscadaProps` aceitam `modelo?: string|null`;
  `fichaDaPeca(c: Pick<Componente,'tipoId'|'ligaAoPonto'|'ligaAoPontoEletrico'>): FichaDoComponente` (exportada).

- [ ] **Passo 1:** testes que falham:
  - `AddComponente` com `modelo: '  Vaso Ravena · 40 '`, `itemCode: '86888'`, `descricao: 'Bacia'` grava aparado; sem os
    campos, a peça não tem as chaves e o `snapshotHash` é igual ao de um modelo montado antes da mudança (fixture
    sintética, hash calculado no próprio teste antes/depois de remover os campos);
  - `itemCode: ''` e `modelo: null` no `SetComponenteProps` removem as chaves;
  - `AddComponente tipoId:'OUTRO', ligaAoPonto:'CHUVEIRO'` grava; o
    mesmo com `tipoId:'VASO'` → `BAD_COMPONENT`;
  - **Review Focus 1:** `SetComponenteProps tipoId:'VASO'` numa peça `OUTRO` com `ligaAoPonto` → a peça fica sem
    `ligaAoPonto`/`ligaAoPontoEletrico`;
  - `fichaDaPeca({tipoId:'OUTRO', ligaAoPonto:X})` devolve a ficha do OUTRO com `ligaAoPonto: X`;
    `fichaDaPeca({tipoId:'VASO'})` é a ficha do catálogo;
  - `pontoHidraulicoDoComponente` acha o terminal do tipo pedido por uma peça `OUTRO` com `ligaAoPonto`;
  - `AddEscada`/`SetEscadaProps` com `modelo` grava e limpa; escada sem `modelo` não tem a chave;
  - ida e volta canônica (serializar → ler) preserva os campos novos.
  Rodar: `npx vitest run __tests__/blueprintKernelComponenteModelo.test.ts` → FAIL (campos/tipo inexistentes).
- [ ] **Passo 2:** implementar. `itemCode`/`descricao` com a mesma normalização do guarda-corpo (aparar; vazio =
  ausente). `pontoHidraulicoDoComponente`/`pontoEletricoDoComponente` passam a ler `fichaDaPeca(c)`.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprintKernelComponenteModelo.test.ts __tests__/blueprintComandos.test.ts`
  → PASS.
- [ ] **Passo 4:** bump 0.120.0 pela receita do 0.119.0: suíte do kernel antes, `KERNEL_VERSION` + nota em `units.ts`,
  goldens e marcos (`grep -rln "0\.119\.0" __tests__`), `node scripts/build-planta-api-kernel.mjs`,
  `npx vitest run __tests__/plantaApi.test.ts` por último. Esperado: só os goldens de versão mudam.
- [ ] **Passo 5:** commit `feat(planta): modelo, item e tipo Outro no componente e modelo na escada (kernel 0.120.0)`.

### Task 2: A ficha da peça em todo lugar e o "Outro" no desenho

**Files:**
- Modify: os leitores de ponto/família de componente que hoje usam `CATALOGO_DE_COMPONENTES[c.tipoId]` para
  `ligaAoPonto`/`ligaAoPontoEletrico` — `utils/blueprintPontosHidraulicos.ts`, `utils/blueprintEsgotoAutomatico.ts`,
  `utils/blueprintComponentes.ts`, `utils/blueprintKernel/conflitosArquitetonicos.ts`,
  `components/blueprint/PainelComponenteSelecionado.tsx`, `components/blueprint/BlueprintCanvas.tsx` (conferir cada
  um dos ~30 usos com `grep -rn "CATALOGO_DE_COMPONENTES\[" utils components`; os que leem só rótulo/medidas/símbolo
  do TIPO podem ficar)
- Modify: `utils/blueprintSimbolosMobiliario.ts` (o texto do OUTRO)
- Modify: `components/blueprint/MenuComponentes.tsx` (o "Outro" aparece na biblioteca, no fim do grupo Mobiliário)
- Test: `__tests__/blueprintFichaDaPeca.test.ts` (novo)

**Interfaces:**
- Consumes: `fichaDaPeca` (Task 1).
- Produces: `textoDaPecaNaPlanta(c: Pick<Componente,'tipoId'|'modelo'|'rotulo'>): string | null` em
  `blueprintSimbolosMobiliario.ts` — no `OUTRO`, `modelo || rotulo || 'Outro'`; nos outros, `null`. O canvas e o PDF
  escrevem esse texto no centro da caixa.

- [ ] **Passo 1:** testes que falham: os pontos hidráulicos automáticos (`blueprintPontosHidraulicos`) lançam o ponto
  pedido por uma peça `OUTRO` com `ligaAoPonto`; `textoDaPecaNaPlanta` nos três casos; `TIPOS_DE_COMPONENTE` inclui
  `'OUTRO'` e o símbolo dele sai como `CAIXA` com traços.
  Rodar: `npx vitest run __tests__/blueprintFichaDaPeca.test.ts` → FAIL.
- [ ] **Passo 2:** trocar as leituras de ponto por `fichaDaPeca`; ligar o texto no canvas e no PDF.
- [ ] **Passo 3:** `npx vitest run __tests__/blueprintFichaDaPeca.test.ts __tests__/blueprintPontosHidraulicos*
  __tests__/components/BlueprintCanvas*` → PASS.
- [ ] **Passo 4:** commit `feat(planta): ficha da peça e o tipo Outro no desenho`.

### Task 3: Propriedades do modelo, aplicar e aplicar em lote

**Files:**
- Modify: `utils/blueprintTipos.ts` (`PropriedadesDeComponente` +`itemCode?`, `descricao?`, `ligaAoPonto?`,
  `ligaAoPontoEletrico?`, `grupo?`, `cotaMm?` (altura do piso; ausente = 0); `PropriedadesDeEscada` +`grupo?`; `propriedadesDoComponente`/`camposDoComponente`
  levam os campos novos e **`camposDoComponente` deixa de devolver `tipoId`**; `assinaturaDoTipo` ignora `grupo`)
- Modify: `utils/blueprintAplicarModelo.ts`
- Modify: `utils/blueprintCatalogoDeTipos.ts` (sementes de COMPONENTE)
- Test: `__tests__/blueprintAplicarModelo.test.ts` (estender) e `__tests__/blueprintCatalogoDeTipos.test.ts` (estender)

**Interfaces:**
- Produces:
  - `PecaComModelo` passa a aceitar `'COMPONENTE' | 'ESCADA'`; `comandoDoModelo(peca, nome, propriedades)` devolve
    `SetComponenteProps` (sem `tipoId`; com `familia`, medidas, `cotaMm`, `itemCode`, `descricao`, `modelo` e — só
    se a peça é `OUTRO` — os dois pontos) ou `SetEscadaProps` (`camposDaEscada` + `modelo`);
  - `modelosParaAPeca<T extends {propriedades: PropriedadesDoTipo}>(tipos: readonly T[], peca: Componente | Escada): T[]`
    — componente: mesmo `tipoId`; escada: mesmo `tipo`;
  - `comandosParaAplicarATodas(model: BlueprintModel, peca: PecaComModelo, nome: string, propriedades): Command[]` —
    um `comandoDoModelo` por peça do desenho com o mesmo `tipoId` (componente) ou `tipo` (escada), SEM `modelo`,
    excluída a própria e os conjuntos;
  - `quantasSemModelo(model, peca: PecaComModelo): number` — o N do botão;
  - `SEMENTES_DE_TIPOS` ganha um modelo de COMPONENTE por tipo (exceto `CONJUNTO_*` e `OUTRO`), nome = rótulo do
    catálogo + medidas em cm ("Vaso sanitário 40×65"), medidas e família do catálogo.

- [ ] **Passo 1:** testes que falham:
  - `comandoDoModelo` de componente não tem `tipoId` e tem `modelo`, `itemCode`; numa peça VASO não leva os pontos,
    numa `OUTRO` leva;
  - `modelosParaAPeca` filtra por `tipoId` e por `tipo` da escada;
  - **Review Focus 2:** planta com 2 vasos soltos sem modelo, 1 vaso com modelo e 1 `CONJUNTO_BANHEIRO` com 1 vaso
    filho → `comandosParaAplicarATodas` a partir de um vaso solto gera 2 comandos (o outro solto e o filho); o pai e o
    que já tem modelo ficam de fora; `quantasSemModelo` = 2;
  - escada: 2 escadas e 1 rampa sem modelo → aplicar a partir de uma escada gera 1 comando;
  - `faltamSementes([])` inclui "Vaso sanitário 40×65"; não inclui conjunto nem Outro.
  Rodar: `npx vitest run __tests__/blueprintAplicarModelo.test.ts __tests__/blueprintCatalogoDeTipos.test.ts` → FAIL.
- [ ] **Passo 2:** implementar.
- [ ] **Passo 3:** mesmo comando → PASS; `npx vitest run __tests__/blueprintTipos*` → PASS.
- [ ] **Passo 4:** commit `feat(planta): aplicar modelo de componente e de escada, com lote pelo tipo`.

### Task 4: Variações do modelo do catálogo (pura)

**Files:**
- Create: `utils/blueprintVariacoesDoCatalogo.ts`
- Test: `__tests__/blueprintVariacoesDoCatalogo.test.ts`

**Interfaces:**
- Consumes: `nomeDaVariacao` de `blueprintVariacoesDeEsquadria` (reusar, não copiar).
- Produces:
  - `type FamiliaComVariacoes = 'COMPONENTE' | 'ESCADA'`;
  - `ComumDoComponente = Pick<PropriedadesDeComponente,'tipoId'|'familiaDoComponente'|'itemCode'|'descricao'|'ligaAoPonto'|'ligaAoPontoEletrico'> & { cotaMm: number }`;
    `ComumDaEscada = Pick<PropriedadesDeEscada,'tipo'|'alvoEspelhoMm'>`;
  - `VariacaoDoCatalogo { id: string|null; nome: string; larguraMm: number; profundidadeMm?: number; alturaMm?: number }`
    (escada: só largura);
  - `variacoesDoGrupoDoCatalogo<T extends TipoDoCatalogo>(tipos: readonly T[], familia, grupo: string): T[]` (ordenadas
    por largura);
  - `propriedadesDasVariacoes(familia, grupo, comum, variacoes): {id: string|null; nome: string; propriedades: PropriedadesDoTipo}[]`;
  - `validarGrupoDoCatalogo(familia, grupo, comum, variacoes, todos: readonly TipoDoCatalogo[]): string | null` — o
    primeiro motivo: grupo vazio; nenhuma variação; nome vazio ou repetido (na família, fora das próprias variações);
    medida fora de 100–10000 mm (componente) ou largura fora de 600–3000 mm (escada); espelho fora de 150–200 mm;
    ponto declarado fora do `OUTRO`.

- [ ] **Passo 1:** testes que falham: mudar o comum muda todas as variações e a largura de cada uma fica; nome repetido
  com outro modelo da família → motivo; o mesmo nome em OUTRA família é aceito; largura 50 → motivo; modelo antigo sem
  `grupo` → `variacoesDoGrupoDoCatalogo` não o acha por grupo (o editor trata isso — Task 6).
  Rodar: `npx vitest run __tests__/blueprintVariacoesDoCatalogo.test.ts` → FAIL.
- [ ] **Passo 2:** implementar. **Passo 3:** mesmo comando → PASS.
- [ ] **Passo 4:** commit `feat(planta): variações dos modelos de móvel, louça e escada`.

### Task 5: Atualizar as peças e gravar o grupo (pura)

**Files:**
- Create: `utils/blueprintGravarModeloDoCatalogo.ts`
- Test: `__tests__/blueprintGravarModeloDoCatalogo.test.ts`

**Interfaces:**
- Consumes: `comandoDoModelo` (Task 3); o molde de `gravarGrupoDeEsquadria` (`blueprintGravarModeloDeEsquadria.ts`).
- Produces:
  - `pecasComModelo(model, familia: FamiliaComVariacoes, nomes: readonly string[]): number`;
  - `comandosParaAtualizarPecasDoCatalogo(model, familia, pares: {antes: {nome; propriedades}; depois: {nome; propriedades}}[]): { comandos: Command[]; pecas: number }`
    — campo da peça igual ao do modelo antigo segue o novo; diferente fica; renomear troca `modelo`; nunca `tipoId`;
  - `GravacaoDoCatalogo { familia; criar: {nome; propriedades}[]; atualizar: {id; nome; propriedades; antes: {nome; propriedades}}[]; excluir: string[] }`;
  - `gravarGrupoDoCatalogo(g: GravacaoDoCatalogo, deps: DepsDaGravacaoDoCatalogo): Promise<void>` — ordem excluir →
    atualizar (`updateElementTypeProps` + `renameElementType`) → criar (`saveElementType`); depois, se
    `pecasComModelo > 0`, pergunta "N peças deste desenho usam … — atualizar com o modelo novo?" (Atualizar / Só o
    modelo) e roda o lote por `deps.tentarLote`; recusa do lote vira aviso.

- [ ] **Passo 1:** testes que falham:
  - **Review Focus 5:** peça com `modelo:'Vaso R · 40'`, largura própria 420 e altura igual à antiga → atualizar para
    largura 400/altura 420: a peça fica com largura 420 e altura 420;
  - renomear "Vaso R · 40" → "Vaso Ravena · 40" troca o `modelo` da peça;
  - peça sem `modelo` com as mesmas medidas NÃO é alcançada;
  - a ordem das chamadas do serviço (dublês injetados) é excluir, atualizar, criar; "Só o modelo" não chama
    `tentarLote`; sem peça usando, não pergunta.
  Rodar: `npx vitest run __tests__/blueprintGravarModeloDoCatalogo.test.ts` → FAIL.
- [ ] **Passo 2:** implementar. **Passo 3:** → PASS.
- [ ] **Passo 4:** commit `feat(planta): gravar modelo de móvel, louça e escada e atualizar as peças`.

### Task 6: A casca comum do editor

**Files:**
- Create: `components/blueprint/EditorDeModeloComVariacoes.tsx`
- Modify: `components/blueprint/EditorDeModeloDeEsquadria.tsx` (passa a montar a casca)
- Test: `__tests__/components/EditorDeModeloComVariacoes.test.tsx` (novo); os testes atuais do editor da esquadria
  (`grep -rln "EditorDeModeloDeEsquadria" __tests__`) sem mudar asserção

**Interfaces:**
- Produces: `EditorDeModeloComVariacoes` com props `titulo: string`, `nomeDoGrupo: string`,
  `onNomeDoGrupo(v)`, `comum: ReactNode` (o formulário da família), `colunas: {chave; rotulo; largura?}[]` e
  `linhas: {id: string|null; nome: string; valores: Record<string,string>; usos: number}[]`,
  `onMudarLinha(i, chave, valor)`, `onNovaVariacao()`, `onExcluirVariacao(i)` (confirma com `useConfirm` quando
  `usos > 0`), `selecionada: number`, `onSelecionar(i)`, `previa: ReactNode`, `motivo: string | null` (Gravar
  desligado diz o motivo), `onGravar(): Promise<void>`, `onFechar()`.

- [ ] **Passo 1:** teste que falha da casca (Gravar desligado mostra o motivo no `title` e no texto; "+ Variação"
  chama `onNovaVariacao`; excluir variação com uso pede confirmação). Rodar → FAIL.
- [ ] **Passo 2:** extrair do editor da esquadria; a esquadria passa a usar a casca.
- [ ] **Passo 3:** `npx vitest run __tests__/components/EditorDeModeloComVariacoes.test.tsx` + os testes da esquadria
  → PASS; `bash scripts/check-ui-standard.sh components/blueprint/EditorDeModeloComVariacoes.tsx` → exit 0.
- [ ] **Passo 4:** commit `refactor(planta): casca comum do editor de modelos`.

### Task 7: Editores de móvel/louça e de escada, com prévia

**Files:**
- Create: `components/blueprint/EditorDeModeloDeComponente.tsx`, `components/blueprint/EditorDeModeloDeEscada.tsx`,
  `components/blueprint/PreviaDoComponente.tsx`, `components/blueprint/PreviaDaEscada.tsx`
- Test: `__tests__/components/EditorDeModeloDeComponente.test.tsx`, `__tests__/components/EditorDeModeloDeEscada.test.tsx`

**Interfaces:**
- Consumes: casca (Task 6), variações (Task 4), `GravacaoDoCatalogo` (Task 5), `textoDaPecaNaPlanta` (Task 2).
- Produces: `EditorDeModeloDeComponente` e `EditorDeModeloDeEscada` com props `tipos: readonly TipoDoCatalogo[]`,
  `inicial: TipoDoCatalogo | null`, `usos: (nome: string) => number`, `onGravar(g: GravacaoDoCatalogo): Promise<void>`,
  `onFechar()`.
  - Componente — comum: tipo de base (select agrupado pela família do catálogo, só ao CRIAR; travado ao editar, com o
    motivo no `title`), grupo do componente, altura do piso (mm), código e descrição do item; no `OUTRO`, ponto
    hidráulico e ponto elétrico (selects com "Nenhum"). Variação: largura, profundidade, altura.
  - Escada — comum: tipo (escada/rampa), espelho alvo. Variação: largura.
  - Modelo antigo sem `grupo`: ao abrir, o grupo nasce com o nome dele e ele é a 1ª variação (regra da 3b).
  - Prévia: planta em SVG pelos traços de `blueprintSimbolosMobiliario` (o `OUTRO` com o texto) / lance reto com os
    degraus da variação; 3D pequeno, `React.lazy`, com um desenho sintético (1 pavimento + a peça; escada: 2
    pavimentos), como o da esquadria.

- [ ] **Passo 1:** testes que falham:
  - novo modelo de componente: escolher "Vaso sanitário" preenche as medidas do catálogo; "+ Variação" cria
    "<grupo> · 45" ao mudar a largura para 450; Gravar chama `onGravar` com `criar` de 2 itens com o mesmo `grupo`;
  - editar um modelo existente: o tipo de base está desligado e diz por quê;
  - `OUTRO`: os selects de ponto aparecem; num VASO, não;
  - escada: largura 500 → Gravar desligado com o motivo de largura;
  - a prévia do componente desenha traços (há `path`/`line` no SVG) e a da escada mostra N degraus.
  Rodar → FAIL.
- [ ] **Passo 2:** implementar. **Passo 3:** → PASS; `check-ui-standard.sh` nos 4 arquivos → exit 0.
- [ ] **Passo 4:** commit `feat(planta): editor de modelos de móvel, louça e escada com prévia`.

### Task 8: Ligar na tela de modelos e no painel da peça

**Files:**
- Modify: `components/blueprint/TelaCatalogoDeTipos.tsx` (prop `onAbrirEditor?: (t: TipoDoCatalogo | null) => void` —
  quando presente, "Editar" e "Novo modelo" chamam ela; prop `usoDoTipo?: (t) => number` — quando presente, substitui
  o "no desenho" por assinatura)
- Modify: `components/blueprint/TelaModelosDeComponentes.tsx` (abas Móveis e louças e Escadas montam os editores da
  Task 7)
- Modify: `components/blueprint/SeletorDeTipo.tsx` (props `filtrar?: (t: TipoDeElemento) => boolean` e
  `lote?: { rotulo: string; motivo: string | null; onAplicar: () => void }`)
- Modify: `components/blueprint/BlueprintEditor.tsx` (~12930 componente, ~12760 escada; o `onGravar` dos editores
  usa `gravarGrupoDoCatalogo` com `useConfirm` e `tentarLote`, como o da esquadria)
- Test: `__tests__/components/TelaModelosDeComponentes.test.tsx` (estender), `__tests__/components/SeletorDeTipo*.test.tsx`
  (estender ou novo)

**Interfaces:**
- Consumes: tudo das Tasks 3–7.
- O botão de lote aparece quando a peça tem `modelo`: "Aplicar <modelo> às N peças deste tipo sem modelo". Desligado
  com motivo: N = 0 ("Nenhuma outra peça deste tipo sem modelo"); o modelo não existe mais ativo no cadastro ("O
  modelo <nome> não está mais no cadastro").

- [ ] **Passo 1:** testes que falham:
  - aba Móveis e louças: "Editar" abre o editor de componente (não o drawer de propriedades); "no desenho" conta por
    `modelo`;
  - seletor com `filtrar` lista só os modelos do mesmo tipo;
  - **Review Focus 3:** peça com `modelo` que não está no cadastro → botão de lote desligado com o motivo;
  - com N = 2 o botão diz "às 2 peças" e chama `onAplicar`.
  Rodar → FAIL.
- [ ] **Passo 2:** implementar; no editor, o lote é um `editor.runBatch`/`tentarLote` com `comandosParaAplicarATodas`
  (um Ctrl+Z desfaz).
- [ ] **Passo 3:** testes → PASS; `npx vitest run __tests__/components/BlueprintEditor.test.tsx` → PASS;
  `check-ui-standard.sh` nos arquivos de tela tocados → exit 0.
- [ ] **Passo 4:** commit `feat(planta): modelos de móvel, louça e escada na tela e no painel, com lote`.

### Task 9: Quantitativo e orçamento

**Files:**
- Modify: `utils/blueprintQuadroDeComponentes.ts` (~283: `tipo = c.modelo || rótulo do tipo`; com modelo, o rótulo do
  tipo vai para a coluna Modelo; `modelo` entra na chave)
- Modify: `utils/blueprintBudget.ts` (novo `gerarLancamentosDeComponentes`, perto de
  `gerarLancamentosDasPecasDeGuardaCorpo`)
- Modify: `services/blueprintBudgetService.ts` (~316: chamar e somar como os outros)
- Test: `__tests__/blueprintQuadroDeComponentes.test.ts` (estender), `__tests__/blueprintLancamentosDeComponentes.test.ts`
  (novo)

**Interfaces:**
- Produces: `gerarLancamentosDeComponentes(model: BlueprintModel, itensPorCodigo: Map<string, SinapiItem>, ctx: ContextoGeracao, equivalencias?: EquivalenciasPorItem): ResultadoGeracao`
  — por `itemCode`: contagem de peças NOVO, não conjunto; unidade resolvida por `resolverUnidadeDaMedida(item, ['UN'],
  equivalencias)`; id `bp:${studyId}:componente:${itemCode}`; grupo "Móveis, louças e equipamentos"; memória com as
  peças e os modelos.

- [ ] **Passo 1:** testes que falham:
  - quadro: um vaso com `modelo:'Vaso Ravena · 40'` sai com Tipo "Vaso Ravena · 40";
  - 3 vasos NOVO com `itemCode:'X'` → 1 linha de 3 UN;
  - **Review Focus 4:** item `X` cotado em m² → divergência, nenhuma linha; código ausente do catálogo → divergência;
    vaso EXISTENTE e vaso DEMOLIDO com item → não contam; pai de conjunto com item → não conta.
  Rodar → FAIL.
- [ ] **Passo 2:** implementar e ligar no serviço. **Passo 3:** → PASS (incluindo os testes atuais de
  `blueprintBudget*` e `blueprintBudgetService*`).
- [ ] **Passo 4:** commit `feat(planta): móvel e louça com modelo no Quantitativo e no orçamento`.

### Fechamento

- [ ] `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck` → exit 0.
- [ ] Suíte completa; as instáveis conhecidas (timeouts sob carga, `sindicoPortalDocumentosEdital`) passam isoladas.
- [ ] Revisão final do ramo por um revisor independente (opus), com o Review Focus acima.
- [ ] PR, CI toda verde, merge com a guarda, `conferir-producao.sh`.
- [ ] No app (estudo descartável, arquivado no fim): semear móveis; criar "Vaso Teste" com 2 variações; aplicar num
  vaso e "aplicar às N"; criar um "Outro" com ponto de esgoto; ver o nome no Quantitativo; conferir que o editor das
  portas segue igual.
