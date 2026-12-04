-- =============================================================================
-- Qualidade (SiAC / PBQP-H) — fase 3a: o NÚCLEO (gravar, abrir, decidir, painel, NC).
-- Plano:   docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md (Task 2).
-- Desenho: docs/planos/2026-11-25-qualidade-siac-pbqph.md ("Fase 3a — desenho",
--          com a "Revisão de 04/12", que prevalece).
-- Prova:   scripts/teste-recebimento-fvm.sql (sessão real, BEGIN … ROLLBACK).
-- Consome: aplicar_20271204900000_qualidade_fase3a_estrutura.sql (Task 1 — tabelas
--          purchase_receipt_item_quality / _checks, NF no recibo, NC de recebimento,
--          gatilhos de organização, imutabilidade e decisão).
--
-- O que muda aqui:
--   • _recebimento_registrar_core — RECRIADO (DROP da assinatura antiga + CREATE). Corpo VIVO
--     de aplicar_20271127300200 (md5(prosrc) conferido em 04/12: igual ao arquivo, só CRLF)
--     com os blocos marcados "▼ fase 3a" ACRESCENTADOS, na mesma ordem: autoriza → trava
--     FOR UPDATE → reenvio "já existia" → versão/CONFLICT → status → (fase 3a) reconferência
--     da FVM → grava. Parâmetro novo no FIM, com DEFAULT: p_nota jsonb DEFAULT NULL
--     ({nota_fiscal, sem_nota, sem_nota_justificativa}); cada item de p_itens pode trazer
--     qualidade: [{controlled_item_id, lote, sem_lote, validade, quantidade, ficha_resultado,
--     quantidade_reprovada, destino, problema, respostas: [{checklist_item_id,
--     response_status, notes}]}] — uma entrada por LOTE ("+ outro lote").
--     ⚠️ COMPATIBILIDADE: a Edge `pedido-recebimento` publicada hoje chama o núcleo por NOME
--     de parâmetro (supabase-js rpc), sem p_nota e sem `qualidade` nos itens. Com p_nota no
--     fim e DEFAULT NULL, essa chamada segue resolvendo (PostgREST e SQL), e item sem marca
--     no pedido grava exatamente como antes. Item marcado no pedido (controlledItemId) e
--     chamado sem qualidade é recusado (23514) — é a trava nova, desejada. Pelo LINK, se o
--     material marcado tem ficha, o motivo é o exato "Confira este material pelo app logado
--     ou no computador" (o celular nunca manda a ficha). Status × destino: retido pendente
--     ⇒ 'Parcial'; devolvido fora de 'Parcial' ⇒ divergência 'reprovado' do item (23514).
--   • _recebimento_abrir_de — RECRIADO com p_link boolean DEFAULT false (DROP da assinatura
--     antiga): por item, controlledItemId, material (nome, tem ficha, itens ATIVOS da ficha
--     com critério e método — só a membro do SGQ, e nunca pelo link), ficha_bloqueada (não
--     membro do SGQ) e so_app_logado (link + material com ficha); no pedido, nota_sugerida,
--     materiais_do_sgq e, nas conferências, a NF e os lotes de cada item (para o saldo).
--     recebimento_abrir (logado) e celular_recebimento_abrir (link) — recriados (mesma
--     assinatura), passando p_link.
--   • _recebimento_saldo_do_pedido(p_order) — NOVA: saldo por item em SQL, ESPELHO da regra
--     pura de lib/recebimento.ts (saldoPorItem / "quantidade que conta"). Usada pela decisão.
--   • quality_decidir_retido(p_quality_id, p_destino, p_restricao) — NOVA (tela).
--   • quality_recebimentos_conferidos_do_sgq(p_sgq) — NOVA (painel, materiais).
--   • quality_ncs_do_sgq(p_sgq) — NOVA (aba Não conformidades).
--
-- REGRA #7:
--   Pergunta 1 — nenhuma policy nova nem alterada.
--   Pergunta 2 — quem executa cada função:
--     · _recebimento_registrar_core, _recebimento_abrir_de, _recebimento_saldo_do_pedido:
--       só service_role (a Edge) — REVOKE FROM PUBLIC, anon, authenticated + GRANT
--       service_role. As duas primeiras são DEFINER e autorizam DENTRO
--       (_recebimento_autoriza_de: membro da org do pedido com Compras, não o fornecedor);
--       o material tem de ser do SGQ da organização do pedido (42501). A de saldo é INVOKER
--       (chamada de dentro da decisão, que é DEFINER).
--     · recebimento_abrir: authenticated (auth.uid()); celular_recebimento_abrir: anon e
--       authenticated (token resolvido dentro). ACL reafirmada, igual à de 300300/300400.
--     · quality_decidir_retido: authenticated. DEFINER; autoriza DENTRO: sessão; superadmin
--       (is_superadmin(), como o painel e a lista de NC) ou membro da organização do pedido
--       (organization_id da linha de qualidade IN minhas_orgs_membro()) com
--       canReleaseQualitySystem na organização DONA do material (_qualidade_pode) — 42501.
--     · quality_recebimentos_conferidos_do_sgq / quality_ncs_do_sgq: authenticated. DEFINER;
--       só membro de p_sgq ou superadmin (42501), mesma regra e mesmo filtro de SGQ ATUAL de
--       quality_inspecoes_aprovadas_do_sgq (aplicar_20271126140000). O painel devolve só
--       contagem (material, data, obra em andamento, aceito); a lista de NC devolve o que a
--       aba mostra (origem, material/serviço, fornecedor, obra, status, eficácia) — o membro
--       da Alpa vê as NCs da SPE que aponta para ela sem passar a ler as tabelas da SPE.
--     Todas: SET search_path = public, pg_temp.
--
-- Pré-requisito (guarda no topo): aplicar_20271204900000 (detectada pelas tabelas e colunas
-- que ela cria) e a fase 2 (_qualidade_pode, _qualidade_sgq_da_org).
-- Idempotente: DROP … IF EXISTS da assinatura antiga + CREATE OR REPLACE da nova.
-- Aplicar com `npx supabase db query --linked -f` — nunca `db push`.
-- =============================================================================

SET lock_timeout = '3s';

BEGIN;

-- ── 0. Pré-requisitos ────────────────────────────────────────────────────────
DO $$
BEGIN
    IF to_regclass('public.purchase_receipt_item_quality') IS NULL
       OR to_regclass('public.purchase_receipt_item_checks') IS NULL
       OR to_regprocedure('public.purchase_receipt_item_quality_imutavel()') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'purchase_receipts'
                         AND column_name = 'nota_fiscal')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'non_conformances'
                         AND column_name = 'receipt_quality_id') THEN
        RAISE EXCEPTION 'Aplique antes aplicar_20271204900000_qualidade_fase3a_estrutura.sql (Task 1).';
    END IF;
    IF to_regprocedure('public._qualidade_pode(uuid, text)') IS NULL
       OR to_regprocedure('public._qualidade_sgq_da_org(uuid)') IS NULL
       OR to_regprocedure('public._recebimento_autoriza_de(uuid, uuid)') IS NULL THEN
        RAISE EXCEPTION 'Aplique antes a fase 2 da Qualidade (aplicar_20271126110000 …) e o recebimento novo (aplicar_20271127300200).';
    END IF;
END $$;

