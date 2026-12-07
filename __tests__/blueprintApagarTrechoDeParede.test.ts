/**
 * APAGAR UM TRECHO DE PAREDE (07/12/2026) — `DeleteWallStretch`, o que "Unir ambientes" usa para tirar só o lado
 * comum de uma parede longa (a do corredor serve a vários cômodos). Num comando só: a união é UM Ctrl+Z.
 */
import { describe, expect, it } from 'vitest';
import { applyCommand, emptyModel, KernelError, point, type BlueprintModel } from '../utils/blueprintKernel';

function comParede(): { m: BlueprintModel; wallId: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  m = applyCommand(m, { type: 'AddWall', levelId, a: point(0, 0), b: point(12000, 0), thicknessMm: 150, heightMm: 2800 }).model;
  const wallId = m.walls[0].id;
  for (const offsetMm of [2000, 7000]) m = applyCommand(m, { type: 'AddOpening', wallId, kind: 'door', offsetMm, widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
  return { m, wallId };
}
const pontas = (m: BlueprintModel) => m.walls.map((w) => [w.a.x, w.b.x]).sort((a, b) => a[0] - b[0]);

describe('DeleteWallStretch', () => {
  it('trecho do meio: sobram duas paredes, cada porta na sua, com o offset refeito', () => {
    const { m: m0, wallId } = comParede();
    const { model: m } = applyCommand(m0, { type: 'DeleteWallStretch', wallId, trechos: [{ deMm: 4000, ateMm: 6000 }] });
    expect(pontas(m)).toEqual([[0, 4000], [6000, 12000]]);
    const [esq, dir] = [...m.walls].sort((a, b) => a.a.x - b.a.x);
    expect(m.openings.map((o) => [o.wallId, o.offsetMm]).sort()).toEqual([[esq.id, 2000], [dir.id, 1000]].sort());
    expect(esq.uid).toBe(m0.walls[0].uid);
    expect(esq.thicknessMm).toBe(150);
  });

  it('trecho na ponta: sobra uma parede só', () => {
    const { m: m0, wallId } = comParede();
    const { model: m } = applyCommand(m0, { type: 'DeleteWallStretch', wallId, trechos: [{ deMm: 0, ateMm: 6000 }] });
    expect(pontas(m)).toEqual([[6000, 12000]]);
    expect(m.openings.map((o) => o.offsetMm)).toEqual([1000]);
  });

  it('a porta atravessada pelo trecho sai junto; vários trechos num comando', () => {
    const { m: m0, wallId } = comParede();
    const r = applyCommand(m0, { type: 'DeleteWallStretch', wallId, trechos: [{ deMm: 2400, ateMm: 3000 }, { deMm: 9000, ateMm: 12000 }] });
    expect(pontas(r.model)).toEqual([[0, 2400], [3000, 9000]]);
    expect(r.model.openings.map((o) => o.offsetMm)).toEqual([4000]);
    expect(r.diff.deleted).toContain(m0.openings.find((o) => o.offsetMm === 2000)!.id);
  });

  it('a parede inteira: some, com as portas', () => {
    const { m: m0, wallId } = comParede();
    const { model: m } = applyCommand(m0, { type: 'DeleteWallStretch', wallId, trechos: [{ deMm: 0, ateMm: 12000 }] });
    expect(m.walls).toEqual([]);
    expect(m.openings).toEqual([]);
  });

  it('trecho fora da parede ou vazio: recusa', () => {
    const { m, wallId } = comParede();
    expect(() => applyCommand(m, { type: 'DeleteWallStretch', wallId, trechos: [{ deMm: 13000, ateMm: 14000 }] })).toThrow(KernelError);
    expect(() => applyCommand(m, { type: 'DeleteWallStretch', wallId, trechos: [] })).toThrow(KernelError);
  });
});

// Revisão de 07/12/2026: parede DIAGONAL — o kernel exige milímetro inteiro; sem arredondar, a sobra não se movia mais.
describe('DeleteWallStretch · parede diagonal', () => {
  it('as pontas da sobra e o offset das portas saem em milímetro inteiro (e o offset nunca negativo)', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = m.levels[0].id;
    m = applyCommand(m, { type: 'AddWall', levelId, a: point(0, 1000), b: point(6000, 2000), thicknessMm: 150, heightMm: 2800 }).model;
    const wallId = m.walls[0].id;
    m = applyCommand(m, { type: 'AddOpening', wallId, kind: 'door', offsetMm: 4000, widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
    const r = applyCommand(m, { type: 'DeleteWallStretch', wallId, trechos: [{ deMm: 0, ateMm: 3041.38 }] }).model;
    for (const w of r.walls) for (const v of [w.a.x, w.a.y, w.b.x, w.b.y]) expect(Number.isInteger(v)).toBe(true);
    expect(Number.isInteger(r.openings[0].offsetMm)).toBe(true);
    expect(r.openings[0].offsetMm).toBeGreaterThanOrEqual(0);
  });
});
