/** Escolha das seções — só modelos sintéticos (os projetos reais ficam fora do repositório). */
import { describe, expect, it } from 'vitest';
import { applyBatch, contornoEmPlanta, emptyModel, type BlueprintModel, type Command, type ObjectId } from '../utils/blueprintKernel';
import {
  LIMITES_DE_SECAO_PADRAO, PRE_DIMENSIONAMENTO_PADRAO, assinaturaDoPreDimensionamento, paineisDaLaje, preDimensionar, verificarLaje, verificarPilar, verificarViga,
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

  it('pavimento tipo: um comando só, na peça do tipo, pelo andar mais carregado', () => {
    const { m: m0, ids } = pavimentos(1);
    let m = applyBatch(m0, [...paredes(ids[0], 6000, 6000), ...mesa(ids[0], 6000, 6000)]).model;
    for (let i = 1; i < 10; i++) m = applyBatch(m, [{ type: 'AddLevel', name: `T${i}`, elevationMm: i * H, defaultHeightMm: H, tipoDeId: ids[0] }]).model;
    expect(m.levels.filter((l) => l.tipoDeId === ids[0])).toHaveLength(9);
    const r = preDimensionar(m, OPC);
    expect(r.pecas).toHaveLength(9);
    const p = peca(r, m, 'P1');
    expect([p.andares, p.muda]).toEqual([10, true]);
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
