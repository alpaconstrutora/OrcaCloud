/** "Aplicar a várias portas/janelas" (18/12/2026): quais aberturas entram, quais não comportam a medida, e o lote de um comando só. */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, pointInPolygon, snapshotHash, type BlueprintModel, type Command, type Opening } from '../utils/blueprintKernel';
import { comandosParaAplicarTipoNoModelo } from '../utils/blueprintAplicarTipoDeEsquadria';
import { pecasDoLugar } from '../utils/blueprintAplicarEmVarias';
import { comandosParaAplicarEsquadriaEmVarias, lerAberturas, separarEsquadrias, type ModeloDeEsquadria } from '../utils/blueprintEsquadriasEmVarias';

const J2: ModeloDeEsquadria = {
  nome: 'J2',
  kind: 'window',
  widthMm: 1500,
  heightMm: 1200,
  sillMm: 900,
  embutida: false,
  itemCode: '94570',
  descricao: 'Janela de correr',
  vidro: { fatorSolar: 0.6, uWm2K: null, protecao: 'SEM', fatorSombreamento: null },
  configuracao: null,
};

/**
 * Duas salas lado a lado (101 e 102) num pavimento com uma cópia. Janelas: a (101, 1200), b (102, 1201), c (102, 1200 com
 * outra a 1400 mm do começo dela), d (a outra, 600) e e (na divisa das duas, 1200). Uma porta.
 */
function predio() {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const parede = (ax: number, ay: number, bx: number, by: number) => {
    const r = applyCommand(m, { type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    m = r.model;
    return r.diff.created[0];
  };
  const f1 = parede(0, 0, 4000, 0);
  const f2 = parede(4000, 0, 8000, 0);
  const dir = parede(8000, 0, 8000, 4000);
  parede(8000, 4000, 4000, 4000);
  parede(4000, 4000, 0, 4000);
  parede(0, 4000, 0, 0);
  const divisa = parede(4000, 0, 4000, 4000);
  const abrir = (wallId: string, offsetMm: number, widthMm: number, kind: Opening['kind'] = 'window') => {
    const r = applyCommand(m, { type: 'AddOpening', wallId, kind, offsetMm, widthMm, heightMm: kind === 'window' ? 1200 : 2100, sillMm: kind === 'window' ? 900 : 0 } as Command);
    m = r.model;
    return r.diff.created[0];
  };
  const id = {
    a: abrir(f1, 500, 1200),
    b: abrir(f2, 500, 1201),
    c: abrir(dir, 500, 1200),
    d: abrir(dir, 1900, 600),
    e: abrir(divisa, 500, 1200),
    porta: abrir(f1, 2500, 800, 'door'),
  };
  const nomear = (x: number, name: string) => {
    const s = m.spaces.find((e) => e.levelId === t && pointInPolygon(e.ring, { x, y: 2000 }))!;
    m = applyCommand(m, { type: 'NameSpace', spaceId: s.id, name }).model;
    return m.labels.find((l) => l.name === name)!.id;
  };
  const l1 = nomear(1000, 'Sala 1');
  const l2 = nomear(6000, 'Sala 2');
  m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [l1] }).model;
  m = applyCommand(m, { type: 'AddUnidade', numero: '102', labelIds: [l2] }).model;
  return { m, t, id, u: m.unidades!.map((x) => x.id) };
}
const ids = (l: readonly { id: string }[]) => l.map((x) => x.id).sort();
const uma = (m: BlueprintModel, id: string) => m.openings.find((o) => o.id === id)!;

describe('lerAberturas', () => {
  it('só as do mesmo tipo; a de 1201 mm é da mesma medida da de 1200; a da divisa é das duas unidades', () => {
    const { m, id, u } = predio();
    const l = lerAberturas(m, 'window');
    expect(ids(l)).toEqual([id.a, id.b, id.c, id.d, id.e].sort());
    expect(new Set(l.filter((x) => x.id !== id.d).map((x) => x.grupo))).toEqual(new Set(['Janela · 120 × 120 cm']));
    expect(ids(pecasDoLugar(l, { tipo: 'UNIDADE', unidadeId: u[0] }))).toEqual([id.a, id.e].sort());
    expect(ids(pecasDoLugar(l, { tipo: 'UNIDADE', unidadeId: u[1] }))).toEqual([id.b, id.c, id.d, id.e].sort());
    expect(ids(lerAberturas(m, 'door'))).toEqual([id.porta]);
  });

  it('a da cópia do pavimento tipo não entra: segue a origem', () => {
    const { m, t, id } = predio();
    const n = applyCommand(m, { type: 'AddLevel', name: 'Cópia', elevationMm: 3000, defaultHeightMm: 2800, tipoDeId: t }).model;
    expect(n.openings.length).toBeGreaterThan(m.openings.length);
    expect(ids(lerAberturas(n, 'window'))).toEqual([id.a, id.b, id.c, id.d, id.e].sort());
  });
});

