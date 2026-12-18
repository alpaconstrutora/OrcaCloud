/**
 * A ESCADA DESENHADA À MÃO (18/12/2026, kernel 0.135.0) — pedido do usuário sobre a escada em U desenhada no Garden:
 * "quando o U faz ângulo de 90 graus não pode ter degrau e sim um patamar", "os degraus não seguem a fórmula de Blondel"
 * e "a distância entre os dois eixos paralelos do U pode ser 0".
 *
 * 1. VOLTA DO U = PATAMAR INTEIRO: duas dobras seguidas para o mesmo lado juntam num patamar só, por mais longo que seja
 *    o trecho do meio (antes, com os lances a 2,40 m, o meio ganhava degraus). Só na escada; a rampa segue como era.
 * 2. BLONDEL (`alvoBlondelMm`): piso = alvo − 2 × espelho; os degraus encostam nos patamares e a sobra do eixo fica livre
 *    na partida e na chegada (plana, na cota de cima). Eixo curto demais = a conta de sempre.
 * 3. EIXO DA FERRAMENTA: reta, L ou U, aberto (`problemaDoEixoDaEscada`).
 * 4. VÃO ENTRE LANÇOS como regra (IT 08 CBMMG 5.7.2.1 c, 10 cm na escada coletiva); o gerador tenta 10 cm e, se nada
 *    couber, o U sem vão — quem aceita são as regras do lugar.
 *
 * ⚠️ Valores calculados à mão no comentário de cada caso.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  applyBatch,
  applyCommand,
  canonicalPayload,
  degrausDaEscada,
  emptyModel,
  fatiasDaEscada,
  medirEscada,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  payloadDoHash,
  point,
  eixoPeloContornoDeFora,
  problemaDoEixoDaEscada,
  vaosEntreLancesParalelos,
  type BlueprintModel,
  type Command,
  type Point,
} from '../utils/blueprintKernel';
import { alvoDeBlondelDaEscada, gerarEscadas, type AreaDaEscada } from '../utils/blueprintGeradorDeEscada';
import { avaliarRegrasDaEscada, REGRAS_SEMENTE, regrasDoLugar } from '../utils/blueprintRegras';

// O gerador confere as regras de cada desenho (0,2–0,3 s por chamada aqui; 5–8× na CI) — o mesmo prazo do arquivo dele.
vi.setConfig({ testTimeout: 30_000 });

const REGRAS_MG = regrasDoLugar({ cidade: null, uf: 'MG' });

/** Térreo em 0 e Pavimento 1 em 3000: H = 3000 (sem camadas de piso). 17 espelhos de 176,47 mm com o alvo de 175. */
function doisPavimentos(): { model: BlueprintModel; terreo: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2880 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 3000, defaultHeightMm: 2800 }).model;
  return { model: m, terreo: m.levels[0].id };
}

function escada(pontos: Point[], extra: Partial<Extract<Command, { type: 'AddEscada' }>> = {}): BlueprintModel {
  const { model, terreo } = doisPavimentos();
  return applyCommand(model, { type: 'AddEscada', levelId: terreo, pontos, larguraMm: 1200, alvoEspelhoMm: 175, ...extra } as Command).model;
}

/** Uma sala da unidade 101 cobrindo a caixa: a escada que parte dela é privativa (IT 08 5.7.5). */
function naUnidade(): { model: BlueprintModel; terreo: string } {
  const { model, terreo } = doisPavimentos();
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: terreo, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  let m = applyBatch(model, [w(-500, -500, 5000, -500), w(5000, -500, 5000, 3500), w(5000, 3500, -500, 3500), w(-500, 3500, -500, -500)]).model;
  m = applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Estar 101' }).model;
  m = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [m.labels.find((l) => l.name === 'Estar 101')!.id] }).model;
  return { model: m, terreo };
}

// O U do Garden, levado à origem: 3688 para cima, 2400 de volta, 3688 para baixo. Largura 1200. Eixo total 9776.
// As dobras (em 3688 e 6088) giram para o mesmo lado: o patamar vai de 3688 − 600 = 3088 a 6088 + 600 = 6688.
const U = [point(0, 0), point(0, 3688), point(2400, 3688), point(2400, 0)];
const E = 3000 / 17;

