-- ============================================================
-- TOUR VIRTUAL DA TIPOLOGIA, gerado por um trabalhador neste PC (T2)
-- Plano: docs/planos/2026-11-28-tour-virtual.md
-- Decisões do usuário (28/11/2026): o tour aparece na FICHA DA UNIDADE (portais Corretor e Investidor), é
-- RENDERIZADO PELO APP (um trabalhador local com GPU gera e devolve) e o trabalhador entra com USUÁRIO PRÓPRIO,
-- nunca com a service_role (A1: "SIM").
--
-- 1. O tour AMPLIA o decorado da F8 (uma operação, um lugar): empreendimento_tipologia_decorado aceita
--    papel MAQUETE (a maquete cinza do ambiente, mesma legenda, para a régua maquete × acabado) e PASSEIO (o vídeo),
--    com origem TOUR. As funções dos portais já entregam TODAS as linhas com papel/legenda/ordem/imagem_url/origem
--    — não são reescritas. A ficha de hoje só lê CORTE e AMBIENTE (espelhoDecoradoDaTipologia.ts:113): as linhas
--    novas ficam invisíveis até a T5, nada quebra.
-- 2. O bucket empreendimento-midia passa a aceitar video/mp4 (passeio de 5 s ≈ 1,7 MB; o limite de 5 MB fica).
-- 3. tour_virtual_trabalhadores: quem pode pegar pedido. Sem policy nenhuma: só SQL (superadmin) mexe.
-- 4. tour_virtual_pedidos: a fila. Membro da organização pede, vê e cancela; o STATUS só muda pelas RPCs.
-- 5. RPCs do trabalhador (SECURITY DEFINER, autorização DENTRO): pegar, concluir, falhar.
-- 6. Storage: o trabalhador só grava em {org}/{empreendimento}/decorado/tour/{pedido}/… de um pedido que está
--    GERANDO com ELE — credencial vazada não grava em nenhum outro lugar.
-- ============================================================

SET lock_timeout = '5s';

-- ── 1. Decorado: papéis e origem do tour ─────────────────────────────────────
ALTER TABLE public.empreendimento_tipologia_decorado
    DROP CONSTRAINT IF EXISTS empreendimento_tipologia_decorado_papel_conhecido,
    DROP CONSTRAINT IF EXISTS empreendimento_tipologia_decorado_origem_conhecida,
    DROP CONSTRAINT IF EXISTS empreendimento_tipologia_decorado_ambiente_com_nome,
    DROP CONSTRAINT IF EXISTS empreendimento_tipologia_decorado_planta_so_no_corte,
    DROP CONSTRAINT IF EXISTS empreendimento_tipologia_decorado_planta_so_com_origem,
    DROP CONSTRAINT IF EXISTS empreendimento_tipologia_decorado_origem_e_papel;

ALTER TABLE public.empreendimento_tipologia_decorado
    ADD CONSTRAINT empreendimento_tipologia_decorado_papel_conhecido
        CHECK (papel IN ('CORTE', 'AMBIENTE', 'MAQUETE', 'PASSEIO')),
    ADD CONSTRAINT empreendimento_tipologia_decorado_origem_conhecida
        CHECK (origem IN ('ENVIADA', 'PLANTA', 'TOUR')),
    -- Ambiente e maquete aparecem pelo nome ("Sala"); a maquete casa com o ambiente pela legenda.
    ADD CONSTRAINT empreendimento_tipologia_decorado_ambiente_com_nome
        CHECK (papel NOT IN ('AMBIENTE', 'MAQUETE') OR (legenda IS NOT NULL AND btrim(legenda) <> '')),
    -- Quem gera o quê: a incorporadora envia corte e ambientes; a Planta gera o corte (F9); o tour gera
    -- ambientes, maquetes e o passeio. Maquete e passeio enviados à mão não existem.
    ADD CONSTRAINT empreendimento_tipologia_decorado_origem_e_papel
        CHECK ((origem = 'ENVIADA' AND papel IN ('CORTE', 'AMBIENTE'))
            OR (origem = 'PLANTA' AND papel = 'CORTE')
            OR (origem = 'TOUR' AND papel IN ('AMBIENTE', 'MAQUETE', 'PASSEIO'))),
    ADD CONSTRAINT empreendimento_tipologia_decorado_planta_so_com_origem
        CHECK (origem IN ('PLANTA', 'TOUR') OR (planta_assinatura IS NULL AND planta_estudo_id IS NULL));

COMMENT ON COLUMN public.empreendimento_tipologia_decorado.papel IS
    'CORTE = o corte 3D mobiliado (no máximo um); AMBIENTE = imagem de um ambiente (nome em `legenda`); MAQUETE = a maquete cinza do ambiente de mesma legenda (tour); PASSEIO = o vídeo do passeio (tour; `imagem_url` é o MP4).';
