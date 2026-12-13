-- ÒPURA Market (13/12/2026): histórico de preço de cada anúncio.
-- Até aqui a importação sobrescrevia `price` e o preço anterior se perdia: não
-- dava para medir redução de preço (o "desconto" do FipeZap) nem a variação do
-- R$/m² mediano no tempo (Painel do mercado, Fase 2).
--
-- Quem grava é um GATILHO no banco, não a função de importação: vale para feed,
-- link, planilha, coleta diária e edição na tela, sem depender de cada caminho
-- lembrar de gravar. Uma linha quando o anúncio nasce e uma a cada mudança de preço.
--
-- Leitura: a mesma do anúncio (a policy só deixa ver linha de anúncio que a RLS
-- de opura_market_listings deixa ver). Escrita: nenhuma policy — só o gatilho
-- (SECURITY DEFINER) grava. anon não lê nada.
--
-- Semeadura: o preço atual de cada anúncio, datado de `last_seen_at` (última vez
-- que a fonte confirmou o preço). Não inventa preço anterior: a série começa aqui.
-- Idempotente. Aplicar com `npx supabase db query --linked -f <este arquivo>` (nunca db push).

CREATE TABLE IF NOT EXISTS public.opura_market_price_history (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id   uuid NOT NULL REFERENCES public.opura_market_listings(id) ON DELETE CASCADE,
  city_id      uuid NOT NULL,
  price        numeric NOT NULL CHECK (price > 0),
  price_per_m2 numeric,
  observed_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.opura_market_price_history IS
  'Preço de cada anúncio do ÒPURA Market no tempo: uma linha quando nasce e uma a cada mudança de preço (gatilho trg_market_listing_price_history).';

CREATE INDEX IF NOT EXISTS idx_market_price_history_listing ON public.opura_market_price_history (listing_id, observed_at);
CREATE INDEX IF NOT EXISTS idx_market_price_history_city ON public.opura_market_price_history (city_id, observed_at);

ALTER TABLE public.opura_market_price_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.opura_market_price_history FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.opura_market_price_history FROM authenticated;
GRANT SELECT ON public.opura_market_price_history TO authenticated;

DROP POLICY IF EXISTS market_price_history_select ON public.opura_market_price_history;
-- Vê o histórico de quem vê o anúncio: a subconsulta passa pela RLS de opura_market_listings.
CREATE POLICY market_price_history_select ON public.opura_market_price_history
  FOR SELECT TO authenticated
  USING (listing_id IN (SELECT l.id FROM public.opura_market_listings l));

CREATE OR REPLACE FUNCTION public.fn_market_listing_price_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.price > 0 AND (TG_OP = 'INSERT' OR NEW.price IS DISTINCT FROM OLD.price) THEN
    INSERT INTO public.opura_market_price_history (listing_id, city_id, price, price_per_m2, observed_at)
    VALUES (NEW.id, NEW.city_id, NEW.price, NEW.price_per_m2, now());
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_market_listing_price_history() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_market_listing_price_history ON public.opura_market_listings;
CREATE TRIGGER trg_market_listing_price_history
  AFTER INSERT OR UPDATE OF price ON public.opura_market_listings
  FOR EACH ROW EXECUTE FUNCTION public.fn_market_listing_price_history();

-- Semeadura (só anúncio que ainda não tem linha nenhuma).
INSERT INTO public.opura_market_price_history (listing_id, city_id, price, price_per_m2, observed_at)
SELECT l.id, l.city_id, l.price, l.price_per_m2, l.last_seen_at
FROM public.opura_market_listings l
WHERE l.price > 0
  AND NOT EXISTS (SELECT 1 FROM public.opura_market_price_history h WHERE h.listing_id = l.id);
