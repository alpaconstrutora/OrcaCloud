/**
 * "Dividir ambiente" que não dividia (08/12/2026, print da Circulação): o ímã prende o traço na FACE da parede, mas o
 * arranjo enxerga a parede pelo EIXO — o separador de face a face ficava solto no ar e o cômodo seguia inteiro.
 * `trechosDoSeparador` leva cada ponta que cai no corpo de uma parede até o eixo dela, com a regra do guarda-corpo
 * (`trechosDoGuardaCorpo` no arranjo): traço transversal à parede prolonga reto; ponta num canto ganha uma ligação.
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

  it('traço transversal: cada ponta na face prolonga RETO até o eixo — um trecho só, e divide', () => {
    const { m, t } = emL();
    const r = trechosDoSeparador(m.walls, { x: 2100, y: 5000 }, { x: 5900, y: 5000 });
    expect(r).toEqual([{ a: { x: 2000, y: 5000 }, b: { x: 6000, y: 5000 } }]);
    expect(ambientes(gravar(m, t, r), t)).toBe(2);
  });

  it('⚠️ ponta no CANTO do L (o print): ligação até o encontro dos eixos; o traço visível não sai do lugar', () => {
    const { m, t } = emL();
    const r = trechosDoSeparador(m.walls, { x: 2100, y: 2925 }, { x: 5900, y: 2925 });
    // O traço do usuário fica em y = 2925 (a face); só a ponta da direita prolonga até o eixo, e a da esquerda liga
    // no encontro dos eixos (2000, 3000) por dentro da parede.
    expect(r).toContainEqual({ a: { x: 2100, y: 2925 }, b: { x: 6000, y: 2925 } });
    expect(r).toContainEqual({ a: { x: 2100, y: 2925 }, b: { x: 2000, y: 3000 } });
    expect(r).toHaveLength(2);
    expect(ambientes(gravar(m, t, r), t)).toBe(2);
  });

  it('ponta já no eixo — ou num separador no meio do cômodo — não muda', () => {
    const { m } = emL();
    expect(trechosDoSeparador(m.walls, { x: 2000, y: 5000 }, { x: 6000, y: 5000 })).toEqual([{ a: { x: 2000, y: 5000 }, b: { x: 6000, y: 5000 } }]);
    expect(trechosDoSeparador(m.walls, { x: 4000, y: 1500 }, { x: 5900, y: 1500 })).toEqual([{ a: { x: 4000, y: 1500 }, b: { x: 6000, y: 1500 } }]);
  });

  it('⚠️ traço em cima de um separador SOLTO antigo (o de face a face, de antes da correção) ainda liga ao eixo', () => {
    // Print de 08/12/2026, depois do #994: "O traço não divide o cômodo". O separador da 1ª tentativa ficou no mesmo
    // lugar; as pontas do traço novo caíam em cima dele, contavam como "presas" e não iam até a parede.
    const { m, t } = emL();
    const velho = [{ a: { x: 2100, y: 2925 }, b: { x: 5900, y: 2925 } }];
    const comVelho = gravar(m, t, velho);
    // Desde o kernel 0.131.0 (vazios entre os corpos) o separador antigo, de face a face, já divide sozinho.
    expect(ambientes(comVelho, t)).toBe(2);
    const r = trechosDoSeparador(m.walls, { x: 2100, y: 2925 }, { x: 5900, y: 2925 });
    expect(r).toContainEqual({ a: { x: 2100, y: 2925 }, b: { x: 6000, y: 2925 } });
    expect(r).toContainEqual({ a: { x: 2100, y: 2925 }, b: { x: 2000, y: 3000 } });
    expect(ambientes(gravar(comVelho, t, r), t)).toBe(2);
  });

  it('ponta solta no meio do cômodo (longe de parede) fica onde está', () => {
    const { m } = emL();
    expect(trechosDoSeparador(m.walls, { x: 3000, y: 5000 }, { x: 5900, y: 5000 })).toEqual([{ a: { x: 3000, y: 5000 }, b: { x: 6000, y: 5000 } }]);
  });
});
