-- scripts/teste-recebimento-fvm.sql
-- Prova de supabase/migrations/aplicar_20271204910000_qualidade_fase3a_nucleo.sql
-- (Qualidade SiAC, fase 3a, Task 2 — docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md).
--
-- O núcleo é chamado COMO A EDGE CHAMA: por nome de parâmetro, com o ator explícito (p_ator),
-- sem sessão (a Edge roda como service_role; aqui, postgres — o dono do núcleo). As leituras e
-- a decisão do retido rodam com sessão real (request.jwt.claims + SET LOCAL ROLE authenticated).
--
-- O que se prova:
--   A. Compatibilidade: a chamada da Edge ANTIGA (sem p_nota, sem `qualidade`) grava pedido sem
--      marca como antes; em item marcado com material de ficha, é recusada (23514).
--   B. Material SEM ficha marcado no pedido: sem o lote da marca → 23514; com ele → passa (sem NF).
--   C. Material COM ficha: sem respostas → 23514; sem NF e sem "sem nota" → 23514; "sem nota" sem
--      justificativa → 23514; "não se aplica" sem observação → 23514; pelo LINK → 23514 com o motivo
--      exato (com a ficha preenchida E sem `qualidade` — o caminho real do celular, que nunca
--      manda a ficha); formato: posição negativa no pedido, id de material ou de item da ficha
--      fora do formato uuid → 23514 (não 22P02). Status × destino: retido fora de 'Parcial' →
--      23514; devolvido + retido em "+ outro lote" em 'Parcial' → grava; NC por lote reprovado
--      com fornecedor/organização/material, respostas com a cópia do item da ficha (só os
--      ativos), NF no recibo; reenvio com o mesmo receiptId → já existia, sem duplicar ficha,
--      resposta, NC nem divergência; devolvido sem reposição (fora de 'Parcial') sem a
--      divergência 'reprovado' → 23514; com ela → grava (divergência reprovado/Pendente) — e os
--      ids em MAIÚSCULAS valem (comparados como uuid).
--   D. Dois itens com o mesmo código, só o 2º marcado: a marca vale pelo índice.
--   E. Material de outro SGQ (pedido de org que não aponta para ele) → 42501.
--   F. Versão errada → CONFLICT e 0 linhas novas; retido → NC e fora do saldo; abrir mostra os lotes.
--   G. Decisão do retido: sem canReleaseQualitySystem → 42501; não membro da org do pedido → 42501;
--      aceitar sem restrição → 23514; aceitar o último retido com saldo zero → pedido Recebido
--      (versão +1); decidir de novo → 22023; superadmin (sem a permissão na org do material)
--      devolve com o pedido Entregue → vira saldo (pedido segue Entregue); devolver com o pedido
--      fechado (Divergência) → divergência reprovado/Pendente.
--   H. Abrir: controlledItemId, material, ficha (só ativos) para membro do SGQ; ficha_bloqueada
--      com o motivo para quem não é; pelo link, so_app_logado e sem a ficha; nota_sugerida pela
--      NF-e do pedido; materiais_do_sgq.
--   I. Painel e lista de NC: membro só da Alpa (SGQ) vê os recebimentos e as NCs da Garden (SPE
--      que aponta para ela); org que não aponta → fora; não membro do SGQ → 42501.
--   J. Catálogo: ACL e search_path das funções novas/recriadas; assinaturas antigas fora.
--
-- Personagens (contas reais, só leitura de auth.users; vínculos criados SÓ nesta transação):
--   A = a organização dona do SGQ (quality_settings.sgq_organization_id — a Alpa), G = a SPE que
--   aponta para ela (a Garden), N = uma organização que não aponta para ninguém;
--   c  — membro de G e N com Compras, e membro de A (sem canReleaseQualitySystem, depois com);
--   gm — membro só de G com Compras (não é do SGQ);
--   sa — membro só de A (o "membro só da Alpa");
--   fu — e-mail do fornecedor dos pedidos (não é membro de nada disso).
--
-- BEGIN … ROLLBACK: não grava nada. Resultado = UM SELECT (db query devolve só o último):
-- ordem | teste | ok | detalhe, e a linha final TUDO (ok = todos os casos ok).
--   npx supabase db query --linked -o table -f scripts/teste-recebimento-fvm.sql
-- Ensaio antes de aplicar: a migration (sem BEGIN;/COMMIT;/NOTIFY) no lugar da linha MIGRATION.
-- Regressão do recebimento: rodar também scripts/teste-recebimento-nucleo.sql e
-- scripts/teste-link-celular-recebimento.sql.

BEGIN;
-- MIGRATION

CREATE TEMP TABLE casos (ordem int, teste text, ok boolean, detalhe text);

CREATE FUNCTION pg_temp.caso(p_ordem int, p_teste text, p_ok boolean, p_detalhe text) RETURNS void
LANGUAGE sql AS $$
    INSERT INTO casos VALUES (p_ordem, p_teste, coalesce(p_ok, false), p_detalhe)
$$;

-- Roda p_sql como p_papel com as claims de p_user. Devolve 'ok:<resultado>' ou '<SQLSTATE>:<mensagem>'.
CREATE FUNCTION pg_temp.como(p_user uuid, p_papel text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
    PERFORM set_config('request.jwt.claims',
        CASE WHEN p_user IS NULL THEN json_build_object('role', p_papel)::text
             ELSE json_build_object('sub', p_user, 'email', (SELECT u.email FROM auth.users u WHERE u.id = p_user), 'role', p_papel)::text END,
        true);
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

-- Como postgres (o papel do núcleo; a Edge roda como service_role), sem claims; numa subtransação.
CREATE FUNCTION pg_temp.direto(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
    BEGIN
        EXECUTE p_sql INTO v;
        v := 'ok:' || coalesce(v, '<null>');
    EXCEPTION WHEN OTHERS THEN
        v := SQLSTATE || ':' || SQLERRM;
    END;
    RETURN v;
END $$;

-- 'ok:{…}' → jsonb; erro → NULL (sem abortar a prova).
CREATE FUNCTION pg_temp.j(p text) RETURNS jsonb LANGUAGE sql AS $$
    SELECT CASE WHEN p LIKE 'ok:{%' OR p LIKE 'ok:[%' THEN substr(p, 4)::jsonb END
$$;

-- Um lote da ficha (como a Edge nova manda em itens[].qualidade).
CREATE FUNCTION pg_temp.lote(p_mat uuid, p_lote text, p_qtd numeric, p_res text, p_rep numeric,
                             p_dest text, p_prob text, p_resps jsonb) RETURNS jsonb LANGUAGE sql AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'controlled_item_id', p_mat, 'lote', p_lote, 'sem_lote', p_lote IS NULL, 'quantidade', p_qtd,
        'ficha_resultado', p_res, 'quantidade_reprovada', p_rep, 'destino', p_dest, 'problema', p_prob,
        'respostas', p_resps))
$$;