describe('separarEsquadrias', () => {
  it('a que bate na abertura seguinte não cabe; a com outro modelo é separada; a já igual fica pronta', () => {
    const { m, id } = predio();
    let n = applyBatch(m, comandosParaAplicarEsquadriaEmVarias(m, [id.a], J2)).model;
    n = applyCommand(n, { type: 'SetOpeningEsquadria', openingId: id.b, esquadria: { nome: 'J9', itemCode: '', descricao: '' } }).model;
    const r = separarEsquadrias(n, lerAberturas(n, 'window'), J2);
    expect(ids(r.prontas)).toEqual([id.a]);
    expect(ids(r.comOutra)).toEqual([id.b]);
    expect(ids(r.naoCabem)).toEqual([id.c]);
    expect(ids(r.livres)).toEqual([id.d, id.e].sort());
    // O que ele diz que cabe, o desenho aceita; o que diz que não cabe, recusa.
    expect(() => applyBatch(n, comandosParaAplicarEsquadriaEmVarias(n, ids([...r.livres, ...r.comOutra]), J2))).not.toThrow();
    expect(() => applyBatch(n, comandosParaAplicarEsquadriaEmVarias(n, [id.c], J2))).toThrow();
  });

  it('mais alta que a parede ou mais larga que ela: não cabe', () => {
    const { m } = predio();
    const l = lerAberturas(m, 'window');
    expect(separarEsquadrias(m, l, { ...J2, sillMm: 1700 }).naoCabem).toHaveLength(5);
    expect(separarEsquadrias(m, l, { ...J2, widthMm: 3600 }).naoCabem).toHaveLength(5);
  });

  it('o modelo lido do banco, com as chaves noutra ordem, é o mesmo', () => {
    const { m, id } = predio();
    const n = applyBatch(m, comandosParaAplicarEsquadriaEmVarias(m, [id.a], J2)).model;
    const doBanco = { ...J2, vidro: { protecao: 'SEM', uWm2K: null, fatorSolar: 0.6, fatorSombreamento: null } } as ModeloDeEsquadria;
    expect(ids(separarEsquadrias(n, lerAberturas(n, 'window'), doBanco).prontas)).toEqual([id.a]);
  });
});

describe('comandosParaAplicarEsquadriaEmVarias', () => {
  it('um comando só, e o mesmo desenho que uma por vez', () => {
    const { m, id } = predio();
    const alvo = [id.a, id.b, id.e];
    const lote = comandosParaAplicarEsquadriaEmVarias(m, alvo, J2);
    expect(lote.map((c) => c.type)).toEqual(['EditMany']);
    const n = applyBatch(m, lote).model;
    expect(uma(n, id.b)).toMatchObject({ widthMm: 1500, sillMm: 900, esquadria: { nome: 'J2', itemCode: '94570' }, vidro: { fatorSolar: 0.6 } });
    const umaAUma = alvo.reduce((x, o) => applyBatch(x, comandosParaAplicarTipoNoModelo(x, o, J2)).model, m);
    expect(snapshotHash(n)).toBe(snapshotHash(umaAUma));
  });

  it('a porta de deslizar recolhe para o lado que cabe, como ao aplicar numa só', () => {
    let { m, id } = predio();
    m = applyCommand(m, { type: 'SetOpeningKind', openingId: id.porta, kind: 'sliding' } as Command).model;
    const PC: ModeloDeEsquadria = { ...J2, nome: 'PC1', kind: 'sliding', widthMm: 900, heightMm: 2100, sillMm: 0, embutida: true, vidro: null };
    const n = applyBatch(m, comandosParaAplicarEsquadriaEmVarias(m, [id.porta], PC)).model;
    expect(snapshotHash(n)).toBe(snapshotHash(applyBatch(m, comandosParaAplicarTipoNoModelo(m, id.porta, PC)).model));
  });
});

describe('EditMany', () => {
  it('recusa comando que não é edição de peça, e não deixa nada pela metade', () => {
    const { m, id } = predio();
    const antes = snapshotHash(m);
    expect(() => applyCommand(m, { type: 'EditMany', edicoes: [{ type: 'FlipOpening', openingId: id.porta, axis: 'hinge' }, { type: 'DeleteOpening', openingId: id.a }] } as Command)).toThrow(/DeleteOpening/);
    expect(snapshotHash(m)).toBe(antes);
  });

  it('a da cópia do pavimento tipo é recusada pelo lote, como sozinha', () => {
    const { m, t, id } = predio();
    const n = applyCommand(m, { type: 'AddLevel', name: 'Cópia', elevationMm: 3000, defaultHeightMm: 2800, tipoDeId: t }).model;
    const copia = n.openings.find((o) => !m.openings.some((x) => x.id === o.id) && o.kind === 'window')!;
    expect(() => applyCommand(n, { type: 'EditMany', edicoes: [{ type: 'SetOpeningSize', openingId: copia.id, widthMm: 900 }] } as Command)).toThrow();
    const r = applyCommand(n, { type: 'EditMany', edicoes: [{ type: 'SetOpeningSize', openingId: id.a, widthMm: 900 }] } as Command).model;
    expect(r.openings.filter((o) => o.widthMm === 900)).toHaveLength(2);
  });

  it('fundação: muda, apaga e cria peça no mesmo lote, igual a um comando por vez', () => {
    const { m, t } = predio();
    const estaca = (x: number): Command => ({ type: 'AddStructural', levelId: t, kind: 'ESTACA', pontos: [{ x, y: 0 }], larguraMm: 300, profundidadeMm: 300, alturaMm: 8000, baseMm: -9100, circular: true }) as Command;
    const com = applyBatch(m, [estaca(0), estaca(900)]).model;
    const [e1, e2] = com.structures.filter((s) => s.kind === 'ESTACA');
    const edicoes = [{ type: 'SetStructuralSections', pecas: [{ structuralId: e1.id, baseMm: -9200, pontos: [{ x: 50, y: 0 }] }] }, { type: 'DeleteStructural', structuralId: e2.id }, estaca(1800)] as Command[];
    const n = applyCommand(com, { type: 'EditMany', edicoes } as Command).model;
    expect(n.structures.filter((s) => s.kind === 'ESTACA').map((s) => [s.uid === e1.uid, s.pontos[0].x, s.baseMm])).toEqual([[true, 50, -9200], [false, 1800, -9100]]);
    expect(snapshotHash(n)).toBe(snapshotHash(applyBatch(com, edicoes).model));
  });
});
