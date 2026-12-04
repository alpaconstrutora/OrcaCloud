-- =============================================================================
-- Qualidade (SiAC / PBQP-H) — fase 3a: estrutura (FVM no recebimento, lote, NF,
-- NC de recebimento).
-- Plano:   docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md (Task 1).
-- Desenho: docs/planos/2026-11-25-qualidade-siac-pbqph.md ("Fase 3a — desenho",
--          com a "Revisão de 04/12", que prevalece).
-- Prova:   scripts/teste-qualidade-fase3a-estrutura.sql (sessão real, BEGIN … ROLLBACK).
--
-- O que nasce / muda aqui (só estrutura — quem GRAVA é o núcleo do recebimento,
-- `_recebimento_registrar_core`, recriado na Task 2):
--   • purchase_receipts: nota_fiscal, sem_nota, sem_nota_justificativa (CHECK: "sem nota"
--     exige justificativa).
--   • purchase_receipt_items.issue e purchase_discrepancies.issue aceitam 'reprovado'.
--   • purchase_receipt_item_quality — a ficha de verificação de material (FVM), UMA LINHA
--     POR LOTE do item do recibo ("+ outro lote" = outra linha): material controlado, lote
--     (ou "a granel, sem lote"), validade, quantidade do lote, resultado, quantidade
--     reprovada, destino (devolvido / retido / aceito com restrição), problema, restrição,
--     decisão do retido, revisão do procedimento, quem respondeu, e organization_id (a do
--     pedido, gravada pelo banco — base da RLS por conjunto).
--   • purchase_receipt_item_checks — as respostas da ficha, com a cópia congelada do item
--     verificado (descrição, critério, método).
--   • Imutável: as duas tabelas não se apagam; a resposta não muda; a linha de qualidade só
--     muda pela decisão do retido (retido → devolvido / aceito com restrição, UMA vez, com
--     a variável de transação qualidade.via_rpc = 'on', ligada só pela RPC da decisão;
--     "aceito com restrição" só existe com decisão — não nasce direto no INSERT).
--     Recibo / item de recibo com ficha não se apaga nem muda de pedido / de recibo.
--   • non_conformances: work_order_id passa a NULL; + receipt_quality_id (origem
--     recebimento), organization_id (do pedido) e supplier_id (fornecedor do pedido —
--     para a fase 4); CHECK: exatamente uma origem (OE ou recebimento). Os gatilhos da
--     fase 2 valem para as duas origens:
--       – non_conformances_servico_controlado: NC de recebimento copia material,
--         organização e fornecedor da linha de qualidade (o que vier no INSERT é
--         ignorado; linha de qualidade inexistente → 23503; pela API → 42501); NC de OE
--         fica com organização e fornecedor NULL; nenhuma NC muda de origem (OE, linha de
--         qualidade, organização, fornecedor) num UPDATE direto;
--       – non_conformances_grava_historico (alteração e exclusão): grava receipt_quality_id
--         e o autor por coalesce(auth.uid(), qualidade.ator) — o núcleo roda pela Edge como
--         service_role (auth.uid() nulo) e liga qualidade.ator com o ator explícito;
--       – qualidade_bloqueia_exclusao_direta: NC de recebimento não se apaga.
--   • non_conformance_history: work_order_id passa a NULL; + receipt_quality_id.
--
-- REGRA #7:
--   Pergunta 1 — policies novas (todas TO authenticated, sem OR, todas POR CONJUNTO — nenhuma
--   função por linha):
--     · purchase_receipt_item_quality_select: organization_id IN minhas_orgs_membro().
--       organization_id é a organização do pedido (_pedido_org), DESNORMALIZADA na linha pelo
--       gatilho BEFORE INSERT (o que vier é ignorado) e imutável. O fornecedor do pedido
--       (purchase_order_is_supplier) NÃO lê;
--     · purchase_receipt_item_checks_select: quality_id IN (linhas de qualidade com
--       organization_id IN minhas_orgs_membro());
--     · non_conformances_recebimento_select / _update: receipt_quality_id IS NOT NULL AND
--       organization_id IN minhas_orgs_membro(). A policy da OE (non_conformances_access,
--       FOR ALL pela OE) fica como está: para NC de recebimento (work_order_id NULL) o
--       EXISTS dela é falso. Sem policy de INSERT/DELETE para NC de recebimento: quem tenta
--       criar pela API recebe 42501 (o gatilho recusa; nasce só pelo núcleo) e o DELETE não
--       alcança a linha;
--     · non_conformance_history_recebimento_select: receipt_quality_id IN (linhas de
--       qualidade com organization_id IN minhas_orgs_membro()) — mesma pessoa que lê a NC
--       (a organização da NC é a da linha de qualidade).
--   Pergunta 2 — funções (todas de gatilho; nenhuma RPC nova):
--     · purchase_receipt_item_quality_org_do_pedido() — NOVA, INVOKER: só roda no INSERT,
--       que só o núcleo (DEFINER, dono postgres) faz — authenticated não tem INSERT.
--     · purchase_receipt_item_quality_imutavel() — NOVA, INVOKER (não lê tabela).
--     · purchase_receipts_qualidade_bloqueia() — NOVA, DEFINER (o EXISTS nas linhas de
--       qualidade não pode depender da RLS de quem apaga).
--     · Recriadas com CREATE OR REPLACE — não DROP + CREATE: função de gatilho tem assinatura
--       fixa `() RETURNS trigger`, que não muda aqui, e os gatilhos da fase 2 dependem dela
--       (DROP exigiria CASCADE e recriar os gatilhos); a regra "DROP da assinatura antiga"
--       vale para função cuja assinatura muda. São: non_conformances_servico_controlado
--       (INVOKER), non_conformances_grava_historico (DEFINER, só copia a própria linha para o
--       histórico), qualidade_bloqueia_exclusao_direta (INVOKER).
--     Funções de gatilho não são chamáveis por RPC ("trigger functions can only be called
--     as triggers") e disparam sem EXECUTE de quem grava: REVOKE FROM PUBLIC, anon,
--     authenticated, sem GRANT. (No banco vivo, 04/12, a fase 2 dava EXECUTE a authenticated
--     nas três recriadas — este REVOKE tira.)
--   Tabelas novas: RLS ligada; REVOKE ALL de PUBLIC, anon, authenticated; GRANT SELECT a
--   authenticated. Ninguém da API escreve nelas — só o núcleo (SECURITY DEFINER).
--
-- Pré-requisitos (guarda no topo): aplicar_20271126140000 (fase 2 inteira, na ordem) e
--   aplicar_20271128500000 (recebimento só pelo núcleo: authenticated sem INSERT em
--   purchase_receipt_items).
--
-- ⚠️ REDEFINE TRÊS FUNÇÕES DA FASE 2 (non_conformances_servico_controlado,
--    non_conformances_grava_historico, qualidade_bloqueia_exclusao_direta). Reaplicar a
--    fase 2 "na ordem" (qualidade.reaplicar_fase2_na_ordem) DESFAZ a adaptação daqui —
--    depois dela, reaplicar ESTA migration. Idempotente: pode ser reaplicada sozinha
--    (IF NOT EXISTS / CREATE OR REPLACE / DROP … IF EXISTS antes de cada ADD CONSTRAINT,
--    CREATE POLICY e CREATE TRIGGER).
--
-- Aplicar com `npx supabase db query --linked -f` — nunca `db push`.
-- =============================================================================

SET lock_timeout = '3s';

BEGIN;

-- ── 0. Pré-requisitos ────────────────────────────────────────────────────────
DO $$
BEGIN
    IF to_regprocedure('public.quality_inspecoes_aprovadas_do_sgq(uuid)') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'non_conformance_history'
                         AND column_name = 'eficacia_motivo') THEN
        RAISE EXCEPTION 'Aplique antes a fase 2 da Qualidade: aplicar_20271126100000 … 140000 (na ordem).';
    END IF;
    IF to_regprocedure('public._pedido_org(uuid)') IS NULL
       -- só pelo nome: a Task 2 troca a assinatura (p_nota) e esta continua reaplicável
       OR NOT EXISTS (SELECT 1 FROM pg_proc p
                       WHERE p.pronamespace = 'public'::regnamespace
                         AND p.proname = '_recebimento_registrar_core')
       OR has_table_privilege('authenticated', 'public.purchase_receipt_items', 'INSERT')
       OR has_table_privilege('authenticated', 'public.purchase_receipts', 'INSERT') THEN
        RAISE EXCEPTION 'Aplique antes o recebimento novo: aplicar_20271127300100 … 300400 e aplicar_20271128500000 (recebimento só pelo núcleo).';
    END IF;