-- Um item de p_itens (como a Edge manda; sem p_lotes = formato da Edge antiga).
CREATE FUNCTION pg_temp.item(p_idx int, p_code text, p_desc text, p_unit text, p_ped numeric, p_rec numeric,
                             p_issue text, p_lotes jsonb) RETURNS jsonb LANGUAGE sql AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'order_item_index', p_idx, 'order_item_code', p_code, 'description', p_desc, 'unit', p_unit,
        'quantity_ordered', p_ped, 'quantity_received', p_rec, 'issue', p_issue, 'qualidade', p_lotes))
$$;

DO $$
DECLARE
    a uuid; g uuid; o_n uuid; us uuid[]; c uuid; gm uuid; sa uuid; fu uuid;
    a_nome text; forn uuid; forn_nome text;
    obra_g uuid; obra_n uuid;
    tpl uuid; ci1 uuid; ci2 uuid; ci3 uuid; mat_f uuid; mat_s uuid;
    p0 uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid; p5 uuid; pn uuid;
    raw uuid; k text;
    r0 CONSTANT uuid := gen_random_uuid();
    r1 CONSTANT uuid := gen_random_uuid();
    r2 CONSTANT uuid := gen_random_uuid();
    r3 CONSTANT uuid := gen_random_uuid();
    r4 CONSTANT uuid := gen_random_uuid();
    r5 CONSTANT uuid := gen_random_uuid();
    r2b CONSTANT uuid := gen_random_uuid();
    rn uuid; rin uuid; wo_g uuid; wo_n uuid; nc_g uuid; nc_n uuid;
    q_dev uuid; q_ret2 uuid; q_ret3 uuid; q_ret4 uuid;
    v text; jj jsonb; n int; nc_antes int;
    resp_ok jsonb; resp_nc jsonb; resp_na jsonb; resp_nc_mai jsonb;
    it2 jsonb; it3 jsonb;
    nota CONSTANT jsonb := '{"nota_fiscal": "000123456"}';
    motivo_link CONSTANT text := 'Confira este material pelo app logado ou no computador';
    -- a Edge NOVA: por nome, com p_nota
    reg CONSTANT text := 'SELECT public._recebimento_registrar_core(p_ator => %L::uuid, p_order => %L::uuid, p_receipt => %L::uuid, '
                      || 'p_versao => %s, p_status => %L, p_status_pedido => %L, p_notas => NULL, p_photo_path => NULL, '
                      || 'p_itens => %L::jsonb, p_divergencias => %L::jsonb, p_relatorio => NULL, p_origem => %L, p_nota => %L::jsonb)::text';
    -- a Edge ANTIGA (publicada hoje): por nome, SEM p_nota
    antiga CONSTANT text := 'SELECT public._recebimento_registrar_core(p_ator => %L::uuid, p_order => %L::uuid, p_receipt => %L::uuid, '
                         || 'p_versao => %s, p_status => %L, p_status_pedido => %L, p_notas => NULL, p_photo_path => NULL, '
                         || 'p_itens => %L::jsonb, p_divergencias => %L::jsonb, p_relatorio => NULL, p_origem => %L)::text';
    sql_decidir CONSTANT text := 'SELECT public.quality_decidir_retido(%L::uuid, %L, %L)::text';