describe('a volta do U é patamar inteiro', () => {
  it('o trecho do meio, por mais longo, é um patamar só (antes: dois patamares e degraus entre eles)', () => {
    const m = escada(U, { comPatamares: true });
    const med = medirEscada(m, m.stairs[0]);
    expect(med.patamares.map((p) => [p.inicioMm, p.fimMm])).toEqual([[3088, 6688]]);
    // Lances de 3088 dos dois lados: P = 6176 / 15 = 411,7; 3088 / 411,7 + 1 = 8,5 → 9 + 8 (o empate vai ao de baixo).
    expect(med.lances.map((l) => [l.inicioMm, l.fimMm, l.degraus])).toEqual([[0, 3088, 9], [6688, 9776, 8]]);
    expect(med.patamares[0].cotaMm).toBeCloseTo(9 * E, 9);
  });

  it('o Z (dobras para lados opostos) mantém o lance do meio', () => {
    // 3000 para a direita, sobe 3000, 3000 para a direita: o meio é lance (de 3600 − 600 a ... ), dois patamares.
    const m = escada([point(0, 0), point(3000, 0), point(3000, 3000), point(6000, 3000)], { comPatamares: true });
    expect(medirEscada(m, m.stairs[0]).patamares).toHaveLength(2);
  });

  it('a rampa em ziguezague segue como era (dois patamares, rampa entre eles)', () => {
    const m = escada([point(0, 0), point(0, 6000), point(3000, 6000), point(3000, 0)], { comPatamares: true, tipo: 'RAMPA' });
    expect(medirEscada(m, m.stairs[0]).patamares).toHaveLength(2);
  });
});