COMMENT ON COLUMN public.empreendimento_tipologia_decorado.origem IS
    'ENVIADA = subida pela incorporadora (F8); PLANTA = corte gerado pela Planta (F9); TOUR = gerado pelo trabalhador do tour virtual a partir da Planta.';

-- ── 2. Bucket: o passeio é vídeo ─────────────────────────────────────────────
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY(SELECT DISTINCT unnest(allowed_mime_types || ARRAY['video/mp4']) ORDER BY 1)
 WHERE id = 'empreendimento-midia'
   AND NOT ('video/mp4' = ANY (allowed_mime_types));

-- ── 3. Quem pode trabalhar ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tour_virtual_trabalhadores (
    user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nome       TEXT NOT NULL CHECK (btrim(nome) <> ''),
    ativo      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.tour_virtual_trabalhadores IS
    'Usuários que podem pegar pedido de tour virtual (o PC com GPU). Sem policy: só SQL de superadmin inclui/desliga.';
ALTER TABLE public.tour_virtual_trabalhadores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tour_virtual_trabalhadores FROM PUBLIC, anon, authenticated;

-- ── 4. A fila ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tour_virtual_pedidos (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id   UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    empreendimento_id UUID NOT NULL REFERENCES public.empreendimentos(id) ON DELETE CASCADE,
    tipologia         TEXT NOT NULL CHECK (btrim(tipologia) <> ''),
    tipologia_chave   TEXT NOT NULL CHECK (tipologia_chave <> '' AND tipologia_chave = lower(btrim(tipologia_chave))),
    estudo_id         UUID NOT NULL REFERENCES public.blueprint_studies(id) ON DELETE CASCADE,
    unidade_numero    TEXT NOT NULL CHECK (btrim(unidade_numero) <> ''),
    planta_assinatura TEXT,
    status            TEXT NOT NULL DEFAULT 'NA_FILA' CHECK (status IN ('NA_FILA', 'GERANDO', 'PRONTO', 'ERRO')),
    mensagem          TEXT CHECK (mensagem IS NULL OR length(mensagem) <= 500),
    pedido_por        UUID DEFAULT auth.uid(),
    trabalhador_id    UUID REFERENCES public.tour_virtual_trabalhadores(user_id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    iniciado_em       TIMESTAMPTZ,
    concluido_em      TIMESTAMPTZ
);
COMMENT ON TABLE public.tour_virtual_pedidos IS
    'Fila do tour virtual por tipologia: a equipe pede pela Planta; o trabalhador (tour_virtual_trabalhadores) pega, gera e devolve linhas TOUR em empreendimento_tipologia_decorado. Status só muda pelas RPCs fn_tour_*.';

-- Um pedido vivo por tipologia: dois gerando o mesmo tour apagariam um ao outro no fim.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tour_virtual_pedido_vivo
    ON public.tour_virtual_pedidos (empreendimento_id, tipologia_chave) WHERE status IN ('NA_FILA', 'GERANDO');
CREATE INDEX IF NOT EXISTS ix_tour_virtual_pedidos_fila ON public.tour_virtual_pedidos (status, created_at);

-- A organização do pedido é a DO EMPREENDIMENTO (o que veio do cliente não vale); o estudo tem de ser dela.
CREATE OR REPLACE FUNCTION public.tg_tour_virtual_pedido_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $T$
DECLARE
    v_org UUID;
BEGIN
    SELECT organization_id INTO v_org FROM public.empreendimentos WHERE id = NEW.empreendimento_id;
    IF v_org IS NULL THEN
        RAISE EXCEPTION 'empreendimento sem organização' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.blueprint_studies s WHERE s.id = NEW.estudo_id AND s.organization_id = v_org) THEN
        RAISE EXCEPTION 'o estudo da Planta não é da organização do empreendimento' USING ERRCODE = '42501';
    END IF;
    NEW.organization_id := v_org;
    IF TG_OP = 'INSERT' THEN
        NEW.status := 'NA_FILA';
        NEW.trabalhador_id := NULL;
        NEW.iniciado_em := NULL;
        NEW.concluido_em := NULL;
        NEW.mensagem := NULL;
        NEW.pedido_por := auth.uid();
    END IF;
    RETURN NEW;
END;
$T$;
REVOKE EXECUTE ON FUNCTION public.tg_tour_virtual_pedido_org() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tour_virtual_pedido_org ON public.tour_virtual_pedidos;
CREATE TRIGGER trg_tour_virtual_pedido_org
    BEFORE INSERT ON public.tour_virtual_pedidos
    FOR EACH ROW EXECUTE FUNCTION public.tg_tour_virtual_pedido_org();

ALTER TABLE public.tour_virtual_pedidos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_pedidos_membro_le ON public.tour_virtual_pedidos;
CREATE POLICY tour_pedidos_membro_le ON public.tour_virtual_pedidos
    FOR SELECT TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()));

