-- ==========================================================================
-- Alçada no servidor, parte 2 — Etapa 2: a trava nas demais tabelas com aprovação (F14)
-- Date: 2026-11-28
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md (Etapa 2)
-- Prova: scripts/teste-alcada-guarda-tabelas.sql
-- Base:  fn_alcada_guarda viva de 28/11 (= aplicar_20271128920000, md5 587a4aa3…, conferido no
--        passo 0) e o desenho de aplicar_20271118915100 (nunca aplicada: ALTER FUNCTION … SET =
--        42501) para as tabelas que faltavam.
-- ==========================================================================
-- O QUE FECHA
--   Em contracts, purchase_orders, purchase_requests, process_instance_steps, blueprint_snapshots
--   e project_risks, qualquer membro ainda aprovava sem estar na alçada: PATCH
--   {approval_status:'APROVADO'}, INSERT já APROVADO ou com passos, dois passos numa gravação,
--   nível exigido rebaixado (a trava de 11/11, trg_zz_alcada_trava_passo, só confere o último
--   passo quando a cadeia cresce). E processo com etapa aprovada mudava de organização.
--
-- O QUE MUDA
--   1. trg_alcada_guarda (BEFORE INSERT OR UPDATE) nas 6 tabelas — a MESMA fn_alcada_guarda dos
--      títulos e ofícios: pela API, nada vira APROVADO, a cadeia só fica igual ou zerada, o nível
--      não diminui no meio da aprovação, item com aprovação dada não muda de organização (etapa
--      não troca de processo).
--   2. fn_alcada_guarda recriada da viva com um bloco novo (Etapa 2), decisões do usuário (28/11):
--      • contrato, pedido de compra e etapa de processo: "Aumento reabre" — valor maior volta para
--        aprovação (PENDENTE, cadeia zerada, níveis da faixa nova, nunca menos que os de antes);
--        baixar mantém; inclui reajuste e aditivo de contrato aprovado. Qualquer escritor. O valor
--        é o de fn_alcada_contexto (o mesmo com que a aprovação é pedida e conferida), do NEW
--        contra o do OLD: cada aumento é visto na escrita em que acontece;
--      • risco de obra: "Edição reabre" — mudar o texto do risco, a estratégia, o plano, a
--        contingência, a justificativa do aceite, os controles, o gatilho, as pontuações, o valor
--        esperado ou onde ele está (obra, empreendimento, contrato) volta para aprovação; mudar só o
--        status (monitorar, materializar, encerrar), o dono ou a próxima revisão mantém;
--      • mudar de organização com aprovação dada: pela API já é recusado (item 1); pelo servidor
--        (mover_contrato_organizacao, DEFINER) reabre na de destino — a aprovação vale na
--        organização em que foi dada (regra de 18/11);
--      • etapa de processo APROVADA: o aumento é RECUSADO em vez de reabrir. A etapa aprovada já
--        concluiu e o processo seguiu; reabri-la a poria de volta na fila, e aprová-la de novo
--        andaria o processo outra vez (processService.approveStep → advanceToNextStep).
--      • vale para o item que carrega aprovação antes e depois da escrita — APROVADO ou com
--        passos na cadeia, em QUALQUER status (revisão de 28/11: saindo para RASCUNHO ou
--        REJEITADO com a cadeia, subindo o valor e voltando a PENDENTE — pela API ou pelo reenvio,
--        que mantém os passos —, o membro aprovava sozinho o nível que faltava). RASCUNHO e
--        REJEITADO só perdem a cadeia; etapa que troca de processo também reabre.
--      A solicitação de compra fica de fora só com o status igual em PENDENTE ou APROVADO (aí
--      fn_purchase_requests_guard já recusa mudar o conteúdo enviado ou aprovado). A planta fica
--      fora (fn_blueprint_snapshot_so_aprovacao: imutável fora das colunas de aprovação).
--   3. trg_alcada_guarda_processo em process_instances (desenho de 18/11): pela API, processo com
--      etapa aprovada ou com passo não muda de organização. Mudou (servidor, ou API sem etapa em
--      curso): as etapas não aprovadas perdem os passos — recomeçam na organização nova.
--
--   4. Revisão adversarial de 28/11 (contornos reproduzidos em ensaio):
--      • fn_alcada_pode_aprovar e fn_alcada_enviar (parte 1, recriadas da viva, md5 conferido):
--        quem não é membro da organização do item (ou item sem organização) não aprova nem envia.
--        Antes, fn_alcada_faixa/fn_alcada_aprovadores escondiam tudo dele, e "sem faixa"/"nenhum
--        aprovador" viravam "qualquer um aprova" (pedido com organization_id de outra org ou NULL);
--      • pedido de obra fica na organização da obra (pela API);
--      • total de item de pedido só número JSON ou null; valor NaN/±Infinito recusado;
--      • risco: lista do que MANTÉM (status, encerramento, numeração, datas automáticas) — o resto,
--        inclusive dono e próxima revisão, reabre;
--      • etapa de processo com aprovador por tipo cadastrado (nível 1 ou 2) não se libera
--        "abaixo do piso";
--      • título (internal_transactions) também recusa valor NaN/±Infinito;
--      • trg_alcada_guarda_obra em projects (BEFORE UPDATE, sem lista de colunas — a org muda também
--        pela empresa): pela API, obra com pedido ou solicitação aprovados ou com passos não
--        muda de organização (obra levada à org B, pedido aprovado lá, obra de volta).
--      Fica: fornecedor logado (não lê projects) consegue gravar organization_id NULL num pedido em
--      rascunho — sem organização o pedido não é enviado nem aprovado, e o membro o corrige.
--      Em 28/11: 0 pedidos com total em texto, 0 fora da org da obra, 0 aprovadores por tipo, 0
--      valores NaN — nenhuma das regras muda registro existente.
--
-- INVENTÁRIO (28/11, refeito — plano, "Etapa 2 › Inventário")
--   Funções INVOKER que escrevem nestas tabelas: desfazer_reajuste (contracts.current_value — só
--   baixa; não toca aprovação), fn_blueprint_publish_snapshot (INSERT sem aprovação),
--   risk_evaluations_espelhar (pontuações — reabre risco aprovado, decisão "Edição reabre") e
--   risk_events_materializar (status — mantém). Nenhuma grava approval_*. As RPCs fn_alcada_*
--   ligam a marca só no UPDATE da aprovação e aplicam p_extra com ela desligada.
--   Front: só approvalService (RPC) grava aprovação nestas tabelas; contractService.duplicate
--   insere RASCUNHO com cadeia vazia.
--   Uso em 28/11: 51 contratos e 27 pedidos, todos RASCUNHO; 1 etapa APROVADA (2.679 RASCUNHO);
--   0 solicitações e 0 riscos; 13 plantas sem aprovação.
--
-- REGRA #7 (CLAUDE.md)
--   P1: sem policy nova.
--   P2: fn_alcada_guarda e fn_alcada_guarda_processo são de gatilho e SECURITY INVOKER de
--       propósito (current_user é quem escreve). REVOKE de PUBLIC e anon. Nenhuma RPC nova.
--   P3: sem Edge Function.
--
-- COMO CONFERIR
--   SELECT c.relname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
--    WHERE t.tgname = 'trg_alcada_guarda' ORDER BY 1;   -- 8: as 6 + doc_gen_documentos + internal_transactions
--   SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_alcada_guarda_processo';   -- 1
--   npx supabase db query --linked -o table -f scripts/teste-alcada-guarda-tabelas.sql   -- TUDO OK
--
-- ROLLBACK
--   DROP TRIGGER trg_alcada_guarda ON <cada uma das 6 tabelas>;
--   DROP TRIGGER trg_alcada_guarda_processo ON public.process_instances;
--   DROP FUNCTION public.fn_alcada_guarda_processo();
--   DROP TRIGGER trg_alcada_guarda_obra ON public.projects; DROP FUNCTION public.fn_alcada_guarda_obra(),
--   public.fn_alcada_obra_tem_aprovacao(uuid);
--   fn_alcada_guarda: a definição de aplicar_20271128920000 (md5 587a4aa3…) — sem o bloco Etapa 2.
--   fn_alcada_enviar e fn_alcada_pode_aprovar: as definições de aplicar_20271118915000 (md5 93fb7089…
--   e f9431207…).
-- ==========================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── 0. A trava viva é a conhecida ─────────────────────────────────────────────
-- Recriada abaixo a partir da definição viva de 28/11 (Etapa 1). Se alguém a trocou (outra
-- frente), para tudo: a troca teria de ser incorporada antes. Aceita também a desta migration
-- (reaplicar).
DO $do$
DECLARE
    v_md5 text;
