-- scripts/teste-reguas-cobranca.sql
-- Prova: réguas de cobrança livres (entrega 2 do plano docs/planos/2026-11-29-reguas-cobranca.md).
--   • Backfill: cada org com etapas ganhou UMA régua "Cobrança de clientes" (titulo_receber); toda
--     etapa tem régua; os eventos antigos têm entidade = o título e destinatário = o e-mail.
--   • Quem edita régua/etapa = _cobranca_pode_editar: superadmin, ou "Cobrança automática · editar"
--     gravada, ou owner/admin SEM `false` gravado (a regra de getDefaultPermissions + effectivePerms).
--     Membro comum sem a permissão só lê; quem não é da org não lê.
--   • Etapa sem régua (front antigo) cai na régua de clientes da org; régua de outra org é recusada.
--   • Etapa: canais ⊂ {email, whatsapp}, repetição ≥ 1; evento único por
--     (etapa, entidade, ocorrência, canal, destinatário) — repetição e WhatsApp são eventos novos.
--   • anon não tem privilégio nenhum nas três tabelas.
-- Migration: supabase/migrations/aplicar_20271129981000_reguas_cobranca.sql
--
-- BEGIN … ROLLBACK: não grava nada. Falha = RAISE EXCEPTION 'FALHOU: …'; sucesso = 'TUDO OK'.
-- Sem a migration, falha logo no 1º caso (dunning_reguas não existe) — é o RED.
--
-- Ensaio (migration ainda não aplicada):
--   bash scripts/montar-ensaio.sh -o /tmp/e.sql scripts/teste-reguas-cobranca.sql \
--        supabase/migrations/aplicar_20271129981000_reguas_cobranca.sql
--   npx supabase db query --linked -f /tmp/e.sql
-- Depois de aplicada:
--   npx supabase db query --linked -f scripts/teste-reguas-cobranca.sql

BEGIN;

CREATE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', p_msg; END IF;
END $$;

