# Material por parte da esquadria — orçamento — plano de execução

> **Para quem executa:** superpowers:executing-plans (inline). Passos com `- [ ]`.

**Objetivo:** cada folha declara o pano (cego ou vidro); o modelo de esquadria ganha um material por parte (marco,
folha, vidro, travessa); o orçamento gera uma linha por (parte, código), medida pela geometria do 3D.

**Arquitetura:**
- O kernel carrega dados: `pano` na folha e na bandeira, `esquadria.materiais` na peça, e o quadro de esquadrias com os
  códigos.
- A geometria das partes fica numa função só em `blueprintFolhas` (`retangulosDasPartes`), usada pelo 3D e pela
  medida.
- O orçamento mede a partir do `model` publicado, no `blueprintBudgetService`, como a armadura.

**Tecnologia:** TypeScript, React, Vitest, Supabase (`db query -f`).

**Spec:** `docs/planos/2026-12-09-material-por-parte-orcamento.md`

## Pedido original

*"Além de cadastro de modelos de componentes também um editor de componentes do mesmo jeito que o revit tem editor de …
família e materiais"*. Para a 3a: *"comece pelo orçamento (o código do material de cada parte) depois hachura e 3d"*;
item inteiro e partes **somam** (opção b); *"estamos criando um editor de componentes … por que regra fixa?"*, por isso o
pano é declarado por folha.

## Restrições globais

- Kernel **0.118.0**. Campos novos são opcionais e omitidos no canônico quando ausentes; o hash de desenho antigo não
  muda.
- `assinaturaDaEsquadria`: sufixo novo SÓ quando o dado existe, para que a chave antiga continue igual byte a byte (é id
  de linha de orçamento persistida).
- `utils/blueprintFolhas.ts` não pode ser importado pelo kernel.
- Migration por `npx supabase db query --linked -f`, nunca `db push` (autorizada na aprovação da spec).
- Arquivos CRLF editados com Python preservando CRLF; nunca `sed -i`.
- Campos `h-9 bg-white border-gray-300`; botão desligado com `<span title=motivo>`; `check-ui-standard.sh` nas telas.
- Testes só com dados sintéticos (repositório público).
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Pontos para o revisor

1. Desenho antigo sem `pano` nem `materiais`: o hash e a `assinaturaDaEsquadria` têm de ficar iguais. Teste na tarefa 1.
2. Porta de correr de 3 ou 4 folhas (telescópica) passa de `FOLHA` a `VIDRO` pelo padrão. Os testes existentes de 3D que
   esperavam `FOLHA` mudam de propósito (Ruling). Tarefa 2.
3. Duas versões do mesmo modelo com o mesmo vidro somam numa linha, e regerar substitui (id determinístico). Tarefa 3.
4. Material numa parte de medida zero (Folha numa porta de correr toda de vidro): não gera linha nem divergência.
   Tarefa 3.
5. "Atualizar peças" (3b) com materiais mudados: a peça que tinha o material do modelo antigo segue o novo. Tarefa 4.

---

### Tarefa 1: Kernel: pano, materiais, assinatura, quadro (0.118.0)

**Arquivos:**
- Modificar: `utils/blueprintKernel/model.ts`, `utils/blueprintKernel/canonical.ts` (serializar ~372 e ler ~2197,
  tipo do payload ~1593), `utils/blueprintKernel/commands.ts` (normalização de `esquadria`, ~5317),
  `utils/blueprintKernel/quantities.ts` (~1792), `utils/blueprintKernel/units.ts` (`KERNEL_VERSION`).
- Teste: `__tests__/blueprintMaterialPorParteKernel.test.ts` (novo).

**Interfaces (produz):**
- `type ParteDaEsquadria = 'CAIXILHO' | 'FOLHA' | 'VIDRO' | 'TRAVESSA'`, `PARTES_DA_ESQUADRIA` nessa ordem.
- `type PanoDaFolha = 'CEGO' | 'VIDRO'`.
- `FolhaDaEsquadria.pano?: PanoDaFolha` e `BandeiraDaEsquadria.pano?: PanoDaFolha`.
- `type MateriaisDaEsquadria = Partial<Record<ParteDaEsquadria, string>>` e `Esquadria.materiais?: MateriaisDaEsquadria`.
- `panoDaFolha(kind: Opening['kind'], f: Pick<FolhaDaEsquadria, 'mecanismo' | 'pano'>): PanoDaFolha`. Devolve o
  declarado; senão VIDRO para janela, `sliding`, folha `CORRER` ou `FIXA`; senão CEGO.
