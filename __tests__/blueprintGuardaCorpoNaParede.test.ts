/**
 * GUARDA-CORPO NA LINHA DA PAREDE DA FACHADA (07/12/2026) — ponto 5: *"As varandas estão sendo geradas desalinhadas com
 * a face externa do prédio. Ela deve ter a mesma largura da parede que está inserida."* Decisão: alinhar na importação
 * e um botão "Alinhar às paredes" para os que já existem.
 *
 * Números do rascunho real (Planta 06/12/2026): a fachada corre no eixo x = 25 com 200 mm; o guarda-corpo da varanda
 * veio da camada GUARDA_CORPO do DXF em x = 0, de y = 35110 a 40693 — a parede seguinte começa em 40768. O ambiente da
 * varanda fechava torto (lado de (25, 40768) a (0, 40693)).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, canonicalPayload, emptyModel, modelFromCanonicalPayload, parseCanonicalPayload, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { alinharGuardaCorpoAParedes, comandoDoGuardaCorpoImportado, comandosDeAlinharGuardaCorpos, pontosDesenhadosDoGuardaCorpo } from '../utils/blueprintGuardaCorpoNaParede';

const fachada = [
  { a: point(25, 34160), b: point(25, 35110), thicknessMm: 200 },
  { a: point(25, 40768), b: point(25, 43112), thicknessMm: 200 },
];

// Print de 08/12/2026, depois de "Alinhar às paredes": a ponta presa em (25, 40768) é o T da fachada com a parede de 150 que
// sai para dentro — as faces do guarda-corpo entravam 75 mm na parede. O desenho para na face dela; o modelo não muda.
describe('pontosDesenhadosDoGuardaCorpo', () => {
  const tDaFachada = [...fachada, { a: point(25, 40768), b: point(2075, 40768), thicknessMm: 150 }];
  it('ponta no T com uma parede atravessada: o desenho para na face dela (meia espessura antes)', () => {
    expect(pontosDesenhadosDoGuardaCorpo([point(25, 35110), point(25, 40768)], tDaFachada)).toEqual([point(25, 35110), point(25, 40693)]);
  });
  it('ponta só com a parede que continua na mesma linha: não recua', () => {
    expect(pontosDesenhadosDoGuardaCorpo([point(25, 35110), point(25, 40768)], fachada)).toEqual([point(25, 35110), point(25, 40768)]);
  });
  it('ponta solta (sem parede): como está', () => {
    expect(pontosDesenhadosDoGuardaCorpo([point(0, 35110), point(0, 40693)], tDaFachada)).toEqual([point(0, 35110), point(0, 40693)]);
  });
});

describe('alinharGuardaCorpoAParedes', () => {
  it('o caso real: vai para o eixo da fachada (x = 25), as pontas nas pontas das paredes e a espessura delas (200)', () => {
    expect(alinharGuardaCorpoAParedes([point(0, 35110), point(0, 40693)], fachada)).toEqual({
      pontos: [point(25, 35110), point(25, 40768)],
      espessuraMm: 200,
    });
  });

  it('longe de qualquer parede da linha: fica como está (null)', () => {
    expect(alinharGuardaCorpoAParedes([point(2000, 35110), point(2000, 40693)], fachada)).toBeNull();
  });

  it('parede atravessada (não paralela) não serve de linha', () => {
    const atravessada = [{ a: point(-500, 35110), b: point(500, 35110), thicknessMm: 200 }];
    expect(alinharGuardaCorpoAParedes([point(0, 35110), point(0, 40693)], atravessada)).toBeNull();
  });

  it('já no eixo, nas pontas e com a espessura da parede: nada a fazer (null)', () => {
    expect(alinharGuardaCorpoAParedes([point(25, 35110), point(25, 40768)], fachada, 200)).toBeNull();
  });
});

/** A varanda real em miniatura: fachada em x = 25 (200), fundo em x = 2075, tampas em y = 34160 e 43112. */
function varanda(): { m: BlueprintModel; levelId: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const levelId = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, th = 150): Command => ({ type: 'AddWall', levelId, a: point(ax, ay), b: point(bx, by), thicknessMm: th, heightMm: 2800 });
  m = applyBatch(m, [
    w(25, 34160, 25, 35110, 200), w(25, 40768, 25, 43112, 200),
    w(25, 34160, 2075, 34160), w(2075, 34160, 2075, 43112), w(2075, 43112, 25, 43112),
    { type: 'AddGuardaCorpo', levelId, tipo: 'GUARDA_CORPO', pontos: [point(0, 35110), point(0, 40693)] },
  ]).model;
  return { m, levelId };
}

