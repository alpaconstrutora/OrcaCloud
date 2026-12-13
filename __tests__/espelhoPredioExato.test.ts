/**
 * O PRÉDIO EXATO NO ESPELHO 3D (P3 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md, 13/12/2026).
 *
 * Do lado da Planta: o envio do prédio (P2) leva também, em mm do desenho, o contorno de cada unidade (a união dos
 * cômodos dela) e o das áreas comuns. Do lado dos portais: a leitura da coluna e a cena — cada unidade ligada no
 * formato real, no andar real; o andar que não fecha cai no simplificado, com o aviso. A cena traz as duas formas, e
 * o botão "Forma: Planta | Simplificada" escolhe. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { unidadesDoPredio } from '../utils/blueprintUnidadesDoPredio';
import { desenharPavimentoNoEspelho, planoDoPredioNoEspelho, type LigacaoDaUnidade } from '../utils/espelhoPlantaDaPlanta';
import { plantaDoPredioDaColuna, temFormaExata } from '../utils/espelhoPlantaDoAndar';
import {
  MOTIVO_FORMA_SEM_CONTORNO,
  MOTIVO_FORMA_SEM_PLANTA,
  MOTIVO_FORMA_PLANTA_ANTIGA,
  contagemPorStatus,
  montarCenaDoEspelho,
  type TorreDoEspelho,
} from '../utils/espelhoDeVendas3d';

type Ponto = { x: number; y: number };
const caixa = (anel: readonly Ponto[]) => ({
  minX: Math.min(...anel.map((p) => p.x)),
  minY: Math.min(...anel.map((p) => p.y)),
  maxX: Math.max(...anel.map((p) => p.x)),
  maxY: Math.max(...anel.map((p) => p.y)),
});

// ── Lado da Planta ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Pavimento tipo "1º" (cota 3000), 12 × 8 m: a 101 com Sala (3 × 6 m) e Quarto (3 × 6 m), a 102 com uma Sala de
 * 6 × 6 m, e o Hall de 12 × 2 m por cima. `copias` andares copiados do tipo.
 */
function predio(copias = 0): BlueprintModel {
  let m = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 },
    { type: 'AddLevel', name: '1º', elevationMm: 3000, defaultHeightMm: 3000 },
  ]).model;
  const tipo = m.levels.find((l) => l.name === '1º')!.id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: tipo, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 3000 });
  m = applyBatch(m, [
    w(0, 0, 12000, 0, 200), w(12000, 0, 12000, 8000, 200), w(12000, 8000, 0, 8000, 200), w(0, 8000, 0, 0, 200),
    w(0, 6000, 12000, 6000, 150), w(6000, 0, 6000, 6000, 150), w(3000, 0, 3000, 6000, 100),
  ]).model;
  const ambiente = (area: number, x: number) => m.spaces.find((s) => s.levelId === tipo && s.areaMm2 === area && Math.min(...s.ring.map((p) => p.x)) === x)!.id;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: ambiente(18_000_000, 0), name: 'Sala 101' },
    { type: 'NameSpace', spaceId: ambiente(18_000_000, 3000), name: 'Quarto 101' },
    { type: 'NameSpace', spaceId: ambiente(36_000_000, 6000), name: 'Sala 102' },
    { type: 'NameSpace', spaceId: ambiente(24_000_000, 0), name: 'Hall' },
  ]).model;
  const etiqueta = (nome: string) => m.labels.find((l) => l.name === nome)!.id;
  m = applyBatch(m, [
    { type: 'AddUnidade', numero: '101', tipologia: 'Tipo A', labelIds: [etiqueta('Sala 101'), etiqueta('Quarto 101')] },
    { type: 'AddUnidade', numero: '102', tipologia: 'Tipo B', labelIds: [etiqueta('Sala 102')] },
  ]).model;
  if (copias > 0) {
    m = applyBatch(
      m,
      Array.from({ length: copias }, (_, i) => ({ type: 'AddLevel', name: `${i + 2}º`, elevationMm: 3000 * (i + 2), defaultHeightMm: 3000, tipoDeId: tipo }) as Command),
    ).model;
  }
  return m;
}

