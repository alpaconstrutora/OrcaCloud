-- ============================================================
-- LANDING DA OPORTUNIDADE — Entrega 2: vistas e lazer (04/12/2026),
-- docs/planos/2026-12-04-oportunidade-landing-e2-plano.md, Task 1. Sobre aplicar_20271204210000.
--
-- As vistas e os pontos moram em investor_opportunities.landing.vistas (jsonb que já existe e já chega à página).
-- O ponto guarda só a posição e o area_id; o cartão (nome, descrição, área) vem de Empreendimento › Áreas comuns
-- (decisão do usuário, 04/12: "opção 1"). fn_landing_resposta passa a devolver oportunidade.areas_de_lazer: só as
-- áreas LAZER do empreendimento da oportunidade que algum ponto usa (área apagada ou tirada do Lazer → o ponto some).
-- O resto da função é o mesmo de aplicar_20271204210000.
--
-- ⚠️ ORDEM: aplicar ANTES do merge do código.
-- ============================================================

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.fn_landing_resposta(v_opp public.investor_opportunities, p_nome text, p_telefone text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $F$
DECLARE
    v_hoje   date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    v_vit    jsonb;
    v_ver    jsonb;
    v_versao jsonb;
    v_emp    uuid;
    v_areas  jsonb;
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
                'areas_de_lazer', v_areas),
        'versao', v_versao,
        'destinatario', jsonb_build_object('nome', p_nome, 'telefone', p_telefone)
    );
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) FROM PUBLIC, anon, authenticated;

-- ── Conferência ──────────────────────────────────────────────────────────────
DO $V$
DECLARE
    r jsonb;
BEGIN
    IF has_function_privilege('anon', 'public.fn_landing_resposta(public.investor_opportunities, text, text)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.fn_landing_resposta(public.investor_opportunities, text, text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'miolo da landing executável fora do servidor';
    END IF;
    -- Em cada oportunidade publicada: areas_de_lazer é lista, e cada cartão só tem id, nome, descrição e área.
    FOR r IN SELECT public.fn_landing_resposta(o, 'x', NULL) FROM public.investor_opportunities o WHERE o.is_published LOOP
        IF r ->> 'estado' = 'ativa' AND jsonb_typeof(r -> 'oportunidade' -> 'areas_de_lazer') IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'areas_de_lazer não é lista: %', r -> 'oportunidade' ->> 'title';
        END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(r -> 'oportunidade' -> 'areas_de_lazer', '[]'::jsonb)) c, jsonb_object_keys(c) k
                    WHERE k NOT IN ('id', 'nome', 'descricao', 'area')) THEN
            RAISE EXCEPTION 'cartão do lazer com chave a mais: %', r -> 'oportunidade' ->> 'title';
        END IF;
    END LOOP;
END;
$V$;
