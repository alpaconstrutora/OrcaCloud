/** O que a gaveta mostra além do cálculo: resumo, prévia no desenho e o avanço dos pilares nos ambientes. */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, type BlueprintModel, type Command, type ObjectId } from '../utils/blueprintKernel';
import { PRE_DIMENSIONAMENTO_PADRAO, assinaturaDoPreDimensionamento } from '../utils/preDimensionamento';
import { ambientesQuePerdemArea, calcularPreDimensionamento, previaDoPreDimensionamento, textoDaSecao, textoDaSecaoPorAndar, textoDosAndares } from '../utils/preDimensionamentoDaTela';

const H = 3000;
const L = 5000;
const pilar = (levelId: ObjectId, x: number, y: number, rotulo: string): Command => ({ type: 'AddStructural', levelId, kind: 'PILAR', pontos: [{ x, y }], larguraMm: 190, profundidadeMm: 190, alturaMm: H, baseMm: 0, rotulo });
const viga = (levelId: ObjectId, x1: number, y1: number, x2: number, y2: number, rotulo: string): Command => ({ type: 'AddStructural', levelId, kind: 'VIGA', pontos: [{ x: x1, y: y1 }, { x: x2, y: y2 }], larguraMm: 190, alturaMm: 300, baseMm: H - 300, rotulo });
const parede = (levelId: ObjectId, x1: number, y1: number, x2: number, y2: number): Command => ({ type: 'AddWall', levelId, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, thicknessMm: 190, heightMm: H });
const andar = (lv: ObjectId): Command[] => [
  parede(lv, 0, 0, L, 0), parede(lv, L, 0, L, L), parede(lv, L, L, 0, L), parede(lv, 0, L, 0, 0),
  pilar(lv, 0, 0, 'P1'), pilar(lv, L, 0, 'P2'), pilar(lv, L, L, 'P3'), pilar(lv, 0, L, 'P4'),
  viga(lv, 95, 0, L - 95, 0, 'V1'), viga(lv, L, 95, L, L - 95, 'V2'), viga(lv, L - 95, L, 95, L, 'V3'), viga(lv, 0, L - 95, 0, 95, 'V4'),
  { type: 'AddStructural', levelId: lv, kind: 'LAJE', pontos: [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: L }, { x: 0, y: L }], alturaMm: 100, baseMm: H, rotulo: 'L1' },
];
function predio(n: number): BlueprintModel {
  const m = applyBatch(emptyModel(), Array.from({ length: n }, (_, i): Command => ({ type: 'AddLevel', name: `P${i}`, elevationMm: i * H, defaultHeightMm: H }))).model;
  return applyBatch(m, m.levels.flatMap((l) => andar(l.id))).model;
}
const HIP = { fckMpa: 25, caa: 'II' as const, guardado: PRE_DIMENSIONAMENTO_PADRAO };

