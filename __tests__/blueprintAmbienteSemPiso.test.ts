/**
 * AMBIENTE VAZIO — SEM PISO (17/12/2026, kernel 0.132.0, quant-1.35.0). Pedido: *"o shaft é exatamente um buraco
 * vazio … porem em ambiente mesmo sendo um buraco eu preciso saber a area do buraco. entao ainda preciso criar esse
 * ambiente"*. Decisões do usuário: a área do vazio fica SEPARADA da área útil; a marca é no próprio ambiente.
 *
 * A marca `semPiso` mora na etiqueta: o ambiente continua (com a área), mas não tem piso, forro nem rodapé, e a laje do
 * piso dele é furada (como a escada e o núcleo furam).
 */
import { describe, expect, it } from 'vitest';
import {
  acabamentosDoAmbiente,
  applyBatch,
  applyCommand,
  canonicalPayload,
  computeQuantities,
  emptyModel,
  KERNEL_VERSION,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  POLITICA_PADRAO,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';
import { furosDosAmbientesSemPiso, vaosDosAmbientesSemPisoNoPiso } from '../utils/blueprintKernel/ambienteSemPiso';
import { linhasDoVazio } from '../utils/blueprintPadroes';

/** Um pavimento (cota `cota`) com dois ambientes: o shaft 2×3 (x 0–2000) e a sala 4×3 (x 2000–6000). */
function pavimento(cota = 3000, comTerreo = true) {
  let m = emptyModel();
  if (comTerreo) m = applyCommand(m, { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: comTerreo ? cota : 0, defaultHeightMm: 2800 }).model;
  const terreo = comTerreo ? m.levels[0].id : null;
  const p1 = m.levels[m.levels.length - 1].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: p1, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 6000, 0), w(6000, 0, 6000, 3000), w(6000, 3000, 0, 3000), w(0, 3000, 0, 0), w(2000, 0, 2000, 3000)]).model;
  const shaft = m.spaces.find((s) => s.ring.every((p) => p.x <= 2000))!.id;
  const sala = m.spaces.find((s) => s.id !== shaft)!.id;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: shaft, name: 'Shaft' },
    { type: 'NameSpace', spaceId: sala, name: 'Sala' },
  ]).model;
  return { m, terreo, p1 };
}

const etiqueta = (m: BlueprintModel, nome: string) => m.labels.find((l) => l.name === nome)!;
const ambiente = (m: BlueprintModel, nome: string) => m.spaces.find((s) => s.name === nome)!;
const PISO = [{ espessuraMm: 30, itemCode: '87622', descricao: 'Contrapiso', funcao: 'REVESTIMENTO' as const }, { espessuraMm: 10, itemCode: '87263', descricao: 'Porcelanato', funcao: 'ACABAMENTO' as const }];
const ACABAMENTOS = { piso: PISO, forro: { rebaixoMm: 100, camadas: [{ espessuraMm: 12, itemCode: '96113', descricao: 'Gesso', funcao: 'ACABAMENTO' as const }] }, rodape: { alturaMm: 70, itemCode: '', descricao: 'Rodapé' } };