END $$;

-- ── 1. Recibo: nota fiscal ───────────────────────────────────────────────────
ALTER TABLE public.purchase_receipts
    ADD COLUMN IF NOT EXISTS nota_fiscal            text,
    ADD COLUMN IF NOT EXISTS sem_nota               boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS sem_nota_justificativa text;

ALTER TABLE public.purchase_receipts DROP CONSTRAINT IF EXISTS purchase_receipts_sem_nota_justificativa;
ALTER TABLE public.purchase_receipts ADD CONSTRAINT purchase_receipts_sem_nota_justificativa
    CHECK (NOT sem_nota OR btrim(coalesce(sem_nota_justificativa, '')) <> '');

COMMENT ON COLUMN public.purchase_receipts.nota_fiscal IS
    'Número da nota fiscal da entrega (texto; sugerido pela NF-e ligada ao pedido). Qualidade SiAC, fase 3a.';
COMMENT ON COLUMN public.purchase_receipts.sem_nota IS
    'Entrega sem nota fiscal — exige sem_nota_justificativa (CHECK purchase_receipts_sem_nota_justificativa).';

-- ── 2. Problema 'reprovado' (item do recibo e divergência) ───────────────────
ALTER TABLE public.purchase_receipt_items DROP CONSTRAINT IF EXISTS purchase_receipt_items_issue_check;
ALTER TABLE public.purchase_receipt_items ADD CONSTRAINT purchase_receipt_items_issue_check
    CHECK (issue = ANY (ARRAY['quebrado'::text, 'faltando'::text, 'reprovado'::text]));

