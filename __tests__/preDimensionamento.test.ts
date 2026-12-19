/** Escolha das seções — só modelos sintéticos (os projetos reais ficam fora do repositório). */
import { describe, expect, it } from 'vitest';
import { estacasDoBloco } from '../utils/blueprintGrupoDeFundacao';
import { applyBatch, contornoEmPlanta, emptyModel, type BlueprintModel, type Command, type ObjectId } from '../utils/blueprintKernel';
import {
  LIMITES_DE_SECAO_PADRAO, PRE_DIMENSIONAMENTO_PADRAO, assinaturaDoPreDimensionamento, paineisDaLaje, preDimensionamentoDaColuna, preDimensionar, verificarLaje, verificarPilar, verificarViga,
  type PreDimensionamentoGuardado,
} from '../utils/preDimensionamento';

const H = 3000;
const OPC = { fckMpa: 25, caa: 'II' as const };
const com = (g: Partial<PreDimensionamentoGuardado>) => ({ ...OPC, guardado: { ...PRE_DIMENSIONAMENTO_PADRAO, ...g } });

function pavimentos(n: number): { m: BlueprintModel; ids: ObjectId[] } {
  const m = applyBatch(emptyModel(), Array.from({ length: n }, (_, i): Command => ({ type: 'AddLevel', name: `P${i}`, elevationMm: i * H, defaultHeightMm: H }))).model;
  return { m, ids: m.levels.map((l) => l.id) };
}
const pilar = (levelId: ObjectId, x: number, y: number, rotulo: string, lado = 190, outro = lado): Command => ({ type: 'AddStructural', levelId, kind: 'PILAR', pontos: [{ x, y }], larguraMm: lado, profundidadeMm: outro, alturaMm: H, baseMm: 0, rotulo });
const viga = (levelId: ObjectId, x1: number, y1: number, x2: number, y2: number, rotulo: string, h = 300): Command => ({ type: 'AddStructural', levelId, kind: 'VIGA', pontos: [{ x: x1, y: y1 }, { x: x2, y: y2 }], larguraMm: 150, alturaMm: h, baseMm: H - h, rotulo });
const laje = (levelId: ObjectId, L: number, B: number, h = 100): Command => ({ type: 'AddStructural', levelId, kind: 'LAJE', pontos: [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: B }, { x: 0, y: B }], alturaMm: h, baseMm: H, rotulo: 'L1' });
const parede = (levelId: ObjectId, x1: number, y1: number, x2: number, y2: number): Command => ({ type: 'AddWall', levelId, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, thicknessMm: 190, heightMm: H });
/** Quatro pilares de canto, quatro vigas e a laje de L × B. */
const mesa = (lv: ObjectId, L: number, B: number, h = 100): Command[] => [
  pilar(lv, 0, 0, 'P1'), pilar(lv, L, 0, 'P2'), pilar(lv, L, B, 'P3'), pilar(lv, 0, B, 'P4'),
  viga(lv, 95, 0, L - 95, 0, 'V1'), viga(lv, L, 95, L, B - 95, 'V2'), viga(lv, L - 95, B, 95, B, 'V3'), viga(lv, 0, B - 95, 0, 95, 'V4'),
  laje(lv, L, B, h),
];
const paredes = (lv: ObjectId, L: number, B: number): Command[] => [parede(lv, 0, 0, L, 0), parede(lv, L, 0, L, B), parede(lv, L, B, 0, B), parede(lv, 0, B, 0, 0)];
/** Prédio de `n` andares iguais, com paredes nas quatro bordas. */
function predio(n: number, L: number, B: number, extra: (lv: ObjectId) => Command[] = () => []): BlueprintModel {
  const { m, ids } = pavimentos(n);
  return applyBatch(m, ids.flatMap((lv) => [...paredes(lv, L, B), ...mesa(lv, L, B), ...extra(lv)])).model;
}
/** Um tipo e `n - 1` cópias dele. */
function predioTipo(n: number, L = 6000, B = 6000): BlueprintModel {
  const { m: m0, ids } = pavimentos(1);
  return applyBatch(m0, [
    ...paredes(ids[0], L, B), ...mesa(ids[0], L, B),
    ...Array.from({ length: n - 1 }, (_, i): Command => ({ type: 'AddLevel', name: `T${i + 1}`, elevationMm: (i + 1) * H, defaultHeightMm: H, tipoDeId: ids[0] })),
  ]).model;
}
const peca = (r: ReturnType<typeof preDimensionar>, m: BlueprintModel, rotulo: string, nivel = 0) => r.pecas.find((p) => p.rotulo === rotulo && p.levelId === m.levels[nivel].id)!;

