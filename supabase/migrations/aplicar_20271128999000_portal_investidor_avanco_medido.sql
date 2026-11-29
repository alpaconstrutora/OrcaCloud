-- Portal do Investidor — avanço físico MEDIDO (trecho C). Plano docs/planos/2026-11-28-portal-investidor-captacao.md,
-- item 23. Pedido do usuário em 28/11/2026: "A, B e c, porém arrume o código do c para considerar medição".
-- Aplicar com: npx supabase db query --linked -f supabase/migrations/aplicar_20271128999000_portal_investidor_avanco_medido.sql
-- (nunca db push — CLAUDE.md). Idempotente: CREATE OR REPLACE. Depende de aplicar_20271128998000 (movimento_ate).
--
-- Antes: o investidor lia "Avanço 5,4% · Fundação e Subsolo" = o padrão fixo de constants.ts ("Portal Defaults":
-- obraProgress 5.4, obraPhase 'Fundação e Subsolo'), gravado em toda obra nova e nunca atualizado (as 25 obras com
-- o campo têm esses dois valores, conferido em 28/11/2026).
--
-- Agora: o avanço é o do PLANEJAMENTO da obra — o "% real" (manualRealPct) de cada item do cronograma, que a tela
-- do planejamento e o Diário de Obra gravam (aplicarEvolucaoNoCronograma), ponderado pelo valor orçado do item.
-- É a MESMA conta de utils/planejamentoIndicadores.ts › indicadoresDePrazo().avancoFisicoPct (Central de Comando e
-- lista de planejamentos, #446): folha = item do orçamento; orcado = quantity × sinapiItem.price (folhasDoOrcamento,
-- sem BDI); real = manualRealPct/100 (ausente = 0); só folhas com orcado > 0 pesam; item do cronograma fora do
-- orçamento (órfão) não conta. Mudou lá? Muda aqui.
-- Calculada no banco, e não no navegador, para o investidor receber UM número: com o peso de cada item ele
-- reconstruiria o custo de cada item a partir do custo total que já vê.
--
-- Planejamento da obra = o caminho de resolverPlanejamentoDoDiario (utils/diaryPlanningLink.ts) e findChildProject
-- (services/budgetResolver.ts): PLANEJAMENTO com linkedProjectId = obra; senão, o PLANEJAMENTO do ORCAMENTO filho da
-- obra; o mais recente (updated_at). Orçamento das folhas: projects.budget do planejamento; vazio, o
-- basedOnBudgetSnapshot; vazio, o budget do pai (carregarPlanejamentoPorProjeto, services/diaryEntryService.ts).
-- Sem planejamento, ou sem folha com valor: NULL ("Avanço não informado"). A fase (obraPhase) também era o padrão
-- fixo: sai (NULL) até haver fase medida.

