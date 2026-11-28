-- Áreas comuns do Empreendimento: circulação vertical × horizontal e ligação ao pavimento-modelo (28/11/2026).
-- Plano: docs/planos/2026-11-28-areas-comuns-circulacao.md
--
-- ⚠️ Nasceu como aplicar_20271128990000 (colidiu com aplicar_20271128990000_tour_aprovacao), virou 995000 (colidiu com
--    aplicar_20271128995000_alcada_obra_pedido_organizacao, #819) e agora é 996500.
-- JÁ APLICADA no remoto em 28/11/2026 com o nome antigo — não é preciso rodar de novo (é idempotente, se rodar).
--
-- 1. CIRCULACAO vira CIRCULACAO_VERTICAL (escada, elevador, shaft) e CIRCULACAO_HORIZONTAL (hall, corredor).
--    Em 28/11 a tabela tinha 0 linhas; o UPDATE fica por segurança (circulação antiga = horizontal).
-- 2. floor_id liga a área ao pavimento-modelo (empreendimento_floors): a área digitada é a de UM andar e o
--    total multiplica por repeat_count. `floor` (inteiro) continua para quem já gravava por número de andar.
--
-- Sem policy nem função nova: org_access_empr_common_areas (ALL, via empreendimentos.organization_id) já cobre.
-- Idempotente: pode rodar de novo.

BEGIN;

ALTER TABLE public.empreendimento_common_areas
  DROP CONSTRAINT IF EXISTS empreendimento_common_areas_category_check;

UPDATE public.empreendimento_common_areas
   SET category = 'CIRCULACAO_HORIZONTAL'
 WHERE category = 'CIRCULACAO';

ALTER TABLE public.empreendimento_common_areas
  ADD CONSTRAINT empreendimento_common_areas_category_check
  CHECK (category IN ('LAZER','COMUM','TECNICA','CIRCULACAO_VERTICAL','CIRCULACAO_HORIZONTAL','GARAGEM','OUTRO'));

ALTER TABLE public.empreendimento_common_areas
  ADD COLUMN IF NOT EXISTS floor_id UUID REFERENCES public.empreendimento_floors(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS empr_common_areas_floor_idx
  ON public.empreendimento_common_areas (floor_id);

COMMENT ON COLUMN public.empreendimento_common_areas.floor_id IS
  'Pavimento-modelo (empreendimento_floors). A área é a de UM andar; o total multiplica por repeat_count.';

COMMIT;
