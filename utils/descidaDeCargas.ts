/**
 * DESCIDA DAS CARGAS — F1 do plano docs/planos/2026-12-17-pre-dimensionamento-estrutural.md.
 *
 * Do desenho aos kN: laje → viga → pilar → pilar de baixo → fundação. Função pura, em kN e m; não muda o desenho.
 *
 * ─── A REGRA QUE NÃO PODE FALHAR ────────────────────────────────────────────
 *
 * fundação + solo + sem apoio = soma aplicada (0,1 %). Cada carga é somada em `aplicada` quando nasce e cai em UM dos
 * três baldes quando chega ao fim. `semApoio` é o que o desenho deixa no ar, e sempre vem com uma pendência dizendo onde.
 *
 * ─── COTA ABSOLUTA, E NÃO "O PAVIMENTO DE CIMA" ─────────────────────────────
 *
 * A laje de teto tanto é desenhada no pavimento de baixo quanto no de cima, e o IFC importado mistura as duas. Tudo aqui
 * se acha pela cota e pela posição em planta; torre e meio-nível caem na mesma regra.
 *
 * Só carga vertical. Pré-dimensionamento: não substitui o projeto estrutural com responsável técnico.
 */
import {
  contornoDaEscada, contornoEmPlanta, furosDaEscada, furosDosAmbientesSemPiso, furosDoNucleo, interiorPoint, nivelDeChegada,
  pavimentosDoNucleo, pointInPolygon, polygonArea, vaosDaEscadaNoPiso,
  type BlueprintModel, type ObjectId, type Point, type Structural, type UsoDoAmbiente,
} from './blueprintKernel';
import { usoDoAmbiente } from './blueprintPrograma';
import { resolverGrelha, type ContinuidadeDeVigas, type EsforcosDaViga, type ForcaGQ } from './grelhaDeVigas';

export interface HipotesesDeCargas {
  /** NBR 6118:2014, 8.2.2. */
  concretoKnM3: number;
  /** Contrapiso e revestimento. */
  revestimentoKnM2: number;
  /** NBR 6120:1980, Tabela 2. DEPOSITO e OUTRO não têm valor único na norma. */
  sobrecargaKnM2: Record<UsoDoAmbiente, number>;
  coberturaKnM2: number;
  /** Bloco cerâmico furado (NBR 6120:1980, Tabela 1), sobre a espessura da parede. */
  paredeKnM3: number;
  /** Cortina de vidro: peso por m² de fachada. */
  cortinaKnM2: number;
  /** Telhado: telha e estrutura dela, em planta. */
  telhadoKnM2: number;
  /** Escada e rampa, em planta: placa de 12 cm e degraus. */
  escadaKnM2: number;
  sobrecargaEscadaKnM2: number;
  /** NBR 6120:1980, 2.2.1.8, Tabela 4. */
  reduzirSobrecargaNosPilares: boolean;
}

export const HIPOTESES_DE_CARGAS_PADRAO: HipotesesDeCargas = {
  concretoKnM3: 25,
  revestimentoKnM2: 1,
  sobrecargaKnM2: {
    SALA: 1.5, COZINHA: 1.5, DORMITORIO: 1.5, SUITE: 1.5, BANHEIRO: 1.5, LAVABO: 1.5, AREA_DE_SERVICO: 2, VARANDA: 2,
    CIRCULACAO: 3, GARAGEM: 3, ESCRITORIO: 2, DEPOSITO: 2, OUTRO: 2,
  },
  coberturaKnM2: 0.5,
  paredeKnM3: 13,
  cortinaKnM2: 0.6,
  telhadoKnM2: 0.5,
  escadaKnM2: 6,
  sobrecargaEscadaKnM2: 3,
  reduzirSobrecargaNosPilares: true,
};

export type TipoDePendencia =
  | 'AMBIENTE_SEM_USO' | 'PISO_SEM_LAJE' | 'LAJE_SEM_APOIO' | 'VIGA_SEM_APOIO' | 'VIGA_EM_BALANCO' | 'BALDRAME_NO_SOLO'
  | 'PILAR_SEM_APOIO' | 'TRANSICAO' | 'ARRANCAMENTO' | 'PAREDE_SEM_BALDRAME' | 'PAREDE_SEM_APOIO' | 'CARGA_SEM_APOIO' | 'RESERVATORIO_SEM_VOLUME'
  | 'FUNDACAO_REPETIDA';

export interface PendenciaDeCarga {
  tipo: TipoDePendencia;
  levelId: ObjectId;
  /** As peças (ou paredes, ou ambientes) do caso. */
  ids: ObjectId[];
  texto: string;
}

export interface CargaNoPilar extends ForcaGQ {
  id: ObjectId;
  /** Sobrecarga já reduzida pelo número de pisos; igual a `q` com a hipótese desligada. */
  qReduzida: number;
  /** Pisos que descarregam nele. */
  pisos: number;
}

export interface CargaNaFundacao extends ForcaGQ {
  /** O pilar do pé da prumada (`null` = bloco que só recebe baldrame). */
  pilarId: ObjectId | null;
  blocoId: ObjectId | null;
  qReduzida: number;
}

/** Carga aplicada DIRETO na viga (peso próprio, laje, parede, pilar que nasce nela), sem o que outra viga lhe entrega. */
export interface CargaNaViga extends ForcaGQ {
  id: ObjectId;
  mMaxKnM: number;
  mMinKnM: number;
  vMaxKn: number;
  /** Momento ao longo da viga, m a partir de `pontos[0]` (negativo quando ela foi prolongada até o centro do pilar). */
  diagrama: { x: number; g: number; q: number }[];
  /** Onde um pilar, um bloco ou outra viga a encontra, na mesma medida de `diagrama`. */
  apoios: { x: number; em: 'PILAR' | 'BLOCO' | 'VIGA'; pilarId: ObjectId | null }[];
}

/** Tudo o que cai numa laje, com o peso dela (kN), e onde ela se apoia (m). */
export interface CargaNaLaje extends ForcaGQ {
  id: ObjectId;
  vigas: { a: { x: number; y: number }; b: { x: number; y: number } }[];
  pilares: { x: number; y: number }[];
}

export interface DescidaDeCargas {
  aplicada: ForcaGQ;
  fundacao: ForcaGQ;
  solo: ForcaGQ;
  semApoio: ForcaGQ;
  /** Carga no PÉ de cada trecho de pilar, com o peso dele. */
  pilares: CargaNoPilar[];
  fundacoes: CargaNaFundacao[];
  vigas: CargaNaViga[];
  lajes: CargaNaLaje[];
  pendencias: PendenciaDeCarga[];
}

/** Fração da sobrecarga que fica, do 1º piso de cima para baixo (Tabela 4 aplicada piso a piso, a leitura mais segura). */
const FICA_POR_PISO = [1, 1, 1, 0.8, 0.6] as const;
const FICA_DO_6_EM_DIANTE = 0.4;

/** `qPorPiso` do mais alto para o mais baixo. */
export function sobrecargaReduzida(qPorPiso: readonly number[]): number {
  return qPorPiso.reduce((t, q, i) => t + q * (FICA_POR_PISO[i] ?? FICA_DO_6_EM_DIANTE), 0);
}

