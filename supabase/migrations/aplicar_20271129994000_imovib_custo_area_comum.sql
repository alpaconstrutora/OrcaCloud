-- Imovib — áreas comuns do Empreendimento na área construída, com custo próprio
-- (plano docs/planos/2026-11-29-imovib-areas-comuns-do-empreendimento.md, item 1). Decisão do usuário (29/11/2026):
-- "Somar, com custo próprio". APLICAR SÓ COM AUTORIZAÇÃO, ANTES do código: a coluna entra em CAMPOS_DO_MOTOR,
-- que a listagem de estudos seleciona pelo nome (sem a coluna, 42703).
-- Só acrescenta uma coluna anulável (nulo = a área comum entra só na área construída, sem custo).

ALTER TABLE public.imovib_studies
    ADD COLUMN IF NOT EXISTS common_area_cost_sqm NUMERIC;

COMMENT ON COLUMN public.imovib_studies.common_area_cost_sqm IS
    'Custo por m² das áreas comuns (aba Áreas comuns do Empreendimento). Nulo = só entra na área construída.';
