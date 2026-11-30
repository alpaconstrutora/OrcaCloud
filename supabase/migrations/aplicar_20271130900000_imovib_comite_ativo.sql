-- ==========================================================================
-- Imovib: ligar e desligar o Comitê por estudo
-- ==========================================================================
-- Plano: docs/planos/2026-11-30-imovib-comite-liga-desliga.md, item 1.
--
-- Pedido do usuário (30/11/2026): "implemente um botão para habilitar e desabilitar comite.
-- De acordo com o tamanho do impreendimento ou necessidade. Acionamos ou o comite".
--
-- comite_ativo = a aba Comitê mostra os gates e o dossiê. Padrão TRUE: o estudo que já existe
-- continua como estava. Desligar não apaga nada: as decisões ficam em imovib_committee_decisions e
-- voltam a aparecer ao religar.
--
-- A coluna NÃO viaja nas versões congeladas: imovibService.montarCopiaDoEstudo a tira da cópia,
-- então restaurar ou editar uma versão nunca liga/desliga o comitê, e o investidor não a recebe.
--
-- REGRA #7
--   P1: nenhuma policy criada ou alterada (vale a de UPDATE de imovib_studies).
--   P2: nenhuma função criada ou alterada.
--   P3: não se aplica.
--
-- Aplicar com: npx supabase db query --linked -f <este arquivo>
-- NUNCA supabase db push.
-- Reverter: ALTER TABLE public.imovib_studies DROP COLUMN comite_ativo;

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.imovib_studies
    ADD COLUMN IF NOT EXISTS comite_ativo boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.imovib_studies.comite_ativo IS
    'Aba Comitê ligada (gates e dossiê). Desligar não apaga decisões. Fica fora das versões congeladas.';

COMMIT;
