-- ============================================================================
-- Planta Inteligente — EDITOR DE MODELOS DE ESQUADRIA (3b): VARIAÇÕES (09/12/2026)
--
-- Pedido: "um editor de componentes do mesmo jeito que o revit tem editor de … família e materiais". Como família e
-- tipos do Revit: o modelo "P1" agrupa variações ("P1 · 70", "P1 · 80", "P1 · 90"). Cada variação continua uma
-- linha completa (é o NOME dela que vai para a peça — o kernel não muda); `grupo` só diz quais andam juntas. NULL =
-- modelo sem variações, como todos os de antes.
--
-- Autorizada pelo usuário em 09/12/2026. ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`.
-- Idempotente; só acrescenta (as policies da tabela valem para a coluna nova).
-- ============================================================================

SET lock_timeout = '5s';

ALTER TABLE public.blueprint_opening_types ADD COLUMN IF NOT EXISTS grupo TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_blueprint_opening_type_grupo
    ON public.blueprint_opening_types(organization_id, grupo) WHERE grupo IS NOT NULL;

COMMENT ON COLUMN public.blueprint_opening_types.grupo IS
  'Variações de um modelo (editor de modelos, 09/12/2026): linhas com o mesmo grupo são "P1 · 70", "P1 · 80"… NULL = sem variações.';
