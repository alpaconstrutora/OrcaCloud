import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Qualidade SiAC — fase 3a, Task 2 (docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md):
// o núcleo do recebimento passa a gravar a ficha de verificação de material (FVM), a decisão do
// retido e as RPCs do painel e da lista de NC. Esta trava lê o TEXTO da migration (o CI não tem
// banco); a prova no banco é scripts/teste-recebimento-fvm.sql (BEGIN … ROLLBACK, sessão real).

const ARQUIVO = 'aplicar_20271204910000_qualidade_fase3a_nucleo.sql';
const SQL = readFileSync(path.join(process.cwd(), 'supabase', 'migrations', ARQUIVO), 'utf8');
const semComentarios = SQL.replace(/--.*$/gm, '');
const plano = semComentarios.replace(/\s+/g, ' ');

const NUCLEO_NOVO = '_recebimento_registrar_core(UUID, UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, JSONB, TEXT, JSONB)';
const NUCLEO_ANTIGO = '_recebimento_registrar_core(UUID, UUID, UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, JSONB, TEXT)';

describe('migration 20271204910000 — núcleo da fase 3a', () => {
  it('vem depois da estrutura (20271204900000) e exige que ela esteja aplicada', () => {
    expect(ARQUIVO.slice(8, 22) > '20271204900000').toBe(true);
    expect(plano).toMatch(/to_regclass\('public\.purchase_receipt_item_quality'\) IS NULL/);
    expect(plano).toMatch(/RAISE EXCEPTION 'Aplique antes aplicar_20271204900000/);
    expect(plano).toMatch(/SET lock_timeout = '3s'; BEGIN;/);
  });

  it('núcleo: DROP da assinatura antiga e p_nota no FIM com DEFAULT (a Edge antiga chama sem ele)', () => {
    expect(semComentarios).toContain(`DROP FUNCTION IF EXISTS public.${NUCLEO_ANTIGO};`);
    expect(plano).toMatch(/p_itens JSONB, p_divergencias JSONB, p_relatorio JSONB, p_origem TEXT, p_nota JSONB DEFAULT NULL\)/);
  });

  it('núcleo: só service_role executa (REVOKE de PUBLIC, anon e authenticated; nenhum GRANT a outro papel)', () => {
    expect(semComentarios).toContain(`REVOKE EXECUTE ON FUNCTION public.${NUCLEO_NOVO} FROM PUBLIC, anon, authenticated;`);
    expect(semComentarios).toContain(`GRANT  EXECUTE ON FUNCTION public.${NUCLEO_NOVO} TO service_role;`);
    const grants = semComentarios.match(/GRANT\s+EXECUTE ON FUNCTION public\._recebimento_registrar_core\([^)]*\) TO [^;]+;/g) ?? [];
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatch(/TO service_role;$/);
    for (const interno of ['_recebimento_abrir_de(UUID, UUID, BOOLEAN)', '_recebimento_saldo_do_pedido(uuid)']) {
      expect(semComentarios).toContain(`REVOKE EXECUTE ON FUNCTION public.${interno} FROM PUBLIC, anon, authenticated;`);
      expect(semComentarios).toContain(`GRANT  EXECUTE ON FUNCTION public.${interno} TO service_role;`);
    }
  });

  it('RPCs da tela: REVOKE de PUBLIC, anon e authenticated + GRANT só a authenticated, literais', () => {
    for (const rpc of [
      'quality_decidir_retido(uuid, text, text)',
      'quality_recebimentos_conferidos_do_sgq(uuid)',
      'quality_ncs_do_sgq(uuid)',
    ]) {
      expect(semComentarios).toContain(`REVOKE EXECUTE ON FUNCTION public.${rpc} FROM PUBLIC, anon, authenticated;`);
      expect(semComentarios).toContain(`GRANT  EXECUTE ON FUNCTION public.${rpc} TO authenticated;`);
    }
    expect(semComentarios).toContain('GRANT  EXECUTE ON FUNCTION public.recebimento_abrir(UUID) TO authenticated;');
    expect(semComentarios).toContain('GRANT  EXECUTE ON FUNCTION public.celular_recebimento_abrir(TEXT, UUID) TO anon, authenticated;');
  });

  it('toda função SECURITY DEFINER tem search_path fixo (public, pg_temp)', () => {
    const definer = semComentarios.match(/SECURITY DEFINER/g) ?? [];
    const comPath = semComentarios.match(/SECURITY DEFINER\s+SET search_path = public, pg_temp/g) ?? [];
    expect(definer.length).toBeGreaterThanOrEqual(7);
    expect(comPath).toHaveLength(definer.length);
    expect(semComentarios).not.toMatch(/CREATE POLICY/i);
  });

  it('reconferência da marca pelo ÍNDICE do item no pedido, com a chave controlledItemId', () => {
    expect(plano).toMatch(/v_po\.items -> v_idx ->> 'controlledItemId'/);
    expect(plano).toMatch(/v_idx := \(v_item ->> 'order_item_index'\)::integer/);
    expect(semComentarios).toContain("'Item marcado como material controlado no pedido:");
  });

  it('reenvio "já existia" volta ANTES de reconferir e gravar a FVM', () => {
    const reenvio = semComentarios.indexOf("RETURN jsonb_build_object('ja_existia', true");
    const fvm = semComentarios.indexOf('v_sgq      := public._qualidade_sgq_da_org(v_org)');
    const grava = semComentarios.indexOf('INSERT INTO public.purchase_receipt_item_quality');
    expect(reenvio).toBeGreaterThan(0);
    expect(fvm).toBeGreaterThan(reenvio);
    expect(grava).toBeGreaterThan(fvm);
  });

  it('link do celular recusa material com ficha com o motivo exato; NF obrigatória com ficha', () => {
    expect(semComentarios).toContain("IF p_origem = 'LINK' THEN");
    expect(semComentarios).toContain("RAISE EXCEPTION 'Confira este material pelo app logado ou no computador' USING ERRCODE = '23514';");
    expect(plano).toMatch(/IF v_com_ficha AND v_nota IS NULL AND NOT v_sem_nota THEN/);
    expect(semComentarios).toContain("RETURN public._recebimento_abrir_de(v_user, p_order, true);");
    expect(semComentarios).toContain("RETURN public._recebimento_abrir_de(auth.uid(), p_order, false);");
  });

  it('link: item marcado sem `qualidade` (o caminho real do celular) dá o motivo exato quando o material tem ficha', () => {
    const semLotes = semComentarios.indexOf('IF jsonb_array_length(v_lotes) = 0 THEN');
    const motivo = semComentarios.indexOf("RAISE EXCEPTION 'Confira este material pelo app logado ou no computador'", semLotes);
    const marcado = semComentarios.indexOf("RAISE EXCEPTION 'Item marcado como material controlado no pedido: confira", semLotes);
    expect(semLotes).toBeGreaterThan(0);
    expect(motivo).toBeGreaterThan(semLotes);
    expect(marcado).toBeGreaterThan(motivo);
    expect(plano).toMatch(/SELECT m\.checklist_template_id IS NOT NULL INTO v_tem_ficha FROM public\.quality_controlled_items m WHERE m\.id = v_marca;/);
    expect(semComentarios.match(/'Confira este material pelo app logado ou no computador'/g) ?? []).toHaveLength(2);
  });

  it('status × destino: retido pendente exige Parcial; devolvido fora de Parcial exige a divergência reprovado do item', () => {
    expect(plano).toMatch(/IF p_status IS DISTINCT FROM 'Parcial' AND EXISTS \(SELECT 1 FROM jsonb_array_elements\(v_lotes\) l WHERE l ->> 'destino' = 'retido'\) THEN/);
    expect(plano).toMatch(
      /IF p_status IS DISTINCT FROM 'Parcial' AND EXISTS \(SELECT 1 FROM jsonb_array_elements\(v_lotes\) l WHERE l ->> 'destino' = 'devolvido'\) AND NOT EXISTS \(SELECT 1 FROM jsonb_array_elements\(coalesce\(p_divergencias, '\[\]'::jsonb\)\) d WHERE d ->> 'issue' = 'reprovado'/,
    );
  });

  it('formato: posição negativa e ids fora do formato uuid → 23514; ids comparados como uuid, nunca como texto', () => {
    expect(plano).toMatch(/IF v_idx < 0 THEN RAISE EXCEPTION/);
    expect(semComentarios).toContain("coalesce(l ->> 'controlled_item_id', '') !~ v_uuid_re");
    expect(semComentarios).toContain("coalesce(r ->> 'checklist_item_id', '') !~ v_uuid_re");
    expect(semComentarios).not.toMatch(/ci\.id::text/);
    expect(semComentarios).not.toMatch(/count\(DISTINCT [lr] ->> /);
  });

  it('nota_sugerida: NF sem data de emissão vai para o fim', () => {
    expect(semComentarios).toContain('ORDER BY n.issue_date DESC NULLS LAST');
  });

  it('decisão do retido: superadmin decide (is_superadmin, como o painel); a permissão vale para os demais', () => {
    expect(semComentarios).toContain('v_super   boolean := public.is_superadmin();');
    expect(plano).toMatch(/IF NOT FOUND OR NOT \(v_super OR COALESCE\(v_org IN \(SELECT public\.minhas_orgs_membro\(\)\), false\)\) THEN/);
    expect(semComentarios).toContain("IF NOT v_super AND NOT public._qualidade_pode(v_mat_org, 'canReleaseQualitySystem') THEN");
  });

  it('NC de recebimento nasce pelo núcleo com o ator explícito em qualidade.ator', () => {
    expect(semComentarios).toContain("PERFORM set_config('qualidade.ator', p_ator::text, true);");
    expect(plano).toMatch(/INSERT INTO public\.non_conformances \(description, severity, receipt_quality_id\) VALUES \(btrim\(v_lote ->> 'problema'\), 'moderate', v_q_id\)/);
  });

  it('decisão do retido: permissão na org do material, uma vez só, via qualidade.via_rpc; saldo espelha lib/recebimento.ts', () => {
    expect(semComentarios).toContain("public._qualidade_pode(v_mat_org, 'canReleaseQualitySystem')");
    expect(semComentarios).toContain("IF v_q.destino IS DISTINCT FROM 'retido' THEN");
    expect(semComentarios).toContain("PERFORM set_config('qualidade.via_rpc', 'on', true);");
    expect(SQL).toMatch(/REGRA IRMÃ: lib\/recebimento\.ts/);
    expect(plano).toMatch(/NOT EXISTS \(SELECT 1 FROM public\._recebimento_saldo_do_pedido\(v_order\) s WHERE s\.saldo > 0\)/);
  });

  it('painel e lista de NC: membro do SGQ ou superadmin; filtro de SGQ ATUAL como na 140000', () => {
    const autoriza = plano.match(/IF NOT \(public\.is_superadmin\(\) OR COALESCE\(p_sgq IN \(SELECT public\.minhas_orgs_membro\(\)\), false\)\) THEN/g) ?? [];
    expect(autoriza).toHaveLength(2);
    expect(plano).toMatch(
      /AND COALESCE\(\(SELECT s\.sgq_organization_id FROM public\.quality_settings s WHERE s\.organization_id = q\.organization_id\), q\.organization_id\) = p_sgq/,
    );
    expect(plano).toMatch(
      /AND COALESCE\(\(SELECT s\.sgq_organization_id FROM public\.quality_settings s WHERE s\.organization_id = wo\.org_id\), wo\.org_id\) = p_sgq/,
    );
    const m = /quality_recebimentos_conferidos_do_sgq\(p_sgq uuid\)\s*RETURNS TABLE\s*\(([\s\S]*?)\)\s*LANGUAGE/i.exec(semComentarios);
    expect(m).not.toBeNull();
    const colunas = (m as RegExpExecArray)[1].split(',').map((c) => c.trim().replace(/\s+/g, ' '));
    expect(colunas).toEqual([
      'controlled_item_id uuid',
      'conferido_em timestamptz',
      'obra_em_andamento boolean',
      'aceito boolean',
    ]);
  });
});