-- ── 1. Saldo por item, em SQL ────────────────────────────────────────────────
-- ⚠️ REGRA IRMÃ: lib/recebimento.ts (saldoPorItem e quantidadeQueConta). As duas têm de dizer a
-- mesma coisa — mudou lá, muda aqui (e vice-versa).
--   • Só conferências PARCIAIS contam (Recebido/Divergência fecham o pedido) — como saldoPorItem.
--   • Item casa pelo order_item_index (conferência Parcial nasceu junto com o índice, 27/11 —
--     não há Parcial sem índice; o casamento por código de saldoPorItem é para recibo antigo).
--   • conta  = recebida − devolvida − retida sem decisão (aceito com restrição conta);
--   • retido = retida sem decisão (não conta e NÃO volta ao saldo enquanto não se decide);
--   • saldo  = pedida − (recebida − devolvida) — o devolvido volta a ser saldo (reposição pelo
--     mesmo pedido); o retido pendente fica fora do saldo; nunca negativo.
-- INVOKER: só a decisão do retido (DEFINER) e a Edge (service_role) chamam.
CREATE OR REPLACE FUNCTION public._recebimento_saldo_do_pedido(p_order uuid)
RETURNS TABLE (indice integer, pedida numeric, conta numeric, retido numeric, saldo numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
    WITH itens AS (
        SELECT (t.o - 1)::integer AS indice,
               coalesce(nullif(t.e ->> 'quantity', '')::numeric, 0) AS pedida
          FROM public.purchase_orders po,
               jsonb_array_elements(CASE WHEN jsonb_typeof(po.items) = 'array' THEN po.items ELSE '[]'::jsonb END)
                   WITH ORDINALITY AS t(e, o)
         WHERE po.id = p_order
    ), linhas AS (
        SELECT ri.order_item_index AS indice,
               ri.quantity_received AS recebida,
               coalesce((SELECT sum(q.quantidade_reprovada) FROM public.purchase_receipt_item_quality q
                          WHERE q.receipt_item_id = ri.id AND q.destino = 'devolvido'), 0) AS devolvida,
               coalesce((SELECT sum(q.quantidade_reprovada) FROM public.purchase_receipt_item_quality q
                          WHERE q.receipt_item_id = ri.id AND q.destino = 'retido'), 0) AS retida
          FROM public.purchase_receipts r
          JOIN public.purchase_receipt_items ri ON ri.receipt_id = r.id
         WHERE r.order_id = p_order
           AND r.status = 'Parcial'
           AND ri.order_item_index IS NOT NULL
    )
    SELECT i.indice,
           i.pedida,
           round(coalesce(sum(l.recebida - l.devolvida - l.retida), 0), 6),
           round(coalesce(sum(l.retida), 0), 6),
           greatest(0, round(i.pedida - coalesce(sum(l.recebida - l.devolvida), 0), 6))
      FROM itens i
      LEFT JOIN linhas l ON l.indice = i.indice
     GROUP BY i.indice, i.pedida
     ORDER BY i.indice
$$;

COMMENT ON FUNCTION public._recebimento_saldo_do_pedido(uuid) IS
    'Saldo por item do pedido (conta / retido / saldo) — ESPELHO em SQL de lib/recebimento.ts '
    '(saldoPorItem, quantidadeQueConta). Só service_role. Qualidade SiAC fase 3a (aplicar_20271204910000).';

-- ── 2. Núcleo da gravação (recriado) ─────────────────────────────────────────
DROP FUNCTION IF EXISTS public._recebimento_registrar_core(UUID, UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, JSONB, TEXT);

-- p_itens: [{order_item_index, order_item_code, description, unit, quantity_ordered, quantity_received, issue, notes,
--            ▼ fase 3a: qualidade?: [{controlled_item_id, lote, sem_lote, validade, quantidade, ficha_resultado,
--                                     quantidade_reprovada, destino, problema,
--                                     respostas: [{checklist_item_id, response_status, notes}]}] }]
-- p_divergencias: [{order_item_code, description, unit, issue, quantity, notes}]
--   (a divergência 'reprovado' do devolvido SEM reposição vem daqui, calculada pela Edge com
--    lib/recebimento.ts divergenciasDe — o núcleo grava todas como 'Pendente')
-- ▼ fase 3a: p_nota: {nota_fiscal, sem_nota, sem_nota_justificativa}
-- Devolve {ja_existia, receipt_id, status, status_pedido, versao}.
CREATE OR REPLACE FUNCTION public._recebimento_registrar_core(
    p_ator UUID, p_order UUID, p_receipt UUID, p_versao INTEGER,
    p_status TEXT, p_status_pedido TEXT, p_notas TEXT, p_photo_path TEXT,
    p_itens JSONB, p_divergencias JSONB, p_relatorio JSONB, p_origem TEXT,
    p_nota JSONB DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_po   public.purchase_orders;
    v_rec  public.purchase_receipts;
    -- ▼ fase 3a
    v_org        UUID;
    v_sgq        UUID;
    v_item       JSONB;
    v_pos        BIGINT;
    v_idx        INTEGER;
    v_rotulo     TEXT;
    v_marca_txt  TEXT;
    v_marca      UUID;
    v_lotes      JSONB;
    v_lote       JSONB;
    v_resps      JSONB;
    v_recebida   NUMERIC;
    v_soma       NUMERIC;
    v_qtd_ruim   BOOLEAN;
    v_mat_id     UUID;
    v_mat        public.quality_controlled_items;
    v_resultado  TEXT;
    v_nao_conf   BOOLEAN;
    v_com_ficha  BOOLEAN := false;
    v_nota       TEXT;
    v_sem_nota   BOOLEAN;
    v_justif     TEXT;
    v_item_id    UUID;
    v_q_id       UUID;
    v_tem_ficha  BOOLEAN;
    v_uuid_re    CONSTANT TEXT := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
    -- ▲
BEGIN
    -- ▼ fase 3a: guarda a org do pedido (antes: PERFORM)
    v_org := public._recebimento_autoriza_de(p_ator, p_order);
    -- ▲

    IF p_receipt IS NULL THEN
        RAISE EXCEPTION 'conferência sem identificador' USING ERRCODE = '22023';
    END IF;
    IF p_status NOT IN ('Recebido', 'Divergência', 'Parcial')
       OR p_status_pedido IS DISTINCT FROM (CASE WHEN p_status = 'Parcial' THEN 'Entregue' ELSE p_status END) THEN
        RAISE EXCEPTION 'status da conferência inválido' USING ERRCODE = '22023';
    END IF;
    IF p_origem NOT IN ('APP', 'LINK') THEN
        RAISE EXCEPTION 'origem inválida' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) = 0
       OR jsonb_typeof(coalesce(p_divergencias, '[]'::jsonb)) <> 'array' THEN
        RAISE EXCEPTION 'conferência sem itens' USING ERRCODE = '22023';
    END IF;
    IF p_photo_path IS NOT NULL AND p_photo_path !~ ('^' || p_order::text || '/[^/]+$') THEN
        RAISE EXCEPTION 'foto fora da pasta do pedido' USING ERRCODE = '22023';
    END IF;
    -- ▼ fase 3a
    IF p_nota IS NOT NULL AND jsonb_typeof(p_nota) <> 'object' THEN
        RAISE EXCEPTION 'nota fiscal da conferência inválida' USING ERRCODE = '22023';
    END IF;
    -- ▲

    SELECT * INTO v_po FROM public.purchase_orders WHERE id = p_order FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'pedido não encontrado ou sem permissão' USING ERRCODE = '42501';
    END IF;

    -- Reenvio da MESMA conferência (rede caiu depois de gravar): devolve o que
    -- já existe, ANTES de conferir a versão (que a 1ª gravação já subiu).
    -- (fase 3a: também antes de reconferir e gravar a FVM — o reenvio não duplica ficha,
    --  resposta nem NC.)
    SELECT * INTO v_rec FROM public.purchase_receipts WHERE id = p_receipt;
    IF FOUND THEN
        IF v_rec.order_id <> p_order THEN
            RAISE EXCEPTION 'conferência de outro pedido' USING ERRCODE = '22023';
        END IF;
        RETURN jsonb_build_object('ja_existia', true, 'receipt_id', v_rec.id, 'status', v_rec.status,
                                  'status_pedido', v_po.status, 'versao', coalesce(v_po.version, 0));
    END IF;

    IF coalesce(v_po.version, 0) <> coalesce(p_versao, -1) THEN
        RAISE EXCEPTION 'CONFLICT: Este pedido foi alterado por outra pessoa. Recarregue e tente de novo.' USING ERRCODE = '40001';
    END IF;
    IF NOT public._recebimento_status_recebe(v_po.status, v_po.delivery_method) THEN
        RAISE EXCEPTION 'Este pedido não pode ser conferido no status "%".', v_po.status USING ERRCODE = '22023';
    END IF;

    -- ▼ fase 3a — reconferência da FVM em SQL (a mesma regra que a Edge aplica antes, com
    -- lib/recebimento.ts fichaMaterialCompleta; aqui é a trava, ali é o motivo na tela).
    --   (a) item marcado no PEDIDO (po.items[order_item_index].controlledItemId — pelo índice,
    --       nunca pelo código, que repete) ⇒ toda a quantidade recebida coberta por lotes do
    --       MESMO material;
    --   (b) material com ficha ⇒ cada lote com a ficha completa (todos os itens ATIVOS da
    --       ficha: conforme, ou não se aplica com observação, ou não conforme ⇒ reprovado com
    --       quantidade reprovada, destino e problema), lote ou "a granel"; e no recibo, NF ou
    --       "sem nota fiscal" com justificativa;
    --   (c) pelo LINK, material com ficha é recusado;
    --   (d) o material tem de ser do SGQ da organização do pedido (42501).
    -- Material marcado SEM ficha: grava a marca (lote 'sem_ficha'), não pede nada.
    -- ⚠️ CÓPIA da regra do SGQ fora do banco: a Edge supabase/functions/pedido-recebimento/index.ts
    -- (`fichasDosMateriais`) refaz _qualidade_sgq_da_org como service-role (quality_settings
    -- .sgq_organization_id, senão a própria org) para dar o motivo antes de chamar este núcleo.
    -- Mudou a regra de qual é o SGQ da organização: muda lá também.
    v_sgq      := public._qualidade_sgq_da_org(v_org);
    v_nota     := nullif(btrim(coalesce(p_nota ->> 'nota_fiscal', '')), '');
    v_sem_nota := coalesce((p_nota ->> 'sem_nota')::boolean, false);
    v_justif   := nullif(btrim(coalesce(p_nota ->> 'sem_nota_justificativa', '')), '');
    IF v_sem_nota AND v_justif IS NULL THEN
        RAISE EXCEPTION 'Sem nota fiscal: escreva a justificativa.' USING ERRCODE = '23514';
    END IF;

    FOR v_item, v_pos IN SELECT x.e, x.o FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS x(e, o) LOOP
        v_idx    := (v_item ->> 'order_item_index')::integer;
        -- Índice negativo leria o pedido de trás para frente (jsonb -> -1 = último item).
        IF v_idx < 0 THEN
            RAISE EXCEPTION 'Item % da conferência com posição inválida no pedido.', v_pos USING ERRCODE = '23514';
        END IF;
        v_rotulo := format('item %s%s', coalesce(v_idx + 1, v_pos),
                           coalesce(' (' || nullif(btrim(v_item ->> 'description'), '') || ')', ''));
        v_marca_txt := CASE WHEN v_idx IS NOT NULL AND jsonb_typeof(v_po.items) = 'array'
                            THEN v_po.items -> v_idx ->> 'controlledItemId' END;
        v_marca := CASE WHEN v_marca_txt ~ v_uuid_re THEN v_marca_txt::uuid END;
        v_lotes    := coalesce(v_item -> 'qualidade', '[]'::jsonb);
        v_recebida := coalesce((v_item ->> 'quantity_received')::numeric, 0);
        IF jsonb_typeof(v_lotes) <> 'array' THEN
            RAISE EXCEPTION 'ficha do % inválida', v_rotulo USING ERRCODE = '22023';
        END IF;

        IF jsonb_array_length(v_lotes) = 0 THEN
            IF v_marca IS NOT NULL AND v_recebida > 0 THEN
                -- (c) pelo link o item com ficha vem so_app_logado e sem os itens da ficha — o
                -- celular nunca manda os lotes; o motivo exato tem de aparecer AQUI, não só
                -- quando o cliente manda a ficha preenchida.
                IF p_origem = 'LINK' THEN
                    SELECT m.checklist_template_id IS NOT NULL INTO v_tem_ficha
                      FROM public.quality_controlled_items m WHERE m.id = v_marca;
                    IF coalesce(v_tem_ficha, false) THEN
                        RAISE EXCEPTION 'Confira este material pelo app logado ou no computador' USING ERRCODE = '23514';
                    END IF;
                END IF;
                RAISE EXCEPTION 'Item marcado como material controlado no pedido: confira o % com a ficha do material.', v_rotulo
                    USING ERRCODE = '23514';
            END IF;
            CONTINUE;
        END IF;

        -- Formato conferido ANTES de qualquer cast (id fora do formato = 23514, não 22P02).
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_lotes) l
                    WHERE jsonb_typeof(l) <> 'object' OR coalesce(l ->> 'controlled_item_id', '') !~ v_uuid_re) THEN
            RAISE EXCEPTION 'Material controlado inválido no %.', v_rotulo USING ERRCODE = '23514';
        END IF;
        IF (SELECT count(DISTINCT (l ->> 'controlled_item_id')::uuid) FROM jsonb_array_elements(v_lotes) l) <> 1 THEN
            RAISE EXCEPTION 'Os lotes do % têm de ser de um material controlado só.', v_rotulo USING ERRCODE = '23514';
        END IF;
        v_mat_id := (v_lotes -> 0 ->> 'controlled_item_id')::uuid;
        IF v_marca IS NOT NULL AND v_mat_id <> v_marca THEN
            RAISE EXCEPTION 'Item marcado como material controlado no pedido: o material conferido no % não é o do pedido.', v_rotulo
                USING ERRCODE = '23514';
        END IF;

        SELECT coalesce(sum(coalesce(nullif(l ->> 'quantidade', '')::numeric, 0)), 0),
               coalesce(bool_or(coalesce(nullif(l ->> 'quantidade', '')::numeric, 0) <= 0), false)
          INTO v_soma, v_qtd_ruim
          FROM jsonb_array_elements(v_lotes) l;
        IF v_qtd_ruim THEN
            RAISE EXCEPTION 'Quantidade de lote inválida no %.', v_rotulo USING ERRCODE = '23514';
        END IF;
        IF round(v_soma, 6) <> round(v_recebida, 6) THEN
            IF v_marca IS NOT NULL THEN
                RAISE EXCEPTION 'Item marcado como material controlado no pedido: a ficha tem de cobrir toda a quantidade recebida do % (% de %).',
                    v_rotulo, v_soma, v_recebida USING ERRCODE = '23514';
            END IF;
            RAISE EXCEPTION 'Os lotes do % têm de somar a quantidade recebida (% de %).', v_rotulo, v_soma, v_recebida
                USING ERRCODE = '23514';
        END IF;

        SELECT * INTO v_mat FROM public.quality_controlled_items WHERE id = v_mat_id;
        IF NOT FOUND OR v_mat.tipo <> 'MATERIAL' OR v_sgq IS NULL OR v_mat.organization_id <> v_sgq THEN
            RAISE EXCEPTION 'O material controlado do % não é do sistema da qualidade da organização do pedido.', v_rotulo
                USING ERRCODE = '42501';
        END IF;

        IF v_mat.checklist_template_id IS NULL THEN
            -- Sem ficha: só a marca — nada de resultado, resposta, reprovação ou destino.
            IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_lotes) l
                        WHERE coalesce(nullif(l ->> 'ficha_resultado', ''), 'sem_ficha') <> 'sem_ficha'
                           OR (jsonb_typeof(l -> 'respostas') = 'array' AND jsonb_array_length(l -> 'respostas') > 0)
                           OR nullif(l ->> 'destino', '') IS NOT NULL
                           OR coalesce(nullif(l ->> 'quantidade_reprovada', '')::numeric, 0) <> 0) THEN
                RAISE EXCEPTION 'O material do % não tem ficha de verificação — recarregue a conferência.', v_rotulo
                    USING ERRCODE = '23514';
            END IF;
            CONTINUE;
        END IF;

        -- Com ficha.
        v_com_ficha := true;
        IF p_origem = 'LINK' THEN
            RAISE EXCEPTION 'Confira este material pelo app logado ou no computador' USING ERRCODE = '23514';
        END IF;

        FOR v_lote IN SELECT l FROM jsonb_array_elements(v_lotes) l LOOP
            v_resultado := v_lote ->> 'ficha_resultado';
            IF v_resultado IS NULL OR v_resultado NOT IN ('aprovado', 'reprovado') THEN
                RAISE EXCEPTION 'Preencha a ficha de verificação do %.', v_rotulo USING ERRCODE = '23514';
            END IF;
            IF NOT coalesce((v_lote ->> 'sem_lote')::boolean, false)
               AND nullif(btrim(coalesce(v_lote ->> 'lote', '')), '') IS NULL THEN
                RAISE EXCEPTION 'Informe o lote do % ou marque "A granel, sem lote".', v_rotulo USING ERRCODE = '23514';
            END IF;

            v_resps := coalesce(v_lote -> 'respostas', '[]'::jsonb);
            IF jsonb_typeof(v_resps) <> 'array' THEN
                RAISE EXCEPTION 'respostas da ficha do % inválidas', v_rotulo USING ERRCODE = '22023';
            END IF;
            IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_resps) r
                        WHERE jsonb_typeof(r) <> 'object' OR coalesce(r ->> 'checklist_item_id', '') !~ v_uuid_re) THEN
                RAISE EXCEPTION 'Item da ficha de verificação inválido no %.', v_rotulo USING ERRCODE = '23514';
            END IF;
            -- Respostas = exatamente os itens ATIVOS da ficha, uma vez cada (o gate não se aplica a material).
            -- Comparação como uuid (o texto seria sensível a maiúsculas).
            IF EXISTS (SELECT 1 FROM public.oe_checklist_items ci
                        WHERE ci.template_id = v_mat.checklist_template_id AND ci.ativo
                          AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_resps) r
                                           WHERE (r ->> 'checklist_item_id')::uuid = ci.id))
               OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_resps) r
                           WHERE NOT EXISTS (SELECT 1 FROM public.oe_checklist_items ci
                                              WHERE ci.id = (r ->> 'checklist_item_id')::uuid
                                                AND ci.template_id = v_mat.checklist_template_id
                                                AND ci.ativo))
               OR (SELECT count(*) <> count(DISTINCT (r ->> 'checklist_item_id')::uuid) FROM jsonb_array_elements(v_resps) r) THEN
                RAISE EXCEPTION 'Responda todos os itens da ficha de verificação do %.', v_rotulo USING ERRCODE = '23514';
            END IF;
            IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_resps) r
                        WHERE coalesce(r ->> 'response_status', '') NOT IN ('conforme', 'nao_conforme', 'nao_aplicavel')
                           OR (r ->> 'response_status' = 'nao_aplicavel'
                               AND nullif(btrim(coalesce(r ->> 'notes', '')), '') IS NULL)) THEN
                RAISE EXCEPTION 'Ficha do %: "não se aplica" exige observação.', v_rotulo USING ERRCODE = '23514';
            END IF;

            v_nao_conf := EXISTS (SELECT 1 FROM jsonb_array_elements(v_resps) r WHERE r ->> 'response_status' = 'nao_conforme');
            IF v_nao_conf <> (v_resultado = 'reprovado') THEN
                RAISE EXCEPTION 'O resultado da ficha do % não confere com as respostas.', v_rotulo USING ERRCODE = '23514';
            END IF;
            IF v_resultado = 'reprovado' AND (
                   coalesce(nullif(v_lote ->> 'quantidade_reprovada', '')::numeric, 0) <= 0
                OR nullif(v_lote ->> 'quantidade_reprovada', '')::numeric > nullif(v_lote ->> 'quantidade', '')::numeric
                OR coalesce(v_lote ->> 'destino', '') NOT IN ('devolvido', 'retido')
                OR nullif(btrim(coalesce(v_lote ->> 'problema', '')), '') IS NULL) THEN
                RAISE EXCEPTION 'Item não conforme no %: informe a quantidade reprovada (até a do lote), o destino (Devolvido ou Retido aguardando decisão) e o problema.', v_rotulo
                    USING ERRCODE = '23514';
            END IF;
            IF v_resultado = 'aprovado' AND (
                   nullif(v_lote ->> 'destino', '') IS NOT NULL
                OR coalesce(nullif(v_lote ->> 'quantidade_reprovada', '')::numeric, 0) <> 0) THEN
                RAISE EXCEPTION 'Ficha aprovada no % não tem quantidade reprovada nem destino.', v_rotulo USING ERRCODE = '23514';
            END IF;
        END LOOP;

        -- Status × destino (regra irmã: lib/recebimento.ts statusDoRecebimento/divergenciasDe):
        -- retido pendente ⇒ conferência Parcial; devolvido sem "a reposição vem depois" (status
        -- ≠ Parcial) ⇒ a divergência 'reprovado' do item tem de vir em p_divergencias (a
        -- divergências não têm índice: casa pelo código do item).
        IF p_status IS DISTINCT FROM 'Parcial'
           AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_lotes) l WHERE l ->> 'destino' = 'retido') THEN
            RAISE EXCEPTION 'Material retido aguardando decisão no %: a conferência fica Parcial.', v_rotulo
                USING ERRCODE = '23514';
        END IF;
        IF p_status IS DISTINCT FROM 'Parcial'
           AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_lotes) l WHERE l ->> 'destino' = 'devolvido')
           AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_divergencias, '[]'::jsonb)) d
                            WHERE d ->> 'issue' = 'reprovado'
                              AND (d ->> 'order_item_code') IS NOT DISTINCT FROM (v_item ->> 'order_item_code')) THEN
            RAISE EXCEPTION 'Material devolvido no % sem reposição: registre a divergência "reprovado" do item.', v_rotulo
                USING ERRCODE = '23514';
        END IF;
    END LOOP;

    IF v_com_ficha AND v_nota IS NULL AND NOT v_sem_nota THEN
        RAISE EXCEPTION 'Informe o número da nota fiscal ou marque "Sem nota fiscal" com a justificativa.' USING ERRCODE = '23514';
    END IF;
    -- ▲

    INSERT INTO public.purchase_receipts (id, order_id, status, notes, photo_path, received_by, origem,
                                          -- ▼ fase 3a
                                          nota_fiscal, sem_nota, sem_nota_justificativa)
    VALUES (p_receipt, p_order, p_status, nullif(btrim(coalesce(p_notas, '')), ''), p_photo_path, p_ator, p_origem,
            v_nota, v_sem_nota, v_justif);

    -- ▼ fase 3a: item a item (antes: um INSERT … SELECT) — cada item leva as suas linhas de
    -- qualidade (uma por lote), as respostas (com a cópia congelada do item da ficha) e, por
    -- lote reprovado, a NC. organization_id da linha de qualidade e organização/fornecedor/
    -- material da NC são gravados pelos GATILHOS da Task 1 (o que viesse aqui seria ignorado).
    -- O autor do histórico da NC (sem sessão: a Edge roda como service_role) = p_ator.
    PERFORM set_config('qualidade.ator', p_ator::text, true);
    FOR v_item IN SELECT e FROM jsonb_array_elements(p_itens) e LOOP
        INSERT INTO public.purchase_receipt_items
               (receipt_id, order_item_index, order_item_code, description, unit, quantity_ordered, quantity_received, issue, notes)
        VALUES (p_receipt, (v_item ->> 'order_item_index')::int, v_item ->> 'order_item_code', v_item ->> 'description', v_item ->> 'unit',
                (v_item ->> 'quantity_ordered')::numeric, (v_item ->> 'quantity_received')::numeric,
                nullif(v_item ->> 'issue', ''), nullif(v_item ->> 'notes', ''))
        RETURNING id INTO v_item_id;

        FOR v_lote IN SELECT l FROM jsonb_array_elements(coalesce(v_item -> 'qualidade', '[]'::jsonb)) l LOOP
            INSERT INTO public.purchase_receipt_item_quality
                   (receipt_item_id, controlled_item_id, lote, sem_lote, validade, quantidade, ficha_resultado,
                    quantidade_reprovada, destino, problema, procedimento_revisao, respondido_por)
            SELECT v_item_id, m.id,
                   nullif(btrim(coalesce(v_lote ->> 'lote', '')), ''),
                   coalesce((v_lote ->> 'sem_lote')::boolean, false),
                   nullif(v_lote ->> 'validade', '')::date,
                   (v_lote ->> 'quantidade')::numeric,
                   CASE WHEN m.checklist_template_id IS NULL THEN 'sem_ficha' ELSE v_lote ->> 'ficha_resultado' END,
                   coalesce(nullif(v_lote ->> 'quantidade_reprovada', '')::numeric, 0),
                   nullif(v_lote ->> 'destino', ''),
                   nullif(btrim(coalesce(v_lote ->> 'problema', '')), ''),
                   (SELECT d.revisao FROM public.opura_documents d WHERE d.id = m.procedure_document_id),
                   p_ator
              FROM public.quality_controlled_items m
             WHERE m.id = (v_lote ->> 'controlled_item_id')::uuid
            RETURNING id INTO v_q_id;

            INSERT INTO public.purchase_receipt_item_checks
                   (quality_id, checklist_item_id, response_status, notes, item_descricao, item_criterio, item_metodo)
            SELECT v_q_id, ci.id, r ->> 'response_status', nullif(btrim(coalesce(r ->> 'notes', '')), ''),
                   ci.description, ci.criterio, ci.metodo
              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_lote -> 'respostas') = 'array'
                                             THEN v_lote -> 'respostas' ELSE '[]'::jsonb END) r
              JOIN public.oe_checklist_items ci ON ci.id = (r ->> 'checklist_item_id')::uuid;

            IF v_lote ->> 'ficha_resultado' = 'reprovado' THEN
                INSERT INTO public.non_conformances (description, severity, receipt_quality_id)
                VALUES (btrim(v_lote ->> 'problema'), 'moderate', v_q_id);
            END IF;
        END LOOP;
    END LOOP;
    PERFORM set_config('qualidade.ator', '', true);
    -- ▲

    INSERT INTO public.purchase_discrepancies
           (order_id, receipt_id, order_item_code, description, unit, issue, quantity, notes, status)
    SELECT p_order, p_receipt, d ->> 'order_item_code', d ->> 'description', d ->> 'unit',
           d ->> 'issue', (d ->> 'quantity')::numeric, nullif(d ->> 'notes', ''), 'Pendente'
      FROM jsonb_array_elements(coalesce(p_divergencias, '[]'::jsonb)) d;

    UPDATE public.purchase_orders
       SET status               = p_status_pedido,
           status_updated_at    = now(),
           received_at          = coalesce(received_at, now()),
           actual_delivery_date = coalesce(actual_delivery_date, current_date),
           receipt_notes        = nullif(btrim(coalesce(p_notas, '')), ''),
           receipt_photo_path   = coalesce(p_photo_path, receipt_photo_path),
           discrepancy_report   = coalesce(p_relatorio, discrepancy_report),
           version              = coalesce(p_versao, 0) + 1,
           updated_at           = now()
     WHERE id = p_order;

    RETURN jsonb_build_object('ja_existia', false, 'receipt_id', p_receipt, 'status', p_status,
                              'status_pedido', p_status_pedido, 'versao', coalesce(p_versao, 0) + 1);
