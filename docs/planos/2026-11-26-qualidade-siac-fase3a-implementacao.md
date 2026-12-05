# Qualidade SiAC — Fase 3a: plano de implementação (FVM no recebimento + NF e lote)

> **Para quem executa:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans, tarefa por tarefa. Passos com checkbox (`- [ ]`).
>
> **Reescrito em 04/12** sobre o recebimento refeito em 27–28/11 (#797/#799/#801/#804). A versão de
> 26/11 (RPC `confirmar_recebimento` própria) não serve mais: `authenticated` não grava recebimento e
> já existe a gravação única Edge → núcleo.

## Pedido original

> **26/11/2026** — "resolver pendencias e iniciar fase 3"
>
> **04/12/2026** — "antes de iniciar o plano, verifique novamente pois outras sessoes fizeram inumeras alterações"
>
> Sessão: `c3015bbd-c4c3-4c7d-9bca-95fa2943cdac` · desenho da 3a aprovado com "aprovado" em 26/11;
> revisão de 04/12 com as respostas do usuário (tabela de decisões do desenho).

Decisões do usuário: ficha no recebimento do pedido ("opção A"); reprovado = devolvido **ou** retido,
quem recebe escolhe ("3"); material **com ficha** trava, quem confere preenche sem permissão extra ("1");
comprador marca, recebedor completa sem desmarcar ("3"); compra sem nota com justificativa ("1");
devolvido segue a escolha da falta ("Mesma escolha da falta"); retido deixa o pedido aberto ("Fica
aberto"); link do celular não confere item com ficha ("Não: só app logado").

**Goal:** item de material controlado com ficha só é recebido com ficha, NF (ou "sem nota"
justificado) e lote — no computador e no celular logado, conferido no núcleo do banco; reprovado vira
devolvido ou retido com NC; a Qualidade trata a NC de recebimento, decide o retido e conta materiais.

**Architecture:** a FVM entra no caminho único que já existe — regra pura `lib/recebimento.ts`
(usada pela tela e pela Edge), validação em `supabase/functions/pedido-recebimento/regras.ts`, Edge
`pedido-recebimento`, núcleo SQL `_recebimento_registrar_core` (DEFINER, ator explícito) que grava e
**reconfere** a ficha, a marca e a NF na mesma transação. Leitura da ficha pelo núcleo de abrir
(`_recebimento_abrir_de`). Dados de qualidade em tabelas próprias (o fornecedor lê
`purchase_receipt_items`). A NC da fase 2 passa a aceitar item de recebimento como origem.

**Tech Stack:** React + TypeScript + Vite, Supabase (Postgres/RLS/PostgREST, Edge Functions Deno), Vitest + Testing Library.

**Spec:** `docs/planos/2026-11-25-qualidade-siac-pbqph.md`, seção "## Fase 3a — desenho" — **a caixa
"Revisão de 04/12" prevalece** sobre o texto de 26/11. Ler junto `docs/planos/2026-11-27-recebimento-mobile.md`
(regra e núcleo do recebimento) e "## Fase 2 — desenho" (NC, SGQ, permissões).

## Global Constraints

- REGRAS OBRIGATÓRIAS de `CLAUDE.md` (#1 UI, #4 Sheet, #5 org do topo, #6 plano vivo, #7 migration, #8 frente/deploy, #9 acesso total = superadmin).
- **Recebimento grava só pelo núcleo** (`_recebimento_registrar_core`, chamado pela Edge). Nada de RPC paralela nem INSERT do cliente em `purchase_receipts`/`_items`/tabelas novas de qualidade/NC de recebimento. Uma regra, dois chamadores: o que a tela mostra como motivo é a mesma função pura que a Edge aplica; o núcleo reconfere em SQL.
- Banco: **nunca** `supabase db push`; migrations aplicadas **pelo usuário** (`npx supabase db query --linked -f <arquivo>`); prefixos **depois de `20271203900000`** conferidos livres na hora com a lista completa (`ls supabase/migrations | sed 's/^aplicar_//' | cut -c1-14 | sort | tail -15`). Função recriada: `DROP FUNCTION` da assinatura antiga + `CREATE` + `REVOKE … FROM PUBLIC, anon, authenticated` + `GRANT` literal (o núcleo: só `service_role`). DEFINER com `SET search_path = public, pg_temp`. Tabela nova com RLS e `REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER … FROM anon, authenticated` (leitura por policy só a membro). Migration idempotente, `SET lock_timeout='3s'`, guarda de pré-requisito no topo.
- **Edge alterada = o usuário publica** (`npx supabase functions deploy pedido-recebimento`), **depois** da migration; a migration tem de funcionar com a Edge antiga (parâmetro novo com DEFAULT). Depois de publicada, sondar sem sessão/sem token/token inválido → 401/401/403.
- Autoria: ator explícito (`p_ator`) no núcleo; `auth.uid()` só em código que roda com sessão do usuário (tratamento da NC, decisão do retido).
- Organização do pedido = `_pedido_org(order)`; SGQ = `_qualidade_sgq_da_org(org do pedido)`; lista de materiais, fichas e decisão do retido são do SGQ.
- Trava = linha do recibo com `controlledItemId` de material com `checklist_template_id` não nulo. Material marcado **sem** ficha: grava a marca, não pede nada.
- "Cumprido" na ficha = `conforme`, ou `nao_aplicavel` com observação não vazia; `nao_conforme` exige quantidade reprovada > 0, destino e problema. Itens = todos os `oe_checklist_items` **ativos** do modelo (o `gate` não se aplica a material).
- Quantidade que conta = recebida − devolvida − retida sem decisão (aceito com restrição conta). **Uma** função pura em `lib/recebimento.ts`; `saldoPorItem` e `utils/recebidoPorItem.ts` (3-Way Match) usam ela.
- Devolvido: com "a reposição vem depois" → conferência Parcial, vira saldo; sem → Divergência. Retido pendente → conferência Parcial e fora do saldo. Divergência de reprovado: problema `reprovado`, status `Pendente`.
- Link do celular: item com ficha recusado — motivo exato "Confira este material pelo app logado ou no computador".
- Decidir retido: `canReleaseQualitySystem` na organização **dona do material** (`_qualidade_pode(item.organization_id, …)`); uma vez só; decisão que zera o saldo sem retido pendente fecha o pedido como `Recebido` com os efeitos de sempre (`services/pedidoStatusEfeitos.ts`).
- Fornecedor não lê qualidade, respostas, NC; vê a divergência como vê as outras.
- Marca no jsonb do item: chave `controlledItemId` (camelCase, como `unitPrice`).
- Rótulos exatos: "Material controlado", "Conferir", "Nota fiscal", "Sem nota fiscal", "A granel, sem lote", "+ outro lote", "Devolvido", "Retido aguardando decisão", "Decidir", "Devolver", "Aceitar com restrição", "Não conformidades".
- UI: campos h-9 e fundo branco/borda gray-300 (§37), rótulo sem caixa alta, botão desligado diz o motivo em `title` alcançável, `Sheet` irmão (nunca aninhado), tela cheia no celular (molde do `RetiradaForm`), nada abaixo de tabela, toast/`useConfirm`.

## Review Focus

1. **Dois itens do pedido com o mesmo código e descrição:** a marca é conferida pelo `order_item_index` contra `po.items[idx]->>'controlledItemId'`, nunca pelo código (Tasks 2, 3).
2. **Reposição depois de devolver com "o resto vem depois":** o segundo Receber mostra só o devolvido como saldo; o 3-Way Match não soma o devolvido; retido pendente não aparece no saldo nem conta (Tasks 3, 4).
3. **Reenvio da mesma conferência (mesmo `receiptId`, rede caiu):** devolve "já existia" sem duplicar fichas, respostas nem NC (Task 2).
4. **Link do celular com item marcado e com ficha:** recusado com o motivo exato pela Edge **e** pelo núcleo; item sem ficha continua passando pelo link (Tasks 2, 3, 6).
5. **Fornecedor logado abrindo o pedido recebido:** não vê lote, ficha, retido, restrição nem NC (Tasks 1, 2).

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/aplicar_2027120490xxxx_qualidade_fase3a_estrutura.sql` (novo) | NF no recibo, tabelas de qualidade/respostas, problema `reprovado`, NC com origem de recebimento, RLS, imutabilidade |
| `supabase/migrations/aplicar_2027120491xxxx_qualidade_fase3a_nucleo.sql` (novo) | `_recebimento_registrar_core` recriado com a FVM; `_recebimento_abrir_de` devolve ficha/materiais/NF sugerida/qualidade anterior; `quality_decidir_retido`; RPCs do painel e da lista de NC |
| `lib/recebimento.ts` | regra pura: ficha completa, quantidade que conta, saldo, status com reprovado/retido |
| `supabase/functions/pedido-recebimento/{regras.ts,index.ts}` | validar `itens[].qualidade` e a nota; 23514 → 400; passar ao núcleo |
| `services/recebimentoFonte.ts`, `types/supplyChain.ts`, `types/qualidadeSiac.ts`, `types/operational-control.ts`, `utils/recebidoPorItem.ts`, `services/matchService.ts`, `services/qualidadeSiacService.ts`, `utils/qualidadeSiac.ts` | payload, tipos, 3-Way Match, materiais/sugestão/decisão/NC |
| `components/SupplyChainOrderForm.tsx`, `components/SupplyChainOrderDetails.tsx` | "Material controlado" no item |
| `components/suprimentos/recebimento/ConferenciaForm.tsx` (+ `FichaMaterial.tsx` novo) | Conferir, NF, marca/sugestão, + outro lote — computador, celular logado e link |
| `components/qualidade/*` (`ItemControladoSheet`, `PainelDoNivel`, `QualidadeModule`, `NaoConformidades.tsx` novo) | ficha do material, painel, aba de NC e retidos |

---

### Task 1: Migration de estrutura

**Files:** Create `supabase/migrations/aplicar_2027120490xxxx_qualidade_fase3a_estrutura.sql` · Test: `__tests__/segurancaMigrations.test.ts`, `__tests__/migrationsPrefixo.test.ts`

**Interfaces — Produces (banco):**
- `purchase_receipts`: `nota_fiscal text`, `sem_nota boolean NOT NULL DEFAULT false`, `sem_nota_justificativa text`; CHECK `NOT sem_nota OR btrim(coalesce(sem_nota_justificativa,'')) <> ''`. (`received_by` e `order_item_index` já existem.)
- CHECK de problema: `purchase_receipt_items.issue` e `purchase_discrepancies.issue` passam a aceitar `'reprovado'` (as **duas**).
- `purchase_receipt_item_quality` (**N por item do recibo** — uma por lote): `id uuid PK`, `receipt_item_id` → `purchase_receipt_items` RESTRICT, `controlled_item_id uuid NOT NULL` → `quality_controlled_items`, `lote text`, `sem_lote boolean NOT NULL DEFAULT false`, `validade date`, `quantidade numeric NOT NULL CHECK > 0` (do lote), `ficha_resultado text CHECK IN ('aprovado','reprovado','sem_ficha')`, `quantidade_reprovada numeric NOT NULL DEFAULT 0 CHECK >= 0 AND <= quantidade`, `destino text CHECK IN ('devolvido','retido','aceito_restricao')`, `problema text`, `restricao text`, `decidido_por uuid`, `decidido_em timestamptz`, `procedimento_revisao text`, `respondido_por uuid NOT NULL`, `created_at`. CHECKs: reprovado ⇔ `quantidade_reprovada > 0` e destino e problema; `aceito_restricao` ⇒ restrição; `sem_ficha` ⇒ sem destino; lote ou `sem_lote` quando ≠ `sem_ficha`.
- `purchase_receipt_item_checks`: `id`, `quality_id` → `purchase_receipt_item_quality` RESTRICT, `checklist_item_id` → `oe_checklist_items` RESTRICT, `response_status CHECK IN ('conforme','nao_conforme','nao_aplicavel')`, `notes`, cópia `item_descricao/item_criterio/item_metodo`, `created_at`; UNIQUE (`quality_id`, `checklist_item_id`).
- RLS das duas tabelas: SELECT para membro da org do pedido (`_pedido_org(order) IN (SELECT minhas_orgs_membro())` via recibo) — **não** para o fornecedor; nenhum privilégio de escrita para `anon`/`authenticated`.
- Imutabilidade: gatilho BEFORE DELETE/UPDATE nas tabelas novas (UPDATE só do destino retido→decidido com o GUC `qualidade.via_rpc`); recibo com qualidade não se apaga nem muda de pedido (padrão `qualidade_bloqueia_exclusao_direta`).
- `non_conformances`: `work_order_id` DROP NOT NULL; + `receipt_quality_id` → `purchase_receipt_item_quality` RESTRICT, `organization_id`, `supplier_id`; CHECK `num_nonnulls(work_order_id, receipt_quality_id) = 1`. Gatilhos da fase 2 adaptados: `…_servico_controlado` não sobrescreve `controlled_item_id` quando a origem é recebimento (copia da linha de qualidade) e não deixa trocar de origem; `…_grava_historico`/`…_exclusao` gravam `receipt_quality_id` e o ator por `coalesce(auth.uid(), current_setting('qualidade.ator', true)::uuid)`; `qualidade_bloqueia_exclusao_direta` cobre a NC de recebimento. `non_conformance_history`: `work_order_id` DROP NOT NULL, + `receipt_quality_id`.
- RLS de `non_conformances`: a policy da OE fica para NC de OE; NC de recebimento: SELECT e UPDATE (tratamento) para membro de `organization_id`; **INSERT/DELETE de NC de recebimento recusados** para `authenticated` (nasce só pelo núcleo). Histórico: SELECT equivalente.

- [ ] **Step 1:** conferir prefixo livre; `SELECT count(*) FROM non_conformances WHERE work_order_id IS NULL` = 0; `SELECT count(*) FROM purchase_discrepancies` (hoje 0).
- [ ] **Step 2:** escrever a migration (guarda: exige `20271126140000` e `20271128500000` aplicadas).
- [ ] **Step 3:** testes de migration → PASS. **Step 4:** o usuário aplica 2× → sem erro.
- [ ] **Step 5: prova com sessão real** (`BEGIN … ROLLBACK`, tabela temporária de casos, um `SELECT` final): fornecedor do pedido não lê as tabelas novas nem a NC de recebimento; comprador lê; `authenticated` não insere nas tabelas novas nem NC de recebimento (42501); NC com OE **e** qualidade → 23514; histórico grava NC de recebimento; apagar recibo/item com qualidade → recusado; `sem_nota` sem justificativa → 23514; reprovado sem destino → 23514. Rodar também `scripts/teste-recebimento-so-pelo-nucleo.sql` (regressão). Nada fica no banco.
- [ ] **Step 6: Commit** `feat(qualidade): estrutura da fase 3a (FVM, lote, NF, NC de recebimento)`

### Task 2: Migration do núcleo (gravar, abrir, decidir, painel, NC)

**Files:** Create `supabase/migrations/aplicar_2027120491xxxx_qualidade_fase3a_nucleo.sql` · Test: os de migration + `__tests__/qualidadeFase3aMigration.test.ts` (novo — trava de texto: REVOKE/GRANT, `search_path`, só `service_role` no núcleo) · Prova: `scripts/teste-recebimento-fvm.sql` (novo)

**Interfaces — Consumes:** Task 1; `_qualidade_sgq_da_org`, `_qualidade_pode` (fase 2); `_pedido_org`, `_recebimento_autoriza_de`, `_recebimento_status_recebe` (27/11). **Produces (banco):**
- `_recebimento_registrar_core` recriado (copiar o corpo vivo de `aplicar_20271127300200…` e **acrescentar**; mesma ordem: autoriza → trava `FOR UPDATE` → reenvio `ja_existia` → versão/CONFLICT): parâmetro novo `p_nota jsonb DEFAULT NULL` (`{nota_fiscal, sem_nota, sem_nota_justificativa}`) e, em cada item de `p_itens`, `qualidade: [{controlled_item_id, lote, sem_lote, validade, quantidade, ficha_resultado, quantidade_reprovada, destino, problema, respostas: [{checklist_item_id, response_status, notes}]}]`. Grava qualidade, respostas (cópia do item), divergência `reprovado`/`Pendente` por devolvido sem reposição, NC por reprovado (`organization_id` do pedido, `supplier_id`, `description` = problema, `severity` 'moderate', ator via `set_config('qualidade.ator', p_ator::text, true)`), NF no recibo. **Reconfere em SQL**: (a) `po.items[order_item_index]->>'controlledItemId'` não nulo ⇒ toda a quantidade da linha coberta por fichas com o mesmo `controlled_item_id` (23514 "Item marcado como material controlado no pedido"); (b) material com ficha ⇒ fichas completas (regra dos Global Constraints) e, no recibo, NF ou `sem_nota` com justificativa (23514, mensagem em português); (c) `origem = 'LINK'` e material com ficha ⇒ 23514 "Confira este material pelo app logado ou no computador"; (d) material do SGQ da org do pedido (42501). `DROP FUNCTION` da assinatura antiga; REVOKE/GRANT só `service_role`.
- `_recebimento_abrir_de` (e os wrappers logado/link) passa a devolver, por item: `controlledItemId`, material (nome, tem ficha, itens ativos da ficha com critério/método — só se o usuário é membro do SGQ; senão `ficha_bloqueada: "A ficha é do sistema da qualidade da {org} — peça acesso a ela"`), e no pedido: `nota_sugerida` (posições 26–34 da `access_key` da NF-e com `purchase_order_id` = pedido), `materiais_do_sgq` (para marcar/sugerir) e a qualidade dos recibos anteriores (para o saldo). Pelo link: item com ficha vem com `so_app_logado: true`.
- `quality_decidir_retido(p_quality_id uuid, p_destino text, p_restricao text) RETURNS void` — DEFINER: membro da org do pedido; `_qualidade_pode(org do material, 'canReleaseQualitySystem')` (42501); destino atual `retido` (22023 se já decidido); `devolvido`: se o pedido está `Entregue` vira saldo, senão nasce divergência `reprovado`/`Pendente`; `aceito_restricao` exige restrição; grava `decidido_por/em`; se saldo zerou e não há retido pendente no pedido → `purchase_orders.status = 'Recebido'`, `version+1` (a tela chama os efeitos de `pedidoStatusEfeitos` depois).
- `quality_recebimentos_conferidos_do_sgq(p_sgq uuid) RETURNS TABLE (controlled_item_id uuid, conferido_em timestamptz, obra_em_andamento boolean, aceito boolean)` — DEFINER, mesma autorização e filtro de SGQ **atual** da `aplicar_20271126140000_qualidade_painel_por_sgq.sql`.
- `quality_ncs_do_sgq(p_sgq uuid)` — DEFINER: NC de OE e de recebimento das orgs cujo SGQ atual é `p_sgq`, com origem, material/serviço, fornecedor, obra (nome), status, eficácia; só para membro de `p_sgq` ou superadmin (após #824 o cliente não lê `projects` de outra org).
- REVOKE/GRANT literal em todas.

- [ ] **Step 1:** escrever (prefixo conferido); conferir que o corpo vivo do núcleo bate com o arquivo antes de copiar (`md5(prosrc)`).
- [ ] **Step 2:** testes de migration → PASS; o usuário aplica 2×; a Edge **antiga** continua recebendo (chamada sem `p_nota` e sem `qualidade`).
- [ ] **Step 3: prova com sessão real** em `scripts/teste-recebimento-fvm.sql` (`BEGIN … ROLLBACK`, chamando o núcleo como a Edge chama): material sem ficha marcado → passa; com ficha e sem respostas → 23514; sem NF e sem `sem_nota` → 23514; item marcado no pedido conferido sem ficha → 23514; dois itens de mesmo código, só o 2º marcado → a conferência vale para o índice certo; origem LINK com item de ficha → 23514 com o motivo; devolvido sem reposição → divergência `reprovado`/`Pendente` + NC com fornecedor; retido → NC, fora do saldo; reenvio com o mesmo `receiptId` → `ja_existia`, sem duplicar; versão errada → CONFLICT e 0 linhas novas; decidir sem `canReleaseQualitySystem` → 42501; decidir de novo → 22023; aceitar o último retido com saldo zero → pedido `Recebido`; painel e lista de NC: membro só da Alpa vê a Garden; org que não aponta → fora. Rodar também `scripts/teste-recebimento-nucleo.sql` e `scripts/teste-link-celular-recebimento.sql` (regressão).
- [ ] **Step 4: Commit** `feat(qualidade): FVM no núcleo do recebimento, decisão do retido, painel e NC`

### Task 3: Regra pura e Edge

**Files:** Modify `lib/recebimento.ts`, `supabase/functions/pedido-recebimento/regras.ts`, `supabase/functions/pedido-recebimento/index.ts` · Test: `__tests__/recebimentoRegra.test.ts`, `__tests__/pedidoRecebimentoEdgeRegras.test.ts`

**Interfaces — Produces:**
- `lib/recebimento.ts` (sem imports): `Problema` ganha `'reprovado'`; `QualidadeDoLote { controlledItemId; lote; semLote; validade; quantidade; fichaResultado; quantidadeReprovada; destino; problema; respostas }`; `EntradaDoItem.qualidade?: QualidadeDoLote[]`; `quantidadeQueConta(recebida: number, lotes: QualidadeDoLote[]): number`; `saldoPorItem` passa a descontar devolvido e retido sem decisão (recibos anteriores trazem os lotes); `fichaMaterialCompleta(itensDaFicha, lote, notaDoRecibo, origem): string[]` (motivos em português, vazio = ok); `statusDoRecebimento`: retido pendente ⇒ Parcial; devolvido com `restoDepois` ⇒ Parcial, sem ⇒ Divergência; `divergenciasDe` gera `reprovado` para devolvido sem reposição.
- `regras.ts`: valida `itens[].qualidade` e `nota` (tipos, limites) em vez de descartar; erro do núcleo 23514 → **400** com a mensagem; 42501 continua 403.
- `index.ts`: passa `p_nota` e a qualidade; lê a ficha/marca do pedido antes de montar as linhas para aplicar `fichaMaterialCompleta` (mesma recusa que o núcleo, com a mesma mensagem).

- [ ] **Step 1: testes que falham:** `quantidadeQueConta(200, [devolvido 20, retido 10 pendente])` → 170; aceito com restrição conta; `saldoPorItem` após devolvido com reposição → 20, com retido pendente → 0 para o retido; `statusDoRecebimento` com retido → Parcial, devolvido sem reposição → Divergência; `fichaMaterialCompleta` sem lote / sem NF / N/A sem observação / não conforme sem destino / origem LINK → motivos; regras.ts aceita `qualidade`, recusa formato errado; 23514 → 400.
- [ ] **Step 2–4:** FAIL → implementar → PASS; `npm run typecheck` (grep `error TS` = 0).
- [ ] **Step 5: Commit** `feat(qualidade): regra da FVM no recebimento (lib + Edge)`

### Task 4: Services e tipos

**Files:** Modify `services/recebimentoFonte.ts`, `types/supplyChain.ts`, `types/qualidadeSiac.ts`, `types/operational-control.ts`, `utils/recebidoPorItem.ts`, `services/matchService.ts`, `services/qualidadeSiacService.ts`, `utils/qualidadeSiac.ts` · Test: `__tests__/recebimentoFonte.test.ts`, `__tests__/recebidoPorItem.test.ts` (conferir nome), `__tests__/qualidadeSiacRegras.test.ts`, `__tests__/qualidadeSiacService.test.ts`

**Interfaces — Produces:**
- `PurchaseOrderItem.controlledItemId?: string | null`; tipos do que `recebimento_abrir` devolve (material, ficha, `nota_sugerida`, `ficha_bloqueada`, `so_app_logado`, lotes anteriores); `NonConformance` ganha `receiptQualityId`, `organizationId`, `supplierId`, `workOrderId: string | null`.
- `recebimentoFonte.receber` leva `nota` e `itens[].qualidade`.
- `utils/recebidoPorItem.ts` usa `quantidadeQueConta`; `matchService` lê os lotes junto.
- `qualidadeSiacService`: `sugestoesDeRecebimentos(orgDoPedido)`, `recebimentosConferidos(sgq)` e `ncsDaQualidade(sgq)` (RPCs; fallback só PGRST202/42883 que cite a RPC, como na #775), `decidirRetido(qualityId, destino, restricao?)`.
- `utils/qualidadeSiac.ts`: `sugerirMaterial(item, materiais, anteriores)`; `contarMateriais(conferidos, itens): { aplicados; emObra }`.

- [ ] **Step 1: testes que falham** (payload com nota e qualidade; 3-Way Match sem o devolvido; sugestão por código e por descrição anterior; contagem de materiais; fallback). **Step 2–4:** FAIL → implementar → PASS + typecheck.
- [ ] **Step 5: Commit** `feat(qualidade): services e tipos da fase 3a`

### Task 5: Pedido — "Material controlado" no item

**Files:** Modify `components/SupplyChainOrderForm.tsx`, `components/SupplyChainOrderDetails.tsx` · Test: `__tests__/components/PedidoMaterialControlado.test.tsx` (novo)

- Campo "Material controlado" (select pesquisável, opcional) em cada item, no formulário e na edição de item do detalhe; vem pela sugestão; selo "controlado". Sem materiais no SGQ → ausente. Organização do formulário novo pelo `useOrgContext` (REGRA #5).
- O tipo de item gravado (`PedidoItemGravado`, `SupplyChainOrderForm.tsx:187`) **carrega** `controlledItemId` — salvar de novo não pode apagar a marca; `total`/`quotedTotal` continuam número (exigência de `fn_alcada_guarda`).

- [ ] **Step 1: testes que falham:** sugestão aparece; confirmar grava `controlledItemId`; reabrir e salvar mantém a marca; SGQ sem materiais → campo ausente. **Step 2–4:** FAIL → implementar → PASS + typecheck + `check-ui-standard` nos dois arquivos (violações antigas registradas, não corrigidas).
- [ ] **Step 5: Commit** `feat(compras): item do pedido marca material controlado`

### Task 6: Conferência — Conferir, NF, marca e + outro lote

**Files:** Modify `components/suprimentos/recebimento/ConferenciaForm.tsx`; Create `components/suprimentos/recebimento/FichaMaterial.tsx` · Test: `__tests__/components/ConferenciaFormFvm.test.tsx` (novo)

- No cartão do item: selo do material, "Conferir" (abre a ficha: Sheet irmão do modal no computador; tela cheia no celular), sugestão "marcar?" para item sem marca, sem desmarcar o que o comprador marcou. Ficha: lote / "A granel, sem lote", validade, itens com critério e método (conforme / não conforme / não aplicável + observação), e com não conforme: quantidade reprovada, "Devolvido" / "Retido aguardando decisão", problema; devolvido usa a mesma marca "o resto vem depois" da falta. "+ outro lote" divide a quantidade em várias fichas.
- No bloco de baixo: "Nota fiscal" (sugerida) ou "Sem nota fiscal" + justificativa — só quando há material com ficha.
- Botão de confirmar desligado com os motivos de `fichaMaterialCompleta` em `title` alcançável. Pelo link: item com ficha mostra o motivo exato e não deixa confirmar. `ficha_bloqueada` → "Conferir" desligado com o motivo.

- [ ] **Step 1: testes que falham:** sem ficha → igual a hoje; com ficha → desligado até lote, respostas e NF; "Sem nota fiscal" sem justificativa → desligado; devolvido 20 de 200 com "o resto vem depois" → payload certo e rótulo do confirmar = Parcial; dois lotes somando além do recebido → desligado; modo link com item de ficha → motivo exato; item marcado não desmarca. **Step 2–4:** FAIL → implementar → PASS + typecheck + `check-ui-standard`.
- [ ] **Step 5: Commit** `feat(qualidade): ficha de material na conferência do recebimento`

### Task 7: Qualidade — ficha do material, painel, Não conformidades e retidos

**Files:** Modify `components/qualidade/ItemControladoSheet.tsx`, `components/qualidade/PainelDoNivel.tsx`, `components/qualidade/QualidadeModule.tsx`, `components/qualidade/ListaControlada.tsx`; Create `components/qualidade/NaoConformidades.tsx` · Test: `__tests__/components/QualidadeModule.test.tsx`, `__tests__/components/QualidadeNaoConformidades.test.tsx` (novo)

- `ItemControladoSheet` (`:437`): "Criar ficha"/"Editar ficha" também para MATERIAL (mesmo editor, `somenteTemplateId`).
- Painel: materiais saem do "começa na fase 3" (`PainelDoNivel.tsx:16`) para "com registro: N (meta M) · em obra em andamento: N (meta M)".
- Aba "Não conformidades" (por `ncsDaQualidade`): retidos aguardando decisão no topo com "Decidir" (Sheet: "Devolver" / "Aceitar com restrição" + restrição; desligado com `MOTIVO_SEM_LIBERACAO`); depois de decidir, se o pedido fechou, chamar os efeitos de `pedidoStatusEfeitos`. Tabela de NC (origem, material/serviço, fornecedor, obra, status, eficácia). NC de recebimento tratada num Sheet com o formulário de `OperacionalNC.tsx` reaproveitado (causa, ação, foto, eficácia, histórico — `workOrderService.encerrarNC/registrarEficacia/listarHistoricoNC` passam a aceitar NC sem OE); NC de OE leva à OE.

- [ ] **Step 1: testes que falham** (Criar ficha para material; números do painel; Decidir desligado/ligado; decidir chama o service; NC de recebimento encerra e registra eficácia; NC de OE só leva à OE). **Step 2–4:** FAIL → implementar → PASS + typecheck + `check-ui-standard`.
- [ ] **Step 5: Commit** `feat(qualidade): ficha de material, painel de materiais e aba Não conformidades`

### Task 8: Verificação na tela e publicação

- [ ] **Step 1:** suíte dos arquivos tocados + guards (`check-org-selector-guard`, `check-project-classification`, `check-system-projects`, `check-xss-sinks`) + typecheck.
- [ ] **Step 2:** o usuário publica a Edge `pedido-recebimento`; sondar 401/401/403.
- [ ] **Step 3: tela** (app local da frente, sessão do usuário, Playwright headless com o perfil `perfil-qualidade-siac`): critérios do desenho com um pedido de teste da Alpa e um da Garden — computador e celular logado (viewport < 768 px); link do celular recusando item com ficha. Anotar cada um na tabela de "Estado".
- [ ] **Step 4:** limpar os dados de teste com ok do usuário (registro de qualidade não se apaga pela tela — transação como postgres com gatilhos desligados só dentro dela).
- [ ] **Step 5:** PR, merge só com todos os jobs verdes, `bash scripts/conferir-producao.sh "Retido aguardando decisão"`, fechar a frente, atualizar "Estado" e a memória.

## Estado

Atualizado em 04/12/2026 (frente `feat/qualidade-fase3a`). Registro detalhado de cada task, revisão e
decisão: `.superpowers/sdd/2026-11-26-qualidade-siac-fase3a-implementacao/progress.md`.

- [x] **Task 1 — estrutura** (`6bf84482d`, RLS por conjunto `1470dfa67`, prova `c2b61c35a`). Migration
  `aplicar_20271204900000` **aplicada** pelo usuário em 04/12; prova 71/71. Ficou de fora: a justificativa
  de "sem nota" continua visível ao fornecedor (é sobre a nota dele).
- [x] **Task 2 — núcleo** (`7ff18c9b6`, revisão `908a15ece`, prova `e34b8905b`). Migration
  `aplicar_20271204910000` **aplicada** em 04/12; prova `teste-recebimento-fvm.sql` 53/53 e regressões do
  recebimento ok. Ficou de fora: `quality_decidir_retido` devolve `void` (a tela relê o pedido); a
  divergência `reprovado` casa pelo código do item (código repetido/vazio aceita uma divergência por dois).
- [x] **Task 3 — regra pura e Edge** (`57211dba3`, `19c06b958`). A Edge lê o SGQ como service-role (cópia
  de `_qualidade_sgq_da_org`, com aviso nos dois lados). Ficou de fora: falta com "o resto vem depois"
  numa conferência que fecha segue sem divergência `faltando` (comportamento anterior à 3a).
- [x] **Task 4 — services e tipos** (`9a07cf7b9`, `011bd2970`). Ficou de fora: 3-Way Match de superadmin
  não membro lê lotes vazios pela RLS; `OperacionalDiary.tsx:99` filtra apontamentos com o id da obra
  como id de OE (defeito anterior, fora do escopo — relatar ao usuário).
- [x] **Task 5 — pedido marca material controlado** (`213a92ed5`, `592b35f43`). Ficou de fora: o mapa por
  código empresta a marca a item avulso de mesmo código (defeito antigo de `customQuantities`).
- [x] **Task 6 — conferência** (`a1a8decae`, `9be0bc914`). Pendente de tela (Task 8): ficha no painel
  lateral sobre o modal; tela cheia no celular.
- [x] **Task 7 — Qualidade: ficha, painel, Não conformidades e retidos** (`0ce89852b`). Ficou de fora:
  membro só da SPE vê a faixa vermelha em vez da informativa da fase 2 (hoje 0 usuários); o painel não
  recarrega depois de decidir; o aviso do superadmin não lista os efeitos que ficaram de fora.
- [x] **Task 8 — verificação na tela e publicação** (04/12, PR #947). Revisão final da frente feita e a
  leva de correções dela aplicada (retido anterior segura o pedido; devolvido como saldo com retido
  pendente; motivo do "Decidir" com a organização do SGQ; avisos de erro depois de decidir; "aguardando a
  decisão" no lugar de "Conferir e receber"; 23514 cru fora da tela; rótulo `reprovado`). Edge publicada
  pelo usuário e sondada (401/401/403). Tela (Alpa + Garden, 1600 px e 390 px): 8 critérios ok, 2 sem
  como testar (nenhuma obra de org com SGQ sem materiais; portal do fornecedor exige e-mail); 0 erros de
  console; dados de teste apagados com ok do usuário. Ficou de fora: `SupplyChainReceiptManager` ainda
  mostra "Conferir e receber" quando só resta o retido.

### Decisões tomadas na execução (04/12)

- **NC de recebimento sem foto** na 3a: `evidence_files` exige OE; a foto entra na 3b. Registrado no
  desenho (`2026-11-25-qualidade-siac-pbqph.md`, "Fase 3a — desenho", acréscimos da execução).
- **Sugestão "marcar?" no recebimento para todo item sem marca** (nulo ou ausente): o
  `recebimento_abrir` devolve a chave sempre, então "nunca decidido" e "desmarcado pelo comprador"
  chegam iguais; quem recebe decide. A distinção nulo × ausente continua só no formulário do pedido.
- **Retido pendente (nesta conferência ou numa anterior) ⇒ Parcial, e o devolvido vira saldo** (sem
  `reprovado`; a tela esconde "Sem reposição" e explica). Substitui a decisão anterior "retido +
  devolvido sem reposição ⇒ Parcial com a divergência `reprovado` junto", que deixava o devolvido
  aberto em dobro. Pedido sem saldo e só com retido pendente: "Aguardando a decisão da qualidade sobre o
  material retido." no lugar de "Conferir e receber".
- **Com retido pendente, falta e quebra também viram saldo** (decisão do usuário, 04/12): nenhuma
  divergência (`faltando`/`quebrado`/`reprovado`) numa conferência Parcial por retido; a tela esconde
  "Faltou" e "Chegou quebrado" e explica ("Com material retido aguardando decisão, o que faltou, chegou
  quebrado ou foi devolvido fica como saldo do pedido."). O núcleo 910000 já aceita Parcial sem
  divergência e devolve a falta ao saldo — sem migration. Sem retido pendente, nada muda.
- **Publicação: a Edge `pedido-recebimento` vai ao ar ANTES do merge** (o usuário publica; sondar
  401/401/403); só então PR e merge (o CI publica a tela). Tela nova com a Edge antiga gravaria sem a
  FVM, calada. Substitui "Edge junto da tela".
