-- Portal do Investidor — itens 21, 26 e 28 do plano docs/planos/2026-11-28-portal-investidor-captacao.md (29/11/2026).
-- Decisões do usuário:
--   21: contato "Em cada oportunidade" — WhatsApp cadastrado em Oportunidades › Editar;
--   26: "de acordo" (validade visível no portal e registro de cada abertura do link) e prazo padrão "90 dias";
--   28: "de acordo" — prazo da captação vira campo novo na oportunidade.
-- Depende de aplicar_20271129990000 (a vitrine com o nome do empreendimento) — esta é a versão seguinte dela.

-- ── 21 e 28: colunas novas na oportunidade ───────────────────────────────────────────────────────────────────
ALTER TABLE public.investor_opportunities
    ADD COLUMN IF NOT EXISTS contato_whatsapp TEXT,
    ADD COLUMN IF NOT EXISTS captacao_ate DATE;
COMMENT ON COLUMN public.investor_opportunities.contato_whatsapp IS 'WhatsApp do contato da captação (só dígitos, com DDI). Item 21 do plano 2026-11-28.';
COMMENT ON COLUMN public.investor_opportunities.captacao_ate IS 'Data-limite da captação mostrada ao investidor. Item 28 do plano 2026-11-28.';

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
        -- itens 21 e 28 (29/11/2026): contato da oportunidade e prazo da captação.
        'contato_whatsapp', o.contato_whatsapp,
        'captacao_ate', o.captacao_ate,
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
            'cidade', emp.endereco_city, 'uf', emp.endereco_state, 'obra_id', emp.project_id,
            -- item 25 (29/11/2026): o investidor lê o nome do empreendimento, não o título interno.
            'empreendimento_nome', emp.name, 'empreendimento_codigo', emp.code) END,
        'fotos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('url', f.url, 'legenda', f.legenda) ORDER BY f.grupo, f.ordem)
            FROM (
                SELECT 1 AS grupo, d.ordem, d.imagem_url AS url, COALESCE(d.legenda, d.tipologia) AS legenda
                FROM public.empreendimento_tipologia_decorado d WHERE d.empreendimento_id = emp.id
                  AND d.publicado AND d.papel IN ('CORTE', 'AMBIENTE')  -- foto da vitrine: nunca maquete nem o MP4
                UNION ALL
                SELECT 2, 0, p.imagem_url, 'Planta â€” ' || p.tipologia
                FROM public.empreendimento_tipologia_plantas p WHERE p.empreendimento_id = emp.id
                UNION ALL
                SELECT 3, vi.andar_de, vi.imagem_url, COALESCE(vi.legenda, 'Vista â€” ' || t.name)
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
        SELECT e.id, e.name, e.code, e.endereco_city, e.endereco_state, e.project_id
        FROM public.empreendimentos e
        WHERE o.imovib_study_id IS NOT NULL
          AND e.imovib_study_id = o.imovib_study_id
          AND e.organization_id = o.organization_id
        ORDER BY e.created_at
        LIMIT 1
    ) emp ON TRUE;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_oportunidade_na_vitrine(public.investor_opportunities) FROM PUBLIC, anon, authenticated;

-- ── 26: registro de cada abertura do link ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.investor_portal_acessos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_id    UUID REFERENCES public.investor_portal_tokens(id) ON DELETE SET NULL,
    investor_id UUID NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
    org_id      UUID NOT NULL,
    acessado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS investor_portal_acessos_investidor_idx ON public.investor_portal_acessos (investor_id, acessado_em DESC);
ALTER TABLE public.investor_portal_acessos ENABLE ROW LEVEL SECURITY;
-- Só a RPC do link grava (SECURITY DEFINER); quem lê é quem gerencia os links da org — a mesma regra de
-- investor_portal_tokens (investor_tokens_select). Nada de escrita pelo cliente.
REVOKE ALL ON public.investor_portal_acessos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.investor_portal_acessos TO authenticated;
DROP POLICY IF EXISTS investor_portal_acessos_select ON public.investor_portal_acessos;
CREATE POLICY investor_portal_acessos_select ON public.investor_portal_acessos
    FOR SELECT TO authenticated
    USING (public.investor_portal_can_manage_tokens(org_id));

-- A RPC que abre o link: devolve a validade (o portal mostra "válido até") e, vencido, diz que venceu e quando;
-- cada abertura válida vira uma linha em investor_portal_acessos (last_used_at continua sendo o último uso).
CREATE OR REPLACE FUNCTION public.investor_portal_get_data(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_tok public.investor_portal_tokens;
    v_inv public.investors;
BEGIN
    SELECT * INTO v_tok
    FROM public.investor_portal_tokens
    WHERE token = p_token AND is_active = TRUE;
    IF NOT FOUND THEN
        RETURN '{"valid":false}'::jsonb;
    END IF;
    IF v_tok.expires_at <= NOW() THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'expired', 'expires_at', v_tok.expires_at);
    END IF;

    SELECT * INTO v_inv FROM public.investors WHERE id = v_tok.investor_id;
    IF NOT FOUND THEN
        RETURN '{"valid":false}'::jsonb;
    END IF;

    UPDATE public.investor_portal_tokens SET last_used_at = NOW() WHERE id = v_tok.id;
    INSERT INTO public.investor_portal_acessos (token_id, investor_id, org_id) VALUES (v_tok.id, v_tok.investor_id, v_tok.org_id);

    RETURN jsonb_build_object(
        'valid',    TRUE,
        'investor', jsonb_build_object(
            'id',              v_inv.id,
            'name',            v_inv.name,
            'email',           v_inv.email,
            'phone',           v_inv.phone,
            'organization_id', v_inv.organization_id,
            -- Só as abas liberadas pelo gestor; o resto de settings é interno.
            'settings',        jsonb_build_object('investorPortalTabs', v_inv.settings -> 'investorPortalTabs')
        ),
        'org_id',     v_tok.org_id,
        'expires_at', v_tok.expires_at
    );
END;
$function$;

-- O link é aberto sem login (anon) e pelo login por e-mail (authenticated): os dois continuam podendo chamar.
REVOKE EXECUTE ON FUNCTION public.investor_portal_get_data(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.investor_portal_get_data(text) TO anon, authenticated;
