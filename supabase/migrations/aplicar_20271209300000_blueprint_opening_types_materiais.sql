-- ============================================================================
-- Planta Inteligente — MATERIAL POR PARTE DA ESQUADRIA (frente 3a, 09/12/2026)
--
-- Pedido: "comece pelo orçamento (o código do material de cada parte)". O modelo de esquadria guarda o código de
-- catálogo de cada PARTE — CAIXILHO (marco), FOLHA (folha cega), VIDRO, TRAVESSA — como o kernel guarda em
-- `esquadria.materiais` (0.118.0). Copiado para a peça ao aplicar o modelo; o orçamento soma uma linha por parte
-- além da do item do modelo (decisão b do usuário). '{}' = nenhuma parte orçada à parte, como todos os de antes.
--
-- Autorizada pelo usuário em 09/12/2026 (aprovação do desenho). ⚠️ Aplicar à mão:
-- `npx supabase db query --linked -f <este arquivo>`. Idempotente; só acrescenta (as policies da tabela valem para a
-- coluna nova).
-- ============================================================================

SET lock_timeout = '5s';

ALTER TABLE public.blueprint_opening_types ADD COLUMN IF NOT EXISTS materiais JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.blueprint_opening_types.materiais IS
  'Material por parte (frente 3a, 09/12/2026): {"CAIXILHO"|"FOLHA"|"VIDRO"|"TRAVESSA": código de catálogo}. {} = nenhuma parte orçada à parte.';
