/**
 * TRAVA DE TEXTO da migration da P1 (docs/planos/2026-12-11-planta-inteligente-no-espelho.md), já aplicada em produção
 * (11/12/2026): as colunas da planta gerada pela Planta, as regras que separam a enviada à mão da gerada, o objeto da
 * planta nas duas funções do Espelho (sem caminho de arquivo nem assinatura para os portais) e a ACL repetida.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271211200000_planta_da_planta_no_espelho.sql'), 'utf8');
const corpo = (nome: string) => {
  const i = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  expect(i).toBeGreaterThan(-1);
  return sql.slice(i, sql.indexOf('REVOKE ALL ON FUNCTION', i));
};

describe('migration da planta gerada pela Planta (trava de texto)', () => {
  it('as colunas novas, com a enviada à mão como padrão', () => {
    for (const c of ['tecnica_url text', 'tecnica_path text', 'com_medidas_url text', 'com_medidas_path text', 'planta_assinatura text']) expect(sql).toContain(`ADD COLUMN IF NOT EXISTS ${c}`);
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS pinos jsonb NOT NULL DEFAULT '[]'::jsonb");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'ENVIADA'/);
    expect(sql).toMatch(/planta_estudo_id uuid REFERENCES public\.blueprint_studies\(id\) ON DELETE SET NULL/);
  });

  it('a enviada à mão não carrega estilo, pino nem procedência; estilo vem inteiro (url com path); até 60 pinos', () => {
    expect(sql).toContain("CHECK (origem IN ('ENVIADA', 'PLANTA'))");
    expect(sql).toMatch(/CHECK \(origem = 'PLANTA' OR \(planta_assinatura IS NULL AND planta_estudo_id IS NULL AND tecnica_url IS NULL\s+AND tecnica_path IS NULL AND com_medidas_url IS NULL AND com_medidas_path IS NULL AND pinos = '\[\]'::jsonb\)\)/);
    expect(sql).toContain('CHECK ((tecnica_url IS NULL) = (tecnica_path IS NULL) AND (com_medidas_url IS NULL) = (com_medidas_path IS NULL))');
    expect(sql).toContain("CHECK (jsonb_typeof(pinos) = 'array' AND jsonb_array_length(pinos) <= 60)");
  });

  it('as duas funções entregam origem, estilos e pinos — e nunca o caminho do arquivo nem a assinatura', () => {
    for (const f of ['fn_broker_portal_get_espelho', 'fn_espelho_de_vendas_das_obras']) {
      const c = corpo(f);
      for (const chave of ["'origem', pl.origem", "'tecnica_url', pl.tecnica_url", "'com_medidas_url', pl.com_medidas_url", "'pinos', pl.pinos"]) expect(c).toContain(chave);
      expect(c).not.toMatch(/pl\.(tecnica_path|com_medidas_path|imagem_path|planta_assinatura|planta_estudo_id)/);
      // O que já estava lá continua: o decorado só publicado, o entorno e o lazer.
      expect(c).toContain('WHERE dc.publicado');
      expect(c).toContain("'espelho_entorno'");
      expect(c).toContain("'mapa_do_lazer'");
    }
  });

  it('a ACL de hoje, repetida: get_espelho para o link (anon); das_obras só service_role', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_broker_portal_get_espelho(text) FROM PUBLIC;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(text) TO anon, authenticated, service_role;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) TO service_role;');
  });
});
