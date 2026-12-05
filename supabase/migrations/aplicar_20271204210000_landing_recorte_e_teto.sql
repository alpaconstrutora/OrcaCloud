-- ============================================================
-- LANDING DA OPORTUNIDADE — correções da revisão final (04/12/2026), sobre aplicar_20271204200000.
--
-- 1. RECORTE PRÓPRIO. O link é público e circula (D12): o anônimo recebia a versão inteira do investidor (estudo,
--    sócios, due diligence, comparáveis, cenários, custo do terreno) e a vitrine com ids internos. Agora recebe só o
--    que a página mostra: indicadores usados pela régua, marcos, quantos meses tem o fluxo, riscos (sem os "Só uso
--    interno", já tirados pelo miolo) e o rótulo da versão; da oportunidade, uma lista explícita de chaves.
--    O Portal do Investidor NÃO muda (fn_investor_portal_get_versao e o miolo ficam como estão).
-- 2. TETO. Cada interesse novo dispara e-mail aos administradores (trg_notify_opportunity_interest): no máximo
--    5 interesses novos por link a cada 24 h. Quem passa disso é mandado ao WhatsApp.
-- 3. DIA DE BRASÍLIA. `captacao_ate` vence pelo dia de America/Sao_Paulo (o servidor está em UTC: das 21h à
--    meia-noite do último dia a página já dizia "encerrada").
--
-- ⚠️ ORDEM: aplicar ANTES do merge do código (o front passa a ler o recorte).
-- ============================================================

SET lock_timeout = '5s';

-- Só as chaves pedidas de um objeto jsonb (null/não-objeto → null). Puro.
CREATE OR REPLACE FUNCTION public.fn_landing_so_as_chaves(p_obj jsonb, p_chaves text[])
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $F$
    SELECT CASE WHEN jsonb_typeof(p_obj) = 'object'
        THEN COALESCE((SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(p_obj) AS e WHERE e.key = ANY(p_chaves)), '{}'::jsonb)
    END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_so_as_chaves(jsonb, text[]) FROM PUBLIC, anon, authenticated;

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
BEGIN
    -- Despublicada ou com a captação vencida: só o título e o WhatsApp do contato.
    IF NOT COALESCE(v_opp.is_published, FALSE) OR (v_opp.captacao_ate IS NOT NULL AND v_opp.captacao_ate < v_hoje) THEN
        RETURN jsonb_build_object('valid', TRUE, 'estado', 'encerrada',
            'oportunidade', jsonb_build_object('title', v_opp.title, 'contato_whatsapp', v_opp.contato_whatsapp));
    END IF;

    v_vit := public.fn_oportunidade_na_vitrine(v_opp);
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
                'landing', v_opp.landing),
        'versao', v_versao,
        'destinatario', jsonb_build_object('nome', p_nome, 'telefone', p_telefone)
    );
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_landing_interesse(p_token text, p_nome text, p_telefone text, p_valor numeric)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_link public.oportunidade_landing_links;
    v_opp  public.investor_opportunities;
    v_nome text := btrim(COALESCE(p_nome, ''));
    v_tel  text := btrim(COALESCE(p_telefone, ''));
    v_msg  text;
    v_id   uuid;
