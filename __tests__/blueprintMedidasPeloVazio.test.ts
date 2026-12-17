/**
 * MEDIDAS PELO VAZIO (quant-1.34.0, 17/12/2026 — Tarefa F2-2 do adendo de
 * `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`, opção B do usuário: o ambiente é o VAZIO entre os corpos).
 *
 * Quem tem vazio (`Space.vazio`, kernel 0.131.0) é medido por ele: área útil e de piso = vazio − furos; rodapé e
 * revestimento pelos lados do vazio com material atrás; as portas do ambiente são as das paredes atrás dele, e só as
 * que caem no trecho que dá para ele.
 *
 * Sala de referência: eixos 4 × 3 m, paredes de 150 → vazio 3,85 × 2,85 = 10,9725 m²; perímetro 2 × (3,85 + 2,85) = 13,4 m.
 * Dados sintéticos (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  aberturasDoAmbiente,
  areaUtilDoAmbiente,
  computeQuantities,
  emptyModel,
  paredesDaArea,
  POLITICA_PADRAO,
  type BlueprintModel,
  type CamadaParede,
  type Command,
  type Space,
} from '../utils/blueprintKernel';
import { sugerirRodapes } from '../utils/blueprintRodape';
import { sugerirRevestimentos } from '../utils/blueprintRevestimento';

const H = 2800;
const PORTA = { kind: 'door' as const, widthMm: 800, heightMm: 2100, sillMm: 0 };
const CERAMICA: CamadaParede[] = [{ espessuraMm: 8, itemCode: 'CER', descricao: 'Cerâmica', funcao: 'ACABAMENTO' }];

function nivel(): { base: BlueprintModel; levelId: string } {
  const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: H }]).model;
  return { base, levelId: base.levels[0].id };
}
const parede = (levelId: string, ax: number, ay: number, bx: number, by: number, t = 150): Command => ({
  type: 'AddWall', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: t, heightMm: H,
});
const divisa = (levelId: string, ax: number, ay: number, bx: number, by: number): Command => ({
  type: 'AddBoundary', levelId, a: { x: ax, y: ay }, b: { x: bx, y: by }, kind: 'DIVISA',
});
/** A parede que vai de (ax, ay) a (bx, by). */
const idDa = (m: BlueprintModel, ax: number, ay: number, bx: number, by: number) =>
  m.walls.find((w) => w.a.x === ax && w.a.y === ay && w.b.x === bx && w.b.y === by)!.id;
const porta = (wallId: string, offsetMm: number): Command => ({ type: 'AddOpening', wallId, offsetMm, ...PORTA });

/** Sala 4 × 3 m pelos eixos, paredes de 150, com o que mais vier. */
function sala(extra: (levelId: string) => Command[] = () => []): BlueprintModel {
  const { base, levelId } = nivel();
  return applyBatch(base, [
    parede(levelId, 0, 0, 4000, 0),
    parede(levelId, 4000, 0, 4000, 3000),
    parede(levelId, 4000, 3000, 0, 3000),
    parede(levelId, 0, 3000, 0, 0),
    ...extra(levelId),
  ]).model;
}

/** Dois cômodos 4 × 3 lado a lado; a parede SUL e a NORTE são UMA SÓ de 8 m, passando pelos dois. */
function doisComodos(): BlueprintModel {
  const { base, levelId } = nivel();
  return applyBatch(base, [
    parede(levelId, 0, 0, 8000, 0),
    parede(levelId, 8000, 0, 8000, 3000),
    parede(levelId, 8000, 3000, 0, 3000),
    parede(levelId, 0, 3000, 0, 0),
    parede(levelId, 4000, 0, 4000, 3000),
  ]).model;
}
const daEsquerda = (m: BlueprintModel) => m.spaces.find((s) => s.ring.every((p) => p.x <= 4000))!;
const daDireita = (m: BlueprintModel) => m.spaces.find((s) => s.ring.every((p) => p.x >= 4000))!;
const medido = (m: BlueprintModel, s: Space) => computeQuantities(m).ambientes.find((a) => a.spaceId === s.id)!;
const somaDosRodapes = (m: BlueprintModel, s: Space) =>
  sugerirRodapes(m, s.levelId).sugestoes.filter((x) => x.spaceId === s.id).reduce((t, x) => t + x.comprimentoMm, 0);

