-- =============================================================================
-- Edital de assembleia como modelo editável do gerador de documentos — E1 (banco).
-- Plano: docs/planos/2026-11-27-edital-assembleia-modelo.md ("Decisões", "Desenho", Task E1).
-- Prova: scripts/teste-edital-assembleia.sql
-- Depende de (aplicadas em produção): Ofícios (aplicar_20271007000400, 20271008000100,
--   20271008000200, 20271010000100, 20271010000500, 20271010000600) e Assembleias
--   (aplicar_20271125860000/860100/860200, aplicar_20271126860000, 20271126950300) e a trava de
--   aprovação dos ofícios (aplicar_20271128410000 — colunas exige_* e os gatilhos; ver E1b).
--   Toda função recriada aqui foi copiada da definição VIVA (pg_get_functiondef, 27/11).
--
-- O que muda, e por quê (decisões do usuário de 27/11):
--   1. TIPO NOVO `EDITAL_ASSEMBLEIA` em doc_gen_modelos/doc_gen_documentos (CHECK) e na
--      Nomenclatura (`document_numbering_settings.doc_type`, CHECK re-declarado com a lista
--      INTEIRA lida do banco + o novo). Padrão do catálogo: ED-001/2026 (prefixo ED, 3
--      dígitos, ano no fim, reinicia a cada ano) — services/documentNumbering/catalog.ts.
--   2. VÍNCULO: doc_gen_documentos.assembleia_id (FK SET NULL) e
--      condominio_assembleias.edital_documento_id (→ condominio_documentos, categoria nova
--      EDITAL, FK SET NULL). "O edital da assembleia" = o documento NÃO cancelado dela —
--      no máximo um por assembleia (índice único parcial). O gatilho
--      trg_doc_gen_edital_assembleia confere: só EDITAL_ASSEMBLEIA tem assembleia; a org do
--      documento é a que OPERA o condomínio (fn_org_do_condominio); o edital nasce com a
--      assembleia em RASCUNHO; o edital de assembleia já convocada não se cancela.
--   3. EMISSÃO PELO TIPO: doc_gen_emitir vira invólucro (mesma assinatura, mesma conferência
--      de membro, mesmas mensagens para o ofício) de `_doc_gen_emitir_nucleo`, que numera
--      pelo `tipo_documental` do documento (OFICIO segue OF-…/ano, com a mesma máscara e o
--      mesmo contador). O contador é incrementado DENTRO do núcleo (o mesmo INSERT … ON
--      CONFLICT de fn_next_document_seq, sem a conferência de membro, que o síndico não
--      passaria — a autorização é dos invólucros). Documento de assembleia grava o evento
--      EDITAL_EMITIDO na assembleia (ator + papel).
--   4. CONVOCAR EXIGE EDITAL EMITIDO E PUBLICADO: `_assembleia_convocar` recusa sem edital
--      emitido (P0001 / HINT sem_edital) e sem o PDF dele ligado (edital_nao_publicado) —
--      DEPOIS das regras de antes (datas, pauta, aviso, frações), que mantêm os HINTs.
--   5. EDITAL EMITIDO TRAVA A ASSEMBLEIA: `_assembleia_trava` recusa mudar o rascunho, a
--      pauta e excluir a assembleia com edital emitido (23514 / assembleia_travada, frase
--      "O edital … já foi emitido"). Mudar = cancelar o documento (doc_gen_tramitar →
--      CANCELADO) e emitir outro. Assembleia que já teve edital numerado não se exclui
--      (o número fica ligado a ela); rascunho de edital sai junto com a assembleia.
--   6. PORTAS: gestor — condominio_assembleia_edital_criar, condominio_assembleia_vincular_edital;
--      síndico (porta da B1, _assembleia_exige_sindico) — sindico_portal_edital_contexto,
--      sindico_portal_edital_criar, sindico_portal_edital_emitir, sindico_portal_edital_vincular,
--      sindico_portal_edital_salvar (E1b).
--      O síndico é o ATOR (client_id), papel SINDICO, como na B1.
--      Aprovação/assinatura do modelo valem para o síndico também: modelo que exige
--      aprovação recusa a emissão até a administradora aprovar o rascunho no app
--      (HINT edital_exige_aprovacao / edital_em_aprovacao).
--   7. condominio_documentos.categoria ganha EDITAL; o edital vinculado "fica com a
--      assembleia" no portal do síndico (fn_sindico_motivo_documento_preso); a validação
--      pública (QR) diz "Edital de assembleia" em vez de "Ofício".
--
-- Erros novos (P0001 + HINT): sem_edital, edital_nao_publicado, sem_modelo,
--   edital_exige_aprovacao, edital_em_aprovacao, edital_documento_invalido (vincular);
--   edital_invalido (gatilho do documento, 42501 ou P0001). Recusa de cancelar edital de
--   assembleia convocada: 23514 / edital_de_assembleia_convocada.
--
-- Revisão E1, rodada 1 (27/11): (1) condominio_documentos.doc_gen_documento_id diz de qual
--   edital numerado é o PDF; vincular só aceita o PDF do edital emitido ATUAL; cancelar o
--   edital esconde o PDF dele do portal (visivel_portal = false, fica como histórico) e
--   desliga edital_documento_id da assembleia em rascunho. (2) Convocar exige também o PDF
--   publicado (edital_nao_publicado). (3) Edital nasce RASCUNHO pela API (INSERT EMITIDO,
--   com número ou já aprovado é recusado; só com docgen.emitindo). (4) A emissão trava a
--   assembleia FOR NO KEY UPDATE. (5) Emitir edital (gestor e síndico) exige assembleia em
--   RASCUNHO.
--
-- E1b (28/11) — rebase sobre a aplicar_20271128410000_docgen_aprovacao_trava (APLICADA em
--   28/11, PR #802): doc_gen_documentos.exige_aprovacao/exige_assinatura (cópia do modelo NA
--   CRIAÇÃO, preenchida por trg_doc_gen_trava_entrada; o cliente não manda nem muda),
--   trg_alcada_guarda e trg_doc_gen_trava_entrada. Das funções desta migration, só
--   doc_gen_emitir foi recriada lá (doc_gen_assinar, fn_doc_gen_trava_entrada e fn_alcada_guarda
--   não são tocadas aqui). Conferido contra a definição VIVA (pg_get_functiondef, 28/11): a
--   única diferença de conteúdo da viva para a de 27/11 é a leitura da exigência — que agora
--   o núcleo (_doc_gen_emitir_nucleo) e a porta do síndico (edital_exige_aprovacao) fazem do
--   DOCUMENTO (v_doc.exige_*), nunca de doc_gen_modelos; GRANT de doc_gen_emitir repete o
--   service_role da viva. _assembleia_edital_criar não manda exige_* (o gatilho preenche:
--   dentro da função DEFINER current_user é o dono, que o gatilho trata como servidor) e a
--   versão 1 deixa exige_* de fora. Ordem dos gatilhos BEFORE em doc_gen_documentos:
--   trg_alcada_guarda → trg_doc_gen_congelar → trg_doc_gen_edital_assembleia →
--   trg_doc_gen_trava_entrada (INSERT de edital APROVADO cai na primeira, 42501 sem HINT).
--   Porta nova sindico_portal_edital_salvar (+ _edital_campo_texto): o síndico grava os campos
--   livres do rascunho (caixa "Dados do edital" da E5). O gestor não precisa de porta: grava
--   doc_gen_documentos.conteudo pela RLS de sempre (doc_gen_documentos_update = membro da org;
--   docGenDocumentoService.salvar).
--
-- E1b, revisão adversarial (28/11) — decisões do coordenador, por analogia com as do usuário:
--   (1) Edital em rascunho acompanha a assembleia: mudar dados da assembleia ou a pauta com o
--       edital EM APROVAÇÃO é recusado (HINT edital_em_aprovacao); com o edital APROVADO, ele
--       volta a RASCUNHO (como fn_doc_gen_congelar faz quando o texto muda) e a versão sobe (as
--       assinaturas da versão anterior deixam de valer); o assunto acompanha o título
--       ("Convocação — <título>"). Vale para gestor e síndico (está na trava, via
--       _assembleia_edital_acompanha).
--   (2) Assembleia com edital não cancelado não muda de condomínio (HINT
--       edital_impede_mudar_predio); o núcleo da emissão confere, depois do lock, que a org e o
--       condomínio do edital são os da assembleia (edital_invalido).
--   (3) _edital_campo_texto com gramática estrita (quem fica dentro de quem; attrs por tipo:
--       textAlign ∈ left/center/right/justify (ou null), level ∈ 1..3, start inteiro ≥ 1; texto
--       não vazio) e limite de 64 KB do conteúdo inteiro depois do merge.
--   (4) O tipo do modelo é o tipo do documento (INSERT e troca de modelo_id, qualquer
--       escritor); pela API, tipo_documental e assembleia_id não mudam. Em
--       fn_doc_gen_trava_entrada (recriada da definição VIVA da 20271128410000; só esses dois
--       acréscimos — ROLLBACK desta parte = o corpo da 410000).
--   (5) _doc_gen_emitir_nucleo recebe a org que o invólucro conferiu (p_org) e reconfere depois
--       do FOR UPDATE, sem mudar a ordem dos locks (assembleia → documento).
--   (6) Deadlock raro cancelar × emitir (cancelar trava documento → assembleia FOR SHARE;
--       emitir trava assembleia → documento): ADIADO, mesma classe registrada na revisão da E1.
--       O Postgres desfaz uma das duas (40P01) e a tela repete; nenhuma grava pela metade.
--
-- E1b r3 (re-revisão, 28/11):
--   • _assembleia_edital_acompanha age NO MÁXIMO UMA VEZ por documento por transação (marca
--     local edital.acompanhou_d<id>) e só com mudança real; sem mudança, nada muda na aprovação,
--     na versão nem no histórico. A pauta do síndico (sindico_portal_assembleia_salvar_itens,
--     recriada da VIVA da B1) não reescreve quando a pauta recebida é igual à gravada — escolha
--     em vez de gatilho por comando: a RPC apaga e reinsere em DOIS comandos, então um gatilho
--     AFTER por comando veria a pauta vazia no meio. O gestor grava a pauta
--     pela tabela (condominioAssembleiaService.salvarItens) e faz a mesma comparação no cliente
--     antes de apagar; mudança real da pauta pelo gestor são duas transações (apagar, inserir) e
--     a versão sobe nas duas — fechar isso é uma porta de pauta do gestor (E4).
--   • Gramática do campo livre aceita o que o TipTap v3 grava: orderedList {start, type} (type
--     null ou o tipo de lista do HTML: 1, a, A, i, I) e hardBreak com as mesmas marcas do texto.
--   • Excluir assembleia rascunho com o edital em aprovação: recusado (edital_em_aprovacao).
--   • E1b r4: com a marca ligada, o edital APROVADO no meio da transação volta a rascunho de novo;
--     a pauta do síndico confere o estado (convocada/instalada/encerrada/cancelada/edital emitido
--     → assembleia_travada) ANTES de comparar "pauta igual".
--   ⚠️ NÃO REAPLICAR a aplicar_20271128410000 depois desta: ela recria fn_doc_gen_trava_entrada
--     sem as regras (a) tipo do modelo = tipo do documento e (b) tipo/assembleia imutáveis pela
--     API. Pelo mesmo motivo, o ROLLBACK da 410000 (corpo dela) fica INCOMPLETO depois desta: ele
--     tiraria (a) e (b) — para desfazer só a 410000, recrie a função a partir DESTA migration.
--
-- E4 r2 (28/11, coordenador): emitir confere a VERSÃO do rascunho depois do lock — fecha a janela
--   entre a conferência do TS e o doc_gen_emitir (a síndica grava, a pauta sobe a versão no meio).
--   doc_gen_emitir(uuid, jsonb) → doc_gen_emitir(uuid, jsonb, integer DEFAULT NULL) e
--   sindico_portal_edital_emitir(text, uuid, uuid) → (…, integer DEFAULT NULL): DROP da assinatura
--   antiga + CREATE (idempotente), REVOKE/GRANT repetidos (doc_gen_emitir: authenticated e
--   service_role, como a viva). p_versao NULL = sem conferência: o ofício (e todo chamador de
--   antes, por posição ou por nome) segue idêntico. Versão diferente → P0001 / HINT
--   edital_versao_desatualizada. O núcleo ganha p_versao (obrigatório; só os invólucros o chamam).
--
-- E5 r1 (28/11, revisão da E5):
--   • DECISÃO DO USUÁRIO (28/11): "Só o dela, e marcado". A síndica só publica o PDF do edital que
--     ELA emitiu pelo portal; o edital emitido pela administradora só a administradora publica. O
--     contexto do síndico (sindico_portal_edital_contexto) passa a dizer QUEM emitiu, lido do evento
--     EDITAL_EMITIDO que o núcleo já grava (papel + ator): `emissao = { papel, por_voce }` — a Edge
--     Function recusa (409) publicar quando `por_voce` não é verdadeiro. A validação pública
--     (doc_gen_validar) devolve `emitido_pelo_portal` = "Portal do Síndico — <nome>", CALCULADO do
--     evento EDITAL_EMITIDO (papel SINDICO) do edital — E5 r2: nada de metadados do GED, que membro
--     da organização edita (um ofício "marcado" à mão, ou a marca apagada). No GED a marca fica só
--     como informação (`publicado_por`).
--   • Corrida cancelar × publicar: gatilho BEFORE INSERT/UPDATE em condominio_documentos
--     (_condominio_documento_do_edital) — PDF ligado a documento numerado só com o documento fora de
--     RASCUNHO e de CANCELADO, conferido com FOR SHARE na linha do documento (o cancelamento, que
--     trava a linha FOR UPDATE, espera ou é esperado e, depois, tira o PDF do portal). E
--     fn_doc_gen_congelar (recriada da VIVA, um acréscimo marcado) recusa registrar arquivo do GED
--     em documento CANCELADO. Vale para gestor e síndico (e para o ofício, que nunca arquiva depois
--     de cancelado). HINT novo: edital_nao_publicavel.
--
-- REGRA #7:
--   Pergunta 1 — nenhuma policy nova (doc_gen_documentos e condominio_* mantêm as suas;
--   edital_documento_id NÃO entra nos GRANTs de coluna de authenticated: só pelas RPCs).
--   Pergunta 2 — toda função nova/recriada SECURITY DEFINER com search_path fixo e REVOKE
--   ALL de PUBLIC e anon; núcleo, auxiliares e gatilhos também de authenticated. Portas do
--   gestor e do síndico: GRANT authenticated, autorização DENTRO (membro da org que opera
--   o condomínio / síndico logado com mandato naquele prédio). doc_gen_emitir e
--   doc_gen_validar repetem o REVOKE/GRANT de antes. Exceção: _edital_campo_texto (E1b) é
--   INVOKER (função pura, não lê tabela), search_path fixo, sem EXECUTE para a API.
--
-- Idempotente (IF NOT EXISTS / CREATE OR REPLACE / DROP … IF EXISTS / REVOKE+GRANT).
-- ⚠️ Aplicar à mão: `npx supabase db query --linked -f <este arquivo>`. NUNCA `db push`.
-- =============================================================================

