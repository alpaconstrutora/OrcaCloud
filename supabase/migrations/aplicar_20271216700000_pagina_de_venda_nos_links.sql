-- Página de venda configurável, F2: os dois links públicos mostram a cena (15–16/12/2026,
-- docs/planos/2026-12-15-pagina-de-venda.md).
--
-- 1. fn_pagina_de_venda_resposta(p_emp, p_visiveis) — miolo, sem EXECUTE para anon/authenticated. Lê
--    `empreendimentos.pagina_de_venda`; null se não publicada. Senão devolve a página com lista EXPLÍCITA de chaves
--    (imagens só com url e url_celular — o caminho no bucket fica de fora), as `unidades` das células (id, nome,
--    tipologia, area_privativa, andar, quartos, suites, vagas, situacao, preco) e as `plantas` humanizadas do
--    empreendimento (tipologia_chave, imagem_url — a mesma coluna que o espelho do corretor já entrega).
--    Situação: a regra D13 da landing E3 (fn_landing_resposta), copiada; preço só de disponível com "Exibir preço".
--    p_visiveis (ids de commercial_properties): no link do comprador, unidade que o corretor não vê sai 'indisponivel'
--    e sem preço; null = todas (apresentação ao investidor). Nunca comprador, negócio ou valor de negócio.
-- 2. fn_landing_resposta e fn_espelho_publico_get: a definição QUE ESTÁ NO BANCO (pg_get_functiondef em 16/12/2026),
--    só com a chave nova `pagina_de_venda` (e, no espelho, a busca do empreendimento do prédio). Mesmas assinaturas,
--    linguagem e SECURITY.
--
-- REGRA #7:
--   Pergunta 1 (OR que libera linha): nenhuma policy nova. O empreendimento vem da oportunidade (regra de hoje) ou do
--     prédio do link, exigindo a MESMA organização dona do prédio — um empreendimento de outra org que aponte para o
--     prédio não entra.
--   Pergunta 2 (quem executa): ACL de hoje repetida —
--     fn_pagina_de_venda_resposta — só service_role (miolo chamado pelas duas funções abaixo, que rodam como dono);
--     fn_landing_resposta        — só service_role (miolo da landing);
--     fn_espelho_publico_get     — anon, authenticated, service_role (link público por token; anon é de propósito).
-- Idempotente (CREATE OR REPLACE + REVOKE/GRANT).

