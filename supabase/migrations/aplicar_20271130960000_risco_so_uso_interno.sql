-- Viabilidade para o investidor (30/11/2026): risco "Só uso interno".
-- A matriz de riscos do estudo mistura riscos do negócio e pendências internas da equipe
-- ("SPE da captação não cadastrada"). O gestor marca as internas; a versão congela a marca
-- (snapshot.relatorio.riscos[].so_interno) e o portal do investidor não as recebe.
-- Vale a partir da próxima versão: a versão já publicada tem a tabela de riscos dentro dos números
-- congelados (calculo.investidor.secoes), que o PDF usa.

ALTER TABLE public.imovib_risks ADD COLUMN IF NOT EXISTS so_interno boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.imovib_risks.so_interno IS 'Pendência interna da equipe: não vai ao investidor (portal e edição do investidor do relatório).';

CREATE OR REPLACE FUNCTION public.fn_investor_portal_get_versao(p_token text, p_opportunity_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_tok    public.investor_portal_tokens;
    v_orgs   UUID[];
    v_opp    public.investor_opportunities;
    v_ver    public.imovib_study_versions;
    v_org    public.organizations;
    v_rel    JSONB;
BEGIN
    SELECT * INTO v_tok
    FROM public.investor_portal_tokens
    WHERE token = p_token AND is_active = TRUE AND expires_at > NOW();
    IF NOT FOUND THEN RETURN '{"valid":false,"error":"unauthorized"}'::jsonb; END IF;

    -- As organizações do investidor (a dele + as compartilhadas, se "Disponível em todas").
    v_orgs := public.fn_orgs_do_investidor(v_tok.investor_id) || v_tok.org_id;

    SELECT * INTO v_opp
    FROM public.investor_opportunities
    WHERE id = p_opportunity_id
      AND organization_id = ANY(v_orgs)
      AND is_published = TRUE;
    IF NOT FOUND OR v_opp.imovib_study_id IS NULL THEN RETURN '{"valid":false,"error":"forbidden"}'::jsonb; END IF;

    -- O estudo é da organização da oportunidade.
    IF NOT EXISTS (SELECT 1 FROM public.imovib_studies s WHERE s.id = v_opp.imovib_study_id AND s.organization_id = v_opp.organization_id) THEN
        RETURN '{"valid":false,"error":"forbidden"}'::jsonb;
    END IF;

    IF v_opp.imovib_version_id IS NULL THEN
        RETURN '{"valid":false,"error":"sem_versao"}'::jsonb;
    END IF;

    SELECT * INTO v_ver
    FROM public.imovib_study_versions
    WHERE id = v_opp.imovib_version_id AND study_id = v_opp.imovib_study_id;
    IF NOT FOUND THEN RETURN '{"valid":false,"error":"not_found"}'::jsonb; END IF;

    SELECT * INTO v_org FROM public.organizations WHERE id = v_opp.organization_id;
    v_rel := v_ver.snapshot -> 'relatorio';

    RETURN jsonb_build_object(
        'valid', TRUE,
        -- Parecer, critérios e notas de fonte são internos (CHAVES_INTERNAS_DO_ESTUDO no front);
        -- cenários e listas do relatório saem em chaves próprias, recortadas.
        'study', v_ver.snapshot - ARRAY['premise_notes', 'recommendation', 'recommendation_notes',
           'recommended_by', 'recommended_at', 'hurdle_irr_spread', 'hurdle_margin_percent', 'hurdle_max_exposure',
           'recommendation_snapshot', 'recommended_by_user_id', 'cenarios', 'relatorio', 'calculo'],
        'cenarios', public.fn_investidor_lista_recortada(v_ver.snapshot -> 'cenarios', ARRAY['id', 'name', 'kind', 'choques', 'sort_order']),
        'relatorio', jsonb_build_object(
            'comparaveis', public.fn_investidor_lista_recortada(v_rel -> 'comparaveis', ARRAY['id', 'name', 'distance_km', 'launch_date', 'total_units', 'sold_units', 'price_sqm', 'appreciation_pct']),
            'riscos', public.fn_investidor_lista_recortada(
                -- 30/11/2026: risco marcado "Só uso interno" no estudo (pendência da equipe) não vai ao investidor.
                (SELECT COALESCE(jsonb_agg(x ORDER BY o), '[]'::jsonb)
                   FROM jsonb_array_elements(COALESCE(v_rel -> 'riscos', '[]'::jsonb)) WITH ORDINALITY AS t(x, o)
                  WHERE NOT COALESCE((x ->> 'so_interno')::boolean, FALSE)), ARRAY['id', 'category', 'description', 'probability', 'impact', 'mitigation', 'status', 'sort_order']),
            'dueDiligence', public.fn_investidor_lista_recortada(v_rel -> 'dueDiligence', ARRAY['id', 'item_key', 'label', 'status', 'notes', 'sort_order']),
            'socios', public.fn_investidor_lista_recortada(v_rel -> 'socios', ARRAY['id', 'name', 'share_percent', 'capital_percent', 'sort_order'])
        ),
        -- Os números congelados: SÓ a parte do investidor (a edição interna, com parecer, fica no banco).
        'calculo', v_ver.snapshot -> 'calculo' -> 'investidor',
        'versao', jsonb_build_object('id', v_ver.id, 'label', v_ver.label, 'created_at', v_ver.created_at),
        'organizacao', jsonb_build_object('name', v_org.name, 'logo_url', v_org.logo_url)
    );
END;
$function$
;
-- SECURITY DEFINER recriada: repete o REVOKE de PUBLIC e o GRANT do link do investidor (o token é validado dentro).
REVOKE EXECUTE ON FUNCTION public.fn_investor_portal_get_versao(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_investor_portal_get_versao(TEXT, UUID) TO anon, authenticated;
