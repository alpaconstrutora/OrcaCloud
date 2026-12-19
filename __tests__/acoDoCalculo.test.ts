/** O aço do pré-dimensionamento (F5): área pela carga, barras pela bitola, e quem vale em cada peça. Só modelos sintéticos. */
import { describe, expect, it } from 'vitest';
import { acoDaViga, acoDoPilar } from '../utils/acoDoCalculo';
import { HIPOTESES_ARMADURA_PADRAO, armaduraDaPeca, armaduraDoModelo, hipotesesDeArmaduraDaColuna, type HipotesesDeArmadura } from '../utils/blueprintArmadura';
import { segmentosDaArmadura } from '../utils/blueprintArmaduraGeometria';
import { medir } from '../utils/blueprintBudget';
import { POLITICA_PADRAO, applyBatch, computeQuantities, emptyModel, type BlueprintModel, type Command, type ObjectId, type Structural } from '../utils/blueprintKernel';
import { PRE_DIMENSIONAMENTO_PADRAO, acoDoPreDimensionamento, preDimensionar, type PreDimensionamentoGuardado } from '../utils/preDimensionamento';

const H = 3000;
const OPC = { fckMpa: 25, caa: 'II' as const };

/** Viga de vãos iguais a L (m) com p kN/m, momento `apoio` (positivo = traciona em cima) nos apoios internos. */
const viga = (L: number, p: number, vaos: number, apoio: number) => {
  const n = 40;
  const diagrama = Array.from({ length: vaos * n + 1 }, (_, i) => {
    const k = Math.min(vaos - 1, Math.floor(i / n));
    const t = (i - k * n) / n;
    const m = (p * L * L * t * (1 - t)) / 2 - apoio * ((k > 0 ? 1 - t : 0) + (k < vaos - 1 ? t : 0));
    return { x: (i * L) / n, g: m, q: 0 };
  });
  return {
    carga: { id: 'v' as ObjectId, g: p * L * vaos, q: 0, mMaxKnM: 0, mMinKnM: 0, vMaxKn: 0, diagrama, apoios: [] },
    vaos: Array.from({ length: vaos }, (_, k) => ({ de: k * L, ate: (k + 1) * L, balanco: null })),
    pontas: [] as { x: number; mKnM: number; vaoM: number }[],
  };
};
const maior = (v: ReturnType<typeof acoDaViga>, campo: 'inferior' | 'superior' | 'estribo') => Math.max(...v!.perfil.map((p) => p[campo]));
const SECAO = { larguraMm: 200, alturaMm: 500, dCm: 46.2, fckMpa: 25, phi: 1 };