function ligarTodas(m: BlueprintModel): Map<string, LigacaoDaUnidade> {
  const ligacoes = new Map<string, LigacaoDaUnidade>();
  for (const u of unidadesDoPredio(m).unidades) ligacoes.set(u.chave, { unitId: `e-${u.numero}`, torreId: 'tA', andar: Number(u.numero.slice(0, -2)) });
  return ligacoes;
}

const desenhar = (m: BlueprintModel) => {
  const plano = planoDoPredioNoEspelho(m, { ligacoes: ligarTodas(m), torres: [{ id: 'tA', nome: 'Torre A' }] });
  return desenharPavimentoNoEspelho(m, plano.torres[0].pavimentos[0])!;
};
const aPontos = (anel: readonly (readonly [number, number])[]) => anel.map(([x, y]) => ({ x, y }));

describe('o envio do prédio leva a forma exata (mm do desenho)', () => {
  it('cada unidade com o contorno dela: a união dos cômodos (a 101 tem dois), em milímetro inteiro', () => {
    const d = desenhar(predio());
    const de = (id: string) => d.unidades.find((u) => u.unit_id === id)!;
    expect(de('e-101').anelMm).toHaveLength(4);
    expect(caixa(aPontos(de('e-101').anelMm!))).toEqual({ minX: 0, minY: 0, maxX: 6000, maxY: 6000 });
    expect(caixa(aPontos(de('e-102').anelMm!))).toEqual({ minX: 6000, minY: 0, maxX: 12000, maxY: 6000 });
    for (const [x, y] of de('e-101').anelMm!) {
      expect(Number.isInteger(x)).toBe(true);
      expect(Number.isInteger(y)).toBe(true);
    }
  });

  it('o resto do andar (o hall) vai como contorno neutro', () => {
    const d = desenhar(predio());
    expect(d.comunsMm).toHaveLength(1);
    expect(caixa(aPontos(d.comunsMm[0]))).toEqual({ minX: 0, minY: 6000, maxX: 12000, maxY: 8000 });
  });

  it('o shaft de 0,24 m² da 101, solto dentro do hall, não derruba a forma: a 101 vai com o corpo dela', () => {
    // Caso do Garden (13/12/2026): um cômodo minúsculo da unidade, sem lado comum com os outros, dava DOIS pedaços na
    // união — e a forma exata era descartada (o andar inteiro caía no simplificado).
    let m = predio();
    const tipo = m.levels.find((l) => l.name === '1º')!.id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: tipo, a: point(ax, ay), b: point(bx, by), thicknessMm: 100, heightMm: 3000 });
    m = applyBatch(m, [w(500, 6500, 900, 6500), w(900, 6500, 900, 7100), w(900, 7100, 500, 7100), w(500, 7100, 500, 6500)]).model;
    const shaft = m.spaces.find((s) => s.levelId === tipo && s.areaMm2 === 240_000)!;
    m = applyBatch(m, [{ type: 'NameSpace', spaceId: shaft.id, name: 'Shaft 101' }]).model;
    const u101 = m.unidades!.find((u) => u.numero === '101')!;
    const shaftLbl = m.labels.find((l) => l.name === 'Shaft 101')!;
    m = applyBatch(m, [{ type: 'SetUnidadeProps', unidadeId: u101.id, labelIds: [...m.labels.filter((l) => u101.etiquetaUids.includes(l.uid)).map((l) => l.id), shaftLbl.id] }]).model;
    expect(unidadesDoPredio(m).unidades.find((u) => u.numero === '101')!.medida.ambientes).toHaveLength(3);
    const d = desenhar(m);
    const de101 = d.unidades.find((u) => u.unit_id === 'e-101')!;
    expect(de101.anelMm).toBeDefined();
    expect(caixa(aPontos(de101.anelMm!))).toEqual({ minX: 0, minY: 0, maxX: 6000, maxY: 6000 });
  });

  it('no pavimento-tipo, a unidade de cada andar tem o mesmo contorno da do tipo', () => {
    const d = desenhar(predio(2));
    const de = (id: string) => d.unidades.find((u) => u.unit_id === id)!;
    expect(de('e-301').andar).toBe(3);
    expect(de('e-301').anelMm).toEqual(de('e-101').anelMm);
  });
});

// ── Leitura nos portais ─────────────────────────────────────────────────────────────────────────────────────────

