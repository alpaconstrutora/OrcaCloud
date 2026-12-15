-- ============================================================================
-- Planta Inteligente — O PAREADOR DE CAMADAS E BLOCOS LEMBRA POR ORGANIZAÇÃO
-- (15/12/2026, plano docs/planos/2026-12-15-pareador-de-camadas-plano.md)
--
-- Pedido: na importação do DXF, "de um lado listar todas as camadas da planta importada, do outro lado, todos os
-- componentes com campo de busca. Assim nada falha, e se usuário não fizer isso continuaria pela lógica atual";
-- depois: "lembrar." e "opcao A" (tabela própria).
--
--   - Uma linha por (organização DONA DO ESTUDO, CAMADA|BLOCO, nome comparável — `nomeParaComparar`, sem caixa,
--     acento e pontuação): o que aquela camada/bloco vira (papel) e, quando houver, o modelo.
--   - `modelo_id` SEM FK: vem de duas tabelas (modelos de parede e tipos de esquadria/móvel). Modelo apagado não
--     quebra nada — a gaveta cai para "sem modelo" e avisa.
--   - Só se grava o que a pessoa mexeu; "Automático" apaga a linha.
--
-- REGRA #7: policies de uma perna (organização da linha, pela forma de conjunto minhas_orgs_membro); nenhuma função.
--
-- ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`.
--    NUNCA `supabase db push` (histórico de migrations furado — ver CLAUDE.md).
-- ============================================================================

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.blueprint_pareamentos_dxf (
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    tipo            TEXT NOT NULL CHECK (tipo IN ('CAMADA', 'BLOCO')),
    -- `nomeParaComparar(nome)` (utils/dxfModeloDaCamada.ts).
    nome            TEXT NOT NULL CHECK (nome <> ''),
    -- O nome como estava no arquivo da última vez que foi pareado (só para mostrar).
    nome_original   TEXT NOT NULL,
    papel           TEXT NOT NULL CHECK (papel IN ('PAREDE', 'ABRIR', 'CORRER', 'JANELA', 'GUARDA_CORPO', 'MURO', 'TERRENO', 'COMPONENTE', 'FUNDO')),
    modelo_id       UUID,
    -- Sem FK para auth.users (deadlock em auth.users — ver aplicar_20270905000003).
    updated_by      UUID,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT blueprint_pareamentos_dxf_pkey PRIMARY KEY (organization_id, tipo, nome)
);

COMMENT ON TABLE public.blueprint_pareamentos_dxf IS
  'Pareador de camadas e blocos da importação DXF: o que cada camada/bloco vira (papel + modelo), lembrado por organização dona do estudo.';

ALTER TABLE public.blueprint_pareamentos_dxf ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blueprint_pareamentos_dxf_read" ON public.blueprint_pareamentos_dxf;
CREATE POLICY "blueprint_pareamentos_dxf_read" ON public.blueprint_pareamentos_dxf
    FOR SELECT TO authenticated
    USING (COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false));

DROP POLICY IF EXISTS "blueprint_pareamentos_dxf_insert" ON public.blueprint_pareamentos_dxf;
CREATE POLICY "blueprint_pareamentos_dxf_insert" ON public.blueprint_pareamentos_dxf
    FOR INSERT TO authenticated
    WITH CHECK (COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false));

DROP POLICY IF EXISTS "blueprint_pareamentos_dxf_update" ON public.blueprint_pareamentos_dxf;
CREATE POLICY "blueprint_pareamentos_dxf_update" ON public.blueprint_pareamentos_dxf
    FOR UPDATE TO authenticated
    USING (COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false))
    WITH CHECK (COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false));

DROP POLICY IF EXISTS "blueprint_pareamentos_dxf_delete" ON public.blueprint_pareamentos_dxf;
CREATE POLICY "blueprint_pareamentos_dxf_delete" ON public.blueprint_pareamentos_dxf
    FOR DELETE TO authenticated
    USING (COALESCE((organization_id) IN (SELECT public.minhas_orgs_membro()), false));

REVOKE ALL ON public.blueprint_pareamentos_dxf FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.blueprint_pareamentos_dxf TO authenticated;