describe('verificações', () => {
  /** Biapoiada com carga uniforme (g, q em kN/m). */
  const biapoiada = (L: number, g: number, q: number) => {
    const n = 40;
    return {
      id: 'v' as ObjectId, g: g * L, q: q * L, mMaxKnM: ((g + q) * L * L) / 8, mMinKnM: 0, vMaxKn: ((g + q) * L) / 2,
      diagrama: Array.from({ length: n + 1 }, (_, i) => ({ x: (i * L) / n, g: (g * ((i * L) / n) * (L - (i * L) / n)) / 2, q: (q * ((i * L) / n) * (L - (i * L) / n)) / 2 })),
      apoios: [{ x: 0, em: 'PILAR' as const, pilarId: null }, { x: L, em: 'PILAR' as const, pilarId: null }],
    };
  };

  it('viga: a flecha é a de 5pL⁴/384EI, com a fissuração e o tempo', () => {
    // À mão, 19 × 40, C25, 5 m, 12 + 4 kN/m. Quase permanente 13,2 kN/m: 5pL⁴/384EcsIc = 0,44 cm; Ma = 41,3 e Mr = 19,5 kN·m;
    // As = 5,1 cm², x = 10,7, III ≈ 35 000 e Ie ≈ 42 000 cm⁴ contra Ic = 101 333: 0,44 × 2,40 × 2,32 = 2,45 cm.
    const viga40 = verificarViga({ larguraMm: 190, alturaMm: 400, carga: biapoiada(5, 12, 4), phi: 1, ...OPC });
    expect(viga40).toEqual({ passa: false, motivo: 'flecha de 2,4 cm, limite 2,0' });
    expect(verificarViga({ larguraMm: 190, alturaMm: 450, carga: biapoiada(5, 12, 4), phi: 1, ...OPC })).toEqual({ passa: true, motivo: '' });
  });

  it('viga: momento grande demais reprova na flexão, e não devolve número sem sentido', () => {
    expect(verificarViga({ larguraMm: 150, alturaMm: 300, carga: biapoiada(8, 30, 10), phi: 1, ...OPC }).motivo).toBe('não passa na flexão');
  });

  it('pilar: 19 × 19 leva 300 kN e não leva 900; 19 × 60 leva', () => {
    const p = (yMm: number, nKn: number) => verificarPilar({ xMm: 190, yMm, giroRad: 0, esforcos: [{ nKn, comprimentoMm: 2800, extremas: [], continuaAcima: true }], taxaMaximaPct: 2, ...OPC }).passa;
    expect([p(190, 300), p(190, 900), p(600, 900)]).toEqual([true, false, true]);
  });

  it('pilar: a viga que termina nele pede mais seção na direção dela', () => {
    const extrema = { mEngKnM: 120, rigidezCm3: 200, u: { x: 1, y: 0 } };
    const p = (xMm: number, yMm: number) => verificarPilar({ xMm, yMm, giroRad: 0, esforcos: [{ nKn: 200, comprimentoMm: 2800, extremas: [extrema], continuaAcima: true }], taxaMaximaPct: 2, ...OPC }).passa;
    expect(p(190, 190)).toBe(false);
    expect(p(400, 190)).toBe(true);
  });

  it('laje: 4 × 5 passa com 10; 13.2.4.1 recusa garagem e balanço com 8', () => {
    const painel = { lx: 4, ly: 5, apoiadoX: true, apoiadoY: true, centro: { x: 0, y: 0 } };
    expect(verificarLaje({ alturaMm: 100, gKnM2: 3.5, qKnM2: 1.5, painel, garagem: false, ...OPC }).passa).toBe(true);
    expect(verificarLaje({ alturaMm: 80, gKnM2: 3, qKnM2: 3, painel, garagem: true, ...OPC }).motivo).toContain('13.2.4.1');
    expect(verificarLaje({ alturaMm: 80, gKnM2: 3, qKnM2: 1.5, painel: { ...painel, apoiadoX: false, apoiadoY: false }, garagem: false, ...OPC }).motivo).toContain('13.2.4.1');
  });
});