describe('piso por Blondel (alvoBlondelMm)', () => {
  // Alvo 635: P = 635 − 2 × 176,47 = 282,06. Cada lance de 3088 comporta ⌊3088 / 282,06⌋ + 1 = 11 espelhos ≥ 9 e 8.
  const P = 635 - 2 * E;

  it('U: os degraus encostam no patamar; a sobra fica livre na partida e na chegada', () => {
    const m = escada(U, { comPatamares: true, alvoBlondelMm: 635 });
    const e = m.stairs[0];
    const med = medirEscada(m, e);
    expect(med.degraus).toBe(17);
    expect(med.pisoMm).toBeCloseTo(P, 9);
    expect(med.blondelMm).toBeCloseTo(635, 9);
    // 1º lance termina no patamar (3088) e começa 8 pisadas antes; o 2º começa nele (6688) e tem 7 pisadas.
    const [l1, l2] = med.lances;
    expect([l1.degraus, l2.degraus]).toEqual([9, 8]);
    expect(l1.fimMm).toBe(3088);
    expect(l1.inicioMm).toBeCloseTo(3088 - 8 * P, 9);
    expect(l2.inicioMm).toBe(6688);
    expect(l2.fimMm).toBeCloseTo(6688 + 7 * P, 9);
    expect(l1.pisoMm).toBeCloseTo(P, 9);
    expect(l2.pisoMm).toBeCloseTo(P, 9);
    expect(med.patamares.map((p) => [p.inicioMm, p.fimMm])).toEqual([[3088, 6688]]);

    const degraus = degrausDaEscada(m, e);
    expect(degraus[0].uMm).toBeCloseTo(3088 - 8 * P, 9);
    expect(degraus[8].uMm).toBe(3088);
    expect(degraus[9].uMm).toBe(6688);
    expect(degraus[16].cotaMm).toBeCloseTo(3000, 9);

    // A chegada livre: do último espelho (8662,4) ao fim do eixo, plana na cota de cima — no 3º trecho (x 1800–3000).
    // Os cantos das fatias saem em mm inteiros.
    const fatias = fatiasDaEscada(m, e);
    const chegada = fatias[fatias.length - 1];
    expect(chegada.cotasMm.every((c) => Math.abs(c - 3000) < 1e-6)).toBe(true);
    const ys = chegada.cantos.map((c) => c.y);
    expect(Math.abs(Math.min(...ys))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Math.max(...ys) - (3688 - (6688 + 7 * P - 6088)))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Math.min(...chegada.cantos.map((c) => c.x)) - 1800)).toBeLessThanOrEqual(0.5);
  });

  it('lance único: começa na partida, e a sobra fica toda na chegada', () => {
    const m = escada([point(0, 0), point(6000, 0)], { alvoBlondelMm: 635 });
    const med = medirEscada(m, m.stairs[0]);
    expect(med.lances).toHaveLength(1);
    expect(med.lances[0].inicioMm).toBe(0);
    expect(med.lances[0].fimMm).toBeCloseTo(16 * P, 9);
    const fatias = fatiasDaEscada(m, m.stairs[0]);
    const chegada = fatias[fatias.length - 1];
    expect(Math.abs(Math.min(...chegada.cantos.map((c) => c.x)) - 16 * P)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Math.max(...chegada.cantos.map((c) => c.x)) - 6000)).toBeLessThanOrEqual(0.5);
  });

  it('eixo curto demais (4000 < 16 × 282): a conta de sempre, piso comprimido', () => {
    const m = escada([point(0, 0), point(4000, 0)], { alvoBlondelMm: 635 });
    const med = medirEscada(m, m.stairs[0]);
    expect(med.pisoMm).toBeCloseTo(4000 / 16, 9);
    expect(fatiasDaEscada(m, m.stairs[0])).toHaveLength(16);
  });

  it('sem alvo, nada muda: o último espelho no fim do eixo e nenhuma fatia de chegada', () => {
    const m = escada([point(0, 0), point(6000, 0)]);
    expect(medirEscada(m, m.stairs[0]).pisoMm).toBeCloseTo(6000 / 16, 9);
    expect(fatiasDaEscada(m, m.stairs[0])).toHaveLength(16);
  });

  it('comando, invariante e canônico', () => {
    const m = escada([point(0, 0), point(6000, 0)], { alvoBlondelMm: 635 });
    const e = m.stairs[0];
    expect(e.alvoBlondelMm).toBe(635);
    expect(modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m))).stairs[0].alvoBlondelMm).toBe(635);
    const sem = applyCommand(m, { type: 'SetEscadaProps', escadaId: e.id, alvoBlondelMm: null }).model.stairs[0];
    expect('alvoBlondelMm' in sem).toBe(false);
    expect(applyCommand(m, { type: 'SetEscadaProps', escadaId: e.id, alvoBlondelMm: 640 }).model.stairs[0].alvoBlondelMm).toBe(640);
    expect(() => applyCommand(m, { type: 'SetEscadaProps', escadaId: e.id, alvoBlondelMm: 400 })).toThrow();
    expect(payloadDoHash(escada([point(0, 0), point(6000, 0)]))).not.toContain('alvoBlondelMm');
  });
});

describe('o alvo de Blondel pelas regras do lugar', () => {
  const pedido = (model: BlueprintModel, terreo: string) => ({ levelId: terreo, pontos: [point(0, 0), point(0, 3688)], larguraMm: 1200, alvoEspelhoMm: 175 });

  it('coletiva em MG: IT 08 (63–64) ∩ NBR 9050 (63–65, piso ≥ 28 → alvo ≥ 633) — o meio de 633…640', () => {
    const { model, terreo } = doisPavimentos();
    const alvo = alvoDeBlondelDaEscada(model, { ...pedido(model, terreo), protecao: 'NE' }, REGRAS_MG);
    expect(alvo).toBeGreaterThanOrEqual(636);
    expect(alvo).toBeLessThanOrEqual(637);
  });

  it('coletiva sem lugar: só a NBR 9050 (633…650) — o meio sobe', () => {
    const { model, terreo } = doisPavimentos();
    const alvo = alvoDeBlondelDaEscada(model, { ...pedido(model, terreo), protecao: 'NE' }, REGRAS_SEMENTE);
    expect(alvo).toBeGreaterThanOrEqual(641);
    expect(alvo).toBeLessThanOrEqual(642);
  });

  it('casa (só avisos de conforto, 63–65): o meio, 640', () => {
    const { model, terreo } = doisPavimentos();
    expect(alvoDeBlondelDaEscada(model, pedido(model, terreo), REGRAS_SEMENTE)).toBe(640);
  });
});

