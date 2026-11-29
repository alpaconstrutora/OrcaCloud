# Réguas de cobrança livres (clientes, tarefas, contas a pagar) + Diretoria avisando por e-mail/WhatsApp

## Contexto

**Pedido (29/11), literal.** Primeiro, sobre a entrega pequena da Diretoria:

> Novo tipo "Tarefa de equipe vencendo": De acordo · A cobrança avisa por e-mail na hora: De acordo · Opcional, WhatsApp: Usar a integração com o OpenWA. Não usar o WhatsApp oficial (Meta) · Opcional, cobrança automática: De acordo

Depois, sobre a regra da cobrança automática:

> em Configurações do Sistema > Rotinas automaticas: implemente neste local as regras de rotina de cobrança. Nada fixo. O usuário pode definar datas e prazos como desejar. inclusive acrescentar régua de cobrança. Por exemplo. Faltando 5 dias para o vencimento, envia uma mensagrm de "seu boleto esta próximo do vencimento"; depois faltando 2 dias, envia aviso de faltam dois dias para, depois mais uma aviso de falta um dia. Se o boleto nao tiver sido pago em até dois dias outros aviso. isto é um exemplo. A ideia é total liberdade para fazer a regua com prazos e textos das mensagens

**Respostas às 4 perguntas:**
1. A régua de clientes **continua sendo editada em Financeiro › Cobrança automática**.
2. Quem edita a régua é quem tem a permissão "Cobrança automática · editar".
3. O contato do cliente deve ser **corrigido**.
4. Alvos: **títulos a receber, tarefas de equipe e contas a pagar**.

**O que já existe** (lido de `origin/main` e do banco em 29/11):
- **Régua de clientes ("Dunning"):** `dunning_rules`, `dunning_events` e a Edge Function `dunning-notifier`.
  - O job 40 roda de hora em hora. A tela é `components/DunningModule.tsx` com `services/dunningService.ts`.
  - Só e-mail (há `CHECK channel='email'`), só títulos a receber (`internal_transactions` CREDIT) e um disparo por título por etapa (`UNIQUE(transaction_id, rule_id)`).
  - Em produção: 6 etapas ativas (−7, −1, 0, +3, +15, +30, às 9h) e 80 envios.
- **Bug de contato.** O cliente é procurado por `ilike(name)`, e sem e-mail cai no **primeiro membro da org**: 63 dos 80 envios foram para a equipe. O título já tem o vínculo (`party_id` → `clients.id` em 454 de 456 títulos). Só 96 têm e-mail e nenhum tem telefone.
- **RLS de `dunning_rules`:** qualquer membro edita. A tela não confere `canEditDunning`.
- **Rotinas automáticas:**
  - `components/settings/RotinasAutomaticasSettings.tsx` é só para superadmin e só liga/desliga jobs, via `fn_rotinas_automaticas_listar` / `fn_rotina_automatica_definir` e o `CATALOGO` em `utils/rotinasAutomaticas.ts`;
  - a folha é injetada em `components/Settings.tsx` por `navDasConfiguracoes(ehSuperadmin)`.
- **E-mail de tarefa:** `task-alert-notifier` (a cada minuto) manda para `tasks.user_id` quando `alert_at <= now()` e `alert_sent_at` é nulo. `create_task` não preenche `alert_at`.
- **OpenWA:**
  - a fila é `wa_mensagens`, com `UNIQUE(organization_id, comando_id)`, `CHECK entidade_tipo = 'purchase_order'` e o gatilho `wa_tocar_campainha` que acorda o worker;
  - o uso é por org (`wa_uso_por_org`, hoje só a Alpa);
  - as regras puras estão em `utils/whatsappOpenwa.ts` (`chatIdDoTelefone`), e as Edge Functions já importam `../../../utils/…`;
  - **a conexão está "aguardando QR" desde 28/11**: o WhatsApp só entrega depois de ler o QR de novo.
- **Diretoria:**
  - `_diretoria_excecoes` só tem `tarefa_vencida` (`due_date < now()`);
  - `fn_diretoria_cobrar` cria a tarefa por `create_task`, sem `alert_at`.
