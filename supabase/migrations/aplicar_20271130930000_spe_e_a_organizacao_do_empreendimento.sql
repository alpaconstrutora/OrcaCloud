-- ==========================================================================
-- A SPE é a Organização do Empreendimento (fonte única)
-- ==========================================================================
-- Plano: docs/planos/2026-11-30-spe-e-a-organizacao-do-empreendimento.md, item 1.
--
-- ⚠️ NÚMERO ANTIGO: aplicar_20271130920000 (colidiu com aplicar_20271130920000_oportunidade_capa_midias, que
-- chegou antes ao main). JÁ APLICADA em 30/11/2026 com o nome antigo — NÃO rodar de novo. (Ela é idempotente: rodar
-- de novo recria os gatilhos e repõe os mesmos espelhos, sem dano.)
--
-- Pedido do usuário (30/11/2026): "Em empreendimento > visão geral > formulario Organização: define qual é a
-- SPE. Essa é a fonte. estudo e oportunidade deve puxar essa informacao". Decisões: a seção SPE do
-- Empreendimento mostra a Organização; o cadastro de sócios nasce da Organização; vale para todos os
-- empreendimentos, seja qual for a Organização (Alpa, pessoa física, a SPE do Garden com 8 empreendimentos).
--
-- Mesmo desenho da matriz → organização (fn_org_campos_da_matriz): as colunas continuam e viram ESPELHO, para os
-- leitores atuais (condomínio, gerador de documentos, Sala de Crédito, ficha) seguirem certos sem mudar.
--
-- 1. spe_entities: uma por organização (UNIQUE); nome e CNPJ = os da organização (gatilho).
-- 2. fn_spe_da_organizacao(org): a SPE da organização, criada se faltar (interna, só os gatilhos chamam).
-- 3. empreendimentos.spe_razao_social / spe_cnpj / spe_nome_fantasia = nome, CNPJ e nome fantasia da matriz da
--    Organização; todo empreendimento garante a SPE da sua organização.
-- 4. imovib_studies.cnpj ("CNPJ da SPE") = CNPJ da organização, quando o estudo tem Empreendimento vinculado (o
--    vínculo só vale na mesma organização — imovibService.carregarVinculos).
-- 5. investor_opportunities.spe_entity_id = a SPE da organização da oportunidade. O estudo é da mesma organização
--    da oportunidade (fn_investor_opportunity_versao_valida) e o Empreendimento vinculado, da do estudo: é a
--    Organização do Empreendimento. O gatilho roda antes da validação (ordem alfabética: "spe" < "versao").
-- 6. Mudou nome/CNPJ da organização ou nome fantasia da matriz → empreendimentos, SPE e estudos acompanham.
-- 7. Preenche o que já existe (23 empreendimentos em 3 organizações; 1 oportunidade; 1 estudo vinculado), sem
--    mexer no updated_at dos empreendimentos (gatilho de updated_at desligado só durante o preenchimento).
--
-- Conferido em 30/11/2026: spe_entities com 0 linhas; nenhum empreendimento com spe_cnpj; só o Garden com
-- spe_razao_social ("Construção do Edifício Garden Cambuhy", vira o nome da organização, "… SPE").
--
-- REGRA #7
--   P1: nenhuma policy criada ou alterada.
--   P2: todas as funções são de gatilho ou internas, SECURITY DEFINER com search_path fixo e REVOKE EXECUTE de
--       PUBLIC, anon e authenticated (gatilho não precisa de EXECUTE para disparar). Quem dispara já grava a linha
--       pela RLS da própria tabela; o DEFINER só cria/lê a SPE da MESMA organização da linha.
--   P3: não se aplica.
--
-- Aplicar com: npx supabase db query --linked -f <este arquivo>
-- NUNCA supabase db push.
-- Reverter:
--   DROP TRIGGER trg_spe_espelha_organizacao ON spe_entities;
--   DROP TRIGGER trg_empreendimento_spe_da_organizacao ON empreendimentos;
--   DROP TRIGGER trg_empreendimento_spe_propaga ON empreendimentos;
--   DROP TRIGGER trg_imovib_studies_cnpj_da_spe ON imovib_studies;
--   DROP TRIGGER trg_investor_opportunity_spe_da_organizacao ON investor_opportunities;
--   DROP TRIGGER trg_organizacao_spe_propaga ON organizations;
--   DROP TRIGGER trg_matriz_nome_fantasia_spe ON companies;
--   DROP FUNCTION fn_spe_espelha_organizacao(), fn_spe_da_organizacao(uuid), fn_empreendimento_spe_da_organizacao(),
--     fn_empreendimento_spe_propaga(), fn_imovib_studies_cnpj_da_spe(), fn_investor_opportunity_spe_da_organizacao(),
--     fn_organizacao_spe_propaga(), fn_matriz_nome_fantasia_spe();
--   ALTER TABLE spe_entities DROP CONSTRAINT spe_entities_uma_por_organizacao;
--   (os valores espelhados ficam; o Garden tinha spe_razao_social = 'Construção do Edifício Garden Cambuhy')

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ── 1. Uma SPE por organização; nome e CNPJ da organização ─────────────────
ALTER TABLE public.spe_entities DROP CONSTRAINT IF EXISTS spe_entities_uma_por_organizacao;
ALTER TABLE public.spe_entities ADD CONSTRAINT spe_entities_uma_por_organizacao UNIQUE (organization_id);