SET lock_timeout = '5s';

BEGIN;

-- ═══ BLOCO 1 — tipos (CHECKs) ═══════════════════════════════════════════════
SET lock_timeout = '5s';

ALTER TABLE public.doc_gen_modelos DROP CONSTRAINT IF EXISTS doc_gen_modelos_tipo_documental_check;
ALTER TABLE public.doc_gen_modelos ADD CONSTRAINT doc_gen_modelos_tipo_documental_check
    CHECK (tipo_documental IN ('OFICIO', 'EDITAL_ASSEMBLEIA'));

ALTER TABLE public.doc_gen_documentos DROP CONSTRAINT IF EXISTS doc_gen_documentos_tipo_documental_check;
ALTER TABLE public.doc_gen_documentos ADD CONSTRAINT doc_gen_documentos_tipo_documental_check
    CHECK (tipo_documental IN ('OFICIO', 'EDITAL_ASSEMBLEIA'));

-- Lista INTEIRA (lida do banco em 27/11: os 14 de aplicar_20271013180000) + o edital.
ALTER TABLE public.document_numbering_settings
    DROP CONSTRAINT IF EXISTS document_numbering_settings_doc_type_check;
ALTER TABLE public.document_numbering_settings
    ADD CONSTRAINT document_numbering_settings_doc_type_check CHECK (doc_type IN (
        'PURCHASE_ORDER', 'QUOTATION', 'SUPPLY_CONTRACT',
        'SERVICE_CONTRACT', 'SERVICE_PROPOSAL', 'SERVICE_CRM_CONTRACT',
        'UNIT_SALE_CONTRACT', 'RENTAL_CONTRACT',
        'SALE_DEAL', 'RENTAL_DEAL', 'CONDO_RATEIO',
        'PURCHASE_REQUEST',
        'OFICIO', 'BOLETO',
        'EDITAL_ASSEMBLEIA'
    ));

ALTER TABLE public.condominio_documentos DROP CONSTRAINT IF EXISTS condominio_documentos_categoria_check;
ALTER TABLE public.condominio_documentos ADD CONSTRAINT condominio_documentos_categoria_check
    CHECK (categoria IN ('CONVENCAO', 'REGULAMENTO', 'ATA', 'MANUAL', 'LAUDO', 'SEGURO', 'OUTRO', 'EDITAL'));

-- ═══ BLOCO 2 — vínculos ═════════════════════════════════════════════════════
SET lock_timeout = '5s';

