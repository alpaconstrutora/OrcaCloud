/**
 * CORTAR TRECHO DE PAREDE (07/12/2026) — ponto 6: *"como criar uma divisão em uma parede para gerar união de ambientes?
 * Como cortar / dividir paredes?"* Decisão: ferramenta "Cortar trecho" — parede selecionada, dois cliques ao longo
 * dela, o trecho entre os cliques sai (`DeleteWallStretch`, o mesmo do Unir e do Excluir vão). Se juntar cômodos com
 * nome, fica o do maior (`planoComNomesJuntados`); as aberturas no trecho saem junto e o editor pergunta antes.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { planoDeCortarTrecho } from '../utils/blueprintCortarTrecho';

/** Dois cômodos lado a lado (0..4000 e 4000..8000 × 0..3000); a parede do meio é `meio`. */
function cena(): { m: BlueprintModel; meio: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  return { m, meio: m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!.id };
}
const nomear = (m: BlueprintModel, x: number, name: string): BlueprintModel => {
  const s = m.spaces.find((e) => e.ring.some((p) => p.x < x) && e.ring.some((p) => p.x > x))!;
  return applyCommand(m, { type: 'NameSpace', spaceId: s.id, name }).model;
};
function plano(p: ReturnType<typeof planoDeCortarTrecho>) {
  if ('motivo' in p) throw new Error(`esperava o plano, veio o motivo: ${p.motivo}`);
  return p;
}

describe('planoDeCortarTrecho', () => {
  it('os cliques são projetados no eixo da parede (fora dele ou fora de ordem) e o trecho entre eles sai: os cômodos viram um', () => {
    const { m, meio } = cena();
    // Clique fora do eixo (x = 4060 e 3950) e de trás para frente: vale a projeção, de 800 a 2200.
    const p = plano(planoDeCortarTrecho(m, meio, point(3950, 2200), point(4060, 800)));
    expect(p.comandos).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 800, ateMm: 2200 }] }]);
    expect(p.aberturas).toEqual([]);
    const depois = applyBatch(m, p.comandos).model;
    expect(depois.spaces).toHaveLength(1);
    expect(depois.walls.filter((w) => w.a.x === 4000 && w.b.x === 4000)).toHaveLength(2);
  });

  it('clique além da ponta da parede vale a ponta: cortar até o fim deixa um pedaço só', () => {
    const { m, meio } = cena();
    const p = plano(planoDeCortarTrecho(m, meio, point(4000, 1500), point(4000, 9000)));
    expect(p.comandos).toEqual([{ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 1500, ateMm: 3000 }] }]);
  });

  it('cômodos com nome: fica o nome do maior (regra do Unir) e o plano diz quem juntou', () => {
    const { m: m0, meio } = cena();
    const m = nomear(nomear(m0, 2000, 'Sala'), 6000, 'Cozinha');
    const p = plano(planoDeCortarTrecho(m, meio, point(4000, 1000), point(4000, 2000)));
    expect(p.juntados).toHaveLength(1);
    expect(p.juntados[0].nomes.sort()).toEqual(['Cozinha', 'Sala']);
    expect(p.comandos.at(-1)).toEqual({ type: 'DeleteWallStretch', wallId: meio, trechos: [{ deMm: 1000, ateMm: 2000 }] });
  });

  it('abertura dentro do trecho: o plano a lista (sai junto); a que fica fora, não', () => {
    const { m: m0, meio } = cena();
    const m = applyBatch(m0, [
      { type: 'AddOpening', wallId: meio, kind: 'door', offsetMm: 1100, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio, kind: 'door', offsetMm: 2300, widthMm: 600, heightMm: 2100, sillMm: 0 },
    ]).model;
    const p = plano(planoDeCortarTrecho(m, meio, point(4000, 1000), point(4000, 2000)));
    expect(p.aberturas).toEqual([m.openings[0].id]);
  });

  it('dois cliques no mesmo ponto da parede: motivo, nada a cortar', () => {
    const { m, meio } = cena();
    expect(planoDeCortarTrecho(m, meio, point(4000, 1000), point(4100, 1000))).toEqual({ motivo: 'Clique em dois pontos diferentes ao longo da parede.' });
  });

  it('parede curva ou que não existe mais: motivo', () => {
    const { m, meio } = cena();
    const curva: BlueprintModel = { ...m, walls: m.walls.map((w) => (w.id === meio ? { ...w, arco: { centro: point(1000, 1500), raioMm: 3000 } } : w)) as BlueprintModel['walls'] };
    expect(planoDeCortarTrecho(curva, meio, point(4000, 1000), point(4000, 2000))).toEqual({ motivo: 'Parede curva: o corte de trecho só vale em parede reta.' });
    expect(planoDeCortarTrecho(m, 'wal_inexistente', point(4000, 1000), point(4000, 2000))).toEqual({ motivo: 'A parede não existe mais.' });
  });
});
