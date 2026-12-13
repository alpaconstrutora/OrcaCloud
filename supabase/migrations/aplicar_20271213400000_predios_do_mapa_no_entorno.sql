-- ============================================================================
-- OS PRÉDIOS DO MAPA NO ENTORNO DO ESTUDO (13/12/2026, fase 1)
-- Plano: docs/planos/2026-12-13-vizinhos-do-mapa-overture.md
--
-- A gaveta de Insolação da Planta ganha "Buscar prédios do mapa": os contornos do Overture Maps num raio em volta
-- do terreno, com a altura do mapa ou estimada. Busca uma vez por clique e GRAVA aqui (o Overture pede para não
-- usar os ladrilhos dele como mapa de produção, e só guarda as duas últimas versões). Fica no estudo, ao lado dos
-- vizinhos por divisa: a Maquete, o sol da Planta e o envio ao Espelho de Vendas 3D (fase 2) leem daqui.
--
--   predios_do_mapa   { versao: 1, fonte, release, buscadoEm, centro, raioM, atribuicao, predios: [...] };
--                     sanitizado na leitura por `prediosDoMapaDaColuna` (utils/blueprintPrediosDoMapa.ts).
--                     NULL = nunca buscado.
--
-- Só coluna nova: as policies da tabela (por organização) valem para ela como para `vizinhos`.
-- Aplicar com `npx supabase db query --linked -f` — NUNCA `supabase db push`.
-- ============================================================================

SET lock_timeout = '5s';

ALTER TABLE public.blueprint_study_entorno
    ADD COLUMN IF NOT EXISTS predios_do_mapa JSONB;

ALTER TABLE public.blueprint_study_entorno DROP CONSTRAINT IF EXISTS blueprint_study_entorno_predios_do_mapa_objeto;
ALTER TABLE public.blueprint_study_entorno ADD CONSTRAINT blueprint_study_entorno_predios_do_mapa_objeto
    CHECK (predios_do_mapa IS NULL OR jsonb_typeof(predios_do_mapa) = 'object');

COMMENT ON COLUMN public.blueprint_study_entorno.predios_do_mapa IS
  'Prédios do mapa (Overture Maps) em volta do terreno, gravados por "Buscar prédios do mapa" na Insolação: '
  'contorno em lat/lon, altura e de onde veio a altura. NULL = nunca buscado.';
