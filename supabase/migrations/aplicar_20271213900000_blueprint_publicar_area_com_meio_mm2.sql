-- Publicar planta com ambiente de área "meio milímetro quadrado" (13/12/2026).
--
-- "blueprint/publishSnapshot: invalid input syntax for type bigint" ao publicar a planta do Garden: o kernel
-- calcula a área do ambiente pela fórmula do polígono (|soma| / 2), que com vértices inteiros pode dar .5
-- (8 dos 272 ambientes do Garden: 4034862.5 mm², …). Esta função convertia direto para BIGINT desde a
-- primeira versão (20270905000000) — só não estourou antes porque os desenhos publicados tinham ambientes
-- retangulares, de área inteira.
--
-- A correção é só a coluna-índice `blueprint_objects.area_mm2`: arredonda (diferença máxima de 0,5 mm²).
-- A área exata continua em `props` e no payload do snapshot; o HASH não muda (arredondar no kernel mudaria o
-- hash de toda planta publicada).
--
-- Corpo copiado da definição NO AR (pg_get_functiondef em 13/12/2026), não do último arquivo do repositório,
-- para não desfazer nada aplicado direto no banco. Única linha alterada: a do SPACE. SECURITY INVOKER (como
-- estava); CREATE OR REPLACE mantém os GRANTs.
--
-- Aplicar: npx supabase db query --linked -f supabase/migrations/aplicar_20271213900000_blueprint_publicar_area_com_meio_mm2.sql

