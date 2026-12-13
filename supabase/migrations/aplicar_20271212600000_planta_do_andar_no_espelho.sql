-- ============================================================================
-- A PLANTA DO ANDAR NO ESPELHO DO COMPRADOR (P2, 12/12/2026)
-- Plano: docs/planos/2026-12-11-planta-inteligente-no-espelho.md
--
-- ⚠️ RENOMEADA (13/12/2026): nasceu como aplicar_20271212400000_planta_do_andar_no_espelho.sql e JÁ FOI APLICADA no
-- banco remoto em 12/12/2026 com aquele nome (o prefixo colidiu com aplicar_20271212400000_opura_market_…). NÃO
-- rodar de novo: o conteúdo é o mesmo que já está no banco.
--
-- A Planta Inteligente envia, por torre, a planta de cada pavimento nos três estilos (humanizada, técnica, com
-- medidas) e o polígono de cada unidade LIGADA (empreendimento_units.blueprint_unidade_chave), em fração 0–1 da
-- imagem. O pavimento-tipo vai com UMA imagem para todos os andares dele; cada unidade leva o próprio andar. Nos
-- portais, "Planta do andar" abre a imagem com as unidades pintadas pela situação; tocar abre a ficha.
--
--   espelho_planta     {versao: 1, assinatura, estudo_id, arquivos: [caminhos no bucket],
--                       pavimentos: [{andares, nome, elevacaoMm, alturaMm,
--                                     imagens: {humanizada, tecnica, cotas},
--                                     unidades: [{unit_id, andar, poligonos: [[[x, y], …], …]}],
--                                     comuns: [{nome, poligono: [[x, y], …]}]}]}
--   espelho_planta_em  quando foi enviada (as duas andam juntas).
--
-- A gravação é o UPDATE da torre pela policy de hoje (org_access_empr_towers), como o contorno — sem função nova.
-- As duas funções do Espelho passam a entregar as duas colunas em cada torre, SEM `arquivos`, `assinatura` e
-- `estudo_id` (só o cadastro lê). Reescritas a partir do pg_get_functiondef VIVO (12/12/2026, já com as plantas da
-- P1/P1b), mudando só o objeto da torre; a ACL de hoje vai repetida. fn_espelho_publico_get e
-- fn_investor_portal_get_espelho/fn_investor_get_espelho repassam as torres como vieram (sem mudança).
-- Aplicar com `npx supabase db query --linked -f` — NUNCA `supabase db push`.
-- ============================================================================

ALTER TABLE public.empreendimento_towers
    ADD COLUMN IF NOT EXISTS espelho_planta jsonb,
    ADD COLUMN IF NOT EXISTS espelho_planta_em timestamptz;

COMMENT ON COLUMN public.empreendimento_towers.espelho_planta IS
    'Planta de cada andar enviada pela Planta Inteligente ao Espelho de Vendas (P2 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md).';

-- A forma: objeto da versão 1 com a lista de pavimentos, e no máximo 2 MB (as imagens moram no bucket; aqui só URLs e
-- polígonos). A data anda junto com a planta.
ALTER TABLE public.empreendimento_towers DROP CONSTRAINT IF EXISTS empreendimento_towers_espelho_planta_forma;
ALTER TABLE public.empreendimento_towers ADD CONSTRAINT empreendimento_towers_espelho_planta_forma
    CHECK (espelho_planta IS NULL
        OR (jsonb_typeof(espelho_planta) = 'object'
            AND espelho_planta ->> 'versao' = '1'
            AND jsonb_typeof(espelho_planta -> 'pavimentos') = 'array'
            AND octet_length(espelho_planta::text) <= 2097152));

ALTER TABLE public.empreendimento_towers DROP CONSTRAINT IF EXISTS empreendimento_towers_espelho_planta_com_data;
ALTER TABLE public.empreendimento_towers ADD CONSTRAINT empreendimento_towers_espelho_planta_com_data
    CHECK ((espelho_planta IS NULL) = (espelho_planta_em IS NULL));

-- ── fn_broker_portal_get_espelho: o link do corretor e o do comprador (anon) ──────────────────────────────────────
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
                    'imagem_url', pl.imagem_url,
                    'origem', pl.origem,
                    'tecnica_url', pl.tecnica_url,
                    'com_medidas_url', pl.com_medidas_url,
                    'pinos', pl.pinos,
                    'humanizada_externa', pl.humanizada_externa,
                    'pinos_humanizada', pl.pinos_humanizada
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
                    -- A planta de cada andar enviada pela Planta (P2); null = "Planta do andar" desligado com o motivo.
                    -- Os arquivos, a assinatura e o estudo ficam só no cadastro (como na planta da tipologia).
                    'espelho_planta', tw.espelho_planta - 'arquivos' - 'assinatura' - 'estudo_id',
                    'espelho_planta_em', tw.espelho_planta_em,
                    'distancias_entre_torres', e.distancias_entre_torres,
                    -- O sol e os vizinhos enviados pela Planta (E4); null = o espelho segue sem o sol do lugar.
                    'espelho_entorno', e.espelho_entorno,
                    -- O mapa do lazer do empreendimento (E5); null = o botão Lazer fica desligado com o motivo.
                    'mapa_do_lazer', public.fn_espelho_mapa_do_lazer(e.id),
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
                            'elevacao_m', u.elevacao_m,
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

REVOKE ALL ON FUNCTION public.fn_broker_portal_get_espelho(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(text) TO anon, authenticated, service_role;

-- ── fn_espelho_de_vendas_das_obras: o Portal do Investidor (interna, só service_role) ──────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_espelho_de_vendas_das_obras(p_org_id uuid, p_project_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    WITH torres AS (
        SELECT tw.id, tw.name, tw.sort_order, tw.floors_count, tw.units_per_floor,
               tw.pe_direito_padrao_m, tw.elevacao_terreo_m, tw.ordem_das_unidades_na_planta,
               tw.blueprint_quadra_uid, e.distancias_entre_torres, e.espelho_entorno,
               tw.contorno_na_planta, tw.contorno_frente, tw.contorno_norte_deg,
               tw.espelho_planta, tw.espelho_planta_em,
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
               u.sort_order, u.vaga_na_planta, u.elevacao_m, u.is_vendavel, u.commercial_property_id,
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
                           'imagem_url', pl.imagem_url,
                    'origem', pl.origem,
                    'tecnica_url', pl.tecnica_url,
                    'com_medidas_url', pl.com_medidas_url,
                    'pinos', pl.pinos,
                    'humanizada_externa', pl.humanizada_externa,
                    'pinos_humanizada', pl.pinos_humanizada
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
                               -- A planta de cada andar enviada pela Planta (P2), sem arquivos, assinatura nem estudo.
                               'espelho_planta', t.espelho_planta - 'arquivos' - 'assinatura' - 'estudo_id',
                               'espelho_planta_em', t.espelho_planta_em,
                               'distancias_entre_torres', t.distancias_entre_torres,
                               -- O sol e os vizinhos enviados pela Planta (E4).
                               'espelho_entorno', t.espelho_entorno,
                               -- O mapa do lazer do empreendimento (E5).
                               'mapa_do_lazer', public.fn_espelho_mapa_do_lazer(t.empreendimento_id),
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
                                       'sort_order', u.sort_order, 'vaga_na_planta', u.vaga_na_planta, 'elevacao_m', u.elevacao_m,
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

REVOKE ALL ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) TO service_role;
