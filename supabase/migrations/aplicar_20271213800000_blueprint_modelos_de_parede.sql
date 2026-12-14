-- ============================================================================
-- Planta Inteligente — MODELOS DE PAREDE e de REVESTIMENTO (13/12/2026)
--
-- Pedido: "me refiro a modelo de parede como a familia do revit da mesma forma
-- que voce criou modelos de portas e janelas … todo o material que se aplica na
-- planta inteligente tem que ser totalmente editável, assim como revit".
-- Plano: docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md.
--
-- 1. A família do tipo ganha PAREDE (composição da parede, do bloco ao reboco) e
--    REVESTIMENTO (acabamento de parede declarado pelo ambiente).
-- 2. O "tipo de parede" antigo (`blueprint_wall_types`) passa a ser família
--    PAREDE de `blueprint_element_types`, como todo modelo. A tabela tinha 0
--    linhas em 13/12/2026 (conferido antes de aplicar); se alguma tiver nascido
--    no meio do caminho, é copiada antes de a tabela sair. Nenhuma função ou
--    view do banco dependia dela (conferido em pg_proc/pg_views/pg_depend).
--
-- ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`.
-- NUNCA `supabase db push`. Idempotente.
-- ============================================================================

SET lock_timeout = '5s';

ALTER TABLE public.blueprint_element_types DROP CONSTRAINT IF EXISTS blueprint_element_types_familia_check;
ALTER TABLE public.blueprint_element_types
  ADD CONSTRAINT blueprint_element_types_familia_check
  CHECK (familia IN ('ESTRUTURA','TERMINAL','ESCADA','TELHADO','COMPONENTE','PISO','FORRO','GUARDA_CORPO','MURO','VAGA','PAREDE','REVESTIMENTO'));

DO $$
BEGIN
  IF to_regclass('public.blueprint_wall_types') IS NOT NULL THEN
    INSERT INTO public.blueprint_element_types (organization_id, familia, nome, propriedades, active, created_at, updated_at)
    SELECT w.organization_id,
           'PAREDE',
           w.nome,
           jsonb_build_object('familia', 'PAREDE', 'funcaoDaParede', 'INTERNA', 'camadas', w.camadas),
           w.active,
           w.created_at,
           w.updated_at
      FROM public.blueprint_wall_types w
    ON CONFLICT (organization_id, familia, nome) DO NOTHING;
    DROP TABLE public.blueprint_wall_types;
  END IF;
END $$;