const Q = { x0: 50000, x1: 61000, y0: 20000, y1: 36000, xm: 55500, ym: 28000 };
const retangulo = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** As 4 unidades do andar 1 da torre A (ids A-1-1…A-1-4), cada uma num quarto do contorno. */
const QUARTOS: [number, number][][] = [
  retangulo(Q.x0, Q.y0, Q.xm, Q.ym),
  retangulo(Q.xm, Q.y0, Q.x1, Q.ym),
  retangulo(Q.x0, Q.ym, Q.xm, Q.y1),
  retangulo(Q.xm, Q.ym, Q.x1, Q.y1),
];
const FRACAO: [number, number][][] = [[[0.1, 0.1], [0.4, 0.1], [0.4, 0.5]]];

const coluna = (unidades: { unit_id: string; anelMm?: unknown }[], extra: Record<string, unknown> = {}) => ({
  versao: 1,
  pavimentos: [
    {
      andares: [1],
      nome: '1º',
      elevacaoMm: 3000,
      alturaMm: 3000,
      imagens: { humanizada: 'https://x/h.png' },
      unidades: unidades.map((u) => ({ andar: 1, poligonos: FRACAO, ...u })),
      comuns: [],
      ...extra,
    },
  ],
});
const todas = () => QUARTOS.map((anelMm, k) => ({ unit_id: `A-1-${k + 1}`, anelMm }));

describe('a leitura da forma exata', () => {
  it('lê o contorno de cada unidade e o das áreas comuns, em pontos', () => {
    const p = plantaDoPredioDaColuna(coluna(todas(), { comunsMm: [retangulo(0, 0, 10, 10)] }))!;
    expect(p.pavimentos[0].unidades[0].anelMm).toEqual([{ x: Q.x0, y: Q.y0 }, { x: Q.xm, y: Q.y0 }, { x: Q.xm, y: Q.ym }, { x: Q.x0, y: Q.ym }]);
    expect(p.pavimentos[0].comunsMm).toHaveLength(1);
    expect(temFormaExata(p)).toBe(true);
  });

  it('contorno torto não derruba a planta do andar: a unidade fica, só sem a forma', () => {
    const p = plantaDoPredioDaColuna(coluna([{ unit_id: 'A-1-1', anelMm: [[1, 2], [3, 'x'], [5, 6]] }]))!;
    expect(p.pavimentos[0].unidades.map((u) => u.unitId)).toEqual(['A-1-1']);
    expect(p.pavimentos[0].unidades[0].anelMm).toBeUndefined();
  });

  it('a unidade que não se mostra sai da planta do andar, mas a forma dela fica para o 3D (neutra)', () => {
    const p = plantaDoPredioDaColuna(coluna(todas()), (id) => (id === 'A-1-2' ? null : id))!;
    expect(p.pavimentos[0].unidades.map((u) => u.unitId)).toEqual(['A-1-1', 'A-1-3', 'A-1-4']);
    expect(p.pavimentos[0].ocultasMm).toEqual([{ andar: 1, anel: aPontos(QUARTOS[1]) }]);
  });

  it('planta enviada antes da P3 (sem os contornos em mm) não tem a forma exata', () => {
    expect(temFormaExata(plantaDoPredioDaColuna(coluna([{ unit_id: 'A-1-1' }])))).toBe(false);
    expect(temFormaExata(null)).toBe(false);
  });
});

// ── A cena ──────────────────────────────────────────────────────────────────────────────────────────────────────

const CONTORNO = [{ x: Q.x0, y: Q.y0 }, { x: Q.x1, y: Q.y0 }, { x: Q.x1, y: Q.y1 }, { x: Q.x0, y: Q.y1 }];
const andar = (n: number, quantas: number) =>
  Array.from({ length: quantas }, (_, k) => ({
    id: `A-${n}-${k + 1}`,
    name: `${n}0${k + 1}`,
    floor: n,
    floor_tipo: null,
    private_area: 80,
    status: 'DISPONIVEL' as never,
    sort_order: k,
  }));
const torre = (planta: unknown, extra: Partial<TorreDoEspelho> = {}): TorreDoEspelho => ({
  id: 'A',
  name: 'Torre A',
  sort_order: 0,
  units: [...andar(0, 4), ...andar(1, 4), ...andar(2, 4)],
  contorno: { anel: CONTORNO, frenteParaFora: { x: 0, y: -1 }, rotacaoNorteDeg: 0 },
  planta: plantaDoPredioDaColuna(planta),
  ...extra,
});

