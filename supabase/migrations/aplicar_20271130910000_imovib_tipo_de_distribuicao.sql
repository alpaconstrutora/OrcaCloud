-- ==========================================================================
-- Imovib: tipo de distribuição do resultado no estudo
-- ==========================================================================
-- Plano: docs/planos/2026-11-30-imovib-tipo-de-distribuicao.md, item 1.
--
-- Pedido do usuário (30/11/2026): "onde eu escolho o tipo de distribuição?" → criar o campo ("sim"); o Garden usa
-- "simples"; "Só simples agora" — o retorno preferencial só é calculado quando um estudo for usar.
--
-- distribution_type: 'simples' (o capital volta primeiro; o lucro vai pela participação) — a regra que o motor já
-- calcula. A CHECK aceita só 'simples' de propósito: gravar 'preferencial' sem o cálculo daria número errado em
-- silêncio. Quando o preferencial for feito, uma migration alarga a CHECK junto com o cálculo.
-- A coluna viaja na versão congelada (é termo do negócio, como as premissas).
--
-- REGRA #7
--   P1: nenhuma policy criada ou alterada (vale a de UPDATE de imovib_studies).
--   P2: nenhuma função criada ou alterada.
--   P3: não se aplica.
--
-- Aplicar com: npx supabase db query --linked -f <este arquivo>
-- NUNCA supabase db push.
-- Reverter: ALTER TABLE public.imovib_studies DROP COLUMN distribution_type;

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.imovib_studies
    ADD COLUMN IF NOT EXISTS distribution_type text NOT NULL DEFAULT 'simples';

ALTER TABLE public.imovib_studies DROP CONSTRAINT IF EXISTS imovib_studies_distribution_type_check;
ALTER TABLE public.imovib_studies ADD CONSTRAINT imovib_studies_distribution_type_check
    CHECK (distribution_type IN ('simples'));

COMMENT ON COLUMN public.imovib_studies.distribution_type IS
    'Regra das distribuições: simples (capital volta primeiro; lucro pela participação). Preferencial ainda não calculado.';

COMMIT;
