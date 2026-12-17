/**
 * F1 do gerador de escadas (16/12/2026 — docs/planos/2026-12-16-gerador-de-escadas.md), kernel 0.128.0:
 *
 * 1. ALTURA ENTRE PISOS ACABADOS. A escada vence de piso acabado a piso acabado: a cota do pavimento é a LAJE, e o piso
 *    (as camadas do ambiente, `AcabamentosDoAmbiente.piso`) fica por cima. Sem camadas, a soma é 0 — nada de espessura
 *    padrão; a medida diz que o piso não tem camadas.
 * 2. PATAMAR REAL (`comPatamares`). Cada vértice interno do eixo vira patamar plano: na dobra, quadrado com a largura;
 *    no vértice alinhado, `patamarMm` (ausente = a largura). Os degraus de cada lance saem da geometria.
 *
 * ⚠️ Valores calculados à mão no comentário de cada caso.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  baseDaEscadaMm,
  canonicalPayload,
  degrausDaEscada,
  emptyModel,
  fatiasDaEscada,
  furosDaEscada,
  medirEscada,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  payloadDoHash,
  point,
  type BlueprintModel,
  type CamadaParede,
  type Command,
  type Point,
} from '../utils/blueprintKernel';
import { avaliarRegrasDaEscada, REGRAS_SEMENTE } from '../utils/blueprintRegras';

const camada = (espessuraMm: number): CamadaParede => ({ espessuraMm, itemCode: '', descricao: '', funcao: 'ACABAMENTO' });

/** Térreo em 0 e Pavimento 1 em 2920; um ambiente fechado em cada um, cobrindo a escada. */
function doisPavimentos(pisoTerreo: number[] | null, pisoSuperior: number[] | null): { model: BlueprintModel; terreo: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2920, defaultHeightMm: 2800 }).model;
  for (const [i, nivel] of m.levels.entries()) {
    const c = [point(-1000, -1000), point(7000, -1000), point(7000, 3000), point(-1000, 3000)];
    m = applyBatch(m, c.map((a, k): Command => ({ type: 'AddWall', levelId: nivel.id, a, b: c[(k + 1) % 4], thicknessMm: 150, heightMm: 2800 }))).model;
    const camadas = i === 0 ? pisoTerreo : pisoSuperior;
    const space = m.spaces.find((s) => s.levelId === nivel.id)!;
    m = applyCommand(m, { type: 'NameSpace', spaceId: space.id, name: `Hall ${i}`, ...(camadas ? { acabamentos: { piso: camadas.map(camada) } } : {}) }).model;
  }
  return { model: m, terreo: m.levels[0].id };
}

function escada(pontos: Point[], extra: Partial<Extract<Command, { type: 'AddEscada' }>> = {}, pisos: [number[] | null, number[] | null] = [null, null]): BlueprintModel {
  const { model, terreo } = doisPavimentos(...pisos);
  return applyCommand(model, { type: 'AddEscada', levelId: terreo, pontos, larguraMm: 1200, ...extra } as Command).model;
}

/** Área com sinal (shoelace): os degraus vêm em anel horário — esquerda na ida, direita na volta. */
const areaComSinal = (p: Point[]) => p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * a.y, 0) / 2;
const chaves = (p: Point[]) => p.map((q) => `${Math.round(q.x)},${Math.round(q.y)}`).sort();

describe('altura entre pisos ACABADOS', () => {
  it('soma as camadas do piso do ambiente na partida e na chegada', () => {
    // Partida: contrapiso 30 + piso 20 = 50. Chegada: 80. H = (2920 + 80) − (0 + 50) = 2950.
    // 2950 / 175 = 16,86 → 17 espelhos de 173,53 mm. O lance começa no piso acabado: base = 50.
    const m = escada([point(0, 0), point(4600, 0)], {}, [[30, 20], [80]]);
    const e = m.stairs[0];
    const med = medirEscada(m, e);
    expect(med.desnivelMm).toBe(2950);
    expect(med.degraus).toBe(17);
    expect(med.pisoNaPartidaMm).toBe(50);
    expect(med.pisoNaChegadaMm).toBe(80);
    expect(baseDaEscadaMm(m, e)).toBe(50);
    // Σ espelhos fecha no piso acabado de cima: base + último topo = 2920 + 80.
    const degraus = degrausDaEscada(m, e);
    expect(baseDaEscadaMm(m, e) + degraus[degraus.length - 1].cotaMm).toBeCloseTo(3000, 9);
  });

  it('sem camadas não inventa espessura: altura em osso, e a medida diz que não há camadas', () => {
    const m = escada([point(0, 0), point(4600, 0)]);
    const med = medirEscada(m, m.stairs[0]);
    expect(med.desnivelMm).toBe(2920);
    expect(med.pisoNaPartidaMm).toBeNull();
    expect(med.pisoNaChegadaMm).toBeNull();
    expect(baseDaEscadaMm(m, m.stairs[0])).toBe(0);
  });

  it('trocar a camada do piso de cima muda a altura (e a contagem), sem tocar na escada', () => {
    // 2920 + 150 = 3070 → 3070 / 175 = 17,54 → 18 espelhos.
    const fina = escada([point(0, 0), point(4600, 0)], {}, [null, [20]]);
    const grossa = escada([point(0, 0), point(4600, 0)], {}, [null, [150]]);
    expect(medirEscada(fina, fina.stairs[0]).degraus).toBe(17);
    expect(medirEscada(grossa, grossa.stairs[0]).degraus).toBe(18);
  });
});

