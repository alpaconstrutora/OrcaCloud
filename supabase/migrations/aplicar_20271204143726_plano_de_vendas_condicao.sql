-- ============================================================
-- PLANO DE VENDAS — CONDIÇÃO DE TABELA (E1)
-- Plano: docs/planos/2026-12-02-espelho-publico-do-comprador.md. Decisão do usuário (02/12/2026): a condição de
-- pagamento que o comprador vê na ficha ("sinal 13%, 7 mensais de 12%, 2 trimestrais de 10%, 65% nas chaves") mora no
-- PLANO DE VENDAS — que já guarda os limites da política (entrada mínima, prazo, intermediárias, índice, juros).
--
-- `sales_plans.condicao_tabela jsonb`:
--   { "etapas": [ { "rotulo": "Sinal", "percentual": 13, "parcelas": 1, "periodicidade": "ATO" }, ... ],
--     "observacao": "INCC até as chaves; depois IGP-M + 1% a.m." }
-- NULL = o plano não publica condição. A forma e a soma (= 100%) são travadas por CHECK; os LIMITES do plano
-- (entrada ≥ mínima, mensais ≤ prazo, intermediárias ≤ máximo) são conferidos pela tela, que é o único lugar que grava
-- (utils/condicaoDeTabela.ts), porque o mesmo formulário edita os limites e a condição juntos.
-- ⚠️ ORDEM: aplicar ANTES do merge do código (a tela passa a ler a coluna).
-- ============================================================

SET lock_timeout = '5s';

