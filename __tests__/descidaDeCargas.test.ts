/** Descida das cargas — casos de mão, só com modelos sintéticos (os projetos reais ficam fora do repositório). */
import { describe, expect, it } from 'vitest';
import { descerCargas, HIPOTESES_DE_CARGAS_PADRAO, sobrecargaReduzida, type DescidaDeCargas } from '../utils/descidaDeCargas';
import { applyBatch, emptyModel, type BlueprintModel, type Command, type ObjectId } from '../utils/blueprintKernel';

const H = 3000;
/** Pavimentos empilhados de 3 m. */
function pavimentos(n: number): { m: BlueprintModel; ids: ObjectId[] } {
  const m = applyBatch(emptyModel(), Array.from({ length: n }, (_, i): Command => ({ type: 'AddLevel', name: `P${i}`, elevationMm: i * H, defaultHeightMm: H }))).model;
  return { m, ids: m.levels.map((l) => l.id) };
}
const pilar = (levelId: ObjectId, x: number, y: number, rotulo = 'P'): Command => ({ type: 'AddStructural', levelId, kind: 'PILAR', pontos: [{ x, y }], larguraMm: 200, profundidadeMm: 200, alturaMm: H, baseMm: 0, rotulo });
const viga = (levelId: ObjectId, x1: number, y1: number, x2: number, y2: number, rotulo = 'V'): Command => ({ type: 'AddStructural', levelId, kind: 'VIGA', pontos: [{ x: x1, y: y1 }, { x: x2, y: y2 }], larguraMm: 200, alturaMm: 400, baseMm: H - 400, rotulo });
const laje = (levelId: ObjectId, pontos: [number, number][], rotulo = 'L'): Command => ({ type: 'AddStructural', levelId, kind: 'LAJE', pontos: pontos.map(([x, y]) => ({ x, y })), alturaMm: 100, baseMm: H, rotulo });
const parede = (levelId: ObjectId, x1: number, y1: number, x2: number, y2: number): Command => ({ type: 'AddWall', levelId, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, thicknessMm: 200, heightMm: H });
const ret = (L: number, B: number): [number, number][] => [[0, 0], [L, 0], [L, B], [0, B]];
/** Quatro pilares, quatro vigas e a laje de L × B. */
const mesa = (lv: ObjectId, L: number, B: number): Command[] => [
  pilar(lv, 0, 0, 'P1'), pilar(lv, L, 0, 'P2'), pilar(lv, L, B, 'P3'), pilar(lv, 0, B, 'P4'),
  viga(lv, 100, 0, L - 100, 0, 'V1'), viga(lv, L, 100, L, B - 100, 'V2'), viga(lv, L - 100, B, 100, B, 'V3'), viga(lv, 0, B - 100, 0, 100, 'V4'),
  laje(lv, ret(L, B)),
];
const tot = (f: { g: number; q: number }) => f.g + f.q;
const pecas = (m: BlueprintModel, rotulo: string) => m.structures.filter((s) => s.rotulo === rotulo);
const carga = (m: BlueprintModel, d: DescidaDeCargas, rotulo: string) => {
  const id = pecas(m, rotulo)[0].id;
  return (d.pilares.find((p) => p.id === id) ?? d.vigas.find((v) => v.id === id))!;
};
function conferirSoma(d: DescidaDeCargas): void {
  for (const c of ['g', 'q'] as const) {
    expect(Math.abs(d.fundacao[c] + d.solo[c] + d.semApoio[c] - d.aplicada[c])).toBeLessThanOrEqual(0.001 * Math.max(1, d.aplicada[c]));
  }
  if (tot(d.semApoio) > 0.01) expect(d.pendencias.length).toBeGreaterThan(0);
}

