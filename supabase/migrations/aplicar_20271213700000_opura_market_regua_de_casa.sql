-- ÒPURA Market (13/12/2026): régua de padrão construtivo da CASA nas Regras da Praça.
--
-- `rules` continua sendo a régua do APARTAMENTO, que a Vocação do terreno usa.
-- A casa tem outro R$/m² (Cambuí, 12/2026: casa P50 R$ 3.600/m², apartamento P50
-- R$ 5.700/m²), e uma régua só punha 84 das 203 casas em "Econômico". `rules_casa`
-- guarda as faixas da casa, no mesmo formato de `rules` (sem tipologias). NULL quer
-- dizer que a régua da casa não foi definida, e o Painel do mercado não classifica casas.
--
-- Só uma coluna nova: a policy da tabela (org_access_city_configs, por organização)
-- não muda. Idempotente. Aplicar com `npx supabase db query --linked -f <este arquivo>`
-- (nunca db push).

ALTER TABLE public.opura_market_city_configs ADD COLUMN IF NOT EXISTS rules_casa jsonb;

COMMENT ON COLUMN public.opura_market_city_configs.rules_casa IS
  'Faixas de R$/m² por padrão construtivo da CASA (mesmo formato de rules, sem tipologias). NULL = não definida. rules = apartamento.';
