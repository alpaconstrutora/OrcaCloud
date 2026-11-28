-- ============================================================
-- TOUR VIRTUAL — GERENCIAR AS IMAGENS E VÍDEOS (T8)
-- Plano: docs/planos/2026-11-28-tour-virtual.md. Pedido de 28/11/2026, item 4 ("avalie o que mais é necessarios para
-- gerenciamento das imagens e videos do Tour"); o usuário escolheu: limpar arquivos órfãos, excluir a geração inteira,
-- quem publicou e quando, nome e ordem dos ambientes. Só os dois primeiros e o terceiro precisam de banco:
--
-- 1. Quem publicou e quando: `publicado_alterado_por` / `_por_nome` / `_em` no decorado. O NOME vai gravado (o do
--    perfil, ou o e-mail da sessão sem perfil): a tela mostra sem precisar ler perfil de outra pessoa.
-- 2. fn_tour_publicar grava os três SÓ nas linhas cuja situação mudou (resto igual à 990000).
-- 3. fn_tour_arquivos_orfaos(empreendimento): os arquivos do tour no bucket SEM linha no decorado — publicar, gerar de
--    novo e excluir a geração apagavam só as linhas (em 28/11: 40 de 63 arquivos sem linha). A tela os apaga pela API
--    do Storage (apagar a linha de storage.objects no SQL deixa o arquivo para trás). Fora: pedido NA_FILA/GERANDO
--    (o trabalhador sobe os arquivos ANTES de gravar as linhas). SECURITY INVOKER: valem as policies de leitura do
--    bucket e da fila (membro da organização).
-- Nome e ordem dos ambientes e excluir a geração usam as policies que já existem (UPDATE/DELETE do decorado).
-- ⚠️ ORDEM: aplicar ANTES do merge do código (a tela lê as colunas novas).
-- ============================================================

SET lock_timeout = '5s';

-- ── 1. Quem publicou e quando ────────────────────────────────────────────────
ALTER TABLE public.empreendimento_tipologia_decorado
    ADD COLUMN IF NOT EXISTS publicado_alterado_por UUID,
    ADD COLUMN IF NOT EXISTS publicado_alterado_por_nome TEXT,
    ADD COLUMN IF NOT EXISTS publicado_alterado_em TIMESTAMPTZ;
COMMENT ON COLUMN public.empreendimento_tipologia_decorado.publicado_alterado_por_nome IS
    'Quem por último pôs no ar ou ocultou (nome do perfil, ou e-mail da sessão), gravado no momento por fn_tour_publicar.';

-- ── 2. Publicar grava quem e quando ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_tour_publicar(p_pedido UUID, p_ids UUID[])
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $A$
DECLARE
    v_ped public.tour_virtual_pedidos;
    v_n INTEGER := 0;
    v_ids UUID[] := COALESCE(p_ids, '{}');
    v_nome TEXT := COALESCE(NULLIF(btrim((SELECT pr.name FROM public.profiles pr WHERE pr.id = auth.uid())), ''), auth.jwt() ->> 'email');
BEGIN
    -- RLS: só quem é da organização vê o pedido (e o decorado).
    SELECT * INTO v_ped FROM public.tour_virtual_pedidos WHERE id = p_pedido;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'pedido de tour % não encontrado', p_pedido USING ERRCODE = '42501';
    END IF;
    IF v_ped.status <> 'PRONTO' THEN
        RAISE EXCEPTION 'só se publica tour pronto (este está %)', v_ped.status USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_ids) i
               WHERE NOT EXISTS (SELECT 1 FROM public.empreendimento_tipologia_decorado d
                                 WHERE d.id = i AND d.tour_pedido_id = p_pedido AND d.papel IN ('AMBIENTE', 'PASSEIO'))) THEN
        RAISE EXCEPTION 'item que não é ambiente nem passeio deste tour' USING ERRCODE = '22023';
    END IF;

    -- Só a linha cuja situação MUDA ganha o "quem e quando".
    UPDATE public.empreendimento_tipologia_decorado d
       SET publicado = (d.id = ANY (v_ids)), updated_at = NOW(),
           publicado_alterado_por = auth.uid(), publicado_alterado_por_nome = v_nome, publicado_alterado_em = NOW()
     WHERE d.tour_pedido_id = p_pedido AND d.papel IN ('AMBIENTE', 'PASSEIO')
       AND d.publicado IS DISTINCT FROM (d.id = ANY (v_ids));
    -- A maquete segue o ambiente de mesma legenda.
    UPDATE public.empreendimento_tipologia_decorado m
       SET publicado = s.novo, updated_at = NOW(),
           publicado_alterado_por = auth.uid(), publicado_alterado_por_nome = v_nome, publicado_alterado_em = NOW()
      FROM (SELECT m2.id,
                   EXISTS (SELECT 1 FROM public.empreendimento_tipologia_decorado a
                           WHERE a.tour_pedido_id = p_pedido AND a.papel = 'AMBIENTE' AND a.publicado
                             AND lower(btrim(a.legenda)) = lower(btrim(m2.legenda))) AS novo
              FROM public.empreendimento_tipologia_decorado m2
             WHERE m2.tour_pedido_id = p_pedido AND m2.papel = 'MAQUETE') s
     WHERE m.id = s.id AND m.publicado IS DISTINCT FROM s.novo;
    SELECT count(*) INTO v_n FROM public.empreendimento_tipologia_decorado
     WHERE tour_pedido_id = p_pedido AND publicado;

    -- Aprovou algo: esta geração passa a ser O tour da tipologia (as outras saem; os arquivos, pela tela).
    IF v_n > 0 THEN
        DELETE FROM public.empreendimento_tipologia_decorado
         WHERE empreendimento_id = v_ped.empreendimento_id
           AND tipologia_chave = v_ped.tipologia_chave
           AND origem = 'TOUR'
           AND tour_pedido_id IS DISTINCT FROM p_pedido;
    END IF;
    RETURN v_n;