describe('laje → viga → pilar', () => {
  it('laje 6 × 4 sobre quatro vigas: um quarto para cada pilar; trapézio na viga longa, triângulo na curta', () => {
    const { m: m0, ids } = pavimentos(1);
    const m = applyBatch(m0, mesa(ids[0], 6000, 4000)).model;
    const d = descerCargas(m);
    conferirSoma(d);
    // Laje de cobertura: 24 m² × (2,5 + 1,0) e × 0,5.
    const vigas = (2 * 5.8 + 2 * 3.8) * 0.2 * 0.4 * 25;
    const pilares = 4 * 0.2 * 0.2 * 3 * 25;
    expect(d.aplicada.g).toBeCloseTo(24 * 3.5 + vigas + pilares, 1);
    expect(d.aplicada.q).toBeCloseTo(12, 2);
    expect(tot(d.fundacao)).toBeCloseTo(tot(d.aplicada), 1);
    for (const p of ['P1', 'P2', 'P3', 'P4']) expect(tot(carga(m, d, p))).toBeCloseTo(tot(d.aplicada) / 4, 0);
    // Trapézio: (6 + 2) / 2 × 2 = 8 m². Triângulo: 4 × 2 / 2 = 4 m².
    expect(carga(m, d, 'V1').q).toBeCloseTo(8 * 0.5, 1);
    expect(carga(m, d, 'V2').q).toBeCloseTo(4 * 0.5, 1);
    expect(d.pendencias).toEqual([]);
  });

  it('borda sem viga é livre: a laje vai para as vigas e os pilares que existem', () => {
    const { m: m0, ids } = pavimentos(1);
    const m = applyBatch(m0, mesa(ids[0], 6000, 4000).filter((c) => !(c.type === 'AddStructural' && c.rotulo === 'V2'))).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(tot(d.semApoio)).toBe(0);
    expect(carga(m, d, 'V1').q).toBeGreaterThan(4);
  });

  it('laje em L sobre seis vigas fecha a soma', () => {
    const { m: m0, ids } = pavimentos(1);
    const L = ids[0];
    const c: [number, number][] = [[0, 0], [8000, 0], [8000, 3000], [4000, 3000], [4000, 7000], [0, 7000]];
    const m = applyBatch(m0, [
      ...c.map(([x, y], i) => pilar(L, x, y, `P${i + 1}`)),
      ...c.map(([x, y], i) => viga(L, x, y, c[(i + 1) % 6][0], c[(i + 1) % 6][1], `V${i + 1}`)),
      laje(L, c),
    ]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(d.aplicada.q).toBeCloseTo(40 * 0.5, 2);
    expect(tot(d.fundacao)).toBeCloseTo(tot(d.aplicada), 1);
    // P1 segura as duas vigas mais longas. O canto reentrante (P4) leva mais que a ponta da perna (P3).
    expect(tot(carga(m, d, 'P1'))).toBeCloseTo(Math.max(...d.pilares.map(tot)), 3);
    expect(tot(carga(m, d, 'P4'))).toBeGreaterThan(tot(carga(m, d, 'P3')));
  });

  it('viga apoiada em viga, sem pilar no encontro', () => {
    const { m: m0, ids } = pavimentos(1);
    const m = applyBatch(m0, [
      pilar(ids[0], 0, 0, 'P1'), pilar(ids[0], 6000, 0, 'P2'), pilar(ids[0], 3000, 4000, 'P3'),
      viga(ids[0], 0, 0, 6000, 0, 'V1'), viga(ids[0], 3000, 100, 3000, 4000, 'V2'),
    ]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    const v2 = 3.9 * 2;
    expect(carga(m, d, 'P1').g).toBeCloseTo(3 + (6 * 2) / 2 + v2 / 4, 0);
    expect(carga(m, d, 'P3').g).toBeCloseTo(3 + v2 / 2, 0);
    expect(d.pendencias).toEqual([]);
  });

  it('vigas alinhadas sobre três pilares são contínuas: o do meio leva 1,25 qL', () => {
    const { m: m0, ids } = pavimentos(1);
    const m = applyBatch(m0, [
      pilar(ids[0], 0, 0, 'P1'), pilar(ids[0], 5000, 0, 'P2'), pilar(ids[0], 10000, 0, 'P3'),
      viga(ids[0], 0, 0, 4900, 0, 'V1'), viga(ids[0], 10000, 0, 5100, 0, 'V2'),
    ]).model;
    const d = descerCargas(m);
    expect(carga(m, d, 'P2').g - 3).toBeCloseTo(1.25 * 2 * 5, 0);
    expect(carga(m, d, 'P1').g - 3).toBeCloseTo(0.375 * 2 * 5, 0);
  });
});

describe('paredes e ambientes', () => {
  it('a parede de cima pesa na viga de baixo, descontada a porta; o ambiente traz a sobrecarga do uso', () => {
    const { m: m0, ids } = pavimentos(2);
    let m = applyBatch(m0, [
      ...mesa(ids[0], 6000, 4000),
      parede(ids[1], 0, 0, 6000, 0), parede(ids[1], 6000, 0, 6000, 4000), parede(ids[1], 6000, 4000, 0, 4000), parede(ids[1], 0, 4000, 0, 0),
      { type: 'PlaceSpaceLabel', levelId: ids[1], at: { x: 3000, y: 2000 }, name: 'Garagem', uso: 'GARAGEM' },
    ]).model;
    const antes = descerCargas(m);
    conferirSoma(antes);
    expect(antes.aplicada.q).toBeCloseTo(24 * 3, 1);
    const v1 = carga(m, antes, 'V1').g;
    m = applyBatch(m, [{ type: 'AddOpening', wallId: m.walls[0].id, kind: 'door', offsetMm: 2500, widthMm: 1000, heightMm: 2100, sillMm: 0 }]).model;
    const depois = descerCargas(m);
    conferirSoma(depois);
    expect(v1 - carga(m, depois, 'V1').g).toBeCloseTo(1 * 2.1 * 0.2 * 13, 1);
  });

  it('ambiente sem uso usa o valor de "outro" e avisa', () => {
    const { m: m0, ids } = pavimentos(2);
    const m = applyBatch(m0, [
      ...mesa(ids[0], 6000, 4000),
      parede(ids[1], 0, 0, 6000, 0), parede(ids[1], 6000, 0, 6000, 4000), parede(ids[1], 6000, 4000, 0, 4000), parede(ids[1], 0, 4000, 0, 0),
    ]).model;
    const d = descerCargas(m);
    expect(d.aplicada.q).toBeCloseTo(24 * 2, 1);
    expect(d.pendencias.map((p) => p.tipo)).toEqual(['AMBIENTE_SEM_USO']);
  });

  it('parede no meio da laje vai para a laje, e dela para as vigas', () => {
    const { m: m0, ids } = pavimentos(2);
    const base = applyBatch(m0, mesa(ids[0], 6000, 4000)).model;
    const m = applyBatch(base, [parede(ids[1], 3000, 1000, 3000, 3000)]).model;
    const a = descerCargas(base);
    const d = descerCargas(m);
    conferirSoma(d);
    expect(d.aplicada.g - a.aplicada.g).toBeCloseTo(2 * 3 * 0.2 * 13, 2);
    expect(tot(d.fundacao) - tot(a.fundacao)).toBeCloseTo(15.6, 1);
  });

  it('no chão: o piso vai ao solo; a parede vai à baldrame, e sem baldrame é pendência', () => {
    const { m: m0, ids } = pavimentos(1);
    const L = ids[0];
    const paredes = [parede(L, 0, 0, 6000, 0), parede(L, 6000, 0, 6000, 4000), parede(L, 6000, 4000, 0, 4000), parede(L, 0, 4000, 0, 0)];
    const etiqueta: Command = { type: 'PlaceSpaceLabel', levelId: L, at: { x: 3000, y: 2000 }, name: 'Sala', uso: 'SALA' };
    const sem = applyBatch(m0, [...mesa(L, 6000, 4000), ...paredes, etiqueta]).model;
    const a = descerCargas(sem);
    conferirSoma(a);
    expect(a.solo.q).toBeCloseTo(24 * 1.5, 1);
    expect(a.pendencias.some((p) => p.tipo === 'PAREDE_SEM_BALDRAME')).toBe(true);
    const bald = (x1: number, y1: number, x2: number, y2: number): Command => ({ type: 'AddStructural', levelId: L, kind: 'VIGA_FUNDACAO', pontos: [{ x: x1, y: y1 }, { x: x2, y: y2 }], larguraMm: 200, alturaMm: 400, baseMm: -400, rotulo: 'VB' });
    const com = applyBatch(sem, [bald(0, 0, 6000, 0), bald(6000, 0, 6000, 4000), bald(6000, 4000, 0, 4000), bald(0, 4000, 0, 0)]).model;
    const b = descerCargas(com);
    conferirSoma(b);
    expect(b.pendencias.some((p) => p.tipo === 'PAREDE_SEM_BALDRAME')).toBe(false);
    expect(b.solo.g).toBeCloseTo(24 * 1.0, 1);
    expect(tot(b.fundacao)).toBeGreaterThan(tot(a.fundacao) + 50);
  });
});

describe('pilares, de cima para baixo', () => {
  it('acumula, e só a fundação do pé da prumada aparece', () => {
    const { m: m0, ids } = pavimentos(3);
    const m = applyBatch(m0, ids.flatMap((l) => mesa(l, 6000, 4000))).model;
    const d = descerCargas(m);
    conferirSoma(d);
    const p1 = pecas(m, 'P1').map((s) => tot(d.pilares.find((p) => p.id === s.id)!));
    expect(p1[0]).toBeCloseTo(3 * p1[2], 0);
    expect(d.fundacoes).toHaveLength(4);
    expect(d.pilares.find((p) => p.id === pecas(m, 'P1')[0].id)!.pisos).toBe(3);
  });

  it('pilar de cima deslocado dentro da seção do de baixo continua a prumada', () => {
    const { m: m0, ids } = pavimentos(2);
    const m = applyBatch(m0, [...mesa(ids[0], 6000, 4000), pilar(ids[1], 60, 40, 'PX')]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(d.pendencias).toEqual([]);
    expect(d.fundacoes).toHaveLength(4);
  });

  it('transição: pilar no meio da viga entra nela e avisa', () => {
    const { m: m0, ids } = pavimentos(2);
    const base = applyBatch(m0, mesa(ids[0], 6000, 4000)).model;
    const m = applyBatch(base, [pilar(ids[1], 3000, 0, 'PT')]).model;
    const a = descerCargas(base);
    const d = descerCargas(m);
    conferirSoma(d);
    expect(carga(m, d, 'P1').g - carga(base, a, 'P1').g).toBeCloseTo(1.5, 1);
    expect(d.pendencias.map((p) => p.tipo)).toEqual(['TRANSICAO']);
  });

  it('pilar sem nada embaixo, com ambiente no andar de baixo, fica sem apoio', () => {
    const { m: m0, ids } = pavimentos(2);
    const m = applyBatch(m0, [...mesa(ids[0], 6000, 4000), pilar(ids[1], 3000, 2000, 'PS')]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(d.semApoio.g).toBeCloseTo(3, 2);
    expect(d.pendencias.map((p) => p.tipo)).toEqual(['PILAR_SEM_APOIO']);
  });

  it('tipo com bloco e estacas: a fundação copiada para cima não segura nada, e a carga chega inteira ao bloco de baixo', () => {
    const { m: m0, ids } = pavimentos(1);
    const copias = Array.from({ length: 4 }, (_, i): Command => ({ type: 'AddLevel', name: `T${i + 1}`, elevationMm: (i + 1) * H, defaultHeightMm: H, tipoDeId: ids[0] }));
    const bloco: Command = { type: 'AddStructural', levelId: ids[0], kind: 'BLOCO_COROAMENTO', pontos: [{ x: 0, y: 0 }], larguraMm: 1500, profundidadeMm: 600, alturaMm: 600, baseMm: -600, rotulo: 'B1' };
    // Uma das estacas fica sob a viga V1, fora do pilar.
    const estacas = [-450, 450].map((x, i): Command => ({ type: 'AddStructural', levelId: ids[0], kind: 'ESTACA', pontos: [{ x, y: 0 }], larguraMm: 300, profundidadeMm: 300, alturaMm: 8000, baseMm: -8600, circular: true, rotulo: `E${i + 1}` }));
    const semBloco = applyBatch(m0, [...mesa(ids[0], 6000, 4000), ...copias]).model;
    const m = applyBatch(m0, [...mesa(ids[0], 6000, 4000), bloco, ...estacas, ...copias]).model;
    const a = descerCargas(semBloco);
    const d = descerCargas(m);
    conferirSoma(d);
    expect(tot(carga(m, d, 'P1'))).toBeCloseTo(tot(carga(semBloco, a, 'P1')), 1);
    const f = d.fundacoes.filter((x) => x.blocoId !== null);
    expect(f.map((x) => x.blocoId)).toEqual([m.structures.find((s) => s.rotulo === 'B1' && s.levelId === ids[0])!.id]);
    expect(tot(f[0])).toBeCloseTo(tot(carga(m, d, 'P1')), 1);
    expect(d.pendencias.filter((p) => p.tipo === 'FUNDACAO_REPETIDA')).toHaveLength(4);
  });

  it('a sobrecarga reduz piso a piso: 4º piso 20 %, 5º 40 %, do 6º em diante 60 %', () => {
    expect(sobrecargaReduzida([10, 10, 10])).toBe(30);
    expect(sobrecargaReduzida([10, 10, 10, 10, 10, 10, 10])).toBeCloseTo(30 + 8 + 6 + 4 + 4, 6);
    const { m: m0, ids } = pavimentos(5);
    const m = applyBatch(m0, ids.flatMap((l) => mesa(l, 6000, 4000))).model;
    const p = descerCargas(m).pilares.find((x) => x.id === pecas(m, 'P1')[0].id)!;
    expect(p.qReduzida).toBeCloseTo((p.q / 5) * 4.4, 1);
    const semReducao = descerCargas(m, { ...HIPOTESES_DE_CARGAS_PADRAO, reduzirSobrecargaNosPilares: false });
    expect(semReducao.pilares.find((x) => x.id === p.id)!.qReduzida).toBeCloseTo(p.q, 6);
  });
});

describe('cargas especiais e desenho incompleto', () => {
  it('reservatório: o volume de água pesa na laje sob ele', () => {
    const { m: m0, ids } = pavimentos(2);
    const base = applyBatch(m0, mesa(ids[0], 6000, 4000)).model;
    const m = applyBatch(base, [{ type: 'AddTerminal', levelId: ids[1], disciplina: 'AGUA_FRIA', tipo: 'Reservatório', at: { x: 3000, y: 2000 }, cotaMm: 0, tipoHidraulico: 'RESERVATORIO', volumeL: 2000 } as Command]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(tot(d.fundacao) - tot(descerCargas(base).fundacao)).toBeCloseTo(20, 1);
  });

  it('escada: metade embaixo (no chão), metade na laje de cima', () => {
    const { m: m0, ids } = pavimentos(2);
    const base = applyBatch(m0, mesa(ids[0], 6000, 4000)).model;
    const m = applyBatch(base, [{ type: 'AddEscada', levelId: ids[0], pontos: [{ x: 1000, y: 2000 }, { x: 5000, y: 2000 }], larguraMm: 1200 }]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(d.solo.q).toBeCloseTo((4 * 1.2 * 3) / 2, 1);
  });

  it('viga sem pilar e laje sem viga: nada some, tudo aparece como pendência', () => {
    const { m: m0, ids } = pavimentos(2);
    const m = applyBatch(m0, [
      ...mesa(ids[0], 6000, 4000),
      viga(ids[1], 500, 2000, 5500, 2000, 'VX'), laje(ids[1], [[1000, 2500], [3000, 2500], [3000, 3500], [1000, 3500]], 'LX'),
    ]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(tot(d.semApoio)).toBeGreaterThan(10);
    expect(new Set(d.pendencias.map((p) => p.tipo))).toEqual(new Set(['VIGA_SEM_APOIO', 'LAJE_SEM_APOIO']));
  });

  it('viga cortada nas faces de um pilar comprido continua sobre ele: igual à viga desenhada inteira', () => {
    const { m: m0, ids } = pavimentos(1);
    const meio: Command = { type: 'AddStructural', levelId: ids[0], kind: 'PILAR', pontos: [{ x: 6000, y: 0 }], larguraMm: 800, profundidadeMm: 200, alturaMm: H, baseMm: 0, rotulo: 'P2' };
    const apoios = [pilar(ids[0], 0, 0, 'P1'), meio, pilar(ids[0], 12000, 0, 'P3')];
    const cortada = applyBatch(m0, [...apoios, viga(ids[0], 100, 0, 5600, 0, 'V1'), viga(ids[0], 6400, 0, 11900, 0, 'V2')]).model;
    const d = descerCargas(cortada);
    // Viga de dois vãos iguais: 3/8 na ponta, e não 1/2. O peso próprio conta só o trecho desenhado.
    const naPonta = carga(cortada, d, 'P1').g - 0.2 * 0.2 * 3 * 25;
    expect(naPonta / carga(cortada, d, 'V1').g).toBeGreaterThan(0.35);
    expect(naPonta / carga(cortada, d, 'V1').g).toBeLessThan(0.45);
    // Balanço curto depois do pilar: equilibra-se no vão de trás e não é aviso.
    const balanco = applyBatch(m0, [...apoios.slice(0, 2), viga(ids[0], 100, 0, 5600, 0, 'V1'), viga(ids[0], 6400, 0, 7900, 0, 'V2')]).model;
    const b = descerCargas(balanco);
    conferirSoma(b);
    expect(b.pendencias).toEqual([]);
    expect(b.vigas.find((v) => v.id === pecas(balanco, 'V1')[0].id)!.mMinKnM).toBeLessThan(-1.5);
  });

  it('viga presa num pilar só avisa que está em balanço', () => {
    const { m: m0, ids } = pavimentos(1);
    const m = applyBatch(m0, [pilar(ids[0], 0, 0, 'P1'), viga(ids[0], 100, 0, 2000, 0, 'V1')]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(d.pendencias.map((p) => p.tipo)).toEqual(['VIGA_EM_BALANCO']);
  });

  it('vão enorme ao lado de um vão curto levanta o pilar da ponta: avisa', () => {
    const { m: m0, ids } = pavimentos(1);
    const m = applyBatch(m0, [pilar(ids[0], 0, 0, 'P1'), pilar(ids[0], 2000, 0, 'P2'), pilar(ids[0], 14000, 0, 'P3'), viga(ids[0], 0, 0, 14000, 0, 'V1')]).model;
    const d = descerCargas(m);
    conferirSoma(d);
    expect(d.pendencias.map((p) => [p.tipo, p.ids])).toEqual([['ARRANCAMENTO', [pecas(m, 'P1')[0].id]]]);
  });

  it('desenho vazio e desenho só com paredes não quebram', () => {
    expect(tot(descerCargas(emptyModel()).aplicada)).toBe(0);
    const { m: m0, ids } = pavimentos(1);
    conferirSoma(descerCargas(applyBatch(m0, [parede(ids[0], 0, 0, 5000, 0)]).model));
  });
});
