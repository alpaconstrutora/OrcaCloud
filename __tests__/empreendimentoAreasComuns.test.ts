/**
 * Áreas comuns do Empreendimento e rateio automático nas unidades (28/11/2026,
 * `docs/planos/2026-11-28-areas-comuns-circulacao.md`).
 */
import { describe, expect, it } from 'vitest';
import {
  areaTotalDaAreaComum,
  dividirPeloMaiorResto,
  ratearAreasComuns,
  totaisPorCategoria,
} from '../utils/empreendimentoAreasComuns';
import type { CommonAreaCategory } from '../types/empreendimento';

const pav = new Map([['tipo', { id: 'tipo', repeat_count: 10 }], ['terreo', { id: 'terreo', repeat_count: 1 }]]);
const area = (id: string, m2: number | undefined, o: { tower_id?: string | null; floor_id?: string | null; is_vendavel?: boolean; category?: CommonAreaCategory } = {}) => ({
  id, name: id, area: m2, tower_id: o.tower_id ?? null, floor_id: o.floor_id ?? null, is_vendavel: o.is_vendavel ?? false, category: o.category ?? 'COMUM',
});
const un = (id: string, private_area?: number, common_area?: number) => ({ id, name: id, private_area, common_area });
const torres = [{ id: 'A', name: 'Torre A' }, { id: 'B', name: 'Torre B' }];

describe('área total', () => {
  it('multiplica pelas repetições do pavimento-modelo', () => {
    expect(areaTotalDaAreaComum(area('hall', 12.5, { floor_id: 'tipo' }), pav)).toBe(125);
    expect(areaTotalDaAreaComum(area('portaria', 30), pav)).toBe(30);
    expect(areaTotalDaAreaComum(area('sem', undefined), pav)).toBe(0);
  });
  it('soma por categoria, só as que têm área', () => {
    const t = totaisPorCategoria([
      area('hall', 10, { floor_id: 'tipo', category: 'CIRCULACAO_HORIZONTAL' }),
      area('escada', 8, { floor_id: 'tipo', category: 'CIRCULACAO_VERTICAL' }),
      area('elevador', 4, { floor_id: 'tipo', category: 'CIRCULACAO_VERTICAL' }),
    ], pav);
    expect(t).toEqual([{ categoria: 'CIRCULACAO_HORIZONTAL', total: 100 }, { categoria: 'CIRCULACAO_VERTICAL', total: 120 }]);
  });
});

describe('maior resto', () => {
  it('a soma das partes fecha com o total', () => {
    const partes = dividirPeloMaiorResto(10000, [1, 1, 1]);
    expect(partes.reduce((s, p) => s + p, 0)).toBe(10000);
    expect(partes).toEqual([3334, 3333, 3333]);
  });
  it('sem peso, ninguém recebe', () => {
    expect(dividirPeloMaiorResto(100, [0, 0])).toEqual([0, 0]);
  });
});

describe('rateio nas unidades', () => {
  it('proporcional à privativa, fechando a soma em centésimos', () => {
    const r = ratearAreasComuns({
      areas: [area('hall', 10, { tower_id: 'A' })],
      torres: [torres[0]],
      unidadesPorTorre: { A: [un('101', 50), un('102', 50), un('103', 100)] },
      pavimentos: pav,
    });
    expect(r.linhas.map((l) => l.depois)).toEqual([2.5, 2.5, 5]);
    expect(r.totalARatear).toBe(10);
  });

  it('área com torre vai só para a torre; área sem torre vai para todas', () => {
    const r = ratearAreasComuns({
      areas: [area('hall-A', 10, { tower_id: 'A' }), area('piscina', 20)],
      torres,
      unidadesPorTorre: { A: [un('A1', 50)], B: [un('B1', 50)] },
      pavimentos: pav,
    });
    expect(Object.fromEntries(r.linhas.map((l) => [l.unidade, l.depois]))).toEqual({ A1: 20, B1: 10 });
  });

  it('repetição do pavimento entra no rateio', () => {
    const r = ratearAreasComuns({
      areas: [area('hall', 3, { tower_id: 'A', floor_id: 'tipo' })],
      torres: [torres[0]],
      unidadesPorTorre: { A: [un('101', 1), un('102', 1)] },
      pavimentos: pav,
    });
    expect(r.linhas.map((l) => l.depois)).toEqual([15, 15]);
  });

  it('vendável e sem metragem ficam fora, com aviso', () => {
    const r = ratearAreasComuns({
      areas: [area('vaga', 12, { tower_id: 'A', is_vendavel: true }), area('sem', undefined, { tower_id: 'A' }), area('hall', 1, { tower_id: 'A' })],
      torres: [torres[0]],
      unidadesPorTorre: { A: [un('101', 10)] },
      pavimentos: pav,
    });
    expect(r.linhas.map((l) => l.depois)).toEqual([1]);
    expect(r.avisos.join(' ')).toMatch(/vendável/);
    expect(r.avisos.join(' ')).toMatch(/sem metragem/);
  });

  it('unidade sem privativa e torre sem área comum ficam como estão', () => {
    const r = ratearAreasComuns({
      areas: [area('hall', 10, { tower_id: 'A' })],
      torres,
      unidadesPorTorre: { A: [un('101', 10), un('102', undefined, 7)], B: [un('B1', 10, 4)] },
      pavimentos: pav,
    });
    expect(r.linhas.map((l) => l.unidade)).toEqual(['101']);
    expect(r.avisos.join(' ')).toMatch(/sem área privativa ficam como estão: 102/);
    expect(r.avisos.join(' ')).toMatch(/Torre "Torre B" sem área comum/);
  });

  it('guarda o valor de antes para a prévia', () => {
    const r = ratearAreasComuns({
      areas: [area('hall', 10, { tower_id: 'A' })],
      torres: [torres[0]],
      unidadesPorTorre: { A: [un('101', 10, 3.2)] },
      pavimentos: pav,
    });
    expect(r.linhas[0]).toMatchObject({ antes: 3.2, depois: 10 });
  });

  it('escopo sem unidade para receber avisa e não conta no total', () => {
    const r = ratearAreasComuns({
      areas: [area('hall-B', 10, { tower_id: 'B' })],
      torres,
      unidadesPorTorre: { A: [un('A1', 10)], B: [] },
      pavimentos: pav,
    });
    expect(r.linhas).toEqual([]);
    expect(r.totalARatear).toBe(0);
    expect(r.avisos.join(' ')).toMatch(/torre "Torre B" não têm unidade/);
  });
});
