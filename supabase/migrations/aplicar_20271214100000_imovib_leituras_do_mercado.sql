-- ==========================================================================
-- Imovib × Ópura Market: leituras do Painel do mercado no estudo
-- ==========================================================================
-- Plano: docs/planos/2026-12-14-imovib-mercado-do-painel.md.
--
-- 1. imovib_studies.market_city_id / market_neighborhood_id: praça e bairro do
--    Market do estudo SEM Empreendimento vinculado (com vínculo, o lugar vem do
--    endereço do Empreendimento e só se edita lá).
-- 2. imovib_market_readings: uma leitura = uma tabela congelada de um card do
--    Painel do mercado (recorte, data, número de anúncios). Não muda quando o
--    Market atualiza; quem vê o estudo vê a leitura.
-- 3. imovib_market_comparables.market_listing_id: o anúncio do Market de onde o
--    comparável veio; o índice único impede importar o mesmo anúncio duas vezes.
--
-- REGRA #7
--   P1 (esta perna do OR libera sozinha?): não há OR. As quatro policies novas usam
--      só imovib_unit_instance_org_check(study_id) — membro da organização DONA do
--      estudo, a mesma regra de imovib_market_comparables.
--   P2 (quem mais executa?): nenhuma função criada. Tabela: REVOKE de anon, GRANT só
--      a authenticated.
--   P3: não se aplica.
--
-- Aplicar com: npx supabase db query --linked -f <este arquivo>
-- NUNCA supabase db push.
-- Reverter:
--   DROP TABLE public.imovib_market_readings;
--   ALTER TABLE public.imovib_studies DROP COLUMN market_city_id, DROP COLUMN market_neighborhood_id;
--   DROP INDEX public.uq_imovib_market_comparables_anuncio;
--   ALTER TABLE public.imovib_market_comparables DROP COLUMN market_listing_id;

BEGIN;

-- 1. Praça e bairro do estudo sem Empreendimento
ALTER TABLE public.imovib_studies
    ADD COLUMN IF NOT EXISTS market_city_id uuid REFERENCES public.opura_market_cities(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS market_neighborhood_id uuid REFERENCES public.opura_market_neighborhoods(id) ON DELETE SET NULL;

-- 2. Leituras congeladas
CREATE TABLE IF NOT EXISTS public.imovib_market_readings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    study_id uuid NOT NULL REFERENCES public.imovib_studies(id) ON DELETE CASCADE,
    -- Id do catálogo (utils/opuraMarketLeituras.ts), ex.: 'm2_por_bairro', 'cruzamento'.
    leitura text NOT NULL,
    titulo text NOT NULL,
    -- Praça, bairro, tipo, padrão, fonte e (no cruzamento) linha × coluna × medida, com os nomes.
    recorte jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- TabelaDoRelatorio: { colunas: string[], linhas: string[][] }.
    tabela jsonb NOT NULL,
    nota text,
    n_anuncios integer NOT NULL DEFAULT 0 CHECK (n_anuncios >= 0),
    lida_em timestamptz NOT NULL DEFAULT now(),
    criado_por text,
    ordem integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_imovib_market_readings_study ON public.imovib_market_readings(study_id);

ALTER TABLE public.imovib_market_readings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS imovib_market_readings_select ON public.imovib_market_readings;
CREATE POLICY imovib_market_readings_select ON public.imovib_market_readings
    FOR SELECT TO authenticated
    USING (public.imovib_unit_instance_org_check(study_id));

DROP POLICY IF EXISTS imovib_market_readings_insert ON public.imovib_market_readings;
CREATE POLICY imovib_market_readings_insert ON public.imovib_market_readings
    FOR INSERT TO authenticated
    WITH CHECK (public.imovib_unit_instance_org_check(study_id));

DROP POLICY IF EXISTS imovib_market_readings_update ON public.imovib_market_readings;
CREATE POLICY imovib_market_readings_update ON public.imovib_market_readings
    FOR UPDATE TO authenticated
    USING (public.imovib_unit_instance_org_check(study_id))
    WITH CHECK (public.imovib_unit_instance_org_check(study_id));

DROP POLICY IF EXISTS imovib_market_readings_delete ON public.imovib_market_readings;
CREATE POLICY imovib_market_readings_delete ON public.imovib_market_readings
    FOR DELETE TO authenticated
    USING (public.imovib_unit_instance_org_check(study_id));

REVOKE ALL ON TABLE public.imovib_market_readings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.imovib_market_readings TO authenticated;

-- 3. Comparável que veio de um anúncio do Market
ALTER TABLE public.imovib_market_comparables
    ADD COLUMN IF NOT EXISTS market_listing_id uuid REFERENCES public.opura_market_listings(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_imovib_market_comparables_anuncio
    ON public.imovib_market_comparables(study_id, market_listing_id)
    WHERE market_listing_id IS NOT NULL;

COMMIT;
