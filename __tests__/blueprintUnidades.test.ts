/**
 * Unidades (18/09/2026, E2.2): composição por etiqueta, área privativa NBR
 * 12721 (eixo + metade externa das paredes externas), geminada/comum/externa,
 * área comum do pavimento, fração ideal, canônico e a ponte com o Planta AI.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  canonicalPayload,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  snapshotHash,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';
import { contornoDasUnidades, deslocarContorno, medirUnidade, quadroDeUnidades, rotuloDaUnidade } from '../utils/blueprintUnidades';
import { andarComDoisAptos } from './fixtures/andarComDoisAptos';

/**
 * Dois apartamentos lado a lado (6 × 6 m de eixo cada) sobre um hall comum
 * (12 × 2 m): externas de 200 mm, internas de 150 mm.
 */
function predio(): { m: BlueprintModel; t: string; a: string; b: string; hall: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800 });
  m = applyBatch(m, [
    w(0, 0, 12000, 0, 200),
    w(12000, 0, 12000, 8000, 200),
    w(12000, 8000, 0, 8000, 200),
    w(0, 8000, 0, 0, 200),
    w(6000, 0, 6000, 6000, 150),
    w(0, 6000, 12000, 6000, 150),
  ]).model;
  const achar = (x: number, y: number) => m.spaces.find((s) => s.ring.some((p) => p.x === x && p.y === y) && s.areaMm2 === (y === 8000 ? 24_000_000 : 36_000_000))!.id;
  const a = achar(0, 0);
  const b = achar(12000, 0);
  const hall = achar(0, 8000);
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: a, name: 'Sala 101' },
    { type: 'NameSpace', spaceId: b, name: 'Sala 102' },
    { type: 'NameSpace', spaceId: hall, name: 'Hall' },
  ]).model;
  return { m, t, a, b, hall };
}

const etiqueta = (m: BlueprintModel, nome: string) => m.labels.find((l) => l.name === nome)!;