- **Telefone de pessoa:** procurar em `organization_members.phone`, depois `profiles.phone`, depois `employees.phone` (pelo `user_id`). Das 4 pessoas com tarefa de equipe aberta, só 1 tem telefone.

**Resultado esperado:** réguas com quantas etapas o usuário quiser. Em cada etapa: quantos dias antes ou depois do vencimento, a hora, o canal (e-mail, WhatsApp ou os dois), os textos e se repete. Vale para clientes, tarefas e contas a pagar. Para de mandar quando o item é pago ou concluído. A Diretoria ganha o tipo "vencendo", e a cobrança manual avisa na hora por e-mail e WhatsApp.

## Desenho

### Banco: migration `aplicar_2027112?…_reguas_cobranca.sql` (só expande; conferir o prefixo com `ls` de todos os nomes)

- **`dunning_reguas`** (nova): `id`, `organization_id`, `nome`, `alvo` ∈ `titulo_receber | tarefa_equipe | conta_pagar`, `ativa`, `destinatarios uuid[]` (só `conta_pagar`: usuários da org), timestamps.
  - Backfill: uma régua "Cobrança de clientes" (`titulo_receber`) por org que já tem etapas.
- **`dunning_rules`** passa a ser uma ETAPA de régua:
  - `+ regua_id` (FK, com backfill);
  - `+ canais text[]` (default `{email}`, CHECK ⊂ `{email,whatsapp}`);
  - `+ whatsapp_template`;
  - `+ repetir_a_cada_dias` (null = não repete; ≥ 1);
  - `+ repetir_vezes` (null = enquanto estiver em aberto).
  - `days_offset` (livre, negativo = antes) e `trigger_hour` 0–23 continuam.
  - O CHECK `channel='email'` cai; `channel` fica por compatibilidade até o contract.
- **`dunning_events`:**
  - `+ entidade_tipo`, `+ entidade_id`, `+ ocorrencia int default 0` (repetição), `+ wa_mensagem_id`;
  - `transaction_id` passa a aceitar nulo, com backfill dos 80 eventos (`titulo_receber`, `entidade_id = transaction_id`);
  - status passa a aceitar também `sem_contato`;
  - `UNIQUE(rule_id, entidade_tipo, entidade_id, ocorrencia, channel)` substitui o antigo `(transaction_id, rule_id)`.
- **Permissão de escrita.** `_cobranca_pode_editar(p_org)` (DEFINER, REVOKE PUBLIC/anon) retorna verdadeiro se:
  - é `is_superadmin()`; ou
  - é membro com `canEditDunning='true'`; ou
  - é owner/admin sem `canEditDunning='false'` explícito, a mesma regra de `getDefaultPermissions`.

  **Conferir essa regra contra o cálculo de permissão efetiva do app antes de escrever.** Policies:
  - SELECT segue por conjunto (`organization_id IN (SELECT minhas_orgs_membro())`);
  - INSERT/UPDATE/DELETE de réguas e etapas exigem `_cobranca_pode_editar`;
  - eventos só têm SELECT/DELETE.
- **`wa_mensagens`:** o CHECK de `entidade_tipo` passa a aceitar `dunning_event`.
- **Diretoria:**
  - `_diretoria_excecoes` ganha `tarefa_vencendo`: tarefa de equipe aberta com `due_date` de agora até +3 dias. Vence hoje = `atencao`; de 1 a 3 dias = `acompanhar`. O responsável é o mesmo da vencida.
  - `fn_diretoria_cobrar` e `fn_diretoria_determinar` gravam `alert_at = now()` na tarefa criada, o que faz o e-mail sair pelo `task-alert-notifier`.
  - Toda função recriada repete REVOKE/GRANT literal no arquivo (trava `segurancaMigrations`).

### Executor: `dunning-notifier` generalizado

- **Regras puras novas** em `supabase/functions/_shared/reguaCobranca.ts`, testáveis pelo Vitest como o catálogo da Diretoria:
  - `etapaVence(etapa, vencimento, hoje)` devolve a ocorrência devida ou null. Conta o offset, a repetição a cada N dias e o limite de vezes.
  - `renderizar(template, vars, {html})` usa variáveis por alvo e escapa no HTML.
  - `contatoDaPessoa(membro, perfil, colaborador)`.
  - `VARIAVEIS[alvo]`, a lista que a tela mostra.
