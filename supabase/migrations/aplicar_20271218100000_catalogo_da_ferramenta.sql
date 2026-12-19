-- CATÁLOGO DA FERRAMENTA (18/12/2026). Plano: docs/planos/2026-12-18-catalogo-da-ferramenta.md
--
-- Os modelos da Planta Inteligente (portas, janelas e demais componentes) tinham uma cópia por organização. Passam a
-- ser um cadastro só, sem organização: guarda as tabelas, deixa uma linha por modelo e tira a coluna organization_id.
--
-- ⚠️ Aplicar logo DEPOIS de a versão nova do site entrar no ar. Ela lê com ou sem a coluna; a anterior filtra por ela.
--
-- Segurança (REGRA #7): quem está logado lê; só public.is_superadmin() cria, edita e apaga. Nada para anon (a tabela
-- nunca teve grant para ele). Nenhuma função nova. A cópia de segurança fica em backup_interno, fora da API e sem
-- acesso para anon/authenticated.
--
-- Desfazer: recriar organization_id, as únicas e as policies *_org_* (aplicar_20270918000040 e aplicar_20270919000010)
-- e voltar as linhas de backup_interno.<tabela>_20271218.

BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.blueprint_opening_types, public.blueprint_element_types IN ACCESS EXCLUSIVE MODE;

-- Aborta se duas organizações tiverem o mesmo modelo com conteúdo diferente: não há cópia "certa" a escolher sozinho.
DO $$
DECLARE divergentes text;
BEGIN
  SELECT string_agg(modelo, ', ') INTO divergentes FROM (
    SELECT nome AS modelo FROM public.blueprint_opening_types t
     GROUP BY nome HAVING count(DISTINCT to_jsonb(t) - ARRAY['id','organization_id','created_at','updated_at']) > 1
    UNION ALL
    SELECT familia || ' ' || nome FROM public.blueprint_element_types t
     GROUP BY familia, nome HAVING count(DISTINCT to_jsonb(t) - ARRAY['id','organization_id','created_at','updated_at']) > 1
  ) d;
  IF divergentes IS NOT NULL THEN
    RAISE EXCEPTION 'Modelos com conteúdo diferente entre organizações: %', divergentes;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS backup_interno;
REVOKE ALL ON SCHEMA backup_interno FROM PUBLIC, anon, authenticated;
CREATE TABLE backup_interno.blueprint_opening_types_20271218 AS TABLE public.blueprint_opening_types;
CREATE TABLE backup_interno.blueprint_element_types_20271218 AS TABLE public.blueprint_element_types;
REVOKE ALL ON ALL TABLES IN SCHEMA backup_interno FROM PUBLIC, anon, authenticated;

-- Fica a mais antiga de cada modelo.
DELETE FROM public.blueprint_opening_types t USING (
  SELECT id, row_number() OVER (PARTITION BY nome ORDER BY created_at, id) AS n FROM public.blueprint_opening_types
) r WHERE r.id = t.id AND r.n > 1;
DELETE FROM public.blueprint_element_types t USING (
  SELECT id, row_number() OVER (PARTITION BY familia, nome ORDER BY created_at, id) AS n FROM public.blueprint_element_types
) r WHERE r.id = t.id AND r.n > 1;

DROP POLICY IF EXISTS blueprint_opening_type_org_read ON public.blueprint_opening_types;
DROP POLICY IF EXISTS blueprint_opening_type_org_insert ON public.blueprint_opening_types;
DROP POLICY IF EXISTS blueprint_opening_type_org_update ON public.blueprint_opening_types;
DROP POLICY IF EXISTS blueprint_opening_type_org_delete ON public.blueprint_opening_types;
DROP POLICY IF EXISTS blueprint_element_type_org_read ON public.blueprint_element_types;
DROP POLICY IF EXISTS blueprint_element_type_org_insert ON public.blueprint_element_types;
DROP POLICY IF EXISTS blueprint_element_type_org_update ON public.blueprint_element_types;
DROP POLICY IF EXISTS blueprint_element_type_org_delete ON public.blueprint_element_types;

-- Leva junto a FK, as únicas e os índices que citam a organização.
ALTER TABLE public.blueprint_opening_types DROP COLUMN organization_id;
ALTER TABLE public.blueprint_element_types DROP COLUMN organization_id;
ALTER TABLE public.blueprint_opening_types ADD CONSTRAINT blueprint_opening_type_unique UNIQUE (nome);
ALTER TABLE public.blueprint_element_types ADD CONSTRAINT blueprint_element_type_unique UNIQUE (familia, nome);

CREATE POLICY blueprint_opening_type_catalogo_read ON public.blueprint_opening_types
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_opening_type_catalogo_insert ON public.blueprint_opening_types
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_opening_type_catalogo_update ON public.blueprint_opening_types
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_opening_type_catalogo_delete ON public.blueprint_opening_types
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

CREATE POLICY blueprint_element_type_catalogo_read ON public.blueprint_element_types
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_element_type_catalogo_insert ON public.blueprint_element_types
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_element_type_catalogo_update ON public.blueprint_element_types
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_element_type_catalogo_delete ON public.blueprint_element_types
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

COMMENT ON TABLE public.blueprint_opening_types IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';
COMMENT ON TABLE public.blueprint_element_types IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';

NOTIFY pgrst, 'reload schema';
COMMIT;