CREATE OR REPLACE FUNCTION public.fn_pagina_de_venda_resposta(p_emp uuid, p_visiveis uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $F$
DECLARE
    v_p        jsonb;
    v_fachadas jsonb;
    v_unidades jsonb;
    v_plantas  jsonb;
BEGIN
    IF p_emp IS NULL THEN RETURN NULL; END IF;
    SELECT e.pagina_de_venda INTO v_p FROM public.empreendimentos e WHERE e.id = p_emp;
    IF jsonb_typeof(v_p) IS DISTINCT FROM 'object'
       OR v_p ->> 'formato' IS DISTINCT FROM 'FACHADA_QUE_ACENDE'
       OR (v_p -> 'publicada') IS DISTINCT FROM 'true'::jsonb THEN
        RETURN NULL;
    END IF;
    v_fachadas := CASE WHEN jsonb_typeof(v_p -> 'fachadas') = 'array' THEN v_p -> 'fachadas' ELSE '[]'::jsonb END;

    v_unidades := COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                    'id', u.id,
                    'nome', u.name,
                    'tipologia', u.typology,
                    'area_privativa', u.private_area,
                    'andar', u.floor,
                    'quartos', u.bedrooms,
                    'suites', u.suites,
                    'vagas', u.parking_spaces,
                    'situacao', v.situacao,
                    'preco', CASE WHEN v.situacao = 'disponivel' AND COALESCE(cp.show_price_to_broker, FALSE)
                                  THEN COALESCE(u.price, cp.current_price, cp.price) END)
                ORDER BY u.floor DESC NULLS LAST, u.sort_order, u.name)
          FROM public.empreendimento_units u
          JOIN public.empreendimento_towers t ON t.id = u.tower_id AND t.empreendimento_id = p_emp
          LEFT JOIN public.commercial_properties cp ON cp.id = u.commercial_property_id
          CROSS JOIN LATERAL (
              SELECT upper(COALESCE(cp.status, u.status)) AS cadastro,
                     EXISTS (SELECT 1 FROM public.commercial_deals d
                              WHERE u.commercial_property_id IS NOT NULL AND d.type = 'SALE'
                                AND d.status IN ('CONTRATO', 'ASSINATURA', 'COMPLETED')
                                AND (d.property_id = u.commercial_property_id
                                     OR EXISTS (SELECT 1 FROM public.commercial_deal_units du
                                                 WHERE du.deal_id = d.id AND du.property_id = u.commercial_property_id))) AS tem_venda,
                     EXISTS (SELECT 1 FROM public.commercial_deals d
                              WHERE u.commercial_property_id IS NOT NULL AND d.type = 'SALE'
                                AND d.status IS DISTINCT FROM 'CANCELLED'
                                AND (d.property_id = u.commercial_property_id
                                     OR EXISTS (SELECT 1 FROM public.commercial_deal_units du
                                                 WHERE du.deal_id = d.id AND du.property_id = u.commercial_property_id))) AS tem_negocio
          ) c
          CROSS JOIN LATERAL (
              SELECT CASE
                         WHEN u.is_vendavel IS FALSE THEN 'indisponivel'
                         WHEN c.tem_venda OR c.cadastro IN ('SOLD', 'VENDIDO', 'EXCHANGED', 'PERMUTADO') THEN 'vendida'
                         WHEN c.tem_negocio OR c.cadastro IN ('RESERVED', 'RESERVADO') THEN 'reservada'
                         WHEN c.cadastro IN ('AVAILABLE', 'DISPONIVEL', 'DISPONÍVEL') THEN 'disponivel'
                         ELSE 'indisponivel'
                     END AS situacao
          ) s
          CROSS JOIN LATERAL (
              -- Link do comprador: o que o corretor não vê não se vende por ele.
              SELECT CASE WHEN p_visiveis IS NOT NULL
                               AND (u.commercial_property_id IS NULL OR NOT (u.commercial_property_id = ANY (p_visiveis)))
                          THEN 'indisponivel' ELSE s.situacao END AS situacao
          ) v
         WHERE u.id::text IN (
               SELECT ce.c #>> '{}'
                 FROM jsonb_array_elements(v_fachadas) AS fa(f),
                      jsonb_array_elements(CASE WHEN jsonb_typeof(fa.f -> 'celulas') = 'array'
                                                THEN fa.f -> 'celulas' ELSE '[]'::jsonb END) AS li(l),
                      jsonb_array_elements(CASE WHEN jsonb_typeof(li.l) = 'array' THEN li.l ELSE '[]'::jsonb END) AS ce(c)
                WHERE jsonb_typeof(ce.c) = 'string')
    ), '[]'::jsonb);

    v_plantas := COALESCE((
        SELECT jsonb_agg(jsonb_build_object('tipologia_chave', pl.tipologia_chave, 'imagem_url', pl.imagem_url)
                         ORDER BY pl.tipologia_chave)
          FROM public.empreendimento_tipologia_plantas pl
         WHERE pl.empreendimento_id = p_emp
           AND pl.imagem_url IS NOT NULL
    ), '[]'::jsonb);

    RETURN jsonb_build_object(
        'formato', 'FACHADA_QUE_ACENDE',
        'versao', 1,
        'publicada', TRUE,
        'titulo', v_p -> 'titulo',
        'imagens', (SELECT jsonb_object_agg(k, CASE WHEN jsonb_typeof(v_p -> 'imagens' -> k) = 'object'
                                                     THEN jsonb_build_object('url', v_p -> 'imagens' -> k ->> 'url',
                                                                             'url_celular', v_p -> 'imagens' -> k ->> 'url_celular') END)
                      FROM unnest(ARRAY['noite', 'acesa', 'dia']) AS k),
        'largura', v_p -> 'largura',
        'altura', v_p -> 'altura',
        'fachadas', v_fachadas,
        'paradas', CASE WHEN jsonb_typeof(v_p -> 'paradas') = 'array' THEN v_p -> 'paradas' ELSE '[]'::jsonb END,
        'unidades', v_unidades,
        'plantas', v_plantas
    );
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_pagina_de_venda_resposta(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagina_de_venda_resposta(uuid, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_landing_resposta(v_opp public.investor_opportunities, p_nome text, p_telefone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
    v_hoje   date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    v_vit    jsonb;
    v_ver    jsonb;
    v_versao jsonb;
    v_emp    uuid;
    v_areas  jsonb;
    v_unidades jsonb;
BEGIN
    -- Despublicada ou com a captação vencida: só o título e o WhatsApp do contato.
    IF NOT COALESCE(v_opp.is_published, FALSE) OR (v_opp.captacao_ate IS NOT NULL AND v_opp.captacao_ate < v_hoje) THEN
        RETURN jsonb_build_object('valid', TRUE, 'estado', 'encerrada',
            'oportunidade', jsonb_build_object('title', v_opp.title, 'contato_whatsapp', v_opp.contato_whatsapp));
    END IF;

    v_vit := public.fn_oportunidade_na_vitrine(v_opp);

    -- E2: o cartão de cada ponto de lazer. O empreendimento é o da oportunidade pela mesma regra da vitrine
    -- (fn_oportunidade_na_vitrine: o do estudo, na organização da oportunidade, o mais antigo); só as áreas LAZER que
    -- algum ponto de landing.vistas[].pontos[] usa, e só nome, descrição e área.
    SELECT e.id INTO v_emp
      FROM public.empreendimentos e
     WHERE v_opp.imovib_study_id IS NOT NULL
       AND e.imovib_study_id = v_opp.imovib_study_id
       AND e.organization_id = v_opp.organization_id
     ORDER BY e.created_at
     LIMIT 1;
    v_areas := COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.name, 'descricao', a.description, 'area', a.area)
                         ORDER BY a.sort_order, a.name)
          FROM public.empreendimento_common_areas a
         WHERE v_emp IS NOT NULL
           AND a.empreendimento_id = v_emp
           AND a.category = 'LAZER'
           AND a.id::text IN (
               SELECT po.p ->> 'area_id'
                 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_opp.landing -> 'vistas') = 'array'
                                                THEN v_opp.landing -> 'vistas' ELSE '[]'::jsonb END) AS vi(v),
                      jsonb_array_elements(CASE WHEN jsonb_typeof(vi.v -> 'pontos') = 'array'
                                                THEN vi.v -> 'pontos' ELSE '[]'::jsonb END) AS po(p)
                WHERE jsonb_typeof(po.p) = 'object')
    ), '[]'::jsonb);
    -- E3: as unidades das fachadas (landing.vistas[].fachadas[].celulas[][], id em texto), só do empreendimento da
    -- oportunidade. Situação de hoje pelo Comercial; preço só de disponível com "Exibir preço".
    v_unidades := COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                    'id', u.id,
                    'nome', u.name,
                    'tipologia', u.typology,
                    'area_privativa', u.private_area,
                    'andar', u.floor,
                    'situacao', s.situacao,
                    'preco', CASE WHEN s.situacao = 'disponivel' AND COALESCE(cp.show_price_to_broker, FALSE)
                                  THEN COALESCE(u.price, cp.current_price, cp.price) END)
                ORDER BY u.floor DESC NULLS LAST, u.sort_order, u.name)
          FROM public.empreendimento_units u
          JOIN public.empreendimento_towers t ON t.id = u.tower_id AND t.empreendimento_id = v_emp
          LEFT JOIN public.commercial_properties cp ON cp.id = u.commercial_property_id
          CROSS JOIN LATERAL (
              SELECT upper(COALESCE(cp.status, u.status)) AS cadastro,
                     EXISTS (SELECT 1 FROM public.commercial_deals d
                              WHERE u.commercial_property_id IS NOT NULL AND d.type = 'SALE'
                                AND d.status IN ('CONTRATO', 'ASSINATURA', 'COMPLETED')
                                AND (d.property_id = u.commercial_property_id
                                     OR EXISTS (SELECT 1 FROM public.commercial_deal_units du
                                                 WHERE du.deal_id = d.id AND du.property_id = u.commercial_property_id))) AS tem_venda,
                     EXISTS (SELECT 1 FROM public.commercial_deals d
                              WHERE u.commercial_property_id IS NOT NULL AND d.type = 'SALE'
                                AND d.status IS DISTINCT FROM 'CANCELLED'
                                AND (d.property_id = u.commercial_property_id
                                     OR EXISTS (SELECT 1 FROM public.commercial_deal_units du
                                                 WHERE du.deal_id = d.id AND du.property_id = u.commercial_property_id))) AS tem_negocio
          ) c
          CROSS JOIN LATERAL (
              SELECT CASE
                         WHEN u.is_vendavel IS FALSE THEN 'indisponivel'
                         WHEN c.tem_venda OR c.cadastro IN ('SOLD', 'VENDIDO', 'EXCHANGED', 'PERMUTADO') THEN 'vendida'
                         WHEN c.tem_negocio OR c.cadastro IN ('RESERVED', 'RESERVADO') THEN 'reservada'
                         WHEN c.cadastro IN ('AVAILABLE', 'DISPONIVEL', 'DISPONÍVEL') THEN 'disponivel'
                         ELSE 'indisponivel'
                     END AS situacao
          ) s
         WHERE v_emp IS NOT NULL
           AND u.id::text IN (
               SELECT ce.c #>> '{}'
                 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_opp.landing -> 'vistas') = 'array'
                                                THEN v_opp.landing -> 'vistas' ELSE '[]'::jsonb END) AS vi(v),
                      jsonb_array_elements(CASE WHEN jsonb_typeof(vi.v -> 'fachadas') = 'array'
                                                THEN vi.v -> 'fachadas' ELSE '[]'::jsonb END) AS fa(f),
                      jsonb_array_elements(CASE WHEN jsonb_typeof(fa.f -> 'celulas') = 'array'
                                                THEN fa.f -> 'celulas' ELSE '[]'::jsonb END) AS li(l),
                      jsonb_array_elements(CASE WHEN jsonb_typeof(li.l) = 'array' THEN li.l ELSE '[]'::jsonb END) AS ce(c)
                WHERE jsonb_typeof(ce.c) = 'string')
    ), '[]'::jsonb);
    v_ver := public.fn_oportunidade_versao_do_investidor(v_opp);
    IF COALESCE((v_ver ->> 'valid')::boolean, FALSE) THEN
        v_versao := jsonb_build_object(
            'versao', jsonb_build_object('label', v_ver -> 'versao' ->> 'label'),
            'calculo', CASE WHEN jsonb_typeof(v_ver -> 'calculo') = 'object' THEN jsonb_build_object(
                -- Só o que a régua da página usa.
                'indicadores', public.fn_landing_so_as_chaves(v_ver -> 'calculo' -> 'indicadores',
                    ARRAY['tma', 'vpl', 'tirAnual', 'margemLiquidaPct', 'vgv', 'lucroLiquido', 'payback', 'semExposicao']),
                'graficos', jsonb_build_object(
                    'marcos', COALESCE(v_ver -> 'calculo' -> 'graficos' -> 'marcos', '[]'::jsonb),
                    -- Só o nome de cada mês: a página precisa de quantos são ("Mês 29 de 60"), não do caixa.
                    'curvaS', (SELECT COALESCE(jsonb_agg(jsonb_build_object('name', c ->> 'name') ORDER BY o), '[]'::jsonb)
                                 FROM jsonb_array_elements(COALESCE(v_ver -> 'calculo' -> 'graficos' -> 'curvaS', '[]'::jsonb)) WITH ORDINALITY AS t(c, o))
                )) END,
            'relatorio', jsonb_build_object(
                'riscos', public.fn_investidor_lista_recortada(v_ver -> 'relatorio' -> 'riscos',
                    ARRAY['id', 'category', 'description', 'probability', 'impact', 'mitigation']))
        );
    END IF;

    RETURN jsonb_build_object(
        'valid', TRUE,
        'estado', 'ativa',
        'oportunidade', public.fn_landing_so_as_chaves(v_vit,
                ARRAY['id', 'title', 'subtitle', 'opportunity_type', 'capa_midias', 'thumbnail_url', 'ticket_min', 'contato_whatsapp', 'captacao_ate'])
            || jsonb_build_object(
                'local', public.fn_landing_so_as_chaves(v_vit -> 'local',
                    ARRAY['cidade', 'uf', 'endereco', 'bairro', 'latitude', 'longitude', 'empreendimento_nome', 'empreendimento_codigo']),
                'landing', v_opp.landing,
                'areas_de_lazer', v_areas,
                'unidades_da_fachada', v_unidades,
                -- Página de venda (F2, docs/planos/2026-12-15-pagina-de-venda.md): a cena do empreendimento, se publicada.
                'pagina_de_venda', public.fn_pagina_de_venda_resposta(v_emp, NULL)),
        'versao', v_versao,
        'destinatario', jsonb_build_object('nome', p_nome, 'telefone', p_telefone)
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_espelho_publico_get(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_link   public.espelho_links_publicos;
    v_bp     public.broker_profiles;
    v_portal text;
    v_units  jsonb;
    v_esp    jsonb;
    v_ids    uuid[];
    v_emp    uuid;
BEGIN
    SELECT * INTO v_link FROM public.espelho_links_publicos WHERE token = p_token AND ativo;
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    SELECT * INTO v_bp FROM public.broker_profiles WHERE id = v_link.broker_id AND is_active;
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    -- O portal do corretor desligado ou vencido desliga o link dele.
    SELECT token INTO v_portal FROM public.broker_portal_tokens
    WHERE broker_id = v_link.broker_id AND is_active = TRUE AND expires_at > now();
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    v_units := public.fn_broker_portal_get_units(v_portal) -> 'units';
    SELECT array_agg((u ->> 'id')::uuid) INTO v_ids
    FROM jsonb_array_elements(COALESCE(v_units, '[]'::jsonb)) u
    WHERE u ->> 'parent_id' = v_link.building_id::text;
    -- O corretor não vê mais unidade deste prédio: o link morre.
    IF v_ids IS NULL THEN RETURN '{"valid":false}'::jsonb; END IF;

    v_esp := public.fn_broker_portal_get_espelho(v_portal);

    -- Página de venda (F2): o empreendimento ligado a este prédio, da MESMA organização dona do prédio (o mais antigo).
    SELECT e.id INTO v_emp
      FROM public.empreendimentos e
      JOIN public.commercial_properties b ON b.id = v_link.building_id AND b.organization_id = e.organization_id
     WHERE e.commercial_building_id = v_link.building_id
     ORDER BY e.created_at
     LIMIT 1;

    RETURN jsonb_build_object(
        'valid', TRUE,
        'empreendimento', (
            SELECT jsonb_build_object('id', b.id, 'nome', b.name, 'incorporadora', o.name, 'logo_url', o.logo_url)
            FROM public.commercial_properties b
            JOIN public.organizations o ON o.id = b.organization_id
            WHERE b.id = v_link.building_id
        ),
        -- O telefone NÃO sai aqui: o "Chamar corretor" (E3) devolve o contato só depois do formulário.
        'corretor', jsonb_build_object(
            'nome', v_bp.name,
            'creci', v_bp.creci,
            'tem_telefone', length(regexp_replace(COALESCE(v_bp.phone, ''), '\D', '', 'g')) >= 10
        ),
        'imoveis', COALESCE((
            SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                'id', p.id,
                'name', p.name,
                'type', p.type,
                'parent_id', p.parent_id,
                'status', CASE p.status
                              WHEN 'AVAILABLE' THEN 'AVAILABLE'
                              WHEN 'RESERVED'  THEN 'RESERVED'
                              WHEN 'SOLD'      THEN 'SOLD'
                              WHEN 'EXCHANGED' THEN 'SOLD'
                              ELSE 'UNAVAILABLE'
                          END,
                'number', p.number,
                'block', p.block,
                'floor', p.floor,
                -- Só as chaves de `specs` que o 3D lê (o resto do cadastro fica de fora).
                'specs', jsonb_strip_nulls(jsonb_build_object(
                    'floor', p.specs -> 'floor', 'typology', p.specs -> 'typology', 'bedrooms', p.specs -> 'bedrooms',
                    'bathrooms', p.specs -> 'bathrooms', 'parkingSpaces', p.specs -> 'parkingSpaces')),
                'private_area', p.private_area,
                'area', p.area,
                'typology', p.typology,
                'bedrooms', p.bedrooms,
                'bathrooms', p.bathrooms,
                'parking_spaces', p.parking_spaces,
                'position_type', p.position_type,
                'sun_orientation', p.sun_orientation,
                -- O preço que o 3D do corretor mostra (corrente, senão o de tabela), só da unidade à venda.
                'price', CASE WHEN p.show_price_to_broker AND p.status = 'AVAILABLE' THEN COALESCE(p.current_price, p.price) END,
                'images', CASE WHEN p.images[1] IS NOT NULL THEN jsonb_build_array(p.images[1]) END
            )) ORDER BY p.name)
            FROM public.commercial_properties p
            WHERE p.id = ANY (v_ids)
              AND p.visible_in_sales IS NOT FALSE
        ), '[]'::jsonb),
        'torres', COALESCE((
            SELECT jsonb_agg(t) FROM jsonb_array_elements(v_esp -> 'torres') t
            WHERE t ->> 'commercial_building_id' = v_link.building_id::text
        ), '[]'::jsonb),
        'plantas', COALESCE((
            SELECT jsonb_agg(x) FROM jsonb_array_elements(v_esp -> 'plantas') x
            WHERE x ->> 'commercial_building_id' = v_link.building_id::text
        ), '[]'::jsonb),
        -- Já vem filtrado por publicado (fn_broker_portal_get_espelho).
        'decorado', COALESCE((
            SELECT jsonb_agg(x) FROM jsonb_array_elements(v_esp -> 'decorado') x
            WHERE x ->> 'commercial_building_id' = v_link.building_id::text
        ), '[]'::jsonb),
        -- Página de venda (F2): a cena, se publicada; unidade que o corretor não vê sai indisponível e sem preço.
        'pagina_de_venda', public.fn_pagina_de_venda_resposta(v_emp, v_ids),
        -- A condição de tabela do Plano de vendas ATIVO e vigente deste prédio (E1).
        'condicao', (
            SELECT sp.condicao_tabela
            FROM public.sales_plans sp
            WHERE sp.building_id = v_link.building_id
              AND sp.organization_id = v_link.organization_id
              AND sp.status = 'active'
              AND sp.condicao_tabela IS NOT NULL
              AND (sp.effective_start IS NULL OR sp.effective_start <= current_date)
              AND (sp.effective_end IS NULL OR sp.effective_end >= current_date)
            ORDER BY sp.effective_start DESC NULLS LAST, sp.updated_at DESC NULLS LAST
            LIMIT 1
        )
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_espelho_publico_get(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_espelho_publico_get(text) TO anon, authenticated, service_role;

-- ── Conferência ──────────────────────────────────────────────────────────────
DO $V$
DECLARE
    r jsonb;
BEGIN
    IF has_function_privilege('anon', 'public.fn_pagina_de_venda_resposta(uuid, uuid[])', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.fn_pagina_de_venda_resposta(uuid, uuid[])', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_landing_resposta(public.investor_opportunities, text, text)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.fn_landing_resposta(public.investor_opportunities, text, text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'miolo da página de venda ou da landing executável fora do servidor';
    END IF;
    IF NOT has_function_privilege('anon', 'public.fn_espelho_publico_get(text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'link do comprador perdeu o EXECUTE do anon';
    END IF;
    FOR r IN SELECT public.fn_pagina_de_venda_resposta(e.id, NULL) FROM public.empreendimentos e WHERE e.pagina_de_venda IS NOT NULL LOOP
        CONTINUE WHEN r IS NULL;
        IF EXISTS (SELECT 1 FROM jsonb_object_keys(r) k
                    WHERE k NOT IN ('formato', 'versao', 'publicada', 'titulo', 'imagens', 'largura', 'altura', 'fachadas', 'paradas', 'unidades', 'plantas')) THEN
            RAISE EXCEPTION 'página de venda com chave a mais';
        END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(r -> 'unidades') un, jsonb_object_keys(un) k
                    WHERE k NOT IN ('id', 'nome', 'tipologia', 'area_privativa', 'andar', 'quartos', 'suites', 'vagas', 'situacao', 'preco')) THEN
            RAISE EXCEPTION 'unidade da página de venda com chave a mais';
        END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(r -> 'unidades') un
                    WHERE un ->> 'situacao' NOT IN ('disponivel', 'reservada', 'vendida', 'indisponivel')
                       OR (jsonb_typeof(un -> 'preco') = 'number' AND un ->> 'situacao' <> 'disponivel')) THEN
            RAISE EXCEPTION 'unidade da página de venda com situação ou preço fora da regra';
        END IF;
        IF r::text ~ '"path' THEN
            RAISE EXCEPTION 'página de venda expõe caminho do bucket';
        END IF;
    END LOOP;
END;
$V$;
