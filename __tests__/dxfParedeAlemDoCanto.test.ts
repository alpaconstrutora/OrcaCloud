/**
 * PAREDE QUE PASSA DO CANTO (04/12/2026, tipo v2). A parede horizontal segue 10 cm além da FACE de fora da
 * vertical que nasce nela (um T com rabicho). `fecharCantos` tratava a ponta solta como canto em L e a
 * recuava até o eixo da vertical — o pedaço de 17,5 cm sumia. O canto em L legítimo (a peça que avançou só
 * até a face de fora: meia espessura da outra) continua indo ao eixo.
 */
import { describe, expect, it } from 'vitest';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const pd = (ax: number, ay: number, bx: number, by: number, e = 150): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
});
const importar = (ps: ParedeDoDxf[]) =>
  aberturasDoDxf(ps, { segmentos: [], arcos: [] }, 1, 'Parede 15cm', 2800).paredes.map((p) => [p.a.x, p.a.y, p.b.x, p.b.y]);

describe('parede que passa do canto', () => {
  it('10 cm além da face da vertical: a horizontal mantém o pedaço (começa em −49, não no eixo 126)', () => {
    const r = importar([pd(-49, -2, 2051, -2), pd(126, -2, 126, 1523)]);
    expect(r).toContainEqual([-49, -2, 2051, -2]);
    expect(r).toContainEqual([126, -2, 126, 1523]);
  });

  it('canto em L legítimo: a peça que avançou só até a face de fora (75 mm) vai ao eixo', () => {
    const r = importar([pd(51, -2, 2051, -2), pd(126, -2, 126, 1523)]);
    expect(r).toContainEqual([126, -2, 2051, -2]);
  });
});
