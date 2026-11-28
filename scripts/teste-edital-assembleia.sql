-- scripts/teste-edital-assembleia.sql
-- Prova da Task E1 (edital de assembleia como modelo do gerador de documentos): o banco.
-- Migration: supabase/migrations/aplicar_20271127960000_edital_assembleia.sql
-- Plano:     docs/planos/2026-11-27-edital-assembleia-modelo.md (Task E1).
--
-- O que se prova (nomes dos casos entre aspas no FALHOU):
--   • "ofício continua OF-…": doc_gen_emitir emite OF-001/<ano>, depois OF-002/<ano>, com o
--     mesmo contador (doc_type OFICIO), idempotente, recusa sem assunto e não-membro;
--   • "edital numera ED-…/ano com sequência própria" (ED-001, ED-002… intercalado com ofícios);
--   • "edital sem assunto/destinatário recusado como o ofício";
--   • "convocar sem edital → sem_edital" (sem documento, e com o rascunho do edital);
--     revisão E1 r1: "convocar sem o PDF publicado → edital_nao_publicado"; "vincular com o
--     PDF de outro edital / de edital cancelado recusado"; "cancelar desliga o PDF e o tira
--     do portal"; "INSERT direto EMITIDO pela API recusado"; "gestor só emite edital com a
--     assembleia em rascunho";
--     "convocar com edital emitido funciona" (evento CONVOCADA leva o número);
--   • "edital emitido trava o rascunho" (dados, pauta, exclusão; mudança vazia passa);
--     "cancelar o edital destrava"; edital de assembleia convocada não se cancela;
--   • gestor: condominio_assembleia_edital_criar (assunto, destinatário sintético, versão 1,
--     idempotente, sem_modelo) e condominio_assembleia_vincular_edital (documento EDITAL);
--   • coerência: assembleia só em EDITAL_ASSEMBLEIA; org do documento = a que opera o
--     condomínio; um edital não cancelado por assembleia; rascunho de edital sai com a
--     assembleia; assembleia com edital numerado não se exclui;
--   • "condominio_documentos aceita EDITAL"; o edital vinculado fica preso à assembleia;
--   • validação pública (QR): "Edital de assembleia" × "Ofício";
--   • síndico: contexto/criar/emitir/vincular no próprio prédio; "outro prédio", "anon" e
--     "só link (sessão de outra pessoa)" recusados; modelo que exige aprovação recusa até
--     aprovar; ator = client_id do síndico, papel SINDICO; síndico convoca com o edital;
--   • privilégios: núcleo/auxiliares fora da API; portas só authenticated, DEFINER,
--     search_path fixo.
--   • E1b (rebase sobre a aplicar_20271128410000, já aplicada): a exigência de aprovação é a do
--     modelo NA CRIAÇÃO do edital, guardada nele (exige_aprovacao) — "ligar no modelo depois
--     de criado não muda a exigência do edital já criado", "desligar no modelo depois não
--     libera o síndico/o gestor", "criar pela função DEFINER copia a exigência do modelo";
--     "INSERT direto de edital já aprovado recusado" aceita qualquer 42501 (trg_alcada_guarda
--     dispara antes); porta nova sindico_portal_edital_salvar: "síndico grava os campos livres"
--     (merge, versão, histórico, evento EDITAL_SALVO, sem mexer em aprovação/número/exigência),
--     sem mudança não sobe versão, versão certa grava e versão velha/ausente recusa
--     (edital_versao_desatualizada), aprovado volta a rascunho; recusas: outro prédio, anon, só
--     link, edital de outro prédio, documento que não é edital, emitido, cancelado, em
--     aprovação, jsonb inválido (forma, campo fora do modelo, nó/marca fora da lista, atributo
--     composto, chave estranha, texto > 2.000, NULL).
--   • E1b r2 (revisão adversarial): "rascunho do edital acompanha a assembleia" (aprovado volta a
--     rascunho, versão sobe, assunto acompanha o título — síndico e gestor; em aprovação recusa
--     mudar dados e pauta); "assembleia com edital não muda de prédio"; "núcleo confere org e
--     condomínio da assembleia" (edital_invalido); "modelo do tipo do documento" e "tipo e
--     assembleia não mudam pela API"; gramática estrita dos campos livres (profundidade > 6,
--     texto vazio, aninhamento errado, attrs fora da lista) e limite de 64 KB depois do merge;
--     membro da administradora pela porta do síndico recusado; assinatura da versão anterior não
--     vale depois do salvar; salvar com REJEITADO; assembleia cancelada → estado.
--   • E1b r3 (re-revisão): o edital anda uma vez por transação (pg_temp.nova_transacao simula a
--     transação seguinte, já que a prova inteira é uma só); "pauta igual salva 2× não muda versão
--     nem aprovação"; "pauta de 10 itens alterada sobe 1 versão"; o que o TipTap v3 grava de
--     verdade (getJSON: orderedList {start:1,type:null}, hardBreak com negrito, textAlign null)
--     é aceito; "excluir assembleia rascunho com o edital em aprovação" → edital_em_aprovacao.
--   • E1b r4: aprovado no meio da transação volta a rascunho na mudança seguinte; pauta igual com
--     edital emitido ou assembleia convocada → assembleia_travada (o estado vem antes da comparação).
--
-- Personagens (contas reais, só leitura de auth.users):
--   m — membro da org X (criada AQUI, operadora do condomínio: sem Nomenclatura salva, sem
--       código — o número é o padrão do catálogo, ED-001/<ano>);
--   s — não é membro da X; o e-mail dele vai no cliente c_s, síndico do condomínio e;
--   n — não é membro da X; o e-mail dele vai no cliente c_n, síndico de OUTRO condomínio (e2).
--
-- BEGIN … ROLLBACK: não grava nada. Falha = RAISE EXCEPTION 'FALHOU: …';
-- sucesso = a linha final 'TUDO OK'. Sem a E1, falha na primeira chamada nova.
--
-- Ensaio (a migration ainda não aplicada; o montador tira o BEGIN;/COMMIT; dela):
--   bash scripts/montar-ensaio.sh -o /tmp/e.sql scripts/teste-edital-assembleia.sql \
--        supabase/migrations/aplicar_20271127960000_edital_assembleia.sql
--   npx supabase db query --linked -f /tmp/e.sql
-- Depois de aplicada:
--   npx supabase db query --linked -f scripts/teste-edital-assembleia.sql

BEGIN;
-- MIGRATION

CREATE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', p_msg; END IF;
END $$;

