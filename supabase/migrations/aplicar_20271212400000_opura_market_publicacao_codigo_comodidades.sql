-- ÒPURA Market (12/12/2026): dados do anúncio que os sites publicam e não eram gravados.
--   published_at — data em que o anúncio foi publicado NA FONTE (Sul Minas: `datePosted`
--                  do JSON-LD). Fonte que não publica a data fica NULL; a tela mostra
--                  então a 1ª captura (`captured_at`), dizendo que é captura.
--   source_code  — código do anúncio na imobiliária (Sul Minas "1740", Arbo "CA0044_YASM").
--   amenities    — comodidades publicadas pela fonte (Arbo: Cozinha, Lavanderia…).
-- Colunas novas e anuláveis: a RLS da tabela vale para elas; nada a migrar.
-- Idempotente. Aplicar com `npx supabase db query --linked -f <este arquivo>` (nunca db push).

ALTER TABLE public.opura_market_listings
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS source_code text,
  ADD COLUMN IF NOT EXISTS amenities text[];

COMMENT ON COLUMN public.opura_market_listings.published_at IS
  'Data de publicação do anúncio NA FONTE (Sul Minas: datePosted). NULL = a fonte não publica; a tela usa captured_at.';
COMMENT ON COLUMN public.opura_market_listings.source_code IS
  'Código do anúncio na imobiliária (Sul Minas: identifier; Arbo: imv_cod_gaia).';
COMMENT ON COLUMN public.opura_market_listings.amenities IS
  'Comodidades publicadas pela fonte (Arbo: comodidades[].comodidade.cmd_nome).';
