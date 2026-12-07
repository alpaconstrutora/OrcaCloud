/**
 * EXCLUIR VÃO LIVRE (07/12/2026) — *"Hoje se eu excluir um vão o app cria automaticamente uma parede no lugar do vão.
 * Existem situações que o usuário queira que não gere parede, a exemplo do vão VL4. Então ao excluir um vão o app deve
 * perguntar"*. Escolha do usuário: **Fechar com parede · Trocar por separador · Juntar os ambientes · Cancelar**.
 * Fechar = `DeleteOpening` (a parede já corre por baixo do vão); separador = tirar o trecho de parede e traçar um
 * separador no eixo dele (os cômodos seguem separados, sem material); juntar = tirar o trecho e deixar os dois cômodos
 * virarem um, com a regra de nomes do Unir. Porta, janela e correr saem sempre fechando com parede.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { planoDeExcluirVaos, vaosLivres } from '../utils/blueprintExcluirVao';

/** Dois cômodos lado a lado (0..4000 e 4000..8000 × 0..3000); a parede do meio é `meio`, a de baixo `fachada`. */
function cena(): { m: BlueprintModel; meio: string; fachada: string; levelId: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!.id;
  const fachada = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!.id;
  return { m, meio, fachada, levelId };
}
const vao = (wallId: string, offsetMm: number, kind: 'passage' | 'door' = 'passage'): Command => ({ type: 'AddOpening', wallId, kind, offsetMm, widthMm: 900, heightMm: 2100, sillMm: 0 });
const nomear = (m: BlueprintModel, x: number, name: string): BlueprintModel => {
  const s = m.spaces.find((e) => e.ring.some((p) => p.x < x) && e.ring.some((p) => p.x > x))!;
  return applyCommand(m, { type: 'NameSpace', spaceId: s.id, name }).model;
};
function comandos<T>(p: { comandos: T } | { motivo: string }): T {
  if ('motivo' in p) throw new Error(`esperava comandos, veio o motivo: ${p.motivo}`);
  return p.comandos;
}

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
    const lote = planoDeExcluirVaos(m, [m.openings[0].id]).PAREDE.comandos;
    expect(lote).toEqual([{ type: 'DeleteOpening', openingId: m.openings[0].id }]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings).toHaveLength(0);
    expect(depois.walls.some((w) => w.id === meio)).toBe(true);
    expect(depois.spaces).toHaveLength(2);
  });

  it('trocar por separador: sai o trecho de parede e entra um separador no eixo dele — os cômodos seguem dois', () => {
    const { m: m0, meio, levelId } = cena();
    const m = applyCommand(m0, vao(meio, 1000)).model;
    const lote = comandos(planoDeExcluirVaos(m, [m.openings[0].id]).SEPARADOR);
    expect(lote).toEqual([
      { type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 1000, ateMm: 1900 }] },
      { type: 'AddBoundary', levelId, a: point(4000, 1000), b: point(4000, 1900), kind: 'DIVISA' },
    ]);
    const depois = applyBatch(m, lote).model;
    expect(depois.openings).toHaveLength(0);
    expect(depois.boundaries.filter((b) => b.kind === 'DIVISA')).toHaveLength(1);
    expect(depois.spaces).toHaveLength(2);
  });

  it('juntar os ambientes: sai o trecho de parede e os cômodos viram um; fica o nome do maior', () => {
    const { m: m0, meio } = cena();
    let m = applyCommand(m0, vao(meio, 1000)).model;
    m = nomear(m, 2000, 'Sala');
    m = nomear(m, 6000, 'Cozinha');
    const plano = planoDeExcluirVaos(m, [m.openings[0].id]).JUNTAR;
    if ('motivo' in plano) throw new Error(plano.motivo);
    expect(plano.juntados).toHaveLength(1);
    expect(plano.juntados[0].nomes.sort()).toEqual(['Cozinha', 'Sala']);
    const depois = applyBatch(m, plano.comandos).model;
    expect(depois.spaces).toHaveLength(1);
    expect(depois.labels.filter((l) => l.name !== '')).toHaveLength(1);
  });

  it('vão de fachada: juntar fica desligado com o motivo; separador e parede seguem valendo', () => {
    const { m: m0, fachada } = cena();
    const m = applyCommand(m0, vao(fachada, 1000)).model;
    const plano = planoDeExcluirVaos(m, [m.openings[0].id]);
    expect(plano.JUNTAR).toEqual({ motivo: expect.stringMatching(/fachada/i) });
    expect(applyBatch(m, comandos(plano.SEPARADOR)).model.spaces).toHaveLength(2);
  });

  it('dois vãos na mesma parede: um DeleteWallStretch com os dois trechos (a parede troca de id no primeiro)', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 200), vao(meio, 1800)]).model;
    const ids = m.openings.map((o) => o.id);
    const plano = planoDeExcluirVaos(m, ids);
    expect(comandos(plano.JUNTAR)[0]).toEqual({ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 200, ateMm: 1100 }, { deMm: 1800, ateMm: 2700 }] });
    expect(applyBatch(m, comandos(plano.SEPARADOR)).model.spaces).toHaveLength(2);
  });

  it('porta junto com o vão na mesma parede: a porta sai antes do trecho (o id da parede ainda vale)', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [vao(meio, 200), vao(meio, 1800, 'door')]).model;
    const [vl, pt] = m.openings;
    const lote = comandos(planoDeExcluirVaos(m, [vl.id, pt.id]).JUNTAR);
    expect(lote).toEqual([
      { type: 'DeleteOpening', openingId: pt.id },
      { type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 200, ateMm: 1100 }] },
    ]);
    expect(applyBatch(m, lote).model.openings).toHaveLength(0);
  });
});