DROP POLICY IF EXISTS tour_pedidos_membro_pede ON public.tour_virtual_pedidos;
CREATE POLICY tour_pedidos_membro_pede ON public.tour_virtual_pedidos
    FOR INSERT TO authenticated
    WITH CHECK (organization_id IN (SELECT public.minhas_orgs_membro()));

-- Cancelar = apagar o pedido que ainda não está sendo gerado (o que está GERANDO é do trabalhador).
DROP POLICY IF EXISTS tour_pedidos_membro_cancela ON public.tour_virtual_pedidos;
CREATE POLICY tour_pedidos_membro_cancela ON public.tour_virtual_pedidos
    FOR DELETE TO authenticated
    USING (organization_id IN (SELECT public.minhas_orgs_membro()) AND status <> 'GERANDO');

REVOKE ALL ON TABLE public.tour_virtual_pedidos FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.tour_virtual_pedidos TO authenticated;

-- ── 5. As RPCs do trabalhador ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._tour_exige_trabalhador()
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $G$
BEGIN
    IF auth.uid() IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.tour_virtual_trabalhadores t WHERE t.user_id = auth.uid() AND t.ativo
    ) THEN
        RAISE EXCEPTION 'só o trabalhador do tour virtual' USING ERRCODE = '42501';
    END IF;
END;
$G$;
REVOKE EXECUTE ON FUNCTION public._tour_exige_trabalhador() FROM PUBLIC, anon, authenticated;

-- Pega o pedido mais antigo da fila (pedido GERANDO há mais de 1 h volta para a fila: o PC desligou no meio).
-- Devolve o que o trabalhador precisa: o pedido e o desenho (draft_payload do ramo mais recente do estudo).
CREATE OR REPLACE FUNCTION public.fn_tour_pegar_pedido()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $P$
DECLARE
    v_ped public.tour_virtual_pedidos;
    v_modelo JSONB;
BEGIN
    PERFORM public._tour_exige_trabalhador();

    UPDATE public.tour_virtual_pedidos
       SET status = 'NA_FILA', trabalhador_id = NULL, iniciado_em = NULL,
           mensagem = 'voltou para a fila: o trabalhador parou de responder'
     WHERE status = 'GERANDO' AND iniciado_em < NOW() - INTERVAL '1 hour';

    SELECT * INTO v_ped
      FROM public.tour_virtual_pedidos
     WHERE status = 'NA_FILA'
     ORDER BY created_at
     LIMIT 1
     FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN NULL; END IF;

    UPDATE public.tour_virtual_pedidos
       SET status = 'GERANDO', trabalhador_id = auth.uid(), iniciado_em = NOW(), mensagem = NULL
     WHERE id = v_ped.id;

    SELECT b.draft_payload INTO v_modelo
      FROM public.blueprint_branches b
     WHERE b.study_id = v_ped.estudo_id
     ORDER BY b.updated_at DESC NULLS LAST
     LIMIT 1;

    RETURN jsonb_build_object(
        'id', v_ped.id,
        'organization_id', v_ped.organization_id,
        'empreendimento_id', v_ped.empreendimento_id,
        'tipologia', v_ped.tipologia,
        'tipologia_chave', v_ped.tipologia_chave,
        'estudo_id', v_ped.estudo_id,
        'unidade_numero', v_ped.unidade_numero,
        'planta_assinatura', v_ped.planta_assinatura,
        'pasta', v_ped.organization_id || '/' || v_ped.empreendimento_id || '/decorado/tour/' || v_ped.id || '/',
        'modelo', v_modelo
    );
END;
$P$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_pegar_pedido() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_pegar_pedido() TO authenticated;