END;
$A$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_publicar(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_publicar(UUID, UUID[]) TO authenticated;

-- ── 3. Arquivos do tour sem linha ────────────────────────────────────────────
-- Não serve conteúdo a ninguém (não decide o que vai ao ar): só acha arquivo que nenhuma linha usa.
CREATE OR REPLACE FUNCTION public.fn_tour_arquivos_orfaos(p_empreendimento UUID)
RETURNS SETOF TEXT
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $O$
    SELECT o.name
      FROM storage.objects o
      JOIN public.empreendimentos e ON e.id = p_empreendimento
     WHERE o.bucket_id = 'empreendimento-midia'
       AND o.name LIKE e.organization_id::text || '/' || e.id::text || '/decorado/tour/%'
       AND NOT EXISTS (SELECT 1 FROM public.empreendimento_tipologia_decorado d WHERE d.imagem_path = o.name)
       AND NOT EXISTS (SELECT 1 FROM public.tour_virtual_pedidos p
                        WHERE p.status IN ('NA_FILA', 'GERANDO') AND p.id::text = split_part(o.name, '/', 5))
     ORDER BY o.name;
$O$;
REVOKE EXECUTE ON FUNCTION public.fn_tour_arquivos_orfaos(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_tour_arquivos_orfaos(UUID) TO authenticated;

-- ── 4. Conferência ───────────────────────────────────────────────────────────
DO $V$
DECLARE
    v_sem TEXT;
BEGIN
    -- A mesma da 990000: toda função que LÊ o decorado para mostrar tem de olhar `publicado`. A dos órfãos não mostra
    -- nada (procura arquivo sem linha) e é a única exceção, com o nome.
    SELECT string_agg(p.proname, ', ') INTO v_sem
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prokind = 'f'
       AND p.prosrc ILIKE '%empreendimento_tipologia_decorado%'
       AND p.prosrc NOT ILIKE '%publicado%'
       AND p.proname <> 'fn_tour_arquivos_orfaos';
    IF v_sem IS NOT NULL THEN
        RAISE EXCEPTION 'funções que leem o decorado sem olhar publicado: %', v_sem;
    END IF;
    IF has_function_privilege('anon', 'public.fn_tour_arquivos_orfaos(uuid)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.fn_tour_publicar(uuid, uuid[])', 'EXECUTE') THEN
        RAISE EXCEPTION 'função do tour executável por anon';
    END IF;
END;
$V$;
