-- scripts/teste-qualidade-fase3a-estrutura.sql
-- Prova de supabase/migrations/aplicar_20271204900000_qualidade_fase3a_estrutura.sql
-- (Qualidade SiAC, fase 3a, Task 1 — docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md).
--
-- O que se prova (sessões reais: request.jwt.claims + SET LOCAL ROLE):
--   A. NF no recibo: "sem nota" sem justificativa → 23514; com justificativa passa.
--      Problema 'reprovado' aceito no item do recibo e na divergência.
--   B. CHECKs da FVM: reprovado sem destino, aceito com restrição sem restrição, sem_ficha com
--      destino, ficha sem lote nem "a granel", reprovada > lote, aprovado com reprovada → 23514;
--      sem_ficha sem lote passa; resposta repetida (mesmo item da ficha) → 23505;
--      organization_id da linha vem do pedido (o que o INSERT manda é ignorado); "aceito com
--      restrição" direto no INSERT (sem decisão) → 23514.
--   C. NC de recebimento: material, organização e fornecedor vêm da linha de qualidade (o que o
--      INSERT manda é ignorado); NC com OE E qualidade → 23514; NC sem origem → 23514; lote
--      inexistente → 23503; NC de OE fica com organização e fornecedor NULL.
--   D. Leitura: o FORNECEDOR do pedido lê o recibo (controle) mas não lê linha de qualidade,
--      resposta, NC de recebimento nem o histórico dela, nem filtrando pela organização; o
--      comprador (membro da org) lê tudo, com a organização na linha; anon não tem SELECT;
--      o fornecedor não altera a NC de recebimento.
--   E. Escrita: authenticated não insere/altera/apaga linha de qualidade nem resposta (42501),
--      não cria NC de recebimento (42501) e o DELETE dela não alcança a linha; trata a NC
--      (UPDATE de status) e o histórico grava receipt_quality_id e o autor; sem sessão, o
--      autor é qualidade.ator; a NC não muda de origem (lote, OE) e o material não se apaga.
--   F. Imutabilidade: NC de recebimento não se apaga (nem como postgres); recibo e item com
--      ficha não se apagam nem mudam de pedido / de recibo (recibo sem ficha se apaga — controle); linha de
--      qualidade só muda pela decisão do retido com qualidade.via_rpc, uma vez, com autor;
--      resposta e linha não se apagam.
--   G. Fase 2 não regride: NC de OE criada, tratada (histórico com work_order_id) e apagada
--      (OE não controlada) pelo membro; não membro não cria NC na OE.
--   H. Catálogo: RLS ligada, privilégios das tabelas novas, ACL das funções, gatilhos.
--
-- Personagens (contas reais, só leitura de auth.users/organization_members):
--   m — member (com e-mail, não superadmin) da org;  f — conta que NÃO é membro da org, posta
--   como e-mail do fornecedor do pedido (purchase_order_is_supplier casa por e-mail).
--
-- BEGIN … ROLLBACK: não grava nada. Resultado = UM SELECT (db query devolve só o último):
-- ordem | teste | ok | detalhe, e a linha final TUDO (ok = todos os casos ok).
--   npx supabase db query --linked -o table -f scripts/teste-qualidade-fase3a-estrutura.sql
-- Ensaio antes de aplicar: a migration (sem BEGIN;/COMMIT;) no lugar da linha MIGRATION.
-- Regressão do recebimento: rodar também scripts/teste-recebimento-so-pelo-nucleo.sql.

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

-- Como postgres (o papel do núcleo), sem claims; numa subtransação.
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

DO $$
DECLARE
    org uuid; org2 uuid; m uuid; f uuid;
    obra uuid; forn uuid; po uuid; po2 uuid; tpl uuid; ci uuid; mat uuid;
    rec uuid; rec3 uuid; ri uuid; q1 uuid; q2 uuid; nc uuid; oe uuid; nc_oe uuid;
    v text; n int;
    itens CONSTANT jsonb := '[{"code": "C1", "description": "Cimento", "unit": "sc", "quantity": 10}]';
