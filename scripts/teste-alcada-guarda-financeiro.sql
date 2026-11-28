-- scripts/teste-alcada-guarda-financeiro.sql
-- Prova da Etapa 1 da alçada no servidor, parte 2 (F14, F59): no TÍTULO (internal_transactions),
-- a gravação direta pela API não aprova.
-- Migration: supabase/migrations/aplicar_20271128920000_alcada_guarda_financeiro.sql
-- Depende de (já no ar): aplicar_20271118915000_alcada_rpcs.sql (parte 1, RPCs) e
--   aplicar_20271128410000_docgen_aprovacao_trava.sql (fn_alcada_guarda + a trava nos ofícios).
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md (Etapa 1). Casos adaptados de
--   scripts/teste-alcada-no-servidor.sql (18/11, escrita para PGlite, nunca rodada em produção).
--
-- O que se prova (o nome do caso vai no FALHOU):
--   • PATCH para APROVADO, INSERT já APROVADO ou com passo, dois passos numa gravação, nível
--     rebaixado — recusados com 42501 ALCADA_NAO_PERMITE;
--   • ida e volta de valor; valor subindo pelo servidor (sync/conciliação) volta para aprovação;
--     pago fica "pago sem alçada"; descer mantém;
--   • mudar de organização em aberto reabre (pela API e por mover_contrato_organizacao, DEFINER);
--     já pago mantém;
--   • trocar o favorecido reabre; mesmo id + nome novo mantém; preencher o id onde só havia o
--     nome reabre; o servidor trocar não reabre;
--   • memória de aprovação só devolve APROVADO com o mesmo favorecido;
--   • a empresa não vira condomínio apontando um empreendimento para si; título a pagar não vai
--     para condomínio;
--   • regressão: as RPCs da parte 1 continuam aprovando, rejeitando, reenviando e liberando;
--     voltar a rascunho e cancelar seguem livres; service_role passa;
--   • as 6 funções INVOKER pela API: DARF criar, editar (rejeitado e aprovado), enviar, aprovar,
--     rejeitar, e o desmembramento (fn_reconcile_group PARTIAL) clonando o título aprovado — e a
--     marca orcacloud.alcada_servidor NÃO fica ligada depois de cada uma;
--   • regressão: ofícios seguem travados (fn_alcada_guarda recriada; md5 da desta migration);
--   • revisão r1 (28/11) — "Aprovação guarda o que aprovou": os contornos pelas marcas de isenção
--     (RETIDO, CANCELADO, CANCELLED, CREDIT, CONTRA, ASAAS_FEE, DARF) agora reabrem; favorecido via
--     CONCILIATED→PENDING e via RETIDO; organização via CREDIT e via RETIDO; PENDENTE com passo
--     que sobe de faixa; levar ao condomínio virando CREDIT (recusado); reativação pela API e pelo
--     servidor; retrato gravado/apagado em cada caminho do servidor; backfill = estado atual; a
--     tabela do retrato fechada para authenticated/anon.
--   • revisão r2 (28/11): status fora da lista recusado (CHECK); qualquer aumento reabre (dentro
--     da faixa, sem faixa, com as faixas desligadas); baixar mantém; cancelado não reabre e reativado reabre;
--     estorno pelo servidor com divergência herdada reabre, sem divergência mantém; o clone do
--     desmembramento herda o retrato da origem e não passa do saldo; Ajustar valor com juros
--     reabre e marca "pago sem alçada"; o retrato não se forja pela API; fn_alcada_titulo_diverge
--     (Asaas, só service_role) diz o que diverge.
-- RED: sem a migration, falha em "a grava APROVADO direto (PATCH)"; com a r0 (commit b158dbb65,
-- sem o retrato), falha em "contorno business_status RETIDO reabre"; com a r1 (b6d53c95e), falha
-- em "N1: status 'pending' + outro fornecedor é recusado".
--
-- Personagens: a e b — membros comuns (não superadmin) da org A (926cf626); a vira membro da
-- org B nesta transação (e administrador nas duas, só para mover o contrato). Faixas da org A
-- trocadas NESTA transação: 500–5000 = 1 nível (ninguém cadastrado = qualquer um aprova) e
-- 5000+ = 2 níveis, só b aprova. Org B sem faixa. Títulos, DARFs, extrato, contrato e ofício de
-- teste criados aqui.
--
-- BEGIN … ROLLBACK: não grava nada (sequências avançam, como em todo INSERT desfeito). Falha =
-- RAISE EXCEPTION 'FALHOU: …'; sucesso = a linha final 'TUDO OK'. Sem a migration, falha no
-- primeiro caso ("a grava APROVADO direto (PATCH)") — é o RED.
--
-- Ensaio (migration ainda não aplicada; o montador tira o BEGIN;/COMMIT; dela):
--   bash scripts/montar-ensaio.sh -o "$TEMP/e.sql" scripts/teste-alcada-guarda-financeiro.sql \
--        supabase/migrations/aplicar_20271128920000_alcada_guarda_financeiro.sql
--   npx supabase db query --linked -o table -f "$TEMP/e.sql"
-- Depois de aplicada:
--   npx supabase db query --linked -o table -f scripts/teste-alcada-guarda-financeiro.sql

BEGIN;
-- MIGRATION

CREATE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', p_msg; END IF;
END $$;

-- Confere o resultado de pg_temp.como: igual ao esperado, ou começando por ele quando termina em '%'.
CREATE FUNCTION pg_temp.da(p_veio TEXT, p_esperado TEXT, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_esperado LIKE '%\%' THEN
        IF p_veio LIKE p_esperado THEN RETURN; END IF;
    ELSIF p_veio = p_esperado THEN
        RETURN;
    END IF;
    RAISE EXCEPTION 'FALHOU: % (veio %, esperava %)', p_msg, p_veio, p_esperado;
END $$;

-- Claims de um usuário real (sub + e-mail de auth.users), como o PostgREST monta.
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

CREATE FUNCTION pg_temp.au(p_user UUID, p_sql TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(p_user, 'authenticated', p_sql)
$$;

-- A marca do servidor não pode sobrar ligada depois de uma função (vazaria para o resto da transação).
CREATE FUNCTION pg_temp.marca_desligada() RETURNS BOOLEAN LANGUAGE sql AS $$
    SELECT COALESCE(current_setting('orcacloud.alcada_servidor', true), '') <> 'on'
$$;

-- Título a pagar de teste, criado como o servidor (postgres): nasce pela regra do banco.
CREATE FUNCTION pg_temp.titulo(p_org UUID, p_valor NUMERIC, p_desc TEXT, p_dir TEXT DEFAULT 'DEBIT') RETURNS UUID LANGUAGE sql AS $$
    INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, due_date, amount, direction, description, status)
    VALUES (p_org, 'MANUAL', current_date, current_date + 30, p_valor, p_dir, 'TESTE ALCADA ' || p_desc, 'PENDING')
    RETURNING id
$$;

-- Tributo em aberto (vai para DARF), criado como o servidor.
CREATE FUNCTION pg_temp.tributo(p_org UUID, p_valor NUMERIC, p_nome TEXT) RETURNS UUID LANGUAGE sql AS $$
    INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, due_date, amount, direction, description, status, business_status, party_type, party_name)
    VALUES (p_org, 'MANUAL', current_date, current_date + 20, p_valor, 'DEBIT', 'TESTE ALCADA tributo ' || p_nome, 'PENDING', 'PREVISTO', 'TAX', p_nome)
    RETURNING id
$$;

