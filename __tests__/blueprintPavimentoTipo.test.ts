/**
 * Pavimento tipo (18/09/2026, E2.1): vincular, propagar, recusar edição na
 * cópia, desvincular, remover o tipo, canônico e idempotência.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  canonicalPayload,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  snapshotHash,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';

function terreo(): { m: BlueprintModel; t: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
  m = applyBatch(m, [
    { type: 'AddOpening', wallId: m.walls[0].id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
    { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [point(0, 0)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, rotulo: 'P1' },
    { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' },
  ]).model;
  return { m, t };
}

const doNivel = (m: BlueprintModel, id: string) => ({
  walls: m.walls.filter((w) => w.levelId === id),
  openings: m.openings.filter((o) => m.walls.some((w) => w.id === o.wallId && w.levelId === id)),
  structures: m.structures.filter((s) => s.levelId === id),
  labels: m.labels.filter((l) => l.levelId === id),
  spaces: m.spaces.filter((s) => s.levelId === id),
});

describe('vincular e propagar', () => {
  it('AddLevel com tipoDeId nasce como cópia viva; editar o tipo propaga; a cópia tem uids próprios e estáveis', () => {
    const { m, t } = terreo();
    const r = applyCommand(m, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t });
    const p1 = r.model.levels[1].id;
    const copia = doNivel(r.model, p1);
    expect(copia.walls).toHaveLength(4);
    expect(copia.openings).toHaveLength(1);
    expect(copia.structures).toHaveLength(1);
    expect(copia.labels).toHaveLength(1);
    expect(copia.spaces[0]?.name).toBe('Sala');
    // Uids: diferentes dos do tipo, e os mesmos após qualquer comando.
    const uidsAntes = copia.walls.map((w) => w.uid).sort();
    expect(new Set([...uidsAntes, ...m.walls.map((w) => w.uid)]).size).toBe(8);
    // Edita o TIPO: a parede da frente engrossa e ganha camadas; a cópia acompanha, com o MESMO id.
    const idCopiaFrente = copia.walls.find((w) => w.a.x === 0 && w.a.y === 0 && w.b.x === 6000)!.id;
    const x = applyCommand(r.model, { type: 'SetThickness', wallId: m.walls[0].id, thicknessMm: 200 }).model;
    const frenteCopia = x.walls.find((w) => w.id === idCopiaFrente)!;
    expect(frenteCopia.thicknessMm).toBe(200);
    expect(doNivel(x, p1).walls.map((w) => w.uid).sort()).toEqual(uidsAntes);
    // Apaga a porta no tipo: some na cópia. Adiciona pilar no tipo: nasce na cópia.
    const y = applyBatch(x, [
      { type: 'DeleteOpening', openingId: x.openings.find((o) => o.wallId === m.walls[0].id)!.id },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [point(6000, 4000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, rotulo: 'P2' },
    ]).model;
    expect(doNivel(y, p1).openings).toHaveLength(0);
    expect(doNivel(y, p1).structures.map((s) => s.rotulo).sort()).toEqual(['P1', 'P2']);
    // Idempotente: sincronizar de novo (qualquer comando neutro) não muda o hash.
    const z = applyCommand(y, { type: 'SetLevelProps', levelId: p1, name: '1º andar' }).model;
    expect(snapshotHash(z)).toBe(snapshotHash(y));
  });

  it('editar arquitetura/estrutura NA CÓPIA é recusado com a mensagem; instalações e pavimento continuam livres', () => {
    const { m, t } = terreo();
    const r = applyCommand(m, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t });
    const p1 = r.model.levels[1].id;
    const copia = doNivel(r.model, p1);
    expect(() => applyCommand(r.model, { type: 'SetThickness', wallId: copia.walls[0].id, thicknessMm: 300 })).toThrow(/cópia do pavimento tipo "Térreo"/);
    expect(() => applyCommand(r.model, { type: 'AddWall', levelId: p1, a: point(0, 0), b: point(1000, 1000), thicknessMm: 150, heightMm: 2800 })).toThrow(/LEVEL_LINKED|cópia do pavimento tipo/);
    expect(() => applyCommand(r.model, { type: 'DeleteStructural', structuralId: copia.structures[0].id })).toThrow(/edite o tipo/);
    expect(() => applyCommand(r.model, { type: 'NameSpace', spaceId: copia.spaces[0].id, name: 'Suíte' })).toThrow(/edite o tipo/);
    // Livres: instalações e propriedades do pavimento.
    const ok = applyBatch(r.model, [
      { type: 'AddTerminal', levelId: p1, disciplina: 'ELETRICA', tipo: 'TUG', at: point(500, 500), cotaMm: 300, tipoEletrico: 'TUG', potenciaW: 100 },
      { type: 'SetLevelProps', levelId: p1, defaultHeightMm: 2700 },
    ]).model;
    expect(ok.terminais!.filter((x) => x.levelId === p1)).toHaveLength(1);
    expect(ok.levels[1].defaultHeightMm).toBe(2700);
  });

  it('desvincular deixa as cópias, agora editáveis; vincular um pavimento já desenhado DESCARTA o que ele tinha; sem corrente de tipos', () => {
    const { m, t } = terreo();
    let x = applyCommand(m, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t }).model;
    const p1 = x.levels[1].id;
    x = applyCommand(x, { type: 'SetLevelProps', levelId: p1, tipoDeId: null }).model;
    expect(x.levels[1].tipoDeId).toBeUndefined();
    const copia = doNivel(x, p1);
    expect(copia.walls).toHaveLength(4);
    x = applyCommand(x, { type: 'SetThickness', wallId: copia.walls[0].id, thicknessMm: 300 }).model; // agora pode
    // Um 2º andar desenhado à mão, depois vinculado ao térreo: a parede solta some, vira cópia.
    x = applyCommand(x, { type: 'AddLevel', name: '2º andar', elevationMm: 5600, defaultHeightMm: 2800 }).model;
    const p2 = x.levels[2].id;
    x = applyCommand(x, { type: 'AddWall', levelId: p2, a: point(100, 100), b: point(900, 100), thicknessMm: 150, heightMm: 2800 }).model;
    x = applyCommand(x, { type: 'SetLevelProps', levelId: p2, tipoDeId: t }).model;
    expect(doNivel(x, p2).walls).toHaveLength(4);
    expect(doNivel(x, p2).walls.some((w) => w.a.x === 100)).toBe(false);
    // Corrente: vincular ao 2º (que é cópia) é recusado; e o térreo (tipo de outros) não pode virar cópia.
    x = applyCommand(x, { type: 'AddLevel', name: '3º andar', elevationMm: 8400, defaultHeightMm: 2800 }).model;
    const p3 = x.levels[3].id;
    expect(() => applyCommand(x, { type: 'SetLevelProps', levelId: p3, tipoDeId: p2 })).toThrow(/já é cópia/);
    expect(() => applyCommand(x, { type: 'SetLevelProps', levelId: t, tipoDeId: p1 })).toThrow(/é tipo de outros/);
    // Remover o tipo desvincula quem dependia; as cópias ficam.
    const semTerreo = applyCommand(x, { type: 'RemoveLevel', levelId: t }).model;
    expect(semTerreo.levels.find((l) => l.id === p2)!.tipoDeId).toBeUndefined();
    expect(doNivel(semTerreo, p2).walls).toHaveLength(4);
  });

  it('canônico: `tipoDe` por índice; ida e volta byte a byte e o vínculo sobrevive', () => {
    const { m, t } = terreo();
    const x = applyCommand(m, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t }).model;
    const json = canonicalPayload(x);
    expect(json).toContain('"tipoDe":0');
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(json));
    expect(volta.levels[1].tipoDeId).toBe(volta.levels[0].id);
    expect(canonicalPayload(volta)).toBe(json);
    // E um comando qualquer depois da volta não muda o hash (a sincronização é estável).
    const depois = applyCommand(volta, { type: 'SetLevelProps', levelId: volta.levels[1].id, name: '1º andar' }).model;
    expect(snapshotHash(depois)).toBe(snapshotHash(volta));
  });
});

/**
 * SEPARADOR NO PAVIMENTO TIPO (07/12/2026). O separador (`DIVISA`) não propagava: o tipo dividido em Closet e Sala dava
 * um cômodo só em cada andar cópia, com as duas etiquetas dentro (valia a mais antiga). E na cópia ele se editava à
 * vontade (a recusa não olhava separador). Agora propaga como a parede, e na cópia é recusado. O limite do TERRENO e a
 * faixa restrita continuam do pavimento (o lote fica no térreo, que costuma ser o tipo) — não se copiam.
 */
