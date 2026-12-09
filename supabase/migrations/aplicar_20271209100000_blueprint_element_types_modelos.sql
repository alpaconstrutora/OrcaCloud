-- ============================================================================
-- Planta Inteligente — MODELOS DE COMPONENTES: a família do tipo ganha
-- GUARDA_CORPO, MURO e VAGA (09/12/2026)
--
-- Pedido: "Criar Modelos de componentes … termos cadastrados os modelos de
-- todos os componentes". Guarda-corpo, muro e vaga eram enums fixos no código;
-- o modelo passa a ser tipo da organização em `blueprint_element_types`, como
-- estrutura, componente, piso e forro. A CHECK da família era fechada em sete.
--
-- ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`.
-- Idempotente (DROP IF EXISTS + ADD).
-- ============================================================================

SET lock_timeout = '5s';

ALTER TABLE public.blueprint_element_types DROP CONSTRAINT IF EXISTS blueprint_element_types_familia_check;
ALTER TABLE public.blueprint_element_types
  ADD CONSTRAINT blueprint_element_types_familia_check
  CHECK (familia IN ('ESTRUTURA','TERMINAL','ESCADA','TELHADO','COMPONENTE','PISO','FORRO','GUARDA_CORPO','MURO','VAGA'));