CREATE OR REPLACE FUNCTION public.fn_spe_espelha_organizacao()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_org public.organizations;
BEGIN
    SELECT * INTO v_org FROM public.organizations WHERE id = NEW.organization_id;
    IF FOUND THEN
        NEW.name := v_org.name;
        NEW.cnpj := v_org.cnpj;
    END IF;
    RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_spe_espelha_organizacao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_spe_espelha_organizacao ON public.spe_entities;
CREATE TRIGGER trg_spe_espelha_organizacao
    BEFORE INSERT OR UPDATE ON public.spe_entities
    FOR EACH ROW EXECUTE FUNCTION public.fn_spe_espelha_organizacao();

-- ── 2. A SPE da organização (cria se faltar) ───────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_spe_da_organizacao(p_org uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_id uuid;
BEGIN
    IF p_org IS NULL OR NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = p_org) THEN
        RETURN NULL;
    END IF;
    SELECT id INTO v_id FROM public.spe_entities WHERE organization_id = p_org;
    IF v_id IS NULL THEN
        -- Nome e CNPJ: o gatilho trg_spe_espelha_organizacao põe os da organização.
        INSERT INTO public.spe_entities (organization_id, name)
        VALUES (p_org, '')
        ON CONFLICT (organization_id) DO NOTHING
        RETURNING id INTO v_id;
        IF v_id IS NULL THEN
            SELECT id INTO v_id FROM public.spe_entities WHERE organization_id = p_org;
        END IF;
    END IF;
    RETURN v_id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_spe_da_organizacao(uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. Empreendimento: a seção SPE espelha a Organização ───────────────────
CREATE OR REPLACE FUNCTION public.fn_empreendimento_spe_da_organizacao()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    NEW.spe_razao_social := (SELECT o.name FROM public.organizations o WHERE o.id = NEW.organization_id);
    NEW.spe_cnpj := (SELECT o.cnpj FROM public.organizations o WHERE o.id = NEW.organization_id);
    NEW.spe_nome_fantasia := (SELECT c.nome_fantasia FROM public.companies c WHERE c.org_id = NEW.organization_id AND c.is_headquarters LIMIT 1);
    PERFORM public.fn_spe_da_organizacao(NEW.organization_id);
    RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_empreendimento_spe_da_organizacao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_empreendimento_spe_da_organizacao ON public.empreendimentos;
CREATE TRIGGER trg_empreendimento_spe_da_organizacao
    BEFORE INSERT OR UPDATE ON public.empreendimentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_empreendimento_spe_da_organizacao();

-- ── 4. Estudo vinculado: "CNPJ da SPE" = CNPJ da organização ────────────────
CREATE OR REPLACE FUNCTION public.fn_imovib_studies_cnpj_da_spe()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.empreendimentos e
        WHERE e.imovib_study_id = NEW.id AND e.organization_id = NEW.organization_id
    ) THEN
        NEW.cnpj := (SELECT o.cnpj FROM public.organizations o WHERE o.id = NEW.organization_id);
    END IF;
    RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_imovib_studies_cnpj_da_spe() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_imovib_studies_cnpj_da_spe ON public.imovib_studies;
CREATE TRIGGER trg_imovib_studies_cnpj_da_spe
    BEFORE INSERT OR UPDATE ON public.imovib_studies
    FOR EACH ROW EXECUTE FUNCTION public.fn_imovib_studies_cnpj_da_spe();

-- Empreendimento mudou de organização ou de estudo: o estudo (antigo e novo) recalcula o CNPJ.
-- app.imovib_aplicando: o CNPJ espelhado não é edição do estudo (não trava com versão em edição de outra pessoa).
CREATE OR REPLACE FUNCTION public.fn_empreendimento_spe_propaga()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_estudos uuid[];
    v_antes text := current_setting('app.imovib_aplicando', true);
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
       AND NEW.imovib_study_id IS NOT DISTINCT FROM OLD.imovib_study_id THEN
        RETURN NULL;
    END IF;
    v_estudos := array_remove(ARRAY[NEW.imovib_study_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.imovib_study_id END], NULL);
    IF array_length(v_estudos, 1) IS NULL THEN
        RETURN NULL;
    END IF;
    PERFORM set_config('app.imovib_aplicando', 'on', true);
    UPDATE public.imovib_studies s
       SET cnpj = o.cnpj
      FROM public.organizations o
     WHERE s.id = ANY (v_estudos)
       AND o.id = s.organization_id
       AND EXISTS (SELECT 1 FROM public.empreendimentos e WHERE e.imovib_study_id = s.id AND e.organization_id = s.organization_id)
       AND s.cnpj IS DISTINCT FROM o.cnpj;
    PERFORM set_config('app.imovib_aplicando', COALESCE(v_antes, 'off'), true);
    RETURN NULL;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_empreendimento_spe_propaga() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_empreendimento_spe_propaga ON public.empreendimentos;
