-- Portal do Investidor — marca da incorporadora (A) e até quando vai o realizado (B).
-- Plano docs/planos/2026-11-28-portal-investidor-captacao.md, itens 7 e 16. Autorizado pelo usuário em 28/11/2026
-- ("A, B e c, porém arrume o código do c para considerar medição"): o C (avanço físico) vai em migration própria,
-- lendo a medição do planejamento — aqui o avanço segue como estava.
-- Aplicar com: npx supabase db query --linked -f supabase/migrations/aplicar_20271128998000_portal_investidor_marca_e_datas.sql
-- (nunca db push — CLAUDE.md). Idempotente: CREATE OR REPLACE.

-- ── A. Item 7: nome e logo da organização DONA do link ──────────────────────────────────────────────────────────
-- O resumo do portal (fn_investor_portal_get_summary) não traz a organização; a marca só chegava por oportunidade,
-- na leitura da versão. A do link é a org que emitiu o token (investor_portal_tokens.org_id).
CREATE OR REPLACE FUNCTION public.fn_investor_portal_get_marca(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_tok public.investor_portal_tokens;
    v_org public.organizations;
BEGIN
    SELECT * INTO v_tok FROM public.investor_portal_tokens
     WHERE token = p_token AND is_active = TRUE AND expires_at > NOW();
    IF NOT FOUND THEN RETURN '{"valid":false}'::jsonb; END IF;

    SELECT * INTO v_org FROM public.organizations WHERE id = v_tok.org_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('valid', TRUE, 'organizacao', NULL); END IF;

    RETURN jsonb_build_object('valid', TRUE, 'organizacao', jsonb_build_object('name', v_org.name, 'logo_url', v_org.logo_url));
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_investor_portal_get_marca(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_investor_portal_get_marca(text) TO anon, authenticated;

-- ── B. Item 16: até quando vai o realizado ───────────────────────────────────────────────────────────────────────
-- `movimento_ate` = último mês ('AAAA-MM') com entrada ou saída conciliada da obra (fn_opura_obra_mensal, a mesma
-- fonte do custo_realizado). Sem movimento, NULL — a tela não inventa data.
CREATE OR REPLACE FUNCTION public.fn_oportunidade_acompanhamento(p_opp investor_opportunities)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_opp  public.investor_opportunities := p_opp;
    v_emp  public.empreendimentos;
    v_obra public.projects;
    v_saidas numeric := 0;
    v_entradas numeric := 0;
    v_ate text;
    v_vendido numeric := 0;
    v_vendidas int := 0;
    v_unidades int := 0;
BEGIN
    SELECT * INTO v_emp FROM public.empreendimentos e
     WHERE v_opp.imovib_study_id IS NOT NULL AND e.imovib_study_id = v_opp.imovib_study_id
       AND e.organization_id = v_opp.organization_id
     ORDER BY e.created_at LIMIT 1;
    IF NOT FOUND THEN RETURN NULL; END IF;

    IF v_emp.project_id IS NOT NULL THEN
        SELECT * INTO v_obra FROM public.projects WHERE id = v_emp.project_id AND organization_id = v_opp.organization_id;
        IF FOUND THEN
            SELECT COALESCE(sum(m.saidas), 0), COALESCE(sum(m.entradas), 0),
                   max(m.mes) FILTER (WHERE COALESCE(m.saidas, 0) <> 0 OR COALESCE(m.entradas, 0) <> 0)
              INTO v_saidas, v_entradas, v_ate
              FROM public.fn_opura_obra_mensal(v_opp.organization_id, v_obra.id, DATE '2000-01-01', CURRENT_DATE) m;
        END IF;
    END IF;

    -- Unidades vendáveis do empreendimento e a parte vendida de cada uma (regra de parteDaUnidadeNaNegociacao).
    WITH unidades AS (
        SELECT u.commercial_property_id
          FROM public.empreendimento_units u
          JOIN public.empreendimento_towers t ON t.id = u.tower_id
         WHERE t.empreendimento_id = v_emp.id AND u.is_vendavel IS DISTINCT FROM false
    ),
    vendas AS (
        SELECT d.id AS deal_id, du.property_id, COALESCE(d.value, 0) AS valor_total, COALESCE(du.value, 0) AS valor_da_unidade
          FROM public.commercial_deals d JOIN public.commercial_deal_units du ON du.deal_id = d.id
         WHERE d.type = 'SALE' AND d.status IN ('CONTRATO', 'ASSINATURA', 'COMPLETED')
        UNION ALL
        SELECT d.id, d.property_id, COALESCE(d.value, 0), 0
          FROM public.commercial_deals d
         WHERE d.type = 'SALE' AND d.status IN ('CONTRATO', 'ASSINATURA', 'COMPLETED') AND d.property_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM public.commercial_deal_units du WHERE du.deal_id = d.id)
    ),
    partes AS (
        SELECT z.property_id,
               CASE WHEN z.n <= 1 THEN z.valor_total WHEN z.valor_da_unidade > 0 THEN z.valor_da_unidade
                    WHEN z.soma > 0 THEN z.valor_total * z.tabela / z.soma ELSE z.valor_total / z.n END AS parte
          FROM (SELECT v.*, count(*) OVER (PARTITION BY v.deal_id) AS n,
                       COALESCE(NULLIF(cp.price, 0), cp.initial_price, 0) AS tabela,
                       sum(COALESCE(NULLIF(cp.price, 0), cp.initial_price, 0)) OVER (PARTITION BY v.deal_id) AS soma
                  FROM vendas v LEFT JOIN public.commercial_properties cp ON cp.id = v.property_id) z
    )
    SELECT (SELECT count(*) FROM unidades),
           (SELECT count(*) FROM unidades u WHERE EXISTS (SELECT 1 FROM partes p WHERE p.property_id = u.commercial_property_id)),
           (SELECT COALESCE(sum(p.parte), 0) FROM partes p JOIN unidades u ON u.commercial_property_id = p.property_id)
      INTO v_unidades, v_vendidas, v_vendido;

    RETURN jsonb_build_object(
        'obra_nome',        v_obra.name,
        'avanco',           NULLIF(v_obra.settings ->> 'obraProgress', '')::numeric,
        'custo_realizado',  v_saidas,
        'entradas',         v_entradas,
        'movimento_ate',    v_ate,           -- B
        'vendido',          v_vendido,
        'unidades',         v_unidades,
        'unidades_vendidas', v_vendidas
    );
END;
$function$;
