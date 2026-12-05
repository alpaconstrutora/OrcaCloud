/**
 * LADO ABERTO DE UM RECUO e BLOCO DE CANTO (04/12/2026, tipo v3 — prints "VL29 + Ambiente 69" e "canto da
 * J15"). Duas paredes de janela descem (ou sobem) de uma parede de 20 cm que é interrompida entre elas: o
 * recuo da fachada é ABERTO. O quadrado de cada quina pareava com a linha do peitoril e virava "parede" de
 * 246/250/295 mm; colineares, eram emendadas com um vão de 2,10 m que fechava um ambiente falso. Decisão do
 * usuário: ali não há nada — nem vão, nem parede. Geometria recortada da planta real (coordenadas relativas).
 */
import { describe, expect, it } from 'vitest';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: e === 150 ? 'Parede 15cm' : 'Parede 20cm',
});
const sg = (x1: number, y1: number, x2: number, y2: number, camada: string, bloco?: string) => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, ...(bloco ? { bloco } : {}) });
type Arco = { camada: string; centro: { x: number; y: number }; raio: number; anguloInicial: number; anguloFinal: number };
/** O resumo da última importação (o contador de pontas soltas do painel). */
let ultimoResumo: ReturnType<typeof aberturasDoDxf>['resumo'] | null = null;
const importar = (paredes: ParedeDoDxf[], segmentos: ReturnType<typeof sg>[], arcos: Arco[]) => {
  const r = aberturasDoDxf(paredes, { segmentos, arcos }, 1, ['Parede 15cm', 'Parede 20cm'], 2800, undefined, { janela: ['JANELAS'], porta: ['PORTAS'] });
  ultimoResumo = r.resumo;
  return r.paredes;
};

/** O trecho do eixo y=`y` coberto por paredes horizontais entre x0 e x1. */
const cobertoEntre = (ps: ReturnType<typeof importar>, y: number, x0: number, x1: number) =>
  ps.filter((p) => Math.abs(p.a.y - y) <= 30 && Math.abs(p.b.y - y) <= 30 && Math.min(p.a.x, p.b.x) < x1 && Math.max(p.a.x, p.b.x) > x0);