// ─── Tolerâncias de desenho, em m ───────────────────────────────────────────

/** Folga entre peças que se tocam: revestimento, arredondamento, IFC importado. */
const FOLGA = 0.1;
/** Uma peça apoia o que está até 1 m acima do topo dela (rebaixo, baldrame) e até 0,5 m abaixo (viga invertida). */
const ABAIXO = 1;
const ACIMA = 0.5;
/** Dois andares diferentes distam mais que isto. */
const ENTRE_ANDARES = 1.5;
const PASSO = 0.25;
/** Passo em que as cargas de uma viga se juntam. */
const PASSO_DA_VIGA = 0.1;
/** Nós da grelha mais perto que isto são o mesmo nó. */
const MESMO_NO = 0.05;

interface P2 { x: number; y: number }
interface Caixa { x0: number; y0: number; x1: number; y1: number }
const emMetros = (p: Point): P2 => ({ x: p.x / 1000, y: p.y / 1000 });
const emMm = (x: number, y: number): Point => ({ x: Math.round(x * 1000), y: Math.round(y * 1000) });
const caixaDe = (pts: readonly P2[], folga = 0): Caixa => ({
  x0: Math.min(...pts.map((p) => p.x)) - folga, y0: Math.min(...pts.map((p) => p.y)) - folga,
  x1: Math.max(...pts.map((p) => p.x)) + folga, y1: Math.max(...pts.map((p) => p.y)) + folga,
});
const naCaixa = (c: Caixa, x: number, y: number) => x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1;
const caixasSeTocam = (a: Caixa, b: Caixa) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
const entre = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ehFundacao = (s: Structural) => s.kind === 'BLOCO_COROAMENTO' || s.kind === 'ESTACA';

interface Peca { s: Structural; base: number; topo: number; caixa: Caixa }

interface Pilar extends Peca {
  centro: P2;
  anel: Point[];
  g: number;
  q: number;
  /** Sobrecarga por piso, pela cota em que entrou. */
  pisos: { z: number; q: number }[];
  entregue: boolean;
}

interface Apoio extends Peca { centro: P2; anel: Point[] }

interface Viga extends Peca {
  a: P2;
  /** Direção unitária. */
  u: P2;
  larg: number;
  /** Trecho do eixo, em relação ao ponto `a` desenhado: prolongado até os apoios. */
  x0: number;
  x1: number;
  Ldes: number;
  nos: { x: number; no: number }[];
  g: number;
  q: number;
  fatias: { g: Float64Array; q: Float64Array };
}

interface Laje extends Peca {
  g: number;
  q: number;
  anel: Point[];
  furos: Point[][];
  apoios: ({ viga: Viga; trechos: [number, number][] } | { pilar: Pilar })[];
}

/** Destino de uma carga pontual. */
type Destino = { viga: Viga; x: number } | { pilar: Pilar } | { laje: Laje } | null;

/** Pontos de uma malha dentro do polígono, cada um com a sua parte da área EXATA (m²). */
function malha(anel: Point[], furos: Point[][], areaM2: number, visitar: (x: number, y: number, area: number) => void): void {
  if (areaM2 <= 0 || anel.length < 3) return;
  const c = caixaDe(anel.map(emMetros));
  const nx = Math.max(4, Math.ceil((c.x1 - c.x0) / PASSO));
  const ny = Math.max(4, Math.ceil((c.y1 - c.y0) / PASSO));
  const dentro: P2[] = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const x = c.x0 + ((i + 0.5) * (c.x1 - c.x0)) / nx;
      const y = c.y0 + ((j + 0.5) * (c.y1 - c.y0)) / ny;
      const p = emMm(x, y);
      if (pointInPolygon(anel, p) && !furos.some((f) => pointInPolygon(f, p))) dentro.push({ x, y });
    }
  }
  if (dentro.length === 0) dentro.push(emMetros(interiorPoint(anel, furos)));
  for (const p of dentro) visitar(p.x, p.y, areaM2 / dentro.length);
}

/** Meia dimensão do anel de uma peça na direção `d`. */
function meiaExtensao(anel: Point[], centro: P2, d: P2): number {
  return Math.max(...anel.map((p) => Math.abs((p.x / 1000 - centro.x) * d.x + (p.y / 1000 - centro.y) * d.y)));
}