describe('kernel: espessura do guarda-corpo', () => {
  it('AddGuardaCorpo e SetGuardaCorpoProps aceitam espessuraMm (mm inteiro > 0); null volta ao padrão', () => {
    const { m, levelId } = varanda();
    const add = applyCommand(m, { type: 'AddGuardaCorpo', levelId, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(1000, 0)], espessuraMm: 200 }).model;
    const g = add.guardaCorpos![1];
    expect(g.espessuraMm).toBe(200);
    expect(applyCommand(add, { type: 'SetGuardaCorpoProps', guardaCorpoId: g.id, espessuraMm: 150 }).model.guardaCorpos![1].espessuraMm).toBe(150);
    expect(applyCommand(add, { type: 'SetGuardaCorpoProps', guardaCorpoId: g.id, espessuraMm: null }).model.guardaCorpos![1].espessuraMm).toBeUndefined();
    for (const ruim of [0, -5, 12.5]) {
      expect(() => applyCommand(m, { type: 'AddGuardaCorpo', levelId, tipo: 'GUARDA_CORPO', pontos: [point(0, 0), point(1000, 0)], espessuraMm: ruim })).toThrow();
    }
  });

  it('canônico: a espessura vai e volta; sem ela, a chave não aparece', () => {
    const { m } = varanda();
    expect(canonicalPayload(m)).not.toContain('espessuraMm');
    const g = m.guardaCorpos![0];
    const com = applyCommand(m, { type: 'SetGuardaCorpoProps', guardaCorpoId: g.id, espessuraMm: 200 }).model;
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(com)));
    expect(volta.guardaCorpos![0].espessuraMm).toBe(200);
  });
});

describe('comandosDeAlinharGuardaCorpos', () => {
  it('a varanda real: um SetGuardaCorpoProps; depois dele o ambiente fecha reto (só lados na horizontal ou vertical)', () => {
    const { m, levelId } = varanda();
    const torto = (x: BlueprintModel) => x.spaces.some((s) => s.ring.some((p, i) => {
      const q = s.ring[(i + 1) % s.ring.length];
      return p.x !== q.x && p.y !== q.y;
    }));
    expect(torto(m)).toBe(true);
    const lote = comandosDeAlinharGuardaCorpos(m, levelId);
    expect(lote).toEqual([{ type: 'SetGuardaCorpoProps', guardaCorpoId: m.guardaCorpos![0].id, pontos: [point(25, 35110), point(25, 40768)], espessuraMm: 200 }]);
    const depois = applyBatch(m, lote).model;
    expect(torto(depois)).toBe(false);
    expect(comandosDeAlinharGuardaCorpos(depois, levelId)).toEqual([]);
  });
});

describe('comandoDoGuardaCorpoImportado (importação do DXF)', () => {
  it('o guarda-corpo da camada GUARDA_CORPO já entra na linha da fachada, com a espessura dela', () => {
    expect(comandoDoGuardaCorpoImportado('lvl', [point(0, 35110), point(0, 40693)], fachada)).toEqual({
      type: 'AddGuardaCorpo', levelId: 'lvl', tipo: 'GUARDA_CORPO', pontos: [point(25, 35110), point(25, 40768)], espessuraMm: 200,
    });
  });

  it('sem parede da linha, entra como desenhado e sem espessura', () => {
    expect(comandoDoGuardaCorpoImportado('lvl', [point(2000, 0), point(2000, 3000)], fachada)).toEqual({
      type: 'AddGuardaCorpo', levelId: 'lvl', tipo: 'GUARDA_CORPO', pontos: [point(2000, 0), point(2000, 3000)],
    });
  });
});
