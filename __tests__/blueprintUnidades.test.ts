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
import { areasComParedesDoPavimento, contornoDasUnidades, deslocarContorno, medirUnidade, quadroDeUnidades, rotuloDaUnidade, tracadoDoContorno } from '../utils/blueprintUnidades';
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

  // Tela Ambientes (07/12/2026): "área total levando em conta as áreas das paredes e soleiras" na linha de cada unidade.
  it('áreas com paredes do pavimento: a privativa de cada unidade e a comum fecham a construída', () => {
    const { m } = predio();
    const x = applyBatch(m, [
      { type: 'AddUnidade', numero: '101', labelIds: [etiqueta(m, 'Sala 101').id] },
      { type: 'AddUnidade', numero: '102', labelIds: [etiqueta(m, 'Sala 102').id] },
    ]).model;
    const a = areasComParedesDoPavimento(x, x.levels[0].id);
    const id = (n: string) => x.unidades.find((u) => u.numero === n)!.id;
    expect(a.construidaMm2).toBe(12_200 * 8_200);
    expect(a.porUnidade.get(id('101'))).toBe(37_650_000);
    expect(a.porUnidade.get(id('102'))).toBe(37_650_000);
    expect(a.comumMm2).toBe(12_200 * 8_200 - 75_300_000);
    expect(areasComParedesDoPavimento(x, 'lvl_nao_existe')).toEqual({ construidaMm2: 0, porUnidade: new Map(), comumMm2: 0 });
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
    const naDivisa = contornoDasUnidades(m, levelId).filter((s) => s.a.x === 6000 && s.b.x === 6000 && Math.max(s.a.y, s.b.y) <= 3000);
    expect(naDivisa).toHaveLength(1);
    expect(naDivisa[0].unidades.sort()).toEqual([u1, u2].sort());
  });

  it('ambiente sem etiqueta não tem contorno próprio; outro pavimento não entra', () => {
    const { m: m0, levelId, u1 } = comDuasUnidades();
    // Um separador no meio da Sala A: a parte da esquerda nasce sem etiqueta (nem unidade, nem área comum).
    const m = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    const grupos = new Set(contornoDasUnidades(m, levelId).flatMap((s) => s.unidades));
    const corredor = m.spaces.find((s) => s.name === 'Corredor')!;
    expect([...grupos].sort()).toEqual([u1, m.unidades[1].id, `comum:${corredor.labelUid}`].sort());
    expect(contornoDasUnidades(m, 'outro_pavimento')).toEqual([]);
  });

  // Ponto 3 de 07/12/2026: *"a linha tracejada que separa as unidades também deve separar as áreas comuns"* — decisão:
  // cada área comum (ambiente com nome e sem unidade) com contorno próprio.
  it('a área comum (corredor) fecha o próprio contorno; o lado com a unidade é a MESMA linha da unidade', () => {
    const { m, levelId, u1, u2 } = comDuasUnidades();
    const corredor = m.spaces.find((s) => s.name === 'Corredor')!;
    const grupo = `comum:${corredor.labelUid}`;
    const doCorredor = contornoDasUnidades(m, levelId).filter((s) => s.unidades.includes(grupo));
    expect(Math.round(doCorredor.reduce((t, s) => t + comprimento(s), 0))).toBe(2 * (12000 + 1500));
    // y = 3000 (101 embaixo) e y = 4500 (102 em cima): um trecho só, das duas, na face do lado do corredor.
    for (const [y, u, face] of [[3000, u1, 3075], [4500, u2, 4425]] as const) {
      const lado = doCorredor.filter((s) => s.a.y === y && s.b.y === y);
      expect(lado.every((s) => s.unidades.includes(u))).toBe(true);
      const pecas = tracadoDoContorno(lado);
      expect(pecas.every((p) => Math.round(p.a.y) === face && Math.round(p.b.y) === face)).toBe(true);
    }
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
 * 07/12/2026 — *"a parede que não divide com outra unidade também está passando pelo meio e não pela face externa"*:
 * entre duas unidades o tracejado fica no EIXO; contra a fachada e a área comum ele vai para a FACE DE FORA (a parede
 * entra inteira na unidade — a mesma regra da privativa em `medirUnidade`). Paredes do andar de teste: 150 mm.
 */
describe('contorno pela face de fora da fachada e da área comum', () => {
  function comUnidades(de: Record<string, string[]>) {
    const { m: m0, levelId, id } = andarComDoisAptos();
    let m = applyBatch(m0, Object.keys(de).map((numero) => ({ type: 'AddUnidade', numero }) as Command)).model;
    for (const [numero, nomes] of Object.entries(de)) {
      const u = m.unidades.find((x) => x.numero === numero)!.id;
      for (const n of nomes) m = applyCommand(m, { type: 'SetUnidadeDoAmbiente', spaceId: id(n), unidadeId: u }).model;
    }
    return { m, levelId, u: (numero: string) => m.unidades.find((x) => x.numero === numero)!.id };
  }
  const caixa = (pecas: { a: { x: number; y: number }; b: { x: number; y: number } }[]) => {
    const xs = pecas.flatMap((p) => [p.a.x, p.b.x]);
    const ys = pecas.flatMap((p) => [p.a.y, p.b.y]);
    return { minX: Math.round(Math.min(...xs)), maxX: Math.round(Math.max(...xs)), minY: Math.round(Math.min(...ys)), maxY: Math.round(Math.max(...ys)) };
  };

  // Print de 08/12/2026: o guarda-corpo da varanda alinhado à fachada (200 mm) — o tracejado corria no EIXO dele e dava um
  // degrau até a face de fora da parede que continua embaixo. O guarda-corpo com espessura conta como a parede.
  it('guarda-corpo na linha da fachada: o tracejado corre na face de fora dele, alinhado com a parede que continua', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number, e: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800 });
    m = applyBatch(m, [
      w(0, 0, 0, 3000, 200), // fachada do quarto
      w(0, 0, 2000, 0, 200),
      w(2000, 0, 2000, 6000, 150),
      w(0, 3000, 2000, 3000, 150), // a do T: sai da fachada para dentro
      w(0, 6000, 2000, 6000, 200),
      { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 3000), point(0, 6000)], espessuraMm: 200 },
    ]).model;
    const [quarto, varanda] = [...m.spaces].sort((p, q) => Math.min(...p.ring.map((r) => r.y)) - Math.min(...q.ring.map((r) => r.y)));
    m = applyBatch(m, [
      { type: 'NameSpace', spaceId: quarto.id, name: 'Quarto' },
      { type: 'NameSpace', spaceId: varanda.id, name: 'Varanda' },
      { type: 'AddUnidade', numero: '101' },
    ]).model;
    const u = m.unidades[0].id;
    for (const nome of ['Quarto', 'Varanda']) m = applyCommand(m, { type: 'SetUnidadeDoAmbiente', spaceId: m.spaces.find((s) => s.name === nome)!.id, unidadeId: u }).model;
    const tracado = tracadoDoContorno(contornoDasUnidades(m, t));
    const daEsquerda = tracado.filter((p) => Math.round(p.a.x) === Math.round(p.b.x) && Math.max(p.a.x, p.b.x) < 500);
    expect(daEsquerda.map((p) => Math.round(p.a.x))).toEqual(daEsquerda.map(() => -100));
    expect(caixa(tracado)).toEqual({ minX: -100, maxX: 2075, minY: -100, maxY: 6100 });
  });

  it('fachada e corredor: o apartamento fecha pela face de fora (meia parede além do eixo), cantos emendados', () => {
    const { m, levelId, u } = comUnidades({ '101': ['Sala A', 'Dorm A'] });
    const trechos = contornoDasUnidades(m, levelId).filter((t) => t.unidades.includes(u('101')));
    const tracado = tracadoDoContorno(trechos);
    expect(caixa(tracado)).toEqual({ minX: -75, maxX: 12075, minY: -75, maxY: 3075 });
    // Fechado: cada ponta encontra outra ponta (sem degrau nem sobra no canto).
    const chave = (p: { x: number; y: number }) => `${Math.round(p.x)},${Math.round(p.y)}`;
    const contagem = new Map<string, number>();
    for (const t of tracado) for (const p of [t.a, t.b]) contagem.set(chave(p), (contagem.get(chave(p)) ?? 0) + 1);
    expect([...contagem.values()].every((n) => n % 2 === 0)).toBe(true);
    const total = tracado.reduce((soma, t) => soma + Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y), 0);
    expect(Math.round(total)).toBe(2 * (12150 + 3150));
  });

  it('entre duas unidades fica no eixo, e o eixo vai até a face de fora da fachada e do corredor', () => {
    const { m, levelId } = comUnidades({ '101': ['Sala A'], '102': ['Dorm A'] });
    const trechos = contornoDasUnidades(m, levelId);
    const divisa = trechos.filter((t) => t.a.x === 6000 && t.b.x === 6000 && Math.max(t.a.y, t.b.y) <= 3000);
    expect(divisa).toHaveLength(1);
    expect(divisa[0].foraMm ?? 0).toBe(0);
    const tracado = tracadoDoContorno(trechos).filter((t) => Math.round(t.a.x) === 6000 && Math.round(t.b.x) === 6000 && Math.max(t.a.y, t.b.y) < 3500);
    expect(tracado).toHaveLength(1);
    expect([Math.round(tracado[0].a.y), Math.round(tracado[0].b.y)].sort((p, q) => p - q)).toEqual([-75, 3075]);
  });

  it('cômodo sem unidade do outro lado conta como área comum (face de fora), como na privativa', () => {
    const { m, levelId, u } = comUnidades({ '101': ['Sala A'] });
    const tracado = tracadoDoContorno(contornoDasUnidades(m, levelId).filter((t) => t.unidades.includes(u('101'))));
    expect(caixa(tracado)).toEqual({ minX: -75, maxX: 6075, minY: -75, maxY: 3075 });
  });

  it('duas áreas comuns vizinhas: a linha entre elas fica no eixo; na fachada, na face de fora', () => {
    // Ninguém com unidade: Sala A e Dorm A são duas áreas comuns, parede de 150 em x = 6000 entre elas.
    const { m, levelId } = comUnidades({});
    const salaA = m.spaces.find((s) => s.name === 'Sala A')!;
    const trechos = contornoDasUnidades(m, levelId);
    const divisa = trechos.filter((t) => t.a.x === 6000 && t.b.x === 6000 && Math.max(t.a.y, t.b.y) <= 3000);
    expect(divisa).toHaveLength(1);
    expect(divisa[0].foraMm ?? 0).toBe(0);
    expect(divisa[0].unidades).toHaveLength(2);
    const daSala = tracadoDoContorno(trechos.filter((t) => t.unidades.includes(`comum:${salaA.labelUid}`)));
    expect(caixa(daSala)).toMatchObject({ minX: -75, minY: -75 });
  });

  it('separador (sem parede) para a área comum fica na linha dele', () => {
    const { m: m0, levelId, u } = comUnidades({ '101': ['Sala A'] });
    // Um separador no meio da Sala A: a parte da esquerda fica sem etiqueta (fora da unidade).
    const m = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    const tracado = tracadoDoContorno(contornoDasUnidades(m, levelId).filter((t) => t.unidades.includes(u('101'))));
    expect(caixa(tracado).minX).toBe(2000);
  });

  it('dois trechos colineares com faces diferentes (fachada x vizinha): o degrau é desenhado, sem buraco', () => {
    const t = (ax: number, ay: number, bx: number, by: number, foraMm: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, unidades: ['u1'], foraMm });
    const tracado = tracadoDoContorno([t(0, 0, 1000, 0, -75), t(1000, 0, 2000, 0, 0)]);
    expect(tracado).toHaveLength(3);
    expect(tracado.some((p) => Math.round(p.a.x) === 1000 && Math.round(p.b.x) === 1000 && Math.abs(p.a.y - p.b.y) === 75)).toBe(true);
  });

  /** Sem buraco: toda ponta perto do nó (o resto do contorno é do teste) cai sobre OUTRA peça do traçado. */
  const semBuraco = (tracado: { a: { x: number; y: number }; b: { x: number; y: number } }[], perto: (p: { x: number; y: number }) => boolean) => {
    const naPeca = (p: { x: number; y: number }, q: { a: { x: number; y: number }; b: { x: number; y: number } }) => {
      const dx = q.b.x - q.a.x;
      const dy = q.b.y - q.a.y;
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - q.a.x) * dx + (p.y - q.a.y) * dy) / L2));
      return Math.hypot(q.a.x + dx * t - p.x, q.a.y + dy * t - p.y) < 1;
    };
    return tracado.flatMap((t, i) => [t.a, t.b].filter(perto).filter((p) => !tracado.some((q, j) => j !== i && naPeca(p, q))));
  };
  const trecho = (ax: number, ay: number, bx: number, by: number, unidades: string[], foraMm = 0) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, unidades, ...(foraMm ? { foraMm } : {}) });
  const pertoDaOrigem = (p: { x: number; y: number }) => Math.hypot(p.x, p.y) < 500;

  it('cruz com três unidades e um quadrante de área comum: os cantos fecham sem buraco', () => {
    // NE é área comum: o braço E (SE) e o N (NW) vão para a face do lado dela; W e S, entre unidades, no eixo.
    const tracado = tracadoDoContorno([
      trecho(0, 0, 1000, 0, ['SE'], 75),
      trecho(0, 0, 0, 1000, ['NW'], -75),
      trecho(0, 0, -1000, 0, ['NW', 'SW']),
      trecho(0, 0, 0, -1000, ['SE', 'SW']),
    ]);
    expect(semBuraco(tracado, pertoDaOrigem)).toEqual([]);
  });

  it('T na fachada com espessuras diferentes (300 e 200): a divisa entre as unidades chega às duas faces', () => {
    const tracado = tracadoDoContorno([
      trecho(0, 0, -1000, 0, ['A'], 150),
      trecho(0, 0, 1000, 0, ['B'], -100),
      trecho(0, 0, 0, 1000, ['A', 'B']),
    ]);
    expect(semBuraco(tracado, pertoDaOrigem)).toEqual([]);
  });

  // Ponto 4 de 07/12/2026 (print do Corredor, números do rascunho real): no T entre o corredor, a unidade de cima e a da
  // direita, a linha de cima (face do corredor, y = 42802) passava 75 mm do encontro até o eixo da parede vertical
  // (x = 50374) e subia ali dentro da parede. O degrau tem de cair onde a linha da unidade da direita sobe (x = 50299).
  it('T entre área comum e duas unidades: o degrau da unidade de cima cai na linha da vizinha, sem passar dela', () => {
    const tracado = tracadoDoContorno([
      trecho(48749, 42902, 50374, 42902, ['cima'], -100),
      trecho(50374, 42902, 60224, 42902, ['cima', 'direita']),
      trecho(50374, 42902, 50374, 40967, ['direita'], -75),
    ]);
    const perto = (p: { x: number; y: number }) => Math.hypot(p.x - 50374, p.y - 42902) < 500;
    expect(semBuraco(tracado, perto)).toEqual([]);
    // Nada na face do corredor (y = 42802) passa de x = 50299.
    const naFace = tracado.filter((t) => Math.round(t.a.y) === 42802 && Math.round(t.b.y) === 42802);
    expect(Math.max(...naFace.flatMap((t) => [Math.round(t.a.x), Math.round(t.b.x)]))).toBe(50299);
    // O degrau (vertical de 42802 a 42902) fica em x = 50299, e nenhuma peça passa por x = 50374.
    const degrau = tracado.filter((t) => Math.round(t.a.x) === Math.round(t.b.x) && Math.min(t.a.y, t.b.y) >= 42801 && Math.max(t.a.y, t.b.y) <= 42903);
    expect(degrau.map((t) => Math.round(t.a.x))).toEqual([50299]);
    expect(tracado.some((t) => Math.round(Math.max(t.a.x, t.b.x)) === 50374 && Math.round(Math.min(t.a.x, t.b.x)) === 50374)).toBe(false);
  });

  it('canto agudo (20°) na fachada: o cruzamento das faces fica longe e as pontas se ligam direto', () => {
    const c = Math.cos((20 * Math.PI) / 180) * 1000;
    const sn = Math.sin((20 * Math.PI) / 180) * 1000;
    const tracado = tracadoDoContorno([trecho(0, 0, 1000, 0, ['A'], -75), trecho(0, 0, c, sn, ['A'], 75)]);
    expect(semBuraco(tracado, pertoDaOrigem)).toEqual([]);
    // Nada sai para longe do canto (o cruzamento das faces estaria a ~430 mm).
    expect(Math.min(...tracado.flatMap((t) => [t.a.x, t.b.x]))).toBeGreaterThan(-100);
  });

  it('o arraste leva o trecho e guarda a face', () => {
    const pecas = [{ id: 'w1', a: { x: 0, y: 0 }, b: { x: 3000, y: 0 } }];
    const r = deslocarContorno([{ a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, unidades: ['u1'], foraMm: -75 }], pecas, new Map([['w1', { a: { x: 0, y: 500 }, b: { x: 3000, y: 500 } }]]));
    expect(r[0]).toMatchObject({ a: { x: 0, y: 500 }, b: { x: 3000, y: 500 }, foraMm: -75 });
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