-- Fecha o pedido: troca as linhas TOUR da tipologia pelas novas, numa transação só.
-- p_itens: [{papel, legenda, ordem, imagem_url, imagem_path}] — os caminhos TÊM de estar na pasta do pedido.
CREATE OR REPLACE FUNCTION public.fn_tour_concluir_pedido(p_pedido UUID, p_itens JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $C$
DECLARE
    v_ped public.tour_virtual_pedidos;
    v_pasta TEXT;
    v_it JSONB;
    v_n INTEGER := 0;
BEGIN
    PERFORM public._tour_exige_trabalhador();

    SELECT * INTO v_ped FROM public.tour_virtual_pedidos WHERE id = p_pedido FOR UPDATE;
    IF NOT FOUND OR v_ped.status <> 'GERANDO' OR v_ped.trabalhador_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'pedido % não está sendo gerado por este trabalhador', p_pedido USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
        RAISE EXCEPTION 'nenhum item no tour' USING ERRCODE = '22023';
    END IF;
    v_pasta := v_ped.organization_id || '/' || v_ped.empreendimento_id || '/decorado/tour/' || v_ped.id || '/';

    FOR v_it IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
        IF NOT (v_it->>'imagem_path' LIKE v_pasta || '%') OR position('..' IN v_it->>'imagem_path') > 0
           OR right(v_it->>'imagem_url', length(v_it->>'imagem_path')) <> v_it->>'imagem_path' THEN
            RAISE EXCEPTION 'arquivo fora da pasta do pedido: %', v_it->>'imagem_path' USING ERRCODE = '42501';
        END IF;
    END LOOP;

    DELETE FROM public.empreendimento_tipologia_decorado
     WHERE empreendimento_id = v_ped.empreendimento_id
       AND tipologia_chave = v_ped.tipologia_chave
       AND origem = 'TOUR';

    INSERT INTO public.empreendimento_tipologia_decorado
        (empreendimento_id, tipologia, tipologia_chave, papel, legenda, ordem, imagem_url, imagem_path,
         origem, planta_assinatura, planta_estudo_id, created_by)
    SELECT v_ped.empreendimento_id, v_ped.tipologia, v_ped.tipologia_chave, it->>'papel', NULLIF(it->>'legenda', ''),
           COALESCE((it->>'ordem')::INTEGER, 0), it->>'imagem_url', it->>'imagem_path',
           'TOUR', v_ped.planta_assinatura, v_ped.estudo_id, v_ped.pedido_por
      FROM jsonb_array_elements(p_itens) it;
    GET DIAGNOSTICS v_n = ROW_COUNT;

    UPDATE public.tour_virtual_pedidos
       SET status = 'PRONTO', concluido_em = NOW(), mensagem = NULL
     WHERE id = v_ped.id;
    RETURN v_n;
END;
$C$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_concluir_pedido(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_concluir_pedido(UUID, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_tour_falhar_pedido(p_pedido UUID, p_mensagem TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $F$
BEGIN
    PERFORM public._tour_exige_trabalhador();
    UPDATE public.tour_virtual_pedidos
       SET status = 'ERRO', concluido_em = NOW(), mensagem = left(COALESCE(NULLIF(btrim(p_mensagem), ''), 'erro sem mensagem'), 500)
     WHERE id = p_pedido AND status = 'GERANDO' AND trabalhador_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'pedido % não está sendo gerado por este trabalhador', p_pedido USING ERRCODE = '42501';
    END IF;
END;
$F$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_falhar_pedido(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_falhar_pedido(UUID, TEXT) TO authenticated;

-- ── 6. Storage: o trabalhador só grava na pasta do pedido que está gerando ────
-- A policy não pode ler a fila direto (o trabalhador não é membro da organização: a RLS esconderia o pedido).
CREATE OR REPLACE FUNCTION public.fn_tour_pode_gravar(p_nome TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $S$
    SELECT EXISTS (
        SELECT 1
          FROM public.tour_virtual_pedidos p
          JOIN public.tour_virtual_trabalhadores t ON t.user_id = p.trabalhador_id AND t.ativo
         WHERE p.status = 'GERANDO'
           AND p.trabalhador_id = auth.uid()
           AND position('..' IN p_nome) = 0
           AND p_nome LIKE p.organization_id || '/' || p.empreendimento_id || '/decorado/tour/' || p.id || '/%'
    );
$S$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_pode_gravar(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_pode_gravar(TEXT) TO authenticated;

DROP POLICY IF EXISTS "empreendimento_midia_tour_trabalhador_sobe" ON storage.objects;
CREATE POLICY "empreendimento_midia_tour_trabalhador_sobe" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'empreendimento-midia' AND public.fn_tour_pode_gravar(name));

-- ── 7. Conferência ───────────────────────────────────────────────────────────
DO $V$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'empreendimento-midia' AND 'video/mp4' = ANY (allowed_mime_types)) THEN
        RAISE EXCEPTION 'o bucket empreendimento-midia deveria aceitar video/mp4';
    END IF;
    IF has_table_privilege('anon', 'public.tour_virtual_pedidos', 'SELECT')
       OR has_table_privilege('authenticated', 'public.tour_virtual_trabalhadores', 'SELECT')
       OR has_table_privilege('authenticated', 'public.tour_virtual_pedidos', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.tour_virtual_pedidos', 'TRUNCATE') THEN
        RAISE EXCEPTION 'privilégio a mais nas tabelas do tour';
    END IF;
    IF has_function_privilege('anon', 'public.fn_tour_pegar_pedido()', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_tour_concluir_pedido(uuid, jsonb)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_tour_falhar_pedido(uuid, text)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public._tour_exige_trabalhador()', 'EXECUTE') THEN
        RAISE EXCEPTION 'função do tour executável por quem não devia';
    END IF;
END;
$V$;