describe('kernel: unidade', () => {
  it('AddUnidade com etiquetas; número duplicado recusado; SetUnidadeDoAmbiente transfere; apagar a etiqueta tira o ambiente e a unidade fica', () => {
    const { m, a, b } = predio();
    let x = applyCommand(m, { type: 'AddUnidade', numero: ' 101 ', tipologia: '2 dorm.', labelIds: [etiqueta(m, 'Sala 101').id] }).model;
    expect(x.unidades[0]).toMatchObject({ numero: '101', tipologia: '2 dorm.', pcd: false });
    expect(x.unidades[0].etiquetaUids).toEqual([etiqueta(m, 'Sala 101').uid]);
    expect(() => applyCommand(x, { type: 'AddUnidade', numero: '101' })).toThrow(/Já existe a unidade "101"/);
    x = applyCommand(x, { type: 'AddUnidade', numero: '102', pcd: true }).model;
    // Transfere a Sala 101 para a 102: sai da 101.
    x = applyCommand(x, { type: 'SetUnidadeDoAmbiente', spaceId: a, unidadeId: x.unidades[1].id }).model;
    expect(x.unidades[0].etiquetaUids).toEqual([]);
    expect(x.unidades[1].etiquetaUids).toEqual([etiqueta(m, 'Sala 101').uid]);
    // Tira da unidade (null); ambiente sem etiqueta pede nome.
    x = applyCommand(x, { type: 'SetUnidadeDoAmbiente', spaceId: a, unidadeId: null }).model;
    expect(x.unidades[1].etiquetaUids).toEqual([]);
    const semEtiqueta = applyCommand(m, { type: 'NameSpace', spaceId: b, name: '' }).model;
    expect(() => applyCommand(semEtiqueta, { type: 'SetUnidadeDoAmbiente', spaceId: b, unidadeId: null })).toThrow(/informe o nome/);
    const criada = applyBatch(semEtiqueta, [{ type: 'AddUnidade', numero: '201' }]).model;
    const y = applyCommand(criada, { type: 'SetUnidadeDoAmbiente', spaceId: b, unidadeId: criada.unidades[0].id, nome: 'Quarto' }).model;
    expect(y.labels.find((l) => l.name === 'Quarto')).toBeTruthy();
    expect(y.unidades[0].etiquetaUids).toHaveLength(1);
    // Apagar a etiqueta (renomear para vazio): a unidade fica, vazia.
    const z = applyCommand(y, { type: 'NameSpace', spaceId: b, name: '' }).model;
    expect(z.unidades).toHaveLength(1);
    expect(z.unidades[0].etiquetaUids).toEqual([]);
    // SetUnidadeProps: número, tipologia null, pcd, conjunto de etiquetas; DeleteUnidade.
    const p = applyCommand(x, { type: 'SetUnidadeProps', unidadeId: x.unidades[0].id, numero: '103', tipologia: null, pcd: true, labelIds: [etiqueta(m, 'Sala 102').id, etiqueta(m, 'Hall').id] }).model;
    expect(p.unidades[0]).toMatchObject({ numero: '103', tipologia: null, pcd: true });
    expect(p.unidades[0].etiquetaUids).toHaveLength(2);
    expect(() => applyCommand(p, { type: 'SetUnidadeProps', unidadeId: p.unidades[0].id, numero: '102' })).toThrow(/Já existe/);
    expect(applyCommand(p, { type: 'DeleteUnidade', unidadeId: p.unidades[0].id }).model.unidades).toHaveLength(1);
  });

  it('canônico: `unidades` por número, etiquetas por índice; ida e volta byte a byte; sem unidade a chave some', () => {
    const { m } = predio();
    expect(parseCanonicalPayload(canonicalPayload(m)).unidades).toBeUndefined(); // a identidade (fora do hash) lista `[]`
    const x = applyBatch(m, [
      { type: 'AddUnidade', numero: '102', labelIds: [etiqueta(m, 'Sala 102').id] },
      { type: 'AddUnidade', numero: '101', tipologia: 'Studio', pcd: true, labelIds: [etiqueta(m, 'Sala 101').id] },
    ]).model;
    const json = canonicalPayload(x);
    const payload = parseCanonicalPayload(json);
    expect(payload.unidades!.map((u) => u.numero)).toEqual(['101', '102']);
    expect(payload.unidades![0]).toEqual({ numero: '101', tipologia: 'Studio', pcd: true, etiquetas: [payload.labels.findIndex((l) => l.name === 'Sala 101')] });
    const volta = modelFromCanonicalPayload(payload);
    expect(canonicalPayload(volta)).toBe(json);
    expect(volta.unidades.find((u) => u.numero === '101')!.etiquetaUids).toEqual([volta.labels.find((l) => l.name === 'Sala 101')!.uid]);
    expect(snapshotHash(volta)).toBe(snapshotHash(x));
    expect(snapshotHash(x)).not.toBe(snapshotHash(m));
  });
});