- `panoDaBandeira(b: Pick<BandeiraDaEsquadria, 'pano'>): PanoDaFolha`: o declarado, senão VIDRO.
- `normalizarMateriaisDaEsquadria(m: unknown, onde: string): MateriaisDaEsquadria | undefined`. Apara, descarta vazio,
  recusa chave fora de `PARTES_DA_ESQUADRIA` ou código com espaço (`KernelError('BAD_ESQUADRIA', …)`), e devolve
  `undefined` quando sobra vazio.
- `QuantidadeAbertura.materiais?` e `QuantidadePorEsquadria.materiais?`, copiados da peça.

- [ ] **Passo 1: Teste que falha.** `describe('material por parte — kernel')`:
  - `panoDaFolha('door', {mecanismo:'ABRIR'})==='CEGO'`, `panoDaFolha('sliding', {mecanismo:'CORRER'})==='VIDRO'`,
    `panoDaFolha('window', {mecanismo:'ABRIR', pano:'CEGO'})==='CEGO'`, `panoDaFolha('door', {mecanismo:'FIXA'})==='VIDRO'`.
  - `AddOpening` com `configuracao.folhas[0].pano='VIDRO'` e `esquadria.materiais={ VIDRO:' VID-6 ', FOLHA:'' }`. A peça
    sai com `materiais` `{VIDRO:'VID-6'}` e o pano; serializar e ler (`canonical`) devolve igual.
  - Pano `'X'` → `BAD_CONFIGURACAO`; código `'VID 6'` → `BAD_ESQUADRIA`.
  - O desenho sem os campos tem o mesmo hash antes e depois. Comparar `hashModel` de um desenho com porta configurada
    sem pano contra um valor fixo, calculado ANTES de mudar o código e colado no teste.
  - `assinaturaDaEsquadria` sem pano e sem materiais é igual à string de hoje (valor fixo); com materiais termina em
    `|mat:` em ordem fixa.
  - `computeQuantities(m).totais.porEsquadria[0].materiais` traz os códigos.
- [ ] **Passo 2:** `npx vitest run __tests__/blueprintMaterialPorParteKernel.test.ts`. Esperado: FAIL (exports
  inexistentes).
- [ ] **Passo 3:** Implementar os tipos e funções acima.
  - `normalizarConfiguracao` preserva `pano` válido.
  - `canonical` emite `pano` e `materiais` só quando presentes, com as chaves de `materiais` na ordem de
    `PARTES_DA_ESQUADRIA`.
  - `assinaturaDaEsquadria`: `:C`/`:V` depois de cada folha (e da bandeira) só quando `pano` declarado, mais
    `|mat:CAIXILHO=…;VIDRO=…` (escapado por `escaparNaChave`) só quando há materiais.
- [ ] **Passo 4:** Rodar o teste. Esperado: PASS.
- [ ] **Passo 5:** Bump para 0.118.0 pela receita do 0.117.0: suíte do kernel antes, `KERNEL_VERSION`, goldens e marcos,
  `node scripts/build-planta-api-kernel.mjs` e `npx vitest run __tests__/plantaApi.test.ts` por ÚLTIMO.
  - Esperado: só os goldens de versão mudam.
  - Rodar `npx vitest run __tests__/blueprintKernel* __tests__/blueprintFolhas.test.ts`.
- [ ] **Passo 6:** Commit `feat(planta): pano da folha e materiais por parte no kernel (0.118.0)`.

### Tarefa 2: Geometria das partes: uma fonte para o 3D e a medida

**Arquivos:**
- Modificar: `utils/blueprintFolhas.ts` (`pecas3dDasFolhas` ~200; `MaterialDaPecaDaEsquadria` vira alias de
  `ParteDaEsquadria`).
- Criar: `utils/blueprintPartesDaEsquadria.ts`.
- Teste: `__tests__/blueprintPartesDaEsquadria.test.ts` (novo); ajustar `__tests__/blueprintCorrerTresEQuatroFolhas.test.ts`
  e `__tests__/blueprintFolhas.test.ts` onde esperavam `FOLHA` em folha de correr.

