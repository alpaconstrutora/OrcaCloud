/**
 * Mover a planta de fundo de pavimento (13/12/2026) — o serviço.
 *
 * A prancha só ganhava pavimento ao ser importada (o ativo na hora). Mover
 * muda o `level_id` dela E o das medições traçadas nela: as medições são
 * listadas por pavimento e mostradas só com a prancha delas, então ficar para
 * trás as faria sumir das duas telas. Dados sintéticos.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown> & { id: string };
const estado: { tabelas: Record<string, Linha[]>; falhar: Set<string>; ordem: string[] } = {
  tabelas: {},
  falhar: new Set(),
  ordem: [],
};

vi.mock('../lib/supabase', () => {
  const construtor = (tabela: string) => {
    let patch: Record<string, unknown> | null = null;
    const filtros: Record<string, unknown> = {};
    const casam = () =>
      (estado.tabelas[tabela] ?? []).filter((l) => Object.entries(filtros).every(([c, v]) => l[c] === v));
    const aplicar = () => {
      if (!patch) return { data: casam(), error: null };
      estado.ordem.push(tabela);
      if (estado.falhar.has(tabela)) return { data: null, error: { message: `falhou ${tabela}` } };
      for (const l of casam()) Object.assign(l, patch);
      return { data: casam(), error: null };
    };
    const b: Record<string, unknown> = {};
    Object.assign(b, {
      update: (p: Record<string, unknown>) => {
        patch = p;
        return b;
      },
      select: () => b,
      eq: (c: string, v: unknown) => {
        filtros[c] = v;
        return b;
      },
      single: () => {
        const r = aplicar();
        return Promise.resolve(r.error ? r : { data: (r.data as Linha[])[0] ?? null, error: null });
      },
      then: (ok: (v: unknown) => unknown) => ok(aplicar()),
    });
    return b;
  };
  return { supabase: { from: (t: string) => construtor(t) } };
});

beforeEach(() => {
  estado.tabelas = {
    blueprint_underlays: [
      { id: 'u1', level_id: 'lvl_0001' },
      { id: 'u2', level_id: 'lvl_0001' },
    ],
    blueprint_measurements: [
      { id: 'm1', level_id: 'lvl_0001', underlay_id: 'u1' },
      { id: 'm2', level_id: 'lvl_0001', underlay_id: 'u1' },
      { id: 'm3', level_id: 'lvl_0001', underlay_id: 'u2' },
      { id: 'm4', level_id: 'lvl_0001', underlay_id: null },
    ],
  };
  estado.falhar = new Set();
  estado.ordem = [];
});

describe('moverUnderlay', () => {
  it('a prancha e as medições traçadas NELA vão para o pavimento novo', async () => {
    const { moverUnderlay } = await import('../services/blueprintUnderlayService');
    const salvo = await moverUnderlay('u1', 'lvl_0009', 3);
    expect(salvo.level_id).toBe('lvl_0009');
    // entra por ÚLTIMO no pavimento novo: a que já aparecia lá continua aparecendo
    expect(salvo.ordem).toBe(3);
    const nivelDe = (t: string, id: string) => estado.tabelas[t].find((l) => l.id === id)?.level_id;
    expect(nivelDe('blueprint_underlays', 'u1')).toBe('lvl_0009');
    expect(nivelDe('blueprint_measurements', 'm1')).toBe('lvl_0009');
    expect(nivelDe('blueprint_measurements', 'm2')).toBe('lvl_0009');
  });

  it('a outra prancha, as medições dela e as soltas (sem prancha) não mudam', async () => {
    const { moverUnderlay } = await import('../services/blueprintUnderlayService');
    await moverUnderlay('u1', 'lvl_0009', 0);
    const nivelDe = (t: string, id: string) => estado.tabelas[t].find((l) => l.id === id)?.level_id;
    expect(nivelDe('blueprint_underlays', 'u2')).toBe('lvl_0001');
    expect(nivelDe('blueprint_measurements', 'm3')).toBe('lvl_0001');
    expect(nivelDe('blueprint_measurements', 'm4')).toBe('lvl_0001');
  });

  it('medições PRIMEIRO, prancha depois: a falha na prancha é lançada e repetir refaz as duas', async () => {
    const { moverUnderlay } = await import('../services/blueprintUnderlayService');
    estado.falhar.add('blueprint_underlays');
    await expect(moverUnderlay('u1', 'lvl_0009', 0)).rejects.toThrow();
    expect(estado.ordem).toEqual(['blueprint_measurements', 'blueprint_underlays']);
    estado.falhar.clear();
    const salvo = await moverUnderlay('u1', 'lvl_0009', 0);
    expect(salvo.level_id).toBe('lvl_0009');
  });

  it('falha nas medições: a prancha nem é tocada', async () => {
    const { moverUnderlay } = await import('../services/blueprintUnderlayService');
    estado.falhar.add('blueprint_measurements');
    await expect(moverUnderlay('u1', 'lvl_0009', 0)).rejects.toThrow();
    expect(estado.ordem).toEqual(['blueprint_measurements']);
    expect(estado.tabelas.blueprint_underlays.find((l) => l.id === 'u1')?.level_id).toBe('lvl_0001');
  });
});
