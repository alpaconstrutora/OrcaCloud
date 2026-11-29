-- Elevação manual da unidade e da área comum (29/11/2026, docs/planos/2026-11-29-unidades-barra-e-elevacao.md).
--
-- "Ao selecionar o pavimento de uma unidade ou de uma área comum a elevação já é automaticamente puxada,
-- porém permita inserção manual de elevação." A elevação do pavimento continua sendo a da aba Torres
-- (empreendimento_floors.elevacao_m ou calculada pelos pés-direitos); esta coluna só guarda o valor DIGITADO.
--   NULL  = segue o pavimento (muda junto se o pavimento mudar)
--   valor = digitado na unidade / na área comum, em metros
--
-- Só ADD COLUMN: sem policy e sem função (REGRA #7 não se aplica). Idempotente.
-- ⚠️ Aplicar ANTES do merge: UNIT_COLS e COMMON_AREA_COLS (services/empreendimentoService.ts) listam a coluna.

ALTER TABLE public.empreendimento_units
  ADD COLUMN IF NOT EXISTS elevacao_m numeric(10,3);
COMMENT ON COLUMN public.empreendimento_units.elevacao_m IS
  'Elevação digitada na unidade, em metros. NULL = segue a elevação do pavimento (aba Torres).';

ALTER TABLE public.empreendimento_common_areas
  ADD COLUMN IF NOT EXISTS elevacao_m numeric(10,3);
COMMENT ON COLUMN public.empreendimento_common_areas.elevacao_m IS
  'Elevação digitada na área comum, em metros. NULL = segue a elevação do pavimento (1º andar do pavimento-modelo).';
