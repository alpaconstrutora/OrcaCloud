/** Desenho de teste da divisão pelas portas (07/12/2026). */
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';

/**
 * Um andar com dois apartamentos e o corredor no meio (12 m × 7,5 m):
 *
 * Desenho: 3 faixas horizontais. Faixa de baixo (y 0..3000): Sala A (x 0..6000) | Dorm A (x 6000..12000) — porta entre elas.
 * Faixa do meio (y 3000..4500): Corredor (x 0..12000) — estreito e comprido.
 * Faixa de cima (y 4500..7500): Sala B (x 0..6000) | Dorm B (x 6000..12000) — porta entre elas.
 * Portas: Sala A ↔ Corredor, Sala B ↔ Corredor (as entradas); Corredor ↔ rua (parede da esquerda).
 */
export function andarComDoisAptos(): { m: BlueprintModel; levelId: string; id: (nome: string) => string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [
    w(0, 0, 12000, 0), w(12000, 0, 12000, 7500), w(12000, 7500, 0, 7500), w(0, 7500, 0, 0),
    w(0, 3000, 12000, 3000), w(0, 4500, 12000, 4500),
    w(6000, 0, 6000, 3000), w(6000, 4500, 6000, 7500),
  ]).model;
  const dentro = (x: number, y: number) => m.spaces.find((s) => {
    const xs = s.ring.map((p) => p.x); const ys = s.ring.map((p) => p.y);
    return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
  })!.id;
  const nomes: [string, number, number][] = [['Sala A', 3000, 1500], ['Dorm A', 9000, 1500], ['Corredor', 6000, 3750], ['Sala B', 3000, 6000], ['Dorm B', 9000, 6000]];
  m = applyBatch(m, nomes.map(([name, x, y]): Command => ({ type: 'NameSpace', spaceId: dentro(x, y), name }))).model;
  const parede = (ax: number, ay: number, bx: number, by: number) => m.walls.find((x) => x.a.x === ax && x.a.y === ay && x.b.x === bx && x.b.y === by)!.id;
  const porta = (wallId: string, offsetMm: number): Command => ({ type: 'AddOpening', wallId, kind: 'door', offsetMm, widthMm: 800, heightMm: 2100, sillMm: 0 });
  m = applyBatch(m, [
    porta(parede(6000, 0, 6000, 3000), 1000), // Sala A ↔ Dorm A
    porta(parede(6000, 4500, 6000, 7500), 1000), // Sala B ↔ Dorm B
    porta(parede(0, 3000, 12000, 3000), 2000), // Sala A ↔ Corredor
    porta(parede(0, 4500, 12000, 4500), 2000), // Sala B ↔ Corredor
    porta(parede(0, 7500, 0, 0), 3300), // Corredor ↔ rua
  ]).model;
  const id = (nome: string) => m.spaces.find((s) => s.name === nome)!.id;
  return { m, levelId, id };
}
