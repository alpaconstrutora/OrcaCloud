-- CATÁLOGO DA FERRAMENTA, 2ª entrega (18/12/2026). Plano: docs/planos/2026-12-18-catalogo-da-ferramenta.md
--
-- Tipos de ambiente, tabelas personalizadas, modelos de vista, kits de inserção, definições de parâmetro e regras de
-- legislação passam a ser um cadastro só, sem organização (a 1ª entrega fez o mesmo com os modelos de componente).
--
-- ⚠️ Aplicar logo DEPOIS de a versão nova do site entrar no ar. Ela lê com ou sem a coluna; a anterior filtra por ela.
--
-- Tipos de ambiente: o desenho guarda o id do tipo. Entre repetidos fica o mais citado nos rascunhos e versões, e o id
-- dos que saem vai para `ids_unidos` da linha que fica. Nenhum desenho é regravado.
--
-- Segurança (REGRA #7): quem está logado lê; só public.is_superadmin() cria, edita e apaga. Nada para anon. Nenhuma
-- função nova. A cópia de segurança fica em backup_interno, fora da API e sem acesso para anon/authenticated.
--
-- Desfazer: recriar organization_id, as únicas e as policies *_org* de cada tabela e voltar as linhas de
-- backup_interno.<tabela>_20271218.

BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE
  public.blueprint_usos_de_ambiente,
  public.blueprint_table_definitions,
  public.blueprint_view_templates,
  public.blueprint_kits_de_insercao,
  public.blueprint_parameter_definitions,
  public.blueprint_rule_sets
  IN ACCESS EXCLUSIVE MODE;

-- Nas demais tabelas não há repetição. Aborta se aparecer alguma até aqui: não há cópia "certa" a escolher sozinho.
DO $$
DECLARE repetidos text;
BEGIN
  SELECT string_agg(item, ', ') INTO repetidos FROM (
    SELECT 'tabela ' || nome AS item FROM public.blueprint_table_definitions GROUP BY nome HAVING count(*) > 1
    UNION ALL SELECT 'vista ' || nome FROM public.blueprint_view_templates GROUP BY nome HAVING count(*) > 1
    UNION ALL SELECT 'kit ' || nome FROM public.blueprint_kits_de_insercao GROUP BY disciplina, tipo, nome HAVING count(*) > 1
    UNION ALL SELECT 'parâmetro ' || chave FROM public.blueprint_parameter_definitions GROUP BY chave HAVING count(*) > 1
    UNION ALL SELECT 'regras ' || nome FROM public.blueprint_rule_sets GROUP BY nome HAVING count(*) > 1
    UNION ALL SELECT 'tipo de ambiente ' || min(rotulo) FROM public.blueprint_usos_de_ambiente
      GROUP BY lower(rotulo) HAVING count(DISTINCT (base, padrao, oculto)) > 1
    UNION ALL SELECT 'uso padrão ' || base FROM public.blueprint_usos_de_ambiente WHERE padrao
      GROUP BY base HAVING count(*) > 1
  ) d;
  IF repetidos IS NOT NULL THEN
    RAISE EXCEPTION 'Cadastros repetidos entre organizações: %', repetidos;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS backup_interno;
REVOKE ALL ON SCHEMA backup_interno FROM PUBLIC, anon, authenticated;
CREATE TABLE backup_interno.blueprint_usos_de_ambiente_20271218 AS TABLE public.blueprint_usos_de_ambiente;
CREATE TABLE backup_interno.blueprint_table_definitions_20271218 AS TABLE public.blueprint_table_definitions;
CREATE TABLE backup_interno.blueprint_view_templates_20271218 AS TABLE public.blueprint_view_templates;
CREATE TABLE backup_interno.blueprint_kits_de_insercao_20271218 AS TABLE public.blueprint_kits_de_insercao;
CREATE TABLE backup_interno.blueprint_parameter_definitions_20271218 AS TABLE public.blueprint_parameter_definitions;
CREATE TABLE backup_interno.blueprint_rule_sets_20271218 AS TABLE public.blueprint_rule_sets;
REVOKE ALL ON ALL TABLES IN SCHEMA backup_interno FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS blueprint_uso_org_select ON public.blueprint_usos_de_ambiente;
DROP POLICY IF EXISTS blueprint_uso_org_insert ON public.blueprint_usos_de_ambiente;
DROP POLICY IF EXISTS blueprint_uso_org_update ON public.blueprint_usos_de_ambiente;
DROP POLICY IF EXISTS blueprint_uso_org_delete ON public.blueprint_usos_de_ambiente;
DROP POLICY IF EXISTS blueprint_table_definitions_org ON public.blueprint_table_definitions;
DROP POLICY IF EXISTS blueprint_view_templates_org ON public.blueprint_view_templates;
DROP POLICY IF EXISTS blueprint_kit_org_read ON public.blueprint_kits_de_insercao;
DROP POLICY IF EXISTS blueprint_kit_org_insert ON public.blueprint_kits_de_insercao;
DROP POLICY IF EXISTS blueprint_kit_org_update ON public.blueprint_kits_de_insercao;
DROP POLICY IF EXISTS blueprint_kit_org_delete ON public.blueprint_kits_de_insercao;
DROP POLICY IF EXISTS blueprint_parameter_definition_org_read ON public.blueprint_parameter_definitions;
DROP POLICY IF EXISTS blueprint_parameter_definition_org_insert ON public.blueprint_parameter_definitions;
DROP POLICY IF EXISTS blueprint_parameter_definition_org_update ON public.blueprint_parameter_definitions;
DROP POLICY IF EXISTS blueprint_parameter_definition_org_delete ON public.blueprint_parameter_definitions;
DROP POLICY IF EXISTS blueprint_rule_set_org_read ON public.blueprint_rule_sets;
DROP POLICY IF EXISTS blueprint_rule_set_org_insert ON public.blueprint_rule_sets;
DROP POLICY IF EXISTS blueprint_rule_set_org_update ON public.blueprint_rule_sets;
DROP POLICY IF EXISTS blueprint_rule_set_org_delete ON public.blueprint_rule_sets;

-- Tipos de ambiente: fica o mais citado (empate: o mais antigo) e guarda os ids dos que saem.
ALTER TABLE public.blueprint_usos_de_ambiente ADD COLUMN ids_unidos uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.blueprint_usos_de_ambiente.ids_unidos IS
  'Ids de tipos repetidos que viraram este (18/12/2026): a etiqueta do desenho que os guarda continua valendo.';
WITH citados AS (
  SELECT m[1]::uuid AS id, count(*) AS n FROM (
    SELECT draft_payload::text AS t FROM public.blueprint_branches
    UNION ALL SELECT payload::text FROM public.blueprint_snapshots
  ) d, regexp_matches(d.t, '"usoDoCatalogo": ?"([0-9a-f-]{36})"', 'g') AS m GROUP BY 1
), ordem AS (
  SELECT u.id, first_value(u.id) OVER w AS fica
    FROM public.blueprint_usos_de_ambiente u LEFT JOIN citados c USING (id)
  WINDOW w AS (PARTITION BY lower(u.rotulo) ORDER BY coalesce(c.n, 0) DESC, u.created_at, u.id)
), unidos AS (
  SELECT fica, array_agg(id) AS ids FROM ordem WHERE id <> fica GROUP BY fica
)
UPDATE public.blueprint_usos_de_ambiente u SET ids_unidos = unidos.ids FROM unidos WHERE u.id = unidos.fica;
DELETE FROM public.blueprint_usos_de_ambiente u
 WHERE EXISTS (SELECT 1 FROM public.blueprint_usos_de_ambiente f WHERE u.id = ANY (f.ids_unidos));

-- Leva junto a FK, as únicas e os índices que citam a organização.
ALTER TABLE public.blueprint_usos_de_ambiente DROP COLUMN organization_id;
ALTER TABLE public.blueprint_table_definitions DROP COLUMN organization_id;
ALTER TABLE public.blueprint_view_templates DROP COLUMN organization_id;
ALTER TABLE public.blueprint_kits_de_insercao DROP COLUMN organization_id;
ALTER TABLE public.blueprint_parameter_definitions DROP COLUMN organization_id;
ALTER TABLE public.blueprint_rule_sets DROP COLUMN organization_id;
CREATE UNIQUE INDEX uq_blueprint_uso_rotulo ON public.blueprint_usos_de_ambiente (lower(rotulo));
CREATE UNIQUE INDEX uq_blueprint_uso_padrao ON public.blueprint_usos_de_ambiente (base) WHERE padrao;
ALTER TABLE public.blueprint_table_definitions ADD CONSTRAINT blueprint_table_definitions_nome_key UNIQUE (nome);
ALTER TABLE public.blueprint_view_templates ADD CONSTRAINT blueprint_view_templates_nome_key UNIQUE (nome);
ALTER TABLE public.blueprint_kits_de_insercao ADD CONSTRAINT blueprint_kit_unico UNIQUE (disciplina, tipo, nome);
ALTER TABLE public.blueprint_parameter_definitions ADD CONSTRAINT blueprint_parameter_definition_unique UNIQUE (chave);
ALTER TABLE public.blueprint_rule_sets ADD CONSTRAINT blueprint_rule_set_unique UNIQUE (nome);

CREATE POLICY blueprint_uso_catalogo_read ON public.blueprint_usos_de_ambiente
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_uso_catalogo_insert ON public.blueprint_usos_de_ambiente
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_uso_catalogo_update ON public.blueprint_usos_de_ambiente
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_uso_catalogo_delete ON public.blueprint_usos_de_ambiente
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

CREATE POLICY blueprint_table_definition_catalogo_read ON public.blueprint_table_definitions
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_table_definition_catalogo_insert ON public.blueprint_table_definitions
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_table_definition_catalogo_update ON public.blueprint_table_definitions
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_table_definition_catalogo_delete ON public.blueprint_table_definitions
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

CREATE POLICY blueprint_view_template_catalogo_read ON public.blueprint_view_templates
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_view_template_catalogo_insert ON public.blueprint_view_templates
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_view_template_catalogo_update ON public.blueprint_view_templates
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_view_template_catalogo_delete ON public.blueprint_view_templates
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

CREATE POLICY blueprint_kit_catalogo_read ON public.blueprint_kits_de_insercao
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_kit_catalogo_insert ON public.blueprint_kits_de_insercao
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_kit_catalogo_update ON public.blueprint_kits_de_insercao
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_kit_catalogo_delete ON public.blueprint_kits_de_insercao
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

CREATE POLICY blueprint_parameter_definition_catalogo_read ON public.blueprint_parameter_definitions
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_parameter_definition_catalogo_insert ON public.blueprint_parameter_definitions
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_parameter_definition_catalogo_update ON public.blueprint_parameter_definitions
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_parameter_definition_catalogo_delete ON public.blueprint_parameter_definitions
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

CREATE POLICY blueprint_rule_set_catalogo_read ON public.blueprint_rule_sets
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY blueprint_rule_set_catalogo_insert ON public.blueprint_rule_sets
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_rule_set_catalogo_update ON public.blueprint_rule_sets
  FOR UPDATE TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()));
CREATE POLICY blueprint_rule_set_catalogo_delete ON public.blueprint_rule_sets
  FOR DELETE TO authenticated USING ((SELECT public.is_superadmin()));

COMMENT ON TABLE public.blueprint_usos_de_ambiente IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';
COMMENT ON TABLE public.blueprint_table_definitions IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';
COMMENT ON TABLE public.blueprint_view_templates IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';
COMMENT ON TABLE public.blueprint_kits_de_insercao IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';
COMMENT ON TABLE public.blueprint_parameter_definitions IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';
COMMENT ON TABLE public.blueprint_rule_sets IS 'Catálogo da ferramenta: um só para todas as organizações (REGRA #5, 18/12/2026).';

NOTIFY pgrst, 'reload schema';
COMMIT;