**Interfaces:**
- Consome: `panoDaFolha`, `panoDaBandeira`, `ParteDaEsquadria` (tarefa 1).
- Produz:
  - `retangulosDasPartes(o: AberturaComFolhas, espessuraDaParedeMm: number): RetanguloDaParte[]`, com
    `RetanguloDaParte = { parte: ParteDaEsquadria; u0; u1; v0; v1; espessuraMm; atravessaMm }` (mm, `u` ao longo do vão
    a partir do início, `v` a partir do piso).
  - `pecas3dDasFolhas` passa a montar as caixas a partir dele.
  - `medidasDasPartes(o: AberturaComFolhas, espessuraDaParedeMm: number): Record<ParteDaEsquadria, { comprimentoM: number; areaM2: number; unidades: number }>`.
    - Comprimento = soma do lado maior de cada retângulo.
    - Área = soma de (u1−u0)·(v1−v0).
    - Unidades: CAIXILHO = 1 se houver algum retângulo; as outras partes = número de retângulos.
  - Sem `configuracao`, devolve tudo zero.

- [ ] **Passo 1: Teste que falha.**
  - Porta `door` 800×2100, peitoril 0, parede 150, 1 folha ABRIR → CAIXILHO `comprimentoM` 4.9 e `unidades` 1; FOLHA
    `areaM2` ≈ 1.435 e `unidades` 1; VIDRO e TRAVESSA zero.
  - A mesma porta com `pano:'VIDRO'` → FOLHA zero e VIDRO ≈ 1.435.
  - `sliding` 2000×2100 com 2 CORRER sem pano → VIDRO `unidades` 2; FOLHA zero.
  - Janela 2 folhas com bandeira → TRAVESSA `comprimentoM` = largura/1000, `unidades` 1; VIDRO `unidades` 3.
  - `pecas3dDasFolhas` da porta de vidro devolve peças `VIDRO`, e a soma das áreas das peças `VIDRO` (comprimento ×
    altura) bate com `medidasDasPartes`.
- [ ] **Passo 2:** `npx vitest run __tests__/blueprintPartesDaEsquadria.test.ts`. Esperado: FAIL.
- [ ] **Passo 3:** Extrair `retangulosDasPartes` de `pecas3dDasFolhas`, trocando `opaca = !janela && mecanismo !== 'FIXA'`
  e o `'FOLHA'` fixo da telescópica por `panoDaFolha`, e o vidro da bandeira por `panoDaBandeira`. Escrever
  `medidasDasPartes`.
- [ ] **Passo 4:** Rodar o teste novo, `blueprintFolhas` e `blueprintCorrerTresEQuatroFolhas`.
  - Esperado: só as expectativas de folha de correr `FOLHA` mudam para `VIDRO`.
  - Ledger: `Ruling: telescópica e correr passam a vidro pelo padrão — pedido do usuário — custo: porta de correr cega
    precisa declarar CEGO`.
- [ ] **Passo 5:** Commit `feat(planta): geometria das partes da esquadria — 3D e medida da mesma fonte`.

### Tarefa 3: Orçamento: bloco "Esquadrias — partes"

**Arquivos:**
- Modificar: `utils/blueprintBudget.ts` (nova função perto de `gerarLancamentosDeEsquadrias` ~2112;
  `codigosDoQuantitativo` ~1960) e `services/blueprintBudgetService.ts` (~312: chamar e somar entries e divergências).
- Teste: `__tests__/blueprintBudgetPartesDaEsquadria.test.ts` (novo; fixture de `SinapiItem` como em
  `__tests__/blueprintBudget.test.ts`).

**Interfaces:**
- Consome: `medidasDasPartes` (tarefa 2) e `QuantidadePorEsquadria.materiais` (tarefa 1).
- Produz: `gerarLancamentosDasPartesDeEsquadria(model: BlueprintModel, itensPorCodigo: Map<string, SinapiItem>, ctx: ContextoGeracao, equivalencias?: EquivalenciasPorItem): ResultadoGeracao`.
  - Dimensões aceitas: CAIXILHO `['M','UN']`, FOLHA `['M2','UN']`, VIDRO `['M2','UN']`, TRAVESSA `['M','UN']`, por
    `resolverUnidadeDaMedida`.
  - Valor: M = `comprimentoM`, M2 = `areaM2`, UN = `unidades`.
  - Só a fase NOVO. Uma entrada por (parte, código), com `id: bp:${studyId}:esquadria-parte:${parte}:${codigo}` e
    `group: 'Esquadrias — partes'`.
  - As notas trazem a procedência e a contribuição por modelo ("P2 × 2: 8,02 m²").

