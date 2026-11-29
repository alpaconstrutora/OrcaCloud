# Alçada no servidor, parte 2: a trava que nunca foi aplicada (F14) — financeiro primeiro

## Pedido original

Sessão `bef90ec4-4d31-470b-a193-71ce97673653`, 27/11/2026. Ao corrigir o mesmo buraco nos
ofícios (PR #802), verificou-se que a migration `aplicar_20271118915100_alcada_trava_servidor.sql`
(PR #576) **nunca foi aplicada**. As outras tabelas com `approval_chain` seguem aceitando
`PATCH {approval_status:'APROVADO'}` de qualquer membro. À pergunta "Outras telas", o usuário
escolheu:

> **Corrigir numa frente própria (Recomendado)** — "Reescrevo a migration de 18/11 para rodar
> no nosso banco, provo tela por tela com o mesmo tipo de teste (o financeiro primeiro) e te
> pergunto antes de aplicar."

As decisões do usuário de 18/11 continuam valendo: título aprovado que sobe de faixa volta à
aprovação; troca de favorecido reabre; mover contrato de org reabre no destino; os 46 títulos
abaixo da faixa ficam só listados. O texto literal está em
`docs/planos/2026-11-18-seguranca-alcada-no-servidor.md`.

## Por que não foi aplicada

`ALTER FUNCTION … SET orcacloud.alcada_servidor = 'on'` em parâmetro "placeholder" exige
superusuário. O `postgres` do Supabase não é superusuário (42501), e a transação inteira volta.
A parte 1 (`aplicar_20271118915000_alcada_rpcs.sql`, **no ar**) já liga a marca do jeito que
funciona: `PERFORM set_config('orcacloud.alcada_servidor','on',true)` dentro da função, e `'off'`
depois do UPDATE.

## Estado em 28/11 (retrato ANTES da Etapa 1 — o status atual está em "Status final e pendências", no fim)

- No ar: as RPCs da parte 1 (`fn_alcada_enviar/aprovar/rejeitar` & cia.); o front usa as RPCs
  (`approvalService`, `financialApprovalService`).
- No ar, desde o PR #802: `fn_alcada_guarda()` (corpo da 915100), mas o gatilho
  `trg_alcada_guarda` existe **só** em `doc_gen_documentos`.
- Não aplicados: `fn_alcada_guarda_processo`, `fn_alcada_org_condominio`, o novo
  `fn_org_e_condominio`, a memória com favorecido e a reabertura por faixa, org ou favorecido em
  `fn_titulo_nasce_na_alcada`/`fn_titulo_aprovacao_memoriza`.
- As 6 funções INVOKER que gravam aprovação de propósito (`fn_darf_criar`, `fn_darf_editar`,
  `fn_darf_enviar_aprovacao`, `fn_darf_aprovar`, `fn_darf_rejeitar`, `fn_reconcile_group`) estão
  sem a marca.

## Desenho

Uma migration nova por etapa, cada uma provada com SQL em produção (ensaio BEGIN…ROLLBACK),
aplicada só com autorização do usuário:

- **Etapa 1 — financeiro** (`internal_transactions`):
  - `trg_alcada_guarda` em `internal_transactions`;
  - o novo `fn_org_e_condominio` + `fn_alcada_org_condominio`;
  - a memória com favorecido;
  - a reabertura por faixa, org e favorecido;
  - as 6 funções INVOKER recriadas **a partir da definição viva** (`pg_get_functiondef`), com
    `set_config(...,'on',true)` no começo. Sem `ALTER FUNCTION … SET`.
- **Etapa 2 — demais tabelas:**
  - `contracts`, `purchase_orders`, `purchase_requests`, `process_instance_steps`,
    `blueprint_snapshots`, `project_risks`;
  - `trg_alcada_guarda_processo` em `process_instances`.

Antes de cada etapa, refazer o inventário de 18/11, que está velho:
- quem grava `approval_status`/`approval_chain`/`approval_required_levels` nessas tabelas: as
  funções INVOKER (`pg_proc`) e o front;
- o que mudou nas funções da base desde 18/11.

## Etapa 1 — arquivos

1. `supabase/migrations/aplicar_20271128920000_alcada_guarda_financeiro.sql`. **Muda**: o novo
   `fn_org_e_condominio`, `fn_alcada_org_condominio`, a memória com favorecido
   (`titulo_aprovacao_memoria` + `fn_titulo_aprovacao_memoriza`/`fn_titulo_nasce_na_alcada`), as 6
   INVOKER recriadas da definição viva com a marca, e `trg_alcada_guarda` em
   `internal_transactions`. Na r0, `fn_alcada_guarda` **não** era recriada (a viva, PR #802, já é
   o corpo inteiro da 915100); na r1 (revisão, abaixo) passa a ser recriada dela, com md5 conferido,
   e entram o retrato da aprovação e o gatilho `trg_alcada_retrato`. **Pronto quando**: ensaio TUDO OK, duas
   vezes seguidas TUDO OK (idempotente), `segurancaMigrations`/`migrationsPrefixo` verdes; e,
   depois de autorizada, aplicada e a prova rodada direto (sem montar) dá TUDO OK.
2. `scripts/teste-alcada-guarda-financeiro.sql`. **Muda**: prova BEGIN…ROLLBACK com os casos
   financeiros da prova de 18/11, as 6 INVOKER pela API, a marca desligada depois de cada uma,
   `mover_contrato_organizacao` de verdade e a regressão dos ofícios; na r1, os contornos da
   revisão. **Pronto quando**: sem a migration falha no 1º caso (RED); com a r0 falha no 1º
   contorno; com a r1, TUDO OK (GREEN); `scripts/teste-docgen-aprovacao-trava.sql` montado com a
   r1 também TUDO OK.
3. `utils/asaasGovernanca.ts` + `supabase/functions/_shared/asaasDisparo.ts` (r1). **Muda**: o
   portão recusa título APROVADO marcado RETIDO, CANCELADO, CONTRA, ASAAS_FEE ou origem DARF e diz
   o motivo; `asaasDisparo` lê `entry_type`. **Pronto quando**: `__tests__/asaasGovernanca.test.ts`
   e `__tests__/asaasDisparoAlcada.test.ts` verdes; **publicada** a `asaas-payment` (pelo usuário).

### Inventário de 28/11 (refeito)

- **Funções INVOKER que gravam `approval_*` em `internal_transactions`** (`pg_proc`): as 6 de 18/11
  e as RPCs da parte 1 (que já ligam a marca). Nenhuma nova. As outras INVOKER que escrevem na
  tabela (`fn_reconcile_match`/`unmatch`, `fn_generate_internal_from_bank`,
  `fn_darf_gravar_encargos`/`desagrupar`/`dar_baixa`/`estornar`, `fn_set_property_allocations`,
  `desfazer_reajuste`) não tocam nos campos de aprovação nem clonam linha.
- **Front** (`services/`, `utils/`, `hooks/`, `components/`, `supabase/functions/`): só
  `payableService.updateAvulso` (RASCUNHO + cadeia zerada) e `boletoService.cancelar`
  (PENDENTE→REJEITADO) gravam aprovação direto no título — os dois a trava deixa. Os demais
  INSERT/upsert de título não mandam `approval_*`. Edge Functions gravam como `service_role`.
- **Diferença viva × base de 18/11**: nenhuma. `fn_titulo_nasce_na_alcada`,
  `fn_titulo_aprovacao_memoriza`, `fn_org_e_condominio`, as 6 INVOKER e
  `mover_contrato_organizacao` estão iguais às migrations de antes de 18/11; `fn_alcada_guarda`
  viva é idêntica à da 915100.
- `set_config` com nome não literal: 0 de 27 funções (o cliente não liga a marca).

### Decisão: a marca liga no começo e volta ao valor anterior no fim

`set_config(…, true)` vale até o fim da TRANSAÇÃO, não da função. Deixar ligada abriria a trava
para o que viesse depois na mesma transação. Devolver o valor ANTERIOR (e não `'off'` fixo como a
parte 1) mantém certo quem chama já com a marca. Erro no meio desfaz o `set_config` junto. Medido
no ensaio: sem a marca, `fn_darf_aprovar` é recusada (42501); `fn_darf_criar` e o 1º envio
passariam mesmo sem ela, mas recebem a marca igual (as escritas são fixas no código).

## Revisão r1 (28/11) — os contornos pelas marcas de isenção

A revisão independente achou (roteiro `scratchpad/rev/probe.sql`, ensaio): os ramos de reabertura
de `fn_alcada_guarda` (corpo da 915100) só rodam fora das isenções, e os campos de isenção o membro
edita. Aprovar 1.000 → `{amount:100000, business_status:'RETIDO'}` → `{business_status:'APROVADO'}`
= APROVADO com 100.000. O mesmo com CANCELADO, CANCELLED, CREDIT, CONTRA, ASAAS_FEE e DARF; a troca
de favorecido via CONCILIATED→PENDING ou RETIDO; a de organização via CREDIT ou RETIDO.

### Decisões do usuário (28/11), literais

- Contorno: "Aprovação guarda o que aprovou" — ao aprovar, o sistema guarda valor, organização e
  favorecido aprovados; qualquer título cujos dados atuais divirjam disso volta para aprovação, não
  importa o caminho (marcar/desmarcar não engana).
- Reativar: "Sim, nova aprovação" — título aprovado cancelado ou estornado e depois reativado volta
  a Pendente na fila da alçada.
- Asaas: "Sim, bloquear" — título aprovado marcado RETIDO, CANCELADO, CONTRA, ASAAS_FEE ou origem
  DARF não se paga pelo Asaas; o disparo recusa e diz o motivo.
- Efeitos: "Aceito os dois". Reprocessar a folha reabre os títulos aprovados quando a lista de
  colaboradores no credor muda (77 LABOR hoje). A API recusa levar título a pagar para a
  organização de um condomínio.

### Desenho

- **`titulo_aprovacao_retrato`** (tabela própria; nenhum UPDATE em `internal_transactions`, que
  tem `trg_block_period_internal_tx` e títulos antigos em período fechado): por título com
  aprovação (APROVADO ou com passo), valor, organização, direção e favorecido. RLS ligada sem
  policy; REVOKE ALL (inclui TRUNCATE) de PUBLIC, anon, authenticated; `service_role` lê e grava.
- **Gravação** — `fn_alcada_retrato_acompanha` (AFTER INSERT OR UPDATE, DEFINER): grava quando o
  título nasce com aprovação, a cadeia muda e fica não vazia, ou o status vira APROVADO. A trava
  não deixa a API produzir nenhum desses eventos, então eles são, por construção, de caminho do
  servidor (RPCs da parte 1, DARF, clone do desmembramento, memória do sync, service_role) — sem
  recriar as RPCs nem precisar saber quem escreve. Cadeia vazia fora de APROVADO = o retrato sai.
- **Leitura** — `fn_alcada_retrato(uuid)` (DEFINER): a trava roda como quem escreve e
  authenticated não lê a tabela; só responde sobre título das organizações do usuário.
- **Trava** (`fn_alcada_guarda` recriada da viva, md5 `495b27bc…` conferido antes): fora das
  funções com a marca, título com aprovação que diverge do retrato volta para aprovação
  (PENDENTE, cadeia zerada, níveis da faixa; REJEITADO/RASCUNHO só perdem a cadeia), sem olhar
  isenção. Diverge: faixa de piso maior que a do valor do retrato (qualquer escritor; pago fica
  `pago_sem_alcada_em`); organização diferente em aberto (qualquer escritor); favorecido diferente
  em aberto (pela API, regras de 18/11). Reativação (CANCELLED ou CANCELADO → ativo, com
  aprovação) reabre, qualquer escritor. Só título que é ou foi a pagar (retrato ou NEW DEBIT);
  condomínio não tem alçada. A recusa de levar ao condomínio vale com OLD **ou** NEW DEBIT.
  - Por que a faixa do retrato é recalculada (e não guardada): com a configuração das faixas
    mudando depois, guardar o piso reabriria título só por alguém ter mexido na configuração; o
    que se compara é a faixa do valor aprovado contra a do valor atual, na configuração de agora
    (mesma régua das regras de 18/11).
  - Troca de favorecido pelo servidor (postgres/service_role) não reabre (18/11) e o retrato
    acompanha — senão a próxima edição pela API reabriria pela troca do servidor.
  - "Estornado" foi lido como status CANCELLED/business_status CANCELADO (desenho da revisão).
    Estorno de BAIXA (CONCILIATED→PENDING) não reabre sozinho; só se os dados divergirem do retrato.
- **Backfill**: retrato do estado atual de todo título com aprovação — 959 em 28/11 (745 a pagar
  em aberto, 186 pagos, 28 cancelados; pagos e cancelados contam para estorno e reativação).
- **Asaas**: `bloqueiosDoDisparo` recusa APROVADO com RETIDO, CANCELADO (já recusava), CONTRA,
  ASAAS_FEE ou origem DARF, com o motivo; `asaasDisparo` lê `entry_type`. ⚠️ Origem DARF inclui
  multa/juros de DARF (`fn_darf_gravar_encargos` grava `source_system = 'DARF'`): também não saem
  pela Asaas.
- **Risco aceito (Achado 2)**: a memória de aprovação aceita o título recriado com vencimento,
  descrição e outros campos diferentes (só confere origem, referência, tipo, valor e favorecido).
  Fica como está.

## Revisão r2 (28/11) — status sem CHECK, clone que lava, servidor que acompanha

A re-revisão (`scratchpad/rev/probe3.sql`, N1–N9) achou: (1) `status` sem CHECK —
`{status:'pending', supplier_id:s2}` ou `{status:'ABERTO', organization_id:B}` pulava as
conferências (que exigiam `status = 'PENDING'`) e o Asaas pagava, porque só recusava CANCELLED e
CONCILIATED; (2a) o clone do `fn_reconcile_group` PARTIAL nascia com retrato dos próprios dados
(N3); (2b) o retrato "acompanhava o servidor" comparando NEW com o retrato, e não com o OLD — a
troca forjada pela API com o título pago virava definitiva no estorno (N8); e a régua da faixa
deixava subir dentro da faixa, sem faixa ou com as faixas desligadas (N4–N6).

### Decisões do usuário (28/11), literais

- Valor: "Qualquer aumento reabre" (valor maior que o aprovado volta para aprovação, em qualquer
  faixa ou sem faixa; baixar o valor mantém; juros e multa somados no ajuste de conciliação também
  reabrem, e título já pago fica marcado "pago sem alçada", sem voltar).
- Asaas confere na hora: "Sim, conferir na hora" (antes de pagar, compara valor, favorecido e
  organização com o aprovado; divergiu = não paga e diz o motivo).
- Estorno de baixa: "Não, só se os dados mudaram".
- DARF agrupado no Asaas: decisão PENDENTE com o usuário — não mudou (na r2). Decidido depois, ver
  "Retoques r3".

### O que mudou

- "Em aberto" = `status` diferente de CONCILIATED (o cancelado também; ele tem a reativação).
- `CHECK (status IN ('PENDING','CONCILIATED','CANCELLED'))`, NOT VALID + VALIDATE. Conferido em
  28/11: 2.608 títulos, só os três valores; nenhuma função (`pg_proc`), tela ou Edge grava outro.
- Valor: compara `amount` com o do retrato (qualquer aumento), no lugar da faixa.
- Favorecido: pela API, NEW contra o retrato; pelo servidor, OLD contra o retrato (divergência
  herdada reabre). O retrato só acompanha o servidor quando ele troca o favorecido NESTA escrita
  (NEW ≠ OLD) com o OLD batendo com o retrato.
- Clone: herda o retrato da origem (organização e favorecido aprovados; valor = o menor entre o
  aprovado e o do saldo); a origem fica com o retrato limitado ao que sobrou nela. Os dois
  pedaços juntos nunca passam do aprovado (dar ao clone o valor aprovado inteiro deixaria
  origem + clone somarem mais que isso). `fn_reconcile_group` liga a marca SÓ no INSERT do clone
  (com `orcacloud.alcada_clone_de` para o gatilho saber a origem) e relê a origem depois de
  baixar o valor: essa baixa passa pela trava, que reabre a origem que divergia — e o clone copia
  o título como ficou. Ajustar valor (juros/multa) também passa pela trava.
- `fn_alcada_titulo_diverge(uuid)` (DEFINER, só service_role) → motivos; `avaliarDisparo` a chama
  para título APROVADO (erro = não paga) e `bloqueiosDoDisparo` recusa com cada motivo. O portão
  passou a lista positiva: só sai `status === 'PENDING'`.
- DARF agrupado no Asaas, se o usuário decidir mudar: `utils/asaasGovernanca.ts`
  (`bloqueiosDoDisparo`, ramo `agrupadoEmDarf` — hoje só bloqueia o DARF não aprovado) e, se a
  regra for "membro de DARF não sai pela Asaas", um bloqueio para `agrupadoEmDarf` com APROVADO.

## Retoques r3 (28/11, depois de "pode aplicar" da re-revisão da r2)

### Decisão do usuário (28/11), literal

- DARF no Asaas: "sobre o darf deve ser paga inteiro conforme voce mesmo sugeriu".

Quer dizer: nenhum título agrupado em DARF sai pela Asaas — nem o principal APROVADO, nem a multa
e os juros. `bloqueiosDoDisparo` (ramo `agrupadoEmDarf`) recusa com "O tributo está agrupado num
DARF — DARF se paga pelo código de barras da guia." A Edge já lê `darf_id`.

### Outros dois retoques

- Comentário do CHECK de status corrigido: `ADD CONSTRAINT … NOT VALID` pega AccessExclusiveLock em
  `internal_transactions` até o COMMIT, porque o VALIDATE roda na mesma transação (44 ms no
  ensaio). Aplicar em horário calmo; com `lock_timeout` de 5 s, tabela ocupada = a migration
  falha inteira e se tenta de novo.
- Título cancelado (status CANCELLED ou business_status CANCELADO) não reabre: não sai pagamento
  dele, a divergência fica no retrato e a reativação cobre a volta. (Substitui o "o cancelado
  também conta como em aberto" da r2.) Prova: cancelar trocando favorecido e valor mantém
  APROVADO com o retrato de 1.000; reativar reabre; idem cancelado e movido pelo servidor.

## Etapa 2 — demais tabelas (28/11)

### Pedido, literal

Depois da Etapa 1 no ar (#803), o usuário: "implemente o que ainda esta pendente: A etapa 2 da
trava de aprovação (contratos, pedidos, processos, plantas e riscos). Faço numa frente nova
quando você quiser, e pergunto antes de aplicar no banco." Frente `alcada-etapa2`.

### Inventário de 28/11 (refeito)

- **Gatilhos vivos**: `trg_alcada_guarda` só em `internal_transactions` e `doc_gen_documentos`;
  nas 6 tabelas só `trg_zz_alcada_trava_passo` (11/11). `fn_alcada_guarda_processo` não existe.
  `fn_alcada_guarda` viva = a da Etapa 1 (md5 `587a4aa3…`), já genérica por tabela;
  `fn_alcada_contexto` já cobre as 6.
- **Funções INVOKER que escrevem nas 6 tabelas** (`pg_proc`): `desfazer_reajuste`
  (contracts.current_value, só baixa), `fn_blueprint_publish_snapshot` (INSERT sem aprovação),
  `risk_evaluations_espelhar` (pontuações do risco) e `risk_events_materializar` (status do
  risco). Nenhuma grava `approval_*`. As RPCs `fn_alcada_enviar/aprovar/rejeitar` ligam a marca só
  no UPDATE da aprovação e aplicam `p_extra` com ela desligada (passa pela trava).
- **Front**: nas 6 tabelas a aprovação só é gravada pelo `approvalService` (RPC);
  `contractService.duplicateContract` insere RASCUNHO com cadeia vazia. Os demais
  `update`/`insert` não mandam `approval_*`.
- **Uso em produção**: 51 contratos e 27 pedidos, todos RASCUNHO; 2.679 etapas RASCUNHO e 1
  APROVADA; 0 solicitações; 0 riscos; 13 plantas sem aprovação. Ligar a trava não muda nenhum
  registro existente.
- **Já travado antes**: a solicitação de compra (`fn_purchase_requests_guard` e
  `fn_purchase_request_items_guard` recusam mudar o conteúdo enviado ou aprovado) e a planta
  (`fn_blueprint_snapshot_so_aprovacao`: só as colunas de aprovação mudam).

### Decisões do usuário (28/11), literais

- Contrato, pedido de compra e etapa de processo, valor que sobe depois de aprovado: **"Aumento
  reabre (Recomendado)"** — "Mesma regra dos títulos: valor maior que o aprovado volta para
  aprovação; baixar mantém. Inclui o reajuste e o aditivo de contrato aprovado: eles reabrem a
  aprovação."
- Risco aprovado editado depois: **"Edição reabre (Recomendado)"** — "Mudar estratégia, gatilho,
  pontuação ou plano de um risco aprovado volta para aprovação. Mudar só o status (monitorar,
  materializar, encerrar) mantém."

### Desenho

Migration `aplicar_20271128980000_alcada_guarda_tabelas.sql`:
1. `trg_alcada_guarda` nas 6 tabelas (a trava de API dos títulos/ofícios vale igual).
2. `fn_alcada_guarda` recriada da viva (md5 conferido) com o bloco "Etapa 2": item com
   aprovação dada ou em curso que ainda a carrega — valor (`fn_alcada_contexto`) do NEW maior que
   o do OLD reabre (PENDENTE, cadeia zerada, níveis nunca menores que os de antes); risco com o
   conteúdo mudado reabre; organização mudada pelo servidor reabre. Qualquer escritor, fora da
   marca.
   - NEW contra OLD, e não um retrato como nos títulos: nestas tabelas não há marca de isenção que
     o membro ligue e desligue para esconder o aumento, então cada aumento aparece na escrita em
     que acontece. Consequência aceita: baixar e depois subir reabre na subida, mesmo abaixo do
     valor aprovado.
   - Etapa de processo APROVADA cujo valor sobe: **recusada**, não reaberta. A etapa aprovada já
     concluiu e o processo seguiu (`approveStep` → `advanceToNextStep`); reabrir a poria na fila e
     aprovar de novo andaria o processo outra vez. PENDENTE com passo reabre.
   - Solicitação de compra fica fora do bloco (já recusa a edição); planta também (imutável).
3. `trg_alcada_guarda_processo` em `process_instances` (desenho de 18/11).

Prova: `scripts/teste-alcada-guarda-tabelas.sql`. A prova da Etapa 1 passa a aceitar os dois md5
da `fn_alcada_guarda`.

## Estado

- [x] Etapa 1 — inventário refeito (acima, 28/11)
- [x] Etapa 1 — migration `aplicar_20271128920000_alcada_guarda_financeiro.sql`: ensaio em
  produção TUDO OK; aplicada duas vezes no mesmo ensaio, TUDO OK
- [x] Etapa 1 — prova `scripts/teste-alcada-guarda-financeiro.sql`: RED sem a migration (falha em
  "a grava APROVADO direto (PATCH)", veio `ok:1`); GREEN com ela
- [x] Etapa 1 r1 — retrato da aprovação + reativação + condomínio com OLD/NEW DEBIT na migration;
  portão do Asaas; prova com os contornos da revisão. RED com a r0: falha em "contorno
  business_status RETIDO reabre" (veio APROVADO/1/1); GREEN TUDO OK; 2× TUDO OK; probe da revisão:
  todos os contornos reabrem; prova dos ofícios montada com a r1: TUDO OK
- [x] Etapa 1 r2 — CHECK de status, "qualquer aumento reabre", favorecido do servidor contra o
  OLD, clone herdando o retrato, `fn_alcada_titulo_diverge` + portão (lista positiva e conferência
  na hora). Rebase sobre origin/main (#802). RED com a r1: falha em "N1: status 'pending' + outro
  fornecedor é recusado" (veio ok:1); GREEN TUDO OK; 2× TUDO OK; prova dos ofícios (do main) com
  a migration: TUDO OK; probe3: N1 recusado, N3–N6 e N8 reabrem, N7 recusado, N9 mantém
- [x] Etapa 1 r3 — DARF não sai pela Asaas; comentário do lock do CHECK; cancelado não reabre.
  Prova 1× e 2× TUDO OK; prova dos ofícios com a migration TUDO OK; vitest 71/71
- [x] Etapa 1 — autorização do usuário, aplicar, rodar a prova direto, publicar `asaas-payment`,
  PR, merge (#803, 28/11)
- [x] Etapa 2 — inventário refeito; decisões do usuário; migration escrita, ensaio compila (8
  gatilhos da trava, 1 do processo)
- [x] Etapa 2 — prova `scripts/teste-alcada-guarda-tabelas.sql`: RED sem a migration (falha em
  "contracts: a grava APROVADO direto (PATCH)", veio ok:1); GREEN; 2× TUDO OK; financeiro e
  ofícios montados com a migration TUDO OK. Cada rodada de correção tem o RED da versão anterior
  no cabeçalho da prova.
- [x] Etapa 2 — revisão adversarial independente, 4 rodadas, até Clean. Contornos achados e
  fechados (todos reproduzidos em ensaio):
  - volta por RASCUNHO/REJEITADO mantendo a cadeia → a regra vale para item com passos em
    qualquer status; RASCUNHO/REJEITADO só perdem a cadeia (inclui solicitação em PATCH separados);
  - processo movido pelo servidor com etapa em curso → as etapas não aprovadas perdem os passos;
  - A1 pedido com organization_id de outra org / NULL / empresa alheia — "não vejo aprovador" virava
    "qualquer um aprova" → `fn_alcada_pode_aprovar` e `fn_alcada_enviar` exigem membro da org do
    item; pedido de obra fica na org da obra;
  - A2 total do item em texto ("900000.") → só número JSON ou null; NaN/±Infinito recusados
    (contrato, solicitação, etapa e título);
  - A3 risco: lista do que reabre deixava campos de fora → lista do que MANTÉM;
  - A4/N5 etapa com aprovador por tipo liberada "abaixo do piso" → não libera;
  - N1/O2/O4 obra levada à outra org (por organization_id ou pela empresa), pedido ou solicitação
    aprovados lá, obra de volta → `trg_alcada_guarda_obra` (BEFORE UPDATE em projects);
  - R2 `fn_alcada_obra_tem_aprovacao` respondia sobre obra alheia → só obra das orgs do usuário.
  Aceitos (cabeçalho da migration): fornecedor zerando a org do pedido (NULL não envia nem
  aprova); obra com org diferente da da empresa trava pedido nela; corrida aprovar × mover obra em
  requisições simultâneas.
- [x] Etapa 2 — autorização do usuário, aplicar, prova direto, PR, merge (#816, 28/11)
- [x] Etapa 2 — os três casos menores (#819, abaixo)
- [x] Policies do dono em projects removidas (#824, abaixo)

## Etapa 2 — os três casos menores (28/11)

Pedido literal do usuário: "corrigir os três casos menores" (os aceitos no cabeçalho da 980000).
Migration `aplicar_20271128995000_alcada_obra_pedido_organizacao.sql` (aplicada com o nome antigo 990000 — prefixo colidiu com o tour), prova
`scripts/teste-alcada-obra-organizacao.sql`.

- Fornecedor zerando a org do pedido → a conferência "pedido na org da obra" lê a obra pelo
  servidor (`fn_alcada_obra_na_org`).
- Obra com org diferente da da empresa → pela API a obra não muda para org diferente da da empresa
  (troca-se a empresa); empresa com obras não muda de org (`trg_alcada_guarda_empresa`).
- Corrida aprovar × mover obra → as duas pontas travam a linha da outra (FOR SHARE); aprovar pedido
  ou solicitação confere, por qualquer escritor, que o item está na org da obra.
- Revisão adversarial (2 rodadas até Clean) achou e fechou: o criador da obra (policy antiga "Users
  can update their own projects") a punha em org de que não é membro, aprovava lá por outra conta e
  a trazia de volta — agora a obra só vai para org de quem grava, e a trava da obra responde dentro
  do gatilho; auxiliares DEFINER recusam chamada direta; obra sem org = "não".
- Aceitos: os 5 pedidos de fev/2026 com empresa de outra org não se duplicam; o dono de obra que não
  é membro da org dela não a salva pela tela se não enxerga a empresa (recontado em 28/11: 0 obras —
  a "1 obra" contada antes tinha a org só no settings, e o criador é membro).
- ~~Pendente de decisão do usuário: remover as 4 policies antigas~~ — decidido e feito (#824).

Estado: RED sem a migration (falha em "1 fornecedor zera a organização…", veio ok:1); GREEN 1× e
2×; prova da Etapa 2 sem e com; financeiro e ofícios com — TUDO OK. **Aplicada e no ar (#819,
28/11)**; as 4 provas rodadas direto no banco depois de aplicada: TUDO OK.

## Policies do dono em projects (28/11)

Pedido literal do usuário: "remover as 4 policies antigas numa frente própria" ("Users can
select/insert/update/delete their own projects", `auth.uid() = user_id`). Frente
`projects-policies-dono`. Migration `aplicar_20271128997500_projects_sem_policies_do_dono.sql`, prova
`scripts/teste-projects-sem-policies-do-dono.sql`.

- Inventário: 29 obras, todas com criador membro da org (coluna ou settings) — ninguém perde acesso
  a obra existente. Criação no app: projectService/empreendimentoService (settings.organizationId),
  servicesCommercialService e tg_services_convert_to_project (organization_id), Edge (service_role).
  Único caminho sem organização: Escritórios › Funil › "Criar projeto" — corrigido no mesmo PR
  (`useOrgWriteTarget('single')`, grava organization_id + settings.organizationId; `useConfirm` no
  lugar de `confirm()`; selo "Projeto ativo" sem pílula/caixa alta).
- Revisão independente (28/11) achou mais dois caminhos sem organização: "Importar Excel" e "Novo
  projeto" em "Todas" com "Sem vínculo" — `useProjectOperations` resolve pelo
  `useOrgWriteTarget('single')` (cancelar avisa); teste `useProjectOperationsOrganizacao` RED (4 de
  6 falham com o hook antigo) / GREEN. 0 registros ficam inacessíveis (todas as obras são de
  criador membro; superadmins são membros das 8 orgs).
- Ordem: front no ar ANTES de aplicar a migration.
- Estado: RED sem a migration ("x não lê a obra que criou na org A", veio ok:1); GREEN 1× e 2×;
  teste do front RED/GREEN; typecheck e check-ui-standard verdes.
- **Aplicada e no ar (#824, 28/11)**, depois do front: em projects só sobra `projects_org_access`;
  prova direto no banco: TUDO OK.

## Status final e pendências (atualizado em 29/11)

### No ar (aplicado no banco, mergeado e servido)

| Entrega | PR | Migration | Prova (direto no banco) |
|---|---|---|---|
| Ofícios: trava da aprovação | #802 | `aplicar_20271128410000_docgen_aprovacao_trava` | `teste-docgen-aprovacao-trava` |
| Etapa 1 — títulos: trava, retrato do aprovado, portão do Asaas | #803 | `aplicar_20271128920000_alcada_guarda_financeiro` | `teste-alcada-guarda-financeiro` |
| Etapa 2 — contratos, pedidos, solicitações, processos, plantas, riscos | #816 | `aplicar_20271128980000_alcada_guarda_tabelas` | `teste-alcada-guarda-tabelas` |
| Etapa 2 — pedido, obra e empresa na mesma organização | #819 | `aplicar_20271128995000_alcada_obra_pedido_organizacao` (aplicada como 990000) | `teste-alcada-obra-organizacao` |
| Obras: acesso só pela organização (saem as policies do dono) | #824 | `aplicar_20271128997500_projects_sem_policies_do_dono` | `teste-projects-sem-policies-do-dono` |
| Mover contrato: prévia avisa o que volta para aprovação no destino | #829 | `aplicar_20271128998500_previa_mover_contrato_aprovacoes` | `teste-previa-mover-contrato-aprovacoes` |

Com isso, a F14 (a migration `aplicar_20271118915100` de 18/11, que nunca entrou no banco) está
coberta em todas as tabelas com `approval_chain`. Não reaplicar a 915100 nem a 410000.

### Pendências

Nenhuma pendência de implementação. Os itens 1 e 2 foram feitos; os 3 e 4 são só acompanhamento
(decisões de 18/11, sem ação).

1. ~~**Prévia de "Mover contrato de organização"** sem aviso de que o aprovado volta para
   aprovação~~ — **feito** (frente `mover-contrato-aviso-alcada`): a prévia
   (`previa_mover_contrato_organizacao`, migration `aplicar_20271128998500_previa_mover_contrato_aprovacoes.sql`,
   prova `scripts/teste-previa-mover-contrato-aprovacoes.sql`) conta `titulos_reabrem`,
   `contrato_reabre` e `etapas_recomecam`; o modal mostra o aviso âmbar
   (`utils/moverContratoAprovacoes.ts`). De passagem, corrigido um bug que estava no ar: com
   impedimento (org igual, ou quem pede não é administrador) a prévia quebrava com 22P02
   ("malformed array literal", `v_impede || 'literal'`) em vez de mostrar a frase. **No ar (#829,
   aplicada em 28/11 depois do front servido; prova direto no banco: TUDO OK).** A função foi
   gravada com fim de linha CRLF (arquivo da frente depois do rebase): md5 vivo `b64b2895…`; sem os
   ``, `aaa35f81…` (o do ensaio). Inofensivo — várias funções do banco já têm ``. Migration
   futura que recrie esta função confere o md5 **lido do banco**.
2. ~~**Prova antiga `scripts/teste-alcada-no-servidor.sql`**~~ — decisão do usuário (28/11):
   "prova antiga superada". Ganhou cabeçalho ⛔ SUPERADA apontando para as 5 provas da tabela.
3. **Títulos só com o nome do favorecido**: dos títulos abertos aprovados, a maioria não tem
   `supplier_id`/`employee_id`/`party_id` (561 de 733 em 18/11). Vincular o cadastro a um deles
   reabre a aprovação (decisão de 18/11: não dá para provar que é o mesmo favorecido). Sem ação;
   só esperar o efeito.
4. **Os 46 títulos aprovados abaixo da faixa atual** (18/11): só a lista
   (`scripts/alcada-titulos-aprovados-abaixo-da-faixa.sql`), decisão do usuário. Sem ação.

### Aceitos (documentados nos cabeçalhos das migrations)

- Os 5 pedidos de fev/2026 com empresa de outra organização (organização = a da obra) não se
  duplicam: "o pedido fica na organização da obra".
- Reajuste/aditivo de contrato aprovado reabre a aprovação; em risco aprovado, só o status mantém.
- Aprovar pedido e mover a obra ao mesmo tempo, com travas em ordem oposta, pode abortar uma das
  duas transações (deadlock) — o resultado seguro.
- Baixar e depois subir o valor de contrato/pedido/etapa aprovado reabre na subida, mesmo abaixo do
  valor aprovado (a comparação é com o valor anterior, não com um retrato, como nos títulos).
