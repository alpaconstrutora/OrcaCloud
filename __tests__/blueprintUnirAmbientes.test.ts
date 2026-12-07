/**
 * UNIR AMBIENTES (07/12/2026, ferramentas da tela Ambientes): o plano tira o que separa os cômodos marcados — o
 * separador e, se houver, só o TRECHO comum da parede — e fica com o nome, o uso e a unidade do MAIOR. Um lote só.
 */
import { describe, expect, it } from 'vitest';
import { aplicarLote, applyBatch, applyCommand, emptyModel, point, pointInPolygon, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { planoComNomesJuntados, planoDeExclusao, planoDeUniao } from '../utils/blueprintUnirAmbientes';
import { andarComDoisAptos } from './fixtures/andarComDoisAptos';

const doPavimento = (m: BlueprintModel, levelId: string) => m.spaces.filter((s) => s.levelId === levelId);
const contendo = (m: BlueprintModel, x: number, y: number) =>
  m.spaces.find((s) => {
    const xs = s.ring.map((p) => p.x);
    const ys = s.ring.map((p) => p.y);
    return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
  })!;

function plano(m: BlueprintModel, ids: string[]) {
  const p = planoDeUniao(m, ids);
  if ('motivo' in p) throw new Error(p.motivo);
  return p;
}

describe('planoDeUniao', () => {
  it('separador simples: apaga o separador, sem parede, e o cômodo volta a ser um', () => {
    const { m: m0, levelId } = andarComDoisAptos();
    const m1 = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    const p = plano(m1, [contendo(m1, 1000, 1500).id, contendo(m1, 4000, 1500).id]);
    expect(p.paredes).toEqual([]);
    expect(p.separadores).toBe(1);
    const m = applyBatch(m1, p.comandos).model;
    expect(doPavimento(m, levelId)).toHaveLength(doPavimento(m0, levelId).length);
    expect(contendo(m, 1000, 1500).name).toBe('Sala A');
  });

  it('parede com porta entre os dois: tira só esse trecho, com a porta, e diz o comprimento', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const p = plano(m0, [id('Sala A'), id('Dorm A')]);
    expect(p.paredes).toEqual([{ wallId: expect.any(String), comprimentoMm: 3000 }]);
    expect(p.aberturas).toHaveLength(1);
    const m = applyBatch(m0, p.comandos).model;
    expect(doPavimento(m, levelId)).toHaveLength(doPavimento(m0, levelId).length - 1);
    expect(Math.round(contendo(m, 3000, 1500).areaMm2 / 1e6)).toBeGreaterThanOrEqual(34);
    expect(m.openings).toHaveLength(m0.openings.length - 1);
  });

  it('parede longa (a do corredor): sai só o lado comum; o resto da parede fica', () => {
    const { m: m0, id } = andarComDoisAptos();
    const p = plano(m0, [id('Sala A'), id('Corredor')]);
    expect(p.paredes.map((x) => x.comprimentoMm)).toEqual([6000]);
    const m = applyBatch(m0, p.comandos).model;
    expect(m.walls.some((w) => w.a.y === 3000 && w.b.y === 3000 && Math.min(w.a.x, w.b.x) === 6000 && Math.max(w.a.x, w.b.x) === 12000)).toBe(true);
    // O Dorm A fica inteiro (6 × 3 m) e com o nome.
    expect(Math.round(m.spaces.find((x) => x.name === 'Dorm A')!.areaMm2 / 1e6)).toBe(Math.round(m0.spaces.find((x) => x.name === 'Dorm A')!.areaMm2 / 1e6));
  });

  it('três ambientes: Sala A + Corredor + Sala B viram um', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const p = plano(m0, [id('Sala A'), id('Corredor'), id('Sala B')]);
    const m = applyBatch(m0, p.comandos).model;
    expect(doPavimento(m, levelId)).toHaveLength(doPavimento(m0, levelId).length - 2);
    expect(m.labels.filter((l) => l.levelId === levelId)).toHaveLength(3);
  });

  it('fica a etiqueta do MAIOR, com a unidade dele; a do menor sai', () => {
    const { m: m0, levelId } = andarComDoisAptos();
    let m1 = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    m1 = applyCommand(m1, { type: 'NameSpace', spaceId: contendo(m1, 1000, 1500).id, name: 'Closet' }).model;
    m1 = applyCommand(m1, { type: 'AddUnidade', numero: '101' }).model;
    const u = m1.unidades[0].id;
    m1 = applyCommand(m1, { type: 'SetUnidadeDoAmbiente', spaceId: contendo(m1, 4000, 1500).id, unidadeId: u }).model;
    const p = plano(m1, [contendo(m1, 1000, 1500).id, contendo(m1, 4000, 1500).id]);
    expect(p.nomeMantido).toBe('Sala A');
    const m = applyBatch(m1, p.comandos).model;
    const unido = contendo(m, 1000, 1500);
    expect(unido.name).toBe('Sala A');
    expect(m.labels.some((l) => l.name === 'Closet')).toBe(false);
    expect(m.unidades[0].etiquetaUids).toContain(unido.labelUid);
  });

  it('recusa com o motivo: um só, ou não vizinhos', () => {
    const { m, id } = andarComDoisAptos();
    expect(planoDeUniao(m, [id('Sala A')])).toEqual({ motivo: expect.stringMatching(/dois ou mais/) });
    expect(planoDeUniao(m, [id('Sala A'), id('Dorm B')])).toEqual({ motivo: expect.stringMatching(/vizinhos/) });
  });
});

