-- Qual pavimento da Planta Inteligente é cada andar da torre (14/12/2026).
--
-- Pedido: levar a Planta ao orçamento por Torre, Pavimento, Unidade e Ambiente — e a Planta não sabia a torre de nada:
-- o "Importar do Empreendimento" escrevia a torre só no NOME do pavimento ("Torre A · Pavimento 1"). Caso real: Garden
-- Cambuhy, duas torres coladas (0 m) desenhadas num pavimento só, que precisam ser tratadas separadas.
-- Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md (F0.1).
--
-- Mapa andar → uid do pavimento da Planta, com o estudo:
--   {"v": 1, "estudo_id": "<blueprint_studies.id>", "andares": {"-1": "<uid>", "0": "<uid>", "1": "<uid>"}}
--   - por ANDAR (não por linha de empreendimento_floors: "repetir N vezes" vira N andares);
--   - um pavimento citado por andares de duas torres é COMPARTILHADO (torres desenhadas juntas).
-- Quem lê e grava: services/andaresNaPlantaService.ts; o formato: utils/blueprintAndaresNaPlanta.ts.
--
-- Coluna nova em `empreendimento_towers`: o RLS da tabela vale para ela sem nada a fazer. Sem função, sem policy.
-- Idempotente. Aplicar com `npx supabase db query --linked -f` — nunca `db push`.

ALTER TABLE public.empreendimento_towers
  ADD COLUMN IF NOT EXISTS andares_na_planta jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'empreendimento_towers_andares_na_planta_e_objeto') THEN
    ALTER TABLE public.empreendimento_towers
      ADD CONSTRAINT empreendimento_towers_andares_na_planta_e_objeto
      CHECK (andares_na_planta IS NULL OR jsonb_typeof(andares_na_planta) = 'object');
  END IF;
END;
$$;

COMMENT ON COLUMN public.empreendimento_towers.andares_na_planta IS
  'Planta Inteligente: qual pavimento é cada andar da torre — {"v":1,"estudo_id":uuid,"andares":{"<andar>":"<uid do pavimento>"}}. Pavimento citado por duas torres = compartilhado. NULL = nada ligado.';

NOTIFY pgrst, 'reload schema';