BEGIN
    SELECT * INTO v_link FROM public.oportunidade_landing_links
    WHERE token = p_token AND ativo AND expira_em > now();
    IF NOT FOUND THEN RETURN jsonb_build_object('valid', FALSE, 'motivo', 'Este link não está mais disponível.'); END IF;

    SELECT * INTO v_opp FROM public.investor_opportunities WHERE id = v_link.opportunity_id;
    IF NOT FOUND OR NOT COALESCE(v_opp.is_published, FALSE)
       OR (v_opp.captacao_ate IS NOT NULL AND v_opp.captacao_ate < (now() AT TIME ZONE 'America/Sao_Paulo')::date) THEN
        RETURN jsonb_build_object('valid', FALSE, 'motivo', 'A captação desta oportunidade foi encerrada.');
    END IF;

    IF v_nome = '' OR length(v_nome) > 200 THEN
        RETURN jsonb_build_object('valid', FALSE, 'motivo', 'Informe seu nome.');
    END IF;
    IF length(regexp_replace(v_tel, '\D', '', 'g')) < 10 OR length(v_tel) > 40 THEN
        RETURN jsonb_build_object('valid', FALSE, 'motivo', 'Informe um telefone com DDD.');
    END IF;
    IF p_valor IS NULL OR p_valor <= 0 THEN
        RETURN jsonb_build_object('valid', FALSE, 'motivo', 'Informe o valor que pretende aportar.');
    END IF;
    IF v_opp.ticket_min IS NOT NULL AND p_valor < v_opp.ticket_min THEN
        RETURN jsonb_build_object('valid', FALSE, 'motivo', 'O valor está abaixo do aporte mínimo desta oportunidade.');
    END IF;

    -- Teto: cada interesse NOVO manda e-mail aos administradores. Atualizar o próprio (mesmo telefone) não conta.
    IF (SELECT count(*) FROM public.opportunity_interests i
         WHERE i.landing_link_id = v_link.id AND i.created_at > now() - interval '1 day') >= 5
       AND NOT EXISTS (SELECT 1 FROM public.opportunity_interests i
         WHERE i.opportunity_id = v_opp.id AND i.investor_id IS NULL AND i.landing_link_id IS NOT NULL
           AND i.telefone_digitos = (CASE WHEN length(regexp_replace(v_tel, '\D', '', 'g')) IN (10, 11)
                                          THEN '55' || regexp_replace(v_tel, '\D', '', 'g')
                                          ELSE regexp_replace(v_tel, '\D', '', 'g') END)) THEN
        RETURN jsonb_build_object('valid', FALSE, 'motivo', 'Este link já recebeu muitos registros hoje. Fale com a equipe pelo WhatsApp.');
    END IF;

    v_msg := left('Interesse pela apresentação (link de ' || v_link.nome || ').', 2000);

    IF v_link.investor_id IS NOT NULL THEN
        INSERT INTO public.opportunity_interests
            (organization_id, opportunity_id, contact_name, contact_phone, role, message, stage, investor_id, valor_pretendido, landing_link_id)
        VALUES (v_opp.organization_id, v_opp.id, v_nome, v_tel, 'investidor', v_msg, 'lead', v_link.investor_id, p_valor, v_link.id)
        ON CONFLICT (opportunity_id, investor_id) WHERE investor_id IS NOT NULL DO UPDATE
           SET contact_name     = EXCLUDED.contact_name,
               contact_phone    = EXCLUDED.contact_phone,
               valor_pretendido = EXCLUDED.valor_pretendido,
               landing_link_id  = EXCLUDED.landing_link_id
        RETURNING id INTO v_id;
    ELSE
        INSERT INTO public.opportunity_interests
            (organization_id, opportunity_id, contact_name, contact_phone, role, message, stage, valor_pretendido, landing_link_id)
        VALUES (v_opp.organization_id, v_opp.id, v_nome, v_tel, 'investidor', v_msg, 'lead', p_valor, v_link.id)
        ON CONFLICT (opportunity_id, telefone_digitos) WHERE investor_id IS NULL AND landing_link_id IS NOT NULL DO UPDATE
           SET contact_name     = EXCLUDED.contact_name,
               contact_phone    = EXCLUDED.contact_phone,
               valor_pretendido = EXCLUDED.valor_pretendido,
               landing_link_id  = EXCLUDED.landing_link_id
        RETURNING id INTO v_id;
    END IF;

    RETURN jsonb_build_object('valid', TRUE, 'id', v_id);
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_interesse(text, text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_landing_interesse(text, text, text, numeric) TO anon, authenticated, service_role;

-- ── Conferência ──────────────────────────────────────────────────────────────
DO $V$
DECLARE
    r jsonb;
BEGIN
    IF has_function_privilege('anon', 'public.fn_landing_so_as_chaves(jsonb, text[])', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_landing_resposta(public.investor_opportunities, text, text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'miolo da landing executável pelo anônimo';
    END IF;
    IF NOT has_function_privilege('anon', 'public.fn_landing_interesse(text, text, text, numeric)', 'EXECUTE') THEN
        RAISE EXCEPTION 'fn_landing_interesse sem EXECUTE para anon';
    END IF;
    -- Em cada oportunidade publicada, a resposta não leva nada além do recorte.
    FOR r IN SELECT public.fn_landing_resposta(o, 'x', NULL) FROM public.investor_opportunities o WHERE o.is_published LOOP
        IF (r -> 'versao') ? 'study' OR (r -> 'versao' -> 'relatorio') ? 'socios' OR (r -> 'versao' -> 'relatorio') ? 'dueDiligence'
           OR (r -> 'oportunidade') ? 'organization_id' OR (r -> 'oportunidade') ? 'resultados_da_versao'
           OR (r -> 'oportunidade' -> 'local') ? 'obra_id' OR (r -> 'versao' -> 'calculo' -> 'indicadores') ? 'exposicaoMaxima' THEN
            RAISE EXCEPTION 'a landing ainda entrega mais que o recorte: %', r -> 'oportunidade' ->> 'title';
        END IF;
    END LOOP;
END;
$V$;
