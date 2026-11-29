-- ==========================================================================
-- Prévia de "Mover contrato de organização": conta o que tem aprovação e recomeça no destino
-- Date: 2026-11-28
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md ("Status final e pendências", item 1)
-- Prova: scripts/teste-previa-mover-contrato-aprovacoes.sql
-- Base:  previa_mover_contrato_organizacao viva de 28/11 (md5 05821a00…, conferido no passo 0).
-- ==========================================================================
-- Pedido do usuário (28/11): fazer as pendências do plano — esta é a 1: a prévia mostrava quantos
-- títulos vão junto, mas não avisava que os aprovados voltam para aprovação no destino (o banco
-- faz; a tela não contava antes).
--
-- O QUE MUDA: a prévia devolve também
--   • titulos_reabrem   — títulos do contrato com aprovação (APROVADO ou passos) em aberto (não
--                         conciliados nem cancelados): voltam para aprovação no destino;
--   • contrato_reabre   — o contrato tem aprovação (APROVADO ou passos): volta para aprovação;
--   • etapas_recomecam  — etapas dos processos do contrato com aprovação em curso (passos, não
--                         APROVADAS): perdem os passos e recomeçam no destino. Etapa já APROVADA fica.
--   As regras são as dos gatilhos da alçada; mover_contrato_organizacao não muda.
--   E corrige um bug que já estava no ar: `v_impede || 'texto literal'` o Postgres lê o literal
--   como array (22P02 "malformed array literal") — a prévia quebrava justo quando havia
--   impedimento (org igual à atual, ou quem pede não é proprietário/administrador), e a mover, que
--   chama a prévia, barrava com o erro técnico no lugar da frase. Agora array_append.
--   O front (MoverContratoOrganizacaoModal) mostra o aviso quando algum é > 0; sem estes campos
--   (antes desta migration) o aviso não aparece — o front pode ir antes.
--
-- REGRA #7: P1 sem policy; P2 SECURITY DEFINER recriada com o mesmo corpo de acesso (is_org_member
--   do contrato), REVOKE de PUBLIC e anon repetido; P3 sem Edge Function.
--
-- ROLLBACK: a definição viva de antes (md5 05821a00…) — sem os três campos novos.
-- ==========================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $do$
DECLARE
    v_md5 text;
BEGIN
    SELECT md5(pg_get_functiondef('public.previa_mover_contrato_organizacao(uuid,uuid)'::regprocedure)) INTO v_md5;
    IF v_md5 NOT IN ('05821a00ceb02520c0abccb00f3c3068', 'aaa35f81df5b489c278baa309e9042ef') THEN
        RAISE EXCEPTION 'previa_mover_contrato_organizacao diferente da conhecida (md5 %) — incorporar a mudança antes de aplicar.', v_md5;
    END IF;
END
$do$;