- [ ] **Passo 1: Teste que falha.**
  - Duas `sliding` "P2" 2000×2100, 2 CORRER, `materiais {VIDRO:'VID-6', CAIXILHO:'PERF-AL', FOLHA:'FOLHA-MAD'}`;
    itens VID-6 `m²`, PERF-AL `m`, FOLHA-MAD `un`.
    - Uma entrada VIDRO com `quantity` = 2 × `medidasDasPartes(...).VIDRO.areaM2`, o id acima e o grupo.
    - Uma CAIXILHO em m.
    - Nenhuma FOLHA e nenhuma divergência de FOLHA (medida zero).
  - Item VID-6 em `kg` → divergência que cita "VIDRO" e "VID-6", e nenhuma entrada.
  - Código sem item no catálogo → divergência "não encontrado".
  - Peça com `materiais` e sem `configuracao` → divergência com `/sem folhas desenhadas/` e a contagem.
  - Peça na fase `DEMOLIR` não entra.
  - `codigosDoQuantitativo(computeQuantities(m))` contém `VID-6` e `PERF-AL`.
  - `gerarLancamentosDeEsquadrias` continua gerando a linha do `itemCode` do modelo (decisão b).
- [ ] **Passo 2:** Rodar. Esperado: FAIL.
- [ ] **Passo 3:** Implementar a função e ligar no serviço. A prévia já agrupa por `group`; conferir que o bloco
  aparece no componente da prévia (`grep -rn "'Esquadrias'" components`).
- [ ] **Passo 4:** Rodar o teste novo, `blueprintBudget.test.ts` e `budgetPersistence.test.ts`. Esperado: PASS.
- [ ] **Passo 5:** Commit `feat(orcamento): partes da esquadria por material — marco, folha, vidro, travessa`.

### Tarefa 4: Banco, serviço e a cópia do modelo para a peça

**Arquivos:**
- Criar: `supabase/migrations/aplicar_<prefixo>_blueprint_opening_types_materiais.sql`. Escolher o prefixo depois de
  listar TODOS os nomes (`ls supabase/migrations | sort`), maior que `20271209200000`.
- Modificar:
  - `services/blueprintOpeningTypeService.ts` (`TipoDeEsquadria.materiais: MateriaisDaEsquadria`, COLS, `mapear`,
    upsert, `colunasDosDados`);
  - `utils/blueprintVariacoesDeEsquadria.ts` (`ComumDoGrupo` + `materiais`; `validarGrupo` com o motivo
    "Configure as folhas para orçar as partes" quando há material e `configuracao` nula);
  - `utils/blueprintAplicarTipoDeEsquadria.ts`;
  - `utils/dxfModeloDaCamada.ts` (`camposDaAberturaPeloModelo`);
  - `utils/blueprintAtualizarPecasDoModelo.ts` (`ModeloParaAtualizar` + `materiais`, seguindo o override em
    `esquadria`).
- Testes: estender `__tests__/blueprintOpeningTypeGrupo.test.ts`, `__tests__/blueprintVariacoesDeEsquadria.test.ts`,
  `__tests__/blueprintAtualizarPecasDoModelo.test.ts`, `__tests__/dxfModeloDaCamada.test.ts` e o teste do aplicar tipo
  (`grep -ln comandosParaAplicarTipoNoModelo __tests__`).

**Interfaces:** consome `MateriaisDaEsquadria`. A coluna é `materiais jsonb NOT NULL DEFAULT '{}'`; o `mapear` lê
`{}` como `{}`.

- [ ] **Passo 1: Testes que falham.**
  - O serviço lê `materiais` e grava no upsert e no update.
  - `validarGrupo` com material e sem folhas devolve o motivo acima.
  - Aplicar o tipo copia `materiais` para `esquadria`.
  - `camposDaAberturaPeloModelo` leva `materiais`.
  - Atualizar peças: peça com o material antigo segue o novo; peça com material próprio fica.
