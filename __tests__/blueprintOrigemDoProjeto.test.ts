/**
 * PONTO DE ORIGEM DO PROJETO, COTA DO VÉRTICE e UM LOTE SÓ (kernel 0.127.0, 14/12/2026).
 *
 * Pedido do usuário: *"implementar uma forma de inserir um ponto de origem ou um ponto que o usuário escolher para que
 * uma importação caia na mesma coordenada que a outra"*; e o lote pela topografia *"além do contorno exato também traz
 * a elevação exata"*. Plano: `docs/planos/2026-12-14-lote-topografia-e-origem.md` (fase L0).
 *
 * O que estes casos guardam:
 * - desenho sem origem continua com o MESMO payload (nenhum estudo do acervo muda de hash ao abrir);
 * - origem e cota vão e voltam pelo payload canônico, e mudam o hash;
 * - número que não é número e UTM sem sistema são recusados;
 * - copiar ou colar um pavimento não cria um segundo lote calado.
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
} from '../utils/blueprintKernel';

function estudo(): BlueprintModel {
  const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const L = m0.levels[0].id;
  const anel = [point(0, 0), point(12000, 0), point(12000, 30000), point(0, 30000)];
  return applyBatch(m0, [
    { type: 'AddWall', levelId: L, a: point(1000, 1000), b: point(5000, 1000), thicknessMm: 150, heightMm: 2800 },
    ...anel.map((a, i) => ({ type: 'AddBoundary' as const, levelId: L, a, b: anel[(i + 1) % anel.length], kind: 'TERRENO' as const })),
    { type: 'AddBoundary', levelId: L, a: point(6000, 0), b: point(6000, 30000), kind: 'DIVISA' },
  ]).model;
}

const idaEVolta = (m: BlueprintModel) => modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m)));

describe('origem do projeto (0.127.0)', () => {
  it('desenho sem origem: o payload não ganha chave nova', () => {
    expect(canonicalPayload(estudo())).not.toContain('origemDoProjeto');
    expect(canonicalPayload(estudo())).not.toContain('cotaM');
  });

  it('origem local com cota vai e volta pelo payload e muda o hash', () => {
    const m = estudo();
    const com = applyCommand(m, {
      type: 'SetOrigemDoProjeto',
      origem: { noArquivo: { xM: 1250.5, yM: -310.25, sistema: 'LOCAL' }, cotaM: 812.37, definidaPor: '  levantamento.csv  ' },
    }).model;
    expect(com.origemDoProjeto).toEqual({ noArquivo: { xM: 1250.5, yM: -310.25, sistema: 'LOCAL' }, cotaM: 812.37, definidaPor: 'levantamento.csv' });
    expect(snapshotHash(com)).not.toBe(snapshotHash(m));
    const volta = idaEVolta(com);
    expect(volta.origemDoProjeto).toEqual(com.origemDoProjeto);
    expect(snapshotHash(volta)).toBe(snapshotHash(com));
  });

  it('UTM guarda o CRS; só a cota também vale; sem nada vira null', () => {
    const utm = applyCommand(estudo(), {
      type: 'SetOrigemDoProjeto',
      origem: { noArquivo: { xM: 333_444.1, yM: 7_455_666.2, sistema: 'UTM', crs: ' EPSG:31983 ' } },
    }).model;
    expect(utm.origemDoProjeto?.noArquivo).toEqual({ xM: 333_444.1, yM: 7_455_666.2, sistema: 'UTM', crs: 'EPSG:31983' });
    expect(idaEVolta(utm).origemDoProjeto?.noArquivo?.crs).toBe('EPSG:31983');

    const soCota = applyCommand(estudo(), { type: 'SetOrigemDoProjeto', origem: { cotaM: 100 } }).model;
    expect(soCota.origemDoProjeto).toEqual({ noArquivo: null, cotaM: 100, definidaPor: null });

    expect(applyCommand(estudo(), { type: 'SetOrigemDoProjeto', origem: { definidaPor: 'x' } }).model.origemDoProjeto).toBeNull();
    expect(applyCommand(utm, { type: 'SetOrigemDoProjeto', origem: null }).model.origemDoProjeto).toBeNull();
  });

  it('recusa número que não é número, coordenada fora de qualquer sistema e UTM sem CRS', () => {
    const m = estudo();
    const tentar = (origem: Parameters<typeof applyCommand>[1] & { type: 'SetOrigemDoProjeto' }) => () => applyCommand(m, origem);
    expect(tentar({ type: 'SetOrigemDoProjeto', origem: { noArquivo: { xM: Number.NaN, yM: 0, sistema: 'LOCAL' } } })).toThrow(/não é um número/);
    expect(tentar({ type: 'SetOrigemDoProjeto', origem: { noArquivo: { xM: 2e8, yM: 0, sistema: 'LOCAL' } } })).toThrow(/fora de qualquer sistema/);
    expect(tentar({ type: 'SetOrigemDoProjeto', origem: { noArquivo: { xM: 1, yM: 2, sistema: 'UTM' } } })).toThrow(/CRS/);
    expect(tentar({ type: 'SetOrigemDoProjeto', origem: { cotaM: Number.POSITIVE_INFINITY } })).toThrow(/cota/);
  });
});

describe('cota do vértice do terreno (0.127.0)', () => {
  it('SetVerticeDoTerreno grava a cota, ela vai e volta, e null apaga', () => {
    const m = applyCommand(estudo(), { type: 'SetVerticeDoTerreno', ponto: point(12000, 0), nome: 'M2', tipo: 'M', cotaM: 801.234 }).model;
    expect(m.verticesDoTerreno?.[0]).toMatchObject({ nome: 'M2', tipo: 'M', cotaM: 801.234 });
    expect(idaEVolta(m).verticesDoTerreno?.[0].cotaM).toBe(801.234);
    const sem = applyCommand(m, { type: 'SetVerticeDoTerreno', ponto: point(12000, 0), nome: 'M2', cotaM: null }).model;
    expect(sem.verticesDoTerreno?.[0].cotaM).toBeUndefined();
    expect(() => applyCommand(m, { type: 'SetVerticeDoTerreno', ponto: point(0, 0), nome: 'M1', cotaM: Number.NaN })).toThrow(/cota/);
  });
});

describe('um lote só: copiar ou colar pavimento não duplica o lote (0.127.0)', () => {
  it('DuplicateLevel copia a divisa entre unidades e deixa o lote de fora', () => {
    const m = estudo();
    const d = applyCommand(m, { type: 'DuplicateLevel', levelId: m.levels[0].id, novoNome: 'Pavimento 1', elevationMm: 3000 }).model;
    const novo = d.levels.find((l) => l.name === 'Pavimento 1')!.id;
    const doNovo = d.boundaries.filter((b) => b.levelId === novo);
    expect(doNovo.map((b) => b.kind)).toEqual(['DIVISA']);
    expect(d.boundaries.filter((b) => b.kind === 'TERRENO')).toHaveLength(4);
  });

  it('colar uma seleção com o lote leva só o resto', () => {
    const m = estudo();
    const L2 = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 3000, defaultHeightMm: 2800 }).model;
    const destino = L2.levels.find((l) => l.name === 'Pavimento 1')!.id;
    const colado = applyCommand(L2, {
      type: 'DuplicateEntities',
      levelId: destino,
      wallIds: L2.walls.map((w) => w.id),
      boundaryIds: L2.boundaries.map((b) => b.id),
      structuralIds: [],
      openings: [],
      delta: point(0, 0),
    }).model;
    expect(colado.walls.filter((w) => w.levelId === destino)).toHaveLength(1);
    expect(colado.boundaries.filter((b) => b.levelId === destino).map((b) => b.kind)).toEqual(['DIVISA']);
  });
});