describe('a cena com a forma da Planta', () => {
  it('o andar enviado: cada unidade no formato real; os outros andares seguem fatiados', () => {
    const cena = montarCenaDoEspelho({ torres: [torre(coluna(todas()))] });
    expect(cena.motivoSemFormaDaPlanta).toBeNull();
    const doAndar = cena.prismas.filter((p) => p.andar === 1);
    expect(doAndar.map((p) => p.unitId)).toEqual(['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4']);
    expect(doAndar.map((p) => p.anel)).toEqual(QUARTOS.map(aPontos));
    expect(doAndar.every((p) => p.status === 'available' && p.rotulo)).toBe(true);
    // O andar 2 não está na planta: as mesmas fatias da forma simplificada.
    const fatias = (ps: typeof cena.prismas) => ps.filter((p) => p.andar === 2).map((p) => p.anel);
    expect(fatias(cena.prismas)).toEqual(fatias(cena.prismasSimplificados));
  });

  it('a forma simplificada continua na cena, igual à de antes da P3', () => {
    const comPlanta = montarCenaDoEspelho({ torres: [torre(coluna(todas()))] });
    const semPlanta = montarCenaDoEspelho({ torres: [torre(null)] });
    expect(comPlanta.prismasSimplificados).toEqual(semPlanta.prismas);
  });

  it('as áreas comuns do andar entram neutras (sem id, sem status)', () => {
    const cena = montarCenaDoEspelho({ torres: [torre(coluna(todas(), { comunsMm: [retangulo(Q.x0, Q.y1, Q.x1, Q.y1 + 2000)] }))] });
    const neutros = cena.prismas.filter((p) => p.andar === 1 && !p.unitId);
    expect(neutros).toHaveLength(1);
    expect(neutros[0]).toMatchObject({ status: null, rotulo: null });
    expect(contagemPorStatus(cena.prismas).available).toBe(12);
  });

  it('o andar com unidade sem a forma cai inteiro no simplificado, com o aviso', () => {
    const tres = todas().slice(0, 3);
    const cena = montarCenaDoEspelho({ torres: [torre(coluna(tres))] });
    const doAndar = (ps: typeof cena.prismas) => ps.filter((p) => p.andar === 1).map((p) => p.anel);
    expect(doAndar(cena.prismas)).toEqual(doAndar(cena.prismasSimplificados));
    expect(cena.avisos.join(' ')).toMatch(/o Pavimento 1 aparece simplificado — 1 unidade está sem a forma/);
  });

  it('a unidade oculta ocupa o lugar dela no formato real, neutra', () => {
    const planta = coluna(todas());
    const t = torre(null, { planta: plantaDoPredioDaColuna(planta, (id) => (id === 'A-1-2' ? null : id)) });
    const cena = montarCenaDoEspelho({ torres: [t], unidadesOcultas: new Set(['A-1-2']) });
    const doAndar = cena.prismas.filter((p) => p.andar === 1);
    expect(doAndar.filter((p) => p.unitId).map((p) => p.unitId)).toEqual(['A-1-1', 'A-1-3', 'A-1-4']);
    expect(doAndar.find((p) => !p.unitId)!.anel).toEqual(aPontos(QUARTOS[1]));
    expect(cena.torres[0].unidades).toBe(11);
  });

  it('o motivo quando não há a forma: nunca enviada, enviada antes da P3, ou torre sem contorno', () => {
    expect(montarCenaDoEspelho({ torres: [torre(null)] }).motivoSemFormaDaPlanta).toBe(MOTIVO_FORMA_SEM_PLANTA);
    expect(montarCenaDoEspelho({ torres: [torre(coluna([{ unit_id: 'A-1-1' }]))] }).motivoSemFormaDaPlanta).toBe(MOTIVO_FORMA_PLANTA_ANTIGA);
    const esquematica = montarCenaDoEspelho({ torres: [torre(coluna(todas()), { contorno: null })] });
    expect(esquematica.motivoSemFormaDaPlanta).toBe(MOTIVO_FORMA_SEM_CONTORNO);
    expect(esquematica.prismas).toEqual(esquematica.prismasSimplificados);
  });
});