describe('o furo na laje com piso acabado', () => {
  it('piso da partida mais grosso que o da chegada: a laje de cima (no pavimento de cima, base 0) continua furada', () => {
    // Partida 80, chegada 50: H = 2920 + 50 − 80 = 2890, e o topo fica em 80 + 2890 = 2970 ≥ 2920, a laje de cima.
    // Contar a chegada como "laje de partida + H" (2890) deixaria a laje de 2920 de fora.
    const { model, terreo } = doisPavimentos([80], [50]);
    const superior = model.levels[1].id;
    const comLaje = applyCommand(model, { type: 'AddStructural', levelId: superior, kind: 'LAJE', pontos: [point(-1000, -1000), point(6000, -1000), point(6000, 2000), point(-1000, 2000)], alturaMm: 120, baseMm: 0 }).model;
    const m = applyCommand(comLaje, { type: 'AddEscada', levelId: terreo, pontos: [point(0, 0), point(4600, 0)], larguraMm: 1200 }).model;
    expect(medirEscada(m, m.stairs[0]).desnivelMm).toBe(2890);
    expect(furosDaEscada(m)).toHaveLength(1);
  });
});

describe('patamar real (comPatamares)', () => {
  // L: 2840 em x, dobra, 2560 em y. Largura 1200: o patamar vai de 2240 a 3440 no eixo (600 de cada lado da dobra).
  // Lances 2240 e 1960; H 2920 → 17 espelhos (E = 171,76); P = (2240 + 1960) / (17 − 2) = 280;
  // k₁ = 2240/280 + 1 = 9, k₂ = 1960/280 + 1 = 8.
  const L = [point(0, 0), point(2840, 0), point(2840, 2560)];

  it('L: dois lances de piso igual e o patamar quadrado na dobra', () => {
    const m = escada(L, { comPatamares: true });
    const e = m.stairs[0];
    const med = medirEscada(m, e);
    const E = 2920 / 17;
    expect(med.degraus).toBe(17);
    expect(med.lances.map((l) => [l.inicioMm, l.fimMm, l.degraus])).toEqual([[0, 2240, 9], [3440, 5400, 8]]);
    expect(med.lances[0].pisoMm).toBeCloseTo(280, 9);
    expect(med.lances[1].pisoMm).toBeCloseTo(280, 9);
    expect(med.lances[0].alturaMm).toBeCloseTo(9 * E, 9);
    expect(med.patamares.map((p) => [p.inicioMm, p.fimMm])).toEqual([[2240, 3440]]);
    expect(med.patamares[0].cotaMm).toBeCloseTo(9 * E, 9);

    const degraus = degrausDaEscada(m, e);
    expect(degraus.map((d) => Math.round(d.uMm))).toEqual([0, 280, 560, 840, 1120, 1400, 1680, 1960, 2240, 3440, 3720, 4000, 4280, 4560, 4840, 5120, 5400]);
    expect(degraus[16].cotaMm).toBeCloseTo(2920, 9);
  });

  it('L: o patamar é uma fatia plana, convexa, no anel dos degraus; nenhum degrau dentro dele', () => {
    const m = escada(L, { comPatamares: true });
    const fatias = fatiasDaEscada(m, m.stairs[0]);
    // 8 degraus no 1º lance + o patamar + 7 no 2º.
    expect(fatias).toHaveLength(16);
    const patamar = fatias[8];
    expect(chaves(patamar.cantos)).toEqual(chaves([point(2240, -600), point(3440, -600), point(3440, 600), point(2240, 600)]));
    expect(new Set(patamar.cotasMm.map((c) => c.toFixed(6))).size).toBe(1);
    expect(patamar.cotasMm[0]).toBeCloseTo((9 * 2920) / 17, 9);
    expect(areaComSinal(patamar.cantos)).toBeLessThan(0);
    expect(areaComSinal(fatias[0].cantos)).toBeLessThan(0);
  });

  it('U: o trecho do meio (largura + 10 cm entre os lances) é todo patamar', () => {
    // Dobras em u = 2840 e 4140; patamares 2240–3440 e 3540–4740: a faixa de 100 mm entre eles é o vão entre os
    // lances, não um lance — um patamar só, 2240–4740. O 2º lance: 6700 − 4740 = 1960.
    const m = escada([point(0, 0), point(2840, 0), point(2840, 1300), point(280, 1300)], { comPatamares: true });
    const med = medirEscada(m, m.stairs[0]);
    expect(med.lances.map((l) => [l.inicioMm, l.fimMm, l.degraus])).toEqual([[0, 2240, 9], [4740, 6700, 8]]);
    expect(med.patamares.map((p) => [p.inicioMm, p.fimMm])).toEqual([[2240, 4740]]);
    const patamar = fatiasDaEscada(m, m.stairs[0])[8];
    expect(chaves(patamar.cantos)).toEqual(chaves([point(2240, -600), point(3440, -600), point(3440, 1900), point(2240, 1900)]));
  });

  it('vértice alinhado: patamar do comprimento pedido (ausente = a largura)', () => {
    const reta = [point(0, 0), point(2840, 0), point(5400, 0)];
    const padrao = escada(reta, { comPatamares: true });
    expect(medirEscada(padrao, padrao.stairs[0]).patamares.map((p) => [p.inicioMm, p.fimMm])).toEqual([[2240, 3440]]);

    // 1500: patamar 2090–3590; lances 2090 e 1810; P = 3900/15 = 260; k = 9,04 e 7,96 → 9 + 7 = 16, o maior resto
    // (0,96) leva o 17º: 9 e 8.
    const longo = escada(reta, { comPatamares: true, patamarMm: 1500 });
    const med = medirEscada(longo, longo.stairs[0]);
    expect(med.patamares.map((p) => [p.inicioMm, p.fimMm])).toEqual([[2090, 3590]]);
    expect(med.lances.map((l) => l.degraus)).toEqual([9, 8]);
    expect(med.lances[0].pisoMm).toBeCloseTo(2090 / 8, 9);
    expect(med.lances[1].pisoMm).toBeCloseTo(1810 / 7, 9);
  });

  it('sem comPatamares, a escada de antes fica idêntica: um lance só pelo eixo inteiro', () => {
    const m = escada(L);
    const med = medirEscada(m, m.stairs[0]);
    expect(med.lances).toHaveLength(1);
    expect(med.lances[0]).toMatchObject({ inicioMm: 0, fimMm: 5400, degraus: 17 });
    expect(med.patamares).toEqual([]);
    expect(med.pisoMm).toBeCloseTo(5400 / 16, 9);
    expect(degrausDaEscada(m, m.stairs[0]).map((d) => d.uMm)).toEqual(Array.from({ length: 17 }, (_, i) => i * (5400 / 16)));
  });
});

