-- Portal do Investidor — item 25 do plano docs/planos/2026-11-28-portal-investidor-captacao.md (29/11/2026).
-- Decisão do usuário: "título em Oportunidades é nome interno; título do empreendimento vem do Empreendimento
-- ("Garden Cambuhy"). Deve mostrar automaticamente."
-- A vitrine (link do investidor) passa a devolver, em local, o nome e o código do empreendimento ligado ao estudo;
-- o front tira o código da frente do nome (utils/nomeParaOInvestidor.ts). Base: a definição em produção de 29/11.
-- Só acrescenta duas chaves ao JSON; função SQL comum (não DEFINER), ACL mantida pelo CREATE OR REPLACE.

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
