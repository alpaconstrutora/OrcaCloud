-- ==========================================================================
-- Alçada no servidor, parte 2 — Etapa 1 (financeiro): a gravação direta não aprova título,
-- e a aprovação guarda o que aprovou
-- Date: 2026-11-28 (revisões em 28/11: r1 retrato da aprovação; r2 status, valor, clone, servidor)
-- Plano: docs/planos/2026-11-28-alcada-guarda-tabelas.md (Etapa 1)
--        (desenho e decisões do usuário: docs/planos/2026-11-18-seguranca-alcada-no-servidor.md)
-- Prova: scripts/teste-alcada-guarda-financeiro.sql
-- Achados: F14 e F59 da varredura Claude Security de 15/11
-- Base:  definições VIVAS no banco em 28/11 (pg_get_functiondef) de fn_org_e_condominio,
--        fn_titulo_nasce_na_alcada, fn_titulo_aprovacao_memoriza, fn_alcada_guarda (viva desde o
--        PR #802 = corpo da 915100; md5 da definição 495b27bc3342b33d5879026e1e0b204b) e das 6
--        funções INVOKER (fn_darf_criar, fn_darf_editar, fn_darf_enviar_aprovacao, fn_darf_aprovar,
--        fn_darf_rejeitar, fn_reconcile_group). Em 28/11 todas eram IGUAIS às da base de 18/11
--        (as 6 = migrations 20271109300000, 20271026400000, 20271018050000; nasce/memoriza =
--        20271026400000).
--        É a parte financeira de aplicar_20271118915100_alcada_trava_servidor.sql, que NUNCA foi
--        aplicada: `ALTER FUNCTION … SET orcacloud.alcada_servidor` exige superusuário (42501 no
--        Supabase) e a transação inteira voltou. Aqui a marca é ligada por set_config DENTRO das
--        funções, como na parte 1 (aplicar_20271118915000_alcada_rpcs.sql, no ar).
-- ==========================================================================
-- O QUE FECHA (internal_transactions)
--   F14: qualquer membro aprovava título sem estar na alçada — PATCH {approval_status:'APROVADO'}
--        (trg_zz_alcada_trava_passo só dispara em UPDATE OF approval_chain), INSERT de título já
--        APROVADO, dois passos numa gravação (só o último era conferido), nível exigido rebaixado,
--        e a ida e volta: baixar o valor, aprovar na faixa menor, devolver o valor.
--   F59: o portão do Asaas (bloqueiosDoDisparo) confia em approval_status — que agora só a
--        aprovação grava, e que volta para PENDENTE quando o título deixa de ser o que foi aprovado.
--   Revisão r1 (28/11): as regras de 18/11 (valor, organização, favorecido) só rodavam fora das
--   isenções — RETIDO, CANCELADO, CANCELLED, CREDIT, CONTRA, ASAAS_FEE, DARF —, campos que o
--   membro edita. Provado em ensaio: aprovar 1.000 → {amount:100000, business_status:'RETIDO'} →
--   {business_status:'APROVADO'} = APROVADO com 100.000. Idem para favorecido (via CONCILIATED ou
--   RETIDO) e organização (via CREDIT ou RETIDO).
--   Revisão r2 (28/11): (1) status não tinha CHECK — {status:'pending'} ou {status:'ABERTO'}
--   tirava o título de "em aberto" e pulava as conferências de organização e favorecido; (2) o clone
--   do desmembramento nascia com retrato dos próprios dados (lavava a troca); (3) o retrato
--   "acompanhava o servidor" comparando NEW com o retrato, então uma troca forjada pela API com o
--   título pago virava definitiva no estorno; (4) a régua da faixa deixava subir dentro da faixa,
--   sem faixa, ou com as faixas desligadas.
--   Também: aprovação dada numa organização valendo noutra; aprovação que seguia depois de trocar o
--   FAVORECIDO; título aprovado cancelado e reativado; a memória de aprovação devolvendo APROVADO a
--   título recriado com outro favorecido; e um membro transformando a própria empresa em
--   "condomínio" (fora da alçada).
--
-- O QUE MUDA
--   1. fn_org_e_condominio: só condomínio de verdade — organização do tipo CONDOMINIO (o usuário não
--      muda o tipo: trg_org_preserva_tipo) ligada a empreendimento de OUTRA organização. Em 28/11 os
--      2 condomínios (Bella Vista, Galeria Altavista) cumprem.
--   2. fn_alcada_org_condominio(uuid) — nova, SECURITY DEFINER: a mesma pergunta para quem escreve.
--   3. titulo_aprovacao_memoria guarda o favorecido; fn_titulo_nasce_na_alcada só devolve APROVADO
--      ao título recriado pelo sync com o MESMO favorecido. (Vencimento/descrição diferentes na
--      recriação continuam aceitos — risco aceito, ver o plano.)
--   4. titulo_aprovacao_retrato — nova (decisão do usuário: "Aprovação guarda o que aprovou"): por
--      título com aprovação (APROVADO ou com passo), o valor, a organização, a direção e o
--      favorecido de quando o passo foi gravado. Tabela à parte: nenhum UPDATE em
--      internal_transactions (os títulos antigos estão em período fechado —
--      trg_block_period_internal_tx). RLS ligada sem policy; só o servidor lê e grava.
--      • fn_alcada_retrato_acompanha (gatilho AFTER, DEFINER) grava o retrato quando a aprovação
--        muda por caminho do servidor — título que nasce com aprovação, cadeia que muda (não
--        vazia) ou status que vira APROVADO. Pela API nada disso passa na trava, então esses
--        eventos SÃO do servidor (RPCs da parte 1, DARF, clone do desmembramento, memória do sync,
--        service_role) sem precisar saber quem escreve. Título sem aprovação (cadeia vazia e fora
--        de APROVADO) perde o retrato.
--      • fn_alcada_retrato(uuid) (DEFINER, leitura) — a trava, rodando como quem escreve, lê o
--        retrato por ela; só responde sobre título de organização do usuário.
--      • Backfill: retrato do estado atual de todo título com aprovação (em 28/11: 745 a pagar em
--        aberto, 186 pagos, 28 cancelados — os pagos/cancelados contam para estorno e reativação).
--   5. fn_alcada_guarda RECRIADA da definição viva (md5 conferido antes), com três mudanças:
--      • para quem não está com a marca, título com aprovação que diverge do retrato volta para
--        aprovação (PENDENTE, cadeia zerada, níveis da faixa — REJEITADO/RASCUNHO só perdem a
--        cadeia), SEM olhar as isenções. Diverge: valor MAIOR que o aprovado ("Qualquer aumento
--        reabre": em qualquer faixa ou sem faixa; qualquer escritor; pago fica pago_sem_alcada_em);
--        organização diferente em aberto (status diferente de CONCILIATED; qualquer escritor);
--        (título cancelado não reabre — a reativação cobre a volta);
--        favorecido diferente em aberto — pela API o NEW contra o retrato, pelo servidor o OLD
--        contra o retrato (divergência herdada reabre). Vale para título que é ou foi a pagar;
--        condomínio não tem alçada;
--      • reativação ("Sim, nova aprovação"): título com aprovação que estava cancelado (status
--        CANCELLED ou business_status CANCELADO) e volta ativo → PENDENTE, qualquer escritor;
--      • a recusa de levar título ao condomínio vale se o título ERA ou VIRA a pagar (OLD ou NEW
--        DEBIT) — passar por CREDIT não engana.
--      Troca de favorecido pelo servidor (postgres/service_role) NESTA escrita, com o OLD batendo
--      com o retrato, não reabre e o retrato acompanha.
--      O resto da função (recusas pela API, regras de 18/11, ramos de ofício e processo) igual.
--      Ofícios: a mudança só roda em internal_transactions (prova dos ofícios: TUDO OK).
--   5b. CHECK status IN ('PENDING','CONCILIATED','CANCELLED') (NOT VALID + VALIDATE): em 28/11 só
--      esses três existem e nenhum escritor grava outro.
--   5c. fn_alcada_titulo_diverge(uuid) — DEFINER, só service_role: o portão do Asaas confere, na
--      hora de pagar, valor, organização e favorecido contra o retrato ("Sim, conferir na hora").
--   5d. Clone do desmembramento herda o retrato da origem (valor = o menor entre o aprovado e o do
--      saldo; a origem fica limitada ao que sobrou nela). fn_reconcile_group liga a marca SÓ no
--      INSERT do clone (antes: a função inteira) e relê a origem depois de baixar o valor — a trava
--      pode tê-la reaberto, e o clone copia o título como ficou. O "Ajustar valor" (juros/multa)
--      passa pela trava: aumento reabre.
--   6. trg_alcada_guarda (BEFORE INSERT OR UPDATE) em internal_transactions — primeiro BEFORE da
--      tabela pela ordem do nome (conferido abaixo) — e trg_alcada_retrato (AFTER INSERT OR UPDATE).
--   7. As 6 funções SECURITY INVOKER que gravam aprovação de propósito, recriadas da definição
--      VIVA mudando só isto (fn_reconcile_group: ver 5d): guardam o valor de
--      orcacloud.alcada_servidor ao entrar, ligam 'on' no começo e devolvem o valor anterior no fim (set_config(…, true) vale até o fim da TRANSAÇÃO;
--      ligada, a marca liberaria a trava para o que viesse depois). O cliente não liga a marca: o
--      PostgREST não executa SET, e nenhuma função chama set_config com nome variável (28/11).
--
-- INVENTÁRIO DE 28/11 (quem grava approval_* em internal_transactions)
--   Funções INVOKER: só as 6 acima e as RPCs da parte 1 (com a marca). Front:
--   approvalService/financialApprovalService (RPCs), payableService.updateAvulso (RASCUNHO + cadeia
--   zerada), boletoService.cancelar (PENDENTE→REJEITADO). Edge Functions: service_role. Síndico:
--   RPCs SECURITY DEFINER.
--
-- EFEITOS ACEITOS PELO USUÁRIO (28/11, "Aceito os dois")
--   • Reprocessar a folha reabre os títulos aprovados quando a lista de colaboradores no credor
--     (party_name dos títulos LABOR) muda — 77 LABOR em 28/11.
--   • A API recusa levar título a pagar para a organização de um condomínio.
--
-- REGRA #7 (CLAUDE.md)
--   P1: sem policy nova (titulo_aprovacao_retrato: RLS ligada e NENHUMA policy, de propósito).
--   P2: fn_alcada_titulo_diverge (DEFINER): só service_role (REVOKE de PUBLIC, anon, authenticated).
--       DEFINER novas: fn_alcada_org_condominio e fn_alcada_retrato (só respondem a membro da
--       organização, superadmin ou chamada sem usuário; EXECUTE para authenticated, porque a trava
--       roda como quem escreve, e service_role) e fn_alcada_retrato_acompanha (gatilho; só
--       service_role). REVOKE de PUBLIC e anon em todas. fn_org_e_condominio, fn_titulo_nasce_na_alcada
--       e fn_titulo_aprovacao_memoriza seguem só de service_role; as 6 INVOKER com a ACL viva
--       (authenticated, service_role). titulo_aprovacao_retrato: REVOKE ALL (inclui TRUNCATE) de
--       PUBLIC, anon e authenticated; service_role lê e grava.
--   P3: sem Edge Function nesta migration. O portão do Asaas muda no mesmo commit
--       (utils/asaasGovernanca.ts, _shared/asaasDisparo.ts) e precisa PUBLICAR a asaas-payment.
--
-- ORDEM: pode ir a qualquer momento — o front aprova pelas RPCs da parte 1 desde o PR #576.
--
-- COMO CONFERIR
--   SELECT c.relname, t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
--    WHERE t.tgname IN ('trg_alcada_guarda', 'trg_alcada_retrato') ORDER BY 1, 2;
--      -- doc_gen_documentos.trg_alcada_guarda, internal_transactions.trg_alcada_guarda e .trg_alcada_retrato
--   SELECT count(*) FROM internal_transactions t WHERE (t.approval_status = 'APROVADO'
--          OR jsonb_array_length(COALESCE(t.approval_chain, '[]'::jsonb)) > 0)
--      AND NOT EXISTS (SELECT 1 FROM titulo_aprovacao_retrato r WHERE r.transaction_id = t.id);  -- 0
--   npx supabase db query --linked -f scripts/teste-alcada-guarda-financeiro.sql   -- TUDO OK
--   npx supabase db query --linked -f scripts/teste-docgen-aprovacao-trava.sql     -- TUDO OK
--
-- ROLLBACK
--   DROP TRIGGER trg_alcada_guarda ON public.internal_transactions;
--   DROP TRIGGER trg_alcada_retrato ON public.internal_transactions;
--   fn_alcada_guarda: a definição de aplicar_20271118915100 (= a de antes desta, md5 acima) —
--   os ofícios dependem dela. Depois: DROP FUNCTION public.fn_alcada_retrato_acompanha(),
--   public.fn_alcada_retrato(uuid); DROP TABLE public.titulo_aprovacao_retrato.
--   As 6 funções: o corpo de 18/11 (migrations citadas em Base) — ou deixar: sem o gatilho, a
--   marca não faz nada. fn_alcada_org_condominio fica (o corpo de 18/11 da trava a chama).
--   fn_titulo_nasce_na_alcada / fn_titulo_aprovacao_memoriza: o corpo de 20271026400000 (as
--   colunas novas da memória podem ficar). fn_org_e_condominio: SELECT EXISTS (SELECT 1 FROM
--   public.empreendimentos e WHERE e.condominio_org_id = p_organization_id).
--
-- ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`.
--    NUNCA `supabase db push` (histórico de migrations furado — ver CLAUDE.md).
-- ==========================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── 0. A trava viva é a conhecida ─────────────────────────────────────────────
-- Recriada abaixo a partir da definição viva de 28/11. Se alguém a trocou (outra frente), para
-- tudo: a troca teria de ser incorporada antes. Aceita também a desta migration (reaplicar).
DO $do$
DECLARE
    v_md5 text;
BEGIN
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure('public.fn_alcada_guarda()');
    IF v_md5 IS NULL OR v_md5 NOT IN ('495b27bc3342b33d5879026e1e0b204b',   -- viva de 28/11 (PR #802 = 915100)
                                      '587a4aa3e599b455e064f52e73e814c9') THEN  -- esta migration (definição abaixo)
        RAISE EXCEPTION 'fn_alcada_guarda diferente da conhecida (md5 %) — incorporar a mudança antes de aplicar.', v_md5;
    END IF;
END
$do$;

-- ── 1. Organização de condomínio: só a de verdade ─────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_org_e_condominio(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
    -- 28/11/2026: além de um empreendimento apontar para ela, a organização tem de ser do tipo
    -- CONDOMINIO e o empreendimento, de OUTRA organização (a que operava o prédio). Antes, um
    -- membro apontava condominio_org_id para a própria empresa e ela saía da alçada.
    SELECT EXISTS (
        SELECT 1
          FROM public.empreendimentos e
          JOIN public.organizations o ON o.id = e.condominio_org_id
         WHERE e.condominio_org_id = p_organization_id
           AND e.organization_id IS DISTINCT FROM p_organization_id
           AND o.settings ->> 'tipo' = 'CONDOMINIO');
$function$;

REVOKE ALL ON FUNCTION public.fn_org_e_condominio(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_org_e_condominio(uuid) TO service_role;

-- ── 2. A mesma pergunta, para quem escreve ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_alcada_org_condominio(p_org uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
    SELECT CASE WHEN auth.uid() IS NULL OR public.is_org_member(p_org) OR public.is_superadmin()
                THEN public.fn_org_e_condominio(p_org)
                ELSE false END;
$fn$;

REVOKE ALL ON FUNCTION public.fn_alcada_org_condominio(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_alcada_org_condominio(uuid) TO authenticated, service_role;

-- ── 3. Memória de aprovação: só o mesmo favorecido ────────────────────────────
ALTER TABLE public.titulo_aprovacao_memoria
    ADD COLUMN IF NOT EXISTS supplier_id uuid,
    ADD COLUMN IF NOT EXISTS employee_id uuid,
    ADD COLUMN IF NOT EXISTS party_id    uuid,
    ADD COLUMN IF NOT EXISTS party_name  text;

CREATE OR REPLACE FUNCTION public.fn_titulo_aprovacao_memoriza()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
    IF OLD.direction = 'DEBIT' AND OLD.status = 'PENDING'
       AND OLD.approval_status = 'APROVADO'
       AND OLD.reference_id IS NOT NULL AND OLD.source_system IS NOT NULL THEN
        INSERT INTO public.titulo_aprovacao_memoria
            (organization_id, source_system, reference_id, entry_type, amount,
             approval_chain, approval_required_levels,
             supplier_id, employee_id, party_id, party_name)
        VALUES (OLD.organization_id, OLD.source_system, OLD.reference_id,
                COALESCE(OLD.entry_type, 'PRINCIPAL'), OLD.amount,
                COALESCE(OLD.approval_chain, '[]'::jsonb), COALESCE(OLD.approval_required_levels, 1),
                OLD.supplier_id, OLD.employee_id, OLD.party_id, OLD.party_name);
    END IF;
    RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_titulo_nasce_na_alcada()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    m record;
    v_niveis integer;
BEGIN
    IF COALESCE(NEW.status, 'PENDING') <> 'PENDING'
       OR COALESCE(NEW.business_status, '') IN ('RETIDO', 'CANCELADO', 'PAGO')
       OR COALESCE(NEW.source_system, '') IN ('ASAAS_FEE', 'DARF')
       OR COALESCE(NEW.entry_type, 'PRINCIPAL') = 'CONTRA'
       OR COALESCE(NEW.approval_status, 'RASCUNHO') <> 'RASCUNHO'
       -- 09/11/2026: tributo agrupado segue o DARF (fn_darf_enviar_aprovacao).
       -- Sem isto, o RASCUNHO que fn_darf_criar grava voltaria a PENDENTE pelo
       -- gatilho de UPDATE, e o DARF nasceria "aguardando aprovação".
       OR NEW.darf_id IS NOT NULL
       OR public.fn_org_e_condominio(NEW.organization_id) THEN
        RETURN NEW;
    END IF;

    -- Mesmo título recriado pelo sync, mesmo valor e MESMO FAVORECIDO, nos últimos 30 dias →
    -- continua aprovado. (28/11/2026: antes bastava a referência e o valor — apagar e recriar o
    -- título com outro fornecedor trazia a aprovação junto.) Nome comparado como na trava
    -- (fn_alcada_guarda): sem maiúsculas e com os espaços normalizados.
    IF TG_OP = 'INSERT' AND NEW.reference_id IS NOT NULL AND NEW.source_system IS NOT NULL THEN
        SELECT * INTO m
          FROM public.titulo_aprovacao_memoria mm
         WHERE mm.organization_id = NEW.organization_id
           AND mm.source_system = NEW.source_system
           AND mm.reference_id = NEW.reference_id
           AND mm.entry_type = COALESCE(NEW.entry_type, 'PRINCIPAL')
           AND mm.amount = NEW.amount
           AND mm.supplier_id IS NOT DISTINCT FROM NEW.supplier_id
           AND mm.employee_id IS NOT DISTINCT FROM NEW.employee_id
           AND mm.party_id IS NOT DISTINCT FROM NEW.party_id
           AND lower(regexp_replace(btrim(COALESCE(mm.party_name, '')), '\s+', ' ', 'g'))
             = lower(regexp_replace(btrim(COALESCE(NEW.party_name, '')), '\s+', ' ', 'g'))
           AND mm.apagado_em > now() - interval '30 days'
         ORDER BY mm.apagado_em DESC
         LIMIT 1;
        IF FOUND THEN
            NEW.approval_status          := 'APROVADO';
            NEW.approval_chain           := m.approval_chain;
            NEW.approval_required_levels := m.approval_required_levels;
            DELETE FROM public.titulo_aprovacao_memoria
             WHERE organization_id = m.organization_id AND source_system = m.source_system
               AND reference_id = m.reference_id AND entry_type = m.entry_type;
            RETURN NEW;
        END IF;
    END IF;

    SELECT r.required_levels INTO v_niveis
      FROM public.fn_resolve_approval_levels(NEW.organization_id, NEW.amount) r;
    NEW.approval_status          := 'PENDENTE';
    NEW.approval_chain           := '[]'::jsonb;
    NEW.approval_required_levels := COALESCE(v_niveis, 1);
    RETURN NEW;
END;
$function$;

-- Funções de gatilho: ninguém as chama por RPC (ACL viva: postgres e service_role).
REVOKE ALL ON FUNCTION public.fn_titulo_aprovacao_memoriza() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_titulo_nasce_na_alcada() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_titulo_aprovacao_memoriza() TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_titulo_nasce_na_alcada() TO service_role;

-- ── 4. Retrato da aprovação ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.titulo_aprovacao_retrato (
    transaction_id  uuid PRIMARY KEY REFERENCES public.internal_transactions(id) ON DELETE CASCADE,
    organization_id uuid NOT NULL,
    direction       text NOT NULL,
    amount          numeric NOT NULL,
    supplier_id     uuid,
    employee_id     uuid,
    party_id        uuid,
    party_name      text,
    gravado_em      timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.titulo_aprovacao_retrato IS
  'O que a aprovação do título aprovou (valor, organização, direção, favorecido), gravado quando um passo é gravado pelo servidor. Título com aprovação que diverge disto volta para aprovação (fn_alcada_guarda). Só o servidor lê e grava.';

ALTER TABLE public.titulo_aprovacao_retrato ENABLE ROW LEVEL SECURITY;   -- sem policy, de propósito
REVOKE ALL ON TABLE public.titulo_aprovacao_retrato FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.titulo_aprovacao_retrato TO service_role;

-- Leitura para a trava, que roda como quem escreve (authenticated não lê a tabela). Só título de
-- organização do usuário (a de agora ou a do retrato), superadmin ou chamada sem usuário.
CREATE OR REPLACE FUNCTION public.fn_alcada_retrato(p_transaction_id uuid)
RETURNS SETOF public.titulo_aprovacao_retrato
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
    SELECT r.*
      FROM public.titulo_aprovacao_retrato r
      JOIN public.internal_transactions t ON t.id = r.transaction_id
     WHERE r.transaction_id = p_transaction_id
       AND (auth.uid() IS NULL OR public.is_superadmin()
            OR public.is_org_member(t.organization_id) OR public.is_org_member(r.organization_id));
$fn$;

REVOKE ALL ON FUNCTION public.fn_alcada_retrato(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_alcada_retrato(uuid) TO authenticated, service_role;

-- Mantém o retrato. SECURITY DEFINER sem perguntar quem escreve: os eventos que GRAVAM o retrato
-- (nascer com aprovação, cadeia que muda e fica não vazia, status que vira APROVADO) a trava não
-- deixa a API produzir — só caminho do servidor chega aqui com eles. Sem aprovação = sem retrato.
CREATE OR REPLACE FUNCTION public.fn_alcada_retrato_acompanha()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_cad    jsonb := CASE WHEN jsonb_typeof(NEW.approval_chain) = 'array' THEN NEW.approval_chain ELSE '[]'::jsonb END;
    v_origem uuid;
    r        record;
BEGIN
    IF COALESCE(NEW.approval_status, 'RASCUNHO') <> 'APROVADO' AND jsonb_array_length(v_cad) = 0 THEN
        IF TG_OP = 'UPDATE' THEN
            DELETE FROM public.titulo_aprovacao_retrato WHERE transaction_id = NEW.id;
        END IF;
        RETURN NULL;
    END IF;

    -- Clone do desmembramento (fn_reconcile_group PARTIAL, com a marca e orcacloud.alcada_clone_de):
    -- HERDA o retrato da origem — organização e favorecido aprovados, valor = o menor entre o
    -- aprovado e o do saldo —, e a origem fica com o retrato limitado ao valor que sobrou nela. Os
    -- dois pedaços juntos nunca passam do que foi aprovado, e o clone não "lava" divergência.
    IF TG_OP = 'INSERT' AND COALESCE(current_setting('orcacloud.alcada_servidor', true), '') = 'on' THEN
        v_origem := NULLIF(current_setting('orcacloud.alcada_clone_de', true), '')::uuid;
        IF v_origem IS NOT NULL THEN
            SELECT * INTO r FROM public.titulo_aprovacao_retrato WHERE transaction_id = v_origem;
            IF FOUND THEN
                INSERT INTO public.titulo_aprovacao_retrato
                    (transaction_id, organization_id, direction, amount, supplier_id, employee_id, party_id, party_name, gravado_em)
                VALUES (NEW.id, r.organization_id, r.direction, LEAST(r.amount, NEW.amount),
                        r.supplier_id, r.employee_id, r.party_id, r.party_name, now())
                ON CONFLICT (transaction_id) DO NOTHING;
                UPDATE public.titulo_aprovacao_retrato x
                   SET amount = LEAST(x.amount, t.amount)
                  FROM public.internal_transactions t
                 WHERE x.transaction_id = v_origem AND t.id = v_origem;
                RETURN NULL;
            END IF;
        END IF;
    END IF;

    IF TG_OP = 'INSERT'
       OR NEW.approval_chain IS DISTINCT FROM OLD.approval_chain
       OR (NEW.approval_status = 'APROVADO' AND OLD.approval_status IS DISTINCT FROM 'APROVADO') THEN
        INSERT INTO public.titulo_aprovacao_retrato
            (transaction_id, organization_id, direction, amount, supplier_id, employee_id, party_id, party_name, gravado_em)
        VALUES (NEW.id, NEW.organization_id, NEW.direction, NEW.amount,
                NEW.supplier_id, NEW.employee_id, NEW.party_id, NEW.party_name, now())
        ON CONFLICT (transaction_id) DO UPDATE
           SET organization_id = EXCLUDED.organization_id, direction = EXCLUDED.direction,
               amount = EXCLUDED.amount, supplier_id = EXCLUDED.supplier_id,
               employee_id = EXCLUDED.employee_id, party_id = EXCLUDED.party_id,
               party_name = EXCLUDED.party_name, gravado_em = EXCLUDED.gravado_em;
    END IF;
    RETURN NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.fn_alcada_retrato_acompanha() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_alcada_retrato_acompanha() TO service_role;

-- Conferência na hora do pagamento (decisão do usuário, 28/11: "Sim, conferir na hora"): o portão
-- do Asaas (service_role) pergunta, antes de pagar título APROVADO, se ele ainda é o que foi
-- aprovado. Devolve os motivos (vazio = confere). Só service_role executa.
CREATE OR REPLACE FUNCTION public.fn_alcada_titulo_diverge(p_transaction_id uuid)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    t record;
    r record;
    v text[] := '{}';
BEGIN
    SELECT * INTO t FROM public.internal_transactions WHERE id = p_transaction_id;
    IF NOT FOUND THEN
        RETURN ARRAY['O título não foi encontrado.'];
    END IF;
    IF COALESCE(t.approval_status, 'RASCUNHO') <> 'APROVADO' THEN
        RETURN v;                                   -- o portão já recusa o que não está aprovado
    END IF;
    SELECT * INTO r FROM public.titulo_aprovacao_retrato WHERE transaction_id = t.id;
    IF NOT FOUND THEN
        RETURN ARRAY['Não há registro do que foi aprovado neste título — envie de novo para aprovação.'];
    END IF;
    IF t.amount > r.amount THEN
        v := v || format('O valor (R$ %s) é maior que o aprovado (R$ %s).',
                         replace(to_char(t.amount, 'FM999999999990.00'), '.', ','),
                         replace(to_char(r.amount, 'FM999999999990.00'), '.', ','));
    END IF;
    IF t.organization_id IS DISTINCT FROM r.organization_id THEN
        v := v || 'O título está em outra organização, não na em que foi aprovado.'::text;
    END IF;
    IF t.supplier_id IS DISTINCT FROM r.supplier_id
       OR t.employee_id IS DISTINCT FROM r.employee_id
       OR t.party_id    IS DISTINCT FROM r.party_id
       OR (COALESCE(t.supplier_id, t.employee_id, t.party_id) IS NULL
           AND lower(regexp_replace(btrim(COALESCE(t.party_name, '')), '\s+', ' ', 'g'))
            <> lower(regexp_replace(btrim(COALESCE(r.party_name, '')), '\s+', ' ', 'g'))) THEN
        v := v || 'O favorecido não é o que foi aprovado.'::text;
    END IF;
    RETURN v;
END;
$fn$;

REVOKE ALL ON FUNCTION public.fn_alcada_titulo_diverge(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_alcada_titulo_diverge(uuid) TO service_role;

-- ── 4b. status só com os três valores que o sistema usa ───────────────────────
-- Sem CHECK, {status:'pending'} ou {status:'ABERTO'} tirava o título de "em aberto" e as
-- conferências de organização e favorecido não rodavam (revisão r2). Conferido em 28/11: no banco
-- só há PENDING/CONCILIATED/CANCELLED (2.608 títulos) e nenhum escritor (funções, front, Edge)
-- grava outro valor. ⚠️ LOCK: ADD CONSTRAINT … NOT VALID pega AccessExclusiveLock em
-- internal_transactions, e ele fica até o COMMIT — o VALIDATE roda na MESMA transação (o NOT VALID
-- aqui não poupa o bloqueio; só separa as etapas). Medido no ensaio: 44 ms. Aplicar em horário
-- calmo; com o lock_timeout de 5 s do começo, se a tabela estiver ocupada a migration falha
-- inteira (nada fica pela metade) e é só tentar de novo.
DO $do$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'public.internal_transactions'::regclass
                      AND conname = 'internal_transactions_status_check') THEN
        ALTER TABLE public.internal_transactions
            ADD CONSTRAINT internal_transactions_status_check
            CHECK (status IN ('PENDING', 'CONCILIATED', 'CANCELLED')) NOT VALID;
    END IF;
END
$do$;
ALTER TABLE public.internal_transactions VALIDATE CONSTRAINT internal_transactions_status_check;

-- ── 5. A trava, recriada da definição viva (md5 conferido no passo 0) ─────────
-- Só muda o ramo de internal_transactions: retrato, reativação e condomínio com OLD ou NEW DEBIT.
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
BEGIN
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

    RETURN NEW;
END;
$function$;

-- Gatilho, INVOKER de propósito (current_user é quem escreve). ACL viva repetida.
REVOKE ALL ON FUNCTION public.fn_alcada_guarda() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_alcada_guarda() TO authenticated, service_role;

-- ── 6. As 6 funções INVOKER que gravam aprovação de propósito ─────────────────
-- Definição VIVA de 28/11 (pg_get_functiondef), sem outra mudança além das 3 linhas da marca
-- (v_alcada_antes no DECLARE, 'on' no começo, o valor anterior de volta antes do fim).

CREATE OR REPLACE FUNCTION public.fn_darf_criar(p_darf_id uuid, p_tributo_ids uuid[], p_due_date date, p_multa numeric, p_juros numeric, p_dados jsonb, p_categoria_encargos jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    v_ids   uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(p_tributo_ids, '{}'::uuid[])) x WHERE x IS NOT NULL);
    v_multa numeric := COALESCE(p_multa, 0);
    v_juros numeric := COALESCE(p_juros, 0);
    v_achados int;
    v_org   uuid;
    v_comp  date;
    v_barras text := NULLIF(regexp_replace(COALESCE(p_dados ->> 'codigo_barras', ''), '\D', '', 'g'), '');
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    IF p_darf_id IS NULL OR p_due_date IS NULL THEN
        RAISE EXCEPTION 'Informe o vencimento do DARF.' USING ERRCODE = 'P0001';
    END IF;
    IF v_multa < 0 OR v_juros < 0 THEN
        RAISE EXCEPTION 'Multa e juros não podem ser negativos.' USING ERRCODE = 'P0001';
    END IF;
    -- 09/11/2026: sem mínimo — 1 tributo basta (o mínimo de 2 caiu a pedido do usuário).
    IF cardinality(v_ids) = 0 THEN
        RAISE EXCEPTION 'Selecione ao menos um tributo.' USING ERRCODE = 'P0001';
    END IF;

    -- Trava os tributos (ordem fixa: sem deadlock entre duas criações).
    PERFORM 1 FROM public.internal_transactions WHERE id = ANY(v_ids) ORDER BY id FOR UPDATE;

    SELECT count(*),
           min(organization_id::text)::uuid,
           min(date_trunc('month', transaction_date)::date)
      INTO v_achados, v_org, v_comp
      FROM public.internal_transactions
     WHERE id = ANY(v_ids);

    IF v_achados <> cardinality(v_ids) THEN
        RAISE EXCEPTION 'Algum tributo não foi encontrado ou você não tem acesso a ele.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions
                WHERE id = ANY(v_ids) AND (party_type IS DISTINCT FROM 'TAX' OR direction <> 'DEBIT')) THEN
        RAISE EXCEPTION 'Só tributos entram em um DARF.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions WHERE id = ANY(v_ids) AND darf_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Algum tributo já está em outro DARF.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions
                WHERE id = ANY(v_ids)
                  AND (status <> 'PENDING' OR COALESCE(business_status, 'PREVISTO') <> 'PREVISTO')) THEN
        RAISE EXCEPTION 'Só tributos em aberto (a pagar ou vencidos) entram no DARF — pago, retido pelo cliente ou cancelado fica de fora.'
            USING ERRCODE = 'P0001';
    END IF;
    IF (SELECT count(DISTINCT organization_id) FROM public.internal_transactions WHERE id = ANY(v_ids)) > 1 THEN
        RAISE EXCEPTION 'Um DARF é de uma organização só.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions WHERE id = ANY(v_ids) AND transaction_date IS NULL)
       OR (SELECT count(DISTINCT date_trunc('month', transaction_date)) FROM public.internal_transactions WHERE id = ANY(v_ids)) > 1 THEN
        RAISE EXCEPTION 'Um DARF só junta tributos da mesma competência.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.reconciliation_matches WHERE internal_transaction_id = ANY(v_ids)) THEN
        RAISE EXCEPTION 'Algum tributo já está conciliado com o extrato.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.supplier_payments
                WHERE transaction_id = ANY(v_ids) AND status IN ('APPROVED', 'PENDING', 'SCHEDULED', 'DONE')) THEN
        RAISE EXCEPTION 'Algum tributo tem pagamento pela Asaas em andamento ou já feito.' USING ERRCODE = 'P0001';
    END IF;

    PERFORM set_config('darf.rpc', 'on', true);

    INSERT INTO public.darfs (id, organization_id, competencia, due_date,
                              codigo_barras, numero_documento, observacao, documento_path, documento_nome)
    VALUES (p_darf_id, v_org, v_comp, p_due_date,
            v_barras,
            NULLIF(btrim(p_dados ->> 'numero_documento'), ''),
            NULLIF(btrim(p_dados ->> 'observacao'), ''),
            NULLIF(p_dados ->> 'documento_path', ''),
            NULLIF(p_dados ->> 'documento_nome', ''));

    -- A aprovação individual do tributo (todo título nasce PENDENTE desde 26/10)
    -- não vale para a guia: o DARF nasce RASCUNHO e só entra em Aprovações — e em
    -- Contas a Pagar — quando enviado (fn_darf_enviar_aprovacao).
    UPDATE public.internal_transactions
       SET darf_id = p_darf_id,
           due_date_antes_darf = due_date,
           due_date = p_due_date,
           approval_status = 'RASCUNHO',
           approval_chain = '[]'::jsonb,
           approval_required_levels = 1,
           updated_at = now()
     WHERE id = ANY(v_ids);

    PERFORM public.fn_darf_gravar_encargos(p_darf_id, v_org, v_comp, p_due_date, v_multa, v_juros, p_categoria_encargos);

    PERFORM set_config('darf.rpc', 'off', true);
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
    RETURN p_darf_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_editar(p_darf_id uuid, p_due_date date, p_multa numeric, p_juros numeric, p_dados jsonb, p_categoria_encargos jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    d       public.darfs%ROWTYPE;
    s       record;
    v_multa numeric := COALESCE(p_multa, 0);
    v_juros numeric := COALESCE(p_juros, 0);
    v_multa_atual numeric;
    v_juros_atual numeric;
    v_total_antes numeric;
    v_total_depois numeric;
    v_aprov_antes text;
    v_niveis integer;
    v_cadeia jsonb;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    SELECT * INTO d FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    SELECT * INTO s FROM public.fn_darf_situacao(p_darf_id);

    IF v_multa < 0 OR v_juros < 0 THEN
        RAISE EXCEPTION 'Multa e juros não podem ser negativos.' USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE(sum(amount) FILTER (WHERE reference_id = 'darf-' || p_darf_id || '-multa'), 0),
           COALESCE(sum(amount) FILTER (WHERE reference_id = 'darf-' || p_darf_id || '-juros'), 0),
           COALESCE(sum(amount), 0)
      INTO v_multa_atual, v_juros_atual, v_total_antes
      FROM public.internal_transactions WHERE darf_id = p_darf_id;
    v_aprov_antes := public.fn_darf_aprovacao(p_darf_id);

    IF s.n_pagos > 0 THEN
        IF p_due_date IS DISTINCT FROM d.due_date OR v_multa <> v_multa_atual OR v_juros <> v_juros_atual THEN
            RAISE EXCEPTION 'DARF pago: vencimento, multa e juros só mudam depois de estornar a baixa em Contas a Pagar.'
                USING ERRCODE = 'P0001';
        END IF;
    ELSE
        IF p_due_date IS NULL THEN
            RAISE EXCEPTION 'Informe o vencimento do DARF.' USING ERRCODE = 'P0001';
        END IF;
        -- 09/11/2026: enviado = fechado. Texto IDÊNTICO a MOTIVO_DARF_AGUARDANDO (utils/darf.ts).
        IF v_aprov_antes = 'PENDENTE'
           AND (p_due_date IS DISTINCT FROM d.due_date OR v_multa <> v_multa_atual OR v_juros <> v_juros_atual) THEN
            RAISE EXCEPTION 'DARF aguardando aprovação em Financeiro › Aprovações: vencimento, multa e juros só mudam depois de aprovado ou rejeitado.'
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    PERFORM set_config('darf.rpc', 'on', true);

    UPDATE public.darfs
       SET due_date = COALESCE(p_due_date, due_date),
           codigo_barras = NULLIF(regexp_replace(COALESCE(p_dados ->> 'codigo_barras', ''), '\D', '', 'g'), ''),
           numero_documento = NULLIF(btrim(p_dados ->> 'numero_documento'), ''),
           observacao = NULLIF(btrim(p_dados ->> 'observacao'), ''),
           documento_path = NULLIF(p_dados ->> 'documento_path', ''),
           documento_nome = NULLIF(p_dados ->> 'documento_nome', ''),
           updated_at = now()
     WHERE id = p_darf_id;

    IF s.n_pagos = 0 THEN
        UPDATE public.internal_transactions
           SET due_date = p_due_date, updated_at = now()
         WHERE darf_id = p_darf_id AND party_type = 'TAX' AND due_date IS DISTINCT FROM p_due_date;
        PERFORM public.fn_darf_gravar_encargos(p_darf_id, d.organization_id, d.competencia, p_due_date,
                                               v_multa, v_juros, p_categoria_encargos);

        SELECT COALESCE(sum(amount), 0) INTO v_total_depois
          FROM public.internal_transactions WHERE darf_id = p_darf_id;
        IF v_total_depois <> v_total_antes THEN
            IF v_aprov_antes = 'REJEITADO' THEN
                SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                                 ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
                  INTO v_cadeia FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;
                UPDATE public.internal_transactions
                   SET approval_status = 'REJEITADO', approval_chain = v_cadeia, updated_at = now()
                 WHERE darf_id = p_darf_id AND approval_status IS DISTINCT FROM 'REJEITADO';
            ELSIF v_aprov_antes IN ('APROVADO', 'PENDENTE') THEN
                SELECT nn.niveis INTO v_niveis FROM public.fn_darf_niveis(p_darf_id) nn;
                UPDATE public.internal_transactions
                   SET approval_status = 'PENDENTE', approval_chain = '[]'::jsonb,
                       approval_required_levels = COALESCE(v_niveis, 1), updated_at = now()
                 WHERE darf_id = p_darf_id;
            END IF;
        END IF;
    END IF;

    PERFORM set_config('darf.rpc', 'off', true);
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_enviar_aprovacao(p_darf_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    s record;
    v_niveis integer;
    v_aprov text;
    v_cadeia jsonb;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    PERFORM 1 FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    SELECT * INTO s FROM public.fn_darf_situacao(p_darf_id);
    IF s.n_pagos > 0 THEN
        RAISE EXCEPTION 'DARF pago não vai para aprovação.' USING ERRCODE = 'P0001';
    END IF;
    v_aprov := public.fn_darf_aprovacao(p_darf_id);
    IF v_aprov = 'PENDENTE' THEN
        RAISE EXCEPTION 'Este DARF já está em Financeiro › Aprovações.' USING ERRCODE = 'P0001';
    END IF;
    SELECT n.niveis INTO v_niveis FROM public.fn_darf_niveis(p_darf_id) n;
    -- Reenvio de rejeitado preserva a cadeia (histórico da rejeição); fn_darf_aprovar
    -- só conta o que vem depois da última rejeição. Qualquer outro envio recomeça vazio.
    IF v_aprov = 'REJEITADO' THEN
        SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                         ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
          INTO v_cadeia FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;
    ELSE
        v_cadeia := '[]'::jsonb;
    END IF;

    UPDATE public.internal_transactions
       SET approval_status = 'PENDENTE',
           approval_chain = v_cadeia,
           approval_required_levels = COALESCE(v_niveis, 1),
           updated_at = now()
     WHERE darf_id = p_darf_id;
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_aprovar(p_darf_id uuid, p_nivel integer, p_por text, p_obs text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    n record;
    v_cadeia jsonb;
    v_niveis_aprovados int[];
    v_completo boolean;
    v_status text;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    PERFORM 1 FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    IF public.fn_darf_aprovacao(p_darf_id) <> 'PENDENTE' THEN
        RAISE EXCEPTION 'DARF não está pendente de aprovação.' USING ERRCODE = 'P0001';
    END IF;
    IF p_nivel NOT IN (1, 2) THEN
        RAISE EXCEPTION 'Nível de aprovação inválido.' USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO n FROM public.fn_darf_niveis(p_darf_id);

    SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                     ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
      INTO v_cadeia
      FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;

    v_cadeia := v_cadeia || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'level', p_nivel,
        'role', CASE WHEN p_nivel = 1 THEN n.rotulo1 ELSE n.rotulo2 END,
        'action', 'APROVADO',
        'approved_by', COALESCE(NULLIF(btrim(p_por), ''), auth.jwt() ->> 'email'),
        'approved_at', to_jsonb(now()),
        'notes', NULLIF(btrim(p_obs), ''))));

    -- Só a rodada atual (depois da última rejeição) — mesma regra de
    -- utils/situacaoAprovacaoTitulo.niveisAprovadosNaRodada.
    SELECT array_agg(DISTINCT (x.e ->> 'level')::int) INTO v_niveis_aprovados
      FROM jsonb_array_elements(v_cadeia) WITH ORDINALITY AS x(e, i)
     WHERE x.e ->> 'action' = 'APROVADO'
       AND x.i > COALESCE((SELECT max(y.j) FROM jsonb_array_elements(v_cadeia) WITH ORDINALITY AS y(f, j)
                            WHERE y.f ->> 'action' = 'REJEITADO'), 0);
    v_completo := CASE WHEN n.niveis = 1 THEN 1 = ANY(v_niveis_aprovados)
                       ELSE 1 = ANY(v_niveis_aprovados) AND 2 = ANY(v_niveis_aprovados) END;
    v_status := CASE WHEN v_completo THEN 'APROVADO' ELSE 'PENDENTE' END;

    UPDATE public.internal_transactions
       SET approval_chain = v_cadeia,
           approval_status = v_status,
           approval_required_levels = n.niveis,
           updated_at = now()
     WHERE darf_id = p_darf_id;
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
    RETURN v_status;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_darf_rejeitar(p_darf_id uuid, p_por text, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca ao entrar, devolvido ao sair.
    v_alcada_antes text := current_setting('orcacloud.alcada_servidor', true);
    v_cadeia jsonb;
BEGIN
    -- Grava aprovação de propósito: a trava (trg_alcada_guarda) reconhece a marca.
    PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
    IF NULLIF(btrim(p_motivo), '') IS NULL THEN
        RAISE EXCEPTION 'Informe o motivo da rejeição.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.darfs WHERE id = p_darf_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DARF não encontrado ou sem acesso.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM 1 FROM public.internal_transactions WHERE darf_id = p_darf_id ORDER BY id FOR UPDATE;
    IF public.fn_darf_aprovacao(p_darf_id) <> 'PENDENTE' THEN
        RAISE EXCEPTION 'DARF não está pendente de aprovação.' USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE((array_agg(COALESCE(it.approval_chain, '[]'::jsonb)
                     ORDER BY jsonb_array_length(COALESCE(it.approval_chain, '[]'::jsonb)) DESC))[1], '[]'::jsonb)
      INTO v_cadeia
      FROM public.internal_transactions it WHERE it.darf_id = p_darf_id;
    v_cadeia := v_cadeia || jsonb_build_array(jsonb_build_object(
        'level', 1, 'role', 'Rejeição', 'action', 'REJEITADO',
        'approved_by', COALESCE(NULLIF(btrim(p_por), ''), auth.jwt() ->> 'email'),
        'approved_at', to_jsonb(now()), 'notes', btrim(p_motivo)));

    UPDATE public.internal_transactions
       SET approval_chain = v_cadeia, approval_status = 'REJEITADO', updated_at = now()
     WHERE darf_id = p_darf_id;
    PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_reconcile_group(p_bank_ids uuid[], p_internal_ids uuid[], p_mode text, p_params jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    -- Alçada no servidor (28/11/2026): valor da marca antes do clone, devolvido depois dele.
    v_alcada_antes text;
    -- Origens cujo `amount` a sincronização regrava (upsert/delete+insert pela
    -- origem, SEM poupar título pago — levantamento de 29/09/2026 no plano):
    -- mudar o valor aqui seria desfeito em silêncio. Mesma lista de
    -- ORIGENS_VALOR_SINCRONIZADO (utils/reconciliationSelection.ts).
    c_origens_sync  constant text[] := ARRAY['PROJECT', 'COMMERCIAL', 'PURCHASE_ORDER', 'CONTRACT_PARCELADO', 'CONTRACT_MEASUREMENT', 'CONTRACT_AVISTA', 'CONTRACT_RECURRING', 'LABOR', 'DEBT_INSTALLMENT', 'BOLETO'];

    v_org           uuid;
    v_org_extrato   uuid;
    v_conta         uuid;
    v_dir           text;
    v_n_bank        int;
    v_n_int         int;
    v_n_dir         int;
    v_sum_bank      numeric;
    v_sum_int       numeric;
    v_diff          numeric;
    v_tol           numeric;
    v_max_date      date;
    v_params        jsonb := COALESCE(p_params, '{}'::jsonb);
    v_cat           text;
    v_new_id        uuid;
    v_created       uuid[] := ARRAY[]::uuid[];
    v_saldo_id      uuid;
    v_match_ids     uuid[] := ARRAY[]::uuid[];
    v_ret           jsonb;
    v_split         public.internal_transactions%ROWTYPE;
    v_first         public.internal_transactions%ROWTYPE;
    v_antes         jsonb;
    v_bid           uuid;
    v_iid           uuid;
    v_residual      numeric;
BEGIN
    IF p_mode NOT IN ('EXACT', 'ADJUSTMENT', 'EXCESS', 'PARTIAL', 'ADJUST_VALUE') THEN
        RAISE EXCEPTION 'Modo de conciliação inválido: %', p_mode USING ERRCODE = 'check_violation';
    END IF;

    SELECT array_agg(DISTINCT x) INTO p_bank_ids FROM unnest(p_bank_ids) x WHERE x IS NOT NULL;
    SELECT array_agg(DISTINCT x) INTO p_internal_ids FROM unnest(p_internal_ids) x WHERE x IS NOT NULL;
    IF COALESCE(array_length(p_bank_ids, 1), 0) = 0 OR COALESCE(array_length(p_internal_ids, 1), 0) = 0 THEN
        RAISE EXCEPTION 'Selecione ao menos 1 movimento do extrato e 1 lançamento.' USING ERRCODE = 'check_violation';
    END IF;

    -- Trava tudo antes de decidir (ordem por id evita deadlock entre duas abas).
    PERFORM 1 FROM public.bank_transactions WHERE id = ANY(p_bank_ids) ORDER BY id FOR UPDATE;
    PERFORM 1 FROM public.internal_transactions WHERE id = ANY(p_internal_ids) ORDER BY id FOR UPDATE;

    SELECT count(*), sum(abs(amount)), min(organization_id::text)::uuid, max(transaction_date),
           CASE WHEN count(DISTINCT bank_account_id) = 1 THEN min(bank_account_id::text)::uuid END
      INTO v_n_bank, v_sum_bank, v_org_extrato, v_max_date, v_conta
      FROM public.bank_transactions WHERE id = ANY(p_bank_ids);
    -- valor_esperado = bruto menos os tributos retidos pelo cliente (o que o
    -- banco de fato credita). Sem retenção é igual ao amount.
    SELECT count(*), sum(abs(public.valor_esperado(it))), min(it.organization_id::text)::uuid
      INTO v_n_int, v_sum_int, v_org
      FROM public.internal_transactions it WHERE it.id = ANY(p_internal_ids);

    IF v_n_bank <> array_length(p_bank_ids, 1) THEN
        RAISE EXCEPTION 'Movimento bancário não encontrado (ou sem acesso).' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_n_int <> array_length(p_internal_ids, 1) THEN
        RAISE EXCEPTION 'Lançamento interno não encontrado (ou sem acesso).' USING ERRCODE = 'no_data_found';
    END IF;

    IF (SELECT count(DISTINCT organization_id) FROM public.internal_transactions WHERE id = ANY(p_internal_ids)) > 1 THEN
        RAISE EXCEPTION 'Os lançamentos selecionados são de organizações diferentes — concilie cada organização separadamente.' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.bank_transactions bt
                WHERE bt.id = ANY(p_bank_ids)
                  AND bt.organization_id <> v_org
                  AND NOT public.fn_conta_atende_org(bt.bank_account_id, v_org)) THEN
        RAISE EXCEPTION 'Há movimento de conta bancária que não atende a organização dos lançamentos. Para aceitar, marque a organização em Minha Organização › Contas › "Atende também".' USING ERRCODE = 'check_violation';
    END IF;

    SELECT min(direction), count(DISTINCT direction) INTO v_dir, v_n_dir FROM (
        SELECT direction FROM public.bank_transactions WHERE id = ANY(p_bank_ids)
        UNION ALL
        SELECT direction FROM public.internal_transactions WHERE id = ANY(p_internal_ids)) d;
    IF v_n_dir > 1 THEN
        RAISE EXCEPTION 'A seleção mistura entradas e saídas — concilie cada direção separadamente.' USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (SELECT 1 FROM public.bank_transactions
                WHERE id = ANY(p_bank_ids) AND status IN ('MATCHED', 'IGNORED', 'TRANSFER', 'LOCKED')) THEN
        RAISE EXCEPTION 'Há movimento do extrato já conciliado, ignorado, transferência ou bloqueado na seleção.' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.internal_transactions
                WHERE id = ANY(p_internal_ids) AND status IN ('CONCILIATED', 'CANCELLED')) THEN
        RAISE EXCEPTION 'Há lançamento já conciliado ou cancelado na seleção.' USING ERRCODE = 'check_violation';
    END IF;

    v_diff := round(v_sum_bank - v_sum_int, 2);

    -- ── Resolve a diferença conforme o modo ─────────────────────────────────
    IF p_mode = 'EXACT' THEN
        v_tol := GREATEST(
            0.01,
            COALESCE((v_params->>'tolerance_abs')::numeric, 0),
            COALESCE((v_params->>'tolerance_pct')::numeric, 0) / 100 * GREATEST(v_sum_bank, v_sum_int));
        IF abs(v_diff) >= v_tol THEN
            RAISE EXCEPTION 'Extrato (%) e lançamentos (%) têm diferença de % — use um ajuste.',
                v_sum_bank, v_sum_int, v_diff USING ERRCODE = 'check_violation';
        END IF;

    ELSIF abs(v_diff) < 0.01 THEN
        RAISE EXCEPTION 'Não há diferença a ajustar — use Conciliar.' USING ERRCODE = 'check_violation';

    ELSIF p_mode = 'ADJUSTMENT' THEN
        v_cat := NULLIF(btrim(v_params->>'category'), '');
        IF v_cat IS NULL THEN
            RAISE EXCEPTION 'Escolha a categoria do ajuste.' USING ERRCODE = 'check_violation';
        END IF;
        SELECT * INTO v_first FROM public.internal_transactions WHERE id = ANY(p_internal_ids) ORDER BY amount DESC, id LIMIT 1;
        -- Mesma convenção de fn_reconcile_match: resíduo em "sinal de caixa".
        v_residual := (CASE WHEN v_dir = 'CREDIT' THEN 1 ELSE -1 END) * v_diff;
        INSERT INTO public.internal_transactions
            (organization_id, source_system, transaction_date, amount, direction, description,
             category, status, payment_date, bank_reconciled_at, project_id, cost_center_id, created_by, payment_account_id)
        VALUES
            (v_org, 'MANUAL', v_max_date, abs(v_residual),
             CASE WHEN v_residual > 0 THEN 'CREDIT' ELSE 'DEBIT' END,
             'Ajuste de conciliação (' || v_cat || ')',
             v_cat, 'CONCILIATED', v_max_date, now(), v_first.project_id, v_first.cost_center_id, auth.uid(), v_conta)
        RETURNING id INTO v_new_id;
        v_created := v_created || v_new_id;

    ELSIF p_mode = 'EXCESS' THEN
        IF v_diff < 0 THEN
            RAISE EXCEPTION 'O extrato é menor que os lançamentos — não há excedente para lançar.' USING ERRCODE = 'check_violation';
        END IF;
        INSERT INTO public.internal_transactions
            (organization_id, source_system, transaction_date, due_date, amount, direction, description,
             category, status, payment_date, bank_reconciled_at, supplier_id, party_id,
             entity_name, party_name, party_type, project_id, cost_center_id, created_by)
        VALUES
            (v_org, 'MANUAL', v_max_date, v_max_date, v_diff, v_dir,
             COALESCE(NULLIF(btrim(v_params->>'description'), ''), 'Excedente de conciliação'),
             NULLIF(btrim(v_params->>'category'), ''), 'CONCILIATED', v_max_date, now(),
             NULLIF(v_params->>'supplier_id', '')::uuid, NULLIF(v_params->>'party_id', '')::uuid,
             -- O credor pode ser colaborador (sem FK possível): o nome sempre vai.
             NULLIF(btrim(v_params->>'entity_name'), ''), NULLIF(btrim(v_params->>'entity_name'), ''),
             CASE WHEN NULLIF(btrim(v_params->>'entity_name'), '') IS NULL THEN NULL
                  WHEN v_dir = 'CREDIT' THEN 'CLIENT' ELSE 'SUPPLIER' END,
             NULLIF(v_params->>'project_id', '')::uuid, NULLIF(v_params->>'cost_center_id', '')::uuid, auth.uid())
        RETURNING id INTO v_new_id;
        -- Entra no grupo como um lançamento a mais: vinculado a todo o extrato
        -- (fn_reconcile_match grava nele a conta real).
        p_internal_ids := p_internal_ids || v_new_id;
        v_created := v_created || v_new_id;

    ELSIF p_mode = 'PARTIAL' THEN
        IF v_diff > 0 THEN
            RAISE EXCEPTION 'O extrato é maior que os lançamentos — não há saldo a deixar em aberto.' USING ERRCODE = 'check_violation';
        END IF;
        SELECT * INTO v_split FROM public.internal_transactions
         WHERE id = NULLIF(v_params->>'split_internal_id', '')::uuid AND id = ANY(p_internal_ids);
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Escolha, entre os lançamentos selecionados, qual fica com o saldo em aberto.' USING ERRCODE = 'check_violation';
        END IF;
        IF v_split.source_system = ANY(c_origens_sync) THEN
            RAISE EXCEPTION 'O valor de lançamentos de origem % é regravado pela sincronização — não dá para desmembrar aqui.', v_split.source_system USING ERRCODE = 'check_violation';
        END IF;
        IF abs(v_split.amount) <= abs(v_diff) THEN
            RAISE EXCEPTION 'O lançamento escolhido (%) não é maior que a diferença (%).', v_split.amount, abs(v_diff) USING ERRCODE = 'check_violation';
        END IF;

        v_antes := jsonb_build_object('id', v_split.id, 'amount', v_split.amount);
        UPDATE public.internal_transactions
           SET amount = abs(v_split.amount) - abs(v_diff),
               updated_at = now()
         WHERE id = v_split.id;
        -- 28/11/2026 (alçada): a baixa do valor passou pela trava, que pode ter devolvido o título
        -- à aprovação (divergia do que foi aprovado). O clone copia o título COMO FICOU.
        SELECT * INTO v_split FROM public.internal_transactions WHERE id = v_split.id;

        -- O saldo é um CLONE do título (credor, categoria, obra, CC, vencimento,
        -- aprovação…) só com o que precisa mudar. reference_id vai NULL: o índice
        -- único é (organization_id, reference_id, entry_type).
        -- Só este INSERT grava aprovação de propósito (o clone nasce com a do título): a marca liga
        -- aqui e volta logo depois; orcacloud.alcada_clone_de diz ao gatilho do retrato de quem o
        -- clone herda o retrato (fn_alcada_retrato_acompanha).
        v_alcada_antes := current_setting('orcacloud.alcada_servidor', true);
        PERFORM set_config('orcacloud.alcada_servidor', 'on', true);
        PERFORM set_config('orcacloud.alcada_clone_de', v_split.id::text, true);
        INSERT INTO public.internal_transactions
        SELECT (jsonb_populate_record(v_split, jsonb_build_object(
                    'id', gen_random_uuid(),
                    'amount', abs(v_diff),
                    'original_amount', NULL,
                    'discount_type', NULL,
                    'discount_amount', NULL,
                    'source_system', 'MANUAL',
                    'reference_id', NULL,
                    'description', 'Saldo de ' || COALESCE(v_split.description, 'lançamento'),
                    'status', 'PENDING',
                    'business_status', CASE WHEN v_split.business_status IN ('PAGO', 'RECEBIDO', 'PARCIAL')
                                            THEN NULL ELSE v_split.business_status END,
                    'payment_date', NULL,
                    'bank_reconciled_at', NULL,
                    'journal_entry_id', NULL,
                    'created_by', auth.uid(),
                    'created_at', now(),
                    'updated_at', now()))).*
        RETURNING id INTO v_saldo_id;
        PERFORM set_config('orcacloud.alcada_clone_de', '', true);
        PERFORM set_config('orcacloud.alcada_servidor', COALESCE(v_alcada_antes, 'off'), true);

    ELSIF p_mode = 'ADJUST_VALUE' THEN
        IF array_length(p_internal_ids, 1) <> 1 THEN
            RAISE EXCEPTION 'Ajustar valor exige exatamente 1 lançamento selecionado.' USING ERRCODE = 'check_violation';
        END IF;
        SELECT * INTO v_first FROM public.internal_transactions WHERE id = p_internal_ids[1];
        -- Exceção (17/10/2026): parcela de contrato com valor VARIÁVEL (por medição).
        -- O valor real é o que saiu do banco, e a sincronização do contrato não regrava
        -- parcela baixada (contractService, mesmo plano).
        IF v_first.source_system = ANY(c_origens_sync) AND NOT public.valor_variavel(v_first) THEN
            RAISE EXCEPTION 'O valor de lançamentos de origem % é regravado pela sincronização — não dá para ajustar aqui.', v_first.source_system USING ERRCODE = 'check_violation';
        END IF;
        v_antes := jsonb_build_object('id', v_first.id, 'amount', v_first.amount);
        UPDATE public.internal_transactions
           SET amount = v_sum_bank,
               updated_at = now()
         WHERE id = v_first.id;
    END IF;

    -- ── Vínculos: todo extrato × todo lançamento do grupo ───────────────────
    FOREACH v_bid IN ARRAY p_bank_ids LOOP
        FOREACH v_iid IN ARRAY p_internal_ids LOOP
            v_ret := public.fn_reconcile_match(v_bid, v_iid, 'MANUAL', 100, NULL);
            v_match_ids := v_match_ids || (v_ret->>'match_id')::uuid;
        END LOOP;
    END LOOP;

    -- O ajuste pode ter direção OPOSTA ao grupo (desconto num recebimento, por
    -- exemplo): fn_reconcile_match recusaria. Vínculo direto, como o ajuste por par.
    IF p_mode = 'ADJUSTMENT' THEN
        INSERT INTO public.reconciliation_matches (bank_transaction_id, internal_transaction_id, match_type, confidence_score, created_by)
        SELECT b, v_created[1], 'MANUAL', 100, auth.uid() FROM unnest(p_bank_ids) b
        ON CONFLICT (bank_transaction_id, internal_transaction_id) DO NOTHING;
    END IF;

    INSERT INTO public.reconciliation_audit_log (organization_id, user_id, event_type, target_id, payload)
    VALUES (v_org_extrato, auth.uid(), 'MATCH', p_bank_ids[1], jsonb_build_object(
        'action', 'RECONCILE_GROUP', 'mode', p_mode,
        'bank_ids', to_jsonb(p_bank_ids), 'internal_ids', to_jsonb(p_internal_ids),
        'sum_bank', v_sum_bank, 'sum_internal', v_sum_int, 'diff', v_diff,
        'created_ids', to_jsonb(v_created), 'split_saldo_id', v_saldo_id,
        'antes', v_antes, 'params', v_params, 'internal_org', v_org));

    RETURN jsonb_build_object(
        'match_ids', to_jsonb(v_match_ids),
        'created_ids', to_jsonb(v_created),
        'split_saldo_id', v_saldo_id,
        'diff', v_diff);
END;
$function$;

-- ACL viva das 6: postgres, authenticated, service_role (CREATE OR REPLACE a mantém; repetida).
REVOKE ALL ON FUNCTION public.fn_darf_criar(uuid, uuid[], date, numeric, numeric, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_editar(uuid, date, numeric, numeric, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_enviar_aprovacao(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_aprovar(uuid, integer, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_darf_rejeitar(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_reconcile_group(uuid[], uuid[], text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_darf_criar(uuid, uuid[], date, numeric, numeric, jsonb, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_editar(uuid, date, numeric, numeric, jsonb, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_enviar_aprovacao(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_aprovar(uuid, integer, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_darf_rejeitar(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_reconcile_group(uuid[], uuid[], text, jsonb) TO authenticated, service_role;

-- ── 7. Os gatilhos no título ──────────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_alcada_guarda ON public.internal_transactions;
CREATE TRIGGER trg_alcada_guarda BEFORE INSERT OR UPDATE ON public.internal_transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_alcada_guarda();

DROP TRIGGER IF EXISTS trg_alcada_retrato ON public.internal_transactions;
CREATE TRIGGER trg_alcada_retrato AFTER INSERT OR UPDATE ON public.internal_transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_alcada_retrato_acompanha();

-- Primeiro da fila: o PostgreSQL dispara os gatilhos de mesmo momento pela ordem do NOME (byte a
-- byte). Um BEFORE que viesse antes mudaria NEW antes de a trava ver o que o cliente mandou.
DO $do$
DECLARE
    v_antes text;
BEGIN
    SELECT string_agg(t.tgname, ', ') INTO v_antes
      FROM pg_trigger t
     WHERE t.tgrelid = 'public.internal_transactions'::regclass
       AND NOT t.tgisinternal
       AND t.tgtype & 2 = 2                                   -- BEFORE
       AND t.tgname COLLATE "C" < 'trg_alcada_guarda' COLLATE "C";
    IF v_antes IS NOT NULL THEN
        RAISE EXCEPTION 'Gatilho BEFORE antes de trg_alcada_guarda em internal_transactions: %', v_antes;
    END IF;
END
$do$;

-- ── 8. Backfill: o retrato do estado atual de todo título com aprovação ───────
-- Depois do gatilho (que já trava a tabela até o COMMIT): nada escapa entre os dois. Só INSERT no
-- retrato; nenhum UPDATE em internal_transactions. Reaplicar não muda o que já existe.
INSERT INTO public.titulo_aprovacao_retrato
    (transaction_id, organization_id, direction, amount, supplier_id, employee_id, party_id, party_name)
SELECT t.id, t.organization_id, t.direction, t.amount, t.supplier_id, t.employee_id, t.party_id, t.party_name
  FROM public.internal_transactions t
 WHERE t.approval_status = 'APROVADO'
    OR jsonb_array_length(CASE WHEN jsonb_typeof(t.approval_chain) = 'array' THEN t.approval_chain ELSE '[]'::jsonb END) > 0
ON CONFLICT (transaction_id) DO NOTHING;

COMMIT;
