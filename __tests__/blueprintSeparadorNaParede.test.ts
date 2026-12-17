/**
 * "Dividir ambiente" que não dividia (08/12/2026, print da Circulação): o ímã prende o traço na FACE da parede, e até
 * o kernel 0.130.0 o arranjo enxergava a parede pelo EIXO — o separador de face a face ficava solto no ar. A correção
 * de então levava cada ponta ao eixo. Desde a F2-1 (kernel 0.131.0) o ambiente é o vazio entre os corpos e a ponta na
 * face já divide; desde a F2-4 (17/12/2026) `trechosDoSeparador` só acerta a ponta com a FACE: apara o que entrou na
 * parede e prolonga a que parou até 50 mm antes dela. Nenhum trecho dentro da parede, nenhuma ligação ao eixo.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type Point } from '../utils/blueprintKernel';
import { trechosDoSeparador } from '../utils/blueprintSeparadorNaParede';

/**
 * A Circulação em L do print: embaixo 0..6000 × 0..3000; em cima 2000..6000 × 3000..8000. No canto de dentro do L,
 * a parede de 200 sobe de (2000,3000) e a de 150 vai para a esquerda — o canto do cômodo fica em (2100, 2925).
 */
function emL(): { m: BlueprintModel; t: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800 });
  m = applyBatch(m, [
    w(0, 0, 6000, 0, 200),
    w(6000, 0, 6000, 8000, 200),
    w(6000, 8000, 2000, 8000, 200),
    w(2000, 8000, 2000, 3000, 200),
    w(2000, 3000, 0, 3000, 150),
    w(0, 3000, 0, 0, 150),
  ]).model;
  return { m, t };
}

const ambientes = (m: BlueprintModel, t: string) => m.spaces.filter((s) => s.levelId === t).length;
const gravar = (m: BlueprintModel, t: string, trechos: { a: Point; b: Point }[]) =>
  applyBatch(m, trechos.map((s): Command => ({ type: 'AddBoundary', levelId: t, a: s.a, b: s.b, kind: 'DIVISA' }))).model;

describe('trechosDoSeparador', () => {
  it('o separador de FACE a FACE, como foi gravado, já divide (vazios, kernel 0.131.0 — era o defeito de 08/12)', () => {
    const { m, t } = emL();
    expect(ambientes(m, t)).toBe(1);
    expect(ambientes(gravar(m, t, [{ a: { x: 2100, y: 5000 }, b: { x: 5900, y: 5000 } }]), t)).toBe(2);
  });

  it('F2-4: pontas na face ficam onde o ímã as pôs — um trecho só, de face a face, e divide', () => {
    const { m, t } = emL();
    const r = trechosDoSeparador(m.walls, { x: 2100, y: 5000 }, { x: 5900, y: 5000 });
    expect(r).toEqual([{ a: { x: 2100, y: 5000 }, b: { x: 5900, y: 5000 } }]);
    expect(ambientes(gravar(m, t, r), t)).toBe(2);
  });

  it('F2-4: ponta que parou 30 mm antes da face prolonga RETO até a face (não mais até o eixo)', () => {
    const { m, t } = emL();
    const r = trechosDoSeparador(m.walls, { x: 2130, y: 5000 }, { x: 5870, y: 5000 });
    expect(r).toEqual([{ a: { x: 2100, y: 5000 }, b: { x: 5900, y: 5000 } }]);
    expect(ambientes(gravar(m, t, r), t)).toBe(2);
  });

  it('F2-4: ponta DENTRO da parede (no eixo) volta até a face — nenhum trecho dentro da parede', () => {
    const { m } = emL();
    // Paredes de 200 em x = 2000 e x = 6000: faces em 2100 e 5900.
    expect(trechosDoSeparador(m.walls, { x: 2000, y: 5000 }, { x: 6000, y: 5000 })).toEqual([{ a: { x: 2100, y: 5000 }, b: { x: 5900, y: 5000 } }]);
    // A da esquerda solta no meio do cômodo fica; a da direita, no eixo, volta à face.
    expect(trechosDoSeparador(m.walls, { x: 4000, y: 1500 }, { x: 6000, y: 1500 })).toEqual([{ a: { x: 4000, y: 1500 }, b: { x: 5900, y: 1500 } }]);
  });

  it('⚠️ ponta no CANTO do L (o print): fica no canto do cômodo — sem a ligação até o encontro dos eixos de antes', () => {
    const { m, t } = emL();
    const r = trechosDoSeparador(m.walls, { x: 2100, y: 2925 }, { x: 5900, y: 2925 });
    expect(r).toEqual([{ a: { x: 2100, y: 2925 }, b: { x: 5900, y: 2925 } }]);
    expect(ambientes(gravar(m, t, r), t)).toBe(2);
  });

  it('traço paralelo correndo rente à face, e ponta solta no meio do cômodo: ficam onde estão', () => {
    const { m } = emL();
    expect(trechosDoSeparador(m.walls, { x: 3000, y: 5000 }, { x: 5900, y: 5000 })).toEqual([{ a: { x: 3000, y: 5000 }, b: { x: 5900, y: 5000 } }]);
    expect(trechosDoSeparador(m.walls, { x: 2100, y: 4000 }, { x: 2100, y: 6000 })).toEqual([{ a: { x: 2100, y: 4000 }, b: { x: 2100, y: 6000 } }]);
  });
});
