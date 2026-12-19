-- MODELOS DE PROCESSO NUM CADASTRO SÓ, passo 2 de 2 (19/12/2026). Plano: docs/planos/2026-12-19-modelos-de-processo-catalogo.md
--
-- Cada modelo existia copiado em 4 organizações (48 linhas, 12 modelos, conteúdo igual). Fica um de cada; os processos
-- já abertos, as etapas deles e o uso de cada organização passam a apontar para o que fica. Os 2 modelos de teste
-- arquivados continuam (há processo ligado a eles).
--
-- ⚠️ Aplicar só com o site novo no ar E as Edge Functions que usam services/processMotor.ts republicadas
-- (process-overdue-sweep, reconciliation-engine, pedido-recebimento, asaas-webhook, asaas-payment, asaas-status-sync):
-- as versões antigas filtram por organization_id, e o evento delas deixaria de abrir processo, em silêncio.
--
-- Segurança (REGRA #7): quem está logado lê; só public.is_superadmin() cria, edita e apaga. Nada para anon. Nenhuma função
-- nova. A cópia de segurança fica em backup_interno, fora da API e sem acesso para anon/authenticated.
--
-- Desfazer: recriar as colunas e as policies org_access_*, e voltar as linhas de backup_interno.*_20271219.

BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.process_templates, public.process_template_steps, public.process_instances, public.process_instance_steps,
  public.process_template_org_settings, public.process_template_step_org_settings IN ACCESS EXCLUSIVE MODE;

-- Aborta se as cópias deixaram de ser iguais, ou se há cópia sem a linha de uso (modelo criado pelo site antigo).
DO $$
DECLARE problema text;
BEGIN
  SELECT string_agg(name, ', ') INTO problema FROM (
    SELECT t.name
      FROM (SELECT x.*, (SELECT string_agg(concat_ws('|', s.order_index, s.name, s.description, s.step_type, s.is_required, s.requires_document,
                                  s.can_skip, s.sla_hours, s.condition), ';' ORDER BY s.order_index)
                           FROM public.process_template_steps s WHERE s.process_template_id = x.id) AS passos
              FROM public.process_templates x WHERE x.status <> 'ARQUIVADO') t
     GROUP BY t.name
    HAVING count(DISTINCT concat_ws('~', t.description, t.category, t.status, t.version, t.criticality, t.default_sla_hours,
                                    t.trigger_type, t.trigger_event_key, t.passos)) > 1
  ) d;
  IF problema IS NOT NULL THEN RAISE EXCEPTION 'Modelos com o mesmo nome e conteúdo diferente: %', problema; END IF;

  SELECT string_agg(t.name, ', ') INTO problema FROM public.process_templates t
   WHERE t.organization_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.process_template_org_settings u
     WHERE u.process_template_id = t.id AND u.organization_id = t.organization_id);
  IF problema IS NOT NULL THEN RAISE EXCEPTION 'Modelos sem o uso da organização: %', problema; END IF;

  IF EXISTS (SELECT 1 FROM public.process_templates WHERE department_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Há modelo com departamento: rever antes de tirar a coluna';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS backup_interno;
REVOKE ALL ON SCHEMA backup_interno FROM PUBLIC, anon, authenticated;
CREATE TABLE backup_interno.process_templates_20271219 AS TABLE public.process_templates;
CREATE TABLE backup_interno.process_template_steps_20271219 AS TABLE public.process_template_steps;
CREATE TABLE backup_interno.process_template_org_settings_20271219 AS TABLE public.process_template_org_settings;
CREATE TABLE backup_interno.process_template_step_org_settings_20271219 AS TABLE public.process_template_step_org_settings;
CREATE TABLE backup_interno.process_instances_modelo_20271219 AS
  SELECT id, process_template_id FROM public.process_instances;
CREATE TABLE backup_interno.process_instance_steps_modelo_20271219 AS
  SELECT id, template_step_id FROM public.process_instance_steps WHERE template_step_id IS NOT NULL;
REVOKE ALL ON ALL TABLES IN SCHEMA backup_interno FROM PUBLIC, anon, authenticated;

-- Fica a cópia com mais processos abertos (menos linhas a repontar); empate, a mais antiga.
CREATE TEMP TABLE de_para ON COMMIT DROP AS
SELECT id AS sai,
       first_value(id) OVER (PARTITION BY name ORDER BY processos DESC, created_at, id) AS fica
  FROM (SELECT t.id, t.name, t.created_at,
               (SELECT count(*) FROM public.process_instances i WHERE i.process_template_id = t.id) AS processos
          FROM public.process_templates t WHERE t.status <> 'ARQUIVADO') m;
DELETE FROM de_para WHERE sai = fica;

CREATE TEMP TABLE de_para_etapa ON COMMIT DROP AS
SELECT a.id AS sai, b.id AS fica
  FROM de_para d
  JOIN public.process_template_steps a ON a.process_template_id = d.sai
  JOIN public.process_template_steps b ON b.process_template_id = d.fica AND b.order_index = a.order_index;

UPDATE public.process_instances i SET process_template_id = d.fica FROM de_para d WHERE i.process_template_id = d.sai;
UPDATE public.process_instance_steps i SET template_step_id = d.fica FROM de_para_etapa d WHERE i.template_step_id = d.sai;
UPDATE public.process_template_org_settings u SET process_template_id = d.fica FROM de_para d WHERE u.process_template_id = d.sai;
UPDATE public.process_template_step_org_settings u SET template_step_id = d.fica FROM de_para_etapa d WHERE u.template_step_id = d.sai;
DELETE FROM public.process_templates t USING de_para d WHERE t.id = d.sai;

DROP POLICY org_access_process_template_steps ON public.process_template_steps;
DROP POLICY org_access_process_templates ON public.process_templates;

ALTER TABLE public.process_templates
  DROP COLUMN organization_id, DROP COLUMN department_id, DROP COLUMN owner_user_id, DROP COLUMN trigger_min_amount;
ALTER TABLE public.process_template_steps
  DROP COLUMN default_responsible_type, DROP COLUMN default_responsible_id,
  DROP COLUMN escalation_user_id, DROP COLUMN escalation_after_hours;
CREATE UNIQUE INDEX process_templates_nome_unico ON public.process_templates (lower(name)) WHERE status <> 'ARQUIVADO';

REVOKE ALL ON public.process_templates, public.process_template_steps FROM PUBLIC, anon;

CREATE POLICY process_templates_catalogo_read ON public.process_templates FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY process_templates_catalogo_insert ON public.process_templates FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY process_templates_catalogo_update ON public.process_templates FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY process_templates_catalogo_delete ON public.process_templates FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));
CREATE POLICY process_template_steps_catalogo_read ON public.process_template_steps FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY process_template_steps_catalogo_insert ON public.process_template_steps FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY process_template_steps_catalogo_update ON public.process_template_steps FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY process_template_steps_catalogo_delete ON public.process_template_steps FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

COMMENT ON TABLE public.process_templates IS
  'Modelos de processo: um cadastro só, para todas as organizações. Só o acesso total altera. O que é de cada organização fica em process_template_org_settings e process_template_step_org_settings.';

NOTIFY pgrst, 'reload schema';
COMMIT;
