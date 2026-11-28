-- scripts/teste-alcada-guarda-tabelas.sql
-- Prova da Etapa 2 da alçada no servidor, parte 2 (F14): nas DEMAIS tabelas com aprovação
-- (contracts, purchase_orders, purchase_requests, process_instance_steps, blueprint_snapshots,
-- project_risks) a gravação direta pela API não aprova, e a aprovação vale para o que foi aprovado.
-- Migration: supabase/migrations/aplicar_20271128980000_alcada_guarda_tabelas.sql
-- Depende de (já no ar): aplicar_20271118915000_alcada_rpcs.sql (RPCs fn_alcada_*),
--   aplicar_20271128410000_docgen_aprovacao_trava.sql (fn_alcada_guarda nos ofícios) e
--   aplicar_20271128920000_alcada_guarda_financeiro.sql (Etapa 1, a trava nos títulos).
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md (Etapa 2).
--
-- O que se prova (o nome do caso vai no FALHOU):
--   • em CADA uma das 6 tabelas, pela API: PATCH para APROVADO (do RASCUNHO, do PENDENTE e do
--     REJEITADO), passo acrescentado na cadeia, INSERT já APROVADO, INSERT com passo e níveis
--     rebaixados no meio da aprovação — recusados com 42501 ALCADA_NAO_PERMITE;
--   • regressão em cada tabela: enviar → aprovar → voltar a RASCUNHO pela API → reenviar →
--     rejeitar, tudo pelas RPCs, e a marca orcacloud.alcada_servidor NÃO fica ligada depois de
--     cada uma;
--   • contrato e pedido ("Aumento reabre"): valor maior reabre (PENDENTE, cadeia zerada), pela API
--     e pelo servidor; baixar mantém; baixar e depois subir (ainda abaixo do aprovado) reabre na
--     subida; PENDENTE com 1 passo de 2 que sobe perde o passo; os níveis da faixa nova, nunca
--     menos que os de antes NA REABERTURA (o reenvio depois recalcula pela faixa do valor atual);
--     mudar de organização pela API é recusado, pelo servidor (postgres e
--     mover_contrato_organizacao) reabre. Pedido: o total é item a item quotedTotal ?? total, e o
--     pedido de obra não sai da organização da obra pela API (nem rascunho);
--   • etapa de processo: PENDENTE com passo que sobe reabre; APROVADA que sobe é recusada (pela
--     API e como postgres); baixar mantém; não troca de processo. Processo (process_instances)
--     com etapa aprovada ou com passo não muda de organização pela API; sem etapa aprovada muda;
--     como postgres muda;
--   • risco ("Edição reabre"): estratégia, pontuação, contingência (também pelo servidor) e uma
--     avaliação nova (risk_evaluations → risk_evaluations_espelhar) reabrem, e também dono e
--     próxima revisão; só o status mantém;
--   • solicitação de compra: a trava de conteúdo antiga (fn_purchase_requests_guard, 23514) segue;
--     voltar a RASCUNHO e editar segue livre;
--   • planta: a imutabilidade do conteúdo (fn_blueprint_snapshot_so_aprovacao) segue;
--   • regressão dos títulos (PATCH APROVADO recusado) e a definição: md5 de fn_alcada_guarda =
--     o da migration, trg_alcada_guarda nas 8 tabelas, trg_alcada_guarda_processo no processo;
--   • revisão de 28/11 (seção 8; b passa a ser o único aprovador do nível 1): em contrato, pedido,
--     etapa e risco, sair da aprovação mantendo a cadeia (RASCUNHO, ou REJEITADO + reenvio com
--     p_reenvio) e subir o valor / editar — no mesmo PATCH ou em PATCH separados — tira a cadeia,
--     e a não aprova sozinho — também na solicitação (os 3 caminhos; e, aprovada com o status
--     igual, segue o check_violation); etapa em RASCUNHO com cadeia que troca de
--     processo perde a cadeia; processo movido (mover_contrato_organizacao e postgres): etapa
--     PENDENTE com 1 passo de 2 perde a cadeia, APROVADA fica; pela API, processo com etapa
--     REJEITADA com cadeia muda de organização e a cadeia zera;
--   • revisão adversarial de 28/11 (seção 9): A1 pedido — organization_id de org alheia, NULL, de
--     org B (a é membro) ou empresa_id de org alheia, pela API, recusados ("o pedido fica na
--     organização da obra"); INSERT com outra organização nasce na da obra; a não envia
--     (42501 "não é de uma organização sua") nem aprova (fn_alcada_pode_aprovar falso → P0001)
--     item de org de que não é membro ou sem organização. A2 total de item em texto ("900000.",
--     " 900000", "+900000", total texto) → 22023, pela API, no INSERT e pelo portal do fornecedor
--     (supplier_portal_update_item_quotes, anon com token); número segue reabrindo. A3 risco:
--     tipo, escopo, fase, aprovador, dono e próxima revisão reabrem; só status e encerrar com
--     motivo mantêm. A4 etapa abaixo do piso com aprovador por tipo: 'liberar' → PENDENTE; sem
--     aprovador por tipo segue liberando. M2 NaN → 22023 (também como postgres); ±Infinito → 22023
--     na etapa (amount numeric) e 22003 do tipo em contrato e solicitação (numeric(15,2)).
--     Regressões: título aprova pela RPC como membro (b); service_role (auth.uid nulo) envia;
--   • 2ª rodada adversarial (seção 10): N1 a (membro de A e B) leva a obra para B (livre: pedido
--     em RASCUNHO sem cadeia), o pedido junto, aprova lá, e a volta da obra para A pela API é
--     recusada (42501, trg_alcada_guarda_obra); como postgres passa. N5 etapa abaixo do piso com
--     aprovador por tipo só no nível 2: 'liberar' → PENDENTE. N6 título com amount NaN pela API → 22023;
--   • 3ª rodada adversarial (seção 11): O2 obra com pedido aprovado — ida (para B) e volta (para
--     A) pela empresa_id (projects_sync_org troca a organização) recusadas pela API; salvar a obra
--     com empresa e organização iguais segue. O4 obra com solicitação aprovada na B não volta para
--     A pela API (pela empresa_id); obra com solicitação em RASCUNHO muda livre (pela empresa_id:
--     com aplicar_20271128990000, obra com empresa não muda só a organization_id pela API — a N1
--     usa obra sem empresa pelo mesmo motivo); postgres passa. Conferência:
--     fn_alcada_obra_tem_aprovacao DEFINER sem anon; trg_alcada_guarda_obra sem lista de colunas.
-- Casos pulados: nenhum. A planta é criada com INSERT direto como postgres num ramo de estudo já
-- existente da org A (revisão = última + 1), sem fn_blueprint_publish_snapshot. Todos os INSERT
-- pela API são possíveis pela RLS (a recusa vem da trava, antes do WITH CHECK).
--
-- RED: sem a migration, falha no primeiro caso — "contracts: a grava APROVADO direto (PATCH)"
-- (veio ok:1). Com a versão anterior da migration (md5 84358ce3…, sem a revisão de 28/11), falha
-- em "contracts / RASCUNHO junto: de volta à fila sem os passos de antes" (veio PENDENTE/1/1; na
-- sonda, a aprovação seguinte de a terminava APROVADO/1/2 sem b). Com a 2ª versão (md5
-- c6edb09f…, solicitação fora do bloco com o status igual em qualquer status), falha em
-- "purchase_requests / RASCUNHO em 3 PATCH: fora da aprovação, o aumento/edição tira a cadeia"
-- (veio RASCUNHO/1/1; na sonda, terminava APROVADO/1/2 com 4.900, sem b). Com a 3ª versão (md5
-- 989f0dd0…, antes da revisão adversarial), falha em "purchase_orders: rascunho de obra da org A
-- não vai para a org B pela API (a é membro de B)" (veio ok:1). Com a 4ª versão (md5 87c1b911…),
-- falha em "N1 a traz de volta para a org A a obra com pedido aprovado na B" (veio ok:1). Com a 5ª
-- versão (gatilho da obra só em UPDATE OF organization_id, só pedidos), falha em "O2 ida: a leva a
-- obra com pedido aprovado para a org B pela empresa_id" (veio ok:1).
--
-- Personagens: a e b — membros comuns (não superadmin) da org A (926cf626), com o e-mail de
-- organization_members IGUAL ao de auth.users (a RLS do pedido compara e-mail exato); a vira
-- membro da org B nesta transação (e administrador nas duas, só para mover o contrato). Faixas da
-- org A trocadas NESTA transação (como na prova da Etapa 1): 500–5000 = 1 nível (ninguém
-- cadastrado = qualquer um aprova), 5000–50000 = 2 níveis, só b aprova, 50000+ = 2 níveis. Org B
-- sem faixa. Sem aprovador por tipo na org A (solicitação, etapa, planta, risco: qualquer um
-- aprova; os níveis vêm da faixa do valor) — até a seção 8, que põe b como único aprovador do
-- nível 1 da faixa 500–5000 e, por tipo, de solicitação, etapa e risco. Obra, empresa, estudo/ramo da planta e modelo de
-- processo: os que já existem na org A; contratos, pedidos, solicitações, processos, etapas,
-- plantas, riscos e o título criados aqui, como o servidor (postgres).
--
-- BEGIN … ROLLBACK: não grava nada (sequências avançam, como em todo INSERT desfeito). Falha =
-- RAISE EXCEPTION 'FALHOU: …'; sucesso = a linha final 'TUDO OK'.
--
-- Ensaio (migration ainda não aplicada; o montador tira o BEGIN;/COMMIT; dela):
--   bash scripts/montar-ensaio.sh -o "$TEMP/e.sql" scripts/teste-alcada-guarda-tabelas.sql \
--        supabase/migrations/aplicar_20271128980000_alcada_guarda_tabelas.sql
--   npx supabase db query --linked -o table -f "$TEMP/e.sql"
-- Depois de aplicada:
--   npx supabase db query --linked -o table -f scripts/teste-alcada-guarda-tabelas.sql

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

-- Tabela → tipo de item das RPCs fn_alcada_*.
CREATE FUNCTION pg_temp.ent(p_tab TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE p_tab
        WHEN 'contracts'              THEN 'contract'
        WHEN 'purchase_orders'        THEN 'purchase_order'
        WHEN 'purchase_requests'      THEN 'purchase_request'
        WHEN 'process_instance_steps' THEN 'process_step'
        WHEN 'blueprint_snapshots'    THEN 'blueprint_snapshot'
        WHEN 'project_risks'          THEN 'project_risk' END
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

-- Itens de pedido com um só item (referência e, se dado, cotado).
CREATE FUNCTION pg_temp.itens(p_total NUMERIC, p_cotado NUMERIC DEFAULT NULL) RETURNS JSONB LANGUAGE sql AS $$
    SELECT jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'description', 'TESTE ALCADA item', 'quantity', 1, 'unitPrice', p_total, 'total', p_total,
        'quotedUnitPrice', p_cotado, 'quotedTotal', p_cotado)))