describe('área de aço', () => {
  it('viga biapoiada 20 × 50, C25, 6 m, 20 kN/m: 7,04 cm² no meio (conta à mão) e nada em cima', () => {
    // Md = 1,4 × 90 = 126 kN·m; x = (46,2 − √(46,2² − 1,6·12600/24,29))/0,8 = 12,6 cm; As = 12600/(43,48 × 41,16).
    const v = acoDaViga({ ...SECAO, esforcos: [viga(6, 20, 1, 0)] });
    expect(maior(v, 'inferior')).toBeCloseTo(7.04, 1);
    expect(maior(v, 'superior')).toBe(0);
    expect(v!.perfil[0].inferior).toBeLessThan(0.6);
  });

  it('estribo: acima do mínimo só junto aos apoios', () => {
    const v = acoDaViga({ ...SECAO, esforcos: [viga(6, 40, 1, 0)] })!;
    const minimo = (0.2 * 0.2565 * 20) / 50;
    expect(v.perfil[0].estribo).toBeGreaterThan(1.5 * minimo);
    expect(v.perfil[Math.floor(v.perfil.length / 2)].estribo).toBeCloseTo(minimo, 3);
  });

  it('viga contínua: o positivo não fica abaixo do engastado no apoio interno (14.6.6.1 a)', () => {
    // Apoio com momento demais (pL²/6) deixa o vão com menos que 9/16 do isostático; vale pL²/14,2.
    const p = 30;
    const L = 5;
    const folgado = acoDaViga({ ...SECAO, esforcos: [viga(L, p, 2, (p * L * L) / 6)] });
    const exato = acoDaViga({ ...SECAO, esforcos: [viga(L, (p * 9) / 16, 1, 0)] });
    expect(maior(folgado, 'inferior')).toBeCloseTo(maior(exato, 'inferior'), 1);
    expect(maior(folgado, 'superior')).toBeGreaterThan(maior(folgado, 'inferior'));
  });

  it('a ponta que engasta no pilar leva aço em cima, até 1/4 do vão', () => {
    const e = viga(6, 20, 1, 0);
    const v = acoDaViga({ ...SECAO, esforcos: [{ ...e, pontas: [{ x: 0, mKnM: 30, vaoM: 6 }] }] })!;
    expect(v.perfil[0].superior).toBeGreaterThan(2);
    expect(v.perfil.filter((p) => p.superior > 0).every((p) => p.x < 1.5)).toBe(true);
  });

  it('pilar: o mínimo de 0,4 % com pouca carga; null quando nem 4 % resolve', () => {
    const base = { areaCm2: 800, dLinhaCm: 4.3, fckMpa: 25 };
    const caso = { ladoCm: 20, outroLadoCm: 40, camadas: 2 };
    expect(acoDoPilar({ ...base, casos: [{ ...caso, ndKn: 100, mdKnCm: 200 }] })!.asCm2).toBeCloseTo(3.2, 6);
    expect(acoDoPilar({ ...base, casos: [{ ...caso, ndKn: 900, mdKnCm: 5000 }] })!.asCm2).toBeGreaterThan(8);
    expect(acoDoPilar({ ...base, casos: [{ ...caso, ndKn: 4000, mdKnCm: 9000 }] })).toBeNull();
  });
});

