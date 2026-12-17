-- Página de venda, formato "Prédio que gira — vistas" (P1, 17/12/2026, docs/planos/2026-12-17-predio-que-gira.md).
--
-- fn_pagina_de_venda_resposta(p_emp, p_visiveis) — a definição QUE ESTÁ NO BANCO (pg_get_functiondef em 17/12/2026,
-- igual à de aplicar_20271216700000_pagina_de_venda_nos_links.sql) com o formato novo `GIRO_VISTAS`:
--   - chaves explícitas: formato, versao, publicada, titulo, vistas [{id, nome, imagem {url, url_celular}, largura,
--     altura, fachadas}], unidades, plantas — o caminho no bucket (path) fica de fora, como na "Fachada que acende";
--   - as unidades são as das células de TODAS as vistas, com a mesma regra de situação e preço (D13 + "Exibir
--     preço"; no link do comprador, a que o corretor não vê sai 'indisponivel' sem preço);
--   - o formato "Fachada que acende" responde exatamente como antes.
-- fn_landing_resposta e fn_espelho_publico_get não mudam: já chamam este miolo.
--
-- REGRA #7:
--   Pergunta 1 (OR que libera linha): nenhuma policy nova; nenhuma leitura nova de tabela.
--   Pergunta 2 (quem executa): ACL de hoje repetida — só service_role (miolo chamado pelas duas funções dos links,
--     que rodam como dono).
-- Idempotente (CREATE OR REPLACE + REVOKE/GRANT).

CREATE OR REPLACE FUNCTION public.fn_pagina_de_venda_resposta(p_emp uuid, p_visiveis uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $F$
DECLARE
    v_p        jsonb;
    v_formato  text;
    v_vistas   jsonb;
    v_fachadas jsonb;
    v_unidades jsonb;
    v_plantas  jsonb;
BEGIN
    IF p_emp IS NULL THEN RETURN NULL; END IF;
    SELECT e.pagina_de_venda INTO v_p FROM public.empreendimentos e WHERE e.id = p_emp;
    IF jsonb_typeof(v_p) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
    v_formato := v_p ->> 'formato';
    IF v_formato IS NULL OR v_formato NOT IN ('FACHADA_QUE_ACENDE', 'GIRO_VISTAS')
       OR (v_p -> 'publicada') IS DISTINCT FROM 'true'::jsonb THEN
        RETURN NULL;
    END IF;

    IF v_formato = 'GIRO_VISTAS' THEN
        -- Vistas fixas: cada vista com a sua imagem (só url e url_celular) e as suas fachadas; vista sem imagem fica de fora.
        v_vistas := COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                        'id', vi.v -> 'id',
                        'nome', vi.v -> 'nome',
                        'imagem', jsonb_build_object('url', vi.v -> 'imagem' ->> 'url',
                                                     'url_celular', vi.v -> 'imagem' ->> 'url_celular'),
                        'largura', vi.v -> 'largura',
                        'altura', vi.v -> 'altura',
                        'fachadas', CASE WHEN jsonb_typeof(vi.v -> 'fachadas') = 'array' THEN vi.v -> 'fachadas' ELSE '[]'::jsonb END)
                    ORDER BY vi.n)
              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_p -> 'vistas') = 'array' THEN v_p -> 'vistas' ELSE '[]'::jsonb END)
                   WITH ORDINALITY AS vi(v, n)
             WHERE jsonb_typeof(vi.v -> 'imagem') = 'object'
               AND COALESCE(vi.v -> 'imagem' ->> 'url', '') <> ''
        ), '[]'::jsonb);
        v_fachadas := COALESCE((
            SELECT jsonb_agg(fa.f)
              FROM jsonb_array_elements(v_vistas) AS vi(v),
                   jsonb_array_elements(vi.v -> 'fachadas') AS fa(f)
        ), '[]'::jsonb);
    ELSE
        v_fachadas := CASE WHEN jsonb_typeof(v_p -> 'fachadas') = 'array' THEN v_p -> 'fachadas' ELSE '[]'::jsonb END;
    END IF;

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

    IF v_formato = 'GIRO_VISTAS' THEN
        RETURN jsonb_build_object(
            'formato', 'GIRO_VISTAS',
            'versao', 1,
            'publicada', TRUE,
            'titulo', v_p -> 'titulo',
            'vistas', v_vistas,
            'unidades', v_unidades,
            'plantas', v_plantas
        );
    END IF;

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
