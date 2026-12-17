/**
 * O levantamento da planta por nível (14/12/2026, F1.1) — `utils/blueprintLevantamento.ts`. Plano:
 * docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Dados sintéticos: duas torres COLADAS desenhadas num
 * pavimento só (como o caso que motivou o pedido) e o andar de cima copiado do tipo.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { MEDIDAS, medir } from '../utils/blueprintBudget';
import { NIVEIS_DO_LEVANTAMENTO, compactarLevantamento, expandirLevantamento, levantamentoDaVersao, somarPorNivel, type Levantamento, type VinculosDoLevantamento } from '../utils/blueprintLevantamento';
import type { TorreDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import { unidadeNoPavimento } from '../utils/blueprintUnidadesDoPredio';

/**
 * Térreo: caixa 8 × 4 m dividida ao meio — Sala A (unidade 101, Torre A) e Sala B (unidade 201, Torre B) —, uma porta
 * na fachada da A, um pilar dentro da A e um tubo de água fria. "Pavimento 1": cópia viva do Térreo.
 */
function predio(): { m: BlueprintModel; t0: string; t1: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t0 = m.levels[0].id;
  const paredes: Command[] = [
    [0, 0, 8000, 0],
    [8000, 0, 8000, 4000],
    [8000, 4000, 0, 4000],
    [0, 4000, 0, 0],
    [4000, 0, 4000, 4000],
  ].map(([ax, ay, bx, by]) => ({ type: 'AddWall', levelId: t0, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 }));
  m = applyBatch(m, paredes).model;
  const lado = (esq: boolean) => m.spaces.find((s) => s.levelId === t0 && s.ring.every((p) => (esq ? p.x <= 4000 : p.x >= 4000)))!;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: lado(true).id, name: 'Sala A' },
    { type: 'NameSpace', spaceId: lado(false).id, name: 'Sala B' },
  ]).model;
  const lbl = (nome: string) => m.labels.find((l) => l.uid === m.spaces.find((s) => s.name === nome)!.labelUid)!.id;
  const fachadaA = m.walls.find((w) => w.a.y === 0 && w.b.y === 0)!.id;
  m = applyBatch(m, [
    { type: 'AddUnidade', numero: '101', labelIds: [lbl('Sala A')] },
    { type: 'AddUnidade', numero: '201', labelIds: [lbl('Sala B')] },
    { type: 'AddOpening', wallId: fachadaA, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 },
    { type: 'AddStructural', levelId: t0, kind: 'PILAR', pontos: [point(1000, 1000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, baseMm: 0 } as Command,
    { type: 'AddTrecho', levelId: t0, disciplina: 'AGUA_FRIA', a: point(500, 500), b: point(3500, 500), cotaAMm: 300, cotaBMm: 300, bitolaMm: 25 } as Command,
  ]).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t0 }).model;
  const t1 = m.levels.find((l) => l.name === 'Pavimento 1')!.id;
  return { m, t0, t1 };
}

const torre = (torreId: string, nome: string, andares: [number, string][] = []): TorreDosVinculos => ({
  torreId,
  nome,
  andaresDoCadastro: [],
  vinculos: new Map(andares),
  ambientes: new Set(),
});

/** As unidades das duas torres ligadas ao Comercial — a do tipo e a da cópia (chave própria do andar copiado). */
function vinculosDasUnidades(m: BlueprintModel): Map<string, string> {
  const out = new Map<string, string>();
  for (const l of m.levels)
    for (const u of m.unidades ?? []) {
      const r = unidadeNoPavimento(m, u.id, l.id);
      if (r) out.set(r.chave, u.numero === '101' ? 'A' : 'B');
    }
  return out;
}

const { m, t0, t1 } = predio();
const quant = computeQuantities(m);
const uid = (levelId: string) => m.levels.find((l) => l.id === levelId)!.uid;
const VINCULOS: VinculosDoLevantamento = { torres: [torre('A', 'Torre A'), torre('B', 'Torre B')], torreDaUnidade: vinculosDasUnidades(m) };
const lev = levantamentoDaVersao(m, quant, VINCULOS);
const medida = (l: Levantamento, id: string) => l.medidas.find((x) => x.medida === id)!;
const doNivel = (l: Levantamento, nivel: (typeof NIVEIS_DO_LEVANTAMENTO)[number], id: string) => somarPorNivel(l, nivel).get(id) ?? new Map();

