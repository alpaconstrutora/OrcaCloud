-- ============================================================
-- ESPELHO PARA O COMPRADOR — E5: imagem com pinos e mapa do lazer (05/12/2026)
-- Plano: docs/planos/2026-12-02-espelho-publico-do-comprador.md (E5).
-- Decisão do usuário (02/12/2026): "imagem enviada + pinos à mão" — no Empreendimento se sobe a imagem e se clica
-- para pôr os pinos, cada um com uma foto. O mesmo cadastro serve ao lazer (E5) e à planta por cômodo (E6).
--
-- 1. empreendimento_mapas: uma imagem por (empreendimento, tipo[, tipologia]). LAZER = a implantação do lazer (uma
--    por empreendimento); TIPOLOGIA = a planta de uma tipologia (E6, ainda sem tela).
-- 2. empreendimento_mapa_pinos: o pino em fração (0–1) da imagem INTEIRA, a ordem (o número que aparece = a posição
--    na ordem) e a foto. No lazer, o pino aponta para uma área LAZER de Empreendimento › Áreas comuns, que dá o nome,
--    a descrição e a área — a mesma escolha da landing da oportunidade (decisão do usuário 04/12, "opção 1"): o nome
--    do espaço se edita num lugar só. Área apagada → o pino fica sem área (SET NULL) e some do espelho até ganhar outra.
--    RLS das duas pela organização do empreendimento (a mesma regra das vistas da janela). Imagens no bucket público
--    `empreendimento-midia`: {organization_id}/{empreendimento_id}/lazer/{uuid}-{nome}.
-- 3. fn_espelho_mapa_do_lazer(empreendimento): o mapa como os portais o recebem ({imagem_url, pinos[{x, y, nome,
--    descricao, area, foto_url}]}), ou NULL. Sem EXECUTE para ninguém de fora: só as funções DEFINER do espelho a chamam.
-- 4. As duas funções que entregam o espelho passam a trazer `mapa_do_lazer` em cada torre (o do empreendimento dela),
--    como o `espelho_entorno` da E4: fn_broker_portal_get_espelho (corretor; o link público do comprador repassa as
--    torres dela sem mexer) e fn_espelho_de_vendas_das_obras (investidor). Corpo gerado da definição do banco em
--    05/12/2026; só entra a chave. Nada de preço, status ou pessoa: implantação, nome e foto do espaço.
--
-- ⚠️ ORDEM: aplicar ANTES do merge do código. Idempotente (IF NOT EXISTS, policies recriadas, CREATE OR REPLACE +
-- REVOKE/GRANT explícitos).
-- ============================================================

SET lock_timeout = '5s';

-- ── 1. Os mapas ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.empreendimento_mapas (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empreendimento_id UUID NOT NULL REFERENCES public.empreendimentos(id) ON DELETE CASCADE,
    tipo              TEXT NOT NULL,
    tipologia_chave   TEXT,
    imagem_url        TEXT NOT NULL,
    imagem_path       TEXT NOT NULL,
    created_by        UUID DEFAULT auth.uid(),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT empreendimento_mapas_tipo_conhecido CHECK (tipo IN ('LAZER', 'TIPOLOGIA')),
    -- O lazer é do empreendimento inteiro; a planta é de UMA tipologia.
    CONSTRAINT empreendimento_mapas_tipologia_so_na_planta CHECK ((tipo = 'TIPOLOGIA') = (tipologia_chave IS NOT NULL AND btrim(tipologia_chave) <> '')),
    CONSTRAINT empreendimento_mapas_imagem_preenchida CHECK (btrim(imagem_url) <> '' AND btrim(imagem_path) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_empreendimento_mapas_um_por_tipo
    ON public.empreendimento_mapas (empreendimento_id, tipo, COALESCE(tipologia_chave, ''));

COMMENT ON TABLE public.empreendimento_mapas IS
    'Espelho para o comprador (E5/E6): imagem com pinos do Empreendimento. LAZER = implantação do lazer (uma por empreendimento); TIPOLOGIA = planta da tipologia com pinos por cômodo.';

ALTER TABLE public.empreendimento_mapas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_access_empreendimento_mapas ON public.empreendimento_mapas;
CREATE POLICY org_access_empreendimento_mapas ON public.empreendimento_mapas
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.empreendimentos e
        WHERE e.id = empreendimento_mapas.empreendimento_id
          AND e.organization_id IN (SELECT public.empr_user_org_ids())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.empreendimentos e
        WHERE e.id = empreendimento_mapas.empreendimento_id
          AND e.organization_id IN (SELECT public.empr_user_org_ids())
    ));