describe('comandos, invariantes e canônico', () => {
  it('AddEscada e SetEscadaProps gravam e limpam os campos; patamar tem de ser mm positivo', () => {
    const m = escada([point(0, 0), point(4600, 0)], { comPatamares: true, patamarMm: 1500 });
    const e = m.stairs[0];
    expect(e.comPatamares).toBe(true);
    expect(e.patamarMm).toBe(1500);
    const sem = applyCommand(m, { type: 'SetEscadaProps', escadaId: e.id, comPatamares: false, patamarMm: null }).model.stairs[0];
    expect('comPatamares' in sem).toBe(false);
    expect('patamarMm' in sem).toBe(false);
    expect(() => applyCommand(m, { type: 'SetEscadaProps', escadaId: e.id, patamarMm: 0 })).toThrow();
    expect(escada([point(0, 0), point(4600, 0)], { comPatamares: false }).stairs[0].comPatamares).toBeUndefined();
  });

  it('o canônico leva os campos quando há e não muda nada quando não há', () => {
    const com = escada([point(0, 0), point(4600, 0)], { comPatamares: true, patamarMm: 1500 });
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(com))).stairs[0];
    expect(volta.comPatamares).toBe(true);
    expect(volta.patamarMm).toBe(1500);
    const sem = payloadDoHash(escada([point(0, 0), point(4600, 0)]));
    expect(sem).not.toContain('comPatamares');
    expect(sem).not.toContain('patamarMm');
  });
});

