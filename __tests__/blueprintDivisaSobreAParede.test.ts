/**
 * LINHA DE DIVISA SOBRE A PAREDE (18/12/2026, kernel 0.134.0). No Garden, a escada tinha separadores desenhados nas
 * FACES das paredes dela (o contorno de fora e o de dentro) e tracinhos atravessando a espessura: com o eixo das
 * paredes, fechavam faixas em U dentro do corpo da parede — dois ambientes "a classificar" de 0,5 m² que ninguém
 * desenhou. O ambiente cujo interior é corpo de parede sai. Os separadores ficam: o contorno desenhado na face continua
 * valendo para a escada (não muda a área de ninguém — no Garden, 183 ambientes mudariam se a linha na face sumisse).
 * Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';

/** Sala 6 × 4 m (paredes de 200) com uma caixa de escada em U encostada em cima (x 2000..4000, de y 1500 até a parede). */
function salaComEscada(separadores: [number, number, number, number][]): { m: BlueprintModel; t0: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t0 = m.levels[0].id;
  const paredes: [number, number, number, number][] = [
    [0, 0, 6000, 0],
    [6000, 0, 6000, 4000],
    [6000, 4000, 0, 4000],
    [0, 4000, 0, 0],
    [2000, 1500, 2000, 4000],
    [4000, 1500, 4000, 4000],
  ];
  m = applyBatch(m, [
    ...paredes.map(([ax, ay, bx, by]) => ({ type: 'AddWall', levelId: t0, a: point(ax, ay), b: point(bx, by), thicknessMm: 200, heightMm: 2800 }) as Command),
    ...separadores.map(([ax, ay, bx, by]) => ({ type: 'AddBoundary', levelId: t0, a: point(ax, ay), b: point(bx, by), kind: 'DIVISA' }) as Command),
  ]).model;
  return { m, t0 };
}

/** O fechamento da escada, de face a face, como no Garden. */
const FECHA: [number, number, number, number] = [2100, 1500, 3900, 1500];
/** O contorno de fora e o de dentro, nas faces das paredes da escada, mais os tracinhos que atravessam a espessura. */
const NAS_FACES: [number, number, number, number][] = [
  [1900, 1500, 1900, 3900],
  [2100, 1500, 2100, 3900],
  [2100, 3900, 3900, 3900],
  [3900, 3900, 3900, 1500],
  [4100, 3900, 4100, 1500],
  [1900, 1500, 2100, 1500],
  [3900, 1500, 4100, 1500],
];

const areasM2 = (m: BlueprintModel, t0: string) => m.spaces.filter((s) => s.levelId === t0).map((s) => Math.round(s.areaMm2 / 1e4) / 100).sort((a, b) => a - b);

describe('separador que corre dentro da parede', () => {
  it('só o fechamento: a escada e a sala, nada mais', () => {
    const { m, t0 } = salaComEscada([FECHA]);
    expect(areasM2(m, t0)).toHaveLength(2);
  });

  it('com os contornos nas faces e os tracinhos: dois ambientes, sem faixa dentro da parede', () => {
    const { m, t0 } = salaComEscada([FECHA, ...NAS_FACES]);
    const areas = areasM2(m, t0);
    expect(areas).toHaveLength(2);
    expect(areas[0]).toBeGreaterThan(4);
  });

  it('separador que atravessa o vão continua separando', () => {
    // Um separador no meio da sala (fora de qualquer parede): três ambientes.
    const { m, t0 } = salaComEscada([FECHA, ...NAS_FACES, [1000, 0, 1000, 4000]]);
    expect(areasM2(m, t0)).toHaveLength(3);
  });
});
