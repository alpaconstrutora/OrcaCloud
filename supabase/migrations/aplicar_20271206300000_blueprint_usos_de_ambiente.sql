-- ============================================================================
-- Usos de ambiente da organização — o catálogo de usos da Planta Inteligente
-- Plano: ~/.claude/plans (06/12/2026) — "usos editáveis" da tela Ambientes.
--
-- Pedido do usuário: "posso usar outro nome entao preciso editar o existente e
-- posso ter outros uso como por exemplo, escritório ou home office, então
-- preciso criar novo. Enfim o padrão, criar, editar, excluir". Decisões: vale
-- NA ORGANIZAÇÃO; excluir um uso devolve os ambientes a "a classificar".
--
-- O kernel continua com os 13 usos fixos (`USOS_DO_AMBIENTE`) — é deles que as
-- disciplinas (tomadas, água, climatização, móveis, avaliação) dependem. Uma
-- linha daqui é RÓTULO e COR por cima de um deles, a `base` ("se comporta
-- como"):
--   • padrao = true  → sobrescreve o rótulo/cor/visibilidade do uso padrão
--                      `base` (uma por organização e base). Sem linha, vale o
--                      padrão do app — não há semeadura.
--   • padrao = false → um uso CRIADO ("Home office" sobre ESCRITORIO). A
--                      etiqueta do ambiente guarda o `id` em `usoDoCatalogo`.
--
-- Configuração da organização, mutável e apagável, como
-- `blueprint_element_types` (aplicar_20270918000040). Apagar uma linha não
-- mexe em desenho de outro estudo: lá a referência perdida aparece como
-- "(uso excluído — escolha o uso)" e o uso de base continua valendo.
--
-- REGRA #7:
--   Pergunta 1 — policies novas (todas TO authenticated, sem OR, POR CONJUNTO):
--     select/insert/update/delete: organization_id IN minhas_orgs_membro().
--   Pergunta 2 — nenhuma função nova.
--   Tabela nova: RLS ligada; REVOKE ALL de PUBLIC, anon e authenticated; depois só
--   SELECT/INSERT/UPDATE/DELETE (a RLS diz quais linhas).
--
-- ⚠️ SEM FK PARA auth.users (ver aplicar_20270905000004).
--
-- ⚠️ APLICAR À MÃO:
--    npx supabase db query --linked -f supabase/migrations/aplicar_20271206300000_blueprint_usos_de_ambiente.sql
--    NUNCA `supabase db push`.
-- ============================================================================

-- ═══ BLOCO 1 — tabela ═══════════════════════════════════════════════════════
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.blueprint_usos_de_ambiente (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- O uso do kernel que este segue — a lista fechada de USOS_DO_AMBIENTE.
    base            TEXT NOT NULL CHECK (base IN (
                        'SALA','COZINHA','DORMITORIO','SUITE','BANHEIRO','LAVABO','AREA_DE_SERVICO',
                        'VARANDA','CIRCULACAO','GARAGEM','ESCRITORIO','DEPOSITO','OUTRO')),
    rotulo          TEXT NOT NULL,
    cor             TEXT NOT NULL,
    -- true = sobrescreve o uso padrão `base`; false = uso criado pela organização.
    padrao          BOOLEAN NOT NULL DEFAULT FALSE,
    -- Escondido dos botões e do seletor; ambientes que já o têm continuam com o rótulo.
    oculto          BOOLEAN NOT NULL DEFAULT FALSE,
    ordem           INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT blueprint_uso_rotulo_valido CHECK (rotulo = btrim(rotulo) AND length(rotulo) BETWEEN 1 AND 40),
    CONSTRAINT blueprint_uso_cor_hex CHECK (cor ~ '^#[0-9a-fA-F]{6}$')
);

-- ═══ BLOCO 2 — unicidade, índice e comentários ═══════════════════════════════
SET lock_timeout = '5s';

-- Um rótulo por organização, sem diferenciar maiúsculas ("Home office" × "home office").
CREATE UNIQUE INDEX IF NOT EXISTS uq_blueprint_uso_rotulo
    ON public.blueprint_usos_de_ambiente(organization_id, lower(rotulo));

-- Uma sobrescrita por uso padrão.
CREATE UNIQUE INDEX IF NOT EXISTS uq_blueprint_uso_padrao
    ON public.blueprint_usos_de_ambiente(organization_id, base) WHERE padrao;

COMMENT ON TABLE public.blueprint_usos_de_ambiente IS
  'Usos de ambiente da organização (Planta Inteligente): rótulo e cor por cima de um dos 13 usos do kernel '
  '(base). padrao=true sobrescreve o uso padrão; padrao=false é um uso criado, referenciado pela etiqueta '
  '(usoDoCatalogo). Configuração mutável: apagar não mexe nos desenhos.';

-- ═══ BLOCO 3 — RLS e grants ═════════════════════════════════════════════════
SET lock_timeout = '5s';

ALTER TABLE public.blueprint_usos_de_ambiente ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS blueprint_uso_org_select ON public.blueprint_usos_de_ambiente;
CREATE POLICY blueprint_uso_org_select ON public.blueprint_usos_de_ambiente
    FOR SELECT TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()));

DROP POLICY IF EXISTS blueprint_uso_org_insert ON public.blueprint_usos_de_ambiente;
CREATE POLICY blueprint_uso_org_insert ON public.blueprint_usos_de_ambiente
    FOR INSERT TO authenticated
    WITH CHECK (organization_id IN (SELECT public.minhas_orgs_membro()));

DROP POLICY IF EXISTS blueprint_uso_org_update ON public.blueprint_usos_de_ambiente;
CREATE POLICY blueprint_uso_org_update ON public.blueprint_usos_de_ambiente
    FOR UPDATE TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()))
    WITH CHECK (organization_id IN (SELECT public.minhas_orgs_membro()));

DROP POLICY IF EXISTS blueprint_uso_org_delete ON public.blueprint_usos_de_ambiente;
CREATE POLICY blueprint_uso_org_delete ON public.blueprint_usos_de_ambiente
    FOR DELETE TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()));

REVOKE ALL ON TABLE public.blueprint_usos_de_ambiente FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.blueprint_usos_de_ambiente TO authenticated;