-- Pura (não lê tabela): a forma da condição. CASE em cada passo — o AND do SQL não garante ordem de avaliação, e um
-- cast de texto que não é número derrubaria o INSERT com erro em vez de recusar pelo CHECK.
CREATE OR REPLACE FUNCTION public.fn_condicao_de_tabela_valida(p jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = public
AS $C$
    SELECT CASE
        WHEN p IS NULL THEN TRUE
        WHEN jsonb_typeof(p) <> 'object' THEN FALSE
        WHEN jsonb_typeof(p -> 'etapas') IS DISTINCT FROM 'array' THEN FALSE
        WHEN jsonb_array_length(p -> 'etapas') NOT BETWEEN 1 AND 12 THEN FALSE
        WHEN p ? 'observacao' AND jsonb_typeof(p -> 'observacao') NOT IN ('string', 'null') THEN FALSE
        WHEN length(COALESCE(p ->> 'observacao', '')) > 500 THEN FALSE
        ELSE (
            SELECT bool_and(ok) AND sum(pct) = 100
                   AND count(*) FILTER (WHERE per = 'ATO') <= 1
                   AND count(*) FILTER (WHERE per = 'CHAVES') <= 1
              FROM (
                SELECT e ->> 'periodicidade' AS per,
                       CASE WHEN jsonb_typeof(e -> 'percentual') = 'number' THEN (e ->> 'percentual')::numeric END AS pct,
                       CASE
                           WHEN jsonb_typeof(e) <> 'object' THEN FALSE
                           WHEN jsonb_typeof(e -> 'percentual') IS DISTINCT FROM 'number' THEN FALSE
                           WHEN jsonb_typeof(e -> 'parcelas') IS DISTINCT FROM 'number' THEN FALSE
                           WHEN jsonb_typeof(e -> 'rotulo') IS DISTINCT FROM 'string' THEN FALSE
                           WHEN length(btrim(e ->> 'rotulo')) NOT BETWEEN 1 AND 60 THEN FALSE
                           WHEN COALESCE(e ->> 'periodicidade', '') NOT IN ('ATO', 'MENSAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL', 'CHAVES') THEN FALSE
                           WHEN (e ->> 'percentual')::numeric <= 0 THEN FALSE
                           WHEN (e ->> 'parcelas')::numeric < 1 OR (e ->> 'parcelas')::numeric > 600 THEN FALSE
                           WHEN (e ->> 'parcelas')::numeric <> trunc((e ->> 'parcelas')::numeric) THEN FALSE
                           WHEN e ->> 'periodicidade' IN ('ATO', 'CHAVES') AND (e ->> 'parcelas')::numeric <> 1 THEN FALSE
                           ELSE TRUE
                       END AS ok
                  FROM jsonb_array_elements(p -> 'etapas') e
              ) x
        )
    END;
$C$;
REVOKE EXECUTE ON FUNCTION public.fn_condicao_de_tabela_valida(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_condicao_de_tabela_valida(jsonb) TO authenticated, service_role;

ALTER TABLE public.sales_plans ADD COLUMN IF NOT EXISTS condicao_tabela jsonb;
COMMENT ON COLUMN public.sales_plans.condicao_tabela IS
    'Condição de pagamento publicada ao comprador (etapas em % do preço de tabela, soma 100). NULL = não publica.';
ALTER TABLE public.sales_plans DROP CONSTRAINT IF EXISTS sales_plans_condicao_tabela_valida;
ALTER TABLE public.sales_plans ADD CONSTRAINT sales_plans_condicao_tabela_valida
    CHECK (public.fn_condicao_de_tabela_valida(condicao_tabela));

-- ── Conferência ──────────────────────────────────────────────────────────────
DO $V$
BEGIN
    -- O exemplo do vídeo (01/12/2026) passa; cada defeito é recusado.
    IF NOT public.fn_condicao_de_tabela_valida('{"etapas":[
            {"rotulo":"Sinal","percentual":13,"parcelas":1,"periodicidade":"ATO"},
            {"rotulo":"Mensais","percentual":12,"parcelas":7,"periodicidade":"MENSAL"},
            {"rotulo":"Trimestrais","percentual":10,"parcelas":2,"periodicidade":"TRIMESTRAL"},
            {"rotulo":"Chaves / financiamento","percentual":65,"parcelas":1,"periodicidade":"CHAVES"}],
            "observacao":"INCC até as chaves; depois IGP-M + 1% a.m."}'::jsonb) THEN
        RAISE EXCEPTION 'condição do exemplo recusada';
    END IF;
    IF NOT public.fn_condicao_de_tabela_valida(NULL) THEN
        RAISE EXCEPTION 'NULL tem de ser aceito (plano sem condição)';
    END IF;
    IF public.fn_condicao_de_tabela_valida('{"etapas":[{"rotulo":"Sinal","percentual":13,"parcelas":1,"periodicidade":"ATO"}]}')
       OR public.fn_condicao_de_tabela_valida('{"etapas":[{"rotulo":"Sinal","percentual":"100","parcelas":1,"periodicidade":"ATO"}]}')
       OR public.fn_condicao_de_tabela_valida('{"etapas":[{"rotulo":"Sinal","percentual":100,"parcelas":2,"periodicidade":"ATO"}]}')
       OR public.fn_condicao_de_tabela_valida('{"etapas":[{"rotulo":"X","percentual":100,"parcelas":1.5,"periodicidade":"MENSAL"}]}')
       OR public.fn_condicao_de_tabela_valida('{"etapas":[{"rotulo":"X","percentual":100,"parcelas":1,"periodicidade":"SEMANAL"}]}')
       OR public.fn_condicao_de_tabela_valida('{"etapas":[{"rotulo":" ","percentual":100,"parcelas":1,"periodicidade":"MENSAL"}]}')
       OR public.fn_condicao_de_tabela_valida('{"etapas":[{"rotulo":"A","percentual":50,"parcelas":1,"periodicidade":"ATO"},{"rotulo":"B","percentual":50,"parcelas":1,"periodicidade":"ATO"}]}')
       OR public.fn_condicao_de_tabela_valida('{"etapas":[]}')
       OR public.fn_condicao_de_tabela_valida('[]') THEN
        RAISE EXCEPTION 'condição inválida aceita';
    END IF;
    IF has_function_privilege('anon', 'public.fn_condicao_de_tabela_valida(jsonb)', 'EXECUTE') THEN
        RAISE EXCEPTION 'fn_condicao_de_tabela_valida executável por anon';
    END IF;
END;
$V$;
