/** Grelha de vigas — casos com resposta fechada de Resistência dos Materiais. */
import { describe, expect, it } from 'vitest';
import { resolverGrelha, type VigaDaGrelha } from '../utils/grelhaDeVigas';

/** Carga distribuída `g` (kN/m) em fatias de 5 cm, cada uma no seu centro. */
function distribuida(L: number, g: number, q = 0): VigaDaGrelha['cargas'] {
  const n = Math.round(L / 0.05);
  const dx = L / n;
  return Array.from({ length: n }, (_, i) => ({ x: (i + 0.5) * dx, g: g * dx, q: q * dx }));
}
const viga = (L: number, nos: VigaDaGrelha['nos'], cargas: VigaDaGrelha['cargas'], EI = 1): VigaDaGrelha => ({ L, EI, nos, cargas });

describe('grelha de vigas', () => {
  it('biapoiada: qL/2 em cada apoio e qL²/8 no meio; permanente e sobrecarga separadas', () => {
    const r = resolverGrelha([viga(6, [{ x: 0, no: 0 }, { x: 6, no: 1 }], distribuida(6, 10, 4))], new Set([0, 1]), []);
    expect(r.reacoes.get(0)!.g).toBeCloseTo(30, 3);
    expect(r.reacoes.get(1)!.q).toBeCloseTo(12, 3);
    expect(r.vigas[0].mMaxKnM).toBeCloseTo((14 * 36) / 8, 1);
    expect(r.vigas[0].vMaxKn).toBeCloseTo(42, 1);
  });

  it('dois vãos iguais: 1,25 qL no apoio do meio e −qL²/8 sobre ele', () => {
    const r = resolverGrelha([viga(10, [{ x: 0, no: 0 }, { x: 5, no: 1 }, { x: 10, no: 2 }], distribuida(10, 10))], new Set([0, 1, 2]), []);
    expect(r.reacoes.get(1)!.g).toBeCloseTo(62.5, 1);
    expect(r.reacoes.get(0)!.g).toBeCloseTo(18.75, 1);
    expect(r.vigas[0].mMinKnM).toBeCloseTo(-31.25, 1);
  });

  it('a mesma viga desenhada em dois pedaços, um deles invertido, dá o mesmo resultado quando são contínuos', () => {
    const v = [viga(5, [{ x: 0, no: 0 }, { x: 5, no: 1 }], distribuida(5, 10)), viga(5, [{ x: 0, no: 2 }, { x: 5, no: 1 }], distribuida(5, 10))];
    const continua = resolverGrelha(v, new Set([0, 1, 2]), [{ a: 0, noA: 1, b: 1, noB: 1, sentido: -1 }]);
    expect(continua.reacoes.get(1)!.g).toBeCloseTo(62.5, 1);
    const solta = resolverGrelha(v, new Set([0, 1, 2]), []);
    expect(solta.reacoes.get(1)!.g).toBeCloseTo(50, 1);
  });

  it('viga apoiada em viga: a secundária entrega metade à principal', () => {
    const principal = viga(6, [{ x: 0, no: 0 }, { x: 3, no: 2 }, { x: 6, no: 1 }], []);
    const secundaria = viga(4, [{ x: 0, no: 2 }, { x: 4, no: 3 }], distribuida(4, 10));
    const r = resolverGrelha([principal, secundaria], new Set([0, 1, 3]), []);
    expect(r.reacoes.get(3)!.g).toBeCloseTo(20, 2);
    expect(r.reacoes.get(0)!.g).toBeCloseTo(10, 2);
    expect(r.vigas[0].mMaxKnM).toBeCloseTo((20 * 6) / 4, 1);
  });

  it('duas vigas iguais cruzadas no meio dividem a carga concentrada ao meio', () => {
    const a = viga(6, [{ x: 0, no: 0 }, { x: 3, no: 4 }, { x: 6, no: 1 }], [{ x: 3, g: 100, q: 0 }]);
    const b = viga(6, [{ x: 0, no: 2 }, { x: 3, no: 4 }, { x: 6, no: 3 }], []);
    const r = resolverGrelha([a, b], new Set([0, 1, 2, 3]), []);
    for (const no of [0, 1, 2, 3]) expect(r.reacoes.get(no)!.g).toBeCloseTo(25, 2);
  });

  it('balanço com contrapeso: o apoio de trás é aliviado', () => {
    const r = resolverGrelha([viga(6, [{ x: 0, no: 0 }, { x: 4, no: 1 }, { x: 6, no: 2 }], [{ x: 6, g: 10, q: 0 }])], new Set([0, 1]), []);
    expect(r.reacoes.get(0)!.g).toBeCloseTo(-5, 2);
    expect(r.reacoes.get(1)!.g).toBeCloseTo(15, 2);
    expect(r.vigas[0].mMinKnM).toBeCloseTo(-20, 2);
  });

  it('viga presa num apoio só não quebra a conta: o apoio recebe tudo', () => {
    const r = resolverGrelha([viga(2, [{ x: 0, no: 0 }, { x: 2, no: 1 }], distribuida(2, 10))], new Set([0]), []);
    expect(r.reacoes.get(0)!.g).toBeCloseTo(20, 4);
  });
});

describe('diagrama', () => {
  it('biapoiada com carga espalhada: pL²/8 no meio, zero nas pontas, por caso', () => {
    const L = 6;
    const n = 60;
    const cargas = Array.from({ length: n + 1 }, (_, i) => ({ x: (i * L) / n, g: ((i === 0 || i === n ? 0.5 : 1) * 10 * L) / n, q: ((i === 0 || i === n ? 0.5 : 1) * 4 * L) / n }));
    const r = resolverGrelha([{ L, EI: 1, nos: [{ x: 0, no: 1 }, { x: L, no: 2 }], cargas }], new Set([1, 2]), []);
    const d = r.vigas[0].diagrama;
    const meio = d.find((p) => Math.abs(p.x - 3) < 1e-6)!;
    expect(meio.g).toBeCloseTo((10 * 36) / 8, 1);
    expect(meio.q).toBeCloseTo((4 * 36) / 8, 1);
    expect(Math.abs(d[0].g) + Math.abs(d[d.length - 1].g)).toBeLessThan(1e-3);
  });
});