END;
$$;

-- ── 3. Leitura do pedido para conferir (recriada) ────────────────────────────
DROP FUNCTION IF EXISTS public._recebimento_abrir_de(UUID, UUID);

-- Corpo VIVO de aplicar_20271127300300 (md5 conferido em 04/12) + blocos "▼ fase 3a".
-- p_link: chamada pelo link do celular (celular_recebimento_abrir) — item com ficha vem com
-- so_app_logado: true e sem os itens da ficha (a conferência dele é pelo app logado).
CREATE OR REPLACE FUNCTION public._recebimento_abrir_de(p_user UUID, p_order UUID, p_link BOOLEAN DEFAULT false)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_org UUID;
    v_po  public.purchase_orders;
    v_fob BOOLEAN;
    -- ▼ fase 3a
    v_sgq        UUID;
    v_membro_sgq BOOLEAN;
    v_bloqueio   TEXT;
    v_mats       JSONB;
    -- ▲
BEGIN
    v_org := public._recebimento_autoriza_de(p_user, p_order);
    SELECT * INTO v_po FROM public.purchase_orders WHERE id = p_order;
    v_fob := public.fn_pedido_eh_fob(v_po.delivery_method);

    -- ▼ fase 3a: materiais do SGQ da organização do pedido (lista para marcar/sugerir + os
    -- marcados no pedido, mesmo arquivados). Os itens da ficha só para membro do SGQ, e
    -- nunca pelo link; quem não é membro vê o motivo (ficha_bloqueada).
    v_sgq := public._qualidade_sgq_da_org(v_org);
    v_membro_sgq := v_sgq IS NOT NULL AND public.is_org_member_de(p_user, v_sgq);
    v_bloqueio := CASE WHEN v_sgq IS NOT NULL AND NOT v_membro_sgq THEN
                      'A ficha é do sistema da qualidade da '
                      || coalesce((SELECT o.name FROM public.organizations o WHERE o.id = v_sgq), 'organização')
                      || ' — peça acesso a ela' END;
    SELECT coalesce(jsonb_object_agg(m.id::text, jsonb_build_object(
               'id',        m.id,
               'nome',      m.nome,
               'ativo',     m.situacao = 'ATIVO',
               'tem_ficha', m.checklist_template_id IS NOT NULL,
               'codigos',   (SELECT coalesce(jsonb_agg(c.item_code ORDER BY c.item_code), '[]'::jsonb)
                               FROM public.quality_controlled_item_codes c WHERE c.item_id = m.id),
               'ficha',     CASE WHEN m.checklist_template_id IS NOT NULL AND v_membro_sgq AND NOT p_link THEN
                                (SELECT coalesce(jsonb_agg(jsonb_build_object(
                                            'id',          ci.id,
                                            'descricao',   ci.description,
                                            'criterio',    ci.criterio,
                                            'metodo',      ci.metodo,
                                            'obrigatorio', ci.required)
                                        ORDER BY ci.sort_order, ci.id), '[]'::jsonb)
                                   FROM public.oe_checklist_items ci
                                  WHERE ci.template_id = m.checklist_template_id AND ci.ativo)
                            END)), '{}'::jsonb)
      INTO v_mats
      FROM public.quality_controlled_items m
     WHERE m.organization_id = v_sgq
       AND m.tipo = 'MATERIAL'
       AND (m.situacao = 'ATIVO'
            OR m.id::text IN (SELECT e ->> 'controlledItemId'
                                FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_po.items) = 'array'
                                                               THEN v_po.items ELSE '[]'::jsonb END) e));
    -- ▲

    RETURN jsonb_build_object(
        'id',          v_po.id,
        'numero',      v_po.number,
        'org_id',      v_org,
        'org_nome',    (SELECT o.name FROM public.organizations o WHERE o.id = v_org),
        'obra',        (SELECT p.name FROM public.projects p WHERE p.id = v_po.project_id),
        'fornecedor',  (SELECT s.name FROM public.suppliers s WHERE s.id = v_po.supplier_id),
        'status',      v_po.status,
        'fob',         v_fob,
        'previsao',    v_po.delivery_date,
        'versao',      coalesce(v_po.version, 0),
        'notas_recebimento', v_po.receipt_notes,
        'data_retirada', v_po.actual_delivery_date,
        'retirado_por', (SELECT jsonb_build_object('id', e.id, 'nome', e.name) FROM public.employees e
                          WHERE e.id = v_po.retirado_por_employee_id),
        -- ▼ fase 3a
        'sgq_id',          v_sgq,
        'ficha_bloqueada', v_bloqueio,
        -- número da NF (posições 26–34 da chave de acesso) da NF-e ligada ao pedido
        'nota_sugerida',   (SELECT substr(n.access_key, 26, 9) FROM public.nfe_invoices n
                             WHERE n.purchase_order_id = v_po.id
                             ORDER BY n.issue_date DESC NULLS LAST, n.created_at DESC NULLS LAST, n.id LIMIT 1),
        'materiais_do_sgq', (SELECT coalesce(jsonb_agg(x.v ORDER BY x.v ->> 'nome', x.k), '[]'::jsonb)
                               FROM jsonb_each(v_mats) AS x(k, v)
                              WHERE (x.v ->> 'ativo')::boolean),
        -- ▲
        -- Itens do pedido, na ordem (o índice é a chave da conferência).
        'itens', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                         'indice',      t.o - 1,
                         'code',        t.e ->> 'code',
                         'description', t.e ->> 'description',
                         'unit',        t.e ->> 'unit',
                         'quantity',    coalesce(nullif(t.e ->> 'quantity', '')::numeric, 0),
                         -- ▼ fase 3a
                         'controlledItemId', nullif(t.e ->> 'controlledItemId', ''),
                         'material',         v_mats -> (t.e ->> 'controlledItemId'),
                         'ficha_bloqueada',  CASE WHEN coalesce((v_mats -> (t.e ->> 'controlledItemId') ->> 'tem_ficha')::boolean, false)
                                                  THEN v_bloqueio END,
                         'so_app_logado',    p_link AND coalesce((v_mats -> (t.e ->> 'controlledItemId') ->> 'tem_ficha')::boolean, false))
                         -- ▲
                     ORDER BY t.o), '[]'::jsonb)
                    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_po.items) = 'array' THEN v_po.items ELSE '[]'::jsonb END)
                         WITH ORDINALITY AS t(e, o)),
        -- Quem pode retirar (FOB que ainda pode ser retirado): autorizados primeiro.
        'colaboradores', CASE WHEN v_fob AND v_po.status IN ('Enviado', 'Confirmado', 'Separação', 'Em Trânsito') THEN
                     (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.name, 'cargo', e.role,
                                    'autorizado', a.employee_id IS NOT NULL)
                                ORDER BY (a.employee_id IS NULL), e.name, e.id), '[]'::jsonb)
                        FROM public.employees e
                        LEFT JOIN public.purchase_order_retirada_autorizados a
                               ON a.purchase_order_id = v_po.id AND a.employee_id = e.id
                       WHERE e.status = 'ATIVO'
                         AND (e.org_id = v_org
                              OR e.id IN (SELECT s.employee_id FROM public.employee_org_shares s WHERE s.target_org_id = v_org)))
                     ELSE '[]'::jsonb END,
        'conferencias', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                         'id',          r.id,
                         'status',      r.status,
                         'recebido_em', r.received_at,
                         'notas',       r.notes,
                         'foto',        r.photo_path,
                         'origem',      r.origem,
                         -- ▼ fase 3a
                         'nota_fiscal', r.nota_fiscal,
                         'sem_nota',    r.sem_nota,
                         'sem_nota_justificativa', r.sem_nota_justificativa,
                         -- ▲
                         'recebido_por', coalesce(
                             (SELECT pr.name FROM public.profiles pr WHERE pr.id = r.received_by),
                             (SELECT u.email FROM auth.users u WHERE u.id = r.received_by)),
                         'itens', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                                          'indice',      i.order_item_index,
                                          'code',        i.order_item_code,
                                          'description', i.description,
                                          'unit',        i.unit,
                                          'pedida',      i.quantity_ordered,
                                          'recebida',    i.quantity_received,
                                          'problema',    i.issue,
                                          'obs',         i.notes,
                                          -- ▼ fase 3a: os lotes (FVM) do item — para o saldo e a leitura
                                          'lotes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                                                           'id',                   q.id,
                                                           'controlled_item_id',   q.controlled_item_id,
                                                           'material',             (SELECT m.nome FROM public.quality_controlled_items m
                                                                                     WHERE m.id = q.controlled_item_id),
                                                           'lote',                 q.lote,
                                                           'sem_lote',             q.sem_lote,
                                                           'validade',             q.validade,
                                                           'quantidade',           q.quantidade,
                                                           'ficha_resultado',      q.ficha_resultado,
                                                           'quantidade_reprovada', q.quantidade_reprovada,
                                                           'destino',              q.destino,
                                                           'problema',             q.problema,
                                                           'restricao',            q.restricao,
                                                           'decidido_em',          q.decidido_em)
                                                       ORDER BY q.created_at, q.id), '[]'::jsonb)
                                                      FROM public.purchase_receipt_item_quality q
                                                     WHERE q.receipt_item_id = i.id))
                                          -- ▲
                                      ORDER BY i.order_item_index NULLS LAST, i.created_at, i.id), '[]'::jsonb)
                                     FROM public.purchase_receipt_items i WHERE i.receipt_id = r.id))
                     ORDER BY r.received_at, r.created_at), '[]'::jsonb)
                    FROM public.purchase_receipts r WHERE r.order_id = v_po.id),
        'divergencias', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                         'id', d.id, 'description', d.description, 'unit', d.unit, 'issue', d.issue,
                         'quantity', d.quantity, 'status', d.status, 'notes', d.notes,
                         'resolucao', d.resolution_notes, 'resposta_fornecedor', d.supplier_response)
                     ORDER BY d.created_at, d.id), '[]'::jsonb)
                    FROM public.purchase_discrepancies d WHERE d.order_id = v_po.id),
        'documentos', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                         'id', d.id, 'categoria', d.categoria, 'descricao', d.descricao, 'arquivo', d.file_name,
                         'path', d.file_path, 'mime', d.mime_type, 'lado', d.enviado_por_lado,
                         'enviado_por', d.enviado_por, 'criado_em', d.created_at)
                     ORDER BY d.created_at DESC, d.id), '[]'::jsonb)
                    FROM public.purchase_order_documents d WHERE d.order_id = v_po.id)
    );