- **De hora em hora,** para cada régua ativa:
  1. Separa as etapas com `trigger_hour` igual à hora de Brasília.
  2. Busca os itens em aberto do alvo:
     - **`titulo_receber`:** CREDIT fora de `RECEBIDO/CANCELADO/RENEGOCIADO`. Contato = **`clients` por `party_id`**, sem fallback para a equipe; sem e-mail/telefone, grava `sem_contato`.
     - **`tarefa_equipe`:** `tasks` com `status='open'` e `assignee_employee_id` ou `space_id`. A data é `due_date` em Brasília. O destinatário é o login do colaborador, senão o dono.
     - **`conta_pagar`:** DEBIT com `status='PENDING'`. Os destinatários são os `destinatarios` da régua.
  3. Para cada item × etapa devida × canal, grava o evento (a UNIQUE garante a idempotência) e manda:
     - **e-mail** pelo Resend, como hoje;
     - **WhatsApp:** se a org está em `wa_uso_por_org` e há telefone (`chatIdDoTelefone`), insere em `wa_mensagens` com `comando_id = 'regua:' || event_id`, `entidade_tipo = 'dunning_event'` e o texto começando pelo nome da empresa, como no pedido. O worker e a campainha fazem o resto.
- **Falha de e-mail:** tenta de novo nas horas seguintes do mesmo dia (hoje nunca tenta de novo).
- **"Executar agora"** continua (JWT + `exigirMembro`).
- **WhatsApp da cobrança manual da Diretoria.** O `task-alert-notifier` também põe na fila do OpenWA, além do e-mail, as tarefas com `source_module='diretoria'`, quando a org usa o OpenWA e a pessoa tem telefone. `comando_id = 'tarefa:' || id || ':' || alert_at`.

### Telas

- **Componente compartilhado** `components/cobranca/EtapaForm.tsx`, extraído do `RuleModal` de `DunningModule.tsx`. Campos:
  - quando: "N dias antes", "no dia" ou "N dias depois";
  - hora: qualquer hora de 0 a 23;
  - canais;
  - assunto e texto do e-mail, texto do WhatsApp, com os botões de variável do alvo e a prévia;
  - repetir a cada N dias, até X vezes ou enquanto em aberto.
- **Configurações › Rotinas automáticas:**
  - **Visibilidade:** a folha aparece para superadmin OU para quem pode editar a cobrança em alguma org. `navDasConfiguracoes` passa a receber os dois sinais.
  - **Seção "Réguas de cobrança"** no topo (§6.14: nada abaixo de tabela):
    - lista das réguas da org do topo (`useOrgContext`; em "Todas", a união), com alvo, situação e nº de etapas;
    - "Nova régua" abre um `Sheet` com nome, alvo, destinatários (contas a pagar) e a lista de etapas (adicionar, editar, remover, reordenar);
    - as réguas novas já vêm com exemplos (desligadas): "Tarefas de equipe atrasadas" (+3 dias, repete a cada 7) e "Contas a pagar" (−3 e 0).
  - **A régua de clientes** aparece na lista com o atalho "Editar em Financeiro › Cobrança automática" (§18.1: um lugar só).
  - **A tabela de jobs** continua só para superadmin.
  - Botões desligados dizem o motivo; salvar não fecha (§25).
- **Financeiro › Cobrança automática** (continua sendo o lugar da régua de clientes):
  - usa o `EtapaForm` (ganha WhatsApp, hora livre e repetição);
  - confere `canEditDunning` com o motivo;
  - o Histórico mostra o canal e o "cliente sem contato".
- **Diretoria:** `TIPOS.tarefa_vencendo` em `supabase/functions/_shared/diretoriaCatalogo.ts`. O aviso da cobrança diz "e-mail enviado · WhatsApp na fila / sem telefone".

## Entregas (cada uma é um PR, nesta ordem)

1. **Diretoria** (pequena, independente):
   - tipo vencendo;
   - `alert_at` na cobrança e na determinação;
   - WhatsApp pelo `task-alert-notifier`;
   - CHECK de `wa_mensagens`.

   Ordem de publicação: migration → function → front.
