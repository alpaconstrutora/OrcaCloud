/**
 * VÃO NO CANTO SEM ARCO (02/12/2026).
 *
 * Prancha da prefeitura: nenhuma porta desenhada (sem camada, sem arco). Porta encostada num canto
 * deixava a parede parada no batente e a perpendicular parada na face dela, a uma porta de
 * distância — o canto ficava aberto, um por pavimento. `vaosNoCanto` fecha o canto e deixa o vão.
 */
import { describe, expect, it } from 'vitest';
import type { SegmentoDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, vaosNoCanto, type ParedeComAberturas, type ParedeDoDxf } from '../utils/dxfParaKernel';

const parede = (ax: number, ay: number, bx: number, by: number, e = 150): ParedeComAberturas =>
  ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), aberturas: [], camada: 'Parede 15cm' }) as ParedeComAberturas;
const resumo = () => ({ vaos: 0, pontasSoltas: 10 });

describe('vaosNoCanto', () => {
  it('parede parada no batente + perpendicular parada na face dela: fecha o canto com o vão', () => {
    // Horizontal até x=3000; a vertical (150) desce de y=−75 — a face de baixo da horizontal.
    // Vão de 3000 até a face da vertical (3825 − 75 = 3750): 750 mm.
    const r = resumo();
    const [h, v] = vaosNoCanto([parede(0, 0, 3000, 0), parede(3825, -75, 3825, -3000)], 2800, r);
    expect(h.b).toEqual({ x: 3825, y: 0 });
    expect(h.aberturas).toEqual([{ kind: 'passage', offsetMm: 3000, widthMm: 750, heightMm: 2800, sillMm: 0 }]);
    expect(v.a).toEqual({ x: 3825, y: 0 });
    expect(r).toEqual({ vaos: 1, pontasSoltas: 8 });
  });

  it('pela ponta `a`: o vão fica no começo e as aberturas que já existiam andam junto', () => {
    const h = parede(3000, 0, 6000, 0);
    h.aberturas = [{ kind: 'window', offsetMm: 1000, widthMm: 1200, heightMm: 1200, sillMm: 1000 }];
    const [hh] = vaosNoCanto([h, parede(2175, 75, 2175, 3000)], 2800, resumo());
    expect(hh.a).toEqual({ x: 2175, y: 0 });
    expect(hh.aberturas.map((o) => [o.kind, o.offsetMm, o.widthMm])).toEqual([['passage', 75, 750], ['window', 1825, 1200]]);
  });

  it('⚠️ toco de canto esticado NÃO vira "parede" que é só vão', () => {
    // Um toco de 200 mm não é parede de verdade antes do vão (dente de fachada).
    const out = vaosNoCanto([parede(0, 0, 200, 0), parede(1100, -75, 1100, -3000)], 2800, resumo());
    expect(out[0].b).toEqual({ x: 200, y: 0 });
  });

  it('perpendicular que NÃO para na face (passa longe da reta) não fecha nada', () => {
    const out = vaosNoCanto([parede(0, 0, 3000, 0), parede(3825, -400, 3825, -3000)], 2800, resumo());
    expect(out[0].b).toEqual({ x: 3000, y: 0 });
  });

  it('parede atravessando o caminho bloqueia o vão', () => {
    const out = vaosNoCanto([parede(0, 0, 3000, 0), parede(3825, -75, 3825, -3000), parede(3400, -2000, 3400, 2000)], 2800, resumo());
    expect(out[0].b).toEqual({ x: 3000, y: 0 });
  });

  it('buraco largo demais (maior que porta) fica como está', () => {
    const out = vaosNoCanto([parede(0, 0, 3000, 0), parede(5000, -75, 5000, -3000)], 2800, resumo());
    expect(out[0].b).toEqual({ x: 3000, y: 0 });
  });
});

describe('porta de correr com a folha encostada FORA da face, na ponta da parede (ao lado da PT1, tipo v2 — 04/12/2026)', () => {
  const pd = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
    a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
  });
  const traco = (ax: number, ay: number, bx: number, by: number) => ({ camada: 'PORTA DE CORRER', a: { x: ax, y: ay }, b: { x: bx, y: by } }) as SegmentoDxf;
  it('a folha de 5 cm por fora da face (a linha de fora 1 mm além, imprecisão do CAD) ainda é o símbolo: nasce a porta', () => {
    // Parede de 15 cm (faces y=25 e y=175) parando em x=350; a de 20 cm passa em x=−500 (face em −400): vão de 750.
    // A folha de 700 × 50 encostada na face de baixo, fora da parede: y=25 e y=−26.
    const segmentos = [traco(-350, 25, 350, 25), traco(-350, -26, 350, -26), traco(-350, 25, -350, -26), traco(350, 25, 350, -26)];
    const papeis = { janela: [], porta: ['PORTA DE CORRER'] };
    const { paredes } = aberturasDoDxf([pd(350, 100, 3000, 100, 150), pd(-500, -3000, -500, 3000, 200)], { segmentos, arcos: [] }, 1, 'Parede 15cm', 2800, undefined, papeis);
    const correr = paredes.flatMap((p) => p.aberturas.filter((a) => (a as { correr?: boolean }).correr));
    expect(correr.map((a) => a.widthMm)).toEqual([750]);
  });
});