$$;

-- SET que muda o valor da aprovação (contrato, pedido, etapa).
CREATE FUNCTION pg_temp.vset(p_tab TEXT, p_valor NUMERIC) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE p_tab
        WHEN 'contracts'              THEN format('current_value = %s', p_valor)
        WHEN 'purchase_orders'        THEN format('items = %L::jsonb', pg_temp.itens(p_valor))
        WHEN 'process_instance_steps' THEN format('amount = %s', p_valor) END
$$;

-- INSERT de um item de teste (valor só conta em contrato, pedido, solicitação e etapa).
CREATE FUNCTION pg_temp.ins_sql(p_tab TEXT, p_valor NUMERIC, p_status TEXT,
                                p_cadeia JSONB DEFAULT '[]'::jsonb, p_proc UUID DEFAULT NULL) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
    org  TEXT := pg_temp.fx('org_a');
    num  TEXT := 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8);
BEGIN
    CASE p_tab
    WHEN 'contracts' THEN
        RETURN format('INSERT INTO public.contracts (organization_id, number, title, start_date, original_value, current_value, approval_status, approval_chain, approval_required_levels) '
                      'VALUES (%L, %L, ''TESTE ALCADA contrato'', current_date, %s, %s, %L, %L::jsonb, 1) RETURNING id::text',
                      org, num, p_valor, p_valor, p_status, p_cadeia);
    WHEN 'purchase_orders' THEN
        RETURN format('INSERT INTO public.purchase_orders (project_id, number, status, items, approval_status, approval_chain, approval_required_levels) '
                      'VALUES (%L, %L, ''Rascunho'', %L::jsonb, %L, %L::jsonb, 1) RETURNING id::text',
                      pg_temp.fx('proj'), num, pg_temp.itens(p_valor), p_status, p_cadeia);
    WHEN 'purchase_requests' THEN
        RETURN format('INSERT INTO public.purchase_requests (organization_id, project_id, title, estimated_total, approval_status, approval_chain, approval_required_levels) '
                      'VALUES (%L, %L, ''TESTE ALCADA solicitação'', %s, %L, %L::jsonb, 1) RETURNING id::text',
                      org, pg_temp.fx('proj'), p_valor, p_status, p_cadeia);
    WHEN 'process_instance_steps' THEN
        RETURN format('INSERT INTO public.process_instance_steps (process_instance_id, name, step_type, amount, approval_status, approval_chain, approval_required_levels) '
                      'VALUES (%L, ''TESTE ALCADA etapa'', ''approval'', %s, %L, %L::jsonb, 1) RETURNING id::text',
                      COALESCE(p_proc::text, pg_temp.fx('proc')), p_valor, p_status, p_cadeia);
    WHEN 'blueprint_snapshots' THEN
        RETURN format('INSERT INTO public.blueprint_snapshots (study_id, branch_id, organization_id, revision, hash, kernel_version, payload, approval_status, approval_chain, approval_required_levels) '
                      'VALUES (%L, %L, %L, (SELECT COALESCE(max(s.revision), 0) + 1 FROM public.blueprint_snapshots s WHERE s.branch_id = %L), %L, ''teste-alcada'', ''{}''::jsonb, %L, %L::jsonb, 1) RETURNING id::text',
                      pg_temp.fx('study'), pg_temp.fx('branch'), org, pg_temp.fx('branch'),
                      encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), p_status, p_cadeia);
    WHEN 'project_risks' THEN
        RETURN format('INSERT INTO public.project_risks (organization_id, titulo, causa, evento, consequencia, escopo, owner_user_id, proxima_revisao, approval_status, approval_chain, approval_required_levels) '
                      'VALUES (%L, ''TESTE ALCADA risco'', ''causa de teste'', ''evento de teste'', ''consequência de teste'', ''corporativo'', %L, current_date + 30, %L, %L::jsonb, 1) RETURNING id::text',
                      org, pg_temp.fx('a'), p_status, p_cadeia);
    END CASE;
END $$;

-- Item de teste RASCUNHO, criado como o servidor.
CREATE FUNCTION pg_temp.novo(p_tab TEXT, p_valor NUMERIC, p_proc UUID DEFAULT NULL) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v TEXT;
BEGIN
    EXECUTE pg_temp.ins_sql(p_tab, p_valor, 'RASCUNHO', '[]'::jsonb, p_proc) INTO v;
    RETURN v::uuid;
END $$;

-- Processo de teste na org A (modelo de processo existente).
CREATE FUNCTION pg_temp.processo() RETURNS UUID LANGUAGE sql AS $$
    INSERT INTO public.process_instances (organization_id, process_template_id, template_version, title)
    VALUES (pg_temp.fx('org_a')::uuid, pg_temp.fx('tpl')::uuid, pg_temp.fx('tpl_ver')::integer, 'TESTE ALCADA processo')
    RETURNING id
$$;