BEGIN
    -- ── fixtures (como postgres) ─────────────────────────────────────────────
    SELECT om.organization_id, om.user_id INTO org, m
      FROM public.organization_members om JOIN auth.users au ON au.id = om.user_id
     WHERE om.role = 'member' AND om.email IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.superadmins sa WHERE sa.email = lower(au.email))
     ORDER BY om.organization_id, om.user_id LIMIT 1;
    SELECT au.id INTO f FROM auth.users au
     WHERE au.email IS NOT NULL AND au.id <> m AND NOT public.is_org_member_de(au.id, org)
       AND NOT EXISTS (SELECT 1 FROM public.superadmins sa WHERE sa.email = lower(au.email))
     ORDER BY au.id LIMIT 1;
    SELECT o.id INTO org2 FROM public.organizations o WHERE o.id <> org ORDER BY o.id LIMIT 1;
    IF m IS NULL OR f IS NULL OR org2 IS NULL THEN
        RAISE EXCEPTION 'massa: member com e-mail (m), não membro com e-mail (f) e uma 2ª org';
    END IF;

    INSERT INTO public.projects (name, user_id, organization_id, settings)
    VALUES ('TQ3A obra', m, org, jsonb_build_object('classification', 'OBRA', 'organizationId', org)) RETURNING id INTO obra;
    -- suppliers.email é único: reaproveita o cadastro que já tiver o e-mail de f.
    SELECT s.id INTO forn FROM public.suppliers s WHERE lower(s.email) = (SELECT lower(email) FROM auth.users WHERE id = f) LIMIT 1;
    IF forn IS NULL THEN
        INSERT INTO public.suppliers (name, organization_id, email)
        VALUES ('TQ3A fornecedor', org, (SELECT email FROM auth.users WHERE id = f)) RETURNING id INTO forn;
    END IF;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TQ3A-1', obra, forn, org, 'Entregue', itens, 1) RETURNING id INTO po;
    INSERT INTO public.purchase_orders (number, project_id, supplier_id, organization_id, status, items, version)
    VALUES ('TQ3A-2', obra, forn, org, 'Entregue', itens, 1) RETURNING id INTO po2;

    INSERT INTO public.oe_checklist_templates (org_id, name) VALUES (org, 'TQ3A ficha do cimento') RETURNING id INTO tpl;
    INSERT INTO public.oe_checklist_items (template_id, description, criterio, metodo)
    VALUES (tpl, 'Embalagem íntegra', 'Sem rasgos nem umidade', 'Visual, saco a saco') RETURNING id INTO ci;
    INSERT INTO public.quality_controlled_items (organization_id, tipo, nome, origem, checklist_template_id)
    VALUES (org, 'MATERIAL', 'TQ3A Cimento', 'PROPRIO', tpl) RETURNING id INTO mat;

    INSERT INTO public.purchase_receipts (order_id, status, received_by, origem, nota_fiscal)
    VALUES (po, 'Divergência', m, 'APP', '000.123.456') RETURNING id INTO rec;
    INSERT INTO public.purchase_receipts (order_id, status, received_by, origem, nota_fiscal)
    VALUES (po, 'Recebido', m, 'APP', '000.123.457') RETURNING id INTO rec3;

    -- ── A. NF e problema 'reprovado' ─────────────────────────────────────────
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_items (receipt_id, order_item_code, description, unit, quantity_ordered, quantity_received, order_item_index, issue)
         VALUES (%L, ''C1'', ''Cimento'', ''sc'', 10, 10, 0, ''reprovado'') RETURNING id::text', rec));
    PERFORM pg_temp.caso(10, 'item do recibo aceita problema reprovado', v LIKE 'ok:%', v);
    ri := substr(v, 4)::uuid;
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_discrepancies (order_id, receipt_id, order_item_code, description, unit, issue, quantity, status)
         VALUES (%L, %L, ''C1'', ''Cimento'', ''sc'', ''reprovado'', 2, ''Pendente'') RETURNING issue', po, rec));
    PERFORM pg_temp.caso(11, 'divergência aceita problema reprovado', v = 'ok:reprovado', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipts (order_id, status, sem_nota) VALUES (%L, ''Recebido'', true) RETURNING id::text', po));
    PERFORM pg_temp.caso(12, 'sem nota sem justificativa → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipts (order_id, status, sem_nota, sem_nota_justificativa) VALUES (%L, ''Recebido'', true, ''Entrega de amostra'') RETURNING id::text', po));
    PERFORM pg_temp.caso(13, 'sem nota com justificativa passa', v LIKE 'ok:%', v);
    -- controle de F: recibo SEM ficha se apaga
    v := pg_temp.direto(format(
        'WITH d AS (DELETE FROM public.purchase_receipts WHERE id = %L RETURNING 1) SELECT count(*)::text FROM d', substr(v, 4)));
    PERFORM pg_temp.caso(14, 'recibo sem ficha se apaga (controle)', v = 'ok:1', v);

    -- ── B. FVM: linhas e CHECKs ───────────────────────────────────────────────
    INSERT INTO public.purchase_receipt_item_quality
        (receipt_item_id, controlled_item_id, lote, quantidade, ficha_resultado, quantidade_reprovada, destino, problema, respondido_por)
    VALUES (ri, mat, 'L-1', 6, 'reprovado', 2, 'retido', 'Sacos úmidos', m) RETURNING id INTO q1;
    INSERT INTO public.purchase_receipt_item_quality
        (receipt_item_id, controlled_item_id, lote, validade, quantidade, ficha_resultado, respondido_por)
    VALUES (ri, mat, 'L-2', current_date + 90, 4, 'aprovado', m) RETURNING id INTO q2;
    INSERT INTO public.purchase_receipt_item_checks (quality_id, checklist_item_id, response_status, notes, item_descricao, item_criterio, item_metodo)
    VALUES (q1, ci, 'nao_conforme', '2 sacos molhados', 'Embalagem íntegra', 'Sem rasgos nem umidade', 'Visual, saco a saco'),
           (q2, ci, 'conforme', NULL, 'Embalagem íntegra', 'Sem rasgos nem umidade', 'Visual, saco a saco');

    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, lote, quantidade, ficha_resultado, quantidade_reprovada, problema, respondido_por)
         VALUES (%L, %L, ''L-3'', 5, ''reprovado'', 1, ''Rasgado'', %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(20, 'reprovado sem destino → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, lote, quantidade, ficha_resultado, quantidade_reprovada, destino, problema, respondido_por)
         VALUES (%L, %L, ''L-3'', 5, ''reprovado'', 1, ''aceito_restricao'', ''Rasgado'', %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(21, 'aceito com restrição sem restrição → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, quantidade, ficha_resultado, destino, respondido_por)
         VALUES (%L, %L, 5, ''sem_ficha'', ''devolvido'', %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(22, 'sem_ficha com destino → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, quantidade, ficha_resultado, respondido_por)
         VALUES (%L, %L, 5, ''aprovado'', %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(23, 'ficha sem lote nem "a granel" → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, lote, quantidade, ficha_resultado, quantidade_reprovada, destino, problema, respondido_por)
         VALUES (%L, %L, ''L-3'', 5, ''reprovado'', 6, ''devolvido'', ''Rasgado'', %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(24, 'reprovada maior que o lote → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, lote, quantidade, ficha_resultado, quantidade_reprovada, respondido_por)
         VALUES (%L, %L, ''L-3'', 5, ''aprovado'', 1, %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(25, 'aprovado com quantidade reprovada → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, sem_lote, quantidade, ficha_resultado, respondido_por, organization_id)
         VALUES (%L, %L, true, 5, ''aprovado'', %L, %L) RETURNING organization_id::text', ri, mat, m, org2));
    PERFORM pg_temp.caso(26, 'aprovado "a granel, sem lote" passa; organization_id vem do pedido (org mandada ignorada)', v = 'ok:' || org::text, v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, quantidade, ficha_resultado, respondido_por)
         VALUES (%L, %L, 5, ''sem_ficha'', %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(27, 'sem_ficha sem lote passa', v LIKE 'ok:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_checks (quality_id, checklist_item_id, response_status) VALUES (%L, %L, ''conforme'') RETURNING id::text', q2, ci));
    PERFORM pg_temp.caso(28, 'resposta repetida para o mesmo item da ficha → 23505', v LIKE '23505:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, lote, quantidade, ficha_resultado, quantidade_reprovada, destino, problema, restricao, decidido_por, decidido_em, respondido_por)
         VALUES (%L, %L, ''L-4'', 5, ''reprovado'', 1, ''aceito_restricao'', ''Rasgado'', ''Só contrapiso'', %L, now(), %L) RETURNING id::text', ri, mat, m, m));
    PERFORM pg_temp.caso(29, 'aceito com restrição direto no INSERT (sem decisão) → 23514', v LIKE '23514:%', v);

    -- ── C. NC de recebimento (nasce como postgres = o núcleo) ────────────────
    PERFORM set_config('qualidade.ator', m::text, true);
    INSERT INTO public.non_conformances (description, severity, receipt_quality_id, organization_id, supplier_id, controlled_item_id)
    VALUES ('Sacos úmidos', 'moderate', q1, org2, NULL, NULL) RETURNING id INTO nc;
    PERFORM set_config('qualidade.ator', '', true);
    SELECT format('org=%s forn=%s mat=%s oe=%s', organization_id = org, supplier_id = forn, controlled_item_id = mat, work_order_id IS NULL)
      INTO v FROM public.non_conformances WHERE id = nc;
    PERFORM pg_temp.caso(30, 'NC de recebimento: org, fornecedor e material vêm da linha de qualidade', v = 'org=true forn=true mat=true oe=true', v);

    INSERT INTO public.work_orders (org_id, project_id, title) VALUES (org, obra, 'TQ3A OE') RETURNING id INTO oe;
    v := pg_temp.direto(format(
        'INSERT INTO public.non_conformances (description, work_order_id, receipt_quality_id) VALUES (''x'', %L, %L) RETURNING id::text', oe, q1));
    PERFORM pg_temp.caso(31, 'NC com OE e qualidade → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto('INSERT INTO public.non_conformances (description) VALUES (''sem origem'') RETURNING id::text');
    PERFORM pg_temp.caso(32, 'NC sem origem → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.non_conformances (description, receipt_quality_id) VALUES (''x'', %L) RETURNING id::text', gen_random_uuid()));
    PERFORM pg_temp.caso(33, 'NC com lote inexistente → 23503', v LIKE '23503:%', v);
    v := pg_temp.direto(format(
        'INSERT INTO public.non_conformances (description, work_order_id, organization_id, supplier_id) VALUES (''x'', %L, %L, %L)
         RETURNING (organization_id IS NULL AND supplier_id IS NULL)::text', oe, org, forn));
    PERFORM pg_temp.caso(34, 'NC de OE fica com organização e fornecedor NULL', v = 'ok:true', v);

    -- ── E. Escrita pela API ─────────────────────────────────────────────────
    v := pg_temp.como(m, 'authenticated', format(
        'INSERT INTO public.purchase_receipt_item_quality (receipt_item_id, controlled_item_id, quantidade, ficha_resultado, respondido_por)
         VALUES (%L, %L, 1, ''sem_ficha'', %L) RETURNING id::text', ri, mat, m));
    PERFORM pg_temp.caso(40, 'comprador não insere linha de qualidade → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(m, 'authenticated', format(
        'INSERT INTO public.purchase_receipt_item_checks (quality_id, checklist_item_id, response_status) VALUES (%L, %L, ''conforme'') RETURNING id::text', q1, ci));
    PERFORM pg_temp.caso(41, 'comprador não insere resposta → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(m, 'authenticated', format(
        'UPDATE public.purchase_receipt_item_quality SET destino = ''devolvido'' WHERE id = %L RETURNING destino', q1));
    PERFORM pg_temp.caso(42, 'comprador não altera linha de qualidade → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(m, 'authenticated', format(
        'DELETE FROM public.purchase_receipt_item_checks WHERE quality_id = %L RETURNING id::text', q1));
    PERFORM pg_temp.caso(43, 'comprador não apaga resposta → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(m, 'authenticated', format(
        'INSERT INTO public.non_conformances (description, receipt_quality_id) VALUES (''x'', %L) RETURNING id::text', q1));
    PERFORM pg_temp.caso(44, 'comprador não cria NC de recebimento → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(m, 'authenticated', format(
        'WITH d AS (DELETE FROM public.non_conformances WHERE id = %L RETURNING 1) SELECT count(*)::text FROM d', nc));
    PERFORM pg_temp.caso(45, 'DELETE da NC de recebimento pelo comprador não alcança a linha',
        v = 'ok:0' AND EXISTS (SELECT 1 FROM public.non_conformances WHERE id = nc), v);
    v := pg_temp.como(NULL, 'anon', 'SELECT count(*)::text FROM public.purchase_receipt_item_quality');
    PERFORM pg_temp.caso(46, 'anon não lê linha de qualidade → 42501', v LIKE '42501:%', v);

    -- tratamento: o comprador muda o status → histórico com a origem e o autor da sessão
    v := pg_temp.como(m, 'authenticated', format(
        'UPDATE public.non_conformances SET status = ''in_treatment'' WHERE id = %L RETURNING status', nc));
    PERFORM pg_temp.caso(47, 'comprador trata a NC de recebimento (UPDATE)', v = 'ok:in_treatment', v);
    SELECT count(*) INTO n FROM public.non_conformance_history h
     WHERE h.nc_id = nc AND h.receipt_quality_id = q1 AND h.work_order_id IS NULL
       AND h.alterado_por = m AND h.evento = 'alteracao' AND h.status = 'in_treatment';
    PERFORM pg_temp.caso(48, 'histórico grava NC de recebimento com receipt_quality_id e o autor da sessão', n = 1, n::text);
    -- sem sessão (núcleo pela Edge): autor = qualidade.ator
    PERFORM set_config('qualidade.ator', f::text, true);
    v := pg_temp.direto(format('UPDATE public.non_conformances SET causa = ''Armazenagem do fornecedor'' WHERE id = %L RETURNING id::text', nc));
    PERFORM set_config('qualidade.ator', '', true);
    SELECT count(*) INTO n FROM public.non_conformance_history h
     WHERE h.nc_id = nc AND h.alterado_por = f AND h.causa = 'Armazenagem do fornecedor';
    PERFORM pg_temp.caso(49, 'sem sessão, o histórico grava o autor de qualidade.ator', v LIKE 'ok:%' AND n = 1, v || ' / ' || n);

    v := pg_temp.como(m, 'authenticated', format(
        'UPDATE public.non_conformances SET receipt_quality_id = %L WHERE id = %L RETURNING id::text', q2, nc));
    PERFORM pg_temp.caso(50, 'NC não muda de lote → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(m, 'authenticated', format(
        'UPDATE public.non_conformances SET work_order_id = %L WHERE id = %L RETURNING id::text', oe, nc));
    PERFORM pg_temp.caso(51, 'NC de recebimento não vira NC de OE → 42501', v LIKE '42501:%', v);
    v := pg_temp.como(m, 'authenticated', format(
        'UPDATE public.non_conformances SET controlled_item_id = NULL, description = ''Sacos úmidos (2)'' WHERE id = %L RETURNING coalesce(controlled_item_id::text, ''nulo'')', nc));
    PERFORM pg_temp.caso(52, 'NC de recebimento não perde o material', v = 'ok:' || mat::text, v);
    v := pg_temp.como(f, 'authenticated', format(
        'WITH u AS (UPDATE public.non_conformances SET status = ''closed'', causa = ''x'', corrective_action = ''x'' WHERE id = %L RETURNING 1) SELECT count(*)::text FROM u', nc));
    PERFORM pg_temp.caso(53, 'fornecedor não altera a NC de recebimento',
        v = 'ok:0' AND (SELECT status FROM public.non_conformances WHERE id = nc) = 'in_treatment', v);

    -- ── D. Leitura ──────────────────────────────────────────────────────────
    v := pg_temp.como(f, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipts WHERE id = %L', rec));
    PERFORM pg_temp.caso(60, 'fornecedor do pedido lê o recibo (controle)', v = 'ok:1', v);
    v := pg_temp.como(f, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipt_item_quality WHERE receipt_item_id = %L', ri));
    PERFORM pg_temp.caso(61, 'fornecedor não lê linha de qualidade', v = 'ok:0', v);
    v := pg_temp.como(f, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipt_item_checks WHERE quality_id IN (%L, %L)', q1, q2));
    PERFORM pg_temp.caso(62, 'fornecedor não lê as respostas', v = 'ok:0', v);
    v := pg_temp.como(f, 'authenticated', format('SELECT count(*)::text FROM public.non_conformances WHERE id = %L', nc));
    PERFORM pg_temp.caso(63, 'fornecedor não lê a NC de recebimento', v = 'ok:0', v);
    v := pg_temp.como(f, 'authenticated', format('SELECT count(*)::text FROM public.non_conformance_history WHERE receipt_quality_id = %L', q1));
    PERFORM pg_temp.caso(64, 'fornecedor não lê o histórico da NC de recebimento', v = 'ok:0', v);
    v := pg_temp.como(m, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipt_item_quality WHERE id IN (%L, %L)', q1, q2));
    PERFORM pg_temp.caso(65, 'comprador lê as linhas de qualidade', v = 'ok:2', v);
    v := pg_temp.como(m, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipt_item_checks WHERE quality_id IN (%L, %L)', q1, q2));
    PERFORM pg_temp.caso(66, 'comprador lê as respostas', v = 'ok:2', v);
    v := pg_temp.como(m, 'authenticated', format('SELECT count(*)::text FROM public.non_conformances WHERE id = %L', nc));
    PERFORM pg_temp.caso(67, 'comprador lê a NC de recebimento', v = 'ok:1', v);
    v := pg_temp.como(m, 'authenticated', format('SELECT (count(*) >= 2)::text FROM public.non_conformance_history WHERE receipt_quality_id = %L', q1));
    PERFORM pg_temp.caso(68, 'comprador lê o histórico da NC de recebimento', v = 'ok:true', v);
    v := pg_temp.como(m, 'authenticated', format('SELECT organization_id::text FROM public.purchase_receipt_item_quality WHERE id = %L', q1));
    PERFORM pg_temp.caso(69, 'comprador (membro) lê a organização na linha de qualidade', v = 'ok:' || org::text, v);
    v := pg_temp.como(f, 'authenticated', format('SELECT count(*)::text FROM public.purchase_receipt_item_quality WHERE organization_id = %L', org));
    PERFORM pg_temp.caso(59, 'não membro não lê linha de qualidade nem filtrando pela organização', v = 'ok:0', v);

    -- ── F. Imutabilidade (como postgres) ──────────────────────────────────────
    v := pg_temp.direto(format('DELETE FROM public.non_conformances WHERE id = %L RETURNING id::text', nc));
    PERFORM pg_temp.caso(70, 'NC de recebimento não se apaga (nem como postgres) → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('DELETE FROM public.purchase_receipts WHERE id = %L RETURNING id::text', rec));
    PERFORM pg_temp.caso(71, 'recibo com ficha não se apaga → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('DELETE FROM public.purchase_receipt_items WHERE id = %L RETURNING id::text', ri));
    PERFORM pg_temp.caso(72, 'item do recibo com ficha não se apaga → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_items SET receipt_id = %L WHERE id = %L RETURNING id::text', rec3, ri));
    PERFORM pg_temp.caso(79, 'item do recibo com ficha não muda de recibo → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipts SET order_id = %L WHERE id = %L RETURNING id::text', po2, rec));
    PERFORM pg_temp.caso(73, 'recibo com ficha não muda de pedido → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipts SET notes = ''obs'' WHERE id = %L RETURNING notes', rec));
    PERFORM pg_temp.caso(74, 'recibo com ficha aceita outra alteração (controle)', v = 'ok:obs', v);
    v := pg_temp.direto(format('DELETE FROM public.quality_controlled_items WHERE id = %L RETURNING id::text', mat));
    PERFORM pg_temp.caso(75, 'material com ficha registrada não se apaga', v NOT LIKE 'ok:%', v);
    v := pg_temp.direto(format('DELETE FROM public.purchase_receipt_item_quality WHERE id = %L RETURNING id::text', q2));
    PERFORM pg_temp.caso(76, 'linha de qualidade não se apaga → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('DELETE FROM public.purchase_receipt_item_checks WHERE quality_id = %L RETURNING id::text', q2));
    PERFORM pg_temp.caso(77, 'resposta não se apaga → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_item_checks SET response_status = ''nao_conforme'' WHERE quality_id = %L RETURNING id::text', q2));
    PERFORM pg_temp.caso(78, 'resposta não muda → 42501', v LIKE '42501:%', v);

    -- decisão do retido
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_item_quality SET destino = ''devolvido'' WHERE id = %L RETURNING destino', q1));
    PERFORM pg_temp.caso(80, 'decisão sem qualidade.via_rpc → 42501', v LIKE '42501:%', v);
    PERFORM set_config('qualidade.via_rpc', 'on', true);
    PERFORM set_config('qualidade.ator', m::text, true);
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_item_quality SET destino = ''devolvido'', lote = ''L-9'' WHERE id = %L RETURNING destino', q1));
    PERFORM pg_temp.caso(81, 'decisão não muda o lote junto → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_item_quality SET destino = ''aceito_restricao'' WHERE id = %L RETURNING destino', q1));
    PERFORM pg_temp.caso(82, 'aceitar com restrição sem a restrição → 23514', v LIKE '23514:%', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_item_quality SET destino = ''aceito_restricao'', restricao = ''Usar só em contrapiso'', decidido_por = %L
                                WHERE id = %L RETURNING decidido_por::text || '' '' || (decidido_em IS NOT NULL)::text', f, q1));
    PERFORM pg_temp.caso(83, 'retido → aceito com restrição, autor gravado pelo banco', v = 'ok:' || m::text || ' true', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_item_quality SET destino = ''devolvido'' WHERE id = %L RETURNING destino', q1));
    PERFORM pg_temp.caso(84, 'decisão só uma vez → 42501', v LIKE '42501:%', v);
    v := pg_temp.direto(format('UPDATE public.purchase_receipt_item_quality SET destino = ''devolvido'' WHERE id = %L RETURNING destino', q2));
    PERFORM pg_temp.caso(85, 'linha aprovada não tem decisão → 42501', v LIKE '42501:%', v);
    PERFORM set_config('qualidade.via_rpc', '', true);
    PERFORM set_config('qualidade.ator', '', true);

    -- ── G. Fase 2 não regride (NC de OE) ─────────────────────────────────────
    v := pg_temp.como(m, 'authenticated', format(
        'INSERT INTO public.non_conformances (description, work_order_id) VALUES (''Prumo fora'', %L) RETURNING id::text', oe));
    PERFORM pg_temp.caso(90, 'membro cria NC de OE', v LIKE 'ok:%', v);
    IF v LIKE 'ok:%' THEN
        nc_oe := substr(v, 4)::uuid;
        v := pg_temp.como(m, 'authenticated', format(
            'UPDATE public.non_conformances SET status = ''in_treatment'' WHERE id = %L RETURNING status', nc_oe));
        SELECT count(*) INTO n FROM public.non_conformance_history h
         WHERE h.nc_id = nc_oe AND h.work_order_id = oe AND h.receipt_quality_id IS NULL AND h.alterado_por = m;
        PERFORM pg_temp.caso(91, 'membro trata NC de OE; histórico com work_order_id', v = 'ok:in_treatment' AND n = 1, v || ' / ' || n);
        v := pg_temp.como(m, 'authenticated', format(
            'UPDATE public.non_conformances SET receipt_quality_id = %L WHERE id = %L RETURNING id::text', q1, nc_oe));
        PERFORM pg_temp.caso(92, 'NC de OE não vira NC de recebimento → 42501', v LIKE '42501:%', v);
        v := pg_temp.como(m, 'authenticated', format(
            'WITH d AS (DELETE FROM public.non_conformances WHERE id = %L RETURNING 1) SELECT count(*)::text FROM d', nc_oe));
        SELECT count(*) INTO n FROM public.non_conformance_history h
         WHERE h.work_order_id = oe AND h.evento = 'exclusao' AND h.alterado_por = m;
        PERFORM pg_temp.caso(93, 'membro apaga NC de OE não controlada; histórico de exclusão', v = 'ok:1' AND n = 1, v || ' / ' || n);
    END IF;
    v := pg_temp.como(f, 'authenticated', format(
        'INSERT INTO public.non_conformances (description, work_order_id) VALUES (''x'', %L) RETURNING id::text', oe));
    PERFORM pg_temp.caso(94, 'não membro não cria NC na OE → 42501', v LIKE '42501:%', v);

    -- ── H. Catálogo ─────────────────────────────────────────────────────────
    PERFORM pg_temp.caso(100, 'RLS ligada nas tabelas novas',
        (SELECT bool_and(c.relrowsecurity) FROM pg_class c
          WHERE c.oid IN ('public.purchase_receipt_item_quality'::regclass, 'public.purchase_receipt_item_checks'::regclass)), NULL);
    PERFORM pg_temp.caso(101, 'tabelas novas: anon/authenticated sem escrita; anon sem leitura; authenticated lê',
        NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) papel,
                                  unnest(ARRAY['public.purchase_receipt_item_quality', 'public.purchase_receipt_item_checks']) tab,
                                  unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) priv
                     WHERE has_table_privilege(papel, tab, priv))
        AND NOT has_table_privilege('anon', 'public.purchase_receipt_item_quality', 'SELECT')
        AND NOT has_table_privilege('anon', 'public.purchase_receipt_item_checks', 'SELECT')
        AND has_table_privilege('authenticated', 'public.purchase_receipt_item_quality', 'SELECT')
        AND has_table_privilege('authenticated', 'public.purchase_receipt_item_checks', 'SELECT'), NULL);
    PERFORM pg_temp.caso(102, 'policies da FVM, respostas e histórico por conjunto (organization_id IN minhas_orgs_membro), sem função por linha',
        (SELECT count(*) FROM pg_policies pp
          WHERE pp.schemaname = 'public'
            AND pp.policyname IN ('purchase_receipt_item_quality_select', 'purchase_receipt_item_checks_select',
                                  'non_conformance_history_recebimento_select')
            AND pp.qual LIKE '%organization_id IN ( SELECT minhas_orgs_membro()%'
            AND pp.qual NOT LIKE '%_recebimento_item%') = 3
        AND to_regprocedure('public._recebimento_item_da_minha_org(uuid)') IS NULL
        AND (SELECT a.attnotnull FROM pg_attribute a
              WHERE a.attrelid = 'public.purchase_receipt_item_quality'::regclass AND a.attname = 'organization_id'), NULL);
    PERFORM pg_temp.caso(103, 'funções de gatilho fora de PUBLIC/anon/authenticated, search_path fixo',
        (SELECT bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                                      WHERE x.grantee = 0 AND x.privilege_type = 'EXECUTE')
                     AND 'search_path=public, pg_temp' = ANY (p.proconfig)) AND count(*) = 6
           FROM pg_proc p
          WHERE p.pronamespace = 'public'::regnamespace
            AND p.proname IN ('purchase_receipt_item_quality_org_do_pedido',
                              'purchase_receipt_item_quality_imutavel', 'purchase_receipts_qualidade_bloqueia',
                              'non_conformances_servico_controlado', 'non_conformances_grava_historico',
                              'qualidade_bloqueia_exclusao_direta')), NULL);
    PERFORM pg_temp.caso(104, 'gatilhos novos no lugar (5) e os da fase 2 na NC (5)',
        (SELECT count(*) FROM pg_trigger t WHERE NOT t.tgisinternal
            AND t.tgname IN ('trg_purchase_receipt_item_quality_org_do_pedido',
                             'trg_purchase_receipt_item_quality_imutavel', 'trg_purchase_receipt_item_checks_imutavel',
                             'trg_purchase_receipts_qualidade_bloqueia', 'trg_purchase_receipt_items_qualidade_bloqueia')) = 5
        AND (SELECT count(*) FROM pg_trigger t WHERE NOT t.tgisinternal
            AND t.tgrelid = 'public.non_conformances'::regclass AND t.tgname LIKE 'trg_non_conformances_%') = 5, NULL);
END $$;

SELECT ordem, teste, ok, detalhe
  FROM (SELECT ordem, teste, ok, detalhe FROM casos
        UNION ALL
        SELECT 9999, 'TUDO', bool_and(ok) AND count(*) > 0,
               format('%s de %s casos ok', count(*) FILTER (WHERE ok), count(*))
          FROM casos) t
 ORDER BY ordem;

ROLLBACK;
