-- aplicar_20271201900000_imovib_auditoria_ia.sql
--
-- Imovib — parecer da IA sobre a Auditoria do estudo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md,
-- Entrega 2). A Edge imovib-auditoria-ia manda os achados das regras e os números-resumo do estudo para a API
-- da Anthropic com a chave da PLATAFORMA e grava o parecer no próprio estudo.
--
-- 1. imovib_studies.auditoria_ia (jsonb): o último parecer — { texto, pontos[], observacoes[], gerado_em,
--    gerado_por, gerado_por_nome, modelo, assinatura }. `assinatura` é o hash do que a IA leu: a tela compara com
--    a auditoria atual e diz "o estudo mudou desde este parecer". Gravado pela Edge com o JWT do usuário (RLS de
--    imovib_studies + trava de edição de versão valem).
-- 2. Limite diário (o molde de _read_matricula_cota, aplicar_20271116901200):
--      * por USUÁRIO, somando as organizações dele → 40 pareceres por dia;
--      * por ORGANIZAÇÃO → 150 por dia.
--    Bem acima do uso real (um parecer por estudo quando ele muda); existem para conter laço, não para racionar.
--    Estouro → ERRCODE 54000; a Edge devolve 429 com a mensagem. A recusa desfaz os incrementos.
--
-- REGRA #7: imovib_auditoria_ia_uso com RLS e ZERO policy, sem privilégio de tabela para os papéis da API;
-- _imovib_auditoria_ia_cota executável SÓ por service_role (a Edge, depois de exigirMembro).
--
-- ⚠️ Aplicar à mão ANTES de publicar a Edge: `npx supabase db query --linked -f <este arquivo>`.
--    NUNCA `supabase db push` (histórico de migrations furado — ver CLAUDE.md).

SET lock_timeout = '5s';

ALTER TABLE public.imovib_studies ADD COLUMN IF NOT EXISTS auditoria_ia JSONB;

COMMENT ON COLUMN public.imovib_studies.auditoria_ia IS
    'Último parecer da IA sobre a Auditoria do estudo (Edge imovib-auditoria-ia): texto, pontos, observacoes, '
    'gerado_em, gerado_por, gerado_por_nome, modelo, assinatura (hash do que a IA leu).';

-- ── Contagem de uso ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.imovib_auditoria_ia_uso (
    escopo TEXT NOT NULL CHECK (escopo IN ('usuario', 'organizacao')),
    chave  UUID NOT NULL,
    dia    DATE NOT NULL,
    n      INT  NOT NULL DEFAULT 0,
    PRIMARY KEY (escopo, chave, dia)
);

COMMENT ON TABLE public.imovib_auditoria_ia_uso IS
    'Parecer da IA da Auditoria do Imovib: uso por usuário e por organização, por dia — o limite da Edge '
    'imovib-auditoria-ia. RLS sem policy: escrita só por _imovib_auditoria_ia_cota (SECURITY DEFINER).';

REVOKE ALL ON TABLE public.imovib_auditoria_ia_uso FROM PUBLIC, anon, authenticated;
ALTER TABLE public.imovib_auditoria_ia_uso ENABLE ROW LEVEL SECURITY;
-- Sem policy de propósito.

-- ── Cota (interno) ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._imovib_auditoria_ia_cota(p_user UUID, p_org UUID)
RETURNS VOID
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_dia DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    v_n   INT;
BEGIN
    IF p_user IS NULL OR p_org IS NULL THEN
        RAISE EXCEPTION 'usuário e organização são obrigatórios' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.imovib_auditoria_ia_uso AS u (escopo, chave, dia, n)
    VALUES ('usuario', p_user, v_dia, 1)
    ON CONFLICT (escopo, chave, dia) DO UPDATE SET n = u.n + 1
    RETURNING u.n INTO v_n;

    IF v_n > 40 THEN
        RAISE EXCEPTION 'Limite diário de pareceres da IA atingido — tente de novo amanhã.' USING ERRCODE = '54000';
    END IF;

    INSERT INTO public.imovib_auditoria_ia_uso AS u (escopo, chave, dia, n)
    VALUES ('organizacao', p_org, v_dia, 1)
    ON CONFLICT (escopo, chave, dia) DO UPDATE SET n = u.n + 1
    RETURNING u.n INTO v_n;

    IF v_n > 150 THEN
        RAISE EXCEPTION 'Limite diário de pareceres da IA desta organização atingido — tente de novo amanhã.' USING ERRCODE = '54000';
    END IF;

    DELETE FROM public.imovib_auditoria_ia_uso u
     WHERE ((u.escopo = 'usuario' AND u.chave = p_user) OR (u.escopo = 'organizacao' AND u.chave = p_org))
       AND u.dia < v_dia - 2;
END;
$$;

-- Interno: nenhum papel da API executa; só a Edge, como service_role.
REVOKE EXECUTE ON FUNCTION public._imovib_auditoria_ia_cota(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public._imovib_auditoria_ia_cota(UUID, UUID) TO service_role;

-- ── Portal do investidor: o parecer da IA é interno ─────────────────────────
-- A versão congela a linha inteira do estudo (snapshot); o portal tira as chaves internas. auditoria_ia entra na
-- lista — a mesma de CHAVES_INTERNAS_DO_ESTUDO (utils/imovibVersoes.ts). Corpo igual ao de
-- aplicar_20271130960000 (conferido com o banco em 01/12/2026), só com a chave a mais.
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
           'recommendation_snapshot', 'recommended_by_user_id', 'auditoria_ia', 'cenarios', 'relatorio', 'calculo'],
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
