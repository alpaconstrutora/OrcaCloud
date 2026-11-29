-- aplicar_20271129981000_reguas_cobranca.sql
-- Réguas de cobrança livres — entrega 2, PARTE A (expand). Plano: docs/planos/2026-11-29-reguas-cobranca.md
-- Prova: scripts/teste-reguas-cobranca.sql
--
-- A régua de clientes ("Dunning": dunning_rules / dunning_events / Edge dunning-notifier) vira o caso
-- `titulo_receber` de um modelo de RÉGUAS por organização, cada uma com quantas ETAPAS o usuário
-- quiser (dias antes/depois do vencimento, hora, canais e-mail/WhatsApp, textos, repetição).
-- Alvos: titulo_receber (cliente), tarefa_equipe (responsável) e conta_pagar (quem a régua escolhe).
--
-- Compatível com o que está no ar: colunas novas com default; etapa gravada sem régua (front antigo)
-- cai na régua de clientes da org (gatilho). A UNIQUE antiga (transaction_id, rule_id), que a
-- function antiga usa no upsert, FICA — sai na PARTE B (…981100), depois da function nova no ar.
--
-- Permissão de escrita = _cobranca_pode_editar: superadmin, ou "Cobrança automática · editar"
-- gravada, ou owner/admin sem `false` gravado — a mesma conta de getDefaultPermissions +
-- effectivePerms (components/OrganizationUsers.tsx). Antes, qualquer membro editava a régua.
-- Aplicar: npx supabase db query --linked -f <este arquivo>   (nunca `db push`)

