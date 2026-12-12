/**
 * TRAVA DE TEXTO da migration da P1b (docs/planos/2026-12-11-planta-inteligente-no-espelho.md), já aplicada em produção
 * (12/12/2026): as colunas da humanizada externa, as regras que as prendem à planta gerada pela Planta, os dois campos
 * novos nas duas funções do Espelho (o alinhamento NUNCA vai aos portais) e a ACL de hoje repetida.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/aplicar_20271212200000_planta_humanizada_externa.sql'), 'utf8');
const corpo = (nome: string) => {
  const i = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  expect(i).toBeGreaterThan(-1);
  return sql.slice(i, sql.indexOf('REVOKE ALL ON FUNCTION', i));
};

describe('migration da humanizada externa (trava de texto)', () => {
  it('as colunas novas, com padrões que não mudam planta nenhuma', () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS humanizada_externa boolean NOT NULL DEFAULT false');
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS pinos_humanizada jsonb NOT NULL DEFAULT '[]'::jsonb");
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS humanizada_alinhamento jsonb;');
  });

  it('a externa só na gerada pela Planta; pinos e alinhamento só com a externa; até 60 pinos', () => {
    expect(sql).toMatch(/CHECK \(\(origem = 'PLANTA' OR NOT humanizada_externa\)\s+AND \(humanizada_externa OR \(pinos_humanizada = '\[\]'::jsonb AND humanizada_alinhamento IS NULL\)\)\)/);
    expect(sql).toContain("CHECK (jsonb_typeof(pinos_humanizada) = 'array' AND jsonb_array_length(pinos_humanizada) <= 60)");
    expect(sql).toContain("CHECK (humanizada_alinhamento IS NULL OR jsonb_typeof(humanizada_alinhamento) = 'object')");
  });

  it('as duas funções entregam a externa e os pinos dela — e nunca o alinhamento nem caminho de arquivo', () => {
    for (const f of ['fn_broker_portal_get_espelho', 'fn_espelho_de_vendas_das_obras']) {
      const c = corpo(f);
      for (const chave of ["'humanizada_externa', pl.humanizada_externa", "'pinos_humanizada', pl.pinos_humanizada", "'pinos', pl.pinos", "'tecnica_url', pl.tecnica_url"]) expect(c).toContain(chave);
      expect(c).not.toMatch(/pl\.(humanizada_alinhamento|tecnica_path|com_medidas_path|imagem_path|planta_assinatura|planta_estudo_id)/);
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
