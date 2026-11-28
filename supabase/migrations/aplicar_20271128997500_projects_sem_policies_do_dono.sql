-- ==========================================================================
-- Obras (projects): o acesso é pela organização — saem as 4 policies "do dono"
-- Date: 2026-11-28
-- Prova: scripts/teste-projects-sem-policies-do-dono.sql
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md ("Policies do dono em projects")
-- ==========================================================================
-- Pedido do usuário (28/11): "remover as 4 policies antigas numa frente própria" — as policies
-- "Users can select/insert/update/delete their own projects" (auth.uid() = user_id, role public).
--
-- POR QUÊ
--   Davam ao CRIADOR da obra (projects.user_id, padrão auth.uid()) acesso total a ela mesmo sem ser
--   membro da organização — inclusive gravá-la com organization_id de outra org (a revisão da
--   alçada, 28/11, usou isso para aprovar um pedido noutra org e trazer a obra de volta; a trava da
--   aprovação, aplicar_20271128995000, já fecha esse efeito). O acesso de verdade é o de
--   projects_org_access (ALL, authenticated): membro da organização da obra (organization_id, ou
--   settings.organizationId com organization_id NULL), leitura e escrita.
--
-- INVENTÁRIO (28/11)
--   • 29 obras, todas com user_id; o criador de cada uma é membro da organização dela (pela coluna
--     ou pelo settings) — ninguém perde acesso a obra existente.
--   • minhas_orgs_membro() (usada por projects_org_access) cobre membro por user_id e por e-mail.
--   • Criação de obra no app: projectService e empreendimentoService mandam settings.organizationId;
--     servicesCommercialService manda organization_id; tg_services_convert_to_project (INVOKER)
--     grava organization_id; Edge Functions usam service_role (sem RLS). Três caminhos criavam obra
--     sem organização (órfã, visível só ao criador) e só existiam pela policy de INSERT do dono —
--     corrigidos no MESMO PR, resolvendo a organização pelo useOrgWriteTarget('single') (REGRA #5):
--       • Escritórios › Funil › "Criar projeto" (officesService.createProjectFromLead);
--       • "Importar Excel" das listas (useProjectOperations.handleImportProject — a planilha não
--         traz organização);
--       • "Novo projeto" em "Todas as organizações" com "Sem vínculo" e sem empresa
--         (useProjectOperations.handleUpsertProject).
--     0 obras sem organização nenhuma em produção.
--   • Gatilhos/funções DEFINER que leem projects não dependem de RLS.
--
-- REGRA #7 (CLAUDE.md)
--   P1: nenhuma policy nova; só DROP. projects_org_access fica como está.
--   P2: sem função nova.
--   P3: sem Edge Function.
--
-- ORDEM: aplicar DEPOIS que o front do PR estiver no ar (o front antigo do Escritório cria o
-- projeto sem organização — com esta migration, recusado pela RLS).
--
-- COMO CONFERIR
--   SELECT policyname FROM pg_policies WHERE tablename = 'projects';   -- só projects_org_access
--   npx supabase db query --linked -o table -f scripts/teste-projects-sem-policies-do-dono.sql  -- TUDO OK
--
-- ROLLBACK (as definições de antes, literais):
--   CREATE POLICY "Users can select their own projects" ON public.projects FOR SELECT USING (auth.uid() = user_id);
--   CREATE POLICY "Users can insert their own projects" ON public.projects FOR INSERT WITH CHECK (auth.uid() = user_id);
--   CREATE POLICY "Users can update their own projects" ON public.projects FOR UPDATE USING (auth.uid() = user_id);
--   CREATE POLICY "Users can delete their own projects" ON public.projects FOR DELETE USING (auth.uid() = user_id);
-- ==========================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS "Users can select their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can insert their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete their own projects" ON public.projects;

COMMIT;
