-- ============================================================
-- ESPELHO PÚBLICO DO COMPRADOR — LINK DO CORRETOR (E2)
-- Plano: docs/planos/2026-12-02-espelho-publico-do-comprador.md. Decisões do usuário (02/12/2026): o link é DO
-- CORRETOR (cada um gera o seu no Portal do Corretor), por empreendimento; o comprador anônimo vê o 3D, a situação das
-- unidades, o preço de tabela e a condição do Plano de vendas ativo.
--
-- O QUE O LINK MOSTRA = o que o corretor vê no portal dele. Nada de predicado novo de visibilidade: a leitura pública
-- chama as MESMAS funções do 3D do corretor (`fn_broker_portal_get_units`, `fn_broker_portal_get_espelho`) com o token
-- do portal dele, e daí recorta o prédio do link e escolhe COLUNA POR COLUNA o que sai (`get_units` devolve a linha
-- inteira — nunca repassar). Corretor que perde o acesso ao prédio, fica inativo ou tem o portal desligado: o link morre
-- junto, sem passo a mais.
--
-- Situação pública em 3 valores (premissa do plano): AVAILABLE, RESERVED, SOLD (permutada = vendida); o resto sai
-- UNAVAILABLE (neutro). Preço só da unidade disponível, e só se "Exibir preço" estiver ligado nela. Nenhum dado de
-- comprador, proposta ou negociação sai daqui.
--
-- ⚠️ ORDEM: aplicar ANTES do merge do código (o portal passa a chamar estas funções).
-- ============================================================

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.espelho_links_publicos (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- 32 bytes aleatórios em hex: é a única credencial do link.
    token           text NOT NULL UNIQUE,
    broker_id       uuid NOT NULL REFERENCES public.broker_profiles(id) ON DELETE CASCADE,
    -- O prédio do estoque (`commercial_properties` BUILDING): é por ele que preço, plano e 3D se acham.
    building_id     uuid NOT NULL REFERENCES public.commercial_properties(id) ON DELETE CASCADE,
    -- A organização DONA do prédio (pode não ser a do corretor: acesso por `broker_property_access`).
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    ativo           boolean NOT NULL DEFAULT TRUE,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    revogado_em     timestamptz,
    CONSTRAINT espelho_links_publicos_revogado_coerente CHECK (ativo = (revogado_em IS NULL))
);
-- Um link ativo por corretor e prédio: "gerar" devolve o que já existe.
CREATE UNIQUE INDEX IF NOT EXISTS espelho_links_publicos_um_ativo
    ON public.espelho_links_publicos (broker_id, building_id) WHERE ativo;
-- Sem policy: ninguém lê a tabela direto. Só as funções abaixo (SECURITY DEFINER) tocam nela.
ALTER TABLE public.espelho_links_publicos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.espelho_links_publicos FROM PUBLIC, anon, authenticated;

-- ── Corretor: gerar, listar e revogar (pelo token do Portal do Corretor) ─────