describe('separador no pavimento tipo', () => {
  function comCopia() {
    const { m, t } = terreo();
    let x = applyCommand(m, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t }).model;
    const p1 = x.levels[1].id;
    x = applyCommand(x, { type: 'AddBoundary', levelId: t, a: point(2000, 0), b: point(2000, 4000), kind: 'DIVISA' }).model;
    const menor = x.spaces.filter((s) => s.levelId === t).sort((a, b) => a.areaMm2 - b.areaMm2)[0];
    x = applyCommand(x, { type: 'NameSpace', spaceId: menor.id, name: 'Closet' }).model;
    return { x, t, p1 };
  }
  const divisas = (m: BlueprintModel, id: string) => m.boundaries.filter((b) => b.levelId === id && b.kind === 'DIVISA');

  it('traçado no tipo, nasce na cópia: dois cômodos com os mesmos nomes; mover e apagar no tipo acompanham', () => {
    const { x, t, p1 } = comCopia();
    expect(divisas(x, p1).map((b) => [b.a, b.b])).toEqual([[point(2000, 0), point(2000, 4000)]]);
    expect(doNivel(x, p1).spaces.map((s) => s.name).sort()).toEqual(['Closet', 'Sala']);
    const idNaCopia = divisas(x, p1)[0].id;
    const movido = applyCommand(x, { type: 'MoveBoundaryVertex', boundaryId: divisas(x, t)[0].id, end: 'a', to: point(2500, 0) }).model;
    expect(movido.boundaries.find((b) => b.id === idNaCopia)!.a).toEqual(point(2500, 0));
    const apagado = applyCommand(x, { type: 'DeleteBoundary', boundaryId: divisas(x, t)[0].id }).model;
    expect(divisas(apagado, p1)).toEqual([]);
  });

  it('na cópia, separador não se traça, não se move, não se desloca, não se apaga', () => {
    const { x, p1 } = comCopia();
    const id = divisas(x, p1)[0].id;
    const recusas: Command[] = [
      { type: 'AddBoundary', levelId: p1, a: point(4000, 0), b: point(4000, 4000), kind: 'DIVISA' },
      // Sem `kind`, o kernel grava DIVISA (revisão de 07/12/2026: escapava da recusa e sumia na próxima sincronização).
      { type: 'AddBoundary', levelId: p1, a: point(4000, 0), b: point(4000, 4000) },
      { type: 'MoveBoundaryVertex', boundaryId: id, end: 'a', to: point(2500, 0) },
      { type: 'TranslateEntities', wallIds: [], boundaryIds: [id], structuralIds: [], delta: point(300, 0), manterJuncoes: false },
      { type: 'DeleteBoundary', boundaryId: id },
    ];
    for (const c of recusas) expect(() => applyCommand(x, c), c.type).toThrow(/cópia do pavimento tipo "Térreo"/);
  });

  it('o limite do terreno no tipo NÃO se copia, e na cópia continua livre', () => {
    const { x, t, p1 } = comCopia();
    const comLote = applyCommand(x, { type: 'AddBoundary', levelId: t, a: point(-5000, -5000), b: point(15000, -5000), kind: 'TERRENO' }).model;
    expect(comLote.boundaries.filter((b) => b.levelId === p1 && b.kind === 'TERRENO')).toEqual([]);
    const naCopia = applyCommand(comLote, { type: 'AddBoundary', levelId: p1, a: point(-5000, 9000), b: point(15000, 9000), kind: 'TERRENO' }).model;
    expect(naCopia.boundaries.filter((b) => b.levelId === p1 && b.kind === 'TERRENO')).toHaveLength(1);
  });

  it('canônico: ida e volta byte a byte, e um comando depois não muda o hash', () => {
    const { x } = comCopia();
    const json = canonicalPayload(x);
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(json));
    expect(canonicalPayload(volta)).toBe(json);
    const depois = applyCommand(volta, { type: 'SetLevelProps', levelId: volta.levels[1].id, name: '1º andar' }).model;
    expect(snapshotHash(depois)).toBe(snapshotHash(volta));
  });
});