2. **Banco e executor das réguas:**
   - migration (expand + backfill + permissões);
   - `_shared/reguaCobranca.ts` com testes;
   - `dunning-notifier` generalizado com o contato corrigido.

   O front velho continua funcionando: as colunas novas têm default, e réguas de outros alvos só nascem pela tela nova. A function nova vai ao ar ANTES do front da entrega 3.
3. **Telas:** `EtapaForm`, a seção em Rotinas automáticas e os ajustes do Financeiro.

**Rollback:** a migration só expande. Voltar = publicar a function anterior e reverter o front. O contract (tirar `channel` e `transaction_id`) fica para depois e não entra aqui.

## Arquivos principais

- **Banco:** `supabase/migrations/aplicar_…_diretoria_tarefa_vencendo.sql` e `aplicar_…_reguas_cobranca.sql`.
- **Functions:** `supabase/functions/dunning-notifier/index.ts`, `task-alert-notifier/index.ts`, `_shared/reguaCobranca.ts` (novo), `_shared/diretoriaCatalogo.ts`; reuso de `utils/whatsappOpenwa.ts`.
- **Telas:**
  - `components/DunningModule.tsx` e `components/cobranca/EtapaForm.tsx` (novo);
  - `components/settings/RotinasAutomaticasSettings.tsx` e `components/settings/ReguasCobrancaSection.tsx` (novo);
  - `components/Settings.tsx`.
