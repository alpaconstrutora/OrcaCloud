/**
 * VÃOS SUGERIDOS ENTRE PONTAS SOLTAS (04/12/2026, print "Vão 1 · 2,10 m" do tipo v3): o editor ligava duas pontas
 * da parede de 15 cm ATRAVESSANDO a parede de 20 cm que passa entre elas. Sugestão nunca atravessa parede.
 */
import { describe, expect, it } from 'vitest';
import { continuacaoEmLinha, rotuloDaSugestaoDeVao, vaosEntrePontas, type PontaSolta } from '../utils/blueprintVaosEntrePontas';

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

describe('continuacaoEmLinha — Juntar duas paredes na MESMA linha (08/12/2026)', () => {
  // O caso do usuário (Banheiro Un. 103): a de 20 sobe de baixo, a de 15 desce de cima, alinhadas pela face — eixos
  // 25 mm deslocados e um vão de 0,48 m entre as pontas. "Juntar" recusava: os eixos são paralelos, não há canto.
  const vinte = ponta(35935, 35430, 35935, 34604, 'wal_0100', 'b');
  const quinze = ponta(35910, 35910, 35910, 37955, 'wal_0097', 'a');

  it('a PRIMEIRA ponta anda no próprio eixo até a altura da segunda — sem girar e sem passar dela', () => {
    expect(continuacaoEmLinha(vinte, quinze)).toEqual({ x: 35935, y: 35910 });
    expect(continuacaoEmLinha(quinze, vinte)).toEqual({ x: 35910, y: 35430 });
  });

  it('nada a fazer quando não é continuação: de lado, para trás ou fora da linha', () => {
    expect(continuacaoEmLinha(vinte, ponta(36500, 36000, 36500, 38000, 'wal_9'))).toBeNull();
    expect(continuacaoEmLinha(vinte, ponta(35910, 35000, 35910, 33000, 'wal_9'))).toBeNull();
    expect(continuacaoEmLinha(vinte, ponta(37000, 35800, 39000, 35800, 'wal_9'))).toBeNull();
  });
});
