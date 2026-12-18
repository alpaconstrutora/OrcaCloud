/**
 * A Área Técnica do Garden (18/12/2026): ambiente aberto de um lado, fechado por um separador, com mais três separadores
 * desenhados rente às faces das paredes. O ambiente fechava pelas FACES e o tracejado da unidade o cercava, como se ele
 * não fosse dela. Separador inteiro sobre parede não conta (kernel 0.137.0), e o lado de um ambiente que dá para mais
 * de um vizinho (a parede do banheiro que segue além da área técnica) é lido trecho a trecho.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, pointInPolygon, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { contornoDasUnidades, medirUnidade } from '../utils/blueprintUnidades';

type S = [number, number, number, number];
const COLADOS: S[] = [[3100, 700, 3100, 1900], [3100, 1900, 5900, 1900], [5900, 1900, 5900, 700]];
const ABERTO: S = [3100, 700, 5900, 700];

/**
 * Três cômodos em fila (0..3000, 3000..6000, 6000..9000). Os de fora vão de y = 0 a 6000; o do meio começa em 2000, e
 * o recuo na frente dele (y < 2000) é a área técnica. Paredes de 200; a de baixo do recuo partida em dois trechos.
 */
function planta(separadores: S[]): { m: BlueprintModel; t: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Pav', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 200, heightMm: 2800 });
  m = applyBatch(m, [
    w(0, 0, 3000, 0), w(3000, 0, 3000, 6000), w(6000, 0, 6000, 6000), w(6000, 0, 9000, 0), w(9000, 0, 9000, 6000),
    w(0, 6000, 9000, 6000), w(0, 0, 0, 6000), w(3000, 2000, 4500, 2000), w(4500, 2000, 6000, 2000),
    ...separadores.map(([ax, ay, bx, by]): Command => ({ type: 'AddBoundary', levelId: t, a: point(ax, ay), b: point(bx, by), kind: 'DIVISA' })),
  ]).model;
  return { m, t };
}

const areaTecnica = (m: BlueprintModel) => m.spaces.find((s) => s.ring.every((p) => p.y <= 2000))!;
const caixa = (r: readonly { x: number; y: number }[]) => [Math.min(...r.map((p) => p.x)), Math.min(...r.map((p) => p.y)), Math.max(...r.map((p) => p.x)), Math.max(...r.map((p) => p.y))];

function comUnidade(m: BlueprintModel, t: string): BlueprintModel {
  const pontos = [[1500, 4500], [4500, 1300], [4500, 4500], [7500, 4500]];
  let n = m;
  pontos.forEach(([x, y], i) => {
    const s = n.spaces.find((e) => e.levelId === t && pointInPolygon(e.ring, { x, y }))!;
    n = applyCommand(n, { type: 'NameSpace', spaceId: s.id, name: `A${i}` }).model;
  });
  return applyCommand(n, { type: 'AddUnidade', numero: '305', labelIds: n.labels.map((l) => l.id) }).model;
}

describe('separador inteiro sobre a parede não conta', () => {
  it('a área técnica vai de eixo a eixo, igual com e sem os separadores colados', () => {
    const com = planta([ABERTO, ...COLADOS]);
    const sem = planta([ABERTO]);
    expect(com.m.spaces).toHaveLength(4);
    expect(caixa(areaTecnica(com.m).ring)).toEqual([3000, 700, 6000, 2000]);
    expect(com.m.spaces.map((s) => s.ring)).toEqual(sem.m.spaces.map((s) => s.ring));
  });

  it('os separadores continuam no desenho', () => {
    expect(planta([ABERTO, ...COLADOS]).m.boundaries).toHaveLength(4);
  });

  it('no canto de fora: o separador que vai até a face da parede que cruza a ponta também está sobre parede', () => {
    // Retângulo aberto embaixo, com os separadores rentes às faces de FORA de um cômodo em L (o banheiro do 103).
    const { m } = planta([ABERTO, ...COLADOS, [2900, 100, 2900, 5900], [3100, 2100, 5900, 2100], [100, -100, 3100, -100], [3100, -100, 3100, 1900]]);
    expect(m.spaces.map((s) => s.ring)).toEqual(planta([ABERTO]).m.spaces.map((s) => s.ring));
  });

  it('⚠️ separador que passa da ponta da parede continua valendo', () => {
    // Na linha da face de cima da parede do recuo, mas num cômodo em que a parede não chega: divide o cômodo.
    const { m } = planta([ABERTO, [100, 2100, 2900, 2100]]);
    expect(m.spaces).toHaveLength(5);
    const longo = applyCommand(emptyModel(), { type: 'AddLevel', name: 'P', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = longo.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 200, heightMm: 2800 });
    const sala = applyBatch(longo, [
      w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(0, 3000, 4000, 3000),
      { type: 'AddBoundary', levelId: t, a: point(100, 3100), b: point(7900, 3100), kind: 'DIVISA' } as Command,
    ]).model;
    expect(sala.spaces).toHaveLength(2);
  });
});

describe('o contorno da unidade em volta da área técnica', () => {
  const prova = (separadores: S[]) => {
    const { m, t } = planta(separadores);
    const n = comUnidade(m, t);
    expect(n.unidades![0].etiquetaUids).toHaveLength(4);
    return { n, trechos: contornoDasUnidades(n, t) };
  };

  it('o tracejado só fica no lado aberto: nada entre ela e os cômodos da mesma unidade', () => {
    const { trechos } = prova([ABERTO, ...COLADOS]);
    // Nenhum trecho sobre a parede dos fundos nem ao longo das laterais, no pedaço em que a área técnica encosta.
    const naLateral = trechos.filter((tr) => tr.a.x === tr.b.x && (tr.a.x === 3000 || tr.a.x === 6000));
    expect(naLateral.map((tr) => [tr.a.x, Math.min(tr.a.y, tr.b.y), Math.max(tr.a.y, tr.b.y)]).sort()).toEqual([[3000, 0, 700], [6000, 0, 700]]);
    expect(trechos.some((tr) => tr.a.y === 2000 && tr.b.y === 2000)).toBe(false);
    expect(trechos.filter((tr) => tr.a.y === 700 && tr.b.y === 700)).toHaveLength(1);
  });

  it('a privativa conta como externa só o pedaço da lateral que dá para fora', () => {
    const { n } = prova([ABERTO, ...COLADOS]);
    const med = medirUnidade(n, n.unidades![0]);
    // Eixo: 3 cômodos (18 + 12 + 18 m²) + a área técnica (3,0 × 1,3). Externas, meia parede de 0,10: contorno de fora
    // 6 + 9 + 6 + 3 + 3 = 27 m, mais 0,70 m de cada lateral até o separador.
    expect(med.areaDeEixoMm2).toBe(48_000_000 + 3_900_000);
    expect(med.areaDasParedesExternasMm2).toBe(Math.round((27_000 + 1_400) * 100));
  });
});