-- ── permissão ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._cobranca_pode_editar(p_org uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
    SELECT p_org IS NOT NULL AND (
        public.is_superadmin()
        OR EXISTS (
            SELECT 1 FROM public.organization_members m
             WHERE m.organization_id = p_org
               AND (m.user_id = (SELECT auth.uid())
                    OR (m.user_id IS NULL AND lower(m.email) = lower(auth.jwt() ->> 'email')))
               AND CASE lower(COALESCE(m.permissions ->> 'canEditDunning', ''))
                       WHEN 'true'  THEN true
                       WHEN 'false' THEN false
                       ELSE m.role IN ('owner', 'admin')
                   END))
$function$;
REVOKE ALL ON FUNCTION public._cobranca_pode_editar(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._cobranca_pode_editar(uuid) TO authenticated;

-- ── réguas ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dunning_reguas (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    nome            text NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 120),
    alvo            text NOT NULL CHECK (alvo IN ('titulo_receber', 'tarefa_equipe', 'conta_pagar')),
    ativa           boolean NOT NULL DEFAULT false,
    -- conta_pagar: usuários da org que recebem o aviso (o executor só manda a quem ainda é membro)
    destinatarios   uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(destinatarios) <= 50),
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dunning_reguas_org ON public.dunning_reguas (organization_id);
-- A régua de clientes é UMA por org: é a que Financeiro › Cobrança automática edita.
CREATE UNIQUE INDEX IF NOT EXISTS uq_dunning_reguas_clientes ON public.dunning_reguas (organization_id)
    WHERE alvo = 'titulo_receber';

CREATE OR REPLACE FUNCTION public.fn_dunning_reguas_tocar()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    NEW.atualizado_em := now();
    RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.fn_dunning_reguas_tocar() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_dunning_reguas_tocar ON public.dunning_reguas;
CREATE TRIGGER trg_dunning_reguas_tocar BEFORE UPDATE ON public.dunning_reguas
    FOR EACH ROW EXECUTE FUNCTION public.fn_dunning_reguas_tocar();

-- Backfill: uma régua de clientes por org que já tem etapas (ativa, como as etapas de hoje).
INSERT INTO public.dunning_reguas (organization_id, nome, alvo, ativa)
SELECT DISTINCT r.organization_id, 'Cobrança de clientes', 'titulo_receber', true
  FROM public.dunning_rules r
 WHERE NOT EXISTS (SELECT 1 FROM public.dunning_reguas g
                    WHERE g.organization_id = r.organization_id AND g.alvo = 'titulo_receber');

-- ── etapas (dunning_rules) ──────────────────────────────────────────────────
ALTER TABLE public.dunning_rules
    ADD COLUMN IF NOT EXISTS regua_id            uuid REFERENCES public.dunning_reguas(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS canais              text[] NOT NULL DEFAULT ARRAY['email']::text[],
    ADD COLUMN IF NOT EXISTS whatsapp_template   text,
    ADD COLUMN IF NOT EXISTS repetir_a_cada_dias integer,
    ADD COLUMN IF NOT EXISTS repetir_vezes       integer;
ALTER TABLE public.dunning_rules DROP CONSTRAINT IF EXISTS dunning_rules_channel_check;
ALTER TABLE public.dunning_rules DROP CONSTRAINT IF EXISTS dunning_rules_canais_check;
ALTER TABLE public.dunning_rules ADD CONSTRAINT dunning_rules_canais_check
    CHECK (cardinality(canais) BETWEEN 1 AND 2 AND canais <@ ARRAY['email', 'whatsapp']::text[]);
ALTER TABLE public.dunning_rules DROP CONSTRAINT IF EXISTS dunning_rules_repeticao_check;
ALTER TABLE public.dunning_rules ADD CONSTRAINT dunning_rules_repeticao_check
    CHECK ((repetir_a_cada_dias IS NULL OR repetir_a_cada_dias BETWEEN 1 AND 365)
       AND (repetir_vezes IS NULL OR (repetir_a_cada_dias IS NOT NULL AND repetir_vezes BETWEEN 1 AND 100)));
ALTER TABLE public.dunning_rules DROP CONSTRAINT IF EXISTS dunning_rules_offset_check;
ALTER TABLE public.dunning_rules ADD CONSTRAINT dunning_rules_offset_check CHECK (days_offset BETWEEN -365 AND 365);
CREATE INDEX IF NOT EXISTS idx_dunning_rules_regua ON public.dunning_rules (regua_id);

UPDATE public.dunning_rules r
   SET regua_id = g.id
  FROM public.dunning_reguas g
 WHERE r.regua_id IS NULL AND g.organization_id = r.organization_id AND g.alvo = 'titulo_receber';

-- Etapa sem régua (Financeiro › Cobrança automática ainda no front antigo) → régua de clientes da
-- org, criada se faltar. Régua de outra organização é recusada.
CREATE OR REPLACE FUNCTION public.fn_dunning_rules_regua()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_org uuid;
BEGIN
    IF NEW.regua_id IS NULL THEN
        SELECT id INTO NEW.regua_id FROM public.dunning_reguas
         WHERE organization_id = NEW.organization_id AND alvo = 'titulo_receber';
        IF NEW.regua_id IS NULL THEN
            INSERT INTO public.dunning_reguas (organization_id, nome, alvo, ativa)
            VALUES (NEW.organization_id, 'Cobrança de clientes', 'titulo_receber', true)
            ON CONFLICT (organization_id) WHERE alvo = 'titulo_receber' DO NOTHING
            RETURNING id INTO NEW.regua_id;
            IF NEW.regua_id IS NULL THEN
                SELECT id INTO NEW.regua_id FROM public.dunning_reguas
                 WHERE organization_id = NEW.organization_id AND alvo = 'titulo_receber';
            END IF;
        END IF;
    ELSE
        SELECT organization_id INTO v_org FROM public.dunning_reguas WHERE id = NEW.regua_id;
        IF v_org IS DISTINCT FROM NEW.organization_id THEN
            RAISE EXCEPTION 'a etapa e a régua precisam ser da mesma organização' USING ERRCODE = '22023';
        END IF;
    END IF;
    RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.fn_dunning_rules_regua() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_dunning_rules_regua ON public.dunning_rules;
CREATE TRIGGER trg_dunning_rules_regua BEFORE INSERT OR UPDATE OF regua_id, organization_id ON public.dunning_rules
    FOR EACH ROW EXECUTE FUNCTION public.fn_dunning_rules_regua();

-- ── eventos (dunning_events) ────────────────────────────────────────────────
ALTER TABLE public.dunning_events
    ADD COLUMN IF NOT EXISTS entidade_tipo  text,
    ADD COLUMN IF NOT EXISTS entidade_id    uuid,
    ADD COLUMN IF NOT EXISTS ocorrencia     integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS destinatario   text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS wa_mensagem_id uuid;
ALTER TABLE public.dunning_events ALTER COLUMN transaction_id DROP NOT NULL;
ALTER TABLE public.dunning_events DROP CONSTRAINT IF EXISTS dunning_events_status_check;
ALTER TABLE public.dunning_events ADD CONSTRAINT dunning_events_status_check
    CHECK (status IN ('sent', 'failed', 'skipped', 'sem_contato', 'na_fila'));
ALTER TABLE public.dunning_events DROP CONSTRAINT IF EXISTS dunning_events_entidade_check;
ALTER TABLE public.dunning_events ADD CONSTRAINT dunning_events_entidade_check
    CHECK (entidade_tipo IS NULL OR entidade_tipo IN ('titulo_receber', 'tarefa_equipe', 'conta_pagar'));

UPDATE public.dunning_events
   SET entidade_tipo = 'titulo_receber', entidade_id = transaction_id, destinatario = COALESCE(recipient_email, '')
 WHERE entidade_tipo IS NULL AND transaction_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_dunning_events_envio
    ON public.dunning_events (rule_id, entidade_tipo, entidade_id, ocorrencia, channel, destinatario);
CREATE INDEX IF NOT EXISTS idx_dunning_events_entidade ON public.dunning_events (entidade_tipo, entidade_id);

-- ── RLS: lê quem é da org; grava só quem pode editar a cobrança ─────────────
ALTER TABLE public.dunning_reguas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dunning_reguas_select ON public.dunning_reguas;
CREATE POLICY dunning_reguas_select ON public.dunning_reguas FOR SELECT TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()));
DROP POLICY IF EXISTS dunning_reguas_insert ON public.dunning_reguas;
CREATE POLICY dunning_reguas_insert ON public.dunning_reguas FOR INSERT TO authenticated
    WITH CHECK (public._cobranca_pode_editar(organization_id));