describe('levantamentoDaVersao — cada nível soma o Global', () => {
  it('em todas as medidas e nos 5 níveis, a soma pela chave do nível é o total do envio de hoje', () => {
    const comValor = MEDIDAS.filter((d) => medir(quant, d.id, []).length > 0);
    expect(comValor.length).toBeGreaterThan(10);
    for (const d of comValor) {
      const global = medir(quant, d.id, []).reduce((s, v) => s + v.valor, 0);
      expect(medida(lev, d.id).total).toBeCloseTo(global, 6);
      for (const nivel of NIVEIS_DO_LEVANTAMENTO) {
        const total = [...doNivel(lev, nivel, d.id).values()].reduce((s, v) => s + v, 0);
        expect(total, `${d.id} em ${nivel}`).toBeCloseTo(global, 6);
      }
    }
  });

  it('o andar copiado do tipo entra: área de piso igual nos dois pavimentos, unidades com a chave da cópia', () => {
    const porPavimento = doNivel(lev, 'PAVIMENTO', 'AREA_PISO');
    expect(porPavimento.get(uid(t0))).toBeGreaterThan(0);
    expect(porPavimento.get(uid(t1))).toBeCloseTo(porPavimento.get(uid(t0))!, 6);
    expect(lev.unidades.map((u) => u.pavimento).sort()).toEqual([uid(t0), uid(t0), uid(t1), uid(t1)].sort());
    expect(lev.unidades.filter((u) => u.pavimento === uid(t1)).every((u) => u.chave.endsWith(`:${uid(t1)}`))).toBe(true);
  });
});

describe('levantamentoDaVersao — o nível mais fino de cada medida', () => {
  it('ambiente: chega ao ambiente; cada sala na torre da unidade, nos dois pavimentos', () => {
    expect(medida(lev, 'AREA_PISO')).toMatchObject({ nivel: 'AMBIENTE', motivo: null });
    const porTorre = doNivel(lev, 'TORRE', 'AREA_PISO');
    // A Sala A tem a soleira da porta a mais; cada torre leva a sala dela, nos dois pavimentos.
    const salas = (nome: string) => quant.ambientes.filter((a) => a.nome === nome).reduce((s, a) => s + a.areaPisoM2, 0);
    expect(porTorre.get('A')).toBeCloseTo(salas('Sala A'), 6);
    expect(porTorre.get('B')).toBeCloseTo(salas('Sala B'), 6);
    expect(porTorre.get(null) ?? 0).toBe(0);
    expect(doNivel(lev, 'UNIDADE', 'AREA_PISO').size).toBe(4);
    expect(lev.linhas.filter((l) => l.medida === 'AREA_PISO').every((l) => l.motivoDaTorre === 'UNIDADE')).toBe(true);
  });

  it('parede: chega ao pavimento; a parede entre as torres fica meio a meio (divisa)', () => {
    expect(medida(lev, 'COMPRIMENTO_PAREDE').nivel).toBe('PAVIMENTO');
    expect(medida(lev, 'COMPRIMENTO_PAREDE').motivo).toMatch(/não é de um ambiente/);
    const doMeio = new Set(m.walls.filter((w) => w.a.x === 4000 && w.b.x === 4000).map((w) => w.uid));
    const divisas = lev.linhas.filter((l) => l.medida === 'COMPRIMENTO_PAREDE' && doMeio.has(l.ref));
    expect(divisas).toHaveLength(2);
    expect(divisas.every((l) => l.motivoDaTorre === 'DIVISA')).toBe(true);
    expect(divisas[0].torres).toEqual([
      { torreId: 'A', fracao: 0.5 },
      { torreId: 'B', fracao: 0.5 },
    ]);
  });

  it('pilar e porta: a torre pelo ambiente em que estão (o pilar) e pela parede (a porta, na fachada da A)', () => {
    const pilares = lev.linhas.filter((l) => l.medida === 'CONTAGEM_PILARES');
    expect(pilares).toHaveLength(2);
    expect(pilares.every((l) => l.torres.length === 1 && l.torres[0].torreId === 'A')).toBe(true);
    const portas = lev.linhas.filter((l) => l.medida === 'CONTAGEM_PORTAS');
    expect(portas.length).toBeGreaterThan(0);
    expect(portas.every((l) => l.torres[0]?.torreId === 'A')).toBe(true);
  });

  it('agregada (tubo por bitola, área construída): recalculada por pavimento, sem torre no pavimento compartilhado', () => {
    expect(medida(lev, 'COMPRIMENTO_TUBO_AGUA_FRIA')).toMatchObject({ nivel: 'PAVIMENTO' });
    const tubos = lev.linhas.filter((l) => l.medida === 'COMPRIMENTO_TUBO_AGUA_FRIA');
    expect(tubos.map((l) => l.pavimento)).toEqual([uid(t0)]);
    expect(tubos[0].torres).toEqual([]);
    const construida = lev.linhas.filter((l) => l.medida === 'AREA_CONSTRUIDA');
    expect(construida.map((l) => l.pavimento)).toEqual([uid(t0), uid(t1)]);
  });

  it('do terreno (terraplenagem): fica no Global, com o motivo', () => {
    const terraplenagem = { base: 'LOTE', cotaPlatoM: 100, versaoDaTopografia: 1, corteM3: 12, aterroM3: 3, muros: [] };
    const l = levantamentoDaVersao(m, quant, VINCULOS, { terraplenagem });
    expect(medida(l, 'VOLUME_CORTE')).toMatchObject({ nivel: 'GLOBAL', total: 12 });
    expect(medida(l, 'VOLUME_CORTE').motivo).toMatch(/terreno/);
    expect(l.linhas.filter((x) => x.medida === 'VOLUME_CORTE').every((x) => x.pavimento === null)).toBe(true);
  });

  it('medida sem nada no desenho: Global, "nada desta medida"', () => {
    expect(medida(lev, 'AREA_TELHADO')).toMatchObject({ nivel: 'GLOBAL', total: 0, motivo: 'Nada desta medida no desenho.' });
  });
});