END;
$$;

-- App logado (corpo vivo de 300300; passa p_link = false).
CREATE OR REPLACE FUNCTION public.recebimento_abrir(p_order UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'sessão expirada' USING ERRCODE = '42501';
    END IF;
    RETURN public._recebimento_abrir_de(auth.uid(), p_order, false);
END;
$$;

-- Link do celular (corpo vivo de 300400; passa p_link = true).
CREATE OR REPLACE FUNCTION public.celular_recebimento_abrir(p_token TEXT, p_order UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID;
BEGIN
    SELECT r.user_id INTO v_user FROM public._mobile_link_resolver(p_token) r;
    RETURN public._recebimento_abrir_de(v_user, p_order, true);
END;
$$;

-- ── 4. Decisão do material retido ────────────────────────────────────────────
-- devolvido: com o pedido 'Entregue' (aberto) a quantidade vira saldo (reposição pelo mesmo
--   pedido); com o pedido já fechado, nasce divergência 'reprovado' / 'Pendente'.
-- aceito_restricao: passa a contar, com a restrição registrada.
-- Decisão que zera o saldo e não deixa retido pendente fecha o pedido 'Entregue' como
-- 'Recebido' (versão +1) — a tela chama depois os efeitos de services/pedidoStatusEfeitos.ts.
-- decidido_por/em: gravados pelo gatilho da Task 1 (auth.uid()).
CREATE OR REPLACE FUNCTION public.quality_decidir_retido(p_quality_id uuid, p_destino text, p_restricao text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid     uuid := auth.uid();
    v_super   boolean := public.is_superadmin();
    v_order   uuid;
    v_org     uuid;
    v_mat_org uuid;
    v_po      public.purchase_orders;
    v_q       public.purchase_receipt_item_quality;
    v_ri      public.purchase_receipt_items;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'sessão expirada' USING ERRCODE = '42501';
    END IF;
    IF p_destino IS NULL OR p_destino NOT IN ('devolvido', 'aceito_restricao') THEN
        RAISE EXCEPTION 'Decisão inválida: Devolver ou Aceitar com restrição.' USING ERRCODE = '22023';
    END IF;

    SELECT r.order_id, q.organization_id, m.organization_id
      INTO v_order, v_org, v_mat_org
      FROM public.purchase_receipt_item_quality q
      JOIN public.purchase_receipt_items i      ON i.id = q.receipt_item_id
      JOIN public.purchase_receipts r           ON r.id = i.receipt_id
      JOIN public.quality_controlled_items m    ON m.id = q.controlled_item_id
     WHERE q.id = p_quality_id;
    -- Membro da organização do pedido (a linha de qualidade guarda a organização do pedido), ou
    -- superadmin (o mesmo is_superadmin() do painel e da lista de NC).
    IF NOT FOUND OR NOT (v_super OR COALESCE(v_org IN (SELECT public.minhas_orgs_membro()), false)) THEN
        RAISE EXCEPTION 'Material não encontrado ou sem permissão.' USING ERRCODE = '42501';
    END IF;
    -- A mesma permissão de "Aprovar inspeção", na organização DONA do material (o SGQ).
    IF NOT v_super AND NOT public._qualidade_pode(v_mat_org, 'canReleaseQualitySystem') THEN
        RAISE EXCEPTION 'Sem permissão para decidir o material retido — é preciso liberar no sistema da qualidade.'
            USING ERRCODE = '42501';
    END IF;
    IF p_destino = 'aceito_restricao' AND btrim(coalesce(p_restricao, '')) = '' THEN
        RAISE EXCEPTION 'Escreva a restrição para aceitar o material.' USING ERRCODE = '23514';
    END IF;

    -- Trava: o pedido primeiro (mesma ordem do núcleo do recebimento), depois a linha.
    SELECT * INTO v_po FROM public.purchase_orders WHERE id = v_order FOR UPDATE;
    SELECT * INTO v_q  FROM public.purchase_receipt_item_quality WHERE id = p_quality_id FOR UPDATE;
    IF v_q.destino IS DISTINCT FROM 'retido' THEN
        RAISE EXCEPTION 'Este material já foi decidido.' USING ERRCODE = '22023';
    END IF;

    PERFORM set_config('qualidade.via_rpc', 'on', true);
    PERFORM set_config('qualidade.ator', v_uid::text, true);
    UPDATE public.purchase_receipt_item_quality
       SET destino   = p_destino,
           restricao = CASE WHEN p_destino = 'aceito_restricao' THEN btrim(p_restricao) ELSE restricao END
     WHERE id = p_quality_id;
    PERFORM set_config('qualidade.via_rpc', '', true);
    PERFORM set_config('qualidade.ator', '', true);

    IF p_destino = 'devolvido' AND v_po.status IS DISTINCT FROM 'Entregue' THEN
        SELECT * INTO v_ri FROM public.purchase_receipt_items WHERE id = v_q.receipt_item_id;
        INSERT INTO public.purchase_discrepancies
               (order_id, receipt_id, order_item_code, description, unit, issue, quantity, notes, status)
        VALUES (v_order, v_ri.receipt_id, v_ri.order_item_code, v_ri.description, v_ri.unit,
                'reprovado', v_q.quantidade_reprovada, v_q.problema, 'Pendente');
    END IF;

    -- Saldo zerou e não há retido pendente no pedido → Recebido (regra irmã: lib/recebimento.ts,
    -- espelhada em _recebimento_saldo_do_pedido).
    IF v_po.status = 'Entregue'
       AND NOT EXISTS (SELECT 1 FROM public.purchase_receipt_item_quality q
                         JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
                         JOIN public.purchase_receipts r      ON r.id = i.receipt_id
                        WHERE r.order_id = v_order AND q.destino = 'retido')
       AND NOT EXISTS (SELECT 1 FROM public._recebimento_saldo_do_pedido(v_order) s WHERE s.saldo > 0) THEN
        UPDATE public.purchase_orders
           SET status            = 'Recebido',
               status_updated_at = now(),
               version           = coalesce(version, 0) + 1,
               updated_at        = now()
         WHERE id = v_order;
    END IF;
END;
$$;

COMMENT ON FUNCTION public.quality_decidir_retido(uuid, text, text) IS
    'Decide o material retido no recebimento (devolvido | aceito_restricao), uma vez. Superadmin, ou membro da '
    'organização do pedido com canReleaseQualitySystem na organização dona do material; senão 42501. Já decidido → 22023. '
    'Fecha o pedido Entregue como Recebido quando o saldo zera sem retido pendente. Migration aplicar_20271204910000.';

-- ── 5. Painel: recebimentos conferidos com ficha, do SGQ ─────────────────────
-- Mesma autorização e mesmo filtro de SGQ ATUAL de quality_inspecoes_aprovadas_do_sgq
-- (aplicar_20271126140000): a organização do PEDIDO (linha de qualidade) tem hoje p_sgq como SGQ.
-- Só lotes com ficha (sem_ficha não é registro); aceito = aprovado ou aceito com restrição.
-- Só contagem — sem nome, sem id de pedido nem de recibo.
CREATE OR REPLACE FUNCTION public.quality_recebimentos_conferidos_do_sgq(p_sgq uuid)
RETURNS TABLE (
    controlled_item_id uuid,
    conferido_em       timestamptz,
    obra_em_andamento  boolean,
    aceito             boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NOT (public.is_superadmin()
            OR COALESCE(p_sgq IN (SELECT public.minhas_orgs_membro()), false)) THEN
        RAISE EXCEPTION 'Sem acesso ao sistema da qualidade desta organização.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT q.controlled_item_id,
           r.received_at,
           COALESCE(p.settings ->> 'obraStatus' = 'Em andamento', false),
           (q.ficha_resultado = 'aprovado' OR q.destino = 'aceito_restricao')
      FROM public.purchase_receipt_item_quality q
      JOIN public.quality_controlled_items i ON i.id = q.controlled_item_id
      JOIN public.purchase_receipt_items ri  ON ri.id = q.receipt_item_id
      JOIN public.purchase_receipts r        ON r.id = ri.receipt_id
      JOIN public.purchase_orders po         ON po.id = r.order_id
      LEFT JOIN public.projects p            ON p.id = po.project_id
     WHERE q.ficha_resultado <> 'sem_ficha'
       AND i.organization_id = p_sgq
       -- SGQ ATUAL da organização do pedido (sem linha = ela mesma).
       AND COALESCE((SELECT s.sgq_organization_id FROM public.quality_settings s
                      WHERE s.organization_id = q.organization_id), q.organization_id) = p_sgq;
END
$$;

COMMENT ON FUNCTION public.quality_recebimentos_conferidos_do_sgq(uuid) IS
    'Painel da Qualidade (SiAC): lotes conferidos com ficha de material do SGQ p_sgq, das organizações cujo '
    'SGQ atual é p_sgq — só contagem (material, data, obra em andamento, aceito). Só membro de p_sgq ou '
    'superadmin; senão 42501. Migration aplicar_20271204910000.';

-- ── 6. Lista de NC do SGQ (OE e recebimento) ─────────────────────────────────
-- NC das OEs e dos recebimentos das organizações cujo SGQ ATUAL é p_sgq (a própria e as SPEs
-- que apontam para ela). Só membro de p_sgq ou superadmin (após a #824 o cliente não lê
-- projects de outra org — por isso a obra vem daqui). Tratar continua pela RLS da NC.
CREATE OR REPLACE FUNCTION public.quality_ncs_do_sgq(p_sgq uuid)
RETURNS TABLE (
    id                   uuid,
    origem               text,
    work_order_id        uuid,
    receipt_quality_id   uuid,
    organization_id      uuid,
    organizacao          text,
    controlled_item_id   uuid,
    item_nome            text,
    item_tipo            text,
    fornecedor           text,
    obra                 text,
    pedido_numero        text,
    description          text,
    severity             text,
    status               text,
    eficacia             text,
    created_at           timestamptz,
    closed_at            timestamptz,
    destino              text,
    quantidade_reprovada numeric,
    restricao            text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NOT (public.is_superadmin()
            OR COALESCE(p_sgq IN (SELECT public.minhas_orgs_membro()), false)) THEN
        RAISE EXCEPTION 'Sem acesso ao sistema da qualidade desta organização.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT nc.id, 'OE'::text, nc.work_order_id, NULL::uuid, wo.org_id, o.name::text,
           nc.controlled_item_id, ci.nome::text, ci.tipo::text,
           NULL::text, p.name::text, NULL::text,
           nc.description, nc.severity, nc.status, nc.eficacia, nc.created_at, nc.closed_at,
           NULL::text, NULL::numeric, NULL::text
      FROM public.non_conformances nc
      JOIN public.work_orders wo                 ON wo.id = nc.work_order_id
      LEFT JOIN public.organizations o           ON o.id = wo.org_id
      LEFT JOIN public.quality_controlled_items ci ON ci.id = nc.controlled_item_id
      LEFT JOIN public.projects p                ON p.id = wo.project_id
     WHERE nc.work_order_id IS NOT NULL
       AND COALESCE((SELECT s.sgq_organization_id FROM public.quality_settings s
                      WHERE s.organization_id = wo.org_id), wo.org_id) = p_sgq
    UNION ALL
    SELECT nc.id, 'RECEBIMENTO'::text, NULL::uuid, nc.receipt_quality_id, nc.organization_id, o.name::text,
           nc.controlled_item_id, ci.nome::text, ci.tipo::text,
           sup.name::text, p.name::text, po.number::text,
           nc.description, nc.severity, nc.status, nc.eficacia, nc.created_at, nc.closed_at,
           q.destino, q.quantidade_reprovada, q.restricao
      FROM public.non_conformances nc
      JOIN public.purchase_receipt_item_quality q ON q.id = nc.receipt_quality_id
      JOIN public.purchase_receipt_items ri        ON ri.id = q.receipt_item_id
      JOIN public.purchase_receipts r              ON r.id = ri.receipt_id
      JOIN public.purchase_orders po               ON po.id = r.order_id
      LEFT JOIN public.organizations o             ON o.id = nc.organization_id
      LEFT JOIN public.quality_controlled_items ci ON ci.id = nc.controlled_item_id
      LEFT JOIN public.suppliers sup               ON sup.id = nc.supplier_id
      LEFT JOIN public.projects p                  ON p.id = po.project_id
     WHERE nc.receipt_quality_id IS NOT NULL
       AND COALESCE((SELECT s.sgq_organization_id FROM public.quality_settings s
                      WHERE s.organization_id = nc.organization_id), nc.organization_id) = p_sgq;
END
$$;

COMMENT ON FUNCTION public.quality_ncs_do_sgq(uuid) IS
    'Aba Não conformidades da Qualidade (SiAC): NC de OE e de recebimento das organizações cujo SGQ atual é '
    'p_sgq, com origem, material/serviço, fornecedor, obra, status e eficácia. Só membro de p_sgq ou '
    'superadmin; senão 42501. Migration aplicar_20271204910000.';

-- ── 7. ACL (REGRA #7) ────────────────────────────────────────────────────────
-- Núcleos: só service_role (a Edge).
REVOKE EXECUTE ON FUNCTION public._recebimento_registrar_core(UUID, UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, JSONB, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public._recebimento_registrar_core(UUID, UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, JSONB, TEXT, JSONB) TO service_role;
REVOKE EXECUTE ON FUNCTION public._recebimento_abrir_de(UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public._recebimento_abrir_de(UUID, UUID, BOOLEAN) TO service_role;
REVOKE EXECUTE ON FUNCTION public._recebimento_saldo_do_pedido(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public._recebimento_saldo_do_pedido(uuid) TO service_role;
-- Wrappers de leitura: CREATE OR REPLACE mantém a ACL; reafirmada igual à de 300300/300400.
REVOKE EXECUTE ON FUNCTION public.recebimento_abrir(UUID) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.recebimento_abrir(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.celular_recebimento_abrir(TEXT, UUID) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.celular_recebimento_abrir(TEXT, UUID) TO anon, authenticated;
-- RPCs da tela: authenticated (autorizam dentro).
REVOKE EXECUTE ON FUNCTION public.quality_decidir_retido(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.quality_decidir_retido(uuid, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.quality_recebimentos_conferidos_do_sgq(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.quality_recebimentos_conferidos_do_sgq(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.quality_ncs_do_sgq(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.quality_ncs_do_sgq(uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