describe('o eixo que a ferramenta aceita', () => {
  it('recusa o eixo que volta ao primeiro ponto e o de mais de 4 pontos; aceita reta, L, U e a rampa livre', () => {
    const caixa = [point(0, 0), point(0, 3688), point(2400, 3688), point(2400, 0), point(0, 0)];
    expect(problemaDoEixoDaEscada(caixa)).toMatch(/sem voltar ao primeiro ponto/);
    expect(problemaDoEixoDaEscada([...U, point(5000, 0)])).toMatch(/até 4 pontos \(recebeu 5\)/);
    expect(problemaDoEixoDaEscada(U)).toBeNull();
    expect(problemaDoEixoDaEscada([point(0, 0), point(3000, 0)])).toBeNull();
    expect(problemaDoEixoDaEscada(caixa, 'RAMPA')).toBeNull();
  });
});

describe('a linha desenhada em L e em U é o CONTORNO DE FORA (o eixo fica meia largura para dentro)', () => {
  // O print de 18/12: com a linha rente às paredes tratada como eixo, a escada saía 60 cm para fora de cada lado e
  // sobrava 1,20 m vazio no meio do U. A linha é o lado de fora; o eixo anda meia largura para o lado das dobras.
  it('o U do Garden (2,40 × 3,688) vira as duas pernas de 1,20 encostadas, com a volta no alto', () => {
    expect(eixoPeloContornoDeFora(U, 1200)).toEqual({ pontos: [point(600, 0), point(600, 3088), point(1800, 3088), point(1800, 0)] });
    // O mesmo U desenhado no outro sentido (dobras para a esquerda): o lado de dentro troca, o resultado não.
    expect(eixoPeloContornoDeFora([...U].reverse(), 1200)).toEqual({ pontos: [point(1800, 0), point(1800, 3088), point(600, 3088), point(600, 0)] });
  });

  it('o L: os dois lados entram meia largura', () => {
    expect(eixoPeloContornoDeFora([point(0, 0), point(4000, 0), point(4000, 3000)], 1200)).toEqual({ pontos: [point(0, 600), point(3400, 600), point(3400, 3000)] });
  });

  it('a reta continua sendo o eixo (não há lado de dentro)', () => {
    expect(eixoPeloContornoDeFora([point(0, 0), point(5000, 0)], 1200)).toEqual({ pontos: [point(0, 0), point(5000, 0)] });
  });

  it('U estreito demais para duas pernas, e o Z (sem lado de dentro): recusa dizendo o motivo', () => {
    const estreito = eixoPeloContornoDeFora([point(0, 0), point(0, 3000), point(2000, 3000), point(2000, 0)], 1200);
    expect('motivo' in estreito && estreito.motivo).toMatch(/2,00 m.*2,40 m/);
    const z = eixoPeloContornoDeFora([point(0, 0), point(3000, 0), point(3000, 3000), point(6000, 3000)], 1200);
    expect('motivo' in z && z.motivo).toMatch(/lado de dentro/);
  });

  it('o U do Garden pelo contorno: 9 + 8 espelhos, a volta inteira como patamar, tudo dentro da caixa', () => {
    const r = eixoPeloContornoDeFora(U, 1200);
    if (!('pontos' in r)) throw new Error(r.motivo);
    const m = escada(r.pontos, { comPatamares: true, alvoBlondelMm: 637 });
    const med = medirEscada(m, m.stairs[0]);
    expect(med.lances.map((l) => l.degraus)).toEqual([9, 8]);
    expect(med.patamares).toHaveLength(1);
    for (const p of med.contorno) {
      expect(p.x).toBeGreaterThanOrEqual(-0.5);
      expect(p.x).toBeLessThanOrEqual(2400.5);
      expect(p.y).toBeGreaterThanOrEqual(-0.5);
      expect(p.y).toBeLessThanOrEqual(3688.5);
    }
    expect(vaosEntreLancesParalelos(m.stairs[0])).toEqual([0]);
  });
});