describe('medidas pelo vazio (quant-1.34.0)', () => {
  it('versão nova do quantitativo', () => {
    expect(POLITICA_PADRAO.version).toBe('quant-1.34.0');
  });

  it('sala fechada: área útil e de piso 3,85 × 2,85 = 10,9725 m²; rodapé 13,4 − 0,8 da porta = 12,6 m', () => {
    let m = sala();
    m = applyBatch(m, [porta(idDa(m, 0, 0, 4000, 0), 1000)]).model;
    const s = m.spaces[0];
    expect(s.vazio!.origens).toHaveLength(4);
    expect(s.vazio!.origens.every((o) => o.tipo === 'PAREDE' && o.id)).toBe(true);
    expect(areaUtilDoAmbiente(s, paredesDaArea(m))).toBeCloseTo(3850 * 2850, 3);
    const q = medido(m, s);
    expect(q.areaPisoM2).toBeCloseTo(10.9725, 6);
    expect(q.comprimentoRodapeM).toBeCloseTo(13.4 - 0.8, 6);
    expect(somaDosRodapes(m, s)).toBeCloseTo(12_600, 3);
  });

  it('parede comprida que passa por dois cômodos: a porta na parte do VIZINHO não é deste', () => {
    let m = doisComodos();
    // Porta a 5,0 m do início da parede sul de 8 m → dentro do cômodo da direita (x 4075 … 7925).
    m = applyBatch(m, [porta(idDa(m, 0, 0, 8000, 0), 5000)]).model;
    const esq = daEsquerda(m);
    const dir = daDireita(m);
    expect(aberturasDoAmbiente(esq, m.walls, m.openings)).toHaveLength(0);
    expect(aberturasDoAmbiente(dir, m.walls, m.openings)).toHaveLength(1);
    // Cada cômodo: vazio 3,85 × 2,85 (de 75 a 3925 e de 4075 a 7925) → 13,4 m de lado com parede.
    expect(medido(m, esq).comprimentoRodapeM).toBeCloseTo(13.4, 6);
    expect(medido(m, dir).comprimentoRodapeM).toBeCloseTo(13.4 - 0.8, 6);
    expect(somaDosRodapes(m, esq)).toBeCloseTo(13_400, 3);
    expect(somaDosRodapes(m, dir)).toBeCloseTo(12_600, 3);
  });

  it('porta na ponta da parede, metade atrás de cada cômodo: cada um desconta só a metade que é dele', () => {
    let m = doisComodos();
    // Porta de 0,80 de 3,6 a 4,4 m: de 3600 a 3925 cai no da esquerda (325), de 4075 a 4400 no da direita (325);
    // os 150 do meio ficam atrás da parede divisória.
    m = applyBatch(m, [porta(idDa(m, 0, 0, 8000, 0), 3600)]).model;
    expect(medido(m, daEsquerda(m)).comprimentoRodapeM).toBeCloseTo(13.4 - 0.325, 6);
    expect(medido(m, daDireita(m)).comprimentoRodapeM).toBeCloseTo(13.4 - 0.325, 6);
  });

  it('parede solta no meio da sala (2,0 m, de 150) com porta: sai da área; rodapé nas duas faces e nas pontas, porta descontada dos dois lados', () => {
    let m = sala((l) => [parede(l, 1000, 1500, 3000, 1500)]);
    m = applyBatch(m, [porta(idDa(m, 1000, 1500, 3000, 1500), 600)]).model;
    const s = m.spaces[0];
    expect(s.vazio!.holes).toHaveLength(1);
    // 10,9725 − 2,0 × 0,15 = 10,6725 m².
    expect(areaUtilDoAmbiente(s, paredesDaArea(m))).toBeCloseTo(3850 * 2850 - 2000 * 150, 3);
    const q = medido(m, s);
    expect(q.areaPisoM2).toBeCloseTo(10.6725, 6);
    // 13,4 do contorno + 2 × 2,0 das faces + 2 × 0,15 das pontas − 2 × 0,8 da porta (que atravessa as duas faces) = 16,1.
    expect(q.comprimentoRodapeM).toBeCloseTo(13.4 + 4.0 + 0.3 - 1.6, 6);
    expect(somaDosRodapes(m, s)).toBeCloseTo(16_100, 3);
  });

  it('separador de eixo a eixo: o lado sobre ele é LIMITE — sem rodapé nem revestimento ali', () => {
    const m = sala((l) => [divisa(l, 2000, 0, 2000, 3000)]);
    expect(m.spaces).toHaveLength(2);
    for (const s of m.spaces) {
      expect(s.vazio!.origens.filter((o) => o.tipo === 'LIMITE')).toHaveLength(1);
      // Vazio 1,925 × 2,85: rodapé = 2 × 1,925 + 2,85 = 6,7 m (o lado de 2,85 sobre o separador não entra).
      expect(medido(m, s).comprimentoRodapeM).toBeCloseTo(6.7, 6);
      expect(somaDosRodapes(m, s)).toBeCloseTo(6700, 3);
    }
  });

  it('revestimento derivado e trechos gerados andam pelos lados do vazio: a soma bate, porta na faixa descontada pela parte dela', () => {
    let m = doisComodos();
    m = applyBatch(m, [porta(idDa(m, 0, 0, 8000, 0), 5000)]).model;
    const dir = daDireita(m);
    m = applyBatch(m, [{ type: 'NameSpace', spaceId: dir.id, name: 'Banheiro', acabamentos: { parede: { camadas: CERAMICA, baseMm: 0, topoMm: 2000 } } }]).model;
    const s = m.spaces.find((x) => x.id === dir.id)!;
    // 13,4 × 2,0 − 0,8 × 2,0 (a porta de 2,1 m cortada na faixa de 2,0) = 25,2 m².
    expect(medido(m, s).revestimento!.areaM2).toBeCloseTo(13.4 * 2 - 0.8 * 2, 6);
    const r = sugerirRevestimentos(m, s.levelId, [s.id]);
    expect(r.comandos).toHaveLength(4);
    const m2 = applyBatch(m, r.comandos).model;
    const total = computeQuantities(m2).revestimentos!.reduce((t, x) => t + x.areaM2, 0);
    expect(total).toBeCloseTo(13.4 * 2 - 0.8 * 2, 6);
  });
});
