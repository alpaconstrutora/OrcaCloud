-- ============================================================================
-- A ÁREA DO DESENHO NA PLANTA DA TIPOLOGIA (12/12/2026)
-- Plano: docs/planos/2026-12-11-planta-inteligente-no-espelho.md
--
-- Caso Garden 305/306: o Empreendimento tinha as áreas e as imagens dos Tipos 5 e 6 trocadas, e nada avisava. Ao
-- enviar a planta da unidade, a Planta passa a gravar a área privativa do DESENHO; a seção "Plantas por tipologia"
-- do Empreendimento compara com a área do cadastro e avisa quando o desenho parece OUTRA tipologia
-- (utils/espelhoPlantaDaTipologia.ts, tipologiaParecida). Só a seção lê a coluna; os portais não recebem
-- (as funções do Espelho montam o objeto da planta campo a campo e ficam como estão).
--
--   area_desenho_m2   m² do desenho enviado pela Planta; NULL na planta enviada à mão (e nas gravadas antes disto).
--
-- Aplicar com `npx supabase db query --linked -f` — NUNCA `supabase db push`.
-- ============================================================================

ALTER TABLE public.empreendimento_tipologia_plantas
    ADD COLUMN IF NOT EXISTS area_desenho_m2 numeric(10,2);

-- Só a planta gerada pela Planta tem desenho; área positiva.
ALTER TABLE public.empreendimento_tipologia_plantas DROP CONSTRAINT IF EXISTS empreendimento_tipologia_plantas_area_desenho;
ALTER TABLE public.empreendimento_tipologia_plantas ADD CONSTRAINT empreendimento_tipologia_plantas_area_desenho
    CHECK (area_desenho_m2 IS NULL OR (area_desenho_m2 > 0 AND origem = 'PLANTA'));
