/**
 * VÁRIAS PORTAS NUM BURACO e JANELA ATÉ A PAREDE QUE PASSA (02/12/2026, prancha do tipo).
 * - Duas portas de larguras diferentes lado a lado, com um pilarete que não virou peça, viravam uma
 *   "janela" de 1,85 m (o buraco caía nos traços das folhas).
 * - A esquadria de correr desenhada em linha dupla entre a ponta de uma parede e o CORPO de uma
 *   perpendicular (um T) não era gerada: a parede ficava com a ponta solta.
 */
import { describe, expect, it } from 'vitest';
import type { ArcoDxf, SegmentoDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const parede = (ax: number, ay: number, bx: number, by: number, e = 150): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
});
const arco = (x: number, y: number, raio: number, de: number, ate: number) =>
  ({ camada: 'PORTAS', centro: { x, y }, raio, anguloInicial: de, anguloFinal: ate }) as ArcoDxf;
const traco = (camada: string, ax: number, ay: number, bx: number, by: number) => ({ camada, a: { x: ax, y: ay }, b: { x: bx, y: by } }) as SegmentoDxf;

describe('várias portas no mesmo buraco', () => {
  it('buraco de 1,85 m com duas folhas (875 e 658) dos lados de um pilarete: duas portas, não janela', () => {
    // Folha 1: dobradiça em x=2875, fechada em x=2000. Folha 2: dobradiça em x=3192, fechada em x=3850.
    // As linhas das próprias folhas dentro do buraco eram o que virava "janela".
    const leitura = {
      segmentos: [traco('PORTAS', 2000, 30, 3850, 30), traco('PORTAS', 2000, -30, 3850, -30)],
      arcos: [arco(2875, 0, 875, 180, 270), arco(3192, 0, 658, 270, 360)],
    };
    const { paredes } = aberturasDoDxf([parede(0, 0, 2000, 0), parede(3850, 0, 6000, 0)], leitura, 1, 'Parede 15cm', 2800);
    expect(paredes).toHaveLength(1);
    expect(paredes[0].aberturas.map((o) => [o.kind, o.offsetMm, o.widthMm])).toEqual([['door', 2000, 875], ['door', 3192, 658]]);
  });
});

describe('janela até a parede que passa', () => {
  const comSimbolo = { segmentos: [traco('JANELAS', 3000, 40, 3750, 40), traco('JANELAS', 3000, -40, 3750, -40)], arcos: [] };

  it('ponta solta apontando para o corpo de uma perpendicular, com o buraco coberto de símbolo: janela até ela', () => {
    const { paredes } = aberturasDoDxf([parede(0, 0, 3000, 0), parede(3825, -3000, 3825, 3000)], comSimbolo, 1, 'Parede 15cm', 2800);
    const p = paredes.find((w) => w.a.y === 0 && w.b.y === 0)!;
    expect(Math.max(p.a.x, p.b.x)).toBe(3825);
    expect(p.aberturas.map((o) => [o.kind, o.offsetMm, o.widthMm])).toEqual([['window', 3000, 750]]);
  });

  it('⚠️ sem símbolo no buraco não inventa nada (corredor que termina numa parede)', () => {
    const { paredes } = aberturasDoDxf([parede(0, 0, 3000, 0), parede(3825, -3000, 3825, 3000)], { segmentos: [], arcos: [] }, 1, 'Parede 15cm', 2800);
    expect(Math.max(...paredes.filter((w) => w.a.y === 0 && w.b.y === 0).map((w) => Math.max(w.a.x, w.b.x)))).toBe(3000);
  });

  it('um traço só (soleira, linha de piso) não é janela', () => {
    const umTraco = { segmentos: [traco('JANELAS', 3000, 0, 3750, 0)], arcos: [] };
    const { paredes } = aberturasDoDxf([parede(0, 0, 3000, 0), parede(3825, -3000, 3825, 3000)], umTraco, 1, 'Parede 15cm', 2800);
    expect(paredes.find((w) => w.a.y === 0 && w.b.y === 0)!.aberturas).toEqual([]);
  });
});