ALTER TABLE public.purchase_discrepancies DROP CONSTRAINT IF EXISTS purchase_discrepancies_issue_check;
ALTER TABLE public.purchase_discrepancies ADD CONSTRAINT purchase_discrepancies_issue_check
    CHECK (issue = ANY (ARRAY['quebrado'::text, 'faltando'::text, 'reprovado'::text]));

-- ── 3. Ficha de verificação de material (uma linha por lote) ─────────────────
CREATE TABLE IF NOT EXISTS public.purchase_receipt_item_quality (
    id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_item_id       uuid        NOT NULL REFERENCES public.purchase_receipt_items(id) ON DELETE RESTRICT,
    controlled_item_id    uuid        NOT NULL REFERENCES public.quality_controlled_items(id) ON DELETE RESTRICT,
    lote                  text,
    sem_lote              boolean     NOT NULL DEFAULT false,
    validade              date,
    quantidade            numeric     NOT NULL,
    ficha_resultado       text        NOT NULL,
    quantidade_reprovada  numeric     NOT NULL DEFAULT 0,
    destino               text,
    problema              text,
    restricao             text,
    decidido_por          uuid,
    decidido_em           timestamptz,
    procedimento_revisao  text,
    respondido_por        uuid        NOT NULL,
    organization_id       uuid        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
    created_at            timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_quantidade;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_quantidade
    CHECK (quantidade > 0);

ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_quantidade_reprovada;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_quantidade_reprovada
    CHECK (quantidade_reprovada >= 0 AND quantidade_reprovada <= quantidade);

ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_ficha_resultado;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_ficha_resultado
    CHECK (ficha_resultado IN ('aprovado', 'reprovado', 'sem_ficha'));

ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_destino;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_destino
    CHECK (destino IN ('devolvido', 'retido', 'aceito_restricao'));

-- reprovado ⇔ quantidade reprovada > 0; reprovado ⇒ destino e problema
-- (aprovado / sem_ficha: reprovada = 0 — a igualdade sozinha deixaria "aprovado com 2 reprovados
-- e sem destino" passar)
ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_reprovado;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_reprovado
    CHECK ((ficha_resultado = 'reprovado') = (quantidade_reprovada > 0)
           AND (ficha_resultado <> 'reprovado'
                OR (destino IS NOT NULL AND btrim(coalesce(problema, '')) <> '')));

-- destino só existe para reprovado (aprovado e sem_ficha não têm destino)
ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_destino_so_reprovado;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_destino_so_reprovado
    CHECK (destino IS NULL OR ficha_resultado = 'reprovado');

-- aceito com restrição ⇒ restrição escrita
ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_restricao;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_restricao
    CHECK (destino IS DISTINCT FROM 'aceito_restricao' OR btrim(coalesce(restricao, '')) <> '');

-- aceito com restrição só existe com decisão (o gatilho de INSERT zera decidido_por/em; no
-- UPDATE da decisão o gatilho BEFORE grava decidido_por antes de o CHECK ser avaliado)
ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_aceito_so_por_decisao;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_aceito_so_por_decisao
    CHECK (destino IS DISTINCT FROM 'aceito_restricao' OR decidido_por IS NOT NULL);

-- com ficha (aprovado/reprovado): lote ou "a granel, sem lote"
ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_lote;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_lote
    CHECK (ficha_resultado = 'sem_ficha' OR sem_lote OR btrim(coalesce(lote, '')) <> '');

-- decisão: quem e quando andam juntos
ALTER TABLE public.purchase_receipt_item_quality DROP CONSTRAINT IF EXISTS purchase_receipt_item_quality_decisao;
ALTER TABLE public.purchase_receipt_item_quality ADD CONSTRAINT purchase_receipt_item_quality_decisao
    CHECK ((decidido_por IS NULL) = (decidido_em IS NULL));

CREATE INDEX IF NOT EXISTS idx_purchase_receipt_item_quality_item
    ON public.purchase_receipt_item_quality (receipt_item_id);
CREATE INDEX IF NOT EXISTS idx_purchase_receipt_item_quality_material
    ON public.purchase_receipt_item_quality (controlled_item_id);
CREATE INDEX IF NOT EXISTS idx_purchase_receipt_item_quality_retido
    ON public.purchase_receipt_item_quality (destino) WHERE destino = 'retido';
CREATE INDEX IF NOT EXISTS idx_purchase_receipt_item_quality_org
    ON public.purchase_receipt_item_quality (organization_id);

COMMENT ON TABLE public.purchase_receipt_item_quality IS
    'Ficha de verificação de material (FVM) no recebimento — uma linha por LOTE do item do recibo. '
    'Gravada só pelo núcleo do recebimento; imutável (só a decisão do retido muda o destino, uma vez, '
    'com qualidade.via_rpc). Leitura: membro da organização do pedido (não o fornecedor). Qualidade SiAC, fase 3a.';
COMMENT ON COLUMN public.purchase_receipt_item_quality.quantidade IS
    'Quantidade física deste lote (parte da quantity_received do item do recibo).';
COMMENT ON COLUMN public.purchase_receipt_item_quality.quantidade_reprovada IS
    'Parte do lote reprovada (≤ quantidade); o destino vale só para ela, o resto do lote é aceito.';
COMMENT ON COLUMN public.purchase_receipt_item_quality.destino IS
    'Destino da quantidade reprovada: devolvido | retido (aguardando decisão) | aceito_restricao (só pela decisão do retido).';
COMMENT ON COLUMN public.purchase_receipt_item_quality.organization_id IS
    'Organização do pedido (_pedido_org), gravada pelo banco no INSERT (o que vier é ignorado) e imutável — '
    'base da RLS por conjunto da FVM, das respostas e do histórico da NC de recebimento.';
COMMENT ON COLUMN public.purchase_receipt_item_quality.decidido_por IS
    'Quem decidiu o retido — gravado pelo banco: coalesce(auth.uid(), qualidade.ator).';

-- ── 4. Respostas da ficha ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.purchase_receipt_item_checks (
    id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    quality_id         uuid        NOT NULL REFERENCES public.purchase_receipt_item_quality(id) ON DELETE RESTRICT,
    checklist_item_id  uuid        NOT NULL REFERENCES public.oe_checklist_items(id) ON DELETE RESTRICT,
    response_status    text        NOT NULL,
    notes              text,
    item_descricao     text,
    item_criterio      text,
    item_metodo        text,
    created_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.purchase_receipt_item_checks DROP CONSTRAINT IF EXISTS purchase_receipt_item_checks_response_status;
ALTER TABLE public.purchase_receipt_item_checks ADD CONSTRAINT purchase_receipt_item_checks_response_status
    CHECK (response_status IN ('conforme', 'nao_conforme', 'nao_aplicavel'));

ALTER TABLE public.purchase_receipt_item_checks DROP CONSTRAINT IF EXISTS purchase_receipt_item_checks_quality_item_key;
ALTER TABLE public.purchase_receipt_item_checks ADD CONSTRAINT purchase_receipt_item_checks_quality_item_key
    UNIQUE (quality_id, checklist_item_id);

CREATE INDEX IF NOT EXISTS idx_purchase_receipt_item_checks_checklist_item
    ON public.purchase_receipt_item_checks (checklist_item_id);

COMMENT ON TABLE public.purchase_receipt_item_checks IS
    'Respostas da ficha de verificação de material, com a cópia congelada do item verificado '
    '(descrição, critério, método). Gravadas só pelo núcleo do recebimento; imutáveis. Qualidade SiAC, fase 3a.';

-- ── 5. NC: origem recebimento ────────────────────────────────────────────────
ALTER TABLE public.non_conformances ALTER COLUMN work_order_id DROP NOT NULL;

ALTER TABLE public.non_conformances
    ADD COLUMN IF NOT EXISTS receipt_quality_id uuid
        REFERENCES public.purchase_receipt_item_quality(id) ON DELETE RESTRICT,
    -- RESTRICT (não CASCADE): a NC de recebimento não se apaga (gatilho), então a cascata
    -- só trocaria a mensagem; o registro da qualidade segura a organização.
    ADD COLUMN IF NOT EXISTS organization_id uuid
        REFERENCES public.organizations(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS supplier_id uuid
        REFERENCES public.suppliers(id) ON DELETE SET NULL;

ALTER TABLE public.non_conformances DROP CONSTRAINT IF EXISTS non_conformances_uma_origem;
ALTER TABLE public.non_conformances ADD CONSTRAINT non_conformances_uma_origem
    CHECK (num_nonnulls(work_order_id, receipt_quality_id) = 1);

ALTER TABLE public.non_conformances DROP CONSTRAINT IF EXISTS non_conformances_recebimento_tem_org;
ALTER TABLE public.non_conformances ADD CONSTRAINT non_conformances_recebimento_tem_org
    CHECK (receipt_quality_id IS NULL OR organization_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_non_conformances_receipt_quality
    ON public.non_conformances (receipt_quality_id) WHERE receipt_quality_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_non_conformances_organization
    ON public.non_conformances (organization_id) WHERE organization_id IS NOT NULL;

COMMENT ON COLUMN public.non_conformances.receipt_quality_id IS
    'Origem recebimento: a linha de qualidade (lote) reprovada. Exatamente uma origem: OE ou recebimento '
    '(CHECK non_conformances_uma_origem). NC de recebimento nasce só pelo núcleo do recebimento.';
COMMENT ON COLUMN public.non_conformances.organization_id IS
    'NC de recebimento: organização do pedido (_pedido_org), gravada pelo banco '
    '(trigger non_conformances_servico_controlado). NC de OE: NULL (a OE diz a organização).';
COMMENT ON COLUMN public.non_conformances.supplier_id IS
    'NC de recebimento: fornecedor do pedido, gravado pelo banco (para a avaliação de fornecedor, fase 4).';

ALTER TABLE public.non_conformance_history ALTER COLUMN work_order_id DROP NOT NULL;
ALTER TABLE public.non_conformance_history
    ADD COLUMN IF NOT EXISTS receipt_quality_id uuid;

ALTER TABLE public.non_conformance_history DROP CONSTRAINT IF EXISTS non_conformance_history_uma_origem;
ALTER TABLE public.non_conformance_history ADD CONSTRAINT non_conformance_history_uma_origem
    CHECK (num_nonnulls(work_order_id, receipt_quality_id) = 1);

CREATE INDEX IF NOT EXISTS idx_non_conformance_history_receipt_quality
    ON public.non_conformance_history (receipt_quality_id) WHERE receipt_quality_id IS NOT NULL;

COMMENT ON COLUMN public.non_conformance_history.receipt_quality_id IS
    'NC de recebimento: a linha de qualidade de origem (desacoplada, sem FK — como work_order_id).';

-- ── 6. Gatilhos da fase 2, adaptados às duas origens ─────────────────────────

-- 6.1 Material/organização/fornecedor vêm da origem; a NC não muda de origem.
-- INVOKER (como na fase 2): a NC de OE é gravada por quem enxerga a OE. A NC de
-- recebimento só nasce pelo núcleo (DEFINER, dono postgres): pela API (authenticated /
-- anon) o INSERT é recusado aqui com 42501, antes de qualquer leitura.
CREATE OR REPLACE FUNCTION public.non_conformances_servico_controlado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    -- Correção 2 (fase 2) + fase 3a: a NC não muda de origem num UPDATE direto (nenhum
    -- fluxo legítimo move; mover tiraria a NC aberta da OE / do lote sem rastro).
    -- A cascata (SET NULL de fornecedor apagado) passa: pg_trigger_depth() > 1.
    IF TG_OP = 'UPDATE' AND pg_trigger_depth() = 1 THEN
        IF NEW.work_order_id IS DISTINCT FROM OLD.work_order_id THEN
            RAISE EXCEPTION 'A não conformidade não pode mudar de OE.'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.receipt_quality_id IS DISTINCT FROM OLD.receipt_quality_id
           OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
           OR NEW.supplier_id     IS DISTINCT FROM OLD.supplier_id THEN
            RAISE EXCEPTION 'A não conformidade não pode mudar de origem (recebimento, organização ou fornecedor).'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF NEW.receipt_quality_id IS NOT NULL THEN
        -- Recebimento: material e organização da linha de qualidade; fornecedor do pedido.
        IF TG_OP = 'INSERT' OR NEW.receipt_quality_id IS DISTINCT FROM OLD.receipt_quality_id THEN
            IF current_user IN ('authenticated', 'anon') THEN
                RAISE EXCEPTION 'A não conformidade de recebimento nasce só pela conferência do recebimento.'
                    USING ERRCODE = '42501';
            END IF;
            SELECT q.controlled_item_id, q.organization_id, po.supplier_id
              INTO NEW.controlled_item_id, NEW.organization_id, NEW.supplier_id
              FROM public.purchase_receipt_item_quality q
              JOIN public.purchase_receipt_items i ON i.id = q.receipt_item_id
              JOIN public.purchase_receipts r      ON r.id = i.receipt_id
              LEFT JOIN public.purchase_orders po  ON po.id = r.order_id
             WHERE q.id = NEW.receipt_quality_id;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'A linha de qualidade (lote) da não conformidade não existe.'
                    USING ERRCODE = '23503';
            END IF;
        ELSIF pg_trigger_depth() = 1 THEN
            NEW.controlled_item_id := OLD.controlled_item_id;
        END IF;
    ELSE
        -- OE: organização e fornecedor são do recebimento — ficam NULL (a OE diz a organização).
        NEW.organization_id := NULL;
        NEW.supplier_id     := NULL;
        IF TG_OP = 'INSERT' OR NEW.work_order_id IS DISTINCT FROM OLD.work_order_id THEN
            SELECT wo.controlled_item_id INTO NEW.controlled_item_id
              FROM public.work_orders wo
             WHERE wo.id = NEW.work_order_id;
        ELSIF pg_trigger_depth() = 1 THEN
            NEW.controlled_item_id := OLD.controlled_item_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- 6.2 Histórico (alteração e exclusão): + receipt_quality_id; autor = sessão ou, sem
-- sessão (núcleo pela Edge, service_role), o ator explícito em qualidade.ator.
-- SECURITY DEFINER (authenticated não tem INSERT no histórico); só copia a própria linha.
-- Os gatilhos (AFTER UPDATE com WHEN, BEFORE DELETE) seguem os da fase 2 (120000).
CREATE OR REPLACE FUNCTION public.non_conformances_grava_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_ator uuid := coalesce(auth.uid(), nullif(current_setting('qualidade.ator', true), '')::uuid);
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO public.non_conformance_history (
            nc_id, work_order_id, receipt_quality_id, status, causa, corrective_action, eficacia,
            eficacia_motivo, description, alterado_por, evento)
        VALUES (
            OLD.id, OLD.work_order_id, OLD.receipt_quality_id, OLD.status, OLD.causa, OLD.corrective_action, OLD.eficacia,
            OLD.eficacia_motivo, OLD.description, v_ator, 'exclusao');
        RETURN OLD;  -- NULL cancelaria a exclusão
    END IF;
    INSERT INTO public.non_conformance_history (
        nc_id, work_order_id, receipt_quality_id, status, causa, corrective_action, eficacia,
        eficacia_motivo, description, alterado_por, evento)
    VALUES (
        NEW.id, NEW.work_order_id, NEW.receipt_quality_id, NEW.status, NEW.causa, NEW.corrective_action, NEW.eficacia,
        NEW.eficacia_motivo, NEW.description, v_ator, 'alteracao');
    RETURN NULL;
END;
$$;

-- 6.3 Registro não se apaga direto: + NC de recebimento (nunca — nem por cascata; ela
-- se encerra com causa e ação corretiva). Resposta e NC de OE controlada: como na fase 2.
-- IF aninhado: receipt_quality_id só existe em non_conformances (a função também
-- guarda oe_checklist_responses). INVOKER, como na fase 2.
CREATE OR REPLACE FUNCTION public.qualidade_bloqueia_exclusao_direta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_TABLE_NAME = 'non_conformances' THEN
        IF OLD.receipt_quality_id IS NOT NULL THEN
            RAISE EXCEPTION 'A não conformidade de recebimento não pode ser apagada — encerre-a com causa e ação corretiva.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;

    -- Correção 3: sem exceção para resposta "vazia" — toda resposta de OE
    -- controlada é registro (zerar e apagar não pode apagar a inspeção).

    IF EXISTS (SELECT 1 FROM public.work_orders wo
                WHERE wo.id = OLD.work_order_id
                  AND wo.controlled_item_id IS NOT NULL) THEN
        IF TG_TABLE_NAME = 'non_conformances' THEN
            RAISE EXCEPTION 'A não conformidade de uma OE de serviço controlado não pode ser apagada — encerre-a com causa e ação corretiva.'
                USING ERRCODE = '42501';
        ELSE
            RAISE EXCEPTION 'A resposta da ficha de verificação de uma OE de serviço controlado não pode ser apagada — responda de novo (a anterior fica no histórico).'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN OLD;
END;
$$;

-- ── 7. Imutabilidade da FVM ──────────────────────────────────────────────────

-- 7.0 INSERT da linha de qualidade: organization_id = organização do pedido (_pedido_org),
-- o que vier é ignorado (base da RLS por conjunto); decisão não nasce no INSERT
-- (decidido_por/em NULL — "aceito com restrição" direto esbarra no CHECK
-- purchase_receipt_item_quality_aceito_so_por_decisao). INVOKER: só o núcleo (DEFINER,
-- dono postgres) insere — authenticated/anon não têm INSERT; service_role executa _pedido_org.
CREATE OR REPLACE FUNCTION public.purchase_receipt_item_quality_org_do_pedido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    SELECT public._pedido_org(r.order_id) INTO NEW.organization_id
      FROM public.purchase_receipt_items i
      JOIN public.purchase_receipts r ON r.id = i.receipt_id
     WHERE i.id = NEW.receipt_item_id;
    IF NEW.organization_id IS NULL THEN
        RAISE EXCEPTION 'O pedido deste recebimento não tem organização — a ficha do material não pode ser gravada.'
            USING ERRCODE = '23502';
    END IF;
    NEW.decidido_por := NULL;
    NEW.decidido_em  := NULL;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchase_receipt_item_quality_org_do_pedido ON public.purchase_receipt_item_quality;
CREATE TRIGGER trg_purchase_receipt_item_quality_org_do_pedido
    BEFORE INSERT ON public.purchase_receipt_item_quality
    FOR EACH ROW EXECUTE FUNCTION public.purchase_receipt_item_quality_org_do_pedido();

-- 7.1 Linhas de qualidade e respostas: não se apagam; resposta não muda; a linha de
-- qualidade só muda pela decisão do retido (qualidade.via_rpc = 'on', ligada só pela
-- RPC da decisão): destino retido → devolvido | aceito_restricao, uma vez; o resto da
-- linha fica igual; decidido_por/em são do banco. Vale para qualquer papel (postgres e
-- service_role inclusive) — authenticated/anon nem chegam aqui (sem privilégio).
-- INVOKER: não lê tabela.
CREATE OR REPLACE FUNCTION public.purchase_receipt_item_quality_imutavel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'O registro da ficha de verificação do material não pode ser apagado.'
            USING ERRCODE = '42501';
    END IF;

    IF TG_TABLE_NAME = 'purchase_receipt_item_checks' THEN
        RAISE EXCEPTION 'A resposta da ficha de verificação do material não muda depois de gravada.'
            USING ERRCODE = '42501';
    END IF;

    -- purchase_receipt_item_quality: só a decisão do retido.
    IF coalesce(current_setting('qualidade.via_rpc', true), '') <> 'on'
       OR OLD.destino IS DISTINCT FROM 'retido'
       OR NEW.destino IS NULL
       OR NEW.destino NOT IN ('devolvido', 'aceito_restricao')
       OR (NEW.id, NEW.receipt_item_id, NEW.controlled_item_id, NEW.lote, NEW.sem_lote, NEW.validade,
           NEW.quantidade, NEW.ficha_resultado, NEW.quantidade_reprovada, NEW.problema,
           NEW.procedimento_revisao, NEW.respondido_por, NEW.organization_id, NEW.created_at)
          IS DISTINCT FROM
          (OLD.id, OLD.receipt_item_id, OLD.controlled_item_id, OLD.lote, OLD.sem_lote, OLD.validade,
           OLD.quantidade, OLD.ficha_resultado, OLD.quantidade_reprovada, OLD.problema,
           OLD.procedimento_revisao, OLD.respondido_por, OLD.organization_id, OLD.created_at) THEN
        RAISE EXCEPTION 'A ficha de verificação do material não muda depois de gravada — só a decisão do material retido, uma vez, pela Qualidade.'
            USING ERRCODE = '42501';
    END IF;

    NEW.decidido_por := coalesce(auth.uid(), nullif(current_setting('qualidade.ator', true), '')::uuid);
    IF NEW.decidido_por IS NULL THEN
        RAISE EXCEPTION 'A decisão do material retido precisa de autor.'
            USING ERRCODE = '42501';
    END IF;
    NEW.decidido_em := now();
    IF NEW.destino <> 'aceito_restricao' THEN
        NEW.restricao := OLD.restricao;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchase_receipt_item_quality_imutavel ON public.purchase_receipt_item_quality;
CREATE TRIGGER trg_purchase_receipt_item_quality_imutavel
    BEFORE UPDATE OR DELETE ON public.purchase_receipt_item_quality
    FOR EACH ROW EXECUTE FUNCTION public.purchase_receipt_item_quality_imutavel();

DROP TRIGGER IF EXISTS trg_purchase_receipt_item_checks_imutavel ON public.purchase_receipt_item_checks;
CREATE TRIGGER trg_purchase_receipt_item_checks_imutavel
    BEFORE UPDATE OR DELETE ON public.purchase_receipt_item_checks
    FOR EACH ROW EXECUTE FUNCTION public.purchase_receipt_item_quality_imutavel();

-- 7.2 Recibo / item de recibo com ficha não se apaga (direto ou pela cascata do pedido)
-- nem muda de pedido / de recibo. As FKs RESTRICT já barram o DELETE; o gatilho dá a
-- mensagem e cobre a troca de pedido. DEFINER: o EXISTS não depende da RLS de quem grava.
CREATE OR REPLACE FUNCTION public.purchase_receipts_qualidade_bloqueia()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_tem boolean;
BEGIN
    IF TG_TABLE_NAME = 'purchase_receipts' THEN
        IF TG_OP = 'UPDATE' AND NEW.order_id IS NOT DISTINCT FROM OLD.order_id THEN
            RETURN NEW;
        END IF;
        SELECT EXISTS (SELECT 1 FROM public.purchase_receipt_items i
                         JOIN public.purchase_receipt_item_quality q ON q.receipt_item_id = i.id
                        WHERE i.receipt_id = OLD.id) INTO v_tem;
    ELSE
        IF TG_OP = 'UPDATE' AND NEW.receipt_id IS NOT DISTINCT FROM OLD.receipt_id THEN
            RETURN NEW;
        END IF;
        SELECT EXISTS (SELECT 1 FROM public.purchase_receipt_item_quality q
                        WHERE q.receipt_item_id = OLD.id) INTO v_tem;
    END IF;

    IF v_tem THEN
        RAISE EXCEPTION 'Recebimento com ficha de verificação de material não pode ser apagado nem mudar de pedido.'
            USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchase_receipts_qualidade_bloqueia ON public.purchase_receipts;
CREATE TRIGGER trg_purchase_receipts_qualidade_bloqueia
    BEFORE DELETE OR UPDATE OF order_id ON public.purchase_receipts
    FOR EACH ROW EXECUTE FUNCTION public.purchase_receipts_qualidade_bloqueia();

DROP TRIGGER IF EXISTS trg_purchase_receipt_items_qualidade_bloqueia ON public.purchase_receipt_items;
CREATE TRIGGER trg_purchase_receipt_items_qualidade_bloqueia
    BEFORE DELETE OR UPDATE OF receipt_id ON public.purchase_receipt_items
    FOR EACH ROW EXECUTE FUNCTION public.purchase_receipts_qualidade_bloqueia();

-- ── 8. RLS ───────────────────────────────────────────────────────────────────

-- 8.1 FVM e respostas: membro da organização do pedido (organization_id desnormalizada na
-- linha de qualidade), POR CONJUNTO — sem função por linha.
ALTER TABLE public.purchase_receipt_item_quality ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_receipt_item_checks  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS purchase_receipt_item_quality_select ON public.purchase_receipt_item_quality;
CREATE POLICY purchase_receipt_item_quality_select ON public.purchase_receipt_item_quality
    FOR SELECT TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()));

DROP POLICY IF EXISTS purchase_receipt_item_checks_select ON public.purchase_receipt_item_checks;
CREATE POLICY purchase_receipt_item_checks_select ON public.purchase_receipt_item_checks
    FOR SELECT TO authenticated
    USING (quality_id IN (SELECT q.id FROM public.purchase_receipt_item_quality q
                           WHERE q.organization_id IN (SELECT public.minhas_orgs_membro())));

REVOKE ALL ON TABLE public.purchase_receipt_item_quality, public.purchase_receipt_item_checks
    FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.purchase_receipt_item_quality, public.purchase_receipt_item_checks
    TO authenticated;

-- 8.2 NC de recebimento: membro da organização lê e trata (UPDATE). Sem INSERT/DELETE
-- (nasce só pelo núcleo; não se apaga). A policy da OE (non_conformances_access) não muda.
DROP POLICY IF EXISTS non_conformances_recebimento_select ON public.non_conformances;
CREATE POLICY non_conformances_recebimento_select ON public.non_conformances
    FOR SELECT TO authenticated
    USING (receipt_quality_id IS NOT NULL
           AND organization_id IN (SELECT public.minhas_orgs_membro()));

DROP POLICY IF EXISTS non_conformances_recebimento_update ON public.non_conformances;
CREATE POLICY non_conformances_recebimento_update ON public.non_conformances
    FOR UPDATE TO authenticated
    USING (receipt_quality_id IS NOT NULL
           AND organization_id IN (SELECT public.minhas_orgs_membro()))
    WITH CHECK (receipt_quality_id IS NOT NULL
                AND organization_id IN (SELECT public.minhas_orgs_membro()));

-- 8.3 Histórico da NC de recebimento: quem lê a linha de qualidade (membro da org do
-- pedido = organização da NC). Não depende da NC existir (nc_id é SET NULL).
DROP POLICY IF EXISTS non_conformance_history_recebimento_select ON public.non_conformance_history;
CREATE POLICY non_conformance_history_recebimento_select ON public.non_conformance_history
    FOR SELECT TO authenticated
    USING (receipt_quality_id IS NOT NULL
           AND receipt_quality_id IN (SELECT q.id FROM public.purchase_receipt_item_quality q
                                       WHERE q.organization_id IN (SELECT public.minhas_orgs_membro())));

-- ── 9. Privilégios das funções ───────────────────────────────────────────────
-- Funções de gatilho: não são chamáveis por RPC e o gatilho dispara sem EXECUTE de quem
-- grava. No banco vivo (ACL conferida em 04/12) a fase 2 dava EXECUTE a authenticated nas
-- três recriadas abaixo — este REVOKE tira. As três novas nascem com o EXECUTE padrão do
-- Postgres para PUBLIC — o REVOKE tira também.
REVOKE EXECUTE ON FUNCTION public.purchase_receipt_item_quality_org_do_pedido() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.purchase_receipt_item_quality_imutavel() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.purchase_receipts_qualidade_bloqueia()   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.non_conformances_servico_controlado()     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.non_conformances_grava_historico()        FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.qualidade_bloqueia_exclusao_direta()      FROM PUBLIC, anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