BEGIN
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.fn_alcada_guarda()');
    IF v_md5 IS NULL OR v_md5 NOT IN ('587a4aa3e599b455e064f52e73e814c9',   -- viva de 28/11 (Etapa 1, 920000)
                                      '0ff6119712b12c18420f4bddb1b0dbcc') THEN  -- esta migration (definição abaixo)
        RAISE EXCEPTION 'fn_alcada_guarda diferente da conhecida (md5 %) — incorporar a mudança antes de aplicar.', v_md5;
    END IF;
    -- As duas RPCs da parte 1 recriadas no passo 1b (viva de 28/11 = aplicar_20271118915000, ou esta).
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5 FROM pg_proc p
     WHERE p.oid = to_regprocedure('public.fn_alcada_enviar(text,uuid,text,jsonb,boolean)');
    IF v_md5 IS NULL OR v_md5 NOT IN ('93fb7089b8c3fcba1f33d35ca88a3786', 'cf5d27307e732ed276a7ce0731d0761c') THEN
        RAISE EXCEPTION 'fn_alcada_enviar diferente da conhecida (md5 %) — incorporar a mudança antes de aplicar.', v_md5;
    END IF;
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5 FROM pg_proc p
     WHERE p.oid = to_regprocedure('public.fn_alcada_pode_aprovar(uuid,text,numeric,integer)');
    IF v_md5 IS NULL OR v_md5 NOT IN ('f943120794a2332519f543da3a8eb850', 'a206484a7ac4bec53b1063945bf62f22') THEN
        RAISE EXCEPTION 'fn_alcada_pode_aprovar diferente da conhecida (md5 %) — incorporar a mudança antes de aplicar.', v_md5;
    END IF;
END
$do$;

-- ── 1. A trava, recriada da definição viva (md5 conferido no passo 0) ─────────
-- Única mudança: o bloco "Etapa 2" antes do RETURN final (e as 3 variáveis dele).
CREATE OR REPLACE FUNCTION public.fn_alcada_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cliente   boolean := current_user IN ('authenticated', 'anon')
                           AND COALESCE(current_setting('orcacloud.alcada_servidor', true), '') <> 'on';
    v_st        text    := COALESCE(NEW.approval_status, 'RASCUNHO');
    v_cad       jsonb   := CASE WHEN jsonb_typeof(NEW.approval_chain) = 'array' THEN NEW.approval_chain ELSE '[]'::jsonb END;
    v_st_ant    text;
    v_cad_ant   jsonb;
    v_em_curso  boolean;
    v_ctx       record;
    v_org_mudou boolean := false;
    v_favorecido_mudou boolean := false;
    v_piso_ant  numeric;
    v_piso      numeric;
    v_niveis    integer;
    -- 28/11/2026 (Etapa 1, revisões r1/r2): o retrato do que foi aprovado (titulo_aprovacao_retrato).
    v_marca     boolean := COALESCE(current_setting('orcacloud.alcada_servidor', true), '') = 'on';
    v_ret       record;
    v_tem_ret   boolean := false;
    v_reabre    boolean := false;
    v_aberto    boolean;
    v_fav_novo  boolean := false;
    v_fav_velho boolean := false;
    -- 28/11/2026 (Etapa 2): o valor da aprovação nas demais tabelas.
    v_valor     numeric;
    v_valor_ant numeric;
    v_org_nova  uuid;
    v_mudou     boolean;
