-- ═══════════════════════════════════════════════════════════════════════════════
-- LANDING DA OPORTUNIDADE E4 — aberturas da própria equipe não contam
-- (docs/planos/2026-12-05-oportunidade-landing-e4-plano.md, Task 1; decisão do usuário 05/12)
--
-- `fn_landing_get` grava uma linha em `oportunidade_landing_acessos` a cada abertura do link (E1). O gestor que abre o
-- link de um investidor para conferir inflava a contagem dele. Agora a abertura só é gravada quando quem abre NÃO é
-- membro da organização do link nem superadmin. Anônimo (o caso normal) continua contando: os dois ajudantes são
-- falsos sem sessão. A resposta não muda.
--
-- Corpo copiado de aplicar_20271204200000 (idêntico ao do banco, conferido 05/12) — só o INSERT ganhou o IF.
-- Aplicar com: npx supabase db query --linked -f <este arquivo>   (nunca supabase db push)
-- ═══════════════════════════════════════════════════════════════════════════════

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

    -- Quem é da casa conferindo o link não conta como abertura.
    IF NOT (public.is_org_member(v_link.organization_id) OR public.is_superadmin()) THEN
        INSERT INTO public.oportunidade_landing_acessos (link_id, organization_id) VALUES (v_link.id, v_link.organization_id);
    END IF;
    RETURN public.fn_landing_resposta(v_opp, v_link.nome, v_link.telefone);
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_landing_get(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_landing_get(text) TO anon, authenticated, service_role;

-- ── Conferência ─────────────────────────────────────────────────────────────
DO $C$
BEGIN
    IF NOT has_function_privilege('anon', 'public.fn_landing_get(text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'E4: anon perdeu EXECUTE em fn_landing_get';
    END IF;
    IF position('is_org_member' IN pg_get_functiondef('public.fn_landing_get(text)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'E4: fn_landing_get sem a trava da equipe';
    END IF;
    RAISE NOTICE 'E4 OK: fn_landing_get não grava abertura da equipe; anon segue com EXECUTE.';
END;
$C$;
