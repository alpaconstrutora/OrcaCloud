-- MODELOS DE PROCESSO NUM CADASTRO SÓ, passo 1 de 2 (19/12/2026). Plano: docs/planos/2026-12-19-modelos-de-processo-catalogo.md
--
-- Só ACRESCENTA. O que é de cada organização sai do modelo e ganha tabela própria: se ela usa o modelo, o dono, o valor
-- mínimo, e, por etapa, o responsável e o escalado. O site e as funções antigas continuam lendo as colunas de antes.
--
-- ⚠️ Aplicar ANTES de o site novo entrar no ar (ele lê estas tabelas). O passo 2 une os modelos e tira as colunas.
--
-- Organização sem linha aqui NÃO usa o modelo: nenhum evento dela abre processo. É o caso dos condomínios.
--
-- Segurança (REGRA #7): quem é membro da organização lê e grava as linhas dela, a mesma regra de process_templates até
-- hoje. Nada para anon. As duas funções trocadas mantêm as permissões (só service_role): CREATE OR REPLACE não mexe na ACL.
--
-- Desfazer: recriar fn_process_sla_sweep (aplicar_20271010004100) e fn_titulos_vencidos_para_processo
-- (aplicar_20271017400000), e DROP TABLE das duas tabelas.

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.process_template_org_settings (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  process_template_id uuid NOT NULL REFERENCES public.process_templates(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT true,
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  trigger_min_amount numeric CHECK (trigger_min_amount IS NULL OR trigger_min_amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, process_template_id)
);
CREATE INDEX process_template_org_settings_template_idx ON public.process_template_org_settings (process_template_id);
COMMENT ON TABLE public.process_template_org_settings IS
  'Uso de um modelo de processo por uma organização: ligado ou não, dono e valor mínimo. Sem linha = a organização não usa o modelo.';

CREATE TABLE public.process_template_step_org_settings (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  template_step_id uuid NOT NULL REFERENCES public.process_template_steps(id) ON DELETE CASCADE,
  default_responsible_type text CHECK (default_responsible_type IN ('USER', 'DEPARTMENT', 'ROLE')),
  default_responsible_id uuid,
  escalation_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  escalation_after_hours numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, template_step_id)
);
CREATE INDEX process_template_step_org_settings_step_idx ON public.process_template_step_org_settings (template_step_id);
COMMENT ON TABLE public.process_template_step_org_settings IS
  'Responsável e escalado de uma etapa do modelo de processo, por organização. Sem linha = a etapa nasce sem responsável.';

INSERT INTO public.process_template_org_settings (organization_id, process_template_id, ativo, owner_user_id, trigger_min_amount)
SELECT organization_id, id, status = 'ATIVO', owner_user_id, trigger_min_amount
  FROM public.process_templates;

INSERT INTO public.process_template_step_org_settings
  (organization_id, template_step_id, default_responsible_type, default_responsible_id, escalation_user_id, escalation_after_hours)
SELECT t.organization_id, s.id, s.default_responsible_type, s.default_responsible_id, s.escalation_user_id, s.escalation_after_hours
  FROM public.process_template_steps s
  JOIN public.process_templates t ON t.id = s.process_template_id
 WHERE s.default_responsible_id IS NOT NULL OR s.escalation_user_id IS NOT NULL;

ALTER TABLE public.process_template_org_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.process_template_step_org_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.process_template_org_settings, public.process_template_step_org_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.process_template_org_settings, public.process_template_step_org_settings TO authenticated;
GRANT ALL ON public.process_template_org_settings, public.process_template_step_org_settings TO service_role;

CREATE POLICY process_template_org_settings_org ON public.process_template_org_settings FOR ALL TO authenticated
  USING (organization_id IN (SELECT public.proc_user_org_ids()))
  WITH CHECK (organization_id IN (SELECT public.proc_user_org_ids()));
CREATE POLICY process_template_step_org_settings_org ON public.process_template_step_org_settings FOR ALL TO authenticated
  USING (organization_id IN (SELECT public.proc_user_org_ids()))
  WITH CHECK (organization_id IN (SELECT public.proc_user_org_ids()));

-- As duas funções do banco passam a ler o uso da organização. Servem antes e depois do passo 2.
DO $$
DECLARE def text; nova text;
BEGIN
  def := pg_get_functiondef('public.fn_process_sla_sweep()'::regprocedure);
  nova := replace(replace(def,
    'i.status AS instance_status, t.owner_user_id',
    'i.status AS instance_status, u.owner_user_id'),
    'JOIN public.process_templates t ON t.id = i.process_template_id',
    'LEFT JOIN public.process_template_org_settings u ON u.process_template_id = i.process_template_id AND u.organization_id = i.organization_id');
  IF nova NOT LIKE '%process_template_org_settings u%' OR nova LIKE '%t.owner_user_id%' THEN
    RAISE EXCEPTION 'fn_process_sla_sweep mudou: rever a troca do dono do modelo';
  END IF;
  EXECUTE nova;
END $$;

CREATE OR REPLACE FUNCTION public.fn_titulos_vencidos_para_processo(p_limite integer DEFAULT 150)
 RETURNS TABLE(titulo_id uuid, evento text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    SELECT c.titulo_id, c.evento
      FROM (
        SELECT DISTINCT ON (t.id)
               t.id AS titulo_id,
               CASE WHEN t.direction = 'DEBIT' THEN 'payable.overdue' ELSE 'receivable.overdue' END AS evento,
               t.due_date AS vencimento
          FROM public.internal_transactions t
          JOIN public.process_template_org_settings u
            ON u.organization_id = t.organization_id
           AND u.ativo
          JOIN public.process_templates pt
            ON pt.id = u.process_template_id
           AND pt.trigger_type = 'EVENTO'
           AND pt.status = 'ATIVO'
           AND pt.trigger_event_key = CASE WHEN t.direction = 'DEBIT' THEN 'payable.overdue' ELSE 'receivable.overdue' END
         WHERE t.status = 'PENDING'
           AND t.direction IN ('DEBIT', 'CREDIT')
           AND t.due_date < current_date
           AND coalesce(t.entry_type, 'PRINCIPAL') <> 'CONTRA'
           AND coalesce(t.business_status, '') NOT IN ('CANCELADO', 'RENEGOCIADO', 'RETIDO', 'PAGO', 'RECEBIDO')
           AND (u.trigger_min_amount IS NULL OR t.amount >= u.trigger_min_amount)
           AND NOT EXISTS (
                SELECT 1 FROM public.process_instances i
                 WHERE i.process_template_id = pt.id
                   AND i.internal_transaction_id = t.id
           )
         ORDER BY t.id
      ) c
     ORDER BY c.vencimento, c.titulo_id
     LIMIT greatest(1, least(coalesce(p_limite, 150), 500));
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_titulos_vencidos_para_processo(integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_process_sla_sweep() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
