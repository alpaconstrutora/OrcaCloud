-- ============================================================
-- TOUR VIRTUAL — APROVAÇÃO ANTES DE PUBLICAR (T7)
-- Plano: docs/planos/2026-11-28-tour-virtual.md (pedido de 28/11/2026: "proponho verificacao e gerenciamente quais
-- videos serão publicados e quais nao").
-- Decisões do usuário (28/11/2026): aprova no DECORADO DO EMPREENDIMENTO; o tour novo nasce OCULTO e o aprovado fica
-- no ar até o novo ser aprovado (ao aprovar, substitui).
--
-- Por que todas as funções de leitura mudam: em produção, a vitrine da oportunidade (fn_oportunidade_na_vitrine)
-- tratou o PASSEIO (.mp4) como capa e cada MAQUETE como foto — 34 imagens no Garden 01. Ela lia a tabela por outro
-- caminho que a ficha. Esta migration faz TODO leitor olhar `publicado`, e a conferência no fim RECUSA qualquer função
-- que cite a tabela sem citar `publicado` (a próxima função nova que esquecer o filtro não passa).
--
-- 1. empreendimento_tipologia_decorado: `publicado` (padrão TRUE: o que existe continua no ar) e `tour_pedido_id`
--    (a geração do tour a que a linha pertence). ENVIADA passa a aceitar PASSEIO (vídeo próprio no lugar do gerado).
-- 2. fn_tour_concluir_pedido: grava o tour OCULTO e só apaga rascunho de tour (o aprovado fica no ar).
-- 3. fn_tour_publicar(pedido, ids): publica os itens escolhidos de uma geração (a maquete acompanha o ambiente de
--    mesma legenda) e, se publicou algo, tira as OUTRAS gerações do tour da tipologia. SECURITY INVOKER: vale a RLS
--    do decorado (quem é da organização do empreendimento).
-- 4. As 3 funções de leitura (corpo = o do banco em 28/11/2026, conferido) filtram `publicado`; a vitrine só usa
--    CORTE e AMBIENTE como foto.
-- ⚠️ ORDEM: aplicar ANTES do merge do código (o serviço do gestor passa a filtrar `publicado`).
-- ============================================================

SET lock_timeout = '5s';

-- ── 1. As colunas ────────────────────────────────────────────────────────────
ALTER TABLE public.empreendimento_tipologia_decorado
    ADD COLUMN IF NOT EXISTS publicado BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS tour_pedido_id UUID REFERENCES public.tour_virtual_pedidos(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.empreendimento_tipologia_decorado.publicado IS
    'Vai ao ar nos portais e na vitrine. O tour (origem TOUR) nasce FALSE e é aprovado no decorado do Empreendimento (fn_tour_publicar); o resto nasce TRUE.';
COMMENT ON COLUMN public.empreendimento_tipologia_decorado.tour_pedido_id IS
    'A geração do tour a que a linha pertence (tour_virtual_pedidos). Aprovar uma geração tira as outras da tipologia.';
CREATE INDEX IF NOT EXISTS ix_empreendimento_tipologia_decorado_tour_pedido
    ON public.empreendimento_tipologia_decorado (tour_pedido_id) WHERE tour_pedido_id IS NOT NULL;

ALTER TABLE public.empreendimento_tipologia_decorado
    DROP CONSTRAINT IF EXISTS empreendimento_tipologia_decorado_origem_e_papel;
ALTER TABLE public.empreendimento_tipologia_decorado
    ADD CONSTRAINT empreendimento_tipologia_decorado_origem_e_papel
        CHECK ((origem = 'ENVIADA' AND papel IN ('CORTE', 'AMBIENTE', 'PASSEIO'))
            OR (origem = 'PLANTA' AND papel = 'CORTE')
            OR (origem = 'TOUR' AND papel IN ('AMBIENTE', 'MAQUETE', 'PASSEIO')));
-- Um vídeo próprio por tipologia (como o corte): dois não teriam como ser escolhidos.
CREATE UNIQUE INDEX IF NOT EXISTS uq_empreendimento_tipologia_decorado_um_video_proprio
    ON public.empreendimento_tipologia_decorado (empreendimento_id, tipologia_chave) WHERE papel = 'PASSEIO' AND origem = 'ENVIADA';

-- ── 2. O trabalhador grava OCULTO e não derruba o tour aprovado ──────────────
CREATE OR REPLACE FUNCTION public.fn_tour_concluir_pedido(p_pedido UUID, p_itens JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $C$
DECLARE
    v_ped public.tour_virtual_pedidos;
    v_pasta TEXT;
    v_it JSONB;
    v_n INTEGER := 0;
BEGIN
    PERFORM public._tour_exige_trabalhador();

    SELECT * INTO v_ped FROM public.tour_virtual_pedidos WHERE id = p_pedido FOR UPDATE;
    IF NOT FOUND OR v_ped.status <> 'GERANDO' OR v_ped.trabalhador_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'pedido % não está sendo gerado por este trabalhador', p_pedido USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
        RAISE EXCEPTION 'nenhum item no tour' USING ERRCODE = '22023';
    END IF;
    v_pasta := v_ped.organization_id || '/' || v_ped.empreendimento_id || '/decorado/tour/' || v_ped.id || '/';

    FOR v_it IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
        IF NOT (v_it->>'imagem_path' LIKE v_pasta || '%') OR position('..' IN v_it->>'imagem_path') > 0
           OR right(v_it->>'imagem_url', length(v_it->>'imagem_path')) <> v_it->>'imagem_path' THEN
            RAISE EXCEPTION 'arquivo fora da pasta do pedido: %', v_it->>'imagem_path' USING ERRCODE = '42501';
        END IF;
    END LOOP;

    -- Só o RASCUNHO de tour sai (gerações nunca aprovadas); o tour no ar fica até alguém aprovar este.
    DELETE FROM public.empreendimento_tipologia_decorado
     WHERE empreendimento_id = v_ped.empreendimento_id
       AND tipologia_chave = v_ped.tipologia_chave
       AND origem = 'TOUR'
       AND NOT publicado;

    INSERT INTO public.empreendimento_tipologia_decorado
        (empreendimento_id, tipologia, tipologia_chave, papel, legenda, ordem, imagem_url, imagem_path,
         origem, planta_assinatura, planta_estudo_id, created_by, publicado, tour_pedido_id)
    SELECT v_ped.empreendimento_id, v_ped.tipologia, v_ped.tipologia_chave, it->>'papel', NULLIF(it->>'legenda', ''),
           COALESCE((it->>'ordem')::INTEGER, 0), it->>'imagem_url', it->>'imagem_path',
           'TOUR', v_ped.planta_assinatura, v_ped.estudo_id, v_ped.pedido_por, FALSE, v_ped.id
      FROM jsonb_array_elements(p_itens) it;
    GET DIAGNOSTICS v_n = ROW_COUNT;

    UPDATE public.tour_virtual_pedidos
       SET status = 'PRONTO', concluido_em = NOW(), mensagem = NULL
     WHERE id = v_ped.id;
    RETURN v_n;
END;
$C$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_concluir_pedido(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_concluir_pedido(UUID, JSONB) TO authenticated;

-- ── 3. Aprovar uma geração ───────────────────────────────────────────────────
-- p_ids = as linhas desta geração que vão ao ar (AMBIENTE e/ou PASSEIO; a MAQUETE segue o ambiente de mesma legenda).
-- Lista vazia = esta geração fica toda oculta e nada mais muda.
CREATE OR REPLACE FUNCTION public.fn_tour_publicar(p_pedido UUID, p_ids UUID[])
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $A$
DECLARE
    v_ped public.tour_virtual_pedidos;
    v_n INTEGER := 0;
BEGIN
    -- RLS: só quem é da organização vê o pedido (e o decorado).
    SELECT * INTO v_ped FROM public.tour_virtual_pedidos WHERE id = p_pedido;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'pedido de tour % não encontrado', p_pedido USING ERRCODE = '42501';
    END IF;
    IF v_ped.status <> 'PRONTO' THEN
        RAISE EXCEPTION 'só se publica tour pronto (este está %)', v_ped.status USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_ids, '{}')) i
               WHERE NOT EXISTS (SELECT 1 FROM public.empreendimento_tipologia_decorado d
                                 WHERE d.id = i AND d.tour_pedido_id = p_pedido AND d.papel IN ('AMBIENTE', 'PASSEIO'))) THEN
        RAISE EXCEPTION 'item que não é ambiente nem passeio deste tour' USING ERRCODE = '22023';
    END IF;

    UPDATE public.empreendimento_tipologia_decorado d
       SET publicado = (d.id = ANY (COALESCE(p_ids, '{}'))), updated_at = NOW()
     WHERE d.tour_pedido_id = p_pedido AND d.papel IN ('AMBIENTE', 'PASSEIO');
    UPDATE public.empreendimento_tipologia_decorado m
       SET publicado = EXISTS (SELECT 1 FROM public.empreendimento_tipologia_decorado a
                               WHERE a.tour_pedido_id = p_pedido AND a.papel = 'AMBIENTE' AND a.publicado
                                 AND lower(btrim(a.legenda)) = lower(btrim(m.legenda))),
           updated_at = NOW()
     WHERE m.tour_pedido_id = p_pedido AND m.papel = 'MAQUETE';
    SELECT count(*) INTO v_n FROM public.empreendimento_tipologia_decorado
     WHERE tour_pedido_id = p_pedido AND publicado;

    -- Aprovou algo: esta geração passa a ser O tour da tipologia (as outras saem).
    IF v_n > 0 THEN
        DELETE FROM public.empreendimento_tipologia_decorado
         WHERE empreendimento_id = v_ped.empreendimento_id
           AND tipologia_chave = v_ped.tipologia_chave
           AND origem = 'TOUR'
           AND tour_pedido_id IS DISTINCT FROM p_pedido;
    END IF;
    RETURN v_n;
END;
$A$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_publicar(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_publicar(UUID, UUID[]) TO authenticated;

-- ── 4. Os leitores: corpo do banco em 28/11/2026 + o filtro de `publicado` ───

CREATE OR REPLACE FUNCTION public.fn_broker_portal_get_espelho(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_tok public.broker_portal_tokens;
    v_bp  public.broker_profiles;
BEGIN
    -- A autorização é o token, conferido aqui dentro (REGRA #7).
    SELECT * INTO v_tok
    FROM public.broker_portal_tokens
    WHERE token = p_token AND is_active = TRUE AND expires_at > NOW();
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    SELECT * INTO v_bp FROM public.broker_profiles WHERE id = v_tok.broker_id;
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    RETURN (
        WITH visiveis AS (
            -- O mesmo predicado de fn_broker_portal_get_units.
            SELECT p.id
            FROM public.commercial_properties p
            WHERE p.visible_to_broker = TRUE
              AND (
                (p.organization_id = v_tok.org_id AND p.parent_id IS NULL AND p.type <> 'BUILDING')
                OR EXISTS (
                    SELECT 1
                    FROM public.broker_property_access a
                    JOIN public.broker_profiles bp2 ON bp2.id = a.broker_id
                    WHERE lower(bp2.email) = lower(v_bp.email)
                      AND a.enabled = TRUE
                      AND a.property_id = COALESCE(p.parent_id, p.id)
                )
              )
        ),
        torres AS (
            SELECT DISTINCT u.tower_id AS id
            FROM public.empreendimento_units u
            WHERE u.commercial_property_id IN (SELECT id FROM visiveis)
        )
        SELECT jsonb_build_object(
            'valid', TRUE,
            'plantas', COALESCE((
                -- As plantas por tipologia dos empreendimentos dos prédios que o corretor vê (F5).
                SELECT jsonb_agg(jsonb_build_object(
                    'empreendimento_id', pl.empreendimento_id,
                    'commercial_building_id', e2.commercial_building_id,
                    'tipologia', pl.tipologia,
                    'tipologia_chave', pl.tipologia_chave,
                    'imagem_url', pl.imagem_url
                ) ORDER BY pl.tipologia)
                FROM public.empreendimento_tipologia_plantas pl
                JOIN public.empreendimentos e2 ON e2.id = pl.empreendimento_id
                WHERE e2.commercial_building_id IN (
                    SELECT COALESCE(p.parent_id, p.id)
                    FROM public.commercial_properties p
                    WHERE p.id IN (SELECT id FROM visiveis)
                )
            ), '[]'::jsonb),
            'decorado', COALESCE((
                -- O decorado por tipologia (F8): o corte 3D mobiliado e as imagens dos ambientes,
                -- dos mesmos prédios das plantas (os que o corretor vê).
                SELECT jsonb_agg(jsonb_build_object(
                    'empreendimento_id', dc.empreendimento_id,
                    'commercial_building_id', e3.commercial_building_id,
                    'tipologia', dc.tipologia,
                    'tipologia_chave', dc.tipologia_chave,
                    'papel', dc.papel,
                    'legenda', dc.legenda,
                    'ordem', dc.ordem,
                    'imagem_url', dc.imagem_url,
                    'origem', dc.origem
                ) ORDER BY dc.tipologia, dc.papel, dc.ordem)
                FROM public.empreendimento_tipologia_decorado dc
                JOIN public.empreendimentos e3 ON e3.id = dc.empreendimento_id
                WHERE dc.publicado AND e3.commercial_building_id IN (
                    SELECT COALESCE(p.parent_id, p.id)
                    FROM public.commercial_properties p
                    WHERE p.id IN (SELECT id FROM visiveis)
                )
            ), '[]'::jsonb),
            'torres', COALESCE(jsonb_agg(
                jsonb_build_object(
                    'id', tw.id,
                    'name', tw.name,
                    'commercial_building_id', e.commercial_building_id,
                    'sort_order', tw.sort_order,
                    'floors_count', tw.floors_count,
                    'units_per_floor', tw.units_per_floor,
                    'pe_direito_padrao_m', tw.pe_direito_padrao_m,
                    'elevacao_terreo_m', tw.elevacao_terreo_m,
                    'ordem_das_unidades_na_planta', tw.ordem_das_unidades_na_planta,
                    'blueprint_quadra_uid', tw.blueprint_quadra_uid,
                    'contorno_na_planta', tw.contorno_na_planta,
                    'contorno_frente', tw.contorno_frente,
                    'contorno_norte_deg', tw.contorno_norte_deg,
                    'distancias_entre_torres', e.distancias_entre_torres,
                    'vistas', COALESCE((
                        -- As vistas da janela desta torre, por faixa de andares (F6).
                        SELECT jsonb_agg(jsonb_build_object(
                            'andar_de', v.andar_de, 'andar_ate', v.andar_ate, 'orientacao', v.orientacao,
                            'imagem_url', v.imagem_url, 'legenda', v.legenda,
                            'unit_id', v.unit_id,
                            'unit_name', (SELECT vu.name FROM public.empreendimento_units vu WHERE vu.id = v.unit_id)
                        ) ORDER BY v.andar_de, v.andar_ate, v.orientacao NULLS LAST)
                        FROM public.empreendimento_tower_vistas v
                        WHERE v.tower_id = tw.id
                    ), '[]'::jsonb),
                    'floors', COALESCE((
                        SELECT jsonb_agg(jsonb_build_object(
                            'id', f.id, 'tower_id', f.tower_id, 'name', f.name, 'tipo', f.tipo,
                            'floor_number', f.floor_number, 'repeat_count', f.repeat_count,
                            'units_per_floor', f.units_per_floor, 'prefix', f.prefix,
                            'pe_direito_m', f.pe_direito_m, 'elevacao_m', f.elevacao_m,
                            'sort_order', f.sort_order
                        ) ORDER BY f.sort_order, f.floor_number)
                        FROM public.empreendimento_floors f
                        WHERE f.tower_id = tw.id
                    ), '[]'::jsonb),
                    'units', COALESCE((
                        SELECT jsonb_agg(jsonb_build_object(
                            'id', u.id, 'name', u.name, 'floor', u.floor, 'floor_tipo', u.floor_tipo,
                            'private_area', u.private_area, 'position_type', u.position_type,
                            'sun_orientation', u.sun_orientation, 'sort_order', u.sort_order,
                            'vaga_na_planta', u.vaga_na_planta,
                            'property_id', CASE WHEN u.commercial_property_id IN (SELECT id FROM visiveis)
                                                THEN u.commercial_property_id END
                        ) ORDER BY u.sort_order, u.name)
                        FROM public.empreendimento_units u
                        WHERE u.tower_id = tw.id
                    ), '[]'::jsonb)
                ) ORDER BY tw.sort_order, tw.name
            ), '[]'::jsonb)
        )
        FROM public.empreendimento_towers tw
        JOIN public.empreendimentos e ON e.id = tw.empreendimento_id
        WHERE tw.id IN (SELECT id FROM torres)
    );
END;
$function$;
-- Recriada: repete os privilégios de hoje (conferidos em 28/11/2026: anon e authenticated — o portal entra por token).
REVOKE EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_espelho_de_vendas_das_obras(p_org_id uuid, p_project_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$

    WITH torres AS (

        SELECT tw.id, tw.name, tw.sort_order, tw.floors_count, tw.units_per_floor,

               tw.pe_direito_padrao_m, tw.elevacao_terreo_m, tw.ordem_das_unidades_na_planta,

               tw.blueprint_quadra_uid, e.distancias_entre_torres,

               tw.contorno_na_planta, tw.contorno_frente, tw.contorno_norte_deg,

               tw.empreendimento_id,

               COALESCE(tw.project_id, e.project_id) AS obra_id

        FROM public.empreendimento_towers tw

        JOIN public.empreendimentos e ON e.id = tw.empreendimento_id

        WHERE e.organization_id = p_org_id

          AND COALESCE(tw.project_id, e.project_id) = ANY (p_project_ids)

    ),

    negocios AS (

        -- Uma linha por (negociação de venda não cancelada, imóvel): a unidade principal e as da cesta.

        SELECT d.id, d.status, d.value, x.property_id

        FROM public.commercial_deals d

        CROSS JOIN LATERAL (

            SELECT d.property_id AS property_id WHERE d.property_id IS NOT NULL

            UNION

            SELECT du.property_id FROM public.commercial_deal_units du WHERE du.deal_id = d.id

        ) x

        WHERE d.type = 'SALE' AND d.status IS DISTINCT FROM 'CANCELLED'

    ),

    partes AS (

        -- A parte de cada unidade no valor da VENDA (Contrato, Assinatura, Concluído): a mesma regra de

        -- parteDaUnidadeNaNegociacao (lib/salesAnalysis.ts) — o valor da própria unidade quando o contrato o

        -- traz, senão rateio pela tabela (price, senão initial_price), senão por igual. Fase B6.

        SELECT z.property_id,

               CASE WHEN z.n_unidades <= 1 THEN z.valor_total

                    WHEN z.valor_da_unidade > 0 THEN z.valor_da_unidade

                    WHEN z.soma_tabela > 0 THEN z.valor_total * z.tabela / z.soma_tabela

                    ELSE z.valor_total / z.n_unidades END AS parte

        FROM (

            SELECT v.deal_id, v.property_id, v.valor_total, v.valor_da_unidade,

                   count(*) OVER (PARTITION BY v.deal_id) AS n_unidades,

                   COALESCE(NULLIF(cp.price, 0), cp.initial_price, 0) AS tabela,

                   sum(COALESCE(NULLIF(cp.price, 0), cp.initial_price, 0)) OVER (PARTITION BY v.deal_id) AS soma_tabela

            FROM (

                -- As unidades da venda como em unitIdsOf: as da cesta; sem cesta, a principal.

                SELECT d.id AS deal_id, du.property_id, COALESCE(d.value, 0) AS valor_total, COALESCE(du.value, 0) AS valor_da_unidade

                  FROM public.commercial_deals d

                  JOIN public.commercial_deal_units du ON du.deal_id = d.id

                 WHERE d.type = 'SALE' AND d.status IN ('CONTRATO', 'ASSINATURA', 'COMPLETED')

                UNION ALL

                SELECT d.id, d.property_id, COALESCE(d.value, 0), 0

                  FROM public.commercial_deals d

                 WHERE d.type = 'SALE' AND d.status IN ('CONTRATO', 'ASSINATURA', 'COMPLETED')

                   AND d.property_id IS NOT NULL

                   AND NOT EXISTS (SELECT 1 FROM public.commercial_deal_units du WHERE du.deal_id = d.id)

            ) v

            LEFT JOIN public.commercial_properties cp ON cp.id = v.property_id

        ) z

    ),

    unidades AS (

        SELECT u.id, u.tower_id, t.obra_id, u.name, u.floor, u.floor_tipo,

               -- A tipologia da unidade; sem ela, a do imóvel do estoque (é por ela que a ficha acha a planta).

               COALESCE(NULLIF(btrim(u.typology), ''), NULLIF(btrim(cp.typology), '')) AS typology,

               u.private_area,

               u.bedrooms, u.bathrooms, u.parking_spaces, u.position_type, u.sun_orientation,

               u.sort_order, u.vaga_na_planta, u.is_vendavel, u.commercial_property_id,

               COALESCE(u.price, cp.current_price, cp.price) AS preco,

               upper(COALESCE(cp.status, u.status)) AS cadastro,

               EXISTS (SELECT 1 FROM negocios n WHERE n.property_id = u.commercial_property_id

                         AND n.status IN ('CONTRATO', 'ASSINATURA', 'COMPLETED')) AS tem_venda,

               EXISTS (SELECT 1 FROM negocios n WHERE n.property_id = u.commercial_property_id) AS tem_negocio

        FROM public.empreendimento_units u

        JOIN torres t ON t.id = u.tower_id

        LEFT JOIN public.commercial_properties cp ON cp.id = u.commercial_property_id

    )

    SELECT COALESCE(jsonb_agg(o.obra ORDER BY o.nome), '[]'::jsonb)

    FROM (

        SELECT pr.name AS nome,

               jsonb_build_object(

                   'project_id', pr.id,

                   'project_name', pr.name,

                   'vgv_vendido', (

                       -- D6: Σ da parte de cada unidade VENDÁVEL da obra — não o valor cheio da negociação

                       -- (que contava as unidades de outra obra da mesma cesta) nem a garagem vendida junto.

                       SELECT COALESCE(sum(pt.parte), 0)

                       FROM unidades u

                       JOIN partes pt ON pt.property_id = u.commercial_property_id

                       WHERE u.obra_id = pr.id AND u.is_vendavel IS DISTINCT FROM false

                   ),

                   'plantas', COALESCE((

                       -- As plantas por tipologia dos empreendimentos desta obra (F5).

                       SELECT jsonb_agg(jsonb_build_object(

                           'tipologia', pl.tipologia,

                           'tipologia_chave', pl.tipologia_chave,

                           'imagem_url', pl.imagem_url

                       ) ORDER BY pl.tipologia)

                       FROM public.empreendimento_tipologia_plantas pl

                       WHERE pl.empreendimento_id IN (SELECT t.empreendimento_id FROM torres t WHERE t.obra_id = pr.id)

                   ), '[]'::jsonb),

                   'decorado', COALESCE((

                       -- O decorado por tipologia dos empreendimentos desta obra (F8).

                       SELECT jsonb_agg(jsonb_build_object(

                           'tipologia', dc.tipologia,

                           'tipologia_chave', dc.tipologia_chave,

                           'papel', dc.papel,

                           'legenda', dc.legenda,

                           'ordem', dc.ordem,

                           'imagem_url', dc.imagem_url,

                           'origem', dc.origem

                       ) ORDER BY dc.tipologia, dc.papel, dc.ordem)

                       FROM public.empreendimento_tipologia_decorado dc

                       WHERE dc.publicado AND dc.empreendimento_id IN (SELECT t.empreendimento_id FROM torres t WHERE t.obra_id = pr.id)

                   ), '[]'::jsonb),

                   'torres', (

                       SELECT COALESCE(jsonb_agg(

                           jsonb_build_object(

                               'id', t.id, 'name', t.name, 'sort_order', t.sort_order,

                               'floors_count', t.floors_count, 'units_per_floor', t.units_per_floor,

                               'pe_direito_padrao_m', t.pe_direito_padrao_m,

                               'elevacao_terreo_m', t.elevacao_terreo_m,

                               'ordem_das_unidades_na_planta', t.ordem_das_unidades_na_planta,

                               'blueprint_quadra_uid', t.blueprint_quadra_uid,

                               'contorno_na_planta', t.contorno_na_planta,

                               'contorno_frente', t.contorno_frente,

                               'contorno_norte_deg', t.contorno_norte_deg,

                               'distancias_entre_torres', t.distancias_entre_torres,

                               'vistas', COALESCE((

                                   -- As vistas da janela desta torre, por faixa de andares (F6).

                                   SELECT jsonb_agg(jsonb_build_object(

                                       'andar_de', v.andar_de, 'andar_ate', v.andar_ate, 'orientacao', v.orientacao,

                                       'imagem_url', v.imagem_url, 'legenda', v.legenda,

                                       'unit_id', v.unit_id,

                                       'unit_name', (SELECT vu.name FROM public.empreendimento_units vu WHERE vu.id = v.unit_id)

                                   ) ORDER BY v.andar_de, v.andar_ate, v.orientacao NULLS LAST)

                                   FROM public.empreendimento_tower_vistas v

                                   WHERE v.tower_id = t.id

                               ), '[]'::jsonb),

                               'floors', COALESCE((

                                   SELECT jsonb_agg(jsonb_build_object(

                                       'id', f.id, 'tower_id', f.tower_id, 'name', f.name, 'tipo', f.tipo,

                                       'floor_number', f.floor_number, 'repeat_count', f.repeat_count,

                                       'units_per_floor', f.units_per_floor, 'prefix', f.prefix,

                                       'pe_direito_m', f.pe_direito_m, 'elevacao_m', f.elevacao_m,

                                       'sort_order', f.sort_order

                                   ) ORDER BY f.sort_order, f.floor_number)

                                   FROM public.empreendimento_floors f WHERE f.tower_id = t.id

                               ), '[]'::jsonb),

                               'units', COALESCE((

                                   SELECT jsonb_agg(jsonb_build_object(

                                       'id', u.id, 'name', u.name, 'floor', u.floor, 'floor_tipo', u.floor_tipo,

                                       'typology', u.typology, 'private_area', u.private_area,

                                       'bedrooms', u.bedrooms, 'bathrooms', u.bathrooms,

                                       'parking_spaces', u.parking_spaces,

                                       'position_type', u.position_type, 'sun_orientation', u.sun_orientation,

                                       'sort_order', u.sort_order, 'vaga_na_planta', u.vaga_na_planta,

                                       'is_vendavel', u.is_vendavel,

                                       'price', u.preco,

                                       'status', CASE

                                           WHEN u.tem_venda OR u.cadastro IN ('SOLD', 'VENDIDO') THEN 'sold'

                                           WHEN u.cadastro IN ('EXCHANGED', 'PERMUTADO') THEN 'exchanged'

                                           WHEN u.tem_negocio OR u.cadastro IN ('RESERVED', 'RESERVADO') THEN 'reserved'

                                           WHEN u.cadastro IN ('AVAILABLE', 'DISPONIVEL', 'DISPONÍVEL') THEN 'available'

                                           ELSE 'other'

                                       END

                                   ) ORDER BY u.sort_order, u.name)

                                   FROM unidades u WHERE u.tower_id = t.id

                               ), '[]'::jsonb)

                           ) ORDER BY t.sort_order, t.name

                       ), '[]'::jsonb)

                       FROM torres t WHERE t.obra_id = pr.id

                   )

               ) AS obra

        FROM public.projects pr

        WHERE pr.id = ANY (p_project_ids)

          AND EXISTS (SELECT 1 FROM torres t WHERE t.obra_id = pr.id)

    ) o;

$function$;

CREATE OR REPLACE FUNCTION public.fn_oportunidade_na_vitrine(o investor_opportunities)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$

    SELECT jsonb_build_object(

        'id', o.id,

        'organization_id', o.organization_id,

        'title', o.title,

        'subtitle', o.subtitle,

        'open_date', o.open_date,

        'link', o.link,

        'status', o.status,

        'opportunity_type', o.opportunity_type,

        'thumbnail_url', o.thumbnail_url,

        'ticket_min', o.ticket_min,

        'is_published', o.is_published,

        'imovib_study_id', o.imovib_study_id,

        'imovib_version_id', o.imovib_version_id,

        'spe_entity_id', o.spe_entity_id,

        'distances_json', o.distances_json,

        'team_json', o.team_json,

        'created_at', o.created_at,

        'indicadores_da_versao', v.snapshot -> 'calculo' -> 'investidor' -> 'indicadores',

        'resultados_da_versao', CASE WHEN v.id IS NULL THEN NULL ELSE jsonb_build_object(

            'duracao', v.results -> 'duracao', 'custoObra', v.results -> 'custoObra', 'terreno', v.results -> 'terreno') END,

        'local', CASE WHEN emp.id IS NULL THEN NULL ELSE jsonb_build_object(

            'cidade', emp.endereco_city, 'uf', emp.endereco_state, 'obra_id', emp.project_id) END,

        'fotos', COALESCE((

            SELECT jsonb_agg(jsonb_build_object('url', f.url, 'legenda', f.legenda) ORDER BY f.grupo, f.ordem)

            FROM (

                SELECT 1 AS grupo, d.ordem, d.imagem_url AS url, COALESCE(d.legenda, d.tipologia) AS legenda

                FROM public.empreendimento_tipologia_decorado d WHERE d.empreendimento_id = emp.id
                  AND d.publicado AND d.papel IN ('CORTE', 'AMBIENTE')  -- foto da vitrine: nunca maquete nem o MP4

                UNION ALL

                SELECT 2, 0, p.imagem_url, 'Planta — ' || p.tipologia

                FROM public.empreendimento_tipologia_plantas p WHERE p.empreendimento_id = emp.id

                UNION ALL

                SELECT 3, vi.andar_de, vi.imagem_url, COALESCE(vi.legenda, 'Vista — ' || t.name)

                FROM public.empreendimento_tower_vistas vi

                JOIN public.empreendimento_towers t ON t.id = vi.tower_id

                WHERE t.empreendimento_id = emp.id

            ) f

        ), '[]'::jsonb),

        'captacao', jsonb_build_object(

            'fontes_de_investidor', (

                SELECT sum((fs ->> 'amount')::numeric)

                FROM jsonb_array_elements(COALESCE(v.snapshot -> 'funding_sources', '[]'::jsonb)) fs

                WHERE fs ->> 'kind' IN ('investidor', 'scp')),

            'exposicao_maxima', v.snapshot -> 'calculo' -> 'investidor' -> 'indicadores' -> 'exposicaoMaxima',

            'chamado', (SELECT sum(p.capital_calls_total) FROM public.spe_partners p WHERE p.spe_entity_id = o.spe_entity_id),

            'integralizado', (SELECT sum(p.capital_paid) FROM public.spe_partners p WHERE p.spe_entity_id = o.spe_entity_id),

            'com_spe', o.spe_entity_id IS NOT NULL)

    )

    FROM (SELECT 1) AS um

    LEFT JOIN public.imovib_study_versions v ON v.id = o.imovib_version_id AND v.study_id = o.imovib_study_id

    LEFT JOIN LATERAL (

        SELECT e.id, e.endereco_city, e.endereco_state, e.project_id

        FROM public.empreendimentos e

        WHERE o.imovib_study_id IS NOT NULL

          AND e.imovib_study_id = o.imovib_study_id

          AND e.organization_id = o.organization_id

        ORDER BY e.created_at

        LIMIT 1

    ) emp ON TRUE;

$function$;

-- ── 5. Conferência ───────────────────────────────────────────────────────────
DO $V$
DECLARE
    v_sem TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'empreendimento_tipologia_decorado' AND column_name = 'publicado') THEN
        RAISE EXCEPTION 'falta a coluna publicado';
    END IF;
    -- TODA função que cita a tabela tem de citar `publicado`: a vitrine leu por outro caminho e mostrou o MP4 como capa.
    SELECT string_agg(p.proname, ', ') INTO v_sem
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prokind = 'f'
       AND p.prosrc ILIKE '%empreendimento_tipologia_decorado%'
       AND p.prosrc NOT ILIKE '%publicado%';
    IF v_sem IS NOT NULL THEN
        RAISE EXCEPTION 'funções que leem o decorado sem olhar publicado: %', v_sem;
    END IF;
    IF has_function_privilege('anon', 'public.fn_tour_publicar(uuid, uuid[])', 'EXECUTE') THEN
        RAISE EXCEPTION 'fn_tour_publicar executável por anon';
    END IF;
END;
$V$;
