-- scripts/teste-previa-mover-contrato-aprovacoes.sql
-- Prova: a prévia de "Mover contrato de organização" conta o que tem aprovação e recomeça no destino.
-- Migration: supabase/migrations/aplicar_20271128998500_previa_mover_contrato_aprovacoes.sql
--
-- Personagem: m — membro comum da org A (926cf626). Contrato, títulos e processo de teste criados
-- aqui como postgres (o servidor), com aprovação já dada onde o caso pede.
--
-- O que se prova (o nome do caso vai no FALHOU):
--   • titulos_reabrem conta só título com aprovação (APROVADO ou passos) em aberto — não o
--     conciliado, o cancelado nem o rascunho;
--   • contrato_reabre = true para contrato aprovado; false para contrato em rascunho;
--   • etapas_recomecam conta etapa com passos não APROVADA — não a APROVADA nem a sem passos;
--   • os campos de antes seguem iguais (titulos, processos);
--   • impedimento vira frase na lista (antes: 22P02 "malformed array literal" — bug de 2026):
--     membro comum não administrador recebe "Só o proprietário…"; org igual à atual recebe
--     "Escolha uma organização diferente…".
-- RED: sem a migration, a prévia de um membro comum quebra (22P02 malformed array literal — o bug).
--
-- BEGIN … ROLLBACK: não grava nada. Ensaio:
--   bash scripts/montar-ensaio.sh -o "$TEMP/e.sql" scripts/teste-previa-mover-contrato-aprovacoes.sql \
--        supabase/migrations/aplicar_20271128998500_previa_mover_contrato_aprovacoes.sql
--   npx supabase db query --linked -o table -f "$TEMP/e.sql"
-- Depois de aplicada:
--   npx supabase db query --linked -o table -f scripts/teste-previa-mover-contrato-aprovacoes.sql

BEGIN;
-- MIGRATION

CREATE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', p_msg; END IF;
END $$;

