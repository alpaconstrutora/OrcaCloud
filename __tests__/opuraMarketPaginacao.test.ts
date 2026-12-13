/**
 * ÒPURA Market — a praça vem INTEIRA, não as 1000 primeiras linhas. Até
 * 13/12/2026 `listListings` fazia um select sem página: o PostgREST corta em
 * 1000 sem erro, e a praça tinha 810 anúncios crescendo a cada importação.
 * `anunciosNoRaio` tinha `.limit(500)` sem ordem (subconjunto arbitrário).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const estado = vi.hoisted(() => ({ total: 0, ranges: [] as [number, number][], ordenou: false, deleteIn: [] as string[][] }));

vi.mock('../lib/supabase', () => {
  const linha = (i: number) => ({
    id: `l-${String(i).padStart(5, '0')}`, city_id: 'c1', neighborhood_id: null, source: 'Sul Minas', property_type: 'Casa',
    price: 100000, price_per_m2: 1000, area_private: 100, listing_status: 'active', latitude: -22.6, longitude: -46.05,
    captured_at: '2026-12-01T00:00:00Z', last_seen_at: '2026-12-12T00:00:00Z', created_at: '2026-12-01T00:00:00Z',
  });
  const consulta = () => {
    let de = 0, ate = estado.total - 1;
    let apagar: string[] | null = null;
    const q: Record<string, unknown> = {
      select: () => q, eq: () => q, is: () => q, gte: () => q, lte: () => q,
      limit: (n: number) => { ate = Math.min(ate, n - 1); return q; },
      order: () => { estado.ordenou = true; return q; },
      delete: () => { apagar = []; return q; },
      in: (_c: string, ids: string[]) => { if (apagar) { apagar = ids; estado.deleteIn.push(ids); } return q; },
      range: (a: number, b: number) => { de = a; ate = b; estado.ranges.push([a, b]); return q; },
      then: (res: (v: unknown) => unknown) => {
        if (apagar) return Promise.resolve({ data: apagar.slice(0, 1).map(id => ({ id })), error: null }).then(res);
        const fim = Math.min(ate, estado.total - 1, de + 999);
        const data = [];
        for (let i = de; i <= fim; i++) data.push(linha(i));
        return Promise.resolve({ data, error: null }).then(res);
      },
    };
    return q;
  };
  return { supabase: { from: () => consulta() }, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'x' };
});

import { opuraMarketService } from '../services/opuraMarketService';

beforeEach(() => { estado.ranges = []; estado.ordenou = false; estado.deleteIn = []; });

describe('ÒPURA Market — paginação dos anúncios', () => {
  it('1.005 anúncios na praça voltam todos, em 2 páginas ordenadas', async () => {
    estado.total = 1005;
    const r = await opuraMarketService.listListings('c1');
    expect(r).toHaveLength(1005);
    expect(new Set(r.map(l => l.id)).size).toBe(1005);
    expect(estado.ranges).toEqual([[0, 999], [1000, 1999]]);
    expect(estado.ordenou).toBe(true);
  });

  it('saídas do ar também paginam', async () => {
    estado.total = 1200;
    expect(await opuraMarketService.listarSaidasDoAr('c1', new Date('2026-07-01'))).toHaveLength(1200);
  });

  it('anúncios do raio não param mais em 500', async () => {
    estado.total = 700;
    const r = await opuraMarketService.anunciosNoRaio({ latitude: -22.6, longitude: -46.05 }, 1000);
    expect(r).toHaveLength(700);
  });
});

describe('ÒPURA Market — exclusão em lote', () => {
  it('conta o que o banco de fato apagou (a RLS recusa em silêncio)', async () => {
    // O mock apaga só o 1º de cada lote: 250 pedidos em 3 lotes → 3 apagados.
    const ids = Array.from({ length: 250 }, (_, i) => `x${i}`);
    expect(await opuraMarketService.excluirAnuncios(ids)).toBe(3);
    expect(estado.deleteIn.map(l => l.length)).toEqual([100, 100, 50]);
  });
});