describe('RAMPA com patamar (comPatamares, 16/12/2026 — NBR 9050 6.6.2: desnível por segmento)', () => {
  // Rampa reta com um vértice alinhado em 20.000 e patamar de 1200: patamar de 19.400 a 20.600 do eixo. Lances de
  // 19.400 e 20.600 (Σ 40.000) vencendo 2920: inclinação 2920 / 40.000 = 7,3 % nos dois; alturas 1416,2 e 1503,8.
  const rampa = (comPatamares: boolean, pontos = [point(0, 0), point(20000, 0), point(41200, 0)], extra = {}) =>
    escada(pontos, { tipo: 'RAMPA', patamarMm: 1200, ...(comPatamares ? { comPatamares: true } : {}), ...extra });

  it('o desnível se reparte só nos lances inclinados; o patamar fica plano na cota do lance de baixo', () => {
    const m = rampa(true);
    const med = medirEscada(m, m.stairs[0]);
    expect(med.degraus).toBe(0);
    expect(med.inclinacaoPct).toBeCloseTo(7.3, 6);
    expect(med.lances.map((l) => [l.inicioMm, l.fimMm])).toEqual([[0, 19400], [20600, 41200]]);
    expect(med.lances[0].alturaMm).toBeCloseTo(1416.2, 6);
    expect(med.lances[1].alturaMm).toBeCloseTo(1503.8, 6);
    expect(med.patamares).toHaveLength(1);
    expect(med.patamares[0]).toMatchObject({ inicioMm: 19400, fimMm: 20600 });
    expect(med.patamares[0].cotaMm).toBeCloseTo(1416.2, 6);
    // O que se percorre: a inclinada dos lances (mesma inclinação: a hipotenusa da soma) + o patamar.
    expect(med.comprimentoInclinadoMm).toBeCloseTo(Math.hypot(40000, 2920) + 1200, 6);
  });

  it('as fatias: lance inclinado, patamar plano, lance inclinado — a cota fecha no topo', () => {
    const m = rampa(true);
    const f = fatiasDaEscada(m, m.stairs[0]);
    expect(f).toHaveLength(3);
    const [a, p, b] = f;
    expect(Math.min(...a.cotasMm)).toBeCloseTo(0, 6);
    expect(Math.max(...a.cotasMm)).toBeCloseTo(1416.2, 6);
    expect(p.cotasMm.every((c) => Math.abs(c - 1416.2) < 1e-6)).toBe(true);
    expect(Math.min(...b.cotasMm)).toBeCloseTo(1416.2, 6);
    expect(Math.max(...b.cotasMm)).toBeCloseTo(2920, 6);
    // O patamar ocupa 1200 × 1200 em planta.
    expect(Math.abs(areaComSinal(p.cantos))).toBeCloseTo(1200 * 1200, 0);
  });

  it('a regra do segmento da NBR 9050 lê o maior lance: sem patamar viola, com 4 lances de 0,73 m atende', () => {
    // 4 lances de 10.000 com patamares de 1200 nos vértices 10.600, 21.800 e 33.000: 7,3 %, 730 mm por lance (≤ 0,80).
    const pts = [point(0, 0), point(10600, 0), point(21800, 0), point(33000, 0), point(43600, 0)];
    const segmento = (comPatamares: boolean) => {
      const m = rampa(comPatamares, pts, { protecao: 'NE' });
      return avaliarRegrasDaEscada(m, m.stairs[0], REGRAS_SEMENTE).find((r) => r.regraId === 'nbr9050-rampa-segmento')?.estado;
    };
    expect(segmento(false)).toBe('VIOLADA');
    expect(segmento(true)).toBe('CONFORME');
  });

  it('sem comPatamares, a rampa de antes fica idêntica: um prisma por trecho, inclinação contínua', () => {
    const m = rampa(false);
    const med = medirEscada(m, m.stairs[0]);
    expect(med.lances).toEqual([]);
    expect(med.patamares).toEqual([]);
    expect(med.inclinacaoPct).toBeCloseTo(2920 / 41200 * 100, 6);
    expect(fatiasDaEscada(m, m.stairs[0])).toHaveLength(2);
  });
});