CREATE FUNCTION pg_temp.da(p_veio TEXT, p_esperado TEXT, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_veio IS NOT DISTINCT FROM p_esperado THEN RETURN; END IF;
    RAISE EXCEPTION 'FALHOU: % (veio %, esperava %)', p_msg, COALESCE(p_veio, '<null>'), p_esperado;
END $$;

-- A prévia como m (membro), pelo PostgREST: claims + role authenticated.
CREATE FUNCTION pg_temp.previa(p_user UUID, p_contrato UUID, p_destino UUID) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE v JSONB;
BEGIN
    PERFORM set_config('request.jwt.claims',
        json_build_object('sub', p_user, 'email', (SELECT u.email FROM auth.users u WHERE u.id = p_user), 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    v := public.previa_mover_contrato_organizacao(p_contrato, p_destino);
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN v;
END $$;

DO $$
DECLARE
    org_a CONSTANT UUID := '926cf626-ba49-4ee4-9f35-472822fb90e6';
    m UUID; org_b UUID; tpl UUID; tpl_ver INT;
    c_apr UUID; c_rasc UUID; proc UUID; v JSONB;
    passo JSONB;
BEGIN
    SELECT au.id INTO m FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.organization_id = org_a AND nullif(btrim(au.email), '') IS NOT NULL
     ORDER BY (om.role = 'member') DESC, au.id LIMIT 1;
    SELECT o.id INTO org_b FROM public.organizations o WHERE o.id <> org_a ORDER BY o.id LIMIT 1;
    SELECT pt.id, pt.version INTO tpl, tpl_ver FROM public.process_templates pt WHERE pt.organization_id = org_a ORDER BY pt.id LIMIT 1;
    PERFORM pg_temp.confere(m IS NOT NULL AND org_b IS NOT NULL AND tpl IS NOT NULL, 'fixture: membro, org B e modelo de processo');
    passo := jsonb_build_array(jsonb_build_object('level', 1, 'action', 'APROVADO', 'approved_by', 'teste@teste', 'approved_at', now()));

    -- Contrato aprovado, com 4 títulos: aprovado em aberto, aprovado conciliado, aprovado cancelado, rascunho.
    INSERT INTO public.contracts (organization_id, number, title, start_date, original_value, current_value,
                                  approval_status, approval_chain, approval_required_levels)
    VALUES (org_a, 'TESTE-PREVIA-APR', 'TESTE prévia aprovado', current_date, 1000, 1000, 'APROVADO', passo, 1)
    RETURNING id INTO c_apr;
    INSERT INTO public.internal_transactions (organization_id, contract_id, source_system, transaction_date, due_date, amount, direction, description, status, approval_status, approval_chain, approval_required_levels)
    VALUES (org_a, c_apr, 'MANUAL', current_date, current_date + 30, 100, 'DEBIT', 'TESTE previa aprovado aberto', 'PENDING', 'APROVADO', passo, 1),
           (org_a, c_apr, 'MANUAL', current_date, current_date + 30, 100, 'DEBIT', 'TESTE previa aprovado conciliado', 'CONCILIATED', 'APROVADO', passo, 1),
           (org_a, c_apr, 'MANUAL', current_date, current_date + 30, 100, 'DEBIT', 'TESTE previa aprovado cancelado', 'CANCELLED', 'APROVADO', passo, 1),
           (org_a, c_apr, 'MANUAL', current_date, current_date + 30, 100, 'DEBIT', 'TESTE previa rascunho', 'PENDING', 'RASCUNHO', '[]'::jsonb, 1);

    -- Processo do contrato: etapa PENDENTE com passo (recomeça), APROVADA (fica), RASCUNHO sem passo.
    INSERT INTO public.process_instances (organization_id, process_template_id, template_version, title, contract_id)
    VALUES (org_a, tpl, tpl_ver, 'TESTE prévia processo', c_apr) RETURNING id INTO proc;
    INSERT INTO public.process_instance_steps (process_instance_id, name, step_type, approval_status, approval_chain, approval_required_levels)
    VALUES (proc, 'TESTE em curso', 'approval', 'PENDENTE', passo, 2),
           (proc, 'TESTE aprovada', 'approval', 'APROVADO', passo, 1),
           (proc, 'TESTE rascunho', 'approval', 'RASCUNHO', '[]'::jsonb, 1);

    v := pg_temp.previa(m, c_apr, org_b);
    PERFORM pg_temp.da(v ->> 'titulos_reabrem', '1', 'titulos_reabrem conta o título aprovado em aberto');
    PERFORM pg_temp.da(v ->> 'contrato_reabre', 'true', 'contrato aprovado: contrato_reabre = true');
    PERFORM pg_temp.da(v ->> 'etapas_recomecam', '1', 'etapas_recomecam conta só a etapa com passo não aprovada');
    PERFORM pg_temp.da(v ->> 'titulos', '4', 'titulos (campo de antes) segue contando todos');
    PERFORM pg_temp.da(v ->> 'processos', '1', 'processos (campo de antes) segue igual');
    PERFORM pg_temp.confere(jsonb_typeof(v -> 'impedimentos') = 'array', 'impedimentos é uma lista');
    IF (SELECT om.role FROM public.organization_members om WHERE om.organization_id = org_a AND om.user_id = m) = 'member' THEN
        PERFORM pg_temp.confere((v -> 'impedimentos') @> to_jsonb(ARRAY['Só o proprietário ou um administrador da organização atual move o contrato.']),
            'membro comum: o impedimento "Só o proprietário…" vem como frase');
    END IF;
    v := pg_temp.previa(m, c_apr, org_a);
    PERFORM pg_temp.confere((v -> 'impedimentos') @> to_jsonb(ARRAY['Escolha uma organização diferente da atual.']),
        'destino = org atual: o impedimento vem como frase');

    -- Contrato em rascunho, sem nada aprovado.
    INSERT INTO public.contracts (organization_id, number, title, start_date, original_value, current_value)
    VALUES (org_a, 'TESTE-PREVIA-RASC', 'TESTE prévia rascunho', current_date, 1000, 1000)
    RETURNING id INTO c_rasc;
    INSERT INTO public.internal_transactions (organization_id, contract_id, source_system, transaction_date, due_date, amount, direction, description, status, approval_status)
    VALUES (org_a, c_rasc, 'MANUAL', current_date, current_date + 30, 100, 'DEBIT', 'TESTE previa rascunho 2', 'PENDING', 'RASCUNHO');
    v := pg_temp.previa(m, c_rasc, org_b);
    PERFORM pg_temp.da(v ->> 'titulos_reabrem', '0', 'contrato sem aprovação: titulos_reabrem = 0');
    PERFORM pg_temp.da(v ->> 'contrato_reabre', 'false', 'contrato em rascunho: contrato_reabre = false');
    PERFORM pg_temp.da(v ->> 'etapas_recomecam', '0', 'sem processo: etapas_recomecam = 0');

    PERFORM pg_temp.confere(NOT has_function_privilege('anon', 'public.previa_mover_contrato_organizacao(uuid,uuid)', 'EXECUTE'),
        'anon não executa a prévia');
END $$;

SELECT 'TUDO OK' AS resultado;
ROLLBACK;
