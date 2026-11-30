-- Capa da oportunidade com várias mídias (30/11/2026, pedidos do usuário: "permita upload de vídeo" e "permita mais
-- de uma imagem ou vídeo com transição automática com ajuste de tempo de cada transição").
-- 1. investor_opportunities.capa_midias: lista [{url, tipo: IMAGEM|VIDEO, segundos}] em ordem (utils/capaDaOportunidade.ts).
--    thumbnail_url segue sendo a 1ª IMAGEM (listas e miniaturas). Os grants da tabela são de tabela inteira: a coluna
--    nova já é coberta; a RLS das linhas não muda.
-- 2. Bucket empreendimento-midia: limite de 5 MB → 50 MB, para caber um vídeo de capa (imagem segue em 5 MB no app;
--    os tipos aceitos não mudam: JPG, PNG, WEBP e MP4).
-- 3. fn_oportunidade_na_vitrine devolve capa_midias. Base: aplicar_20271130100000 (a que está em produção).

ALTER TABLE public.investor_opportunities ADD COLUMN IF NOT EXISTS capa_midias jsonb;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'investor_opportunities_capa_midias_lista') THEN
        ALTER TABLE public.investor_opportunities ADD CONSTRAINT investor_opportunities_capa_midias_lista
            CHECK (capa_midias IS NULL OR jsonb_typeof(capa_midias) = 'array');
    END IF;
END $$;

UPDATE storage.buckets SET file_size_limit = 52428800 WHERE id = 'empreendimento-midia';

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
        -- 30/11/2026: as mídias da capa (imagens e vídeos que se alternam, com o tempo de cada um).
        'capa_midias', o.capa_midias,
        'ticket_min', o.ticket_min,
        -- itens 21 e 28 (29/11/2026): contato da oportunidade e prazo da captação.
        'contato_whatsapp', o.contato_whatsapp,
        'captacao_ate', o.captacao_ate,
        -- Calendário de aportes (plano 2026-11-29-portal-investidor-calendario-de-aportes): o acumulado de cada mês da
        -- versão, que o investidor já vê no gráfico "Curva S" da aba Viabilidade.
        'curva_de_exposicao', (
            SELECT jsonb_agg(jsonb_build_object('name', c.m ->> 'name', 'acc', (c.m ->> 'acc')::numeric) ORDER BY c.ord)
            FROM jsonb_array_elements(v.snapshot -> 'calculo' -> 'investidor' -> 'graficos' -> 'curvaS') WITH ORDINALITY AS c(m, ord)),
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
            'empreendimento_nome', emp.name, 'empreendimento_codigo', emp.code,
            -- item 34 (29/11/2026): endereço, coordenada do terreno e quem constrói, do Empreendimento.
            'endereco', NULLIF(concat_ws(', ', NULLIF(btrim(emp.endereco_street), ''), NULLIF(btrim(emp.endereco_number), '')), ''),
            'bairro', emp.endereco_neighborhood, 'cep', emp.endereco_zip_code,
            'latitude', emp.terreno_latitude, 'longitude', emp.terreno_longitude,
            'construtora', emp.construtora, 'incorporadora', emp.developer_name) END,
        'fotos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('url', f.url, 'legenda', f.legenda, 'tipologia', f.tipologia) ORDER BY f.grupo, f.ordem)
            FROM (
                SELECT 1 AS grupo, d.ordem, d.imagem_url AS url, COALESCE(d.legenda, d.tipologia) AS legenda, d.tipologia
                FROM public.empreendimento_tipologia_decorado d WHERE d.empreendimento_id = emp.id
                  AND d.publicado AND d.papel IN ('CORTE', 'AMBIENTE')  -- foto da vitrine: nunca maquete nem o MP4
                UNION ALL
                SELECT 2, 0, p.imagem_url, 'Planta — ' || p.tipologia, p.tipologia
                FROM public.empreendimento_tipologia_plantas p WHERE p.empreendimento_id = emp.id
                UNION ALL
                SELECT 3, vi.andar_de, vi.imagem_url, COALESCE(vi.legenda, 'Vista — ' || t.name), NULL::text
                FROM public.empreendimento_tower_vistas vi
                JOIN public.empreendimento_towers t ON t.id = vi.tower_id
                WHERE t.empreendimento_id = emp.id
            ) f
        ), '[]'::jsonb),
        -- 30/11/2026: as tipologias do EMPREENDIMENTO (Gestão de Unidades), contadas por tipologia e área — a versão
        -- congela os blocos do estudo do dia em que foi publicada e ficava sem as tipologias novas (Torre B do Garden).
        'unidades_do_empreendimento', CASE WHEN emp.id IS NULL THEN NULL ELSE COALESCE((
            SELECT jsonb_agg(jsonb_build_object('typology', g.typology, 'private_area', g.private_area, 'unidades', g.n)
                             ORDER BY g.typology, g.private_area)
            FROM (
                SELECT u.typology, u.private_area, count(*) AS n
                FROM public.empreendimento_units u
                JOIN public.empreendimento_towers t ON t.id = u.tower_id
                WHERE t.empreendimento_id = emp.id AND u.is_vendavel IS DISTINCT FROM FALSE
                GROUP BY u.typology, u.private_area
            ) g), '[]'::jsonb) END,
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
        SELECT e.id, e.name, e.code, e.endereco_city, e.endereco_state, e.project_id,
               e.endereco_street, e.endereco_number, e.endereco_neighborhood, e.endereco_zip_code,
               e.terreno_latitude, e.terreno_longitude, e.construtora, e.developer_name
        FROM public.empreendimentos e
        WHERE o.imovib_study_id IS NOT NULL
          AND e.imovib_study_id = o.imovib_study_id
          AND e.organization_id = o.organization_id
        ORDER BY e.created_at
        LIMIT 1
    ) emp ON TRUE;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_oportunidade_na_vitrine(public.investor_opportunities) FROM PUBLIC, anon, authenticated;