- **Serviços:** `services/dunningService.ts`, `utils/rotinasAutomaticas.ts`.
- **Planos:** `docs/planos/2026-11-29-reguas-cobranca.md` (REGRA #6, com o pedido literal acima). O plano da Diretoria ganha a linha de andamento.

## Verificação

- **Provas SQL** (BEGIN…ROLLBACK, `pg_temp.como/au`), uma por migration, com RED sem a migration e sabotagens:
  - quem não pode editar não grava régua nem etapa;
  - owner/admin sem `false` explícito grava;
  - o backfill dos 80 eventos mantém a idempotência;
  - `tarefa_vencendo` conta igual a `tasks`;
  - cobrar grava `alert_at`.
- **Vitest** de `reguaCobranca.ts` (TDD):
  - −5/−2/−1/+2 no dia certo;
  - repetição a cada 7 até X;
  - item pago ou concluído não sai;
  - variáveis escapadas;
  - contato na ordem certa e sem a equipe como fallback.

  Também os testes de tela (`EtapaForm`, a seção de réguas, a visibilidade da folha), o tsc, o `check-ui-standard`, `orgContextGuard` e o build.
- **Em produção:**
  - uma régua de teste da Alpa para uma tarefa de equipe minha, com etapa "no dia" na próxima hora: o e-mail chega e o WhatsApp entra na fila (entrega depois de ler o QR);
  - "Executar agora" na régua de clientes não manda nada para a equipe;
  - `conferir-producao` e todos os jobs da CI verdes antes do merge.
- **Functions:** publicação de `dunning-notifier` e `task-alert-notifier` de pasta em `origin/main`, pelo usuário (ou por mim, se pedir), com a prova de que sem credencial dá 401.

## Andamento

- 29/11: plano aprovado pelo usuário; frente `reguas-cobranca` criada. Começo pela entrega 1 (Diretoria).
- 29/11 — **Entrega 1 (Diretoria) pronta.**
  - **Prova `scripts/teste-diretoria-ceo.sql`:** RED sem a migration ("as 2 tarefas de equipe que vencem em até 3 dias…"). Ensaio TUDO OK. As **5 sabotagens foram pegas**: cobrança sem aviso, determinação sem aviso, vencendo com a agenda pessoal, CHECK sem `task` e faixa errada.
  - **Migration `aplicar_20271129980000_diretoria_tarefa_vencendo.sql`** aplicada. As duas provas da Diretoria deram TUDO OK no banco, e o ACL está sem PUBLIC/anon.
  - **`_shared/reguaCobranca.ts`:** telefone da pessoa, chave do aviso e texto do WhatsApp. Vitest 8/8, RED antes.
  - **`task-alert-notifier`:**
    - tarefa da Diretoria entra na fila do OpenWA (`entidade_tipo='task'`), sem depender do e-mail;
    - a chave por (tarefa, aviso) não duplica nas repetições de minuto;
    - o rodapé do e-mail diz que foi a diretoria.
  - **Tela:**
    - `TIPOS.tarefa_vencendo`;
    - o aviso de "Cobrar" diz que a pessoa recebe agora por e-mail e, com telefone, pelo WhatsApp.
  - **Conferência:**
    - testes da Diretoria 84/84;
    - travas de migration 38/38;
    - tsc 0, `check-ui-standard` 0, build OK.
- 29/11 — **Entrega 1 no ar.** PR #836, merge `84b4bc1`.
  - A 1ª rodada de "testes (leves)" caiu em `UnitEditorBarra.test.tsx` (elevação das unidades, de outra frente). Ele passa isolado, e o `main` estava vermelho no mesmo job por outro teste instável (`ModeloDoEdital`).
  - Na 2ª rodada, todos os jobs ficaram verdes.
  - Falta publicar a `task-alert-notifier` (pasta `C:/D/frentes/publicar-task-alert`, em `84b4bc1`).
- 29/11 — **Entrega 2 (banco e motor) pronta.**
  - **Prova `scripts/teste-reguas-cobranca.sql`:**
    - RED sem a migration (`dunning_reguas` não existe); ensaio TUDO OK;
    - **6 sabotagens pegas:** owner/admin sem a permissão padrão, qualquer papel liberado, etapa gravável por membro comum, etapa com régua de outra org, unicidade sem ocorrência e `anon` com privilégio.
  - **Migration `aplicar_20271129981000_reguas_cobranca.sql`** aplicada. Prova TUDO OK no banco: 1 régua "Cobrança de clientes" (Alpa) com as 6 etapas e os 80 eventos.
  - **Ruling, a parte B da migration não é necessária.** A function nova grava o item em `entidade_tipo/entidade_id` e deixa `transaction_id` nulo, então a UNIQUE antiga `(transaction_id, rule_id)` não bloqueia repetição nem 2º canal. Ela continua valendo só para a function antiga enquanto esta estiver no ar. Custo se errado: nenhum envio novo é barrado (NULL não colide); tirar a UNIQUE fica para o contract.
  - **`_shared/reguaCobranca.ts`:** dias do vencimento, etapa devida (offset, repetição, limite), item em aberto, plano de envios, variáveis por alvo e texto. Vitest 21/21, com RED antes.
  - **`dunning-notifier` reescrita:**
    - réguas ativas × etapas da hora;
    - os 3 alvos;
    - contato do cliente pelo vínculo do título, sem cair na equipe (`sem_contato` no histórico);
    - e-mail e WhatsApp (fila do OpenWA);
    - e-mail que falhou é tentado de novo no mesmo dia.
  - **Catálogo:** a rotina `dunning-notifier-hourly` passa a se chamar "Réguas de cobrança".
  - **Conferência:** tsc 0; 489 testes (travas de migration, régua e Rotinas) passam.

- 29/11 — **Entrega 3 (telas) pronta na branch `feat/reguas-telas`** (sem push; falta revisão, PR e conferência no navegador).
  - **`components/cobranca/EtapaForm.tsx`** (extraído do `RuleModal`): quando (antes / no dia / depois + N), hora 0–23, canais, assunto e corpo HTML com prévia sanitizada, texto do WhatsApp (obrigatório quando marcado, com o aviso do número do ÒPURA), botões de `VARIAVEIS[alvo]` que entram no campo em que o usuário está, repetição (a cada N dias, mais X vezes ou enquanto em aberto). Editar não fecha ao salvar; criar fecha (§25).
  - **`components/cobranca/TabelaDeEtapas.tsx`**: a mesma tabela de etapas no Financeiro e no Sheet da régua.
  - **`utils/permissaoCobranca.ts`** (`podeEditarCobranca`, `orgsQueEditaCobranca`, `MOTIVO_SEM_EDICAO_COBRANCA`) = a regra de `_cobranca_pode_editar`; **`hooks/usePermissaoCobranca.ts`**.
  - **`utils/reguaCobranca.ts`**: reexporta o `_shared` e traz `resumoDaEtapa`, `resumoCurtoDasEtapas`, `validarEtapa` (limites das CHECKs).
  - **`services/dunningService.ts`**: tipos de régua/etapa/evento novos; `listReguas(org|null)`, `upsertRegua`, `deleteRegua`, `listEtapas`, `upsertEtapa`, `deleteEtapa`, `criarEtapasDeExemplo`; `listRules` lê as etapas da régua `titulo_receber`; `listEvents` aceita `null` e `alvo`. `channel` não é mais lido nem gravado.
  - **Financeiro › Cobrança automática**: organização por `useOrgContext` (o `AppRouter` não passa mais `activeOrganizationId || ''` — catraca 25 → 24); confere a permissão; interruptor da régua de clientes; Histórico em tabela com canal e "Cliente sem contato" / "Na fila do WhatsApp".
  - **Configurações › Rotinas automáticas**: seção "Réguas de cobrança" no topo (recolhível quando a tabela dos jobs está embaixo); a folha aparece para superadmin ou para quem edita a cobrança em alguma organização; jobs só para superadmin. A régua de clientes só aparece com o atalho para o Financeiro.
  - **`supabase/config.toml`**: `task-alert-notifier` e `dunning-notifier` com `verify_jwt = false`.
  - **Conferência:** tsc 0; `check-ui-standard` 0 nos 7 arquivos; 22 arquivos de teste (régua, telas, Rotinas, Settings e as travas) 169/169; build OK. Fora deste trabalho, `sindicoPortalDocumentosEdital.test.ts` falha também sem mudança nos arquivos que ele lê.
- 29/11 — **Entrega 3 no ar.** PR #841, merge `90a65e2`. Todos os jobs da CI verdes; `conferir-producao` OK ("Réguas de cobrança", "Editar em Financeiro › Cobrança automática").
- 29/11 — **Correção pedida pelo usuário:** "Não quero regra em dois lugares. Disse para manter a régua de cobrança no financeiro, não para criar outra".
  - Eu tinha lido a resposta 1 como "só a régua de clientes fica no Financeiro" e pus as réguas de tarefas e contas a pagar em Configurações › Rotinas automáticas.
  - **Corrigido:** TODAS as réguas ficam em Financeiro › Cobrança automática, nas abas Clientes, Tarefas e contas a pagar, e Histórico (de todas).
  - A seção saiu de Rotinas automáticas. A folha e a tela voltaram ao que eram antes do #841 (só superadmin, só os jobs).
  - Nenhuma régua de tarefas ou contas tinha sido criada (banco em 29/11: só a de clientes), então nada mudou de lugar no banco.
- 29/11 — **#843 no ar (`f1beeb1`), mas ainda errado.** O usuário corrigiu: "o pedido era financeiro continuar no financeiro, tarefas no Configurações › Rotinas automáticas. Tarefas nao tem nenhuma relacao com financeiro … Mover rotinas de tarefas para Configurações › Rotinas automáticas. SOMENTE TAREFAS".
- 29/11 — **Divisão final:**
  - **Financeiro › Cobrança automática:** abas Clientes, Contas a pagar e Histórico (só das duas).
  - **Configurações › Rotinas automáticas:** seção "Réguas de tarefas", só `tarefa_equipe`, no topo, recolhível para o superadmin, que vê os jobs embaixo. A folha aparece para superadmin ou para quem pode editar as réguas.
  - A seção recebe o tipo fixo da tela (`alvo`): a escolha "Para quem" saiu, e a lista traz só o tipo da tela.
  - Testes RED → GREEN: 91/91 nos afetados. tsc 0, `check-ui-standard` 0, build OK.

- 29/11 — **Régua editável já na criação.** O usuário: "Entregue totalmente editavel. Como pode ser uma regua se o usuário não consegue editar nada. Para de entregar sistema engessado".
  - Ao criar, a régua não mostra mais só um texto "Nasce com a etapa de exemplo… depois de criar…". As etapas viram um RASCUNHO editável na lista: abrir, mudar, ligar/desligar, apagar e "Nova etapa" funcionam antes de gravar.
  - "Criar régua" grava a régua e as etapas como ficaram (pode ser nenhuma), por `dunningService.criarEtapas`, que substitui `criarEtapasDeExemplo`.
  - Testes RED → GREEN (3 novos). tsc 0, `check-ui-standard` 0, build OK.