const CASOS: [string, () => ReturnType<typeof importar>, number][] = [
  ['VL29 (recuo para baixo)', () => {
    const paredes = [pd(-2500, 48, -1151, 48, 200), pd(1150, 48, 2500, 48, 200), pd(1150, -2500, 1150, -1647, 200), pd(-1151, -2500, -1151, -1647, 200), pd(-1151, -1842, 100, -1842, 200), pd(-1251, 0, -1051, 0, 295), pd(1050, 0, 1250, 0, 295), pd(1150, -147, 1150, 0, 200), pd(-1151, -147, -1151, 0, 200)];
    const segmentos = [sg(-1051, 148, -1051, -147, 'Parede 20cm'), sg(-1251, -147, -1251, -52, 'Parede 20cm'), sg(-1051, -147, -1251, -147, 'Parede 20cm'), sg(1250, -147, 1050, -147, 'Parede 20cm'), sg(1250, -147, 1250, -52, 'Parede 20cm'), sg(1050, -147, 1050, 148, 'Parede 20cm'), sg(1000, -1742, 1000, -1942, 'JANELAS', 'JANELA J4'), sg(950, -1742, 950, -1942, 'JANELAS', 'JANELA J4'), sg(150, -1828, 950, -1828, 'JANELAS', 'JANELA J4'), sg(100, -1742, 100, -1942, 'JANELAS', 'JANELA J4'), sg(150, -1742, 150, -1942, 'JANELAS', 'JANELA J4'), sg(150, -1858, 950, -1858, 'JANELAS', 'JANELA J4'), sg(100, -1942, 1000, -1942, 'JANELAS', 'JANELA J4'), sg(100, -1742, 1000, -1742, 'JANELAS', 'JANELA J4'), sg(-1251, -1647, -1051, -1647, 'JANELAS', 'J8 - Janela'), sg(-1051, -1647, -1051, -147, 'JANELAS', 'J8 - Janela'), sg(-1051, -147, -1251, -147, 'JANELAS', 'J8 - Janela'), sg(-1251, -147, -1251, -1647, 'JANELAS', 'J8 - Janela'), sg(-1181, -897, -1121, -897, 'JANELAS', 'J8 - Janela'), sg(-1251, -1597, -1051, -1597, 'JANELAS', 'J8 - Janela'), sg(-1051, -197, -1251, -197, 'JANELAS', 'J8 - Janela'), sg(-1151, -1597, -1151, -197, 'JANELAS', 'J8 - Janela'), sg(-1181, -897, -1181, -197, 'JANELAS', 'J8 - Janela'), sg(-1121, -1597, -1121, -897, 'JANELAS', 'J8 - Janela'), sg(1050, -1647, 1250, -1647, 'JANELAS', 'J8 - Janela'), sg(1250, -1647, 1250, -147, 'JANELAS', 'J8 - Janela'), sg(1250, -147, 1050, -147, 'JANELAS', 'J8 - Janela'), sg(1050, -147, 1050, -1647, 'JANELAS', 'J8 - Janela'), sg(1120, -897, 1180, -897, 'JANELAS', 'J8 - Janela'), sg(1050, -1597, 1250, -1597, 'JANELAS', 'J8 - Janela'), sg(1250, -197, 1050, -197, 'JANELAS', 'J8 - Janela'), sg(1150, -1597, 1150, -197, 'JANELAS', 'J8 - Janela'), sg(1120, -897, 1120, -197, 'JANELAS', 'J8 - Janela'), sg(1180, -1597, 1180, -897, 'JANELAS', 'J8 - Janela')];
    const arcos = [];
    return importar(paredes, segmentos, arcos as Arco[]);
  }, 48],
  ['base da J15 (recuo para cima)', () => {
    const paredes = [pd(-2500, -23, -1251, -23, 200), pd(1250, -23, 2500, -23, 200), pd(-1151, 1627, -1151, 2500, 200), pd(1150, 1919, 1150, 2500, 200), pd(-1151, 1819, 100, 1819, 200), pd(-1251, 2, -1051, 2, 250), pd(1125, 1719, 1125, 1919, 250), pd(1050, 0, 1250, 0, 246), pd(1150, 1624, 1150, 1719, 200)];
    const segmentos = [sg(-1051, 127, -1051, -123, 'Parede 20cm'), sg(-1251, 127, -1251, 77, 'Parede 20cm'), sg(-1051, 127, -1251, 127, 'Parede 20cm'), sg(1250, 77, 1250, 124, 'Parede 20cm'), sg(1050, -123, 1050, 124, 'Parede 20cm'), sg(1250, 124, 1050, 124, 'Parede 20cm'), sg(100, 1919, 100, 1719, 'JANELAS', 'JANELA J4'), sg(150, 1919, 150, 1719, 'JANELAS', 'JANELA J4'), sg(950, 1833, 150, 1833, 'JANELAS', 'JANELA J4'), sg(1000, 1919, 1000, 1719, 'JANELAS', 'JANELA J4'), sg(950, 1919, 950, 1719, 'JANELAS', 'JANELA J4'), sg(950, 1803, 150, 1803, 'JANELAS', 'JANELA J4'), sg(1000, 1719, 100, 1719, 'JANELAS', 'JANELA J4'), sg(1000, 1919, 100, 1919, 'JANELAS', 'JANELA J4'), sg(-1051, 1627, -1251, 1627, 'JANELAS', 'JANELA J8'), sg(-1051, 1577, -1251, 1577, 'JANELAS', 'JANELA J8'), sg(-1051, 127, -1251, 127, 'JANELAS', 'JANELA J8'), sg(-1051, 177, -1251, 177, 'JANELAS', 'JANELA J8'), sg(-1251, 127, -1251, 1627, 'JANELAS', 'JANELA J8'), sg(-1051, 127, -1051, 1627, 'JANELAS', 'JANELA J8'), sg(-1151, 177, -1151, 1577, 'JANELAS', 'JANELA J8'), sg(-1121, 177, -1121, 877, 'JANELAS', 'JANELA J8'), sg(-1181, 877, -1181, 1577, 'JANELAS', 'JANELA J8'), sg(-1181, 877, -1121, 877, 'JANELAS', 'JANELA J8'), sg(1250, 1624, 1050, 1624, 'JANELAS', 'JANELA J8'), sg(1250, 1574, 1050, 1574, 'JANELAS', 'JANELA J8'), sg(1250, 124, 1050, 124, 'JANELAS', 'JANELA J8'), sg(1250, 174, 1050, 174, 'JANELAS', 'JANELA J8'), sg(1050, 124, 1050, 1624, 'JANELAS', 'JANELA J8'), sg(1250, 124, 1250, 1624, 'JANELAS', 'JANELA J8'), sg(1150, 174, 1150, 1574, 'JANELAS', 'JANELA J8'), sg(1180, 174, 1180, 874, 'JANELAS', 'JANELA J8'), sg(1120, 874, 1120, 1574, 'JANELAS', 'JANELA J8'), sg(1120, 874, 1180, 874, 'JANELAS', 'JANELA J8')];
    const arcos = [];
    return importar(paredes, segmentos, arcos as Arco[]);
  }, -23],
];