BEGIN
    -- ── Etapa 2 (28/11, revisão): valores que a alçada sabe contar, organização do pedido ──
    -- Qualquer escritor, INSERT e UPDATE. IF aninhado: as colunas só existem na tabela do ramo.
    --   • valor NaN/±Infinito não entra: NaN é "maior que tudo" — liberava abaixo do piso e depois
    --     qualquer valor contava como baixa;
    --   • total de item de pedido (quotedTotal, total) só número JSON ou null: fn_alcada_contexto só
    --     conta texto que pareça número, e o cast (trava_passo) e o JS contavam "900000." e "+900000"
    --     — o pedido aprovado subia de valor sem reabrir (também pelo portal do fornecedor);
    --   • pedido de obra fica na organização da obra (pela API): a RLS do pedido é pela obra, e a
    --     alçada pela coluna organization_id — trocá-la levava o pedido para a alçada de outra org.
    IF TG_TABLE_NAME IN ('contracts', 'purchase_requests', 'process_instance_steps', 'internal_transactions') THEN
        IF TG_TABLE_NAME = 'contracts' THEN
            v_valor := NEW.current_value;
        ELSIF TG_TABLE_NAME = 'purchase_requests' THEN
            v_valor := NEW.estimated_total;
        ELSE
            v_valor := NEW.amount;              -- etapa e título (o título aceitava NaN pela API)
        END IF;
        IF v_valor IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: valor inválido (%).', v_valor USING ERRCODE = '22023';
        END IF;
        v_valor := NULL;
    ELSIF TG_TABLE_NAME = 'purchase_orders' THEN
        IF TG_OP = 'INSERT' THEN
            v_mudou := true;
        ELSE
            v_mudou := NEW.items IS DISTINCT FROM OLD.items;
        END IF;
        IF v_mudou AND NEW.items IS NOT NULL
           AND (jsonb_typeof(NEW.items) <> 'array'
                OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.items) i
                            WHERE jsonb_typeof(i -> 'quotedTotal') NOT IN ('number', 'null')
                               OR jsonb_typeof(i -> 'total') NOT IN ('number', 'null'))) THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: os itens do pedido precisam ter total em número.' USING ERRCODE = '22023';
        END IF;
        IF v_cliente AND NEW.project_id IS NOT NULL THEN
            IF TG_OP = 'INSERT' THEN
                v_mudou := true;
            ELSE
                v_mudou := NEW.organization_id IS DISTINCT FROM OLD.organization_id
                        OR NEW.project_id IS DISTINCT FROM OLD.project_id;
            END IF;
            IF v_mudou AND NEW.organization_id IS DISTINCT FROM
                   (SELECT p.organization_id FROM public.projects p WHERE p.id = NEW.project_id) THEN
                RAISE EXCEPTION 'ALCADA_NAO_PERMITE: o pedido fica na organização da obra.' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF v_cliente THEN
            IF v_st = 'APROVADO' THEN
                RAISE EXCEPTION 'ALCADA_NAO_PERMITE: item novo não nasce aprovado — a aprovação é feita em Financeiro › Aprovações.'
                    USING ERRCODE = '42501';
            END IF;
            IF jsonb_array_length(v_cad) > 0 THEN
                RAISE EXCEPTION 'ALCADA_NAO_PERMITE: item novo não traz etapas de aprovação.'
                    USING ERRCODE = '42501';
            END IF;
            IF v_st = 'PENDENTE' THEN
                SELECT * INTO v_ctx FROM public.fn_alcada_contexto(TG_TABLE_NAME, to_jsonb(NEW));
                NEW.approval_required_levels := LEAST(2, GREATEST(COALESCE(NEW.approval_required_levels, 1),
                    COALESCE((SELECT f.niveis FROM public.fn_alcada_faixa(v_ctx.org, v_ctx.valor) f), 1)));
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    v_st_ant   := COALESCE(OLD.approval_status, 'RASCUNHO');
    v_cad_ant  := CASE WHEN jsonb_typeof(OLD.approval_chain) = 'array' THEN OLD.approval_chain ELSE '[]'::jsonb END;
    v_em_curso := v_st_ant = 'APROVADO' OR (v_st_ant = 'PENDENTE' AND jsonb_array_length(v_cad_ant) > 0);

    IF v_cliente THEN
        IF v_cad IS DISTINCT FROM v_cad_ant AND (jsonb_array_length(v_cad) > 0 OR v_st = 'APROVADO') THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: as etapas da aprovação só são gravadas pela própria aprovação (Financeiro › Aprovações). Recarregue a tela e tente de novo.'
                USING ERRCODE = '42501';
        END IF;
        IF v_st = 'APROVADO' AND v_st_ant <> 'APROVADO' THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: só a aprovação marca o item como aprovado (Financeiro › Aprovações). Recarregue a tela e tente de novo.'
                USING ERRCODE = '42501';
        END IF;
        IF COALESCE(NEW.approval_required_levels, 1) < COALESCE(OLD.approval_required_levels, 1)
           AND v_st IN ('PENDENTE', 'APROVADO') AND v_st_ant IN ('PENDENTE', 'APROVADO') THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: o número de níveis da aprovação não diminui no meio da aprovação.'
                USING ERRCODE = '42501';
        END IF;
        IF v_st = 'PENDENTE'
           AND (v_st_ant <> 'PENDENTE' OR NEW.approval_required_levels IS DISTINCT FROM OLD.approval_required_levels) THEN
            SELECT * INTO v_ctx FROM public.fn_alcada_contexto(TG_TABLE_NAME, to_jsonb(NEW));
            NEW.approval_required_levels := LEAST(2, GREATEST(COALESCE(NEW.approval_required_levels, 1),
                COALESCE((SELECT f.niveis FROM public.fn_alcada_faixa(v_ctx.org, v_ctx.valor) f), 1)));
        END IF;

        IF TG_TABLE_NAME = 'process_instance_steps' THEN
            IF v_em_curso AND (to_jsonb(NEW) ->> 'process_instance_id') IS DISTINCT FROM (to_jsonb(OLD) ->> 'process_instance_id') THEN
                RAISE EXCEPTION 'ALCADA_NAO_PERMITE: etapa aprovada (ou com aprovação em curso) não troca de processo.'
                    USING ERRCODE = '42501';
            END IF;
        ELSIF TG_TABLE_NAME <> 'internal_transactions' AND v_em_curso
              AND (to_jsonb(NEW) ->> 'organization_id') IS DISTINCT FROM (to_jsonb(OLD) ->> 'organization_id') THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: item aprovado (ou com aprovação em curso) não muda de organização — a aprovação vale na organização em que foi dada.'
                USING ERRCODE = '42501';
        END IF;

        -- Título a pagar não entra em organização de condomínio (lá não há alçada): seria o
        -- jeito de tirar um título da fila. Mover entre organizações é do servidor
        -- (mover_contrato_organizacao); o boleto só muda de organização antes de virar título.
        IF TG_TABLE_NAME = 'internal_transactions' THEN
            IF (NEW.direction = 'DEBIT' OR OLD.direction = 'DEBIT') AND NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
                IF public.fn_alcada_org_condominio(NEW.organization_id)
                   AND NOT public.fn_alcada_org_condominio(OLD.organization_id) THEN
                    RAISE EXCEPTION 'ALCADA_NAO_PERMITE: título a pagar não é levado para a organização de um condomínio.'
                        USING ERRCODE = '42501';
                END IF;
            END IF;
        END IF;
    END IF;

    -- ── Retrato da aprovação (decisão do usuário, 28/11: "Aprovação guarda o que aprovou") ──
    -- A aprovação vale para o valor, a organização e o favorecido que estavam no título quando o
    -- passo foi gravado (titulo_aprovacao_retrato, mantido por fn_alcada_retrato_acompanha). Título
    -- com aprovação que diverge do retrato volta para aprovação — SEM olhar as marcas de isenção
    -- (RETIDO, CANCELADO, CANCELLED, CREDIT, CONTRA, ASAAS_FEE, DARF), que qualquer membro liga e
    -- desliga. Fora das funções com a marca (que tratam a aprovação elas mesmas). Diverge:
    --   • valor MAIOR que o aprovado — qualquer aumento, em qualquer faixa ou sem faixa ("Qualquer
    --     aumento reabre", 28/11); baixar mantém; pago fica pago_sem_alcada_em. Qualquer escritor;
    --   • organização diferente, em aberto (status diferente de CONCILIATED) — qualquer escritor;
    --   • favorecido diferente, em aberto — pela API: o NEW contra o retrato; pelo servidor: o OLD
    --     contra o retrato (divergência herdada de escrita anterior da API reabre; o que o próprio
    --     servidor troca NESTA escrita não reabre e o retrato acompanha, abaixo);
    --   Título CANCELADO (status CANCELLED ou business_status CANCELADO) não reabre: não sai pagamento
    --   dele; a divergência fica no retrato e a reativação, abaixo, cobre a volta.
    --   • reativação: estava cancelado (status CANCELLED ou business_status CANCELADO) e volta ativo
    --     com aprovação ("Reativar: Sim, nova aprovação") — qualquer escritor.
    -- Vale para título que é ou foi a pagar (retrato ou NEW DEBIT). Condomínio não tem alçada.
    -- IF aninhado: as colunas abaixo só existem em internal_transactions.
    IF TG_TABLE_NAME = 'internal_transactions' THEN
        IF NOT v_marca
           AND (v_st = 'APROVADO' OR jsonb_array_length(v_cad) > 0)
           AND (v_st_ant = 'APROVADO' OR jsonb_array_length(v_cad_ant) > 0) THEN
            -- Quem escreve pela API não lê a tabela: lê pela função (só títulos das orgs dele).
            IF current_user IN ('authenticated', 'anon')
               OR NOT has_table_privilege('public.titulo_aprovacao_retrato', 'SELECT') THEN
                SELECT * INTO v_ret FROM public.fn_alcada_retrato(OLD.id);
            ELSE
                SELECT * INTO v_ret FROM public.titulo_aprovacao_retrato r WHERE r.transaction_id = OLD.id;
            END IF;
            v_tem_ret := FOUND;

            IF NOT public.fn_alcada_org_condominio(NEW.organization_id) THEN
                IF v_tem_ret AND (v_ret.direction = 'DEBIT' OR NEW.direction = 'DEBIT')
                   AND NEW.status IS DISTINCT FROM 'CANCELLED'
                   AND COALESCE(NEW.business_status, '') <> 'CANCELADO' THEN
                    v_aberto    := NEW.status IS DISTINCT FROM 'CONCILIATED';
                    v_fav_novo  := (NEW.supplier_id IS DISTINCT FROM v_ret.supplier_id
                     OR NEW.employee_id IS DISTINCT FROM v_ret.employee_id
                     OR NEW.party_id    IS DISTINCT FROM v_ret.party_id
                     OR (COALESCE(NEW.supplier_id, NEW.employee_id, NEW.party_id) IS NULL
                         AND lower(regexp_replace(btrim(COALESCE(NEW.party_name, '')), '\s+', ' ', 'g'))
                          <> lower(regexp_replace(btrim(COALESCE(v_ret.party_name, '')), '\s+', ' ', 'g'))));
                    v_fav_velho := (OLD.supplier_id IS DISTINCT FROM v_ret.supplier_id
                     OR OLD.employee_id IS DISTINCT FROM v_ret.employee_id
                     OR OLD.party_id    IS DISTINCT FROM v_ret.party_id
                     OR (COALESCE(OLD.supplier_id, OLD.employee_id, OLD.party_id) IS NULL
                         AND lower(regexp_replace(btrim(COALESCE(OLD.party_name, '')), '\s+', ' ', 'g'))
                          <> lower(regexp_replace(btrim(COALESCE(v_ret.party_name, '')), '\s+', ' ', 'g'))));
                    IF NEW.amount > v_ret.amount THEN
                        v_reabre := true;
                    ELSIF v_aberto AND NEW.organization_id IS DISTINCT FROM v_ret.organization_id THEN
                        v_reabre := true;
                    ELSIF v_aberto AND ((v_cliente AND v_fav_novo) OR (NOT v_cliente AND v_fav_velho)) THEN
                        v_reabre := true;
                    END IF;
                END IF;
                IF NOT v_reabre
                   AND (NEW.direction = 'DEBIT' OR OLD.direction = 'DEBIT')
                   AND (OLD.status = 'CANCELLED' OR OLD.business_status = 'CANCELADO')
                   AND NEW.status IS DISTINCT FROM 'CANCELLED'
                   AND COALESCE(NEW.business_status, '') <> 'CANCELADO' THEN
                    v_reabre := true;
                END IF;
            END IF;

            IF v_reabre THEN
                SELECT f.niveis INTO v_niveis FROM public.fn_alcada_faixa(NEW.organization_id, NEW.amount) f;
                IF v_st IN ('APROVADO', 'PENDENTE') THEN
                    NEW.approval_status          := 'PENDENTE';
                    NEW.approval_required_levels := COALESCE(v_niveis, 1);
                END IF;
                NEW.approval_chain := '[]'::jsonb;              -- o retrato sai no gatilho AFTER
                IF NEW.business_status = 'APROVADO' AND COALESCE(NEW.status, 'PENDING') = 'PENDING' THEN
                    NEW.business_status := 'PREVISTO';
                END IF;
                IF NEW.status = 'CONCILIATED' AND NEW.pago_sem_alcada_em IS NULL THEN
                    NEW.pago_sem_alcada_em := now();
                END IF;
            ELSIF v_tem_ret AND v_fav_novo AND NOT v_fav_velho
                  AND current_user IN ('postgres', 'service_role')
                  AND (NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
                       OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
                       OR NEW.party_id    IS DISTINCT FROM OLD.party_id
                       OR NEW.party_name  IS DISTINCT FROM OLD.party_name) THEN
                -- O próprio servidor troca o favorecido NESTA escrita (o OLD batia com o retrato):
                -- não reabre (decisão de 18/11) e o retrato acompanha.
                UPDATE public.titulo_aprovacao_retrato
                   SET supplier_id = NEW.supplier_id, employee_id = NEW.employee_id,
                       party_id = NEW.party_id, party_name = NEW.party_name
                 WHERE transaction_id = OLD.id;
            END IF;
        END IF;
    END IF;

    -- Título a pagar com aprovação dada (ou em curso) volta para aprovação quando:
    --   • muda de ORGANIZAÇÃO — qualquer escritor, inclusive mover_contrato_organizacao: a
    --     aprovação vale na organização em que foi dada (decisão do usuário, 18/11). Só título em
    --     aberto: o que já foi pago não sai mais pela alçada;
    --   • muda o FAVORECIDO — quem escreve pela API, título em aberto (decisão do usuário, 18/11):
    --     fornecedor, colaborador ou cliente (supplier_id/employee_id/party_id) diferente; ou, sem
    --     nenhum desses ids, o nome (party_name) diferente. Com o id igual, trocar só o nome é
    --     renomear o mesmo cadastro (propagação de nome) e mantém. Preencher o id num título que
    --     só tinha o nome REABRE: o título não guarda CPF/CNPJ, nomes não são únicos e o cadastro
    --     escolhido é o que o PIX vai usar — não há como provar que é o mesmo favorecido;
    --   • o VALOR sobe para faixa de piso maior — qualquer escritor (sync, conciliação…).
    -- IF aninhado: as colunas abaixo só existem em internal_transactions, e o PL/pgSQL não
    -- garante parar no primeiro AND falso.
    IF TG_TABLE_NAME = 'internal_transactions' THEN
        IF NEW.direction = 'DEBIT'
           AND NEW.darf_id IS NULL
           AND COALESCE(NEW.approval_status, 'RASCUNHO') IN ('APROVADO', 'PENDENTE')
           AND COALESCE(NEW.status, 'PENDING') <> 'CANCELLED'
           AND COALESCE(NEW.business_status, '') NOT IN ('RETIDO', 'CANCELADO')
           AND COALESCE(NEW.source_system, '') NOT IN ('ASAAS_FEE', 'DARF')
           AND COALESCE(NEW.entry_type, 'PRINCIPAL') <> 'CONTRA' THEN
            IF v_em_curso AND COALESCE(NEW.status, 'PENDING') = 'PENDING' THEN
                IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
                    v_org_mudou := true;
                ELSIF v_cliente AND (
                       NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
                    OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
                    OR NEW.party_id    IS DISTINCT FROM OLD.party_id
                    OR (COALESCE(NEW.supplier_id, NEW.employee_id, NEW.party_id) IS NULL
                        AND lower(regexp_replace(btrim(COALESCE(NEW.party_name, '')), '\s+', ' ', 'g'))
                         <> lower(regexp_replace(btrim(COALESCE(OLD.party_name, '')), '\s+', ' ', 'g')))) THEN
                    v_favorecido_mudou := true;
                END IF;
            END IF;
            IF v_org_mudou OR v_favorecido_mudou OR NEW.amount IS DISTINCT FROM OLD.amount THEN
                SELECT f.faixa_min, f.niveis INTO v_piso, v_niveis FROM public.fn_alcada_faixa(NEW.organization_id, NEW.amount) f;
                IF NOT v_org_mudou THEN
                    SELECT f.faixa_min INTO v_piso_ant FROM public.fn_alcada_faixa(NEW.organization_id, OLD.amount) f;
                END IF;
            END IF;
            IF v_org_mudou OR v_favorecido_mudou
               OR (NEW.amount IS DISTINCT FROM OLD.amount AND v_piso IS NOT NULL AND (v_piso_ant IS NULL OR v_piso > v_piso_ant)) THEN
                IF NOT public.fn_alcada_org_condominio(NEW.organization_id) THEN
                    IF NEW.approval_status = 'APROVADO'
                       OR jsonb_array_length(CASE WHEN jsonb_typeof(NEW.approval_chain) = 'array' THEN NEW.approval_chain ELSE '[]'::jsonb END) > 0 THEN
                        NEW.approval_status := 'PENDENTE';
                        NEW.approval_chain  := '[]'::jsonb;
                        IF NEW.business_status = 'APROVADO' AND COALESCE(NEW.status, 'PENDING') = 'PENDING' THEN
                            NEW.business_status := 'PREVISTO';
                        END IF;
                        IF NEW.status = 'CONCILIATED' AND NEW.pago_sem_alcada_em IS NULL THEN
                            NEW.pago_sem_alcada_em := now();
                        END IF;
                    END IF;
                    NEW.approval_required_levels := COALESCE(v_niveis, 1);
                END IF;
            END IF;
        END IF;
    END IF;

    -- ── Etapa 2 (28/11): a aprovação vale para o que foi aprovado ─────────────────
    -- Decisões do usuário (28/11), literais:
    --   • contrato, pedido de compra e etapa de processo — "Aumento reabre": valor maior que o
    --     aprovado volta para aprovação; baixar mantém; inclui reajuste e aditivo de contrato;
    --   • risco de obra — "Edição reabre": mudar estratégia, gatilho, pontuação ou plano de um
    --     risco aprovado volta para aprovação; mudar só o status mantém.
    -- Qualquer escritor (tela, servidor, gatilho de avaliação do risco), fora das funções com a
    -- marca. Vale para o item que carrega aprovação no OLD e no NEW — APROVADO ou com passos na
    -- cadeia, EM QUALQUER STATUS: a cadeia é o que a aprovação reaproveita (o reenvio de
    -- fn_alcada_enviar mantém os passos do rejeitado; o PATCH de volta a PENDENTE pela API mantém a
    -- cadeia igual). Sem isso (revisão de 28/11), o membro saía para RASCUNHO ou REJEITADO com a
    -- cadeia, subia o valor, voltava a PENDENTE e aprovava sozinho o nível que faltava. Reabrir:
    -- APROVADO/PENDENTE → PENDENTE; RASCUNHO/REJEITADO só perdem a cadeia (como nos títulos).
    -- Solicitação de compra: com o status igual, quem recusa a mudança é fn_purchase_requests_guard
    -- (roda depois desta; recusa com o status igual em PENDENTE ou APROVADO) — só aí ela fica de fora.
    -- Valor: o de fn_alcada_contexto, o mesmo com que a aprovação é pedida (fn_alcada_enviar) e
    -- conferida (trg_zz_alcada_trava_passo); NEW contra OLD — cada aumento é visto na escrita em
    -- que acontece, então baixar e depois subir reabre na subida.
    -- Organização: pela API já foi recusada acima; pelo servidor (mover_contrato_organizacao)
    -- reabre na de destino (a aprovação vale na organização em que foi dada, regra de 18/11).
    -- Etapa de processo APROVADA: o aumento é recusado — ela já concluiu e o processo seguiu;
    -- reabrir a poria de volta na fila, e aprovar de novo andaria o processo outra vez.
    -- Fora daqui: a planta (imutável fora das colunas de aprovação).
    -- IF aninhado: as colunas do risco só existem em project_risks.
    IF TG_TABLE_NAME IN ('contracts', 'purchase_orders', 'purchase_requests', 'process_instance_steps', 'project_risks')
       AND NOT v_marca
       AND (v_st_ant = 'APROVADO' OR jsonb_array_length(v_cad_ant) > 0)
       AND (v_st = 'APROVADO' OR jsonb_array_length(v_cad) > 0)
       AND (TG_TABLE_NAME <> 'purchase_requests' OR v_st IS DISTINCT FROM v_st_ant OR v_st NOT IN ('PENDENTE', 'APROVADO')) THEN
        IF TG_TABLE_NAME = 'project_risks' THEN
            -- Lista do que MANTÉM (revisão de 28/11: a lista do que reabre deixava de fora tipo,
            -- escopo, fase, aprovador…). Literal do usuário: "Mudar só o status (monitorar,
            -- materializar, encerrar) mantém" — entram o status e o que vem junto com ele
            -- (encerramento_motivo, encerrado_em: o CHECK exige o motivo ao encerrar), a numeração
            -- (numero, codigo: renumerar não é conteúdo), as datas automáticas (updated_at,
            -- ultima_avaliacao_em, que a avaliação grava junto com as pontuações) e a própria
            -- aprovação. O resto — inclusive dono e próxima revisão — reabre.
            IF (to_jsonb(NEW) - ARRAY['status', 'encerramento_motivo', 'encerrado_em', 'numero', 'codigo',
                                      'updated_at', 'ultima_avaliacao_em',
                                      'approval_status', 'approval_chain', 'approval_required_levels'])
               IS DISTINCT FROM
               (to_jsonb(OLD) - ARRAY['status', 'encerramento_motivo', 'encerrado_em', 'numero', 'codigo',
                                      'updated_at', 'ultima_avaliacao_em',
                                      'approval_status', 'approval_chain', 'approval_required_levels']) THEN
                v_reabre := true;
            END IF;
        ELSE
            SELECT c.valor INTO v_valor     FROM public.fn_alcada_contexto(TG_TABLE_NAME, to_jsonb(NEW)) c;
            SELECT c.valor INTO v_valor_ant FROM public.fn_alcada_contexto(TG_TABLE_NAME, to_jsonb(OLD)) c;
            IF v_valor > v_valor_ant THEN
                IF TG_TABLE_NAME = 'process_instance_steps' AND v_st_ant = 'APROVADO' THEN
                    RAISE EXCEPTION 'ALCADA_NAO_PERMITE: etapa aprovada não muda de valor — o processo já seguiu com a aprovação dada.'
                        USING ERRCODE = '42501';
                END IF;
                v_reabre := true;
            END IF;
        END IF;
        -- Organização (a etapa: o processo) diferente — a aprovação vale onde foi dada. Pela API, com
        -- aprovação em curso, já foi recusada acima; aqui pega o servidor e a volta por RASCUNHO.
        IF NOT v_reabre THEN
            IF TG_TABLE_NAME = 'process_instance_steps' THEN
                v_reabre := (to_jsonb(NEW) ->> 'process_instance_id') IS DISTINCT FROM (to_jsonb(OLD) ->> 'process_instance_id');
            ELSE
                v_reabre := (to_jsonb(NEW) ->> 'organization_id') IS DISTINCT FROM (to_jsonb(OLD) ->> 'organization_id');
            END IF;
        END IF;
        IF v_reabre THEN
            IF v_st IN ('APROVADO', 'PENDENTE') THEN
                SELECT c.org, c.valor INTO v_org_nova, v_valor FROM public.fn_alcada_contexto(TG_TABLE_NAME, to_jsonb(NEW)) c;
                SELECT f.niveis INTO v_niveis FROM public.fn_alcada_faixa(v_org_nova, v_valor) f;
                NEW.approval_status          := 'PENDENTE';
                NEW.approval_required_levels := LEAST(2, GREATEST(COALESCE(OLD.approval_required_levels, 1), COALESCE(v_niveis, 1)));
            END IF;
            NEW.approval_chain := '[]'::jsonb;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;


