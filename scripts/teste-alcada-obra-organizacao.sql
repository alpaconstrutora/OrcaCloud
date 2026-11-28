-- scripts/teste-alcada-obra-organizacao.sql
-- Prova dos três casos menores da Etapa 2 da alçada no servidor (F14, retoques de 28/11):
-- pedido, obra e empresa na mesma organização.
-- Migration: supabase/migrations/aplicar_20271128995000_alcada_obra_pedido_organizacao.sql
-- Depende de (já no ar): aplicar_20271128980000_alcada_guarda_tabelas.sql (fn_alcada_guarda nas
--   demais tabelas, trg_alcada_guarda_obra, fn_alcada_obra_tem_aprovacao) e
--   aplicar_20271118915000_alcada_rpcs.sql (RPCs fn_alcada_*).
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md ("Etapa 2 — os três casos menores").
--
-- O que se prova (o nome do caso vai no FALHOU):
--   • Caso 1 — fornecedor logado não zera a organização do pedido de obra em RASCUNHO: f (sem
--     vínculo com a org A) grava organization_id = NULL → 42501 "o pedido fica na organização da
--     obra"; levar para a org dele (Y) também. Controles: com a org zerada pelo servidor, f e o
--     membro a gravam a org da obra → passa (a conferência lê a obra pelo servidor);
--   • Caso 2 — obra com empresa fica na organização da empresa (pela API): a (membro de A e B) muda
--     só organization_id para B → 42501 "a obra fica na organização da empresa dela"; trocar a
--     empresa para uma da org B (a obra vai junto pela projects_sync_org) passa, e voltar também;
--     empresa e organização juntas e coerentes passam; empresa que a não enxerga (org vira NULL
--     pela sync) → recusado; o servidor (postgres) muda só a org → passa; obra SEM empresa muda
--     organization_id livre (sem pedido aprovado);
--   • Caso 3 — corrida aprovar × mover a obra. Um ensaio é UMA transação (e o banco não tem
--     dblink — conferido em 28/11), então a espera entre duas conexões não é provada aqui; prova-se
--     (a) o efeito lógico: item (pedido ou solicitação) com organization_id ≠ org da obra (montado
--     pelo servidor) não é aprovado por quem pode aprovar na org do item — fn_alcada_aprovar no
--     APROVADO final e no passo de nível 1 de 2, fn_alcada_enviar('liberar') abaixo do piso, e a
--     solicitação (que nenhum escritor grava fora da org da obra — fn_purchase_requests_guard —:
--     a divergência nasce de mover a obra, como na corrida) — 42501 "o item não está na
--     organização da obra"; rejeitar segue livre; na org da obra, aprovar e liberar seguem;
--     (b) as travas, lidas pelo xmax da linha: depois do aprovar, a obra tem FOR SHARE ('sh') de
--     uma transação EM CURSO (a nossa), e mover a obra deixa travados o pedido e a solicitação
--     dela; e a definição — fn_alcada_obra_tem_aprovacao plpgsql VOLATILE com FOR SHARE,
--     fn_alcada_obra_na_org VOLATILE DEFINER com FOR SHARE;
--   • revisão adversarial de 28/11 (itens 4–6 da migration): R1 o CRIADOR da obra (user_id = a,
--     policy "Users can update their own projects"), que não é membro de Y, não leva a obra para Y
--     ("a obra só vai para uma organização da qual você é membro"); com a obra posta em Y pelo
--     servidor e pedido aprovado lá por f (membro só de Y), não a traz de volta para A ("obra com
--     pedido…": a trava responde dentro do gatilho). R2 obra sem organização: fn_alcada_obra_na_org
--     = false (servidor, auth.uid nulo) e a aprovação do pedido dela é recusada. R3 authenticated
--     chamando direto fn_alcada_obra_na_org, fn_alcada_empresa_na_org e fn_alcada_empresa_tem_obra
--     → 42501 "uso interno"; fn_alcada_obra_tem_aprovacao direto sobre obra alheia → false (membro
--     → true). R4 administrador de A e B não muda companies.org_id de empresa com obras; sem obras
--     muda; postgres passa. L1–L8 regressão dos caminhos legítimos: salvar a obra com empresa_id,
--     criar pedido (sem e com empresa), enviar/aprovar/rejeitar, solicitação pela API, salvar a
--     obra com pedido aprovado, service_role liberando;
--   • conferências: anon não executa fn_alcada_obra_na_org, fn_alcada_empresa_na_org,
--     fn_alcada_empresa_tem_obra nem fn_alcada_guarda_empresa (authenticated executa as duas
--     primeiras); trg_alcada_guarda_empresa em companies; md5 de fn_alcada_guarda = 1a0020d4….
--
-- Personagens: a — membro comum (não superadmin) da org A (926cf626), com o e-mail de
-- organization_members IGUAL ao de auth.users (a RLS do pedido compara e-mail exato); vira membro
-- da org B nesta transação. f — o fornecedor: usuário de auth.users sem vínculo com organização
-- nenhuma (não superadmin, não dono de obra). A policy po_update_org_or_supplier deixa o
-- fornecedor gravar o pedido quando suppliers.email = e-mail do JWT — mas a subconsulta em
-- suppliers passa pela RLS de suppliers (membro da org do cadastro). Por isso f vira membro de uma
-- org Y sem pedido nenhum (nesta transação) e o cadastro de fornecedor é criado em Y com o e-mail
-- dele; o pedido da obra da org A recebe esse supplier_id. f não enxerga o pedido pelo SELECT
-- (po_select_org é pela obra) nem a obra: o UPDATE dele vai SEM WHERE (com WHERE as policies de
-- SELECT entrariam e ele não acharia a linha) — só a policy de UPDATE vale, e o único pedido que
-- ela alcança é o do teste (conferido na fixture).
-- Faixas trocadas NESTA transação, sem aprovador cadastrado (qualquer membro aprova): org A e
-- org B, 500+ = 1 nível. Obras: quatro da org A, sem pedido/solicitação com aprovação e sem
-- linkedProjectId — 3 com empresa da org A, 1 sem empresa; pedidos, solicitações, cadastro de
-- fornecedor e vínculos criados aqui, como o servidor (postgres).
--
-- RED: sem a migration, falha no primeiro caso — "1 fornecedor zera a organização do pedido de
-- obra em RASCUNHO" (veio ok:1). Com a 1ª versão da migration (sem os itens 4–6: só os três
-- casos), falha em "R1 o criador da obra (não membro de Y) leva a obra para Y pela API" (veio
-- ok:1); com os FALHOU só registrados, falham também R1 (volta), R2, R3 e R4.
--
-- BEGIN … ROLLBACK: não grava nada (sequências avançam, como em todo INSERT desfeito). Falha =
-- RAISE EXCEPTION 'FALHOU: …'; sucesso = a linha final 'TUDO OK'.
--
-- Ensaio (migration ainda não aplicada; o montador tira o BEGIN;/COMMIT; dela):
--   bash scripts/montar-ensaio.sh -o "$TEMP/e.sql" scripts/teste-alcada-obra-organizacao.sql \
--        supabase/migrations/aplicar_20271128995000_alcada_obra_pedido_organizacao.sql
--   npx supabase db query --linked -o table -f "$TEMP/e.sql"
-- Depois de aplicada:
--   npx supabase db query --linked -o table -f scripts/teste-alcada-obra-organizacao.sql

