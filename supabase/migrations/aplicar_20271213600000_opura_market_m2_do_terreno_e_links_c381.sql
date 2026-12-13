-- ÒPURA Market (13/12/2026): R$/m² do terreno pela área do TERRENO, e os 277
-- anúncios antigos da Conexão 381 reconhecíveis pelo conector.
--
-- 1) `price_per_m2` (coluna gerada) era sempre preço ÷ área privativa. Para
--    terreno isso falhava de dois jeitos, medidos no banco:
--      • terreno sem privativa (Sul Minas: 8 lotes) ficava sem R$/m²;
--      • chácara com a casa na privativa (Yasmin: 60 m² de casa em 4.500 m²)
--        virava "terreno" de R$ 17.666/m².
--    Agora: terreno → preço ÷ área total (o terreno), com a privativa só se não
--    houver total; os demais tipos → preço ÷ privativa (construída), como antes.
--    Nenhuma view ou índice depende da coluna; as funções de estatística a leem
--    pelo nome e passam a receber o valor certo. O histórico de preço tem o
--    R$/m² recalculado pela mesma regra.
--
-- 2) Os 277 anúncios da Conexão 381 de 11–12/07/2026 vieram por um caminho
--    antigo, com o link `/imovel/<texto>-id-<código>` e o TERRENO gravado como
--    área privativa (sítio de 84.700 m² como "casa de 84.700 m²"). O conector
--    atual reconhece o anúncio pelo link `/imoveis/<código>` (conferido: o
--    id-494 é o código 494 da API). Trocar o link faz a próxima "Importar agora"
--    da fonte Conexão 381 achar cada um, sem duplicar, e corrigir tipo e áreas.
--
-- Idempotente. Aplicar com `npx supabase db query --linked -f <este arquivo>` (nunca db push).

BEGIN;

-- 1) R$/m² por tipo
ALTER TABLE public.opura_market_listings DROP COLUMN IF EXISTS price_per_m2;
ALTER TABLE public.opura_market_listings ADD COLUMN price_per_m2 numeric GENERATED ALWAYS AS (
  CASE
    WHEN property_type = 'Terreno' THEN price / COALESCE(NULLIF(area_total, 0), NULLIF(area_private, 0))
    WHEN area_private > 0 THEN price / area_private
    ELSE NULL
  END
) STORED;

COMMENT ON COLUMN public.opura_market_listings.price_per_m2 IS
  'R$/m²: terreno = preço ÷ área total (o terreno); demais tipos = preço ÷ área privativa (construída).';

UPDATE public.opura_market_price_history h
SET price_per_m2 = h.price / COALESCE(
  CASE WHEN l.property_type = 'Terreno' THEN COALESCE(NULLIF(l.area_total, 0), NULLIF(l.area_private, 0)) ELSE NULLIF(l.area_private, 0) END,
  NULL)
FROM public.opura_market_listings l
WHERE l.id = h.listing_id;

-- 2) Links antigos da Conexão 381 no formato do conector
UPDATE public.opura_market_listings
SET source_url = 'https://conexao381.com.br/imoveis/' || substring(source_url from '-id-([0-9]+)/?$'),
    source_code = COALESCE(source_code, substring(source_url from '-id-([0-9]+)/?$'))
WHERE source = 'Conexão 381'
  AND source_url ~ '^https://conexao381\.com\.br/imovel/.*-id-[0-9]+/?$';

COMMIT;