- [ ] **Passo 2:** Rodar. Esperado: FAIL.
- [ ] **Passo 3:** Implementar e escrever a migration (`ADD COLUMN IF NOT EXISTS`, `COMMENT`).
- [ ] **Passo 4:** Aplicar com `npx supabase db query --linked -f <arquivo>` e conferir com
  `npx supabase db query --linked -o table "select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name='blueprint_opening_types' and column_name='materiais'"`.
  Esperado: `jsonb`, `NO`, `'{}'::jsonb`.
- [ ] **Passo 5:** Rodar os testes. Esperado: PASS. Commit `feat(planta): materiais por parte no cadastro e nas cópias do modelo`.

### Tarefa 5: Telas: pano no painel de folhas, materiais por parte no editor

**Arquivos:**
- Modificar:
  - `components/blueprint/PainelFolhas.tsx`;
  - `components/blueprint/EditorDeModeloDeEsquadria.tsx` (prop `materiais: readonly Material[]`);
  - `components/blueprint/TabelaDeModelosDeEsquadria.tsx` (repassa `materiais`);
  - `components/blueprint/BlueprintEditor.tsx` (`propsDosModelosDeEsquadria` passa `biblioteca.materiais`).
- Testes: `__tests__/components/PainelFolhas*.test.tsx` (`ls` antes; criar `PainelFolhasPano.test.tsx` se não houver),
  `__tests__/components/EditorDeModeloDeEsquadria.test.tsx`, `__tests__/components/TabelaDeModelosDeEsquadria.test.tsx`.

**Interfaces:** consome `panoDaFolha`, `panoDaBandeira`, `medidasDasPartes` (para saber quais partes existem) e
`SeletorDeMaterial` (`materiais`, `atual`, `onEscolher`, `onLimpar`, `ariaLabel`, `unidades`).

- [ ] **Passo 1: Testes que falham.**
  - PainelFolhas: cada folha tem o select `aria-label="Pano da folha N"`, com opções "Cego" e "Vidro", mostrando o
    padrão (porta de abrir → "Cego"). Trocar para Vidro chama `onConfiguracao` com `folhas[N-1].pano === 'VIDRO'`. Com
    bandeira, existe `aria-label="Pano da bandeira"`.
  - Editor:
    - a seção "Materiais por parte" mostra só as partes que as folhas do modelo produzem (porta de 1 folha cega sem
      bandeira → Marco e Folha; sem Vidro nem Travessa);
    - escolher um material para Marco grava `materiais.CAIXILHO` em TODAS as linhas de `onGravar`;
    - modelo com material e sem folhas deixa o Gravar desligado, com o title "Configure as folhas para orçar as
      partes".
  - Tabela: passa `materiais` ao editor.
- [ ] **Passo 2:** Rodar. Esperado: FAIL.
- [ ] **Passo 3:** Implementar.
  - Seção "Materiais por parte": uma linha por parte presente, com rótulos "Marco", "Folha", "Vidro" e "Travessa da
    bandeira".
  - `SeletorDeMaterial` com `unidades`: Marco `['m','un']`, Folha `['m²','un']`, Vidro `['m²','un']`, Travessa
    `['m','un']`.
- [ ] **Passo 4:** Rodar os testes e `bash scripts/check-ui-standard.sh` em PainelFolhas e no editor. Esperado: PASS e
  "Nenhuma violação".
- [ ] **Passo 5:** Commit `feat(planta): pano da folha e materiais por parte no editor de modelos`.

### Tarefa 6: Verificação e publicação

- [ ] Typecheck em segundo plano: `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck`. Esperado: exit 0.
- [ ] Suíte completa em segundo plano. Instáveis conhecidas (PainelVersoes, TelaWebhooks, BlueprintEditor,
  blueprintSobreposicaoUI) são confirmadas isoladas; `sindicoPortalDocumentosEdital` só falha localmente. Restaurar os
  snapshots que mudam só por EOL com `git checkout --`.
- [ ] Revisão final do branch inteiro (revisor novo, modelo mais capaz). Corrigir o que for Crítico ou Importante com
  teste antes.
- [ ] PR (rascunho), guarda do merge com todos os jobs verdes, `conferir-producao.sh`, fechar a frente e relatar ao
  usuário, incluindo as Rulings.