describe('o vão entre lanços paralelos (IT 08 CBMMG 5.7.2.1 c)', () => {
  const regraDoVao = (m: BlueprintModel) => avaliarRegrasDaEscada(m, m.stairs[0], REGRAS_MG).find((r) => r.regra.id === 'it08-escada-vao-entre-lances');

  it('a medida: o trecho do meio do U menos a largura; nada na reta e na L', () => {
    expect(vaosEntreLancesParalelos({ pontos: U, larguraMm: 1200 })).toEqual([1200]);
    expect(vaosEntreLancesParalelos({ pontos: [point(0, 0), point(0, 3000), point(1200, 3000), point(1200, 0)], larguraMm: 1200 })).toEqual([0]);
    expect(vaosEntreLancesParalelos({ pontos: [point(0, 0), point(3000, 0), point(3000, 3000)], larguraMm: 1200 })).toEqual([]);
    // O U girado a 30° com as pontas em mm inteiros: o meio, (0,0)→(1125,650), mede 1299,3 — ainda o vão de 10 cm; 1295 não.
    expect(vaosEntreLancesParalelos({ pontos: [point(1501, -2598), point(0, 0), point(1125, 650), point(2626, -1948)], larguraMm: 1200 })).toEqual([100]);
    expect(vaosEntreLancesParalelos({ pontos: [point(0, 0), point(0, 3000), point(1295, 3000), point(1295, 0)], larguraMm: 1200 })).toEqual([95]);
  });

  it('escada coletiva: 0 cm viola, 10 cm passa; a privativa não entra na regra', () => {
    const colado = [point(0, 0), point(0, 3000), point(1200, 3000), point(1200, 0)];
    const afastado = [point(0, 0), point(0, 3000), point(1300, 3000), point(1300, 0)];
    expect(regraDoVao(escada(colado, { comPatamares: true, protecao: 'NE' }))?.estado).toBe('VIOLADA');
    expect(regraDoVao(escada(afastado, { comPatamares: true, protecao: 'NE' }))?.estado).toBe('CONFORME');
    const { model, terreo } = naUnidade();
    const privativa = applyCommand(model, { type: 'AddEscada', levelId: terreo, pontos: colado, larguraMm: 1200, comPatamares: true } as Command).model;
    // Fora do `quando` (acesso restrito), a regra nem entra no resultado.
    expect(regraDoVao(privativa)).toBeUndefined();
  });
});

describe('o gerador tenta o U sem vão quando nada cabe com 10 cm', () => {
  // Caixa 3,70 × 2,40 (a do Garden), largura mínima 1,20, só o U: com o vão de 10 cm o U pede 2,50 de largura.
  const area: AreaDaEscada = { origem: point(0, 0), anguloGraus: 0, comprimentoMm: 3700, larguraMm: 2400 };

  it('privativa: cabe sem vão (a IT 08 não pede vão na escada de acesso restrito)', () => {
    const { model, terreo } = naUnidade();
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area, larguraMinMm: 1200, formas: ['U'] });
    expect(r.faltando).toBeNull();
    expect(r.candidatos.length).toBeGreaterThan(0);
    const c = r.candidatos[0];
    expect(vaosEntreLancesParalelos({ pontos: c.comando.pontos, larguraMm: c.larguraMm })).toEqual([0]);
  });

  it('coletiva em MG: a regra recusa o U sem vão, e o "falta" é o de 10 cm', () => {
    const { model, terreo } = doisPavimentos();
    const r = gerarEscadas(model, { regras: REGRAS_MG, levelId: terreo, area, larguraMinMm: 1200, formas: ['U'], protecao: 'NE' });
    expect(r.candidatos).toEqual([]);
    expect(r.faltando).toMatch(/faltam 10 cm de largura/);
  });
});