describe('painéis da laje', () => {
  const anel = [[0, 0], [8000, 0], [8000, 5000], [0, 5000]].map(([x, y]) => ({ x, y }));
  const seg = (x1: number, y1: number, x2: number, y2: number) => ({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
  const contorno = [seg(0, 0, 8, 0), seg(8, 0, 8, 5), seg(8, 5, 0, 5), seg(0, 5, 0, 0)];

  it('a viga do meio parte a laje em dois painéis', () => {
    const p = paineisDaLaje(anel, [...contorno, seg(5, 0, 5, 5)]);
    const lados = p.map((k) => [k.lx, k.ly].map((v) => Math.round(v * 10) / 10).sort((a, b) => a - b).join('x')).sort();
    expect(lados).toEqual(['3x5', '5x5']);
    expect(p.every((k) => k.apoiadoX && k.apoiadoY)).toBe(true);
  });

  it('um lado sem viga deixa uma direção só; um lado só com viga é balanço', () => {
    const tres = paineisDaLaje(anel, contorno.slice(0, 3))[0];
    expect([tres.apoiadoX, tres.apoiadoY].sort()).toEqual([false, true]);
    const um = paineisDaLaje(anel, [seg(0, 0, 8, 0)])[0];
    expect([um.apoiadoX, um.apoiadoY, Math.round(Math.min(um.lx, um.ly))]).toEqual([false, false, 5]);
  });
});

describe('o prédio', () => {
  it('vão pequeno, um andar: nada muda', () => {
    const m = predio(1, 3000, 3000);
    const r = preDimensionar(m, OPC);
    expect(r.pecas.filter((p) => p.muda)).toEqual([]);
    expect(r.comandos).toEqual([]);
  });

  it('viga de 7 m carregada cresce de 5 em 5 cm, com o topo parado', () => {
    const m = predio(2, 7000, 4000);
    const v = peca(preDimensionar(m, OPC), m, 'V1');
    expect(v.proposta.alturaMm).toBeGreaterThan(300);
    expect(v.proposta.alturaMm % 50).toBe(0);
    expect(v.proposta.baseMm + v.proposta.alturaMm).toBe(H);
    expect(v.situacao).not.toBe('REPROVADA');
  });

  it('vão impossível fica na maior altura, reprovado e com o motivo', () => {
    const m = predio(2, 16000, 4000);
    const v = peca(preDimensionar(m, OPC), m, 'V1');
    expect([v.proposta.alturaMm, v.situacao]).toEqual([LIMITES_DE_SECAO_PADRAO.vigaAlturaMaxMm, 'REPROVADA']);
    expect(v.motivo).toMatch(/falta pilar no vão\.$/);
  });

  it('pilar de canto: cresce ao longo da parede e para dentro, e o de baixo nunca é menor que o de cima', () => {
    const m = predio(10, 6000, 6000);
    const r = preDimensionar(m, OPC);
    const p = m.levels.map((_, i) => peca(r, m, 'P1', i));
    const area = p.map((k) => k.proposta.larguraMm * k.proposta.profundidadeMm);
    expect(area[0]).toBeGreaterThan(190 * 190);
    for (let i = 1; i < area.length; i++) expect(area[i]).toBeLessThanOrEqual(area[i - 1]);
    const s = p[0].proposta;
    expect(Math.min(s.larguraMm, s.profundidadeMm)).toBe(190);
    // A face de fora (x = −95 e y = −95) não sai do lugar.
    expect(s.centro!.x - s.larguraMm / 2).toBeCloseTo(-95, 0);
    expect(s.centro!.y - s.profundidadeMm / 2).toBeCloseTo(-95, 0);
  });

  it('porta ao lado limita o comprimento; sem espaço, engrossa', () => {
    const semPorta = predio(10, 6000, 6000);
    // Portas a 25 cm do canto, nas duas paredes do P1, em todos os andares.
    const portas = semPorta.walls.filter((w) => (w.a.x === 0 && w.a.y === 0) || (w.b.x === 0 && w.b.y === 0)).map((w): Command => {
      const noInicio = w.a.x === 0 && w.a.y === 0;
      return { type: 'AddOpening', wallId: w.id, kind: 'DOOR', offsetMm: noInicio ? 250 : 6000 - 250 - 800, widthMm: 800, heightMm: 2100, sillMm: 0 } as Command;
    });
    const m = applyBatch(semPorta, portas).model;
    const p = peca(preDimensionar(m, OPC), m, 'P1').proposta;
    expect(p.centro!.x + p.larguraMm / 2 <= 200 || p.centro!.y + p.profundidadeMm / 2 <= 200).toBe(true);
    expect(Math.min(p.larguraMm, p.profundidadeMm)).toBeGreaterThan(190);
  });

  it('porta só no andar de baixo: o pilar que cobre o de cima até ela fica em múltiplo de 5 cm', () => {
    const semPorta = predio(10, 6000, 6000);
    const portas = semPorta.walls.filter((w) => w.levelId === semPorta.levels[0].id && ((w.a.x === 0 && w.a.y === 0) || (w.b.x === 0 && w.b.y === 0))).map((w): Command => {
      const noInicio = w.a.x === 0 && w.a.y === 0;
      return { type: 'AddOpening', wallId: w.id, kind: 'DOOR', offsetMm: noInicio ? 333 : 6000 - 333 - 800, widthMm: 800, heightMm: 2100, sillMm: 0 } as Command;
    });
    const m = applyBatch(semPorta, portas).model;
    const r = preDimensionar(m, OPC);
    const doP1 = peca(r, m, 'P1').proposta;
    expect(Math.max(doP1.centro!.x + doP1.larguraMm / 2, doP1.centro!.y + doP1.profundidadeMm / 2)).toBeLessThanOrEqual(284);
    for (const p of r.pecas) if (p.kind === 'PILAR') for (const lado of [p.proposta.larguraMm, p.proposta.profundidadeMm]) expect(lado === 190 || lado % 50 === 0, `${lado}`).toBe(true);
  });

  it('pilar solto, sem parede, também cresce', () => {
    const { m: m0, ids } = pavimentos(10);
    const m = applyBatch(m0, ids.flatMap((lv) => mesa(lv, 6000, 6000))).model;
    const p = peca(preDimensionar(m, OPC), m, 'P1').proposta;
    expect(p.larguraMm * p.profundidadeMm).toBeGreaterThan(190 * 190);
    expect(p.centro).toEqual({ x: 0, y: 0 });
  });

  it('laje de 7 × 7 engrossa, com a base no lugar', () => {
    const m = predio(1, 7000, 7000);
    const l = peca(preDimensionar(m, OPC), m, 'L1');
    expect(l.proposta.alturaMm).toBeGreaterThan(100);
    expect(l.proposta.baseMm).toBe(l.atual.baseMm);
  });

  it('a ponta da viga recua para a face do pilar que cresceu', () => {
    const m = predio(10, 6000, 6000);
    const r = preDimensionar(m, OPC);
    const depois = applyBatch(m, r.comandos).model;
    const nivel = m.levels[0].id;
    const p1 = depois.structures.find((s) => s.rotulo === 'P1' && s.levelId === nivel)!;
    const anel = contornoEmPlanta(p1);
    const [x1, y1] = [Math.max(...anel.map((p) => p.x)), Math.max(...anel.map((p) => p.y))];
    const ponta = (rotulo: string, i: number) => depois.structures.find((s) => s.rotulo === rotulo && s.levelId === nivel)!.pontos[i];
    expect(Math.abs(ponta('V1', 0).x - x1)).toBeLessThanOrEqual(1);
    expect(Math.abs(ponta('V4', 1).y - y1)).toBeLessThanOrEqual(1);
  });
});

describe('regras gerais', () => {
  const aplicar = (m: BlueprintModel, g: PreDimensionamentoGuardado) => {
    const r = preDimensionar(m, { ...OPC, guardado: g });
    return { m: applyBatch(m, r.comandos).model, g: { ...g, aplicadas: r.aplicadas }, r };
  };

  it('rodar duas vezes dá o mesmo, com ou sem o que foi gravado', () => {
    const um = aplicar(predio(8, 6000, 5000), PRE_DIMENSIONAMENTO_PADRAO);
    expect(um.r.comandos.length).toBeGreaterThan(0);
    const dois = aplicar(um.m, um.g);
    expect(dois.r.comandos).toEqual([]);
    expect(dois.g.aplicadas).toEqual(um.g.aplicadas);
    expect(preDimensionar(um.m, OPC).comandos).toEqual([]);
  });

  it('a peça que ele aumentou volta quando a carga cai; a desenhada à mão não', () => {
    const alto = aplicar(predio(10, 6000, 6000), PRE_DIMENSIONAMENTO_PADRAO);
    // Tira as peças dos andares de cima: sobra o térreo.
    const tirar = alto.m.structures.filter((s) => s.levelId !== alto.m.levels[0].id).map((s): Command => ({ type: 'DeleteStructural', structuralId: s.id }));
    const baixo = applyBatch(alto.m, tirar).model;
    const volta = preDimensionar(baixo, { ...OPC, guardado: alto.g });
    const p = peca(volta, baixo, 'P1');
    expect(p.proposta.larguraMm * p.proposta.profundidadeMm).toBeLessThan(p.atual.larguraMm * p.atual.profundidadeMm);
    // Sem o registro, é peça de alguém: fica.
    expect(peca(preDimensionar(baixo, OPC), baixo, 'P1').muda).toBe(false);
    // Com a hipótese ligada, volta também.
    expect(peca(preDimensionar(baixo, com({ limites: { ...LIMITES_DE_SECAO_PADRAO, permitirReduzir: true } })), baixo, 'P1').muda).toBe(true);
  });

  it('peça travada não muda, é verificada e continua levando carga', () => {
    const m = predio(10, 6000, 6000);
    const p1 = m.structures.find((s) => s.rotulo === 'P1' && s.levelId === m.levels[0].id)!;
    const p = peca(preDimensionar(m, com({ travadas: [p1.uid] })), m, 'P1');
    expect([p.muda, p.travada, p.situacao]).toEqual([false, true, 'REPROVADA']);
    expect(p.carga).toBeGreaterThan(300);
  });

  it('pavimento tipo com um trecho só: um comando, na peça do tipo, pelo andar mais carregado', () => {
    const m = predioTipo(10);
    const OPC = com({ limites: { ...LIMITES_DE_SECAO_PADRAO, andaresPorTrecho: 100 } });
    const r = preDimensionar(m, OPC);
    expect(r.pecas).toHaveLength(9);
    const p = peca(r, m, 'P1');
    expect([p.ids.length, p.muda]).toEqual([10, true]);
    const depois = applyBatch(m, r.comandos).model;
    const p1 = depois.structures.filter((s) => s.rotulo === 'P1');
    expect(p1).toHaveLength(10);
    expect(new Set(p1.map((s) => `${s.larguraMm}x${s.profundidadeMm}`)).size).toBe(1);
    expect(preDimensionar(depois, OPC).comandos).toEqual([]);
  });

  it('desenho sem estrutura não quebra; a assinatura muda com o desenho e com as hipóteses', () => {
    const vazio = pavimentos(1).m;
    expect(preDimensionar(vazio, OPC).pecas).toEqual([]);
    const m = predio(1, 3000, 3000);
    const a = assinaturaDoPreDimensionamento(m, { ...OPC, guardado: PRE_DIMENSIONAMENTO_PADRAO });
    expect(assinaturaDoPreDimensionamento(m, { ...OPC, guardado: PRE_DIMENSIONAMENTO_PADRAO })).toBe(a);
    expect(assinaturaDoPreDimensionamento(m, { ...OPC, fckMpa: 30, guardado: PRE_DIMENSIONAMENTO_PADRAO })).not.toBe(a);
    expect(assinaturaDoPreDimensionamento(predio(1, 3000, 3100), { ...OPC, guardado: PRE_DIMENSIONAMENTO_PADRAO })).not.toBe(a);
  });
});

describe('seção por trecho de andares', () => {
  const area = (s: { larguraMm: number; profundidadeMm: number }) => s.larguraMm * s.profundidadeMm;
  const doPilar = (m: BlueprintModel, rotulo: string) => m.levels.map((l) => m.structures.find((s) => s.rotulo === rotulo && s.levelId === l.id)!);
  const aplicar = (m: BlueprintModel, g: PreDimensionamentoGuardado = PRE_DIMENSIONAMENTO_PADRAO) => {
    const r = preDimensionar(m, { ...OPC, guardado: g });
    return { r, m: applyBatch(m, r.comandos).model, g: { ...g, aplicadas: r.aplicadas } };
  };

  it('12 andares: três trechos de quatro, a seção só diminui subindo e cada um passa no seu', () => {
    const { r, m } = aplicar(predioTipo(12));
    const linhas = r.pecas.filter((p) => p.rotulo === 'P1');
    expect(linhas.map((p) => p.ids.length)).toEqual([4, 4, 4]);
    expect(r.pecas.filter((p) => p.rotulo === 'V1')).toHaveLength(1);
    const a = doPilar(m, 'P1').map(area);
    for (let i = 1; i < 12; i++) expect(a[i]).toBeLessThanOrEqual(a[i - 1]);
    for (const t of [0, 4, 8]) expect(new Set(a.slice(t, t + 4)).size).toBe(1);
    expect(a[11]).toBeLessThan(a[0]);
    expect(linhas.every((p) => p.situacao !== 'REPROVADA')).toBe(true);
    // A seção de cima cabe dentro da de baixo.
    const caixa = (i: number) => {
      const anel = contornoEmPlanta(doPilar(m, 'P1')[i]);
      return [Math.min(...anel.map((p) => p.x)), Math.max(...anel.map((p) => p.x)), Math.min(...anel.map((p) => p.y)), Math.max(...anel.map((p) => p.y))];
    };
    const [baixo, cima] = [caixa(0), caixa(11)];
    expect(baixo[0] <= cima[0] && baixo[1] >= cima[1] && baixo[2] <= cima[2] && baixo[3] >= cima[3]).toBe(true);
  });

  it('a viga de cada andar termina na face do pilar daquele andar', () => {
    const { m } = aplicar(predioTipo(12));
    for (const i of [0, 11]) {
      const x1 = Math.max(...contornoEmPlanta(doPilar(m, 'P1')[i]).map((p) => p.x));
      expect(Math.abs(doPilar(m, 'V1')[i].pontos[0].x - x1)).toBeLessThanOrEqual(1);
    }
  });

  it('rodar duas vezes dá o mesmo, e um comando por peça do tipo', () => {
    const um = aplicar(predioTipo(12));
    const pecas = (um.r.comandos[0] as Extract<Command, { type: 'SetStructuralSections' }>).pecas;
    expect(new Set(pecas.map((p) => p.structuralId)).size).toBe(pecas.length);
    expect(pecas.every((p) => um.m.structures.find((s) => s.id === p.structuralId)!.levelId === um.m.levels[0].id)).toBe(true);
    const dois = aplicar(um.m, um.g);
    expect(dois.r.comandos).toEqual([]);
    expect(dois.g.aplicadas).toEqual(um.g.aplicadas);
    expect(preDimensionar(um.m, OPC).comandos).toEqual([]);
  });

  it('a sobra menor que meio trecho fica com o último; com 5 andares, um trecho só', () => {
    const tamanhos = (n: number) => preDimensionar(predioTipo(n), OPC).pecas.filter((p) => p.rotulo === 'P1').map((p) => p.ids.length);
    expect([tamanhos(5), tamanhos(7), tamanhos(9)]).toEqual([[5], [4, 3], [4, 5]]);
  });

  it('trocar o tamanho do trecho depois de aplicar refaz a conta e volta ao ponto de partida', () => {
    const quatro = aplicar(predioTipo(12));
    const limites = { ...LIMITES_DE_SECAO_PADRAO, andaresPorTrecho: 100 };
    const unico = aplicar(quatro.m, { ...quatro.g, limites });
    expect(new Set(doPilar(unico.m, 'P1').map(area)).size).toBe(1);
    expect(unico.m.structures.some((s) => s.porAndar)).toBe(false);
    const direto = aplicar(predioTipo(12), { ...PRE_DIMENSIONAMENTO_PADRAO, limites });
    expect(area(doPilar(unico.m, 'P1')[0])).toBe(area(doPilar(direto.m, 'P1')[0]));
    const devolta = aplicar(unico.m, { ...unico.g, limites: LIMITES_DE_SECAO_PADRAO });
    expect(doPilar(devolta.m, 'P1').map(area)).toEqual(doPilar(quatro.m, 'P1').map(area));
  });

  it('trecho travado mantém a seção do desenho e é verificado', () => {
    const m0 = predioTipo(12);
    const meio = doPilar(m0, 'P1')[5];
    const { r, m } = aplicar(m0, { ...PRE_DIMENSIONAMENTO_PADRAO, travadas: [meio.uid] });
    const a = doPilar(m, 'P1').map(area);
    expect(a.slice(4, 8)).toEqual([0, 0, 0, 0].map(() => area(meio)));
    expect(a[0]).toBeGreaterThan(area(meio));
    expect(r.pecas.filter((p) => p.rotulo === 'P1').map((p) => p.travada)).toEqual([false, true, false]);
  });

  it('guarda e lê de volta o que aplicou em cada andar', () => {
    const { g } = aplicar(predioTipo(12));
    expect(preDimensionamentoDaColuna(JSON.parse(JSON.stringify(g)))).toEqual(g);
    expect(Object.values(g.aplicadas).some((x) => Object.keys(x.porAndar ?? {}).length === 8)).toBe(true);
  });
});

describe('fundação pela carga', () => {
  const ESTACA = { larguraMm: 300, alturaMm: 8000 };
  const TIPO = '300x8000';
  /** Um bloco 60 × 60 × 60 com uma estaca sob cada pilar do primeiro pavimento, topo 50 cm abaixo do piso. */
  const comFundacao = (m: BlueprintModel): BlueprintModel => {
    const lv = m.levels[0].id;
    const daqui = m.structures.filter((s) => s.kind === 'PILAR' && s.levelId === lv);
    return applyBatch(m, daqui.flatMap((p, i): Command[] => [
      { type: 'AddStructural', levelId: lv, kind: 'BLOCO_COROAMENTO', pontos: [p.pontos[0]], larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -1100, rotulo: `B${i + 1}` },
      { type: 'AddStructural', levelId: lv, kind: 'ESTACA', pontos: [p.pontos[0]], larguraMm: ESTACA.larguraMm, profundidadeMm: ESTACA.larguraMm, alturaMm: ESTACA.alturaMm, baseMm: -9100, circular: true, rotulo: `E${i + 1}` },
    ])).model;
  };
  const aplicar = (m: BlueprintModel, g: PreDimensionamentoGuardado) => {
    const r = preDimensionar(m, { ...OPC, guardado: g });
    return { m: applyBatch(m, r.comandos).model, g: { ...g, aplicadas: r.aplicadas }, r };
  };
  const com400: PreDimensionamentoGuardado = { ...PRE_DIMENSIONAMENTO_PADRAO, capacidadeDaEstacaKn: { [TIPO]: 400 } };
  const estacas = (m: BlueprintModel) => m.structures.filter((s) => s.kind === 'ESTACA');

  it('cada bloco leva as estacas que a carga pede, num passo só, e as estacas do desenho mantêm o uid', () => {
    const m = comFundacao(predio(6, 6000, 6000));
    const { m: depois, r } = aplicar(m, com400);
    expect(r.comandos).toHaveLength(1);
    expect(r.comandos[0].type).toBe('EditMany');
    const blocos = r.pecas.filter((p) => p.kind === 'BLOCO_COROAMENTO');
    expect(blocos).toHaveLength(4);
    for (const b of blocos) {
      const n = b.estacas!.propostas.length;
      expect([b.situacao, b.estacas!.atuais]).toEqual(['PASSA', 1]);
      expect(b.carga / n).toBeLessThanOrEqual(400);
      expect(n).toBeGreaterThan(1);
      const noDesenho = depois.structures.find((s) => s.id === b.id)!;
      const doBloco = estacasDoBloco(depois, noDesenho);
      expect(doBloco).toHaveLength(n);
      // O topo do bloco fica; a estaca começa na base dele.
      expect(noDesenho.baseMm + noDesenho.alturaMm).toBe(-500);
      expect(new Set(doBloco.map((e) => e.baseMm + e.alturaMm))).toEqual(new Set([noDesenho.baseMm]));
    }
    expect(estacas(m).every((e) => estacas(depois).some((x) => x.uid === e.uid))).toBe(true);
    expect(new Set(estacas(depois).map((e) => e.rotulo)).size).toBe(estacas(depois).length);
  });

  it('a soma nos blocos é a carga que desce no prédio mais o peso deles', () => {
    const r = preDimensionar(comFundacao(predio(6, 6000, 6000)), com({ capacidadeDaEstacaKn: { [TIPO]: 400 } }));
    const blocos = r.pecas.filter((p) => p.kind === 'BLOCO_COROAMENTO');
    const peso = blocos.reduce((t, b) => t + (b.proposta.larguraMm * b.proposta.profundidadeMm * b.proposta.alturaMm * 25) / 1e9, 0);
    const desce = r.descida.fundacoes.reduce((t, f) => t + f.g + f.qReduzida, 0);
    expect(blocos.reduce((t, b) => t + b.carga, 0)).toBeCloseTo(desce + peso, 3);
  });

  it('rodar duas vezes dá o mesmo, com ou sem o que foi gravado', () => {
    const um = aplicar(comFundacao(predio(8, 6000, 5000)), com400);
    const dois = aplicar(um.m, um.g);
    expect(dois.r.comandos).toEqual([]);
    expect(dois.g.aplicadas).toEqual(um.g.aplicadas);
    expect(preDimensionar(um.m, { ...OPC, guardado: com400 }).comandos).toEqual([]);
  });

  it('estaca que passou a levar mais carga: sobram estacas, e saem as que ele criou; as desenhadas à mão ficam', () => {
    const um = aplicar(comFundacao(predio(6, 6000, 6000)), com400);
    const forte = { [TIPO]: 5000 };
    const dois = aplicar(um.m, { ...um.g, capacidadeDaEstacaKn: forte });
    expect(estacas(dois.m)).toHaveLength(4);
    expect(dois.r.pecas.filter((p) => p.kind === 'BLOCO_COROAMENTO').every((b) => b.situacao === 'PASSA')).toBe(true);
    // Sem o registro do que foi aplicado, o desenho é de quem projeta: não diminui.
    expect(estacas(aplicar(um.m, { ...com400, capacidadeDaEstacaKn: forte }).m)).toHaveLength(estacas(um.m).length);
  });

  it('sem a capacidade: pendente, a quantidade fica, e o bloco acompanha o pilar', () => {
    const m = comFundacao(predio(10, 6000, 6000));
    const { m: depois, r } = aplicar(m, PRE_DIMENSIONAMENTO_PADRAO);
    expect(r.comandos[0].type).toBe('SetStructuralSections');
    expect(estacas(depois)).toHaveLength(4);
    for (const b of r.pecas.filter((p) => p.kind === 'BLOCO_COROAMENTO')) {
      expect(b.situacao).toBe('PENDENTE');
      const bloco = depois.structures.find((s) => s.id === b.id)!;
      const p = depois.structures.find((s) => s.kind === 'PILAR' && s.levelId === bloco.levelId && s.pontos[0].x === bloco.pontos[0].x && s.pontos[0].y === bloco.pontos[0].y)!;
      expect(Math.min(bloco.larguraMm - p.larguraMm, bloco.profundidadeMm - p.profundidadeMm)).toBeGreaterThanOrEqual(200);
    }
  });

  it('bloco desmarcado não muda e é verificado; a estaca movida à mão depois de aplicar vira o ponto de partida', () => {
    const m = comFundacao(predio(6, 6000, 6000));
    const b1 = m.structures.find((s) => s.rotulo === 'B1')!;
    const r = preDimensionar(m, com({ capacidadeDaEstacaKn: { [TIPO]: 400 }, travadas: [b1.uid] }));
    expect(r.pecas.find((p) => p.uid === b1.uid)).toMatchObject({ muda: false, travada: true, situacao: 'REPROVADA' });
    const um = aplicar(m, com400);
    const uma = estacas(um.m)[0];
    const movido = applyBatch(um.m, [{ type: 'SetStructuralSections', pecas: [{ structuralId: uma.id, pontos: [{ x: uma.pontos[0].x + 10, y: uma.pontos[0].y }] }] }]).model;
    const dono = um.r.pecas.find((p) => p.kind === 'BLOCO_COROAMENTO' && p.estacas!.propostas.some((q) => q.x === uma.pontos[0].x && q.y === uma.pontos[0].y))!;
    expect(preDimensionar(movido, { ...OPC, guardado: um.g }).pecas.find((p) => p.uid === dono.uid)).toMatchObject({ muda: false, situacao: 'PASSA' });
  });

  it('um bloco não cresce sobre o outro: os dois ficam como estão, reprovados e com o vizinho no motivo', () => {
    const m = comFundacao(predio(8, 2000, 6000));
    const g = { ...PRE_DIMENSIONAMENTO_PADRAO, capacidadeDaEstacaKn: { [TIPO]: 50 } };
    const { m: depois, g: guardado, r } = aplicar(m, g);
    for (const b of r.pecas.filter((p) => p.kind === 'BLOCO_COROAMENTO')) {
      expect(b).toMatchObject({ muda: false, situacao: 'REPROVADA' });
      expect(b.motivo).toMatch(/^Cresceria sobre o bloco B\d: una os dois à mão\. Pede \d+ estacas\.$/);
    }
    expect(estacas(depois)).toHaveLength(4);
    expect(aplicar(depois, guardado).r.comandos).toEqual([]);
  });

  it('blocos que já se sobrepõem no desenho avisam, e cada estaca é de um bloco só', () => {
    const m0 = comFundacao(predio(2, 4000, 4000));
    const [b1, e1] = ['B1', 'E1'].map((r) => m0.structures.find((s) => s.rotulo === r)!);
    const m = applyBatch(m0, [{ type: 'AddStructural', levelId: b1.levelId, kind: 'BLOCO_COROAMENTO', pontos: [{ x: 250, y: 0 }], larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -1100, rotulo: 'B9' }]).model;
    const r = preDimensionar(m, { ...OPC, guardado: com400 });
    const linha = (rotulo: string) => r.pecas.find((p) => p.rotulo === rotulo)!;
    expect(linha('B1')).toMatchObject({ situacao: 'ATENCAO', muda: false, estacas: { atuais: 1 } });
    expect(linha('B1').motivo).toMatch(/^Sobrepõe o bloco B9/);
    expect(linha('B9').estacas!.atuais).toBe(0);
    expect(e1.pontos[0]).toEqual(b1.pontos[0]);
  });

  it('bloco sem pilar em cima não derruba a conta; o que só encosta no pilar responde por ele', () => {
    const m0 = comFundacao(predio(2, 4000, 4000));
    const b1 = m0.structures.find((s) => s.rotulo === 'B1')!;
    const bloco = (rotulo: string, x: number, y: number): Command => ({ type: 'AddStructural', levelId: b1.levelId, kind: 'BLOCO_COROAMENTO', pontos: [{ x, y }], larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -1100, rotulo });
    // B1 sai do eixo (o centro do pilar fica fora dele) e B9 fica solto no terreno.
    const m = applyBatch(m0, [{ type: 'DeleteStructural', structuralId: b1.id }, bloco('B1', b1.pontos[0].x - 350, b1.pontos[0].y), bloco('B9', 20000, 20000)]).model;
    const r = preDimensionar(m, { ...OPC, guardado: com400 });
    const linha = (rotulo: string) => r.pecas.find((p) => p.rotulo === rotulo)!;
    expect(linha('B1').carga).toBeGreaterThan(50);
    expect(linha('B9')).toMatchObject({ muda: false, estacas: { atuais: 0 } });
    expect(linha('B9').carga).toBeLessThan(10);
  });

  it('fundação no pavimento tipo: responde um bloco por pilar, o do tipo', () => {
    const g = com({ capacidadeDaEstacaKn: { [TIPO]: 400 } });
    const m = predioTipo(6);
    const r = preDimensionar(comFundacao(m), g);
    const blocos = r.pecas.filter((p) => p.kind === 'BLOCO_COROAMENTO');
    expect(blocos).toHaveLength(4);
    // Os blocos copiados para cima não seguram os pilares: tudo igual ao do prédio sem fundação, e o bloco leva a prumada.
    const semFundacao = preDimensionar(m, g);
    expect(r.pecas.filter((p) => p.kind === 'PILAR')).toEqual(semFundacao.pecas.filter((p) => p.kind === 'PILAR'));
    const p1 = r.pecas.find((p) => p.rotulo === 'P1')!;
    expect(p1.proposta.larguraMm).toBeGreaterThan(190);
    expect(blocos[0].carga).toBeGreaterThan(p1.carga);
    expect(blocos[0]).toMatchObject({ situacao: 'ATENCAO', motivo: expect.stringMatching(/se repete em 5 andares de cima/) });
  });

  it('guarda e lê de volta a capacidade e as estacas; a assinatura só muda quando há capacidade', () => {
    const { g } = aplicar(comFundacao(predio(6, 6000, 6000)), com400);
    expect(preDimensionamentoDaColuna(JSON.parse(JSON.stringify(g)))).toEqual(g);
    expect(preDimensionamentoDaColuna({ ...g, capacidadeDaEstacaKn: { [TIPO]: -3, x: 'a' } })!.capacidadeDaEstacaKn).toEqual({});
    const m = predio(1, 4000, 4000);
    const assinatura = (guardado: PreDimensionamentoGuardado) => assinaturaDoPreDimensionamento(m, { ...OPC, guardado });
    expect(assinatura(com400)).not.toBe(assinatura(PRE_DIMENSIONAMENTO_PADRAO));
  });
});
