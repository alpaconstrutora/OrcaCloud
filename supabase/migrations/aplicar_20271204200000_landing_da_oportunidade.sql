-- ============================================================
-- LANDING DA OPORTUNIDADE — ENTREGA 1 (links, interesse por link, miolo da versão do investidor)
-- Desenho: docs/planos/2026-12-04-oportunidade-landing-design.md · Plano: docs/planos/2026-12-04-oportunidade-landing-plano.md
--
-- Decisões do usuário que valem aqui (04/12/2026):
--   D2/D3  só por link pessoal; dois públicos: investidor cadastrado (pelo portal) e quem ainda não é (link gerado
--          pelo gestor para aquela pessoa, `/apresentacao/<token>`).
--   D5     "Tenho interesse" registra (valor pretendido + telefone) e o front abre o WhatsApp.
--   D12    o link PODE ser encaminhado: o formulário traz nome/telefone de quem recebeu, editáveis; UM interesse por
--          (oportunidade, telefone); a origem fica em `landing_link_id`.
--   Ciclo  oportunidade despublicada ou `captacao_ate` vencida = "encerrada" (só título e WhatsApp); link desligado
--          ou vencido = indisponível.
--
-- O token do portal do investidor NUNCA vai na URL da landing: dentro do portal a leitura é por
-- `fn_investor_portal_get_landing` (token em memória); o que se manda para fora é sempre um link desta tabela.
--
-- O recorte da versão publicada para o investidor (study sem chaves internas, listas recortadas, risco "só uso
-- interno" fora, só a parte do investidor do cálculo) passa a morar em UM miolo, usado pelo portal e pela landing.
--
-- ⚠️ ORDEM: aplicar ANTES do merge do código (o front passa a chamar estas funções).
-- ============================================================

SET lock_timeout = '5s';

-- ── Textos da landing escritos pelo gestor (E1: { "frases": [...] }; E2 acrescenta as vistas) ───────────────
ALTER TABLE public.investor_opportunities ADD COLUMN IF NOT EXISTS landing jsonb;

-- ── Links da landing ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.oportunidade_landing_links (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- 32 bytes aleatórios em hex: é a única credencial do link.
    token           text NOT NULL UNIQUE DEFAULT encode(extensions.gen_random_bytes(32), 'hex'),
    -- Sempre a organização da oportunidade (o gatilho abaixo ignora o que o cliente mandar).
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    opportunity_id  uuid NOT NULL REFERENCES public.investor_opportunities(id) ON DELETE CASCADE,
    -- Preenchido quando o link é de um investidor cadastrado (o interesse cai no dele).
    investor_id     uuid REFERENCES public.investors(id) ON DELETE SET NULL,
    nome            text NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 200),
    telefone        text CHECK (telefone IS NULL OR length(telefone) <= 40),
    criado_por      uuid DEFAULT auth.uid(),
    ativo           boolean NOT NULL DEFAULT TRUE,
    revogado_em     timestamptz,
    expira_em       timestamptz NOT NULL DEFAULT now() + interval '90 days',
    criado_em       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT oportunidade_landing_links_revogado_coerente CHECK (ativo = (revogado_em IS NULL))
);
CREATE INDEX IF NOT EXISTS oportunidade_landing_links_por_oportunidade
    ON public.oportunidade_landing_links (opportunity_id, criado_em DESC);