CREATE OR REPLACE FUNCTION public.fn_avanco_medido_da_obra(p_obra uuid, p_org uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_plan   public.projects;
    v_budget jsonb;
    v_peso   numeric;
    v_soma   numeric;
BEGIN
    IF p_obra IS NULL THEN RETURN NULL; END IF;

    SELECT * INTO v_plan FROM public.projects p
     WHERE p.organization_id = p_org
       AND p.settings->>'classification' = 'PLANEJAMENTO'
       AND p.settings->>'linkedProjectId' = p_obra::text
     ORDER BY p.updated_at DESC NULLS LAST LIMIT 1;
    IF NOT FOUND THEN
        SELECT pl.* INTO v_plan
          FROM public.projects orc
          JOIN public.projects pl ON pl.settings->>'linkedProjectId' = orc.id::text
                                 AND pl.settings->>'classification' = 'PLANEJAMENTO'
                                 AND pl.organization_id = p_org
         WHERE orc.organization_id = p_org
           AND orc.settings->>'classification' = 'ORCAMENTO'
           AND orc.settings->>'linkedProjectId' = p_obra::text
         ORDER BY pl.updated_at DESC NULLS LAST LIMIT 1;
        IF NOT FOUND THEN RETURN NULL; END IF;
    END IF;

    v_budget := CASE WHEN jsonb_typeof(to_jsonb(v_plan.budget)) = 'array' THEN to_jsonb(v_plan.budget) END;
    IF v_budget IS NULL OR jsonb_array_length(v_budget) = 0 THEN
        v_budget := CASE WHEN jsonb_typeof(v_plan.settings->'basedOnBudgetSnapshot') = 'array' THEN v_plan.settings->'basedOnBudgetSnapshot' END;
    END IF;
    IF (v_budget IS NULL OR jsonb_array_length(v_budget) = 0) AND v_plan.settings->>'linkedProjectId' IS NOT NULL THEN
        SELECT CASE WHEN jsonb_typeof(to_jsonb(pai.budget)) = 'array' THEN to_jsonb(pai.budget) END INTO v_budget
          FROM public.projects pai
         WHERE pai.id::text = v_plan.settings->>'linkedProjectId' AND pai.organization_id = p_org;
    END IF;
    IF v_budget IS NULL THEN RETURN NULL; END IF;

    WITH folhas AS (
        SELECT b->>'id' AS id,
               (CASE WHEN jsonb_typeof(b->'quantity') = 'number' THEN (b->>'quantity')::numeric ELSE 0 END)
             * (CASE WHEN jsonb_typeof(b->'sinapiItem'->'price') = 'number' THEN (b->'sinapiItem'->>'price')::numeric ELSE 0 END) AS orcado
          FROM jsonb_array_elements(v_budget) b
    ),
    reais AS (
        -- Um por id: o ÚLTIMO da lista, como o `new Map(itens.map(...))` do indicadoresDePrazo.
        SELECT DISTINCT ON (x.s->>'id') x.s->>'id' AS id,
               CASE WHEN jsonb_typeof(x.s->'manualRealPct') = 'number' THEN (x.s->>'manualRealPct')::numeric ELSE 0 END AS pct
          FROM jsonb_array_elements(COALESCE(v_plan.settings->'schedule'->'itemSchedules', '[]'::jsonb)) WITH ORDINALITY AS x(s, n)
         ORDER BY x.s->>'id', x.n DESC
    )
    SELECT sum(f.orcado), sum(f.orcado * COALESCE(r.pct, 0) / 100)
      INTO v_peso, v_soma
      FROM folhas f LEFT JOIN reais r ON r.id = f.id
     WHERE f.orcado > 0;

    IF v_peso IS NULL OR v_peso <= 0 THEN RETURN NULL; END IF;
    RETURN round(v_soma / v_peso * 100, 1);
END;
$function$;
-- Interna: só as funções DEFINER do portal e da vista do gestor a chamam (como fn_oportunidade_acompanhamento).
REVOKE ALL ON FUNCTION public.fn_avanco_medido_da_obra(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Acompanhamento: o mesmo de aplicar_20271128998000 (movimento_ate), com o avanço medido.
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
        'avanco',           public.fn_avanco_medido_da_obra(v_obra.id, v_opp.organization_id),
        'custo_realizado',  v_saidas,
        'entradas',         v_entradas,
        'movimento_ate',    v_ate,
        'vendido',          v_vendido,
        'unidades',         v_unidades,
        'unidades_vendidas', v_vendidas
    );
END;
$function$;

-- "Obra ao vivo" da Apresentação: o mesmo avanço medido; a fase padrão sai.
CREATE OR REPLACE FUNCTION public.fn_oportunidade_obra_ao_vivo(p_opp investor_opportunities)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_opp  public.investor_opportunities := p_opp;
    v_obra uuid;
BEGIN
    -- A obra do empreendimento do estudo (o mesmo caminho de fn_oportunidade_na_vitrine › local.obra_id).
    SELECT e.project_id INTO v_obra
      FROM public.empreendimentos e
     WHERE v_opp.imovib_study_id IS NOT NULL
       AND e.imovib_study_id = v_opp.imovib_study_id
       AND e.organization_id = v_opp.organization_id
     ORDER BY e.created_at
     LIMIT 1;
    IF v_obra IS NULL THEN RETURN NULL; END IF;

    RETURN (
        SELECT jsonb_build_object(
            'nome',   pr.name,
            'avanco', public.fn_avanco_medido_da_obra(pr.id, pr.organization_id),
            'fase',   NULL::text,   -- obraPhase é o padrão fixo 'Fundação e Subsolo' em todas as obras (28/11/2026)
            'marcos', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                        'nome', pm.name, 'previsto', pm.planned_date, 'concluido', pm.completed_date, 'status', pm.status)
                       ORDER BY pm.order_index, pm.planned_date)
                  FROM public.project_milestones pm
                 WHERE pm.project_id = pr.id AND pm.organization_id = pr.organization_id), '[]'::jsonb))
          FROM public.projects pr
         WHERE pr.id = v_obra AND pr.organization_id = v_opp.organization_id);
END;
$function$;
