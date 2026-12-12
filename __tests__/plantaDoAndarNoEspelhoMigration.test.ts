/**
 * TRAVA DE TEXTO da migration da P2 (docs/planos/2026-12-11-planta-inteligente-no-espelho.md): as duas colunas da
 * planta do andar na torre, a forma presa por CHECK, as duas funções do Espelho entregando-as SEM arquivos, assinatura
 * e estudo — e sem perder nada da P1/P1b (plantas com estilos, pinos e humanizada externa) — e a ACL de hoje repetida.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ler = (nome: string) => readFileSync(path.join(process.cwd(), 'supabase/migrations', nome), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('aplicar_20271212400000_planta_do_andar_no_espelho.sql');
const anterior = ler('aplicar_20271212200000_planta_humanizada_externa.sql');
const corpo = (texto: string, nome: string) => {
  const i = texto.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  expect(i).toBeGreaterThan(-1);
  return texto.slice(i, texto.indexOf('REVOKE ALL ON FUNCTION', i));
};
// As chaves do objeto (a chave tirada com `- 'x'` não conta).
const chaves = (texto: string) => [...texto.matchAll(/(?<!- )'([a-z_]+)'\s*,/g)].map((m) => m[1]);

describe('migration da planta do andar (trava de texto)', () => {
  it('as duas colunas na torre, sem padrão (null = sem planta)', () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS espelho_planta jsonb,');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS espelho_planta_em timestamptz;');
  });

  it('a forma presa: objeto da versão 1 com a lista de pavimentos, até 2 MB; a data anda junto', () => {
    expect(sql).toMatch(/CHECK \(espelho_planta IS NULL\s+OR \(jsonb_typeof\(espelho_planta\) = 'object'\s+AND espelho_planta ->> 'versao' = '1'\s+AND jsonb_typeof\(espelho_planta -> 'pavimentos'\) = 'array'\s+AND octet_length\(espelho_planta::text\) <= 2097152\)\)/);
    expect(sql).toContain('CHECK ((espelho_planta IS NULL) = (espelho_planta_em IS NULL))');
  });

  it('as duas funções entregam a planta do andar sem arquivos, assinatura nem estudo', () => {
    expect(corpo(sql, 'fn_broker_portal_get_espelho')).toContain("'espelho_planta', tw.espelho_planta - 'arquivos' - 'assinatura' - 'estudo_id',");
    expect(corpo(sql, 'fn_broker_portal_get_espelho')).toContain("'espelho_planta_em', tw.espelho_planta_em,");
    expect(corpo(sql, 'fn_espelho_de_vendas_das_obras')).toContain("'espelho_planta', t.espelho_planta - 'arquivos' - 'assinatura' - 'estudo_id',");
    expect(corpo(sql, 'fn_espelho_de_vendas_das_obras')).toContain('tw.espelho_planta, tw.espelho_planta_em,');
    // Nenhum outro uso cru da coluna (o que iria inteiro, com os caminhos, para o portal).
    expect(sql.match(/'espelho_planta', t?w?\.espelho_planta(?! -)/g)).toBeNull();
  });

  it('nada da P1/P1b se perde: cada função tem todas as chaves de antes, e só as duas novas a mais', () => {
    for (const f of ['fn_broker_portal_get_espelho', 'fn_espelho_de_vendas_das_obras']) {
      const antes = chaves(corpo(anterior, f));
      const depois = chaves(corpo(sql, f));
      for (const k of antes) expect(depois).toContain(k);
      expect([...new Set(depois.filter((k) => !antes.includes(k)))].sort()).toEqual(['espelho_planta', 'espelho_planta_em']);
      const c = corpo(sql, f);
      for (const k of ["'humanizada_externa', pl.humanizada_externa", "'pinos_humanizada', pl.pinos_humanizada", "'pinos', pl.pinos", "'tecnica_url', pl.tecnica_url", "'com_medidas_url', pl.com_medidas_url"]) expect(c).toContain(k);
      expect(c).toContain('WHERE dc.publicado');
    }
  });

  it('a ACL de hoje, repetida: get_espelho para o link (anon); das_obras só service_role', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_broker_portal_get_espelho(text) FROM PUBLIC;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_broker_portal_get_espelho(text) TO anon, authenticated, service_role;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) FROM PUBLIC, anon, authenticated;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.fn_espelho_de_vendas_das_obras(uuid, uuid[]) TO service_role;');
    expect(sql).not.toMatch(/CREATE POLICY/);
  });
});