CREATE TRIGGER trg_empreendimento_spe_propaga
    AFTER INSERT OR UPDATE OF organization_id, imovib_study_id ON public.empreendimentos
    FOR EACH ROW EXECUTE FUNCTION public.fn_empreendimento_spe_propaga();

-- ── 5. Oportunidade: a SPE é a da organização ──────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_investor_opportunity_spe_da_organizacao()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    NEW.spe_entity_id := public.fn_spe_da_organizacao(NEW.organization_id);
    RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_investor_opportunity_spe_da_organizacao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_investor_opportunity_spe_da_organizacao ON public.investor_opportunities;
CREATE TRIGGER trg_investor_opportunity_spe_da_organizacao
    BEFORE INSERT OR UPDATE ON public.investor_opportunities
    FOR EACH ROW EXECUTE FUNCTION public.fn_investor_opportunity_spe_da_organizacao();

-- ── 6. Organização e matriz mudaram: quem espelha acompanha ────────────────
CREATE OR REPLACE FUNCTION public.fn_organizacao_spe_propaga()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_antes text := current_setting('app.imovib_aplicando', true);
BEGIN
    IF NEW.name IS NOT DISTINCT FROM OLD.name AND NEW.cnpj IS NOT DISTINCT FROM OLD.cnpj THEN
        RETURN NULL;
    END IF;
    UPDATE public.empreendimentos SET spe_razao_social = NEW.name, spe_cnpj = NEW.cnpj
     WHERE organization_id = NEW.id
       AND (spe_razao_social IS DISTINCT FROM NEW.name OR spe_cnpj IS DISTINCT FROM NEW.cnpj);
    UPDATE public.spe_entities SET name = NEW.name, cnpj = NEW.cnpj
     WHERE organization_id = NEW.id
       AND (name IS DISTINCT FROM NEW.name OR cnpj IS DISTINCT FROM NEW.cnpj);
    PERFORM set_config('app.imovib_aplicando', 'on', true);
    UPDATE public.imovib_studies s SET cnpj = NEW.cnpj
     WHERE s.organization_id = NEW.id
       AND EXISTS (SELECT 1 FROM public.empreendimentos e WHERE e.imovib_study_id = s.id AND e.organization_id = s.organization_id)
       AND s.cnpj IS DISTINCT FROM NEW.cnpj;
    PERFORM set_config('app.imovib_aplicando', COALESCE(v_antes, 'off'), true);
    RETURN NULL;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_organizacao_spe_propaga() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_organizacao_spe_propaga ON public.organizations;
CREATE TRIGGER trg_organizacao_spe_propaga
    AFTER UPDATE OF name, cnpj ON public.organizations
    FOR EACH ROW EXECUTE FUNCTION public.fn_organizacao_spe_propaga();

CREATE OR REPLACE FUNCTION public.fn_matriz_nome_fantasia_spe()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NOT NEW.is_headquarters THEN
        RETURN NULL;
    END IF;
    UPDATE public.empreendimentos SET spe_nome_fantasia = NEW.nome_fantasia
     WHERE organization_id = NEW.org_id
       AND spe_nome_fantasia IS DISTINCT FROM NEW.nome_fantasia;
    RETURN NULL;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.fn_matriz_nome_fantasia_spe() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_matriz_nome_fantasia_spe ON public.companies;
CREATE TRIGGER trg_matriz_nome_fantasia_spe
    AFTER INSERT OR UPDATE OF nome_fantasia, is_headquarters ON public.companies
    FOR EACH ROW EXECUTE FUNCTION public.fn_matriz_nome_fantasia_spe();

-- ── 7. Preenche o que já existe ────────────────────────────────────────────
ALTER TABLE public.empreendimentos DISABLE TRIGGER set_updated_at_empreendimentos;
UPDATE public.empreendimentos SET organization_id = organization_id;   -- espelho + SPE de cada organização
ALTER TABLE public.empreendimentos ENABLE TRIGGER set_updated_at_empreendimentos;

UPDATE public.investor_opportunities SET spe_entity_id = spe_entity_id; -- o gatilho põe a SPE da organização

COMMIT;

-- Conferência (rodar depois):
-- SELECT o.name, s.name AS spe, s.cnpj, (SELECT count(*) FROM empreendimentos e WHERE e.organization_id = o.id) emps
--   FROM spe_entities s JOIN organizations o ON o.id = s.organization_id;
-- SELECT name, spe_razao_social, spe_cnpj, spe_nome_fantasia FROM empreendimentos ORDER BY organization_id, name;
-- SELECT title, spe_entity_id FROM investor_opportunities;
