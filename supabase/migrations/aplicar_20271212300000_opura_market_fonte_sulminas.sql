-- ============================================================================
-- aplicar_20271212300000_opura_market_fonte_sulminas
-- ÒPURA Market — fonte nova: site da Imobiliária Sul Minas.
-- Plano: docs/planos/2026-12-11-opura-market-site-arbo.md (12/12/2026).
--
-- APLICAR COM `npx supabase db query --linked -f` (nunca `db push`). Idempotente.
--
-- 1. Amplia o CHECK de opura_market_feeds.tipo com 'site_sulminas'.
-- 2. Trava no banco que essa fonte é SÓ SOB COMANDO (nunca pelo cron diário),
--    como a Conexão 381, por decisão do usuário: só quando alguém clica
--    "Importar agora".
--
-- ─── REGRA #7 ───────────────────────────────────────────────────────────────
-- Nenhuma policy nem função nova.
-- ============================================================================

ALTER TABLE public.opura_market_feeds DROP CONSTRAINT IF EXISTS opura_market_feeds_tipo_chk;
ALTER TABLE public.opura_market_feeds ADD CONSTRAINT opura_market_feeds_tipo_chk
    CHECK (tipo IN ('vrsync', 'api_conexao381', 'portal_zap', 'portal_olx', 'site_arbo', 'site_sulminas'));

ALTER TABLE public.opura_market_feeds DROP CONSTRAINT IF EXISTS opura_market_feeds_sulminas_so_sob_comando;
ALTER TABLE public.opura_market_feeds
  ADD CONSTRAINT opura_market_feeds_sulminas_so_sob_comando
  CHECK (tipo <> 'site_sulminas' OR NOT ativo);

COMMENT ON CONSTRAINT opura_market_feeds_sulminas_so_sob_comando ON public.opura_market_feeds IS
  'O site da Imobiliária Sul Minas só é lido sob comando ("Importar agora"); nunca pelo cron diário. Decisão do usuário de 12/12/2026.';