CREATE FUNCTION pg_temp.claims(p_user UUID, p_papel TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT CASE WHEN p_user IS NULL THEN json_build_object('role', p_papel)::text
                ELSE json_build_object('sub', p_user,
                                       'email', (SELECT u.email FROM auth.users u WHERE u.id = p_user),
                                       'role', p_papel)::text END
$$;

-- Roda p_sql como p_papel com as claims de p_user. 'ok:<resultado>' ou '<SQLSTATE>|<HINT>|<DETAIL>|<mensagem>'.
CREATE FUNCTION pg_temp.como(p_user UUID, p_papel TEXT, p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v TEXT; h TEXT; d TEXT;
BEGIN
    PERFORM set_config('request.jwt.claims', pg_temp.claims(p_user, coalesce(p_papel, 'authenticated')), true);
    BEGIN
        IF p_papel IS NOT NULL THEN EXECUTE format('SET LOCAL ROLE %I', p_papel); END IF;
        EXECUTE p_sql INTO v;
        v := 'ok:' || coalesce(v, '<null>');
    EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS h = PG_EXCEPTION_HINT, d = PG_EXCEPTION_DETAIL;
        v := SQLSTATE || '|' || coalesce(h, '') || '|' || coalesce(d, '') || '|' || SQLERRM;
    END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
    RETURN v;
END $$;

CREATE FUNCTION pg_temp.au(p_user UUID, p_sql TEXT) RETURNS TEXT LANGUAGE sql AS $$
    SELECT pg_temp.como(p_user, 'authenticated', p_sql)
$$;

CREATE FUNCTION pg_temp.ok(p_user UUID, p_sql TEXT, p_caso TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE v TEXT;
BEGIN
    v := pg_temp.au(p_user, p_sql);
    IF v NOT LIKE 'ok:%' THEN RAISE EXCEPTION 'FALHOU: % (veio %)', p_caso, v; END IF;
    RETURN substr(v, 4);
END $$;

-- A prova é UMA transação; o edital acompanha a assembleia uma vez por documento por transação
-- (marca local). Limpar a marca = "a próxima requisição" (outra transação).
CREATE FUNCTION pg_temp.nova_transacao(p_doc UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('edital.acompanhou_d' || replace(p_doc::text, '-', ''), '', true)
$$;

CREATE FUNCTION pg_temp.evento(p_a UUID, p_evento TEXT, p_papel TEXT, p_ator UUID) RETURNS BOOLEAN LANGUAGE sql AS $$
    SELECT EXISTS (SELECT 1 FROM public.condominio_assembleia_eventos ev
                    WHERE ev.assembleia_id = p_a AND ev.evento = p_evento
                      AND ev.papel = p_papel AND ev.ator IS NOT DISTINCT FROM p_ator)
$$;

DO $$
DECLARE
    org_x UUID; m UUID; s UUID; n UUID; email_m TEXT; email_s TEXT; email_n TEXT;
    e UUID; e2 UUID; t UUID; t2 UUID; u1 UUID; u2 UUID;
    c_s UUID; c_n UUID;
    mod_of UUID; mod_ed UUID;
    of1 UUID; of2 UUID; ed_vazio UUID; ed1 UUID; ed2 UUID; ed3 UUID; ed4 UUID;
    a UUID; r UUID; sa UUID; sb UUID; a2 UUID;
    doc_edital UUID; doc_ata UUID; pdf1 UUID; pdf2 UUID; x UUID; y UUID;
    tok TEXT; v TEXT; j JSONB; f TEXT;
    ano TEXT := extract(year FROM (now() AT TIME ZONE 'America/Sao_Paulo'))::text;
    hoje DATE := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
    p1 CONSTANT TIMESTAMPTZ := '2030-03-10 19:00:00-03:00';
    p2 CONSTANT TIMESTAMPTZ := '2030-03-10 19:30:00-03:00';
    emitir CONSTANT TEXT := 'SELECT public.doc_gen_emitir(%L, ''{}''::jsonb)';
    salvar CONSTANT TEXT := 'SELECT public.sindico_portal_edital_salvar(%L, %L, %L, %L::jsonb, %L)::text';
    rascunho_s CONSTANT TEXT := 'SELECT public.sindico_portal_assembleia_salvar_rascunho(NULL, %L, %L, %L, ''AGO'', %L, %L, NULL, %L::timestamptz, %L::timestamptz)::text';
    ed5 UUID; a3 UUID; a4 UUID; a5 UUID; ed6 UUID; ed7 UUID; ed8 UUID; of3 UUID; org_y UUID; e3 UUID; mbr UUID; ver INT;
    a6 UUID; nh INT; pauta10 JSONB;
    -- getJSON() real do EditorRico (TipTap 3.31: StarterKit + TextAlign), gerado por tt.mjs da revisão.
    tiptap_real CONSTANT JSONB := '{"type":"doc","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","marks":[{"type":"bold"}],"text":"linha 1"},{"type":"hardBreak","marks":[{"type":"bold"}]},{"type":"text","marks":[{"type":"bold"}],"text":"linha 2"}]},{"type":"orderedList","attrs":{"start":1,"type":null},"content":[{"type":"listItem","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"a"}]}]}]},{"type":"heading","attrs":{"textAlign":null,"level":2},"content":[{"type":"text","text":"h"}]}]}';
    -- Modelo com os 4 campos livres do edital padrão (services/docGen/modeloPadraoEdital.ts).
    conteudo_modelo CONSTANT JSONB := '{"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"text","text":"Edital de convocação"}]},
        {"type":"campoLivre","attrs":{"nome":"convocante","rotulo":"Convocante"}},
        {"type":"campoLivre","attrs":{"nome":"qualificacao","rotulo":"Qualidade do convocante"}},
        {"type":"campoLivre","attrs":{"nome":"entrega","rotulo":"Forma de entrega"}},
        {"type":"campoLivre","attrs":{"nome":"contato","rotulo":"Contato"}}]}';
    txt_sara CONSTANT JSONB := '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Sara Síndica","marks":[{"type":"bold"}]}]}]}';
    txt_contato CONSTANT JSONB := '{"type":"doc","content":[{"type":"paragraph","attrs":{"textAlign":"left"},"content":[{"type":"text","text":"sara@exemplo.invalid"},{"type":"hardBreak"},{"type":"text","text":"(11) 0000-0000"}]}]}';
BEGIN
    -- ═══ personagens ════════════════════════════════════════════════════════
    SELECT au.id, au.email INTO m, email_m FROM auth.users au
     WHERE nullif(btrim(au.email), '') IS NOT NULL ORDER BY au.id LIMIT 1;
    SELECT au.id, au.email INTO s, email_s FROM auth.users au
     WHERE nullif(btrim(au.email), '') IS NOT NULL AND lower(au.email) <> lower(email_m) ORDER BY au.id LIMIT 1;
    SELECT au.id, au.email INTO n, email_n FROM auth.users au
     WHERE nullif(btrim(au.email), '') IS NOT NULL AND lower(au.email) NOT IN (lower(email_m), lower(email_s))
     ORDER BY au.id LIMIT 1;
    PERFORM pg_temp.confere(m IS NOT NULL AND s IS NOT NULL AND n IS NOT NULL, 'fixture: três usuários com e-mail');

    INSERT INTO public.organizations (name) VALUES ('Org edital E1 (ROLLBACK)') RETURNING id INTO org_x;
    INSERT INTO public.organization_members (organization_id, user_id, email, role, name)
    VALUES (org_x, m, email_m, 'admin', 'Gestor E1');

    -- ═══ condomínios ═══════════════════════════════════════════════════════
    INSERT INTO public.clients (name, organization_id, email) VALUES ('Sara Síndica E1', org_x, email_s) RETURNING id INTO c_s;
    INSERT INTO public.clients (name, organization_id, email) VALUES ('Nico Síndico E1', org_x, email_n) RETURNING id INTO c_n;
    INSERT INTO public.empreendimentos (organization_id, name, code, status, condominio_razao_social,
                                        sindico_client_id, sindico_mandato_inicio, sindico_mandato_fim)
    VALUES (org_x, 'Residencial E1', 'RE1', 'EM_OPERACAO', 'Condomínio Residencial E1', c_s, hoje - 30, hoje + 365)
    RETURNING id INTO e;
    INSERT INTO public.empreendimentos (organization_id, name, status, sindico_client_id, sindico_mandato_inicio)
    VALUES (org_x, 'Outro E1', 'EM_OPERACAO', c_n, hoje - 30) RETURNING id INTO e2;
    INSERT INTO public.empreendimento_towers (empreendimento_id, name) VALUES (e, 'Torre T') RETURNING id INTO t;
    INSERT INTO public.empreendimento_units (tower_id, name, fracao_ideal_decimal) VALUES (t, '101', 0.5) RETURNING id INTO u1;
    INSERT INTO public.empreendimento_units (tower_id, name, fracao_ideal_decimal) VALUES (t, '102', 0.5) RETURNING id INTO u2;
    INSERT INTO public.empreendimento_towers (empreendimento_id, name) VALUES (e2, 'Torre X') RETURNING id INTO t2;
    INSERT INTO public.empreendimento_units (tower_id, name, fracao_ideal_decimal) VALUES (t2, '1', 1);
    INSERT INTO public.sindico_portal_tokens (org_id, client_id, token)
    VALUES (org_x, c_s, 'teste-e1-' || gen_random_uuid()::text) RETURNING token INTO tok;

    -- Assembleia a (rascunho com datas e pauta), do gestor.
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, local, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGE', 'Eleição de síndico', 'Salão', p1, p2) RETURNING id INTO a;
    INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (a, 1, 'Aprovar contas', 'APROVACAO');
    INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (a, 2, 'Obras', 'APROVACAO');

    -- ═══ CHECKs ════════════════════════════════════════════════════════════
    INSERT INTO public.doc_gen_modelos (organization_id, nome, tipo_documental, status)
    VALUES (org_x, 'Ofício E1', 'OFICIO', 'ativo') RETURNING id INTO mod_of;
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', a));
    PERFORM pg_temp.confere(v LIKE 'P0001|sem_modelo|%', 'criar edital sem modelo ativo de edital: sem_modelo (veio ' || v || ')');
    INSERT INTO public.doc_gen_modelos (organization_id, nome, tipo_documental, status)
    VALUES (org_x, 'Edital E1', 'EDITAL_ASSEMBLEIA', 'ativo') RETURNING id INTO mod_ed;
    BEGIN
        INSERT INTO public.doc_gen_modelos (organization_id, nome, tipo_documental) VALUES (org_x, 'x', 'CARTA');
        RAISE EXCEPTION 'FALHOU: tipo_documental desconhecido aceito no modelo';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    INSERT INTO public.document_numbering_settings (organization_id, doc_type, slots, prefix, separator, seq_padding, year_suffix)
    VALUES (org_x, 'EDITAL_ASSEMBLEIA', '["PREFIX"]'::jsonb, 'ED', '-', 3, true);
    DELETE FROM public.document_numbering_settings WHERE organization_id = org_x;  -- aceitou; volta ao padrão
    INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url)
    VALUES (e, org_x, 'Edital publicado E1', 'EDITAL', 'https://exemplo.invalid/edital.pdf') RETURNING id INTO doc_edital;
    PERFORM pg_temp.confere(doc_edital IS NOT NULL, 'condominio_documentos aceita EDITAL');
    INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url)
    VALUES (e, org_x, 'Ata E1', 'ATA', 'https://exemplo.invalid/ata.pdf') RETURNING id INTO doc_ata;
    BEGIN
        INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assembleia_id)
        VALUES (org_x, mod_of, 1, 'OFICIO', a);
        RAISE EXCEPTION 'FALHOU: ofício com assembleia aceito';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    -- Org do documento ≠ a que opera o condomínio (o gatilho vale até para postgres).
    BEGIN
        INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assembleia_id)
        VALUES ((SELECT o.id FROM public.organizations o WHERE o.id <> org_x ORDER BY o.id LIMIT 1), mod_ed, 1, 'EDITAL_ASSEMBLEIA', a);
        RAISE EXCEPTION 'FALHOU: edital com org diferente da operadora aceito (postgres)';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    -- ═══ "ofício continua OF-…" ════════════════════════════════════════════
    INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assunto)
    VALUES (org_x, mod_of, 1, 'OFICIO', '') RETURNING id INTO of1;
    v := pg_temp.au(m, format(emitir, of1));
    PERFORM pg_temp.confere(v LIKE '22023|%sem assunto ou sem destinatário%', 'ofício sem assunto recusado (veio ' || v || ')');
    UPDATE public.doc_gen_documentos SET assunto = 'Ofício E1', destinatario_tipo = 'MANUAL',
           destinatario_snapshot = '{"tipo":"MANUAL","razao_social":"Prefeitura"}'::jsonb WHERE id = of1;
    v := pg_temp.au(s, format(emitir, of1));
    PERFORM pg_temp.confere(v LIKE '42501|%Sem acesso a esta organização%', 'ofício: não-membro recusado (veio ' || v || ')');
    v := pg_temp.ok(m, format(emitir, of1), 'ofício continua OF-…: emitir');
    PERFORM pg_temp.confere(v = 'OF-001/' || ano, 'ofício continua OF-…: OF-001/' || ano || ' (veio ' || v || ')');
    v := pg_temp.ok(m, format(emitir, of1), 'ofício: segundo clique');
    PERFORM pg_temp.confere(v = 'OF-001/' || ano, 'ofício: idempotente (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT d.status = 'EMITIDO' AND d.emitido_por = email_m AND d.data_documento = hoje
                               FROM public.doc_gen_documentos d WHERE d.id = of1)
                        AND EXISTS (SELECT 1 FROM public.doc_gen_eventos ev WHERE ev.documento_id = of1 AND ev.tipo = 'EMITIDO'
                                       AND ev.dados ->> 'numero' = 'OF-001/' || ano),
        'ofício: EMITIDO, emitido_por = sessão, data de hoje, evento EMITIDO com o número');

    -- ═══ "edital sem assunto/destinatário recusado como o ofício" ══════════
    INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assembleia_id)
    VALUES (org_x, mod_ed, 1, 'EDITAL_ASSEMBLEIA', a) RETURNING id INTO ed_vazio;
    PERFORM pg_temp.confere((SELECT empreendimento_id FROM public.doc_gen_documentos WHERE id = ed_vazio) = e,
        'edital ganha o condomínio da assembleia');
    v := pg_temp.au(m, format(emitir, ed_vazio));
    PERFORM pg_temp.confere(v LIKE '22023|%sem assunto ou sem destinatário%', 'edital sem assunto/destinatário recusado como o ofício (veio ' || v || ')');
    -- Um edital não cancelado por assembleia.
    BEGIN
        INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assembleia_id)
        VALUES (org_x, mod_ed, 1, 'EDITAL_ASSEMBLEIA', a);
        RAISE EXCEPTION 'FALHOU: segundo edital vivo para a mesma assembleia aceito';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    -- "convocar sem edital": com o rascunho do edital, ainda recusa.
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_convocar(%L, %L)::text', a, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|sem_edital|%', 'convocar sem edital → sem_edital (rascunho do edital) (veio ' || v || ')');
    -- Gestor cria: devolve o rascunho que já existe.
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', a), 'criar devolve o existente')::jsonb;
    PERFORM pg_temp.confere((j ->> 'id')::uuid = ed_vazio, 'criar é idempotente: devolve o edital vivo (veio ' || j::text || ')');
    DELETE FROM public.doc_gen_documentos WHERE id = ed_vazio;
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_convocar(%L, %L)::text', a, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|sem_edital|%', 'convocar sem edital → sem_edital (sem documento) (veio ' || v || ')');

    -- ═══ gestor cria o edital ═════════════════════════════════════════════
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', a), 'gestor cria o edital')::jsonb;
    ed1 := (j ->> 'id')::uuid;
    PERFORM pg_temp.confere(j ->> 'assunto' = 'Convocação — Eleição de síndico'
                        AND j -> 'destinatario_snapshot' = '{"tipo":"MANUAL","razao_social":"Condôminos do Condomínio Residencial E1"}'::jsonb
                        AND j ->> 'destinatario_tipo' = 'MANUAL' AND j ->> 'tipo_documental' = 'EDITAL_ASSEMBLEIA'
                        AND (j ->> 'organization_id')::uuid = org_x AND (j ->> 'empreendimento_id')::uuid = e
                        AND (j ->> 'assembleia_id')::uuid = a AND (j ->> 'modelo_id')::uuid = mod_ed
                        AND j ->> 'status' = 'RASCUNHO' AND NOT j ? 'approval_chain',
        'edital do gestor: assunto, destinatário sintético, org operadora, assembleia (veio ' || j::text || ')');
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM public.doc_gen_documento_versoes vv WHERE vv.documento_id = ed1 AND vv.versao = 1)
                        AND pg_temp.evento(a, 'EDITAL_CRIADO', 'GESTOR', m),
        'edital do gestor: versão 1 e evento EDITAL_CRIADO GESTOR');
    v := pg_temp.au(n, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', a));
    PERFORM pg_temp.confere(v LIKE '42501|%', 'não-membro não cria edital pela porta do gestor (veio ' || v || ')');

    -- ═══ "edital numera ED-…/ano com sequência própria" ═══════════════════
    -- E4 r2: a versão que a tela viu, conferida depois do lock. Versão velha recusa sem numerar;
    -- a certa emite (o caminho do app). O ofício (of1, acima) emitiu SEM p_versao, como sempre.
    v := pg_temp.au(m, format('SELECT public.doc_gen_emitir(%L, ''{}''::jsonb, %s)', ed1,
        (SELECT versao - 1 FROM public.doc_gen_documentos WHERE id = ed1)));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_versao_desatualizada|%O edital foi alterado depois que você abriu a tela%',
        'emitir com versão velha recusado (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT status FROM public.doc_gen_documentos WHERE id = ed1) = 'RASCUNHO'
                        AND NOT EXISTS (SELECT 1 FROM public.document_number_counters
                                         WHERE organization_id = org_x AND doc_type = 'EDITAL_ASSEMBLEIA'),
        'versão velha: nada numerado nem contador mexido');
    v := pg_temp.ok(m, format('SELECT public.doc_gen_emitir(%L, ''{}''::jsonb, %s)', ed1,
        (SELECT versao FROM public.doc_gen_documentos WHERE id = ed1)), 'edital: emitir com a versão da tela');
    PERFORM pg_temp.confere(v = 'ED-001/' || ano, 'edital numera ED-001/' || ano || ' (veio ' || v || ')');
    PERFORM pg_temp.confere(pg_temp.evento(a, 'EDITAL_EMITIDO', 'GESTOR', m), 'evento EDITAL_EMITIDO GESTOR');
    INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assunto, destinatario_tipo, destinatario_snapshot)
    VALUES (org_x, mod_of, 1, 'OFICIO', 'Ofício 2', 'MANUAL', '{"tipo":"MANUAL","razao_social":"X"}') RETURNING id INTO of2;
    v := pg_temp.ok(m, format(emitir, of2), 'segundo ofício');
    PERFORM pg_temp.confere(v = 'OF-002/' || ano, 'ofício continua na sequência dele: OF-002 (veio ' || v || ')');
    PERFORM pg_temp.confere(
        (SELECT last_seq FROM public.document_number_counters WHERE organization_id = org_x AND doc_type = 'OFICIO' AND scope_key = ano) = 2
        AND (SELECT last_seq FROM public.document_number_counters WHERE organization_id = org_x AND doc_type = 'EDITAL_ASSEMBLEIA' AND scope_key = ano) = 1,
        'contadores separados por tipo (OFICIO 2, EDITAL_ASSEMBLEIA 1)');
    PERFORM pg_temp.confere(public.doc_gen_validar(ed1) ->> 'tipo' = 'Edital de assembleia'
                        AND public.doc_gen_validar(of1) ->> 'tipo' = 'Ofício',
        'validação pública: Edital de assembleia × Ofício');

    -- ═══ revisão E1 r1: o PDF publicado tem de ser o do edital emitido atual ═══
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_convocar(%L, %L)::text', a, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_publicado|%ED-001/%', 'convocar sem o PDF publicado → edital_nao_publicado (veio ' || v || ')');
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_vincular_edital(%L, %L)::text', a, doc_edital));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_documento_invalido|%',
        'vincular um Edital qualquer do prédio (sem o documento numerado) recusado (veio ' || v || ')');
    BEGIN
        INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id)
        VALUES (e, org_x, 'Ata com edital', 'ATA', 'https://exemplo.invalid/x.pdf', ed1);
        RAISE EXCEPTION 'FALHOU: documento de outra categoria apontando para edital aceito';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id)
    VALUES (e, org_x, 'Edital ED-001', 'EDITAL', 'https://exemplo.invalid/ed1.pdf', ed1) RETURNING id INTO pdf1;
    -- E4 r1: um PDF publicado por edital numerado (índice único).
    BEGIN
        INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id)
        VALUES (e, org_x, 'Edital ED-001 (2ª)', 'EDITAL', 'https://exemplo.invalid/ed1b.pdf', ed1);
        RAISE EXCEPTION 'FALHOU: segundo PDF publicado para o mesmo edital aceito';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    PERFORM pg_temp.ok(m, format('SELECT public.condominio_assembleia_vincular_edital(%L, %L)::text', a, pdf1), 'vincular o PDF do ED-001');

    -- ═══ "edital emitido trava o rascunho" ═════════════════════════════════
    v := pg_temp.au(m, format('UPDATE public.condominio_assembleias SET titulo = %L WHERE id = %L RETURNING id::text', 'Outro título', a));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%edital desta assembleia já foi emitido (ED-001/%cancele o edital%',
        'edital emitido trava o rascunho: título (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.condominio_assembleias SET titulo = titulo WHERE id = %L RETURNING id::text', a));
    PERFORM pg_temp.confere(v LIKE 'ok:%', 'mudança vazia passa (veio ' || v || ')');
    v := pg_temp.au(m, format('INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (%L, 3, ''Novo'', ''APROVACAO'') RETURNING id::text', a));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%para mudar a pauta%', 'edital emitido trava a pauta (veio ' || v || ')');
    v := pg_temp.au(m, format('DELETE FROM public.condominio_assembleia_itens WHERE assembleia_id = %L RETURNING id::text', a));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%', 'edital emitido trava excluir item (veio ' || v || ')');
    v := pg_temp.au(m, format('DELETE FROM public.condominio_assembleias WHERE id = %L RETURNING id::text', a));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%edital numerado%', 'assembleia com edital emitido não se exclui (veio ' || v || ')');

    -- ═══ "cancelar o edital destrava" ══════════════════════════════════════
    PERFORM pg_temp.ok(m, format('SELECT public.doc_gen_tramitar(%L, ''CANCELADO'', ''{}''::jsonb)', ed1), 'cancelar o edital');
    PERFORM pg_temp.confere((SELECT edital_documento_id FROM public.condominio_assembleias WHERE id = a) IS NULL,
        'cancelar o edital desliga o PDF publicado da assembleia');
    PERFORM pg_temp.confere((SELECT visivel_portal FROM public.condominio_documentos WHERE id = pdf1) IS FALSE,
        'cancelar o edital tira o PDF dele do portal (e não o apaga)');
    -- E5 r1 (cancelar × publicar): PDF de edital cancelado não volta ao portal nem entra outro.
    v := pg_temp.au(m, format('UPDATE public.condominio_documentos SET visivel_portal = true WHERE id = %L RETURNING id::text', pdf1));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_publicavel|%', 'r1: PDF de edital cancelado não volta ao portal (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.condominio_documentos SET titulo = %L WHERE id = %L RETURNING id::text', 'Edital ED-001 (cancelado)', pdf1));
    PERFORM pg_temp.confere(v LIKE 'ok:%', 'r1: a linha de edital cancelado segue editável como histórico (veio ' || v || ')');
    DELETE FROM public.condominio_documentos WHERE id = pdf1;   -- abre espaço no índice único: a recusa tem de vir do gatilho
    v := pg_temp.au(m, format('INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id) '
        || 'VALUES (%L, %L, ''Cancelado'', ''EDITAL'', ''https://exemplo.invalid/c.pdf'', %L) RETURNING id::text', e, org_x, ed1));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_publicavel|%', 'r1: publicar PDF de edital cancelado recusado (veio ' || v || ')');
    v := pg_temp.como(NULL, 'service_role', format('INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id) '
        || 'VALUES (%L, %L, ''Cancelado'', ''EDITAL'', ''https://exemplo.invalid/c.pdf'', %L) RETURNING id::text', e, org_x, ed1));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_publicavel|%', 'r1: nem a service_role publica PDF de edital cancelado (veio ' || v || ')');
    INSERT INTO public.opura_documents (organization_id, nome, categoria) VALUES (org_x, 'GED cancelado', 'juridico') RETURNING id INTO x;
    v := pg_temp.como(NULL, 'service_role', format('UPDATE public.doc_gen_documentos SET ged_document_id = %L WHERE id = %L RETURNING id::text', x, ed1));
    PERFORM pg_temp.confere(v LIKE '42501|%cancelado%', 'r1: edital cancelado não recebe arquivo no GED (veio ' || v || ')');
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed1, '{}', 1));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_editavel|%cancelado%', 'síndico: salvar edital cancelado recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.condominio_assembleias SET titulo = %L WHERE id = %L RETURNING id::text', 'Eleição e obras', a));
    PERFORM pg_temp.confere(v LIKE 'ok:%', 'cancelar o edital destrava o rascunho (veio ' || v || ')');
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_convocar(%L, %L)::text', a, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|sem_edital|%', 'edital cancelado não convoca (veio ' || v || ')');
    v := pg_temp.au(m, format('DELETE FROM public.condominio_assembleias WHERE id = %L RETURNING id::text', a));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%edital numerado (ED-001/%',
        'assembleia que já teve edital numerado (cancelado) não se exclui (veio ' || v || ')');
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', a), 'novo edital depois do cancelado')::jsonb;
    ed2 := (j ->> 'id')::uuid;
    PERFORM pg_temp.confere(ed2 <> ed1 AND j ->> 'assunto' = 'Convocação — Eleição e obras', 'novo edital com o título novo (veio ' || j::text || ')');
    v := pg_temp.au(m, format('INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id) '
        || 'VALUES (%L, %L, ''Rascunho'', ''EDITAL'', ''https://exemplo.invalid/r.pdf'', %L) RETURNING id::text', e, org_x, ed2));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_publicavel|%', 'r1: PDF de edital em rascunho recusado (veio ' || v || ')');
    -- E1b: a exigência é a da criação. Ligar no modelo DEPOIS não muda o edital já criado.
    UPDATE public.doc_gen_modelos SET exige_aprovacao = true WHERE id = mod_ed;
    PERFORM pg_temp.confere((SELECT exige_aprovacao FROM public.doc_gen_documentos WHERE id = ed2) IS FALSE,
        'ligar no modelo depois de criado não muda a exigência do edital já criado');
    v := pg_temp.ok(m, format(emitir, ed2), 'emitir o novo edital (modelo passou a exigir depois da criação)');
    PERFORM pg_temp.confere(v = 'ED-002/' || ano, 'novo edital: ED-002 (veio ' || v || ')');
    UPDATE public.doc_gen_modelos SET exige_aprovacao = false WHERE id = mod_ed;

    -- Vincular o PDF publicado (gestor).
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_vincular_edital(%L, %L)::text', a, doc_ata));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_documento_invalido|%', 'vincular edital: documento de outra categoria recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_vincular_edital(%L, %L)::text', a, pdf1));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_documento_invalido|%', 'vincular o PDF do edital cancelado recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_convocar(%L, %L)::text', a, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_publicado|%', 'novo edital sem PDF: edital_nao_publicado (veio ' || v || ')');
    INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id)
    VALUES (e, org_x, 'Edital ED-002', 'EDITAL', 'https://exemplo.invalid/ed2.pdf', ed2) RETURNING id INTO pdf2;
    v := pg_temp.au(m, format('UPDATE public.condominio_assembleias SET edital_documento_id = %L WHERE id = %L RETURNING id::text', pdf2, a));
    PERFORM pg_temp.confere(v LIKE '42501|%', 'o app não grava edital_documento_id direto (veio ' || v || ')');
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_vincular_edital(%L, %L)::text', a, pdf2), 'vincular edital')::jsonb;
    PERFORM pg_temp.confere((SELECT edital_documento_id FROM public.condominio_assembleias WHERE id = a) = pdf2
                        AND j ->> 'numero' = 'ED-002/' || ano AND pg_temp.evento(a, 'EDITAL_VINCULADO', 'GESTOR', m),
        'vincular edital: grava, devolve o número e registra EDITAL_VINCULADO (veio ' || j::text || ')');
    PERFORM pg_temp.confere(public.fn_sindico_motivo_documento_preso(pdf2) LIKE '%edital de uma assembleia%',
        'o edital publicado fica preso à assembleia');
    v := pg_temp.au(m, format('DELETE FROM public.condominio_documentos WHERE id = %L RETURNING id::text', pdf2));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%edital emitido%', 'excluir o edital publicado com edital emitido: recusado (veio ' || v || ')');

    -- ═══ "convocar com edital emitido funciona" ════════════════════════════
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_convocar(%L, %L)::text', a, 'Aviso'), 'convocar com edital emitido')::jsonb;
    PERFORM pg_temp.confere((j ->> 'unidades')::int = 2, 'convocar: 2 unidades (veio ' || j::text || ')');
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM public.condominio_assembleia_eventos ev WHERE ev.assembleia_id = a
                                       AND ev.evento = 'CONVOCADA' AND ev.detalhe ->> 'editalNumero' = 'ED-002/' || ano
                                       AND (ev.detalhe ->> 'editalId')::uuid = ed2),
        'evento CONVOCADA leva o edital');
    v := pg_temp.au(m, format('SELECT public.doc_gen_tramitar(%L, ''CANCELADO'', ''{}''::jsonb)', ed2));
    PERFORM pg_temp.confere(v LIKE '23514|edital_de_assembleia_convocada|%', 'edital de assembleia convocada não se cancela (veio ' || v || ')');
    PERFORM pg_temp.ok(m, format('SELECT public.doc_gen_tramitar(%L, ''ENVIADO'', ''{}''::jsonb)', ed2), 'edital tramita (ENVIADO)');
    INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assunto)
    VALUES (org_x, mod_ed, 1, 'EDITAL_ASSEMBLEIA', 'x') RETURNING id INTO ed4;   -- edital avulso: sem assembleia, vale
    BEGIN
        UPDATE public.doc_gen_documentos SET assembleia_id = a WHERE id = ed4;
        RAISE EXCEPTION 'FALHOU: edital ligado a assembleia já convocada';
    EXCEPTION WHEN raise_exception OR unique_violation THEN
        IF SQLERRM LIKE 'FALHOU%' THEN RAISE; END IF;
    END;

    -- "INSERT direto EMITIDO pela API recusado" (fn_doc_gen_congelar é só BEFORE UPDATE).
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGE', 'Fraude E1', p1, p2) RETURNING id INTO x;
    INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (x, 1, 'X', 'APROVACAO');
    v := pg_temp.au(m, format('INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, status, numero, '
                           || 'assunto, destinatario_tipo, destinatario_snapshot, assembleia_id, emitido_em) VALUES (%L, %L, 1, ''EDITAL_ASSEMBLEIA'', '
                           || '''EMITIDO'', ''ED-999/2026'', ''x'', ''MANUAL'', ''{"tipo":"MANUAL","razao_social":"x"}'', %L, now()) RETURNING id::text',
                              org_x, mod_ed, x));
    PERFORM pg_temp.confere(v LIKE '42501|edital_invalido|%', 'INSERT direto EMITIDO pela API recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assunto, '
                           || 'approval_status, assembleia_id) VALUES (%L, %L, 1, ''EDITAL_ASSEMBLEIA'', ''x'', ''APROVADO'', %L) RETURNING id::text',
                              org_x, mod_ed, x));
    -- E1b: com a 20271128410000, trg_alcada_guarda (1º BEFORE) recusa antes do gatilho do edital — 42501 sem HINT.
    PERFORM pg_temp.confere(v LIKE '42501|||ALCADA_NAO_PERMITE: item novo não nasce aprovado%',
        'INSERT direto de edital já aprovado recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('SELECT public.condominio_assembleia_convocar(%L, %L)::text', x, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|sem_edital|%', 'a fraude não convoca (veio ' || v || ')');

    -- "gestor só emite edital com a assembleia em rascunho" (como o síndico).
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGO', 'Estado E1', p1, p2) RETURNING id INTO y;
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', y), 'edital da assembleia y')::jsonb;
    PERFORM set_config('app.assembleia_transicao', 'on', true);
    UPDATE public.condominio_assembleias SET status = 'CONVOCADA' WHERE id = y;   -- só o estado, para a prova
    PERFORM set_config('app.assembleia_transicao', '', true);
    v := pg_temp.au(m, format(emitir, (j ->> 'id')::uuid));
    PERFORM pg_temp.confere(v LIKE 'P0001|estado|%', 'gestor só emite edital com a assembleia em rascunho (veio ' || v || ')');

    -- Rascunho de edital sai junto com a assembleia.
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo) VALUES (e, 'AGO', 'Rascunho E1') RETURNING id INTO r;
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', r), 'edital do rascunho r')::jsonb;
    PERFORM pg_temp.ok(m, format('DELETE FROM public.condominio_assembleias WHERE id = %L RETURNING id::text', r), 'exclui o rascunho r');
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM public.doc_gen_documentos WHERE id = (j ->> 'id')::uuid),
        'rascunho de edital sai junto com a assembleia');

    -- ═══ síndico ═══════════════════════════════════════════════════════════
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, local, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGO', 'AGO do síndico', 'Hall', p1, p2) RETURNING id INTO sa;
    INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (sa, 1, 'Contas', 'APROVACAO');
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e2, 'AGO', 'De outro prédio', p1, p2) RETURNING id INTO a2;

    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_contexto(NULL, %L, %L)::text', c_s, sa), 'síndico: contexto')::jsonb;
    PERFORM pg_temp.confere((j -> 'organizacao' ->> 'id')::uuid = org_x AND (j -> 'condominio' ->> 'id')::uuid = e
                        AND j -> 'condominio' ->> 'condominio_razao_social' = 'Condomínio Residencial E1'
                        AND (j -> 'sindico' ->> 'clientId')::uuid = c_s AND j -> 'sindico' ->> 'nome' = 'Sara Síndica E1'
                        AND (j -> 'assembleia' ->> 'id')::uuid = sa AND jsonb_array_length(j -> 'itens') = 1
                        AND (j -> 'modelo' ->> 'id')::uuid = mod_ed AND j -> 'modelo' ? 'conteudo' AND j -> 'modelo' ? 'layout'
                        AND j -> 'edital' = 'null'::jsonb AND j -> 'fonte' = 'null'::jsonb AND j -> 'assinaturas' = '[]'::jsonb,
        'síndico: contexto com org, condomínio, síndico, assembleia, itens e modelo ativo (veio ' || j::text || ')');

    -- Modelo que exige aprovação — ligado ANTES de criar (E1b: a exigência é a da criação).
    UPDATE public.doc_gen_modelos SET exige_aprovacao = true, conteudo = conteudo_modelo WHERE id = mod_ed;
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_criar(NULL, %L, %L)::text', c_s, sa), 'síndico: criar')::jsonb;
    ed3 := (j ->> 'id')::uuid;
    PERFORM pg_temp.confere((SELECT d.exige_aprovacao AND NOT d.exige_assinatura FROM public.doc_gen_documentos d WHERE d.id = ed3)
                        AND (j ->> 'exige_aprovacao')::boolean,
        'criar pela função DEFINER copia a exigência do modelo (gatilho da 410000) (veio ' || j::text || ')');
    PERFORM pg_temp.confere(NOT EXISTS (SELECT 1 FROM public.doc_gen_documento_versoes vv
                                         WHERE vv.documento_id = ed3 AND vv.snapshot ?| ARRAY['exige_aprovacao', 'exige_assinatura']),
        'versão 1 do edital sem exige_* (só o servidor grava)');
    PERFORM pg_temp.confere(j ->> 'assunto' = 'Convocação — AGO do síndico' AND (j ->> 'organization_id')::uuid = org_x
                        AND (SELECT created_by FROM public.doc_gen_documentos WHERE id = ed3) = email_s
                        AND pg_temp.evento(sa, 'EDITAL_CRIADO', 'SINDICO', c_s),
        'síndico cria o edital na org operadora; ator = client do síndico, papel SINDICO (veio ' || j::text || ')');
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_contexto(NULL, %L, %L)::text', c_s, sa), 'contexto com edital')::jsonb;
    PERFORM pg_temp.confere((j -> 'edital' ->> 'id')::uuid = ed3 AND j -> 'edital' ->> 'status' = 'RASCUNHO',
        'contexto traz o edital atual');

    -- ═══ E1b: síndico grava os campos livres (sindico_portal_edital_salvar) ══
    j := pg_temp.ok(s, format(salvar, NULL, c_s, ed3, jsonb_build_object('convocante', txt_sara), 1), 'síndico grava os campos livres')::jsonb;
    PERFORM pg_temp.confere(j -> 'conteudo' -> 'convocante' = txt_sara AND (j ->> 'versao')::int = 2
                        AND (SELECT d.conteudo -> 'convocante' = txt_sara AND d.versao = 2 AND d.status = 'RASCUNHO'
                                    AND d.approval_status = 'RASCUNHO' AND d.numero IS NULL AND d.exige_aprovacao
                               FROM public.doc_gen_documentos d WHERE d.id = ed3)
                        AND EXISTS (SELECT 1 FROM public.doc_gen_documento_versoes vv WHERE vv.documento_id = ed3 AND vv.versao = 2
                                       AND vv.autor = email_s AND vv.snapshot -> 'conteudo' -> 'convocante' = txt_sara
                                       AND NOT vv.snapshot ?| ARRAY['exige_aprovacao', 'exige_assinatura', 'approval_status', 'numero'])
                        AND pg_temp.evento(sa, 'EDITAL_SALVO', 'SINDICO', c_s),
        'síndico grava os campos livres: conteúdo, versão 2, histórico, evento EDITAL_SALVO; aprovação/número/exigência intactos (veio ' || j::text || ')');
    j := pg_temp.ok(s, format(salvar, NULL, c_s, ed3, jsonb_build_object('convocante', txt_sara), 2), 'síndico grava de novo o mesmo')::jsonb;
    PERFORM pg_temp.confere((j ->> 'versao')::int = 2, 'salvar sem mudança não sobe a versão (veio ' || j::text || ')');
    j := pg_temp.ok(s, format(salvar, tok, NULL, ed3, jsonb_build_object('contato', txt_contato), 2), 'síndico grava o contato (link + sessão)')::jsonb;
    PERFORM pg_temp.confere(j -> 'conteudo' -> 'convocante' = txt_sara AND j -> 'conteudo' -> 'contato' = txt_contato
                        AND (j ->> 'versao')::int = 3,
        'salvar só troca os campos enviados (convocante fica) (veio ' || j::text || ')');
    -- Controle de versão: a versão certa grava (acima: 1 → 2, 2 → 3); versão velha ou sem versão recusa.
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed3, jsonb_build_object('entrega', txt_contato), 2));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_versao_desatualizada|%versão 3%', 'salvar com versão velha recusado (veio ' || v || ')');
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed3, jsonb_build_object('entrega', txt_contato), NULL));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_versao_desatualizada|%', 'salvar sem versão recusado (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT d.versao = 3 AND NOT d.conteudo ? 'entrega' FROM public.doc_gen_documentos d WHERE d.id = ed3),
        'versão velha não gravou nada');
    PERFORM pg_temp.confere(to_regprocedure('public.sindico_portal_edital_salvar(text, uuid, uuid, jsonb)') IS NULL,
        'a assinatura antiga (sem p_versao) não existe');

    -- jsonb inválido.
    FOREACH f IN ARRAY ARRAY[
        '[]', '"texto"', '{"outro": {"type":"doc","content":[]}}', '{"convocante": "Sara"}',
        '{"convocante": {"type":"paragraph","content":[]}}',
        '{"convocante": {"type":"doc","content":[{"type":"variavel","attrs":{"chave":"empresa.nome"}}]}}',
        '{"convocante": {"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"https://x.invalid"}}]}]}]}}',
        '{"convocante": {"type":"doc","content":[{"type":"paragraph","attrs":{"x":{"y":1}},"content":[]}]}}',
        '{"convocante": {"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":1}]}]}}',
        '{"convocante": {"type":"doc","content":[{"type":"paragraph","extra":1}]}}',
        jsonb_build_object('convocante', jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object(
            'type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', repeat('a', 2001)))))))::text] LOOP
        v := pg_temp.au(s, format(salvar, NULL, c_s, ed3, f, 3));
        PERFORM pg_temp.confere(v LIKE '22023|edital_conteudo_invalido|%', 'jsonb inválido recusado: ' || left(f, 120) || ' (veio ' || v || ')');
    END LOOP;
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_salvar(NULL, %L, %L, NULL, 3)::text', c_s, ed3));
    PERFORM pg_temp.confere(v LIKE '22023|edital_conteudo_invalido|%', 'conteúdo NULL recusado (veio ' || v || ')');

    -- Portas recusadas: outro prédio, anon, só link, edital de outro prédio, ofício.
    v := pg_temp.au(n, format(salvar, NULL, c_n, ed3, jsonb_build_object('convocante', txt_sara), 3));
    PERFORM pg_temp.confere(v LIKE '42501|sindico_fora_do_mandato|%', 'salvar: síndico de outro prédio recusado (veio ' || v || ')');
    v := pg_temp.como(NULL, 'anon', format(salvar, NULL, c_s, ed3, jsonb_build_object('convocante', txt_sara), 3));
    PERFORM pg_temp.confere(v LIKE '42501|%', 'salvar: anon recusado (veio ' || v || ')');
    v := pg_temp.au(n, format(salvar, tok, NULL, ed3, jsonb_build_object('convocante', txt_sara), 3));
    PERFORM pg_temp.confere(v LIKE '42501|sindico_sem_sessao|%', 'salvar: só link (sessão de outra pessoa) recusado (veio ' || v || ')');
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', a2), 'edital da assembleia de outro prédio')::jsonb;
    ed5 := (j ->> 'id')::uuid;
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed5, jsonb_build_object('convocante', txt_sara), 1));
    PERFORM pg_temp.confere(v LIKE '42501|sindico_fora_do_mandato|%', 'salvar: edital de outro prédio recusado (veio ' || v || ')');
    v := pg_temp.au(s, format(salvar, NULL, c_s, of2, jsonb_build_object('convocante', txt_sara), 1));
    PERFORM pg_temp.confere(v LIKE '42501|sindico_fora_do_mandato|%', 'salvar: documento que não é edital recusado (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT d.versao = 3 FROM public.doc_gen_documentos d WHERE d.id = ed3)
                        AND (SELECT d.versao = 1 AND d.conteudo = '{}'::jsonb FROM public.doc_gen_documentos d WHERE d.id = ed5),
        'recusas não gravaram nada');

    -- Rascunho aprovado com texto mudado volta a RASCUNHO (fn_doc_gen_congelar) — como no app.
    UPDATE public.doc_gen_documentos SET approval_status = 'APROVADO' WHERE id = ed3;
    j := pg_temp.ok(s, format(salvar, NULL, c_s, ed3, jsonb_build_object('entrega', txt_sara), 3), 'síndico grava sobre o aprovado')::jsonb;
    PERFORM pg_temp.confere(j ->> 'approval_status' = 'RASCUNHO' AND (j ->> 'versao')::int = 4,
        'salvar sobre o aprovado: a aprovação era do texto anterior, volta a RASCUNHO (veio ' || j::text || ')');

    -- Modelo exige aprovação (desde a criação): recusa até a administradora aprovar.
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_emitir(NULL, %L, %L)::text', c_s, sa));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_exige_aprovacao|%', 'modelo exige aprovação: síndico não emite antes (veio ' || v || ')');
    -- E1b: desligar no modelo DEPOIS de criado não libera (a exigência é a do edital).
    UPDATE public.doc_gen_modelos SET exige_aprovacao = false WHERE id = mod_ed;
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_emitir(NULL, %L, %L)::text', c_s, sa));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_exige_aprovacao|%', 'desligar no modelo depois não libera o síndico (veio ' || v || ')');
    v := pg_temp.au(m, format(emitir, ed3));
    PERFORM pg_temp.confere(v LIKE '22023|%exige aprovação%', 'desligar no modelo depois não libera o gestor (veio ' || v || ')');
    UPDATE public.doc_gen_documentos SET approval_status = 'PENDENTE' WHERE id = ed3;
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_emitir(NULL, %L, %L)::text', c_s, sa));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_em_aprovacao|%', 'edital em aprovação: síndico aguarda (veio ' || v || ')');
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed3, jsonb_build_object('qualificacao', txt_sara), 4));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_em_aprovacao|%', 'salvar: edital em aprovação recusado (veio ' || v || ')');
    UPDATE public.doc_gen_documentos SET approval_status = 'APROVADO' WHERE id = ed3;

    -- Portas recusadas: outro prédio, anon, só link (sessão de outra pessoa).
    FOREACH f IN ARRAY ARRAY[
        format('SELECT public.sindico_portal_edital_contexto(NULL, %L, %L)::text', c_n, sa),
        format('SELECT public.sindico_portal_edital_criar(NULL, %L, %L)::text', c_n, sa),
        format('SELECT public.sindico_portal_edital_emitir(NULL, %L, %L)::text', c_n, sa),
        format('SELECT public.sindico_portal_edital_vincular(NULL, %L, %L, %L)::text', c_n, sa, doc_edital)] LOOP
        v := pg_temp.au(n, f);
        PERFORM pg_temp.confere(v LIKE '42501|sindico_fora_do_mandato|%', 'síndico de outro prédio recusado: ' || f || ' (veio ' || v || ')');
        v := pg_temp.como(NULL, 'anon', f);
        PERFORM pg_temp.confere(v LIKE '42501|%', 'anon recusado: ' || f || ' (veio ' || v || ')');
    END LOOP;
    FOREACH f IN ARRAY ARRAY[
        format('SELECT public.sindico_portal_edital_contexto(%L, NULL, %L)::text', tok, sa),
        format('SELECT public.sindico_portal_edital_criar(%L, NULL, %L)::text', tok, sa),
        format('SELECT public.sindico_portal_edital_emitir(%L, NULL, %L)::text', tok, sa)] LOOP
        v := pg_temp.au(n, f);
        PERFORM pg_temp.confere(v LIKE '42501|sindico_sem_sessao|%', 'só link (sessão de outra pessoa) recusado: ' || f || ' (veio ' || v || ')');
    END LOOP;
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_criar(NULL, %L, %L)::text', c_s, a2));
    PERFORM pg_temp.confere(v LIKE '42501|sindico_fora_do_mandato|%', 'síndico não cria edital de assembleia de outro prédio (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT status FROM public.doc_gen_documentos WHERE id = ed3) = 'RASCUNHO', 'varredura não emitiu nada');

    -- E4 r2: a porta do síndico também confere a versão vista (para a E5); velha recusa sem numerar.
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_emitir(%L, NULL, %L, %s)::text', tok, sa,
        (SELECT versao - 1 FROM public.doc_gen_documentos WHERE id = ed3)));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_versao_desatualizada|%'
                        AND (SELECT status FROM public.doc_gen_documentos WHERE id = ed3) = 'RASCUNHO',
        'síndico: emitir com versão velha recusado, nada numerado (veio ' || v || ')');
    -- Emite (link + a sessão dele também vale).
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_emitir(%L, NULL, %L)::text', tok, sa), 'síndico: emitir')::jsonb;
    PERFORM pg_temp.confere(j ->> 'numero' = 'ED-003/' || ano AND j -> 'edital' ->> 'status' = 'EMITIDO'
                        AND j -> 'edital' ->> 'numero' = 'ED-003/' || ano,
        'síndico emite pelo mesmo núcleo: ED-003 (veio ' || j::text || ')');
    PERFORM pg_temp.confere(pg_temp.evento(sa, 'EDITAL_EMITIDO', 'SINDICO', c_s)
                        AND (SELECT emitido_por FROM public.doc_gen_documentos WHERE id = ed3) = email_s,
        'emissão do síndico: evento EDITAL_EMITIDO SINDICO + emitido_por = e-mail do síndico');
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_emitir(NULL, %L, %L)::text', c_s, sa), 'síndico: emitir de novo')::jsonb;
    PERFORM pg_temp.confere(j ->> 'numero' = 'ED-003/' || ano, 'emitir do síndico é idempotente');
    -- E5 r1 ("Só o dela, e marcado"): o contexto diz quem emitiu, pelo evento EDITAL_EMITIDO.
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_contexto(NULL, %L, %L)::text', c_s, sa), 'r1: contexto do edital do síndico')::jsonb;
    PERFORM pg_temp.confere(j -> 'emissao' = '{"papel":"SINDICO","por_voce":true}'::jsonb,
        'r1: edital emitido pela síndica → emissao {SINDICO, por_voce} (veio ' || coalesce(j ->> 'emissao', 'null') || ')');
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_contexto(NULL, %L, %L)::text', c_s, a), 'r1: contexto do edital do gestor')::jsonb;
    PERFORM pg_temp.confere(j -> 'emissao' = '{"papel":"GESTOR","por_voce":false}'::jsonb AND j -> 'edital' ->> 'id' = ed2::text,
        'r1: edital emitido pela administradora → emissao {GESTOR, não é seu} (veio ' || coalesce(j ->> 'emissao', 'null') || ')');
    -- E5 r2: a marca da validação pública é CALCULADA do evento (papel SINDICO), nunca dos metadados
    -- do GED. O edital da síndica mostra a marca mesmo com o metadado apagado; o da administradora,
    -- não; e um ofício com o metadado forjado por um membro, também não.
    INSERT INTO public.opura_documents (organization_id, nome, categoria, metadados)
    VALUES (org_x, 'Edital ED-003', 'juridico', '{"publicado_por":"Portal do Síndico — Sara Síndica E1"}'::jsonb) RETURNING id INTO x;
    v := pg_temp.como(NULL, 'service_role', format('UPDATE public.doc_gen_documentos SET ged_document_id = %L WHERE id = %L AND ged_document_id IS NULL RETURNING id::text', x, ed3));
    PERFORM pg_temp.confere(v LIKE 'ok:%', 'r1: service_role registra o GED do edital emitido (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.opura_documents SET metadados = metadados - ''publicado_por'' WHERE id = %L RETURNING id::text', x));
    PERFORM pg_temp.confere(v LIKE 'ok:%', 'r2: membro apaga a marca do GED (veio ' || v || ')');
    f := pg_temp.como(NULL, 'anon', format('SELECT (public.doc_gen_validar(%L)) ->> ''emitido_pelo_portal''', ed3));
    PERFORM pg_temp.confere(f = 'ok:Portal do Síndico — Sara Síndica E1',
        'r2: edital da síndica mostra "Emitido pelo Portal do Síndico — <nome>" mesmo com o metadado apagado (veio ' || f || ')');
    f := pg_temp.como(NULL, 'anon', format('SELECT coalesce((public.doc_gen_validar(%L)) ->> ''emitido_pelo_portal'', ''-'')', ed2));
    PERFORM pg_temp.confere(f = 'ok:-', 'r2: edital da administradora sem a marca (veio ' || f || ')');
    INSERT INTO public.opura_documents (organization_id, nome, categoria, metadados)
    VALUES (org_x, 'Ofício forjado', 'juridico', '{}'::jsonb) RETURNING id INTO y;
    v := pg_temp.como(NULL, 'service_role', format('UPDATE public.doc_gen_documentos SET ged_document_id = %L WHERE id = %L AND ged_document_id IS NULL RETURNING id::text', y, of1));
    v := pg_temp.au(m, format('UPDATE public.opura_documents SET metadados = coalesce(metadados, ''{}''::jsonb) || ''{"publicado_por":"Portal do Síndico — Fulano"}''::jsonb WHERE id = %L RETURNING id::text', y));
    PERFORM pg_temp.confere(v LIKE 'ok:%', 'r2: membro forja a marca no GED do ofício (veio ' || v || ')');
    f := pg_temp.como(NULL, 'anon', format('SELECT coalesce((public.doc_gen_validar(%L))::text, '''')', of1));
    PERFORM pg_temp.confere(f NOT LIKE '%Portal do Síndico%' AND f NOT LIKE '%publicado_por%',
        'r2: ofício com metadado forjado NÃO mostra a marca (veio ' || f || ')');
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed3, jsonb_build_object('convocante', txt_contato), 4));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_editavel|%já foi emitido (ED-003/%', 'síndico: salvar edital emitido recusado (veio ' || v || ')');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text',
                              c_s, sa, '[{"titulo":"Outra","tipo":"APROVACAO"}]'));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%já foi emitido%', 'síndico: edital emitido trava a pauta (veio ' || v || ')');
    -- E1b r4: a MESMA pauta gravada, com o edital emitido, também é recusa (o estado vem antes de "pauta igual").
    v := pg_temp.au(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text',
                              c_s, sa, (SELECT jsonb_agg(jsonb_build_object('titulo', i.titulo, 'descricao', i.descricao, 'tipo', i.tipo, 'opcoes', i.opcoes, 'quorum', i.quorum, 'assunto', i.assunto) ORDER BY i.ordem) FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = sa)));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada|%já foi emitido%', 'r4: pauta igual com edital emitido → assembleia_travada, não "salvo" (veio ' || v || ')');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_assembleia_convocar(NULL, %L, %L, %L)::text', c_s, sa, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_nao_publicado|%', 'síndico: convocar sem o PDF publicado → edital_nao_publicado (veio ' || v || ')');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_vincular(NULL, %L, %L, %L)::text', c_s, sa, pdf2));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_documento_invalido|%', 'síndico: vincular o PDF de OUTRO edital recusado (veio ' || v || ')');
    INSERT INTO public.condominio_documentos (empreendimento_id, organization_id, titulo, categoria, url, doc_gen_documento_id)
    VALUES (e, org_x, 'Edital do síndico', 'EDITAL', 'https://exemplo.invalid/ed3.pdf', ed3) RETURNING id INTO doc_edital;
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_vincular(NULL, %L, %L, %L)::text', c_s, sa, doc_edital), 'síndico vincula')::jsonb;
    PERFORM pg_temp.confere(pg_temp.evento(sa, 'EDITAL_VINCULADO', 'SINDICO', c_s), 'síndico vincula: EDITAL_VINCULADO SINDICO');
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_assembleia_convocar(NULL, %L, %L, %L)::text', c_s, sa, 'Aviso'),
        'síndico convoca com o edital emitido')::jsonb;
    PERFORM pg_temp.confere(pg_temp.evento(sa, 'CONVOCADA', 'SINDICO', c_s), 'síndico convoca: CONVOCADA SINDICO');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text',
                              c_s, sa, (SELECT jsonb_agg(jsonb_build_object('titulo', i.titulo, 'descricao', i.descricao, 'tipo', i.tipo, 'opcoes', i.opcoes, 'quorum', i.quorum, 'assunto', i.assunto) ORDER BY i.ordem) FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = sa)));
    PERFORM pg_temp.confere(v LIKE '23514|assembleia_travada||Depois de convocada%', 'r4: pauta igual com a assembleia convocada → assembleia_travada (veio ' || v || ')');

    -- Sem edital: o síndico também recebe sem_edital.
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGE', 'Sem edital', p1, p2) RETURNING id INTO sb;
    INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (sb, 1, 'X', 'APROVACAO');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_assembleia_convocar(NULL, %L, %L, %L)::text', c_s, sb, 'Aviso'));
    PERFORM pg_temp.confere(v LIKE 'P0001|sem_edital|%', 'síndico: convocar sem edital → sem_edital (veio ' || v || ')');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_emitir(NULL, %L, %L)::text', c_s, sb));
    PERFORM pg_temp.confere(v LIKE 'P0001|sem_edital|%', 'síndico: emitir sem criar → sem_edital (veio ' || v || ')');
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_contexto(NULL, %L, %L)::text', c_s, sb), 'r1: contexto sem edital')::jsonb;
    PERFORM pg_temp.confere(j -> 'emissao' = 'null'::jsonb OR NOT j ? 'emissao' OR j ->> 'emissao' IS NULL,
        'r1: sem edital → emissao nula (veio ' || coalesce(j ->> 'emissao', 'null') || ')');

    -- ═══ E1b r2: o rascunho do edital acompanha a assembleia (achado 1) ═════
    UPDATE public.doc_gen_modelos SET exige_aprovacao = false, exige_assinatura = false WHERE id = mod_ed;
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, local, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGO', 'Acompanha', 'Hall', p1, p2) RETURNING id INTO a3;
    INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (a3, 1, 'Contas', 'APROVACAO');
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_criar(NULL, %L, %L)::text', c_s, a3), 'r2: edital da a3')::jsonb;
    ed6 := (j ->> 'id')::uuid;
    UPDATE public.doc_gen_documentos SET approval_status = 'APROVADO' WHERE id = ed6;   -- como a alçada grava
    PERFORM pg_temp.ok(s, format(rascunho_s, c_s, a3, e, 'Título novo', 'Outro local', p1 + interval '1 day', p2 + interval '1 day'),
        'r2: síndico muda título, local e datas com o edital aprovado');
    PERFORM pg_temp.confere((SELECT d.approval_status = 'RASCUNHO' AND d.assunto = 'Convocação — Título novo' AND d.versao = 2
                               FROM public.doc_gen_documentos d WHERE d.id = ed6)
                        AND EXISTS (SELECT 1 FROM public.doc_gen_documento_versoes vv WHERE vv.documento_id = ed6 AND vv.versao = 2),
        'r2: dados da assembleia mudaram → edital aprovado volta a RASCUNHO, versão 2, assunto acompanha o título');
    PERFORM pg_temp.nova_transacao(ed6);
    UPDATE public.doc_gen_documentos SET approval_status = 'APROVADO' WHERE id = ed6;
    PERFORM pg_temp.ok(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text',
                                 c_s, a3, '[{"titulo":"Outra pauta","tipo":"APROVACAO"}]'), 'r2: síndico muda a pauta com o edital aprovado');
    PERFORM pg_temp.confere((SELECT d.approval_status = 'RASCUNHO' AND d.versao = 3 FROM public.doc_gen_documentos d WHERE d.id = ed6),
        'r2/r3: pauta mudou (apaga 1, insere 1) → edital aprovado volta a RASCUNHO e a versão sobe UMA vez (3)');
    -- r3: na mesma transação, outra mudança real não sobe de novo (uma vez por transação).
    PERFORM pg_temp.ok(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text',
                                 c_s, a3, '[{"titulo":"Outra pauta 2","tipo":"APROVACAO"}]'), 'r3: segunda mudança na mesma transação');
    PERFORM pg_temp.confere((SELECT d.versao = 3 FROM public.doc_gen_documentos d WHERE d.id = ed6),
        'r3: o edital anda uma vez por transação');
    -- E1b r4 (sonda5): na MESMA transação, a pauta muda, o edital é aprovado, a pauta muda de novo →
    -- a aprovação é de antes da segunda mudança: volta a RASCUNHO (e a versão sobe).
    UPDATE public.doc_gen_documentos SET approval_status = 'APROVADO' WHERE id = ed6;
    PERFORM pg_temp.ok(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text',
                                 c_s, a3, '[{"titulo":"Outra pauta 3","tipo":"APROVACAO"}]'), 'r4: pauta muda de novo depois da aprovação, mesma transação');
    PERFORM pg_temp.confere((SELECT d.approval_status = 'RASCUNHO' AND d.versao = 4 FROM public.doc_gen_documentos d WHERE d.id = ed6),
        'r4: aprovado no meio da transação volta a RASCUNHO na mudança seguinte (versão 4)');
    PERFORM pg_temp.nova_transacao(ed6);
    UPDATE public.doc_gen_documentos SET approval_status = 'APROVADO' WHERE id = ed6;
    PERFORM pg_temp.ok(m, format('UPDATE public.condominio_assembleias SET titulo = %L WHERE id = %L RETURNING id::text', 'Do gestor', a3),
        'r2: gestor muda o título com o edital aprovado');
    PERFORM pg_temp.confere((SELECT d.approval_status = 'RASCUNHO' AND d.assunto = 'Convocação — Do gestor' FROM public.doc_gen_documentos d WHERE d.id = ed6),
        'r2: vale para o gestor também (rascunho + assunto)');
    PERFORM pg_temp.nova_transacao(ed6);

    -- ═══ r3: pauta de 10 itens: alterada sobe 1 versão; igual 2× não muda nada ═══
    pauta10 := (SELECT jsonb_agg(jsonb_build_object('titulo', 'Item ' || g, 'tipo', 'APROVACAO') ORDER BY g) FROM generate_series(1, 10) g);
    SELECT d.versao, (SELECT count(*) FROM public.doc_gen_documento_versoes vv WHERE vv.documento_id = ed6) INTO ver, nh
      FROM public.doc_gen_documentos d WHERE d.id = ed6;
    PERFORM pg_temp.ok(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text', c_s, a3, pauta10),
        'r3: síndico grava pauta de 10 itens');
    PERFORM pg_temp.confere((SELECT d.versao = ver + 1 FROM public.doc_gen_documentos d WHERE d.id = ed6)
                        AND (SELECT count(*) FROM public.doc_gen_documento_versoes vv WHERE vv.documento_id = ed6) = nh + 1
                        AND (SELECT count(*) FROM public.condominio_assembleia_itens i WHERE i.assembleia_id = a3) = 10,
        'r3: pauta de 10 itens alterada sobe 1 versão e 1 linha de histórico');
    FOR nh IN 1..2 LOOP
        PERFORM pg_temp.nova_transacao(ed6);
        UPDATE public.doc_gen_documentos SET approval_status = 'APROVADO' WHERE id = ed6;
        SELECT versao INTO ver FROM public.doc_gen_documentos WHERE id = ed6;
        PERFORM pg_temp.ok(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text', c_s, a3, pauta10),
            'r3: síndico grava a MESMA pauta (' || nh || 'ª vez)');
        PERFORM pg_temp.confere((SELECT d.versao = ver AND d.approval_status = 'APROVADO' FROM public.doc_gen_documentos d WHERE d.id = ed6),
            'r3: pauta igual salva de novo (' || nh || 'ª) não muda versão nem aprovação');
    END LOOP;
    UPDATE public.doc_gen_documentos SET approval_status = 'PENDENTE' WHERE id = ed6;
    v := pg_temp.au(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text', c_s, a3, pauta10));
    PERFORM pg_temp.confere(v LIKE 'ok:%', 'r3: pauta igual com o edital em aprovação não é mudança: passa (veio ' || left(v, 120) || ')');
    PERFORM pg_temp.nova_transacao(ed6);
    v := pg_temp.au(s, format(rascunho_s, c_s, a3, e, 'Em aprovação', 'Hall', p1, p2));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_em_aprovacao|%', 'r2: síndico não muda dados com o edital em aprovação (veio ' || v || ')');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_assembleia_salvar_itens(NULL, %L, %L, %L::jsonb)::text',
                              c_s, a3, '[{"titulo":"X","tipo":"APROVACAO"}]'));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_em_aprovacao|%', 'r2: síndico não muda a pauta com o edital em aprovação (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.condominio_assembleias SET local = %L WHERE id = %L RETURNING id::text', 'Outro', a3));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_em_aprovacao|%', 'r2: gestor não muda dados com o edital em aprovação (veio ' || v || ')');
    v := pg_temp.au(m, format('INSERT INTO public.condominio_assembleia_itens (assembleia_id, ordem, titulo, tipo) VALUES (%L, 9, ''Y'', ''APROVACAO'') RETURNING id::text', a3));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_em_aprovacao|%', 'r2: gestor não muda a pauta com o edital em aprovação (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT a.titulo = 'Do gestor' AND a.local = 'Outro local' FROM public.condominio_assembleias a WHERE a.id = a3)
                        AND (SELECT d.approval_status = 'PENDENTE' FROM public.doc_gen_documentos d WHERE d.id = ed6),
        'r2: recusas em aprovação não gravaram nada');

    -- Salvar com o edital REJEITADO: grava e continua REJEITADO (o reenvio é da alçada).
    UPDATE public.doc_gen_documentos SET approval_status = 'REJEITADO' WHERE id = ed6;
    SELECT versao INTO ver FROM public.doc_gen_documentos WHERE id = ed6;
    j := pg_temp.ok(s, format(salvar, NULL, c_s, ed6, jsonb_build_object('convocante', txt_sara), ver), 'r2: salvar com REJEITADO')::jsonb;
    PERFORM pg_temp.confere(j ->> 'approval_status' = 'REJEITADO' AND (j ->> 'versao')::int = ver + 1,
        'r2: salvar com o edital REJEITADO grava e mantém REJEITADO (veio ' || j::text || ')');
    UPDATE public.doc_gen_documentos SET approval_status = 'RASCUNHO' WHERE id = ed6;

    -- Gramática estrita e limite depois do merge.
    SELECT versao INTO ver FROM public.doc_gen_documentos WHERE id = ed6;
    FOREACH f IN ARRAY ARRAY[
        '{"convocante":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":""}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"text","text":"solto no doc"}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"paragraph","content":[{"type":"text","text":"p em p"}]}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"paragraph","attrs":{"href":"javascript:alert(1)"},"content":[{"type":"text","text":"x"}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"paragraph","attrs":{"textAlign":"left;background:url(https://x.invalid)"},"content":[{"type":"text","text":"x"}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"heading","attrs":{"level":999999},"content":[{"type":"text","text":"h"}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"orderedList","attrs":{"start":0},"content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"bulletList","content":[]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"hardBreak","marks":[{"type":"link"}]}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"orderedList","attrs":{"start":1,"type":"disc"},"content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}}',
        '{"convocante":{"type":"doc","content":[{"type":"bulletList","attrs":{"type":null},"content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}}',
        '{"convocante":{"type":"doc","attrs":{"x":1}}}',
        '{"convocante":{"type":"doc","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"fundo"}]}]}]}]}]}]}]}]}}'
    ] LOOP
        v := pg_temp.au(s, format(salvar, NULL, c_s, ed6, f, ver));
        PERFORM pg_temp.confere(v LIKE '22023|edital_conteudo_invalido|%', 'r2: gramática estrita recusa: ' || left(f, 140) || ' (veio ' || v || ')');
    END LOOP;
    j := pg_temp.ok(s, format(salvar, NULL, c_s, ed6, '{"convocante":{"type":"doc","content":['
        || '{"type":"heading","attrs":{"level":2,"textAlign":"center"},"content":[{"type":"text","text":"Convocante"}]},'
        || '{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Sara","marks":[{"type":"italic"},{"type":"underline"}]}]},'
        || '{"type":"orderedList","attrs":{"start":3},"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"um"}]},'
        || '{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"dois"}]}]}]}]}]},'
        || '{"type":"paragraph"}]}}', ver), 'r2: gramática estrita aceita título, alinhamento, lista numerada com lista dentro e parágrafo vazio')::jsonb;
    PERFORM pg_temp.confere((j ->> 'versao')::int = ver + 1, 'r2: forma válida gravada (veio ' || j::text || ')');
    -- r3: o JSON que o TipTap v3 grava de verdade (orderedList {start:1,type:null}; negrito cobrindo a quebra de linha).
    j := pg_temp.ok(s, format(salvar, NULL, c_s, ed6, jsonb_build_object('convocante', tiptap_real), ver + 1),
        'r3: getJSON real do TipTap v3 (orderedList type null, hardBreak com negrito) aceito')::jsonb;
    PERFORM pg_temp.confere(j -> 'conteudo' -> 'convocante' = tiptap_real, 'r3: getJSON real gravado como veio');
    SELECT versao INTO ver FROM public.doc_gen_documentos WHERE id = ed6;
    j := pg_temp.ok(s, format(salvar, NULL, c_s, ed6, '{"contato":{"type":"doc","content":[{"type":"orderedList","attrs":{"start":2,"type":"a"},'
        || '"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"x"},{"type":"hardBreak","marks":[{"type":"italic"},{"type":"strike"}]},{"type":"text","text":"y"}]}]}]}]}}', ver),
        'r3: lista numerada tipo "a" (HTML colado) e quebra com itálico/tachado aceitas')::jsonb;
    UPDATE public.doc_gen_documentos SET conteudo = conteudo || jsonb_build_object('anotacao_do_gestor', repeat('x', 66000)) WHERE id = ed6;
    SELECT versao INTO ver FROM public.doc_gen_documentos WHERE id = ed6;
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed6, jsonb_build_object('contato', txt_contato), ver));
    PERFORM pg_temp.confere(v LIKE '22023|edital_conteudo_invalido|%64 KB%', 'r2: conteúdo acima de 64 KB depois do merge recusado (veio ' || v || ')');
    UPDATE public.doc_gen_documentos SET conteudo = conteudo - 'anotacao_do_gestor' WHERE id = ed6;

    -- Membro da administradora (não síndico) pela porta do síndico, com o client_id da síndica.
    v := pg_temp.au(m, format(salvar, NULL, c_s, ed6, jsonb_build_object('contato', txt_contato), ver));
    PERFORM pg_temp.confere(v LIKE '42501|sindico_%', 'r2: membro da administradora pela porta do síndico recusado (veio ' || v || ')');

    -- ═══ E1b r2: modelo do tipo do documento; tipo e assembleia não mudam pela API (achado 4) ═══
    v := pg_temp.au(m, format('INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assunto) '
                           || 'VALUES (%L, %L, 1, ''EDITAL_ASSEMBLEIA'', ''x'') RETURNING id::text', org_x, mod_of));
    PERFORM pg_temp.confere(v LIKE '42501|%mesmo tipo do documento%', 'r2: INSERT de edital com modelo de ofício recusado (veio ' || v || ')');
    BEGIN
        INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assunto)
        VALUES (org_x, mod_ed, 1, 'OFICIO', 'x');
        RAISE EXCEPTION 'FALHOU: ofício com modelo de edital aceito (servidor)';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    INSERT INTO public.doc_gen_documentos (organization_id, modelo_id, modelo_versao, tipo_documental, assunto)
    VALUES (org_x, mod_of, 1, 'OFICIO', 'Ofício r2') RETURNING id INTO of3;
    v := pg_temp.au(m, format('UPDATE public.doc_gen_documentos SET modelo_id = %L WHERE id = %L RETURNING id::text', mod_ed, of3));
    PERFORM pg_temp.confere(v LIKE '42501|%mesmo tipo do documento%', 'r2: trocar o modelo do ofício por um de edital recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.doc_gen_documentos SET modelo_id = %L WHERE id = %L RETURNING id::text', mod_of, ed6));
    PERFORM pg_temp.confere(v LIKE '42501|%mesmo tipo do documento%', 'r2: trocar o modelo do edital por um de ofício recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.doc_gen_documentos SET tipo_documental = ''EDITAL_ASSEMBLEIA'' WHERE id = %L RETURNING id::text', of3));
    PERFORM pg_temp.confere(v LIKE '42501|%não mudam depois de criado%', 'r2: trocar o tipo pela API recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.doc_gen_documentos SET assembleia_id = NULL, tipo_documental = ''OFICIO'' WHERE id = %L RETURNING id::text', ed6));
    PERFORM pg_temp.confere(v LIKE '42501|%não mudam depois de criado%', 'r2: tirar o edital da assembleia pela API recusado (veio ' || v || ')');
    v := pg_temp.au(m, format('UPDATE public.doc_gen_documentos SET assembleia_id = %L WHERE id = %L RETURNING id::text', a3, of3));
    -- trg_doc_gen_edital_assembleia vem antes de trg_doc_gen_trava_entrada (ordem por nome): a frase é a dele.
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_invalido|%', 'r2: ligar ofício à assembleia pela API recusado (veio ' || v || ')');

    -- ═══ E1b r2: assinatura da versão anterior não vale depois do salvar ═══
    UPDATE public.doc_gen_modelos SET exige_assinatura = true WHERE id = mod_ed;
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGO', 'Assinatura', p1, p2) RETURNING id INTO a4;
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_criar(NULL, %L, %L)::text', c_s, a4), 'r2: edital da a4')::jsonb;
    ed7 := (j ->> 'id')::uuid;
    UPDATE public.doc_gen_modelos SET exige_assinatura = false WHERE id = mod_ed;
    SELECT om.id INTO mbr FROM public.organization_members om WHERE om.organization_id = org_x AND om.user_id = m;
    UPDATE public.doc_gen_documentos SET signatarios = jsonb_build_array(jsonb_build_object('memberId', mbr, 'nome', 'Gestor E1'))
     WHERE id = ed7;
    PERFORM pg_temp.ok(m, format('SELECT public.doc_gen_assinar(%L)::text', ed7), 'r2: gestor assina a versão atual');
    SELECT versao INTO ver FROM public.doc_gen_documentos WHERE id = ed7;
    PERFORM pg_temp.ok(s, format(salvar, NULL, c_s, ed7, jsonb_build_object('convocante', txt_sara), ver), 'r2: síndico grava depois da assinatura');
    v := pg_temp.au(m, format(emitir, ed7));
    PERFORM pg_temp.confere(v LIKE '22023|%Falta a assinatura de: Gestor E1%',
        'r2: assinatura da versão anterior não vale depois do salvar (veio ' || v || ')');

    -- ═══ E1b r2: assembleia cancelada com edital em rascunho → estado ═══
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGO', 'Cancelada', p1, p2) RETURNING id INTO a5;
    j := pg_temp.ok(s, format('SELECT public.sindico_portal_edital_criar(NULL, %L, %L)::text', c_s, a5), 'r2: edital da a5')::jsonb;
    ed8 := (j ->> 'id')::uuid;
    PERFORM set_config('app.assembleia_transicao', 'on', true);
    UPDATE public.condominio_assembleias SET status = 'CANCELADA' WHERE id = a5;   -- só o estado, para a prova
    PERFORM set_config('app.assembleia_transicao', '', true);
    v := pg_temp.au(s, format(salvar, NULL, c_s, ed8, jsonb_build_object('convocante', txt_sara), 1));
    PERFORM pg_temp.confere(v LIKE 'P0001|estado|%', 'r2: salvar edital de assembleia cancelada → estado (veio ' || v || ')');

    -- ═══ E1b r2: assembleia com edital não muda de prédio; núcleo confere org/condomínio (achado 2) ═══
    INSERT INTO public.organizations (name) VALUES ('Org Y edital E1 (ROLLBACK)') RETURNING id INTO org_y;
    INSERT INTO public.empreendimentos (organization_id, name, code, status, condominio_razao_social,
                                        sindico_client_id, sindico_mandato_inicio, sindico_mandato_fim)
    VALUES (org_y, 'Prédio Y E1', 'PY1', 'EM_OPERACAO', 'Condomínio Y E1', c_s, hoje - 30, hoje + 365) RETURNING id INTO e3;
    v := pg_temp.au(s, format(rascunho_s, c_s, a3, e3, 'Do gestor', 'Outro local', p1 + interval '1 day', p2 + interval '1 day'));
    PERFORM pg_temp.confere(v LIKE '23514|edital_impede_mudar_predio|%cancele o edital antes%',
        'r2: síndico de dois prédios não move assembleia com edital (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT a.empreendimento_id = e FROM public.condominio_assembleias a WHERE a.id = a3), 'r2: a assembleia ficou no prédio');
    -- Mesmo que a assembleia (ou a administradora do prédio) mude por fora, o número não sai na org errada.
    ALTER TABLE public.condominio_assembleias DISABLE TRIGGER trg_condominio_assembleia_trava;
    UPDATE public.condominio_assembleias SET empreendimento_id = e3 WHERE id = a3;
    ALTER TABLE public.condominio_assembleias ENABLE TRIGGER trg_condominio_assembleia_trava;
    v := pg_temp.au(m, format(emitir, ed6));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_invalido|%', 'r2: gestor: núcleo recusa edital de org/condomínio diferente da assembleia (veio ' || v || ')');
    v := pg_temp.au(s, format('SELECT public.sindico_portal_edital_emitir(NULL, %L, %L)::text', c_s, a3));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_invalido|%', 'r2: síndico: núcleo recusa edital de org/condomínio diferente da assembleia (veio ' || v || ')');
    PERFORM pg_temp.confere((SELECT d.status = 'RASCUNHO' AND d.numero IS NULL FROM public.doc_gen_documentos d WHERE d.id = ed6),
        'r2: nada emitido na org errada');

    -- ═══ r3: excluir assembleia rascunho com o edital em aprovação ═══
    INSERT INTO public.condominio_assembleias (empreendimento_id, tipo, titulo, primeira_convocacao_em, segunda_convocacao_em)
    VALUES (e, 'AGO', 'Excluir pendente', p1, p2) RETURNING id INTO a6;
    j := pg_temp.ok(m, format('SELECT public.condominio_assembleia_edital_criar(%L)::text', a6), 'r3: edital da a6')::jsonb;
    UPDATE public.doc_gen_documentos SET approval_status = 'PENDENTE' WHERE id = (j ->> 'id')::uuid;
    v := pg_temp.au(m, format('DELETE FROM public.condominio_assembleias WHERE id = %L RETURNING id::text', a6));
    PERFORM pg_temp.confere(v LIKE 'P0001|edital_em_aprovacao|%', 'r3: excluir assembleia rascunho com o edital em aprovação recusado (veio ' || v || ')');
    PERFORM pg_temp.confere(EXISTS (SELECT 1 FROM public.condominio_assembleias WHERE id = a6)
                        AND EXISTS (SELECT 1 FROM public.doc_gen_documentos WHERE id = (j ->> 'id')::uuid),
        'r3: assembleia e edital ficaram');
    UPDATE public.doc_gen_documentos SET approval_status = 'RASCUNHO' WHERE id = (j ->> 'id')::uuid;
    PERFORM pg_temp.ok(m, format('DELETE FROM public.condominio_assembleias WHERE id = %L RETURNING id::text', a6),
        'r3: fora de aprovação, exclui (o rascunho do edital sai junto)');

    -- ═══ privilégios ════════════════════════════════════════════════════════
    PERFORM pg_temp.confere(
        (SELECT bool_and(NOT has_function_privilege('anon', x.oid, 'EXECUTE')
                     AND NOT has_function_privilege('authenticated', x.oid, 'EXECUTE')
                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(pr.proacl, acldefault('f', pr.proowner))) y
                                      WHERE y.grantee = 0 AND y.privilege_type = 'EXECUTE')
                     AND pr.prosecdef AND 'search_path=public, pg_temp' = ANY (pr.proconfig))
               AND count(*) = 10
           FROM (VALUES ('public._assembleia_edital(uuid)'::regprocedure),
                        ('public._assembleia_edital_acompanha(uuid, text)'::regprocedure),
                        ('public._assembleia_edital_emitido(uuid)'::regprocedure),
                        ('public._edital_json(public.doc_gen_documentos)'::regprocedure),
                        ('public._doc_gen_edital_assembleia()'::regprocedure),
                        ('public._assembleia_trava()'::regprocedure),
                        ('public._assembleia_convocar(uuid, text, uuid, text)'::regprocedure),
                        ('public._doc_gen_emitir_nucleo(uuid, jsonb, text, uuid, text, uuid, integer)'::regprocedure),
                        ('public._assembleia_edital_criar(uuid, uuid, text, text)'::regprocedure),
                        ('public._assembleia_vincular_edital(uuid, uuid, uuid, text)'::regprocedure)) x(oid)
           JOIN pg_proc pr ON pr.oid = x.oid),
        'núcleo e auxiliares do edital: fora de PUBLIC/anon/authenticated, SECURITY DEFINER, search_path fixo');
    PERFORM pg_temp.confere(
        (SELECT bool_and(has_function_privilege('authenticated', x.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', x.oid, 'EXECUTE')
                     AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(pr.proacl, acldefault('f', pr.proowner))) y
                                      WHERE y.grantee = 0 AND y.privilege_type = 'EXECUTE')
                     AND pr.prosecdef AND 'search_path=public, pg_temp' = ANY (pr.proconfig))
               AND count(*) = 7
           FROM (VALUES ('public.condominio_assembleia_edital_criar(uuid)'::regprocedure),
                        ('public.sindico_portal_edital_salvar(text, uuid, uuid, jsonb, integer)'::regprocedure),
                        ('public.condominio_assembleia_vincular_edital(uuid, uuid)'::regprocedure),
                        ('public.sindico_portal_edital_contexto(text, uuid, uuid)'::regprocedure),
                        ('public.sindico_portal_edital_criar(text, uuid, uuid)'::regprocedure),
                        ('public.sindico_portal_edital_emitir(text, uuid, uuid, integer)'::regprocedure),
                        ('public.sindico_portal_edital_vincular(text, uuid, uuid, uuid)'::regprocedure)) x(oid)
           JOIN pg_proc pr ON pr.oid = x.oid),
        'as 7 portas do edital: só authenticated, SECURITY DEFINER, search_path fixo');
    PERFORM pg_temp.confere(
        (SELECT NOT has_function_privilege('anon', pr.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', pr.oid, 'EXECUTE')
                AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(pr.proacl, acldefault('f', pr.proowner))) y
                                 WHERE y.grantee = 0 AND y.privilege_type = 'EXECUTE')
                AND NOT pr.prosecdef AND 'search_path=public, pg_temp' = ANY (pr.proconfig)
           FROM pg_proc pr WHERE pr.oid = 'public._edital_campo_texto(jsonb, text, integer)'::regprocedure)
        AND to_regprocedure('public._edital_campo_texto(jsonb, integer)') IS NULL
        AND to_regprocedure('public._doc_gen_emitir_nucleo(uuid, jsonb, text, uuid, text)') IS NULL
        AND to_regprocedure('public._doc_gen_emitir_nucleo(uuid, jsonb, text, uuid, text, uuid)') IS NULL
        -- E4 r2: as assinaturas antigas saíram (nada de sobrecarga ambígua).
        AND to_regprocedure('public.doc_gen_emitir(uuid, jsonb)') IS NULL
        AND to_regprocedure('public.sindico_portal_edital_emitir(text, uuid, uuid)') IS NULL,
        '_edital_campo_texto: pura (INVOKER), search_path fixo, fora da API');
    PERFORM pg_temp.confere(has_function_privilege('authenticated', 'public.doc_gen_emitir(uuid, jsonb, integer)', 'EXECUTE')
                        AND has_function_privilege('service_role', 'public.doc_gen_emitir(uuid, jsonb, integer)', 'EXECUTE')
                        AND NOT has_function_privilege('anon', 'public.doc_gen_emitir(uuid, jsonb, integer)', 'EXECUTE')
                        AND has_function_privilege('anon', 'public.doc_gen_validar(uuid)', 'EXECUTE')
                        AND NOT has_function_privilege('authenticated', 'public.fn_sindico_motivo_documento_preso(uuid)', 'EXECUTE'),
        'doc_gen_emitir/doc_gen_validar/fn_sindico_motivo_documento_preso: privilégios de antes');
    v := pg_temp.au(m, format('SELECT public._doc_gen_emitir_nucleo(%L, ''{}''::jsonb, ''x'', NULL, ''GESTOR'', NULL, NULL)', of1));
    PERFORM pg_temp.confere(v LIKE '42501|%', 'authenticated não executa o núcleo da emissão (veio ' || v || ')');
END $$;

ROLLBACK;

SELECT 'TUDO OK' AS resultado;