describe('ambiente vazio (sem piso) — a marca na etiqueta', () => {
  it('liga e desliga pela etiqueta; ligar apaga piso, forro e rodapé declarados; vai e volta no canônico só quando ligada', () => {
    const { m } = pavimento();
    let m1 = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m, 'Shaft').id, acabamentos: ACABAMENTOS }).model;
    m1 = applyCommand(m1, { type: 'SetSpaceLabelProps', labelId: etiqueta(m1, 'Shaft').id, semPiso: true }).model;
    expect(etiqueta(m1, 'Shaft').semPiso).toBe(true);
    expect(etiqueta(m1, 'Shaft').acabamentos?.piso).toBeUndefined();
    expect(etiqueta(m1, 'Shaft').acabamentos?.forro).toBeUndefined();
    expect(etiqueta(m1, 'Shaft').acabamentos?.rodape).toBeUndefined();

    const payload = canonicalPayload(m1);
    const labels = parseCanonicalPayload(payload).labels;
    expect(labels.find((l) => l.name === 'Shaft')?.semPiso).toBe(true);
    expect('semPiso' in labels.find((l) => l.name === 'Sala')!).toBe(false);
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(JSON.parse(JSON.stringify(payload))));
    expect(etiqueta(volta, 'Shaft').semPiso).toBe(true);

    const m2 = applyCommand(m1, { type: 'SetSpaceLabelProps', labelId: etiqueta(m1, 'Shaft').id, semPiso: false }).model;
    expect(etiqueta(m2, 'Shaft').semPiso).toBeUndefined();
    expect(KERNEL_VERSION).toBe('blueprint-kernel-ts-0.134.0');
  });

  it('NameSpace também marca — o ambiente sem nome ganha a etiqueta já vazia', () => {
    const { m, p1 } = pavimento();
    const sem = applyCommand(m, { type: 'NameSpace', spaceId: ambiente(m, 'Shaft').id, name: 'Poço', semPiso: true }).model;
    expect(etiqueta(sem, 'Poço').semPiso).toBe(true);
    expect(sem.levels.some((l) => l.id === p1)).toBe(true);
  });

  it('acabamentosDoAmbiente: o vazio não tem piso, forro nem rodapé — nem que alguém tente declarar depois', () => {
    const { m } = pavimento();
    let m1 = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m, 'Shaft').id, semPiso: true }).model;
    m1 = applyCommand(m1, { type: 'SetSpaceLabelProps', labelId: etiqueta(m1, 'Shaft').id, acabamentos: ACABAMENTOS }).model;
    const a = acabamentosDoAmbiente(m1, ambiente(m1, 'Shaft'));
    expect(a?.piso).toBeUndefined();
    expect(a?.forro).toBeUndefined();
    expect(a?.rodape).toBeNull();
    // A sala não muda.
    const s = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m, 'Sala').id, acabamentos: ACABAMENTOS }).model;
    expect(acabamentosDoAmbiente(s, ambiente(s, 'Sala'))?.piso).toHaveLength(2);
  });
});

describe('ambiente vazio (sem piso) — a medição', () => {
  it('a área do vazio sai SEPARADA: fora da área de piso (do ambiente e do total), em areaVazioM2 e no total de vazios; sem rodapé', () => {
    const { m } = pavimento();
    const antes = computeQuantities(m);
    const shaftAntes = antes.ambientes.find((a) => a.nome === 'Shaft')!;
    expect(shaftAntes.areaPisoM2).toBeGreaterThan(0);
    const m1 = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m, 'Shaft').id, semPiso: true }).model;
    const q = computeQuantities(m1);
    const shaft = q.ambientes.find((a) => a.nome === 'Shaft')!;
    const sala = q.ambientes.find((a) => a.nome === 'Sala')!;
    expect(shaft.semPiso).toBe(true);
    expect(shaft.areaPisoM2).toBe(0);
    expect(shaft.areaPisoComPerdaM2).toBe(0);
    expect(shaft.areaVazioM2).toBeCloseTo(shaftAntes.areaPisoM2, 6);
    expect(shaft.comprimentoRodapeM).toBe(0);
    expect(sala.semPiso).toBeUndefined();
    expect(q.totais.areaPisoM2).toBeCloseTo(sala.areaPisoM2, 6);
    expect(q.totais.areaVaziosM2).toBeCloseTo(shaftAntes.areaPisoM2, 6);
    expect(antes.totais.areaVaziosM2).toBe(0);
    expect(POLITICA_PADRAO.version).toBe('quant-1.35.0');
  });
});