describe('barras', () => {
  const peca = (over: Partial<Structural>): Structural => ({
    id: 's', uid: 'u', levelId: 'n', kind: 'PILAR', pontos: [{ x: 0, y: 0 }], larguraMm: 200, profundidadeMm: 400, alturaMm: 3400, baseMm: 0, circular: false, rotacaoDeg: 0, rotulo: 'P1', ...over,
  });
  const hip: HipotesesDeArmadura = { ...HIPOTESES_ARMADURA_PADRAO, bitolaPilarMm: 10, perdaPct: 0 };
  const quant = { volumeConcretoM3: 0.272, comprimentoM: 3.4, areaPlantaM2: 0 };

  it('pilar 20 × 40 de térreo com carga baixa: 6 Ø 10, estribo c/12 e um gancho por nível; a barra desce na fundação', () => {
    const a = armaduraDaPeca(peca({}), quant, hip, { aco: { kind: 'PILAR', asCm2: 3.2, naFundacaoM: 0.5 } });
    expect(a.origem).toBe('CALCULO');
    expect(a.descricao).toBe('6 Ø 10,0 + estribos Ø 5,0 c/12 + 1 gancho');
    expect(a.camadas[0].comprimentoUnitM).toBeCloseTo(3.4 + 0.4 + 0.5, 6);
    expect(a.camadas[2]).toMatchObject({ papel: 'gancho', n: a.camadas[1].n });
    // Sem o piso da taxa, que aqui daria 27,2 kg.
    expect(a.kg).toBeCloseTo(a.kgEsquema, 6);
    expect(a.kg).toBeLessThan(a.kgPiso);
  });

  it('pilar carregado: menos barras e mais grossas em vez de dezenas de barras finas, sem faltar aço', () => {
    const a = armaduraDaPeca(peca({ larguraMm: 190, profundidadeMm: 800 }), quant, hip, { aco: { kind: 'PILAR', asCm2: 30 } });
    const { n, bitolaMm } = a.camadas[0];
    expect(n % 2).toBe(0);
    expect(n).toBeLessThanOrEqual(16);
    const area = (n * Math.PI * (bitolaMm / 10) ** 2) / 4;
    expect(area).toBeGreaterThanOrEqual(30);
    expect(area).toBeLessThan(33);
  });

  it('viga: duas barras corridas e o reforço só no trecho que precisa, ancorado; o 3D desenha no trecho', () => {
    const s = peca({ kind: 'VIGA', pontos: [{ x: 0, y: 0 }, { x: 6000, y: 0 }], larguraMm: 200, alturaMm: 500, baseMm: 2500 });
    const aco = acoDaViga({ ...SECAO, esforcos: [viga(6, 40, 1, 0)] })!;
    const a = armaduraDaPeca(s, { volumeConcretoM3: 0.6, comprimentoM: 6, areaPlantaM2: 0 }, hip, { aco });
    const reforco = a.camadas.find((c) => c.papel === 'reforco')!;
    expect(a.camadas[0]).toMatchObject({ papel: 'longitudinal', n: 2 });
    const barra = (Math.PI * (reforco.bitolaMm / 10) ** 2) / 4;
    expect((2 + reforco.n) * barra).toBeGreaterThanOrEqual(maior(aco, 'inferior'));
    expect(reforco.comprimentoUnitM).toBeLessThan(6);
    const [de, ate] = reforco.trechosM![0];
    expect(de + ate).toBeCloseTo(6, 1);
    const apertado = a.camadas.find((c) => c.papel === 'estribo' && c.trechosM)!;
    expect(apertado.espacamentoCm!).toBeLessThan(a.camadas.find((c) => c.papel === 'estribo')!.espacamentoCm!);

    const segs = segmentosDaArmadura(s, a, hip, 0);
    const curtas = segs.filter((g) => g.papel === 'longitudinal' && Math.abs(g.b.x - g.a.x) < 5999);
    expect(curtas).toHaveLength(reforco.n);
    for (const g of curtas) expect([g.a.x, g.b.x]).toEqual([expect.closeTo(de * 1000, 3), expect.closeTo(ate * 1000, 3)]);
    // Dentro da seção, e nenhum estribo fora da viga.
    for (const g of segs) for (const p of [g.a, g.b]) {
      expect(p.z).toBeGreaterThan(2500);
      expect(p.z).toBeLessThan(3000);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(6000);
    }
  });

  it('viga com mais de 60 cm leva armadura de pele', () => {
    const s = peca({ kind: 'VIGA', pontos: [{ x: 0, y: 0 }, { x: 6000, y: 0 }], larguraMm: 200, alturaMm: 700, baseMm: 2300 });
    const aco = acoDaViga({ ...SECAO, alturaMm: 700, dCm: 66.2, esforcos: [viga(6, 20, 1, 0)] })!;
    const pele = armaduraDaPeca(s, { volumeConcretoM3: 0.84, comprimentoM: 6, areaPlantaM2: 0 }, hip, { aco }).camadas.find((c) => c.papel === 'pele')!;
    // 0,10 % de 20 × 70 em cada face = 1,4 cm²; Ø 6,3 tem 0,31 cm².
    expect(pele.n).toBe(10);
  });

  it('laje: malha, reforço no painel maior e barras sobre os apoios', () => {
    const s = peca({ kind: 'LAJE', pontos: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }], alturaMm: 100, larguraMm: 0, profundidadeMm: 0 });
    const a = armaduraDaPeca(s, { volumeConcretoM3: 1.6, comprimentoM: 0, areaPlantaM2: 16 }, hip, {
      aco: { kind: 'LAJE', paineis: [{ lx: 4, ly: 4, asX: 4, asY: 1 }], negativos: [{ apoioM: 4, alcanceM: 1, asCm2PorM: 1.5 }] },
    });
    expect(a.camadas.map((c) => c.papel)).toEqual(['malha', 'reforco', 'negativo']);
    // Ø 8 c/20 dá 2,51 cm²/m; faltam 1,49 em 4 m de largura: 5,9 cm² = 12 barras.
    expect(a.camadas[0].espacamentoCm).toBe(20);
    expect(a.camadas[1].n).toBe(12);
    // Sobre o apoio: Ø 8 c/20 em 4 m.
    expect(a.camadas[2].n).toBe(20);
  });
});

