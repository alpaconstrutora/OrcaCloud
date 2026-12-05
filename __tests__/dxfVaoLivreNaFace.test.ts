/**
 * VÃO LIVRE ENTRE A PONTA DA PAREDE E A FACE DA QUE PASSA (04/12/2026, tipo v3 — print "Vão 1 · 2,10 m").
 * A parede de 15 cm termina, com tampa, a 95 cm de cada face da de 20 cm que passa, sem nenhum símbolo no
 * buraco. A importação deixava as duas pontas soltas e o editor sugeria um "vão" de 2,10 m atravessando a
 * parede de 20 cm. Decisão do usuário: são vãos livres. Geometria da planta real (relativa ao eixo da de 20).
 */
import { describe, expect, it } from 'vitest';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: e === 150 ? 'Parede 15cm' : 'Parede 20cm',
});
const sg = (x1: number, y1: number, x2: number, y2: number, camada: string) => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
const importar = (paredes: ParedeDoDxf[], segmentos: ReturnType<typeof sg>[]) =>
  aberturasDoDxf(paredes, { segmentos, arcos: [] }, 1, ['Parede 15cm', 'Parede 20cm'], 2800, undefined, { janela: ['JANELAS'], porta: ['PORTAS'] }).paredes;

const PAREDES = () => [pd(-3000, 0, 3000, 0, 200), pd(0, 1050, 0, 3000, 150), pd(0, -1050, 0, -3000, 150)];
const TAMPAS = [sg(-75, 1050, 75, 1050, 'Parede 15cm'), sg(75, -1050, -75, -1050, 'Parede 15cm')];
const vaos = (ps: ReturnType<typeof importar>) => ps.flatMap((p) => p.aberturas.map((a) => [a.kind, a.widthMm])).sort();

describe('vão livre entre a ponta (com tampa) e a face da parede que passa', () => {
  it('as duas aberturas de 95 cm viram vão livre, e as paredes de 15 cm chegam ao eixo da de 20', () => {
    const ps = importar(PAREDES(), TAMPAS);
    expect(vaos(ps)).toEqual([['passage', 950], ['passage', 950]]);
    const verticais = ps.filter((p) => p.espessuraMm === 150);
    for (const v of verticais) expect(Math.min(Math.abs(v.a.y), Math.abs(v.b.y))).toBeLessThanOrEqual(5);
  });

  it('sem tampa na ponta (a parede não termina ali no desenho) não inventa vão', () => {
    expect(vaos(importar(PAREDES(), []))).toEqual([]);
  });

  it('buraco maior que 1,50 m não é vão livre de ponta', () => {
    const ps = importar([pd(-3000, 0, 3000, 0, 200), pd(0, 1700, 0, 4000, 150)], [sg(-75, 1700, 75, 1700, 'Parede 15cm')]);
    expect(vaos(ps)).toEqual([]);
  });

  it('buraco menor que 60 cm (ninguém passa) não é vão livre — a peça de 255 mm da empresa deixava 47 cm', () => {
    const ps = importar([pd(-3000, 0, 3000, 0, 200), pd(0, 570, 0, 3000, 150)], [sg(-75, 570, 75, 570, 'Parede 15cm')]);
    expect(vaos(ps)).toEqual([]);
  });

  it('parede ALINHADA de outra espessura à frente também deixa vão livre (05/12, conferido na prefeitura)', () => {
    // A linha de parede que muda de 20 para 15 cm com o buraco da porta no meio: na prefeitura (sem porta
    // desenhada) são 3 vãos de 900 e 2 de 1260. Restringir à perpendicular os apagava.
    const ps = importar([pd(0, 200, 0, -3000, 200), pd(0, 1050, 0, 3000, 150)], [sg(-75, 1050, 75, 1050, 'Parede 15cm')]);
    expect(vaos(ps)).toEqual([['passage', 850]]);
  });

  it('com o símbolo de janela no buraco continua sendo janela', () => {
    const janela = [sg(-75, 100, -75, 1050, 'JANELAS'), sg(75, 100, 75, 1050, 'JANELAS'), sg(0, 100, 0, 1050, 'JANELAS')];
    const ps = importar([pd(-3000, 0, 3000, 0, 200), pd(0, 1050, 0, 3000, 150)], [sg(-75, 1050, 75, 1050, 'Parede 15cm'), ...janela]);
    expect(vaos(ps)).toEqual([['window', 950]]);
  });
});
