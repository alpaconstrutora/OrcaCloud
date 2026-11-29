/**
 * Trava do texto da migration do gerenciamento do tour (T8 de docs/planos/2026-11-28-tour-virtual.md, 28/11/2026):
 * quem publicou e quando, só nas linhas que mudam; os arquivos órfãos achados com as policies de quem chama e sem
 * pegar pedido em andamento (o trabalhador sobe os arquivos antes de gravar as linhas).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SQL = readFileSync(path.join(process.cwd(), 'supabase', 'migrations', 'aplicar_20271128997000_tour_gerenciar.sql'), 'utf8');

function definicao(nome: string): { atributos: string; corpo: string } {
  const ini = SQL.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  expect(ini, `função ${nome} existe`).toBeGreaterThan(-1);
  const tag = SQL.slice(ini).match(/\bAS\s+(\$[A-Za-z_]*\$)/)![1];
  const abre = SQL.indexOf(tag, ini);
  return { atributos: SQL.slice(ini, abre), corpo: SQL.slice(abre + tag.length, SQL.indexOf(tag, abre + tag.length)) };
}

describe('migration do gerenciamento do tour', () => {
  it('publicar grava quem e quando só onde a situação muda, e continua INVOKER sem anon', () => {
    const { atributos, corpo } = definicao('fn_tour_publicar');
    expect(atributos).toContain('SECURITY INVOKER');
    expect(corpo).toContain('AND d.publicado IS DISTINCT FROM (d.id = ANY (v_ids));');
    expect(corpo).toContain('WHERE m.id = s.id AND m.publicado IS DISTINCT FROM s.novo;');
    expect(corpo.match(/publicado_alterado_por = auth\.uid\(\), publicado_alterado_por_nome = v_nome, publicado_alterado_em = NOW\(\)/g)).toHaveLength(2);
    expect(corpo).toMatch(/IF v_n > 0 THEN\s+DELETE FROM public\.empreendimento_tipologia_decorado/);
    expect(SQL).toContain('REVOKE EXECUTE ON FUNCTION public.fn_tour_publicar(UUID, UUID[]) FROM PUBLIC, anon;');
  });

  it('órfãos: INVOKER, só a pasta do tour do empreendimento, sem linha, fora de pedido em andamento, sem anon', () => {
    const { atributos, corpo } = definicao('fn_tour_arquivos_orfaos');
    expect(atributos).toContain('SECURITY INVOKER');
    expect(atributos).not.toContain('SECURITY DEFINER');
    expect(corpo).toContain("o.name LIKE e.organization_id::text || '/' || e.id::text || '/decorado/tour/%'");
    expect(corpo).toContain('NOT EXISTS (SELECT 1 FROM public.empreendimento_tipologia_decorado d WHERE d.imagem_path = o.name)');
    expect(corpo).toMatch(/p\.status IN \('NA_FILA', 'GERANDO'\) AND p\.id::text = split_part\(o\.name, '\/', 5\)/);
    expect(SQL).toContain('REVOKE EXECUTE ON FUNCTION public.fn_tour_arquivos_orfaos(UUID) FROM PUBLIC, anon;');
  });

  it('a conferência embutida continua recusando leitor sem publicado, com a única exceção nomeada', () => {
    expect(SQL).toMatch(/AND p\.prosrc NOT ILIKE '%publicado%'\s+AND p\.proname <> 'fn_tour_arquivos_orfaos';/);
  });
});