CREATE OR REPLACE FUNCTION public.fn_broker_espelho_link_gerar(p_token text, p_building_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_tok   public.broker_portal_tokens;
    v_org   uuid;
    v_link  public.espelho_links_publicos;
BEGIN
    -- A autorização é o token, conferido aqui dentro (REGRA #7).
    SELECT * INTO v_tok
    FROM public.broker_portal_tokens
    WHERE token = p_token AND is_active = TRUE AND expires_at > now();
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    -- O prédio tem de ter unidade que ESTE corretor vê — o mesmo predicado do portal, sem cópia.
    IF NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(public.fn_broker_portal_get_units(p_token) -> 'units') u
        WHERE u ->> 'parent_id' = p_building_id::text
    ) THEN
        RETURN '{"valid":false,"motivo":"Você não tem unidade deste empreendimento no seu portal."}'::jsonb;
    END IF;
    SELECT organization_id INTO v_org FROM public.commercial_properties WHERE id = p_building_id;

    SELECT * INTO v_link FROM public.espelho_links_publicos
    WHERE broker_id = v_tok.broker_id AND building_id = p_building_id AND ativo;
    IF NOT FOUND THEN
        INSERT INTO public.espelho_links_publicos (token, broker_id, building_id, organization_id)
        VALUES (encode(extensions.gen_random_bytes(32), 'hex'), v_tok.broker_id, p_building_id, v_org)
        RETURNING * INTO v_link;
    END IF;
    RETURN jsonb_build_object('valid', TRUE, 'token', v_link.token, 'building_id', v_link.building_id, 'criado_em', v_link.criado_em);
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_broker_espelho_link_gerar(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_broker_espelho_link_gerar(text, uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_broker_espelho_links_listar(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_tok public.broker_portal_tokens;
BEGIN
    SELECT * INTO v_tok
    FROM public.broker_portal_tokens
    WHERE token = p_token AND is_active = TRUE AND expires_at > now();
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    RETURN jsonb_build_object('valid', TRUE, 'links', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('token', l.token, 'building_id', l.building_id, 'criado_em', l.criado_em)
                         ORDER BY l.criado_em DESC)
        FROM public.espelho_links_publicos l
        WHERE l.broker_id = v_tok.broker_id AND l.ativo
    ), '[]'::jsonb));
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_broker_espelho_links_listar(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_broker_espelho_links_listar(text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_broker_espelho_link_revogar(p_token text, p_link_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_tok public.broker_portal_tokens;
BEGIN
    SELECT * INTO v_tok
    FROM public.broker_portal_tokens
    WHERE token = p_token AND is_active = TRUE AND expires_at > now();
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    -- Só o dono revoga o próprio link.
    UPDATE public.espelho_links_publicos
       SET ativo = FALSE, revogado_em = now()
     WHERE token = p_link_token AND broker_id = v_tok.broker_id AND ativo;
    RETURN jsonb_build_object('valid', TRUE, 'revogado', FOUND);
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_broker_espelho_link_revogar(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_broker_espelho_link_revogar(text, text) TO anon, authenticated, service_role;

-- ── Comprador: a leitura pública do link ─────────────────────────────────────

CREATE OR REPLACE FUNCTION public.fn_espelho_publico_get(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_link   public.espelho_links_publicos;
    v_bp     public.broker_profiles;
    v_portal text;
    v_units  jsonb;
    v_esp    jsonb;
    v_ids    uuid[];
BEGIN
    SELECT * INTO v_link FROM public.espelho_links_publicos WHERE token = p_token AND ativo;
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    SELECT * INTO v_bp FROM public.broker_profiles WHERE id = v_link.broker_id AND is_active;
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    -- O portal do corretor desligado ou vencido desliga o link dele.
    SELECT token INTO v_portal FROM public.broker_portal_tokens
    WHERE broker_id = v_link.broker_id AND is_active = TRUE AND expires_at > now();
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    v_units := public.fn_broker_portal_get_units(v_portal) -> 'units';
    SELECT array_agg((u ->> 'id')::uuid) INTO v_ids
    FROM jsonb_array_elements(COALESCE(v_units, '[]'::jsonb)) u
    WHERE u ->> 'parent_id' = v_link.building_id::text;
    -- O corretor não vê mais unidade deste prédio: o link morre.
    IF v_ids IS NULL THEN RETURN '{"valid":false}'::jsonb; END IF;

    v_esp := public.fn_broker_portal_get_espelho(v_portal);

    RETURN jsonb_build_object(
        'valid', TRUE,
        'empreendimento', (
            SELECT jsonb_build_object('id', b.id, 'nome', b.name, 'incorporadora', o.name, 'logo_url', o.logo_url)
            FROM public.commercial_properties b
            JOIN public.organizations o ON o.id = b.organization_id
            WHERE b.id = v_link.building_id
        ),
        -- O telefone NÃO sai aqui: o "Chamar corretor" (E3) devolve o contato só depois do formulário.
        'corretor', jsonb_build_object(
            'nome', v_bp.name,
            'creci', v_bp.creci,
            'tem_telefone', length(regexp_replace(COALESCE(v_bp.phone, ''), '\D', '', 'g')) >= 10
        ),
        'imoveis', COALESCE((
            SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                'id', p.id,
                'name', p.name,
                'type', p.type,
                'parent_id', p.parent_id,
                'status', CASE p.status
                              WHEN 'AVAILABLE' THEN 'AVAILABLE'
                              WHEN 'RESERVED'  THEN 'RESERVED'
                              WHEN 'SOLD'      THEN 'SOLD'
                              WHEN 'EXCHANGED' THEN 'SOLD'
                              ELSE 'UNAVAILABLE'
                          END,
                'number', p.number,
                'block', p.block,
                'floor', p.floor,
                -- Só as chaves de `specs` que o 3D lê (o resto do cadastro fica de fora).
                'specs', jsonb_strip_nulls(jsonb_build_object(
                    'floor', p.specs -> 'floor', 'typology', p.specs -> 'typology', 'bedrooms', p.specs -> 'bedrooms',
                    'bathrooms', p.specs -> 'bathrooms', 'parkingSpaces', p.specs -> 'parkingSpaces')),
                'private_area', p.private_area,
                'area', p.area,
                'typology', p.typology,
                'bedrooms', p.bedrooms,
                'bathrooms', p.bathrooms,
                'parking_spaces', p.parking_spaces,
                'position_type', p.position_type,
                'sun_orientation', p.sun_orientation,
                -- O preço que o 3D do corretor mostra (corrente, senão o de tabela), só da unidade à venda.
                'price', CASE WHEN p.show_price_to_broker AND p.status = 'AVAILABLE' THEN COALESCE(p.current_price, p.price) END,
                'images', CASE WHEN p.images[1] IS NOT NULL THEN jsonb_build_array(p.images[1]) END
            )) ORDER BY p.name)
            FROM public.commercial_properties p
            WHERE p.id = ANY (v_ids)
              AND p.visible_in_sales IS NOT FALSE
        ), '[]'::jsonb),
        'torres', COALESCE((
            SELECT jsonb_agg(t) FROM jsonb_array_elements(v_esp -> 'torres') t
            WHERE t ->> 'commercial_building_id' = v_link.building_id::text
        ), '[]'::jsonb),
        'plantas', COALESCE((
            SELECT jsonb_agg(x) FROM jsonb_array_elements(v_esp -> 'plantas') x
            WHERE x ->> 'commercial_building_id' = v_link.building_id::text
        ), '[]'::jsonb),
        -- Já vem filtrado por publicado (fn_broker_portal_get_espelho).
        'decorado', COALESCE((
            SELECT jsonb_agg(x) FROM jsonb_array_elements(v_esp -> 'decorado') x
            WHERE x ->> 'commercial_building_id' = v_link.building_id::text
        ), '[]'::jsonb),
        -- A condição de tabela do Plano de vendas ATIVO e vigente deste prédio (E1).
        'condicao', (
            SELECT sp.condicao_tabela
            FROM public.sales_plans sp
            WHERE sp.building_id = v_link.building_id
              AND sp.organization_id = v_link.organization_id
              AND sp.status = 'active'
              AND sp.condicao_tabela IS NOT NULL
              AND (sp.effective_start IS NULL OR sp.effective_start <= current_date)
              AND (sp.effective_end IS NULL OR sp.effective_end >= current_date)
            ORDER BY sp.effective_start DESC NULLS LAST, sp.updated_at DESC NULLS LAST
            LIMIT 1
        )
    );
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_espelho_publico_get(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_espelho_publico_get(text) TO anon, authenticated, service_role;

-- ── Conferência ──────────────────────────────────────────────────────────────
DO $V$
BEGIN
    IF (public.fn_espelho_publico_get('nao-existe') ->> 'valid')::boolean THEN
        RAISE EXCEPTION 'token inexistente aceito';
    END IF;
    IF (public.fn_broker_espelho_link_gerar('nao-existe', gen_random_uuid()) ->> 'valid')::boolean THEN
        RAISE EXCEPTION 'gerar link sem token do portal aceito';
    END IF;
    IF has_table_privilege('anon', 'public.espelho_links_publicos', 'SELECT')
       OR has_table_privilege('authenticated', 'public.espelho_links_publicos', 'SELECT') THEN
        RAISE EXCEPTION 'espelho_links_publicos legível direto';
    END IF;
    IF NOT has_function_privilege('anon', 'public.fn_espelho_publico_get(text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'fn_espelho_publico_get sem EXECUTE para anon';
    END IF;
END;
$V$;
