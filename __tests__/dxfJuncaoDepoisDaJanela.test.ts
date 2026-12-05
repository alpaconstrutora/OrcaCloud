/**
 * JUNÇÃO DEPOIS DA JANELA ATÉ A PAREDE (04/12/2026, tipo v3 — print "J67/J61, falta de união em paredes de
 * diferentes espessuras"). A parede da janela J1 (20 cm) só nasce em `vaosNoCanto`, depois do fechamento de
 * cantos; a vertical de baixo (20 cm) e a de cima (14 cm, eixo 3 cm deslocado, alinhada pela face de fora)
 * paravam na face dela, soltas. Geometria recortada da planta real (coordenadas relativas à quina).
 */
import { expect, it } from 'vitest';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: e === 150 ? 'Parede 15cm' : 'Parede 20cm',
});
const sg = (x1: number, y1: number, x2: number, y2: number, camada: string, bloco?: string) => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, ...(bloco ? { bloco } : {}) });

it('as três paredes da quina da J67 ficam ligadas (nenhuma ponta a menos de 30 cm da quina fica solta)', () => {
  const paredes = [pd(1500, -1720, 1500, 1800, 200), pd(-1465, 0, -1465, 1800, 150), pd(1500, -1720, 1800, -1720, 200), pd(100, -1720, 1500, -1720, 200), pd(860, 1167, 1800, 1167, 150), pd(30, 1092, 30, 100, 140), pd(0, -668, 0, -100, 200), pd(-1800, 0, -1334, 0, 200), pd(-100, -1694, 100, -1694, 252), pd(60, 1242, 60, 1092, 200)];
  const segmentos = [sg(160, 1242, 860, 1242, 'PORTAS'), sg(204, 392, 204, 1092, 'PORTAS'), sg(204, 1092, 160, 1092, 'PORTAS'), sg(160, 1092, 160, 392, 'PORTAS'), sg(160, 392, 204, 392, 'PORTAS'), sg(-100, -668, 100, -668, 'JANELAS', 'JANELA J4'), sg(-100, -718, 100, -718, 'JANELAS', 'JANELA J4'), sg(-15, -1518, -15, -718, 'JANELAS', 'JANELA J4'), sg(-100, -1568, 100, -1568, 'JANELAS', 'JANELA J4'), sg(-100, -1518, 100, -1518, 'JANELAS', 'JANELA J4'), sg(15, -1518, 15, -718, 'JANELAS', 'JANELA J4'), sg(100, -1568, 100, -668, 'JANELAS', 'JANELA J4'), sg(-100, -1568, -100, -668, 'JANELAS', 'JANELA J4'), sg(-134, 100, -134, -100, 'JANELAS', 'JANELA J1'), sg(-1334, 100, -1334, -100, 'JANELAS', 'JANELA J1'), sg(-1334, 100, -1334, -100, 'JANELAS', 'JANELA J1'), sg(-1284, 0, -184, 0, 'JANELAS', 'JANELA J1'), sg(-734, -30, -184, -30, 'JANELAS', 'JANELA J1'), sg(-184, 100, -184, -100, 'JANELAS', 'JANELA J1'), sg(-1284, 100, -1284, -100, 'JANELAS', 'JANELA J1'), sg(-1334, 100, -134, 100, 'JANELAS', 'JANELA J1'), sg(-1334, -100, -134, -100, 'JANELAS', 'JANELA J1'), sg(-1284, 30, -734, 30, 'JANELAS', 'JANELA J1'), sg(-734, -30, -734, 30, 'JANELAS', 'JANELA J1'), sg(-184, 30, -184, 30, 'JANELAS', 'JANELA J1')];
  const arcos = [{ camada: 'PORTAS', centro: { x: 204, y: 1049 }, raio: 658, anguloInicial: 270, anguloFinal: 4 }];
  const ps = aberturasDoDxf(paredes, { segmentos, arcos: arcos as never[] }, 1, ['Parede 15cm', 'Parede 20cm'], 2800, undefined, { janela: ['JANELAS'], porta: ['PORTAS'] }).paredes;
  const distSeg = (q: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
  };
  const soltasPertoDaQuina = ps.flatMap((p, i) => [p.a, p.b].filter((q) => Math.hypot(q.x, q.y) <= 300 && ps.every((o, j) => j === i || distSeg(q, o.a, o.b) > 5)));
  expect(soltasPertoDaQuina).toEqual([]);
  // As três continuam lá: a horizontal da janela e as duas verticais.
  expect(ps.filter((p) => Math.min(Math.hypot(p.a.x, p.a.y), Math.hypot(p.b.x, p.b.y)) <= 300).length).toBeGreaterThanOrEqual(3);
});