/**
 * GUARDA-CORPO NO PAVIMENTO TIPO (13/12/2026, plano `2026-12-13-guarda-corpo-na-copia-do-tipo.md`). Desde o 0.111.0 o
 * guarda-corpo fecha a varanda, mas a cópia não o levava: no Garden, as 8 varandas do tipo sumiam em cada andar cópia
 * (e a área de cada unidade caía junto). Agora propaga como a parede, e na cópia é recusado.
 */
describe('guarda-corpo no pavimento tipo', () => {
  /** A sala 6×4 m do térreo ganha uma varanda em U (6 × 1,5 m): duas paredes e o guarda-corpo fechando a frente. */
  function comVaranda(copiaAntes = false) {
    const { m, t } = terreo();
    let x = m;
    if (copiaAntes) x = applyCommand(x, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t }).model;
    x = applyBatch(x, [
      { type: 'AddWall', levelId: t, a: point(0, 4000), b: point(0, 5500), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: point(6000, 4000), b: point(6000, 5500), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 5500), point(6000, 5500)], alturaMm: 1100, pecas: [{ id: 'p1', nome: 'Vidro', arranjo: 'CONTINUA' as const, de: { ref: 'PISO', mm: 0 }, ate: { ref: 'TOPO', mm: 0 }, larguraMm: 10 }] },
    ]).model;
    if (!copiaAntes) x = applyCommand(x, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t }).model;
    const p1 = x.levels.find((l) => l.name === '1º andar')!.id;
    return { x, t, p1 };
  }
  const gcs = (m: BlueprintModel, id: string) => (m.guardaCorpos ?? []).filter((g) => g.levelId === id);
  const areas = (m: BlueprintModel, id: string) => doNivel(m, id).spaces.map((s) => s.areaMm2).sort((a, b) => a - b);

  it('a cópia leva o guarda-corpo, com uid próprio e estável, e a varanda fecha nela com a mesma área', () => {
    const { x, t, p1 } = comVaranda();
    expect(areas(x, t)).toHaveLength(2); // a sala e a varanda, no tipo
    const [g] = gcs(x, p1);
    expect(g).toBeDefined();
    const [doTipo] = gcs(x, t);
    expect({ ...g, id: '', uid: '', levelId: '' }).toEqual({ ...doTipo, id: '', uid: '', levelId: '' });
    expect(g.uid).not.toBe(doTipo.uid);
    expect(areas(x, p1)).toEqual(areas(x, t));
    // Um comando qualquer depois não troca a identidade da cópia.
    const depois = applyCommand(x, { type: 'SetLevelProps', levelId: p1, name: '1º andar' }).model;
    expect(gcs(depois, p1)[0].uid).toBe(g.uid);
    expect(gcs(depois, p1)[0].id).toBe(g.id);
  });

  it('o guarda-corpo traçado no tipo DEPOIS do vínculo nasce na cópia; mudar, mover e apagar no tipo acompanham', () => {
    const { x, t, p1 } = comVaranda(true);
    expect(gcs(x, p1)).toHaveLength(1);
    expect(areas(x, p1)).toEqual(areas(x, t));
    const id = gcs(x, t)[0].id;
    const naCopia = gcs(x, p1)[0].id;
    const mudado = applyCommand(x, { type: 'SetGuardaCorpoProps', guardaCorpoId: id, alturaMm: 1300 }).model;
    expect(mudado.guardaCorpos!.find((g) => g.id === naCopia)!.alturaMm).toBe(1300);
    const movido = applyCommand(x, { type: 'MoveGuardaCorpo', guardaCorpoId: id, dx: 0, dy: -500 }).model;
    expect(movido.guardaCorpos!.find((g) => g.id === naCopia)!.pontos).toEqual([point(0, 5000), point(6000, 5000)]);
    const apagado = applyCommand(x, { type: 'DeleteGuardaCorpo', guardaCorpoId: id }).model;
    expect(gcs(apagado, p1)).toEqual([]);
    expect(areas(apagado, p1)).toHaveLength(1); // sem o guarda-corpo, a varanda abre e some
  });

  it('na cópia, guarda-corpo não se traça, não se muda, não se move, não se apaga', () => {
    const { x, p1 } = comVaranda();
    const id = gcs(x, p1)[0].id;
    const recusas: Command[] = [
      { type: 'AddGuardaCorpo', levelId: p1, tipo: 'GUARDA_CORPO', pontos: [point(0, 6000), point(6000, 6000)] },
      { type: 'SetGuardaCorpoProps', guardaCorpoId: id, alturaMm: 1300 },
      { type: 'MoveGuardaCorpo', guardaCorpoId: id, dx: 100, dy: 0 },
      { type: 'DeleteGuardaCorpo', guardaCorpoId: id },
    ];
    for (const c of recusas) expect(() => applyCommand(x, c), c.type).toThrow(/cópia do pavimento tipo "Térreo"/);
  });

  it('canônico: ida e volta byte a byte, e um comando depois não muda o hash', () => {
    const { x } = comVaranda();
    const json = canonicalPayload(x);
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(json));
    expect(canonicalPayload(volta)).toBe(json);
    const depois = applyCommand(volta, { type: 'SetLevelProps', levelId: volta.levels[1].id, name: '1º andar' }).model;
    expect(snapshotHash(depois)).toBe(snapshotHash(volta));
  });
});

