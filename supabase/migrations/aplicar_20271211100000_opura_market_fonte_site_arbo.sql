-- ============================================================================
-- aplicar_20271211100000_opura_market_fonte_site_arbo
-- ÒPURA Market — fonte nova: site de imobiliária na plataforma Arbo.
-- Plano: docs/planos/2026-12-11-opura-market-site-arbo.md, item 1.
--
-- APLICAR COM `npx supabase db query --linked -f` (nunca `db push`). Idempotente.
--
-- Só amplia o CHECK de opura_market_feeds.tipo. O conector (Edge Function
-- opura-market-import) lê o mapa do site e respeita o robots.txt; a fonte pode ter
-- coleta diária (o CHECK opura_market_feeds_c381_so_sob_comando continua valendo
-- só para api_conexao381).
--
-- ─── REGRA #7 ───────────────────────────────────────────────────────────────
-- Nenhuma policy nem função nova.
-- ============================================================================

ALTER TABLE public.opura_market_feeds DROP CONSTRAINT IF EXISTS opura_market_feeds_tipo_chk;
ALTER TABLE public.opura_market_feeds ADD CONSTRAINT opura_market_feeds_tipo_chk
    CHECK (tipo IN ('vrsync', 'api_conexao381', 'portal_zap', 'portal_olx', 'site_arbo'));