function distanciaAoAnel(anel: Point[], x: number, y: number): number {
  let menor = Infinity;
  for (let i = 0; i < anel.length; i++) {
    const a = emMetros(anel[i]);
    const b = emMetros(anel[(i + 1) % anel.length]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? entre(((x - a.x) * dx + (y - a.y) * dy) / l2, 0, 1) : 0;
    menor = Math.min(menor, Math.hypot(a.x + t * dx - x, a.y + t * dy - y));
  }
  return menor;
}

const coordenadas = (v: Viga, x: number, y: number) => ({
  ao: (x - v.a.x) * v.u.x + (y - v.a.y) * v.u.y,
  lado: Math.abs((y - v.a.y) * v.u.x - (x - v.a.x) * v.u.y),
});

export function descerCargas(model: BlueprintModel, hip: HipotesesDeCargas = HIPOTESES_DE_CARGAS_PADRAO): DescidaDeCargas {
  const total = { aplicada: { g: 0, q: 0 }, fundacao: { g: 0, q: 0 }, solo: { g: 0, q: 0 }, semApoio: { g: 0, q: 0 } };
  const somar = (em: ForcaGQ, g: number, q: number) => {
    em.g += g;
    em.q += q;
  };
  const pendencias = new Map<string, PendenciaDeCarga>();
  /** Uma pendência por tipo e pavimento, com a lista das peças. */
  const pendente = (tipo: TipoDePendencia, levelId: ObjectId, id: ObjectId, texto: string) => {
    const k = `${tipo}:${levelId}`;
    const p = pendencias.get(k);
    if (!p) pendencias.set(k, { tipo, levelId, ids: [id], texto });
    else if (!p.ids.includes(id)) p.ids.push(id);
  };

  // ─── As peças, em cota absoluta ───────────────────────────────────────────
  const cota = new Map(model.levels.map((l) => [l.id, l.elevationMm / 1000]));
  const existe = (p: { fase?: string | null }) => p.fase !== 'DEMOLIR';
  const pecas = (model.structures ?? []).filter((s) => existe(s) && cota.has(s.levelId));
  const peca = (s: Structural): Peca & { anel: Point[]; centro: P2 } => {
    const anel = contornoEmPlanta(s);
    const pts = anel.map(emMetros);
    const base = cota.get(s.levelId)! + s.baseMm / 1000;
    return { s, base, topo: base + s.alturaMm / 1000, caixa: caixaDe(pts, FOLGA), anel, centro: emMetros(s.pontos[0]) };
  };
  const pilares: Pilar[] = pecas.filter((s) => s.kind === 'PILAR').map((s) => ({ ...peca(s), g: 0, q: 0, pisos: [], entregue: false }));
  // O pavimento tipo com fundação leva os blocos para as cópias. Bloco em cima de pilar do andar de baixo não é
  // fundação: a carga segue pelo pilar.
  const fundacoesDoDesenho: Apoio[] = pecas.filter(ehFundacao).map(peca);
  const noAr = fundacoesDoDesenho.filter((b) => pilares.some((p) => p.base < b.topo - ENTRE_ANDARES && p.topo >= b.topo - ABAIXO
    && naCaixa(b.caixa, p.centro.x, p.centro.y) && pointInPolygon(b.anel, emMm(p.centro.x, p.centro.y))));
  const blocos = fundacoesDoDesenho.filter((b) => !noAr.some((o) => o === b || (o.s.levelId === b.s.levelId && naCaixa(o.caixa, b.centro.x, b.centro.y))));
  for (const b of noAr) pendente('FUNDACAO_REPETIDA', b.s.levelId, b.s.id, 'Bloco de fundação em cima de um pilar do andar de baixo: não recebeu carga, e o quantitativo conta esse bloco.');
  const vigas: Viga[] = pecas.filter((s) => s.kind === 'VIGA' || s.kind === 'VIGA_FUNDACAO').flatMap((s) => {
    const a = emMetros(s.pontos[0]);
    const b = emMetros(s.pontos[1]);
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L <= 0) return [];
    const vazio = new Float64Array(0);
    return [{ ...peca(s), a, u: { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, larg: s.larguraMm / 1000, x0: 0, x1: L, Ldes: L, nos: [], g: 0, q: 0, fatias: { g: vazio, q: vazio } }];
  });
  const furosPorLaje = new Map<ObjectId, { contorno: Point[]; areaMm2: number }[]>();
  for (const f of [...furosDaEscada(model), ...furosDoNucleo(model), ...furosDosAmbientesSemPiso(model)]) furosPorLaje.set(f.structuralId, [...(furosPorLaje.get(f.structuralId) ?? []), f]);
  const lajes: Laje[] = pecas.filter((s) => s.kind === 'LAJE').map((s) => ({ ...peca(s), g: 0, q: 0, furos: (furosPorLaje.get(s.id) ?? []).map((f) => f.contorno), apoios: [] }));

  const espacosPorCota = model.levels.map((l) => ({
    z: cota.get(l.id)!,
    espacos: model.spaces.filter((s) => s.levelId === l.id && s.ring.length >= 3).map((s) => ({ s, caixa: caixaDe(s.ring.map(emMetros)) })),
  }));
  const noEspaco = (e: { s: { ring: Point[]; holes: Point[][] }; caixa: Caixa }, x: number, y: number) => {
    if (!naCaixa(e.caixa, x, y)) return false;
    const p = emMm(x, y);
    return pointInPolygon(e.s.ring, p) && !e.s.holes.some((h) => pointInPolygon(h, p));
  };
  /** Há andar ou laje embaixo deste ponto? Se não há, o que está ali assenta no chão. */
  const temAndarAbaixo = (x: number, y: number, z: number) =>
    espacosPorCota.some((n) => n.z < z - ENTRE_ANDARES && n.espacos.some((e) => noEspaco(e, x, y))) ||
    vizinhasDe(x, y).lajes.some((l) => l.topo < z - ENTRE_ANDARES && naCaixa(l.caixa, x, y) && pointInPolygon(l.anel, emMm(x, y)));

  // ─── A grelha: quem apoia e quem cruza cada viga ──────────────────────────
  //
  // Nó = ponto da viga em que algo a segura. Cada nó aponta o que está lá; vigas que se encontram ali levam o mesmo nó.
  type NoDaGrelha = { pilar?: Pilar; bloco?: Apoio };
  const nos: NoDaGrelha[] = [];
  const nosDaViga = new Map<Viga, { x: number; no: number }[]>(vigas.map((v) => [v, []]));
  const pai: number[] = [];
  const raiz = (n: number): number => (pai[n] === n ? n : (pai[n] = raiz(pai[n])));
  const novoNo = (n: NoDaGrelha): number => {
    nos.push(n);
    pai.push(pai.length);
    return nos.length - 1;
  };
  const unir = (a: number, b: number) => {
    const [ra, rb] = [raiz(a), raiz(b)];
    if (ra === rb) return;
    pai[rb] = ra;
    nos[ra] = { pilar: nos[ra].pilar ?? nos[rb].pilar, bloco: nos[ra].bloco ?? nos[rb].bloco };
  };
  /** Põe um nó na viga em `x`, juntando com o que já estiver colado. */
  const porNaViga = (v: Viga, x: number, no: number) => {
    const lista = nosDaViga.get(v)!;
    const igual = lista.find((n) => Math.abs(n.x - x) <= MESMO_NO || raiz(n.no) === raiz(no));
    if (igual) unir(igual.no, no);
    else lista.push({ x, no });
    v.x0 = Math.min(v.x0, x);
    v.x1 = Math.max(v.x1, x);
  };
  /** Onde a viga toca a peça em planta: a posição do centro dela no eixo, ou `null`. */
  const toque = (v: Viga, p: Apoio): number | null => {
    if (!caixasSeTocam(v.caixa, p.caixa)) return null;
    const { ao, lado } = coordenadas(v, p.centro.x, p.centro.y);
    if (lado > meiaExtensao(p.anel, p.centro, { x: -v.u.y, y: v.u.x }) + v.larg / 2 - 0.02) return null;
    const meia = meiaExtensao(p.anel, p.centro, v.u);
    return ao >= -meia - FOLGA && ao <= v.Ldes + meia + FOLGA ? ao : null;
  };
  const noDoPilar = new Map<Pilar, number>();
  const noDoBloco = new Map<Apoio, number>();
  const meio = (v: Viga) => (v.base + v.topo) / 2;
  for (const v of vigas) {
    // No mesmo lugar há o pilar de baixo e o de cima: quem recebe é o que nasce ABAIXO do meio da viga.
    const tocados = pilares.filter((p) => p.base < meio(v) && p.topo >= v.base - FOLGA - 0.05).map((p) => ({ p, x: toque(v, p) })).filter((t): t is { p: Pilar; x: number } => t.x !== null);
    for (const { p, x } of tocados) {
      if (!noDoPilar.has(p)) noDoPilar.set(p, novoNo({ pilar: p }));
      porNaViga(v, x, noDoPilar.get(p)!);
    }
    for (const b of blocos) {
      if (b.topo < v.base - ACIMA || b.base > v.topo) continue;
      const x = toque(v, b);
      if (x === null || tocados.some((t) => Math.abs(t.x - x) < meiaExtensao(b.anel, b.centro, v.u))) continue;
      if (!noDoBloco.has(b)) noDoBloco.set(b, novoNo({ bloco: b }));
      porNaViga(v, x, noDoBloco.get(b)!);
    }
    // Baldrame com o topo no pé do pilar: o pilar, ali, é a fundação (o bloco dele, quando há, já foi achado acima).
    if (v.s.kind === 'VIGA_FUNDACAO') {
      for (const p of pilares) {
        if (p.base < meio(v) || p.base > v.topo + ACIMA) continue;
        const x = toque(v, p);
        if (x === null || blocoSob(p)) continue;
        if (blocos.length > 0) continue; // há blocos no desenho e este pilar não tem: ele nasce na baldrame.
        if (!noDoPilar.has(p)) noDoPilar.set(p, novoNo({ pilar: p }));
        porNaViga(v, x, noDoPilar.get(p)!);
      }
    }
  }
  function blocoSob(p: Pilar): Apoio | null {
    const c = emMm(p.centro.x, p.centro.y);
    return blocos.filter((b) => b.base < p.base && b.topo >= p.base - ABAIXO && naCaixa(b.caixa, p.centro.x, p.centro.y) && (pointInPolygon(b.anel, c) || distanciaAoAnel(b.anel, p.centro.x, p.centro.y) <= FOLGA))
      .sort((a, b) => b.topo - a.topo || b.s.larguraMm - a.s.larguraMm)[0] ?? null;
  }

  const continuidades: { a: Viga; b: Viga; no: number; sentido: 1 | -1 }[] = [];
  // Pelo eixo já levado ao centro dos pilares: desenhadas até a face, duas vigas ficam afastadas pelo pilar inteiro.
  const alcances = vigas.map((v) => caixaDe([v.x0, v.x1].map((x) => ({ x: v.a.x + v.u.x * x, y: v.a.y + v.u.y * x })), v.larg / 2 + FOLGA));
  for (let i = 0; i < vigas.length; i++) {
    for (let j = i + 1; j < vigas.length; j++) {
      const a = vigas[i];
      const b = vigas[j];
      if (!caixasSeTocam(alcances[i], alcances[j]) || Math.min(a.topo, b.topo) - Math.max(a.base, b.base) < -0.05) continue;
      const cruz = a.u.x * b.u.y - a.u.y * b.u.x;
      const comuns = () => nosDaViga.get(a)!.filter((n) => nosDaViga.get(b)!.some((m) => raiz(m.no) === raiz(n.no)));
      if (Math.abs(cruz) > 0.17) {
        if (comuns().some((n) => nos[raiz(n.no)].pilar || nos[raiz(n.no)].bloco)) continue;
        const dx = b.a.x - a.a.x;
        const dy = b.a.y - a.a.y;
        const xa = (dx * b.u.y - dy * b.u.x) / cruz;
        const xb = (dx * a.u.y - dy * a.u.x) / cruz;
        const folgaA = b.larg / 2 / Math.abs(cruz) + FOLGA;
        const folgaB = a.larg / 2 / Math.abs(cruz) + FOLGA;
        if (xa < -folgaA || xa > a.Ldes + folgaA || xb < -folgaB || xb > b.Ldes + folgaB) continue;
        const no = novoNo({});
        porNaViga(a, xa, no);
        porNaViga(b, xb, no);
        continue;
      }
      // Alinhadas e ponta com ponta: contínuas.
      const paralelas = a.u.x * b.u.x + a.u.y * b.u.y;
      if (coordenadas(a, b.a.x, b.a.y).lado > Math.max(a.larg, b.larg) / 2) continue;
      const pb0 = coordenadas(a, b.a.x, b.a.y).ao;
      const pb1 = pb0 + paralelas * b.Ldes;
      const depois = Math.min(pb0, pb1) > a.Ldes / 2 && Math.max(pb0, pb1) > a.Ldes;
      const antes = Math.max(pb0, pb1) < a.Ldes / 2 && Math.min(pb0, pb1) < 0;
      if (!depois && !antes) continue;
      let comum = comuns()[0]?.no;
      if (comum === undefined) {
        const vazio = depois ? Math.min(pb0, pb1) - a.Ldes : -Math.max(pb0, pb1);
        if (vazio > FOLGA + 0.05) continue;
        comum = novoNo({});
        porNaViga(a, depois ? a.Ldes : 0, comum);
        porNaViga(b, (depois ? pb0 < pb1 : pb0 > pb1) ? 0 : b.Ldes, comum);
      }
      continuidades.push({ a, b, no: comum, sentido: paralelas > 0 ? 1 : -1 });
    }
  }
  // As alinhadas que só se encontram numa transversal (sem pilar) ainda não tinham o nó dela quando foram vistas.
  for (const v of vigas) {
    const n = Math.max(1, Math.ceil((v.x1 - v.x0) / PASSO_DA_VIGA));
    v.fatias = { g: new Float64Array(n + 1), q: new Float64Array(n + 1) };
  }

  // ─── Onde cada carga cai ──────────────────────────────────────────────────
  const carregarViga = (v: Viga, x: number, g: number, q: number) => {
    v.g += g;
    v.q += q;
    const n = v.fatias.g.length - 1;
    const t = entre(((x - v.x0) / (v.x1 - v.x0)) * n, 0, n);
    const i = Math.min(n - 1, Math.floor(t));
    const f = t - i;
    v.fatias.g[i] += g * (1 - f);
    v.fatias.g[i + 1] += g * f;
    v.fatias.q[i] += q * (1 - f);
    v.fatias.q[i + 1] += q * f;
  };
  const registrarPiso = (p: Pilar, z: number, q: number) => {
    const piso = p.pisos.find((x) => Math.abs(x.z - z) < ENTRE_ANDARES);
    if (piso) piso.q += q;
    else p.pisos.push({ z, q });
  };
  const carregarPilar = (p: Pilar, z: number, g: number, q: number) => {
    if (p.entregue) {
      // Só acontece com peça desenhada fora de ordem (viga abaixo do pé do pilar que a segura).
      somar(total.semApoio, g, q);
      pendente('CARGA_SEM_APOIO', p.s.levelId, p.s.id, 'Carga que chega ao pilar abaixo do pé dele — confira as cotas das peças.');
      return;
    }
    p.g += g;
    p.q += q;
    if (q !== 0) registrarPiso(p, z, q);
  };

  // Laje: cada ponto vai para o apoio mais perto (charneira a 45°, NBR 6118:2014, 14.7.6.1).
  for (const l of lajes) {
    for (const v of vigas) {
      if (v.topo < l.base - FOLGA || v.base > l.topo + 0.05 || !caixasSeTocam(v.caixa, l.caixa)) continue;
      const alcance = v.larg / 2 + FOLGA;
      const n = Math.max(1, Math.ceil((v.x1 - v.x0) / PASSO_DA_VIGA));
      const passo = (v.x1 - v.x0) / n;
      const trechos: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const x = v.x0 + (i + 0.5) * passo;
        const px = v.a.x + v.u.x * x;
        const py = v.a.y + v.u.y * x;
        if (!naCaixa({ x0: l.caixa.x0 - alcance, y0: l.caixa.y0 - alcance, x1: l.caixa.x1 + alcance, y1: l.caixa.y1 + alcance }, px, py)) continue;
        if (!pointInPolygon(l.anel, emMm(px, py)) && distanciaAoAnel(l.anel, px, py) > alcance) continue;
        const ultimo = trechos[trechos.length - 1];
        if (ultimo && Math.abs(ultimo[1] - (x - passo / 2)) < 1e-6) ultimo[1] = x + passo / 2;
        else trechos.push([x - passo / 2, x + passo / 2]);
      }
      // A transversal que só encosta a ponta na borda não é apoio da laje.
      if (trechos.reduce((t, [a, b]) => t + b - a, 0) >= v.larg + 0.25) l.apoios.push({ viga: v, trechos });
    }
    for (const p of pilares) {
      if (p.base > l.base - FOLGA || p.topo < l.base - ACIMA || p.topo > l.topo + 0.05 || !caixasSeTocam(p.caixa, l.caixa)) continue;
      const alcance = meiaExtensao(p.anel, p.centro, { x: 1, y: 0 });
      if (pointInPolygon(l.anel, emMm(p.centro.x, p.centro.y)) || distanciaAoAnel(l.anel, p.centro.x, p.centro.y) <= alcance + FOLGA) l.apoios.push({ pilar: p });
    }
  }
  const carregarLaje = (l: Laje, x: number, y: number, g: number, q: number) => {
    l.g += g;
    l.q += q;
    // Empate (o ponto em cima da charneira) divide. Pilar só conta onde nenhuma viga chega tão perto.
    let menor = Infinity;
    let iguais: ({ viga: Viga; x: number } | { pilar: Pilar })[] = [];
    const propor = (d: number, em: { viga: Viga; x: number } | { pilar: Pilar }) => {
      if (d > menor + 1e-6) return;
      if (d < menor - 1e-6) iguais = [];
      menor = Math.min(menor, d);
      iguais.push(em);
    };
    for (const a of l.apoios) {
      if ('pilar' in a) continue;
      const { ao, lado } = coordenadas(a.viga, x, y);
      for (const [x0, x1] of a.trechos) {
        const xv = entre(ao, x0, x1);
        propor(Math.hypot(ao - xv, lado), { viga: a.viga, x: xv });
      }
    }
    for (const a of l.apoios) {
      if (!('pilar' in a)) continue;
      const d = Math.hypot(a.pilar.centro.x - x, a.pilar.centro.y - y);
      if (d < menor - 1e-6) propor(d, { pilar: a.pilar });
    }
    if (iguais.length) {
      const n = iguais.length;
      for (const em of iguais) {
        if ('viga' in em) carregarViga(em.viga, em.x, g / n, q / n);
        else carregarPilar(em.pilar, l.topo, g / n, q / n);
      }
    } else if (temAndarAbaixo(x, y, l.topo)) {
      somar(total.semApoio, g, q);
      pendente('LAJE_SEM_APOIO', l.s.levelId, l.s.id, 'Laje sem viga nem pilar que a segure.');
    } else somar(total.solo, g, q);
  };

  // As peças por quadrado de 2 m: sem isso, cada ponto de piso percorre o prédio inteiro.
  const QUADRADO = 2;
  type Vizinhas = { vigas: Viga[]; pilares: Pilar[]; lajes: Laje[] };
  const quadrados = new Map<string, Vizinhas>();
  const nenhuma: Vizinhas = { vigas: [], pilares: [], lajes: [] };
  const indexar = (c: Caixa, por: (v: Vizinhas) => void) => {
    for (let i = Math.floor(c.x0 / QUADRADO); i <= Math.floor(c.x1 / QUADRADO); i++) {
      for (let j = Math.floor(c.y0 / QUADRADO); j <= Math.floor(c.y1 / QUADRADO); j++) {
        const k = `${i}:${j}`;
        let v = quadrados.get(k);
        if (!v) quadrados.set(k, (v = { vigas: [], pilares: [], lajes: [] }));
        por(v);
      }
    }
  };
  const MAIOR_FOLGA = 0.5;
  for (const v of vigas) {
    const ponta = (x: number) => ({ x: v.a.x + v.u.x * x, y: v.a.y + v.u.y * x });
    indexar(caixaDe([ponta(v.x0), ponta(v.x1)], v.larg / 2 + MAIOR_FOLGA), (q) => q.vigas.push(v));
  }
  for (const p of pilares) indexar(p.caixa, (q) => q.pilares.push(p));
  for (const l of lajes) indexar(l.caixa, (q) => q.lajes.push(l));
  const vizinhasDe = (x: number, y: number) => quadrados.get(`${Math.floor(x / QUADRADO)}:${Math.floor(y / QUADRADO)}`) ?? nenhuma;

  /** A superfície que recebe um ponto na cota `z`: a mais alta; à mesma altura, viga antes de pilar antes de laje. */
  const acharDestino = (x: number, y: number, z: number, folga: number, abaixo = ABAIXO): Destino => {
    let melhor: { altura: number; d: number; em: NonNullable<Destino> } | null = null;
    const propor = (altura: number, d: number, em: NonNullable<Destino>) => {
      if (!melhor || altura > melhor.altura + 0.01 || (altura > melhor.altura - 0.01 && d < melhor.d)) melhor = { altura, d, em };
    };
    const alcanca = (topo: number) => topo >= z - abaixo && topo <= z + ACIMA;
    const perto = vizinhasDe(x, y);
    for (const v of perto.vigas) {
      if (!alcanca(v.topo)) continue;
      const { ao, lado } = coordenadas(v, x, y);
      if (lado > v.larg / 2 + folga || ao < v.x0 - folga || ao > v.x1 + folga) continue;
      propor(v.topo + 0.3, lado, { viga: v, x: entre(ao, v.x0, v.x1) });
    }
    for (const p of perto.pilares) {
      if (!alcanca(p.topo) || !naCaixa(p.caixa, x, y) || !(pointInPolygon(p.anel, emMm(x, y)) || distanciaAoAnel(p.anel, x, y) <= folga)) continue;
      propor(p.topo + 0.2, 0, { pilar: p });
    }
    for (const l of perto.lajes) {
      if (!alcanca(l.topo) || !naCaixa(l.caixa, x, y) || !pointInPolygon(l.anel, emMm(x, y))) continue;
      propor(l.topo, 0, { laje: l });
    }
    return (melhor as { em: NonNullable<Destino> } | null)?.em ?? null;
  };
  const entregar = (d: NonNullable<Destino>, x: number, y: number, z: number, g: number, q: number) => {
    if ('viga' in d) carregarViga(d.viga, d.x, g, q);
    else if ('pilar' in d) carregarPilar(d.pilar, z, g, q);
    else carregarLaje(d.laje, x, y, g, q);
  };
  /** Carga pontual de qualquer origem. Sem nada embaixo: solo se está no chão, `semApoio` se está no ar. */
  const colocar = (x: number, y: number, z: number, g: number, q: number, o: { folga?: number; abaixo?: number; levelId: ObjectId; id: ObjectId; noAr: [TipoDePendencia, string]; noChao?: [TipoDePendencia, string] }) => {
    somar(total.aplicada, g, q);
    const d = acharDestino(x, y, z, o.folga ?? FOLGA, o.abaixo);
    if (d) return entregar(d, x, y, z, g, q);
    const noAr = temAndarAbaixo(x, y, z);
    somar(noAr ? total.semApoio : total.solo, g, q);
    const aviso = noAr ? o.noAr : o.noChao;
    if (aviso) pendente(aviso[0], o.levelId, o.id, aviso[1]);
  };

  // ─── 1. Peso próprio das lajes, e a cobertura onde não há ambiente em cima ─
  for (const l of lajes) {
    const bruta = polygonArea(l.anel) / 1e6;
    const furada = (furosPorLaje.get(l.s.id) ?? []).reduce((t, f) => t + f.areaMm2 / 1e6, 0);
    const peso = (hip.concretoKnM3 * l.s.alturaMm) / 1000;
    const emCima = espacosPorCota.filter((n) => Math.abs(n.z - l.topo) <= ACIMA).flatMap((n) => n.espacos);
    malha(l.anel, l.furos, Math.max(0, bruta - furada), (x, y, area) => {
      const livre = !emCima.some((e) => noEspaco(e, x, y));
      const g = area * (peso + (livre ? hip.revestimentoKnM2 : 0));
      const q = area * (livre ? hip.coberturaKnM2 : 0);
      somar(total.aplicada, g, q);
      carregarLaje(l, x, y, g, q);
    });
  }

  // ─── 2. Revestimento e sobrecarga dos ambientes ───────────────────────────
  const etiquetas = new Map((model.labels ?? []).map((l) => [l.uid, l]));
  for (const n of model.levels) {
    const z = cota.get(n.id)!;
    const nucleos = (model.nucleos ?? []).filter((k) => {
      const atravessa = pavimentosDoNucleo(model, k);
      return atravessa.some((l) => l.id === n.id) && atravessa[0]?.id !== n.id;
    }).map((k) => k.ring);
    for (const s of model.spaces) {
      if (s.levelId !== n.id || s.ring.length < 3) continue;
      const etiqueta = s.labelUid ? etiquetas.get(s.labelUid) : undefined;
      if (etiqueta?.semPiso) continue;
      const uso = usoDoAmbiente(s.name, etiqueta?.tipoDeAmbiente, etiqueta?.uso);
      if (!uso) pendente('AMBIENTE_SEM_USO', n.id, s.id, `Ambiente sem uso definido: sobrecarga de ${hip.sobrecargaKnM2.OUTRO.toLocaleString('pt-BR')} kN/m².`);
      const sobrecarga = hip.sobrecargaKnM2[uso ?? 'OUTRO'];
      const vaos = [...vaosDaEscadaNoPiso(model, n.id, s.ring), ...nucleos];
      malha(s.ring, s.holes, s.areaMm2 / 1e6, (x, y, area) => {
        if (vaos.length && vaos.some((v) => pointInPolygon(v, emMm(x, y)))) return;
        colocar(x, y, z, area * hip.revestimentoKnM2, area * sobrecarga, { folga: 0.02, levelId: n.id, id: s.id, noAr: ['PISO_SEM_LAJE', 'Ambiente com andar embaixo e sem laje no piso.'] });
      });
    }
  }

  // ─── 3. Paredes, fatiadas nos vãos, sem o que a viga de cima e o pilar ocupam ─
  for (const w of model.walls) {
    const z = cota.get(w.levelId);
    if (z === undefined || !existe(w)) continue;
    const a = emMetros(w.a);
    const b = emMetros(w.b);
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L <= 0) continue;
    const esp = w.thicknessMm / 1000;
    const vaos = model.openings.filter((o) => o.wallId === w.id && existe(o)).map((o) => ({ de: o.offsetMm / 1000, ate: (o.offsetMm + o.widthMm) / 1000, base: o.sillMm / 1000, topo: (o.sillMm + o.heightMm) / 1000 }));
    const cortes = [...new Set([0, L, ...vaos.flatMap((v) => [v.de, v.ate])])].filter((t) => t >= 0 && t <= L).sort((p, q) => p - q);
    const caixa = caixaDe([a, b], esp);
    const vigasDali = vigas.filter((v) => v.base > z + 1 && v.base < z + w.heightMm / 1000 && caixasSeTocam(v.caixa, caixa));
    const pilaresDali = pilares.filter((p) => p.base < z + 1 && p.topo > z + 1 && caixasSeTocam(p.caixa, caixa));
    for (let k = 0; k + 1 < cortes.length; k++) {
      const n = Math.max(1, Math.ceil((cortes[k + 1] - cortes[k]) / PASSO));
      const dl = (cortes[k + 1] - cortes[k]) / n;
      for (let i = 0; i < n; i++) {
        const t = cortes[k] + (i + 0.5) * dl;
        const x = a.x + ((b.x - a.x) * t) / L;
        const y = a.y + ((b.y - a.y) * t) / L;
        if (pilaresDali.some((p) => pointInPolygon(p.anel, emMm(x, y)))) continue;
        let h = w.heightMm / 1000;
        for (const v of vigasDali) {
          const c = coordenadas(v, x, y);
          if (c.lado <= v.larg / 2 && c.ao >= 0 && c.ao <= v.Ldes) h = Math.min(h, v.base - z);
        }
        for (const v of vaos) if (t > v.de && t < v.ate) h -= Math.max(0, Math.min(h, v.topo) - v.base);
        const g = Math.max(0, h) * dl * (w.cortina ? hip.cortinaKnM2 : hip.paredeKnM3 * esp);
        if (g > 0) colocar(x, y, z, g, 0, { folga: esp / 2 + 0.05, levelId: w.levelId, id: w.id, noAr: ['PAREDE_SEM_APOIO', 'Parede sem viga nem laje embaixo.'], noChao: ['PAREDE_SEM_BALDRAME', 'Parede no chão sem baldrame embaixo.'] });
      }
    }
  }

  // ─── 4. Vigas, pilares, escadas, reservatórios e telhado ──────────────────
  for (const v of vigas) {
    const s = v.s;
    const area = s.secaoT
      ? (s.larguraMm * s.secaoT.mesaAlturaMm + s.secaoT.almaLarguraMm * (s.alturaMm - s.secaoT.mesaAlturaMm)) / 1e6
      : (s.larguraMm * s.alturaMm) / 1e6;
    const peso = area * hip.concretoKnM3 * v.Ldes;
    somar(total.aplicada, peso, 0);
    const n = Math.max(1, Math.ceil(v.Ldes / PASSO_DA_VIGA));
    for (let i = 0; i < n; i++) carregarViga(v, ((i + 0.5) * v.Ldes) / n, peso / n, 0);
  }
  for (const p of pilares) {
    const s = p.s;
    const area = s.circular ? (Math.PI * (s.larguraMm / 1000) ** 2) / 4 : (s.larguraMm * s.profundidadeMm) / 1e6;
    const peso = area * hip.concretoKnM3 * (p.topo - p.base);
    somar(total.aplicada, peso, 0);
    p.g += peso;
  }
  const PERDIDA: [TipoDePendencia, string] = ['CARGA_SEM_APOIO', 'Escada, reservatório ou telhado sem peça que o segure.'];
  for (const e of model.stairs ?? []) {
    const z0 = cota.get(e.levelId);
    if (z0 === undefined || e.pontos.length < 2) continue;
    const area = polygonArea(contornoDaEscada(e)) / 1e6;
    const g = (area * (hip.escadaKnM2 + hip.revestimentoKnM2)) / 2;
    const q = (area * hip.sobrecargaEscadaKnM2) / 2;
    const chegada = nivelDeChegada(model, e);
    const zFim = chegada && chegada.id !== e.levelId ? cota.get(chegada.id)! : e.desdeCotaMm !== undefined ? z0 : z0 + (model.levels.find((l) => l.id === e.levelId)?.defaultHeightMm ?? 0) / 1000;
    const zIni = e.desdeCotaMm !== undefined ? Math.min(z0, e.desdeCotaMm / 1000) : z0;
    for (const [p, z] of [[e.pontos[0], zIni], [e.pontos[e.pontos.length - 1], zFim]] as const) {
      colocar(p.x / 1000, p.y / 1000, z, g, q, { folga: 0.4, levelId: e.levelId, id: e.id, noAr: PERDIDA });
    }
  }
  for (const t of model.terminais ?? []) {
    if (t.tipoHidraulico !== 'RESERVATORIO' || !existe(t as { fase?: string | null })) continue;
    if (!t.volumeL) {
      pendente('RESERVATORIO_SEM_VOLUME', t.levelId, t.id, 'Reservatório sem volume: a água não foi somada.');
      continue;
    }
    colocar(t.at.x / 1000, t.at.y / 1000, cota.get(t.levelId)! + t.cotaMm / 1000, (t.volumeL * 10) / 1000, 0, { abaixo: 3, levelId: t.levelId, id: t.id, noAr: PERDIDA });
  }
  for (const agua of model.roofs ?? []) {
    const z = (cota.get(agua.levelId) ?? 0) + agua.baseMm / 1000;
    if (agua.pontos.length < 3) continue;
    const vizinhas = vigas.filter((v) => v.topo <= z + ACIMA && v.topo >= z - 4);
    malha(agua.pontos, [], polygonArea(agua.pontos) / 1e6, (x, y, area) => {
      const g = area * hip.telhadoKnM2;
      const q = area * hip.coberturaKnM2;
      if (!acharDestino(x, y, z, FOLGA, 4)) {
        // Vão coberto só pelo telhado: a tesoura leva a carga às vigas das bordas.
        let perto: { d: number; v: Viga; x: number } | null = null;
        for (const v of vizinhas) {
          const { ao, lado } = coordenadas(v, x, y);
          const xv = entre(ao, v.x0, v.x1);
          const d = Math.hypot(ao - xv, lado);
          if (!perto || d < perto.d) perto = { d, v, x: xv };
        }
        if (perto) {
          somar(total.aplicada, g, q);
          carregarViga(perto.v, perto.x, g, q);
          return;
        }
      }
      colocar(x, y, z, g, q, { abaixo: 4, levelId: agua.levelId, id: agua.id, noAr: PERDIDA });
    });
  }

  // ─── 5. De cima para baixo ────────────────────────────────────────────────
  //
  // Um passo por conjunto de vigas ligadas e um por pé de pilar, pela cota: o pé do pilar entra antes das vigas em que
  // ele nasce e depois das vigas que ele segura.
  const porPosicao = vigas.flatMap((v) => nosDaViga.get(v)!.map((n) => ({ r: raiz(n.no), p: v.a.x + v.u.x * n.x + v.a.y + v.u.y * n.x })));
  const numero = new Map<number, number>();
  for (const { r } of porPosicao.sort((a, b) => a.p - b.p)) if (!numero.has(r)) numero.set(r, numero.size);
  const noPorNumero = new Map([...numero].map(([r, k]) => [k, nos[r]]));
  let proximo = numero.size;
  for (const v of vigas) {
    const lista = nosDaViga.get(v)!.map((n) => ({ x: n.x, no: numero.get(raiz(n.no))! })).sort((a, b) => a.x - b.x);
    // Dois nós unidos depois de postos (o mesmo apoio visto de duas formas) valem um.
    v.nos = lista.filter((n, i) => i === 0 || (n.no !== lista[i - 1].no && n.x - lista[i - 1].x > MESMO_NO / 2));
    if (!v.nos.length || v.nos[0].x > v.x0 + MESMO_NO) v.nos.unshift({ x: v.x0, no: proximo++ });
    if (v.nos[v.nos.length - 1].x < v.x1 - MESMO_NO) v.nos.push({ x: v.x1, no: proximo++ });
  }
  const apoiado = (no: number) => {
    const n = noPorNumero.get(no);
    return !!(n?.pilar || n?.bloco);
  };
  const grupoDe = new Map<Viga, number>();
  const porNo = new Map<number, Viga[]>();
  for (const v of vigas) for (const n of v.nos) porNo.set(n.no, [...(porNo.get(n.no) ?? []), v]);
  const contDe = new Map<Viga, Viga[]>();
  for (const c of continuidades) {
    contDe.set(c.a, [...(contDe.get(c.a) ?? []), c.b]);
    contDe.set(c.b, [...(contDe.get(c.b) ?? []), c.a]);
  }
  const grupos: Viga[][] = [];
  for (const inicial of vigas) {
    if (grupoDe.has(inicial)) continue;
    const g: Viga[] = [];
    const pilha = [inicial];
    grupoDe.set(inicial, grupos.length);
    while (pilha.length) {
      const v = pilha.pop()!;
      g.push(v);
      for (const z of [...v.nos.filter((n) => !apoiado(n.no)).flatMap((n) => porNo.get(n.no)!), ...(contDe.get(v) ?? [])]) {
        if (grupoDe.has(z)) continue;
        grupoDe.set(z, grupos.length);
        pilha.push(z);
      }
    }
    grupos.push(g);
  }

  const fundacoes = new Map<string, CargaNaFundacao & { pisos: { z: number; q: number }[] }>();
  const naFundacao = (pilar: Pilar | null, bloco: Apoio | null, g: number, pisos: { z: number; q: number }[]) => {
    const k = bloco ? `b:${bloco.s.id}` : `p:${pilar!.s.id}`;
    const f = fundacoes.get(k) ?? { pilarId: null, blocoId: bloco?.s.id ?? null, g: 0, q: 0, qReduzida: 0, pisos: [] };
    f.pilarId ??= pilar?.s.id ?? null;
    f.g += g;
    for (const p of pisos) {
      f.q += p.q;
      const igual = f.pisos.find((x) => Math.abs(x.z - p.z) < ENTRE_ANDARES);
      if (igual) igual.q += p.q;
      else f.pisos.push({ ...p });
    }
    fundacoes.set(k, f);
    somar(total.fundacao, g, pisos.reduce((t, p) => t + p.q, 0));
  };

  const esforcos = new Map<Viga, EsforcosDaViga>();
  const resolverGrupo = (g: Viga[]) => {
    const apoiados = new Set(g.flatMap((v) => v.nos.filter((n) => apoiado(n.no)).map((n) => n.no)));
    if (apoiados.size === 0) {
      for (const v of g) {
        const cx = v.a.x + (v.u.x * v.Ldes) / 2;
        const cy = v.a.y + (v.u.y * v.Ldes) / 2;
        const noAr = temAndarAbaixo(cx, cy, v.topo) || v.s.kind === 'VIGA';
        somar(noAr ? total.semApoio : total.solo, v.g, v.q);
        if (noAr) pendente('VIGA_SEM_APOIO', v.s.levelId, v.s.id, 'Viga sem pilar que a segure.');
        else pendente('BALDRAME_NO_SOLO', v.s.levelId, v.s.id, 'Baldrame sem bloco nem pilar: foi considerado apoiado no solo.');
      }
      return;
    }
    for (const v of g) {
      const presos = v.nos.filter((n) => apoiado(n.no) || porNo.get(n.no)!.length > 1).length;
      if (presos < 2 && !contDe.has(v)) pendente('VIGA_EM_BALANCO', v.s.levelId, v.s.id, 'Viga presa num ponto só (balanço).');
    }
    const indice = new Map(g.map((v, i) => [v, i]));
    const r = resolverGrelha(
      g.map((v) => {
        const n = v.fatias.g.length - 1;
        const passo = (v.x1 - v.x0) / n;
        const x0 = v.nos[0].x;
        return {
          L: v.nos[v.nos.length - 1].x - x0,
          EI: v.larg * (v.topo - v.base) ** 3,
          nos: v.nos.map((k) => ({ x: k.x - x0, no: k.no })),
          cargas: Array.from(v.fatias.g, (gg, i) => ({ x: v.x0 + i * passo - x0, g: gg, q: v.fatias.q[i] })).filter((c) => c.g !== 0 || c.q !== 0),
        };
      }),
      apoiados,
      continuidades.filter((c) => indice.has(c.a)).flatMap((c): ContinuidadeDeVigas[] => {
        const no = numero.get(raiz(c.no))!;
        if (!c.a.nos.some((n) => n.no === no) || !c.b.nos.some((n) => n.no === no)) return [];
        return [{ a: indice.get(c.a)!, noA: no, b: indice.get(c.b)!, noB: no, sentido: c.sentido }];
      }),
    );
    g.forEach((v, i) => esforcos.set(v, { ...r.vigas[i], diagrama: r.vigas[i].diagrama.map((p) => ({ ...p, x: p.x + v.nos[0].x })) }));
    const z = Math.max(...g.map((v) => v.topo));
    for (const [no, f] of r.reacoes) {
      const alvo = noPorNumero.get(no)!;
      if (alvo.pilar && alvo.pilar.base < z - 0.01 && !alvo.pilar.entregue) carregarPilar(alvo.pilar, z, f.g, f.q);
      else naFundacao(alvo.pilar ?? null, alvo.bloco ?? (alvo.pilar ? blocoSob(alvo.pilar) : null), f.g, [{ z, q: f.q }]);
    }
  };

  const entregarPilar = (p: Pilar) => {
    p.entregue = true;
    const bloco = blocoSob(p);
    if (bloco) return naFundacao(p, bloco, p.g, p.pisos);
    const { x, y } = p.centro;
    const abaixo = pilares
      .filter((o) => o !== p && o.base < p.base - 0.3 && o.topo >= p.base - ABAIXO && o.topo <= p.base + ACIMA && caixasSeTocam(o.caixa, p.caixa))
      .map((o) => ({ o, d: Math.hypot(o.centro.x - x, o.centro.y - y), dentro: pointInPolygon(o.anel, emMm(x, y)) || pointInPolygon(p.anel, emMm(o.centro.x, o.centro.y)) }))
      .filter((c) => c.dentro).sort((a, b) => a.d - b.d)[0]?.o;
    if (abaixo && !abaixo.entregue) {
      abaixo.g += p.g;
      abaixo.q += p.q;
      for (const k of p.pisos) registrarPiso(abaixo, k.z, k.q);
      return;
    }
    const destino = acharDestino(x, y, p.base, FOLGA);
    const nome = p.s.rotulo ? `Pilar ${p.s.rotulo}` : 'Pilar';
    if (destino && 'viga' in destino && !(destino.viga.s.kind === 'VIGA_FUNDACAO' && blocos.length === 0)) {
      pendente('TRANSICAO', p.s.levelId, p.s.id, `${nome} nasce sobre uma viga (transição).`);
      return carregarViga(destino.viga, destino.x, p.g, p.q);
    }
    if ((destino && 'laje' in destino && temAndarAbaixo(x, y, p.base)) || (destino && 'laje' in destino && destino.laje.apoios.length > 0) || (!destino && temAndarAbaixo(x, y, p.base))) {
      somar(total.semApoio, p.g, p.q);
      return pendente('PILAR_SEM_APOIO', p.s.levelId, p.s.id, `${nome} sem pilar nem viga embaixo.`);
    }
    naFundacao(p, null, p.g, p.pisos);
  };

  const passos = [
    ...grupos.map((g) => ({ z: Math.min(...g.map(meio)), fazer: () => resolverGrupo(g) })),
    ...pilares.map((p) => ({ z: p.base, fazer: () => entregarPilar(p) })),
  ].sort((a, b) => b.z - a.z);
  for (const p of passos) p.fazer();
  for (const p of pilares) {
    if (p.g + p.q < -1) pendente('ARRANCAMENTO', p.s.levelId, p.s.id, 'Pilar puxado para cima: há um vão muito maior ao lado dele. Confira se falta pilar nesse vão.');
  }

  const reduzir = (pisos: { z: number; q: number }[], q: number) =>
    hip.reduzirSobrecargaNosPilares ? sobrecargaReduzida([...pisos].sort((a, b) => b.z - a.z).map((p) => p.q)) : q;
  return {
    ...total,
    pilares: pilares.map((p) => ({ id: p.s.id, g: p.g, q: p.q, qReduzida: reduzir(p.pisos, p.q), pisos: p.pisos.length })),
    fundacoes: [...fundacoes.values()].map(({ pisos, ...f }) => ({ ...f, qReduzida: reduzir(pisos, f.q) })),
    vigas: vigas.map((v) => ({
      id: v.s.id, g: v.g, q: v.q,
      ...(esforcos.get(v) ?? { mMaxKnM: 0, mMinKnM: 0, vMaxKn: 0, diagrama: [] }),
      apoios: v.nos.flatMap((n): CargaNaViga['apoios'] => {
        const em = noPorNumero.get(n.no);
        if (em?.pilar) return [{ x: n.x, em: 'PILAR', pilarId: em.pilar.s.id }];
        if (em?.bloco) return [{ x: n.x, em: 'BLOCO', pilarId: null }];
        return porNo.get(n.no)!.length > 1 ? [{ x: n.x, em: 'VIGA', pilarId: null }] : [];
      }),
    })),
    lajes: lajes.map((l) => ({
      id: l.s.id, g: l.g, q: l.q,
      vigas: l.apoios.flatMap((a) => ('viga' in a ? a.trechos.map(([x0, x1]) => ({
        a: { x: a.viga.a.x + a.viga.u.x * x0, y: a.viga.a.y + a.viga.u.y * x0 },
        b: { x: a.viga.a.x + a.viga.u.x * x1, y: a.viga.a.y + a.viga.u.y * x1 },
      })) : [])),
      pilares: l.apoios.flatMap((a) => ('pilar' in a ? [a.pilar.centro] : [])),
    })),
    pendencias: [...pendencias.values()],
  };
}