/**
 * MANTER JUNÇÕES NÃO ATRAVESSA PAVIMENTO (revisão de 07/12/2026). A vizinhança de quem estica era procurada em TODOS os
 * pavimentos: deslocar um limite do 2º andar esticava a parede do térreo que tinha a ponta no mesmo ponto. Com o
 * separador copiado do tipo, isso virou caminho para uma edição na cópia vazar para o tipo.
 */
describe('manter junções fica no pavimento', () => {
  function doisAndares() {
    let m = applyBatch(emptyModel(), [
      { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 },
      { type: 'AddLevel', name: '2º andar', elevationMm: 2800, defaultHeightMm: 2800 },
    ]).model;
    const [a, b] = m.levels.map((l) => l.id);
    m = applyBatch(m, [
      { type: 'AddWall', levelId: a, a: point(0, 0), b: point(3000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddWall', levelId: b, a: point(3000, 0), b: point(3000, 3000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddBoundary', levelId: b, a: point(3000, 0), b: point(6000, 0), kind: 'TERRENO' },
    ]).model;
    const doTerreo = m.walls.find((w) => w.levelId === a)!;
    return { m, a, b, doTerreo };
  }

  it('deslocar com "manter junções" no 2º andar não estica a parede do térreo', () => {
    const { m, b, doTerreo } = doisAndares();
    const limite = m.boundaries.find((x) => x.levelId === b)!.id;
    const x = applyCommand(m, { type: 'TranslateEntities', wallIds: [], boundaryIds: [limite], structuralIds: [], delta: point(0, 500), manterJuncoes: true }).model;
    expect(x.walls.find((w) => w.id === doTerreo.id)!.b).toEqual(point(3000, 0));
  });

  it('mover a ponta com "manter junções" no 2º andar não leva a parede do térreo', () => {
    const { m, b, doTerreo } = doisAndares();
    const parede = m.walls.find((w) => w.levelId === b)!.id;
    const x = applyCommand(m, { type: 'MoveVertex', wallId: parede, end: 'a', to: point(3500, 0), manterJuncoes: true }).model;
    expect(x.walls.find((w) => w.id === doTerreo.id)!.b).toEqual(point(3000, 0));
  });
});
