-- ==========================================================================
-- Alçada no servidor, parte 2 — Etapa 1 (financeiro): a gravação direta não aprova título
-- Date: 2026-11-28
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md (Etapa 1)
--        (desenho e decisões do usuário: docs/planos/2026-11-18-seguranca-alcada-no-servidor.md)
-- Prova: scripts/teste-alcada-guarda-financeiro.sql
-- Achados: F14 e F59 da varredura Claude Security de 15/11
-- Base:  definições VIVAS no banco em 28/11 (pg_get_functiondef) de fn_org_e_condominio,
--        fn_titulo_nasce_na_alcada, fn_titulo_aprovacao_memoriza, fn_alcada_guarda (viva desde o
--        PR #802 = corpo da 915100) e das 6 funções INVOKER (fn_darf_criar, fn_darf_editar,
--        fn_darf_enviar_aprovacao, fn_darf_aprovar, fn_darf_rejeitar, fn_reconcile_group).
--        Em 28/11 todas eram IGUAIS às da base de 18/11 (as 6 = migrations 20271109300000,
--        20271026400000, 20271018050000; nasce/memoriza = 20271026400000).
--        É a parte financeira de aplicar_20271118915100_alcada_trava_servidor.sql, que NUNCA foi
--        aplicada: `ALTER FUNCTION … SET orcacloud.alcada_servidor` exige superusuário (42501 no
--        Supabase) e a transação inteira voltou. Aqui a marca é ligada por set_config DENTRO das
--        funções, como na parte 1 (aplicar_20271118915000_alcada_rpcs.sql, no ar).
-- ==========================================================================
-- O QUE FECHA (internal_transactions)
--   F14: qualquer membro aprovava título sem estar na alçada — PATCH {approval_status:'APROVADO'}
--        (trg_zz_alcada_trava_passo só dispara em UPDATE OF approval_chain), INSERT de título já
--        APROVADO, dois passos numa gravação (só o último era conferido), nível exigido rebaixado,
--        e a ida e volta: baixar o valor, aprovar na faixa menor, devolver o valor.
--   F59: o portão do Asaas (bloqueiosDoDisparo) confia em approval_status — que agora só a
--        aprovação grava.
--   Também: aprovação dada numa organização valendo noutra; aprovação que seguia depois de trocar o
--   FAVORECIDO; a memória de aprovação devolvendo APROVADO a título recriado com outro favorecido;
--   e um membro transformando a própria empresa em "condomínio" (fora da alçada).
--
-- O QUE MUDA
--   1. fn_org_e_condominio: só condomínio de verdade — organização do tipo CONDOMINIO (o usuário não
--      muda o tipo: trg_org_preserva_tipo) ligada a empreendimento de OUTRA organização. Antes
--      bastava um empreendimento apontar condominio_org_id para a organização, e qualquer membro da
--      dona edita o empreendimento. Em 28/11 os 2 condomínios (Bella Vista, Galeria Altavista)
--      cumprem; fn_titulo_nasce_na_alcada é a única função que a chama (e o portão do Asaas, por
--      service_role).
--   2. fn_alcada_org_condominio(uuid) — nova, SECURITY DEFINER: a mesma pergunta para quem escreve
--      (fn_org_e_condominio não é executável por authenticated). Já é chamada pelo corpo vivo de
--      fn_alcada_guarda (ramo internal_transactions) — sem ela, ligar a trava no título quebraria
--      toda gravação que muda a organização.
--   3. titulo_aprovacao_memoria guarda o favorecido (supplier_id, employee_id, party_id,
--      party_name); fn_titulo_nasce_na_alcada só devolve APROVADO ao título recriado pelo sync com
--      o MESMO favorecido (nome comparado sem maiúsculas/espaços, como na trava).
--   4. trg_alcada_guarda (BEFORE INSERT OR UPDATE) em internal_transactions, com a fn_alcada_guarda
--      VIVA (não recriada aqui — a dos ofícios, PR #802, já é o corpo inteiro da 915100; esta
--      migration confere que é ela). Nome 'trg_alcada_…' = primeiro BEFORE da tabela (ordem dos
--      gatilhos = ordem do nome; conferido abaixo): vê o que o cliente mandou, antes de
--      fn_titulo_nasce_na_alcada & cia. Para quem escreve pela API (authenticated/anon) sem a marca:
--        • INSERT não nasce APROVADO nem com passos; PENDENTE nasce com os níveis da faixa;
--        • UPDATE não vira APROVADO, não grava passo, não rebaixa níveis no meio da aprovação;
--        • título a pagar não vai para organização de condomínio.
--      E título a pagar APROVADO (ou PENDENTE com passo) volta a PENDENTE, cadeia zerada, níveis da
--      faixa (decisões do usuário de 18/11), quando: o valor sobe para faixa de piso maior (qualquer
--      escritor; pago fica pago_sem_alcada_em); muda de organização em aberto (qualquer escritor,
--      inclusive mover_contrato_organizacao, DEFINER); muda o favorecido em aberto (pela API;
--      mesmo id + nome novo mantém; preencher o id onde só havia o nome reabre).
--      Segue livre o que só TIRA aprovação: voltar a RASCUNHO (payableService.updateAvulso),
--      PENDENTE→REJEITADO sem passo (boletoService.cancelar).
--   5. As 6 funções SECURITY INVOKER que gravam aprovação de propósito, recriadas da definição
--      VIVA mudando só isto: guardam o valor de orcacloud.alcada_servidor ao entrar, ligam 'on' no
--      começo e devolvem o valor anterior no fim. O DARF grava a cadeia em todos os membros;
--      fn_reconcile_group (desmembramento) insere o saldo como CLONE do título, aprovação junto.
--      Por que devolver no fim (e não deixar ligada): set_config(…, true) vale até o fim da
--      TRANSAÇÃO, não da função — ligada, a marca liberaria a trava para tudo o que viesse depois
--      na mesma transação (uma função que chamasse estas e depois gravasse algo). Devolve o valor
--      ANTERIOR (não 'off' fixo, como a parte 1): se quem chamou já estava com a marca, segue com
--      ela. Erro no meio: a transação (ou o subbloco com EXCEPTION) desfaz o set_config junto.
--      As escritas dessas funções são fixas no código (nada do cliente vira campo de aprovação, a
--      não ser o clone, que copia um título que a RLS já deixa a pessoa ver).
--      O cliente não liga a marca: o PostgREST não executa SET, e nenhuma função do banco chama
--      set_config com nome de parâmetro variável (conferido em 28/11: 27 funções com set_config,
--      0 com nome não literal).
--
-- INVENTÁRIO DE 28/11 (quem grava approval_* em internal_transactions)
--   Funções INVOKER: só as 6 acima e as RPCs da parte 1 (fn_alcada_enviar/aprovar/rejeitar, com a
--   marca). As demais INVOKER que escrevem na tabela (fn_reconcile_match/unmatch,
--   fn_generate_internal_from_bank, fn_darf_gravar_encargos/desagrupar/dar_baixa/estornar,
--   fn_set_property_allocations, desfazer_reajuste) não tocam nos campos de aprovação.
--   Front: approvalService/financialApprovalService (RPCs), payableService.updateAvulso
--   (RASCUNHO + cadeia zerada), boletoService.cancelar (PENDENTE→REJEITADO). Edge Functions:
--   service_role (passa). Síndico: RPCs SECURITY DEFINER (passa).
--
-- REGRA #7 (CLAUDE.md)
--   P1: sem policy nova.
--   P2: fn_alcada_org_condominio é SECURITY DEFINER e só responde a membro da organização,
--       superadmin ou chamada sem usuário; REVOKE de PUBLIC e anon, EXECUTE para authenticated (a
--       trava roda como quem escreve) e service_role. fn_org_e_condominio, fn_titulo_nasce_na_alcada
--       e fn_titulo_aprovacao_memoriza seguem só de service_role (ACL viva repetida). As 6 INVOKER
--       seguem com a ACL viva (authenticated, service_role), REVOKE de PUBLIC e anon repetido.
--       fn_alcada_guarda (gatilho, INVOKER de propósito: current_user é quem escreve) não muda.
--   P3: sem Edge Function.
--
-- ORDEM: pode ir a qualquer momento — o front aprova pelas RPCs da parte 1 desde o PR #576 e não
-- grava approval_status = 'APROVADO' direto. Aba aberta com front de antes de 18/11: aprovar dá
-- "ALCADA_NAO_PERMITE … Recarregue a tela".
--
-- COMO CONFERIR
--   SELECT c.relname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
--    WHERE t.tgname = 'trg_alcada_guarda' ORDER BY 1;     -- doc_gen_documentos, internal_transactions
--   SELECT proname FROM pg_proc WHERE proname IN ('fn_darf_criar','fn_darf_editar',
--          'fn_darf_enviar_aprovacao','fn_darf_aprovar','fn_darf_rejeitar','fn_reconcile_group')
--      AND prosrc LIKE '%orcacloud.alcada_servidor%';      -- 6 linhas
--   SELECT condominio_org_id, fn_org_e_condominio(condominio_org_id) FROM empreendimentos
--    WHERE condominio_org_id IS NOT NULL;                   -- os 2 condomínios: true
--   npx supabase db query --linked -f scripts/teste-alcada-guarda-financeiro.sql   -- TUDO OK
--
-- ROLLBACK
--   DROP TRIGGER trg_alcada_guarda ON public.internal_transactions;
--   As 6 funções: o corpo de 18/11 (migrations citadas em Base) — ou deixar: sem o gatilho, a
--   marca não faz nada. DROP FUNCTION public.fn_alcada_org_condominio(uuid) só se a trava não
--   estiver em internal_transactions (o corpo de fn_alcada_guarda a chama nesse ramo).
--   fn_titulo_nasce_na_alcada / fn_titulo_aprovacao_memoriza: o corpo de 20271026400000 (as
--   colunas novas da memória podem ficar). fn_org_e_condominio: SELECT EXISTS (SELECT 1 FROM
--   public.empreendimentos e WHERE e.condominio_org_id = p_organization_id).
--
-- ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`.
--    NUNCA `supabase db push` (histórico de migrations furado — ver CLAUDE.md).
-- ==========================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── 0. A trava viva é a da 915100 (a dos ofícios, PR #802) ─────────────────────
-- Não é recriada aqui: o corpo vivo já tem o ramo do título. Se alguém a trocou, para tudo.
DO $do$
DECLARE
    v_src text;
BEGIN
    SELECT p.prosrc INTO v_src FROM pg_proc p WHERE p.oid = to_regprocedure('public.fn_alcada_guarda()');
    IF v_src IS NULL
       OR position('fn_alcada_org_condominio' IN v_src) = 0
       OR position('v_favorecido_mudou' IN v_src) = 0
       OR position('pago_sem_alcada_em' IN v_src) = 0
       OR position('orcacloud.alcada_servidor' IN v_src) = 0 THEN
        RAISE EXCEPTION 'fn_alcada_guarda ausente ou diferente da 915100 — conferir antes de ligar a trava no título.';
    END IF;
END
$do$;

-- ── 1. Organização de condomínio: só a de verdade ─────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_org_e_condominio(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
    -- 28/11/2026: além de um empreendimento apontar para ela, a organização tem de ser do tipo
    -- CONDOMINIO e o empreendimento, de OUTRA organização (a que operava o prédio). Antes, um
    -- membro apontava condominio_org_id para a própria empresa e ela saía da alçada.
    SELECT EXISTS (
        SELECT 1
          FROM public.empreendimentos e
          JOIN public.organizations o ON o.id = e.condominio_org_id
         WHERE e.condominio_org_id = p_organization_id
           AND e.organization_id IS DISTINCT FROM p_organization_id
           AND o.settings ->> 'tipo' = 'CONDOMINIO');
$function$;

REVOKE ALL ON FUNCTION public.fn_org_e_condominio(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_org_e_condominio(uuid) TO service_role;

-- ── 2. A mesma pergunta, para quem escreve ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_alcada_org_condominio(p_org uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
    SELECT CASE WHEN auth.uid() IS NULL OR public.is_org_member(p_org) OR public.is_superadmin()
                THEN public.fn_org_e_condominio(p_org)
                ELSE false END;
$fn$;

REVOKE ALL ON FUNCTION public.fn_alcada_org_condominio(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_alcada_org_condominio(uuid) TO authenticated, service_role;

-- ── 3. Memória de aprovação: só o mesmo favorecido ────────────────────────────
ALTER TABLE public.titulo_aprovacao_memoria
    ADD COLUMN IF NOT EXISTS supplier_id uuid,
    ADD COLUMN IF NOT EXISTS employee_id uuid,
    ADD COLUMN IF NOT EXISTS party_id    uuid,
    ADD COLUMN IF NOT EXISTS party_name  text;

CREATE OR REPLACE FUNCTION public.fn_titulo_aprovacao_memoriza()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
    IF OLD.direction = 'DEBIT' AND OLD.status = 'PENDING'
       AND OLD.approval_status = 'APROVADO'
       AND OLD.reference_id IS NOT NULL AND OLD.source_system IS NOT NULL THEN
        INSERT INTO public.titulo_aprovacao_memoria
            (organization_id, source_system, reference_id, entry_type, amount,
             approval_chain, approval_required_levels,
             supplier_id, employee_id, party_id, party_name)
        VALUES (OLD.organization_id, OLD.source_system, OLD.reference_id,
                COALESCE(OLD.entry_type, 'PRINCIPAL'), OLD.amount,
                COALESCE(OLD.approval_chain, '[]'::jsonb), COALESCE(OLD.approval_required_levels, 1),
                OLD.supplier_id, OLD.employee_id, OLD.party_id, OLD.party_name);
    END IF;
    RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_titulo_nasce_na_alcada()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    m record;
    v_niveis integer;
BEGIN
    IF COALESCE(NEW.status, 'PENDING') <> 'PENDING'
       OR COALESCE(NEW.business_status, '') IN ('RETIDO', 'CANCELADO', 'PAGO')
       OR COALESCE(NEW.source_system, '') IN ('ASAAS_FEE', 'DARF')
       OR COALESCE(NEW.entry_type, 'PRINCIPAL') = 'CONTRA'
       OR COALESCE(NEW.approval_status, 'RASCUNHO') <> 'RASCUNHO'
       -- 09/11/2026: tributo agrupado segue o DARF (fn_darf_enviar_aprovacao).
       -- Sem isto, o RASCUNHO que fn_darf_criar grava voltaria a PENDENTE pelo
       -- gatilho de UPDATE, e o DARF nasceria "aguardando aprovação".
       OR NEW.darf_id IS NOT NULL
       OR public.fn_org_e_condominio(NEW.organization_id) THEN
        RETURN NEW;
    END IF;

    -- Mesmo título recriado pelo sync, mesmo valor e MESMO FAVORECIDO, nos últimos 30 dias →
    -- continua aprovado. (28/11/2026: antes bastava a referência e o valor — apagar e recriar o
    -- título com outro fornecedor trazia a aprovação junto.) Nome comparado como na trava
    -- (fn_alcada_guarda): sem maiúsculas e com os espaços normalizados.
    IF TG_OP = 'INSERT' AND NEW.reference_id IS NOT NULL AND NEW.source_system IS NOT NULL THEN
        SELECT * INTO m
          FROM public.titulo_aprovacao_memoria mm
         WHERE mm.organization_id = NEW.organization_id
           AND mm.source_system = NEW.source_system
           AND mm.reference_id = NEW.reference_id
           AND mm.entry_type = COALESCE(NEW.entry_type, 'PRINCIPAL')
           AND mm.amount = NEW.amount
           AND mm.supplier_id IS NOT DISTINCT FROM NEW.supplier_id
           AND mm.employee_id IS NOT DISTINCT FROM NEW.employee_id
           AND mm.party_id IS NOT DISTINCT FROM NEW.party_id
           AND lower(regexp_replace(btrim(COALESCE(mm.party_name, '')), '\s+', ' ', 'g'))
             = lower(regexp_replace(btrim(COALESCE(NEW.party_name, '')), '\s+', ' ', 'g'))
           AND mm.apagado_em > now() - interval '30 days'
         ORDER BY mm.apagado_em DESC
         LIMIT 1;
        IF FOUND THEN
            NEW.approval_status          := 'APROVADO';
            NEW.approval_chain           := m.approval_chain;
            NEW.approval_required_levels := m.approval_required_levels;
            DELETE FROM public.titulo_aprovacao_memoria
             WHERE organization_id = m.organization_id AND source_system = m.source_system
               AND reference_id = m.reference_id AND entry_type = m.entry_type;
            RETURN NEW;
        END IF;
    END IF;

    SELECT r.required_levels INTO v_niveis
      FROM public.fn_resolve_approval_levels(NEW.organization_id, NEW.amount) r;
    NEW.approval_status          := 'PENDENTE';
    NEW.approval_chain           := '[]'::jsonb;
    NEW.approval_required_levels := COALESCE(v_niveis, 1);
    RETURN NEW;
END;
$function$;

-- Funções de gatilho: ninguém as chama por RPC (ACL viva: postgres e service_role).
REVOKE ALL ON FUNCTION public.fn_titulo_aprovacao_memoriza() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_titulo_nasce_na_alcada() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_titulo_aprovacao_memoriza() TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_titulo_nasce_na_alcada() TO service_role;

-- ── 4. As 6 funções INVOKER que gravam aprovação de propósito ─────────────────
-- Definição VIVA de 28/11 (pg_get_functiondef), sem outra mudança além das 3 linhas da marca
-- (v_alcada_antes no DECLARE, 'on' no começo, o valor anterior de volta antes do fim).
-- Têm de vir ANTES do gatilho: entre o gatilho e elas, o DARF e o desmembramento seriam recusados.

CREATE OR REPLACE FUNCTION public.fn_darf_criar(p_darf_id uuid, p_tributo_ids uuid[], p_due_date date, p_multa numeric, p_juros numeric, p_dados jsonb, p_categoria_encargos jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    v_ids   uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(p_tributo_ids, '{}'::uuid[])) x WHERE x IS NOT NULL);
    v_multa numeric := COALESCE(p_multa, 0);
    v_juros numeric := COALESCE(p_juros, 0);
    v_achados int;
    v_org   uuid;
    v_comp  date;
    v_barras text := NULLIF(regexp_replace(COALESCE(p_dados ->> 'codigo_barras', ''), '\D', '', 'g'), '');
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    IF p_darf_id IS NULL OR p_due_date IS NULL THEN
        RAISE EXCEPTION 'Informe o vencimento do DARF.' USING ERRCODE = 'P0001';
    END IF;
    IF v_multa < 0 OR v_juros < 0 THEN
        RAISE EXCEPTION 'Multa e juros não podem ser negativos.' USING ERRCODE = 'P0001';
    END IF;
    -- 09/11/2026: sem mínimo — 1 tributo basta (o mínimo de 2 caiu a pedido do usuário).
    IF cardinality(v_ids) = 0 THEN
        RAISE EXCEPTION 'Selecione ao menos um tributo.' USING ERRCODE = 'P0001';
    END IF;

    -- Trava os tributos (ordem fixa: sem deadlock entre duas criações).
    PERFORM 1 FROM public.internal_transactions WHERE id = ANY(v_ids) ORDER BY id FOR UPDATE;

    SELECT count(*),
           min(organization_id::text)::uuid,
           min(date_trunc('month', transaction_date)::date)
      INTO v_achados, v_org, v_comp
      FROM public.internal_transactions
     WHERE id = ANY(v_ids);

    IF v_achados <> cardinality(v_ids) THEN
        RAISE EXCEPTION 'Algum tributo não foi encontrado ou você não tem acesso a ele.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions
                WHERE id = ANY(v_ids) AND (party_type IS DISTINCT FROM 'TAX' OR direction <> 'DEBIT')) THEN
        RAISE EXCEPTION 'Só tributos entram em um DARF.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions WHERE id = ANY(v_ids) AND darf_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Algum tributo já está em outro DARF.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions
                WHERE id = ANY(v_ids)
                  AND (status <> 'PENDING' OR COALESCE(business_status, 'PREVISTO') <> 'PREVISTO')) THEN
        RAISE EXCEPTION 'Só tributos em aberto (a pagar ou vencidos) entram no DARF — pago, retido pelo cliente ou cancelado fica de fora.'
            USING ERRCODE = 'P0001';
    END IF;
    IF (SELECT count(DISTINCT organization_id) FROM public.internal_transactions WHERE id = ANY(v_ids)) > 1 THEN
        RAISE EXCEPTION 'Um DARF é de uma organização só.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions WHERE id = ANY(v_ids) AND transaction_date IS NULL)
       OR (SELECT count(DISTINCT date_trunc('month', transaction_date)) FROM public.internal_transactions WHERE id = ANY(v_ids)) > 1 THEN
        RAISE EXCEPTION 'Um DARF só junta tributos da mesma competência.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.reconciliation_matches WHERE internal_transaction_id = ANY(v_ids)) THEN
        RAISE EXCEPTION 'Algum tributo já está conciliado com o extrato.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.supplier_payments
                WHERE transaction_id = ANY(v_ids) AND status IN ('APPROVED', 'PENDING', 'SCHEDULED', 'DONE')) THEN
        RAISE EXCEPTION 'Algum tributo tem pagamento pela Asaas em andamento ou já feito.' USING ERRCODE = 'P0001';
    END IF;

    PERFORM set_config('darf.rpc', 'on', true);

    INSERT INTO public.darfs (id, organization_id, competencia, due_date,
                              codigo_barras, numero_documento, observacao, documento_path, documento_nome)
    VALUES (p_darf_id, v_org, v_comp, p_due_date,
            v_barras,
            NULLIF(btrim(p_dados ->> 'numero_documento'), ''),
            NULLIF(btrim(p_dados ->> 'observacao'), ''),
            NULLIF(p_dados ->> 'documento_path', ''),
            NULLIF(p_dados ->> 'documento_nome', ''));

    -- A aprovação individual do tributo (todo título nasce PENDENTE desde 26/10)
    -- não vale para a guia: o DARF nasce RASCUNHO e só entra em Aprovações — e em
    -- Contas a Pagar — quando enviado (fn_darf_enviar_aprovacao).
    UPDATE public.internal_transactions
       SET darf_id = p_darf_id,
           due_date_antes_darf = due_date,
           due_date = p_due_date,
           approval_status = 'RASCUNHO',
           approval_chain = '[]'::jsonb,
           approval_required_levels = 1,
           updated_at = now()
     WHERE id = ANY(v_ids);

    PERFORM public.fn_darf_gravar_encargos(p_darf_id, v_org, v_comp, p_due_date, v_multa, v_juros, p_categoria_encargos);

    PERFORM set_config('darf.rpc', 'off', true);
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
    RETURN p_darf_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_editar(p_darf_id uuid, p_due_date date, p_multa numeric, p_juros numeric, p_dados jsonb, p_categoria_encargos jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    d       public.darfs%ROWTYPE;
    s       record;
    v_multa numeric := COALESCE(p_multa, 0);
    v_juros numeric := COALESCE(p_juros, 0);
    v_multa_atual numeric;
    v_juros_atual numeric;
    v_total_antes numeric;
    v_total_depois numeric;
    v_aprov_antes text;
    v_niveis integer;
    v_cadeia jsonb;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    SELECT * INTO d FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    SELECT * INTO s FROM public.fn_darf_situacao(p_darf_id);

    IF v_multa < 0 OR v_juros < 0 THEN
        RAISE EXCEPTION 'Multa e juros não podem ser negativos.' USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE(sum(amount) FILTER (WHERE reference_id = 'darf-' || p_darf_id || '-multa'), 0),
           COALESCE(sum(amount) FILTER (WHERE reference_id = 'darf-' || p_darf_id || '-juros'), 0),
           COALESCE(sum(amount), 0)
      INTO v_multa_atual, v_juros_atual, v_total_antes
      FROM public.internal_transactions WHERE darf_id = p_darf_id;
    v_aprov_antes := public.fn_darf_aprovacao(p_darf_id);

    IF s.n_pagos > 0 THEN
        IF p_due_date IS DISTINCT FROM d.due_date OR v_multa <> v_multa_atual OR v_juros <> v_juros_atual THEN
            RAISE EXCEPTION 'DARF pago: vencimento, multa e juros só mudam depois de estornar a baixa em Contas a Pagar.'
                USING ERRCODE = 'P0001';
        END IF;
    ELSE
        IF p_due_date IS NULL THEN
            RAISE EXCEPTION 'Informe o vencimento do DARF.' USING ERRCODE = 'P0001';
        END IF;
        -- 09/11/2026: enviado = fechado. Texto IDÊNTICO a MOTIVO_DARF_AGUARDANDO (utils/darf.ts).
        IF v_aprov_antes = 'PENDENTE'
           AND (p_due_date IS DISTINCT FROM d.due_date OR v_multa <> v_multa_atual OR v_juros <> v_juros_atual) THEN
            RAISE EXCEPTION 'DARF aguardando aprovação em Financeiro › Aprovações: vencimento, multa e juros só mudam depois de aprovado ou rejeitado.'
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    PERFORM set_config('darf.rpc', 'on', true);

    UPDATE public.darfs
       SET due_date = COALESCE(p_due_date, due_date),
           codigo_barras = NULLIF(regexp_replace(COALESCE(p_dados ->> 'codigo_barras', ''), '\D', '', 'g'), ''),
           numero_documento = NULLIF(btrim(p_dados ->> 'numero_documento'), ''),
           observacao = NULLIF(btrim(p_dados ->> 'observacao'), ''),
           documento_path = NULLIF(p_dados ->> 'documento_path', ''),
           documento_nome = NULLIF(p_dados ->> 'documento_nome', ''),
           updated_at = now()
     WHERE id = p_darf_id;

    IF s.n_pagos = 0 THEN
        UPDATE public.internal_transactions
           SET due_date = p_due_date, updated_at = now()
         WHERE darf_id = p_darf_id AND party_type = 'TAX' AND due_date IS DISTINCT FROM p_due_date;
        PERFORM public.fn_darf_gravar_encargos(p_darf_id, d.organization_id, d.competencia, p_due_date,
                                               v_multa, v_juros, p_categoria_encargos);

        SELECT COALESCE(sum(amount), 0) INTO v_total_depois
          FROM public.internal_transactions WHERE darf_id = p_darf_id;
        IF v_total_depois <> v_total_antes THEN
            IF v_aprov_antes = 'REJEITADO' THEN
                SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                                 ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
                  INTO v_cadeia FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;
                UPDATE public.internal_transactions
                   SET approval_status = 'REJEITADO', approval_chain = v_cadeia, updated_at = now()
                 WHERE darf_id = p_darf_id AND approval_status IS DISTINCT FROM 'REJEITADO';
            ELSIF v_aprov_antes IN ('APROVADO', 'PENDENTE') THEN
                SELECT nn.niveis INTO v_niveis FROM public.fn_darf_niveis(p_darf_id) nn;
                UPDATE public.internal_transactions
                   SET approval_status = 'PENDENTE', approval_chain = '[]'::jsonb,
                       approval_required_levels = COALESCE(v_niveis, 1), updated_at = now()
                 WHERE darf_id = p_darf_id;
            END IF;
        END IF;
    END IF;

    PERFORM set_config('darf.rpc', 'off', true);
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_enviar_aprovacao(p_darf_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    s record;
    v_niveis integer;
    v_aprov text;
    v_cadeia jsonb;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    PERFORM 1 FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    SELECT * INTO s FROM public.fn_darf_situacao(p_darf_id);
    IF s.n_pagos > 0 THEN
        RAISE EXCEPTION 'DARF pago não vai para aprovação.' USING ERRCODE = 'P0001';
    END IF;
    v_aprov := public.fn_darf_aprovacao(p_darf_id);
    IF v_aprov = 'PENDENTE' THEN
        RAISE EXCEPTION 'Este DARF já está em Financeiro › Aprovações.' USING ERRCODE = 'P0001';
    END IF;
    SELECT n.niveis INTO v_niveis FROM public.fn_darf_niveis(p_darf_id) n;
    -- Reenvio de rejeitado preserva a cadeia (histórico da rejeição); fn_darf_aprovar
    -- só conta o que vem depois da última rejeição. Qualquer outro envio recomeça vazio.
    IF v_aprov = 'REJEITADO' THEN
        SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                         ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
          INTO v_cadeia FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;
    ELSE
        v_cadeia := '[]'::jsonb;
    END IF;

    UPDATE public.internal_transactions
       SET approval_status = 'PENDENTE',
           approval_chain = v_cadeia,
           approval_required_levels = COALESCE(v_niveis, 1),
           updated_at = now()
     WHERE darf_id = p_darf_id;
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_aprovar(p_darf_id uuid, p_nivel integer, p_por text, p_obs text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    n record;
    v_cadeia jsonb;
    v_niveis_aprovados int[];
    v_completo boolean;
    v_status text;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    PERFORM 1 FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    IF public.fn_darf_aprovacao(p_darf_id) <> 'PENDENTE' THEN
        RAISE EXCEPTION 'DARF não está pendente de aprovação.' USING ERRCODE = 'P0001';
    END IF;
    IF p_nivel NOT IN (1, 2) THEN
        RAISE EXCEPTION 'Nível de aprovação inválido.' USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO n FROM public.fn_darf_niveis(p_darf_id);

    SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                     ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
      INTO v_cadeia
      FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;

    v_cadeia := v_cadeia || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'level', p_nivel,
        'role', CASE WHEN p_nivel = 1 THEN n.rotulo1 ELSE n.rotulo2 END,
        'action', 'APROVADO',
        'approved_by', COALESCE(NULLIF(btrim(p_por), ''), auth.jwt() ->> 'email'),
        'approved_at', to_jsonb(now()),
        'notes', NULLIF(btrim(p_obs), ''))));

    -- Só a rodada atual (depois da última rejeição) — mesma regra de
    -- utils/situacaoAprovacaoTitulo.niveisAprovadosNaRodada.
    SELECT array_agg(DISTINCT (x.e ->> 'level')::int) INTO v_niveis_aprovados
      FROM jsonb_array_elements(v_cadeia) WITH ORDINALITY AS x(e, i)
     WHERE x.e ->> 'action' = 'APROVADO'
       AND x.i > COALESCE((SELECT max(y.j) FROM jsonb_array_elements(v_cadeia) WITH ORDINALITY AS y(f, j)
                            WHERE y.f ->> 'action' = 'REJEITADO'), 0);
    v_completo := CASE WHEN n.niveis = 1 THEN 1 = ANY(v_niveis_aprovados)
                       ELSE 1 = ANY(v_niveis_aprovados) AND 2 = ANY(v_niveis_aprovados) END;
    v_status := CASE WHEN v_completo THEN 'APROVADO' ELSE 'PENDENTE' END;

    UPDATE public.internal_transactions
       SET approval_chain = v_cadeia,
           approval_status = v_status,
           approval_required_levels = n.niveis,
           updated_at = now()
     WHERE darf_id = p_darf_id;
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
    RETURN v_status;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_rejeitar(p_darf_id uuid, p_por text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    v_cadeia jsonb;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    IF NULLIF(btrim(p_motivo), '') IS NULL THEN
        RAISE EXCEPTION 'Informe o motivo da rejeição.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    IF public.fn_darf_aprovacao(p_darf_id) <> 'PENDENTE' THEN
        RAISE EXCEPTION 'DARF não está pendente de aprovação.' USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                     ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
      INTO v_cadeia
      FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;
    v_cadeia := v_cadeia || jsonb_build_array(jsonb_build_object(
        'level', 1, 'role', 'Rejeição', 'action', 'REJEITADO',
        'approved_by', COALESCE(NULLIF(btrim(p_por), ''), auth.jwt() ->> 'email'),
        'approved_at', to_jsonb(now()), 'notes', btrim(p_motivo)));

    UPDATE public.internal_transactions
       SET approval_chain = v_cadeia, approval_status = 'REJEITADO', updated_at = now()
     WHERE darf_id = p_darf_id;
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_reconcile_group(p_bank_ids uuid[], p_internal_ids uuid[], p_mode text, p_params jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    -- Origens cujo `amount` a sincronização regrava (upsert/delete+insert pela
    -- origem, SEM poupar título pago — levantamento de 29/09/2026 no plano):
    -- mudar o valor aqui seria desfeito em silêncio. Mesma lista de
    -- ORIGENS_VALOR_SINCRONIZADO (utils/reconciliationSelection.ts).
    c_origens_sync  constant text[] := ARRAY['PROJECT', 'COMMERCIAL', 'PURCHASE_ORDER', 'CONTRACT_PARCELADO', 'CONTRACT_MEASUREMENT', 'CONTRACT_AVISTA', 'CONTRACT_RECURRING', 'LABOR', 'DEBT_INSTALLMENT', 'BOLETO'];

    v_org           uuid;
    v_org_extrato   uuid;
    v_conta         uuid;
    v_dir           text;
    v_n_bank        int;
    v_n_int         int;
    v_n_dir         int;
    v_sum_bank      numeric;
    v_sum_int       numeric;
    v_diff          numeric;
    v_tol           numeric;
    v_max_date      date;
    v_params        jsonb := COALESCE(p_params, '{}'::jsonb);
    v_cat           text;
    v_new_id        uuid;
    v_created       uuid[] := ARRAY[]::uuid[];
    v_saldo_id      uuid;
    v_match_ids     uuid[] := ARRAY[]::uuid[];
    v_ret           jsonb;
    v_split         public.internal_transactions%ROWTYPE;
    v_first         public.internal_transactions%ROWTYPE;
    v_antes         jsonb;
    v_bid           uuid;
    v_iid           uuid;
    v_residual      numeric;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    IF p_mode NOT IN ('EXACT', 'ADJUSTMENT', 'EXCESS', 'PARTIAL', 'ADJUST_VALUE') THEN
        RAISE EXCEPTION 'Modo de conciliação inválido: %', p_mode USING ERRCODE = 'check_violation';
    END IF;

    SELECT array_agg(DISTINCT x) INTO p_bank_ids FROM unnest(p_bank_ids) x WHERE x IS NOT NULL;
    SELECT array_agg(DISTINCT x) INTO p_internal_ids FROM unnest(p_internal_ids) x WHERE x IS NOT NULL;
    IF COALESCE(array_length(p_bank_ids, 1), 0) = 0 OR COALESCE(array_length(p_internal_ids, 1), 0) = 0 THEN
        RAISE EXCEPTION 'Selecione ao menos 1 movimento do extrato e 1 lançamento.' USING ERRCODE = 'check_violation';
    END IF;

    -- Trava tudo antes de decidir (ordem por id evita deadlock entre duas abas).
    PERFORM 1 FROM public.bank_transactions WHERE id = ANY(p_bank_ids) ORDER BY id FOR UPDATE;
    PERFORM 1 FROM public.internal_transactions WHERE id = ANY(p_internal_ids) ORDER BY id FOR UPDATE;

    SELECT count(*), sum(abs(amount)), min(organization_id::text)::uuid, max(transaction_date),
           CASE WHEN count(DISTINCT bank_account_id) = 1 THEN min(bank_account_id::text)::uuid END
      INTO v_n_bank, v_sum_bank, v_org_extrato, v_max_date, v_conta
      FROM public.bank_transactions WHERE id = ANY(p_bank_ids);
    -- valor_esperado = bruto menos os tributos retidos pelo cliente (o que o
    -- banco de fato credita). Sem retenção é igual ao amount.
    SELECT count(*), sum(abs(public.valor_esperado(it))), min(it.organization_id::text)::uuid
      INTO v_n_int, v_sum_int, v_org
      FROM public.internal_transactions it WHERE it.id = ANY(p_internal_ids);

    IF v_n_bank <> array_length(p_bank_ids, 1) THEN
        RAISE EXCEPTION 'Movimento bancário não encontrado (ou sem acesso).' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_n_int <> array_length(p_internal_ids, 1) THEN
        RAISE EXCEPTION 'Lançamento interno não encontrado (ou sem acesso).' USING ERRCODE = 'no_data_found';
    END IF;

    IF (SELECT count(DISTINCT organization_id) FROM public.internal_transactions WHERE id = ANY(p_internal_ids)) > 1 THEN
        RAISE EXCEPTION 'Os lançamentos selecionados são de organizações diferentes — concilie cada organização separadamente.' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.bank_transactions bt
                WHERE bt.id = ANY(p_bank_ids)
                  AND bt.organization_id <> v_org
                  AND NOT public.fn_conta_atende_org(bt.bank_account_id, v_org)) THEN
        RAISE EXCEPTION 'Há movimento de conta bancária que não atende a organização dos lançamentos. Para aceitar, marque a organização em Minha Organização › Contas › "Atende também".' USING ERRCODE = 'check_violation';
    END IF;

    SELECT min(direction), count(DISTINCT direction) INTO v_dir, v_n_dir FROM (
        SELECT direction FROM public.bank_transactions WHERE id = ANY(p_bank_ids)
        UNION ALL
        SELECT direction FROM public.internal_transactions WHERE id = ANY(p_internal_ids)) d;
    IF v_n_dir > 1 THEN
        RAISE EXCEPTION 'A seleção mistura entradas e saídas — concilie cada direção separadamente.' USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (SELECT 1 FROM public.bank_transactions
                WHERE id = ANY(p_bank_ids) AND status IN ('MATCHED', 'IGNORED', 'TRANSFER', 'LOCKED')) THEN
        RAISE EXCEPTION 'Há movimento do extrato já conciliado, ignorado, transferência ou bloqueado na seleção.' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions
                WHERE id = ANY(p_internal_ids) AND status IN ('CONCILIATED', 'CANCELLED')) THEN
        RAISE EXCEPTION 'Há lançamento já conciliado ou cancelado na seleção.' USING ERRCODE = 'check_violation';
    END IF;

    v_diff := round(v_sum_bank - v_sum_int, 2);

    -- ── Resolve a diferença conforme o modo ─────────────────────────────────
    IF p_mode = 'EXACT' THEN
        v_tol := GREATEST(
            0.01,
            COALESCE((v_params->>'tolerance_abs')::numeric, 0),
            COALESCE((v_params->>'tolerance_pct')::numeric, 0) / 100 * GREATEST(v_sum_bank, v_sum_int));
        IF abs(v_diff) >= v_tol THEN
            RAISE EXCEPTION 'Extrato (%) e lançamentos (%) têm diferença de % — use um ajuste.',
                v_sum_bank, v_sum_int, v_diff USING ERRCODE = 'check_violation';
        END IF;

    ELSIF abs(v_diff) < 0.01 THEN
        RAISE EXCEPTION 'Não há diferença a ajustar — use Conciliar.' USING ERRCODE = 'check_violation';

    ELSIF p_mode = 'ADJUSTMENT' THEN
        v_cat := NULLIF(btrim(v_params->>'category'), '');
        IF v_cat IS NULL THEN
            RAISE EXCEPTION 'Escolha a categoria do ajuste.' USING ERRCODE = 'check_violation';
        END IF;
        SELECT * INTO v_first FROM public.internal_transactions WHERE id = ANY(p_internal_ids) ORDER BY amount DESC, id LIMIT 1;
        -- Mesma convenção de fn_reconcile_match: resíduo em "sinal de caixa".
        v_residual := (CASE WHEN v_dir = 'CREDIT' THEN 1 ELSE -1 END) * v_diff;
        INSERT INTO public.internal_transactions
            (organization_id, source_system, transaction_date, amount, direction, description,
             category, status, payment_date, bank_reconciled_at, project_id, cost_center_id, created_by, payment_account_id)
        VALUES
            (v_org, 'MANUAL', v_max_date, abs(v_residual),
             CASE WHEN v_residual > 0 THEN 'CREDIT' ELSE 'DEBIT' END,
             'Ajuste de conciliação (' || v_cat || ')',
             v_cat, 'CONCILIATED', v_max_date, now(), v_first.project_id, v_first.cost_center_id, auth.uid(), v_conta)
        RETURNING id INTO v_new_id;
        v_created := v_created || v_new_id;

    ELSIF p_mode = 'EXCESS' THEN
        IF v_diff < 0 THEN
            RAISE EXCEPTION 'O extrato é menor que os lançamentos — não há excedente para lançar.' USING ERRCODE = 'check_violation';
        END IF;
        INSERT INTO public.internal_transactions
            (organization_id, source_system, transaction_date, due_date, amount, direction, description,
             category, status, payment_date, bank_reconciled_at, supplier_id, party_id,
             entity_name, party_name, party_type, project_id, cost_center_id, created_by)
        VALUES
            (v_org, 'MANUAL', v_max_date, v_max_date, v_diff, v_dir,
             COALESCE(NULLIF(btrim(v_params->>'description'), ''), 'Excedente de conciliação'),
             NULLIF(btrim(v_params->>'category'), ''), 'CONCILIATED', v_max_date, now(),
             NULLIF(v_params->>'supplier_id', '')::uuid, NULLIF(v_params->>'party_id', '')::uuid,
             -- O credor pode ser colaborador (sem FK possível): o nome sempre vai.
             NULLIF(btrim(v_params->>'entity_name'), ''), NULLIF(btrim(v_params->>'entity_name'), ''),
             CASE WHEN NULLIF(btrim(v_params->>'entity_name'), '') IS NULL THEN NULL
                  WHEN v_dir = 'CREDIT' THEN 'CLIENT' ELSE 'SUPPLIER' END,
             NULLIF(v_params->>'project_id', '')::uuid, NULLIF(v_params->>'cost_center_id', '')::uuid, auth.uid())
        RETURNING id INTO v_new_id;
        -- Entra no grupo como um lançamento a mais: vinculado a todo o extrato
        -- (fn_reconcile_match grava nele a conta real).
        p_internal_ids := p_internal_ids || v_new_id;
        v_created := v_created || v_new_id;

    ELSIF p_mode = 'PARTIAL' THEN
        IF v_diff > 0 THEN
            RAISE EXCEPTION 'O extrato é maior que os lançamentos — não há saldo a deixar em aberto.' USING ERRCODE = 'check_violation';
        END IF;
        SELECT * INTO v_split FROM public.internal_transactions
         WHERE id = NULLIF(v_params->>'split_internal_id', '')::uuid AND id = ANY(p_internal_ids);
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Escolha, entre os lançamentos selecionados, qual fica com o saldo em aberto.' USING ERRCODE = 'check_violation';
        END IF;
        IF v_split.source_system = ANY(c_origens_sync) THEN
            RAISE EXCEPTION 'O valor de lançamentos de origem % é regravado pela sincronização — não dá para desmembrar aqui.', v_split.source_system USING ERRCODE = 'check_violation';
        END IF;
        IF abs(v_split.amount) <= abs(v_diff) THEN
            RAISE EXCEPTION 'O lançamento escolhido (%) não é maior que a diferença (%).', v_split.amount, abs(v_diff) USING ERRCODE = 'check_violation';
        END IF;

        v_antes := jsonb_build_object('id', v_split.id, 'amount', v_split.amount);
        UPDATE public.internal_transactions
           SET amount = abs(v_split.amount) - abs(v_diff),
               updated_at = now()
         WHERE id = v_split.id;

        -- O saldo é um CLONE do título (credor, categoria, obra, CC, vencimento,
        -- aprovação…) só com o que precisa mudar. reference_id vai NULL: o índice
        -- único é (organization_id, reference_id, entry_type).
        INSERT INTO public.internal_transactions
        SELECT (jsonb_populate_record(v_split, jsonb_build_object(
                    'id', gen_random_uuid(),
                    'amount', abs(v_diff),
                    'original_amount', NULL,
                    'discount_type', NULL,
                    'discount_amount', NULL,
                    'source_system', 'MANUAL',
                    'reference_id', NULL,
                    'description', 'Saldo de ' || COALESCE(v_split.description, 'lançamento'),
                    'status', 'PENDING',
                    'business_status', CASE WHEN v_split.business_status IN ('PAGO', 'RECEBIDO', 'PARCIAL')
                                            THEN NULL ELSE v_split.business_status END,
                    'payment_date', NULL,
                    'bank_reconciled_at', NULL,
                    'journal_entry_id', NULL,
                    'created_by', auth.uid(),
                    'created_at', now(),
                    'updated_at', now()))).*
        RETURNING id INTO v_saldo_id;

    ELSIF p_mode = 'ADJUST_VALUE' THEN
        IF array_length(p_internal_ids, 1) <> 1 THEN
            RAISE EXCEPTION 'Ajustar valor exige exatamente 1 lançamento selecionado.' USING ERRCODE = 'check_violation';
        END IF;
        SELECT * INTO v_first FROM public.internal_transactions WHERE id = p_internal_ids[1];
        -- Exceção (17/10/2026): parcela de contrato com valor VARIÁVEL (por medição).
        -- O valor real é o que saiu do banco, e a sincronização do contrato não regrava
        -- parcela baixada (contractService, mesmo plano).
        IF v_first.source_system = ANY(c_origens_sync) AND NOT public.valor_variavel(v_first) THEN
            RAISE EXCEPTION 'O valor de lançamentos de origem % é regravado pela sincronização — não dá para ajustar aqui.', v_first.source_system USING ERRCODE = 'check_violation';
        END IF;
        v_antes := jsonb_build_object('id', v_first.id, 'amount', v_first.amount);
        UPDATE public.internal_transactions
           SET amount = v_sum_bank,
               updated_at = now()
         WHERE id = v_first.id;
    END IF;

    -- ── Vínculos: todo extrato × todo lançamento do grupo ───────────────────
    FOREACH v_bid IN ARRAY p_bank_ids LOOP
        FOREACH v_iid IN ARRAY p_internal_ids LOOP
            v_ret := public.fn_reconcile_match(v_bid, v_iid, 'MANUAL', 100, NULL);
            v_match_ids := v_match_ids || (v_ret->>'match_id')::uuid;
        END LOOP;
    END LOOP;

    -- O ajuste pode ter direção OPOSTA ao grupo (desconto num recebimento, por
    -- exemplo): fn_reconcile_match recusaria. Vínculo direto, como o ajuste por par.
    IF p_mode = 'ADJUSTMENT' THEN
        INSERT INTO public.reconciliation_matches (bank_transaction_id, internal_transaction_id, match_type, confidence_score, created_by)
        SELECT b, v_created[1], 'MANUAL', 100, auth.uid() FROM unnest(p_bank_ids) b
        ON CONFLICT (bank_transaction_id, internal_transaction_id) DO NOTHING;
    END IF;

    INSERT INTO public.reconciliation_audit_log (organization_id, user_id, event_type, target_id, payload)
    VALUES (v_org_extrato, auth.uid(), 'MATCH', p_bank_ids[1], jsonb_build_object(
        'action', 'RECONCILE_GROUP', 'mode', p_mode,
        'bank_ids', to_jsonb(p_bank_ids), 'internal_ids', to_jsonb(p_internal_ids),
        'sum_bank', v_sum_bank, 'sum_internal', v_sum_int, 'diff', v_diff,
        'created_ids', to_jsonb(v_created), 'split_saldo_id', v_saldo_id,
        'antes', v_antes, 'params', v_params, 'internal_org', v_org));

    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
    RETURN jsonb_build_object(
        'match_ids', to_jsonb(v_match_ids),
        'created_ids', to_jsonb(v_created),
        'split_saldo_id', v_saldo_id,
        'diff', v_diff);
END;
$function$;

-- ACL viva das 6: postgres, authenticated, service_role (CREATE OR REPLACE a mantém; repetida).
REVOKE ALL ON FUNCTION public.fn_darf_criar(uuid, uuid[], date, numeric, numeric, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_editar(uuid, date, numeric, numeric, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_enviar_aprovacao(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_aprovar(uuid, integer, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_rejeitar(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_reconcile_group(uuid[], uuid[], text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_darf_criar(uuid, uuid[], date, numeric, numeric, jsonb, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_editar(uuid, date, numeric, numeric, jsonb, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_enviar_aprovacao(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_aprovar(uuid, integer, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_rejeitar(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_reconcile_group(uuid[], uuid[], text, jsonb) TO authenticated, service_role;

-- ── 5. A trava no título ──────────────────────────────────────────────────────
-- fn_alcada_guarda viva (gatilho, INVOKER de propósito); o REVOKE é repetido, sem mudar a ACL.
REVOKE EXECUTE ON FUNCTION public.fn_alcada_guarda() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_alcada_guarda ON public.internal_transactions;
CREATE TRIGGER trg_alcada_guarda BEFORE INSERT OR UPDATE ON public.internal_transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_alcada_guarda();

-- Primeiro da fila: o PostgreSQL dispara os gatilhos de mesmo momento pela ordem do NOME (byte a
-- byte). Um BEFORE que viesse antes mudaria NEW antes de a trava ver o que o cliente mandou.
DO $do$
DECLARE
    v_antes text;
BEGIN
    SELECT string_agg(t.tgname, ', ') INTO v_antes
      FROM pg_trigger t
     WHERE t.tgrelid = 'public.internal_transactions'::regclass
       AND NOT t.tgisinternal
       AND t.tgtype & 2 = 2                                   -- BEFORE
       AND t.tgname COLLATE "C" < 'trg_alcada_guarda' COLLATE "C";
    IF v_antes IS NOT NULL THEN
        RAISE EXCEPTION 'Gatilho BEFORE antes de trg_alcada_guarda em internal_transactions: %', v_antes;
    END IF;
END
$do$;

COMMIT;