CREATE OR REPLACE FUNCTION public.previa_mover_contrato_organizacao(p_contract_id uuid, p_org_destino uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_c          public.contracts;
    v_impede     text[] := ARRAY[]::text[];
    v_comp       text;
BEGIN
    SELECT * INTO v_c FROM public.contracts WHERE id = p_contract_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Contrato não encontrado.' USING ERRCODE = 'P0002';
    END IF;
    IF NOT public.is_org_member(v_c.organization_id) THEN
        RAISE EXCEPTION 'Sem acesso a este contrato.' USING ERRCODE = '42501';
    END IF;

    IF p_org_destino IS NULL OR p_org_destino = v_c.organization_id THEN
        v_impede := array_append(v_impede, 'Escolha uma organização diferente da atual.');
    ELSE
        IF NOT public.is_org_manager(v_c.organization_id) THEN
            v_impede := array_append(v_impede, 'Só o proprietário ou um administrador da organização atual move o contrato.');
        END IF;
        IF NOT public.is_org_manager(p_org_destino) THEN
            v_impede := array_append(v_impede, 'Você precisa ser proprietário ou administrador da organização de destino.');
        END IF;
        IF EXISTS (
            SELECT 1 FROM public.contracts o
             WHERE o.organization_id = p_org_destino
               AND o.number = v_c.number
               AND o.id <> v_c.id
               AND COALESCE(o.direction, 'INCOMING') = COALESCE(v_c.direction, 'INCOMING')
        ) THEN
            v_impede := array_append(v_impede, format('A organização de destino já tem um contrato com o número %s.', v_c.number));
        END IF;
    END IF;

    -- D8: competência fechada em Contas a Pagar, na origem ou no destino.
    SELECT string_agg(DISTINCT to_char(cc.competencia, 'MM/YYYY'), ', ' ORDER BY to_char(cc.competencia, 'MM/YYYY'))
      INTO v_comp
      FROM public.internal_transactions t
      JOIN public.cost_center_closings cc
        ON cc.competencia = date_trunc('month', COALESCE(t.due_date, t.transaction_date))::date
       AND cc.status = 'FECHADO'
       AND cc.organization_id IN (t.organization_id, p_org_destino)
     WHERE t.contract_id = p_contract_id;
    IF v_comp IS NOT NULL THEN
        v_impede := array_append(v_impede, format('Competência fechada em Contas a Pagar: %s. Reabra o fechamento antes de mover.', v_comp));
    END IF;

    RETURN jsonb_build_object(
        'numero',               v_c.number,
        'organizacao_atual',    v_c.organization_id,
        'titulos',              (SELECT count(*) FROM public.internal_transactions WHERE contract_id = p_contract_id),
        'titulos_conciliados',  (SELECT count(*) FROM public.internal_transactions WHERE contract_id = p_contract_id AND bank_reconciled_at IS NOT NULL),
        'titulos_pagos',        (SELECT count(*) FROM public.internal_transactions WHERE contract_id = p_contract_id AND (payment_date IS NOT NULL OR bank_reconciled_at IS NOT NULL)),
        'recibos_ficam',        (SELECT count(*) FROM public.financial_receipts r
                                   JOIN public.internal_transactions t ON t.id = r.transaction_id
                                  WHERE t.contract_id = p_contract_id AND r.cancelled_at IS NULL),
        'processos',            (SELECT count(*) FROM public.process_instances p
                                  WHERE p.contract_id = p_contract_id
                                     OR p.internal_transaction_id IN (SELECT id FROM public.internal_transactions WHERE contract_id = p_contract_id)),
        'documentos',           (SELECT count(*) FROM public.contract_document_versions WHERE contract_id = p_contract_id)
                              + (SELECT count(*) FROM public.doc_gen_documentos WHERE contract_id = p_contract_id)
                              + (SELECT count(*) FROM public.opura_documents WHERE contract_id = p_contract_id),
        -- 28/11/2026: o que tem aprovação e recomeça no destino (a aprovação vale na organização em
        -- que foi dada — gatilhos da alçada, aplicar_20271128920000/980000/995000). A mover não muda:
        -- só a prévia passa a contar.
        'titulos_reabrem',      (SELECT count(*) FROM public.internal_transactions t
                                  WHERE t.contract_id = p_contract_id
                                    AND (t.approval_status = 'APROVADO'
                                         OR (jsonb_typeof(t.approval_chain) = 'array' AND jsonb_array_length(t.approval_chain) > 0))
                                    AND t.status IS DISTINCT FROM 'CONCILIATED'
                                    AND t.status IS DISTINCT FROM 'CANCELLED'
                                    AND COALESCE(t.business_status, '') <> 'CANCELADO'),
        'contrato_reabre',      (v_c.approval_status = 'APROVADO'
                                 OR (jsonb_typeof(v_c.approval_chain) = 'array' AND jsonb_array_length(v_c.approval_chain) > 0)),
        'etapas_recomecam',     (SELECT count(*) FROM public.process_instance_steps s
                                   JOIN public.process_instances p ON p.id = s.process_instance_id
                                  WHERE (p.contract_id = p_contract_id
                                         OR p.internal_transaction_id IN (SELECT id FROM public.internal_transactions WHERE contract_id = p_contract_id))
                                    AND COALESCE(s.approval_status, 'RASCUNHO') <> 'APROVADO'
                                    AND jsonb_typeof(s.approval_chain) = 'array' AND jsonb_array_length(s.approval_chain) > 0),
        'impedimentos',         to_jsonb(v_impede)
    );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.previa_mover_contrato_organizacao(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.previa_mover_contrato_organizacao(uuid, uuid) TO authenticated, service_role;

COMMIT;