CREATE FUNCTION pg_temp.envia(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('SELECT public.fn_alcada_enviar(%L, %L) ->> ''approval_status''', pg_temp.ent(p_tab), p_id)
$$;
CREATE FUNCTION pg_temp.aprova(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('SELECT public.fn_alcada_aprovar(%L, %L) ->> ''approval_status''', pg_temp.ent(p_tab), p_id)
$$;
CREATE FUNCTION pg_temp.rejeita(p_tab TEXT, p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
    SELECT format('SELECT public.fn_alcada_rejeitar(%L, %L, ''teste'') ->> ''approval_status''', pg_temp.ent(p_tab), p_id)
$$;

DO $$
DECLARE
    org_a CONSTANT UUID := '926cf626-ba49-4ee4-9f35-472822fb90e6';
    org_b UUID; a UUID; b UUID; email_a TEXT; email_b TEXT;
    proj UUID; tpl UUID; tpl_ver INT; study UUID; branch UUID;
    f_baixa UUID; f_alta UUID; f_topo UUID;
    tab TEXT; t UUID; t2 UUID; c UUID; o UUID; s UUID; r UUID; p UUID; tit UUID;
    proc_pend UUID; proc_aprov UUID; proc_sem UUID; proc_x UUID; s2 UUID; volta TEXT; edita TEXT;
    org_x UUID; emp_x UUID; sup UUID; tok TEXT; mudanca TEXT; ruim TEXT; proj_n1 UUID;
    proj_o UUID; proj_r UUID; emp_a UUID; emp_b UUID; emp_r UUID;
    passo_a JSONB;
    tabs CONSTANT TEXT[] := ARRAY['contracts', 'purchase_orders', 'purchase_requests', 'process_instance_steps',
                                  'blueprint_snapshots', 'project_risks'];
    nega CONSTANT TEXT := '42501:ALCADA_NAO_PERMITE:%';
BEGIN
    -- ── fixtures ─────────────────────────────────────────────────────────────
    SELECT au.id, au.email INTO a, email_a FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.organization_id = org_a AND nullif(btrim(au.email), '') IS NOT NULL
       AND om.email = au.email
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email))
     ORDER BY (om.role = 'member') DESC, au.id LIMIT 1;
    SELECT au.id, au.email INTO b, email_b FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.organization_id = org_a AND nullif(btrim(au.email), '') IS NOT NULL
       AND om.email = au.email AND au.id <> a
       AND NOT EXISTS (SELECT 1 FROM public.superadmins s WHERE s.email = lower(au.email))
     ORDER BY (om.role = 'member') DESC, au.id LIMIT 1;
    PERFORM pg_temp.confere(a IS NOT NULL AND b IS NOT NULL, 'fixture: dois membros comuns da org A (a, b)');

    SELECT o2.id INTO org_b FROM public.organizations o2
     WHERE o2.id <> org_a AND NOT public.fn_org_e_condominio(o2.id)
       AND COALESCE(o2.settings ->> 'tipo', '') <> 'CONDOMINIO'
     ORDER BY o2.id LIMIT 1;
    PERFORM pg_temp.confere(org_b IS NOT NULL, 'fixture: segunda organização (B)');
    INSERT INTO public.organization_members (organization_id, user_id, email, role)
    VALUES (org_b, a, email_a, 'member') ON CONFLICT DO NOTHING;
    UPDATE public.organization_members SET user_id = a WHERE organization_id = org_b AND lower(email) = lower(email_a);

    -- obra da org A cuja empresa (se houver) é da org A: o pedido herda a organização pela empresa
    SELECT pj.id INTO proj FROM public.projects pj
     WHERE pj.organization_id = org_a
       AND (pj.empresa_id IS NULL OR EXISTS (SELECT 1 FROM public.companies co WHERE co.id = pj.empresa_id AND co.org_id = org_a))
       AND COALESCE(pj.settings ->> 'classification', 'OBRA') = 'OBRA'
       AND pj.name <> 'Gestão Comercial'
     ORDER BY pj.id LIMIT 1;
    SELECT pt.id, pt.version INTO tpl, tpl_ver FROM public.process_templates pt WHERE pt.organization_id = org_a ORDER BY pt.id LIMIT 1;
    SELECT br.study_id, br.id INTO study, branch FROM public.blueprint_branches br
     WHERE br.organization_id = org_a
       AND NOT EXISTS (SELECT 1 FROM public.blueprint_study_permissions bp WHERE bp.study_id = br.study_id AND bp.papel = 'LEITOR')
     ORDER BY br.id LIMIT 1;
    PERFORM pg_temp.confere(proj IS NOT NULL AND tpl IS NOT NULL AND branch IS NOT NULL,
        'fixture: obra, modelo de processo e ramo de planta da org A');
    INSERT INTO pg_temp.fx VALUES ('org_a', org_a), ('a', a), ('proj', proj), ('tpl', tpl), ('tpl_ver', tpl_ver),
                                  ('study', study), ('branch', branch);
    INSERT INTO pg_temp.fx VALUES ('proc', pg_temp.processo());

    DELETE FROM public.financial_approval_config WHERE organization_id IN (org_a, org_b);
    DELETE FROM public.approval_approvers WHERE organization_id IN (org_a, org_b);
    INSERT INTO public.financial_approval_config (organization_id, faixa_min, faixa_max, required_levels, level1_label, is_active)
    VALUES (org_a, 500, 5000, 1, 'Gestor', true) RETURNING id INTO f_baixa;
    INSERT INTO public.financial_approval_config (organization_id, faixa_min, faixa_max, required_levels, level1_label, level2_label, is_active)
    VALUES (org_a, 5000, 50000, 2, 'Gestor', 'Diretoria', true) RETURNING id INTO f_alta;
    INSERT INTO public.financial_approval_config (organization_id, faixa_min, faixa_max, required_levels, level1_label, level2_label, is_active)
    VALUES (org_a, 50000, NULL, 2, 'Gestor', 'Diretoria', true) RETURNING id INTO f_topo;
    INSERT INTO public.approval_approvers (organization_id, faixa_id, level, user_id) VALUES (org_a, f_alta, 1, b), (org_a, f_alta, 2, b);

    passo_a := jsonb_build_array(jsonb_build_object('level', 1, 'action', 'APROVADO', 'approved_by', email_a, 'approved_at', now()));

    -- ── 1. em cada tabela: a gravação direta pela API não aprova; as RPCs seguem ──
    FOREACH tab IN ARRAY tabs LOOP
        t := pg_temp.novo(tab, 1000);
        PERFORM pg_temp.confere(pg_temp.st(tab, t) = 'RASCUNHO/1/0', tab || ': fixture nasce RASCUNHO/1/0 (veio ' || pg_temp.st(tab, t) || ')');

        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, 'approval_status = ''APROVADO''', t)), nega,
            tab || ': a grava APROVADO direto (PATCH)');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, format('approval_chain = %L::jsonb', passo_a), t)), nega,
            tab || ': a acrescenta passo na cadeia sem a RPC');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.ins_sql(tab, 1000, 'APROVADO')), nega,
            tab || ': a insere já APROVADO');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.ins_sql(tab, 1000, 'RASCUNHO', passo_a)), nega,
            tab || ': a insere com passo de aprovação');

        -- regressão: as RPCs
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, t)), 'ok:PENDENTE', tab || ': a envia pela RPC');
        PERFORM pg_temp.confere(pg_temp.marca_desligada(), tab || ': fn_alcada_enviar não deixa a marca ligada');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, 'approval_status = ''APROVADO''', t)), nega,
            tab || ': a grava APROVADO direto no PENDENTE');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, t)), 'ok:APROVADO', tab || ': a aprova pela RPC');
        PERFORM pg_temp.confere(pg_temp.marca_desligada(), tab || ': fn_alcada_aprovar não deixa a marca ligada');
        PERFORM pg_temp.confere(pg_temp.st(tab, t) = 'APROVADO/1/1', tab || ': aprovado pela RPC com 1 passo (veio ' || pg_temp.st(tab, t) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, 'approval_status = ''RASCUNHO'', approval_chain = ''[]''::jsonb', t)), 'ok:1',
            tab || ': a volta o aprovado a RASCUNHO pela API (livre)');
        PERFORM pg_temp.confere(pg_temp.st(tab, t) = 'RASCUNHO/1/0', tab || ': de volta a RASCUNHO (veio ' || pg_temp.st(tab, t) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, t)), 'ok:PENDENTE', tab || ': a reenvia pela RPC');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.rejeita(tab, t)), 'ok:REJEITADO', tab || ': a rejeita pela RPC');
        PERFORM pg_temp.confere(pg_temp.marca_desligada(), tab || ': fn_alcada_rejeitar não deixa a marca ligada');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, 'approval_status = ''APROVADO''', t)), nega,
            tab || ': a grava APROVADO direto no REJEITADO');

        -- níveis rebaixados no meio da aprovação
        t2 := pg_temp.novo(tab, 6000);
        IF tab IN ('contracts', 'purchase_orders', 'purchase_requests', 'process_instance_steps') THEN
            PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, t2)), 'ok:PENDENTE', tab || ': a envia o de 6 mil pela RPC');
        ELSE
            -- planta e risco não têm valor (sem faixa = 1 nível): o servidor pede 2.
            EXECUTE format('UPDATE public.%I SET approval_status = ''PENDENTE'', approval_required_levels = 2 WHERE id = $1', tab) USING t2;
        END IF;
        PERFORM pg_temp.confere(pg_temp.st(tab, t2) = 'PENDENTE/2/0', tab || ': PENDENTE com 2 níveis (veio ' || pg_temp.st(tab, t2) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, 'approval_required_levels = 1', t2)), nega,
            tab || ': a rebaixa os níveis exigidos no meio da aprovação');
    END LOOP;

    -- ── 2. contrato e pedido: "Aumento reabre" ──────────────────────────────
    FOREACH tab IN ARRAY ARRAY['contracts', 'purchase_orders'] LOOP
        c := pg_temp.novo(tab, 1000);
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, c)), 'ok:PENDENTE', tab || ': a envia o de 1.000');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'ok:APROVADO', tab || ': a aprova o de 1.000');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, pg_temp.vset(tab, 1200), c)), 'ok:1', tab || ': a sobe o valor do aprovado para 1.200');
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/1/0', tab || ': aumento pela API reabre (veio ' || pg_temp.st(tab, c) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'ok:APROVADO', tab || ': a aprova o de 1.200');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, pg_temp.vset(tab, 800), c)), 'ok:1', tab || ': a baixa para 800');
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'APROVADO/1/1', tab || ': baixar mantém (veio ' || pg_temp.st(tab, c) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, pg_temp.vset(tab, 1000), c)), 'ok:1', tab || ': a sobe para 1.000 (abaixo do aprovado)');
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/1/0',
            tab || ': baixar e depois subir (ainda abaixo do aprovado) reabre na subida (veio ' || pg_temp.st(tab, c) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'ok:APROVADO', tab || ': a aprova o de 1.000');
        EXECUTE format('UPDATE public.%I SET %s WHERE id = $1', tab, pg_temp.vset(tab, 1100)) USING c;
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/1/0', tab || ': aumento pelo servidor (postgres) reabre (veio ' || pg_temp.st(tab, c) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'ok:APROVADO', tab || ': a aprova o de 1.100');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, pg_temp.vset(tab, 6000), c)), 'ok:1', tab || ': a sobe para 6.000 (faixa de 2 níveis)');
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/2/0', tab || ': aumento para a faixa alta reabre com os 2 níveis (veio ' || pg_temp.st(tab, c) || ')');

        -- PENDENTE com 1 passo de 2 que sobe: a cadeia zera
        c := pg_temp.novo(tab, 6000);
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, c)), 'ok:PENDENTE', tab || ': a envia o de 6.000');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'P0001:ALCADA_NAO_PERMITE: o nível 1 deste item é aprovado por %',
            tab || ': a (fora da alçada da faixa alta) aprova pela RPC');
        PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova(tab, c)), 'ok:PENDENTE', tab || ': b aprova o nível 1');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, 'approval_status = ''APROVADO''', c)), nega,
            tab || ': a grava APROVADO direto com o nível 1 dado');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, pg_temp.vset(tab, 7000), c)), 'ok:1', tab || ': a sobe o PENDENTE com passo para 7.000');
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/2/0',
            tab || ': PENDENTE com 1 passo de 2 que sobe tem a cadeia zerada (veio ' || pg_temp.st(tab, c) || ')');

        -- níveis nunca menores que os de antes
        c := pg_temp.novo(tab, 6000);
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, c)), 'ok:PENDENTE', tab || ': a envia outro de 6.000');
        PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova(tab, c)), 'ok:PENDENTE', tab || ': b aprova o nível 1 (2)');
        PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova(tab, c)), 'ok:APROVADO', tab || ': b aprova o nível 2');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, pg_temp.vset(tab, 1000), c)), 'ok:1', tab || ': a baixa o de 6.000 aprovado para 1.000');
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'APROVADO/2/2', tab || ': baixar para a faixa de 1 nível mantém (veio ' || pg_temp.st(tab, c) || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, pg_temp.vset(tab, 2000), c)), 'ok:1', tab || ': a sobe para 2.000 (faixa de 1 nível)');
        PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/2/0',
            tab || ': na reabertura, não perde os 2 níveis de antes — o reenvio depois recalcula pela faixa do valor atual (veio ' || pg_temp.st(tab, c) || ')');

        -- organização
        c := pg_temp.novo(tab, 1000);
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, c)), 'ok:PENDENTE', tab || ': a envia o que vai mudar de organização');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'ok:APROVADO', tab || ': a aprova o que vai mudar de organização');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, format('organization_id = %L', org_b), c)), nega,
            tab || ': a muda a organização do aprovado pela API');
        PERFORM pg_temp.confere(pg_temp.org(tab, c) = org_a AND pg_temp.st(tab, c) = 'APROVADO/1/1', tab || ': segue na org A, aprovado');
        EXECUTE format('UPDATE public.%I SET organization_id = $2 WHERE id = $1', tab) USING c, org_b;
        PERFORM pg_temp.confere(pg_temp.org(tab, c) = org_b AND pg_temp.st(tab, c) = 'PENDENTE/1/0',
            tab || ': organização mudada pelo servidor (postgres) reabre na de destino (veio ' || pg_temp.st(tab, c) || ')');
        c := pg_temp.novo(tab, 1000);
        IF tab = 'contracts' THEN
            PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, format('organization_id = %L', org_b), c)), 'ok:1',
                tab || ': rascunho muda de organização pela API (livre)');
        ELSE
            -- a é membro da org B, mas o pedido de obra fica na organização da obra (revisão de 28/11)
            PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, format('organization_id = %L', org_b), c)),
                '42501:ALCADA_NAO_PERMITE: o pedido fica na organização da obra%',
                tab || ': rascunho de obra da org A não vai para a org B pela API (a é membro de B)');
        END IF;
    END LOOP;

    -- mover_contrato_organizacao (SECURITY DEFINER), chamada como a pela API: o aprovado reabre no destino
    c := pg_temp.novo('contracts', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('contracts', c)), 'ok:PENDENTE', 'contrato: a envia o que será movido');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('contracts', c)), 'ok:APROVADO', 'contrato: a aprova o que será movido');
    UPDATE public.organization_members SET role = 'admin'
     WHERE lower(email) = lower(email_a) AND organization_id IN (org_a, org_b) AND role = 'member';
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.mover_contrato_organizacao(%L, %L) ->> ''titulos_movidos''', c, org_b)),
        'ok:0', 'contrato: a move o contrato aprovado para a org B (mover_contrato_organizacao)');
    PERFORM pg_temp.confere(pg_temp.org('contracts', c) = org_b AND pg_temp.st('contracts', c) = 'PENDENTE/1/0',
        'contrato: movido pelo servidor chega PENDENTE na org de destino (veio ' || pg_temp.st('contracts', c) || ')');

    -- pedido: o total é item a item quotedTotal ?? total
    o := pg_temp.novo('purchase_orders', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', 'pedido: a envia (cotado)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'pedido: a aprova (cotado)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_orders', format('items = %L::jsonb', pg_temp.itens(500, 1100)), o)), 'ok:1',
        'pedido: a baixa a referência para 500 e põe cotado de 1.100');
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o) = 'PENDENTE/1/0',
        'pedido: cotado maior que o aprovado reabre mesmo com a referência menor (veio ' || pg_temp.st('purchase_orders', o) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'pedido: a aprova o cotado de 1.100');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_orders', format('items = %L::jsonb', pg_temp.itens(5000, 900)), o)), 'ok:1',
        'pedido: a sobe a referência para 5.000 e baixa o cotado para 900');
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o) = 'APROVADO/1/1',
        'pedido: referência maior com cotado menor mantém — vale o cotado (veio ' || pg_temp.st('purchase_orders', o) || ')');

    -- ── 3. etapa de processo ────────────────────────────────────────────────
    proc_pend := pg_temp.processo();
    s := pg_temp.novo('process_instance_steps', 6000, proc_pend);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('process_instance_steps', s)), 'ok:PENDENTE', 'etapa: a envia a de 6.000');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('process_instance_steps', s)), 'ok:PENDENTE', 'etapa: b aprova o nível 1');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('process_instance_steps', s)), 'P0001:Você aprovou o nível 1%',
        'etapa: b não aprova o nível 2 da etapa que aprovou no 1');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.process_instances SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_b, proc_pend)),
        nega, 'processo com etapa PENDENTE com passo: a muda a organização pela API');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('process_instance_steps', 'amount = 7000', s)), 'ok:1', 'etapa: a sobe a PENDENTE com passo para 7.000');
    PERFORM pg_temp.confere(pg_temp.st('process_instance_steps', s) = 'PENDENTE/2/0',
        'etapa: PENDENTE com passo que sobe reabre (veio ' || pg_temp.st('process_instance_steps', s) || ')');

    proc_aprov := pg_temp.processo();
    s := pg_temp.novo('process_instance_steps', 1000, proc_aprov);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('process_instance_steps', s)), 'ok:PENDENTE', 'etapa: a envia a de 1.000');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('process_instance_steps', s)), 'ok:APROVADO', 'etapa: a aprova a de 1.000');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('process_instance_steps', 'amount = 2000', s)), '42501:ALCADA_NAO_PERMITE: etapa aprovada não muda de valor%',
        'etapa: APROVADA que sobe é recusada pela API');
    PERFORM pg_temp.da(pg_temp.pg(pg_temp.upd('process_instance_steps', 'amount = 2000', s)), '42501:ALCADA_NAO_PERMITE: etapa aprovada não muda de valor%',
        'etapa: APROVADA que sobe é recusada também pelo servidor (postgres)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('process_instance_steps', 'amount = 500', s)), 'ok:1', 'etapa: a baixa a APROVADA para 500');
    PERFORM pg_temp.confere(pg_temp.st('process_instance_steps', s) = 'APROVADO/1/1',
        'etapa: baixar mantém (veio ' || pg_temp.st('process_instance_steps', s) || ')');
    proc_sem := pg_temp.processo();
    t := pg_temp.novo('process_instance_steps', 1000, proc_sem);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('process_instance_steps', format('process_instance_id = %L', proc_sem), s)), nega,
        'etapa: a APROVADA não troca de processo');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.process_instances SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_b, proc_aprov)),
        nega, 'processo com etapa aprovada: a muda a organização pela API');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.process_instances SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_b, proc_sem)),
        'ok:1', 'processo sem etapa aprovada: a muda a organização pela API (livre)');
    PERFORM pg_temp.da(pg_temp.pg(format('WITH u AS (UPDATE public.process_instances SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_b, proc_aprov)),
        'ok:1', 'processo com etapa aprovada: o servidor (postgres) muda a organização');

    -- ── 4. risco: "Edição reabre" ───────────────────────────────────────────
    r := pg_temp.novo('project_risks', 0);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('project_risks', r)), 'ok:PENDENTE', 'risco: a envia');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('project_risks', r)), 'ok:APROVADO', 'risco: a aprova');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('project_risks', 'status = ''monitorado''', r)), 'ok:1', 'risco: a muda só o status');
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'APROVADO/1/1', 'risco: mudar só o status mantém (veio ' || pg_temp.st('project_risks', r) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('project_risks', format('owner_user_id = %L, proxima_revisao = current_date + 90', b), r)), 'ok:1',
        'risco: a muda o dono e a próxima revisão');
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'PENDENTE/1/0', 'risco: mudar dono e próxima revisão reabre (veio ' || pg_temp.st('project_risks', r) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('project_risks', r)), 'ok:APROVADO', 'risco: a aprova de novo (dono novo)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('project_risks', 'estrategia = ''mitigar''', r)), 'ok:1', 'risco: a edita a estratégia');
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'PENDENTE/1/0', 'risco: editar a estratégia reabre (veio ' || pg_temp.st('project_risks', r) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('project_risks', r)), 'ok:APROVADO', 'risco: a aprova de novo');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('project_risks', 'residual_pontuacao = 12', r)), 'ok:1', 'risco: a edita a pontuação residual');
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'PENDENTE/1/0', 'risco: editar a pontuação residual reabre (veio ' || pg_temp.st('project_risks', r) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('project_risks', r)), 'ok:APROVADO', 'risco: a aprova pela 3ª vez');
    UPDATE public.project_risks SET contingencia = 'TESTE ALCADA contingência' WHERE id = r;
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'PENDENTE/1/0', 'risco: edição pelo servidor (postgres) também reabre (veio ' || pg_temp.st('project_risks', r) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('project_risks', r)), 'ok:APROVADO', 'risco: a aprova pela 4ª vez');
    PERFORM pg_temp.da(pg_temp.au(a, format('INSERT INTO public.risk_evaluations (organization_id, project_risk_id, tipo, probabilidade, impactos, impacto, justificativa) '
                                            'VALUES (%L, %L, ''residual'', 4, ''{"financeira": 4}''::jsonb, 4, ''TESTE ALCADA reavaliação'') RETURNING 1::text', org_a, r)),
        'ok:1', 'risco: a registra uma avaliação residual nova (risk_evaluations)');
    PERFORM pg_temp.confere((SELECT residual_probabilidade = 4 AND residual_impacto = 4 FROM public.project_risks WHERE id = r), 'risco: a avaliação foi espelhada no risco');
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'PENDENTE/1/0',
        'risco: avaliação nova que muda a pontuação reabre (veio ' || pg_temp.st('project_risks', r) || ')');

    -- ── 5. solicitação de compra: a trava de conteúdo antiga segue ──────────
    p := pg_temp.novo('purchase_requests', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_requests', p)), 'ok:PENDENTE', 'solicitação: a envia');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_requests', p)), 'ok:APROVADO', 'solicitação: a aprova');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_requests', 'estimated_total = 2000', p)), '23514:%',
        'solicitação: mudar o valor da aprovada pela API segue recusado (fn_purchase_requests_guard)');
    PERFORM pg_temp.da(pg_temp.pg(pg_temp.upd('purchase_requests', 'estimated_total = 2000', p)), '23514:%',
        'solicitação: mudar o valor da aprovada pelo servidor segue recusado (fn_purchase_requests_guard)');
    PERFORM pg_temp.confere(pg_temp.st('purchase_requests', p) = 'APROVADO/1/1'
                            AND (SELECT estimated_total = 1000 FROM public.purchase_requests WHERE id = p),
        'solicitação: segue aprovada com o valor aprovado');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_requests', 'approval_status = ''RASCUNHO'', approval_chain = ''[]''::jsonb, estimated_total = 2000', p)), 'ok:1',
        'solicitação: voltar a RASCUNHO e editar o valor segue livre');

    -- ── 6. planta: o conteúdo segue imutável ────────────────────────────────
    t := pg_temp.novo('blueprint_snapshots', 0);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('blueprint_snapshots', 'notes = ''TESTE ALCADA nota''', t)), '42501:Snapshot e imutavel%',
        'planta: o conteúdo da revisão segue imutável');

    -- ── 8. revisão de 28/11: a volta por RASCUNHO/REJEITADO com a cadeia não reaproveita os passos ──
    -- Daqui em diante b é o único aprovador do nível 1: da faixa baixa (500–5000) e, por tipo, de
    -- solicitação, etapa e risco. a nunca completa sozinho uma aprovação que b deu.
    INSERT INTO public.approval_approvers (organization_id, faixa_id, level, user_id) VALUES (org_a, f_baixa, 1, b);
    INSERT INTO public.approval_approvers (organization_id, entity_type, level, user_id)
    VALUES (org_a, 'purchase_request', 1, b), (org_a, 'process_step', 1, b), (org_a, 'project_risk', 1, b);
    FOREACH tab IN ARRAY ARRAY['contracts', 'purchase_orders', 'purchase_requests', 'process_instance_steps', 'project_risks'] LOOP
        edita := CASE WHEN tab = 'project_risks' THEN 'estrategia = ''mitigar''' WHEN tab = 'purchase_requests' THEN 'estimated_total = 4900' ELSE pg_temp.vset(tab, 4900) END;
        FOREACH volta IN ARRAY ARRAY['RASCUNHO junto', 'RASCUNHO em 3 PATCH', 'REJEITADO + reenvio'] LOOP
            c := pg_temp.novo(tab, 1000);
            PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia(tab, c)), 'ok:PENDENTE', tab || ' / ' || volta || ': a envia');
            PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'P0001:ALCADA_NAO_PERMITE: o nível 1 deste item é aprovado por %',
                tab || ' / ' || volta || ': a (fora da alçada) aprova');
            PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova(tab, c)), 'ok:APROVADO', tab || ' / ' || volta || ': b aprova');
            PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, format('approval_status = %L', split_part(volta, ' ', 1)), c)), 'ok:1',
                tab || ' / ' || volta || ': a tira o aprovado da aprovação mantendo a cadeia');
            PERFORM pg_temp.confere(pg_temp.st(tab, c) = split_part(volta, ' ', 1) || '/1/1',
                tab || ' / ' || volta || ': a cadeia ficou (veio ' || pg_temp.st(tab, c) || ')');
            IF volta = 'RASCUNHO junto' THEN
                PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, edita || ', approval_status = ''PENDENTE''', c)), 'ok:1',
                    tab || ' / ' || volta || ': a sobe/edita e põe PENDENTE no mesmo PATCH');
            ELSE
                PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, edita, c)), 'ok:1', tab || ' / ' || volta || ': a sobe/edita');
                PERFORM pg_temp.confere(pg_temp.st(tab, c) = split_part(volta, ' ', 1) || '/1/0',
                    tab || ' / ' || volta || ': fora da aprovação, o aumento/edição tira a cadeia (veio ' || pg_temp.st(tab, c) || ')');
                IF volta = 'RASCUNHO em 3 PATCH' THEN
                    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd(tab, 'approval_status = ''PENDENTE''', c)), 'ok:1',
                        tab || ' / ' || volta || ': a põe PENDENTE');
                ELSE
                    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(%L, %L, ''exigir1'', ''{}''::jsonb, true) ->> ''approval_status''', pg_temp.ent(tab), c)),
                        'ok:PENDENTE', tab || ' / ' || volta || ': a reenvia pela RPC (p_reenvio)');
                END IF;
            END IF;
            PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/1/0',
                tab || ' / ' || volta || ': de volta à fila sem os passos de antes (veio ' || pg_temp.st(tab, c) || ')');
            PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova(tab, c)), 'P0001:ALCADA_NAO_PERMITE: o nível 1 deste item é aprovado por %',
                tab || ' / ' || volta || ': a não aprova sozinho o que mudou');
            PERFORM pg_temp.confere(pg_temp.st(tab, c) = 'PENDENTE/1/0',
                tab || ' / ' || volta || ': não termina APROVADO sem b (veio ' || pg_temp.st(tab, c) || ')');
        END LOOP;
    END LOOP;

    -- solicitação de compra: a mesma volta, com o status mudando no mesmo PATCH
    p := pg_temp.novo('purchase_requests', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_requests', p)), 'ok:PENDENTE', 'solicitação / volta: a envia');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('purchase_requests', p)), 'ok:APROVADO', 'solicitação / volta: b aprova');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_requests', 'estimated_total = 2000', p)), '23514:%',
        'solicitação / volta: com o status igual, mudar o valor da aprovada segue recusado (check_violation)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_requests', 'approval_status = ''RASCUNHO''', p)), 'ok:1',
        'solicitação / volta: a tira a aprovada da aprovação mantendo a cadeia');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_requests', 'estimated_total = 2000, approval_status = ''PENDENTE''', p)), 'ok:1',
        'solicitação / volta: a sobe o valor e põe PENDENTE no mesmo PATCH');
    PERFORM pg_temp.confere(pg_temp.st('purchase_requests', p) = 'PENDENTE/1/0',
        'solicitação / volta: de volta à fila sem os passos de antes (veio ' || pg_temp.st('purchase_requests', p) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_requests', p)), 'P0001:ALCADA_NAO_PERMITE: o nível 1 deste item é aprovado por %',
        'solicitação / volta: a não aprova sozinho o que mudou');

    -- etapa: trocar de processo estando RASCUNHO com a cadeia zera a cadeia
    proc_x := pg_temp.processo();
    s := pg_temp.novo('process_instance_steps', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('process_instance_steps', s)), 'ok:PENDENTE', 'etapa / processo: a envia');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('process_instance_steps', s)), 'ok:APROVADO', 'etapa / processo: b aprova');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('process_instance_steps', 'approval_status = ''RASCUNHO''', s)), 'ok:1',
        'etapa / processo: a volta a etapa a RASCUNHO mantendo a cadeia');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('process_instance_steps', format('process_instance_id = %L', proc_x), s)), 'ok:1',
        'etapa / processo: a leva a etapa em RASCUNHO para outro processo');
    PERFORM pg_temp.confere(pg_temp.st('process_instance_steps', s) = 'RASCUNHO/1/0',
        'etapa / processo: trocar de processo estando RASCUNHO com cadeia zera a cadeia (veio ' || pg_temp.st('process_instance_steps', s) || ')');

    -- processo movido: as etapas não aprovadas perdem os passos; a APROVADA fica
    -- (a) mover_contrato_organizacao leva o processo do contrato (a já é administrador nas duas)
    c := pg_temp.novo('contracts', 0);
    proc_x := pg_temp.processo();
    UPDATE public.process_instances SET contract_id = c WHERE id = proc_x;
    s := pg_temp.novo('process_instance_steps', 6000, proc_x);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('process_instance_steps', s)), 'ok:PENDENTE', 'processo movido: a envia a etapa de 6.000');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('process_instance_steps', s)), 'ok:PENDENTE', 'processo movido: b aprova o nível 1 de 2');
    s2 := pg_temp.novo('process_instance_steps', 1000, proc_x);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('process_instance_steps', s2)), 'ok:PENDENTE', 'processo movido: a envia a etapa de 1.000');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('process_instance_steps', s2)), 'ok:APROVADO', 'processo movido: b aprova a etapa de 1.000');
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.mover_contrato_organizacao(%L, %L) ->> ''filhos_movidos''', c, org_b)),
        'ok:%', 'processo movido: a move o contrato (e o processo) para a org B');
    PERFORM pg_temp.confere((SELECT organization_id = org_b FROM public.process_instances WHERE id = proc_x),
        'processo movido: o processo foi junto com o contrato');
    PERFORM pg_temp.confere(pg_temp.st('process_instance_steps', s) = 'PENDENTE/2/0',
        'processo movido (mover_contrato_organizacao): etapa PENDENTE com 1 passo de 2 fica sem a cadeia (veio ' || pg_temp.st('process_instance_steps', s) || ')');
    PERFORM pg_temp.confere(pg_temp.st('process_instance_steps', s2) = 'APROVADO/1/1',
        'processo movido (mover_contrato_organizacao): etapa APROVADA continua APROVADA com a cadeia (veio ' || pg_temp.st('process_instance_steps', s2) || ')');
    -- (b) UPDATE como postgres
    proc_x := pg_temp.processo();
    s := pg_temp.novo('process_instance_steps', 6000, proc_x);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('process_instance_steps', s)), 'ok:PENDENTE', 'processo movido (postgres): a envia');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('process_instance_steps', s)), 'ok:PENDENTE', 'processo movido (postgres): b aprova o nível 1 de 2');
    UPDATE public.process_instances SET organization_id = org_b WHERE id = proc_x;
    PERFORM pg_temp.confere(pg_temp.st('process_instance_steps', s) = 'PENDENTE/2/0',
        'processo movido (postgres): etapa PENDENTE com 1 passo de 2 fica sem a cadeia (veio ' || pg_temp.st('process_instance_steps', s) || ')');
    -- (c) pela API: sem etapa em curso, mas com etapa REJEITADA com a cadeia
    proc_x := pg_temp.processo();
    s := pg_temp.novo('process_instance_steps', 1000, proc_x);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('process_instance_steps', s)), 'ok:PENDENTE', 'processo / rejeitada: a envia');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.rejeita('process_instance_steps', s)), 'ok:REJEITADO', 'processo / rejeitada: b rejeita');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.process_instances SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_b, proc_x)),
        'ok:1', 'processo / rejeitada: a muda a organização pela API (sem etapa em curso)');
    PERFORM pg_temp.confere(pg_temp.st('process_instance_steps', s) = 'REJEITADO/1/0',
        'processo / rejeitada: a etapa REJEITADA perde a cadeia na organização nova (veio ' || pg_temp.st('process_instance_steps', s) || ')');

    -- ── 9. revisão adversarial de 28/11 ─────────────────────────────────────
    -- (b segue como único aprovador do nível 1 da faixa baixa e, por tipo, de solicitação, etapa e risco)
    SELECT o2.id INTO org_x FROM public.organizations o2
     WHERE NOT EXISTS (SELECT 1 FROM public.organization_members om
                        WHERE om.organization_id = o2.id AND (om.user_id = a OR lower(om.email) = lower(email_a)))
     ORDER BY o2.id LIMIT 1;
    SELECT co.id INTO emp_x FROM public.companies co
     WHERE co.org_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.organization_members om
                        WHERE om.organization_id = co.org_id AND (om.user_id = a OR lower(om.email) = lower(email_a)))
     ORDER BY co.id LIMIT 1;
    PERFORM pg_temp.confere(org_x IS NOT NULL AND emp_x IS NOT NULL, 'fixture: organização e empresa de que a não é membro');

    -- A1. pedido de obra fica na organização da obra (pela API)
    o := pg_temp.novo('purchase_orders', 1000);
    FOREACH mudanca IN ARRAY ARRAY[format('organization_id = %L', org_x), 'organization_id = NULL',
                                   format('empresa_id = %L', emp_x), format('organization_id = %L', org_b)] LOOP
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_orders', mudanca, o)), '42501:ALCADA_NAO_PERMITE: o pedido fica na organização da obra%',
            'A1 pedido: a grava ' || mudanca || ' (sai da organização da obra)');
    END LOOP;
    PERFORM pg_temp.confere(pg_temp.org('purchase_orders', o) = org_a, 'A1 pedido: segue na organização da obra (A)');
    -- INSERT com a organização de outra: obra com empresa → o sync pela empresa põe a da obra;
    -- obra sem empresa → recusado. Nunca nasce fora da organização da obra.
    ruim := pg_temp.au(a, format('INSERT INTO public.purchase_orders (project_id, organization_id, number, status, items) VALUES (%L, %L, %L, ''Rascunho'', %L::jsonb) RETURNING id::text',
                                 proj, org_x, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8), pg_temp.itens(1000)));
    IF ruim LIKE 'ok:%' THEN
        PERFORM pg_temp.confere(pg_temp.org('purchase_orders', substr(ruim, 4)::uuid) = org_a,
            'A1 pedido: inserido com a organização de outra, nasce na organização da obra');
    ELSE
        PERFORM pg_temp.da(ruim, '42501:ALCADA_NAO_PERMITE: o pedido fica na organização da obra%',
            'A1 pedido: a insere pedido da obra de A com a organização de outra');
    END IF;
    -- a não envia nem aprova item de organização que não é dele (nem item sem organização)
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_pode_aprovar(%L, ''purchase_order'', 1000, 1)::text', org_x)), 'ok:false',
        'A1 fn_alcada_pode_aprovar: a não aprova na organização de que não é membro');
    FOREACH mudanca IN ARRAY ARRAY['org alheia', 'sem organização'] LOOP
        o := pg_temp.novo('purchase_orders', 1000);
        UPDATE public.purchase_orders SET organization_id = CASE WHEN mudanca = 'org alheia' THEN org_x END WHERE id = o;   -- só o servidor consegue
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), '42501:ALCADA_NAO_PERMITE: o item não é de uma organização sua%',
            'A1 pedido ' || mudanca || ': a não envia (exigir1)');
        PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(''purchase_order'', %L, ''liberar'') ->> ''approval_status''', o)),
            '42501:ALCADA_NAO_PERMITE: o item não é de uma organização sua%', 'A1 pedido ' || mudanca || ': a não envia (liberar)');
        UPDATE public.purchase_orders SET approval_status = 'PENDENTE' WHERE id = o;
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), 'P0001:ALCADA_NAO_PERMITE%',
            'A1 pedido ' || mudanca || ': a não aprova (fn_alcada_pode_aprovar falso)');
        PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o) = 'PENDENTE/1/0', 'A1 pedido ' || mudanca || ': segue PENDENTE sem passo');
    END LOOP;

    -- A2. total de item do pedido só número JSON: pela API e pelo portal do fornecedor
    o := pg_temp.novo('purchase_orders', 1000);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', 'A2 pedido: a envia');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'A2 pedido: b aprova 1.000');
    FOREACH ruim IN ARRAY ARRAY['"quotedTotal": "900000."', '"quotedTotal": " 900000"', '"quotedTotal": "+900000"', '"total": "900000"'] LOOP
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_orders',
                format('items = %L::jsonb', '[{"description": "TESTE ALCADA item", "quantity": 1, "unitPrice": 1000, '
                                            || CASE WHEN ruim LIKE '"total"%' THEN ruim ELSE '"total": 1000, ' || ruim END || '}]'), o)),
            '22023:ALCADA_NAO_PERMITE: os itens do pedido precisam ter total em número%', 'A2 pedido: a grava ' || ruim || ' (texto)');
    END LOOP;
    PERFORM pg_temp.da(pg_temp.au(a, format('INSERT INTO public.purchase_orders (project_id, number, status, items) VALUES (%L, %L, ''Rascunho'', ''[{"total": "1000"}]''::jsonb) RETURNING id::text',
                                            proj, 'TESTE-ALCADA-' || left(gen_random_uuid()::text, 8))),
        '22023:ALCADA_NAO_PERMITE: os itens do pedido precisam ter total em número%', 'A2 pedido: a insere pedido com total em texto');
    SELECT su.id INTO sup FROM public.suppliers su WHERE su.organization_id = org_a ORDER BY su.id LIMIT 1;
    PERFORM pg_temp.confere(sup IS NOT NULL, 'fixture: fornecedor da org A');
    UPDATE public.purchase_orders SET supplier_id = sup, status = 'Enviado' WHERE id = o;
    INSERT INTO public.supplier_portal_tokens (org_id, supplier_id) VALUES (org_a, sup) RETURNING token INTO tok;
    FOREACH ruim IN ARRAY ARRAY['"900000."', '" 900000"', '"+900000"'] LOOP
        PERFORM pg_temp.da(pg_temp.como(NULL, 'anon', format('SELECT public.supplier_portal_update_item_quotes(%L, %L, %L::jsonb) ->> ''valid''', tok, o,
                               format('[{"index": 0, "quotedUnitPrice": %s, "quotedTotal": %s}]', ruim, ruim))),
            '22023:ALCADA_NAO_PERMITE: os itens do pedido precisam ter total em número%', 'A2 portal: o fornecedor cota ' || ruim || ' (texto)');
    END LOOP;
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o) = 'APROVADO/1/1', 'A2 pedido: segue aprovado, sem a cotação em texto');
    PERFORM pg_temp.da(pg_temp.como(NULL, 'anon', format('SELECT public.supplier_portal_update_item_quotes(%L, %L, %L::jsonb) ->> ''valid''', tok, o,
                           '[{"index": 0, "quotedUnitPrice": 1200, "quotedTotal": 1200}]')), 'ok:%', 'A2 portal: o fornecedor cota 1.200 (número)');
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o) = 'PENDENTE/1/0',
        'A2 portal: cotação em número maior que o aprovado reabre (veio ' || pg_temp.st('purchase_orders', o) || ')');

    -- A3. risco aprovado: o que não é status reabre
    FOREACH mudanca IN ARRAY ARRAY['tipo = ''oportunidade''', format('escopo = ''obra'', project_id = %L', proj), 'fase = ''estrutura''',
                                   format('aprovador_user_id = %L', b), format('owner_user_id = %L', b), 'proxima_revisao = current_date + 90'] LOOP
        r := pg_temp.novo('project_risks', 0);
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('project_risks', r)), 'ok:PENDENTE', 'A3 risco: a envia (' || mudanca || ')');
        PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('project_risks', r)), 'ok:APROVADO', 'A3 risco: b aprova (' || mudanca || ')');
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('project_risks', mudanca, r)), 'ok:1', 'A3 risco: a grava ' || mudanca);
        PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'PENDENTE/1/0',
            'A3 risco: ' || mudanca || ' reabre (veio ' || pg_temp.st('project_risks', r) || ')');
    END LOOP;
    r := pg_temp.novo('project_risks', 0);
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('project_risks', r)), 'ok:PENDENTE', 'A3 risco: a envia (status)');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('project_risks', r)), 'ok:APROVADO', 'A3 risco: b aprova (status)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('project_risks', 'status = ''monitorado''', r)), 'ok:1', 'A3 risco: a muda só o status');
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'APROVADO/1/1', 'A3 risco: só o status mantém (veio ' || pg_temp.st('project_risks', r) || ')');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('project_risks', 'status = ''encerrado'', encerramento_motivo = ''TESTE ALCADA encerrado''', r)), 'ok:1',
        'A3 risco: a encerra com motivo');
    PERFORM pg_temp.confere(pg_temp.st('project_risks', r) = 'APROVADO/1/1', 'A3 risco: encerrar com motivo mantém (veio ' || pg_temp.st('project_risks', r) || ')');

    -- A4. etapa abaixo do piso: com aprovador por tipo, 'liberar' vai para a fila; sem, libera
    s := pg_temp.novo('process_instance_steps', 100);
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(''process_step'', %L, ''liberar'') ->> ''approval_status''', s)), 'ok:PENDENTE',
        'A4 etapa: com aprovador por tipo, abaixo do piso + liberar vai para a fila (PENDENTE)');
    DELETE FROM public.approval_approvers WHERE organization_id = org_a AND entity_type = 'process_step';
    s := pg_temp.novo('process_instance_steps', 100);
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(''process_step'', %L, ''liberar'') ->> ''approval_status''', s)), 'ok:APROVADO',
        'A4 etapa: sem aprovador por tipo, abaixo do piso + liberar segue liberando');
    INSERT INTO public.approval_approvers (organization_id, entity_type, level, user_id) VALUES (org_a, 'process_step', 1, b);

    -- M2. valor NaN/±Infinito recusado (qualquer escritor)
    c := pg_temp.novo('contracts', 1000);
    s := pg_temp.novo('process_instance_steps', 1000);
    p := pg_temp.novo('purchase_requests', 1000);
    -- current_value e estimated_total são numeric(15,2): Infinito já é recusado pelo tipo (22003);
    -- amount da etapa é numeric sem limite — a trava recusa (22023).
    FOREACH ruim IN ARRAY ARRAY['NaN', 'Infinity', '-Infinity'] LOOP
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('contracts', format('current_value = %L', ruim), c)),
            CASE WHEN ruim = 'NaN' THEN '22023:ALCADA_NAO_PERMITE: valor inválido%' ELSE '22003:%' END,
            'M2 contrato: a grava current_value ' || ruim);
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('process_instance_steps', format('amount = %L', ruim), s)), '22023:ALCADA_NAO_PERMITE: valor inválido%',
            'M2 etapa: a grava amount ' || ruim);
        PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_requests', format('estimated_total = %L', ruim), p)),
            CASE WHEN ruim = 'NaN' THEN '22023:ALCADA_NAO_PERMITE: valor inválido%' ELSE '22003:%' END,
            'M2 solicitação: a grava estimated_total ' || ruim);
    END LOOP;
    PERFORM pg_temp.da(pg_temp.pg(pg_temp.upd('contracts', 'current_value = ''NaN''', c)), '22023:ALCADA_NAO_PERMITE: valor inválido%',
        'M2 contrato: o servidor (postgres) grava current_value NaN');

    -- regressões: título aprova pela RPC como membro; service_role (auth.uid nulo) segue enviando
    INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, due_date, amount, direction, description, status)
    VALUES (org_a, 'MANUAL', current_date, current_date + 30, 1000, 'DEBIT', 'TESTE ALCADA título 1.000', 'PENDING') RETURNING id INTO tit;
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_aprovar(''transaction'', %L) ->> ''approval_status''', tit)), 'P0001:ALCADA_NAO_PERMITE%',
        'regressão título: a (fora da alçada) não aprova');
    PERFORM pg_temp.da(pg_temp.au(b, format('SELECT public.fn_alcada_aprovar(''transaction'', %L) ->> ''approval_status''', tit)), 'ok:APROVADO',
        'regressão título: b (membro, aprovador da faixa) aprova pela RPC');
    c := pg_temp.novo('contracts', 1000);
    PERFORM pg_temp.da(pg_temp.como(NULL, 'service_role', pg_temp.envia('contracts', c)), 'ok:PENDENTE',
        'regressão: service_role (auth.uid nulo) segue enviando pela RPC');

    -- ── 10. revisão adversarial de 28/11, 2ª rodada ──────────────────────────
    -- N1. obra levada para a org B (a é membro das duas), pedido aprovado lá, obra de volta para A.
    -- Obra própria do caso: a de antes já tem pedidos aprovados desta prova.
    -- Obra SEM empresa: a ida e a volta são só pela organization_id; obra com empresa, pela API, só
    -- muda de org trocando a empresa (aplicar_20271128990000) — essa é a O2/O4.
    SELECT pj.id INTO proj_n1 FROM public.projects pj
     WHERE pj.organization_id = org_a AND pj.id <> proj
       AND pj.empresa_id IS NULL
       AND COALESCE(pj.settings ->> 'classification', 'OBRA') = 'OBRA' AND pj.name <> 'Gestão Comercial'
       AND COALESCE(pj.settings ->> 'linkedProjectId', '') = ''
       AND NOT EXISTS (SELECT 1 FROM public.purchase_orders po WHERE po.project_id = pj.id
                        AND (po.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(po.approval_chain, '[]'::jsonb)) > 0))
     ORDER BY pj.id LIMIT 1;
    PERFORM pg_temp.confere(proj_n1 IS NOT NULL, 'fixture: segunda obra da org A, sem empresa e sem pedido com aprovação');
    UPDATE pg_temp.fx SET v = proj_n1 WHERE k = 'proj';
    o := pg_temp.novo('purchase_orders', 100000);
    UPDATE pg_temp.fx SET v = proj WHERE k = 'proj';
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_b, proj_n1)),
        'ok:1', 'N1 obra com pedido em RASCUNHO sem cadeia muda de organização pela API (livre)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_orders', format('organization_id = %L', org_b), o)), 'ok:1',
        'N1 a leva o pedido para a org B (a da obra agora)');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', 'N1 a envia o pedido na org B');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'N1 a aprova o pedido na org B (sem faixa)');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_a, proj_n1)),
        '42501:ALCADA_NAO_PERMITE: obra com pedido%', 'N1 a traz de volta para a org A a obra com pedido aprovado na B');
    PERFORM pg_temp.confere((SELECT organization_id = org_b FROM public.projects WHERE id = proj_n1)
                            AND pg_temp.org('purchase_orders', o) = org_b AND pg_temp.st('purchase_orders', o) = 'APROVADO/1/1',
        'N1 obra e pedido seguem na org B');
    PERFORM pg_temp.da(pg_temp.pg(format('WITH u AS (UPDATE public.projects SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_a, proj_n1)),
        'ok:1', 'N1 o servidor (postgres) muda a organização da obra com pedido aprovado');

    -- N5. etapa abaixo do piso com aprovador por tipo SÓ no nível 2: 'liberar' vai para a fila
    DELETE FROM public.approval_approvers WHERE organization_id = org_a AND entity_type = 'process_step';
    INSERT INTO public.approval_approvers (organization_id, entity_type, level, user_id) VALUES (org_a, 'process_step', 2, b);
    s := pg_temp.novo('process_instance_steps', 100);
    PERFORM pg_temp.da(pg_temp.au(a, format('SELECT public.fn_alcada_enviar(''process_step'', %L, ''liberar'') ->> ''approval_status''', s)), 'ok:PENDENTE',
        'N5 etapa: aprovador por tipo só no nível 2, abaixo do piso + liberar vai para a fila (PENDENTE)');
    DELETE FROM public.approval_approvers WHERE organization_id = org_a AND entity_type = 'process_step';
    INSERT INTO public.approval_approvers (organization_id, entity_type, level, user_id) VALUES (org_a, 'process_step', 1, b);

    -- N6. título: amount NaN pela API
    INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, due_date, amount, direction, description, status)
    VALUES (org_a, 'MANUAL', current_date, current_date + 30, 1000, 'DEBIT', 'TESTE ALCADA título NaN', 'PENDING') RETURNING id INTO tit;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('internal_transactions', 'amount = ''NaN''', tit)), '22023:ALCADA_NAO_PERMITE: valor inválido%',
        'N6 título: a grava amount NaN');
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'trg_alcada_guarda_obra' AND tg.tgrelid = 'public.projects'::regclass)
                            AND NOT has_function_privilege('anon', 'public.fn_alcada_guarda_obra()'::regprocedure, 'EXECUTE'),
        'trg_alcada_guarda_obra em projects; anon não executa fn_alcada_guarda_obra');

    -- ── 11. revisão adversarial de 28/11, 3ª rodada: a obra pela empresa e a solicitação ──
    -- Duas obras próprias da org A sem pedido/solicitação com aprovação: uma com empresa da org A
    -- (O2) e outra qualquer (O4). Empresa da org B para a obra ir e voltar pela empresa_id.
    SELECT pj.id, pj.empresa_id INTO proj_o, emp_a FROM public.projects pj
     WHERE pj.organization_id = org_a AND pj.id NOT IN (proj, proj_n1)
       AND EXISTS (SELECT 1 FROM public.companies co WHERE co.id = pj.empresa_id AND co.org_id = org_a)
       AND COALESCE(pj.settings ->> 'classification', 'OBRA') = 'OBRA' AND pj.name <> 'Gestão Comercial'
       AND COALESCE(pj.settings ->> 'linkedProjectId', '') = ''
       AND NOT EXISTS (SELECT 1 FROM public.purchase_orders po WHERE po.project_id = pj.id
                        AND (po.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(po.approval_chain, '[]'::jsonb)) > 0))
       AND NOT EXISTS (SELECT 1 FROM public.purchase_requests pr WHERE pr.project_id = pj.id
                        AND (pr.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(pr.approval_chain, '[]'::jsonb)) > 0))
     ORDER BY pj.id LIMIT 1;
    -- O4: obra com empresa da org A (a empresa dela, emp_r, é o caminho da volta).
    SELECT pj.id, pj.empresa_id INTO proj_r, emp_r FROM public.projects pj
     WHERE pj.organization_id = org_a AND pj.id NOT IN (proj, proj_n1, proj_o)
       AND EXISTS (SELECT 1 FROM public.companies co WHERE co.id = pj.empresa_id AND co.org_id = org_a)
       AND COALESCE(pj.settings ->> 'classification', 'OBRA') = 'OBRA' AND pj.name <> 'Gestão Comercial'
       AND COALESCE(pj.settings ->> 'linkedProjectId', '') = ''
       AND NOT EXISTS (SELECT 1 FROM public.purchase_orders po WHERE po.project_id = pj.id
                        AND (po.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(po.approval_chain, '[]'::jsonb)) > 0))
       AND NOT EXISTS (SELECT 1 FROM public.purchase_requests pr WHERE pr.project_id = pj.id
                        AND (pr.approval_status = 'APROVADO' OR jsonb_array_length(COALESCE(pr.approval_chain, '[]'::jsonb)) > 0))
     ORDER BY pj.id LIMIT 1;
    SELECT co.id INTO emp_b FROM public.companies co WHERE co.org_id = org_b ORDER BY co.id LIMIT 1;
    PERFORM pg_temp.confere(proj_o IS NOT NULL AND proj_r IS NOT NULL AND emp_b IS NOT NULL,
        'fixture: duas obras da org A com empresa da org A, sem aprovação, e uma empresa da org B');

    -- O2. obra com pedido aprovado: ida e volta pela empresa_id recusadas; salvar com empresa/org iguais segue
    UPDATE pg_temp.fx SET v = proj_o WHERE k = 'proj';
    o := pg_temp.novo('purchase_orders', 1000);
    UPDATE pg_temp.fx SET v = proj WHERE k = 'proj';
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_orders', o)), 'ok:PENDENTE', 'O2 a envia o pedido da obra (org A)');
    PERFORM pg_temp.da(pg_temp.au(b, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'O2 b aprova o pedido na org A');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET name = name, empresa_id = %L, organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', emp_a, org_a, proj_o)),
        'ok:1', 'O2 a salva a obra com pedido aprovado (empresa e organização iguais)');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET empresa_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', emp_b, proj_o)),
        '42501:ALCADA_NAO_PERMITE: obra com pedido ou solicitação aprovados%', 'O2 ida: a leva a obra com pedido aprovado para a org B pela empresa_id');
    PERFORM pg_temp.confere((SELECT organization_id = org_a AND empresa_id = emp_a FROM public.projects WHERE id = proj_o), 'O2 ida: a obra segue na org A');
    -- a volta: obra e pedido levados para B pelo servidor, pedido aprovado lá, a tenta trazer a obra pela empresa
    UPDATE public.projects SET empresa_id = emp_b, organization_id = org_b WHERE id = proj_o;
    UPDATE public.purchase_orders SET organization_id = org_b WHERE id = o;
    PERFORM pg_temp.confere(pg_temp.st('purchase_orders', o) = 'PENDENTE/1/0', 'O2 volta: o pedido levado pelo servidor reabre na org B');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_orders', o)), 'ok:APROVADO', 'O2 volta: a aprova o pedido na org B (sem faixa)');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET name = name, empresa_id = %L, organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', emp_b, org_b, proj_o)),
        'ok:1', 'O2 volta: a salva a obra na org B (empresa e organização iguais)');
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET empresa_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', emp_a, proj_o)),
        '42501:ALCADA_NAO_PERMITE: obra com pedido ou solicitação aprovados%', 'O2 volta: a traz a obra com pedido aprovado na B para a org A pela empresa_id');
    PERFORM pg_temp.confere((SELECT organization_id = org_b FROM public.projects WHERE id = proj_o), 'O2 volta: a obra segue na org B');

    -- O4. obra com solicitação aprovada não muda de organização pela API
    -- Ida e volta pela empresa_id (projects_sync_org leva a organização): obra com empresa, pela API,
    -- não muda só a organization_id (aplicar_20271128990000, "a obra fica na organização da empresa").
    UPDATE pg_temp.fx SET v = proj_r WHERE k = 'proj';
    p := pg_temp.novo('purchase_requests', 1000);
    UPDATE pg_temp.fx SET v = proj WHERE k = 'proj';
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET empresa_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', emp_b, proj_r)),
        'ok:1', 'O4 obra com solicitação em RASCUNHO muda de organização pela API (livre, pela empresa_id)');
    PERFORM pg_temp.confere((SELECT organization_id = org_b FROM public.projects WHERE id = proj_r), 'O4 a obra foi para a org B junto com a empresa');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('purchase_requests', format('organization_id = %L', org_b), p)), 'ok:1', 'O4 a leva a solicitação para a org B');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.envia('purchase_requests', p)), 'ok:PENDENTE', 'O4 a envia a solicitação na org B');
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.aprova('purchase_requests', p)), 'ok:APROVADO', 'O4 a aprova a solicitação na org B (sem aprovador)');
    -- a volta pela empresa da org A: a empresa bate com a organização, quem recusa é a aprovação
    PERFORM pg_temp.da(pg_temp.au(a, format('WITH u AS (UPDATE public.projects SET empresa_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', emp_r, proj_r)),
        '42501:ALCADA_NAO_PERMITE: obra com pedido ou solicitação aprovados%', 'O4 a traz de volta para a org A (pela empresa_id) a obra com solicitação aprovada na B');
    PERFORM pg_temp.confere((SELECT organization_id = org_b FROM public.projects WHERE id = proj_r)
                            AND pg_temp.st('purchase_requests', p) = 'APROVADO/1/1', 'O4 obra e solicitação seguem na org B');
    PERFORM pg_temp.da(pg_temp.pg(format('WITH u AS (UPDATE public.projects SET organization_id = %L WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', org_a, proj_r)),
        'ok:%', 'O4 o servidor (postgres) muda a organização da obra com solicitação aprovada');
    PERFORM pg_temp.confere(NOT has_function_privilege('anon', 'public.fn_alcada_obra_tem_aprovacao(uuid)'::regprocedure, 'EXECUTE')
                            AND (SELECT prosecdef FROM pg_proc WHERE oid = 'public.fn_alcada_obra_tem_aprovacao(uuid)'::regprocedure)
                            AND (SELECT count(*) = 1 FROM pg_trigger tg WHERE tg.tgname = 'trg_alcada_guarda_obra'
                                   AND tg.tgrelid = 'public.projects'::regclass AND tg.tgattr = ''::int2vector),
        'fn_alcada_obra_tem_aprovacao: DEFINER, anon não executa; trg_alcada_guarda_obra sem lista de colunas');

    -- ── 7. regressão: títulos e a definição instalada ───────────────────────
    INSERT INTO public.internal_transactions (organization_id, source_system, transaction_date, due_date, amount, direction, description, status)
    VALUES (org_a, 'MANUAL', current_date, current_date + 30, 10000, 'DEBIT', 'TESTE ALCADA título', 'PENDING') RETURNING id INTO tit;
    PERFORM pg_temp.da(pg_temp.au(a, pg_temp.upd('internal_transactions', 'approval_status = ''APROVADO''', tit)), nega,
        'títulos: a grava APROVADO direto (PATCH) segue recusado');
    PERFORM pg_temp.confere((SELECT md5(pg_get_functiondef('public.fn_alcada_guarda()'::regprocedure))) IN ('0ff6119712b12c18420f4bddb1b0dbcc', '1a0020d41585a3ede238cc0f0da68ceb'),
        'fn_alcada_guarda é a desta migration (md5 0ff61197…) ou a dos retoques (aplicar_20271128990000, md5 1a0020d4…)');
    PERFORM pg_temp.confere((SELECT array_agg(c2.relname::text ORDER BY c2.relname) FROM pg_trigger tg JOIN pg_class c2 ON c2.oid = tg.tgrelid
                              WHERE tg.tgname = 'trg_alcada_guarda' AND NOT tg.tgisinternal)
                            = ARRAY['blueprint_snapshots', 'contracts', 'doc_gen_documentos', 'internal_transactions', 'process_instance_steps',
                                    'project_risks', 'purchase_orders', 'purchase_requests'],
        'trg_alcada_guarda nas 8 tabelas (as 6 + ofícios + títulos)');
    PERFORM pg_temp.confere((SELECT count(*) = 1 FROM pg_trigger tg WHERE tg.tgname = 'trg_alcada_guarda_processo'
                              AND tg.tgrelid = 'public.process_instances'::regclass),
        'trg_alcada_guarda_processo em process_instances');
    PERFORM pg_temp.confere(NOT has_function_privilege('anon', 'public.fn_alcada_guarda()'::regprocedure, 'EXECUTE')
                            AND NOT has_function_privilege('anon', 'public.fn_alcada_guarda_processo()'::regprocedure, 'EXECUTE')
                            AND NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.fn_alcada_guarda_processo()'::regprocedure),
        'fn_alcada_guarda e fn_alcada_guarda_processo: INVOKER, anon não executa');

    RAISE NOTICE 'TUDO OK';
END $$;

SELECT 'TUDO OK' AS resultado;
ROLLBACK;