/** EXCLUIR AMBIENTE (07/12/2026): tira nome, uso e unidade; o cômodo ISOLADO pode levar as paredes junto. */
describe('planoDeExclusao', () => {
  function comCasinha() {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = applyBatch(m0, [w(20000, 0, 23000, 0), w(23000, 0, 23000, 2000), w(23000, 2000, 20000, 2000), w(20000, 2000, 20000, 0)]).model;
    m = applyCommand(m, { type: 'NameSpace', spaceId: contendo(m, 21500, 1000).id, name: 'Guarita' }).model;
    return { m, levelId, id };
  }

  it('cômodo com vizinho: só a etiqueta sai; não é isolado', () => {
    const { m, id } = comCasinha();
    const p = planoDeExclusao(m, [id('Sala A')]);
    expect(p.isolados).toEqual([]);
    expect(p.comandos(false)).toEqual([{ type: 'NameSpace', spaceId: id('Sala A'), name: '' }]);
    expect(p.comandos(true)).toEqual(p.comandos(false));
  });

  it('cômodo isolado: com as paredes, o desenho perde o cômodo e as 4 paredes; sem, só a etiqueta', () => {
    const { m: m0, levelId } = comCasinha();
    const guarita = contendo(m0, 21500, 1000).id;
    const p = planoDeExclusao(m0, [guarita]);
    expect(p.isolados).toEqual([guarita]);
    const so = applyBatch(m0, p.comandos(false)).model;
    expect(so.walls).toHaveLength(m0.walls.length);
    expect(so.labels.some((l) => l.name === 'Guarita')).toBe(false);
    const tudo = applyBatch(m0, p.comandos(true)).model;
    expect(tudo.walls).toHaveLength(m0.walls.length - 4);
    expect(doPavimento(tudo, levelId)).toHaveLength(doPavimento(m0, levelId).length - 1);
  });

  // Pendente de 07/12/2026: apagar as paredes do isolado leva as aberturas delas, e a pergunta não dizia.
  it('cômodo isolado com porta: o plano lista a abertura que sai com as paredes', () => {
    const { m: m0 } = comCasinha();
    const parede = m0.walls.find((w) => w.a.y === 0 && w.b.y === 0 && Math.min(w.a.x, w.b.x) === 20000)!;
    const m = applyCommand(m0, { type: 'AddOpening', wallId: parede.id, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
    const porta = m.openings.find((o) => o.wallId === parede.id)!;
    const p = planoDeExclusao(m, [contendo(m, 21500, 1000).id]);
    expect(p.aberturas).toEqual([porta.id]);
    expect(applyBatch(m, p.comandos(true)).model.openings.some((o) => o.id === porta.id)).toBe(false);
    expect(planoDeExclusao(m, []).aberturas).toEqual([]);
  });
});

// Revisão de 07/12/2026.
describe('planoDeUniao · revisão', () => {
  function retangulo(extras: Command[]) {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    m = applyBatch(m, [w(0, 0, 6000, 0), w(6000, 0, 6000, 3000), w(6000, 3000, 0, 3000), w(0, 3000, 0, 0), ...extras.map((c) => ({ ...c, levelId }) as Command)]).model;
    return { m, levelId };
  }
  const em = (m: BlueprintModel, x: number, y: number) => m.spaces.find((s) => pointInPolygon(s.ring, { x, y }) && !s.holes.some((h) => pointInPolygon(h, { x, y })))!;

  it('o mesmo ambiente marcado duas vezes conta uma vez (não se "une" consigo mesmo)', () => {
    const { m, id } = andarComDoisAptos();
    expect(planoDeUniao(m, [id('Sala A'), id('Sala A')])).toEqual({ motivo: expect.stringMatching(/dois ou mais/) });
  });

  it('separador DIAGONAL que passa do lado comum: a sobra nasce em mm inteiro e o lote é aceito', () => {
    const { m } = retangulo([
      { type: 'AddWall', levelId: '', a: point(3000, 0), b: point(3000, 3000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddBoundary', levelId: '', a: point(0, 1000), b: point(6000, 2000), kind: 'DIVISA' },
    ]);
    const p = plano(m, [em(m, 1000, 500).id, em(m, 1000, 2500).id]);
    const r = applyBatch(m, p.comandos).model;
    for (const b of r.boundaries) for (const v of [b.a.x, b.a.y, b.b.x, b.b.y]) expect(Number.isInteger(v)).toBe(true);
  });

  // Pendente de 07/12/2026: a sobra era um separador NOVO — perdia o id, o uid e o que se anotou nele.
  it('a sobra do separador que passa do lado comum é o MESMO separador, encurtado (id, uid e anotações ficam)', () => {
    const { m: m0 } = retangulo([
      { type: 'AddWall', levelId: '', a: point(3000, 0), b: point(3000, 3000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddBoundary', levelId: '', a: point(0, 1500), b: point(6000, 1500), kind: 'DIVISA' },
    ]);
    const sep = m0.boundaries[0];
    const m = applyCommand(m0, { type: 'SetBoundaryEscritura', boundaryId: sep.id, medidaMm: 6000, confrontante: 'Lote 7' }).model;
    const p = plano(m, [em(m, 1000, 500).id, em(m, 1000, 2500).id]);
    const r = applyBatch(m, p.comandos).model;
    expect(r.boundaries).toHaveLength(1);
    expect(r.boundaries[0]).toMatchObject({ id: sep.id, uid: sep.uid, medidaEscrituraMm: 6000, confrontante: 'Lote 7' });
    expect([r.boundaries[0].a, r.boundaries[0].b]).toEqual(expect.arrayContaining([point(3000, 1500), point(6000, 1500)]));
  });

  it('separador com o lado comum NO MEIO: a primeira sobra é o mesmo separador, a segunda nasce nova', () => {
    const { m } = retangulo([
      { type: 'AddWall', levelId: '', a: point(2000, 0), b: point(2000, 3000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddWall', levelId: '', a: point(4000, 0), b: point(4000, 3000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddBoundary', levelId: '', a: point(0, 1500), b: point(6000, 1500), kind: 'DIVISA' },
    ]);
    const sep = m.boundaries[0];
    const p = plano(m, [em(m, 3000, 500).id, em(m, 3000, 2500).id]);
    const r = applyBatch(m, p.comandos).model;
    expect(r.boundaries).toHaveLength(2);
    const mesmo = r.boundaries.find((b) => b.id === sep.id)!;
    expect([mesmo.a, mesmo.b]).toEqual([point(0, 1500), point(2000, 1500)]);
    const nova = r.boundaries.find((b) => b.id !== sep.id)!;
    expect([nova.a, nova.b]).toEqual([point(4000, 1500), point(6000, 1500)]);
  });

  it('lado comum que nem parede nem separador cobre (parede fora de prumo): recusa, em vez de só apagar a etiqueta', () => {
    // Paredes de cima e de baixo partidas em x = 3000: o encaixe de 5 mm junta a ponta (3004, 2997) ao vértice (3000, 3000).
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const lv = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: lv, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    m = applyBatch(m, [w(0, 0, 3000, 0), w(3000, 0, 6000, 0), w(6000, 0, 6000, 3000), w(6000, 3000, 3000, 3000), w(3000, 3000, 0, 3000), w(0, 3000, 0, 0), w(3000, 0, 3004, 2997)]).model;
    expect(m.spaces).toHaveLength(2);
    m = applyBatch(m, [
      { type: 'NameSpace', spaceId: em(m, 1000, 1500).id, name: 'A' },
      { type: 'NameSpace', spaceId: em(m, 5000, 1500).id, name: 'B' },
    ]).model;
    expect(planoDeUniao(m, [em(m, 1000, 1500).id, em(m, 5000, 1500).id])).toEqual({ motivo: expect.stringMatching(/não sabe tirar/) });
  });
});

/**
 * AJUSTAR SEPARADORES (07/12/2026, o que ficou de fora das ferramentas): apagar um separador junta os dois cômodos — e o
 * ambiente unido herdaria a etiqueta de id menor, calado. Mesma regra do Unir: fica a do MAIOR, as outras saem.
 */
describe('planoComNomesJuntados (apagar separador)', () => {
  function comSeparador() {
    const { m: m0, levelId } = andarComDoisAptos();
    let m = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    const separador = m.boundaries.find((b) => b.kind === 'DIVISA' && b.a.x === 2000)!.id;
    return { m, levelId, separador };
  }

  it('junta dois cômodos com nome: fica o do maior, o outro sai antes, e o plano diz quem juntou', () => {
    const { m: m1, separador } = comSeparador();
    const m2 = applyBatch(m1, [
      { type: 'NameSpace', spaceId: contendo(m1, 1000, 1500).id, name: 'Closet' },
      { type: 'NameSpace', spaceId: contendo(m1, 4000, 1500).id, name: 'Sala A' },
    ]).model;
    const p = planoComNomesJuntados(m2, [{ type: 'DeleteBoundary', boundaryId: separador }]);
    expect(p.comandos.map((c) => c.type)).toEqual(['NameSpace', 'DeleteBoundary']);
    expect(p.juntados).toEqual([{ nomes: ['Sala A', 'Closet'], mantido: 'Sala A' }]);
    const m = applyBatch(m2, p.comandos).model;
    expect(m.boundaries.some((b) => b.id === separador)).toBe(false);
    expect(contendo(m, 1000, 1500).name).toBe('Sala A');
    expect(m.labels.some((l) => l.name === 'Closet')).toBe(false);
  });

  it('lote que o kernel recusa volta como veio (rodar é que mostra o erro)', () => {
    const { m } = comSeparador();
    const gesto: Command[] = [{ type: 'DeleteBoundary', boundaryId: 'nao_existe' }];
    expect(() => aplicarLote(m, gesto)).toThrow();
    expect(planoComNomesJuntados(m, gesto)).toEqual({ comandos: gesto, juntados: [] });
  });

  it('um lado sem nome: só apaga o separador, sem nada a perguntar', () => {
    const { m: m1, separador } = comSeparador();
    const p = planoComNomesJuntados(m1, [{ type: 'DeleteBoundary', boundaryId: separador }]);
    expect(p.juntados).toEqual([]);
    expect(p.comandos).toEqual([{ type: 'DeleteBoundary', boundaryId: separador }]);
  });
});