CREATE OR REPLACE FUNCTION public.fn_blueprint_publish_snapshot(p_branch_id uuid, p_base_revision integer, p_hash text, p_kernel_version text, p_payload jsonb, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_study_id     UUID;
    v_org_id       UUID;
    v_current_rev  INTEGER;
    v_next_rev     INTEGER;
    v_snapshot_id  UUID;
    v_existing     UUID;
    v_item         JSONB;
    v_idx          INTEGER;
BEGIN
    -- FOR UPDATE serializa publicações concorrentes no mesmo ramo.
    SELECT b.study_id, b.organization_id, b.base_revision
      INTO v_study_id, v_org_id, v_current_rev
      FROM public.blueprint_branches b
     WHERE b.id = p_branch_id
       FOR UPDATE;

    IF v_study_id IS NULL THEN
        RAISE EXCEPTION 'blueprint: ramo % não encontrado', p_branch_id
          USING ERRCODE = 'no_data_found';
    END IF;

    -- Idempotência (PRD CA-07): republicar o MESMO conteúdo sobre a MESMA
    -- revisão devolve o snapshot que já existe, sem criar duplicata. Como o
    -- hash é só da geometria, republicar com uids diferentes também cai aqui —
    -- identidade não é conteúdo (ver `canonical.ts`).
    SELECT s.id INTO v_existing
      FROM public.blueprint_snapshots s
     WHERE s.branch_id = p_branch_id
       AND s.revision  = v_current_rev
       AND s.hash      = p_hash;

    IF v_existing IS NOT NULL THEN
        RETURN v_existing;
    END IF;

    -- Concorrência otimista (PRD §12.4 / CA-05): recusa em vez de sobrescrever.
    --
    -- ⚠️ `restrict_violation` (23001), NÃO `serialization_failure` (40001).
    -- `aplicar_20270905000001` já tinha corrigido isto: o PostgREST trata 40001
    -- como retentável e reexecuta a transação em laço; como repetir nunca
    -- resolve, o cliente pendurava até o timeout de 20 s. O texto de
    -- `aplicar_20270917000004` (estrutural) recriou a função com 40001 de volta
    -- — regressão que só não apareceu porque `blueprintService` também casa a
    -- MENSAGEM. Aqui volta o código certo, que é o que o serviço testa primeiro.
    IF p_base_revision IS DISTINCT FROM v_current_rev THEN
        RAISE EXCEPTION
          'blueprint: revisão desatualizada (enviou %, ramo está em %)',
          p_base_revision, v_current_rev
          USING ERRCODE = 'restrict_violation';
    END IF;

    v_next_rev := v_current_rev + 1;

    INSERT INTO public.blueprint_snapshots (
        study_id, branch_id, organization_id, revision,
        hash, kernel_version, payload, notes, published_by
    ) VALUES (
        v_study_id, p_branch_id, v_org_id, v_next_rev,
        p_hash, p_kernel_version, p_payload, p_notes, auth.uid()
    )
    RETURNING id INTO v_snapshot_id;

    -- Explodir o payload para consulta. `ordinality` dá o índice canônico
    -- (1-based no SQL, normalizado para 0-based) — o MESMO índice que endereça
    -- `identity.<família>`.
    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'walls','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, level_index, props, length_mm, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'WALL', v_idx, (v_item->>'level')::INTEGER, v_item,
            ROUND(sqrt(
                power((v_item->'b'->>'x')::NUMERIC - (v_item->'a'->>'x')::NUMERIC, 2) +
                power((v_item->'b'->>'y')::NUMERIC - (v_item->'a'->>'y')::NUMERIC, 2)
            ))::INTEGER,
            p_payload #>> ARRAY['identity','walls', v_idx::TEXT]
        );
    END LOOP;

    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'openings','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, props, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'OPENING', v_idx, v_item,
            p_payload #>> ARRAY['identity','openings', v_idx::TEXT]
        );
    END LOOP;

    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'boundaries','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, level_index, props, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'BOUNDARY', v_idx, (v_item->>'level')::INTEGER, v_item,
            p_payload #>> ARRAY['identity','boundaries', v_idx::TEXT]
        );
    END LOOP;

    -- SPACE: o uid gravado é o da ETIQUETA que nomeia o ambiente (ou NULL).
    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'spaces','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, level_index, props, area_mm2, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'SPACE', v_idx, (v_item->>'level')::INTEGER, v_item,
            ROUND((v_item->>'areaMm2')::NUMERIC)::BIGINT,
            p_payload #>> ARRAY['identity','spaces', v_idx::TEXT]
        );
    END LOOP;

    -- ESTRUTURA (kernel 0.9.0). `COALESCE` para '[]' não é só defesa: a chave
    -- `structures` é OMITIDA do payload canônico quando o desenho não tem
    -- nenhuma peça — de propósito, para que o hash das plantas antigas não
    -- mude. Sem o COALESCE, publicar uma planta só de paredes estouraria aqui.
    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'structures','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, level_index, props, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'STRUCTURAL', v_idx, (v_item->>'level')::INTEGER, v_item,
            p_payload #>> ARRAY['identity','structures', v_idx::TEXT]
        );
    END LOOP;

    -- TELHADO (kernel 0.12.0). `COALESCE` para '[]' pela MESMA razão de
    -- `structures`: a chave `roofs` é OMITIDA do payload canônico quando o
    -- desenho não tem cobertura — de propósito, para que o hash das plantas
    -- antigas não mude. Sem o COALESCE, publicar uma casa sem telhado estouraria
    -- aqui.
    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'roofs','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, level_index, props, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'ROOF', v_idx, (v_item->>'level')::INTEGER, v_item,
            p_payload #>> ARRAY['identity','roofs', v_idx::TEXT]
        );
    END LOOP;

    -- CORTE (kernel 0.13.0). `COALESCE` pela MESMA razão de `structures` e
    -- `roofs`: a chave `sections` é OMITIDA do payload canônico quando não há
    -- corte desenhado, para que o hash das plantas antigas não mude.
    --
    -- ⚠️ `level_index` fica NULL, e não é esquecimento: o plano de corte
    -- atravessa a EDIFICAÇÃO INTEIRA, e por isso `Corte` não tem `levelId` no
    -- kernel. Gravar um pavimento aqui inventaria um vínculo que o modelo
    -- recusa — e uma consulta "o que existe no térreo" passaria a devolver um
    -- corte que também é do primeiro andar.
    --
    -- ⚠️ `length_mm` também fica NULL, pelo mesmo motivo de `area_mm2` na água:
    -- hoje só a PAREDE preenche essa coluna, e quem soma `length_mm` de um
    -- snapshot está somando metros lineares de alvenaria. A linha de corte tem
    -- comprimento, mas não é construção; entrando na coluna, ela contaminaria
    -- em silêncio uma soma que hoje está certa. Quem precisa do comprimento lê
    -- as duas pontas de `props`.
    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'sections','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, props, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'SECTION', v_idx, v_item,
            p_payload #>> ARRAY['identity','sections', v_idx::TEXT]
        );
    END LOOP;

    -- ESCADA E RAMPA (kernel 0.14.0). `COALESCE` pela MESMA razão das outras
    -- famílias omitidas quando vazias: a chave `stairs` não aparece no payload
    -- de um desenho sem circulação vertical, para que o hash das plantas
    -- antigas não mude.
    --
    -- `level_index` PREENCHIDO, ao contrário do corte: a escada pertence ao
    -- pavimento de PARTIDA (é dele que ela sobe, e é com ele que ela some em
    -- `RemoveLevel`). O pavimento de chegada NÃO é gravado — é derivado da cota
    -- e mudaria sozinho se alguém acrescentasse um andar no meio.
    --
    -- `area_mm2` e `length_mm` ficam NULL, pelo motivo já escrito na água e no
    -- corte: essas colunas hoje significam "área de ambiente" e "metro linear
    -- de parede", e quem as soma está somando isso. A pegada e o comprimento
    -- da escada existem, mas entrariam numa soma que não é deles. Quem precisa
    -- lê `props`, que carrega o item canônico inteiro — e o número de degraus
    -- NÃO está lá de propósito: ele é derivado do desnível, e gravado ficaria
    -- obsoleto no primeiro ajuste de cota.
    FOR v_item, v_idx IN
        SELECT value, ord - 1 FROM jsonb_array_elements(COALESCE(p_payload->'stairs','[]'::jsonb))
          WITH ORDINALITY AS t(value, ord)
    LOOP
        INSERT INTO public.blueprint_objects
            (snapshot_id, organization_id, object_type, object_index, level_index, props, element_uid)
        VALUES (
            v_snapshot_id, v_org_id, 'STAIR', v_idx, (v_item->>'level')::INTEGER, v_item,
            p_payload #>> ARRAY['identity','stairs', v_idx::TEXT]
        );
    END LOOP;

    -- O ramo avança e o rascunho é descartado: ele já virou snapshot.
    UPDATE public.blueprint_branches
       SET base_revision        = v_next_rev,
           parent_snapshot_id   = v_snapshot_id,
           draft_payload        = NULL,
           draft_hash           = NULL,
           draft_kernel_version = NULL,
           draft_saved_at       = NULL
     WHERE id = p_branch_id;

    UPDATE public.blueprint_studies
       SET status = 'PUBLICADO'
     WHERE id = v_study_id AND status <> 'ARQUIVADO';

    INSERT INTO public.blueprint_audit_events
        (organization_id, study_id, actor, action, target_type, target_id, metadata)
    VALUES (
        v_org_id, v_study_id, auth.uid(), 'SNAPSHOT_PUBLICADO', 'SNAPSHOT', v_snapshot_id,
        jsonb_build_object(
            'revision', v_next_rev, 'hash', p_hash, 'kernel_version', p_kernel_version
        )
    );

    RETURN v_snapshot_id;
END;
$function$;