BEGIN
    -- ── fixtures (como postgres) ─────────────────────────────────────────────
    SELECT s.sgq_organization_id, s.organization_id INTO a, g
      FROM public.quality_settings s WHERE s.sgq_organization_id IS NOT NULL
     ORDER BY s.organization_id LIMIT 1;
    SELECT o.id INTO o_n FROM public.organizations o
     WHERE o.id NOT IN (a, g)
       AND NOT EXISTS (SELECT 1 FROM public.quality_settings s WHERE s.organization_id = o.id AND s.sgq_organization_id IS NOT NULL)
     ORDER BY o.id LIMIT 1;
    SELECT array_agg(x.id ORDER BY x.id) INTO us
      FROM (SELECT au.id FROM auth.users au
             WHERE au.email IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM public.superadmins sa2 WHERE sa2.email = lower(au.email))
               AND NOT public.is_org_member_de(au.id, a)
               AND NOT public.is_org_member_de(au.id, g)
               AND NOT public.is_org_member_de(au.id, o_n)
             ORDER BY au.id LIMIT 4) x;
    IF a IS NULL OR g IS NULL OR o_n IS NULL OR coalesce(cardinality(us), 0) < 4 THEN
        RAISE EXCEPTION 'massa: SGQ com SPE apontando (A, G), uma 3ª org (N) e 4 contas fora das três';
    END IF;
    c := us[1]; gm := us[2]; sa := us[3]; fu := us[4];
    SELECT o.name INTO a_nome FROM public.organizations o WHERE o.id = a;

    INSERT INTO public.organization_members (organization_id, user_id, email, role, permissions)
    SELECT x.org, x.u, (SELECT email FROM auth.users WHERE id = x.u), 'member', x.perms
      FROM (VALUES (g, c, '{"canViewOrders": true}'::jsonb),
                   (a, c, '{}'::jsonb),
                   (o_n, c, '{"canViewOrders": true}'::jsonb),
                   (g, gm, '{"canViewOrders": true}'::jsonb),
                   (a, sa, '{"canReleaseQualitySystem": true}'::jsonb)) AS x(org, u, perms);

    INSERT INTO public.projects (name, user_id, organization_id, settings)
    VALUES ('TFVM obra G', c, g, jsonb_build_object('classification', 'OBRA', 'organizationId', g, 'obraStatus', 'Em andamento'))
    RETURNING id INTO obra_g;
    INSERT INTO public.projects (name, user_id, organization_id, settings)
    VALUES ('TFVM obra N', c, o_n, jsonb_build_object('classification', 'OBRA', 'organizationId', o_n, 'obraStatus', 'Em andamento'))
    RETURNING id INTO obra_n;
    -- suppliers.email é único: reaproveita o cadastro que já tiver o e-mail de fu.
    SELECT s.id INTO forn FROM public.suppliers s WHERE lower(s.email) = (SELECT lower(email) FROM auth.users WHERE id = fu) LIMIT 1;
    IF forn IS NULL THEN
        INSERT INTO public.suppliers (name, organization_id, email)
        VALUES ('TFVM fornecedor', g, (SELECT email FROM auth.users WHERE id = fu)) RETURNING id INTO forn;
    END IF;
    SELECT s.name INTO forn_nome FROM public.suppliers s WHERE s.id = forn;

    -- Ficha do material (do SGQ = A): 2 itens ativos + 1 desativado.
    INSERT INTO public.oe_checklist_templates (org_id, name) VALUES (a, 'TFVM ficha do bloco') RETURNING id INTO tpl;
    INSERT INTO public.oe_checklist_items (template_id, description, criterio, metodo, sort_order)
    VALUES (tpl, 'Dimensões', '±3 mm', 'Trena, 5 por lote', 1) RETURNING id INTO ci1;
    INSERT INTO public.oe_checklist_items (template_id, description, criterio, metodo, sort_order)
    VALUES (tpl, 'Trincas', 'Sem trincas', 'Visual', 2) RETURNING id INTO ci2;
    INSERT INTO public.oe_checklist_items (template_id, description, criterio, metodo, sort_order, ativo)
    VALUES (tpl, 'Item desativado', 'x', 'x', 3, false) RETURNING id INTO ci3;
    INSERT INTO public.quality_controlled_items (organization_id, tipo, nome, origem, checklist_template_id)
    VALUES (a, 'MATERIAL', 'TFVM Bloco cerâmico', 'PROPRIO', tpl) RETURNING id INTO mat_f;
    INSERT INTO public.quality_controlled_items (organization_id, tipo, nome, origem)
    VALUES (a, 'MATERIAL', 'TFVM Areia', 'PROPRIO') RETURNING id INTO mat_s;

    resp_ok := jsonb_build_array(jsonb_build_object('checklist_item_id', ci1, 'response_status', 'conforme'),
                                 jsonb_build_object('checklist_item_id', ci2, 'response_status', 'conforme'));
    resp_nc := jsonb_build_array(jsonb_build_object('checklist_item_id', ci1, 'response_status', 'conforme'),
                                 jsonb_build_object('checklist_item_id', ci2, 'response_status', 'nao_conforme', 'notes', 'trincas'));
    -- as mesmas respostas do reprovado, com os ids em MAIÚSCULAS (o núcleo compara como uuid)
    resp_nc_mai := jsonb_build_array(jsonb_build_object('checklist_item_id', upper(ci1::text), 'response_status', 'conforme'),
                                     jsonb_build_object('checklist_item_id', upper(ci2::text), 'response_status', 'nao_conforme', 'notes', 'quebrado'));
    resp_na := jsonb_build_array(jsonb_build_object('checklist_item_id', ci1, 'response_status', 'nao_aplicavel'),
                                 jsonb_build_object('checklist_item_id', ci2, 'response_status', 'conforme'));

    -- Pedidos da Garden (CIF "Em Trânsito", versão 1) e um da N.
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TFVM-0', obra_g, forn, g, 'Em Trânsito',
            '[{"code": "X1", "description": "Brita", "unit": "m3", "quantity": 2}]', 1) RETURNING id INTO p0;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TFVM-1', obra_g, forn, g, 'Em Trânsito',
            jsonb_build_array(jsonb_build_object('code', 'A1', 'description', 'Areia', 'unit', 'm3', 'quantity', 3, 'controlledItemId', mat_s)), 1)
    RETURNING id INTO p1;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TFVM-2', obra_g, forn, g, 'Em Trânsito',
            jsonb_build_array(jsonb_build_object('code', 'B1', 'description', 'Bloco', 'unit', 'un', 'quantity', 10, 'controlledItemId', mat_f)), 1)
    RETURNING id INTO p2;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TFVM-3', obra_g, forn, g, 'Em Trânsito',
            jsonb_build_array(jsonb_build_object('code', 'B1', 'description', 'Bloco', 'unit', 'un', 'quantity', 100, 'controlledItemId', mat_f),
                              jsonb_build_object('code', 'P1', 'description', 'Prego', 'unit', 'kg', 'quantity', 5)), 1)
    RETURNING id INTO p3;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TFVM-4', obra_g, forn, g, 'Em Trânsito',
            jsonb_build_array(jsonb_build_object('code', 'B1', 'description', 'Bloco', 'unit', 'un', 'quantity', 50, 'controlledItemId', mat_f)), 1)
    RETURNING id INTO p4;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TFVM-5', obra_g, forn, g, 'Em Trânsito',
            jsonb_build_array(jsonb_build_object('code', 'A1', 'description', 'Areia', 'unit', 'm3', 'quantity', 3),
                              jsonb_build_object('code', 'A1', 'description', 'Areia', 'unit', 'm3', 'quantity', 3, 'controlledItemId', mat_s)), 1)
    RETURNING id INTO p5;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TFVM-N', obra_n, forn, o_n, 'Em Trânsito',
            '[{"code": "B1", "description": "Bloco", "unit": "un", "quantity": 1}]', 1) RETURNING id INTO pn;

    -- NF-e ligada ao pedido 2 (número 000123456 nas posições 26–34 da chave).
    k := '3526121234567800019955001' || '000123456' || '1' || lpad((floor(random() * 1e8))::bigint::text, 8, '0') || '7';
    INSERT INTO public.raw_documents (organization_id, access_key, source_hash, file_path, upload_user_id)
    VALUES (g, k, md5(random()::text || clock_timestamp()::text), 'tfvm/nfe.xml', c) RETURNING id INTO raw;
    INSERT INTO public.nfe_invoices (organization_id, raw_document_id, access_key, issuer_name, issuer_cnpj, issue_date, total_value, purchase_order_id)
    VALUES (g, raw, k, 'TFVM Fornecedor', '12345678000199', current_date, 100, p2);

    -- ── H. Abrir (antes de receber) ─────────────────────────────────────────
    v := pg_temp.como(c, 'authenticated', format('SELECT public.recebimento_abrir(%L::uuid)::text', p2));
    jj := pg_temp.j(v);
    PERFORM pg_temp.caso(80, 'abrir (membro do SGQ): marca, material com ficha (só itens ativos), sem bloqueio',
        jj -> 'itens' -> 0 ->> 'controlledItemId' = mat_f::text
        AND (jj -> 'itens' -> 0 -> 'material' ->> 'tem_ficha') = 'true'
        AND jsonb_array_length(jj -> 'itens' -> 0 -> 'material' -> 'ficha') = 2
        AND (jj -> 'itens' -> 0 -> 'material' -> 'ficha' -> 0 ->> 'criterio') = '±3 mm'
        AND NOT (jj -> 'itens' -> 0 -> 'material' -> 'ficha') @> jsonb_build_array(jsonb_build_object('id', ci3))
        AND (jj -> 'itens' -> 0 ->> 'ficha_bloqueada') IS NULL
        AND (jj -> 'itens' -> 0 ->> 'so_app_logado') = 'false', left(v, 300));
    PERFORM pg_temp.caso(81, 'abrir: nota_sugerida pela NF-e do pedido; materiais_do_sgq com os dois materiais',
        jj ->> 'nota_sugerida' = '000123456'
        AND jj -> 'materiais_do_sgq' @> jsonb_build_array(jsonb_build_object('id', mat_f, 'tem_ficha', true))
        AND jj -> 'materiais_do_sgq' @> jsonb_build_array(jsonb_build_object('id', mat_s, 'tem_ficha', false)),
        coalesce(jj ->> 'nota_sugerida', '<sem nota>'));
    v := pg_temp.como(gm, 'authenticated', format('SELECT public.recebimento_abrir(%L::uuid)::text', p2));
    jj := pg_temp.j(v);
    PERFORM pg_temp.caso(82, 'abrir (não membro do SGQ): ficha_bloqueada com o motivo, sem os itens da ficha',
        (jj -> 'itens' -> 0 ->> 'ficha_bloqueada') = 'A ficha é do sistema da qualidade da ' || a_nome || ' — peça acesso a ela'
        AND (jj -> 'itens' -> 0 -> 'material' ->> 'ficha') IS NULL
        AND (jj -> 'itens' -> 0 -> 'material' ->> 'nome') = 'TFVM Bloco cerâmico', left(v, 300));
    v := pg_temp.direto(format('SELECT public._recebimento_abrir_de(%L::uuid, %L::uuid, true)::text', c, p2));
    jj := pg_temp.j(v);
    PERFORM pg_temp.caso(83, 'abrir pelo link: item com ficha vem com so_app_logado e sem a ficha',
        (jj -> 'itens' -> 0 ->> 'so_app_logado') = 'true' AND (jj -> 'itens' -> 0 -> 'material' ->> 'ficha') IS NULL, left(v, 300));
    v := pg_temp.direto(format('SELECT public._recebimento_abrir_de(%L::uuid, %L::uuid, true)::text', c, p1));
    jj := pg_temp.j(v);
    PERFORM pg_temp.caso(84, 'abrir pelo link: material SEM ficha não é só do app logado',
        (jj -> 'itens' -> 0 ->> 'so_app_logado') = 'false' AND (jj -> 'itens' -> 0 ->> 'controlledItemId') = mat_s::text, left(v, 300));

    -- ── A. Compatibilidade com a Edge antiga ────────────────────────────────
    v := pg_temp.direto(format(antiga, c, p0, r0, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'X1', 'Brita', 'm3', 2, 2, NULL, NULL)), '[]', 'APP'));
    PERFORM pg_temp.caso(1, 'Edge antiga (sem p_nota, sem qualidade), pedido sem marca → grava como antes',
        (pg_temp.j(v) ->> 'versao') = '2'
        AND (SELECT r.nota_fiscal IS NULL AND NOT r.sem_nota AND r.received_by = c FROM public.purchase_receipts r WHERE r.id = r0)
        AND NOT EXISTS (SELECT 1 FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
                         WHERE i.receipt_id = r0)
        AND (SELECT status = 'Recebido' FROM public.purchase_orders WHERE id = p0), v);
    v := pg_temp.direto(format(antiga, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL, NULL)), '[]', 'APP'));
    PERFORM pg_temp.caso(2, 'Edge antiga em item marcado com material de ficha → 23514',
        v LIKE '23514:Item marcado como material controlado no pedido%', v);

    -- ── B. Material sem ficha, marcado no pedido ────────────────────────────
    v := pg_temp.direto(format(reg, c, p1, r1, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'A1', 'Areia', 'm3', 3, 3, NULL, NULL)), '[]', 'APP', NULL));
    PERFORM pg_temp.caso(10, 'item marcado no pedido conferido sem ficha (sem o lote da marca) → 23514',
        v LIKE '23514:Item marcado como material controlado no pedido%', v);
    v := pg_temp.direto(format(reg, c, p1, r1, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'A1', 'Areia', 'm3', 3, 3, NULL,
                jsonb_build_array(pg_temp.lote(mat_s, NULL, 3, 'sem_ficha', NULL, NULL, NULL, NULL)))), '[]', 'APP', NULL));
    PERFORM pg_temp.caso(11, 'material sem ficha marcado → passa, sem NF, só a marca',
        (pg_temp.j(v) ->> 'versao') = '2'
        AND (SELECT count(*) = 1 AND bool_and(q.ficha_resultado = 'sem_ficha' AND q.controlled_item_id = mat_s
                                              AND q.organization_id = g AND q.respondido_por = c)
               FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
              WHERE i.receipt_id = r1)
        AND NOT EXISTS (SELECT 1 FROM public.non_conformances nc JOIN public.purchase_receipt_item_quality q ON q.id = nc.receipt_quality_id
                          JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id WHERE i.receipt_id = r1), v);

    -- ── C. Material com ficha ───────────────────────────────────────────────
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, 'L-1', 10, 'aprovado', NULL, NULL, NULL, '[]')))), '[]', 'APP', nota));
    PERFORM pg_temp.caso(20, 'com ficha e sem respostas → 23514', v LIKE '23514:Responda todos os itens da ficha%', v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, 'L-1', 10, 'aprovado', NULL, NULL, NULL, resp_ok)))), '[]', 'APP', NULL));
    PERFORM pg_temp.caso(21, 'com ficha, sem NF e sem "sem nota fiscal" → 23514', v LIKE '23514:Informe o número da nota fiscal%', v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, 'L-1', 10, 'aprovado', NULL, NULL, NULL, resp_ok)))), '[]', 'APP',
            '{"sem_nota": true}'));
    PERFORM pg_temp.caso(22, '"sem nota fiscal" sem justificativa → 23514', v LIKE '23514:Sem nota fiscal%', v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, 'L-1', 10, 'aprovado', NULL, NULL, NULL, resp_na)))), '[]', 'APP', nota));
    PERFORM pg_temp.caso(23, '"não se aplica" sem observação → 23514', v LIKE '23514:Ficha do item 1%não se aplica%', v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, NULL, 10, 'aprovado', NULL, NULL, NULL, resp_ok)
                                  - 'sem_lote'::text))), '[]', 'APP', nota));
    PERFORM pg_temp.caso(24, 'ficha sem lote nem "a granel" → 23514', v LIKE '23514:Informe o lote%', v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, 'L-1', 10, 'aprovado', NULL, NULL, NULL, resp_ok)))), '[]', 'LINK', nota));
    PERFORM pg_temp.caso(25, 'pelo LINK, item com ficha → 23514 com o motivo exato', v = '23514:' || motivo_link, v);
    -- O caminho REAL do link: abrir devolve so_app_logado sem a ficha, o celular manda o item sem `qualidade`.
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL, NULL)), '[]', 'LINK', NULL));
    PERFORM pg_temp.caso(19, 'pelo LINK, item marcado com material de ficha SEM `qualidade` → 23514 com o motivo exato',
        v = '23514:' || motivo_link, v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(-1, 'B1', 'Bloco', 'un', 10, 10, NULL, NULL)), '[]', 'APP', nota));
    PERFORM pg_temp.caso(16, 'posição negativa no pedido (jsonb -> -1 = último item) → 23514',
        v LIKE '23514:Item 1 da conferência com posição inválida no pedido%', v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(jsonb_set(pg_temp.lote(mat_f, 'L-1', 10, 'aprovado', NULL, NULL, NULL, resp_ok),
                                            '{controlled_item_id}', '"não-é-uuid"'))))), '[]', 'APP', nota));
    PERFORM pg_temp.caso(17, 'id de material fora do formato uuid → 23514 (não 22P02)',
        v LIKE '23514:Material controlado inválido%', v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, 'L-1', 10, 'aprovado', NULL, NULL, NULL,
                    jsonb_build_array(jsonb_build_object('checklist_item_id', ci1, 'response_status', 'conforme'),
                                      jsonb_build_object('checklist_item_id', 'x', 'response_status', 'conforme')))))),
            '[]', 'APP', nota));
    PERFORM pg_temp.caso(18, 'id de item da ficha fora do formato uuid → 23514 (não 22P02)',
        v LIKE '23514:Item da ficha de verificação inválido%', v);
    PERFORM pg_temp.caso(26, 'as recusas não deixaram recibo nem mudaram a versão do pedido',
        NOT EXISTS (SELECT 1 FROM public.purchase_receipts WHERE order_id = p2)
        AND (SELECT version FROM public.purchase_orders WHERE id = p2) = 1, NULL);

    -- devolvido (L-1) + retido em "+ outro lote" (L-2). Retido pendente ⇒ a conferência é Parcial.
    it2 := pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 10, 'reprovado', jsonb_build_array(
               pg_temp.lote(mat_f, 'L-1', 6, 'reprovado', 2, 'devolvido', 'Blocos trincados', resp_nc),
               pg_temp.lote(mat_f, 'L-2', 4, 'reprovado', 1, 'retido', 'Bloco lascado', resp_nc)));
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Divergência', 'Divergência', jsonb_build_array(it2),
            '[{"order_item_code": "B1", "description": "Bloco", "unit": "un", "issue": "reprovado", "quantity": 2, "notes": "Blocos trincados"}]',
            'APP', nota));
    PERFORM pg_temp.caso(27, 'retido pendente numa conferência que não é Parcial → 23514 (sem gravar)',
        v LIKE '23514:Material retido aguardando decisão no item 1%Parcial%'
        AND NOT EXISTS (SELECT 1 FROM public.purchase_receipts WHERE id = r2), v);
    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Parcial', 'Entregue', jsonb_build_array(it2),
            '[{"order_item_code": "B1", "description": "Bloco", "unit": "un", "issue": "reprovado", "quantity": 2, "notes": "Blocos trincados"}]',
            'APP', nota));
    PERFORM pg_temp.caso(28, 'devolvido + retido em outro lote, conferência Parcial → grava (versão 2, pedido Entregue, a divergência enviada fica)',
        (pg_temp.j(v) ->> 'versao') = '2' AND (SELECT status FROM public.purchase_orders WHERE id = p2) = 'Entregue'
        AND (SELECT count(*) = 1 AND bool_and(d.issue = 'reprovado' AND d.status = 'Pendente' AND d.receipt_id = r2)
               FROM public.purchase_discrepancies d WHERE d.order_id = p2), v);
    SELECT q.id INTO q_dev FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
     WHERE i.receipt_id = r2 AND q.lote = 'L-1';
    SELECT q.id INTO q_ret2 FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
     WHERE i.receipt_id = r2 AND q.lote = 'L-2';
    SELECT format('n=%s forn=%s org=%s mat=%s desc=%s sev=%s st=%s',
                  count(*), count(*) FILTER (WHERE nc.supplier_id = forn), count(*) FILTER (WHERE nc.organization_id = g),
                  count(*) FILTER (WHERE nc.controlled_item_id = mat_f),
                  count(*) FILTER (WHERE nc.receipt_quality_id = q_dev AND nc.description = 'Blocos trincados'),
                  count(*) FILTER (WHERE nc.severity = 'moderate'), count(*) FILTER (WHERE nc.status = 'open'))
      INTO v FROM public.non_conformances nc WHERE nc.receipt_quality_id IN (q_dev, q_ret2);
    PERFORM pg_temp.caso(29, 'NC por lote reprovado (devolvido e retido), com fornecedor, organização e material',
        v = 'n=2 forn=2 org=2 mat=2 desc=1 sev=2 st=2', v);
    SELECT format('lotes=%s org=%s resp=%s retido=%s respostas=%s criterio=%s desativado=%s',
                  (SELECT count(*) FROM public.purchase_receipt_item_quality q WHERE q.id IN (q_dev, q_ret2)),
                  (SELECT count(*) FROM public.purchase_receipt_item_quality q WHERE q.id IN (q_dev, q_ret2) AND q.organization_id = g),
                  (SELECT count(*) FROM public.purchase_receipt_item_quality q WHERE q.id IN (q_dev, q_ret2) AND q.respondido_por = c),
                  (SELECT count(*) FROM public.purchase_receipt_item_quality q WHERE q.id = q_ret2 AND q.destino = 'retido' AND q.decidido_por IS NULL),
                  (SELECT count(*) FROM public.purchase_receipt_item_checks ck WHERE ck.quality_id IN (q_dev, q_ret2)),
                  (SELECT count(*) FROM public.purchase_receipt_item_checks ck WHERE ck.quality_id IN (q_dev, q_ret2)
                                                                                AND ck.checklist_item_id = ci1 AND ck.item_criterio = '±3 mm'
                                                                                AND ck.item_metodo = 'Trena, 5 por lote'),
                  (SELECT count(*) FROM public.purchase_receipt_item_checks ck WHERE ck.checklist_item_id = ci3))
      INTO v;
    PERFORM pg_temp.caso(30, 'linhas de qualidade (org do pedido, quem respondeu) e respostas com a cópia do item ativo',
        v = 'lotes=2 org=2 resp=2 retido=1 respostas=4 criterio=2 desativado=0', v);
    PERFORM pg_temp.caso(31, 'NF, autor e origem no recibo',
        (SELECT r.nota_fiscal = '000123456' AND NOT r.sem_nota AND r.received_by = c AND r.origem = 'APP'
           FROM public.purchase_receipts r WHERE r.id = r2), NULL);

    v := pg_temp.direto(format(reg, c, p2, r2, 1, 'Parcial', 'Entregue', jsonb_build_array(it2),
            '[{"order_item_code": "B1", "description": "Bloco", "unit": "un", "issue": "reprovado", "quantity": 2, "notes": "Blocos trincados"}]',
            'APP', nota));
    PERFORM pg_temp.caso(32, 'reenvio com o mesmo receiptId → já existia (versão 2), sem duplicar',
        (pg_temp.j(v) ->> 'ja_existia') = 'true' AND (pg_temp.j(v) ->> 'versao') = '2'
        AND (SELECT count(*) FROM public.purchase_receipts WHERE order_id = p2) = 1
        AND (SELECT count(*) FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
               JOIN public.purchase_receipts r ON r.id = i.receipt_id WHERE r.order_id = p2) = 2
        AND (SELECT count(*) FROM public.purchase_receipt_item_checks ck WHERE ck.quality_id IN (q_dev, q_ret2)) = 4
        AND (SELECT count(*) FROM public.non_conformances nc WHERE nc.receipt_quality_id IN (q_dev, q_ret2)) = 2
        AND (SELECT count(*) FROM public.purchase_discrepancies WHERE order_id = p2) = 1, v);

    -- 2ª conferência do pedido 2 (o resto): devolvido SEM reposição ⇒ status ≠ Parcial ⇒ a
    -- divergência 'reprovado' do item tem de vir. Ids do material e das respostas em MAIÚSCULAS.
    v := pg_temp.direto(format(reg, c, p2, r2b, 2, 'Divergência', 'Divergência',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 2, 'reprovado', jsonb_build_array(
                jsonb_set(pg_temp.lote(mat_f, 'L-3', 2, 'reprovado', 1, 'devolvido', 'Bloco quebrado', resp_nc_mai),
                          '{controlled_item_id}', to_jsonb(upper(mat_f::text)))))),
            '[{"order_item_code": "B1", "description": "Bloco", "unit": "un", "issue": "faltando", "quantity": 1}]', 'APP', nota));
    PERFORM pg_temp.caso(33, 'devolvido sem reposição (Divergência) sem a divergência reprovado do item → 23514 (sem gravar)',
        v LIKE '23514:Material devolvido no item 1%divergência "reprovado"%'
        AND NOT EXISTS (SELECT 1 FROM public.purchase_receipts WHERE id = r2b), v);
    v := pg_temp.direto(format(reg, c, p2, r2b, 2, 'Divergência', 'Divergência',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 10, 2, 'reprovado', jsonb_build_array(
                jsonb_set(pg_temp.lote(mat_f, 'L-3', 2, 'reprovado', 1, 'devolvido', 'Bloco quebrado', resp_nc_mai),
                          '{controlled_item_id}', to_jsonb(upper(mat_f::text)))))),
            '[{"order_item_code": "B1", "description": "Bloco", "unit": "un", "issue": "reprovado", "quantity": 1, "notes": "Bloco quebrado"}]',
            'APP', nota));
    PERFORM pg_temp.caso(34, 'devolvido sem reposição com a divergência reprovado → grava (pedido Divergência, versão 3; ids em maiúsculas valem)',
        (pg_temp.j(v) ->> 'versao') = '3' AND (SELECT status FROM public.purchase_orders WHERE id = p2) = 'Divergência'
        AND EXISTS (SELECT 1 FROM public.purchase_discrepancies d WHERE d.receipt_id = r2b AND d.issue = 'reprovado'
                     AND d.status = 'Pendente' AND d.quantity = 1)
        AND (SELECT count(*) FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
              WHERE i.receipt_id = r2b AND q.controlled_item_id = mat_f AND q.destino = 'devolvido') = 1
        AND (SELECT count(*) FROM public.purchase_receipt_item_checks ck JOIN public.purchase_receipt_item_quality q ON q.id = ck.quality_id
               JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
              WHERE i.receipt_id = r2b AND ck.checklist_item_id IN (ci1, ci2)) = 2, v);

    -- ── D. Dois itens com o mesmo código, só o 2º marcado ───────────────────
    v := pg_temp.direto(format(reg, c, p5, r5, 1, 'Recebido', 'Recebido',
            jsonb_build_array(
                pg_temp.item(0, 'A1', 'Areia', 'm3', 3, 3, NULL,
                    jsonb_build_array(pg_temp.lote(mat_s, NULL, 3, 'sem_ficha', NULL, NULL, NULL, NULL))),
                pg_temp.item(1, 'A1', 'Areia', 'm3', 3, 3, NULL, NULL)), '[]', 'APP', NULL));
    PERFORM pg_temp.caso(40, 'mesmo código: a marca do 2º item não se cumpre com a ficha no 1º → 23514 (item 2)',
        v LIKE '23514:Item marcado como material controlado no pedido: confira o item 2%', v);
    v := pg_temp.direto(format(reg, c, p5, r5, 1, 'Recebido', 'Recebido',
            jsonb_build_array(
                pg_temp.item(0, 'A1', 'Areia', 'm3', 3, 3, NULL, NULL),
                pg_temp.item(1, 'A1', 'Areia', 'm3', 3, 3, NULL,
                    jsonb_build_array(pg_temp.lote(mat_s, NULL, 3, 'sem_ficha', NULL, NULL, NULL, NULL)))), '[]', 'APP', NULL));
    PERFORM pg_temp.caso(41, 'mesmo código: a ficha no índice certo (2º) passa e fica no item de índice 1',
        v LIKE 'ok:%'
        AND (SELECT array_agg(i.order_item_index) FROM public.purchase_receipt_item_quality q
               JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id WHERE i.receipt_id = r5) = ARRAY[1], v);

    -- ── E. Material de outro SGQ ────────────────────────────────────────────
    v := pg_temp.direto(format(reg, c, pn, gen_random_uuid(), 1, 'Recebido', 'Recebido',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 1, 1, NULL,
                jsonb_build_array(pg_temp.lote(mat_f, 'L-N', 1, 'aprovado', NULL, NULL, NULL, resp_ok)))), '[]', 'APP', nota));
    PERFORM pg_temp.caso(45, 'material que não é do SGQ da organização do pedido → 42501',
        v LIKE '42501:O material controlado%', v);

    -- ── F. Conflito, retido fora do saldo ───────────────────────────────────
    it3 := pg_temp.item(0, 'B1', 'Bloco', 'un', 100, 100, NULL, jsonb_build_array(
               pg_temp.lote(mat_f, 'L-7', 100, 'reprovado', 10, 'retido', 'Blocos lascados', resp_nc)));
    SELECT count(*) INTO nc_antes FROM public.non_conformances WHERE receipt_quality_id IS NOT NULL;
    v := pg_temp.direto(format(reg, c, p3, r3, 0, 'Parcial', 'Entregue',
            jsonb_build_array(it3, pg_temp.item(1, 'P1', 'Prego', 'kg', 5, 5, NULL, NULL)), '[]', 'APP',
            '{"nota_fiscal": "000777"}'));
    PERFORM pg_temp.caso(50, 'versão errada → CONFLICT (40001)', v LIKE '40001:CONFLICT%', v);
    PERFORM pg_temp.caso(51, 'o CONFLICT não deixou recibo, ficha nem NC',
        NOT EXISTS (SELECT 1 FROM public.purchase_receipts WHERE order_id = p3)
        AND (SELECT count(*) FROM public.non_conformances WHERE receipt_quality_id IS NOT NULL) = nc_antes, NULL);
    v := pg_temp.direto(format(reg, c, p3, r3, 1, 'Parcial', 'Entregue',
            jsonb_build_array(it3, pg_temp.item(1, 'P1', 'Prego', 'kg', 5, 5, NULL, NULL)), '[]', 'APP',
            '{"nota_fiscal": "000777"}'));
    SELECT q.id INTO q_ret3 FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
     WHERE i.receipt_id = r3;
    PERFORM pg_temp.caso(52, 'retido → conferência Parcial (pedido Entregue, versão 2) e NC',
        (pg_temp.j(v) ->> 'versao') = '2' AND (SELECT status FROM public.purchase_orders WHERE id = p3) = 'Entregue'
        AND EXISTS (SELECT 1 FROM public.non_conformances nc WHERE nc.receipt_quality_id = q_ret3 AND nc.supplier_id = forn), v);
    SELECT string_agg(format('%s:%s/%s/%s', s.indice, s.conta, s.retido, s.saldo), ' ' ORDER BY s.indice) INTO v
      FROM public._recebimento_saldo_do_pedido(p3) s;
    PERFORM pg_temp.caso(53, 'retido fora do saldo e fora do que conta (por item — indice:conta/retido/saldo)',
        (SELECT count(*) = 2
                AND bool_and(CASE s.indice WHEN 0 THEN s.conta = 90 AND s.retido = 10 AND s.saldo = 0
                                           WHEN 1 THEN s.conta = 5 AND s.retido = 0 AND s.saldo = 0 END)
           FROM public._recebimento_saldo_do_pedido(p3) s), v);
    v := pg_temp.como(c, 'authenticated', format('SELECT public.recebimento_abrir(%L::uuid)::text', p3));
    jj := pg_temp.j(v);
    PERFORM pg_temp.caso(54, 'abrir mostra a NF e os lotes da conferência anterior (destino retido)',
        (jj -> 'conferencias' -> 0 ->> 'nota_fiscal') = '000777'
        AND (jj -> 'conferencias' -> 0 -> 'itens' -> 0 -> 'lotes' -> 0 ->> 'destino') = 'retido'
        AND (jj -> 'conferencias' -> 0 -> 'itens' -> 0 -> 'lotes' -> 0 ->> 'quantidade_reprovada')::numeric = 10, left(v, 300));

    -- ── G. Decisão do retido ────────────────────────────────────────────────
    v := pg_temp.como(c, 'authenticated', format(sql_decidir, q_ret3, 'aceito_restricao', 'Só em alvenaria de vedação'));
    PERFORM pg_temp.caso(60, 'decidir sem canReleaseQualitySystem → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(sa, 'authenticated', format(sql_decidir, q_ret3, 'aceito_restricao', 'Só em alvenaria de vedação'));
    PERFORM pg_temp.caso(61, 'decidir sendo do SGQ (com a permissão) mas não membro da org do pedido → 42501',
        v LIKE '42501:Material não encontrado ou sem permissão%', v);
    UPDATE public.organization_members SET permissions = coalesce(permissions, '{}'::jsonb) || '{"canReleaseQualitySystem": true}'
     WHERE organization_id = a AND user_id = c;
    v := pg_temp.como(c, 'authenticated', format(sql_decidir, q_ret3, 'aceito_restricao', '  '));
    PERFORM pg_temp.caso(62, 'aceitar com restrição sem a restrição → 23514', v LIKE '23514:%', v);
    v := pg_temp.como(c, 'authenticated', format(sql_decidir, q_ret3, 'aceito_restricao', 'Só em alvenaria de vedação'));
    PERFORM pg_temp.caso(63, 'aceitar o último retido com saldo zero → pedido Recebido, versão +1, decisão com autor',
        v LIKE 'ok:%'
        AND (SELECT status = 'Recebido' AND version = 3 FROM public.purchase_orders WHERE id = p3)
        AND (SELECT destino = 'aceito_restricao' AND restricao = 'Só em alvenaria de vedação' AND decidido_por = c AND decidido_em IS NOT NULL
               FROM public.purchase_receipt_item_quality WHERE id = q_ret3), v);
    v := pg_temp.como(c, 'authenticated', format(sql_decidir, q_ret3, 'devolvido', NULL));
    PERFORM pg_temp.caso(64, 'decidir de novo → 22023', v LIKE '22023:%', v);

    -- devolver com o pedido aberto (Entregue) → vira saldo
    v := pg_temp.direto(format(reg, c, p4, r4, 1, 'Parcial', 'Entregue',
            jsonb_build_array(pg_temp.item(0, 'B1', 'Bloco', 'un', 50, 50, NULL, jsonb_build_array(
                pg_temp.lote(mat_f, 'L-9', 50, 'reprovado', 5, 'retido', 'Blocos com dimensão fora', resp_nc)))), '[]', 'APP', nota));
    SELECT q.id INTO q_ret4 FROM public.purchase_receipt_item_quality q JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
     WHERE i.receipt_id = r4;
    -- gm: membro só de G, SEM canReleaseQualitySystem em A — decide por ser superadmin (só aqui).
    v := v || ' / ' || pg_temp.como(gm, 'authenticated', format(sql_decidir, q_ret4, 'devolvido', NULL));
    INSERT INTO public.superadmins (email) SELECT lower(email) FROM auth.users WHERE id = gm;
    v := v || ' / ' || pg_temp.como(gm, 'authenticated', format(sql_decidir, q_ret4, 'devolvido', NULL));
    DELETE FROM public.superadmins WHERE email = (SELECT lower(email) FROM auth.users WHERE id = gm);
    PERFORM pg_temp.caso(65, 'sem a permissão → 42501; o superadmin devolve com o pedido Entregue → vira saldo; pedido segue Entregue, sem divergência nova',
        v LIKE 'ok:% / 42501:% / ok:%'
        AND (SELECT decidido_por = gm FROM public.purchase_receipt_item_quality WHERE id = q_ret4)
        AND (SELECT status = 'Entregue' AND version = 2 FROM public.purchase_orders WHERE id = p4)
        AND NOT EXISTS (SELECT 1 FROM public.purchase_discrepancies WHERE order_id = p4)
        AND (SELECT s.saldo FROM public._recebimento_saldo_do_pedido(p4) s WHERE s.indice = 0) = 5
        AND (SELECT destino FROM public.purchase_receipt_item_quality WHERE id = q_ret4) = 'devolvido', v);

    -- devolver com o pedido fechado (Divergência) → divergência reprovado/Pendente
    v := pg_temp.como(c, 'authenticated', format(sql_decidir, q_ret2, 'devolvido', NULL));
    PERFORM pg_temp.caso(66, 'devolver com o pedido fechado → nasce divergência reprovado / Pendente',
        v LIKE 'ok:%'
        AND (SELECT count(*) FROM public.purchase_discrepancies d WHERE d.order_id = p2) = 3
        AND EXISTS (SELECT 1 FROM public.purchase_discrepancies d WHERE d.order_id = p2 AND d.issue = 'reprovado'
                     AND d.receipt_id = r2 AND d.status = 'Pendente' AND d.quantity = 1 AND d.notes = 'Bloco lascado')
        AND (SELECT status FROM public.purchase_orders WHERE id = p2) = 'Divergência', v);

    -- ── I. Painel e lista de NC ─────────────────────────────────────────────
    -- Org que NÃO aponta para o SGQ: recebimento com ficha do material de A (gravado direto, como
    -- postgres — "SPE que deixou de apontar") e uma NC de OE. Nenhum dos dois pode aparecer em A.
    INSERT INTO public.purchase_receipts (order_id, status, received_by, origem) VALUES (pn, 'Recebido', c, 'APP') RETURNING id INTO rn;
    INSERT INTO public.purchase_receipt_items (receipt_id, order_item_index, order_item_code, description, unit, quantity_ordered, quantity_received)
    VALUES (rn, 0, 'B1', 'Bloco', 'un', 1, 1) RETURNING id INTO rin;
    INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, lote, quantidade, ficha_resultado, respondido_por)
    VALUES (rin, mat_f, 'LN', 1, 'aprovado', c);
    INSERT INTO public.work_orders (org_id, project_id, title) VALUES (g, obra_g, 'TFVM OE G') RETURNING id INTO wo_g;
    INSERT INTO public.non_conformances (description, work_order_id) VALUES ('TFVM NC da OE G', wo_g) RETURNING id INTO nc_g;
    INSERT INTO public.work_orders (org_id, project_id, title) VALUES (o_n, obra_n, 'TFVM OE N') RETURNING id INTO wo_n;
    INSERT INTO public.non_conformances (description, work_order_id) VALUES ('TFVM NC da OE N', wo_n) RETURNING id INTO nc_n;

    v := pg_temp.como(sa, 'authenticated', format(
        'SELECT count(*) FILTER (WHERE t.controlled_item_id = %L)::text
             || ''|'' || count(*) FILTER (WHERE t.controlled_item_id = %L AND t.aceito)::text
             || ''|'' || count(*) FILTER (WHERE t.controlled_item_id = %L AND NOT t.obra_em_andamento)::text
             || ''|'' || count(*) FILTER (WHERE t.controlled_item_id = %L)::text
           FROM public.quality_recebimentos_conferidos_do_sgq(%L::uuid) t', mat_f, mat_f, mat_f, mat_s, a));
    PERFORM pg_temp.caso(70, 'painel (membro só da Alpa): 5 lotes com ficha da Garden, 1 aceito, obra em andamento; sem ficha não conta; a org que não aponta fica fora',
        v = 'ok:5|1|0|0', v);
    v := pg_temp.como(fu, 'authenticated', format('SELECT count(*)::text FROM public.quality_recebimentos_conferidos_do_sgq(%L::uuid)', a));
    PERFORM pg_temp.caso(71, 'painel: não membro do SGQ → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(gm, 'authenticated', format('SELECT count(*)::text FROM public.quality_recebimentos_conferidos_do_sgq(%L::uuid)', a));
    PERFORM pg_temp.caso(72, 'painel: membro só da SPE (não do SGQ) → 42501', v LIKE '42501:%', v);

    v := pg_temp.como(sa, 'authenticated', format(
        'SELECT count(*) FILTER (WHERE t.origem = ''RECEBIMENTO'' AND t.controlled_item_id = %L)::text
             || ''|'' || count(*) FILTER (WHERE t.receipt_quality_id = %L AND t.fornecedor = %L AND t.obra = ''TFVM obra G''
                                          AND t.pedido_numero = ''TFVM-2'' AND t.organization_id = %L AND t.destino = ''devolvido''
                                          AND t.item_nome = ''TFVM Bloco cerâmico'' AND t.status = ''open'')::text
             || ''|'' || count(*) FILTER (WHERE t.id = %L AND t.origem = ''OE'' AND t.obra = ''TFVM obra G'')::text
             || ''|'' || count(*) FILTER (WHERE t.id = %L)::text
           FROM public.quality_ncs_do_sgq(%L::uuid) t', mat_f, q_dev, forn_nome, g, nc_g, nc_n, a));
    PERFORM pg_temp.caso(73, 'lista de NC (membro só da Alpa): NCs de recebimento e de OE da Garden, com fornecedor, obra e pedido; a org que não aponta fica fora',
        v = 'ok:5|1|1|0', v);
    v := pg_temp.como(fu, 'authenticated', format('SELECT count(*)::text FROM public.quality_ncs_do_sgq(%L::uuid)', a));
    PERFORM pg_temp.caso(74, 'lista de NC: não membro do SGQ → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(NULL, 'anon', format('SELECT count(*)::text FROM public.quality_ncs_do_sgq(%L::uuid)', a));
    PERFORM pg_temp.caso(75, 'lista de NC: anon sem EXECUTE → 42501', v LIKE '42501:%', v);

    -- ── J. Catálogo ─────────────────────────────────────────────────────────
    PERFORM pg_temp.caso(90, 'núcleos (gravar, abrir, saldo): só service_role, sem PUBLIC, search_path fixo',
        (SELECT bool_and(has_function_privilege('service_role', p.oid, 'EXECUTE')
                         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                         AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                         AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                                          WHERE x.grantee = 0 AND x.privilege_type = 'EXECUTE')
                         AND 'search_path=public, pg_temp' = ANY (p.proconfig)) AND count(*) = 3
           FROM pg_proc p
          WHERE p.oid IN (to_regprocedure('public._recebimento_registrar_core(uuid, uuid, uuid, integer, text, text, text, text, jsonb, jsonb, jsonb, text, jsonb)'),
                          to_regprocedure('public._recebimento_abrir_de(uuid, uuid, boolean)'),
                          to_regprocedure('public._recebimento_saldo_do_pedido(uuid)'))), NULL);
    PERFORM pg_temp.caso(91, 'assinaturas antigas do núcleo e do abrir fora do banco',
        to_regprocedure('public._recebimento_registrar_core(uuid, uuid, uuid, integer, text, text, text, text, jsonb, jsonb, jsonb, text)') IS NULL
        AND to_regprocedure('public._recebimento_abrir_de(uuid, uuid)') IS NULL, NULL);
    PERFORM pg_temp.caso(92, 'RPCs da tela: DEFINER, authenticated sim, anon/PUBLIC não, search_path fixo',
        (SELECT bool_and(p.prosecdef
                         AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                         AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                         AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                                          WHERE x.grantee = 0 AND x.privilege_type = 'EXECUTE')
                         AND 'search_path=public, pg_temp' = ANY (p.proconfig)) AND count(*) = 3
           FROM pg_proc p
          WHERE p.oid IN (to_regprocedure('public.quality_decidir_retido(uuid, text, text)'),
                          to_regprocedure('public.quality_recebimentos_conferidos_do_sgq(uuid)'),
                          to_regprocedure('public.quality_ncs_do_sgq(uuid)'))), NULL);
    PERFORM pg_temp.caso(93, 'wrappers de leitura: logado só authenticated; link anon e authenticated; passam p_link',
        has_function_privilege('authenticated', 'public.recebimento_abrir(uuid)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.recebimento_abrir(uuid)', 'EXECUTE')
        AND has_function_privilege('anon', 'public.celular_recebimento_abrir(text, uuid)', 'EXECUTE')
        AND (SELECT p.prosrc LIKE '%_recebimento_abrir_de(v_user, p_order, true)%' FROM pg_proc p
              WHERE p.oid = 'public.celular_recebimento_abrir(text, uuid)'::regprocedure)
        AND (SELECT p.prosrc LIKE '%_recebimento_abrir_de(auth.uid(), p_order, false)%' FROM pg_proc p
              WHERE p.oid = 'public.recebimento_abrir(uuid)'::regprocedure), NULL);
END $$;

SELECT ordem, teste, ok, detalhe
  FROM (SELECT ordem, teste, ok, detalhe FROM casos
        UNION ALL
        SELECT 9999, 'TUDO', bool_and(ok) AND count(*) > 0,
               format('%s de %s casos ok', count(*) FILTER (WHERE ok), count(*))
          FROM casos) t
 ORDER BY ordem;

ROLLBACK;