describe('ambiente vazio (sem piso) — o furo na laje do piso', () => {
  // A laje que é o piso do Pavimento 1: desenhada no Térreo com base no teto (2880 + 120 = 3000), ou no próprio
  // pavimento com base negativa. As duas convenções aparecem em projeto real (a mesma conta da escada).
  const lajeDoPiso = (levelId: string, baseMm: number): Command => ({ type: 'AddStructural', levelId, kind: 'LAJE', pontos: [point(-500, -500), point(6500, -500), point(6500, 3500), point(-500, 3500)], alturaMm: 120, baseMm });

  it('fura a laje do piso do pavimento do vazio — desenhada no de baixo (base no teto) ou no próprio (base negativa)', () => {
    for (const [onde, base] of [['terreo', 2880], ['p1', -120]] as const) {
      const { m, terreo, p1 } = pavimento();
      const comLaje = applyCommand(m, lajeDoPiso(onde === 'terreo' ? terreo! : p1, base)).model;
      expect(furosDosAmbientesSemPiso(comLaje)).toHaveLength(0);
      const vazio = applyCommand(comLaje, { type: 'SetSpaceLabelProps', labelId: etiqueta(comLaje, 'Shaft').id, semPiso: true }).model;
      const furos = furosDosAmbientesSemPiso(vazio);
      expect(furos).toHaveLength(1);
      // O furo é o contorno do ambiente (o de eixo, 2000 × 3000) dentro da laje.
      expect(furos[0].areaMm2).toBe(2000 * 3000);
      const laje = vazio.structures.find((s) => s.kind === 'LAJE')!;
      const q0 = computeQuantities(comLaje).estruturas.find((e) => e.structuralId === laje.id)!;
      const q1 = computeQuantities(vazio).estruturas.find((e) => e.structuralId === laje.id)!;
      expect(q0.areaPlantaM2 - q1.areaPlantaM2).toBeCloseTo(6, 6);
    }
  });

  it('não fura a laje de TETO do vazio (a de cima segue inteira) nem a do pavimento de baixo', () => {
    const { m, p1 } = pavimento();
    // Laje no teto do Pavimento 1 (cota 3000 + 2800): é o piso do pavimento de cima, não o deste.
    const teto = applyCommand(m, lajeDoPiso(p1, 2800)).model;
    const vazio = applyCommand(teto, { type: 'SetSpaceLabelProps', labelId: etiqueta(teto, 'Shaft').id, semPiso: true }).model;
    expect(furosDosAmbientesSemPiso(vazio)).toHaveLength(0);
  });

  it('no pavimento mais baixo, fura a laje do piso dele (até 1 m abaixo da cota)', () => {
    const { m, p1 } = pavimento(0, false);
    const comLaje = applyCommand(m, lajeDoPiso(p1, -120)).model;
    const vazio = applyCommand(comLaje, { type: 'SetSpaceLabelProps', labelId: etiqueta(comLaje, 'Shaft').id, semPiso: true }).model;
    expect(furosDosAmbientesSemPiso(vazio)).toHaveLength(1);
  });
});

describe('ambiente vazio (sem piso) — o vão no piso do pavimento (3D)', () => {
  it('abre o vão do ambiente vazio no piso do pavimento dele, e só nele', () => {
    const { m, terreo, p1 } = pavimento();
    const anel = [point(-500, -500), point(6500, -500), point(6500, 3500), point(-500, 3500)];
    expect(vaosDosAmbientesSemPisoNoPiso(m, p1, anel)).toHaveLength(0);
    const vazio = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: etiqueta(m, 'Shaft').id, semPiso: true }).model;
    const vaos = vaosDosAmbientesSemPisoNoPiso(vazio, p1, anel);
    expect(vaos).toHaveLength(1);
    expect(Math.abs(vaos[0].reduce((s, p, i) => { const q = vaos[0][(i + 1) % vaos[0].length]; return s + (p.x * q.y - q.x * p.y) / 2; }, 0))).toBe(2000 * 3000);
    expect(vaosDosAmbientesSemPisoNoPiso(vazio, terreo!, anel)).toHaveLength(0);
  });
});

describe('ambiente vazio (sem piso) — o X da planta', () => {
  it('as duas diagonais de canto a canto, recortadas pelo contorno', () => {
    const anel = [point(0, 0), point(2000, 0), point(2000, 3000), point(0, 3000)];
    const xs = linhasDoVazio(anel);
    expect(xs).toHaveLength(2);
    const comp = (s: { a: { x: number; y: number }; b: { x: number; y: number } }) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    expect(comp(xs[0]) + comp(xs[1])).toBeCloseTo(2 * Math.hypot(2000, 3000), 3);
    // Trapézio: as diagonais da caixa ficam dentro dele (recortadas, mais curtas que a da caixa).
    const trapezio = [point(0, 0), point(2000, 0), point(2000, 2000), point(0, 3000)];
    const ts = linhasDoVazio(trapezio);
    expect(ts.length).toBeGreaterThanOrEqual(2);
    expect(ts.reduce((s, x) => s + comp(x), 0)).toBeLessThan(2 * Math.hypot(2000, 3000));
  });
});
