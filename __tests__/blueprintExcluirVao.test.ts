/**
 * EXCLUIR VÃO LIVRE (07/12/2026) — *"Hoje se eu excluir um vão o app cria automaticamente uma parede no lugar do vão.
 * Existem situações que o usuário queira que não gere parede, a exemplo do vão VL4. Então ao excluir um vão o app deve
 * perguntar"*. Fechar com parede = `DeleteOpening` (a parede já corre por baixo do vão); deixar aberto = tirar também o
 * trecho de parede do vão (`DeleteWallStretch`). Porta, janela e correr seguem saindo com a parede fechada.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { comandosDeExcluirAberturas, vaosLivres } from '../utils/blueprintExcluirVao';

/** Dois cômodos lado a lado (0..4000 e 4000..8000 × 0..3000); a parede do meio é `meio`. */
function cena(): { m: BlueprintModel; meio: string; levelId: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!.id;
  return { m, meio, levelId };
}
const vao = (wallId: string, offsetMm: number, kind: 'passage' | 'door' = 'passage'): Command => ({ type: 'AddOpening', wallId, kind, offsetMm, widthMm: 900, heightMm: 2100, sillMm: 0 });

describe('excluir vão livre', () => {
  it('vaosLivres: só os vãos livres entre as aberturas dadas', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 300), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    expect(vaosLivres(m, [vl.id, pt.id]).map((o) => o.id)).toEqual([vl.id]);
  });

  it('fechar com parede: só sai o vão — a parede fica inteira e os dois cômodos continuam separados', () => {
    const { m: m0, meio } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const lote = comandosDeExcluirAberturas(m, [m.openings[0].id], false);
    expect(lote).toEqual([{ type: 'DeleteOpening', openingId: m.openings[0].id }]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings).toHaveLength(0);
    expect(depois.walls.some((w) => w.id === meio)).toBe(true);
    expect(depois.spaces).toHaveLength(2);
  });

  it('deixar aberto: sai o vão E o trecho de parede dele, num comando só', () => {
    const { m: m0, meio } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const lote = comandosDeExcluirAberturas(m, [m.openings[0].id], true);
    expect(lote).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 1000, ateMm: 1900 }] }]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings).toHaveLength(0);
    // Sobram os dois pedaços da parede do meio (0..1000 e 1900..3000): os cômodos viram um só.
    expect(depois.walls.filter((w) => w.a.x === 4000 && w.b.x === 4000)).toHaveLength(2);
    expect(depois.spaces).toHaveLength(1);
  });

  it('dois vãos na mesma parede: um DeleteWallStretch com os dois trechos (a parede troca de id no primeiro)', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 200), vao(meio, 1800)]).model;
    const lote = comandosDeExcluirAberturas(m, m.openings.map((o) => o.id), true);
    expect(lote).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 200, ateMm: 1100 }, { deMm: 1800, ateMm: 2700 }] }]);
    expect(() => applyBatch(m, lote)).not.toThrow();
  });

  it('porta junto com o vão aberto na mesma parede: a porta sai antes do trecho (o id da parede ainda vale)', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 200), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    const lote = comandosDeExcluirAberturas(m, [vl.id, pt.id], true);
    expect(lote).toEqual([
      { type: 'DeleteOpening', openingId: pt.id },
      { type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 200, ateMm: 1100 }] },
    ]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings).toHaveLength(0);
  });
});