CREATE FUNCTION pg_temp.da(p_veio TEXT, p_esperado TEXT, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_veio LIKE p_esperado THEN RETURN; END IF;
    RAISE EXCEPTION 'FALHOU: % (veio %, esperava %)', p_msg, left(p_veio, 300), p_esperado;
END $$;

CREATE FUNCTION pg_temp.claims(p_user UUID, p_papel TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE WHEN p_user IS NULL THEN json_build_object('role', p_papel)::text
                ELSE json_build_object('sub', p_user,
                                       'email', (SELECT u.email FROM auth.users u WHERE u.id = p_user),
                                       'role', p_papel)::text END
$$;

CREATE FUNCTION pg_temp.como(p_user UUID, p_papel TEXT, p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v TEXT;
BEGIN
    PERFORM set_config('request.jwt.claims', pg_temp.claims(p_user, p_papel), true);
    BEGIN
        EXECUTE format('SET LOCAL ROLE %I', p_papel);
        EXECUTE p_sql INTO v;
        v := 'ok:' || coalesce(v, '<null>');
    EXCEPTION WHEN OTHERS THEN
        v := SQLSTATE || ':' || SQLERRM;
    END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN v;
END $$;

CREATE FUNCTION pg_temp.au(p_user UUID, p_sql TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(p_user, 'authenticated', p_sql)
$$;

-- MIGRATION

DO $$
DECLARE
    org_a UUID; org_b UUID; dono UUID; adm UUID; comum UUID; liberado UUID; fora UUID;
    regua_a UUID; regua_b UUID; etapa UUID; tx UUID; v TEXT; n BIGINT;
    recusa CONSTANT TEXT := '42501:%';
BEGIN
    -- ── 1. backfill ──────────────────────────────────────────────────────────
    PERFORM pg_temp.confere(NOT EXISTS (
        SELECT 1 FROM (SELECT DISTINCT organization_id FROM public.dunning_rules) o
         WHERE (SELECT count(*) FROM public.dunning_reguas g
                 WHERE g.organization_id = o.organization_id AND g.alvo = 'titulo_receber') <> 1),
        'cada org com etapas tem exatamente uma régua de clientes');
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM public.dunning_rules WHERE regua_id IS NULL),
        'toda etapa tem régua');
    PERFORM pg_temp.confere(NOT EXISTS (
        SELECT 1 FROM public.dunning_rules r JOIN public.dunning_reguas g ON g.id = r.regua_id
         WHERE g.organization_id <> r.organization_id), 'a régua da etapa é da mesma org');
    PERFORM pg_temp.confere(NOT EXISTS (
        SELECT 1 FROM public.dunning_events
         WHERE transaction_id IS NOT NULL
           AND (entidade_tipo IS DISTINCT FROM 'titulo_receber' OR entidade_id IS DISTINCT FROM transaction_id
                OR ocorrencia <> 0 OR destinatario IS DISTINCT FROM coalesce(recipient_email, ''))),
        'eventos antigos: entidade = o título, ocorrência 0, destinatário = o e-mail');
    PERFORM pg_temp.confere(NOT EXISTS (
        SELECT 1 FROM public.dunning_rules
         WHERE created_at < '2026-11-29'
           AND (canais IS DISTINCT FROM ARRAY['email']::text[] OR whatsapp_template IS NOT NULL
                OR repetir_a_cada_dias IS NOT NULL OR repetir_vezes IS NOT NULL)),
        'etapas de antes da régua nova continuam só por e-mail, sem repetição');

    -- ── fixtures: duas orgs, cinco pessoas (nenhuma superadmin) ─────────────
    SELECT o.id INTO org_a FROM public.organizations o ORDER BY o.id LIMIT 1;
    SELECT o.id INTO org_b FROM public.organizations o WHERE o.id <> org_a ORDER BY o.id LIMIT 1;
    SELECT id INTO dono FROM auth.users au WHERE nullif(btrim(au.email), '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email)) ORDER BY au.id LIMIT 1;
    SELECT id INTO adm FROM auth.users au WHERE nullif(btrim(au.email), '') IS NOT NULL AND au.id <> dono
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email)) ORDER BY au.id LIMIT 1;
    SELECT id INTO comum FROM auth.users au WHERE nullif(btrim(au.email), '') IS NOT NULL AND au.id NOT IN (dono, adm)
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email)) ORDER BY au.id LIMIT 1;
    SELECT id INTO liberado FROM auth.users au WHERE nullif(btrim(au.email), '') IS NOT NULL AND au.id NOT IN (dono, adm, comum)
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email)) ORDER BY au.id LIMIT 1;
    SELECT id INTO fora FROM auth.users au WHERE nullif(btrim(au.email), '') IS NOT NULL AND au.id NOT IN (dono, adm, comum, liberado)
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email)) ORDER BY au.id LIMIT 1;
    PERFORM pg_temp.confere(fora IS NOT NULL AND org_b IS NOT NULL, 'fixture: 2 orgs e 5 pessoas');

    DELETE FROM public.organization_members WHERE organization_id = org_a AND user_id IN (dono, adm, comum, liberado, fora);
    DELETE FROM public.organization_members WHERE organization_id = org_b AND user_id IN (dono, adm, comum, liberado, fora);
    INSERT INTO public.organization_members (organization_id, user_id, email, role, permissions)
    SELECT org_a, u, (SELECT email FROM auth.users WHERE id = u), papel, perm
      FROM (VALUES (dono, 'owner', '{}'::jsonb),
                   (adm, 'admin', '{"canEditDunning": false}'::jsonb),
                   (comum, 'member', '{}'::jsonb),
                   (liberado, 'member', '{"canEditDunning": true}'::jsonb)) p(u, papel, perm);
    INSERT INTO public.organization_members (organization_id, user_id, email, role, permissions)
    VALUES (org_b, fora, (SELECT email FROM auth.users WHERE id = fora), 'owner', '{}'::jsonb);

    -- ── 2. quem pode editar ─────────────────────────────────────────────────
    v := pg_temp.au(dono, format($q$INSERT INTO public.dunning_reguas (organization_id, nome, alvo) VALUES (%L, 'TRG tarefas', 'tarefa_equipe') RETURNING id::text$q$, org_a));
    PERFORM pg_temp.da(v, 'ok:%', 'proprietário sem nada gravado cria régua');
    regua_a := substr(v, 4)::uuid;
    PERFORM pg_temp.da(pg_temp.au(liberado, format($q$INSERT INTO public.dunning_reguas (organization_id, nome, alvo) VALUES (%L, 'TRG contas', 'conta_pagar') RETURNING id::text$q$, org_a)),
        'ok:%', 'membro com "Cobrança automática · editar" cria régua');
    PERFORM pg_temp.da(pg_temp.au(comum, format($q$INSERT INTO public.dunning_reguas (organization_id, nome, alvo) VALUES (%L, 'TRG x', 'tarefa_equipe') RETURNING id::text$q$, org_a)),
        recusa, 'membro comum sem a permissão não cria régua');
    PERFORM pg_temp.da(pg_temp.au(adm, format($q$INSERT INTO public.dunning_reguas (organization_id, nome, alvo) VALUES (%L, 'TRG y', 'tarefa_equipe') RETURNING id::text$q$, org_a)),
        recusa, 'admin com a permissão desligada (false gravado) não cria régua');
    PERFORM pg_temp.da(pg_temp.au(fora, format($q$INSERT INTO public.dunning_reguas (organization_id, nome, alvo) VALUES (%L, 'TRG z', 'tarefa_equipe') RETURNING id::text$q$, org_a)),
        recusa, 'proprietário de OUTRA org não cria régua na org A');
    PERFORM pg_temp.da(pg_temp.au(comum, format('SELECT count(*)::text FROM public.dunning_reguas WHERE id = %L', regua_a)),
        'ok:1', 'membro comum LÊ a régua da org');
    PERFORM pg_temp.da(pg_temp.au(fora, format('SELECT count(*)::text FROM public.dunning_reguas WHERE id = %L', regua_a)),
        'ok:0', 'quem não é da org não lê a régua');
    PERFORM pg_temp.da(pg_temp.au(comum, format($q$UPDATE public.dunning_reguas SET nome = 'mexi' WHERE id = %L RETURNING id::text$q$, regua_a)),
        'ok:<null>', 'membro comum não altera a régua (a linha não é dele para gravar)');
    PERFORM pg_temp.confere((SELECT nome FROM public.dunning_reguas WHERE id = regua_a) = 'TRG tarefas', 'o nome não mudou');

    -- etapas: mesma regra de quem grava
    v := pg_temp.au(dono, format($q$INSERT INTO public.dunning_rules (organization_id, regua_id, name, days_offset, trigger_hour, subject_template, body_template, canais, whatsapp_template, repetir_a_cada_dias)
                                   VALUES (%L, %L, 'TRG +3', 3, 8, 'a', 'b', ARRAY['email','whatsapp'], 'zap', 7) RETURNING id::text$q$, org_a, regua_a));
    PERFORM pg_temp.da(v, 'ok:%', 'proprietário cria etapa com e-mail + WhatsApp e repetição a cada 7 dias');
    etapa := substr(v, 4)::uuid;
    PERFORM pg_temp.da(pg_temp.au(comum, format($q$INSERT INTO public.dunning_rules (organization_id, regua_id, name, days_offset, trigger_hour, subject_template, body_template)
                                   VALUES (%L, %L, 'TRG x', 0, 8, 'a', 'b') RETURNING id::text$q$, org_a, regua_a)),
        recusa, 'membro comum não cria etapa');
    PERFORM pg_temp.da(pg_temp.au(comum, format($q$DELETE FROM public.dunning_rules WHERE id = %L RETURNING id::text$q$, etapa)),
        'ok:<null>', 'membro comum não apaga etapa');
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM public.dunning_rules WHERE id = etapa), 'a etapa continua lá');

    -- ── 3. coerência da etapa ───────────────────────────────────────────────
    INSERT INTO public.dunning_reguas (organization_id, nome, alvo) VALUES (org_b, 'TRG outra org', 'tarefa_equipe') RETURNING id INTO regua_b;
    BEGIN
        INSERT INTO public.dunning_rules (organization_id, regua_id, name, days_offset, trigger_hour, subject_template, body_template)
        VALUES (org_a, regua_b, 'TRG cruzada', 0, 8, 'a', 'b');
        RAISE EXCEPTION 'FALHOU: etapa da org A com régua da org B foi aceita';
    EXCEPTION WHEN raise_exception THEN RAISE; WHEN OTHERS THEN NULL;
    END;
    INSERT INTO public.dunning_rules (organization_id, name, days_offset, trigger_hour, subject_template, body_template)
    VALUES (org_a, 'TRG sem régua', -1, 9, 'a', 'b') RETURNING id INTO etapa;
    PERFORM pg_temp.confere((SELECT g.alvo FROM public.dunning_rules r JOIN public.dunning_reguas g ON g.id = r.regua_id WHERE r.id = etapa) = 'titulo_receber'
        AND (SELECT count(*) FROM public.dunning_reguas WHERE organization_id = org_a AND alvo = 'titulo_receber') = 1,
        'etapa sem régua (front antigo) cai na régua de clientes da org, criada se faltar, sem duplicar');
    BEGIN
        INSERT INTO public.dunning_rules (organization_id, regua_id, name, days_offset, trigger_hour, subject_template, body_template, canais)
        VALUES (org_a, regua_a, 'TRG canal', 0, 8, 'a', 'b', ARRAY['sms']);
        RAISE EXCEPTION 'FALHOU: canal sms aceito';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.dunning_rules (organization_id, regua_id, name, days_offset, trigger_hour, subject_template, body_template, repetir_a_cada_dias)
        VALUES (org_a, regua_a, 'TRG rep', 0, 8, 'a', 'b', 0);
        RAISE EXCEPTION 'FALHOU: repetição a cada 0 dia aceita';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO public.dunning_reguas (organization_id, nome, alvo) VALUES (org_a, 'TRG 2ª de clientes', 'titulo_receber');
        RAISE EXCEPTION 'FALHOU: segunda régua de clientes na mesma org aceita';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    -- ── 4. eventos: um por (etapa, entidade, ocorrência, canal, destinatário) ─
    tx := gen_random_uuid();
    INSERT INTO public.dunning_events (organization_id, rule_id, entidade_tipo, entidade_id, ocorrencia, channel, destinatario, status)
    VALUES (org_a, etapa, 'tarefa_equipe', tx, 0, 'email', 'a@x.com', 'sent'),
           (org_a, etapa, 'tarefa_equipe', tx, 1, 'email', 'a@x.com', 'sent'),
           (org_a, etapa, 'tarefa_equipe', tx, 1, 'whatsapp', '5535999990000', 'na_fila');
    BEGIN
        INSERT INTO public.dunning_events (organization_id, rule_id, entidade_tipo, entidade_id, ocorrencia, channel, destinatario, status)
        VALUES (org_a, etapa, 'tarefa_equipe', tx, 1, 'email', 'a@x.com', 'sent');
        RAISE EXCEPTION 'FALHOU: o mesmo envio foi gravado duas vezes';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    INSERT INTO public.dunning_events (organization_id, rule_id, entidade_tipo, entidade_id, ocorrencia, channel, destinatario, status)
    VALUES (org_a, etapa, 'titulo_receber', gen_random_uuid(), 0, 'email', '', 'sem_contato');
    PERFORM pg_temp.da(pg_temp.au(comum, format($q$DELETE FROM public.dunning_events WHERE entidade_id = %L RETURNING 1::text$q$, tx)),
        'ok:<null>', 'membro comum não apaga o histórico');

    -- ── 5. privilégios ──────────────────────────────────────────────────────
    PERFORM pg_temp.confere(NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
         WHERE table_schema = 'public' AND table_name IN ('dunning_reguas', 'dunning_rules', 'dunning_events')
           AND grantee IN ('anon', 'PUBLIC')), 'anon não tem privilégio nas tabelas da régua');
    PERFORM pg_temp.confere(NOT EXISTS (
        SELECT 1 FROM information_schema.role_table_grants
         WHERE table_schema = 'public' AND table_name IN ('dunning_reguas', 'dunning_rules', 'dunning_events')
           AND grantee = 'authenticated' AND privilege_type = 'TRUNCATE'), 'authenticated não tem TRUNCATE');
    PERFORM pg_temp.confere(NOT has_function_privilege('anon', 'public._cobranca_pode_editar(uuid)', 'EXECUTE'),
        'anon não executa _cobranca_pode_editar');

    RAISE NOTICE 'TUDO OK';
END $$;

ROLLBACK;
SELECT 'TUDO OK' AS resultado;