describe('medidas', () => {
  it('privativa = eixo + metade externa das externas; lados classificados; geminada marcada; comum e fração ideal', () => {
    const { m } = predio();
    const x = applyBatch(m, [
      { type: 'AddUnidade', numero: '101', labelIds: [etiqueta(m, 'Sala 101').id] },
      { type: 'AddUnidade', numero: '102', labelIds: [etiqueta(m, 'Sala 102').id] },
    ]).model;
    const q = quadroDeUnidades(x);
    const u101 = q.unidades.find((u) => u.numero === '101')!;
    expect(u101.areaDeEixoMm2).toBe(36_000_000);
    // Dois lados externos de 6 m × 200 mm / 2 = 600.000 mm² cada, mais o lado do HALL (área comum, 05/12/2026):
    // 6 m × 150 mm / 2 = 450.000 — a parede do corredor entra inteira, como a fachada.
    expect(u101.areaDasParedesExternasMm2).toBe(1_650_000);
    expect(u101.areaPrivativaMm2).toBe(37_650_000);
    expect(u101.paredes.map((p) => p.lado).sort()).toEqual(['COMUM', 'EXTERNA', 'EXTERNA', 'GEMINADA']);
    expect(u101.geminadaCom).toEqual([q.unidades.find((u) => u.numero === '102')!.id]);
    expect(u101.fracaoIdeal).toBeCloseTo(0.5, 9);
    expect(q.paredesGeminadas.size).toBe(1);
    const meio = x.walls.find((w) => w.a.x === 6000 && w.b.x === 6000)!;
    expect(q.paredesGeminadas.has(meio.id)).toBe(true);
    // Pavimento: construída pela face externa = 12,2 × 8,2 m; comum = construída − 2 × 37,65.
    const pav = q.pavimentos[0];
    expect(pav.areaConstruidaMm2).toBe(12_200 * 8_200);
    expect(pav.unidades).toBe(2);
    expect(pav.areaPrivativaMm2).toBe(75_300_000);
    expect(pav.areaComumMm2).toBe(12_200 * 8_200 - 75_300_000);
    expect(q.totalPrivativaMm2).toBe(75_300_000);
  });

  it('dois ambientes na MESMA unidade: a parede entre eles é INTERNA e a privativa soma os dois; o hall na unidade vira privativo', () => {
    const { m } = predio();
    const x = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [etiqueta(m, 'Sala 101').id, etiqueta(m, 'Sala 102').id] }).model;
    const med = medirUnidade(x, x.unidades[0]);
    expect(med.paredes.filter((p) => p.lado === 'INTERNA')).toHaveLength(2); // o mesmo trecho visto dos dois ambientes
    expect(med.paredes.some((p) => p.lado === 'GEMINADA')).toBe(false);
    // Eixo 72 m² + externas: 2 × (6 m baixo) + 2 × (6 m lateral) = 24 m × 0,1 = 2,4 m²; + a parede do hall
    // (área comum, entra inteira): 12 m × 0,075 = 0,9 m².
    expect(med.areaPrivativaMm2).toBe(72_000_000 + 2_400_000 + 900_000);
    expect(med.levelIds).toHaveLength(1);
    expect(rotuloDaUnidade({ numero: '101', tipologia: '3 dorm.', pcd: true })).toBe('Un. 101 · 3 dorm. · PCD');
    expect(rotuloDaUnidade({ numero: '101', tipologia: '3 dorm.', pcd: false }, true)).toBe('Un. 101');
  });
});

// Revisão de 07/12/2026 (bug antigo): a parede SOLTA dentro do apartamento (meia-parede de cozinha americana) — o anel
// a percorre ida e volta, e cada passagem somava meia espessura como EXTERNA: área privativa e fração ideal a mais.
describe('medirUnidade · parede solta dentro da unidade', () => {
  it('não soma área externa: a privativa é a mesma com e sem a meia-parede', () => {
    const { m, t } = predio();
    const sem = applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [etiqueta(m, 'Sala 101').id] }).model;
    const com = applyCommand(sem, { type: 'AddWall', levelId: t, a: point(3000, 0), b: point(3000, 3000), thicknessMm: 150, heightMm: 2800 }).model;
    expect(medirUnidade(com, com.unidades[0]).areaPrivativaMm2).toBe(medirUnidade(sem, sem.unidades[0]).areaPrivativaMm2);
    // A meia-parede parte o lado de baixo em dois trechos: o comprimento EXTERNO é o mesmo.
    const externo = (x: typeof sem) => medirUnidade(x, x.unidades[0]).paredes.filter((p) => p.lado === 'EXTERNA').reduce((t, p) => t + p.comprimentoMm, 0);
    expect(externo(com)).toBe(externo(sem));
  });
});

