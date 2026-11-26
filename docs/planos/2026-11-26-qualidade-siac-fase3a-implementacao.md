# Qualidade SiAC — Fase 3a: plano de implementação (FVM no recebimento + NF e lote)

> **Para quem executa:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans, tarefa por tarefa. Passos com checkbox (`- [ ]`).

## Pedido original

> **26/11/2026** — "resolver pendencias e iniciar fase 3"
>
> Sessão: `c3015bbd-c4c3-4c7d-9bca-95fa2943cdac` · desenho da 3a aprovado com "aprovado" em 26/11.

Decisões do usuário (tabela completa no desenho): a ficha entra no "Checkout de Obra" ("opção A");
reprovado = devolvido **ou** retido aguardando decisão, quem recebe escolhe ("3"); material **com
ficha** trava o recebimento, quem confirma preenche sem permissão extra ("1"); comprador marca no
pedido e o recebedor completa sem desmarcar ("3"); recebimento numa operação só + NC da fase 2
generalizada ("opção A"); compra sem nota sai com justificativa ("1").

**Goal:** item de material controlado com ficha não fecha o recebimento sem ficha, NF (ou "sem nota"
justificado) e lote — na tela e no banco; reprovado vira devolvido ou retido com NC; a Qualidade trata
a NC de recebimento, decide o retido e conta materiais no painel.

**Architecture:** o recebimento passa a ser gravado por UMA RPC (`SECURITY INVOKER`, a RLS de
comprador continua valendo) que grava recibo, itens, dados de qualidade, respostas da ficha,
divergências, NC e status/versão do pedido numa transação; um gatilho de verificação **adiada**
repete a trava no fim da transação (insert direto também esbarra). Os dados de qualidade do item
ficam numa tabela própria (o fornecedor lê `purchase_receipt_items` e não pode ver ficha, lote,
retido). A NC da fase 2 passa a aceitar item de recebimento como origem.

**Tech Stack:** React + TypeScript + Vite, Supabase (Postgres/RLS/PostgREST), Vitest + Testing Library.

**Spec:** `docs/planos/2026-11-25-qualidade-siac-pbqph.md`, seção "## Fase 3a — desenho". Ler junto
(e "## Fase 2 — desenho" para NC, SGQ e permissões).

## Global Constraints

