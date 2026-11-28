# Áreas comuns e circulação vertical/horizontal em Torres e Unidades

## Pedido original

> incorporacao > empreendimento > torres e unidades: Faltam as áreas de circulação vertical e horizontal (áreas comuns). Como voce sugere implementar?

> Sessão: VS Code · 28/11/2026 ~19h

Proposta minha (resumo): reaproveitar `empreendimento_common_areas` (existe desde o módulo, vazia em produção,
sem tela — o `CommonAreaEditor.tsx` não é montado em lugar nenhum); separar circulação vertical × horizontal;
ligar a área ao pavimento-modelo (`floor_id`, multiplica pelas repetições); sub-aba nova "Áreas comuns";
devolver metragens da Planta numa etapa futura. Perguntei: rateio nas unidades (a) manual com diferença ou
(b) botão "Ratear nas unidades".

> as duas opções manualmente e rateio automatico

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 28/11 | Área comum da unidade: manual (a) ou rateio automático (b)? | As duas: continua editável à mão **e** existe o botão de rateio automático |

Decisões minhas (padrão, sem pergunta — corrigir se o usuário discordar):
- Rateio **proporcional à área privativa**, separado por escopo: área com torre → unidades daquela torre; área
  sem torre (lazer, portaria do empreendimento) → todas as unidades do empreendimento.
- Área comum **vendável** (`is_vendavel`) não entra no rateio.
- Unidade sem área privativa não recebe rateio (aviso nomeia quais).
- Arredondamento em 2 casas pelo **maior resto**: a soma rateada fecha exatamente com a cadastrada.
- O rateio **substitui** o `common_area` das unidades do escopo — por isso abre uma prévia antes → depois e só
  grava no "Aplicar". Depois disso cada unidade continua editável à mão.
- O rateio oficial (cartório) segue sendo o da NBR 12721; o botão é a estimativa comercial. A tela diz isso.
- Gravação pelo `updateUnit` existente (o mesmo do editar em lote do UnitEditor: histórico + propagação ao
  Comercial pelo gatilho) — sem RPC nova.

## Plano

### 1. Migration `supabase/migrations/aplicar_20271128996500_areas_comuns_circulacao.sql`
- `CIRCULACAO` → `CIRCULACAO_VERTICAL` e `CIRCULACAO_HORIZONTAL` no CHECK (UPDATE do valor antigo para
  horizontal antes, por segurança — hoje 0 linhas).
- `floor_id uuid NULL REFERENCES empreendimento_floors(id) ON DELETE SET NULL` + índice.
- Sem policy nem função nova (a policy `org_access_empr_common_areas` já cobre a coluna).
- **Pronto quando:** aplicada no remoto (o usuário aplica — escrita por `db query -f` é barrada no auto mode) e
  `pg_get_constraintdef` mostra as duas categorias novas e a coluna existe.

### 2. `types/empreendimento.ts` + `services/empreendimentoService.ts`
- `CommonAreaCategory` com as duas categorias; `floor_id` no tipo e em `COMMON_AREA_COLS`; `updateCommonArea`
  (falta no serviço) com registro no histórico.
- **Pronto quando:** `tsc` sem erro nos arquivos tocados e nenhum uso de `'CIRCULACAO'` de área comum sobra
  (`git grep` — os `CIRCULACAO` da Planta são outro enum, `uso`/`zona`, e ficam).

### 3. `utils/empreendimentoAreasComuns.ts` (novo, puro) + teste `__tests__/empreendimentoAreasComuns.test.ts`
- `areaTotalDaAreaComum(area, pavimentos)` = área × repetições do pavimento-modelo.
- `ratearAreasComuns(areas, torres+unidades, pavimentos)` → por unidade: antes, depois; avisos (unidades sem
  privativa, escopo sem unidade para receber).
- **Pronto quando:** teste cobre: proporcional, maior resto fecha a soma, torre × empreendimento, vendável fora,
  repetição do pavimento, unidade sem privativa, escopo vazio.

### 4. `utils/blueprintEstudoDoEmpreendimento.ts`
- Área com `floor_id` entra em CADA andar repetido do pavimento-modelo (antes: só `floor` inteiro).
- **Pronto quando:** teste novo no teste existente do arquivo mostra N ambientes declarados para um pavimento
  repetido N vezes.

### 5. `components/empreendimento/AreasComunsSecao.tsx` (substitui o `CommonAreaEditor.tsx` órfão, que sai)
- Seletor de escopo (cada torre + "Empreendimento (sem torre)"); totais por categoria ACIMA da tabela (cadastrada
  × soma do `common_area` das unidades); tabela agrupada por pavimento; atalhos Hall, Corredor, Escada,
  Elevador, Shaft; criar/editar em Sheet; botão "Ratear nas unidades" → Sheet com prévia antes → depois.
- Padrão do guia (REGRA #1): ler `docs/ui_ux_guia_unificado.md` inteiro e `UI_PATTERNS.md` antes;
  `check-ui-standard.sh` no arquivo depois.
- **Pronto quando:** `check-ui-standard.sh` exit 0; teste do componente (criar, rateio com prévia e aplicar).

### 6. `components/empreendimento/TowerEditor.tsx`
- Sub-aba nova "Áreas comuns" (só com o empreendimento em mãos); depois de ratear, recarrega as unidades (total
  geral da aba Unidades bate).
- **Pronto quando:** teste do TowerEditor abre a sub-aba; conferência no app local com um empreendimento real.

## Estado
- [x] 1 migration — APLICADA no remoto (28/11, pelo usuário) e conferida. Renomeada 990000 → 995000 → 996500 (2ª colisão: `aplicar_20271128995000_alcada_obra_pedido_organizacao`, #819): colidiu com
  `aplicar_20271128990000_tour_aprovacao` (outra frente); cabeçalho registra o nome antigo. Antes: escrita e ENSAIADA no remoto com ROLLBACK (CHECK novo + `floor_id uuid` conferidos; banco
  conferido intacto depois). **Falta aplicar** — e tem de ser ANTES do merge: `getById` do empreendimento lê
  `listCommonAreas` (com `floor_id`) e abrir qualquer empreendimento falharia.
- [x] 2 tipos + serviço (`updateCommonArea` novo; duplicar empreendimento leva o `floor_id` pelo mapa de pavimentos)
- [x] 3 utilitário de rateio + teste (11 casos)
- [x] 4 estudo NBR com `floor_id` (teste novo no arquivo existente)
- [x] 5 seção Áreas comuns (`CommonAreaEditor.tsx` órfão removido) + `__tests__/components/AreasComunsSecao.test.tsx`
- [x] 6 sub-aba no TowerEditor + teste em `TowerEditorSubAbas.test.tsx`
- [x] conferência no app real (Garden Cambuhy, só leitura): sub-aba, totais, rateio desligado com motivo, torres e pavimentos no formulário, sem erro de página

Provas da frente: `tsc` rc=0 (heap 12 GB); `check-ui-standard.sh` rc=0 nos 2 componentes; 4 arquivos de teste
(34 casos) + 12 de travas/TowerEditor (80 casos) verdes.

## Verificação
App local: empreendimento com torre e pavimento tipo repetido → cadastrar hall (horizontal) e escada
(vertical) no tipo → total = área × repetições → Ratear → prévia → Aplicar → aba Unidades: área comum das
unidades somada = cadastrada. Editar uma unidade à mão continua funcionando.

Fora deste plano: devolver as metragens de circulação desenhadas na Planta / Prédio pelo Empreendimento para a
tabela (etapa futura, anotada).