BEGIN;
-- MIGRATION

-- Fixtures da transação (chave → valor), lidas pelos helpers que montam os INSERT.
CREATE TEMP TABLE fx (k TEXT PRIMARY KEY, v TEXT);

CREATE FUNCTION pg_temp.fx(p_k TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT v FROM pg_temp.fx WHERE k = p_k
$$;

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

-- Como o servidor (postgres, sem JWT), capturando o erro.
CREATE FUNCTION pg_temp.pg(p_sql TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(NULL, 'postgres', p_sql)
$$;

-- A marca do servidor não pode sobrar ligada depois de uma função (vazaria para o resto da transação).
CREATE FUNCTION pg_temp.marca_desligada() RETURNS BOOLEAN LANGUAGE sql AS $$
    SELECT COALESCE(current_setting('orcacloud.alcada_servidor', true), '') <> 'on'
$$;

CREATE FUNCTION pg_temp.ent(p_tab TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE p_tab WHEN 'purchase_orders' THEN 'purchase_order' WHEN 'purchase_requests' THEN 'purchase_request' END
$$;

-- '<status>/<níveis>/<passos>' do item.
CREATE FUNCTION pg_temp.st(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v TEXT;
BEGIN
    EXECUTE format('SELECT COALESCE(approval_status, ''<null>'') || ''/'' || COALESCE(approval_required_levels::text, ''<null>'') || ''/'' '
                   '|| jsonb_array_length(COALESCE(approval_chain, ''[]''::jsonb)) FROM public.%I WHERE id = $1', p_tab)
       INTO v USING p_id;
    RETURN COALESCE(v, '<sem linha>');
END $$;

CREATE FUNCTION pg_temp.org(p_tab TEXT, p_id UUID) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    EXECUTE format('SELECT organization_id FROM public.%I WHERE id = $1', p_tab) INTO v USING p_id;
    RETURN v;
END $$;

-- UPDATE pela API, devolvendo quantas linhas mudou.
CREATE FUNCTION pg_temp.upd(p_tab TEXT, p_set TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('WITH u AS (UPDATE public.%I SET %s WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', p_tab, p_set, p_id)
$$;

-- UPDATE do fornecedor: SEM WHERE (com WHERE entrariam as policies de SELECT, e ele não enxerga o
-- pedido); só a policy de UPDATE (po_update_org_or_supplier) escolhe as linhas.
CREATE FUNCTION pg_temp.upd_fornecedor(p_set TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('WITH u AS (UPDATE public.purchase_orders SET %s RETURNING 1) SELECT count(*)::text FROM u', p_set)
$$;

-- Itens de pedido com um só item.
CREATE FUNCTION pg_temp.itens(p_total NUMERIC) RETURNS JSONB LANGUAGE sql AS $$
    SELECT jsonb_build_array(jsonb_build_object('description', 'TESTE ALCADA item', 'quantity', 1, 'unitPrice', p_total, 'total', p_total))
$$;

-- Item de teste RASCUNHO na obra fx('proj'), criado como o servidor (o pedido herda a org pela obra/empresa).
CREATE FUNCTION pg_temp.novo(p_tab TEXT, p_valor NUMERIC) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v UUID;
BEGIN
    IF p_tab = 'purchase_orders' THEN
        INSERT INTO public.purchase_orders (project_id, number, status, items, approval_status, approval_chain, approval_required_levels)
        VALUES (pg_temp.fx('proj')::uuid, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8), 'Rascunho', pg_temp.itens(p_valor),
                'RASCUNHO', '[]'::jsonb, 1)
        RETURNING id INTO v;
    ELSE
        INSERT INTO public.purchase_requests (organization_id, project_id, title, estimated_total, approval_status, approval_chain, approval_required_levels)
        VALUES (pg_temp.fx('org_a')::uuid, pg_temp.fx('proj')::uuid, 'TESTE ALCADA solicitação', p_valor, 'RASCUNHO', '[]'::jsonb, 1)
        RETURNING id INTO v;
    END IF;
    RETURN v;
END $$;

CREATE FUNCTION pg_temp.envia(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('SELECT public.fn_alcada_enviar(%L, %L) ->> ''approval_status''', pg_temp.ent(p_tab), p_id)
$$;
CREATE FUNCTION pg_temp.libera(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('SELECT public.fn_alcada_enviar(%L, %L, ''liberar'') ->> ''approval_status''', pg_temp.ent(p_tab), p_id)
$$;
CREATE FUNCTION pg_temp.aprova(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('SELECT public.fn_alcada_aprovar(%L, %L) ->> ''approval_status''', pg_temp.ent(p_tab), p_id)
$$;
CREATE FUNCTION pg_temp.rejeita(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('SELECT public.fn_alcada_rejeitar(%L, %L, ''teste'') ->> ''approval_status''', pg_temp.ent(p_tab), p_id)
$$;

-- Travas de ESTA transação na linha (sem dblink, é o jeito de ver o FOR SHARE dentro de uma
-- transação só). xmax = xid de transação em curso (a nossa ou uma subtransação dela, como as de
-- pg_temp.como) → um só travador, modo desconhecido: '?'. xmax = MultiXact (vários travadores —
-- ex.: o FOR KEY SHARE da FK de cada pedido inserido nesta transação e o FOR SHARE da alçada) →
-- os modos (keysh, sh, …) dos membros em curso. Linha só LIDA: vazio. O xid em curso é
-- reconhecido primeiro: um MultiXact lido como xid cai em transação antiga, já terminada.
CREATE FUNCTION pg_temp.travas(p_tab TEXT, p_id UUID) RETURNS TEXT[] LANGUAGE plpgsql AS $$
DECLARE v TEXT; s TEXT; ep BIGINT := (pg_current_xact_id()::text::bigint >> 32) << 32; r TEXT[];
BEGIN
    EXECUTE format('SELECT xmax::text FROM public.%I WHERE id = $1', p_tab) INTO v USING p_id;
    IF v IS NULL OR v = '0' THEN RETURN '{}'; END IF;
    BEGIN
        s := pg_xact_status((ep | v::bigint)::text::xid8);
    EXCEPTION WHEN OTHERS THEN
        s := NULL;
    END;
    IF s = 'in progress' THEN RETURN ARRAY['?']; END IF;
    BEGIN
        SELECT COALESCE(array_agg(m.mode ORDER BY m.mode), '{}') INTO r
          FROM pg_get_multixact_members(v::xid) m
         WHERE pg_xact_status((ep | m.xid::text::bigint)::text::xid8) = 'in progress';
    EXCEPTION WHEN OTHERS THEN
        r := '{}';
    END;
    RETURN r;
END $$;

-- Obra da org A para um caso: sem pedido/solicitação com aprovação, sem linkedProjectId, fora das já usadas.
CREATE FUNCTION pg_temp.obra(p_com_empresa BOOLEAN, p_fora UUID[]) RETURNS UUID LANGUAGE sql AS $$
    SELECT pj.id FROM public.projects pj
     WHERE pj.organization_id = pg_temp.fx('org_a')::uuid
       AND pj.id <> ALL (p_fora)
       AND CASE WHEN p_com_empresa
                THEN EXISTS (SELECT 1 FROM public.companies co WHERE co.id = pj.empresa_id AND co.org_id = pj.organization_id)
                ELSE pj.empresa_id IS NULL END
       AND COALESCE(pj.settings ->> 'classification', 'OBRA') = 'OBRA' AND pj.name <> 'Gestão Comercial'
       AND COALESCE(pj.settings ->> 'linkedProjectId', '') = ''
       AND NOT EXISTS (SELECT 1 FROM public.purchase_orders po WHERE po.project_id = pj.id
                        AND (po.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(po.approval_chain, '[]'::jsonb)) > 0))
       AND NOT EXISTS (SELECT 1 FROM public.purchase_requests pr WHERE pr.project_id = pj.id
                        AND (pr.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(pr.approval_chain, '[]'::jsonb)) > 0))
     ORDER BY pj.id LIMIT 1
$$;

DO $$
DECLARE
    org_a CONSTANT UUID := '926cf626-ba49-4ee4-9f35-472822fb90e6';
    org_b UUID; org_y UUID; org_x UUID;
    a UUID; email_a TEXT; f UUID; email_f TEXT; sup_f UUID;
    proj_f UUID; proj_e UUID; proj_s UUID; proj_c UUID;
    emp_a UUID; emp_b UUID; emp_x UUID;
    o UUID; o2 UUID; p UUID; p_s UUID; p1 UUID; pn UUID; emp_sem UUID; v TEXT;
    nega_pedido CONSTANT TEXT := '42501:ALCADA_NAO_PERMITE: o pedido fica na organização da obra%';
    nega_obra   CONSTANT TEXT := '42501:ALCADA_NAO_PERMITE: a obra fica na organização da empresa dela%';
    nega_item   CONSTANT TEXT := '42501:ALCADA_NAO_PERMITE: o item não está na organização da obra%';
BEGIN
    -- ── fixtures ─────────────────────────────────────────────────────────────
    SELECT au.id, au.email INTO a, email_a FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.organization_id = org_a AND nullif(btrim(au.email), '') IS NOT NULL
       AND om.email = au.email
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email))
     ORDER BY (om.role = 'member') DESC, au.id LIMIT 1;
    PERFORM pg_temp.confere(a IS NOT NULL, 'fixture: membro comum da org A (a)');

    SELECT o2.id INTO org_b FROM public.organizations o2
     WHERE o2.id <> org_a AND NOT public.fn_org_e_condominio(o2.id)
       AND COALESCE(o2.settings ->> 'tipo', '') <> 'CONDOMINIO'
     ORDER BY o2.id LIMIT 1;
    PERFORM pg_temp.confere(org_b IS NOT NULL, 'fixture: segunda organização (B)');
    INSERT INTO public.organization_members (organization_id, user_id, email, role)
    VALUES (org_b, a, email_a, 'member') ON CONFLICT DO NOTHING;
    UPDATE public.organization_members SET user_id = a WHERE organization_id = org_b AND lower(email) = lower(email_a);

    INSERT INTO pg_temp.fx VALUES ('org_a', org_a);
    proj_f := pg_temp.obra(true, ARRAY[]::uuid[]);
    proj_e := pg_temp.obra(true, ARRAY[proj_f]);
    proj_c := pg_temp.obra(true, ARRAY[proj_f, proj_e]);
    proj_s := pg_temp.obra(false, ARRAY[proj_f, proj_e, proj_c]);
    PERFORM pg_temp.confere(proj_f IS NOT NULL AND proj_e IS NOT NULL AND proj_c IS NOT NULL AND proj_s IS NOT NULL,
        'fixture: três obras da org A com empresa da org A e uma sem empresa, sem aprovação');
    SELECT pj.empresa_id INTO emp_a FROM public.projects pj WHERE pj.id = proj_e;
    SELECT co.id INTO emp_b FROM public.companies co WHERE co.org_id = org_b ORDER BY co.id LIMIT 1;
    SELECT co.id, co.org_id INTO emp_x, org_x FROM public.companies co
     WHERE co.org_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.organization_members om
                        WHERE om.organization_id = co.org_id AND (om.user_id = a OR lower(om.email) = lower(email_a)))
     ORDER BY co.id LIMIT 1;
    PERFORM pg_temp.confere(emp_b IS NOT NULL AND emp_x IS NOT NULL, 'fixture: empresa da org B e empresa de org de que a não é membro');
    INSERT INTO pg_temp.fx VALUES ('proj', proj_f);

    -- faixas: org A e org B, 500+ = 1 nível, sem aprovador cadastrado
    DELETE FROM public.financial_approval_config WHERE organization_id IN (org_a, org_b);
    DELETE FROM public.approval_approvers WHERE organization_id IN (org_a, org_b);
    INSERT INTO public.financial_approval_config (organization_id, faixa_min, faixa_max, required_levels, level1_label, is_active)
    VALUES (org_a, 500, NULL, 1, 'Gestor', true), (org_b, 500, NULL, 1, 'Gestor', true);

    -- o fornecedor f: sem organização; vira membro de Y (org sem pedido) e é o fornecedor cadastrado em Y
    SELECT au.id, au.email INTO f, email_f FROM auth.users au
     WHERE nullif(btrim(au.email), '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.organization_members om WHERE om.user_id = au.id OR lower(om.email) = lower(au.email))
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email))
       AND NOT EXISTS (SELECT 1 FROM public.projects pj WHERE pj.user_id = au.id)
       AND NOT EXISTS (SELECT 1 FROM public.suppliers su WHERE lower(su.email) = lower(au.email))   -- suppliers.email é único
     ORDER BY au.id LIMIT 1;
    SELECT o3.id INTO org_y FROM public.organizations o3
     WHERE o3.id NOT IN (org_a, org_b) AND NOT public.fn_org_e_condominio(o3.id)
       AND NOT EXISTS (SELECT 1 FROM public.organization_members om                    -- a não é membro de Y (R1)
                        WHERE om.organization_id = o3.id AND (om.user_id = a OR lower(om.email) = lower(email_a)))
       AND COALESCE(o3.settings ->> 'tipo', '') <> 'CONDOMINIO'
       AND NOT EXISTS (SELECT 1 FROM public.purchase_orders po JOIN public.projects pj ON pj.id = po.project_id WHERE pj.organization_id = o3.id)
     ORDER BY o3.id LIMIT 1;
    PERFORM pg_temp.confere(f IS NOT NULL AND org_y IS NOT NULL, 'fixture: usuário sem organização (f) e org Y sem pedido');
    INSERT INTO public.organization_members (organization_id, user_id, email, role) VALUES (org_y, f, email_f, 'member');
    INSERT INTO public.suppliers (name, organization_id, email) VALUES ('TESTE ALCADA fornecedor', org_y, email_f) RETURNING id INTO sup_f;
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM public.purchase_orders po JOIN public.suppliers su ON su.id = po.supplier_id
                                         WHERE lower(su.email) = lower(email_f)),
        'fixture: nenhum pedido com fornecedor do e-mail de f antes do do teste');

    -- ── Caso 1. fornecedor logado não zera a organização do pedido ──────────────
    o := pg_temp.novo('purchase_orders', 1000);
    UPDATE public.purchase_orders SET supplier_id = sup_f WHERE id = o;
    PERFORM pg_temp.confere(pg_temp.org('purchase_orders', o) = org_a AND pg_temp.st('purchase_orders', o) = 'RASCUNHO/1/0',
        'fixture: pedido da obra em RASCUNHO na org A');
    PERFORM pg_temp.da(pg_temp.au(f, format('SELECT count(*)::text FROM public.purchase_orders WHERE id = %L', o)), 'ok:0',
        'fixture: f não enxerga o pedido pelo SELECT');
    PERFORM pg_temp.da(pg_temp.au(f, format('SELECT count(*)::text FROM public.projects WHERE id = %L', proj_f)), 'ok:0',
        'fixture: f não enxerga a obra');
    PERFORM pg_temp.da(pg_temp.au(f, format('SELECT count(*)::text FROM public.suppliers WHERE id = %L', sup_f)), 'ok:1',
        'fixture: f enxerga o cadastro de fornecedor dele (a policy do pedido depende disso)');

    PERFORM pg_temp.da(pg_temp.au(f, pg_temp.upd_fornecedor('organization_id = NULL')), nega_pedido,
        '1 fornecedor zera a organização do pedido de obra em RASCUNHO');
    PERFORM pg_temp.confere(pg_temp.org('purchase_orders', o) = org_a, '1 o pedido segue na organização da obra (A)');
    PERFORM pg_temp.da(pg_temp.au(f, pg_temp.upd_fornecedor(format('organization_id = %L', org_y))), nega_pedido,
        '1 fornecedor leva o pedido para a organização dele (Y)');
    -- controles: com a org zerada pelo servidor, gravar a org da obra passa — também pelo fornecedor,
    -- que não enxerga a obra (a conferência agora lê a obra pelo servidor)
    UPDATE public.purchase_orders SET organization_id = NULL WHERE id = o;
    PERFORM pg_temp.da(pg_temp.au(f, pg_temp.upd_fornecedor(format('organization_id = %L', org_a))), 'ok:1',
        '1 controle: fornecedor grava a organização da obra (passa)');
    PERFORM pg_temp.confere(pg_temp.org('purchase_orders', o) = org_a, '1 controle: pedido voltou à org A pelo fornecedor');
    UPDATE public.purchase_orders SET organization_id = NULL WHERE id = o;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_orders', format('organization_id = %L', org_a), o)), 'ok:1',
        '1 controle: membro grava a organização da obra (passa)');
    PERFORM pg_temp.confere(pg_temp.org('purchase_orders', o) = org_a, '1 controle: pedido voltou à org A pelo membro');

    -- ── Caso 2. obra com empresa fica na organização da empresa (pela API) ──────
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('organization_id = %L', org_b), proj_e)), nega_obra,
        '2 a muda só a organização da obra com empresa da org A para a org B');
    PERFORM pg_temp.confere((SELECT organization_id = org_a AND empresa_id = emp_a FROM public.projects WHERE id = proj_e),
        '2 a obra segue na org A com a empresa dela');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('empresa_id = %L', emp_b), proj_e)), 'ok:1',
        '2 a troca a empresa da obra para uma da org B (sem pedido aprovado; a obra vai junto pela sync)');
    PERFORM pg_temp.confere((SELECT organization_id = org_b AND empresa_id = emp_b FROM public.projects WHERE id = proj_e),
        '2 a obra foi para a org B junto com a empresa');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('empresa_id = %L', emp_a), proj_e)), 'ok:1',
        '2 a troca a empresa de volta para a da org A');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('empresa_id = %L, organization_id = %L', emp_b, org_b), proj_e)), 'ok:1',
        '2 a troca empresa e organização juntas e coerentes (B)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('empresa_id = %L, organization_id = %L', emp_a, org_a), proj_e)), 'ok:1',
        '2 a troca empresa e organização juntas e coerentes (de volta à A)');
    -- (org NULL: recusa pela regra da empresa ou, desde a revisão, antes, por "só vai para uma
    -- organização da qual você é membro" — as duas são a recusa certa)
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('empresa_id = %L', emp_x), proj_e)), '42501:ALCADA_NAO_PERMITE: a obra %',
        '2 a troca a empresa da obra para uma que ele não enxerga (a sync grava organização NULL)');
    PERFORM pg_temp.confere((SELECT organization_id = org_a AND empresa_id = emp_a FROM public.projects WHERE id = proj_e),
        '2 a obra segue na org A com a empresa dela (depois da empresa invisível)');
    PERFORM pg_temp.da(pg_temp.pg(pg_temp.upd('projects', format('organization_id = %L', org_b), proj_e)), 'ok:1',
        '2 o servidor (postgres) muda só a organização da obra com empresa');
    UPDATE public.projects SET organization_id = org_a WHERE id = proj_e;

    -- obra SEM empresa: muda livre (sem pedido aprovado), e mover trava o pedido e a solicitação dela
    UPDATE pg_temp.fx SET v = proj_s WHERE k = 'proj';
    o2 := pg_temp.novo('purchase_orders', 1000);
    p_s := pg_temp.novo('purchase_requests', 1000);
    UPDATE pg_temp.fx SET v = proj_f WHERE k = 'proj';
    PERFORM pg_temp.confere(cardinality(pg_temp.travas('purchase_orders', o2)) = 0 AND cardinality(pg_temp.travas('purchase_requests', p_s)) = 0,
        '2/3b antes de mover a obra, o pedido e a solicitação dela não estão travados');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('organization_id = %L', org_b), proj_s)), 'ok:1',
        '2 a muda a organização da obra SEM empresa (livre, sem pedido aprovado)');
    PERFORM pg_temp.confere((SELECT organization_id = org_b FROM public.projects WHERE id = proj_s), '2 a obra sem empresa foi para a org B');
    PERFORM pg_temp.confere(pg_temp.travas('purchase_orders', o2) && ARRAY['?', 'sh'],
        '3b mover a obra travou o pedido dela (FOR SHARE em fn_alcada_obra_tem_aprovacao)');
    PERFORM pg_temp.confere(pg_temp.travas('purchase_requests', p_s) && ARRAY['?', 'sh'],
        '3b mover a obra travou a solicitação dela (FOR SHARE em fn_alcada_obra_tem_aprovacao)');

    -- ── Caso 3. aprovar só com o item na organização da obra ─────────────────
    -- (a obra proj_c não é gravada neste caso: a trava dela só pode vir da aprovação)
    UPDATE pg_temp.fx SET v = proj_c WHERE k = 'proj';
    -- 3a. APROVADO final: pedido na org B, obra na org A
    o := pg_temp.novo('purchase_orders', 1000);
    UPDATE public.purchase_orders SET organization_id = org_b WHERE id = o;          -- só o servidor consegue
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', '3a a envia o pedido da org B (obra na A)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), nega_item,
        '3a a (pode aprovar na org B) aprova o pedido fora da organização da obra');
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o) = 'PENDENTE/1/0' AND pg_temp.marca_desligada(),
        '3a o pedido segue PENDENTE sem passo; a marca não sobra ligada (veio ' || pg_temp.st('purchase_orders', o) || ')');
    -- passo de nível 1 de 2
    o2 := pg_temp.novo('purchase_orders', 1000);
    UPDATE public.purchase_orders SET organization_id = org_b WHERE id = o2;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o2)), 'ok:PENDENTE', '3a a envia o pedido de 2 níveis da org B');
    UPDATE public.purchase_orders SET approval_required_levels = 2 WHERE id = o2;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o2)), nega_item,
        '3a a grava o passo do nível 1 de 2 no pedido fora da organização da obra');
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o2) = 'PENDENTE/2/0',
        '3a o pedido de 2 níveis segue sem passo (veio ' || pg_temp.st('purchase_orders', o2) || ')');
    -- liberar abaixo do piso
    o2 := pg_temp.novo('purchase_orders', 100);
    UPDATE public.purchase_orders SET organization_id = org_b WHERE id = o2;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.libera('purchase_orders', o2)), nega_item,
        '3a a libera (abaixo do piso) o pedido fora da organização da obra');
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o2) = 'RASCUNHO/1/0' AND pg_temp.marca_desligada(),
        '3a o pedido liberado segue RASCUNHO (veio ' || pg_temp.st('purchase_orders', o2) || ')');
    -- solicitação: nenhum escritor grava solicitação em org diferente da da obra
    -- (fn_purchase_requests_guard, 23514) — a divergência nasce de mover a obra, como na corrida:
    -- a do caso 2 ficou na org A e a obra sem empresa dela foi para a org B.
    PERFORM pg_temp.confere(pg_temp.org('purchase_requests', p_s) = org_a
                            AND (SELECT organization_id = org_b FROM public.projects WHERE id = proj_s),
        'fixture: solicitação na org A com a obra (sem empresa) já na org B');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_requests', p_s)), 'ok:PENDENTE', '3a a envia a solicitação da org A (obra na B)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_requests', p_s)), nega_item,
        '3a a aprova a solicitação fora da organização da obra');
    PERFORM pg_temp.confere(pg_temp.st('purchase_requests', p_s) = 'PENDENTE/1/0',
        '3a a solicitação segue PENDENTE sem passo (veio ' || pg_temp.st('purchase_requests', p_s) || ')');
    -- rejeitar continua livre
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.rejeita('purchase_orders', o)), 'ok:REJEITADO',
        '3a a rejeita o pedido fora da organização da obra (livre)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.rejeita('purchase_requests', p_s)), 'ok:REJEITADO',
        '3a a rejeita a solicitação fora da organização da obra (livre)');

    -- controles na organização da obra; aprovar trava a linha da obra
    o := pg_temp.novo('purchase_orders', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', '3a controle: a envia o pedido da org da obra');
    -- (a obra já tem o FOR KEY SHARE da FK dos pedidos inseridos aqui; FOR SHARE ainda não)
    PERFORM pg_temp.confere(NOT 'sh' = ANY (pg_temp.travas('projects', proj_c)),
        '3b antes de aprovar, a obra não tem FOR SHARE desta transação (veio ' || pg_temp.travas('projects', proj_c)::text || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', '3a controle: a aprova o pedido na org da obra');
    PERFORM pg_temp.confere('sh' = ANY (pg_temp.travas('projects', proj_c)),
        '3b aprovar o pedido travou a linha da obra (FOR SHARE em fn_alcada_obra_na_org) (veio ' || pg_temp.travas('projects', proj_c)::text || ')');
    o := pg_temp.novo('purchase_orders', 100);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.libera('purchase_orders', o)), 'ok:APROVADO', '3a controle: a libera (abaixo do piso) o pedido na org da obra');
    p := pg_temp.novo('purchase_requests', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_requests', p)), 'ok:PENDENTE', '3a controle: a envia a solicitação da org da obra');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_requests', p)), 'ok:APROVADO', '3a controle: a aprova a solicitação na org da obra');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), '3a a marca do servidor não sobra ligada');

    -- ── Revisão adversarial de 28/11 (itens 4–6 da migration) ─────────────────
    -- R1. a é o CRIADOR da obra (projects.user_id = a: a policy antiga "Users can update their own
    -- projects" deixa ele gravar a linha mesmo fora da org dela) e NÃO é membro de Y; f é membro só
    -- de Y (o mesmo f do caso 1, reaproveitado: Y não tem outro pedido).
    INSERT INTO public.projects (name, user_id, organization_id, settings)
    VALUES ('TESTE ALCADA obra do criador', a, org_a, '{"classification": "OBRA"}'::jsonb) RETURNING id INTO p1;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('organization_id = %L', org_y), p1)),
        '42501:ALCADA_NAO_PERMITE: a obra só vai para uma organização da qual você é membro%',
        'R1 o criador da obra (não membro de Y) leva a obra para Y pela API');
    PERFORM pg_temp.confere((SELECT organization_id = org_a FROM public.projects WHERE id = p1), 'R1 a obra segue na org A');
    UPDATE public.projects SET organization_id = org_y WHERE id = p1;                    -- o servidor põe a obra em Y
    v := pg_temp.au(f, format('INSERT INTO public.purchase_orders (project_id, number, status, items) VALUES (%L, %L, ''Rascunho'', %L::jsonb) RETURNING id::text',
                              p1, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8), pg_temp.itens(1000)));
    PERFORM pg_temp.da(v, 'ok:%', 'R1 f (membro de Y) cria pedido na obra em Y');
    o := substr(v, 4)::uuid;
    PERFORM pg_temp.da(pg_temp.au(f, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', 'R1 f envia o pedido em Y');
    PERFORM pg_temp.da(pg_temp.au(f, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'R1 f aprova o pedido em Y');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', format('organization_id = %L', org_a), p1)),
        '42501:ALCADA_NAO_PERMITE: obra com pedido%',
        'R1 o criador traz de volta para A a obra com pedido aprovado em Y (a trava responde dentro do gatilho)');
    PERFORM pg_temp.confere((SELECT organization_id = org_y FROM public.projects WHERE id = p1)
                            AND pg_temp.st('purchase_orders', o) = 'APROVADO/1/1', 'R1 obra e pedido seguem em Y');

    -- R3. auxiliares DEFINER chamados direto por usuário: uso interno; a trava sobre obra alheia: false
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_obra_na_org(%L, %L)::text', p1, org_y)),
        '42501:fn_alcada_obra_na_org é de uso interno%', 'R3 a chama fn_alcada_obra_na_org direto (obra alheia)');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_empresa_na_org(%L, %L)::text', emp_a, org_a)),
        '42501:fn_alcada_empresa_na_org é de uso interno%', 'R3 a chama fn_alcada_empresa_na_org direto');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_empresa_tem_obra(%L)::text', emp_a)),
        '42501:fn_alcada_empresa_tem_obra é de uso interno%', 'R3 a chama fn_alcada_empresa_tem_obra direto');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_obra_tem_aprovacao(%L)::text', p1)), 'ok:false',
        'R3 a chama fn_alcada_obra_tem_aprovacao direto sobre obra alheia (com pedido aprovado): false');
    PERFORM pg_temp.da(pg_temp.au(f, format('SELECT public.fn_alcada_obra_tem_aprovacao(%L)::text', p1)), 'ok:true',
        'R3 controle: f (membro de Y) chama fn_alcada_obra_tem_aprovacao sobre a obra de Y: true');

    -- R2. obra sem organização: fn_alcada_obra_na_org = false (era NULL, e o IF NOT NULL passava)
    INSERT INTO public.projects (name, user_id, organization_id, settings)
    VALUES ('TESTE ALCADA obra sem org', a, NULL, '{"classification": "OBRA"}'::jsonb) RETURNING id INTO pn;
    PERFORM pg_temp.confere((SELECT public.fn_alcada_obra_na_org(pn, org_a)) IS NOT DISTINCT FROM false,
        'R2 fn_alcada_obra_na_org(obra sem org) como o servidor (auth.uid nulo) = false');
    INSERT INTO public.purchase_orders (project_id, organization_id, number, status, items, approval_status, approval_chain, approval_required_levels)
    VALUES (pn, org_a, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8), 'Rascunho', pg_temp.itens(1000), 'PENDENTE', '[]'::jsonb, 1)
    RETURNING id INTO o;
    PERFORM pg_temp.da(pg_temp.pg(pg_temp.upd('purchase_orders', 'approval_status = ''APROVADO''', o)), nega_item,
        'R2 pedido da org A em obra sem org: aprovado pelo servidor (conferência do pedido, dentro do gatilho)');

    -- L1–L8. Regressão dos caminhos legítimos (sonda 2 da revisão) — obra proj_e, na org A com emp_a
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', 'name = name, settings = settings, empresa_id = empresa_id', proj_e)), 'ok:1',
        'L1 a salva a obra com empresa pela tela (manda empresa_id)');
    v := pg_temp.au(a, format('INSERT INTO public.purchase_orders (project_id, number, status, items) VALUES (%L, %L, ''Rascunho'', %L::jsonb) RETURNING id::text',
                              proj_e, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8), pg_temp.itens(1000)));
    PERFORM pg_temp.da(v, 'ok:%', 'L2 a cria pedido pela tela (sem empresa nem org)');
    o := substr(v, 4)::uuid;
    PERFORM pg_temp.confere(pg_temp.org('purchase_orders', o) = org_a, 'L2 o pedido nasce na org da obra');
    v := pg_temp.au(a, format('INSERT INTO public.purchase_orders (project_id, empresa_id, number, status, items) VALUES (%L, %L, %L, ''Rascunho'', %L::jsonb) RETURNING id::text',
                              proj_e, emp_a, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8), pg_temp.itens(1000)));
    PERFORM pg_temp.da(v, 'ok:%', 'L2 a cria pedido com a empresa da obra');
    o2 := substr(v, 4)::uuid;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', 'L3 a envia o pedido');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'L3 a aprova o pedido');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o2)), 'ok:PENDENTE', 'L3 a envia o 2º pedido');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.rejeita('purchase_orders', o2)), 'ok:REJEITADO', 'L3 a rejeita o 2º pedido');
    v := pg_temp.au(a, format('INSERT INTO public.purchase_requests (organization_id, project_id, title, estimated_total) VALUES (%L, %L, ''TESTE ALCADA solicitação'', 1000) RETURNING id::text',
                              org_a, proj_e));
    PERFORM pg_temp.da(v, 'ok:%', 'L4 a cria solicitação pela API');
    p := substr(v, 4)::uuid;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_requests', p)), 'ok:PENDENTE', 'L4 a envia a solicitação');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_requests', p)), 'ok:APROVADO', 'L4 a aprova a solicitação');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('projects', 'name = name, empresa_id = empresa_id', proj_e)), 'ok:1',
        'L5 a salva a obra com pedido aprovado (empresa e organização iguais)');
    UPDATE pg_temp.fx SET v = proj_e WHERE k = 'proj';
    o := pg_temp.novo('purchase_orders', 100);
    PERFORM pg_temp.da(pg_temp.como(NULL, 'service_role', pg_temp.libera('purchase_orders', o)), 'ok:APROVADO',
        'L8 service_role (auth.uid nulo) libera o pedido abaixo do piso');
    PERFORM pg_temp.confere(pg_temp.marca_desligada(), 'L a marca do servidor não sobra ligada');

    -- R4. empresa com obras não muda de organização pela API (a vira administrador de A e B, o que a
    -- RLS companies_update_admin exige); sem obras muda livre; o servidor passa.
    UPDATE public.organization_members SET role = 'admin'
     WHERE lower(email) = lower(email_a) AND organization_id IN (org_a, org_b) AND role = 'member';
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('companies',
            format('org_id = %L, is_headquarters = false, code = %L', org_b, 'TST' || left(gen_random_uuid()::text, 5)), emp_a)),
        '42501:ALCADA_NAO_PERMITE: empresa com obras não muda de organização%', 'R4 a (admin de A e B) muda a org da empresa com obras');
    PERFORM pg_temp.confere((SELECT org_id = org_a FROM public.companies WHERE id = emp_a), 'R4 a empresa com obras segue na org A');
    INSERT INTO public.companies (org_id, razao_social, is_headquarters, code)
    VALUES (org_a, 'TESTE ALCADA empresa sem obra', false, 'TST' || left(gen_random_uuid()::text, 5)) RETURNING id INTO emp_sem;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('companies', format('org_id = %L', org_b), emp_sem)), 'ok:1',
        'R4 a (admin de A e B) muda a org da empresa sem obras (livre)');
    PERFORM pg_temp.da(pg_temp.pg(pg_temp.upd('companies',
            format('org_id = %L, is_headquarters = false, code = %L', org_b, 'TST' || left(gen_random_uuid()::text, 5)), emp_a)), 'ok:1',
        'R4 o servidor (postgres) muda a org da empresa com obras');

    -- 3b. a definição das travas
    PERFORM pg_temp.confere((SELECT l.lanname = 'plpgsql' AND p2.provolatile = 'v' AND p2.prosecdef AND p2.prosrc ILIKE '%FOR SHARE%'
                               FROM pg_proc p2 JOIN pg_language l ON l.oid = p2.prolang
                              WHERE p2.oid = 'public.fn_alcada_obra_tem_aprovacao(uuid)'::regprocedure)
                            AND NOT has_function_privilege('anon', 'public.fn_alcada_obra_tem_aprovacao(uuid)'::regprocedure, 'EXECUTE'),
        '3b fn_alcada_obra_tem_aprovacao: plpgsql VOLATILE DEFINER com FOR SHARE; anon não executa');
    PERFORM pg_temp.confere((SELECT p2.provolatile = 'v' AND p2.prosecdef AND p2.prosrc ILIKE '%FOR SHARE%'
                               FROM pg_proc p2 WHERE p2.oid = to_regprocedure('public.fn_alcada_obra_na_org(uuid,uuid)')),
        '3b fn_alcada_obra_na_org: VOLATILE DEFINER com FOR SHARE');

    -- ── conferências (to_regprocedure: sem a migration, a função não existe e o caso falha pelo nome) ──
    PERFORM pg_temp.confere(to_regprocedure('public.fn_alcada_obra_na_org(uuid,uuid)') IS NOT NULL
                            AND NOT has_function_privilege('anon', to_regprocedure('public.fn_alcada_obra_na_org(uuid,uuid)'), 'EXECUTE')
                            AND has_function_privilege('authenticated', to_regprocedure('public.fn_alcada_obra_na_org(uuid,uuid)'), 'EXECUTE'),
        'fn_alcada_obra_na_org: anon não executa, authenticated executa');
    PERFORM pg_temp.confere(to_regprocedure('public.fn_alcada_empresa_na_org(uuid,uuid)') IS NOT NULL
                            AND NOT has_function_privilege('anon', to_regprocedure('public.fn_alcada_empresa_na_org(uuid,uuid)'), 'EXECUTE')
                            AND has_function_privilege('authenticated', to_regprocedure('public.fn_alcada_empresa_na_org(uuid,uuid)'), 'EXECUTE')
                            AND (SELECT prosecdef FROM pg_proc WHERE oid = to_regprocedure('public.fn_alcada_empresa_na_org(uuid,uuid)')),
        'fn_alcada_empresa_na_org: DEFINER, anon não executa, authenticated executa');
    PERFORM pg_temp.confere(to_regprocedure('public.fn_alcada_empresa_tem_obra(uuid)') IS NOT NULL
                            AND NOT has_function_privilege('anon', to_regprocedure('public.fn_alcada_empresa_tem_obra(uuid)'), 'EXECUTE')
                            AND (SELECT prosecdef FROM pg_proc WHERE oid = to_regprocedure('public.fn_alcada_empresa_tem_obra(uuid)'))
                            AND to_regprocedure('public.fn_alcada_guarda_empresa()') IS NOT NULL
                            AND NOT has_function_privilege('anon', to_regprocedure('public.fn_alcada_guarda_empresa()'), 'EXECUTE')
                            AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'trg_alcada_guarda_empresa'
                                           AND tg.tgrelid = 'public.companies'::regclass),
        'fn_alcada_empresa_tem_obra DEFINER e fn_alcada_guarda_empresa sem anon; trg_alcada_guarda_empresa em companies');
    PERFORM pg_temp.confere((SELECT md5(pg_get_functiondef('public.fn_alcada_guarda()'::regprocedure))) = '1a0020d41585a3ede238cc0f0da68ceb',
        'fn_alcada_guarda é a desta migration (md5 1a0020d4…)');

    RAISE NOTICE 'TUDO OK';
END $$;

SELECT 'TUDO OK' AS resultado;
ROLLBACK;
