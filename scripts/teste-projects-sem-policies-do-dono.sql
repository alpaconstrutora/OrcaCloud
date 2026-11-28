-- scripts/teste-projects-sem-policies-do-dono.sql
-- Prova: em projects o acesso é pela organização; o criador que não é membro não acessa mais.
-- Migration: supabase/migrations/aplicar_20271128997500_projects_sem_policies_do_dono.sql
--
-- Personagens: m — membro comum (não superadmin) da org A (926cf626); x — usuário autenticado que
-- NÃO é membro da org A (nem superadmin), criador (user_id) de uma obra da org A criada aqui como
-- postgres. Obras de teste criadas nesta transação.
--
-- O que se prova (o nome do caso vai no FALHOU):
--   • x não lê, não edita e não apaga a obra que criou numa org de que não é membro;
--   • x não cria obra sem organização nem em org de que não é membro;
--   • m (membro) lê, cria (organização no settings, como o app faz, e na coluna), edita e apaga;
--   • anon não lê; sobra só a policy projects_org_access.
-- RED: sem a migration, falha em "x não lê a obra que criou na org A (não é membro)" (veio ok:1).
--
-- BEGIN … ROLLBACK: não grava nada. Ensaio (migration ainda não aplicada):
--   bash scripts/montar-ensaio.sh -o "$TEMP/e.sql" scripts/teste-projects-sem-policies-do-dono.sql \
--        supabase/migrations/aplicar_20271128997500_projects_sem_policies_do_dono.sql
--   npx supabase db query --linked -o table -f "$TEMP/e.sql"
-- Depois de aplicada:
--   npx supabase db query --linked -o table -f scripts/teste-projects-sem-policies-do-dono.sql

BEGIN;
-- MIGRATION

CREATE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', p_msg; END IF;
END $$;