ALTER TABLE public.doc_gen_documentos
    ADD COLUMN IF NOT EXISTS assembleia_id uuid REFERENCES public.condominio_assembleias(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.doc_gen_documentos.assembleia_id IS
  'Edital de assembleia (tipo EDITAL_ASSEMBLEIA): a assembleia convocada por ele. No máximo um não cancelado por assembleia.';

ALTER TABLE public.doc_gen_documentos DROP CONSTRAINT IF EXISTS doc_gen_documentos_assembleia_so_edital;
ALTER TABLE public.doc_gen_documentos ADD CONSTRAINT doc_gen_documentos_assembleia_so_edital
    CHECK (assembleia_id IS NULL OR tipo_documental = 'EDITAL_ASSEMBLEIA');

CREATE INDEX IF NOT EXISTS doc_gen_documentos_assembleia_idx
    ON public.doc_gen_documentos(assembleia_id) WHERE assembleia_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS doc_gen_documentos_um_edital_por_assembleia
    ON public.doc_gen_documentos(assembleia_id) WHERE assembleia_id IS NOT NULL AND status <> 'CANCELADO';

ALTER TABLE public.condominio_assembleias
    ADD COLUMN IF NOT EXISTS edital_documento_id uuid REFERENCES public.condominio_documentos(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.condominio_assembleias.edital_documento_id IS
  'PDF do edital emitido publicado em condominio_documentos (categoria EDITAL). Só pelas RPCs *_vincular_edital.';
CREATE INDEX IF NOT EXISTS idx_condominio_assembleias_edital
    ON public.condominio_assembleias (edital_documento_id) WHERE edital_documento_id IS NOT NULL;

-- De QUAL documento numerado é o PDF publicado (revisão E1, rodada 1): vincular e convocar
-- só aceitam o PDF do edital emitido ATUAL; cancelar o edital tira o PDF dele do portal.
ALTER TABLE public.condominio_documentos
    ADD COLUMN IF NOT EXISTS doc_gen_documento_id uuid REFERENCES public.doc_gen_documentos(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.condominio_documentos.doc_gen_documento_id IS
  'Edital publicado (categoria EDITAL): o documento numerado (doc_gen_documentos) que este PDF representa.';
ALTER TABLE public.condominio_documentos DROP CONSTRAINT IF EXISTS condominio_documentos_doc_gen_so_edital;
ALTER TABLE public.condominio_documentos ADD CONSTRAINT condominio_documentos_doc_gen_so_edital
    CHECK (doc_gen_documento_id IS NULL OR categoria = 'EDITAL');
-- E4 r1 (28/11): no máximo UM PDF publicado por edital numerado — dois cliques ou duas abas
-- publicando juntos não criam duas linhas (o segundo recebe 23505 e relê a do primeiro).
DROP INDEX IF EXISTS public.idx_condominio_documentos_doc_gen;
CREATE UNIQUE INDEX IF NOT EXISTS condominio_documentos_um_pdf_por_edital
    ON public.condominio_documentos (doc_gen_documento_id) WHERE doc_gen_documento_id IS NOT NULL;

-- ═══ BLOCO 3 — auxiliares do edital ══════════════════════════════════════════
SET lock_timeout = '5s';

-- O edital da assembleia: o documento NÃO cancelado dela (o índice único garante um só).
CREATE OR REPLACE FUNCTION public._assembleia_edital(p_assembleia uuid)
 RETURNS public.doc_gen_documentos
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
    SELECT d.* FROM public.doc_gen_documentos d
     WHERE d.assembleia_id = p_assembleia AND d.status <> 'CANCELADO'
     ORDER BY d.created_at DESC, d.id
     LIMIT 1;
$$;

-- Número do edital EMITIDO (não cancelado) da assembleia; NULL = não tem.
CREATE OR REPLACE FUNCTION public._assembleia_edital_emitido(p_assembleia uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
    SELECT d.numero FROM public.doc_gen_documentos d
     WHERE d.assembleia_id = p_assembleia AND d.status NOT IN ('RASCUNHO', 'CANCELADO') AND d.numero IS NOT NULL
     ORDER BY d.emitido_em DESC NULLS LAST, d.id
     LIMIT 1;
$$;

-- O que o síndico/a tela lê do documento (sem a cadeia de aprovação nem e-mails de autoria).
CREATE OR REPLACE FUNCTION public._edital_json(p_doc public.doc_gen_documentos)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
    SELECT CASE WHEN p_doc.id IS NULL THEN NULL
                ELSE to_jsonb(p_doc) - ARRAY['approval_chain', 'created_by', 'emitido_por'] END;
$$;

-- E1b r2 (decisão 1): a assembleia (ou a pauta) mudou com o edital em RASCUNHO. Em aprovação =
-- recusa; aprovado = volta a rascunho (a aprovação era de outro edital); a versão sobe (a
-- assinatura dada antes não vale para o novo); o assunto acompanha o título. Chamada pela
-- trava (SECURITY DEFINER): grava como servidor.
CREATE OR REPLACE FUNCTION public._assembleia_edital_acompanha(p_assembleia uuid, p_titulo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_doc     public.doc_gen_documentos;
    v_assunto text;
    v_marca   text;
BEGIN
    SELECT * INTO v_doc FROM public.doc_gen_documentos d
     WHERE d.assembleia_id = p_assembleia AND d.status = 'RASCUNHO'
       FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    IF v_doc.approval_status = 'PENDENTE' THEN
        RAISE EXCEPTION 'O edital desta assembleia está em aprovação na administradora: para mudar data, local, título ou pauta, aguarde a decisão (ou retire o edital da aprovação).'
            USING ERRCODE = 'P0001', HINT = 'edital_em_aprovacao';
    END IF;
    v_assunto := CASE WHEN p_titulo IS NOT NULL THEN 'Convocação — ' || p_titulo ELSE v_doc.assunto END;
    -- Uma vez por documento por transação (E1b r3): a pauta reescrita linha a linha dispara a
    -- trava várias vezes no mesmo comando/transação — a versão sobe uma vez. Na mesma transação,
    -- depois disso, só o assunto ainda acompanha o título — SALVO se o edital foi aprovado no meio
    -- (E1b r4): aí a aprovação é de antes desta mudança e o edital volta a rascunho de novo.
    v_marca := 'edital.acompanhou_d' || replace(v_doc.id::text, '-', '');
    IF coalesce(current_setting(v_marca, true), '') = 'on' AND v_doc.approval_status <> 'APROVADO' THEN
        IF v_assunto IS DISTINCT FROM v_doc.assunto THEN
            UPDATE public.doc_gen_documentos SET assunto = v_assunto WHERE id = v_doc.id;
        END IF;
        RETURN;
    END IF;
    PERFORM set_config(v_marca, 'on', true);
    UPDATE public.doc_gen_documentos
       SET approval_status = CASE WHEN approval_status = 'APROVADO' THEN 'RASCUNHO' ELSE approval_status END,
           assunto = v_assunto,
           versao  = versao + 1
     WHERE id = v_doc.id
    RETURNING * INTO v_doc;
    INSERT INTO public.doc_gen_documento_versoes (documento_id, organization_id, versao, snapshot, autor)
    VALUES (v_doc.id, v_doc.organization_id, v_doc.versao,
            to_jsonb(v_doc) - ARRAY['id', 'status', 'numero', 'versao', 'ged_document_id', 'ged_version_id',
                'emitido_por', 'emitido_em', 'approval_status', 'approval_chain', 'approval_required_levels',
                'exige_aprovacao', 'exige_assinatura', 'created_by', 'created_at', 'updated_at'],
            coalesce(auth.jwt() ->> 'email', session_user::text));
END;
$$;

-- ═══ BLOCO 4 — o documento de edital: coerência com a assembleia ═════════════
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public._doc_gen_edital_assembleia()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_a      public.condominio_assembleias;
    v_status text;
    v_marca  text;
BEGIN
    -- Edital nasce RASCUNHO, sem número e sem aprovação: número só pela emissão, aprovação
    -- só pela alçada (fn_doc_gen_congelar é só BEFORE UPDATE — o INSERT direto pela API
    -- com status EMITIDO "satisfaria" o Convocar). A emissão liga docgen.emitindo.
    IF TG_OP = 'INSERT' AND NEW.assembleia_id IS NOT NULL
       AND coalesce(current_setting('docgen.emitindo', true), '') <> 'on'
       AND (NEW.status IS DISTINCT FROM 'RASCUNHO' OR NEW.numero IS NOT NULL
            OR NEW.emitido_em IS NOT NULL OR NEW.emitido_por IS NOT NULL
            OR NEW.approval_status IS DISTINCT FROM 'RASCUNHO'
            OR coalesce(jsonb_array_length(NEW.approval_chain), 0) <> 0) THEN
        RAISE EXCEPTION 'O edital nasce como rascunho: o número sai só pela emissão, e a aprovação só pela alçada.'
            USING ERRCODE = '42501', HINT = 'edital_invalido';
    END IF;

    -- Ligar (INSERT, ou trocar a assembleia de um rascunho).
    IF NEW.assembleia_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.assembleia_id IS DISTINCT FROM OLD.assembleia_id) THEN
        SELECT * INTO v_a FROM public.condominio_assembleias WHERE id = NEW.assembleia_id;
        IF NOT FOUND OR NEW.organization_id IS DISTINCT FROM public.fn_org_do_condominio(v_a.empreendimento_id) THEN
            RAISE EXCEPTION 'O edital é emitido pela organização que opera o condomínio da assembleia.'
                USING ERRCODE = '42501', HINT = 'edital_invalido';
        END IF;
        IF v_a.status <> 'RASCUNHO' THEN
            RAISE EXCEPTION 'O edital nasce com a assembleia em rascunho (esta já foi convocada).'
                USING ERRCODE = 'P0001', HINT = 'edital_invalido';
        END IF;
        IF TG_OP = 'INSERT' AND NEW.empreendimento_id IS NULL THEN
            NEW.empreendimento_id := v_a.empreendimento_id;
        ELSIF NEW.empreendimento_id IS DISTINCT FROM v_a.empreendimento_id THEN
            RAISE EXCEPTION 'O edital é do condomínio da assembleia.'
                USING ERRCODE = 'P0001', HINT = 'edital_invalido';
        END IF;
    END IF;

    -- Cancelar: só enquanto a assembleia não foi convocada (convocada se cancela a assembleia).
    -- FOR SHARE: um Convocar em curso (FOR UPDATE na assembleia) termina antes, e o
    -- cancelamento vê CONVOCADA; cancelado antes, o Convocar vê o edital cancelado.
    IF TG_OP = 'UPDATE' AND NEW.assembleia_id IS NOT NULL
       AND NEW.status = 'CANCELADO' AND OLD.status IS DISTINCT FROM 'CANCELADO' THEN
        SELECT a.status INTO v_status FROM public.condominio_assembleias a WHERE a.id = NEW.assembleia_id FOR SHARE;
        IF v_status IN ('CONVOCADA', 'INSTALADA', 'ENCERRADA') THEN
            RAISE EXCEPTION 'Este é o edital de uma assembleia já convocada: ele não se cancela. Para desfazer a convocação, cancele a assembleia.'
                USING ERRCODE = '23514', HINT = 'edital_de_assembleia_convocada';
        END IF;
        -- Edital cancelado: o PDF dele sai do portal (fica como histórico, não se apaga) e
        -- deixa de ser o edital publicado da assembleia em rascunho (a cancelada não muda mais).
        UPDATE public.condominio_documentos SET visivel_portal = false
         WHERE doc_gen_documento_id = NEW.id AND visivel_portal;
        IF v_status = 'RASCUNHO' THEN
            v_marca := current_setting('app.assembleia_transicao', true);
            PERFORM set_config('app.assembleia_transicao', 'on', true);
            UPDATE public.condominio_assembleias a SET edital_documento_id = NULL
             WHERE a.id = NEW.assembleia_id
               AND a.edital_documento_id IN (SELECT d.id FROM public.condominio_documentos d
                                              WHERE d.doc_gen_documento_id = NEW.id);
            PERFORM set_config('app.assembleia_transicao', coalesce(v_marca, ''), true);
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_doc_gen_edital_assembleia ON public.doc_gen_documentos;
CREATE TRIGGER trg_doc_gen_edital_assembleia
    BEFORE INSERT OR UPDATE ON public.doc_gen_documentos
    FOR EACH ROW EXECUTE FUNCTION public._doc_gen_edital_assembleia();

-- ═══ BLOCO 5 — a trava da assembleia, com o edital (reescrita da VIVA, 860100) ═
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public._assembleia_trava()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_marca  boolean := coalesce(current_setting('app.assembleia_transicao', true), '') = 'on';
    v_pai    uuid;
    v_status text;
    v_msg    text;
    v_edital text;
BEGIN
    -- ── a própria assembleia ────────────────────────────────────────────────
    IF TG_TABLE_NAME = 'condominio_assembleias' THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.status <> 'RASCUNHO' AND NOT v_marca THEN
                v_msg := 'A assembleia nasce como rascunho: convocar, instalar, encerrar e cancelar são ações próprias.';
            END IF;
        ELSIF TG_OP = 'DELETE' THEN
            IF OLD.status <> 'RASCUNHO' THEN
                v_msg := CASE OLD.status
                    WHEN 'ENCERRADA' THEN 'Esta assembleia já foi encerrada: nada mais muda, e ela não se exclui.'
                    WHEN 'CANCELADA' THEN 'Esta assembleia foi cancelada: nada mais muda, e ela não se exclui.'
                    ELSE 'Só rascunho se exclui. Assembleia convocada se cancela.' END;
            ELSE
                -- Edital: emitido (mesmo cancelado depois) é documento numerado, ligado a ela.
                SELECT d.numero INTO v_edital FROM public.doc_gen_documentos d
                 WHERE d.assembleia_id = OLD.id AND d.numero IS NOT NULL
                 ORDER BY d.emitido_em DESC NULLS LAST LIMIT 1;
                IF v_edital IS NOT NULL THEN
                    v_msg := 'Esta assembleia tem edital numerado (' || v_edital || ') e não se exclui: '
                          || 'o número emitido fica ligado a ela.';
                ELSIF EXISTS (SELECT 1 FROM public.doc_gen_documentos d
                               WHERE d.assembleia_id = OLD.id AND d.status = 'RASCUNHO' AND d.approval_status = 'PENDENTE') THEN
                    -- E1b r3: o edital está na fila da administradora — sair junto apagaria o pedido.
                    RAISE EXCEPTION 'O edital desta assembleia está em aprovação na administradora: para excluir a assembleia, aguarde a decisão (ou retire o edital da aprovação).'
                        USING ERRCODE = 'P0001', HINT = 'edital_em_aprovacao';
                ELSE
                    -- Rascunho de edital sai junto (sem número, não é registro de nada).
                    DELETE FROM public.doc_gen_documentos d WHERE d.assembleia_id = OLD.id AND d.status = 'RASCUNHO';
                END IF;
            END IF;
        ELSE -- UPDATE
            -- E1b r2 (decisão 2): com edital (rascunho ou emitido, não cancelado), a assembleia
            -- não muda de condomínio — o edital é da org e do condomínio de antes.
            IF OLD.status = 'RASCUNHO' AND NEW.empreendimento_id IS DISTINCT FROM OLD.empreendimento_id
               AND EXISTS (SELECT 1 FROM public.doc_gen_documentos d
                            WHERE d.assembleia_id = OLD.id AND d.status <> 'CANCELADO') THEN
                RAISE EXCEPTION 'Esta assembleia já tem edital: para mudar o condomínio, cancele o edital antes (rascunho de edital: exclua o rascunho).'
                    USING ERRCODE = '23514', HINT = 'edital_impede_mudar_predio';
            END IF;
            IF NOT v_marca AND OLD.status <> 'RASCUNHO'
               -- Só aviso_id, ata_documento_id e/ou edital_documento_id mudaram, e para NULL:
               -- é o ON DELETE SET NULL de quem tentou excluir o aviso da convocação, a ata
               -- ou o edital publicado.
               AND (to_jsonb(NEW) - 'aviso_id' - 'ata_documento_id' - 'edital_documento_id' - 'updated_at')
                   = (to_jsonb(OLD) - 'aviso_id' - 'ata_documento_id' - 'edital_documento_id' - 'updated_at')
               AND (NEW.aviso_id IS DISTINCT FROM OLD.aviso_id OR NEW.ata_documento_id IS DISTINCT FROM OLD.ata_documento_id
                    OR NEW.edital_documento_id IS DISTINCT FROM OLD.edital_documento_id)
               AND (NEW.aviso_id IS NULL OR NEW.aviso_id IS NOT DISTINCT FROM OLD.aviso_id)
               AND (NEW.ata_documento_id IS NULL OR NEW.ata_documento_id IS NOT DISTINCT FROM OLD.ata_documento_id)
               AND (NEW.edital_documento_id IS NULL OR NEW.edital_documento_id IS NOT DISTINCT FROM OLD.edital_documento_id) THEN
                v_msg := 'Este aviso ou documento pertence a uma assembleia convocada e não pode ser excluído.';
            ELSIF OLD.status = 'CANCELADA' THEN
                v_msg := 'Esta assembleia foi cancelada: nada mais muda.';
            ELSIF OLD.status = 'ENCERRADA' THEN
                -- Só a ata (gerar / gerar de novo), e só pela RPC.
                IF NOT v_marca
                   OR (to_jsonb(NEW) - 'ata_documento_id' - 'updated_at')
                      IS DISTINCT FROM (to_jsonb(OLD) - 'ata_documento_id' - 'updated_at') THEN
                    v_msg := 'Esta assembleia já foi encerrada: nada mais muda.';
                END IF;
            ELSIF NEW.status IS DISTINCT FROM OLD.status AND NOT v_marca THEN
                v_msg := 'O estado da assembleia só muda pelas ações Convocar, Instalar, Encerrar e Cancelar.';
            ELSIF OLD.status <> 'RASCUNHO' AND NOT v_marca THEN
                v_msg := 'Depois de convocada, a assembleia só muda pelas ações do sistema: '
                      || 'data, local e título fazem parte do edital.';
            ELSIF OLD.status = 'RASCUNHO' AND NOT v_marca
                  AND (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
                -- Edital emitido: data, local, título e pauta estão impressos nele.
                v_edital := public._assembleia_edital_emitido(OLD.id);
                IF v_edital IS NOT NULL THEN
                    v_msg := CASE
                        WHEN NEW.edital_documento_id IS NULL AND OLD.edital_documento_id IS NOT NULL
                             AND (to_jsonb(NEW) - 'edital_documento_id' - 'updated_at')
                                 = (to_jsonb(OLD) - 'edital_documento_id' - 'updated_at')
                        THEN 'Este documento é o edital emitido (' || v_edital || ') da assembleia e não pode ser excluído: '
                          || 'cancele o edital antes.'
                        ELSE 'O edital desta assembleia já foi emitido (' || v_edital || '): para mudar data, local, '
                          || 'título ou pauta, cancele o edital e emita outro.' END;
                ELSE
                    -- E1b r2 (decisão 1): o rascunho do edital acompanha (ou recusa, em aprovação).
                    PERFORM public._assembleia_edital_acompanha(OLD.id,
                        CASE WHEN NEW.titulo IS DISTINCT FROM OLD.titulo THEN NEW.titulo END);
                END IF;
            END IF;
        END IF;

        IF v_msg IS NOT NULL THEN
            RAISE EXCEPTION '%', v_msg USING ERRCODE = '23514', HINT = 'assembleia_travada';
        END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
    END IF;

    -- ── itens, unidades, votos: dependem do estado da assembleia ─────────────
    IF TG_OP = 'UPDATE' AND NEW.assembleia_id IS DISTINCT FROM OLD.assembleia_id THEN
        RAISE EXCEPTION 'Item, unidade e voto não trocam de assembleia.'
            USING ERRCODE = '23514', HINT = 'assembleia_travada';
    END IF;

    IF TG_TABLE_NAME = 'condominio_assembleia_votos' AND TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Voto não se apaga: trocar o voto grava a nova escolha, e o histórico guarda todas.'
            USING ERRCODE = '23514', HINT = 'assembleia_travada';
    END IF;

    v_pai := CASE WHEN TG_OP = 'DELETE' THEN OLD.assembleia_id ELSE NEW.assembleia_id END;
    -- FOR SHARE: espera a transição em curso (a RPC trava a assembleia com FOR UPDATE)
    -- e lê o estado já confirmado — nada entra "por baixo" de um Convocar/Encerrar.
    SELECT a.status INTO v_status FROM public.condominio_assembleias a WHERE a.id = v_pai FOR SHARE;

    IF v_status IS NULL THEN
        -- DELETE em cascata da própria assembleia (que já passou pela trava dela).
        -- INSERT/UPDATE sem assembleia: a FK recusa.
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
    END IF;

    IF v_status = 'ENCERRADA' THEN
        v_msg := 'Esta assembleia já foi encerrada: nada mais muda.';
    ELSIF v_status = 'CANCELADA' THEN
        v_msg := 'Esta assembleia foi cancelada: nada mais muda.';
    ELSIF TG_TABLE_NAME = 'condominio_assembleia_itens' THEN
        IF v_status = 'CONVOCADA' THEN
            v_msg := 'Depois de convocada, a pauta não muda. Para mudar a pauta, cancele e convoque outra assembleia.';
        ELSIF v_status = 'INSTALADA'
              AND NOT (TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'deliberacao') = (to_jsonb(OLD) - 'deliberacao')) THEN
            v_msg := 'Com a assembleia instalada, só a deliberação de cada item pode ser escrita.';
        ELSIF v_status = 'RASCUNHO' THEN
            v_edital := public._assembleia_edital_emitido(v_pai);
            IF v_edital IS NOT NULL THEN
                v_msg := 'O edital desta assembleia já foi emitido (' || v_edital || '): para mudar a pauta, '
                      || 'cancele o edital e emita outro.';
            ELSE
                PERFORM public._assembleia_edital_acompanha(v_pai, NULL);   -- E1b r2 (decisão 1)
            END IF;
        END IF;
    ELSE -- unidades e votos
        IF v_status NOT IN ('CONVOCADA', 'INSTALADA') THEN
            v_msg := 'Presença e votos só existem depois de convocar a assembleia.';
        END IF;
    END IF;

    IF v_msg IS NOT NULL THEN
        RAISE EXCEPTION '%', v_msg USING ERRCODE = '23514', HINT = 'assembleia_travada';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;
$$;

-- ═══ BLOCO 6 — convocar exige edital emitido (reescrita da VIVA, 860100) ═════
SET lock_timeout = '5s';

-- R1/R4. Ordem por causa da trava: o status vira CONVOCADA ANTES de as unidades entrarem.
CREATE OR REPLACE FUNCTION public._assembleia_convocar(p_assembleia uuid, p_corpo_aviso text, p_ator uuid, p_papel text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_a      public.condominio_assembleias;
    v_marca  text := current_setting('app.assembleia_transicao', true);
    v_agora  timestamptz := now();
    v_aviso  uuid;
    v_n      integer;
    v_fora   jsonb;
    v_edital public.doc_gen_documentos;
BEGIN
    v_a := public._assembleia_travar(p_assembleia);
    PERFORM public._assembleia_exige_condutor(p_papel);
    PERFORM public._assembleia_exige_estado(v_a.status, ARRAY['RASCUNHO']);

    IF v_a.primeira_convocacao_em IS NULL OR v_a.segunda_convocacao_em IS NULL THEN
        RAISE EXCEPTION 'Informe a data e a hora da 1ª e da 2ª convocação antes de convocar.'
            USING ERRCODE = 'P0001', HINT = 'sem_datas';
    END IF;
    IF v_a.primeira_convocacao_em <= v_agora THEN
        RAISE EXCEPTION 'A 1ª convocação tem de ser no futuro.'
            USING ERRCODE = 'P0001', HINT = 'primeira_no_passado';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = p_assembleia) THEN
        RAISE EXCEPTION 'A pauta precisa de pelo menos 1 item para convocar.'
            USING ERRCODE = 'P0001', HINT = 'sem_itens';
    END IF;
    IF nullif(btrim(coalesce(p_corpo_aviso, '')), '') IS NULL THEN
        RAISE EXCEPTION 'O texto do aviso de convocação é obrigatório.'
            USING ERRCODE = 'P0001', HINT = 'sem_corpo';
    END IF;

    -- Unidades sem fração ideal ficam fora (R1).
    SELECT jsonb_agg(t.name || ' — ' || u.name ORDER BY t.sort_order, t.name, u.sort_order, u.name)
      INTO v_fora
      FROM public.empreendimento_units u
      JOIN public.empreendimento_towers t ON t.id = u.tower_id
     WHERE t.empreendimento_id = v_a.empreendimento_id
       AND (u.fracao_ideal_decimal IS NULL OR u.fracao_ideal_decimal <= 0);
    IF NOT EXISTS (SELECT 1 FROM public.empreendimento_units u
                     JOIN public.empreendimento_towers t ON t.id = u.tower_id
                    WHERE t.empreendimento_id = v_a.empreendimento_id AND u.fracao_ideal_decimal > 0) THEN
        RAISE EXCEPTION 'Nenhuma unidade deste condomínio tem fração ideal: preencha as frações antes de convocar.'
            USING ERRCODE = 'P0001', HINT = 'sem_unidades';
    END IF;

    -- E1 (27/11): convocar exige o edital EMITIDO (documento numerado, não cancelado).
    v_edital := public._assembleia_edital(p_assembleia);
    IF v_edital.id IS NULL OR v_edital.numero IS NULL OR v_edital.status = 'RASCUNHO' THEN
        RAISE EXCEPTION 'Emita o edital da assembleia antes de convocar.'
            USING ERRCODE = 'P0001', HINT = 'sem_edital';
    END IF;
    -- … e PUBLICADO: o PDF desse edital (não de outro, nem de um cancelado) ligado à assembleia.
    IF v_a.edital_documento_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.condominio_documentos d
         WHERE d.id = v_a.edital_documento_id AND d.doc_gen_documento_id = v_edital.id) THEN
        RAISE EXCEPTION 'Publique o PDF do edital % antes de convocar.', v_edital.numero
            USING ERRCODE = 'P0001', HINT = 'edital_nao_publicado';
    END IF;

    -- Aviso no mural. valido_ate = o DIA da 2ª convocação em Brasília (19h não vira 22h
    -- nem o dia seguinte por causa do UTC).
    INSERT INTO public.condominio_avisos
        (empreendimento_id, organization_id, titulo, corpo, categoria, valido_ate, publicado_em, publicado_por)
    VALUES
        (v_a.empreendimento_id, v_a.organization_id, 'Convocação: ' || v_a.titulo, btrim(p_corpo_aviso),
         'ASSEMBLEIA', (v_a.segunda_convocacao_em AT TIME ZONE 'America/Sao_Paulo')::date, v_agora,
         CASE WHEN p_papel = 'SINDICO' THEN 'Síndico' END)
    RETURNING id INTO v_aviso;

    PERFORM set_config('app.assembleia_transicao', 'on', true);
    UPDATE public.condominio_assembleias
       SET status = 'CONVOCADA', convocada_em = v_agora, aviso_id = v_aviso
     WHERE id = p_assembleia;

    -- Lista e fração CONGELADAS agora (R1); proprietários = PROPRIETARIO vigentes (R2).
    INSERT INTO public.condominio_assembleia_unidades
        (assembleia_id, unit_id, fracao, unidade_rotulo, proprietario_nome)
    SELECT p_assembleia, u.id, u.fracao_ideal_decimal, t.name || ' — ' || u.name,
           (SELECT string_agg(DISTINCT c.name, ', ' ORDER BY c.name)
              FROM public.unit_occupancies o
              JOIN public.clients c ON c.id = o.client_id
             WHERE o.unit_id = u.id AND o.role = 'PROPRIETARIO' AND o.ended_at IS NULL)
      FROM public.empreendimento_units u
      JOIN public.empreendimento_towers t ON t.id = u.tower_id
     WHERE t.empreendimento_id = v_a.empreendimento_id
       AND u.fracao_ideal_decimal > 0;
    GET DIAGNOSTICS v_n = ROW_COUNT;

    INSERT INTO public.condominio_assembleia_eventos (assembleia_id, evento, ator, papel, detalhe)
    VALUES (p_assembleia, 'CONVOCADA', p_ator, p_papel,
            jsonb_build_object('avisoId', v_aviso, 'unidades', v_n, 'fora', coalesce(v_fora, '[]'::jsonb),
                               'editalId', v_edital.id, 'editalNumero', v_edital.numero));

    PERFORM set_config('app.assembleia_transicao', coalesce(v_marca, ''), true);
    RETURN jsonb_build_object('unidades', v_n, 'fora', coalesce(v_fora, '[]'::jsonb), 'avisoId', v_aviso);
END;
$$;

-- ═══ BLOCO 7 — emissão pelo tipo: núcleo + doc_gen_emitir (reescrita da VIVA) ═
SET lock_timeout = '5s';

-- Sem conferência de quem chama: os invólucros autorizam (doc_gen_emitir = membro da org;
-- sindico_portal_edital_emitir = síndico logado com mandato no prédio). Sem EXECUTE para a API.
-- E1b r2 (decisão 5): p_org = a organização que o invólucro conferiu (NULL = o invólucro
-- autoriza por outra regra: o síndico, pelo prédio da assembleia). Assinatura de 5 parâmetros sai.
-- E4 r2: + p_versao (NULL = não confere). As assinaturas de 5 e de 6 parâmetros saem.
DROP FUNCTION IF EXISTS public._doc_gen_emitir_nucleo(uuid, jsonb, text, uuid, text);
DROP FUNCTION IF EXISTS public._doc_gen_emitir_nucleo(uuid, jsonb, text, uuid, text, uuid);
CREATE OR REPLACE FUNCTION public._doc_gen_emitir_nucleo(p_documento_id uuid, p_values jsonb, p_emitido_por text,
                                                         p_ator uuid, p_papel text, p_org uuid, p_versao integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_doc       public.doc_gen_documentos%ROWTYPE;
    v_tipo      TEXT;
    v_rotulo    TEXT;
    v_slots     JSONB;
    v_prefix    TEXT;
    v_separator TEXT;
    v_padding   SMALLINT;
    v_year_suf  BOOLEAN;
    v_values    JSONB;
    v_sigla     TEXT;
    v_org_code  TEXT;
    v_emp_code  TEXT;
    v_data      DATE;
    v_ano       INTEGER;
    v_token     TEXT;
    v_parts     TEXT[] := '{}';
    v_scope     TEXT;
    v_seq       INTEGER;
    v_numero    TEXT;
    v_exige_apr BOOLEAN;
    v_exige_ass BOOLEAN;
    v_faltam    TEXT;
    v_a_status  TEXT;
    v_a_emp     UUID;
BEGIN
    -- Edital: a assembleia primeiro (FOR NO KEY UPDATE — a mesma ordem assembleia → documento
    -- do Convocar e das portas do síndico). A trava dos itens lê a assembleia FOR SHARE: um
    -- item novo da pauta em paralelo espera o número sair, e depois vê o edital emitido.
    SELECT a.status, a.empreendimento_id INTO v_a_status, v_a_emp FROM public.condominio_assembleias a
     WHERE a.id = (SELECT d.assembleia_id FROM public.doc_gen_documentos d WHERE d.id = p_documento_id)
       FOR NO KEY UPDATE;
    SELECT * INTO v_doc FROM public.doc_gen_documentos WHERE id = p_documento_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Documento não encontrado.' USING ERRCODE = 'P0002';
    END IF;
    -- A org que o invólucro conferiu (lida sem lock) ainda é a do documento travado.
    IF p_org IS NOT NULL AND v_doc.organization_id IS DISTINCT FROM p_org THEN
        RAISE EXCEPTION 'Sem acesso a esta organização.' USING ERRCODE = '42501';
    END IF;
    v_tipo := v_doc.tipo_documental;
    v_rotulo := CASE v_tipo WHEN 'EDITAL_ASSEMBLEIA' THEN 'O edital' ELSE 'O ofício' END;

    -- Idempotente: segundo clique devolve o mesmo número.
    IF v_doc.status <> 'RASCUNHO' AND v_doc.numero IS NOT NULL AND v_doc.status <> 'CANCELADO' THEN
        RETURN v_doc.numero;
    END IF;
    IF v_doc.status <> 'RASCUNHO' THEN
        RAISE EXCEPTION 'Só rascunho pode ser emitido.' USING ERRCODE = '22023';
    END IF;
    -- E4 r2: a versão que quem emite VIU (lida depois do FOR UPDATE do documento). Mudou no meio
    -- (outra pessoa gravou, a pauta subiu a versão) → recarregar; nunca numerar outro texto.
    IF p_versao IS NOT NULL AND p_versao IS DISTINCT FROM v_doc.versao THEN
        RAISE EXCEPTION '% foi alterado depois que você abriu a tela (versão %; a tela mostrava a %): recarregue antes de emitir.',
            v_rotulo, v_doc.versao, p_versao
            USING ERRCODE = 'P0001', HINT = 'edital_versao_desatualizada';
    END IF;
    -- Edital: só com a assembleia em rascunho (pelo gestor e pelo síndico).
    IF v_doc.assembleia_id IS NOT NULL THEN
        PERFORM public._assembleia_exige_estado(v_a_status, ARRAY['RASCUNHO']);
        -- E1b r2 (decisão 2): o número sai na sequência da org que opera o condomínio DA
        -- ASSEMBLEIA (a administradora do prédio pode ter mudado depois da criação).
        IF v_doc.organization_id IS DISTINCT FROM public.fn_org_do_condominio(v_a_emp)
           OR v_doc.empreendimento_id IS DISTINCT FROM v_a_emp THEN
            RAISE EXCEPTION 'Este edital não é mais da organização que opera o condomínio da assembleia: exclua o rascunho e crie o edital de novo.'
                USING ERRCODE = 'P0001', HINT = 'edital_invalido';
        END IF;
    END IF;
    IF COALESCE(btrim(v_doc.assunto), '') = '' OR v_doc.destinatario_snapshot IS NULL THEN
        RAISE EXCEPTION 'Documento sem assunto ou sem destinatário — não pode ser emitido.' USING ERRCODE = '22023';
    END IF;

    -- F4: aprovação e assinatura. E1b (rebase sobre a 20271128410000, r3): o que o modelo
    -- exigia na CRIAÇÃO do documento, guardado nele — não o modelo de agora, que qualquer
    -- membro edita (desligar, emitir, religar). Mesmas mensagens da doc_gen_emitir viva.
    v_exige_apr := v_doc.exige_aprovacao;
    v_exige_ass := v_doc.exige_assinatura;
    IF v_doc.approval_status = 'PENDENTE' THEN
        RAISE EXCEPTION '% está em aprovação — aguarde a decisão para emitir.', v_rotulo USING ERRCODE = '22023';
    END IF;
    IF COALESCE(v_exige_apr, false) AND v_doc.approval_status <> 'APROVADO' THEN
        RAISE EXCEPTION 'Este modelo exige aprovação antes da emissão.' USING ERRCODE = '22023';
    END IF;
    IF COALESCE(v_exige_ass, false) THEN
        SELECT string_agg(s ->> 'nome', ', ') INTO v_faltam
          FROM jsonb_array_elements(COALESCE(v_doc.signatarios, '[]'::jsonb)) s
         WHERE NOT EXISTS (
            SELECT 1 FROM public.doc_gen_assinaturas a
             WHERE a.documento_id = v_doc.id AND a.versao = v_doc.versao AND a.member_id::text = s ->> 'memberId'
         );
        IF v_faltam IS NOT NULL THEN
            RAISE EXCEPTION 'Falta a assinatura de: %.', v_faltam USING ERRCODE = '22023';
        END IF;
    END IF;

    -- Máscara da organização para o TIPO do documento, ou o padrão do catálogo
    -- (services/documentNumbering/catalog.ts — OFICIO e EDITAL_ASSEMBLEIA).
    SELECT slots, prefix, separator, seq_padding, year_suffix
      INTO v_slots, v_prefix, v_separator, v_padding, v_year_suf
      FROM public.document_numbering_settings
     WHERE organization_id = v_doc.organization_id AND doc_type = v_tipo;
    IF NOT FOUND THEN
        IF v_tipo = 'EDITAL_ASSEMBLEIA' THEN
            v_slots := '["PREFIX"]'::jsonb;
            v_prefix := 'ED';
            v_year_suf := true;
        ELSE
            v_slots := '["PREFIX", "DEPARTAMENTO"]'::jsonb;
            v_prefix := 'OF';
            v_year_suf := true;
        END IF;
        -- Separador e dígitos valem para a PÁGINA inteira de Nomenclatura (decisão de
        -- 2026-08-30): sem linha salva do tipo, seguem os da organização — senão a
        -- tela mostraria OF-ENG-0001/2026 e a emissão daria OF-ENG-001/2026.
        SELECT separator, seq_padding INTO v_separator, v_padding
          FROM public.document_numbering_settings
         WHERE organization_id = v_doc.organization_id
         ORDER BY updated_at DESC
         LIMIT 1;
        v_separator := COALESCE(v_separator, '-');
        v_padding := COALESCE(v_padding, 3);
    END IF;

    -- Códigos que o banco resolve sozinho; o resto vem do cliente (só entra no texto do número).
    v_values := COALESCE(p_values, '{}'::jsonb) - 'DEPARTAMENTO' - 'ORGANIZACAO';
    IF v_doc.department_id IS NOT NULL THEN
        SELECT NULLIF(btrim(sigla), '') INTO v_sigla FROM public.company_departments WHERE id = v_doc.department_id;
        IF v_sigla IS NOT NULL THEN v_values := v_values || jsonb_build_object('DEPARTAMENTO', upper(v_sigla)); END IF;
    END IF;
    SELECT NULLIF(btrim(code), '') INTO v_org_code FROM public.organizations WHERE id = v_doc.organization_id;
    IF v_org_code IS NOT NULL THEN v_values := v_values || jsonb_build_object('ORGANIZACAO', v_org_code); END IF;
    -- Edital: o código do condomínio também sai do banco quando o cliente não mandou
    -- (o síndico emite sem resolver a Nomenclatura no navegador). Ofício: como antes.
    IF v_tipo = 'EDITAL_ASSEMBLEIA' AND v_doc.empreendimento_id IS NOT NULL
       AND COALESCE(v_values ->> 'EMPREENDIMENTO', '') = '' THEN
        SELECT NULLIF(btrim(code), '') INTO v_emp_code FROM public.empreendimentos WHERE id = v_doc.empreendimento_id;
        IF v_emp_code IS NOT NULL THEN v_values := v_values || jsonb_build_object('EMPREENDIMENTO', v_emp_code); END IF;
    END IF;

    -- Data automática = a da emissão (fuso de Brasília).
    v_data := COALESCE(v_doc.data_documento, (now() AT TIME ZONE 'America/Sao_Paulo')::date);
    v_ano := EXTRACT(YEAR FROM v_data)::INTEGER;

    -- Escopo do contador = combinação das variáveis da máscara (+ o ano, se reinicia por ano).
    FOR v_token IN SELECT jsonb_array_elements_text(v_slots)
    LOOP
        IF v_token NOT IN ('EMPTY', 'PREFIX') AND COALESCE(v_values ->> v_token, '') <> '' THEN
            v_parts := v_parts || (v_values ->> v_token);
        END IF;
    END LOOP;
    IF v_year_suf THEN v_parts := v_parts || v_ano::TEXT; END IF;
    v_scope := array_to_string(v_parts, '|');

    -- O mesmo contador de fn_next_document_seq (sem a conferência de membro, feita no invólucro).
    INSERT INTO public.document_number_counters (organization_id, doc_type, scope_key, last_seq, updated_at)
    VALUES (v_doc.organization_id, v_tipo, COALESCE(v_scope, ''), 1, NOW())
    ON CONFLICT (organization_id, doc_type, scope_key) DO UPDATE
        SET last_seq   = public.document_number_counters.last_seq + 1,
            updated_at = NOW()
    RETURNING last_seq INTO v_seq;
    v_numero := public.fn_format_document_number(v_slots, v_values, v_prefix, v_separator, v_seq, v_padding, v_year_suf, v_ano);

    PERFORM set_config('docgen.emitindo', 'on', true);
    PERFORM set_config('docgen.evento_dados', jsonb_build_object('numero', v_numero)::text, true);
    UPDATE public.doc_gen_documentos
       SET status = 'EMITIDO',
           numero = v_numero,
           data_documento = v_data,
           emitido_por = p_emitido_por,
           emitido_em = NOW()
     WHERE id = v_doc.id;
    PERFORM set_config('docgen.emitindo', 'off', true);
    PERFORM set_config('docgen.evento_dados', '', true);

    -- A versão salva que vira o documento oficial fica congelada.
    UPDATE public.doc_gen_documento_versoes
       SET congelada = true
     WHERE documento_id = v_doc.id AND versao = v_doc.versao;

    -- Edital: autoria na linha do tempo da assembleia.
    IF v_doc.assembleia_id IS NOT NULL THEN
        INSERT INTO public.condominio_assembleia_eventos (assembleia_id, evento, ator, papel, detalhe)
        VALUES (v_doc.assembleia_id, 'EDITAL_EMITIDO', p_ator, coalesce(p_papel, 'GESTOR'),
                jsonb_build_object('documentoId', v_doc.id, 'numero', v_numero));
    END IF;

    RETURN v_numero;
END;
$$;

-- Mesma assinatura, mesma conferência e mesmo resultado de antes para o ofício.
-- E4 r2: + p_versao DEFAULT NULL (a assinatura muda: DROP da antiga; ACL repetida no fim).
DROP FUNCTION IF EXISTS public.doc_gen_emitir(uuid, jsonb);
CREATE OR REPLACE FUNCTION public.doc_gen_emitir(p_documento_id uuid, p_values jsonb DEFAULT '{}'::jsonb,
                                                 p_versao integer DEFAULT NULL)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
    v_org UUID;
BEGIN
    SELECT organization_id INTO v_org FROM public.doc_gen_documentos WHERE id = p_documento_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Documento não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    -- Autorização AQUI DENTRO (REGRA #7): membro da organização do documento.
    IF NOT EXISTS (
        SELECT 1 FROM public.organization_members m
        WHERE m.organization_id = v_org
          AND (m.user_id = auth.uid() OR m.email = auth.jwt() ->> 'email')
    ) THEN
        RAISE EXCEPTION 'Sem acesso a esta organização.' USING ERRCODE = '42501';
    END IF;

    RETURN public._doc_gen_emitir_nucleo(p_documento_id, p_values, auth.jwt() ->> 'email', auth.uid(), 'GESTOR', v_org, p_versao);
END;
$$;

-- ═══ BLOCO 8 — validação pública (QR): o tipo certo (reescrita da VIVA, 600) ══
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.doc_gen_validar(p_documento_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
    v_doc     public.doc_gen_documentos%ROWTYPE;
    v_emit    TEXT;
    v_sha     TEXT;
    v_pub     TEXT;
BEGIN
    SELECT * INTO v_doc FROM public.doc_gen_documentos WHERE id = p_documento_id;
    -- Rascunho não existe para quem está de fora.
    IF NOT FOUND OR v_doc.status = 'RASCUNHO' OR v_doc.numero IS NULL THEN
        RETURN jsonb_build_object('encontrado', false);
    END IF;

    SELECT COALESCE(NULLIF(btrim(c.nome_fantasia), ''), NULLIF(btrim(c.razao_social), '')) INTO v_emit
      FROM public.companies c WHERE c.id = v_doc.company_id;
    IF v_emit IS NULL THEN
        SELECT name INTO v_emit FROM public.organizations WHERE id = v_doc.organization_id;
    END IF;

    SELECT sha256 INTO v_sha FROM public.opura_document_versions WHERE id = v_doc.ged_version_id;
    -- E5 r2: "Emitido pelo Portal do Síndico — <nome>", CALCULADO — só edital de assembleia, pelo
    -- evento EDITAL_EMITIDO com papel SINDICO deste documento (a linha do tempo só o banco escreve;
    -- o app tem só SELECT). Nada vem de metadados do GED, que membro da organização edita.
    IF v_doc.tipo_documental = 'EDITAL_ASSEMBLEIA' THEN
        SELECT 'Portal do Síndico' || coalesce(' — ' || nullif(btrim(c.name), ''), '') INTO v_pub
          FROM public.condominio_assembleia_eventos ev
          LEFT JOIN public.clients c ON c.id = ev.ator
         WHERE ev.evento = 'EDITAL_EMITIDO' AND ev.papel = 'SINDICO' AND ev.detalhe ->> 'documentoId' = v_doc.id::text
         ORDER BY ev.em DESC, ev.id
         LIMIT 1;
    END IF;

    RETURN jsonb_build_object(
        'encontrado',    true,
        'tipo',          CASE v_doc.tipo_documental WHEN 'EDITAL_ASSEMBLEIA' THEN 'Edital de assembleia' ELSE 'Ofício' END,
        'numero',        v_doc.numero,
        'situacao',      v_doc.status,
        'emitente',      v_emit,
        'destinatario',  v_doc.destinatario_snapshot ->> 'razao_social',
        'data',          v_doc.data_documento,
        'emitido_em',    v_doc.emitido_em,
        'sha256',        v_sha,
        'emitido_pelo_portal', v_pub
    );
END;
$$;

-- ═══ BLOCO 9 — núcleo do edital: criar o rascunho e vincular o PDF publicado ══
SET lock_timeout = '5s';

-- Cria (ou devolve) o rascunho do edital a partir do modelo ATIVO de edital da org que
-- opera o condomínio. Assunto "Convocação — <título>"; destinatário sintético MANUAL
-- "Condôminos do <condomínio>" (o nome dos documentos: razão social, senão o cadastro —
-- utils/condominioIdentidade.ts › nomeDoCondominioNosDocumentos).
CREATE OR REPLACE FUNCTION public._assembleia_edital_criar(p_assembleia uuid, p_ator uuid, p_papel text, p_autor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_a      public.condominio_assembleias;
    v_doc    public.doc_gen_documentos;
    v_org    uuid;
    v_modelo public.doc_gen_modelos;
    v_nome   text;
    v_snap   jsonb;
BEGIN
    v_a := public._assembleia_travar(p_assembleia);
    PERFORM public._assembleia_exige_condutor(p_papel);

    -- Já existe (rascunho, em aprovação ou emitido): devolve o mesmo.
    v_doc := public._assembleia_edital(p_assembleia);
    IF v_doc.id IS NOT NULL THEN
        RETURN public._edital_json(v_doc);
    END IF;
    PERFORM public._assembleia_exige_estado(v_a.status, ARRAY['RASCUNHO']);

    v_org := public.fn_org_do_condominio(v_a.empreendimento_id);
    SELECT * INTO v_modelo FROM public.doc_gen_modelos m
     WHERE m.organization_id = v_org AND m.tipo_documental = 'EDITAL_ASSEMBLEIA' AND m.status = 'ativo'
     ORDER BY m.updated_at DESC, m.id
     LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'A administradora ainda não tem um modelo de edital ativo: crie o modelo do edital antes.'
            USING ERRCODE = 'P0001', HINT = 'sem_modelo';
    END IF;

    SELECT coalesce(nullif(btrim(e.condominio_razao_social), ''), e.name) INTO v_nome
      FROM public.empreendimentos e WHERE e.id = v_a.empreendimento_id;

    -- exige_aprovacao/exige_assinatura NÃO vão aqui: trg_doc_gen_trava_entrada (20271128410000)
    -- copia do modelo no INSERT — aqui current_user é o dono da função (não 'authenticated'),
    -- então o gatilho trata como servidor e preenche (provado em teste-edital-assembleia.sql).
    INSERT INTO public.doc_gen_documentos
        (organization_id, modelo_id, modelo_versao, tipo_documental, assunto,
         destinatario_tipo, destinatario_snapshot, empreendimento_id, assembleia_id, created_by, versao)
    VALUES
        (v_org, v_modelo.id, v_modelo.versao, 'EDITAL_ASSEMBLEIA', 'Convocação — ' || v_a.titulo,
         'MANUAL', jsonb_build_object('tipo', 'MANUAL', 'razao_social', 'Condôminos do ' || v_nome),
         v_a.empreendimento_id, p_assembleia, p_autor, 1)
    RETURNING * INTO v_doc;

    -- Versão 1 (o que o "Salvar" do app grava: o rascunho sem os campos controlados — E1b:
    -- nem a exigência, que só o servidor grava).
    v_snap := to_jsonb(v_doc) - ARRAY['id', 'status', 'numero', 'versao', 'ged_document_id', 'ged_version_id',
        'emitido_por', 'emitido_em', 'approval_status', 'approval_chain', 'approval_required_levels',
        'exige_aprovacao', 'exige_assinatura', 'created_by', 'created_at', 'updated_at'];
    INSERT INTO public.doc_gen_documento_versoes (documento_id, organization_id, versao, snapshot, autor)
    VALUES (v_doc.id, v_doc.organization_id, 1, v_snap, p_autor);

    INSERT INTO public.condominio_assembleia_eventos (assembleia_id, evento, ator, papel, detalhe)
    VALUES (p_assembleia, 'EDITAL_CRIADO', p_ator, p_papel,
            jsonb_build_object('documentoId', v_doc.id, 'modeloId', v_modelo.id, 'modeloVersao', v_modelo.versao));

    RETURN public._edital_json(v_doc);
END;
$$;

-- Liga o PDF publicado (condominio_documentos, categoria EDITAL, do mesmo condomínio) à
-- assembleia. Exige o edital emitido. A coluna não está nos GRANTs do app: só por aqui.
CREATE OR REPLACE FUNCTION public._assembleia_vincular_edital(p_assembleia uuid, p_documento uuid, p_ator uuid, p_papel text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_a      public.condominio_assembleias;
    v_marca  text := current_setting('app.assembleia_transicao', true);
    v_numero text;
    v_edital public.doc_gen_documentos;
BEGIN
    v_a := public._assembleia_travar(p_assembleia);
    PERFORM public._assembleia_exige_condutor(p_papel);
    PERFORM public._assembleia_exige_estado(v_a.status, ARRAY['RASCUNHO', 'CONVOCADA']);
    v_edital := public._assembleia_edital(p_assembleia);
    IF v_edital.id IS NULL OR v_edital.numero IS NULL OR v_edital.status = 'RASCUNHO' THEN
        RAISE EXCEPTION 'Emita o edital da assembleia antes de publicá-lo.' USING ERRCODE = 'P0001', HINT = 'sem_edital';
    END IF;
    v_numero := v_edital.numero;
    -- Só o PDF do edital emitido ATUAL (não o de um cancelado, nem um Edital qualquer do prédio).
    IF p_documento IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.condominio_documentos d
                       WHERE d.id = p_documento AND d.empreendimento_id = v_a.empreendimento_id
                         AND d.categoria = 'EDITAL' AND d.doc_gen_documento_id = v_edital.id) THEN
        RAISE EXCEPTION 'O documento publicado tem de ser o PDF do edital % desta assembleia (categoria Edital).', v_numero
            USING ERRCODE = 'P0001', HINT = 'edital_documento_invalido';
    END IF;

    PERFORM set_config('app.assembleia_transicao', 'on', true);
    UPDATE public.condominio_assembleias SET edital_documento_id = p_documento WHERE id = p_assembleia;

    INSERT INTO public.condominio_assembleia_eventos (assembleia_id, evento, ator, papel, detalhe)
    VALUES (p_assembleia, 'EDITAL_VINCULADO', p_ator, p_papel,
            jsonb_build_object('documentoId', p_documento, 'numero', v_numero, 'anterior', v_a.edital_documento_id));

    PERFORM set_config('app.assembleia_transicao', coalesce(v_marca, ''), true);
    RETURN jsonb_build_object('editalDocumentoId', p_documento, 'numero', v_numero);
END;
$$;

-- ═══ BLOCO 10 — portas do gestor (GRANT authenticated) ═══════════════════════
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.condominio_assembleia_edital_criar(p_assembleia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
    PERFORM public._assembleia_exige_gestor(p_assembleia);
    RETURN public._assembleia_edital_criar(p_assembleia, auth.uid(), 'GESTOR', auth.jwt() ->> 'email');
END;
$$;

CREATE OR REPLACE FUNCTION public.condominio_assembleia_vincular_edital(p_assembleia uuid, p_documento uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
    PERFORM public._assembleia_exige_gestor(p_assembleia);
    RETURN public._assembleia_vincular_edital(p_assembleia, p_documento, auth.uid(), 'GESTOR');
END;
$$;

-- ═══ BLOCO 11 — portas do síndico (porta da B1; GRANT authenticated) ═════════
SET lock_timeout = '5s';

-- Tudo o que a tela do síndico precisa para montar a prévia e o PDF do edital no
-- navegador (o síndico não lê as tabelas da org pela RLS):
--   { organizacao, condominio, sindico, assembleia, itens, modelo, fonte, edital, emissao, assinaturas }
CREATE OR REPLACE FUNCTION public.sindico_portal_edital_contexto(p_token text, p_client_id uuid, p_assembleia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_cli    uuid := public._assembleia_exige_sindico(p_token, p_client_id, p_assembleia);
    v_a      public.condominio_assembleias;
    v_org    uuid;
    v_doc    public.doc_gen_documentos;
    v_modelo public.doc_gen_modelos;
    v_fonte  text;
BEGIN
    SELECT * INTO v_a FROM public.condominio_assembleias WHERE id = p_assembleia;
    v_org := public.fn_org_do_condominio(v_a.empreendimento_id);
    v_doc := public._assembleia_edital(p_assembleia);

    -- O modelo do edital que já existe (é o texto dele); senão, o ativo da org.
    IF v_doc.id IS NOT NULL THEN
        SELECT * INTO v_modelo FROM public.doc_gen_modelos WHERE id = v_doc.modelo_id;
    ELSE
        SELECT * INTO v_modelo FROM public.doc_gen_modelos m
         WHERE m.organization_id = v_org AND m.tipo_documental = 'EDITAL_ASSEMBLEIA' AND m.status = 'ativo'
         ORDER BY m.updated_at DESC, m.id
         LIMIT 1;
    END IF;
    v_fonte := v_modelo.layout ->> 'fonte';

    RETURN jsonb_build_object(
        'organizacao', (SELECT jsonb_build_object('id', o.id, 'name', o.name, 'cnpj', o.cnpj, 'email', o.email,
                                                  'phone', o.phone, 'website', o.website, 'logo_url', o.logo_url,
                                                  'address', o.address, 'code', o.code)
                          FROM public.organizations o WHERE o.id = v_org),
        'condominio', (SELECT jsonb_build_object('id', e.id, 'name', e.name, 'code', e.code,
                                                 'condominio_razao_social', e.condominio_razao_social,
                                                 'condominio_cnpj', e.condominio_cnpj,
                                                 'endereco_street', e.endereco_street, 'endereco_number', e.endereco_number,
                                                 'endereco_complement', e.endereco_complement,
                                                 'endereco_neighborhood', e.endereco_neighborhood,
                                                 'endereco_city', e.endereco_city, 'endereco_state', e.endereco_state,
                                                 'endereco_zip_code', e.endereco_zip_code,
                                                 'organization_id', e.organization_id, 'condominio_org_id', e.condominio_org_id,
                                                 'sindico_client_id', e.sindico_client_id,
                                                 'sindico_mandato_inicio', e.sindico_mandato_inicio,
                                                 'sindico_mandato_fim', e.sindico_mandato_fim)
                         FROM public.empreendimentos e WHERE e.id = v_a.empreendimento_id),
        'sindico', jsonb_build_object('clientId', v_cli, 'nome', (SELECT c.name FROM public.clients c WHERE c.id = v_cli)),
        'assembleia', to_jsonb(v_a),
        'itens', (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.ordem), '[]'::jsonb)
                    FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = p_assembleia),
        'modelo', CASE WHEN v_modelo.id IS NOT NULL THEN jsonb_build_object(
                      'id', v_modelo.id, 'nome', v_modelo.nome, 'tipo_documental', v_modelo.tipo_documental,
                      'status', v_modelo.status, 'versao', v_modelo.versao, 'conteudo', v_modelo.conteudo,
                      'layout', v_modelo.layout, 'campos_obrigatorios', to_jsonb(v_modelo.campos_obrigatorios),
                      -- Informação do modelo de AGORA. Quem decide a emissão é a cópia do documento
                      -- (edital.exige_aprovacao / edital.exige_assinatura, da criação) — E1b.
                      'categoria_ged', v_modelo.categoria_ged, 'exige_aprovacao', v_modelo.exige_aprovacao,
                      'exige_assinatura', v_modelo.exige_assinatura) END,
        'fonte', (SELECT jsonb_build_object('id', f.id, 'nome', f.nome, 'arquivos', f.arquivos)
                    FROM public.doc_gen_fontes f
                   WHERE v_fonte ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                     AND f.id = v_fonte::uuid AND f.organization_id = v_org),
        'edital', public._edital_json(v_doc),
        -- E5 r1 ("Só o dela, e marcado"): quem emitiu o edital, pelo evento EDITAL_EMITIDO do núcleo.
        -- por_voce = emitido pelo portal por ESTE síndico (a Edge Function só publica nesse caso).
        'emissao', (SELECT jsonb_build_object('papel', ev.papel, 'por_voce', ev.papel = 'SINDICO' AND ev.ator = v_cli)
                      FROM public.condominio_assembleia_eventos ev
                     WHERE v_doc.id IS NOT NULL AND ev.assembleia_id = p_assembleia AND ev.evento = 'EDITAL_EMITIDO'
                       AND ev.detalhe ->> 'documentoId' = v_doc.id::text
                     ORDER BY ev.em DESC, ev.id
                     LIMIT 1),
        'assinaturas', (SELECT coalesce(jsonb_agg(jsonb_build_object('member_id', s.member_id, 'nome', s.nome,
                                                                     'versao', s.versao, 'assinado_em', s.assinado_em)
                                                  ORDER BY s.assinado_em), '[]'::jsonb)
                          FROM public.doc_gen_assinaturas s
                         WHERE v_doc.id IS NOT NULL AND s.documento_id = v_doc.id AND s.versao = v_doc.versao));
END;
$$;

CREATE OR REPLACE FUNCTION public.sindico_portal_edital_criar(p_token text, p_client_id uuid, p_assembleia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
    RETURN public._assembleia_edital_criar(p_assembleia,
        public._assembleia_exige_sindico(p_token, p_client_id, p_assembleia), 'SINDICO', auth.jwt() ->> 'email');
END;
$$;

-- Emite o rascunho do edital da assembleia pelo MESMO núcleo do doc_gen_emitir.
-- { numero, edital }. Idempotente (emitido devolve o mesmo número).
-- E4 r2: + p_versao DEFAULT NULL (a E5 manda a versão do contexto/salvar; o núcleo confere depois do lock).
DROP FUNCTION IF EXISTS public.sindico_portal_edital_emitir(text, uuid, uuid);
CREATE OR REPLACE FUNCTION public.sindico_portal_edital_emitir(p_token text, p_client_id uuid, p_assembleia uuid,
                                                               p_versao integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_cli    uuid := public._assembleia_exige_sindico(p_token, p_client_id, p_assembleia);
    v_a      public.condominio_assembleias;
    v_doc    public.doc_gen_documentos;
    v_exige  boolean;
    v_numero text;
BEGIN
    v_a := public._assembleia_travar(p_assembleia);
    v_doc := public._assembleia_edital(p_assembleia);
    IF v_doc.id IS NULL THEN
        RAISE EXCEPTION 'Crie o edital da assembleia antes de emitir.' USING ERRCODE = 'P0001', HINT = 'sem_edital';
    END IF;
    IF v_doc.status = 'RASCUNHO' THEN
        PERFORM public._assembleia_exige_estado(v_a.status, ARRAY['RASCUNHO']);
        -- Mensagens do síndico: a aprovação é da administradora, no app.
        -- E1b: a exigência é a do documento (cópia do modelo na criação), não a do modelo de agora.
        v_exige := v_doc.exige_aprovacao;
        IF v_doc.approval_status = 'PENDENTE' THEN
            RAISE EXCEPTION 'O edital está em aprovação na administradora: aguarde a decisão para emitir.'
                USING ERRCODE = 'P0001', HINT = 'edital_em_aprovacao';
        END IF;
        IF coalesce(v_exige, false) AND v_doc.approval_status <> 'APROVADO' THEN
            RAISE EXCEPTION 'O modelo de edital da administradora exige aprovação antes da emissão: peça à administradora que aprove o edital.'
                USING ERRCODE = 'P0001', HINT = 'edital_exige_aprovacao';
        END IF;
    END IF;

    v_numero := public._doc_gen_emitir_nucleo(v_doc.id, '{}'::jsonb, auth.jwt() ->> 'email', v_cli, 'SINDICO', NULL, p_versao);
    SELECT * INTO v_doc FROM public.doc_gen_documentos WHERE id = v_doc.id;
    RETURN jsonb_build_object('numero', v_numero, 'edital', public._edital_json(v_doc));
END;
$$;

CREATE OR REPLACE FUNCTION public.sindico_portal_edital_vincular(p_token text, p_client_id uuid, p_assembleia uuid, p_documento uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
    RETURN public._assembleia_vincular_edital(p_assembleia, p_documento,
        public._assembleia_exige_sindico(p_token, p_client_id, p_assembleia), 'SINDICO');
END;
$$;

-- ═══ BLOCO 11b — o síndico grava os campos livres do rascunho (E1b, para a E5) ═══
SET lock_timeout = '5s';

-- Texto de um campo livre (documento TipTap) no formato que o portal grava: devolve o total de
-- caracteres de texto, ou NULL se a forma não for a do editor. Gramática ESTRITA (E1b r2):
--   doc → parágrafo | título | lista;  parágrafo, título → texto | quebra de linha;
--   lista (com/sem número) → item (≥ 1);  item → parágrafo | lista (≥ 1);
--   texto não vazio, marcas negrito/itálico/sublinhado/tachado;
--   attrs só estas: parágrafo {textAlign}; título {level, textAlign}; lista numerada {start, type};
--   textAlign ∈ left/center/right/justify (ou null = padrão); level ∈ 1, 2, 3; start inteiro ≥ 1;
--   type null (o que o TipTap v3 grava) ou o tipo de lista do HTML colado (1, a, A, i, I).
--   Quebra de linha aceita as mesmas marcas do texto (o negrito que cobre a quebra vem nela).
--   Até 6 níveis abaixo do doc; até 200 filhos por nó. Nada de variável, tabela, imagem ou link.
-- Assinatura de 2 parâmetros (sem o pai) de um rascunho anterior desta migration: sai.
DROP FUNCTION IF EXISTS public._edital_campo_texto(jsonb, integer);
CREATE OR REPLACE FUNCTION public._edital_campo_texto(p_no jsonb, p_pai text, p_nivel integer)
 RETURNS integer
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_tipo  text;
    v_total integer := 0;
    v_n     integer;
    v_filho jsonb;
    v_a     record;
BEGIN
    IF p_nivel > 6 OR jsonb_typeof(p_no) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
    v_tipo := p_no ->> 'type';
    IF NOT coalesce(v_tipo, '') = ANY (CASE coalesce(p_pai, '')
            WHEN ''            THEN ARRAY['doc']
            WHEN 'doc'         THEN ARRAY['paragraph', 'heading', 'bulletList', 'orderedList']
            WHEN 'paragraph'   THEN ARRAY['text', 'hardBreak']
            WHEN 'heading'     THEN ARRAY['text', 'hardBreak']
            WHEN 'bulletList'  THEN ARRAY['listItem']
            WHEN 'orderedList' THEN ARRAY['listItem']
            WHEN 'listItem'    THEN ARRAY['paragraph', 'bulletList', 'orderedList']
            ELSE ARRAY[]::text[] END) THEN
        RETURN NULL;
    END IF;

    IF v_tipo = 'text' THEN
        IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_no) k WHERE k NOT IN ('type', 'text', 'marks'))
           OR jsonb_typeof(p_no -> 'text') IS DISTINCT FROM 'string' OR (p_no ->> 'text') = '' THEN
            RETURN NULL;
        END IF;
        IF p_no ? 'marks' AND (jsonb_typeof(p_no -> 'marks') IS DISTINCT FROM 'array'
            OR jsonb_array_length(p_no -> 'marks') > 4
            OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_no -> 'marks') mk
                        WHERE jsonb_typeof(mk) IS DISTINCT FROM 'object'
                           OR EXISTS (SELECT 1 FROM jsonb_object_keys(mk) k WHERE k <> 'type')
                           OR NOT coalesce(mk ->> 'type', '') = ANY (ARRAY['bold', 'italic', 'underline', 'strike']))) THEN
            RETURN NULL;
        END IF;
        RETURN char_length(p_no ->> 'text');
    END IF;
    IF v_tipo = 'hardBreak' THEN
        IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_no) k WHERE k NOT IN ('type', 'marks')) THEN RETURN NULL; END IF;
        IF p_no ? 'marks' AND (jsonb_typeof(p_no -> 'marks') IS DISTINCT FROM 'array'
            OR jsonb_array_length(p_no -> 'marks') > 4
            OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_no -> 'marks') mk
                        WHERE jsonb_typeof(mk) IS DISTINCT FROM 'object'
                           OR EXISTS (SELECT 1 FROM jsonb_object_keys(mk) k WHERE k <> 'type')
                           OR NOT coalesce(mk ->> 'type', '') = ANY (ARRAY['bold', 'italic', 'underline', 'strike']))) THEN
            RETURN NULL;
        END IF;
        RETURN 0;
    END IF;

    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_no) k WHERE k NOT IN ('type', 'content', 'attrs')) THEN
        RETURN NULL;
    END IF;
    IF p_no ? 'attrs' THEN
        IF jsonb_typeof(p_no -> 'attrs') IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
        FOR v_a IN SELECT a.key, a.value FROM jsonb_each(p_no -> 'attrs') a LOOP
            IF v_a.key = 'textAlign' AND v_tipo IN ('paragraph', 'heading')
               AND (jsonb_typeof(v_a.value) = 'null'
                    OR (jsonb_typeof(v_a.value) = 'string' AND (v_a.value #>> '{}') IN ('left', 'center', 'right', 'justify'))) THEN
                CONTINUE;
            ELSIF v_a.key = 'level' AND v_tipo = 'heading' AND v_a.value::text IN ('1', '2', '3') THEN
                CONTINUE;
            ELSIF v_a.key = 'start' AND v_tipo = 'orderedList' AND v_a.value::text ~ '^[1-9][0-9]{0,4}$' THEN
                CONTINUE;
            ELSIF v_a.key = 'type' AND v_tipo = 'orderedList'
                  AND (jsonb_typeof(v_a.value) = 'null'
                       OR (jsonb_typeof(v_a.value) = 'string' AND (v_a.value #>> '{}') IN ('1', 'a', 'A', 'i', 'I'))) THEN
                CONTINUE;
            END IF;
            RETURN NULL;
        END LOOP;
    END IF;

    IF p_no ? 'content' THEN
        IF jsonb_typeof(p_no -> 'content') IS DISTINCT FROM 'array' OR jsonb_array_length(p_no -> 'content') > 200 THEN
            RETURN NULL;
        END IF;
    END IF;
    -- Lista e item não existem vazios.
    IF v_tipo IN ('bulletList', 'orderedList', 'listItem') AND coalesce(jsonb_array_length(p_no -> 'content'), 0) = 0 THEN
        RETURN NULL;
    END IF;
    IF p_no ? 'content' THEN
        FOR v_filho IN SELECT x FROM jsonb_array_elements(p_no -> 'content') x LOOP
            v_n := public._edital_campo_texto(v_filho, v_tipo, p_nivel + 1);
            IF v_n IS NULL THEN RETURN NULL; END IF;
            v_total := v_total + v_n;
        END LOOP;
    END IF;
    RETURN v_total;
END;
$$;

-- Grava, no rascunho do edital, o texto dos campos livres que o síndico preencheu na caixa
-- "Dados do edital" (convocante, qualificação, entrega, contato — os campoLivre do modelo).
--   p_conteudo = { "<nome do campo>": <documento TipTap>, … } — só os campos enviados mudam
--   (os outros ficam como estão). p_versao = a versão do documento que a tela leu (contexto →
--   edital.versao): outra gravação no meio (o gestor ou outra aba) recusa com HINT
--   edital_versao_desatualizada, em vez de gravar por cima. Mesma gravação do "Salvar" do app (docGenDocumentoService
--   .salvar): conteudo + versao + 1 + linha em doc_gen_documento_versoes. Não toca em
--   approval_status, numero nem exige_* (fn_doc_gen_congelar segue valendo: rascunho APROVADO
--   com texto mudado volta a RASCUNHO — a aprovação era do texto anterior).
-- Só o edital RASCUNHO (não emitido, não cancelado, não em aprovação) de assembleia em
-- RASCUNHO do prédio do síndico logado. Sem mudança = devolve o edital como está.
-- Devolve o edital (_edital_json).
-- Assinatura de 4 parâmetros (sem p_versao) de um rascunho anterior desta migration: sai.
DROP FUNCTION IF EXISTS public.sindico_portal_edital_salvar(text, uuid, uuid, jsonb);
CREATE OR REPLACE FUNCTION public.sindico_portal_edital_salvar(p_token text, p_client_id uuid, p_documento uuid,
                                                               p_conteudo jsonb, p_versao integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_ass    uuid;
    v_cli    uuid;
    v_a      public.condominio_assembleias;
    v_doc    public.doc_gen_documentos;
    v_campos jsonb;
    v_chave  text;
    v_valor  jsonb;
    v_rotulo text;
    v_n      integer;
    v_novo   jsonb;
    v_snap   jsonb;
    v_autor  text := auth.jwt() ->> 'email';
BEGIN
    -- Autorização primeiro. Documento que não é edital = assembleia NULL = prédio NULL: a porta
    -- do síndico recusa (42501), sem dizer se o documento existe.
    SELECT d.assembleia_id INTO v_ass FROM public.doc_gen_documentos d
     WHERE d.id = p_documento AND d.tipo_documental = 'EDITAL_ASSEMBLEIA';
    v_cli := public._assembleia_exige_sindico(p_token, p_client_id, v_ass);

    -- Mesma ordem das outras portas: assembleia → documento.
    v_a := public._assembleia_travar(v_ass);
    PERFORM public._assembleia_exige_estado(v_a.status, ARRAY['RASCUNHO']);
    SELECT * INTO v_doc FROM public.doc_gen_documentos WHERE id = p_documento FOR UPDATE;
    IF v_doc.assembleia_id IS DISTINCT FROM v_ass THEN
        RAISE EXCEPTION 'Este edital não é mais o desta assembleia: recarregue a tela.'
            USING ERRCODE = 'P0001', HINT = 'edital_nao_editavel';
    END IF;
    IF v_doc.status = 'CANCELADO' THEN
        RAISE EXCEPTION 'Este edital foi cancelado: o texto dele não muda mais. Recarregue a tela.'
            USING ERRCODE = 'P0001', HINT = 'edital_nao_editavel';
    END IF;
    IF v_doc.status <> 'RASCUNHO' THEN
        RAISE EXCEPTION 'O edital já foi emitido (%): o texto não muda mais. Para mudar, a administradora cancela o edital e emite outro.',
            v_doc.numero USING ERRCODE = 'P0001', HINT = 'edital_nao_editavel';
    END IF;
    IF v_doc.approval_status = 'PENDENTE' THEN
        RAISE EXCEPTION 'O edital está em aprovação na administradora: aguarde a decisão para alterar.'
            USING ERRCODE = 'P0001', HINT = 'edital_em_aprovacao';
    END IF;
    -- Controle de versão (como o salvar do app, que grava só sobre a versão lida).
    IF p_versao IS NULL OR p_versao <> v_doc.versao THEN
        RAISE EXCEPTION 'O edital foi alterado depois que você abriu a tela (versão % agora): recarregue para ver a versão atual antes de gravar.',
            v_doc.versao USING ERRCODE = 'P0001', HINT = 'edital_versao_desatualizada';
    END IF;

    -- Forma: objeto { campo → documento TipTap }, só campos livres do modelo, texto limitado.
    IF p_conteudo IS NULL OR jsonb_typeof(p_conteudo) <> 'object' OR octet_length(p_conteudo::text) > 65536 THEN
        RAISE EXCEPTION 'Os dados do edital não vieram no formato esperado.'
            USING ERRCODE = '22023', HINT = 'edital_conteudo_invalido';
    END IF;
    SELECT coalesce(jsonb_object_agg(c ->> 'nome', coalesce(nullif(btrim(c ->> 'rotulo'), ''), c ->> 'nome')), '{}'::jsonb)
      INTO v_campos
      FROM (SELECT DISTINCT jsonb_path_query(m.conteudo, 'lax $.** ? (@.type == "campoLivre").attrs') AS c
              FROM public.doc_gen_modelos m WHERE m.id = v_doc.modelo_id) x
     WHERE jsonb_typeof(x.c -> 'nome') = 'string';
    FOR v_chave, v_valor IN SELECT e.key, e.value FROM jsonb_each(p_conteudo) e LOOP
        IF NOT v_campos ? v_chave THEN
            RAISE EXCEPTION 'O modelo do edital não tem o campo "%".', left(v_chave, 60)
                USING ERRCODE = '22023', HINT = 'edital_conteudo_invalido';
        END IF;
        v_rotulo := v_campos ->> v_chave;
        v_n := public._edital_campo_texto(v_valor, '', 0);
        IF v_n IS NULL THEN
            RAISE EXCEPTION 'O campo "%" não veio no formato do editor de texto.', v_rotulo
                USING ERRCODE = '22023', HINT = 'edital_conteudo_invalido';
        END IF;
        IF v_n > 2000 THEN
            RAISE EXCEPTION 'O campo "%" passa de 2.000 caracteres (tem %).', v_rotulo, v_n
                USING ERRCODE = '22023', HINT = 'edital_conteudo_invalido';
        END IF;
    END LOOP;

    v_novo := coalesce(v_doc.conteudo, '{}'::jsonb) || p_conteudo;
    IF octet_length(v_novo::text) > 65536 THEN
        RAISE EXCEPTION 'Os dados do edital passam do tamanho máximo (64 KB) somados ao que já está gravado.'
            USING ERRCODE = '22023', HINT = 'edital_conteudo_invalido';
    END IF;
    IF v_novo = coalesce(v_doc.conteudo, '{}'::jsonb) THEN
        RETURN public._edital_json(v_doc);
    END IF;

    UPDATE public.doc_gen_documentos SET conteudo = v_novo, versao = versao + 1
     WHERE id = v_doc.id
    RETURNING * INTO v_doc;

    v_snap := to_jsonb(v_doc) - ARRAY['id', 'status', 'numero', 'versao', 'ged_document_id', 'ged_version_id',
        'emitido_por', 'emitido_em', 'approval_status', 'approval_chain', 'approval_required_levels',
        'exige_aprovacao', 'exige_assinatura', 'created_by', 'created_at', 'updated_at'];
    INSERT INTO public.doc_gen_documento_versoes (documento_id, organization_id, versao, snapshot, autor)
    VALUES (v_doc.id, v_doc.organization_id, v_doc.versao, v_snap, v_autor);

    INSERT INTO public.condominio_assembleia_eventos (assembleia_id, evento, ator, papel, detalhe)
    VALUES (v_ass, 'EDITAL_SALVO', v_cli, 'SINDICO',
            jsonb_build_object('documentoId', v_doc.id, 'versao', v_doc.versao,
                               'campos', (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(p_conteudo) k)));

    RETURN public._edital_json(v_doc);
END;
$$;

-- ═══ BLOCO 11c — tipo do modelo = tipo do documento (E1b r2, decisão 4) ═════
SET lock_timeout = '5s';

-- Definição VIVA de 28/11 (aplicar_20271128410000, pg_get_functiondef) com dois acréscimos,
-- marcados "E1b r2": (a) INSERT e troca de modelo_id — o modelo tem de ser do tipo do
-- documento (qualquer escritor); (b) pela API, tipo_documental e assembleia_id não mudam.
-- O resto é idêntico (mensagens, ordem das regras). Nome e gatilho da 410000 ficam.
CREATE OR REPLACE FUNCTION public.fn_doc_gen_trava_entrada()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cliente  boolean := current_user IN ('authenticated', 'anon')
                          AND COALESCE(current_setting('orcacloud.alcada_servidor', true), '') <> 'on';
    v_emitindo boolean := COALESCE(current_setting('docgen.emitindo', true), '') = 'on';
    v_modelo   record;
BEGIN
    -- 1. Pela API, a aprovação só RECUA para rascunho (retirar; editar um aprovado). Enviar,
    --    reenviar, aprovar e rejeitar são das RPCs da alçada — senão uma rejeição forjada abriria
    --    o reenvio, que mantém a cadeia, e a aprovação de um texto anterior contaria no de agora.
    IF v_cliente
       AND ((TG_OP = 'INSERT' AND NEW.approval_status IS DISTINCT FROM 'RASCUNHO')
            OR (TG_OP = 'UPDATE' AND NEW.approval_status IS DISTINCT FROM OLD.approval_status
                AND NEW.approval_status IS DISTINCT FROM 'RASCUNHO')) THEN
        RAISE EXCEPTION 'ALCADA_NAO_PERMITE: a situação da aprovação do ofício muda só pelos botões de aprovação (enviar, aprovar, rejeitar). Recarregue a tela e tente de novo.'
            USING ERRCODE = '42501';
    END IF;

    -- 2. Nasce rascunho, sem número: número e emissão só pela função de emissão.
    IF TG_OP = 'INSERT' AND NOT v_emitindo
       AND (NEW.status IS DISTINCT FROM 'RASCUNHO' OR NEW.numero IS NOT NULL
            OR NEW.emitido_em IS NOT NULL OR NEW.emitido_por IS NOT NULL) THEN
        RAISE EXCEPTION 'O documento nasce como rascunho: o número sai só pela emissão.'
            USING ERRCODE = '42501';
    END IF;

    -- E1b r2 (b): o tipo e a assembleia do documento não mudam pela API (o edital é criado
    -- ligado à assembleia pelas RPCs; trocar o tipo tiraria o edital das regras dele).
    IF TG_OP = 'UPDATE' AND v_cliente
       AND (NEW.tipo_documental IS DISTINCT FROM OLD.tipo_documental
            OR NEW.assembleia_id IS DISTINCT FROM OLD.assembleia_id) THEN
        RAISE EXCEPTION 'O tipo do documento e a assembleia do edital não mudam depois de criado.'
            USING ERRCODE = '42501';
    END IF;

    -- 3. (r3) A exigência é a do modelo na criação, guardada no ofício. O cliente não a grava;
    --    ela só muda junto com o modelo, e o modelo só muda no rascunho antes do envio, para um
    --    da mesma organização (a FK aceitaria modelo de qualquer organização).
    IF TG_OP = 'INSERT' THEN
        IF v_cliente THEN
            IF NEW.exige_aprovacao IS NOT NULL OR NEW.exige_assinatura IS NOT NULL THEN
                RAISE EXCEPTION 'ALCADA_NAO_PERMITE: a exigência de aprovação e assinatura vem do modelo — não se grava no ofício.'
                    USING ERRCODE = '42501';
            END IF;
            IF NOT EXISTS (SELECT 1 FROM public.doc_gen_modelos m
                            WHERE m.id = NEW.modelo_id AND m.organization_id = NEW.organization_id) THEN
                RAISE EXCEPTION 'O modelo tem de ser da mesma organização do ofício.' USING ERRCODE = '42501';
            END IF;
        END IF;
        -- E1b r2 (a): modelo do mesmo tipo do documento (qualquer escritor).
        SELECT m.exige_aprovacao, m.exige_assinatura, m.tipo_documental INTO v_modelo
          FROM public.doc_gen_modelos m WHERE m.id = NEW.modelo_id;
        IF v_modelo.tipo_documental IS DISTINCT FROM NEW.tipo_documental THEN
            RAISE EXCEPTION 'O modelo tem de ser do mesmo tipo do documento (ofício com modelo de ofício, edital com modelo de edital).'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.exige_aprovacao IS NULL OR NEW.exige_assinatura IS NULL THEN
            NEW.exige_aprovacao  := COALESCE(NEW.exige_aprovacao, v_modelo.exige_aprovacao);
            NEW.exige_assinatura := COALESCE(NEW.exige_assinatura, v_modelo.exige_assinatura);
        END IF;
    ELSIF NEW.modelo_id IS DISTINCT FROM OLD.modelo_id THEN
        IF v_cliente THEN
            IF OLD.status IS DISTINCT FROM 'RASCUNHO' OR OLD.approval_status IS DISTINCT FROM 'RASCUNHO' THEN
                RAISE EXCEPTION 'O modelo do ofício só muda no rascunho, antes de enviar para aprovação.' USING ERRCODE = '42501';
            END IF;
            IF NOT EXISTS (SELECT 1 FROM public.doc_gen_modelos m
                            WHERE m.id = NEW.modelo_id AND m.organization_id = NEW.organization_id) THEN
                RAISE EXCEPTION 'O modelo tem de ser da mesma organização do ofício.' USING ERRCODE = '42501';
            END IF;
        END IF;
        SELECT m.exige_aprovacao, m.exige_assinatura, m.tipo_documental INTO v_modelo
          FROM public.doc_gen_modelos m WHERE m.id = NEW.modelo_id;
        -- E1b r2 (a): modelo do mesmo tipo do documento (qualquer escritor).
        IF v_modelo.tipo_documental IS DISTINCT FROM NEW.tipo_documental THEN
            RAISE EXCEPTION 'O modelo tem de ser do mesmo tipo do documento (ofício com modelo de ofício, edital com modelo de edital).'
                USING ERRCODE = '42501';
        END IF;
        NEW.exige_aprovacao  := v_modelo.exige_aprovacao;
        NEW.exige_assinatura := v_modelo.exige_assinatura;
    ELSIF v_cliente AND (NEW.exige_aprovacao IS DISTINCT FROM OLD.exige_aprovacao
                         OR NEW.exige_assinatura IS DISTINCT FROM OLD.exige_assinatura) THEN
        RAISE EXCEPTION 'ALCADA_NAO_PERMITE: a exigência de aprovação e assinatura vem do modelo — não se grava no ofício.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_doc_gen_trava_entrada() FROM PUBLIC, anon;

-- ═══ BLOCO 11d — pauta do síndico sem reescrita à toa (E1b r3; reescrita da VIVA, B1) ═══
SET lock_timeout = '5s';

-- Idêntica à viva de 28/11, mais: se a pauta recebida (normalizada como o INSERT grava) é a
-- mesma que está gravada, devolve a gravada sem apagar nem inserir — reescrever uma pauta igual
-- não é mudança, e o edital (aprovação, versão) não deve andar por isso.
CREATE OR REPLACE FUNCTION public.sindico_portal_assembleia_salvar_itens(p_token text, p_client_id uuid, p_assembleia uuid, p_itens jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_a      public.condominio_assembleias;
    v_nova   jsonb;
    v_atual  jsonb;
    v_edital text;
BEGIN
    PERFORM public._assembleia_exige_sindico(p_token, p_client_id, p_assembleia);
    IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array'
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_itens) x WHERE jsonb_typeof(x) <> 'object') THEN
        RAISE EXCEPTION 'A pauta vem como uma lista de itens.' USING ERRCODE = 'P0001', HINT = 'itens_invalidos';
    END IF;
    -- Mesma ordem do núcleo: a assembleia primeiro (FOR UPDATE), os filhos depois —
    -- e um Convocar em paralelo não pega a pauta pela metade.
    v_a := public._assembleia_travar(p_assembleia);

    -- E1b r4: o estado vem ANTES da comparação — pauta igual numa assembleia travada é recusa
    -- (as mesmas frases da trava dos itens), nunca "salvo".
    v_edital := public._assembleia_edital_emitido(p_assembleia);
    IF v_a.status <> 'RASCUNHO' OR v_edital IS NOT NULL THEN
        RAISE EXCEPTION '%', CASE v_a.status
            WHEN 'CONVOCADA' THEN 'Depois de convocada, a pauta não muda. Para mudar a pauta, cancele e convoque outra assembleia.'
            WHEN 'INSTALADA' THEN 'Com a assembleia instalada, só a deliberação de cada item pode ser escrita.'
            WHEN 'ENCERRADA' THEN 'Esta assembleia já foi encerrada: nada mais muda.'
            WHEN 'CANCELADA' THEN 'Esta assembleia foi cancelada: nada mais muda.'
            ELSE 'O edital desta assembleia já foi emitido (' || v_edital || '): para mudar a pauta, '
              || 'cancele o edital e emita outro.' END
            USING ERRCODE = '23514', HINT = 'assembleia_travada';
    END IF;

    -- E1b r3: pauta igual à gravada = nada a gravar (mesma normalização do INSERT abaixo).
    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'ordem', n::integer, 'titulo', btrim(coalesce(x ->> 'titulo', '')),
               'descricao', nullif(btrim(coalesce(x ->> 'descricao', '')), ''), 'tipo', x ->> 'tipo',
               'opcoes', CASE WHEN x ->> 'tipo' = 'ESCOLHA' THEN
                             CASE WHEN jsonb_typeof(x -> 'opcoes') = 'array' THEN
                                 (SELECT to_jsonb(coalesce(array_agg(btrim(o) ORDER BY k), '{}'::text[]))
                                    FROM jsonb_array_elements_text(x -> 'opcoes') WITH ORDINALITY y(o, k))
                             END
                         END,
               'quorum', coalesce(x ->> 'quorum', 'MAIORIA_PRESENTES'),
               'assunto', nullif(btrim(coalesce(x ->> 'assunto', '')), '')) ORDER BY n), '[]'::jsonb)
      INTO v_nova
      FROM jsonb_array_elements(p_itens) WITH ORDINALITY z(x, n);
    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'ordem', i.ordem, 'titulo', i.titulo, 'descricao', i.descricao, 'tipo', i.tipo,
               'opcoes', to_jsonb(i.opcoes), 'quorum', i.quorum, 'assunto', i.assunto) ORDER BY i.ordem), '[]'::jsonb)
      INTO v_atual
      FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = p_assembleia;
    IF v_nova = v_atual THEN
        RETURN (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.ordem), '[]'::jsonb)
                  FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = p_assembleia);
    END IF;

    -- Fora de RASCUNHO a trava da A1 recusa (assembleia_travada), como para o gestor.
    DELETE FROM public.condominio_assembleia_itens WHERE assembleia_id = p_assembleia;

    INSERT INTO public.condominio_assembleia_itens
        (id, assembleia_id, ordem, titulo, descricao, tipo, opcoes, quorum, assunto)
    SELECT coalesce((x ->> 'id')::uuid, gen_random_uuid()), p_assembleia, n::integer,
           btrim(coalesce(x ->> 'titulo', '')),
           nullif(btrim(coalesce(x ->> 'descricao', '')), ''),
           x ->> 'tipo',
           CASE WHEN x ->> 'tipo' = 'ESCOLHA' THEN
               CASE WHEN jsonb_typeof(x -> 'opcoes') = 'array' THEN
                   (SELECT coalesce(array_agg(btrim(o) ORDER BY k), '{}'::text[])
                      FROM jsonb_array_elements_text(x -> 'opcoes') WITH ORDINALITY y(o, k))
               END
           END,
           coalesce(x ->> 'quorum', 'MAIORIA_PRESENTES'),
           nullif(btrim(coalesce(x ->> 'assunto', '')), '')
      FROM jsonb_array_elements(p_itens) WITH ORDINALITY z(x, n);

    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.ordem), '[]'::jsonb)
              FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = p_assembleia);
