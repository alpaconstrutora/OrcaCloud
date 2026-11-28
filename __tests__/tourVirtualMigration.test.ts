/**
 * Trava do texto da migration do tour virtual (T2 de docs/planos/2026-11-28-tour-virtual.md).
 *
 * O CI não tem credencial do banco: o que dá para provar aqui é que o SQL diz o que a REGRA #7 exige — RPC do
 * trabalhador com a autorização DENTRO e REVOKE de PUBLIC/anon, tabela de trabalhadores fechada para a API, status
 * da fila que o cliente não escolhe, gravação no bucket só na pasta do pedido — e que o decorado da F8 só ganhou
 * valores (a ficha de hoje lê CORTE/AMBIENTE e ignora o resto).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SQL = readFileSync(
  path.join(process.cwd(), 'supabase', 'migrations', 'aplicar_20271128970000_tour_virtual.sql'),
  'utf8',
);

/** O corpo de uma função pelo nome (do CREATE até o delimitador de fechamento). */
function corpo(nome: string): string {
  const ini = SQL.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  expect(ini, `função ${nome} existe`).toBeGreaterThan(-1);
  const tag = SQL.slice(ini).match(/AS\s+(\$[A-Za-z]*\$)/)![1];
  const abre = SQL.indexOf(tag, ini);
  return SQL.slice(abre + tag.length, SQL.indexOf(tag, abre + tag.length));
}

describe('migration do tour virtual', () => {
  it.each(['fn_tour_pegar_pedido', 'fn_tour_concluir_pedido', 'fn_tour_falhar_pedido'])(
    '%s confere o trabalhador por dentro e não é executável por anon',
    (fn) => {
      expect(corpo(fn)).toContain('PERFORM public._tour_exige_trabalhador();');
      expect(SQL).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon;`));
      expect(SQL).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO authenticated;`));
    },
  );

  it('o portão do trabalhador e o gatilho da fila não são chamáveis pela API', () => {
    expect(SQL).toContain('REVOKE EXECUTE ON FUNCTION public._tour_exige_trabalhador() FROM PUBLIC, anon, authenticated;');
    expect(SQL).toContain('REVOKE EXECUTE ON FUNCTION public.tg_tour_virtual_pedido_org() FROM PUBLIC, anon, authenticated;');
    expect(corpo('_tour_exige_trabalhador')).toMatch(/t\.user_id = auth\.uid\(\) AND t\.ativo/);
  });

  it('tabela de trabalhadores sem policy e sem privilégio para a API', () => {
    expect(SQL).toContain('REVOKE ALL ON TABLE public.tour_virtual_trabalhadores FROM PUBLIC, anon, authenticated;');
    expect(SQL).not.toMatch(/CREATE POLICY [^;]+ ON public\.tour_virtual_trabalhadores/);
  });

  it('a fila: membro lê/pede/cancela; status nunca vem do cliente; sem UPDATE nem TRUNCATE', () => {
    expect(SQL).toContain('GRANT SELECT, INSERT, DELETE ON TABLE public.tour_virtual_pedidos TO authenticated;');
    expect(SQL).not.toMatch(/GRANT[^;]*(UPDATE|TRUNCATE|ALL)[^;]*tour_virtual_pedidos/);
    for (const pol of ['tour_pedidos_membro_le', 'tour_pedidos_membro_pede', 'tour_pedidos_membro_cancela']) {
      const def = SQL.slice(SQL.indexOf(`CREATE POLICY ${pol}`)).split(';')[0];
      expect(def, pol).toContain('organization_id IN (SELECT public.minhas_orgs_membro())');
    }
    const gatilho = corpo('tg_tour_virtual_pedido_org');
    expect(gatilho).toContain("NEW.status := 'NA_FILA';");
    expect(gatilho).toContain('NEW.organization_id := v_org;');
    expect(gatilho).toMatch(/s\.organization_id = v_org/);
  });

  it('concluir só aceita arquivo dentro da pasta do pedido e troca só as linhas TOUR', () => {
    const c = corpo('fn_tour_concluir_pedido');
    expect(c).toMatch(/trabalhador_id IS DISTINCT FROM auth\.uid\(\)/);
    expect(c).toContain("LIKE v_pasta || '%'");
    expect(c).toContain("position('..' IN v_it->>'imagem_path') > 0");
    expect(c).toMatch(/DELETE FROM public\.empreendimento_tipologia_decorado[\s\S]*AND origem = 'TOUR';/);
  });

  it('o bucket: só a pasta do pedido GERANDO deste trabalhador, e passa a aceitar mp4', () => {
    const g = corpo('fn_tour_pode_gravar');
    expect(g).toContain("p.status = 'GERANDO'");
    expect(g).toContain('p.trabalhador_id = auth.uid()');
    expect(g).toContain("'/decorado/tour/' || p.id || '/%'");
    expect(SQL).toMatch(/CREATE POLICY "empreendimento_midia_tour_trabalhador_sobe" ON storage\.objects\s+FOR INSERT TO authenticated\s+WITH CHECK \(bucket_id = 'empreendimento-midia' AND public\.fn_tour_pode_gravar\(name\)\);/);
    expect(SQL).toContain("ARRAY['video/mp4']");
  });

  it('o decorado só GANHA valores: os da F8 continuam valendo', () => {
    expect(SQL).toContain("CHECK (papel IN ('CORTE', 'AMBIENTE', 'MAQUETE', 'PASSEIO'))");
    expect(SQL).toContain("CHECK (origem IN ('ENVIADA', 'PLANTA', 'TOUR'))");
    expect(SQL).toContain("(origem = 'ENVIADA' AND papel IN ('CORTE', 'AMBIENTE'))");
    expect(SQL).toContain("(origem = 'PLANTA' AND papel = 'CORTE')");
    expect(SQL).toContain("(origem = 'TOUR' AND papel IN ('AMBIENTE', 'MAQUETE', 'PASSEIO'))");
    // As funções dos portais NÃO são reescritas nesta migration.
    expect(SQL).not.toMatch(/FUNCTION public\.fn_broker_portal_get_espelho|FUNCTION public\.fn_espelho_de_vendas_das_obras/);
  });
});