CREATE FUNCTION pg_temp.st(p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT approval_status || '/' || approval_required_levels || '/' || jsonb_array_length(COALESCE(approval_chain, '[]'::jsonb))
      FROM public.internal_transactions WHERE id = p_id
$$;

-- Retrato da aprovação do título: '<valor>' ou '<sem>' (a tabela só existe com a migration).
CREATE FUNCTION pg_temp.ret(p_id UUID) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v TEXT;
BEGIN
    IF to_regclass('public.titulo_aprovacao_retrato') IS NULL THEN RETURN '<sem tabela>'; END IF;
    EXECUTE 'SELECT amount::numeric(15,2)::text FROM public.titulo_aprovacao_retrato WHERE transaction_id = $1' INTO v USING p_id;
    RETURN COALESCE(v, '<sem>');
END $$;

-- O retrato do título tem este fornecedor?
CREATE FUNCTION pg_temp.confere_fav(p_id UUID, p_sup UUID) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    RETURN EXISTS (SELECT 1 FROM public.titulo_aprovacao_retrato WHERE transaction_id = p_id AND supplier_id = p_sup);
END $$;

-- Situação de todos os membros de um DARF (iguais = uma só; diferentes = lista).
CREATE FUNCTION pg_temp.st_darf(p_darf UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT string_agg(DISTINCT pg_temp.st(id), ' | ') FROM public.internal_transactions WHERE darf_id = p_darf
$$;

DO $$
DECLARE
    org_a CONSTANT UUID := '926cf626-ba49-4ee4-9f35-472822fb90e6';
    org_b UUID; a UUID; b UUID; email_a TEXT; email_b TEXT;
    f_baixa UUID; f_alta UUID; f_topo UUID; contrato UUID; conta UUID; extrato UUID; modelo UUID; oficio UUID;
    t_alto UUID; t UUID; t2 UUID; saldo UUID; darf1 UUID; darf2 UUID; v TEXT;
    s1 UUID; s2 UUID; org_condo UUID; emp UUID; fora UUID; i INT;
    truques TEXT[][] := ARRAY[
        ARRAY['business_status RETIDO',    'business_status = ''RETIDO''',    'business_status = ''PREVISTO'''],
        ARRAY['business_status CANCELADO', 'business_status = ''CANCELADO''', 'business_status = ''PREVISTO'''],
        ARRAY['status CANCELLED',          'status = ''CANCELLED''',          'status = ''PENDING'''],
        ARRAY['direction CREDIT',          'direction = ''CREDIT''',          'direction = ''DEBIT'''],
        ARRAY['entry_type CONTRA',         'entry_type = ''CONTRA''',         'entry_type = ''PRINCIPAL'''],
        ARRAY['source_system ASAAS_FEE',   'source_system = ''ASAAS_FEE''',   'source_system = ''MANUAL'''],
        ARRAY['source_system DARF',        'source_system = ''DARF''',        'source_system = ''MANUAL''']];
    upd CONSTANT TEXT := 'WITH u AS (UPDATE public.internal_transactions SET %s WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u';
    aprova CONSTANT TEXT := 'SELECT public.fn_alcada_aprovar(''transaction'', %L, %s, NULL, ''{"level1_label":"Gestor","level2_label":"Diretoria"}''::jsonb, ''{"business_status":"APROVADO"}''::jsonb) ->> ''approval_status''';
    rejeita CONSTANT TEXT := 'SELECT public.fn_alcada_rejeitar(''transaction'', %L, ''teste'', ''{"business_status":"BLOQUEADO"}''::jsonb) ->> ''approval_status''';
    clone CONSTANT TEXT := 'INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, amount, direction, status, approval_status, approval_chain, approval_required_levels) '
                           'SELECT organization_id, ''MANUAL'', current_date, 10, direction, ''PENDING'', approval_status, approval_chain, approval_required_levels '
                           'FROM public.internal_transactions WHERE id = %L RETURNING approval_status';
    nega CONSTANT TEXT := '42501:ALCADA_NAO_PERMITE:%';
BEGIN
    -- ── fixtures ─────────────────────────────────────────────────────────────
    SELECT au.id, au.email INTO a, email_a FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.organization_id = org_a AND nullif(btrim(au.email), '') IS NOT NULL
       AND lower(om.email) = lower(au.email)
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email))
     ORDER BY (om.role = 'member') DESC, au.id LIMIT 1;
    SELECT au.id, au.email INTO b, email_b FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.organization_id = org_a AND nullif(btrim(au.email), '') IS NOT NULL
       AND lower(om.email) = lower(au.email) AND au.id <> a
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email))
     ORDER BY (om.role = 'member') DESC, au.id LIMIT 1;
    PERFORM pg_temp.confere(a IS NOT NULL AND b IS NOT NULL, 'fixture: dois membros comuns da org A (a, b)');

    SELECT o.id INTO org_b FROM public.organizations o
     WHERE o.id <> org_a AND NOT public.fn_org_e_condominio(o.id)
       AND COALESCE(o.settings ->> 'tipo', '') <> 'CONDOMINIO'
     ORDER BY o.id LIMIT 1;
    PERFORM pg_temp.confere(org_b IS NOT NULL, 'fixture: segunda organização (B)');
    INSERT INTO public.organization_members (organization_id, user_id, email, role)
    VALUES (org_b, a, email_a, 'member') ON CONFLICT DO NOTHING;
    UPDATE public.organization_members SET user_id = a WHERE organization_id = org_b AND lower(email) = lower(email_a);

    DELETE FROM public.financial_approval_config WHERE organization_id IN (org_a, org_b);
    INSERT INTO public.financial_approval_config (organization_id, faixa_min, faixa_max, required_levels, level1_label, is_active)
    VALUES (org_a, 500, 5000, 1, 'Gestor', true) RETURNING id INTO f_baixa;
    INSERT INTO public.financial_approval_config (organization_id, faixa_min, faixa_max, required_levels, level1_label, level2_label, is_active)
    VALUES (org_a, 5000, 50000, 2, 'Gestor', 'Diretoria', true) RETURNING id INTO f_alta;
    INSERT INTO public.financial_approval_config (organization_id, faixa_min, faixa_max, required_levels, level1_label, level2_label, is_active)
    VALUES (org_a, 50000, NULL, 2, 'Gestor', 'Diretoria', true) RETURNING id INTO f_topo;
    INSERT INTO public.approval_approvers (organization_id, faixa_id, level, user_id) VALUES (org_a, f_alta, 1, b), (org_a, f_alta, 2, b);

    t_alto := pg_temp.titulo(org_a, 10000, 'alto');
    PERFORM pg_temp.confere(pg_temp.st(t_alto) = 'PENDENTE/2/0', 'fixture: título de 10 mil nasce PENDENTE com 2 níveis');

    -- ── 1. gravação direta pela API não aprova ──────────────────────────────
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'approval_status = ''APROVADO''', t_alto)), nega,
        'a grava APROVADO direto (PATCH)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'approval_status = ''APROVADO'', business_status = ''APROVADO''', t_alto)), nega,
        'a grava APROVADO + business_status direto');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('approval_status = ''APROVADO'', approval_chain = %L::jsonb',
            jsonb_build_array(jsonb_build_object('level', 1, 'action', 'APROVADO', 'approved_by', email_b),
                              jsonb_build_object('level', 2, 'action', 'APROVADO', 'approved_by', email_a))), t_alto)), nega,
        'a forja dois passos numa gravação (um em nome de b) e APROVADO');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('approval_chain = %L::jsonb',
            jsonb_build_array(jsonb_build_object('level', 1, 'action', 'APROVADO', 'approved_by', email_a))), t_alto)), nega,
        'a acrescenta passo na cadeia sem a RPC');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'approval_required_levels = 1', t_alto)), nega,
        'a rebaixa os níveis exigidos no meio da aprovação');
    PERFORM pg_temp.da(pg_temp.au(a, format('INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, amount, direction, status, approval_status) VALUES (%L, ''MANUAL'', current_date, 9000, ''DEBIT'', ''PENDING'', ''APROVADO'') RETURNING 1::text', org_a)),
        nega, 'a insere título já APROVADO');
    PERFORM pg_temp.da(pg_temp.au(a, format('INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, amount, direction, status, approval_chain) VALUES (%L, ''MANUAL'', current_date, 9000, ''DEBIT'', ''PENDING'', %L::jsonb) RETURNING 1::text', org_a,
            jsonb_build_array(jsonb_build_object('level', 1, 'action', 'APROVADO', 'approved_by', email_a)))),
        nega, 'a insere título com passo de aprovação');
    v := pg_temp.au(a, format('INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, amount, direction, status, approval_status, approval_required_levels) VALUES (%L, ''MANUAL'', current_date, 9000, ''DEBIT'', ''PENDING'', ''PENDENTE'', 1) RETURNING approval_required_levels::text', org_a));
    PERFORM pg_temp.da(v, 'ok:2', 'título inserido PENDENTE com 1 nível acima de 5 mil fica com os 2 da faixa');
    PERFORM pg_temp.confere(pg_temp.st(t_alto) = 'PENDENTE/2/0', 'título de 10 mil segue PENDENTE, 2 níveis, sem passo');

    -- ── 1b. contornos pelas marcas de isenção (revisão de 28/11): agora reabrem ──
    -- Aprova 1.000; PATCH {amount: 100.000 + marca de isenção}; PATCH desmarcando. Antes: APROVADO
    -- com 100.000. Agora o título diverge do retrato (1.000) e volta para aprovação — no 1º PATCH,
    -- ou, nas marcas de cancelamento (CANCELADO/CANCELLED), na reativação.
    FOR i IN 1 .. array_length(truques, 1) LOOP
        t := pg_temp.titulo(org_a, 1000, 'truque ' || truques[i][1]);
        PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'contorno ' || truques[i][1] || ': a aprova 1.000');
        PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 100000, ' || truques[i][2], t)), 'ok:1',
            'contorno ' || truques[i][1] || ': a sobe para 100 mil marcando a isenção');
        PERFORM pg_temp.da(pg_temp.au(a, format(upd, truques[i][3], t)), 'ok:1', 'contorno ' || truques[i][1] || ': a desmarca');
        PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/2/0',
            'contorno ' || truques[i][1] || ' reabre: 100 mil volta para aprovação (veio ' || pg_temp.st(t) || ')');
    END LOOP;

    -- favorecido trocado durante CONCILIATED e devolvido a PENDING; trocado com RETIDO
    SELECT s.id INTO s1 FROM public.suppliers s WHERE s.organization_id = org_a ORDER BY s.id LIMIT 1;
    SELECT s.id INTO s2 FROM public.suppliers s WHERE s.organization_id = org_a AND s.id <> s1 ORDER BY s.id LIMIT 1;
    PERFORM pg_temp.confere(s1 IS NOT NULL AND s2 IS NOT NULL, 'fixture: dois fornecedores da org A');
    t := pg_temp.titulo(org_a, 1000, 'favorecido via pago');
    UPDATE public.internal_transactions SET supplier_id = s1 WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título do fornecedor 1');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('supplier_id = %L, status = ''CONCILIATED''', s2), t)), 'ok:1',
        'a troca o fornecedor marcando o título como pago');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'status = ''PENDING'', payment_date = NULL', t)), 'ok:1', 'a devolve o título a aberto');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'contorno do favorecido via CONCILIATED → PENDING reabre');
    t := pg_temp.titulo(org_a, 1000, 'favorecido via retido');
    UPDATE public.internal_transactions SET supplier_id = s1 WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título do fornecedor 1 (2)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('supplier_id = %L, business_status = ''RETIDO''', s2), t)), 'ok:1',
        'a troca o fornecedor marcando RETIDO');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'contorno do favorecido via RETIDO reabre');

    -- organização trocada como CREDIT (e de volta a DEBIT) ou com RETIDO
    t := pg_temp.titulo(org_a, 1000, 'org via credit');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título na org A');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('organization_id = %L, direction = ''CREDIT''', org_b), t)), 'ok:1',
        'a leva o título para a org B como CREDIT');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'direction = ''DEBIT''', t)), 'ok:1', 'a volta o título a DEBIT na org B');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'contorno da organização via CREDIT reabre');
    t := pg_temp.titulo(org_a, 1000, 'org via retido');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título na org A (2)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('organization_id = %L, business_status = ''RETIDO''', org_b), t)), 'ok:1',
        'a leva o título para a org B marcando RETIDO');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'contorno da organização via RETIDO reabre');

    -- PENDENTE com passo dado: o valor sobe de faixa pela API (com marca de isenção junto)
    t := pg_temp.titulo(org_a, 6000, 'pendente com passo sobe');
    PERFORM pg_temp.da(pg_temp.au(b, format(aprova, t, 'NULL')), 'ok:PENDENTE', 'b aprova o nível 1 do de 6 mil');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '6000.00', 'retrato gravado no 1º passo (6 mil)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 60000, business_status = ''RETIDO''', t)), 'ok:1',
        'a sobe o PENDENTE com passo para 60 mil marcando RETIDO');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/2/0' AND pg_temp.ret(t) = '<sem>',
        'PENDENTE com passo que sobe de faixa perde o passo (e o retrato)');

    -- reativação: aprovado cancelado e reativado volta à fila (pela API e pelo servidor)
    t := pg_temp.titulo(org_a, 1000, 'reativado pela API');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título que será cancelado');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'status = ''CANCELLED''', t)), 'ok:1', 'a cancela o título aprovado');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'status = ''PENDING''', t)), 'ok:1', 'a reativa o título');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'reativação (status CANCELLED → PENDING) pede nova aprovação');
    t := pg_temp.titulo(org_a, 1000, 'reativado pelo servidor');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título que será marcado cancelado');
    UPDATE public.internal_transactions SET business_status = 'CANCELADO' WHERE id = t;
    UPDATE public.internal_transactions SET business_status = 'PREVISTO' WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'reativação pelo servidor (business_status CANCELADO → PREVISTO) também pede nova aprovação');

    -- ── 1d. revisão r2 (28/11) ─────────────────────────────────────────────
    -- status fora da lista: recusado pelo CHECK (antes tirava o título de "em aberto")
    t := pg_temp.titulo(org_a, 1000, 'r2 status');
    UPDATE public.internal_transactions SET supplier_id = s1 WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'r2: a aprova título do fornecedor 1');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('status = ''pending'', supplier_id = %L', s2), t)), '23514:%',
        'N1: status ''pending'' + outro fornecedor é recusado (CHECK de status)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('status = ''ABERTO'', organization_id = %L', org_b), t)), '23514:%',
        'N1: status ''ABERTO'' + outra organização é recusado (CHECK de status)');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'N1: o título segue como aprovado, sem a troca');
    -- cancelado não reabre (não sai pagamento dele); reativado com dados divergentes, reabre
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('status = ''CANCELLED'', supplier_id = %L, amount = 5000', s2), t)), 'ok:1',
        'a cancela trocando o fornecedor e subindo o valor');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1' AND pg_temp.ret(t) = '1000.00',
        'título cancelado não reabre; o retrato guarda o que foi aprovado (1.000)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'status = ''PENDING''', t)), 'ok:1', 'a reativa o título com os dados trocados');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/2/0', 'cancelado → reativado com dados divergentes reabre (5 mil: 2 níveis)');
    t := pg_temp.titulo(org_a, 1000, 'cancelado pelo servidor');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título que o servidor vai cancelar');
    UPDATE public.internal_transactions SET business_status = 'CANCELADO', organization_id = org_b WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'cancelado (business_status) e movido pelo servidor: não reabre');
    UPDATE public.internal_transactions SET business_status = 'PREVISTO' WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'reativado pelo servidor em outra organização: reabre');

    -- qualquer aumento reabre: dentro da faixa, sem faixa, com as faixas desligadas
    t := pg_temp.titulo(org_a, 1000, 'N5 mesma faixa');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'N5: a aprova 1.000');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 4999', t)), 'ok:1', 'N5: a sobe para 4.999 (mesma faixa)');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'N5: aumento dentro da mesma faixa reabre');
    t := pg_temp.titulo(org_a, 1000, 'baixa mantém');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova 1.000 (baixar)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 999.99', t)), 'ok:1', 'a baixa para 999,99');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'baixar o valor mantém a aprovação');
    t := pg_temp.titulo(org_b, 10, 'N6 sem faixa');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'N6: a aprova 10 na org B (sem faixa)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 1000000', t)), 'ok:1', 'N6: a sobe para 1 milhão');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'N6: aumento sem faixa reabre');
    t := pg_temp.titulo(org_a, 1000, 'N4 faixas desligadas');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'N4: a aprova 1.000');
    UPDATE public.financial_approval_config SET is_active = false WHERE organization_id = org_a;
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 100000', t)), 'ok:1', 'N4: com as faixas desligadas, a sobe para 100 mil');
    UPDATE public.financial_approval_config SET is_active = true WHERE organization_id = org_a;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0' AND pg_temp.ret(t) = '<sem>', 'N4: aumento com as faixas desligadas reabre');

    -- N8: troca de favorecido pela API com o título pago; o estorno pelo SERVIDOR reabre
    t := pg_temp.titulo(org_a, 1000, 'N8 estorno');
    UPDATE public.internal_transactions SET supplier_id = s1 WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'N8: a aprova título do fornecedor 1');
    UPDATE public.internal_transactions SET status = 'CONCILIATED', payment_date = current_date WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('supplier_id = %L', s2), t)), 'ok:1', 'N8: a troca o fornecedor do título pago');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'N8: pago não reabre (não sai mais pela alçada)');
    UPDATE public.internal_transactions SET status = 'PENDING', payment_date = NULL WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'N8: estorno pelo servidor com divergência herdada da API reabre');
    -- estorno pelo servidor sem divergência mantém ("Estorno de baixa: Não, só se os dados mudaram")
    t := pg_temp.titulo(org_a, 1000, 'estorno limpo');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título que será pago e estornado');
    UPDATE public.internal_transactions SET status = 'CONCILIATED', payment_date = current_date WHERE id = t;
    UPDATE public.internal_transactions SET status = 'PENDING', payment_date = NULL WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'estorno de baixa sem dado mudado mantém a aprovação');

    -- N7: o retrato não se forja nem se apaga pela API
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.titulo_aprovacao_retrato SET amount = 999999 WHERE transaction_id = %L RETURNING 1) SELECT count(*)::text FROM u', t)),
        '42501:%', 'N7: a não altera o retrato pela API');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH d AS (DELETE FROM public.titulo_aprovacao_retrato WHERE transaction_id = %L RETURNING 1) SELECT count(*)::text FROM d', t)),
        '42501:%', 'N7: a não apaga o retrato pela API');
    PERFORM pg_temp.da(pg_temp.como(NULL, 'anon', format('SELECT count(*)::text FROM public.fn_alcada_retrato(%L)', t)),
        '42501:%', 'N7: anon não lê o retrato');

    -- conferência na hora (Asaas): fn_alcada_titulo_diverge, só service_role
    t := pg_temp.titulo(org_a, 1000, 'confere na hora');
    UPDATE public.internal_transactions SET supplier_id = s1 WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título que o Asaas vai conferir');
    PERFORM pg_temp.da(pg_temp.como(NULL, 'service_role', format('SELECT array_length(public.fn_alcada_titulo_diverge(%L), 1)::text', t)),
        'ok:<null>', 'título igual ao aprovado: nada diverge');
    UPDATE public.internal_transactions SET status = 'CONCILIATED', payment_date = current_date WHERE id = t;
    UPDATE public.internal_transactions SET supplier_id = s2, organization_id = org_b WHERE id = t;   -- pago: não reabre
    UPDATE public.internal_transactions SET status = 'PENDING', payment_date = NULL WHERE id = t;   -- servidor, mas a divergência é herdada
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'estorno com organização e favorecido trocados reabre');
    t := pg_temp.titulo(org_a, 1000, 'confere na hora 2');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova o 2º título que o Asaas vai conferir');
    ALTER TABLE public.internal_transactions DISABLE TRIGGER trg_alcada_guarda;   -- simula escrita que escapou da trava
    UPDATE public.internal_transactions SET amount = 2000, party_name = 'Outro' WHERE id = t;
    ALTER TABLE public.internal_transactions ENABLE TRIGGER trg_alcada_guarda;
    PERFORM pg_temp.da(pg_temp.como(NULL, 'service_role', format('SELECT array_to_string(public.fn_alcada_titulo_diverge(%L), '' | '')', t)),
        'ok:O valor (R$ 2000,00) é maior que o aprovado (R$ 1000,00). | O favorecido não é o que foi aprovado.',
        'fn_alcada_titulo_diverge diz o que diverge (valor e favorecido)');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_titulo_diverge(%L)::text', t)), '42501:%',
        'fn_alcada_titulo_diverge não é de authenticated');

    -- ── 1c. backfill: o retrato dos títulos que já existiam é o estado atual deles ──
    PERFORM pg_temp.confere(to_regclass('public.titulo_aprovacao_retrato') IS NOT NULL, 'backfill: a tabela do retrato existe');
    PERFORM pg_temp.confere((SELECT count(*) > 900 FROM public.titulo_aprovacao_retrato r
                               JOIN public.internal_transactions it ON it.id = r.transaction_id
                              WHERE COALESCE(it.description, '') NOT LIKE 'TESTE ALCADA%'),
        'backfill: os títulos aprovados de produção têm retrato (959 em 28/11)');
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM public.titulo_aprovacao_retrato r
                                          JOIN public.internal_transactions it ON it.id = r.transaction_id
                                         WHERE COALESCE(it.description, '') NOT LIKE 'TESTE ALCADA%'
                                           AND (r.amount <> it.amount OR r.organization_id <> it.organization_id
                                                OR r.direction <> it.direction
                                                OR r.supplier_id IS DISTINCT FROM it.supplier_id
                                                OR r.employee_id IS DISTINCT FROM it.employee_id
                                                OR r.party_id IS DISTINCT FROM it.party_id
                                                OR r.party_name IS DISTINCT FROM it.party_name)),
        'backfill: o retrato é o estado atual de cada título');

    -- ── 2. regressão: as RPCs da parte 1 conferem a alçada e aprovam ────────
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t_alto, 'NULL')), 'P0001:ALCADA_NAO_PERMITE: o nível 1 deste item é aprovado por %',
        'a (fora da alçada da faixa alta) aprova pela RPC');
    PERFORM pg_temp.da(pg_temp.au(b, format(aprova, t_alto, '2')), 'P0001:O nível da vez deste item é o 1%',
        'b tenta aprovar o nível 2 antes do 1');
    PERFORM pg_temp.da(pg_temp.au(b, format(aprova, t_alto, '1')), 'ok:PENDENTE', 'b aprova o nível 1 pela RPC');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'approval_status = ''APROVADO''', t_alto)), nega,
        'a grava APROVADO direto com o nível 1 já dado');
    PERFORM pg_temp.da(pg_temp.au(b, format(aprova, t_alto, '2')), 'ok:APROVADO', 'b aprova o nível 2 pela RPC');
    PERFORM pg_temp.confere((SELECT approval_status = 'APROVADO' AND business_status = 'APROVADO'
                                    AND approval_chain -> 0 ->> 'approved_by' = email_b
                                    AND approval_chain -> 1 ->> 'level' = '2'
                               FROM public.internal_transactions WHERE id = t_alto),
        'aprovado pela RPC com os 2 passos em nome de b e o extra (business_status) aplicado');
    PERFORM pg_temp.confere(pg_temp.ret(t_alto) = '10000.00', 'retrato gravado pela RPC da parte 1 (10 mil)');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'a RPC da parte 1 não deixa a marca ligada');

    -- ── 3. ida e volta do valor ─────────────────────────────────────────────
    t := pg_temp.titulo(org_a, 10000, 'ida e volta');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 1000', t)), 'ok:1', 'a baixa o valor (PENDENTE, sem passo)');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:PENDENTE', 'a aprova o nível 1 na faixa baixa (os 2 níveis exigidos ficam)');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova o nível 2 na faixa baixa');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 10000', t)), 'ok:1', 'a devolve o valor');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/2/0', 'ida e volta de valor: volta para aprovação (PENDENTE, 2 níveis, cadeia zerada)');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '<sem>', 'reabertura apaga o retrato');

    -- ── 4. valor subindo pelo SERVIDOR (sincronização / conciliação) ────────
    t := pg_temp.titulo(org_a, 1000, 'sync');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título de 1 mil (faixa baixa)');
    UPDATE public.internal_transactions SET amount = 900 WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'sync baixa o valor: mantém APROVADO');
    UPDATE public.internal_transactions SET amount = 1000 WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'sync devolve ao valor aprovado: mantém APROVADO');
    UPDATE public.internal_transactions SET amount = 4500 WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0'
                            AND (SELECT business_status FROM public.internal_transactions WHERE id = t) = 'PREVISTO',
        'sync sobe DENTRO da mesma faixa: qualquer aumento reabre, business_status PREVISTO');
    t := pg_temp.titulo(org_a, 6000, 'desce');
    PERFORM pg_temp.da(pg_temp.au(b, format(aprova, t, 'NULL')), 'ok:PENDENTE', 'b aprova nível 1 do de 6 mil');
    PERFORM pg_temp.da(pg_temp.au(b, format(aprova, t, 'NULL')), 'ok:APROVADO', 'b aprova nível 2 do de 6 mil');
    UPDATE public.internal_transactions SET amount = 1200 WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/2/2', 'valor que desce mantém APROVADO');
    t := pg_temp.titulo(org_a, 1000, 'pago');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título de 1 mil que será pago');
    UPDATE public.internal_transactions SET status = 'CONCILIATED', payment_date = current_date WHERE id = t;
    UPDATE public.internal_transactions SET amount = 7000 WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/2/0'
                            AND (SELECT pago_sem_alcada_em IS NOT NULL FROM public.internal_transactions WHERE id = t),
        'pago com ajuste para a faixa alta: volta para aprovação e fica "pago sem alçada"');

    -- ── 5. mudar de organização em aberto reabre ────────────────────────────
    t := pg_temp.titulo(org_a, 6000, 'organização');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('organization_id = %L', org_b), t)), 'ok:1', 'a leva o título PENDENTE para a org B');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:PENDENTE', 'a aprova o nível 1 na org B (sem faixa: qualquer um)');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova o nível 2 na org B');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('organization_id = %L', org_a), t)), 'ok:1', 'a traz o título aprovado de volta à org A');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/2/0', 'mudar org em aberto reabre: de volta à org A, PENDENTE com os níveis da org A');

    -- mover pelo SERVIDOR: mover_contrato_organizacao (SECURITY DEFINER), chamada como a pela API
    INSERT INTO public.contracts (organization_id, number, title, start_date)
    VALUES (org_a, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8), 'TESTE ALCADA contrato', current_date) RETURNING id INTO contrato;
    t := pg_temp.titulo(org_a, 1000, 'movido pelo servidor');
    t2 := pg_temp.titulo(org_a, 1000, 'pago movido pelo servidor');
    UPDATE public.internal_transactions SET contract_id = contrato, due_date = current_date + 400 WHERE id IN (t, t2);
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título do contrato que será movido');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t2, 'NULL')), 'ok:APROVADO', 'a aprova título do contrato que será pago e movido');
    UPDATE public.internal_transactions SET status = 'CONCILIATED', payment_date = current_date WHERE id = t2;
    UPDATE public.organization_members SET role = 'admin'
     WHERE lower(email) = lower(email_a) AND organization_id IN (org_a, org_b) AND role = 'member';
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.mover_contrato_organizacao(%L, %L) ->> ''titulos_movidos''', contrato, org_b)),
        'ok:2', 'a move o contrato para a org B (mover_contrato_organizacao)');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0'
                            AND (SELECT organization_id FROM public.internal_transactions WHERE id = t) = org_b,
        'movido pelo servidor: título aprovado em aberto chega PENDENTE na org de destino');
    PERFORM pg_temp.confere(pg_temp.st(t2) = 'APROVADO/1/1', 'título já pago movido mantém a aprovação (não sai mais pela alçada)');

    -- ── 5b. trocar o favorecido de título aprovado ──────────────────────────
    t := pg_temp.titulo(org_a, 1000, 'favorecido por nome');
    UPDATE public.internal_transactions SET party_name = 'Fornecedor A' WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova título de "Fornecedor A" (sem cadastro)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'party_name = ''  fornecedor   A ''', t)), 'ok:1', 'a muda só maiúsculas/espaços do nome');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'mesmo nome (maiúsculas/espaços): mantém');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'party_name = ''Fornecedor B''', t)), 'ok:1', 'a troca o nome do favorecido');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'troca de favorecido reabre (por nome)');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova de novo');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('supplier_id = %L', s1), t)), 'ok:1', 'a preenche o fornecedor cadastrado');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'preencher o cadastro onde só havia o nome: reabre');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova com o cadastro');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'party_name = ''Fornecedor B Ltda (renomeado)''', t)), 'ok:1', 'a renomeia (mesmo fornecedor cadastrado)');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'mesmo id + nome novo mantém (propagação de nome)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('supplier_id = %L', s2), t)), 'ok:1', 'a troca o fornecedor cadastrado');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'troca de favorecido reabre (outro fornecedor)');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova com o fornecedor 2');
    UPDATE public.internal_transactions SET supplier_id = s1 WHERE id = t;
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'troca feita pelo servidor (função do sistema) não reabre');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'description = ''TESTE ALCADA outra descrição''', t)), 'ok:1', 'a edita a descrição depois');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'APROVADO/1/1', 'o retrato acompanhou a troca do servidor: editar pela API depois não reabre');

    -- ── 6. regressão: caminhos legítimos ────────────────────────────────────
    t := pg_temp.titulo(org_a, 8000, 'rejeita fora da alçada');
    PERFORM pg_temp.da(pg_temp.au(a, format(rejeita, t)), 'P0001:ALCADA_NAO_PERMITE: o nível 1 deste item é aprovado por %',
        'a (fora da alçada da faixa alta) rejeita pela RPC');
    PERFORM pg_temp.da(pg_temp.como(NULL, 'service_role', format(upd, 'approval_status = ''APROVADO''', t)), 'ok:1',
        'service_role (Edge Function / rotina) grava a aprovação direto: caminho do servidor');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '8000.00', 'service_role aprovando grava o retrato');
    t := pg_temp.titulo(org_a, 1000, 'rejeita');
    PERFORM pg_temp.da(pg_temp.au(a, format(rejeita, t)), 'ok:REJEITADO', 'a rejeita pela RPC');
    PERFORM pg_temp.confere((SELECT business_status FROM public.internal_transactions WHERE id = t) = 'BLOQUEADO', 'rejeição aplica o extra');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(''transaction'', %L, ''liberar'', ''{"business_status":null}''::jsonb, true) ->> ''approval_status''', t)),
        'ok:PENDENTE', 'a reenvia o rejeitado pela RPC');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/1', 'reenvio mantém o histórico (1 passo: a rejeição)');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'depois do reenvio, aprova (a rodada começa depois da rejeição)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'approval_status = ''RASCUNHO'', approval_chain = ''[]''::jsonb', t)), 'ok:1',
        'a volta o aprovado a rascunho (edição de título, payableService.updateAvulso)');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'rascunho de título a pagar volta a PENDENTE pelo gatilho de sempre');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '<sem>', 'voltar a rascunho apaga o retrato');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'approval_status = ''REJEITADO''', t)), 'ok:1',
        'a cancela (PENDENTE → REJEITADO sem passo, boletoService.cancelar)');
    t := pg_temp.titulo(org_a, 100, 'libera', 'CREDIT');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(''transaction'', %L, ''liberar'') ->> ''approval_status''', t)),
        'ok:APROVADO', 'abaixo do piso + liberar (RPC): aprovado sem fila');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '100.00', 'liberar abaixo do piso grava o retrato');

    -- ── 7. as 6 funções INVOKER pela API ────────────────────────────────────
    PERFORM pg_temp.confere((SELECT count(*) = 6 FROM pg_proc p
                              WHERE p.oid IN ('public.fn_darf_criar(uuid,uuid[],date,numeric,numeric,jsonb,jsonb)'::regprocedure,
                                              'public.fn_darf_editar(uuid,date,numeric,numeric,jsonb,jsonb)'::regprocedure,
                                              'public.fn_darf_enviar_aprovacao(uuid)'::regprocedure,
                                              'public.fn_darf_aprovar(uuid,integer,text,text)'::regprocedure,
                                              'public.fn_darf_rejeitar(uuid,text,text)'::regprocedure,
                                              'public.fn_reconcile_group(uuid[],uuid[],text,jsonb)'::regprocedure)
                                AND NOT p.prosecdef
                                AND p.prosrc LIKE '%set_config(''orcacloud.alcada_servidor'', ''on'', true)%'
                                AND p.prosrc LIKE '%COALESCE(v_alcada_antes, ''off'')%'
                                AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')),
        'as 6 funções INVOKER ligam e devolvem a marca; authenticated executa, anon não');

    -- 7a. DARF: criar → enviar → aprovar → editar (aprovado, total sobe de faixa)
    t := pg_temp.tributo(org_a, 400, 'IRPJ');
    t2 := pg_temp.tributo(org_a, 300, 'CSLL');
    darf1 := gen_random_uuid();
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_criar(%L, ARRAY[%L, %L]::uuid[], current_date + 20, 0, 0, ''{}''::jsonb, ''{}''::jsonb)::text', darf1, t, t2)),
        'ok:' || darf1, 'a cria o DARF pela API (fn_darf_criar)');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'fn_darf_criar não deixa a marca ligada');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf1) = 'RASCUNHO/1/0', 'DARF nasce RASCUNHO (membros RASCUNHO/1/0)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'approval_status = ''APROVADO''', t)), nega, 'a aprova direto um membro do DARF');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'P0001:Título agrupado em DARF%', 'a aprova membro do DARF pela RPC genérica');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_enviar_aprovacao(%L)::text', darf1)), 'ok:', 'a envia o DARF (fn_darf_enviar_aprovacao)');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'fn_darf_enviar_aprovacao não deixa a marca ligada');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf1) = 'PENDENTE/1/0', 'DARF de 700 enviado: PENDENTE, 1 nível');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_aprovar(%L, 1, %L, NULL)', darf1, email_a)), 'ok:APROVADO',
        'a aprova o DARF de 700 (fn_darf_aprovar)');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'fn_darf_aprovar não deixa a marca ligada');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf1) = 'APROVADO/1/1', 'os membros do DARF aprovados juntos');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '400.00' AND pg_temp.ret(t2) = '300.00', 'fn_darf_aprovar grava o retrato de cada membro');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_editar(%L, current_date + 20, 5000, 0, ''{}''::jsonb, ''{}''::jsonb)::text', darf1)), 'ok:',
        'a põe multa de 5 mil no DARF aprovado (fn_darf_editar)');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'fn_darf_editar não deixa a marca ligada');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf1) = 'PENDENTE/2/0'
                            AND (SELECT count(*) FROM public.internal_transactions WHERE darf_id = darf1) = 3,
        'DARF aprovado que sobe para a faixa alta volta para aprovação (3 membros, 2 níveis)');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '<sem>', 'DARF de volta à fila (cadeia zerada): o retrato sai');

    -- 7b. DARF: criar → enviar → rejeitar → editar (rejeitado: a rejeição vai para o membro novo) → reenviar → aprovar
    t := pg_temp.tributo(org_a, 600, 'PIS');
    t2 := pg_temp.tributo(org_a, 300, 'COFINS');
    darf2 := gen_random_uuid();
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_criar(%L, ARRAY[%L, %L]::uuid[], current_date + 20, 0, 0, ''{}''::jsonb, ''{}''::jsonb)::text', darf2, t, t2)),
        'ok:' || darf2, 'a cria o 2º DARF');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_enviar_aprovacao(%L)::text', darf2)), 'ok:', 'a envia o 2º DARF');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_rejeitar(%L, %L, ''guia errada'')::text', darf2, email_a)), 'ok:',
        'a rejeita o DARF (fn_darf_rejeitar)');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'fn_darf_rejeitar não deixa a marca ligada');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf2) = 'REJEITADO/1/1', 'DARF rejeitado (membros REJEITADO com o passo da rejeição)');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_editar(%L, current_date + 20, 50, 0, ''{}''::jsonb, ''{}''::jsonb)::text', darf2)), 'ok:',
        'a põe multa no DARF rejeitado (fn_darf_editar grava a cadeia da rejeição no membro novo)');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf2) = 'REJEITADO/1/1'
                            AND (SELECT count(*) FROM public.internal_transactions WHERE darf_id = darf2) = 3,
        'DARF rejeitado editado: os 3 membros REJEITADO com o mesmo histórico');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_enviar_aprovacao(%L)::text', darf2)), 'ok:', 'a reenvia o DARF rejeitado');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf2) = 'PENDENTE/1/1', 'reenvio do DARF mantém o histórico');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_darf_aprovar(%L, 1, %L, NULL)', darf2, email_a)), 'ok:APROVADO',
        'a aprova o DARF reenviado');
    PERFORM pg_temp.confere(pg_temp.st_darf(darf2) = 'APROVADO/1/2', 'DARF reenviado aprovado (rejeição + aprovação na cadeia)');

    -- 7c. desmembramento: fn_reconcile_group PARTIAL clona o título aprovado (aprovação junto)
    PERFORM pg_temp.da(pg_temp.au(a, format(clone, t_alto)), nega, 'sem a função do servidor, o clone aprovado é recusado');
    SELECT pa.id INTO conta FROM public.payment_accounts pa WHERE pa.organization_id = org_a ORDER BY pa.id LIMIT 1;
    PERFORM pg_temp.confere(conta IS NOT NULL, 'fixture: conta da org A');
    t := pg_temp.titulo(org_a, 1000, 'desmembramento');
    UPDATE public.internal_transactions SET supplier_id = s1 WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova o título que será pago em parte');
    INSERT INTO public.bank_transactions (organization_id, bank_account_id, transaction_date, amount, direction, description_raw)
    VALUES (org_a, conta, current_date, 600, 'DEBIT', 'TESTE ALCADA extrato parcial') RETURNING id INTO extrato;
    v := pg_temp.au(a, format('SELECT public.fn_reconcile_group(ARRAY[%L]::uuid[], ARRAY[%L]::uuid[], ''PARTIAL'', jsonb_build_object(''split_internal_id'', %L::text)) ->> ''split_saldo_id''', extrato, t, t));
    PERFORM pg_temp.da(v, 'ok:%', 'a concilia em parte pela API (fn_reconcile_group PARTIAL)');
    saldo := substr(v, 4)::uuid;
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'fn_reconcile_group não deixa a marca ligada');
    PERFORM pg_temp.confere(pg_temp.st(saldo) = 'APROVADO/1/1'
                            AND (SELECT amount = 400 AND status = 'PENDING' FROM public.internal_transactions WHERE id = saldo),
        'o saldo (clone) de 400 nasce em aberto com a aprovação do título');
    PERFORM pg_temp.confere(pg_temp.ret(saldo) = '400.00'
                            AND pg_temp.confere_fav(saldo, s1),
        'N3: o clone HERDA o retrato da origem (fornecedor aprovado, valor = o do saldo)');
    PERFORM pg_temp.confere(pg_temp.ret(t) = '600.00', 'a origem fica com o retrato limitado ao que sobrou nela (600)');
    PERFORM pg_temp.confere((SELECT status = 'CONCILIATED' AND amount = 600 FROM public.internal_transactions WHERE id = t),
        'o título conciliado fica com os 600 pagos');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'description = ''TESTE ALCADA saldo editado''', saldo)), 'ok:1', 'a edita o saldo');
    PERFORM pg_temp.confere(pg_temp.st(saldo) = 'APROVADO/1/1', 'edição sem divergência mantém o saldo aprovado');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, 'amount = 401', saldo)), 'ok:1', 'a sobe o saldo de 400 para 401');
    PERFORM pg_temp.confere(pg_temp.st(saldo) = 'PENDENTE/1/0', 'o saldo não passa do que herdou: aumento reabre');
    -- Ajustar valor (juros/multa no ajuste de conciliação) também reabre; pago fica "pago sem alçada"
    t := pg_temp.titulo(org_a, 1000, 'ajuste com juros');
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova o título que será pago com juros');
    INSERT INTO public.bank_transactions (organization_id, bank_account_id, transaction_date, amount, direction, description_raw)
    VALUES (org_a, conta, current_date, 1100, 'DEBIT', 'TESTE ALCADA extrato com juros') RETURNING id INTO extrato;
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT (public.fn_reconcile_group(ARRAY[%L]::uuid[], ARRAY[%L]::uuid[], ''ADJUST_VALUE'') ->> ''diff'')', extrato, t)),
        'ok:%', 'a concilia ajustando o valor para 1.100 (juros)');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0'
                            AND (SELECT status = 'CONCILIATED' AND amount = 1100 AND pago_sem_alcada_em IS NOT NULL
                                   FROM public.internal_transactions WHERE id = t),
        'juros somados no ajuste reabrem; o título pago fica "pago sem alçada"');

    -- ── 8. memória de aprovação: só o mesmo favorecido ──────────────────────
    t := pg_temp.titulo(org_a, 1000, 'memória');
    UPDATE public.internal_transactions SET source_system = 'PROJECT', reference_id = 'teste-alcada-memoria', party_name = 'Fornecedor A' WHERE id = t;
    PERFORM pg_temp.da(pg_temp.au(a, format(aprova, t, 'NULL')), 'ok:APROVADO', 'a aprova o título sincronizado');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH d AS (DELETE FROM public.internal_transactions WHERE id = %L RETURNING 1) SELECT count(*)::text FROM d', t)),
        'ok:1', 'a apaga o título aprovado (sync apaga e recria)');
    PERFORM pg_temp.confere((SELECT party_name = 'Fornecedor A' FROM public.titulo_aprovacao_memoria
                              WHERE organization_id = org_a AND reference_id = 'teste-alcada-memoria'),
        'a memória guarda o favorecido');
    v := pg_temp.au(a, format('INSERT INTO public.internal_transactions (organization_id, source_system, reference_id, transaction_date, amount, direction, status, party_name) VALUES (%L, ''PROJECT'', ''teste-alcada-memoria'', current_date, 1000, ''DEBIT'', ''PENDING'', ''Fornecedor B'') RETURNING approval_status', org_a));
    PERFORM pg_temp.da(v, 'ok:PENDENTE', 'recriado com OUTRO favorecido: não herda a aprovação');
    DELETE FROM public.internal_transactions WHERE organization_id = org_a AND reference_id = 'teste-alcada-memoria';
    v := pg_temp.au(a, format('INSERT INTO public.internal_transactions (organization_id, source_system, reference_id, transaction_date, amount, direction, status, party_name) VALUES (%L, ''PROJECT'', ''teste-alcada-memoria'', current_date, 1000, ''DEBIT'', ''PENDING'', ''fornecedor  a'') RETURNING approval_status', org_a));
    PERFORM pg_temp.da(v, 'ok:APROVADO', 'recriado com o MESMO favorecido (maiúsculas/espaços) e valor: continua aprovado (sync)');

    -- ── 9. condomínio (fora da alçada) só de verdade ────────────────────────
    PERFORM pg_temp.confere((SELECT bool_and(public.fn_org_e_condominio(e.condominio_org_id)) AND count(*) >= 2
                               FROM public.empreendimentos e JOIN public.organizations o ON o.id = e.condominio_org_id
                              WHERE o.settings ->> 'tipo' = 'CONDOMINIO' AND e.organization_id <> e.condominio_org_id),
        'os condomínios de verdade continuam condomínio');
    INSERT INTO public.empreendimentos (organization_id, name) VALUES (org_a, 'TESTE ALCADA empreendimento') RETURNING id INTO emp;
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.empreendimentos SET condominio_org_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_a, emp)),
        'ok:1', 'a aponta o condomínio do empreendimento para a própria empresa (a RLS deixa)');
    PERFORM pg_temp.confere(NOT public.fn_org_e_condominio(org_a), 'empresa não vira condomínio apontando para si');
    t := pg_temp.titulo(org_a, 100, 'empresa não é condomínio');
    PERFORM pg_temp.confere(pg_temp.st(t) = 'PENDENTE/1/0', 'título novo da empresa continua nascendo na alçada');
    SELECT e.condominio_org_id INTO org_condo FROM public.empreendimentos e
     WHERE e.condominio_org_id IS NOT NULL AND public.fn_org_e_condominio(e.condominio_org_id) ORDER BY e.condominio_org_id LIMIT 1;
    PERFORM pg_temp.confere(org_condo IS NOT NULL, 'fixture: um condomínio de verdade');
    INSERT INTO public.organization_members (organization_id, user_id, email, role)
    VALUES (org_condo, a, email_a, 'member') ON CONFLICT DO NOTHING;
    UPDATE public.organization_members SET user_id = a WHERE organization_id = org_condo AND lower(email) = lower(email_a);
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('organization_id = %L', org_condo), t)), nega,
        'a leva título a pagar da empresa para o condomínio (onde não há alçada)');
    PERFORM pg_temp.da(pg_temp.au(a, format(upd, format('organization_id = %L, direction = ''CREDIT''', org_condo), t)), nega,
        'a leva título a pagar para o condomínio virando CREDIT no caminho');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_org_condominio(%L)::text', org_condo)), 'ok:true',
        'fn_alcada_org_condominio responde ao membro do condomínio');
    SELECT au.id INTO fora FROM auth.users au
     WHERE nullif(btrim(au.email), '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.organization_members om
                        WHERE om.organization_id = org_condo AND (om.user_id = au.id OR lower(om.email) = lower(au.email)))
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email))
     ORDER BY au.id LIMIT 1;
    PERFORM pg_temp.confere(fora IS NOT NULL, 'fixture: usuário de fora do condomínio');
    PERFORM pg_temp.da(pg_temp.au(fora, format('SELECT public.fn_alcada_org_condominio(%L)::text', org_condo)), 'ok:false',
        'fn_alcada_org_condominio não responde a quem não é membro da organização');

    -- ── 10. regressão: ofícios seguem travados ──────────────────────────────
    -- Aceita também a da Etapa 2 (aplicar_20271128980000), que recria esta com o bloco das demais tabelas.
    PERFORM pg_temp.confere((SELECT md5(pg_get_functiondef('public.fn_alcada_guarda()'::regprocedure)))
                              IN ('587a4aa3e599b455e064f52e73e814c9', '0ff6119712b12c18420f4bddb1b0dbcc', '1a0020d41585a3ede238cc0f0da68ceb'),
        'fn_alcada_guarda é a desta migration (recriada da de 28/11, PR #802) ou a da Etapa 2');
    PERFORM pg_temp.confere((SELECT count(*) = 2 FROM pg_trigger tg
                              WHERE tg.tgname = 'trg_alcada_guarda'
                                AND tg.tgrelid IN ('public.doc_gen_documentos'::regclass, 'public.internal_transactions'::regclass))
                            AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'trg_alcada_retrato'
                                           AND tg.tgrelid = 'public.internal_transactions'::regclass),
        'trg_alcada_guarda nos ofícios e no título; trg_alcada_retrato no título');
    -- Com a Etapa 2 (aplicar_20271128980000) a trava fica também nas 6 tabelas dela; nenhuma outra.
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM pg_trigger tg
                                         WHERE tg.tgname = 'trg_alcada_guarda'
                                           AND tg.tgrelid NOT IN ('public.doc_gen_documentos'::regclass, 'public.internal_transactions'::regclass)
                                           AND (md5(pg_get_functiondef('public.fn_alcada_guarda()'::regprocedure)) NOT IN ('0ff6119712b12c18420f4bddb1b0dbcc', '1a0020d41585a3ede238cc0f0da68ceb')
                                                OR tg.tgrelid NOT IN ('public.contracts'::regclass, 'public.purchase_orders'::regclass,
                                                                      'public.purchase_requests'::regclass, 'public.process_instance_steps'::regclass,
                                                                      'public.blueprint_snapshots'::regclass, 'public.project_risks'::regclass))),
        'Etapa 1 não liga a trava em outras tabelas (contratos, pedidos, processos… ficam para a Etapa 2)');
    INSERT INTO public.doc_gen_modelos (organization_id, nome, exige_aprovacao)
    VALUES (org_a, 'TESTE ALCADA modelo', true) RETURNING id INTO modelo;
    INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, assunto, destinatario_tipo, destinatario_snapshot)
    VALUES (org_a, modelo, 1, 'TESTE ALCADA ofício', 'MANUAL', '{"razao_social":"Destinatário de teste"}'::jsonb) RETURNING id INTO oficio;
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.doc_gen_documentos SET approval_status = ''APROVADO'' WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', oficio)),
        nega, 'ofícios seguem travados: a grava APROVADO direto no ofício');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(''doc_gen_documento'', %L) ->> ''approval_status''', oficio)),
        'ok:PENDENTE', 'ofício: o envio pela RPC segue funcionando');

    -- ── 11. ninguém de fora executa ─────────────────────────────────────────
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                                        WHERE n.nspname = 'public' AND (p.proname LIKE 'fn_alcada%' OR p.proname IN ('fn_org_e_condominio', 'fn_titulo_nasce_na_alcada', 'fn_titulo_aprovacao_memoriza'))
                                          AND has_function_privilege('anon', p.oid, 'EXECUTE')),
        'anon não executa nenhuma fn_alcada_*, fn_org_e_condominio nem os gatilhos do título');
    PERFORM pg_temp.confere(NOT has_function_privilege('authenticated', 'public.fn_org_e_condominio(uuid)'::regprocedure, 'EXECUTE')
                            AND has_function_privilege('authenticated', 'public.fn_alcada_org_condominio(uuid)'::regprocedure, 'EXECUTE'),
        'fn_org_e_condominio segue só do servidor; fn_alcada_org_condominio é de authenticated (a trava roda como quem escreve)');

    PERFORM pg_temp.confere(NOT has_table_privilege('authenticated', 'public.titulo_aprovacao_retrato', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
                            AND NOT has_table_privilege('anon', 'public.titulo_aprovacao_retrato', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
                            AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.titulo_aprovacao_retrato'::regclass)
                            AND NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.titulo_aprovacao_retrato'::regclass),
        'retrato: RLS ligada sem policy; authenticated e anon não leem nem gravam (nem TRUNCATE)');
    PERFORM pg_temp.confere(NOT has_function_privilege('authenticated', 'public.fn_alcada_retrato_acompanha()'::regprocedure, 'EXECUTE')
                            AND has_function_privilege('authenticated', 'public.fn_alcada_retrato(uuid)'::regprocedure, 'EXECUTE'),
        'fn_alcada_retrato_acompanha só do servidor; fn_alcada_retrato de authenticated (a trava lê por ela)');
    PERFORM pg_temp.da(pg_temp.au(fora, format('SELECT count(*)::text FROM public.fn_alcada_retrato(%L)', t_alto)), 'ok:0',
        'fn_alcada_retrato não mostra retrato de título de outra organização');
    PERFORM pg_temp.da(pg_temp.au(a, 'SELECT count(*)::text FROM public.titulo_aprovacao_retrato'), '42501:%',
        'authenticated não lê a tabela do retrato pela API');

    PERFORM pg_temp.confere((SELECT convalidated FROM pg_constraint
                              WHERE conrelid = 'public.internal_transactions'::regclass AND conname = 'internal_transactions_status_check'),
        'CHECK de status validado (só PENDING, CONCILIATED, CANCELLED)');

    -- invariante (backfill + gatilho): todo título com aprovação tem retrato
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM public.internal_transactions it
                                         WHERE (it.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) > 0)
                                           AND NOT EXISTS (SELECT 1 FROM public.titulo_aprovacao_retrato r WHERE r.transaction_id = it.id)),
        'todo título com aprovação tem retrato (backfill + gatilho)');

    RAISE NOTICE 'TUDO OK';
END $$;

SELECT 'TUDO OK' AS resultado;
ROLLBACK;
