# Três modelos de porta de correr — de correr (duas folhas), de deslizar e embutida (02–03/12/2026)

## Pedido original

> "criar novos  modelo de portas: 1. Porta de Correr de duas folhas 2. Porta de Deslizar 3. Porta de Correr embutida"
> (com a imagem de um catálogo: "PORTA DE CORRER", "PORTA DE DESLIZAR", "PORTA DE CORRER INTERNA")
>
> Sessão: 474ee34d-3a6b-4e16-992f-27603cb35d44 · 02/12/2026 (hora não registrada)

Pedidos posteriores que mudaram o rumo (mesma sessão, 02–03/12/2026):

> "a, mas deve obdecer a hierarquia, ou seja, quando vier com esse nome da importação deve fazer"

> "1"

> "aprovado"

> "Sim"

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 02/12/2026 | Na importação, "porta de correr" sem modelo no nome vira qual? | "a" — vão largo → duas folhas, estreito → deslizar; "mas deve obdecer a hierarquia": o nome escrito (bloco antes de camada) manda |
| 02/12/2026 | Abordagem | "1" — três modelos fixos no menu, sobre o que já existe (`sliding` + `embutida` + `configuracao`) |
| 02/12/2026 | Plantas DXF reais da régua de teste | "Só nesta máquina" — nunca versionar nem publicar (repo público) |
| 03/12/2026 | Desenho (spec) | "aprovado" — [spec](../superpowers/specs/2026-12-02-modelos-de-porta-de-correr-design.md) |
| 03/12/2026 | Plano + execução nativa | "Sim" |

## Estado

- [x] Kernel 0.110.0: modelo derivado, configuração na `sliding`, nomes — `b1d68fb8d`, marcos `f166b809d`
- [x] Símbolo, fachada, 3D e IFC da de duas folhas — `eafe6fa7a`
- [x] Menu, barra, painel e quadro com os três modelos — `a1519f80d`
- [x] Importação DXF: nome (bloco › camada), senão largura (> 1,20 m = duas folhas) — `f71a65d5b`
- [x] Ajustes da revisão final (aplicar tipo, embutida no catálogo, Igualar, vizinho no DXF) — `4ef9ce0e4`
- [ ] Usuário confirmar na importação real a contagem do tipo v2 (13 de duas folhas, 13 de deslizar)
- [x] Bloco "PORTA EMBUTIDA"/"POCKET DOOR" numa camada PORTAS vira porta de correr embutida (usuário: "1 e 2 sim", 03/12/2026) — bolso só conta junto com porta/door

## Verificação

- `npx vitest run blueprintModelosDeCorrer dxfModeloDeCorrer blueprintIgualar dxfHierarquiaEsquadria __tests__/components/PainelEsquadrias.test.tsx __tests__/components/PainelFolhas.test.tsx`
- `npx vitest run __tests__/dxfPlantasReais.test.ts` (só nesta máquina) — contagem por modelo nas plantas reais
- Na tela: Planta › Esquadrias › os três itens; inserir cada um, trocar o modelo no painel, Ctrl+Z; quadro de esquadrias e PDF.

## Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Planta Inteligente passa a ter três modelos de porta de correr — de correr (duas folhas), de deslizar e embutida — no menu, no painel, em todas as saídas e na importação do DXF.

**Architecture:** Os três são `Opening.kind = 'sliding'`; o modelo é DERIVADO (`embutida` → embutida; `configuracao` → de correr; nada → de deslizar). A de correr reaproveita a esquadria configurável (folhas `CORRER`/`FIXA`), cujo símbolo já existe em canvas, PDF/DXF, fachada e 3D — só se liberam os portões `door|window` para `sliding`. A importação marca o modelo pelo nome (bloco antes de camada) e, sem nome, pela largura.

**Tech Stack:** TypeScript, React, Vitest. Repo `orçacloud-saas`, frente `/c/D/frentes/modelos-de-porta` (branch `feat/modelos-de-porta`).

**Spec:** `docs/superpowers/specs/2026-12-02-modelos-de-porta-de-correr-design.md`

## Global Constraints

