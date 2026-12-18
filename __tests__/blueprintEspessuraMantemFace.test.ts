/**
 * MUDAR A ESPESSURA MANTÉM A LIGAÇÃO NA FACE (F2-5, 17/12/2026 — `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`).
 *
 * Desde a F2-4 a ponta que morre na FACE de outra parede fica lá: é ligação, e fecha o ambiente pelo vazio entre os
 * corpos. Então a face que se move leva a ponta junto, como o vértice compartilhado sempre levou:
 * - `SetThickness` / `SetWallLayers`: a ponta na face que andou vai para a face nova, pela direção da própria parede;
 * - `TranslateEntities` com `manterJuncoes` (arraste, e o lote do editor que mantém a face traçada): idem.
 *
 * Cena: caixa 4 × 3 m de paredes de 150 (faces da de baixo em y = ±75); um ramo desce do topo até a face de cima
 * da de baixo. Dados sintéticos (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  deslocamentoParaManterFace,
  emptyModel,
  point,
  type AlinhamentoParede,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';

function nivel(): { m: BlueprintModel; t: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, t: m.levels[0].id };
}
const parede = (t: string, ax: number, ay: number, bx: number, by: number, alinhamento?: AlinhamentoParede): Command => ({
  type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800, ...(alinhamento ? { alinhamento } : {}),
});
/** A caixa; a de baixo (índice 0) é a hospedeira, e `extras` vêm depois. */
function caixa(extras: (t: string) => Command[], alinhamento?: AlinhamentoParede): BlueprintModel {
  const { m, t } = nivel();
  return applyBatch(m, [
    parede(t, 0, 0, 4000, 0, alinhamento),
    parede(t, 4000, 0, 4000, 3000),
    parede(t, 4000, 3000, 0, 3000),
    parede(t, 0, 3000, 0, 0),
    ...extras(t),
  ]).model;
}
const ramoDeCima = (t: string) => [parede(t, 2000, 3000, 2000, 75)];
const espessura = (m: BlueprintModel, mm: number): BlueprintModel =>
  applyCommand(m, { type: 'SetThickness', wallId: m.walls[0].id, thicknessMm: mm }).model;
/** O lote do editor (`mudarEspessura`): espessura + translação do eixo que mantém a face traçada. */
function espessuraComoOEditor(m: BlueprintModel, mm: number): BlueprintModel {
  const host = m.walls[0];
  const delta = deslocamentoParaManterFace(host, mm);
  const lote: Command[] = [{ type: 'SetThickness', wallId: host.id, thicknessMm: mm }];
  if (delta.x !== 0 || delta.y !== 0) {
    lote.push({ type: 'TranslateEntities', wallIds: [host.id], boundaryIds: [], structuralIds: [], delta, manterJuncoes: true });
  }
  return applyBatch(m, lote).model;
}