describe('lado aberto de um recuo: nem vão, nem parede', () => {
  for (const [nome, gerar, y] of CASOS) {
    it(`${nome}: sem vão livre e sem parede entre as duas janelas`, () => {
      const ps = gerar();
      expect(ps.flatMap((p) => p.aberturas.filter((a) => a.kind === 'passage'))).toEqual([]);
      expect(cobertoEntre(ps, y, -1000, 1000)).toEqual([]);
    });

    it(`${nome}: o bloco da quina não vira parede de espessura estranha`, () => {
      expect(gerar().filter((p) => p.espessuraMm > 220).map((p) => p.espessuraMm)).toEqual([]);
    });

    it(`${nome}: a janela para na tampa do peitoril (1500), não na face da horizontal`, () => {
      // A tampa na camada de parede atravessando a espessura, 47 mm antes da face: sem o bloco da quina a
      // janela esticava até a face (J15 com 1547).
      const ps = gerar();
      for (const x of [-1151, 1150]) {
        const vertical = ps.find((p) => Math.abs(p.a.x - x) <= 30 && Math.abs(p.b.x - x) <= 30 && p.aberturas.some((a) => a.kind === 'window'))!;
        const larguras = vertical.aberturas.filter((a) => a.kind === 'window').map((a) => a.widthMm);
        expect(larguras.length, `quina x=${x}`).toBe(1);
        expect(Math.abs(larguras[0] - 1500), `quina x=${x}: ${larguras[0]}`).toBeLessThanOrEqual(5);
      }
    });

    it(`${nome}: o painel conta as 4 pontas soltas de verdade (as bordas do recorte) — revisão de 04/12`, () => {
      // Cortar o lado aberto cria pontas e as passadas seguintes fecham cantos: o contador acumulado
      // descontava o que nunca tinha somado e o painel dizia "todas encostam".
      const ps = gerar();
      const naPonta = (q: { x: number; y: number }, i: number) => ps.some((o, j) => {
        if (j === i) return false;
        const dx = o.b.x - o.a.x, dy = o.b.y - o.a.y;
        const t = Math.max(0, Math.min(1, ((q.x - o.a.x) * dx + (q.y - o.a.y) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(q.x - o.a.x - t * dx, q.y - o.a.y - t * dy) <= 5;
      });
      const soltas = ps.flatMap((p, i) => [p.a, p.b].filter((q) => !naPonta(q, i)));
      expect(soltas.length).toBe(4);
      expect(ultimoResumo!.pontasSoltas).toBe(4);
    });

    it(`${nome}: as duas quinas fecham em L (a ponta da janela encontra a ponta da horizontal)`, () => {
      const ps = gerar();
      const pontas = ps.flatMap((p) => [p.a, p.b]);
      for (const x of [-1151, 1150]) {
        const vertical = ps.find((p) => Math.abs(p.a.x - x) <= 30 && Math.abs(p.b.x - x) <= 30 && p.aberturas.some((a) => a.kind === 'window'))!;
        const ponta = [vertical.a, vertical.b].sort((m, n) => Math.abs(m.y - y) - Math.abs(n.y - y))[0];
        const outras = pontas.filter((q) => q !== ponta && Math.hypot(q.x - ponta.x, q.y - ponta.y) <= 5);
        expect(outras.length, `quina x=${x}`).toBeGreaterThanOrEqual(1);
      }
    });
  }
});

describe('pilar rente à face não é bloco de canto (revisão de 04/12)', () => {
  // Sem símbolo de janela chegando: nada diz que é o quadrado da quina — é pilar, e fica.
  it.each([
    ['250 × 250', pd(3000, -50, 3250, -50, 250), 250],
    ['200 ao longo × 300', pd(3000, -75, 3200, -75, 300), 300],
  ] as const)('pilar %s na ponta da parede de 15 cm fica', (_n, pilar, e) => {
    const ps = importar([pd(0, 0, 3000, 0, 150), pilar], [], []);
    expect(ps.map((p) => p.espessuraMm)).toContain(e);
  });
});
