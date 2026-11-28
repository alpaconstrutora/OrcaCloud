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

## Estado em 28/11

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
   `internal_transactions`. `fn_alcada_guarda` **não** é recriada: a viva (PR #802) já é o corpo
   inteiro da 915100 — a migration só confere que é ela. **Pronto quando**: ensaio TUDO OK, duas
   vezes seguidas TUDO OK (idempotente), `segurancaMigrations`/`migrationsPrefixo` verdes; e,
   depois de autorizada, aplicada e a prova rodada direto (sem montar) dá TUDO OK.
2. `scripts/teste-alcada-guarda-financeiro.sql`. **Muda**: prova BEGIN…ROLLBACK com os casos
   financeiros da prova de 18/11, as 6 INVOKER pela API, a marca desligada depois de cada uma,
   `mover_contrato_organizacao` de verdade e a regressão dos ofícios. **Pronto quando**: sem a
   migration falha no 1º caso (RED); com ela, TUDO OK (GREEN).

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

## Estado

- [x] Etapa 1 — inventário refeito (acima, 28/11)
- [x] Etapa 1 — migration `aplicar_20271128920000_alcada_guarda_financeiro.sql`: ensaio em
  produção TUDO OK; aplicada duas vezes no mesmo ensaio, TUDO OK
- [x] Etapa 1 — prova `scripts/teste-alcada-guarda-financeiro.sql`: RED sem a migration (falha em
  "a grava APROVADO direto (PATCH)", veio `ok:1`); GREEN com ela
- [ ] Etapa 1 — autorização do usuário, aplicar, rodar a prova direto, PR, merge
- [ ] Etapa 2 — idem