-- Portal e link público leem por RPC: quem não tem sessão não toca a tabela.
REVOKE ALL ON TABLE public.empreendimento_mapas FROM PUBLIC;
REVOKE ALL ON TABLE public.empreendimento_mapas FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.empreendimento_mapas TO authenticated;

-- ── 2. Os pinos ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.empreendimento_mapa_pinos (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mapa_id    UUID NOT NULL REFERENCES public.empreendimento_mapas(id) ON DELETE CASCADE,
    x          NUMERIC NOT NULL,
    y          NUMERIC NOT NULL,
    ordem      INTEGER NOT NULL DEFAULT 0,
    -- Lazer: a área LAZER de Áreas comuns (nome, descrição e área vêm dela).
    area_id    UUID REFERENCES public.empreendimento_common_areas(id) ON DELETE SET NULL,
    foto_url   TEXT,
    foto_path  TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT empreendimento_mapa_pinos_dentro_da_imagem CHECK (x >= 0 AND x <= 1 AND y >= 0 AND y <= 1),
    CONSTRAINT empreendimento_mapa_pinos_foto_inteira CHECK ((foto_url IS NULL) = (foto_path IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_empreendimento_mapa_pinos_mapa ON public.empreendimento_mapa_pinos (mapa_id, ordem);
CREATE INDEX IF NOT EXISTS idx_empreendimento_mapa_pinos_area ON public.empreendimento_mapa_pinos (area_id);

COMMENT ON TABLE public.empreendimento_mapa_pinos IS
    'Pino de uma imagem de empreendimento_mapas: posição em fração (0–1) da imagem inteira, ordem (o número mostrado é a posição na ordem) e foto. No LAZER aponta para a área LAZER de empreendimento_common_areas.';

ALTER TABLE public.empreendimento_mapa_pinos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_access_empreendimento_mapa_pinos ON public.empreendimento_mapa_pinos;
CREATE POLICY org_access_empreendimento_mapa_pinos ON public.empreendimento_mapa_pinos
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.empreendimento_mapas m
        JOIN public.empreendimentos e ON e.id = m.empreendimento_id
        WHERE m.id = empreendimento_mapa_pinos.mapa_id
          AND e.organization_id IN (SELECT public.empr_user_org_ids())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.empreendimento_mapas m
        JOIN public.empreendimentos e ON e.id = m.empreendimento_id
        WHERE m.id = empreendimento_mapa_pinos.mapa_id
          AND e.organization_id IN (SELECT public.empr_user_org_ids())
    ));

REVOKE ALL ON TABLE public.empreendimento_mapa_pinos FROM PUBLIC;
REVOKE ALL ON TABLE public.empreendimento_mapa_pinos FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.empreendimento_mapa_pinos TO authenticated;

-- ── 3. O mapa do lazer como os portais o recebem ────────────────────────────
-- Só pinos com área LAZER do MESMO empreendimento (área apagada, tirada do Lazer ou de outro empreendimento → o pino
-- some). O número do pino = a posição nesta lista.
CREATE OR REPLACE FUNCTION public.fn_espelho_mapa_do_lazer(p_empreendimento_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $F$
    SELECT jsonb_build_object(
        'imagem_url', m.imagem_url,
        'pinos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'x', pn.x, 'y', pn.y,
                'nome', a.name, 'descricao', a.description, 'area', a.area,
                'foto_url', pn.foto_url
            ) ORDER BY pn.ordem, pn.created_at, pn.id)
            FROM public.empreendimento_mapa_pinos pn
            JOIN public.empreendimento_common_areas a ON a.id = pn.area_id
            WHERE pn.mapa_id = m.id
              AND a.category = 'LAZER'
              AND a.empreendimento_id = m.empreendimento_id
        ), '[]'::jsonb)
    )
    FROM public.empreendimento_mapas m
    WHERE m.empreendimento_id = p_empreendimento_id
      AND m.tipo = 'LAZER'
$F$;

REVOKE ALL ON FUNCTION public.fn_espelho_mapa_do_lazer(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_espelho_mapa_do_lazer(uuid) TO service_role;

-- ── 4a. Portal do Corretor (e, por ele, o link público do comprador) ──────────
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
$function$
;

REVOKE ALL ON FUNCTION public.fn_broker_portal_get_espelho(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(text) TO anon, authenticated, service_role;

-- ── 4b. Portal do Investidor (corpo das duas funções do investidor) ─────────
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
$function$
;

REVOKE ALL ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) TO service_role;
