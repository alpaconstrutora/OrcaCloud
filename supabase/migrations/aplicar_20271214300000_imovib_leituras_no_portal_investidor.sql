-- Viabilidade › Premissas › Mercado › Leituras do Painel do mercado no Portal do Investidor (F5 do plano
-- docs/planos/2026-12-14-imovib-mercado-do-painel.md). Pedido do usuário (14/12/2026): "Sim, mas o usuário
-- decide quais devem aparecer no portal do investidor".
--
-- 1. imovib_market_readings.no_portal_investidor: a escolha por leitura, DESLIGADA por padrão (as leituras
--    citam anúncios de imobiliárias; nem toda interessa ao investidor). A versão congelada copia a linha
--    inteira (snapshot.relatorio.leituras), então a marca vale a partir da próxima versão publicada.
-- 2. fn_oportunidade_versao_do_investidor (o miolo do portal, sem EXECUTE para ninguém): passa a levar
--    relatorio.leituras só com as marcadas, recortadas às colunas da tabela (sem criado_por).
--    A landing pública (fn_landing_resposta) monta o próprio relatorio só com os riscos: não recebe leituras.
--    Corpo copiado da definição em produção (pg_get_functiondef, 14/12) — só a chave 'leituras' é nova.
--
-- Sem função DEFINER nova; o miolo é recriado com o mesmo REVOKE. Idempotente.
-- Desfazer:
--   ALTER TABLE public.imovib_market_readings DROP COLUMN IF EXISTS no_portal_investidor;
--   e recriar o miolo de aplicar_20271204200000_landing_da_oportunidade.sql.

ALTER TABLE public.imovib_market_readings ADD COLUMN IF NOT EXISTS no_portal_investidor boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.imovib_market_readings.no_portal_investidor IS
    'Mostrar ao investidor: a leitura entra no Portal do Investidor e no PDF do investidor (a partir da próxima versão publicada).';

CREATE OR REPLACE FUNCTION public.fn_oportunidade_versao_do_investidor(v_opp public.investor_opportunities)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
    v_ver    public.imovib_study_versions;
    v_org    public.organizations;
    v_rel    JSONB;
BEGIN
    IF v_opp.imovib_study_id IS NULL THEN RETURN '{"valid":false,"error":"forbidden"}'::jsonb; END IF;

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
           'recommendation_snapshot', 'recommended_by_user_id', 'auditoria_ia', 'cenarios', 'relatorio', 'calculo'],
        'cenarios', public.fn_investidor_lista_recortada(v_ver.snapshot -> 'cenarios', ARRAY['id', 'name', 'kind', 'choques', 'sort_order']),
        'relatorio', jsonb_build_object(
            'comparaveis', public.fn_investidor_lista_recortada(v_rel -> 'comparaveis', ARRAY['id', 'name', 'distance_km', 'launch_date', 'total_units', 'sold_units', 'price_sqm', 'appreciation_pct']),
            'riscos', public.fn_investidor_lista_recortada(
                -- 30/11/2026: risco marcado "Só uso interno" no estudo (pendência da equipe) não sai da empresa.
                (SELECT COALESCE(jsonb_agg(x ORDER BY o), '[]'::jsonb)
                   FROM jsonb_array_elements(COALESCE(v_rel -> 'riscos', '[]'::jsonb)) WITH ORDINALITY AS t(x, o)
                  WHERE NOT COALESCE((x ->> 'so_interno')::boolean, FALSE)), ARRAY['id', 'category', 'description', 'probability', 'impact', 'mitigation', 'status', 'sort_order']),
            'dueDiligence', public.fn_investidor_lista_recortada(v_rel -> 'dueDiligence', ARRAY['id', 'item_key', 'label', 'status', 'notes', 'sort_order']),
            'socios', public.fn_investidor_lista_recortada(v_rel -> 'socios', ARRAY['id', 'name', 'share_percent', 'capital_percent', 'sort_order']),
            -- 14/12/2026: leituras do Painel do mercado, SÓ as marcadas "Mostrar ao investidor" no estudo.
            'leituras', public.fn_investidor_lista_recortada(
                (SELECT COALESCE(jsonb_agg(x ORDER BY o), '[]'::jsonb)
                   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_rel -> 'leituras') = 'array' THEN v_rel -> 'leituras' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(x, o)
                  WHERE COALESCE((x ->> 'no_portal_investidor')::boolean, FALSE)), ARRAY['id', 'leitura', 'titulo', 'recorte', 'tabela', 'nota', 'n_anuncios', 'lida_em', 'ordem', 'no_portal_investidor'])
        ),
        -- Os números congelados: SÓ a parte do investidor (a edição interna, com parecer, fica no banco).
        'calculo', v_ver.snapshot -> 'calculo' -> 'investidor',
        'versao', jsonb_build_object('id', v_ver.id, 'label', v_ver.label, 'created_at', v_ver.created_at),
        'organizacao', jsonb_build_object('name', v_org.name, 'logo_url', v_org.logo_url)
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_oportunidade_versao_do_investidor(public.investor_opportunities) FROM PUBLIC, anon, authenticated;