describe('SetThickness: a ponta na face anda com a face', () => {
  it('150 → 100 pelo EIXO: a face de cima vai de 75 para 50, o ramo desce 25 mm e a sala segue dividida', () => {
    const m = caixa(ramoDeCima);
    expect(m.spaces).toHaveLength(2);
    const depois = espessura(m, 100);
    expect(depois.walls[4].b).toEqual({ x: 2000, y: 50 });
    expect(depois.spaces).toHaveLength(2);
  });

  it('150 → 200: a face sobe para 100 e o ramo encurta 25 mm (sem entrar no corpo)', () => {
    expect(espessura(caixa(ramoDeCima), 200).walls[4].b).toEqual({ x: 2000, y: 100 });
  });

  it('a ponta `a` que anda leva a porta junto no MUNDO: o offset cresce o que a ponta recuou', () => {
    // Ramo traçado de baixo para cima: `a` na face, porta a 1000 mm de `a` (de y = 1075 a 1875 no mundo).
    const m = caixa((t) => [parede(t, 2000, 75, 2000, 3000)]);
    const comPorta = applyCommand(m, { type: 'AddOpening', wallId: m.walls[4].id, offsetMm: 1000, kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
    const depois = espessura(comPorta, 100);
    expect(depois.walls[4].a).toEqual({ x: 2000, y: 50 });
    expect(depois.openings[0].offsetMm).toBe(1025);
  });

  it('o separador que termina na face anda junto', () => {
    const m = caixa((t) => [{ type: 'AddBoundary', levelId: t, a: point(2000, 2925), b: point(2000, 75), kind: 'DIVISA' }]);
    expect(m.spaces).toHaveLength(2);
    const depois = espessura(m, 100);
    expect(depois.boundaries[0].b).toEqual({ x: 2000, y: 50 });
    expect(depois.spaces).toHaveLength(2);
  });

  it('não mexe no que NÃO está na face: ponta a 10 mm dela, parede paralela, ponta além da extensão', () => {
    const m = caixa((t) => [
      parede(t, 1000, 3000, 1000, 85), // 10 mm antes da face
      parede(t, 500, 400, 3500, 400), // paralela, solta no meio
      parede(t, 4500, 3000, 4500, 75), // na altura da face, mas fora da parede (x > 4000 + 75)
    ]);
    const depois = espessura(m, 100);
    expect(depois.walls.slice(4).map((w) => [w.a, w.b])).toEqual(m.walls.slice(4).map((w) => [w.a, w.b]));
  });
});

describe('o lote do editor numa parede traçada pela face', () => {
  it('ESQUERDA (traço em y = −75): a face traçada fica, o ramo de baixo não se mexe; o de cima vai de 75 para 25', () => {
    const m = caixa((t) => [parede(t, 2000, 3000, 2000, 75), parede(t, 1000, -3000, 1000, -75)], 'ESQUERDA');
    const depois = espessuraComoOEditor(m, 100);
    expect(depois.walls[0].a.y).toBe(-25);
    expect(depois.walls[4].b).toEqual({ x: 2000, y: 25 });
    expect(depois.walls[5].b).toEqual({ x: 1000, y: -75 });
  });
});

describe('TranslateEntities com manterJuncoes: a ponta na face acompanha o arraste', () => {
  it('a de baixo sobe 300: o ramo que morria na face de cima passa a morrer em 375', () => {
    const m = caixa(ramoDeCima);
    const host = m.walls[0];
    const depois = applyCommand(m, { type: 'TranslateEntities', wallIds: [host.id], boundaryIds: [], delta: point(0, 300), manterJuncoes: true }).model;
    expect(depois.walls[4].b).toEqual({ x: 2000, y: 375 });
  });

  it('sem manterJuncoes o ramo fica onde estava (é o MOVE do CAD)', () => {
    const m = caixa(ramoDeCima);
    const depois = applyCommand(m, { type: 'TranslateEntities', wallIds: [m.walls[0].id], boundaryIds: [], delta: point(0, 300), manterJuncoes: false }).model;
    expect(depois.walls[4].b).toEqual({ x: 2000, y: 75 });
  });
});

describe('anel de eixo do ambiente que só o vazio fecha: lados QUASE paralelos (achado no Garden, 17/12/2026)', () => {
  // Garden, Torre B: afinar uma parede fez um cômodo passar a fechar só pelo vazio, e o anel de eixo derivado saiu com
  // y = 164 699 — a face de uma parede (x 45 481,5, vertical) seguida de um separador torto em 0,5 mm por 1 m. Os
  // dois lados quase paralelos, levados a distâncias diferentes (76,5 e 0), cruzavam longe. Igual na main (kernel
  // 0.132.0): é da F2-1, achado ao conferir a F2-5 no caso real.
  it('a face de uma parede seguida de um separador torto em 1 mm: o anel fica na caixa da sala', () => {
    const m = caixa((t) => [
      parede(t, 2000, 3000, 2000, 1500), // a parede que desce do topo: face direita em x = 2075
      { type: 'AddBoundary', levelId: t, a: point(2075, 1500), b: point(2076, 75), kind: 'DIVISA' },
    ]);
    for (const s of m.spaces) {
      for (const p of s.ring) {
        expect(p.x).toBeGreaterThanOrEqual(-1);
        expect(p.x).toBeLessThanOrEqual(4001);
        expect(p.y).toBeGreaterThanOrEqual(-1);
        expect(p.y).toBeLessThanOrEqual(3001);
      }
    }
  });
});
