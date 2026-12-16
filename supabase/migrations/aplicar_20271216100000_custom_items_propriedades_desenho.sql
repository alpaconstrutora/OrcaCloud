-- ============================================================================
-- Materiais num lugar só — C0 (16/12/2026)
-- Plano: docs/planos/2026-12-16-materiais-em-composicoes.md
--
-- O insumo da base própria (Engenharia › Composições) passa a levar as
-- PROPRIEDADES DE DESENHO que hoje moram em `blueprint_materials`: cor,
-- hachura, função construtiva, espessura padrão, densidade, condutividade,
-- opacidade no 3D, fabricante. A camada da Planta continua citando o código;
-- quem resolve "que cor/λ tem este código" passa a ser o item do catálogo.
--
-- Por que no ITEM, e não numa tabela por organização: a base própria é
-- compartilhada (`custom_database_org_shares`), e as propriedades viajam com
-- ela — a mesma cor do bloco em todas as organizações que veem a base.
-- Insumo do SINAPI ganha propriedades pela cópia na base própria (que já
-- sobrepõe o oficial pelo mesmo código).
--
-- Formato (lido de forma TOLERANTE pelo app; gravado validado):
--   { "cor": "#rrggbb", "funcao": "VEDACAO", "espessuraPadraoMm": 140,
--     "densidadeKgM3": 1300, "condutividadeWmK": 0.9, "hachura": {…},
--     "hachuraSuperficie": {…}, "opacidadePct": 60, "fabricante": "…" }
--
-- Aditiva e idempotente. RLS de `custom_items` vale como está.
--
-- ⚠️ APLICAR À MÃO, só com OK do usuário:
--    npx supabase db query --linked -f supabase/migrations/aplicar_20271216100000_custom_items_propriedades_desenho.sql
--    NUNCA `supabase db push`.
-- ============================================================================

SET lock_timeout = '5s';

ALTER TABLE public.custom_items
    ADD COLUMN IF NOT EXISTS propriedades_desenho JSONB;

ALTER TABLE public.custom_items
    DROP CONSTRAINT IF EXISTS custom_items_propriedades_desenho_objeto;
ALTER TABLE public.custom_items
    ADD CONSTRAINT custom_items_propriedades_desenho_objeto
    CHECK (propriedades_desenho IS NULL OR jsonb_typeof(propriedades_desenho) = 'object');

COMMENT ON COLUMN public.custom_items.propriedades_desenho IS
  'Propriedades de desenho do insumo para a Planta Inteligente (cor, hachura, função, espessura padrão, densidade, '
  'condutividade, opacidade, fabricante). NULL = sem. Plano 2026-12-16-materiais-em-composicoes (C0).';