describe('pré-dimensionamento na tela', () => {
  it('resume a carga e os pisos, e a assinatura prevista é a do desenho depois de aplicar', () => {
    const m = predio(4);
    const r = calcularPreDimensionamento({ model: m, ...HIP });
    expect(r.pisos).toBe(4);
    expect(r.fundacaoKn).toBeGreaterThan(400);
    expect(r.comandos).toHaveLength(1);
    const depois = applyCommand(m, r.comandos[0]).model;
    expect(r.assinaturaDepois).toBe(assinaturaDoPreDimensionamento(depois, HIP));
    expect(r.assinaturaDepois).not.toBe(assinaturaDoPreDimensionamento(m, HIP));
    const guardado = { ...PRE_DIMENSIONAMENTO_PADRAO, aplicadas: r.aplicadas, assinatura: r.assinaturaDepois };
    expect(calcularPreDimensionamento({ model: depois, ...HIP, guardado }).comandos).toEqual([]);
  });

  it('a prévia traz só o pavimento aberto', () => {
    const m = predio(2);
    const r = calcularPreDimensionamento({ model: m, ...HIP });
    const terreo = r.pecas.filter((p) => p.muda && p.levelId === m.levels[0].id);
    expect(terreo.length).toBeGreaterThan(0);
    const previa = previaDoPreDimensionamento(m, r.pecas, m.levels[0].id);
    expect(previa).toHaveLength(terreo.length);
    expect(previa.map((p) => p.rotulo)).toEqual(terreo.map((p) => `${p.rotulo} ${textoDaSecao(p.kind, p.proposta)}`));
  });

  it('fundação: a prévia traz o bloco, com o número de estacas, e cada estaca; e conta os pilares sem bloco', () => {
    const m0 = predio(4);
    const lv = m0.levels[0].id;
    const peca = (kind: 'BLOCO_COROAMENTO' | 'ESTACA', larguraMm: number, alturaMm: number, baseMm: number): Command => ({ type: 'AddStructural', levelId: lv, kind, pontos: [{ x: 0, y: 0 }], larguraMm, profundidadeMm: larguraMm, alturaMm, baseMm, circular: kind === 'ESTACA', rotulo: kind === 'ESTACA' ? 'E1' : 'B1' });
    const m = applyBatch(m0, [peca('BLOCO_COROAMENTO', 600, 600, -1100), peca('ESTACA', 300, 8000, -9100)]).model;
    const r = calcularPreDimensionamento({ model: m, ...HIP, guardado: { ...PRE_DIMENSIONAMENTO_PADRAO, capacidadeDaEstacaKn: { '300x8000': 100 } } });
    expect(r.pilaresSemBloco).toBe(3);
    const n = r.pecas.find((p) => p.rotulo === 'B1')!.estacas!.propostas.length;
    expect(n).toBeGreaterThan(1);
    const previa = previaDoPreDimensionamento(m, r.pecas, lv);
    expect(previa.filter((p) => p.kind === 'ESTACA').map((p) => [p.larguraMm, p.circular, p.rotulo])).toEqual(Array.from({ length: n }, () => [300, true, undefined]));
    expect(previa.find((p) => p.kind === 'BLOCO_COROAMENTO')!.rotulo).toBe(`B1 · ${n} est.`);
  });

  it('no andar repetido, a prévia mostra a seção do trecho dele; depois de aplicar, o pilar do tipo conta os andares', () => {
    const um = predio(1);
    const tipoDeId = um.levels[0].id;
    const m = applyBatch(um, Array.from({ length: 11 }, (_, i): Command => ({ type: 'AddLevel', name: `T · ${i + 2}º`, elevationMm: (i + 1) * H, defaultHeightMm: H, tipoDeId }))).model;
    const r = calcularPreDimensionamento({ model: m, ...HIP });
    const doP1 = (i: number) => previaDoPreDimensionamento(m, r.pecas, m.levels[i].id).find((p) => p.rotulo?.startsWith('P1 '));
    const depois = applyCommand(m, r.comandos[0]).model;
    for (const i of [0, 5, 11]) {
      const s = depois.structures.find((x) => x.rotulo === 'P1' && x.levelId === m.levels[i].id)!;
      expect([doP1(i)?.larguraMm ?? 190, doP1(i)?.profundidadeMm ?? 190]).toEqual([s.larguraMm, s.profundidadeMm]);
    }
    const tipo = depois.structures.find((x) => x.rotulo === 'P1' && x.levelId === tipoDeId)!;
    expect(textoDaSecaoPorAndar(depois, tipo)).toMatch(/^19 × \d+ de P0 a T · 4º · 19 × \d+ d/);
    expect(textoDaSecaoPorAndar(depois, depois.structures.find((x) => x.levelId === m.levels[11].id && x.rotulo === 'P1')!)).toBeNull();
  });

  it('o nome dos andares não repete o começo comum', () => {
    expect(textoDosAndares(['Torre · 2º pav', 'Torre · 3º pav', 'Torre · 5º pav'])).toBe('Torre · 2º pav a 5º pav');
    expect(textoDosAndares(['Tipo', '3º'])).toBe('Tipo a 3º');
    expect(textoDosAndares(['Andar 0', 'Andar 3'])).toBe('Andar 0 a Andar 3');
    expect(textoDosAndares(['Térreo'])).toBe('Térreo');
  });

  it('o pilar mais largo que a parede toma piso do ambiente; dentro da parede, não toma nada', () => {
    const m = predio(1);
    const p1 = m.structures.find((s) => s.rotulo === 'P1')!;
    const peca = (larguraMm: number, profundidadeMm: number, centro: { x: number; y: number }) => {
      const base = { larguraMm: 190, profundidadeMm: 190, alturaMm: H, baseMm: 0, centro: { x: 0, y: 0 } };
      return { id: p1.id, uid: p1.uid, levelId: p1.levelId, kind: 'PILAR' as const, rotulo: 'P1', ids: [p1.id], carga: 0, atual: base, proposta: { ...base, larguraMm, profundidadeMm, centro }, muda: true, travada: false, situacao: 'PASSA' as const, motivo: '' };
    };
    expect(ambientesQuePerdemArea(m, [peca(590, 190, { x: 200, y: 0 })])).toEqual([]);
    // 59 × 39 com a face de fora alinhada: entram 40 × 20 cm no ambiente.
    const [a, ...resto] = ambientesQuePerdemArea(m, [peca(590, 390, { x: 200, y: 100 })]);
    expect(resto).toEqual([]);
    expect(a.perdaM2).toBeCloseTo(0.08, 2);
  });

  it('escreve a seção como na prancha', () => {
    const s = { larguraMm: 600, profundidadeMm: 190, alturaMm: 500, baseMm: 0 };
    expect([textoDaSecao('PILAR', s), textoDaSecao('VIGA', { ...s, larguraMm: 145 }), textoDaSecao('LAJE', { ...s, alturaMm: 100 }), textoDaSecao('PILAR', s, true)]).toEqual(['19 × 60', '14,5 × 50', '10', 'Ø 60']);
  });
});