describe('levantamentoDaVersao — os vínculos com o Empreendimento', () => {
  it('pavimento de uma torre só: a parte da OUTRA torre fica de fora; a parede da divisa entra pela metade', () => {
    // 17/12/2026: "Torre A · Pavimento 1 e Torre B · Pavimento 1 continuam separados … A parte bloqueada fica de fora."
    // O Térreo ligado só à Torre A, com a Sala B (201, Torre B) desenhada nele: a Sala B é da Torre B — fica no pavimento DELA.
    const l = levantamentoDaVersao(m, quant, { ...VINCULOS, torres: [torre('A', 'Torre A', [[1, uid(t0)]]), torre('B', 'Torre B')] });
    const doTerreo = l.linhas.filter((x) => x.pavimento === uid(t0));
    expect(doTerreo.length).toBeGreaterThan(0);
    // Nada da Torre B no pavimento da A: nem a Sala B, nem o que está dentro dela.
    expect(doTerreo.every((x) => x.torres.length === 1 && x.torres[0].torreId === 'A' && x.torres[0].fracao === 1)).toBe(true);
    const chave201 = [...VINCULOS.torreDaUnidade.entries()].filter(([, t]) => t === 'B').map(([c]) => c);
    expect(doTerreo.some((x) => x.unidade && chave201.includes(x.unidade))).toBe(false);
    expect(doTerreo.some((x) => x.ambiente && x.rotulo === 'Sala B')).toBe(false);
    // A Sala A e o pilar dentro dela: Torre A, inteiros.
    expect(doTerreo.some((x) => x.ambiente && x.rotulo === 'Sala A' && x.motivoDaTorre === 'UNIDADE')).toBe(true);
    // A parede do meio (Sala A | Sala B): metade no pavimento da A.
    const meio = m.walls.find((w) => w.levelId === t0 && w.a.x === 4000 && w.b.x === 4000)!;
    const inteiro = lev.linhas.filter((x) => x.ref === meio.uid && x.pavimento === uid(t0));
    const metade = doTerreo.filter((x) => x.ref === meio.uid);
    expect(metade.length).toBeGreaterThan(0);
    for (const x of metade) expect(x.valor).toBeCloseTo(inteiro.find((y) => y.medida === x.medida)!.valor / 2, 6);
    // O total de cada medida é o que ficou nas linhas (cada nível continua somando o Global).
    for (const d of l.medidas.filter((x) => x.nivel !== 'GLOBAL')) {
      const soma = l.linhas.filter((x) => x.medida === d.medida).reduce((t, x) => t + x.valor, 0);
      expect(d.total, d.medida).toBeCloseTo(soma, 5);
    }
    expect(l.pavimentos.find((p) => p.uid === uid(t0))!.situacao).toMatchObject({ tipo: 'TORRE', torreId: 'A' });
  });

  it('sem Empreendimento: o nível Torre diz por quê, e tudo cai em "sem torre"', () => {
    const l = levantamentoDaVersao(m, quant, { torres: [], torreDaUnidade: new Map() });
    expect(l.motivoSemTorre).toMatch(/Empreendimento/);
    expect([...doNivel(l, 'TORRE', 'AREA_PISO').keys()]).toEqual([null]);
  });
});

describe('o formato gravado (F1.2)', () => {
  it('compactar e expandir devolvem o mesmo levantamento, e o gravado é menor', () => {
    const terraplenagem = { base: 'LOTE', cotaPlatoM: 100, versaoDaTopografia: 1, corteM3: 12, aterroM3: 3, muros: [] };
    const l = levantamentoDaVersao(m, quant, VINCULOS, { terraplenagem });
    const gravado = compactarLevantamento(l);
    expect(expandirLevantamento(JSON.parse(JSON.stringify(gravado)))).toEqual(l);
    expect(JSON.stringify(gravado).length).toBeLessThan(JSON.stringify(l).length * 0.7);
  });
});