/**
 * CONTORNO DAS UNIDADES (07/12/2026). Pedido: *"Uma linha tracejada divide as paredes quando essa parede divide duas
 * unidades. Continue o tracejado fechando cada unidade por inteiro para verificação visual."* — o contorno de cada
 * unidade no eixo das paredes: os lados dos ambientes dela cujo outro lado NÃO é da mesma unidade.
 */
describe('contornoDasUnidades', () => {
  const comprimento = (s: { a: { x: number; y: number }; b: { x: number; y: number } }) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  /** O andar de teste com 101 = Sala A + Dorm A e 102 = Sala B + Dorm B; o corredor fica sem unidade. */
  function comDuasUnidades(divisao: 'APTOS' | 'MEIO' = 'APTOS') {
    const { m: m0, levelId, id } = andarComDoisAptos();
    let m = applyBatch(m0, [
      { type: 'AddUnidade', numero: '101' },
      { type: 'AddUnidade', numero: '102' },
    ]).model;
    const [u1, u2] = m.unidades.map((u) => u.id);
    const de = divisao === 'APTOS' ? { [u1]: ['Sala A', 'Dorm A'], [u2]: ['Sala B', 'Dorm B'] } : { [u1]: ['Sala A'], [u2]: ['Dorm A'] };
    for (const [u, nomes] of Object.entries(de)) for (const n of nomes) m = applyCommand(m, { type: 'SetUnidadeDoAmbiente', spaceId: id(n), unidadeId: u }).model;
    return { m, levelId, u1, u2 };
  }

  it('fecha cada unidade por inteiro: o perímetro do apartamento, sem a parede de dentro', () => {
    const { m, levelId, u1 } = comDuasUnidades();
    const doU1 = contornoDasUnidades(m, levelId).filter((s) => s.unidades.includes(u1));
    expect(Math.round(doU1.reduce((t, s) => t + comprimento(s), 0))).toBe(2 * (12000 + 3000));
    // A parede entre Sala A e Dorm A (x = 6000, y 0..3000) é de dentro da 101: sem tracejado.
    expect(doU1.some((s) => s.a.x === 6000 && s.b.x === 6000 && Math.max(s.a.y, s.b.y) <= 3000)).toBe(false);
  });

  it('a parede entre duas unidades sai UMA vez, das duas', () => {
    const { m, levelId, u1, u2 } = comDuasUnidades('MEIO');
    const naDivisa = contornoDasUnidades(m, levelId).filter((s) => s.a.x === 6000 && s.b.x === 6000);
    expect(naDivisa).toHaveLength(1);
    expect(naDivisa[0].unidades.sort()).toEqual([u1, u2].sort());
  });

  it('ambiente sem unidade não tem contorno; outro pavimento não entra', () => {
    const { m, levelId } = comDuasUnidades();
    const todos = contornoDasUnidades(m, levelId);
    // O corredor (y 3000..4500) só aparece onde encosta numa unidade: nenhum lado dele "por dentro" (x = 0 e x = 12000).
    expect(todos.some((s) => s.a.x === s.b.x && Math.min(s.a.y, s.b.y) >= 3000 && Math.max(s.a.y, s.b.y) <= 4500)).toBe(false);
    expect(contornoDasUnidades(m, 'outro_pavimento')).toEqual([]);
  });

  it('separador (linha sem parede) dentro da mesma unidade não aparece', () => {
    const { m: m0, levelId, u1 } = comDuasUnidades();
    const antes = contornoDasUnidades(m0, levelId).filter((s) => s.unidades.includes(u1)).length;
    // Em x = 2000 (a etiqueta da Sala A fica no centro, x = 3000): a parte da esquerda nasce sem etiqueta.
    const m1 = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    const semEtiqueta = m1.spaces.find((s) => s.levelId === levelId && !s.labelUid && s.ring.every((p) => p.x <= 2000 && p.y <= 3000))!;
    const m = applyCommand(m1, { type: 'SetUnidadeDoAmbiente', spaceId: semEtiqueta.id, unidadeId: u1, nome: 'Sala A2' }).model;
    const depois = contornoDasUnidades(m, levelId).filter((s) => s.unidades.includes(u1));
    expect(depois.some((s) => s.a.x === 2000 && s.b.x === 2000)).toBe(false);
    expect(Math.round(depois.reduce((t, s) => t + comprimento(s), 0))).toBe(2 * (12000 + 3000));
    expect(depois.length).toBeGreaterThanOrEqual(antes);
  });

  // Revisão de 07/12/2026: a parede SOLTA dentro do apartamento (cozinha americana) — o anel a percorre ida e volta.
  it('parede solta dentro da unidade não vira contorno', () => {
    const { m: m0, levelId, u1 } = comDuasUnidades();
    const m = applyCommand(m0, { type: 'AddWall', levelId, a: point(2000, 0), b: point(2000, 2000), thicknessMm: 150, heightMm: 2800 }).model;
    const doU1 = contornoDasUnidades(m, levelId).filter((s) => s.unidades.includes(u1));
    expect(doU1.some((s) => s.a.x === 2000 && s.b.x === 2000)).toBe(false);
    expect(Math.round(doU1.reduce((t, s) => t + comprimento(s), 0))).toBe(2 * (12000 + 3000));
  });
});