DROP POLICY IF EXISTS dunning_reguas_update ON public.dunning_reguas;
CREATE POLICY dunning_reguas_update ON public.dunning_reguas FOR UPDATE TO authenticated
    USING (public._cobranca_pode_editar(organization_id)) WITH CHECK (public._cobranca_pode_editar(organization_id));
DROP POLICY IF EXISTS dunning_reguas_delete ON public.dunning_reguas;
CREATE POLICY dunning_reguas_delete ON public.dunning_reguas FOR DELETE TO authenticated
    USING (public._cobranca_pode_editar(organization_id));

DROP POLICY IF EXISTS dunning_rules_all ON public.dunning_rules;
DROP POLICY IF EXISTS dunning_rules_select ON public.dunning_rules;
CREATE POLICY dunning_rules_select ON public.dunning_rules FOR SELECT TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()));
DROP POLICY IF EXISTS dunning_rules_insert ON public.dunning_rules;
CREATE POLICY dunning_rules_insert ON public.dunning_rules FOR INSERT TO authenticated
    WITH CHECK (public._cobranca_pode_editar(organization_id));
DROP POLICY IF EXISTS dunning_rules_update ON public.dunning_rules;
CREATE POLICY dunning_rules_update ON public.dunning_rules FOR UPDATE TO authenticated
    USING (public._cobranca_pode_editar(organization_id)) WITH CHECK (public._cobranca_pode_editar(organization_id));
DROP POLICY IF EXISTS dunning_rules_delete ON public.dunning_rules;
CREATE POLICY dunning_rules_delete ON public.dunning_rules FOR DELETE TO authenticated
    USING (public._cobranca_pode_editar(organization_id));

DROP POLICY IF EXISTS dunning_events_select ON public.dunning_events;
CREATE POLICY dunning_events_select ON public.dunning_events FOR SELECT TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()));
DROP POLICY IF EXISTS dunning_events_delete ON public.dunning_events;
CREATE POLICY dunning_events_delete ON public.dunning_events FOR DELETE TO authenticated
    USING (public._cobranca_pode_editar(organization_id));

-- ── privilégios ─────────────────────────────────────────────────────────────
REVOKE ALL ON public.dunning_reguas, public.dunning_rules, public.dunning_events FROM PUBLIC, anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.dunning_reguas, public.dunning_rules, public.dunning_events FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dunning_reguas, public.dunning_rules TO authenticated;
GRANT SELECT, DELETE ON public.dunning_events TO authenticated;
REVOKE INSERT, UPDATE ON public.dunning_events FROM authenticated;
