-- Imovib: VGV simplificado pelo preço médio por unidade (pedido do usuário, 02/12/2026).
--
-- Hoje o VGV sai do espelho de vendas (preço de cada unidade) ou, em torre sem espelho, da área privativa vendável
-- × preço/m² da torre. O modo simplificado troca isso por: unidades à venda × preço médio por unidade — o mesmo
-- desenho do CAPEX simplificado (capex_mode / capex_simplified_cost_sqm).
--
-- Vazias = o cálculo de hoje. Só ADD COLUMN: nenhum estudo existente muda até alguém escolher o modo.
-- O portal do investidor e as versões congeladas levam o estudo inteiro (snapshot): as colunas chegam sozinhas.
-- Idempotente.

ALTER TABLE public.imovib_studies
    ADD COLUMN IF NOT EXISTS revenue_mode text,
    ADD COLUMN IF NOT EXISTS revenue_simplified_unit_price numeric;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'imovib_studies_revenue_mode_check') THEN
        ALTER TABLE public.imovib_studies
            ADD CONSTRAINT imovib_studies_revenue_mode_check CHECK (revenue_mode IS NULL OR revenue_mode IN ('detailed', 'simplified'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'imovib_studies_revenue_simplified_unit_price_check') THEN
        ALTER TABLE public.imovib_studies
            ADD CONSTRAINT imovib_studies_revenue_simplified_unit_price_check CHECK (revenue_simplified_unit_price IS NULL OR revenue_simplified_unit_price >= 0);
    END IF;
END $$;

COMMENT ON COLUMN public.imovib_studies.revenue_mode IS 'VGV: detailed (espelho / preço/m² por torre, padrão) ou simplified (unidades à venda × revenue_simplified_unit_price).';
COMMENT ON COLUMN public.imovib_studies.revenue_simplified_unit_price IS 'Preço médio de venda por unidade (R$) do VGV simplificado.';
