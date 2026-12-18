/**
 * REVISÃO DE PONTAS PELA FACE (F2-4, 17/12/2026 — adendo de `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`).
 *
 * Desde o kernel 0.131.0 o ambiente é o vazio entre os corpos, e a medida é pelo corpo recortado nas junções: a ponta
 * que para na face (ou dentro do corpo) da vizinha fecha o ambiente e mede igual à que chega ao eixo. A revisão de
 * pontas (`encostosSemJuncao`, `cantosEncostados`, `extensoesAteEncontrar`) só aponta o reparo que MUDA O CORPO; e a
 * extensão vai até a LINHA DE LOCALIZAÇÃO do alvo — o eixo, ou a face escolhida em `alinhamento`.
 *
 * Cena: caixa 4 × 3 m; embaixo a hospedeira de 200 (faces em y = ±100), o resto de 150; um ramo de 150 desce do topo
 * em x = 2000 até `yPonta`. Dados sintéticos (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  cantosEncostados,
  computeQuantities,
  emptyModel,
  encostosSemJuncao,
  extensoesAteEncontrar,
  point,
  pontasSoltasDoNivel,
  type AlinhamentoParede,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';

function nivel(): { m: BlueprintModel; t: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, t: m.levels[0].id };
}
const parede = (t: string, ax: number, ay: number, bx: number, by: number, e: number, alinhamento?: AlinhamentoParede): Command => ({
  type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800, ...(alinhamento ? { alinhamento } : {}),
});
function emT(yPonta: number, alinhamentoDaHospedeira?: AlinhamentoParede): BlueprintModel {
  const { m, t } = nivel();
  return applyBatch(m, [
    parede(t, 0, 0, 4000, 0, 200, alinhamentoDaHospedeira),
    parede(t, 4000, 0, 4000, 3000, 150),
    parede(t, 4000, 3000, 0, 3000, 150),
    parede(t, 0, 3000, 0, 0, 150),
    parede(t, 2000, 3000, 2000, yPonta, 150),
  ]).model;
}
/** Canto em L de 150: a de baixo vai até `xa`, a da direita começa em `yb`. */
function emL(xa: number, yb: number): BlueprintModel {
  const { m, t } = nivel();
  return applyBatch(m, [parede(t, 0, 0, xa, 0, 150), parede(t, 4000, yb, 4000, 3000, 150), parede(t, 4000, 3000, 0, 3000, 150), parede(t, 0, 3000, 0, 0, 150)]).model;
}
const revisao = (m: BlueprintModel) => ({
  encostos: encostosSemJuncao(m, m.levels[0]),
  cantos: cantosEncostados(m, m.levels[0]),
  extensoes: extensoesAteEncontrar(m, m.levels[0]),
});
const volume = (m: BlueprintModel) => computeQuantities(m).paredes.reduce((s, p) => s + p.volumeM3, 0);

describe('revisão de pontas: só o reparo que muda o corpo (F2-4)', () => {
  it.each([60, 100])('T com a ponta em y = %i (dentro do corpo / na face): 2 ambientes, volume do T no eixo, nada apontado', (y) => {
    const m = emT(y);
    expect(m.spaces).toHaveLength(2);
    expect(volume(m)).toBeCloseTo(volume(emT(0)), 6);
    expect(revisao(m)).toEqual({ encostos: [], cantos: [], extensoes: [] });
  });

  it('T com 3 mm de fresta antes da face: o cômodo não fecha, e a extensão é apontada até o EIXO da hospedeira (EIXO)', () => {
    const m = emT(103);
    expect(m.spaces).toHaveLength(1);
    const r = revisao(m);
    expect(r.extensoes).toEqual([expect.objectContaining({ end: 'b', to: { x: 2000, y: 0 }, distanciaMm: 103 })]);
  });

  it('hospedeira traçada pela face ESQUERDA (y = +100): a extensão para na linha de localização dela — anda 3 mm', () => {
    const m = emT(103, 'ESQUERDA');
    expect(revisao(m).extensoes).toEqual([expect.objectContaining({ end: 'b', to: { x: 2000, y: 100 }, distanciaMm: 3 })]);
  });

  it('canto em L com as pontas sobrepostas (3960 / 40): a mitra já fecha — volume do L no eixo, nada apontado', () => {
    const m = emL(3960, 40);
    expect(volume(m)).toBeCloseTo(volume(emL(4000, 0)), 6);
    expect(revisao(m).cantos).toEqual([]);
  });

  it('canto em L com cada ponta na face de dentro da outra (3925 / 75): falta o quadrado 150 × 150 do canto de fora — apontado', () => {
    const m = emL(3925, 75);
    // 0,15 × 0,15 × 2,8 = 0,063 m³ a menos.
    expect(volume(emL(4000, 0)) - volume(m)).toBeCloseTo(0.063, 6);
    expect(revisao(m).cantos).toHaveLength(1);
  });
});

describe('ponta solta pela face (F2-4b): a ponta que entra no corpo da vizinha está ligada', () => {
  // `pontasSoltasDoNivel` alimenta a Revisão de pontas, os círculos âmbar e o detector de vãos do editor. Até aqui
  // era grau 1 no grafo de EIXOS — e a ponta na face, que desde a F2-4a fica onde está, aparecia como solta.
  const soltas = (m: BlueprintModel) => pontasSoltasDoNivel(m, m.levels[0]).map((x) => `${x.p.x},${x.p.y}`);

  it.each([60, 100])('T com a ponta em y = %i (dentro do corpo / na face): nenhuma solta', (y) => {
    expect(soltas(emT(y))).toEqual([]);
  });

  it('T com 3 mm de fresta antes da face: a ponta é solta (o cômodo não fecha)', () => {
    expect(soltas(emT(103))).toEqual(['2000,103']);
  });

  it('T com a ponta no eixo: nenhuma (grau 3, como sempre)', () => {
    expect(soltas(emT(0))).toEqual([]);
  });

  it('canto em L 3925 / 75: as duas pontas soltas — a quina de fora fica sem parede', () => {
    expect(soltas(emL(3925, 75)).sort()).toEqual(['3925,0', '4000,75']);
  });

  it('parede solta no meio do cômodo: as duas pontas soltas', () => {
    const { m, t } = nivel();
    const r = applyBatch(m, [parede(t, 0, 0, 3000, 0, 150)]).model;
    expect(soltas(r).sort()).toEqual(['0,0', '3000,0']);
  });
});