/**
 * Pendente de 07/12/2026: durante o arraste a parede se mexia e o tracejado da unidade ficava no lugar antigo (o
 * contorno sai do modelo, que só muda ao soltar). O trecho apoiado numa peça arrastada vai junto com ela.
 */
describe('deslocarContorno · o tracejado acompanha o arraste', () => {
  const pecas = [
    { id: 'w1', a: { x: 0, y: 0 }, b: { x: 3000, y: 0 } },
    { id: 'w2', a: { x: 3000, y: 0 }, b: { x: 3000, y: 3000 } },
    { id: 'w3', a: { x: 0, y: 3000 }, b: { x: 3000, y: 3000 } },
  ];
  const destinos = new Map([
    ['w1', { a: { x: 0, y: 500 }, b: { x: 3000, y: 500 } }],
    ['w2', { a: { x: 3000, y: 500 }, b: { x: 3000, y: 3000 } }],
  ]);
  const t = (ax: number, ay: number, bx: number, by: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, unidades: ['u1'] });

  it('o trecho na parede arrastada anda com ela; o da vizinha estica pela ponta que mexeu; o resto fica', () => {
    const r = deslocarContorno([t(1000, 0, 2000, 0), t(3000, 0, 3000, 3000), t(0, 3000, 3000, 3000)], pecas, destinos);
    expect(r[0]).toMatchObject({ a: { x: 1000, y: 500 }, b: { x: 2000, y: 500 }, unidades: ['u1'] });
    expect(r[1]).toMatchObject({ a: { x: 3000, y: 500 }, b: { x: 3000, y: 3000 } });
    expect(r[2]).toMatchObject({ a: { x: 0, y: 3000 }, b: { x: 3000, y: 3000 } });
  });

  // Revisão de 07/12/2026: pela fração, o ponto do meio da vizinha deslizava junto (o T em y = 1500 saía do lugar).
  it('na vizinha esticada, o ponto que não está na ponta que mexeu fica onde está', () => {
    const r = deslocarContorno([t(3000, 0, 3000, 1500), t(3000, 1500, 3000, 3000)], pecas, destinos);
    expect(r[0]).toMatchObject({ a: { x: 3000, y: 500 }, b: { x: 3000, y: 1500 } });
    expect(r[1]).toMatchObject({ a: { x: 3000, y: 1500 }, b: { x: 3000, y: 3000 } });
  });

  it('sem arraste devolve o mesmo contorno', () => {
    const c = [t(1000, 0, 2000, 0)];
    expect(deslocarContorno(c, pecas, new Map())).toBe(c);
  });
});
