-- scripts/teste-recebimento-so-pelo-nucleo.sql
-- Prova de aplicar_20271128500000_recebimento_so_pelo_nucleo.sql
-- (docs/planos/2026-11-27-recebimento-mobile.md, pendência pós-Fase 6).
--
--   1. o comprador (authenticated, membro da org) NÃO grava conferência direto:
--      INSERT/UPDATE/DELETE em purchase_receipts e purchase_receipt_items → 42501;
--      INSERT/DELETE em purchase_discrepancies → 42501;
--   2. continua: LER as três (RLS) e RESOLVER divergência (UPDATE de status);
--   3. anon não grava nada nelas (nem o UPDATE de divergência);
--   4. o núcleo `_recebimento_registrar_core` segue gravando (o caminho único).
--
-- BEGIN … ROLLBACK; sucesso = 'TUDO OK'.
--   npx supabase db query --linked -f scripts/teste-recebimento-so-pelo-nucleo.sql
-- Ensaio antes de aplicar: a migration no lugar da linha MIGRATION.

BEGIN;
-- MIGRATION

CREATE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', p_msg; END IF;
END $$;

CREATE FUNCTION pg_temp.como(p_user UUID, p_papel TEXT, p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v TEXT;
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

DO $$
DECLARE
    org UUID; m UUID; m_mid UUID; obra UUID; forn UUID; po UUID; rec UUID; div UUID;
    r_core CONSTANT UUID := gen_random_uuid();
    v TEXT;
    negado CONSTANT TEXT := '42501:permission denied for table ';
BEGIN
    -- m: member com e-mail na linha de membro (purchase_order_is_buyer casa por e-mail), não superadmin.
    SELECT om.organization_id, om.user_id, om.id INTO org, m, m_mid
      FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.role = 'member' AND om.email IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.superadmins sa WHERE sa.email = lower(au.email))
     ORDER BY om.organization_id, om.user_id LIMIT 1;
    PERFORM pg_temp.confere(m IS NOT NULL, 'massa: member com e-mail');
    UPDATE public.organization_members SET permissions = coalesce(permissions, '{}'::jsonb) || '{"canViewOrders": true}' WHERE id = m_mid;

    INSERT INTO public.projects (name, user_id, organization_id, settings)
    VALUES ('TSN obra', m, org, jsonb_build_object('classification', 'OBRA', 'organizationId', org)) RETURNING id INTO obra;
    INSERT INTO public.suppliers (name, organization_id, email) VALUES ('TSN fornecedor', org, 'tsn-fornecedor@example.invalid') RETURNING id INTO forn;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TSN-1', obra, forn, org, 'Entregue', '[{"code": "C1", "description": "Cimento", "unit": "sc", "quantity": 10}]', 1) RETURNING id INTO po;
    -- Uma conferência com divergência já gravada (como postgres = o núcleo).
    INSERT INTO public.purchase_receipts (order_id, status, received_by, origem) VALUES (po, 'Divergência', m, 'APP') RETURNING id INTO rec;
    INSERT INTO public.purchase_receipt_items (receipt_id, order_item_code, description, unit, quantity_ordered, quantity_received)
    VALUES (rec, 'C1', 'Cimento', 'sc', 10, 8);
    INSERT INTO public.purchase_discrepancies (order_id, receipt_id, order_item_code, description, unit, issue, quantity, status)
    VALUES (po, rec, 'C1', 'Cimento', 'sc', 'faltando', 2, 'Pendente') RETURNING id INTO div;

    -- ── 1. comprador não grava direto ────────────────────────────────────────
    v := pg_temp.como(m, 'authenticated', format('INSERT INTO public.purchase_receipts (order_id, status) VALUES (%L, ''Recebido'') RETURNING id::text', po));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_receipts%', '1 INSERT purchase_receipts → 42501 (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('UPDATE public.purchase_receipts SET notes = ''x'' WHERE id = %L RETURNING id::text', rec));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_receipts%', '1 UPDATE purchase_receipts → 42501 (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('DELETE FROM public.purchase_receipts WHERE id = %L RETURNING id::text', rec));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_receipts%', '1 DELETE purchase_receipts → 42501 (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('INSERT INTO public.purchase_receipt_items (receipt_id, quantity_ordered, quantity_received) VALUES (%L, 1, 1) RETURNING id::text', rec));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_receipt_items%', '1 INSERT purchase_receipt_items → 42501 (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('UPDATE public.purchase_receipt_items SET quantity_received = 10 WHERE receipt_id = %L RETURNING id::text', rec));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_receipt_items%', '1 UPDATE purchase_receipt_items → 42501 (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('INSERT INTO public.purchase_discrepancies (order_id, issue, quantity, status) VALUES (%L, ''faltando'', 1, ''Pendente'') RETURNING id::text', po));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_discrepancies%', '1 INSERT purchase_discrepancies → 42501 (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('DELETE FROM public.purchase_discrepancies WHERE id = %L RETURNING id::text', div));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_discrepancies%', '1 DELETE purchase_discrepancies → 42501 (veio ' || v || ')');

    -- ── 2. comprador lê e resolve divergência ────────────────────────────────
    v := pg_temp.como(m, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipts WHERE order_id = %L', po));
    PERFORM pg_temp.confere(v = 'ok:1', '2 comprador lê a conferência (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipt_items WHERE receipt_id = %L', rec));
    PERFORM pg_temp.confere(v = 'ok:1', '2 comprador lê os itens (veio ' || v || ')');
    v := pg_temp.como(m, 'authenticated', format('UPDATE public.purchase_discrepancies SET status = ''Resolvida'', resolution_notes = ''ok'', resolved_at = now() WHERE id = %L RETURNING status', div));
    PERFORM pg_temp.confere(v = 'ok:Resolvida', '2 comprador resolve a divergência (veio ' || v || ')');

    -- ── 3. anon não grava ────────────────────────────────────────────────────
    v := pg_temp.como(NULL, 'anon', format('UPDATE public.purchase_discrepancies SET status = ''Aceita'' WHERE id = %L RETURNING status', div));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_discrepancies%', '3 anon não resolve divergência (veio ' || v || ')');
    v := pg_temp.como(NULL, 'anon', format('INSERT INTO public.purchase_receipts (order_id, status) VALUES (%L, ''Recebido'') RETURNING id::text', po));
    PERFORM pg_temp.confere(v LIKE negado || 'purchase_receipts%', '3 anon não grava conferência (veio ' || v || ')');

    -- ── 4. o núcleo segue gravando ───────────────────────────────────────────
    UPDATE public.purchase_orders SET status = 'Entregue' WHERE id = po;
    v := (SELECT public._recebimento_registrar_core(m, po, r_core, 1, 'Recebido', 'Recebido', NULL, NULL,
            '[{"order_item_index": 0, "order_item_code": "C1", "description": "Cimento", "unit": "sc", "quantity_ordered": 10, "quantity_received": 10}]',
            '[]', NULL, 'APP')::text);
    PERFORM pg_temp.confere((v::jsonb ->> 'ja_existia') = 'false' AND (SELECT status FROM public.purchase_orders WHERE id = po) = 'Recebido'
                        AND EXISTS (SELECT 1 FROM public.purchase_receipts WHERE id = r_core),
        '4 o núcleo grava a conferência e o status (veio ' || v || ')');

    -- ── privilégios (catálogo) ───────────────────────────────────────────────
    PERFORM pg_temp.confere(NOT EXISTS (
        SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) papel,
                      unnest(ARRAY['public.purchase_receipts', 'public.purchase_receipt_items']) tab,
                      unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) priv
         WHERE has_table_privilege(papel, tab, priv)),
        'catálogo: conferência e itens sem escrita para anon/authenticated');
    PERFORM pg_temp.confere(has_table_privilege('authenticated', 'public.purchase_discrepancies', 'UPDATE')
                        AND has_table_privilege('authenticated', 'public.purchase_receipts', 'SELECT')
                        AND NOT has_table_privilege('authenticated', 'public.purchase_discrepancies', 'INSERT')
                        AND NOT has_table_privilege('anon', 'public.purchase_discrepancies', 'UPDATE'),
        'catálogo: authenticated lê e resolve divergência; não cria; anon não atualiza');
END $$;

ROLLBACK;
SELECT 'TUDO OK' AS resultado;
