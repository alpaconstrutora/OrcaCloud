-- ============================================================================
-- Planta Inteligente — O LEVANTAMENTO POR NÍVEL CONGELADO NA VERSÃO
-- (14/12/2026, F1.2 do plano docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md)
--
-- Pedido: levar a Planta ao orçamento por Global, Torre, Pavimento, Unidade e Ambiente, numa tela "com os itens
-- importados e salvos para que o usuário possa consultar a qualquer momento". O levantamento (uma linha por medida ×
-- elemento, com torre, pavimento, unidade e ambiente — `utils/blueprintLevantamento.ts`) é gravado quando a versão é
-- publicada: a torre de cada peça depende das ligações com o Empreendimento, que mudam depois; a versão guarda as de
-- quando foi publicada.
--
--   - Imutável (UPDATE bloqueado pelo gatilho; sem grant de DELETE: some só em cascata com a versão). Molde:
--     blueprint_snapshot_nbr12721 (aplicar_20271014100000).
--   - Uma linha por (versão publicada, versão da REGRA do levantamento): regra nova grava outra linha ao lado, e a
--     tela lê a da regra vigente. Versão antiga sem linha é calculada e gravada na 1ª abertura.
--
-- ⚠️ Não confundir com blueprint_study_levantamento (aplicar_20270926000030): é o levantamento TOPOGRÁFICO do estudo.
--
-- REGRA #7: policies de uma perna (organização da versão, pela forma de conjunto minhas_orgs_membro); nenhuma função.
--
-- ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`.
--    NUNCA `supabase db push` (histórico de migrations furado — ver CLAUDE.md).
-- ============================================================================

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.blueprint_snapshot_quantitativo (
    snapshot_id     UUID NOT NULL,
    organization_id UUID NOT NULL,
    -- `VERSAO_DO_LEVANTAMENTO` (utils/blueprintLevantamento.ts): a regra que calculou.
    versao          TEXT NOT NULL CHECK (versao <> ''),
    -- `LevantamentoGravado` (compactarLevantamento): pavimentos (com a torre e os andares do Comercial), torres,
    -- unidades, medidas e as linhas em tuplas com índices nesses dicionários.
    levantamento    JSONB NOT NULL CHECK (jsonb_typeof(levantamento) = 'object'),
    -- Sem FK para auth.users (deadlock em auth.users — ver aplicar_20270905000003).
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT blueprint_snapshot_quantitativo_pkey PRIMARY KEY (snapshot_id, versao),
    CONSTRAINT blueprint_snapshot_quantitativo_snapshot_fk
      FOREIGN KEY (snapshot_id, organization_id)
      REFERENCES public.blueprint_snapshots(id, organization_id) ON DELETE CASCADE
);

COMMENT ON TABLE public.blueprint_snapshot_quantitativo IS
  'Levantamento da planta por nível (Global, Torre, Pavimento, Unidade, Ambiente) congelado na versão publicada, por versão da regra. Imutável; some com a versão.';

DROP TRIGGER IF EXISTS trg_blueprint_snapshot_quantitativo_immutable ON public.blueprint_snapshot_quantitativo;
CREATE TRIGGER trg_blueprint_snapshot_quantitativo_immutable
    BEFORE UPDATE ON public.blueprint_snapshot_quantitativo
    FOR EACH ROW EXECUTE FUNCTION public.fn_blueprint_block_mutation();

ALTER TABLE public.blueprint_snapshot_quantitativo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blueprint_snapshot_quantitativo_read" ON public.blueprint_snapshot_quantitativo;
CREATE POLICY "blueprint_snapshot_quantitativo_read" ON public.blueprint_snapshot_quantitativo
    FOR SELECT TO authenticated
    USING (COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false));

DROP POLICY IF EXISTS "blueprint_snapshot_quantitativo_insert" ON public.blueprint_snapshot_quantitativo;
CREATE POLICY "blueprint_snapshot_quantitativo_insert" ON public.blueprint_snapshot_quantitativo
    FOR INSERT TO authenticated
    WITH CHECK (COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false));

REVOKE ALL ON public.blueprint_snapshot_quantitativo FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.blueprint_snapshot_quantitativo TO authenticated;
