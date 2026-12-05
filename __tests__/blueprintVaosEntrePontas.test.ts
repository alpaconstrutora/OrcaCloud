/**
 * VÃOS SUGERIDOS ENTRE PONTAS SOLTAS (04/12/2026, print "Vão 1 · 2,10 m" do tipo v3): o editor ligava duas pontas
 * da parede de 15 cm ATRAVESSANDO a parede de 20 cm que passa entre elas. Sugestão nunca atravessa parede.
 */
import { describe, expect, it } from 'vitest';
import { rotuloDaSugestaoDeVao, vaosEntrePontas, type PontaSolta } from '../utils/blueprintVaosEntrePontas';

const ponta = (x: number, y: number, ox: number, oy: number, wallId: string, end: 'a' | 'b' = 'b'): PontaSolta => ({ p: { x, y }, wallId, end, oposta: { x: ox, y: oy } });
const parede = (ax: number, ay: number, bx: number, by: number, thicknessMm: number, id?: string) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm, ...(id ? { id } : {}) });

describe('vaosEntrePontas', () => {
  it('duas pontas na mesma linha, de frente, sem nada no meio: um vão com a medida', () => {
    const soltas = [ponta(0, 1050, 0, 3000, 'w1'), ponta(0, -1050, 0, -3000, 'w2')];
    expect(vaosEntrePontas(soltas, [])).toEqual([{ a: { x: 0, y: 1050 }, b: { x: 0, y: -1050 }, mm: 2100, wallIds: ['w1', 'w2'] }]);
  });

  it('uma parede passando entre as duas pontas: não há vão sugerido (o print "Vão 1 · 2,10 m")', () => {
    const soltas = [ponta(0, 1050, 0, 3000, 'w1'), ponta(0, -1050, 0, -3000, 'w2')];
    expect(vaosEntrePontas(soltas, [parede(-3000, 0, 3000, 0, 200)])).toEqual([]);
  });

  it('as paredes donas das pontas não contam como obstáculo', () => {
    const soltas = [ponta(0, 0, -2000, 0, 'w1'), ponta(900, 0, 3000, 0, 'w2')];
    const donas = [parede(-2000, 0, 0, 0, 150, 'w1'), parede(900, 0, 3000, 0, 150, 'w2')];
    expect(vaosEntrePontas(soltas, donas).map((v) => v.mm)).toEqual([900]);
  });

  it('fora da mesma linha, para trás ou fora de 40 cm–3 m: nada; cada ponta num par só (o mais curto)', () => {
    expect(vaosEntrePontas([ponta(0, 0, -2000, 0, 'w1'), ponta(900, 400, 3000, 400, 'w2')], [])).toEqual([]);
    expect(vaosEntrePontas([ponta(0, 0, -2000, 0, 'w1'), ponta(300, 0, 3000, 0, 'w2')], [])).toEqual([]);
    const tres = [ponta(0, 0, -2000, 0, 'w1'), ponta(900, 0, 3000, 0, 'w2'), ponta(1800, 0, 4000, 0, 'w3')];
    expect(vaosEntrePontas(tres, []).map((v) => v.mm)).toEqual([900]);
  });
});

describe('rotuloDaSugestaoDeVao', () => {
  it('diz que é SUGESTÃO (não o desenho importado), numerada para a lista achar o tracejado', () => {
    expect(rotuloDaSugestaoDeVao(0, 2100)).toBe('Sugestão 1 · 2,10 m');
    expect(rotuloDaSugestaoDeVao(2, 950)).toBe('Sugestão 3 · 0,95 m');
  });
});