describe('no estudo', () => {
  const peca = (kind: 'PILAR' | 'VIGA', levelId: ObjectId, pontos: { x: number; y: number }[], rotulo: string): Command =>
    kind === 'PILAR'
      ? { type: 'AddStructural', levelId, kind, pontos, larguraMm: 190, profundidadeMm: 190, alturaMm: H, baseMm: 0, rotulo }
      : { type: 'AddStructural', levelId, kind, pontos, larguraMm: 150, alturaMm: 300, baseMm: H - 300, rotulo };
  /** Mesa de L × B com parede em volta, um tipo com `n - 1` cópias, e um bloco com estaca sob o P1. */
  function predio(n: number, L: number, B: number): BlueprintModel {
    const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: H }]).model;
    const lv = m0.levels[0].id;
    const canto = [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: B }, { x: 0, y: B }];
    return applyBatch(m0, [
      ...canto.map((a, i): Command => ({ type: 'AddWall', levelId: lv, a, b: canto[(i + 1) % 4], thicknessMm: 190, heightMm: H })),
      ...canto.map((a, i) => peca('PILAR', lv, [a], `P${i + 1}`)),
      peca('VIGA', lv, [{ x: 95, y: 0 }, { x: L - 95, y: 0 }], 'V1'), peca('VIGA', lv, [{ x: L, y: 95 }, { x: L, y: B - 95 }], 'V2'),
      peca('VIGA', lv, [{ x: L - 95, y: B }, { x: 95, y: B }], 'V3'), peca('VIGA', lv, [{ x: 0, y: B - 95 }, { x: 0, y: 95 }], 'V4'),
      { type: 'AddStructural', levelId: lv, kind: 'LAJE', pontos: canto, alturaMm: 100, baseMm: H, rotulo: 'L1' },
      { type: 'AddStructural', levelId: lv, kind: 'BLOCO_COROAMENTO', pontos: [canto[0]], larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -600, rotulo: 'B1' },
      ...Array.from({ length: n - 1 }, (_, i): Command => ({ type: 'AddLevel', name: `T${i + 1}`, elevationMm: (i + 1) * H, defaultHeightMm: H, tipoDeId: lv })),
    ]).model;
  }
  const aplicar = (m0: BlueprintModel, guardado: PreDimensionamentoGuardado = PRE_DIMENSIONAMENTO_PADRAO) => {
    const r = preDimensionar(m0, { ...OPC, guardado });
    const m = applyBatch(m0, r.comandos).model;
    return { r, m, hip: { ...HIPOTESES_ARMADURA_PADRAO, preDimensionamento: { ...guardado, aplicadas: r.aplicadas, usarAco: true } } satisfies HipotesesDeArmadura };
  };
  const armar = (m: BlueprintModel, hip: HipotesesDeArmadura) => armaduraDoModelo(m, computeQuantities(m, POLITICA_PADRAO), hip);
  const origens = (a: ReturnType<typeof armar>, kind: string) => [...new Set(a.pecas.filter((p) => p.kind === kind).map((p) => p.origem))];

  it('aplicado: pilares, vigas e lajes de todos os andares vêm do cálculo, também os que não mudaram; bloco não', () => {
    const { m, hip, r } = aplicar(predio(8, 5000, 4000));
    expect(r.pecas.some((p) => p.muda)).toBe(true);
    expect(r.pecas.some((p) => !p.muda && p.kind !== 'BLOCO_COROAMENTO')).toBe(true);
    const a = armar(m, hip);
    for (const k of ['PILAR', 'VIGA', 'LAJE']) expect([k, origens(a, k)]).toEqual([k, ['CALCULO']]);
    expect(origens(a, 'BLOCO_COROAMENTO')).not.toContain('CALCULO');
    // O pilar de baixo leva mais aço que o de cima, e a barra dele desce na fundação.
    const p1 = m.levels.map((l) => a.pecas.find((p) => p.rotulo === 'P1' && m.structures.find((s) => s.id === p.structuralId)!.levelId === l.id)!);
    expect(p1[0].kg).toBeGreaterThan(p1[7].kg);
    // O trecho tem as mesmas barras; só as do térreo descem os 60 cm do bloco.
    expect(p1[0].camadas[0]).toMatchObject({ n: p1[1].camadas[0].n, bitolaMm: p1[1].camadas[0].bitolaMm });
    expect(p1[0].camadas[0].comprimentoUnitM).toBeCloseTo(p1[1].camadas[0].comprimentoUnitM + 0.6, 6);
  });

  it('nenhum orçamento muda sozinho: nunca aplicado, aplicado antes da F5 ou desligado dão o aço de antes', () => {
    const { m, hip } = aplicar(predio(4, 5000, 4000));
    const antes = armar(m, HIPOTESES_ARMADURA_PADRAO);
    const { usarAco: _, ...antigo } = hip.preDimensionamento;
    void _;
    for (const preDimensionamento of [PRE_DIMENSIONAMENTO_PADRAO, antigo, { ...antigo, usarAco: false }]) expect(armar(m, { ...hip, preDimensionamento })).toEqual(antes);
    expect(armar(m, hip).totais.totalKg).not.toBeCloseTo(antes.totais.totalKg, 0);
  });

  it('peça editada depois volta ao que era; a manual manda sobre o cálculo', () => {
    const { m, hip } = aplicar(predio(4, 5000, 4000));
    const v1 = m.structures.find((s) => s.rotulo === 'V1' && s.levelId === m.levels[0].id)!;
    const editado = applyBatch(m, [{ type: 'SetStructuralSections', pecas: [{ structuralId: v1.id, alturaMm: v1.alturaMm + 100, baseMm: v1.baseMm - 100 }] }]).model;
    const a = armar(editado, hip);
    expect([...new Set(a.pecas.filter((p) => p.rotulo === 'V1').map((p) => p.origem))]).not.toContain('CALCULO');
    expect([...new Set(a.pecas.filter((p) => p.rotulo === 'V2').map((p) => p.origem))]).toEqual(['CALCULO']);
    const manual = { nLongitudinal: 3, bitolaLongitudinalMm: 12.5, bitolaTransversalMm: 5, espacamentoTransversalCm: 15 };
    expect(armar(m, { ...hip, porPeca: { [v1.uid]: manual } }).pecas.find((p) => p.uid === v1.uid)!.origem).toBe('MANUAL');
  });

  it('peça reprovada segue com o aço estimado e diz por quê', () => {
    const { m, hip } = aplicar(predio(2, 14000, 4000));
    const v1 = armar(m, hip).pecas.find((p) => p.rotulo === 'V1')!;
    expect(v1.origem).not.toBe('CALCULO');
    expect(v1.avisos.join(' ')).toMatch(/não passa no pré-dimensionamento, aço estimado: .*falta pilar no vão/);
  });

  it('trecho de pilar com a hipótese de andares mudada depois: cada andar é calculado com a seção dele', () => {
    const { m, hip } = aplicar(predio(12, 6000, 6000));
    const g = { ...hip.preDimensionamento, limites: { ...hip.preDimensionamento.limites, andaresPorTrecho: 100 } };
    const pilares = m.structures.filter((s) => s.rotulo === 'P1');
    expect(new Set(pilares.map((s) => s.larguraMm * s.profundidadeMm)).size).toBeGreaterThan(1);
    const aco = acoDoPreDimensionamento(m, { ...OPC, guardado: g });
    expect(pilares.every((s) => 'aco' in (aco.get(s.id) ?? {}))).toBe(true);
  });

  it('o que foi ligado sobrevive à gravação no estudo, e o orçamento diz de onde o kg veio', () => {
    const { m, hip } = aplicar(predio(2, 5000, 4000));
    const lida = hipotesesDeArmaduraDaColuna(JSON.parse(JSON.stringify(hip)));
    expect(armar(m, lida)).toEqual(armar(m, hip));
    const quant = computeQuantities(m, POLITICA_PADRAO);
    const linhas = medir(quant, 'PESO_ACO_PILAR', [], { armadura: armaduraDoModelo(m, quant, lida) });
    expect(linhas.length).toBeGreaterThan(0);
    expect(linhas.every((l) => l.formula.startsWith('pré-dimensionamento NBR 6118 ('))).toBe(true);
  });
});