END;
$function$;

REVOKE ALL ON FUNCTION public.sindico_portal_assembleia_salvar_itens(text, uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sindico_portal_assembleia_salvar_itens(text, uuid, uuid, jsonb) TO authenticated, service_role;

-- ═══ BLOCO 12 — o edital publicado fica com a assembleia (reescrita da VIVA, 950300) ═
SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.fn_sindico_motivo_documento_preso(p_documento uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
    SELECT CASE
        WHEN EXISTS (SELECT 1 FROM public.condominio_assembleias a WHERE a.ata_documento_id = p_documento)
            THEN 'Esta é a ata de uma assembleia — ela fica com a assembleia.'
        WHEN EXISTS (SELECT 1 FROM public.condominio_assembleia_unidades u WHERE u.procuracao_documento_id = p_documento)
            THEN 'Esta é a procuração de uma unidade numa assembleia — ela fica com a assembleia.'
        WHEN EXISTS (SELECT 1 FROM public.condominio_assembleias a WHERE a.edital_documento_id = p_documento)
            THEN 'Este é o edital de uma assembleia — ele fica com a assembleia.'
        ELSE NULL
    END;
$$;

-- ═══ BLOCO 12b — o PDF só do edital emitido (E5 r1: corrida cancelar × publicar) ═
SET lock_timeout = '5s';

-- Linha de condominio_documentos ligada a documento numerado (doc_gen_documento_id): o documento
-- tem de estar emitido (nem RASCUNHO nem CANCELADO). FOR SHARE na linha do documento: um
-- cancelamento em curso (FOR UPDATE) termina antes e esta linha é recusada; cancelado depois, o
-- gatilho do cancelamento (_doc_gen_edital_assembleia) já enxerga esta linha e a tira do portal.
-- No UPDATE, só quando o vínculo muda ou o PDF volta a ficar visível (o resto da linha de um
-- edital cancelado continua editável — fica como histórico).
CREATE OR REPLACE FUNCTION public._condominio_documento_do_edital()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
    v_status text;
BEGIN
    IF NEW.doc_gen_documento_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.doc_gen_documento_id IS NOT DISTINCT FROM OLD.doc_gen_documento_id
       AND NOT (coalesce(NEW.visivel_portal, false) AND NOT coalesce(OLD.visivel_portal, false)) THEN
        RETURN NEW;
    END IF;
    SELECT d.status INTO v_status FROM public.doc_gen_documentos d WHERE d.id = NEW.doc_gen_documento_id FOR SHARE;
    IF v_status IS NULL OR v_status IN ('RASCUNHO', 'CANCELADO') THEN
        RAISE EXCEPTION 'O PDF só é publicado de edital emitido (este está em rascunho ou foi cancelado): recarregue a tela.'
            USING ERRCODE = 'P0001', HINT = 'edital_nao_publicavel';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_condominio_documento_do_edital ON public.condominio_documentos;
CREATE TRIGGER trg_condominio_documento_do_edital
    BEFORE INSERT OR UPDATE ON public.condominio_documentos
    FOR EACH ROW EXECUTE FUNCTION public._condominio_documento_do_edital();

-- fn_doc_gen_congelar: definição VIVA de 28/11 (pg_get_functiondef; última em
-- aplicar_20271010000500_oficio_tramitacao.sql) com UM acréscimo, marcado "E5 r1". ROLLBACK
-- desta parte = o corpo da 20271010000500.
CREATE OR REPLACE FUNCTION public.fn_doc_gen_congelar()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_emitindo   BOOLEAN := COALESCE(current_setting('docgen.emitindo', true), '') = 'on';
    v_tramitando BOOLEAN := COALESCE(current_setting('docgen.tramitando', true), '') = 'on';
    v_livres TEXT[] := ARRAY['status', 'ged_document_id', 'ged_version_id', 'resposta_esperada_ate', 'updated_at'];
    -- O que a aprovação e o prazo mudam sem mexer no texto do rascunho.
    v_fora_do_texto TEXT[] := ARRAY['approval_status', 'approval_chain', 'approval_required_levels', 'resposta_esperada_ate', 'updated_at'];
BEGIN
    IF OLD.status = 'RASCUNHO' THEN
        -- Só a função de emissão tira um documento de RASCUNHO e dá número a ele.
        IF NOT v_emitindo AND (
            NEW.status IS DISTINCT FROM OLD.status
            OR NEW.numero IS DISTINCT FROM OLD.numero
            OR NEW.emitido_por IS DISTINCT FROM OLD.emitido_por
            OR NEW.emitido_em IS DISTINCT FROM OLD.emitido_em
        ) THEN
            RAISE EXCEPTION 'O documento só é emitido pela função de emissão (número oficial).' USING ERRCODE = '42501';
        END IF;
        IF NOT v_emitindo AND (to_jsonb(OLD) - v_fora_do_texto) IS DISTINCT FROM (to_jsonb(NEW) - v_fora_do_texto) THEN
            IF OLD.approval_status = 'PENDENTE' AND NEW.approval_status = 'PENDENTE' THEN
                RAISE EXCEPTION 'Ofício em aprovação não pode ser alterado — retire da aprovação para editar.' USING ERRCODE = '42501';
            END IF;
            -- A aprovação era do texto anterior: alterou, volta a precisar.
            IF OLD.approval_status = 'APROVADO' AND NEW.approval_status = 'APROVADO' THEN
                NEW.approval_status := 'RASCUNHO';
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    -- Emitido em diante: o conteúdo não muda mais.
    IF (to_jsonb(OLD) - v_livres) IS DISTINCT FROM (to_jsonb(NEW) - v_livres) THEN
        RAISE EXCEPTION 'Documento emitido não pode ser alterado — gere uma nova revisão.' USING ERRCODE = '42501';
    END IF;
    -- A situação só anda pela tramitação (que valida a transição e registra o evento).
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT v_tramitando THEN
        RAISE EXCEPTION 'A situação de um documento emitido só muda pela tramitação.' USING ERRCODE = '42501';
    END IF;
    -- E5 r1: documento CANCELADO não recebe arquivo no GED (cancelar × publicar: quem chega depois
    -- do cancelamento vê CANCELADO e é recusado).
    IF OLD.status = 'CANCELADO' AND NEW.ged_document_id IS DISTINCT FROM OLD.ged_document_id THEN
        RAISE EXCEPTION 'O documento foi cancelado: ele não recebe mais arquivo no GED.' USING ERRCODE = '42501';
    END IF;
    -- O arquivo do GED é registrado uma vez; depois, só lê.
    IF OLD.ged_document_id IS NOT NULL AND NEW.ged_document_id IS DISTINCT FROM OLD.ged_document_id THEN
        RAISE EXCEPTION 'O arquivo do documento emitido já está registrado no GED.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_doc_gen_congelar() FROM PUBLIC, anon;

-- ═══ BLOCO 13 — privilégios ══════════════════════════════════════════════════
SET lock_timeout = '5s';

-- Auxiliares, núcleo e gatilhos: ninguém da API chama direto.
REVOKE ALL ON FUNCTION public._assembleia_edital(uuid)                              FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._assembleia_edital_emitido(uuid)                      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._edital_json(public.doc_gen_documentos)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._doc_gen_edital_assembleia()                          FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._assembleia_trava()                                   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._assembleia_convocar(uuid, text, uuid, text)          FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._doc_gen_emitir_nucleo(uuid, jsonb, text, uuid, text, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._assembleia_edital_acompanha(uuid, text)              FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._assembleia_edital_criar(uuid, uuid, text, text)      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._assembleia_vincular_edital(uuid, uuid, uuid, text)   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_sindico_motivo_documento_preso(uuid)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._edital_campo_texto(jsonb, text, integer)             FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._condominio_documento_do_edital()                     FROM PUBLIC, anon, authenticated;

-- Como antes (aplicar_20271010000500 / 600; ACL viva desde a 20271128410000: authenticated e service_role).
REVOKE ALL ON FUNCTION public.doc_gen_emitir(uuid, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.doc_gen_emitir(uuid, jsonb, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.doc_gen_validar(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.doc_gen_validar(uuid) TO anon, authenticated;

-- Portas: só authenticated (a autorização está dentro de cada uma).
REVOKE ALL ON FUNCTION public.condominio_assembleia_edital_criar(uuid)                    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.condominio_assembleia_vincular_edital(uuid, uuid)           FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sindico_portal_edital_contexto(text, uuid, uuid)            FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sindico_portal_edital_criar(text, uuid, uuid)               FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sindico_portal_edital_emitir(text, uuid, uuid, integer)     FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sindico_portal_edital_vincular(text, uuid, uuid, uuid)      FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sindico_portal_edital_salvar(text, uuid, uuid, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.condominio_assembleia_edital_criar(uuid)                 TO authenticated;
GRANT EXECUTE ON FUNCTION public.condominio_assembleia_vincular_edital(uuid, uuid)        TO authenticated;
GRANT EXECUTE ON FUNCTION public.sindico_portal_edital_contexto(text, uuid, uuid)         TO authenticated;
GRANT EXECUTE ON FUNCTION public.sindico_portal_edital_criar(text, uuid, uuid)            TO authenticated;
GRANT EXECUTE ON FUNCTION public.sindico_portal_edital_emitir(text, uuid, uuid, integer)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.sindico_portal_edital_vincular(text, uuid, uuid, uuid)   TO authenticated;
GRANT EXECUTE ON FUNCTION public.sindico_portal_edital_salvar(text, uuid, uuid, jsonb, integer) TO authenticated;

COMMIT;
