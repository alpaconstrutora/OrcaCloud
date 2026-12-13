/**
 * O CONTORNO DA UNIDADE para o prédio exato no Espelho 3D (P3 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md).
 * Os cômodos da Planta saem do arranjo dos EIXOS das paredes: os de uma unidade se encostam sem fresta, e a união deles
 * é o contorno da unidade. Sintético.
 */
import { describe, expect, it } from 'vitest';
import { contornoDaUnidade, contornosDaUniao } from '../utils/espelhoContornoDaUnidade';

type P = { x: number; y: number };
const ret = (x0: number, y0: number, x1: number, y1: number): P[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const area = (a: readonly P[]) => Math.abs(a.reduce((s, p, i) => s + p.x * a[(i + 1) % a.length].y - a[(i + 1) % a.length].x * p.y, 0)) / 2;
const caixa = (a: readonly P[]) => ({
  minX: Math.min(...a.map((p) => p.x)),
  minY: Math.min(...a.map((p) => p.y)),
  maxX: Math.max(...a.map((p) => p.x)),
  maxY: Math.max(...a.map((p) => p.y)),
});

describe('contornosDaUniao', () => {
  it('dois cômodos lado a lado viram um retângulo de 4 pontos (o lado comum some)', () => {
    const r = contornosDaUniao([ret(0, 0, 4000, 3000), ret(4000, 0, 7000, 3000)]);
    expect(r).toHaveLength(1);
    expect(r[0]).toHaveLength(4);
    expect(area(r[0])).toBe(7000 * 3000);
    expect(caixa(r[0])).toEqual({ minX: 0, minY: 0, maxX: 7000, maxY: 3000 });
  });

  it('T: a sala de um lado e dois quartos do outro (o lado comprido tem um vértice a mais do outro lado)', () => {
    const sala = ret(0, 0, 6000, 4000);
    const q1 = ret(0, 4000, 3000, 7000);
    const q2 = ret(3000, 4000, 6000, 7000);
    const r = contornosDaUniao([sala, q1, q2]);
    expect(r).toHaveLength(1);
    expect(r[0]).toHaveLength(4);
    expect(area(r[0])).toBe(6000 * 7000);
  });

  it('em L: 6 pontos, área somada; o anel sai no sentido anti-horário', () => {
    const r = contornosDaUniao([ret(0, 0, 4000, 3000), ret(0, 3000, 2000, 6000)]);
    expect(r).toHaveLength(1);
    expect(r[0]).toHaveLength(6);
    expect(area(r[0])).toBe(4000 * 3000 + 2000 * 3000);
    const assinada = r[0].reduce((s, p, i) => s + p.x * r[0][(i + 1) % r[0].length].y - r[0][(i + 1) % r[0].length].x * p.y, 0);
    expect(assinada).toBeGreaterThan(0);
  });

  it('o anel de entrada no sentido horário dá o mesmo resultado', () => {
    const r = contornosDaUniao([[...ret(0, 0, 4000, 3000)].reverse(), ret(4000, 0, 7000, 3000)]);
    expect(r).toHaveLength(1);
    expect(area(r[0])).toBe(7000 * 3000);
  });

  it('dois pedaços separados = dois contornos', () => {
    const r = contornosDaUniao([ret(0, 0, 1000, 1000), ret(5000, 0, 6000, 1000)]);
    expect(r).toHaveLength(2);
  });

  it('um pátio no meio: só o contorno de fora (o furo não vira prisma)', () => {
    const r = contornosDaUniao([ret(0, 0, 9000, 3000), ret(0, 6000, 9000, 9000), ret(0, 3000, 3000, 6000), ret(6000, 3000, 9000, 6000)]);
    expect(r).toHaveLength(1);
    expect(caixa(r[0])).toEqual({ minX: 0, minY: 0, maxX: 9000, maxY: 9000 });
  });

  it('diferença de arredondamento de 1 mm no lado comum não abre fresta', () => {
    const r = contornosDaUniao([ret(0, 0, 4000, 3000), [{ x: 4000.4, y: 0 }, { x: 7000, y: 0 }, { x: 7000, y: 3000 }, { x: 3999.6, y: 3000 }]]);
    expect(r).toHaveLength(1);
  });

  it('nada, ou anel degenerado = nenhum contorno', () => {
    expect(contornosDaUniao([])).toEqual([]);
    expect(contornosDaUniao([[{ x: 0, y: 0 }, { x: 10, y: 0 }]])).toEqual([]);
  });
});

describe('contornoDaUnidade', () => {
  it('pedaço solto abaixo de 1 m² (shaft, nicho) fica de fora: sobra o corpo da unidade', () => {
    const corpo = [ret(0, 0, 4000, 3000), ret(4000, 0, 7000, 3000)];
    const shaft = ret(8000, 0, 8350, 551); // 0,19 m², como o da 103 do Garden
    const c = contornoDaUnidade([...corpo, shaft]);
    expect(c).not.toBeNull();
    expect(caixa(c!)).toEqual({ minX: 0, minY: 0, maxX: 7000, maxY: 3000 });
  });

  it('dois pedaços de verdade (cada um com 1 m² ou mais) = sem contorno único', () => {
    expect(contornoDaUnidade([ret(0, 0, 4000, 3000), ret(5000, 0, 6000, 1000)])).toBeNull();
  });

  it('só pedaços minúsculos, ou nada = sem contorno', () => {
    expect(contornoDaUnidade([ret(0, 0, 400, 600)])).toBeNull();
    expect(contornoDaUnidade([])).toBeNull();
  });

  it('um pedaço só = o contorno da união, como antes', () => {
    expect(contornoDaUnidade([ret(0, 0, 4000, 3000), ret(0, 3000, 2000, 6000)])).toEqual(contornosDaUniao([ret(0, 0, 4000, 3000), ret(0, 3000, 2000, 6000)])[0]);
  });
});
