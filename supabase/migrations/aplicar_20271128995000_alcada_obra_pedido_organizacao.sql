-- ==========================================================================
-- Alçada no servidor — pedido, obra e empresa na mesma organização (F14, Etapa 2, retoques)
-- Date: 2026-11-28
-- ⚠️ Renomeada de aplicar_20271128990000_alcada_obra_pedido_organizacao.sql (prefixo colidiu com
--    aplicar_20271128990000_tour_aprovacao.sql de outra frente). JÁ APLICADA no banco em 28/11 com o
--    nome antigo — não rodar de novo à toa (é idempotente: o passo 0 aceita os md5 desta versão).
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md ("Etapa 2 — os três casos menores")
-- Prova: scripts/teste-alcada-obra-organizacao.sql (e as da Etapa 2, 1 e ofícios, de regressão)
-- Base:  aplicar_20271128980000_alcada_guarda_tabelas (no ar desde 28/11, PR #816) — fn_alcada_guarda
--        (md5 0ff61197…), fn_alcada_obra_tem_aprovacao (338c8a62…) e fn_alcada_guarda_obra
--        (4dd759fc…) recriadas da definição viva, md5 conferidos no passo 0.
-- ==========================================================================
-- Pedido do usuário (28/11): "corrigir os três casos menores" — os aceitos no cabeçalho da 980000:
--
--   1. Fornecedor logado zerava a organização do pedido em rascunho. A conferência "pedido na
--      organização da obra" lia a obra com os olhos de quem escreve; o fornecedor não enxerga
--      projects, a org da obra vinha NULL e organization_id NULL passava. Agora lê pelo servidor:
--      fn_alcada_obra_na_org (DEFINER).
--   2. Obra levada pela API a uma organização diferente da da empresa dela travava a criação de
--      pedido (o pedido nasce na org da empresa) e o salvar da tela. Agora, pela API, a obra não
--      muda para organização diferente da da empresa (fn_alcada_empresa_na_org, DEFINER): quem
--      decide a organização da obra com empresa é a empresa (projects_sync_org) — trocar a empresa
--      segue livre. Obra sem empresa: como antes.
--   3. Corrida: aprovar o pedido e mover a obra em duas requisições simultâneas passavam as duas
--      (READ COMMITTED: a checagem de uma não via a gravação ainda não confirmada da outra).
--      Agora as duas pontas travam a linha da outra até o fim da transação:
--      • aprovar (passo APROVADO na cadeia, ou o APROVADO final) pedido ou solicitação confere, por
--        QUALQUER escritor (as RPCs também), que o item está na organização da obra, travando a
--        obra (FOR SHARE);
--      • mover a obra trava os pedidos e as solicitações dela (FOR SHARE) antes de olhar se há
--        aprovação (fn_alcada_obra_tem_aprovacao, agora plpgsql VOLATILE).
--      Quem chega depois espera o outro confirmar e vê o que ele gravou. Com as travas em ordem
--      oposta o Postgres pode abortar uma das duas (deadlock, 40P01) — resultado seguro.
--
--   Revisão adversarial (28/11), também aqui:
--   4. pela API a obra só vai para organização da qual quem grava é membro (a policy antiga "Users
--      can update their own projects" deixava o criador pô-la em org alheia, aprovar o pedido lá por
--      outra conta e trazê-la de volta — a trava respondia "sem aprovação" porque a obra não era das
--      orgs dele); dentro do gatilho, fn_alcada_obra_tem_aprovacao responde sempre;
--   5. os auxiliares DEFINER são de uso interno: chamados direto por usuário (fora de gatilho),
--      recusam — não respondem nem travam obra alheia; obra sem org = "não" (era NULL);
--   6. trg_alcada_guarda_empresa em companies: pela API, empresa com obras não muda de org.
--   Fica: os 5 pedidos de fev/2026 com empresa de outra org (org = a da obra) não se duplicam
--   ("o pedido fica na organização da obra") — a empresa deles não é da obra.
--
-- Em 28/11: 0 obras com org diferente da da empresa (22 com empresa), 0 pedidos e 0 solicitações
-- fora da org da obra — nenhuma regra muda registro existente.
--
-- REGRA #7 (CLAUDE.md)
--   P1: sem policy nova.
--   P2: fn_alcada_obra_na_org, fn_alcada_empresa_na_org e fn_alcada_empresa_tem_obra: SECURITY
--       DEFINER de uso interno — EXECUTE para authenticated e service_role (os gatilhos rodam como
--       quem escreve), REVOKE de PUBLIC e anon, e chamada direta de usuário fora de gatilho
--       (pg_trigger_depth() = 0) recusa. fn_alcada_obra_tem_aprovacao mantém o ACL (REPLACE);
--       chamada direta só responde sobre obra das orgs do usuário, dentro do gatilho responde
--       sempre. fn_alcada_guarda_obra e fn_alcada_guarda_empresa (gatilho novo em companies):
--       INVOKER de propósito (current_user é quem escreve), REVOKE de PUBLIC e anon.
--   Efeito aceito: dono de obra que não é membro da org dela (1 obra em 28/11) não a salva mais
--   pela tela se não enxerga a empresa — a org iria para NULL (antes ia em silêncio).
--   P3: sem Edge Function.
--
-- COMO CONFERIR
--   SELECT proname, provolatile, prosecdef FROM pg_proc
--    WHERE proname IN ('fn_alcada_obra_na_org','fn_alcada_empresa_na_org','fn_alcada_obra_tem_aprovacao');
--   npx supabase db query --linked -o table -f scripts/teste-alcada-obra-organizacao.sql   -- TUDO OK
--
-- ROLLBACK
--   fn_alcada_guarda, fn_alcada_obra_tem_aprovacao e fn_alcada_guarda_obra: as definições de
--   aplicar_20271128980000 (md5 acima); DROP TRIGGER trg_alcada_guarda_empresa ON public.companies;
--   DROP FUNCTION public.fn_alcada_guarda_empresa(), public.fn_alcada_empresa_tem_obra(uuid),
--   public.fn_alcada_obra_na_org(uuid, uuid),
--   public.fn_alcada_empresa_na_org(uuid, uuid).
-- ==========================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── 0. As funções vivas são as conhecidas (aceita também as desta migration: reaplicar) ──
DO $do$
DECLARE
    v_md5 text;
BEGIN
    SELECT md5(pg_get_functiondef('public.fn_alcada_guarda()'::regprocedure)) INTO v_md5;
    IF v_md5 NOT IN ('0ff6119712b12c18420f4bddb1b0dbcc', '1a0020d41585a3ede238cc0f0da68ceb') THEN
        RAISE EXCEPTION 'fn_alcada_guarda diferente da conhecida (md5 %) — incorporar a mudança antes de aplicar.', v_md5;
    END IF;
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5 FROM pg_proc p
     WHERE p.oid = to_regprocedure('public.fn_alcada_obra_tem_aprovacao(uuid)');
    IF v_md5 IS NULL OR v_md5 NOT IN ('338c8a62e2d246b61bb1af5672361567', 'c7704fbc73c64b9f6d17a95e2fbcab6d') THEN
        RAISE EXCEPTION 'fn_alcada_obra_tem_aprovacao diferente da conhecida (md5 %).', v_md5;
    END IF;
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5 FROM pg_proc p
     WHERE p.oid = to_regprocedure('public.fn_alcada_guarda_obra()');
    IF v_md5 IS NULL OR v_md5 NOT IN ('4dd759fcf6964b2320df018b825b9109', '67420700b07a3f11f9ac700f8aa40bb8') THEN
        RAISE EXCEPTION 'fn_alcada_guarda_obra diferente da conhecida (md5 %).', v_md5;
    END IF;
END
$do$;

-- ── 1. Auxiliares lidos pelo servidor ─────────────────────────────────────────
-- A obra está nesta organização? Trava a linha da obra (FOR SHARE) até o fim da transação: quem
-- move a obra ao mesmo tempo espera. Obra inexistente ou org NULL = não.
CREATE OR REPLACE FUNCTION public.fn_alcada_obra_na_org(p_obra uuid, p_org uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_org uuid;
BEGIN
    -- Uso interno dos gatilhos (rodam como quem escreve, por isso o EXECUTE): chamada direta por
    -- usuário responderia sobre obra alheia e travaria a linha dela.
    IF pg_trigger_depth() = 0 AND auth.uid() IS NOT NULL THEN
        RAISE EXCEPTION 'fn_alcada_obra_na_org é de uso interno.' USING ERRCODE = '42501';
    END IF;
    SELECT p.organization_id INTO v_org FROM public.projects p WHERE p.id = p_obra FOR SHARE;
    RETURN COALESCE(FOUND AND p_org IS NOT NULL AND v_org = p_org, false);   -- obra sem org = não
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.fn_alcada_obra_na_org(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.fn_alcada_obra_na_org(uuid, uuid) TO authenticated, service_role;

-- A empresa é desta organização? Empresa inexistente ou org NULL = não.
CREATE OR REPLACE FUNCTION public.fn_alcada_empresa_na_org(p_empresa uuid, p_org uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
    IF pg_trigger_depth() = 0 AND auth.uid() IS NOT NULL THEN
        RAISE EXCEPTION 'fn_alcada_empresa_na_org é de uso interno.' USING ERRCODE = '42501';
    END IF;
    RETURN p_org IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = p_empresa AND c.org_id = p_org);
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.fn_alcada_empresa_na_org(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.fn_alcada_empresa_na_org(uuid, uuid) TO authenticated, service_role;

-- ── 2. A trava, recriada da viva (md5 conferido no passo 0) ───────────────────
-- Mudanças: a conferência "pedido na org da obra" lê pelo servidor; e o bloco "Aprovar pedido ou
-- solicitação: na organização da obra, conferida na hora".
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
            -- Lido pelo servidor (fn_alcada_obra_na_org, DEFINER): quem escreve pode não enxergar a
            -- obra (fornecedor logado) — lida com os olhos dele, a org da obra vinha NULL e o
            -- pedido aceitava organization_id NULL (revisão de 28/11).
            IF v_mudou AND NOT public.fn_alcada_obra_na_org(NEW.project_id, NEW.organization_id) THEN
                RAISE EXCEPTION 'ALCADA_NAO_PERMITE: o pedido fica na organização da obra.' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    -- ── Aprovar pedido ou solicitação: na organização da obra, conferida na hora (revisão de 28/11) ──
    -- Qualquer escritor, inclusive as RPCs (com a marca): o passo que entra na cadeia, ou o
    -- APROVADO, só vale com o item na organização da obra. fn_alcada_obra_na_org trava a linha da
    -- obra (FOR SHARE) até o fim da transação; do outro lado, mover a obra trava os pedidos e as
    -- solicitações dela (fn_alcada_obra_tem_aprovacao). Assim aprovar e mover a obra ao mesmo
    -- tempo se enfileiram: quem vier depois vê o que o outro gravou (antes, em READ COMMITTED, as
    -- duas passavam). Ordem de travas oposta → o Postgres pode abortar uma das duas (deadlock), o
    -- que é o resultado seguro.
    IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('purchase_orders', 'purchase_requests') THEN
        IF NEW.project_id IS NOT NULL
           AND ((v_st = 'APROVADO' AND COALESCE(OLD.approval_status, 'RASCUNHO') <> 'APROVADO')
                OR (jsonb_array_length(v_cad) > jsonb_array_length(CASE WHEN jsonb_typeof(OLD.approval_chain) = 'array'
                                                                        THEN OLD.approval_chain ELSE '[]'::jsonb END)
                    AND v_cad -> (jsonb_array_length(v_cad) - 1) ->> 'action' = 'APROVADO')) THEN
            -- (rejeitar continua livre: só o passo APROVADO e o APROVADO final conferem.)
            IF NOT public.fn_alcada_obra_na_org(NEW.project_id, NEW.organization_id) THEN
                RAISE EXCEPTION 'ALCADA_NAO_PERMITE: o item não está na organização da obra — a aprovação é dada na organização da obra.'
                    USING ERRCODE = '42501';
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

-- ── 3. Mover a obra trava os pedidos e as solicitações dela ───────────────────
-- Era SQL STABLE; agora plpgsql VOLATILE para travar (FOR SHARE) as linhas antes de olhar: quem
-- aprova ao mesmo tempo (fn_alcada_aprovar trava o item FOR UPDATE) espera, ou é esperado e vê.
-- Chamada direta: só responde sobre obra de organização do usuário; dentro do gatilho, sempre.
CREATE OR REPLACE FUNCTION public.fn_alcada_obra_tem_aprovacao(p_obra uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
    -- Fora de gatilho (chamada direta), só responde sobre obra das orgs do usuário. Dentro do
    -- gatilho da obra responde sempre: quem consegue gravar a linha pode não ser membro da org dela
    -- (policy antiga "Users can update their own projects", pelo criador) — e a restrição fazia a
    -- trava responder "sem aprovação" justo aí (revisão de 28/11).
    IF pg_trigger_depth() = 0 AND auth.uid() IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.projects p
                        WHERE p.id = p_obra AND p.organization_id IN (SELECT public.minhas_orgs_membro())) THEN
        RETURN false;
    END IF;
    PERFORM 1 FROM public.purchase_orders po WHERE po.project_id = p_obra FOR SHARE;
    PERFORM 1 FROM public.purchase_requests pr WHERE pr.project_id = p_obra FOR SHARE;
    RETURN EXISTS (
               SELECT 1 FROM public.purchase_orders po
                WHERE po.project_id = p_obra
                  AND (po.approval_status = 'APROVADO'
                       OR (jsonb_typeof(po.approval_chain) = 'array' AND jsonb_array_length(po.approval_chain) > 0)))
        OR EXISTS (
               SELECT 1 FROM public.purchase_requests pr
                WHERE pr.project_id = p_obra
                  AND (pr.approval_status = 'APROVADO'
                       OR (jsonb_typeof(pr.approval_chain) = 'array' AND jsonb_array_length(pr.approval_chain) > 0)));
END;
$fn$;

-- SECURITY DEFINER recriada: o REVOKE se repete (o REPLACE manteria o ACL, mas a regra é literal).
REVOKE EXECUTE ON FUNCTION public.fn_alcada_obra_tem_aprovacao(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.fn_alcada_obra_tem_aprovacao(uuid) TO authenticated, service_role;

-- ── 4. A obra fica na organização da empresa dela (pela API) ──────────────────
-- Recriada da viva (md5 conferido no passo 0); muda só a conferência da empresa.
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
       AND COALESCE(current_setting('orcacloud.alcada_servidor', true), '') <> 'on' THEN
        -- Obra com empresa: a organização é a da empresa (projects_sync_org a copia quando a
        -- empresa muda). Mudar só a organização deixava obra e empresa em orgs diferentes, e o
        -- pedido (que nasce na org da empresa) não entrava mais na obra. Empresa que quem escreve
        -- não enxerga (projects_sync_org grava NULL) também cai aqui.
        -- A obra só vai para organização de quem grava (revisão de 28/11): a policy antiga "Users can
        -- update their own projects" deixava o criador pôr a obra em org de que ele não é membro —
        -- aprovar lá por outra conta e trazer de volta.
        IF NOT public.is_superadmin()
           AND (NEW.organization_id IS NULL OR NEW.organization_id NOT IN (SELECT public.minhas_orgs_membro())) THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: a obra só vai para uma organização da qual você é membro.'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.empresa_id IS NOT NULL AND NOT public.fn_alcada_empresa_na_org(NEW.empresa_id, NEW.organization_id) THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: a obra fica na organização da empresa dela — para mudar a obra de organização, troque a empresa da obra.'
                USING ERRCODE = '42501';
        END IF;
        IF public.fn_alcada_obra_tem_aprovacao(NEW.id) THEN
            RAISE EXCEPTION 'ALCADA_NAO_PERMITE: obra com pedido ou solicitação aprovados (ou com aprovação em curso) não muda de organização — a aprovação vale na organização em que foi dada.'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.fn_alcada_guarda_obra() FROM PUBLIC, anon;

-- ── 5. Empresa com obras não muda de organização (pela API) — revisão de 28/11 ──
-- A regra "a obra fica na org da empresa" (passo 4) é do lado da obra; mudar companies.org_id (a
-- RLS deixa o admin) deixava as obras dela fora da org da empresa: pedido novo recusado e o salvar
-- da tela, que manda empresa_id, mudando a obra de org em silêncio. O servidor passa.
CREATE OR REPLACE FUNCTION public.fn_alcada_guarda_empresa()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
BEGIN
    IF NEW.org_id IS DISTINCT FROM OLD.org_id
       AND current_user IN ('authenticated', 'anon')
       AND COALESCE(current_setting('orcacloud.alcada_servidor', true), '') <> 'on'
       AND public.fn_alcada_empresa_tem_obra(OLD.id) THEN
        RAISE EXCEPTION 'ALCADA_NAO_PERMITE: empresa com obras não muda de organização — as obras ficam na organização da empresa.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$fn$;

-- Lido pelo servidor (quem escreve pode não enxergar todas as obras da empresa); uso interno.
CREATE OR REPLACE FUNCTION public.fn_alcada_empresa_tem_obra(p_empresa uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
    IF pg_trigger_depth() = 0 AND auth.uid() IS NOT NULL THEN
        RAISE EXCEPTION 'fn_alcada_empresa_tem_obra é de uso interno.' USING ERRCODE = '42501';
    END IF;
    RETURN EXISTS (SELECT 1 FROM public.projects p WHERE p.empresa_id = p_empresa);
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.fn_alcada_empresa_tem_obra(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.fn_alcada_empresa_tem_obra(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.fn_alcada_guarda_empresa() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_alcada_guarda_empresa ON public.companies;
CREATE TRIGGER trg_alcada_guarda_empresa BEFORE UPDATE OF org_id ON public.companies
    FOR EACH ROW EXECUTE FUNCTION public.fn_alcada_guarda_empresa();

COMMIT;