CREATE FUNCTION pg_temp.da(p_veio TEXT, p_esperado TEXT, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_esperado LIKE '%\%' THEN
        IF p_veio LIKE p_esperado THEN RETURN; END IF;
    ELSIF p_veio = p_esperado THEN
        RETURN;
    END IF;
    RAISE EXCEPTION 'FALHOU: % (veio %, esperava %)', p_msg, p_veio, p_esperado;
END $$;

CREATE FUNCTION pg_temp.claims(p_user UUID, p_papel TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE WHEN p_user IS NULL THEN json_build_object('role', p_papel)::text
                ELSE json_build_object('sub', p_user,
                                       'email', (SELECT u.email FROM auth.users u WHERE u.id = p_user),
                                       'role', p_papel)::text END
$$;

-- Roda p_sql como p_papel com as claims de p_user; 'ok:<resultado>' ou '<SQLSTATE>:<mensagem>'.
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

DO $$
DECLARE
    org_a CONSTANT UUID := '926cf626-ba49-4ee4-9f35-472822fb90e6';
    m UUID; x UUID; obra_x UUID; v TEXT; nova UUID;
    conta CONSTANT TEXT := 'SELECT count(*)::text FROM public.projects WHERE id = %L';
    upd   CONSTANT TEXT := 'WITH u AS (UPDATE public.projects SET name = name || '' (editada)'' WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u';
    del   CONSTANT TEXT := 'WITH d AS (DELETE FROM public.projects WHERE id = %L RETURNING 1) SELECT count(*)::text FROM d';
    rls   CONSTANT TEXT := '42501:new row violates row-level security policy%';
BEGIN
    -- ── personagens ─────────────────────────────────────────────────────────
    SELECT au.id INTO m FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.organization_id = org_a AND nullif(btrim(au.email), '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE lower(s.email) = lower(au.email))
     ORDER BY (om.role = 'member') DESC, au.id LIMIT 1;
    SELECT au.id INTO x FROM auth.users au
     WHERE nullif(btrim(au.email), '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE lower(s.email) = lower(au.email))
       AND NOT EXISTS (SELECT 1 FROM public.organization_members om
                        WHERE om.organization_id = org_a
                          AND (om.user_id = au.id OR (om.user_id IS NULL AND lower(om.email) = lower(au.email))))
     ORDER BY au.id LIMIT 1;
    PERFORM pg_temp.confere(m IS NOT NULL AND x IS NOT NULL, 'fixture: membro m e não membro x da org A');

    INSERT INTO public.projects (name, organization_id, settings, budget, user_id)
    VALUES ('TESTE policies do dono — obra de x', org_a, jsonb_build_object('organizationId', org_a), '{}'::jsonb, x)
    RETURNING id INTO obra_x;

    -- ── 1. o criador que não é membro não acessa mais ───────────────────────
    PERFORM pg_temp.da(pg_temp.como(x, 'authenticated', format(conta, obra_x)), 'ok:0',
        'x não lê a obra que criou na org A (não é membro)');
    PERFORM pg_temp.da(pg_temp.como(x, 'authenticated', format(upd, obra_x)), 'ok:0',
        'x não edita a obra que criou na org A');
    PERFORM pg_temp.da(pg_temp.como(x, 'authenticated', format(del, obra_x)), 'ok:0',
        'x não apaga a obra que criou na org A');
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM public.projects WHERE id = obra_x),
        'a obra de x segue existindo depois das tentativas');

    -- ── 2. o criador que não é membro não cria fora das orgs dele ───────────
    PERFORM pg_temp.da(pg_temp.como(x, 'authenticated',
        'INSERT INTO public.projects (name, settings, budget) VALUES (''TESTE sem org'', ''{}''::jsonb, ''[]''::jsonb) RETURNING 1::text'),
        rls, 'x não cria obra sem organização (era o caminho do Escritório)');
    PERFORM pg_temp.da(pg_temp.como(x, 'authenticated', format(
        'INSERT INTO public.projects (name, organization_id, settings, budget) VALUES (''TESTE org alheia'', %L, ''{}''::jsonb, ''{}''::jsonb) RETURNING 1::text', org_a)),
        rls, 'x não cria obra na org A (não é membro)');

    -- ── 3. o membro segue com acesso total pela organização ─────────────────
    PERFORM pg_temp.da(pg_temp.como(m, 'authenticated', format(conta, obra_x)), 'ok:1',
        'm (membro) lê a obra da org A');
    v := pg_temp.como(m, 'authenticated', format(
        'INSERT INTO public.projects (name, settings, budget) VALUES (''TESTE membro settings'', %L::jsonb, ''{}''::jsonb) RETURNING id::text',
        jsonb_build_object('organizationId', org_a, 'classification', 'OBRA')));
    PERFORM pg_temp.da(v, 'ok:%', 'm cria obra com a organização no settings (como projectService)');
    nova := substr(v, 4)::uuid;
    PERFORM pg_temp.da(pg_temp.como(m, 'authenticated', format(
        'INSERT INTO public.projects (name, organization_id, settings, budget) VALUES (''TESTE membro coluna'', %L, %L::jsonb, ''[]''::jsonb) RETURNING 1::text',
        org_a, jsonb_build_object('organizationId', org_a))),
        'ok:1', 'm cria obra com organization_id (como o Escritório agora)');
    PERFORM pg_temp.da(pg_temp.como(m, 'authenticated', format(upd, nova)), 'ok:1', 'm edita a obra da org A');
    PERFORM pg_temp.da(pg_temp.como(m, 'authenticated', format(upd, obra_x)), 'ok:1', 'm edita a obra que x criou');
    PERFORM pg_temp.da(pg_temp.como(m, 'authenticated', format(del, nova)), 'ok:1', 'm apaga a obra da org A');

    -- ── 4. anon e as policies que sobram ────────────────────────────────────
    PERFORM pg_temp.da(pg_temp.como(NULL, 'anon', format(conta, obra_x)), 'ok:0', 'anon não lê obra');
    PERFORM pg_temp.confere((SELECT array_agg(policyname::text ORDER BY policyname) FROM pg_policies
                              WHERE schemaname = 'public' AND tablename = 'projects') = ARRAY['projects_org_access'],
        'em projects só sobra a policy projects_org_access');
END $$;

SELECT 'TUDO OK' AS resultado;
ROLLBACK;