-- A organização do link é a da oportunidade, decidida aqui (REGRA #5: nunca a do cliente).
CREATE OR REPLACE FUNCTION public.fn_landing_link_org_da_oportunidade()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $F$
BEGIN
    NEW.organization_id := (SELECT o.organization_id FROM public.investor_opportunities o WHERE o.id = NEW.opportunity_id);
    IF NEW.organization_id IS NULL THEN
        RAISE EXCEPTION 'Oportunidade não encontrada.' USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_link_org_da_oportunidade() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_landing_link_org ON public.oportunidade_landing_links;
CREATE TRIGGER trg_landing_link_org
    BEFORE INSERT OR UPDATE OF opportunity_id, organization_id ON public.oportunidade_landing_links
    FOR EACH ROW EXECUTE FUNCTION public.fn_landing_link_org_da_oportunidade();

-- Só o gestor (owner/admin da organização, a mesma regra de `investor_opportunities`) lê e mexe; anon nunca.
ALTER TABLE public.oportunidade_landing_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.oportunidade_landing_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.oportunidade_landing_links TO authenticated;
DROP POLICY IF EXISTS "Gestor gerencia links da landing" ON public.oportunidade_landing_links;
CREATE POLICY "Gestor gerencia links da landing" ON public.oportunidade_landing_links
    FOR ALL TO authenticated
    USING (organization_id IN (SELECT m.organization_id FROM public.organization_members m
                               WHERE m.email = (auth.jwt() ->> 'email') AND m.role = ANY (ARRAY['owner', 'admin'])))
    WITH CHECK (organization_id IN (SELECT m.organization_id FROM public.organization_members m
                                    WHERE m.email = (auth.jwt() ->> 'email') AND m.role = ANY (ARRAY['owner', 'admin'])));

-- ── Aberturas (gravadas pela leitura pública; o gestor só lê — E4 mostra) ─────
CREATE TABLE IF NOT EXISTS public.oportunidade_landing_acessos (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    link_id         uuid NOT NULL REFERENCES public.oportunidade_landing_links(id) ON DELETE CASCADE,
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    aberto_em       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oportunidade_landing_acessos_por_link
    ON public.oportunidade_landing_acessos (link_id, aberto_em DESC);
ALTER TABLE public.oportunidade_landing_acessos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.oportunidade_landing_acessos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.oportunidade_landing_acessos TO authenticated;
DROP POLICY IF EXISTS "Gestor lê aberturas da landing" ON public.oportunidade_landing_acessos;
CREATE POLICY "Gestor lê aberturas da landing" ON public.oportunidade_landing_acessos
    FOR SELECT TO authenticated
    USING (organization_id IN (SELECT m.organization_id FROM public.organization_members m
                               WHERE m.email = (auth.jwt() ->> 'email') AND m.role = ANY (ARRAY['owner', 'admin'])));

-- ── Interesse vindo da landing ───────────────────────────────────────────────
ALTER TABLE public.opportunity_interests
    ADD COLUMN IF NOT EXISTS landing_link_id uuid REFERENCES public.oportunidade_landing_links(id) ON DELETE SET NULL;
-- O telefone só com dígitos, com o 55 quando vier sem DDI (a mesma conta de `numeroDoWhatsApp` no front):
-- "(19) 99999-0000", "+55 19 99999 0000" e "19999990000" são a mesma pessoa.
ALTER TABLE public.opportunity_interests
    ADD COLUMN IF NOT EXISTS telefone_digitos text GENERATED ALWAYS AS (
        CASE
            WHEN length(regexp_replace(COALESCE(contact_phone, ''), '\D', '', 'g')) IN (10, 11)
                THEN '55' || regexp_replace(COALESCE(contact_phone, ''), '\D', '', 'g')
            ELSE NULLIF(regexp_replace(COALESCE(contact_phone, ''), '\D', '', 'g'), '')
        END) STORED;
-- D12: sem cadastro, um interesse por telefone na oportunidade (quem recebeu o link encaminhado registra o dele).
CREATE UNIQUE INDEX IF NOT EXISTS uq_opportunity_interests_landing_telefone
    ON public.opportunity_interests (opportunity_id, telefone_digitos)
    WHERE investor_id IS NULL AND landing_link_id IS NOT NULL;

-- ── Miolo: a versão publicada recortada para quem está fora da empresa ─────────
-- Antes vivia dentro de fn_investor_portal_get_versao. Sem EXECUTE para ninguém: só as funções DEFINER chamam.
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
            'socios', public.fn_investidor_lista_recortada(v_rel -> 'socios', ARRAY['id', 'name', 'share_percent', 'capital_percent', 'sort_order'])
        ),
        -- Os números congelados: SÓ a parte do investidor (a edição interna, com parecer, fica no banco).
        'calculo', v_ver.snapshot -> 'calculo' -> 'investidor',
        'versao', jsonb_build_object('id', v_ver.id, 'label', v_ver.label, 'created_at', v_ver.created_at),
        'organizacao', jsonb_build_object('name', v_org.name, 'logo_url', v_org.logo_url)
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_oportunidade_versao_do_investidor(public.investor_opportunities) FROM PUBLIC, anon, authenticated;

-- ── Portal do investidor: a mesma resposta de antes, agora pelo miolo ─────────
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
    IF NOT FOUND THEN RETURN '{"valid":false,"error":"forbidden"}'::jsonb; END IF;

    RETURN public.fn_oportunidade_versao_do_investidor(v_opp);
END;
$function$;
-- SECURITY DEFINER recriada: repete o REVOKE de PUBLIC e o GRANT do link do investidor (o token é validado dentro).
REVOKE EXECUTE ON FUNCTION public.fn_investor_portal_get_versao(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_investor_portal_get_versao(TEXT, UUID) TO anon, authenticated;

-- ── Miolo da resposta da landing (ativa × encerrada) ─────────────────────────
CREATE OR REPLACE FUNCTION public.fn_landing_resposta(v_opp public.investor_opportunities, p_nome text, p_telefone text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $F$
DECLARE
    v_versao jsonb;
BEGIN
    -- Despublicada ou com a captação vencida: só o título e o WhatsApp do contato.
    IF NOT COALESCE(v_opp.is_published, FALSE) OR (v_opp.captacao_ate IS NOT NULL AND v_opp.captacao_ate < current_date) THEN
        RETURN jsonb_build_object('valid', TRUE, 'estado', 'encerrada',
            'oportunidade', jsonb_build_object('title', v_opp.title, 'contato_whatsapp', v_opp.contato_whatsapp));
    END IF;

    v_versao := public.fn_oportunidade_versao_do_investidor(v_opp);
    RETURN jsonb_build_object(
        'valid', TRUE,
        'estado', 'ativa',
        -- A vitrine do portal, sem o que a landing não mostra a quem ainda não é investidor (totais da captação da
        -- SPE; distâncias e equipe, tirados a pedido em 29/11) — mais os textos da landing.
        'oportunidade', (public.fn_oportunidade_na_vitrine(v_opp) - ARRAY['captacao', 'team_json', 'distances_json'])
                        || jsonb_build_object('landing', v_opp.landing),
        'versao', CASE WHEN COALESCE((v_versao ->> 'valid')::boolean, FALSE) THEN v_versao END,
        'destinatario', jsonb_build_object('nome', p_nome, 'telefone', p_telefone)
    );
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_resposta(public.investor_opportunities, text, text) FROM PUBLIC, anon, authenticated;

-- ── Leitura pública pelo link da landing ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_landing_get(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_link public.oportunidade_landing_links;
    v_opp  public.investor_opportunities;
BEGIN
    SELECT * INTO v_link FROM public.oportunidade_landing_links
    WHERE token = p_token AND ativo AND expira_em > now();
    IF NOT FOUND THEN RETURN '{"valid":false,"motivo":"indisponivel"}'::jsonb; END IF;

    SELECT * INTO v_opp FROM public.investor_opportunities WHERE id = v_link.opportunity_id;
    IF NOT FOUND THEN RETURN '{"valid":false,"motivo":"indisponivel"}'::jsonb; END IF;

    INSERT INTO public.oportunidade_landing_acessos (link_id, organization_id) VALUES (v_link.id, v_link.organization_id);
    RETURN public.fn_landing_resposta(v_opp, v_link.nome, v_link.telefone);
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_get(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_landing_get(text) TO anon, authenticated, service_role;

-- ── Leitura pelo portal do investidor (token do portal em memória, nunca na URL) ──
CREATE OR REPLACE FUNCTION public.fn_investor_portal_get_landing(p_token text, p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_tok  public.investor_portal_tokens;
    v_inv  public.investors;
    v_orgs uuid[];
    v_opp  public.investor_opportunities;
BEGIN
    SELECT * INTO v_tok FROM public.investor_portal_tokens
    WHERE token = p_token AND is_active = TRUE AND expires_at > NOW();
    IF NOT FOUND THEN RETURN '{"valid":false,"motivo":"indisponivel"}'::jsonb; END IF;

    v_orgs := public.fn_orgs_do_investidor(v_tok.investor_id) || v_tok.org_id;
    SELECT * INTO v_opp FROM public.investor_opportunities
    WHERE id = p_opportunity_id AND organization_id = ANY(v_orgs);
    IF NOT FOUND THEN RETURN '{"valid":false,"motivo":"indisponivel"}'::jsonb; END IF;

    SELECT * INTO v_inv FROM public.investors WHERE id = v_tok.investor_id;
    RETURN public.fn_landing_resposta(v_opp, v_inv.name, v_inv.phone);
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_investor_portal_get_landing(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_investor_portal_get_landing(text, uuid) TO anon, authenticated, service_role;

-- ── "Tenho interesse" pelo link da landing ───────────────────────────────────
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
       OR (v_opp.captacao_ate IS NOT NULL AND v_opp.captacao_ate < current_date) THEN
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
BEGIN
    IF (public.fn_landing_get('nao-existe') ->> 'valid')::boolean THEN
        RAISE EXCEPTION 'token inexistente aceito';
    END IF;
    IF (public.fn_landing_interesse('nao-existe', 'x', '19999990000', 1) ->> 'valid')::boolean THEN
        RAISE EXCEPTION 'interesse sem link aceito';
    END IF;
    IF has_table_privilege('anon', 'public.oportunidade_landing_links', 'SELECT')
       OR has_table_privilege('anon', 'public.oportunidade_landing_acessos', 'SELECT') THEN
        RAISE EXCEPTION 'tabela da landing legível pelo anônimo';
    END IF;
    IF NOT has_function_privilege('anon', 'public.fn_landing_get(text)', 'EXECUTE')
       OR NOT has_function_privilege('anon', 'public.fn_landing_interesse(text, text, text, numeric)', 'EXECUTE')
       OR NOT has_function_privilege('anon', 'public.fn_investor_portal_get_landing(text, uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'RPC da landing sem EXECUTE para anon';
    END IF;
    IF has_function_privilege('anon', 'public.fn_oportunidade_versao_do_investidor(public.investor_opportunities)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_landing_resposta(public.investor_opportunities, text, text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'miolo da landing executável pelo anônimo';
    END IF;
END;
$V$;