REVOKE EXECUTE ON FUNCTION public.fn_alcada_guarda() FROM PUBLIC, anon;

-- ── 1b. As RPCs não deixam aprovar fora da organização do item (revisão de 28/11) ──
-- Recriadas da definição viva (md5 conferido no passo 0); REPLACE mantém o ACL.
CREATE OR REPLACE FUNCTION public.fn_alcada_enviar(p_entity text, p_id uuid, p_sem_faixa text DEFAULT 'exigir1'::text, p_extra jsonb DEFAULT '{}'::jsonb, p_reenvio boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_tabela text := public.fn_alcada_tabela(p_entity);
    v_linha  jsonb;
    v_status text;
    v_ctx    record;
    v_niveis integer;
BEGIN
    IF v_tabela IS NULL THEN
        RAISE EXCEPTION 'Tipo de item desconhecido na alçada: %', p_entity USING ERRCODE = '22023';
    END IF;
    IF COALESCE(p_sem_faixa, '') NOT IN ('liberar', 'exigir1') THEN
        RAISE EXCEPTION 'p_sem_faixa deve ser liberar ou exigir1.' USING ERRCODE = '22023';
    END IF;
    PERFORM public.fn_alcada_aplicar_extra(v_tabela, NULL, p_extra);

    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1 FOR UPDATE', v_tabela)
       INTO v_linha USING p_id;
    IF v_linha IS NULL THEN
        RAISE EXCEPTION 'Item não encontrado ou sem acesso.' USING ERRCODE = 'P0002';
    END IF;
    IF v_tabela = 'internal_transactions' AND v_linha ->> 'darf_id' IS NOT NULL THEN
        RAISE EXCEPTION 'Título agrupado em DARF: a aprovação é a do DARF (Financeiro › Tributos a Pagar).' USING ERRCODE = 'P0001';
    END IF;

    v_status := COALESCE(v_linha ->> 'approval_status', 'RASCUNHO');
    IF p_reenvio THEN
        IF v_status <> 'REJEITADO' THEN
            RAISE EXCEPTION 'Só item rejeitado é reenviado para aprovação.' USING ERRCODE = 'P0001';
        END IF;
    ELSIF v_status = 'PENDENTE' THEN
        RETURN v_linha;
    END IF;

    SELECT * INTO v_ctx FROM public.fn_alcada_contexto(v_tabela, v_linha);
    -- 28/11/2026 (Etapa 2, revisão): a aprovação é pedida na organização do ITEM, por quem é dela.
    -- fn_alcada_faixa esconde as faixas de quem não é membro — e "sem faixa" com 'liberar'
    -- aprovava sozinho (pedido com organization_id de outra org, ou NULL).
    IF auth.uid() IS NOT NULL
       AND (v_ctx.org IS NULL OR NOT (public.is_org_member(v_ctx.org) OR public.is_superadmin())) THEN
        RAISE EXCEPTION 'ALCADA_NAO_PERMITE: o item não é de uma organização sua — a aprovação é pedida na organização do item.'
            USING ERRCODE = '42501';
    END IF;
    SELECT f.niveis INTO v_niveis FROM public.fn_alcada_faixa(v_ctx.org, v_ctx.valor) f;

    -- 28/11/2026 (Etapa 2, revisão): etapa de processo com aprovador POR TIPO cadastrado na org
    -- não se libera "abaixo do piso" — os aprovadores dela não dependem de faixa, e o valor da
    -- etapa é gravado pela tela.
    IF v_niveis IS NULL AND NOT p_reenvio AND p_sem_faixa = 'liberar'
       AND v_status IN ('RASCUNHO', 'APROVADO')
       AND (p_entity IN ('transaction', 'contract', 'purchase_order')
            OR (p_entity = 'process_step' AND v_ctx.valor > 0
                AND NOT EXISTS (SELECT 1 FROM generate_series(1, 2) n,
                                       public.fn_alcada_aprovadores(v_ctx.org, 'process_step', v_ctx.valor, n)))) THEN
        IF v_status = 'RASCUNHO' THEN
            -- `extra` NÃO vai: ele carrega o estado de espera, mentira num item que não entrou na fila.
            PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
            EXECUTE format('UPDATE public.%I SET approval_status = ''APROVADO'' WHERE id = $1', v_tabela) USING p_id;
            PERFORM set_config('orcacloud.alcada_servidor', 'off', true);
        END IF;
        EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1', v_tabela) INTO v_linha USING p_id;
        RETURN v_linha;
    END IF;

    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    EXECUTE format('UPDATE public.%I SET approval_status = ''PENDENTE'', approval_required_levels = $2, approval_chain = $3 WHERE id = $1', v_tabela)
       USING p_id,
             COALESCE(v_niveis, 1),
             CASE WHEN p_reenvio AND jsonb_typeof(v_linha -> 'approval_chain') = 'array'
                  THEN v_linha -> 'approval_chain' ELSE '[]'::jsonb END;
    PERFORM set_config('orcacloud.alcada_servidor', 'off', true);

    PERFORM public.fn_alcada_aplicar_extra(v_tabela, p_id, p_extra);

    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1', v_tabela) INTO v_linha USING p_id;
    RETURN v_linha;
END;
$function$;


CREATE OR REPLACE FUNCTION public.fn_alcada_pode_aprovar(p_org uuid, p_entity text, p_valor numeric, p_nivel integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
    -- 28/11/2026 (Etapa 2, revisão): "nenhum aprovador" só vale como "qualquer um aprova" para
    -- quem é da organização do item. fn_alcada_aprovadores esconde a lista de quem não é membro,
    -- e item sem organização não tem alçada para conferir — os dois aprovavam qualquer um.
    SELECT p_org IS NOT NULL
       AND (auth.uid() IS NULL OR public.is_org_member(p_org) OR public.is_superadmin())
       AND (NOT EXISTS (SELECT 1 FROM public.fn_alcada_aprovadores(p_org, p_entity, p_valor, p_nivel))
            OR EXISTS (
                SELECT 1 FROM public.fn_alcada_aprovadores(p_org, p_entity, p_valor, p_nivel) x
                 WHERE x.user_id = auth.uid()
                    OR (x.email IS NOT NULL AND lower(x.email) = lower(auth.jwt() ->> 'email'))));
$function$;

-- ── 2. A trava nas 6 tabelas que faltavam ─────────────────────────────────────
DO $do$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['contracts', 'purchase_orders', 'purchase_requests', 'process_instance_steps',
                             'blueprint_snapshots', 'project_risks']
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_alcada_guarda ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_alcada_guarda BEFORE INSERT OR UPDATE ON public.%I '
                       'FOR EACH ROW EXECUTE FUNCTION public.fn_alcada_guarda()', t);
    END LOOP;
END
$do$;

-- ── 3. Processo com aprovação dada não muda de organização (desenho de 18/11) ──
CREATE OR REPLACE FUNCTION public.fn_alcada_guarda_processo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
BEGIN
    IF NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
       OR COALESCE(current_setting('orcacloud.alcada_servidor', true), '') = 'on' THEN
        RETURN NEW;
    END IF;
    -- Pela API: com etapa aprovada ou com aprovação em curso, recusado (desenho de 18/11).
    IF current_user IN ('authenticated', 'anon')
       AND EXISTS (
           SELECT 1 FROM public.process_instance_steps s
            WHERE s.process_instance_id = NEW.id
              AND (s.approval_status = 'APROVADO'
                   OR (s.approval_status = 'PENDENTE' AND jsonb_array_length(COALESCE(s.approval_chain, '[]'::jsonb)) > 0))) THEN
        RAISE EXCEPTION 'ALCADA_NAO_PERMITE: processo com etapa aprovada (ou com aprovação em curso) não muda de organização — a aprovação vale na organização em que foi dada.'
            USING ERRCODE = '42501';
    END IF;
    -- Os passos que sobram (etapa em curso movida pelo servidor — mover_contrato_organizacao leva
    -- os processos do contrato —, ou etapa em rascunho/rejeitada que guardou a cadeia) não valem
    -- na organização nova: a etapa recomeça lá (revisão de 28/11). Sem isso, a etapa voltava a
    -- PENDENTE na outra organização com o nível 1 já dado. A etapa APROVADA fica: ela concluiu e
    -- o processo seguiu (como o título já pago, que não volta) — e pela API nem chega aqui.
    UPDATE public.process_instance_steps s
       SET approval_chain = '[]'::jsonb
     WHERE s.process_instance_id = NEW.id
       AND COALESCE(s.approval_status, 'RASCUNHO') <> 'APROVADO'
       AND jsonb_typeof(s.approval_chain) = 'array' AND jsonb_array_length(s.approval_chain) > 0;
    RETURN NEW;
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.fn_alcada_guarda_processo() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_alcada_guarda_processo ON public.process_instances;
CREATE TRIGGER trg_alcada_guarda_processo BEFORE UPDATE OF organization_id ON public.process_instances
    FOR EACH ROW EXECUTE FUNCTION public.fn_alcada_guarda_processo();

-- ── 4. Obra com pedido ou solicitação aprovados não muda de organização (revisão de 28/11) ──
-- A RLS de projects deixa o membro levar a obra para outra organização dele; o pedido segue a
-- organização da obra (passo 1) e a solicitação também (fn_purchase_requests_guard). Sem isto:
-- obra para a org B (sem aprovadores), pedido/solicitação junto, aprovado lá, obra de volta —
-- APROVADO na obra da org A sem os aprovadores de A.
-- Pela API, com pedido ou solicitação da obra APROVADO ou com passos (em qualquer status),
-- recusado. O servidor passa (nenhum fluxo do app muda a organização da obra em 28/11).
-- O gatilho é BEFORE UPDATE sem lista de colunas: a tela salva a obra pela empresa (empresa_id),
-- e projects_sync_org troca a organização por ela — "UPDATE OF organization_id" não dispararia.
-- O nome (trg_alcada_…) roda depois de projects_sync_org na ordem alfabética: vê a org final.
-- A leitura é pela função DEFINER: a RLS do pedido compara o e-mail com caixa exata, e o membro
-- que não enxergasse os pedidos passaria.
-- Ficam (achados menores da revisão, aceitos):
--   • a obra levada pela API a uma org diferente da da empresa trava a criação de pedido nela (o
--     pedido nasce na org da empresa) e, com pedido aprovado, o salvar da tela, que manda
--     empresa_id, até a obra ser acertada — 0 obras assim em 28/11;
--   • corrida: aprovar o pedido e mover a obra em duas requisições simultâneas (READ COMMITTED, a
--     checagem não vê a aprovação ainda não confirmada) — exige membro de duas orgs e a de destino
--     sem aprovadores, ao mesmo tempo.
CREATE OR REPLACE FUNCTION public.fn_alcada_obra_tem_aprovacao(p_obra uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
    -- Só responde sobre obra de organização do usuário (o gatilho roda antes da mudança, então a
    -- obra ainda está na org de quem a move); sem usuário (servidor), responde sempre.
    SELECT (auth.uid() IS NULL
            OR EXISTS (SELECT 1 FROM public.projects p
                        WHERE p.id = p_obra AND p.organization_id IN (SELECT public.minhas_orgs_membro())))
       AND (EXISTS (
               SELECT 1 FROM public.purchase_orders po
                WHERE po.project_id = p_obra
                  AND (po.approval_status = 'APROVADO'
                       OR (jsonb_typeof(po.approval_chain) = 'array' AND jsonb_array_length(po.approval_chain) > 0)))
        OR EXISTS (
               SELECT 1 FROM public.purchase_requests pr
                WHERE pr.project_id = p_obra
                  AND (pr.approval_status = 'APROVADO'
                       OR (jsonb_typeof(pr.approval_chain) = 'array' AND jsonb_array_length(pr.approval_chain) > 0))));
$fn$;

-- Só o gatilho usa (roda como quem escreve): authenticated precisa executar; anon não.
REVOKE EXECUTE ON FUNCTION public.fn_alcada_obra_tem_aprovacao(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.fn_alcada_obra_tem_aprovacao(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_alcada_guarda_obra()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
BEGIN
    -- Gatilho de toda gravação em projects: o caso comum (org igual) sai na primeira linha.
    IF NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
        RETURN NEW;
    END IF;
    IF current_user IN ('authenticated', 'anon')
       AND COALESCE(current_setting('orcacloud.alcada_servidor', true), '') <> 'on'
       AND public.fn_alcada_obra_tem_aprovacao(NEW.id) THEN
        RAISE EXCEPTION 'ALCADA_NAO_PERMITE: obra com pedido ou solicitação aprovados (ou com aprovação em curso) não muda de organização — a aprovação vale na organização em que foi dada.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.fn_alcada_guarda_obra() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_alcada_guarda_obra ON public.projects;
CREATE TRIGGER trg_alcada_guarda_obra BEFORE UPDATE ON public.projects
    FOR EACH ROW EXECUTE FUNCTION public.fn_alcada_guarda_obra();

COMMIT;