- Nomes exatos: `'Porta de correr'`, `'Porta de deslizar'`, `'Porta de correr embutida'`.
- Na `sliding`, mecanismos permitidos: só `CORRER` e `FIXA`, com pelo menos uma `CORRER`; bandeira como na porta.
- `configuracao` e `embutida=true` nunca convivem.
- `KERNEL_VERSION` 0.109.0 → `'blueprint-kernel-ts-0.110.0'`, com entrada no histórico de `utils/blueprintKernel/units.ts`. Provar com a string antiga antes do bump, como as entradas anteriores.
- Importação: o nome do BLOCO decide antes do nome da CAMADA. Em cada nome:
  - `/embut|bolso|pocket|correr interna/i` → embutida ("interna" sozinho não conta);
  - `/desliz|aparente|celeiro|barn/i` → deslizar;
  - `/2 folhas|duas folhas|dupla/i` → de correr.
  - Sem nome que diga o modelo: largura `> 1200` mm → de correr (duas folhas); `≤ 1200` → deslizar.
- Padrão ÒPURA (`OPURA-CORRER`): só a regra da largura.
- Sigla PC para as três no quadro.
- Arquivos CRLF: editar preservando `\r\n` (scripts Python com `N='\r\n'`, como no #930).
- Comandos:
  - Typecheck: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p .` (grep `error TS`).
  - Suítes DXF: `NODE_OPTIONS=--max-old-space-size=8192 npx vitest run dxf Dxf collada emenda blueprintVetor`.
- As plantas reais NÃO entram no repo (o repo é público). A régua delas (`__tests__/dxfPlantasReais.test.ts`) roda só nesta máquina.
- Correção ao spec, conferida no código: o de-para do orçamento NÃO precisa ler a chave antiga como reserva.
  - `aplicarNoOrcamento` (`utils/blueprintBudget.ts:2215`) substitui todas as linhas `bp:<estudo>:`; uma assinatura nova só gera uma linha nova na próxima aplicação.
  - O GUID do `IfcDoorType` da embutida muda junto (a chave em `blueprintIfc.ts:2140` é a assinatura). É aceitável: o tipo IFC é regenerado a cada exportação.

## Review Focus

1. **Embutida com folhas.** `SetOpeningKind{sliding, embutida:true}` numa de correr com configuração deve tirar a configuração; `SetOpeningConfiguracao` numa embutida deve zerar `embutida`. Testes na Task 1.
2. **Projeto salvo antigo** (sliding sem `embutida` e sem configuração): payload canônico idêntico, só a string da versão muda; o nome vira "Porta de deslizar". Teste na Task 1.
3. **Trocar o modelo no painel é UM Ctrl+Z.** Trocar de deslizar para correr e desfazer volta ao estado anterior (sem configuração, mesmo `embutida`). Teste na Task 3.
4. **Camada "PORTAS INTERNAS" de 90 cm, sem a palavra "correr interna":** não é embutida, vira deslizar pela largura. **Bloco "deslizar" numa camada "embutida":** o bloco vence. Testes na Task 4.
5. **Mecanismo `ABRIR` em porta de correr** (pelo painel de folhas ou por catálogo): o kernel recusa com `BAD_CONFIGURACAO`, e o painel não oferece a opção. Testes nas Tasks 1 e 3.

---

### Task 1: Kernel — modelo derivado, nomes, configuração na `sliding`, versão

**Files:**
- Modify: `utils/blueprintKernel/model.ts`
  - perto de `folhasIguais`/`normalizarConfiguracao` (~620–660);
  - `assinaturaDaEsquadria` (~830);
  - `nomeDaEsquadria`/`nomeDoTipoDeAbertura` (~853–872);
  - invariante (~6394).
- Modify: `utils/blueprintKernel/commands.ts`
  - `SetOpeningKind` (~5246);
  - `SetOpeningConfiguracao` (~5320);
  - `semConfiguracaoSeNaoCabe` (~6298);
  - `adicionarAbertura` (~6305).
- Modify: `utils/blueprintKernel/index.ts` — export dos novos símbolos.
- Modify: `utils/blueprintKernel/units.ts` — bump e histórico.
- Modify: os chamadores de `nomeDoTipoDeAbertura(kind, embutida)`. O `tsc` lista todos; hoje são `PainelParedeSelecionada.tsx:339`, `blueprintIfc.ts:2038` e `nomeDaEsquadria`. Os chamadores que têm a abertura em mãos passam a usar `nomeDaAbertura(o)`:
  - `PainelConflitos.tsx:211,240,292`;
  - `blueprintDiff.ts:342,395,398,414`;
  - `blueprintFicha.ts:103,109`;
  - `blueprintComponentes.ts:176`;
  - `BlueprintEditor.tsx:16154`;
  - `blueprintCollada.ts:359` (o nome escrito à mão);
  - `blueprintBudget.ts`, nos usos de `nomeDoTipo` que têm a abertura.
- Test (novo): `__tests__/blueprintModelosDeCorrer.test.ts`.
- Test (atualizar o esperado): `__tests__/blueprintPortaDeCorrer.test.ts:66-67` e `__tests__/blueprintPlanilha.test.ts:287` passam a esperar `'Porta de deslizar'`.

**Interfaces:**
- Produces (em `model.ts`, exportados pelo `index.ts`):
  - `export type ModeloDeCorrer = 'correr' | 'deslizar' | 'embutida'`
  - `export const MECANISMOS_DE_CORRER = ['CORRER', 'FIXA'] as const satisfies readonly MecanismoDeFolha[]`
  - `export function modeloDeCorrer(o: { embutida: boolean; configuracao?: ConfiguracaoDaEsquadria }): ModeloDeCorrer`
  - `export function nomeDoTipoDeAbertura(kind: Opening['kind'], modelo?: ModeloDeCorrer): string`
    - `sliding`: `'deslizar'` → `'Porta de deslizar'`, `'embutida'` → `'Porta de correr embutida'`, senão `'Porta de correr'`. O nome da família fica sem modelo.
    - O 2º parâmetro deixa de ser booleano.
  - `export function nomeDaAbertura(o: Pick<Opening, 'kind' | 'embutida'> & { configuracao?: ConfiguracaoDaEsquadria }): string`
  - `nomeDaEsquadria` usa `nomeDaAbertura` (o `Pick` ganha `configuracao`).
  - `normalizarConfiguracao(c, kind, heightMm, onde)` aceita `kind === 'sliding'`.
    - Com mecanismo fora de `MECANISMOS_DE_CORRER`, lança `BAD_CONFIGURACAO` com texto contendo `'porta de correr'`.
    - Sem nenhuma `CORRER`, lança `BAD_CONFIGURACAO`.
  - `assinaturaDaEsquadria`: sufixo `|emb` quando `o.kind === 'sliding' && o.embutida` (o `Pick` ganha `embutida`, opcional para não quebrar chamadores). Vai depois do `cfg`, que é vazio na embutida.
- Commands:
  - `semConfiguracaoSeNaoCabe(o, kind, embutida)` mantém a configuração se ela couber no tipo novo, ou seja, se `normalizarConfiguracao` não lança. Descarta em `passage` e quando `kind === 'sliding' && embutida`.
  - `SetOpeningConfiguracao` com configuração não nula numa `sliding` embutida grava `embutida = false`.
  - `adicionarAbertura` com `embutida` e `configuracao` juntos → `KernelError('BAD_CONFIGURACAO', …)`.
  - Invariante (~6394): `sliding` com `embutida && configuracao` viola.

- [ ] **Step 1: Escrever os testes que falham** em `__tests__/blueprintModelosDeCorrer.test.ts`. Usar o padrão de modelo de teste de `blueprintPortaDeCorrer.test.ts`: uma parede de 4 m e `applyCommand` com `AddOpening`.
  - `nomes dos três modelos`:
    - `nomeDoTipoDeAbertura('sliding','deslizar')` é `'Porta de deslizar'`;
    - `nomeDoTipoDeAbertura('sliding','embutida')` é `'Porta de correr embutida'`;
    - `nomeDoTipoDeAbertura('sliding','correr')` e `nomeDoTipoDeAbertura('sliding')` são `'Porta de correr'`.
  - `modelo derivado`: `modeloDeCorrer` dá `'embutida'` com `{embutida:true}`, `'correr'` com `{embutida:false, configuracao:{folhas:folhasIguais(2,'CORRER')}}` e `'deslizar'` com `{embutida:false}`.
  - `sliding aceita CORRER/FIXA`: `AddOpening` sliding 1600 com `configuracao: {folhas:[{mecanismo:'FIXA',larguraPct:50},{mecanismo:'CORRER',larguraPct:50}]}` passa. Depois, `nomeDaEsquadria` da abertura é `'Porta de correr 160×210'`.
  - `sliding recusa ABRIR e só-FIXA`: os dois lançam `BAD_CONFIGURACAO`.
  - `embutida e configuração não convivem`:
    - `AddOpening` com os dois lança `BAD_CONFIGURACAO`;
    - `SetOpeningKind{sliding, embutida:true}` numa de correr deixa `configuracao` undefined;
    - `SetOpeningConfiguracao` numa embutida deixa `embutida === false`.
  - `trocar o tipo mantém a configuração que cabe`:
    - janela com 2 CORRER → sliding mantém;
    - porta com 1 ABRIR → sliding descarta;
    - sliding de correr → door mantém;
    - sliding de correr → passage descarta.
  - `assinatura separa embutida de deslizar`: mesma medida, a embutida termina em `'|emb'`; a deslizar é igual à de hoje, byte a byte (`'sliding|800|2100||'`).
  - `desenho antigo não muda`: o payload canônico de um modelo com sliding por fora e sem configuração não tem a chave `configuracao`. Comparar com o golden que o arquivo de payload/hash já usa; se não houver golden com sliding, gravar o canônico antes do código novo e comparar depois.
- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run blueprintModelosDeCorrer` → FAIL (`modeloDeCorrer` não existe, `normalizarConfiguracao` recusa sliding).
- [ ] **Step 3: Implementar** as interfaces acima e ajustar os chamadores até `tsc` limpo.
- [ ] **Step 4: Rodar a parte do kernel.** Ver passar:
  - `npx vitest run blueprintModelosDeCorrer blueprintPortaDeCorrer blueprintEsquadria blueprintAssinaturaEsquadria blueprintFolhas blueprintKernel blueprintPlanilha`
  - e o `tsc`.
- [ ] **Step 5: Provar a versão antes do bump**, ainda com a string em 0.109.0: os testes de payload/hash/versão (`npx vitest run payload hash Versao golden`) passam. Só então trocar para 0.110.0 e escrever a entrada no histórico:
  - título: `0.109.0 → 0.110.0 (03/12/2026) — OS TRÊS MODELOS DE PORTA DE CORRER`;
  - conteúdo: configuração aceita na `sliding` (CORRER/FIXA), exclusão com `embutida`, modelo derivado, desenho antigo só muda pela string.
  
  Rodar de novo.
- [ ] **Step 6: Commit** — `feat(planta): três modelos de porta de correr no kernel (0.110.0)`.

### Task 2: Saídas — símbolo, fachada, 3D, IFC

**Files:**
- Modify: `utils/blueprintFolhas.ts`
  - `simboloDasFolhas` (~76) e `pecas3dDasFolhas` (~179): o portão vira `o.kind === 'passage'` → `[]`;
  - `configuracaoPadrao` (~223): `sliding` → `{ folhas: folhasIguais(2, 'CORRER') }`;
  - função nova, logo abaixo, para trocar o modelo.
- Modify: `utils/blueprintElevation.ts:102` — o portão de `folhasNaFachada` vira `passage`.
- Modify: `components/blueprint/BlueprintCanvas.tsx:4621` e `utils/blueprintExport.ts:877` — `o.configuracao && o.kind !== 'passage'`. O ramo antigo da `sliding` fica para deslizar e embutida.
- Modify: `utils/blueprintIfc.ts:384` (`operacaoIfcDaAbertura`).
- Test: `__tests__/blueprintModelosDeCorrer.test.ts` (acrescentar).

**Interfaces:**
- Consumes: `ModeloDeCorrer`, `modeloDeCorrer`, `folhasIguais` (Task 1).
- Produces:
  - `export function comandosDoModeloDeCorrer(o: Pick<Opening, 'id' | 'kind' | 'embutida'> & { configuracao?: ConfiguracaoDaEsquadria }, modelo: ModeloDeCorrer): Command[]`, em `blueprintFolhas.ts`. Ela devolve:
    - `SetOpeningKind{kind:'sliding', embutida: modelo === 'embutida'}`;
    - mais, para `'correr'`, `SetOpeningConfiguracao` com a configuração atual se a abertura já é de correr, senão `folhasIguais(2,'CORRER')`;
    - mais, para `'deslizar'`, `SetOpeningConfiguracao null` quando há configuração.
  - O painel e a barra rodam o resultado num `runBatch`, um Ctrl+Z só.

- [ ] **Step 1: Escrever os testes que falham.**
  - `símbolo da de correr: dois trilhos`: sliding 1600 com 2 CORRER. `simboloDasFolhas` dá 2 segmentos, um com `n` = +0,3·meia e o outro com −0,3·meia; os dois passam da divisão em 800.
  - `deslizar e embutida não têm símbolo de folhas`: `simboloDasFolhas` é `[]` sem configuração.
  - `3D da de correr: folha opaca`: `pecas3dDasFolhas` tem 2 peças `'FOLHA'`.
  - `fachada da de correr`: `elevacaoDasParedes` (ou o exportador de `blueprintElevation` que monta `AberturaElevacao`) dá `folhas.length === 2`.
  - `IFC`: `operacaoIfcDaAbertura` da de correr com 2 CORRER é `'.DOUBLE_DOOR_SLIDING.'`. Uma de correr com FIXA + CORRER e a deslizar continuam em `.SLIDING_TO_LEFT.`/`RIGHT`.
  - `comandosDoModeloDeCorrer`:
    - aplicando os comandos com `applyBatch` (o mesmo de `blueprintKernel.test.ts`), deslizar → correr dá 2 CORRER;
    - correr → embutida dá `embutida` e nenhuma configuração;
    - embutida → deslizar dá `embutida false` e nenhuma configuração.
- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run blueprintModelosDeCorrer` → FAIL.
- [ ] **Step 3: Implementar** os portões, `configuracaoPadrao`, `comandosDoModeloDeCorrer` e o IFC.
- [ ] **Step 4: Rodar.**
  - `npx vitest run blueprintModelosDeCorrer blueprintFolhas blueprintExport blueprintElevation blueprintIfc blueprintDxf` e o `tsc` → PASS.
  - Conferir na tela, no harness (ver `index_harness_navegador`), que a de correr desenha os dois trilhos e a deslizar e a embutida continuam como hoje.
- [ ] **Step 5: Commit** — `feat(planta): símbolo, fachada, 3D e IFC da porta de correr de duas folhas`.

### Task 3: Menu, barra, painel, folhas, catálogo, quadro

**Files:**
- Modify: `components/blueprint/MenuComponentes.tsx`
  - `EscolhaComponente` (~142): `{ tool: 'abertura'; abertura: Opening['kind']; modeloCorrer?: ModeloDeCorrer }`;
  - Esquadrias (~477): três itens.
- Modify: `components/blueprint/BlueprintEditor.tsx`
  - estado `correrEmbutida` (2584) → `modeloCorrer: ModeloDeCorrer`, padrão `'deslizar'`;
  - `escolherComponente` (9093) aplica `e.modeloCorrer`;
  - `adicionarAbertura` (6689);
  - `onTipoAbertura` (12679);
  - seletor da barra (17378);
  - prop nova do `PainelEsquadrias`.
- Modify: `components/blueprint/PainelParedeSelecionada.tsx:339-372`.
- Modify: `components/blueprint/PainelFolhas.tsx`.
- Modify: `components/blueprint/PainelEsquadrias.tsx:487`.
- Modify: `services/blueprintOpeningTypeService.ts:156`.
- Modify: a página de ajuda que cita a porta de correr, se houver (`grep -rn "Porta de correr" components/blueprint/PainelComponentes.tsx` e afins).
- Test: `__tests__/components/BlueprintEditor.test.tsx` (~845–853).

**Interfaces:**
- Consumes: `nomeDoTipoDeAbertura(kind, modelo)`, `nomeDaAbertura`, `MECANISMOS_DE_CORRER` (Task 1); `comandosDoModeloDeCorrer`, `configuracaoPadrao` (Task 2).
- Menu: chaves `'sliding'` (de correr), `'sliding-deslizar'` e `'sliding-embutida'`.
  - Os rótulos vêm de `nomeDoTipoDeAbertura('sliding', modelo)`.
  - Ajuda:
    - de correr: "Duas folhas correndo dentro do vão, em trilhos paralelos.";
    - deslizar: "Uma folha correndo por fora, encostada numa face da parede.";
    - embutida: "A folha entra num bolso dentro da parede — exige parede preparada.".
  - Os ícones ficam a critério de quem implementa (lucide), um diferente para cada item.
- Barra: o seletor "Folha" vira "Modelo", com as opções `correr` "De correr (folhas)", `deslizar` "De deslizar" e `embutida` "Embutida".
- `AddOpening` sem tipo da barra: `embutida: modeloCorrer === 'embutida'`; e, se `modeloCorrer === 'correr'`, `configuracao: { folhas: folhasIguais(2, 'CORRER') }`. Com tipo da barra (`t`) de `sliding`: `t.embutida` e `t.configuracao`.
- Painel: as mesmas três opções em `aria-label="Modelo da porta de correr"`; `onChange` → nova prop `onModeloCorrer(modelo: ModeloDeCorrer)`. O editor faz `editor.runBatch(comandosDoModeloDeCorrer(aberturaSel, modelo))`. O texto de cima usa `nomeDaAbertura(abertura)`.
  - "Lado" (`swingReversed`): se hoje há controle de lado que aparece fora da embutida, ele passa a aparecer só na deslizar.
- `PainelFolhas`:
  - na `sliding`, renderiza só com configuração (a entrada é o seletor Modelo);
  - esconde o botão de voltar ao padrão;
  - o seletor de mecanismo das folhas oferece só `MECANISMOS_DE_CORRER`.
- `PainelEsquadrias`: prop nova `rotuloDoTipoDe(openingId: string): string`. A coluna de tipo mostra `rotuloDoTipoDe(g.openingIds[0])`, com reserva `nomeDoTipoDeAbertura(g.tipo)`. O editor passa `(id) => { const o = …find(id); return o ? nomeDaAbertura(o) : '' }`.
- Catálogo: `configuracao` salva também quando `dados.kind === 'sliding'`.

- [ ] **Step 1: Escrever os testes que falham** em `BlueprintEditor.test.tsx`, seguindo o teste de ~845.
  - O menu tem `menuitemradio` "Porta de correr", "Porta de deslizar" e "Porta de correr embutida".
  - Escolher "Porta de correr" e clicar numa parede cria uma `sliding` com 2 folhas `CORRER`.
  - Com a abertura selecionada, trocar "Modelo da porta de correr" para `deslizar` tira a configuração, e Ctrl+Z (o `undo` do editor) a devolve.
  - O seletor de mecanismo da folha numa de correr não tem a opção "De abrir".
- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run __tests__/components/BlueprintEditor.test.tsx -t "correr"` → FAIL.
- [ ] **Step 3: Implementar** o que está listado em Interfaces.
- [ ] **Step 4: Rodar e conferir na tela.**
  - `npx vitest run __tests__/components/BlueprintEditor.test.tsx`, o `tsc` e `bash scripts/check-ui-standard.sh` em cada `.tsx` mexido → PASS.
  - No harness: os três itens do menu, a troca de modelo e o quadro mostrando "Porta de deslizar" e "Porta de correr" em linhas separadas.
- [ ] **Step 5: Commit** — `feat(planta): menu, painel e quadro com os três modelos de porta de correr`.

### Task 4: Importação do DXF — o nome manda, depois a largura

**Files:**
- Modify: `utils/dxfParaKernel.ts`. As três fábricas de `correr: true` (1045, 1086, 1687) e a coleta dos nomes no classificador (~1004–1036) e no caminho da linha dupla (~1640–1661).
- Modify: `utils/dxfPadraoOpura.ts:168` — sem mudança de dado; a largura decide no painel.
- Modify: `components/blueprint/PainelImportarDxf.tsx:416-430`.
- Test (novo): `__tests__/dxfModeloDeCorrer.test.ts`.
- Test (local): `__tests__/dxfPlantasReais.test.ts`.

**Interfaces:**
- Consumes: `ModeloDeCorrer`, `folhasIguais` (Task 1).
- Produces (em `dxfParaKernel.ts`):
  - `export function modeloDeCorrerPeloNome(nomes: readonly { camada: string; bloco?: string }[]): ModeloDeCorrer | null`. Varre primeiro todos os `bloco`, depois todas as `camada`. Em cada nome, testa embutida, depois deslizar, depois duas folhas, com as regex dos Global Constraints, e devolve o primeiro acerto.
  - `export function modeloDaCorrerImportada(ab: { widthMm: number; modeloEscrito?: ModeloDeCorrer }): ModeloDeCorrer` — `modeloEscrito ?? (widthMm > 1200 ? 'correr' : 'deslizar')`.
  - A abertura lida com `correr: true` ganha `modeloEscrito?: ModeloDeCorrer`. Ele vem de `modeloDeCorrerPeloNome` aplicada aos traços que `esquadriaDoTraco` classificou como `'correr'` dentro da faixa do vão (no caminho da linha dupla, aos traços que entraram em `intervalos`).
- `PainelImportarDxf`, para `opuraAb.correr`:
  - `modelo = modeloDaCorrerImportada(ab)`;
  - `embutida: modelo === 'embutida'`;
  - `configuracao` com `folhasIguais(2,'CORRER')` quando `modelo === 'correr'`.

- [ ] **Step 1: Escrever os testes que falham.**
  - `modeloDeCorrerPeloNome`:
    - `[{camada:'PORTA DE CORRER'}]` → `null`;
    - `[{camada:'PORTAS INTERNAS'}]` → `null`;
    - `[{camada:'PORTA CORRER INTERNA'}]` → `'embutida'`;
    - `[{camada:'EMBUTIDA', bloco:'PORTA DESLIZAR'}]` → `'deslizar'` (o bloco vence);
    - `[{camada:'PORTAS 2 FOLHAS'}]` → `'correr'`;
    - `[{camada:'X', bloco:'porta bolso 80'}]` → `'embutida'`.
  - `modeloDaCorrerImportada`: largura 1200 sem nome → `'deslizar'`; 1201 → `'correr'`; 2000 com `modeloEscrito: 'deslizar'` → `'deslizar'`.
  - Ponta a ponta sintético, montado como nos testes de `dxfColunete.test.ts`: duas paredes com um vão, e a folha de correr como traço paralelo na camada indicada.
    - Camada `PORTA DE CORRER`, vão de 1600: a abertura lida tem `correr` e `modeloDaCorrerImportada` → `'correr'`.
    - O mesmo com vão de 800 → `'deslizar'`.
    - Camada `PORTA EMBUTIDA` com 1600 → `'embutida'`.
- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run dxfModeloDeCorrer` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar a régua local.** `npx vitest run dxfModeloDeCorrer` → PASS. Em `dxfPlantasReais.test.ts`, no tipo v2, acrescentar um caso que conta `modeloDaCorrerImportada` das aberturas `correr`.
  - Travar as contagens que o código produz e conferir que a soma é igual a `r.correr`.
  - Anotar os números para o relato ao usuário: quem confirma se estão certos é ele, olhando a importação.
  - Rodar `npx vitest run __tests__/dxfPlantasReais.test.ts` → PASS.
- [ ] **Step 5: Rodar as suítes DXF** (comando nos Global Constraints) e o `tsc` → PASS.
- [ ] **Step 6: Commit** — `feat(dxf): importação escolhe o modelo da porta de correr pelo nome, senão pela largura`.

### Task 5: Fechar

- [ ] **Step 1:** rodar a suíte do blueprint (`npx vitest run blueprint Blueprint dxf Dxf`) e o `tsc` → PASS.
- [ ] **Step 2:** commitar o spec e o plano junto (`docs/superpowers/`).
- [ ] **Step 3:** push, `gh pr create`, merge guardado.
  - Comando: `c=$(gh pr checks N); … gh pr merge N --squash --match-head-commit $SHA`.
  - Depois, `bash scripts/conferir-producao.sh`.
- [ ] **Step 4:** fechar a frente (`bash scripts/fechar-frente.sh modelos-de-porta --sem-publicar`) e atualizar a memória da planta com as regras novas.
- [ ] **Step 5:** relatar em português: o que mudou, as contagens do tipo v2 para o usuário conferir, e o que ficou fora.