- REGRAS OBRIGATÓRIAS de `CLAUDE.md` (#1 UI, #4 Sheet, #5 org do topo, #6 plano vivo, #7 migration, #8 frente/deploy).
- Banco: **nunca** `supabase db push`; migrations aplicadas **pelo usuário** com `npx supabase db query --linked -f <arquivo>` (o modo automático barra); prefixos `aplicar_2027112690xxxx` conferidos livres antes (`ls supabase/migrations | sed 's/^aplicar_//' | cut -c1-14 | sort | tail`). Função nova: `REVOKE EXECUTE … FROM PUBLIC, anon` + `GRANT … TO authenticated` **literal**; DEFINER com `SET search_path = public, pg_temp` e autorização dentro; tabela nova com RLS e `REVOKE TRUNCATE, REFERENCES, TRIGGER … FROM authenticated`. Migration idempotente (`IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP … IF EXISTS`), `SET lock_timeout='3s'`.
- Organização do pedido = `purchase_orders.organization_id` (26 de 26 preenchidos). SGQ = `_qualidade_sgq_da_org(org do pedido)`; lista de materiais, fichas e decisão do retido são do SGQ.
- Trava = item do recebimento cujo `controlled_item_id` aponta para material com `checklist_template_id` não nulo. Material marcado **sem** ficha: grava a marca, não pede nada.
- "Cumprido" na ficha de material = `conforme`, ou `nao_aplicavel` com observação não vazia; `nao_conforme` exige quantidade reprovada > 0 e destino. Itens da ficha = todos os `oe_checklist_items` **ativos** do modelo (o portão `gate` não se aplica a material).
- Quantidades: `quantity_received` = física. Conta como recebido = `quantity_received − devolvido − retido sem decisão` (aceito com restrição conta). Uma função só no TS (`utils/recebidoPorItem.ts`) para 3-Way Match, saldo do modal e telas.
- Decidir retido exige `canReleaseQualitySystem` na organização **dona do material controlado** (`_qualidade_pode(item.organization_id, 'canReleaseQualitySystem')`); muda só o destino (uma vez) e a divergência; **não** muda status do pedido nem dispara e-mail/financeiro/eventos.
- Fornecedor (`purchase_order_is_supplier`) não lê dados de qualidade, respostas, NC; vê a divergência `Devolvida` como vê as outras.
- Rótulos exatos: "Material controlado", "Conferir", "Nota fiscal", "Sem nota fiscal", "A granel, sem lote", "+ outro lote", "Devolvido", "Retido aguardando decisão", "Decidir", "Devolver", "Aceitar com restrição", "Não conformidades".
- UI: campos h-9, rótulo sem caixa alta (inclusive nos botões do `OrderReceiptModal` que forem tocados), botão desligado diz o motivo em `title` alcançável, `Sheet` irmão (nunca aninhado), nada abaixo de tabela, `useConfirm`/toast (nada de `alert`/`confirm` nativo nos arquivos tocados).

## Review Focus

1. **Dois itens do pedido com o mesmo código e descrição** (o `code` repete e é livre): a marca do comprador é conferida pela **posição** do item (`order_item_index`), não pelo código (Tasks 1–2, 5).
2. **Reposição depois de devolver:** o segundo "Receber" parte do saldo; linhas já aceitas não pedem ficha de novo; o 3-Way Match não soma em dobro nem conta o devolvido (Tasks 3, 5).
3. **Pedido antigo, sem marca, de material que hoje tem ficha:** o recebedor vê a sugestão; marcando, a trava vale; o banco aceita sem marca (decisão: o comprador marca, o recebedor completa) (Tasks 2, 5).
4. **CONFLICT de versão do pedido no meio do recebimento:** nada fica gravado — nem recibo, nem NC, nem divergência (Task 2).
5. **Fornecedor logado abrindo o pedido recebido:** não vê lote, ficha, retido, restrição nem NC (Tasks 1, 5).

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/aplicar_20271126900000_qualidade_fase3a_estrutura.sql` (novo) | colunas do recibo, tabela de qualidade do item, respostas + histórico, NC com origem de recebimento, RLS, imutabilidade |
| `supabase/migrations/aplicar_20271126910000_qualidade_fase3a_regras.sql` (novo) | RPC `confirmar_recebimento`, gatilho adiado da trava, RPC `quality_decidir_retido`, RPC do painel de materiais |
| `types/supplyChain.ts`, `types/qualidadeSiac.ts`, `types/operational-control.ts` | tipos novos |
| `services/orderService.ts`, `services/receiptService.ts` | recebimento pela RPC; efeitos depois (e-mail, financeiro, eventos) extraídos de `updateOrder` |
| `services/qualidadeSiacService.ts`, `utils/qualidadeSiac.ts`, `utils/recebidoPorItem.ts`, `services/matchService.ts` | materiais do pedido, sugestão, saldo, contagem, NC da Qualidade, decisão |
| `components/SupplyChainOrderForm.tsx`, `components/SupplyChainOrderDetails.tsx` | campo "Material controlado" no item |
| `components/OrderReceiptModal.tsx`, `components/qualidade/FichaMaterialSheet.tsx` (novo) | Checkout de Obra com saldo, NF, marca, Conferir |
| `components/qualidade/*` (`ItemControladoSheet`, `PainelDoNivel`, `QualidadeModule`, `NaoConformidades.tsx` novo) | ficha do material, painel, aba de NC e retidos |

---

### Task 1: Migration de estrutura

**Files:** Create `supabase/migrations/aplicar_20271126900000_qualidade_fase3a_estrutura.sql` · Test: `__tests__/segurancaMigrations.test.ts`, `__tests__/migrationsPrefixo.test.ts`

**Interfaces — Produces (banco):**
- `purchase_receipts`: `recebido_por uuid DEFAULT auth.uid()`, `nota_fiscal text`, `sem_nota boolean NOT NULL DEFAULT false`, `sem_nota_justificativa text`; CHECK `NOT sem_nota OR btrim(coalesce(sem_nota_justificativa,'')) <> ''`.
- `purchase_receipt_items.order_item_index int` (posição 0-based em `purchase_orders.items`); `issue` CHECK passa a aceitar `'devolvido'`.
- `purchase_receipt_item_quality` (1:1 com `purchase_receipt_items`, PK `receipt_item_id` FK **RESTRICT**): `controlled_item_id uuid NOT NULL` → `quality_controlled_items`, `lote text`, `sem_lote boolean NOT NULL DEFAULT false`, `validade date`, `ficha_resultado text CHECK IN ('aprovado','reprovado','sem_ficha')`, `quantidade_reprovada numeric NOT NULL DEFAULT 0 CHECK >= 0`, `destino text CHECK IN ('devolvido','retido','aceito_restricao')`, `problema text`, `restricao text`, `decidido_por uuid`, `decidido_em timestamptz`, `procedimento_revisao text`, `created_at`; CHECKs: reprovado ⇔ `quantidade_reprovada > 0` e `destino` não nulo e `problema` não vazio; `aceito_restricao` ⇒ `restricao` não vazia; `sem_ficha` ⇒ sem destino. RLS: SELECT/INSERT por `purchase_order_is_buyer(order do recibo)`; **sem** UPDATE/DELETE para `authenticated` (decisão só pela RPC).
- `purchase_receipt_item_checks` (respostas da ficha): `id`, `receipt_item_id` → item (RESTRICT), `checklist_item_id` → `oe_checklist_items` (RESTRICT), `response_status CHECK IN ('conforme','nao_conforme','nao_aplicavel')`, `notes`, cópia `item_descricao`, `item_criterio`, `item_metodo`, `respondido_por uuid DEFAULT auth.uid()`, `respondido_em timestamptz DEFAULT now()`; UNIQUE (`receipt_item_id`, `checklist_item_id`); gatilho BEFORE INSERT copia descrição/critério/método do item. RLS como a tabela acima; sem UPDATE/DELETE — a ficha é gravada uma vez, na confirmação, e não se edita.
- Imutabilidade: recibo que tem linha em `purchase_receipt_item_quality` não se apaga nem muda de pedido; seus itens e a linha de qualidade não se apagam (gatilho BEFORE DELETE, padrão `qualidade_bloqueia_exclusao_direta` da fase 2); a FK `purchase_receipts.order_id ON DELETE CASCADE` não pode levar registro de qualidade junto (gatilho ou RESTRICT nas tabelas novas).
- `non_conformances`: `work_order_id` DROP NOT NULL; + `receipt_item_id uuid` → `purchase_receipt_items` (RESTRICT), `organization_id uuid` → `organizations`, `supplier_id uuid` (do pedido); CHECK `num_nonnulls(work_order_id, receipt_item_id) = 1`; gatilho BEFORE INSERT preenche `organization_id` (da OE ou do pedido) e `supplier_id`, e `controlled_item_id` a partir da linha de qualidade; o gatilho `trg_non_conformances_servico_controlado` da fase 2 passa a tratar as duas origens (não muda de origem num UPDATE).
- RLS de `non_conformances`: a policy atual pela OE **ou** `organization_id IN (SELECT minhas_orgs_membro())` para NC de recebimento (o fornecedor não é membro → não lê). `non_conformance_history`: `work_order_id` DROP NOT NULL, + `receipt_item_id`, policy equivalente; gatilhos de histórico da fase 2 gravam as duas origens.

- [ ] **Step 1:** conferir prefixo livre; `SELECT count(*) FROM non_conformances WHERE work_order_id IS NULL` = 0.
- [ ] **Step 2:** escrever a migration (guarda no topo como a fase 2: exige as migrations 26100000–26140000 aplicadas).
- [ ] **Step 3:** `npx vitest run __tests__/segurancaMigrations.test.ts __tests__/migrationsPrefixo.test.ts` → PASS.
- [ ] **Step 4:** o usuário aplica 2× (idempotente) → sem erro.
- [ ] **Step 5: prova com sessão real** (`BEGIN … ROLLBACK`, casos numa tabela temporária, um `SELECT` final): fornecedor do pedido não lê `purchase_receipt_item_quality`, `purchase_receipt_item_checks` nem a NC; comprador lê; NC com OE **e** item → 23514; NC de recebimento ganha `organization_id`/`supplier_id`; apagar item de recebimento com qualidade → recusado; apagar o pedido com recibo de qualidade → recusado; `sem_nota` sem justificativa → 23514; reprovado sem destino → 23514. Nada fica no banco.
- [ ] **Step 6: Commit** `feat(qualidade): estrutura da fase 3a (FVM, lote, NF, NC de recebimento)`

### Task 2: Migration de regras (recebimento numa operação, trava, decisão, painel)

**Files:** Create `supabase/migrations/aplicar_20271126910000_qualidade_fase3a_regras.sql` · Test: os de migration + `__tests__/qualidadeFase3aMigration.test.ts` (novo, trava de texto: REVOKE/GRANT, DEFERRABLE, `search_path`)

**Interfaces — Consumes:** Task 1; `_qualidade_sgq_da_org`, `_qualidade_pode` (fase 2). **Produces (banco):**
- `confirmar_recebimento(p_order_id uuid, p_version int, p_recibo jsonb) RETURNS uuid` — `SECURITY INVOKER`. `p_recibo`: `{status, notes, photo_path, nota_fiscal, sem_nota, sem_nota_justificativa, itens: [{order_item_index, order_item_code, description, unit, quantity_ordered, quantity_received, issue, notes, qualidade?: {controlled_item_id, lote, sem_lote, validade, ficha_resultado, quantidade_reprovada, destino, problema, respostas: [{checklist_item_id, response_status, notes}]}}]}`. Ordem: confere `version` do pedido (`FOR UPDATE`; diferente → `RAISE` 'CONFLICT: …' ERRCODE `40001`); insere recibo, itens, qualidade, respostas; divergência por item com falta/avaria (como `discrepancyService.createFromReceiptItems` hoje) e uma `Devolvida` por devolvido; NC (`description` = problema, `severity` 'moderate', `status` 'open') por reprovado; atualiza `purchase_orders` (`status`: devolvido/retido/falta/avaria → `Divergência`, senão o que veio; `received_at` se nulo, `receipt_notes`, `version+1`, `status_updated_at`). Devolve o id do recibo.
- Gatilho de verificação **adiada** `CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED AFTER INSERT ON purchase_receipt_items` (e em `purchase_receipt_item_quality`): (a) se `purchase_orders.items[order_item_index]->>'controlled_item_id'` não é nulo, a linha de qualidade existe com o **mesmo** `controlled_item_id` (senão 23514 "Item marcado como material controlado no pedido"); (b) se o material tem ficha: `ficha_resultado` ≠ `sem_ficha`, lote ou `sem_lote`, todo item ativo obrigatório do modelo respondido e cumprido ou `nao_conforme`, `reprovado` ⇔ há `nao_conforme`, e o recibo tem `nota_fiscal` não vazia ou `sem_nota` (23514 com mensagem em português). `controlled_item_id` tem de ser do SGQ da org do pedido (42501).
- `quality_decidir_retido(p_receipt_item_id uuid, p_destino text, p_restricao text) RETURNS void` — `SECURITY DEFINER`: o chamador é membro da org do pedido; `_qualidade_pode(org do material, 'canReleaseQualitySystem')` (42501); destino atual = `retido` (senão 22023); `p_destino IN ('devolvido','aceito_restricao')`; restrição obrigatória para aceitar; grava `decidido_por/em` (GUC `qualidade.via_rpc` liberando o UPDATE barrado); `devolvido` cria a divergência `Devolvida`. Não toca `purchase_orders`.
- `quality_recebimentos_conferidos_do_sgq(p_sgq uuid) RETURNS TABLE (controlled_item_id uuid, conferido_em timestamptz, obra_em_andamento boolean, aceito boolean)` — DEFINER, mesma autorização e mesmo filtro de SGQ **atual** da RPC da #775 (`aplicar_20271126140000_qualidade_painel_por_sgq.sql`); `aceito` = `ficha_resultado='aprovado'` ou `destino='aceito_restricao'`; só linhas de material com ficha.
- REVOKE/GRANT literal em todas.

- [ ] **Step 1:** escrever (prefixo conferido). **Step 2:** testes de migration → PASS; o usuário aplica 2×.
- [ ] **Step 3: prova com sessão real** (`BEGIN … ROLLBACK`): material sem ficha marcado → passa sem ficha; com ficha e sem respostas → 23514; sem NF e sem `sem_nota` → 23514; item marcado no pedido e recebido sem marca (pela RPC **e** por insert direto em `purchase_receipt_items`) → 23514; dois itens de mesmo código, só o 2º marcado → a conferência vale para o índice certo; `nao_conforme` + devolvido → divergência `Devolvida` + NC com fornecedor + pedido `Divergência`; versão errada → CONFLICT e **0** linhas novas em recibo/itens/qualidade/divergência/NC; fornecedor chamando a RPC → recusado pela RLS; decidir retido sem `canReleaseQualitySystem` → 42501; com a permissão → aceito com restrição grava quem/quando e não muda o pedido; decidir de novo → 22023; painel: membro só da Alpa vê o recebimento da Garden; org que não aponta → não conta.
- [ ] **Step 4: Commit** `feat(qualidade): recebimento numa operação, trava da FVM e decisão do retido`

### Task 3: Tipos, services e regras puras

**Files:** Modify `types/supplyChain.ts`, `types/qualidadeSiac.ts`, `types/operational-control.ts`, `services/orderService.ts`, `services/receiptService.ts`, `services/matchService.ts`, `services/qualidadeSiacService.ts`, `utils/recebidoPorItem.ts`, `utils/qualidadeSiac.ts` · Test: `__tests__/recebidoPorItem.test.ts`, `__tests__/qualidadeSiacRegras.test.ts`, `__tests__/qualidadeSiacService.test.ts`, `__tests__/orderServiceRecebimento.test.ts` (novo — conferir nome livre)

**Interfaces — Produces:**
- `PurchaseOrderItem.controlledItemId?: string | null` (e `avulso?: boolean`, que já existe no jsonb).
- `QualidadeDoItemRecebido { controlledItemId; lote; semLote; validade; fichaResultado: 'aprovado'|'reprovado'|'sem_ficha'; quantidadeReprovada; destino: 'devolvido'|'retido'|'aceito_restricao'|null; problema; restricao; decididoPor; decididoEm; respostas: RespostaFichaMaterial[] }`; `ReceiptItem` ganha `orderItemIndex` e `qualidade?: QualidadeDoItemRecebido`; `Receipt` ganha `notaFiscal`, `semNota`, `semNotaJustificativa`, `recebidoPor`.
- `NonConformance` ganha `receiptItemId`, `organizationId`, `supplierId`, `workOrderId: string | null`.
- `utils/recebidoPorItem.ts`: `recebidoPorItem` passa a descontar `devolvido` e `retido` sem decisão (recebe a qualidade da linha); `saldoPorItem(itensDoPedido, recebidos): number[]` = `max(0, pedido − recebido que conta)`. `matchService` lê a qualidade junto.
- `orderService.confirmOrderReceipt` chama `receiptService.confirmar(orderId, version, recibo)` (→ RPC) e depois `orderService.aposMudarStatus(pedidoRelido, statusAnterior)` — **extraído** de `updateOrder` (e-mail ao fornecedor, `notification_log`, `syncOrderToFinance`, eventos de processo), sem mudar o que `updateOrder` faz para os outros chamadores. Foto continua subindo antes (bucket `receipts`), caminho vai no payload.
- `qualidadeSiacService.materiaisParaPedido(orgDoPedido: string): Promise<ItemControlado[]>` (ativos do SGQ, tipo MATERIAL, com `checklist_template_id` e códigos); `fichaDoMaterial(controlledItemId): Promise<OeChecklistItem[]>` (ativos); `sugestoesDeRecebimentos(orgDoPedido): Promise<Array<{ code: string|null; description: string; controlledItemId: string }>>` (linhas de qualidade anteriores das orgs que o usuário lê); `recebimentosConferidos(sgq)` → RPC (fallback como a #775: só PGRST202 ou 42883 que cite a RPC); `decidirRetido(receiptItemId, destino, restricao?)`; `ncsDaQualidade(sgq): Promise<NonConformance[]>` (OE e recebimento das orgs que apontam para o SGQ que o usuário lê).
- `utils/qualidadeSiac.ts`: `sugerirMaterial(item: { code?: string|null; description: string }, materiais: ItemControlado[], anteriores: Array<{code; description; controlledItemId}>): ItemControlado | null` (código do item nos códigos do material; senão mesmo código ou mesma descrição normalizada já marcados antes; senão `null`); `contarMateriais(conferidos, itens): { aplicados; emObra }` (aplicado = material ativo com procedimento que conta e ≥1 `aceito`); `fichaMaterialCompleta(itensDaFicha, respostas, dados): string[]` — motivos em português, vazio = completa (mesma regra do gatilho).

- [ ] **Step 1: testes que falham:** `recebidoPorItem` com 200 recebidos, 20 devolvidos e 10 retidos sem decisão → 170; retido aceito com restrição → conta; `saldoPorItem` depois de devolução → saldo 20; `sugerirMaterial` por código, por descrição anterior, `null` sem nada; `fichaMaterialCompleta` sem lote, sem NF, N/A sem observação, `nao_conforme` sem destino → motivos; completa → `[]`; `confirmOrderReceipt` chama a RPC uma vez e `aposMudarStatus` só depois do sucesso; CONFLICT da RPC → erro com prefixo `CONFLICT` e nenhum efeito.
- [ ] **Step 2:** → FAIL. **Step 3:** implementar. **Step 4:** → PASS; `npm run typecheck` (grep `error TS` = 0).
- [ ] **Step 5: Commit** `feat(qualidade): tipos, services e regras da fase 3a`

### Task 4: Pedido — "Material controlado" no item

**Files:** Modify `components/SupplyChainOrderForm.tsx`, `components/SupplyChainOrderDetails.tsx` · Test: `__tests__/components/PedidoMaterialControlado.test.tsx` (novo)

**Interfaces — Consumes:** `materiaisParaPedido`, `sugestoesDeRecebimentos`, `sugerirMaterial`. Organização = a do pedido (no formulário novo, a do `useOrgContext`, REGRA #5).

- Cada item ganha o campo "Material controlado" (select pesquisável, opcional, h-9) na tabela de itens do formulário e na edição de item do detalhe; vem preenchido pela sugestão (marcado como sugestão até o comprador confirmar); item marcado mostra o selo "controlado". Sem materiais no SGQ → o campo não aparece.
- Gravar leva `controlledItemId` no jsonb. Editar item de pedido já recebido não muda a marca de linhas já recebidas (o banco conferiu na hora).

- [ ] **Step 1: testes que falham:** item com código ligado a material → sugestão aparece; confirmar grava `controlledItemId`; SGQ sem materiais → campo ausente; organização vem do `useOrgContext`. **Step 2–4:** FAIL → implementar → PASS + typecheck + `bash scripts/check-ui-standard.sh` nos dois arquivos (violações que já existiam ficam registradas, não corrigidas).
- [ ] **Step 5: Commit** `feat(compras): item do pedido marca material controlado`

### Task 5: Checkout de Obra — saldo, NF, marca e Conferir

**Files:** Modify `components/OrderReceiptModal.tsx`; Create `components/qualidade/FichaMaterialSheet.tsx` · Test: `__tests__/components/OrderReceiptModalFvm.test.tsx` (novo)

**Interfaces — Consumes:** Task 3 (`saldoPorItem`, `fichaMaterialCompleta`, `fichaDoMaterial`, `sugerirMaterial`, `confirmOrderReceipt`), `receiptService.listByOrder`.

- Linhas partem do **saldo** (recibos anteriores); linha sem saldo aparece só leitura ("aceito no recebimento #n").
- "Nota fiscal" (texto, sugerida pelo número da NF-e ligada ao pedido — posições 26–34 da `access_key`) ou "Sem nota fiscal" com justificativa; só exigidos quando há material com ficha.
- Item marcado pelo comprador: selo + "Conferir" (sem trocar/desmarcar). Item sem marca com sugestão: "marcar?" (o recebedor confirma).
- "Conferir" abre `FichaMaterialSheet` **irmão** do modal: lote / "A granel, sem lote", validade, cada item da ficha (descrição, critério, método, conforme / não conforme / não aplicável + observação), e com algum não conforme: quantidade reprovada, "Devolvido" / "Retido aguardando decisão", problema. "+ outro lote" divide a linha (soma ≤ saldo).
- "Confirmar recebimento" desligado com o motivo (`fichaMaterialCompleta` + NF) em `title` alcançável; erro do banco mostrado em toast; CONFLICT → toast "Pedido foi modificado por outro usuário. Feche e recarregue a página." (troca o `alert` atual).
- Membro sem leitura da ficha (não é membro do SGQ) → "Conferir" desligado: "A ficha é do sistema da qualidade da {org} — peça acesso a ela".

- [ ] **Step 1: testes que falham:** material sem ficha → confirma sem pedir nada; com ficha → botão desligado com o motivo até lote, respostas e NF; "Sem nota fiscal" sem justificativa → desligado; não conforme sem destino → desligado; devolvido de 20 em 200 → payload com `quantidade_reprovada 20`, `destino 'devolvido'`; segundo recebimento depois de devolução → linha com saldo 20, a aceita só leitura; item marcado não tem como desmarcar; dois lotes somando além do saldo → desligado. **Step 2–4:** FAIL → implementar → PASS + typecheck + `check-ui-standard`.
- [ ] **Step 5: Commit** `feat(qualidade): ficha de material no Checkout de Obra`

### Task 6: Qualidade — ficha do material, painel, Não conformidades e retidos

**Files:** Modify `components/qualidade/ItemControladoSheet.tsx`, `components/qualidade/PainelDoNivel.tsx`, `components/qualidade/QualidadeModule.tsx`, `components/qualidade/ListaControlada.tsx`; Create `components/qualidade/NaoConformidades.tsx` · Test: `__tests__/components/QualidadeModule.test.tsx`, `__tests__/components/QualidadeNaoConformidades.test.tsx` (novo)

**Interfaces — Consumes:** Task 3; `workOrderService.encerrarNC`, `registrarEficacia`, `listarHistoricoNC` (fase 2 — passam a funcionar com NC sem OE); `podeLiberarQualidade`.

- `ItemControladoSheet`: "Criar ficha"/"Editar ficha" também para MATERIAL (mesmo editor do Controle Operacional, `somenteTemplateId`).
- Painel: materiais deixam o "começa na fase 3" e mostram "com registro: N (meta M) · em obra em andamento: N (meta M)" por `contarMateriais`; erro por organização como na #775.
- Aba "Não conformidades": topo = retidos aguardando decisão com "Decidir" (Sheet: "Devolver" / "Aceitar com restrição" + restrição; desligado com `MOTIVO_SEM_LIBERACAO` sem a permissão); tabela de NC (origem OE ou recebimento, material/serviço, fornecedor, status, eficácia). NC de recebimento abre Sheet com causa, ação corretiva, foto, eficácia e histórico (reaproveitar o formulário de `OperacionalNC.tsx` extraindo o que for preciso — **um lugar só** por origem); NC de OE leva à OE.

- [ ] **Step 1: testes que falham:** Sheet do material mostra "Criar ficha"; painel com 1 recebimento aceito em obra "Em andamento" → números de materiais; retido → "Decidir" desligado sem permissão com o motivo, ligado com; decidir chama `decidirRetido`; NC de recebimento encerra com causa+ação e registra eficácia; NC de OE só leva à OE. **Step 2–4:** FAIL → implementar → PASS + typecheck + `check-ui-standard`.
- [ ] **Step 5: Commit** `feat(qualidade): ficha de material, painel de materiais e aba Não conformidades`

### Task 7: Verificação na tela e publicação

- [ ] **Step 1:** suíte dos arquivos tocados + 4 guards (`check-org-selector-guard`, `check-project-classification`, `check-system-projects`, `check-xss-sinks`) + typecheck.
- [ ] **Step 2: tela** (app local da frente, sessão do usuário, Playwright headless com o perfil `perfil-qualidade-siac`): critérios 1–8 do desenho com um pedido de teste da Alpa e um da Garden; anotar cada um na tabela de "Estado".
- [ ] **Step 3:** limpar os dados de teste com ok do usuário (registro de qualidade não se apaga pela tela — transação como postgres com gatilhos desligados só dentro dela).
- [ ] **Step 4:** PR, merge só com todos os jobs verdes, `bash scripts/conferir-producao.sh "Retido aguardando decisão"`, fechar a frente, atualizar "Estado" e a memória.

## Estado

- [ ] Task 1 · [ ] Task 2 · [ ] Task 3 · [ ] Task 4 · [ ] Task 5 · [ ] Task 6 · [ ] Task 7
