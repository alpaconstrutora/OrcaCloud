/**
 * Arranjo planar e extração de ambientes (PRD §12.2).
 *
 * Pipeline: eixos de parede/limite → snap de vértices por tolerância → divisão em
 * todas as interseções → grafo planar → half-edges → faces → descarte da face
 * externa → associação de buracos (ilhas) → ambientes.
 *
 * DETERMINISMO. Toda estrutura intermediária é ordenada explicitamente antes de ser
 * percorrida. Nada aqui depende da ordem de inserção em Map/Set nem da ordem em que
 * o usuário desenhou as paredes: dois roteiros de comando que produzem a mesma
 * geometria têm que produzir o mesmo conjunto de faces, na mesma ordem, com os
 * mesmos IDs. É esse o critério de saída do Spike A.
 */

import {
  type Point,
  type Segment,
  canonicalizeRing,
  cantoEntreEixos,
  cross,
  distanceSq,
  interiorPoint,
  intersectSegments,
  isInteriorCut,
  pointInPolygon,
  pointKey,
  pointsEqual,
  polygonArea,
  polygonPerimeter,
  projecaoNoSegmento,
  SENO_MINIMO_CANTO,
  signedArea,
} from './geom';
import { DEFAULT_TOLERANCE_MM } from './units';
import type { BlueprintModel, Level, ObjectId, OrigemDoLado, Space, VazioDoAmbiente, Wall } from './model';
import { pecasDasParedes, silhuetaDosPoligonos, type PecaDeCorpo } from './corpoDaParede';
// `contornoEmPlanta` e `FORMA_ESTRUTURAL` vêm de `model` — é import de VALOR, e
// não de tipo, porque a ponte estrutural precisa medir a pegada da peça.
import { ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM, FORMA_ESTRUTURAL, contornoEmPlanta } from './model';

interface Edge {
  from: number; // índice de vértice
  to: number;
}

interface HalfEdge {
  from: number;
  to: number;
  /** Ângulo de saída, usado só para ordenar o leque em torno do vértice. */
  angle: number;
  visited: boolean;
}

/**
 * Agrupa vértices a até `tolerance` mm num representante único.
 *
 * Ordena os pontos antes de agrupar. Sem essa ordenação o representante do grupo
 * dependeria de quem chegou primeiro, e desenhar as mesmas paredes em outra ordem
 * moveria um vértice por 1–2 mm — mudando o hash sem mudar o desenho.
 */
function snapVertices(
  raw: Point[],
  tolerance: number,
): { vertices: Point[]; indexOf: (p: Point) => number } {
  const sorted = [...raw].sort((p, q) => (p.x !== q.x ? p.x - q.x : p.y - q.y));

  const vertices: Point[] = [];
  const assignment = new Map<string, number>();

  // Malha uniforme de lado = tolerância. Um vértice a até `tolerance` de `p` está
  // necessariamente numa das 9 células vizinhas, então a busca deixa de varrer
  // todos os vértices já criados e passa a olhar um punhado.
  //
  // Isso era o gargalo real do arranjo: a varredura linear custava O(V²) e, numa
  // planta de 20 mil paredes, sozinha respondia pela maior parte dos 11,5 s.
  const cells = new Map<number, number[]>();
  const cellOf = (v: number) => Math.floor(v / tolerance);
  const cellKey = (cx: number, cy: number) => (cx + 250_000) * 500_001 + (cy + 250_000);

  const findNear = (p: Point): number => {
    const cx = cellOf(p.x);
    const cy = cellOf(p.y);
    // Menor índice entre os candidatos: preserva exatamente o critério antigo de
    // "o primeiro vértice dentro da tolerância", e com ele o resultado canônico.
    let best = -1;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = cells.get(cellKey(cx + dx, cy + dy));
        if (!bucket) continue;
        for (const index of bucket) {
          if (best !== -1 && index >= best) continue;
          if (distanceSq(vertices[index], p) <= tolerance * tolerance) best = index;
        }
      }
    }
    return best;
  };

  for (const p of sorted) {
    const key = pointKey(p);
    if (assignment.has(key)) continue;

    let found = findNear(p);
    if (found === -1) {
      vertices.push({ x: p.x, y: p.y });
      found = vertices.length - 1;
      const k = cellKey(cellOf(p.x), cellOf(p.y));
      const bucket = cells.get(k);
      if (bucket) bucket.push(found);
      else cells.set(k, [found]);
    }
    assignment.set(key, found);
  }

  const indexOf = (p: Point): number => {
    const direct = assignment.get(pointKey(p));
    if (direct !== undefined) return direct;
    return findNear(p);
  };

  return { vertices, indexOf };
}

/**
 * Componentes conexos do grafo, por union-find.
 *
 * Serve à contenção de buracos: num grafo CONEXO nenhuma face limitada contém
 * outra — todas são faces mínimas da mesma subdivisão. Aninhamento só existe entre
 * componentes distintos (a ilha solta dentro da sala). Saber disso derruba o teste
 * de contenção de O(F²) para "só entre componentes diferentes", que numa planta
 * comum — um único componente — é zero teste.
 */
function connectedComponents(vertexCount: number, edges: Edge[]): number[] {
  const parent = Array.from({ length: vertexCount }, (_, i) => i);

  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    while (parent[x] !== root) {
      const next = parent[x];
      parent[x] = root;
      x = next;
    }
    return root;
  };

  for (const e of edges) {
    const a = find(e.from);
    const b = find(e.to);
    if (a !== b) parent[a] = b;
  }

  return parent.map((_, i) => find(i));
}

/**
 * Divide cada segmento em todos os pontos onde outro segmento o toca ou cruza.
 * Depois disso, dois segmentos só compartilham vértices — nunca se cruzam no meio,
 * que é a pré-condição do grafo planar.
 */
function splitAtIntersections(segments: Segment[]): Segment[] {
  const n = segments.length;
  const cutPoints: Point[][] = segments.map(() => []);

  const boxes = segments.map((s) => ({
    minX: Math.min(s.a.x, s.b.x),
    minY: Math.min(s.a.y, s.b.y),
    maxX: Math.max(s.a.x, s.b.x),
    maxY: Math.max(s.a.y, s.b.y),
  }));

  // Malha uniforme sobre as caixas dos segmentos: dois segmentos só podem se cruzar
  // se dividirem alguma célula. Substitui as n²/2 comparações por uma varredura
  // proporcional à densidade local.
  //
  // Lado da célula = extensão média de um segmento, para que a parede típica cubra
  // poucas células. Derivado dos dados, portanto determinístico.
  let extentSum = 0;
  for (const b of boxes) extentSum += Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const cell = Math.max(1, Math.ceil(extentSum / Math.max(1, n)));

  const buckets = new Map<number, number[]>();
  const cellKey = (cx: number, cy: number) => (cx + 2_000_000) * 4_000_003 + (cy + 2_000_000);

  const candidates = new Set<number>();

  for (let i = 0; i < n; i++) {
    const b = boxes[i];
    const x0 = Math.floor(b.minX / cell);
    const x1 = Math.floor(b.maxX / cell);
    const y0 = Math.floor(b.minY / cell);
    const y1 = Math.floor(b.maxY / cell);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = cellKey(cx, cy);
        const bucket = buckets.get(k);
        if (bucket) {
          for (const j of bucket) candidates.add(j * n + i); // j < i sempre
          bucket.push(i);
        } else {
          buckets.set(k, [i]);
        }
      }
    }
  }

  for (const encoded of candidates) {
    // `lo` e `hi`, não `i` e `j`: a chave é `menor * n + maior`, então o quociente é
    // o MENOR índice. Chamar `intersectSegments` sempre com (menor, maior) importa —
    // ela parametriza a interseção sobre o primeiro argumento, e o arredondamento
    // do ponto depende disso. Inverter aqui produziria cortes 1 mm diferentes dos da
    // versão sem índice, e o payload canônico deixaria de bater.
    const lo = Math.floor(encoded / n);
    const hi = encoded % n;

    // Caixas disjuntas não se cruzam: rejeição barata antes da conta cara.
    const blo = boxes[lo];
    const bhi = boxes[hi];
    if (
      blo.maxX < bhi.minX ||
      bhi.maxX < blo.minX ||
      blo.maxY < bhi.minY ||
      bhi.maxY < blo.minY
    ) {
      continue;
    }

    const hit = intersectSegments(segments[lo], segments[hi]);

    if (hit.kind === 'point' && hit.at) {
      if (isInteriorCut(segments[lo].a, segments[lo].b, hit.at)) cutPoints[lo].push(hit.at);
      if (isInteriorCut(segments[hi].a, segments[hi].b, hit.at)) cutPoints[hi].push(hit.at);
    } else if (hit.kind === 'overlap' && hit.overlap) {
      for (const end of [hit.overlap.a, hit.overlap.b]) {
        if (isInteriorCut(segments[lo].a, segments[lo].b, end)) cutPoints[lo].push(end);
        if (isInteriorCut(segments[hi].a, segments[hi].b, end)) cutPoints[hi].push(end);
      }
    }
  }

  const out: Segment[] = [];
  for (let i = 0; i < n; i++) {
    const s = segments[i];

    // Dedupe por chave, e ORDEM TOTAL na comparação: distância, depois x, depois y.
    //
    // Só a distância não basta. Dois cortes distintos podem empatar em distância —
    // são pontos arredondados, não exatamente sobre a reta — e aí o resultado
    // passaria a depender da ordem em que os pares foram descobertos. Com o índice
    // espacial essa ordem mudou, então a ordem total deixou de ser cosmética e
    // virou o que mantém o payload canônico idêntico ao da versão sem índice.
    const deduped: Point[] = [];
    const seen = new Set<string>();
    for (const p of cutPoints[i]) {
      const key = pointKey(p);
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(p);
    }

    const cuts = deduped.sort((p, q) => {
      const d = distanceSq(s.a, p) - distanceSq(s.a, q);
      if (d !== 0) return d;
      return p.x !== q.x ? p.x - q.x : p.y - q.y;
    });

    let cursor = s.a;
    for (const cut of cuts) {
      if (!pointsEqual(cursor, cut)) out.push({ a: cursor, b: cut });
      cursor = cut;
    }
    if (!pointsEqual(cursor, s.b)) out.push({ a: cursor, b: s.b });
  }
  return out;
}

/**
 * Percorre as half-edges sempre virando o mais à direita possível.
 *
 * Essa regra de giro é o que faz cada ciclo fechar uma face mínima. Trocá-la por
 * "mais à esquerda" inverteria a orientação de todas as faces e a face externa
 * mudaria de sinal — motivo pelo qual ela não é uma preferência, e sim parte do
 * contrato do kernel.
 */
function extractFaces(vertices: Point[], edges: Edge[]): number[][] {
  const halfEdges: HalfEdge[] = [];
  const outgoing = new Map<number, number[]>();

  const addHalf = (from: number, to: number) => {
    const dx = vertices[to].x - vertices[from].x;
    const dy = vertices[to].y - vertices[from].y;
    const index = halfEdges.length;
    halfEdges.push({ from, to, angle: Math.atan2(dy, dx), visited: false });
    const list = outgoing.get(from) ?? [];
    list.push(index);
    outgoing.set(from, list);
  };

  for (const e of edges) {
    addHalf(e.from, e.to);
    addHalf(e.to, e.from);
  }

  // Leque de saída de cada vértice, ordenado por ângulo. Desempate pelo destino
  // mantém a ordem estável quando duas arestas saem exatamente na mesma direção.
  for (const [vertex, list] of outgoing) {
    list.sort((x, y) => {
      const d = halfEdges[x].angle - halfEdges[y].angle;
      return d !== 0 ? d : halfEdges[x].to - halfEdges[y].to;
    });
    outgoing.set(vertex, list);
  }

  const faces: number[][] = [];

  // Percorrer as half-edges em ordem de índice — determinístico.
  for (let start = 0; start < halfEdges.length; start++) {
    if (halfEdges[start].visited) continue;

    const cycle: number[] = [];
    let current = start;
    let guard = 0;

    while (!halfEdges[current].visited) {
      if (guard++ > halfEdges.length * 2) break; // grafo inconsistente
      halfEdges[current].visited = true;
      cycle.push(halfEdges[current].from);

      // Próxima: a gêmea da atual, girando um passo no leque do vértice de chegada.
      const arrivedAt = halfEdges[current].to;
      const twin = current % 2 === 0 ? current + 1 : current - 1;
      const fan = outgoing.get(arrivedAt) ?? [];
      const pos = fan.indexOf(twin);
      if (pos === -1) break;
      current = fan[(pos - 1 + fan.length) % fan.length];
    }

    if (cycle.length >= 3) faces.push(cycle);
  }

  return faces;
}

export interface ArrangementResult {
  spaces: Space[];
  /** Vértices de grau 1: pontas soltas que impedem o ambiente de fechar. */
  danglingVertices: Point[];
}

/**
 * Os segmentos que formam o arranjo de um nível.
 *
 * ⚠️ SÓ os limites `DIVISA`. O contorno de TERRENO fica FORA do arranjo, e
 * isso não é detalhe: um anel de lote em volta da casa fecharia uma face, a
 * face viraria `Space`, e `computeQuantities` derivaria PISO dela. Medido:
 * uma casa de 18,67 m² num lote de 30×30 passava a somar 900 m² de piso no
 * orçamento. Era o mesmo estrago que a ferramenta Parede faria com alvenaria
 * — só que na outra linha da planilha.
 *
 * `DIVISA` continua entrando, e é o que preserva o caso 11 (limite sem
 * material divide o ambiente como uma parede dividiria): dividir cômodo é
 * justamente o que ela sempre significou.
 *
 * Extraído para `buildArrangement` e `contornoExternoDoNivel` lerem a MESMA
 * lista. Duas cópias desta regra divergiriam no primeiro `kind` novo de
 * limite, e o sintoma seria um contorno externo que discorda dos ambientes.
 */
/**
 * PONTES ESTRUTURAIS — o segmento que uma peça de concreto empresta ao anel.
 *
 * ─── A EXCEÇÃO, E POR QUE ELA É ESTREITA ────────────────────────────────────
 *
 * A estrutura NÃO entra no arranjo planar (kernel 0.9.0, e o comentário de
 * `BlueprintModel.structures` explica: um pilar no meio da sala não pode partir
 * o ambiente nem reescrever rodapé e revestimento). Isso continua valendo — o
 * que muda aqui é um caso só, e ele é o inverso: quando a parede foi CORTADA
 * para dar lugar ao pilar, o pedaço que sumiu do grafo era justamente o que
 * fechava o anel. Sem repô-lo, cortar a parede zera o ambiente — medido: sala
 * de 4 × 3 m vai de 12,00 m² e 1 ambiente para 0,00 m² e nenhum.
 *
 * A peça não vira parede: a ponte existe só neste grafo. Ela não tem espessura,
 * não gera alvenaria e não aparece no quantitativo de paredes.
 *
 * ─── ESTRELA PELO CENTRO, E NÃO PONTA COM PONTA ─────────────────────────────
 *
 * Toda ponta de parede que cai dentro da pegada da peça ganha um segmento até o
 * CENTRO dela. Três razões, e a primeira sozinha já decide:
 *
 * 1. Com duas pontas colineares — o pilar no meio de uma parede reta — os dois
 *    segmentos recompõem exatamente o eixo que foi removido. Área e perímetro
 *    do ambiente ficam IDÊNTICOS aos de antes do corte, que é o que faz o corte
 *    ser de geometria e não de quantitativo.
 * 2. Num canto, os dois segmentos reproduzem a quina pelo mesmo ponto onde os
 *    eixos se cruzavam.
 * 3. Com três ou mais pontas, a estrela fecha todos os anéis. Ligar as pontas
 *    duas a duas criaria um triângulo fechado dentro do pilar — um "ambiente"
 *    de dois palmos que ninguém desenhou.
 *
 * ─── PONTA QUE SÓ ENCOSTA TAMBÉM GANHA PONTE ────────────────────────────────
 *
 * Não se pergunta se houve corte: pergunta-se se a ponta está DENTRO do
 * concreto. Quem desenhou a parede morrendo na face do pilar — sem cortar nada
 * — passa a ter o anel fechado, que é o que ele desenhou de qualquer forma.
 */
/**
 * Trecho que fecha o grafo sem ser parede — ponte em linha, ponte até o pilar, guarda-corpo e as pontes dele. No
 * arranjo dos VAZIOS (kernel 0.131.0) vira corpo: um retângulo desta espessura ao longo do trecho.
 */
type Ponte = Segment & { espessuraMm: number; dono: OrigemDoLado };

function pontesEstruturais(model: BlueprintModel, level: Level): Ponte[] {
  const estruturas = (model.structures ?? []).filter((s) => s.levelId === level.id);
  if (estruturas.length === 0) return [];

  const paredes = model.walls.filter((w) => w.levelId === level.id);
  if (paredes.length === 0) return [];

  // DESEMPENHO (16/12/2026, Garden: 446 pilares no tipo com 6 cópias em 75 s): roda a CADA comando em cada pavimento,
  // e cruzar toda peça com toda ponta era O(peças × paredes). As pontas vão para uma grade; cada peça testa só as das
  // células sob a caixa dela — na MESMA ordem de antes (parede, depois a → b), que o arranjo memoriza pela sequência.
  const CELULA = 1000;
  const grade = new Map<string, number[]>();
  paredes.forEach((w, i) => {
    for (const [k, p] of [[0, w.a], [1, w.b]] as const) {
      const chave = `${Math.floor(p.x / CELULA)},${Math.floor(p.y / CELULA)}`;
      const lista = grade.get(chave);
      if (lista) lista.push(i * 2 + k);
      else grade.set(chave, [i * 2 + k]);
    }
  });

  const pontes: Ponte[] = [];
  for (const s of estruturas) {
    // Só peça VERTICAL que atravessa o piso empresta ponte. Viga e laje passam
    // por cima da alvenaria — não é lugar dela substituir parede — e fundação
    // está enterrada. É o mesmo recorte de `ocupaPiso` no quantitativo, e pela
    // mesma razão: o que importa é o que a peça FAZ no plano do piso.
    if (FORMA_ESTRUTURAL[s.kind] !== 'PONTO') continue;
    if (!(s.baseMm <= 0 && s.baseMm + s.alturaMm > 0)) continue;

    const pegada = contornoEmPlanta(s);
    if (pegada.length < 3) continue;
    const centro = s.pontos[0];

    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pegada) {
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    const candidatas: number[] = [];
    for (let cx = Math.floor(x0 / CELULA); cx <= Math.floor(x1 / CELULA); cx++) {
      for (let cy = Math.floor(y0 / CELULA); cy <= Math.floor(y1 / CELULA); cy++) {
        const lista = grade.get(`${cx},${cy}`);
        if (lista) candidatas.push(...lista);
      }
    }
    candidatas.sort((a, b) => a - b);

    for (const c of candidatas) {
      const w = paredes[c >> 1];
      const ponta = (c & 1) === 0 ? w.a : w.b;
      if (ponta.x < x0 || ponta.x > x1 || ponta.y < y0 || ponta.y > y1) continue;
      if (!pointInPolygon(pegada, ponta)) continue;
      // Ponta exatamente no centro não vira segmento: seria degenerada, e o
      // grafo já a tem como vértice.
      if (ponta.x === centro.x && ponta.y === centro.y) continue;
      pontes.push({ a: { ...ponta }, b: { ...centro }, espessuraMm: w.thicknessMm, dono: { tipo: 'PAREDE', id: w.id } });
    }
  }
  return pontes;
}

/** Folga além da face com que a ponta do guarda-corpo ainda "encosta" na parede (desenho sem ímã). */
export const FOLGA_DO_GUARDA_CORPO_NA_PAREDE_MM = 50;
/** Abaixo disto o trecho do guarda-corpo é paralelo à parede (o mesmo 15° do encosto no editor). */
const SENO_DO_GUARDA_CORPO_PARALELO = Math.sin((15 * Math.PI) / 180);

/**
 * O GUARDA-CORPO FECHA AMBIENTE (05/12/2026, kernel 0.111.0). Pedido do usuário: "verifique por que onde existe
 * guarda corpo o ambiente não está sendo criado" — e, diante da causa, a decisão "fechar ambiente". Até aqui o
 * guarda-corpo ficava FORA do arranjo (E7.3): a varanda em U fechada por guarda-corpo ficava aberta e não virava
 * ambiente, nem piso no quantitativo. O CORRIMÃO continua fora — corre ao lado de escada e rampa, não cerca piso.
 *
 * Três cuidados, cada um um ambiente falso que apareceu sem ele:
 * - A PONTA que cai dentro do corpo de uma parede (até a face + `FOLGA_DO_GUARDA_CORPO_NA_PAREDE_MM`) ganha uma
 *   ponte até o EIXO dela — é lá que o arranjo enxerga a parede. Sem ponte, guarda-corpo desenhado até a face
 *   (o normal no DXF) não fecha nada.
 * - Ponta de trecho PARALELO à parede só liga numa PONTA da parede (o canto), nunca de lado: puxá-la ao eixo
 *   fecharia uma faixa entre o guarda-corpo rente e a parede (a regra de `utils/blueprintGuardaCorpoEncosto`).
 * - Trecho que corre DENTRO do corpo de uma parede (sobre a mureta, rente à face) não entra: a parede já fecha
 *   ali, e ele só criaria a mesma faixa.
 */
function trechosDoGuardaCorpo(model: BlueprintModel, level: Level): Ponte[] {
  const gcs = (model.guardaCorpos ?? []).filter((g) => g.levelId === level.id && g.tipo === 'GUARDA_CORPO');
  if (gcs.length === 0) return [];
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  const referencial = (w: (typeof paredes)[number]) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    return { L, ux: (w.b.x - w.a.x) / L, uy: (w.b.y - w.a.y) / L, alcance: w.thicknessMm / 2 + FOLGA_DO_GUARDA_CORPO_NA_PAREDE_MM };
  };
  const refs = paredes.filter((w) => w.a.x !== w.b.x || w.a.y !== w.b.y).map((w) => ({ w, ...referencial(w) }));
  /** O trecho corre dentro do corpo de alguma parede, paralelo a ela, na maior parte do comprimento. */
  const dentroDeParede = (a: Point, b: Point) => {
    const Lg = Math.hypot(b.x - a.x, b.y - a.y);
    if (Lg === 0) return true;
    return refs.some(({ w, L, ux, uy, alcance }) => {
      if (Math.abs(((b.x - a.x) * -uy + (b.y - a.y) * ux) / Lg) >= SENO_DO_GUARDA_CORPO_PARALELO) return false;
      const lado = (q: Point) => Math.abs((q.x - w.a.x) * -uy + (q.y - w.a.y) * ux);
      if (Math.max(lado(a), lado(b)) > alcance) return false;
      const t = (q: Point) => (q.x - w.a.x) * ux + (q.y - w.a.y) * uy;
      return Math.min(Math.max(t(a), t(b)), L) - Math.max(Math.min(t(a), t(b)), 0) >= 0.5 * Lg;
    });
  };
  /** Onde a ponta `p` (de um trecho que vem de `de`) encosta numa parede: o ponto do eixo e a distância; ou nada. */
  const naParede = (p: Point, de: Point): { q: Point; d: number } | null => {
    const Lg = Math.hypot(p.x - de.x, p.y - de.y) || 1;
    let melhor: { q: Point; d: number } | null = null;
    for (const { w, L, ux, uy, alcance } of refs) {
      const t = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy;
      const paralelo = Math.abs(((p.x - de.x) * -uy + (p.y - de.y) * ux) / Lg) < SENO_DO_GUARDA_CORPO_PARALELO;
      let q: Point;
      if (paralelo) {
        // Só no canto: a ponta da parede mais perto, se a ponta do guarda-corpo está nela.
        q = t <= L / 2 ? w.a : w.b;
      } else {
        if (t < -alcance || t > L + alcance) continue;
        const tc = Math.max(0, Math.min(L, t));
        q = { x: Math.round(w.a.x + ux * tc), y: Math.round(w.a.y + uy * tc) };
      }
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d > (paralelo ? alcance : Math.hypot(alcance, Math.max(0, -t, t - L)))) continue;
      if (!melhor || d < melhor.d) melhor = { q, d };
    }
    return melhor;
  };
  /** Onde a ponta `p` encosta noutro guarda-corpo (o canto de dois trechos importados separados), ou nada. */
  const noutro = (p: Point, proprio: number, vivos: ReadonlySet<number>): { q: Point; d: number } | null => {
    let melhor: { q: Point; d: number } | null = null;
    for (const k of vivos) {
      if (k === proprio) continue;
      const pts = gcs[k].pontos;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2));
        const q = { x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) };
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d <= FOLGA_DO_GUARDA_CORPO_NA_PAREDE_MM && (!melhor || d < melhor.d)) melhor = { q, d };
      }
    }
    return melhor;
  };
  // SÓ ENTRA O GUARDA-CORPO PRESO NAS DUAS PONTAS (numa parede ou noutro guarda-corpo preso). O solto numa ponta
  // não fecha nada — e, entrando, ainda partiria o eixo da parede onde encosta, pondo um vértice a mais no
  // contorno do ambiente (o mesmo piso com outro hash: o marco da casa de 2 pavimentos acusou).
  const pontas = gcs.map((g) => {
    const n = g.pontos.length;
    return n < 2 ? null : ([[g.pontos[0], g.pontos[1]], [g.pontos[n - 1], g.pontos[n - 2]]] as const);
  });
  const naParedeDe = pontas.map((pp) => (pp ? pp.map(([p, de]) => naParede(p, de)) : null));
  // Polilinha inválida (< 2 vértices) é recusada pela invariante, que roda DEPOIS do arranjo: aqui só não entra.
  const vivos = new Set(gcs.map((_, k) => k).filter((k) => pontas[k] !== null));
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const k of [...vivos]) {
      const presa = pontas[k]!.every(([p], e) => naParedeDe[k]![e] !== null || noutro(p, k, vivos) !== null);
      if (!presa) {
        vivos.delete(k);
        mudou = true;
      }
    }
  }
  const saida: Ponte[] = [];
  for (const k of [...vivos].sort((x, y) => x - y)) {
    const pts = gcs[k].pontos;
    const espessuraMm = gcs[k].espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM;
    const dono: OrigemDoLado = { tipo: 'GUARDA_CORPO', id: gcs[k].id };
    for (let i = 1; i < pts.length; i++) if (!dentroDeParede(pts[i - 1], pts[i])) saida.push({ a: pts[i - 1], b: pts[i], espessuraMm, dono });
    pontas[k]!.forEach(([p], e) => {
      const alvo = naParedeDe[k]![e] ?? noutro(p, k, vivos);
      if (alvo && alvo.d > 0) saida.push({ a: p, b: alvo.q, espessuraMm, dono });
    });
  }
  return saida;
}

/**
 * PAREDES EM LINHA, ESPESSURAS DIFERENTES, ENCOSTADAS PONTA COM PONTA (08/12/2026, kernel 0.115.0; print do Banheiro
 * Un. 103). Alinhadas pela FACE, uma de 20 e outra de 15 cm têm os eixos deslocados de 25 mm: as pontas se encostam
 * mas nunca coincidem, e o snap (5 mm) não as unia — as duas ficavam "soltas", o Juntar não tinha o que fazer e o
 * ambiente vazava pela fresta (no rascunho real, o mesmo "Banheiro" dos dois lados da parede).
 *
 * A ponta da parede que encosta — no próprio eixo, até a tolerância — na ponta de uma parede PARALELA que segue
 * para o outro lado ganha uma ponte até ela, quando a mais fina CABE na largura da mais grossa (desalinho até meia
 * diferença de espessura). A ponte fica dentro do corpo da grossa: nada anda nem gira. Mesma espessura deslocada
 * de lado NÃO entra — é a junta paralela desfeita do DXF, que `juncoesParalelasProximas` conserta.
 */
function encostaEmLinha(w: Wall, p: Point, longeW: Point, o: Wall, q: Point, longeO: Point, tolerance: number): boolean {
  const ux = p.x - longeW.x;
  const uy = p.y - longeW.y;
  const cw = Math.hypot(ux, uy);
  const vx = longeO.x - q.x;
  const vy = longeO.y - q.y;
  const co = Math.hypot(vx, vy);
  if (cw === 0 || co === 0) return false;
  // Paralelas, e a outra SEGUE para o lado de fora (lado a lado não é continuação).
  if (Math.abs(ux * vy - uy * vx) / (cw * co) >= SENO_MINIMO_CANTO) return false;
  if (ux * vx + uy * vy <= 0) return false;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  // Ao longo do eixo: encostada (até a tolerância de folga) ou ENTRANDO no corpo da outra até uma espessura da
  // grossa (0.116.0 — no rascunho real, encostada arrastando, a de 15 cm entrou 18 mm na de 20 cm). Mais que
  // isso já é correr lado a lado.
  const aoLongo = (dx * ux + dy * uy) / cw;
  if (aoLongo > tolerance || aoLongo < -Math.max(w.thicknessMm, o.thicknessMm)) return false;
  const lateral = Math.abs((dx * uy - dy * ux) / cw);
  // Até a tolerância o snap já une; além da meia diferença, a fina sai da largura da grossa.
  const folgaLateral = Math.abs(w.thicknessMm - o.thicknessMm) / 2 + tolerance;
  return lateral > tolerance && lateral <= folgaLateral;
}

/**
 * MEMÓRIA DAS PONTES EM LINHA (16/12/2026, Garden: 433 pilares em 47 s). As pontes são função PURA das pontas e
 * espessuras das paredes do nível — e todo comando as recalculava, O(n²), em cada pavimento com paredes (o tipo e
 * as 6 cópias, que têm as mesmas paredes). Lançar pilar, viga ou laje não mexe em parede: a memória responde.
 */
const MEMORIA_DAS_PONTES = new Map<string, Ponte[]>();
const MAX_MEMORIA_DAS_PONTES = 64;

function pontesEmLinha(paredes: readonly Wall[], tolerance: number): Ponte[] {
  let chave = `${tolerance}|`;
  for (const w of paredes) chave += `${w.a.x},${w.a.y},${w.b.x},${w.b.y},${w.thicknessMm};`;
  let pontes = MEMORIA_DAS_PONTES.get(chave);
  if (!pontes) {
    pontes = calcularPontesEmLinha(paredes, tolerance);
    if (MEMORIA_DAS_PONTES.size >= MAX_MEMORIA_DAS_PONTES) MEMORIA_DAS_PONTES.delete(MEMORIA_DAS_PONTES.keys().next().value!);
    MEMORIA_DAS_PONTES.set(chave, pontes);
  }
  return pontes.map((g) => ({ a: { ...g.a }, b: { ...g.b }, espessuraMm: g.espessuraMm, dono: g.dono }));
}

function calcularPontesEmLinha(paredes: readonly Wall[], tolerance: number): Ponte[] {
  const pontes: Ponte[] = [];
  for (let i = 0; i < paredes.length; i++) {
    const w = paredes[i];
    for (const [p, longeW] of [[w.a, w.b], [w.b, w.a]] as const) {
      for (let j = i + 1; j < paredes.length; j++) {
        const o = paredes[j];
        // DESEMPENHO (16/12/2026, Garden: 433 pilares em 47 s): roda a CADA comando em cada pavimento com paredes, O(n²).
        // `encostaEmLinha` só aceita ponta a menos de uma espessura ao longo e meia diferença + tolerância de lado —
        // além de 2 × (espessura maior + tolerância) em x ou y nada pode encostar. Corte barato, mesmo resultado.
        const raio = 2 * (Math.max(w.thicknessMm, o.thicknessMm) + tolerance);
        for (const [q, longeO] of [[o.a, o.b], [o.b, o.a]] as const) {
          if (Math.abs(q.x - p.x) > raio || Math.abs(q.y - p.y) > raio) continue;
          if (encostaEmLinha(w, p, longeW, o, q, longeO, tolerance)) pontes.push({ a: { ...p }, b: { ...q }, espessuraMm: Math.min(w.thicknessMm, o.thicknessMm), dono: { tipo: 'PAREDE', id: w.id } });
        }
      }
    }
  }
  return pontes;
}

/**
 * A parede em que a ponta `end` de `w` CONTINUA — a mesma regra das pontes em linha (14/12/2026). O desenho da planta
 * fecha cada ponta com uma linha; na continuação alinhada pela face (20 + 15 cm, eixos a 25 mm) essa linha atravessava
 * o encontro — a varanda do Garden: "a parede de 20 e 15 não se uniram". Quem desenha pergunta aqui se a ponta segue.
 */
export function paredeQueContinuaNaPonta(paredes: readonly Wall[], w: Wall, end: 'a' | 'b', tolerance = DEFAULT_TOLERANCE_MM): Wall | null {
  const p = w[end];
  const longeW = end === 'a' ? w.b : w.a;
  for (const o of paredes) {
    if (o.id === w.id) continue;
    if (encostaEmLinha(w, p, longeW, o, o.a, o.b, tolerance) || encostaEmLinha(w, p, longeW, o, o.b, o.a, tolerance)) return o;
  }
  return null;
}

/** O que entra no arranjo de um nível, separado por papel (o arranjo de eixo usa tudo como linha; o dos vazios, como corpo). */
interface EntradaDoNivel {
  paredes: Wall[];
  emLinha: Ponte[];
  limites: Segment[];
  estruturais: Ponte[];
  guardaCorpo: Ponte[];
}

/**
 * SEPARADOR SOBRE A PAREDE (kernel 0.137.0, 18/12/2026): corre paralelo a paredes retas e está, de ponta a ponta, no
 * corpo delas ou na face — no canto, até a face de fora da parede que cruza a ponta. A parede já separa ali; contado, ele fechava o ambiente pela FACE — a Área Técnica do Garden,
 * três lados rentes às paredes, ficava 100 mm afastada dos cômodos da própria unidade e o tracejado a cercava. O que
 * passa da ponta da parede, ou a cruza, conta inteiro.
 */
function separadorSobreParede(s: Segment, paredes: readonly Wall[], tolerance: number): boolean {
  const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  if (L === 0) return false;
  const u = { x: (s.b.x - s.a.x) / L, y: (s.b.y - s.a.y) / L };
  const cobertos: [number, number][] = [];
  for (const w of paredes) {
    if (w.arco) continue;
    const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (Lw === 0) continue;
    const v = { x: (w.b.x - w.a.x) / Lw, y: (w.b.y - w.a.y) / Lw };
    if (Math.abs(u.x * v.y - u.y * v.x) > SENO_DE_PARALELO_NO_ANEL) continue;
    const afastamento = (p: Point) => Math.abs((p.x - w.a.x) * v.y - (p.y - w.a.y) * v.x);
    if (Math.max(afastamento(s.a), afastamento(s.b)) > w.thicknessMm / 2 + tolerance) continue;
    const alemDeA = sobraNoCanto(w, w.a, { x: -v.x, y: -v.y }, paredes, tolerance);
    const alemDeB = sobraNoCanto(w, w.b, v, paredes, tolerance);
    const ta = (w.a.x - v.x * alemDeA - s.a.x) * u.x + (w.a.y - v.y * alemDeA - s.a.y) * u.y;
    const tb = (w.b.x + v.x * alemDeB - s.a.x) * u.x + (w.b.y + v.y * alemDeB - s.a.y) * u.y;
    cobertos.push([Math.min(ta, tb), Math.max(ta, tb)]);
  }
  let ate = 0;
  for (const [de, fim] of cobertos.sort((x, y) => x[0] - y[0])) {
    if (de > ate + tolerance) return false;
    ate = Math.max(ate, fim);
  }
  return ate >= L - tolerance;
}

/** Quanto o corpo segue além da ponta `p` de `w`, na direção `fora`: até a outra face da parede que cruza a ponta. */
function sobraNoCanto(w: Wall, p: Point, fora: Point, paredes: readonly Wall[], tolerance: number): number {
  let sobra = 0;
  for (const o of paredes) {
    if (o.id === w.id || o.arco) continue;
    const Lo = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
    if (Lo === 0) continue;
    const q = { x: (o.b.x - o.a.x) / Lo, y: (o.b.y - o.a.y) / Lo };
    const seno = fora.x * q.y - fora.y * q.x;
    if (Math.abs(seno) < 0.5) continue;
    const t = (p.x - o.a.x) * q.x + (p.y - o.a.y) * q.y;
    const folga = w.thicknessMm / 2 + tolerance;
    if (t < -folga || t > Lo + folga) continue;
    const d = ((p.x - o.a.x) * q.y - (p.y - o.a.y) * q.x) * Math.sign(seno);
    if (Math.abs(d) > o.thicknessMm / 2 + tolerance) continue;
    sobra = Math.max(sobra, (o.thicknessMm / 2 - d) / Math.abs(seno));
  }
  return sobra;
}

function entradaDoNivel(model: BlueprintModel, level: Level, tolerance: number): EntradaDoNivel {
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  return {
    paredes,
    emLinha: pontesEmLinha(paredes, tolerance),
    limites: model.boundaries
      .filter((b) => b.levelId === level.id && b.kind !== 'TERRENO' && b.kind !== 'RESTRICAO' && !separadorSobreParede(b, paredes, tolerance))
      .map((b) => ({ a: b.a, b: b.b })),
    estruturais: pontesEstruturais(model, level),
    guardaCorpo: trechosDoGuardaCorpo(model, level),
  };
}

/** Os segmentos do arranjo de EIXO, na ordem de sempre (a memória e o payload dependem dela). */
function segmentosDaEntrada(e: EntradaDoNivel): Segment[] {
  return [...e.paredes.map((w) => ({ a: w.a, b: w.b })), ...e.emLinha, ...e.limites, ...e.estruturais, ...e.guardaCorpo];
}

function segmentosDoNivel(model: BlueprintModel, level: Level, tolerance = DEFAULT_TOLERANCE_MM): Segment[] {
  return segmentosDaEntrada(entradaDoNivel(model, level, tolerance));
}

/**
 * MEMÓRIA DO ARRANJO (03/10/2026, pendências do Estudo de Massa). O arranjo é função PURA dos segmentos do nível
 * (paredes, limites que não são de terreno, pontes estruturais) e da tolerância — e todo comando recalculava os
 * ambientes de TODOS os pavimentos (`recomputeSpaces`). Num prédio com o pavimento tipo e 6 cópias vivas, cada
 * comando fazia 7 arranjos iguais ou inalterados: a planta das unidades de um bloco em H (~650 comandos) passava de
 * 40 s. Memorizado pela assinatura dos segmentos: o pavimento que não mudou não recalcula, e a cópia (mesmos
 * segmentos do tipo) reaproveita o do tipo. O id do ambiente é por pavimento (`spc_<nível>_<ordinal>`) — o modelo
 * guarda a ordem, e o id é refeito para o nível pedido. Cada chamada devolve objetos NOVOS (as etiquetas os mudam).
 */
const MEMORIA_DO_ARRANJO = new Map<string, { spaces: Omit<Space, 'id' | 'levelId'>[]; danglingVertices: Point[] }>();
const MAX_MEMORIA_DO_ARRANJO = 256;

function assinaturaDosSegmentos(segmentos: readonly Segment[], tolerance: number): string {
  let s = `${tolerance}|`;
  for (const g of segmentos) s += `${g.a.x},${g.a.y},${g.b.x},${g.b.y};`;
  return s;
}

const copiaDoAnel = (r: readonly Point[]): Point[] => r.map((p) => ({ x: p.x, y: p.y }));

function espacosDaMemoria(m: { spaces: Omit<Space, 'id' | 'levelId'>[]; danglingVertices: Point[] }, level: Level): ArrangementResult {
  return {
    spaces: m.spaces.map((sp, i) => ({
      id: `spc_${level.id}_${String(i + 1).padStart(4, '0')}`,
      levelId: level.id,
      ring: copiaDoAnel(sp.ring),
      holes: sp.holes.map(copiaDoAnel),
      areaMm2: sp.areaMm2,
      perimeterMm: sp.perimeterMm,
      ...(sp.vazio ? { vazio: { ring: copiaDoAnel(sp.vazio.ring), holes: sp.vazio.holes.map(copiaDoAnel), origens: sp.vazio.origens.map((o) => ({ ...o })) } } : {}),
    })),
    danglingVertices: m.danglingVertices.map((p) => ({ x: p.x, y: p.y })),
  };
}

/**
 * Reconstrói os ambientes de um nível a partir das paredes e limites.
 *
 * A face não limitada de cada componente é descartada por ter área com sinal
 * negativo na convenção de giro adotada. Anel contido em outro vira buraco do menor
 * anel que o contém — e continua sendo ambiente por direito próprio.
 */
export function buildArrangement(
  model: BlueprintModel,
  level: Level,
  tolerance = DEFAULT_TOLERANCE_MM,
): ArrangementResult {
  const entrada = entradaDoNivel(model, level, tolerance);
  const rawSegments = segmentosDaEntrada(entrada);

  if (rawSegments.length === 0) return { spaces: [], danglingVertices: [] };

  const chave = `${assinaturaDosSegmentos(rawSegments, tolerance)}#${assinaturaDosCorpos(entrada)}`;
  const lembrado = MEMORIA_DO_ARRANJO.get(chave);
  if (lembrado) return espacosDaMemoria(lembrado, level);
  const eixo = arranjoDosSegmentos(rawSegments, level, tolerance);
  const espacos = ambientesPeloVazio(eixo.spaces, entrada, level, tolerance);
  const memoria = { spaces: espacos, danglingVertices: eixo.danglingVertices };
  MEMORIA_DO_ARRANJO.set(chave, espacosDaMemoria(memoria, level));
  if (MEMORIA_DO_ARRANJO.size > MAX_MEMORIA_DO_ARRANJO) MEMORIA_DO_ARRANJO.delete(MEMORIA_DO_ARRANJO.keys().next().value!);
  return espacosDaMemoria(memoria, level);
}

/** O que muda o CORPO e não aparece nas pontas: espessura e forma da parede, espessura das pontes. */
function assinaturaDosCorpos(e: EntradaDoNivel): string {
  let s = '';
  for (const w of e.paredes) s += `${w.thicknessMm}${w.arco ? 'a' : ''}${w.cortina ? 'c' : ''},`;
  for (const p of e.emLinha) s += `${p.espessuraMm},`;
  for (const p of e.estruturais) s += `${p.espessuraMm},`;
  for (const p of e.guardaCorpo) s += `${p.espessuraMm},`;
  return s;
}

/**
 * ─── AMBIENTE PELO VAZIO ENTRE OS CORPOS (kernel 0.131.0, 17/12/2026) ───────────────────────────────────────────
 *
 * Decisão do usuário no plano das paredes BIM (`docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`, opção B):
 * o ambiente é o VAZIO entre os corpos, como o "room bounding" do Revit. *"Fisicamente uma parede termina na face
 * externa na parede que se liga"* — e a ponta que para ali, dentro do corpo da vizinha mas longe do eixo dela, deixava
 * o anel de eixo aberto e o ambiente sumia (no Garden, 12 pontas 25–30 mm fora do eixo).
 *
 * O arranjo dos vazios roda sobre a SILHUETA dos corpos — paredes recortadas nas junções e cada ponte de hoje
 * (em linha, até o pilar, guarda-corpo) como retângulo da sua espessura — mais os separadores. Separador a até
 * `tolerance` da face vai à face: desenhado a 0,5–1,5 mm dela (o canto da Torre B do Garden), ficaria solto.
 * Face cujo ponto interior cai num corpo é o próprio corpo, não ambiente.
 *
 * Ambiente de eixo sem vazio cujo interior cai em corpo (a faixa entre um separador na face e o eixo) sai (0.134.0).
 *
 * O ANEL DE EIXO FICA. ~110 arquivos leem `Space.ring` como eixo (área de eixo, privativa da NBR 12721, IFC, hash,
 * id posicional), e 450 dos 784 anéis do Garden têm vértices colineares (onde outra parede encosta pelo lado de
 * fora) que nenhum anel derivado do vazio reproduziria. Por isso, vazio que cai em UM ambiente de eixo leva o anel
 * dele intacto; só o ambiente que apenas o vazio fecha (ou o de eixo que o vazio parte em dois) ganha anel derivado.
 * Ambiente de eixo sem vazio (os corpos o cobrem) fica como era, sem `vazio`.
 */
function ambientesPeloVazio(eixo: Space[], e: EntradaDoNivel, level: Level, tolerance: number): Omit<Space, 'id' | 'levelId'>[] {
  const corpos: PecaDeCorpo[] = pecasDasParedes(e.paredes);
  for (const p of [...e.emLinha, ...e.estruturais, ...e.guardaCorpo]) {
    const r = retanguloDoTrecho(p.a, p.b, Math.max(1, p.espessuraMm));
    if (r) corpos.push({ poligono: r, eixo: { a: p.a, b: p.b }, dono: p.dono });
  }
  const semVazio = eixo.map(({ id: _id, levelId: _l, ...resto }) => resto);
  if (corpos.length === 0) return semVazio;

  // "Dentro de corpo" olha também a FAIXA reta de cada parede (eixo ± meia espessura, sem mitra): onde duas paredes
  // iguais se sobrepõem (o original e o espelho de um grupo no mesmo eixo) a mitra deixa frestas de milímetros na
  // união — 0,005 m² que não são ambiente. A faixa só serve de prova: a silhueta continua pelos corpos.
  const provas = [
    ...corpos.map((c) => c.poligono),
    ...e.paredes.map((w) => retanguloDoTrecho(w.a, w.b, w.thicknessMm)).filter((r): r is Point[] => !!r),
  ];
  const caixas = provas.map(caixaDe);
  const dentroDeCorpo = (p: Point) => provas.some((r, k) => naCaixa(caixas[k], p) && pointInPolygon(r, p));
  const corpoAtras = indiceDosCorpos(corpos);
  const vazios: VazioDoAmbiente[] = vaziosEntreOsCorpos(corpos, e.limites, level, tolerance)
    .filter((v) => !dentroDeCorpo(interiorPoint(v.ring, v.holes)))
    .map((v) => ({
      ring: v.ring,
      holes: v.holes,
      origens: [...origensDoAnel(v.ring, 1, corpoAtras), ...v.holes.flatMap((h) => origensDoAnel(h, -1, corpoAtras))],
    }));

  // FRESTA (kernel 0.135.0, 18/12/2026): vazio onde não cabe um círculo de `LARGURA_MINIMA_DO_AMBIENTE_MM` — afinar
  // uma parede colada numa paralela abria 25 mm entre as duas, e eles viravam ambiente de 0,025 m². Não é ambiente:
  // não conta como vazio do ambiente de eixo que o contém nem gera ambiente derivado; o ambiente de eixo cujos vazios
  // eram todos fresta sai (sem isso voltaria pela regra do "ambiente de eixo sem vazio").
  const fresta = vazios.map((v) => !cabeCirculo(v.ring, v.holes, LARGURA_MINIMA_DO_AMBIENTE_MM / 2));

  // Cada vazio vai ao MENOR ambiente de eixo que contém o ponto interior dele (fora dos furos).
  const caixasDoEixo = eixo.map((s) => caixaDe(s.ring));
  const porAmbiente = new Map<number, number[]>();
  const comFresta = new Set<number>();
  const soltos: number[] = [];
  vazios.forEach((v, k) => {
    const p = interiorPoint(v.ring, v.holes);
    let dono = -1;
    eixo.forEach((s, i) => {
      if (!naCaixa(caixasDoEixo[i], p) || !pointInPolygon(s.ring, p) || s.holes.some((h) => pointInPolygon(h, p))) return;
      if (dono === -1 || s.areaMm2 < eixo[dono].areaMm2) dono = i;
    });
    if (fresta[k]) {
      if (dono !== -1) comFresta.add(dono);
    } else if (dono === -1) soltos.push(k);
    else porAmbiente.set(dono, [...(porAmbiente.get(dono) ?? []), k]);
  });

  const saida: Omit<Space, 'id' | 'levelId'>[] = [];
  semVazio.forEach((s, i) => {
    const meus = porAmbiente.get(i) ?? [];
    if (meus.length === 1) saida.push({ ...s, vazio: vazios[meus[0]] });
    else if (meus.length === 0 && comFresta.has(i)) {
      // Só fresta (e corpo) dentro do anel de eixo: não é ambiente.
    }
    // FAIXA DENTRO DA PAREDE (kernel 0.134.0, 18/12/2026): no Garden, separadores nas FACES das paredes da escada (o
    // contorno de fora e o de dentro) fechavam, com o eixo, faixas em U dentro do corpo — ambientes "a classificar" de
    // 0,5 m² que ninguém desenhou. Ambiente de eixo sem vazio, com lado sobre um separador e interior no corpo de parede,
    // não é ambiente: sai. Sem separador (o triângulo das paredes oblíquas que se cruzam) fica como era.
    else if (meus.length === 0) {
      if (!(ladoSobreSeparador(s.ring, e.limites, tolerance) && dentroDeCorpo(interiorPoint(s.ring, s.holes)))) saida.push(s);
    }
    else soltos.push(...meus);
  });
  for (const k of soltos) {
    const derivado = ambienteDerivadoDoVazio(vazios[k], corpos);
    if (derivado) saida.push(derivado);
  }
  // A mesma ordem canônica do arranjo (pelo vértice inicial); estável, então só de eixo = a ordem de sempre.
  return saida.sort((a, b) => (a.ring[0].x !== b.ring[0].x ? a.ring[0].x - b.ring[0].x : a.ring[0].y - b.ring[0].y));
}

/** Abaixo desta largura (mm) o vazio entre as paredes é FRESTA, não ambiente — "menos de 50 mm" (usuário, 18/12/2026). */
export const LARGURA_MINIMA_DO_AMBIENTE_MM = 50;

/**
 * Cabe um círculo de `raio` dentro do polígono (anel menos furos)? É o "mais largo que 2·raio em algum lugar". Busca
 * por quadrados (a do polo de inacessibilidade): o centro de cada quadrado dá a distância à borda; o quadrado cujo
 * melhor caso (distância + meia diagonal) não chega ao raio é descartado; os outros se dividem em quatro. Para no
 * primeiro centro com folga — num ambiente de verdade, o primeiro. Folga de 0,01 mm no raio: a largura exata conta
 * como cabe.
 */
function cabeCirculo(anel: readonly Point[], furos: readonly (readonly Point[])[], raio: number): boolean {
  const xs = anel.map((p) => p.x);
  const ys = anel.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const largura = Math.max(...xs) - x0;
  const altura = Math.max(...ys) - y0;
  if (Math.min(largura, altura) < 2 * raio) return false;
  const bordas = [anel, ...furos];
  const distanciaComSinal = (p: Point): number => {
    let d = Infinity;
    for (const b of bordas) {
      for (let i = 0; i < b.length; i++) {
        const q = projecaoNoTrecho(p, b[i], b[(i + 1) % b.length]);
        d = Math.min(d, Math.hypot(p.x - q.x, p.y - q.y));
      }
    }
    const dentro = pointInPolygon(anel as Point[], p) && !furos.some((h) => pointInPolygon(h as Point[], p));
    return dentro ? d : -d;
  };
  const alvo = raio - 0.01;
  const lado = Math.min(largura, altura);
  const pilha: { x: number; y: number; h: number }[] = [];
  for (let x = x0; x < x0 + largura; x += lado) for (let y = y0; y < y0 + altura; y += lado) pilha.push({ x: x + lado / 2, y: y + lado / 2, h: lado / 2 });
  while (pilha.length > 0) {
    const c = pilha.pop()!;
    const d = distanciaComSinal(c);
    if (d >= alvo) return true;
    if (d + c.h * Math.SQRT2 < alvo) continue;
    const h = c.h / 2;
    pilha.push({ x: c.x - h, y: c.y - h, h }, { x: c.x + h, y: c.y - h, h }, { x: c.x - h, y: c.y + h, h }, { x: c.x + h, y: c.y + h, h });
  }
  return false;
}

/** Algum lado do anel corre sobre um separador (o meio do lado a até `tolerance` dele). */
function ladoSobreSeparador(anel: readonly Point[], limites: readonly Segment[], tolerance: number): boolean {
  if (limites.length === 0) return false;
  for (let i = 0; i < anel.length; i++) {
    const p = anel[i];
    const q = anel[(i + 1) % anel.length];
    const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    for (const l of limites) {
      const r = projecaoNoTrecho(m, l.a, l.b);
      if (Math.hypot(m.x - r.x, m.y - r.y) <= tolerance) return true;
    }
  }
  return false;
}

/** Os vazios (anel e furos, giro anti-horário) entre os corpos, cortados pelos separadores. */
function vaziosEntreOsCorpos(corpos: readonly PecaDeCorpo[], limites: readonly Segment[], level: Level, tolerance: number): { ring: Point[]; holes: Point[][] }[] {
  const silhueta = silhuetaDosPoligonos(corpos.map((c) => c.poligono));
  const naFace = (p: Point): Point => {
    let melhor = p;
    let dMin = Infinity;
    for (const s of silhueta) {
      const q = projecaoNoTrecho(p, s.a, s.b);
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < dMin) {
        dMin = d;
        melhor = q;
      }
    }
    return dMin > 0 && dMin <= tolerance ? melhor : p;
  };
  const segmentos: Segment[] = [...silhueta, ...limites.map((l) => ({ a: naFace(l.a), b: naFace(l.b) }))];
  return arranjoDosSegmentos(segmentos, level, tolerance).spaces.map((s) => ({ ring: s.ring, holes: s.holes }));
}

/** Ambiente que só o vazio fecha: o anel de EIXO sai do vazio, cada lado levado da face ao eixo do corpo atrás dele. */
function ambienteDerivadoDoVazio(v: VazioDoAmbiente, corpos: readonly PecaDeCorpo[]): Omit<Space, 'id' | 'levelId'> | null {
  const anel = anelDeEixoDoVazio(v.ring, corpos, 1);
  if (!anel) return null;
  const ring = canonicalizeRing(anel);
  // Furo de corpo solto (parede no meio da sala) colapsa no eixo dela: área zero, não é furo do anel de eixo.
  const holes = v.holes
    .map((h) => anelDeEixoDoVazio(h, corpos, -1))
    .filter((h): h is Point[] => !!h && polygonArea(h) > 1)
    .map(canonicalizeRing);
  const grossArea = polygonArea(ring);
  return {
    ring,
    holes,
    areaMm2: grossArea - holes.reduce((t, h) => t + polygonArea(h), 0),
    perimeterMm: polygonPerimeter(ring),
    vazio: v,
  };
}

/**
 * Cada lado do anel (anti-horário) vai para fora do ambiente — `sinal` 1 no anel, −1 no furo — até o EIXO do corpo
 * que está do outro lado dele (0 no separador). Lados vizinhos: o cruzamento das retas; paralelos na mesma reta se
 * fundem; paralelos em retas diferentes (faces alinhadas, eixos não) dão o degrau.
 */
/** Seno abaixo do qual dois lados vizinhos do anel são paralelos (~0,6°). `u` são unitários, então `den` já é o seno. */
const SENO_DE_PARALELO_NO_ANEL = 0.01;

function anelDeEixoDoVazio(anel: readonly Point[], corpos: readonly PecaDeCorpo[], sinal: 1 | -1): Point[] | null {
  const caixas = corpos.map((c) => caixaDe(c.poligono));
  const lados: { p: Point; o: Point; u: Point; fora: Point; d: number }[] = [];
  for (let i = 0; i < anel.length; i++) {
    const p = anel[i];
    const q = anel[(i + 1) % anel.length];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 1e-9) continue;
    const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
    const fora = { x: sinal * u.y, y: -sinal * u.x };
    const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    const sonda = { x: m.x + fora.x, y: m.y + fora.y };
    let d = 0;
    for (let k = 0; k < corpos.length; k++) {
      const c = corpos[k];
      if (!c.eixo || !naCaixa(caixas[k], sonda) || !pointInPolygon(c.poligono, sonda)) continue;
      const ex = c.eixo.b.x - c.eixo.a.x;
      const ey = c.eixo.b.y - c.eixo.a.y;
      const Le = Math.hypot(ex, ey);
      if (Le === 0) continue;
      d = Math.abs(((m.x - c.eixo.a.x) * ey - (m.y - c.eixo.a.y) * ex) / Le);
      break;
    }
    lados.push({ p, o: { x: p.x + fora.x * d, y: p.y + fora.y * d }, u, fora, d });
  }
  const saida: Point[] = [];
  for (let i = 0; i < lados.length; i++) {
    const A = lados[(i + lados.length - 1) % lados.length];
    const B = lados[i];
    const den = A.u.x * B.u.y - A.u.y * B.u.x;
    // Quase paralelos contam como paralelos: com distâncias diferentes até o eixo (a face de uma parede seguida de
    // um separador torto em 0,5 mm por 1 m, Garden 17/12/2026), o cruzamento das duas retas cai a centenas de metros.
    if (Math.abs(den) < SENO_DE_PARALELO_NO_ANEL) {
      const entre = Math.abs((B.o.x - A.o.x) * A.u.y - (B.o.y - A.o.y) * A.u.x);
      if (entre < 0.01) continue;
      saida.push({ x: B.p.x + A.fora.x * A.d, y: B.p.y + A.fora.y * A.d }, B.o);
    } else {
      const t = ((B.o.x - A.o.x) * B.u.y - (B.o.y - A.o.y) * B.u.x) / den;
      saida.push({ x: A.o.x + A.u.x * t, y: A.o.y + A.u.y * t });
    }
  }
  const inteiro = (x: number) => (Math.abs(x - Math.round(x)) < 1e-6 ? Math.round(x) : x);
  const limpo: Point[] = [];
  for (const p of saida) {
    const r = { x: inteiro(p.x), y: inteiro(p.y) };
    const ultimo = limpo[limpo.length - 1];
    if (!ultimo || Math.hypot(r.x - ultimo.x, r.y - ultimo.y) >= 0.01) limpo.push(r);
  }
  while (limpo.length > 1 && Math.hypot(limpo[0].x - limpo[limpo.length - 1].x, limpo[0].y - limpo[limpo.length - 1].y) < 0.01) limpo.pop();
  return limpo.length >= 3 ? limpo : null;
}

/**
 * O corpo que contém o ponto, por grade — PAREDE com id antes de guarda-corpo, e os dois antes do miolo de junção
 * (que é parede sem dona). `null` = nada de material ali.
 */
function indiceDosCorpos(corpos: readonly PecaDeCorpo[]): (p: Point) => PecaDeCorpo | null {
  const CELULA = 2000;
  const caixas = corpos.map((c) => caixaDe(c.poligono));
  const grade = new Map<string, number[]>();
  caixas.forEach((c, k) => {
    for (let cx = Math.floor(c.x0 / CELULA); cx <= Math.floor(c.x1 / CELULA); cx++) {
      for (let cy = Math.floor(c.y0 / CELULA); cy <= Math.floor(c.y1 / CELULA); cy++) {
        const chave = `${cx},${cy}`;
        const lista = grade.get(chave);
        if (lista) lista.push(k);
        else grade.set(chave, [k]);
      }
    }
  });
  const peso = (c: PecaDeCorpo) => (c.dono.tipo === 'PAREDE' && c.dono.id ? 0 : c.dono.tipo === 'GUARDA_CORPO' ? 1 : 2);
  return (p) => {
    let melhor: PecaDeCorpo | null = null;
    for (const k of grade.get(`${Math.floor(p.x / CELULA)},${Math.floor(p.y / CELULA)}`) ?? []) {
      const c = corpos[k];
      if (!naCaixa(caixas[k], p) || !pointInPolygon(c.poligono, p)) continue;
      if (!melhor || peso(c) < peso(melhor)) melhor = c;
    }
    return melhor;
  };
}

/** A origem de cada lado do anel (anti-horário): o corpo 1 mm para FORA do ambiente (`sinal` −1 no furo). */
function origensDoAnel(anel: readonly Point[], sinal: 1 | -1, corpoAtras: (p: Point) => PecaDeCorpo | null): OrigemDoLado[] {
  return anel.map((p, i) => {
    const q = anel[(i + 1) % anel.length];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 1e-9) return { tipo: 'LIMITE' };
    const sonda = { x: (p.x + q.x) / 2 + (sinal * (q.y - p.y)) / L, y: (p.y + q.y) / 2 - (sinal * (q.x - p.x)) / L };
    const c = corpoAtras(sonda);
    return c ? { ...c.dono } : { tipo: 'LIMITE' };
  });
}

function retanguloDoTrecho(a: Point, b: Point, espessuraMm: number): Point[] | null {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L === 0) return null;
  const h = espessuraMm / 2;
  const nx = (-(b.y - a.y) / L) * h;
  const ny = ((b.x - a.x) / L) * h;
  return [
    { x: a.x - nx, y: a.y - ny },
    { x: b.x - nx, y: b.y - ny },
    { x: b.x + nx, y: b.y + ny },
    { x: a.x + nx, y: a.y + ny },
  ];
}

function projecaoNoTrecho(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

type Caixa = { x0: number; y0: number; x1: number; y1: number };
function caixaDe(r: readonly Point[]): Caixa {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of r) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  return { x0, y0, x1, y1 };
}
const naCaixa = (c: Caixa, p: Point) => p.x >= c.x0 && p.x <= c.x1 && p.y >= c.y0 && p.y <= c.y1;

/** O arranjo propriamente dito (sem memória). */
function arranjoDosSegmentos(rawSegments: Segment[], level: Level, tolerance: number): ArrangementResult {

  const split = splitAtIntersections(rawSegments);
  const endpoints = split.flatMap((s) => [s.a, s.b]);
  const { vertices, indexOf } = snapVertices(endpoints, tolerance);

  // Arestas únicas e não degeneradas, com orientação normalizada (menor→maior).
  const edgeSet = new Map<string, Edge>();
  for (const s of split) {
    const from = indexOf(s.a);
    const to = indexOf(s.b);
    if (from === -1 || to === -1 || from === to) continue;
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    edgeSet.set(`${lo}-${hi}`, { from: lo, to: hi });
  }

  const edges = [...edgeSet.values()].sort((x, y) =>
    x.from !== y.from ? x.from - y.from : x.to - y.to,
  );

  const degree = new Map<number, number>();
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  const danglingVertices = [...degree.entries()]
    .filter(([, d]) => d === 1)
    .map(([v]) => vertices[v])
    .sort((p, q) => (p.x !== q.x ? p.x - q.x : p.y - q.y));

  const cycles = extractFaces(vertices, edges);

  // Face LIMITADA tem área com sinal positivo; a face não limitada de cada
  // componente conexo vem negativa. A propriedade é do sentido de giro escolhido em
  // `extractFaces` e foi verificada contra a geometria de ilha do caso 09.
  //
  // Filtrar por SINAL, e não por "a maior área é a externa": com componentes
  // desconexos (uma ilha solta dentro de uma sala) a maior área é justamente a sala
  // externa — um ambiente real — e a heurística de tamanho a descartava.
  const component = connectedComponents(vertices.length, edges);

  const boundedCycles = cycles.filter(
    (cycle) => cycle.length >= 3 && signedArea(cycle.map((i) => vertices[i])) > 0,
  );

  // Deduplicar por Set: o mesmo anel pode ser alcançado por mais de um ponto de
  // partida. O `some()` anterior recomparava strings contra tudo que já existia —
  // O(F²) com alocação de string em cada passo.
  const unique: Point[][] = [];
  const uniqueComponent: number[] = [];
  const seen = new Set<string>();

  for (const cycle of boundedCycles) {
    const ring = canonicalizeRing(cycle.map((i) => vertices[i]));
    const key = ring.map(pointKey).join('|');
    if (seen.has(key)) continue;

    // ⚠️ ANEL QUE SE CRUZA NÃO É AMBIENTE — e a conta de área não avisa.
    //
    // O laço do agrimensor devolve NÚMERO para qualquer sequência de pontos,
    // inclusive uma que se atravessa: os trechos com sinais opostos deixam de se
    // cancelar e a soma dispara. Numa planta com o contorno mal fechado o painel
    // chegou a anunciar `183.726.442.723.522,66 m²` — e o número seguia para o
    // quantitativo sem nada na tela dizendo que era impossível.
    //
    // A CAIXA ENVOLVENTE é o teto de qualquer polígono simples: nenhum cabe numa
    // área maior que a da própria caixa. O teste é O(n), não precisa do
    // cruzamento par a par, e derruba o caso patológico sem custar nada no
    // caminho normal — num retângulo os dois valores são iguais.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    // `+1` de folga: a área sai de uma divisão por 2 e pode cair meio mm² acima
    // num anel que é exatamente a caixa.
    if (polygonArea(ring) > (maxX - minX) * (maxY - minY) + 1) continue;

    seen.add(key);
    unique.push(ring);
    uniqueComponent.push(component[cycle[0]]);
  }

  // Caixas envolventes, para rejeitar contenção sem tocar no polígono.
  const boxes = unique.map((ring) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  });
  const areas = unique.map(polygonArea);

  // Contenção: um anel dentro de outro é buraco do MENOR anel que o contém — o
  // imediato, não qualquer ancestral, senão um aninhamento triplo descontaria a
  // mesma área duas vezes.
  //
  // O anel contido continua sendo ambiente por direito próprio: uma sala fechada
  // dentro de um salão é ao mesmo tempo o vazio do salão e um cômodo utilizável.
  //
  // Só faces de COMPONENTES DIFERENTES podem se conter (ver `connectedComponents`),
  // e basta testar UM vértice: faces de um mesmo arranjo planar nunca se cruzam
  // parcialmente, então ou o anel está inteiro dentro ou inteiro fora.
  const holesOf = new Map<number, Point[][]>();

  for (let i = 0; i < unique.length; i++) {
    let container = -1;
    for (let j = 0; j < unique.length; j++) {
      if (i === j) continue;
      if (uniqueComponent[i] === uniqueComponent[j]) continue;
      if (areas[j] <= areas[i]) continue;
      if (container !== -1 && areas[j] >= areas[container]) continue;
      const bi = boxes[i];
      const bj = boxes[j];
      if (bi.minX < bj.minX || bi.minY < bj.minY || bi.maxX > bj.maxX || bi.maxY > bj.maxY) {
        continue;
      }
      if (!pointInPolygon(unique[j], unique[i][0])) continue;
      container = j;
    }
    if (container !== -1) {
      const list = holesOf.get(container) ?? [];
      list.push(unique[i]);
      holesOf.set(container, list);
    }
  }

  const spaces: Space[] = [];
  let ordinal = 0;

  const ordered = unique
    .map((ring, index) => ({ ring, index }))
    // Ordem canônica: pelo vértice inicial, não pela ordem de descoberta.
    .sort((a, b) => {
      const pa = a.ring[0];
      const pb = b.ring[0];
      return pa.x !== pb.x ? pa.x - pb.x : pa.y - pb.y;
    });

  for (const { ring, index } of ordered) {
    const holes = (holesOf.get(index) ?? []).sort((a, b) => {
      const pa = a[0];
      const pb = b[0];
      return pa.x !== pb.x ? pa.x - pb.x : pa.y - pb.y;
    });

    const grossArea = polygonArea(ring);
    const holeArea = holes.reduce((sum, h) => sum + polygonArea(h), 0);

    ordinal += 1;
    spaces.push({
      id: `spc_${level.id}_${String(ordinal).padStart(4, '0')}`,
      levelId: level.id,
      ring,
      holes,
      areaMm2: grossArea - holeArea,
      perimeterMm: polygonPerimeter(ring),
    });
  }

  return { spaces, danglingVertices };
}

/**
 * O CONTORNO EXTERNO do nível — o anel que envolve tudo, em EIXO de parede.
 *
 * `buildArrangement` descarta esta informação de propósito: a face não limitada
 * de cada componente tem área de sinal negativo e é filtrada fora, porque não é
 * ambiente. Mas ela é exatamente o que a COTA precisa — a cadeia de cotas de uma
 * prancha corre pelos lados da edificação, não pelos cômodos.
 *
 * Um anel por componente conexo: duas construções soltas no mesmo nível têm dois
 * contornos, e fundi-los inventaria uma edificação que não existe.
 *
 * ⚠️ Devolve o anel em EIXO, e revertido para giro positivo. Quem quiser a face
 * externa expande meia espessura com `anelRecuado` — o desconto de espessura
 * mora num lugar só (ver `faceInternaMm` e `extensaoDeCanto`), e recalculá-lo
 * aqui criaria a segunda cópia que este módulo evita.
 */
export function contornoExternoDoNivel(
  model: BlueprintModel,
  level: Level,
  tolerance = DEFAULT_TOLERANCE_MM,
): Point[][] {
  const rawSegments = segmentosDoNivel(model, level, tolerance);
  if (rawSegments.length === 0) return [];

  const split = splitAtIntersections(rawSegments);
  const endpoints = split.flatMap((s) => [s.a, s.b]);
  const { vertices, indexOf } = snapVertices(endpoints, tolerance);

  const edgeSet = new Map<string, Edge>();
  for (const s of split) {
    const from = indexOf(s.a);
    const to = indexOf(s.b);
    if (from === -1 || to === -1 || from === to) continue;
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    edgeSet.set(`${lo}-${hi}`, { from: lo, to: hi });
  }
  const edges = [...edgeSet.values()].sort((x, y) =>
    x.from !== y.from ? x.from - y.from : x.to - y.to,
  );
  if (edges.length === 0) return [];

  const cycles = extractFaces(vertices, edges);
  const component = connectedComponents(vertices.length, edges);

  // A face NÃO LIMITADA é a de área negativa — a mesma propriedade de giro que
  // `buildArrangement` usa para descartá-la, aqui usada para escolhê-la.
  //
  // Um componente pode devolver mais de um ciclo negativo quando o grafo tem
  // pontas soltas (o passeio de face vai e volta pelo mesmo galho): fica o de
  // MAIOR área absoluta, que é o contorno de verdade.
  const porComponente = new Map<number, { anel: Point[]; area: number }>();
  for (const cycle of cycles) {
    if (cycle.length < 3) continue;
    const anel = cycle.map((i) => vertices[i]);
    const area = signedArea(anel);
    if (area >= 0) continue;
    const comp = component[cycle[0]];
    const atual = porComponente.get(comp);
    if (!atual || Math.abs(area) > atual.area) {
      // `canonicalizeRing` JÁ força o sentido anti-horário, então não há
      // `.reverse()` aqui: reverter antes seria redundante e faria parecer que
      // a orientação depende desta linha. Ela depende de `canonicalizeRing`, e
      // é essa garantia que o cálculo da normal para FORA consome
      // (`referencialDoLado`, em `utils/blueprintCotas.ts`).
      porComponente.set(comp, { anel: canonicalizeRing(anel), area: Math.abs(area) });
    }
  }

  return [...porComponente.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => v.anel);
}

/** Recalcula os ambientes de todos os níveis. Único caminho que escreve `spaces`. */
export function recomputeSpaces(
  model: BlueprintModel,
  tolerance = DEFAULT_TOLERANCE_MM,
): BlueprintModel {
  const levels = [...model.levels].sort((a, b) => a.id.localeCompare(b.id));
  const spaces: Space[] = [];
  for (const level of levels) {
    spaces.push(...buildArrangement(model, level, tolerance).spaces);
  }
  model.spaces = spaces;
  aplicarEtiquetas(model);
  return model;
}

/**
 * Religa as etiquetas aos ambientes, por conter o ponto.
 *
 * Roda depois de TODA rederivação, e é o que faz o nome sobreviver a mover uma
 * parede: o ambiente é outro objeto, com id novo, mas continua contendo o ponto
 * onde o usuário escreveu o nome.
 *
 * Etiqueta dentro de um buraco (ilha) não conta — ali não há piso, e o ambiente
 * que a "contém" pelo anel externo não é o que está embaixo dela.
 *
 * Duas etiquetas no mesmo ambiente: vence a de id menor, que é a mais antiga.
 * Determinístico de propósito — se dependesse da ordem de derivação, o mesmo
 * desenho poderia sair com nomes diferentes.
 */
function aplicarEtiquetas(model: BlueprintModel): void {
  const labels = [...(model.labels ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  if (labels.length === 0) return;

  for (const space of model.spaces) {
    for (const label of labels) {
      if (label.levelId !== space.levelId) continue;
      if (!pointInPolygon(space.ring, label.at)) continue;
      if (space.holes.some((h) => pointInPolygon(h, label.at))) continue;
      space.name = label.name;
      // A identidade do ambiente é a da etiqueta — ver `Space.labelUid`.
      space.labelUid = label.uid;
      break;
    }
  }
}

/** Exposto para os testes de junção: quantas arestas incidem em cada vértice. */
export function vertexDegrees(
  model: BlueprintModel,
  level: Level,
  tolerance = DEFAULT_TOLERANCE_MM,
): Map<string, number> {
  // Os MESMOS segmentos do arranjo (09/12/2026): grau 1 aqui é a bolinha "ponta solta" na tela, e a pergunta dela é
  // a do arranjo — "o contorno fecha aqui?". Só paredes e divisas deixavam solta a parede que termina no guarda-corpo
  // que fecha a varanda, ou no pilar — o ambiente fechava e a bolinha ficava.
  const rawSegments = segmentosDoNivel(model, level, tolerance);
  const split = splitAtIntersections(rawSegments);
  const { vertices, indexOf } = snapVertices(
    split.flatMap((s) => [s.a, s.b]),
    tolerance,
  );

  const seen = new Set<string>();
  const degree = new Map<string, number>();
  for (const s of split) {
    const from = indexOf(s.a);
    const to = indexOf(s.b);
    if (from === -1 || to === -1 || from === to) continue;
    const key = `${Math.min(from, to)}-${Math.max(from, to)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const v of [from, to]) {
      const k = pointKey(vertices[v]);
      degree.set(k, (degree.get(k) ?? 0) + 1);
    }
  }
  return degree;
}

/** Ângulo assinado usado nos testes de orientação de junção. */
export function turnAt(a: Point, b: Point, c: Point): number {
  return cross(a, b, c);
}

/** Uma ponta que encosta noutra parede sem alcançar a geometria dela. */
export interface EncostoSemJuncao {
  wallId: string;
  end: 'a' | 'b';
  /** O pé da perpendicular no EIXO da hospedeira — para onde a ponta tem de ir. */
  to: Point;
  hostId: string;
  /** Quanto a ponta anda, em mm. Sempre ≤ meia espessura da hospedeira. */
  distanciaMm: number;
}

/** Abaixo disto (mm² em planta) o reparo não muda o corpo: é arredondamento da mitra. */
const MUDANCA_MINIMA_DO_CORPO_MM2 = 50;

/**
 * F2-4 (17/12/2026): o reparo MUDA O CORPO das paredes? Desde o kernel 0.131.0 o ambiente é o vazio entre os corpos,
 * e a medida é pelo corpo recortado nas junções — a ponta que já está na face (ou dentro do corpo) da vizinha fecha o
 * ambiente e mede igual à que chega ao eixo. Levá-la ao eixo não muda nada que se construa: a revisão de pontas não
 * a aponta mais. O que muda o corpo continua apontado — o canto em L com cada ponta na face de dentro da outra deixa
 * o quadrado do canto de fora vazio, e a fresta de 3 mm antes da face deixa o cômodo aberto.
 *
 * A conta: a soma das áreas em planta das peças de corpo (`pecasDasParedes`, a mesma da silhueta e do quantitativo)
 * das paredes a até 3 m das pontas, antes e depois de mover.
 */
function reparoMudaOCorpo(paredes: readonly Wall[], movimentos: readonly { wallId: string; end: 'a' | 'b'; to: Point }[]): boolean {
  const ALCANCE = 3000;
  const pts = movimentos.flatMap((m) => {
    const w = paredes.find((x) => x.id === m.wallId);
    return w ? [m.to, w[m.end]] : [m.to];
  });
  const x0 = Math.min(...pts.map((p) => p.x)) - ALCANCE;
  const x1 = Math.max(...pts.map((p) => p.x)) + ALCANCE;
  const y0 = Math.min(...pts.map((p) => p.y)) - ALCANCE;
  const y1 = Math.max(...pts.map((p) => p.y)) + ALCANCE;
  const perto = paredes.filter(
    (w) => Math.max(w.a.x, w.b.x) >= x0 && Math.min(w.a.x, w.b.x) <= x1 && Math.max(w.a.y, w.b.y) >= y0 && Math.min(w.a.y, w.b.y) <= y1,
  );
  const depois = perto.map((w) => {
    const meus = movimentos.filter((m) => m.wallId === w.id);
    if (meus.length === 0) return w;
    const c: Wall = { ...w, a: { ...w.a }, b: { ...w.b } };
    for (const m of meus) c[m.end] = { x: m.to.x, y: m.to.y };
    return c;
  });
  const area = (ws: Wall[]) => pecasDasParedes(ws).reduce((t, p) => t + Math.abs(polygonArea(p.poligono)), 0);
  return Math.abs(area(perto) - area(depois)) > MUDANCA_MINIMA_DO_CORPO_MM2;
}

/**
 * Pontas que PARECEM ligadas e não estão: morrem na FACE de outra parede, sem
 * alcançar o EIXO dela.
 *
 * ⚠️ F2-4 (17/12/2026): só as que MUDAM O CORPO ao ir para o eixo (`reparoMudaOCorpo`). Desde o kernel 0.131.0 a
 * ponta na face já fecha o ambiente e mede pelo corpo — o T de face, que era todo o motivo disto, não é mais apontado.
 *
 * ─── O DEFEITO QUE ISTO RESOLVE ─────────────────────────────────────────────
 *
 * Medido na planta de um usuário em 23/08/2026, gerada de PDF: 35 paredes, 22
 * vértices de grau 1 e **zero ambientes**. Treze dessas pontas paravam a 11–100
 * mm do eixo da parede que deveriam encontrar — exatamente meia espessura dela.
 *
 * No desenho o T parece perfeito, porque a faixa de espessura da ponta invade a
 * faixa da hospedeira e as duas se sobrepõem. No MODELO, que é feito de eixos,
 * a ponta está solta: o arranjo não divide a hospedeira, o grafo não fecha, e
 * nenhum ambiente aparece. É o pior tipo de defeito — o desenho afirma uma coisa
 * e o modelo outra, sem nada na tela denunciando a diferença.
 *
 * Levando as treze ao eixo: 0 → 5 ambientes, e os vértices de grau 3 (T de
 * verdade) sobem de 4 para 17.
 *
 * ─── POR QUE O CRITÉRIO É O ARRANJO, E NÃO A COINCIDÊNCIA DE COORDENADA ─────
 *
 * Grau 1 aqui é grau no GRAFO PLANAR, depois do snap por tolerância e da divisão
 * nas interseções. Contar coincidência exata de coordenada acharia 28 pontas
 * nessa mesma planta — seis delas já resolvidas pelo arranjo (unificadas pela
 * tolerância de 5 mm, ou já dividindo a hospedeira). Mover essas seis mexeria em
 * junção que já funciona.
 *
 * ─── AS DUAS TRAVAS ─────────────────────────────────────────────────────────
 *
 * 1. o encontro cai no INTERIOR da hospedeira (junção em T), ou no extremo dela
 *    **desde que aquele extremo já seja junção** — encostar num vértice que
 *    existe é entrar na topologia, não inventá-la. Extremo também solto é caso
 *    de `cantosEncostados`, que move as duas pontas;
 * 2. a distância é no máximo MEIA ESPESSURA da hospedeira — a ponta tem de estar
 *    DENTRO da faixa desenhada dela. Fora disso não é "parece ligado", é um vão,
 *    e fechar vão é decisão de quem conhece o projeto.
 *
 * ⚠️ A trava 1 já foi só "interior". Com ela, na planta do usuário sobravam sete
 * pontas encostadas a 25–100 mm de um vértice que JÁ era junção — o desenho
 * mostrava o canto fechado e o modelo não. Ele olhou a tela e disse "não
 * funcionou", com razão.
 */
export function encostosSemJuncao(
  model: BlueprintModel,
  level: Level,
  tolerance = DEFAULT_TOLERANCE_MM,
): EncostoSemJuncao[] {
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  if (paredes.length === 0) return [];

  const grauDe = indiceDeGraus(model, level, tolerance);

  const achados: EncostoSemJuncao[] = [];
  for (const w of paredes) {
    for (const end of ['a', 'b'] as const) {
      const p = w[end];
      if (grauDe(p) !== 1) continue;

      let melhor: EncostoSemJuncao | null = null;
      for (const o of paredes) {
        if (o.id === w.id) continue;
        const proj = projecaoNoSegmento(p, o.a, o.b);
        if (!proj) continue;
        const uBruto = proj.u;
        // TRAVA 1: se o encontro cai no EXTREMO da hospedeira, ele só vale quando
        // aquele extremo JÁ É JUNÇÃO — aí encostar nele é entrar num vértice que
        // existe, e o resultado é topologia a mais.
        //
        // Se o extremo também estiver solto, são DUAS pontas soltas se
        // sobrepondo, e mover só uma delas deixaria a outra pendurada no meio do
        // nada. Esse caso é `cantosEncostados`, que move as duas para o encontro
        // dos eixos.
        const noExtremo = uBruto <= 0.001 || uBruto >= 0.999;
        const extremo = uBruto <= 0.001 ? o.a : o.b;
        if (noExtremo && grauDe(extremo) <= 1) continue;
        const pe = noExtremo ? { x: extremo.x, y: extremo.y } : proj.ponto;
        const d = Math.hypot(pe.x - p.x, pe.y - p.y);
        // TRAVA 2: dentro da faixa desenhada da hospedeira.
        if (d > o.thicknessMm / 2) continue;
        // Já está no eixo: o arranjo resolve sozinho, nada a mover.
        if (d === 0) continue;
        if (!melhor || d < melhor.distanciaMm) {
          melhor = { wallId: w.id, end, to: pe, hostId: o.id, distanciaMm: Math.round(d) };
        }
      }
      if (melhor && reparoMudaOCorpo(paredes, [melhor])) achados.push(melhor);
    }
  }

  // Ordem determinística: dois carregamentos da mesma planta têm de produzir o
  // mesmo lote, na mesma ordem, ou o hash do rascunho passa a variar sozinho.
  achados.sort((x, y) => (x.wallId === y.wallId ? x.end.localeCompare(y.end) : x.wallId.localeCompare(y.wallId)));
  return achados;
}

/** Duas pontas soltas que se encostam num canto sem chegar ao encontro dos eixos. */
export interface CantoEncostado {
  /** As duas pontas que andam. Sempre duas: canto é encontro, não encosto. */
  movimentos: { wallId: string; end: 'a' | 'b'; to: Point }[];
  distanciaMm: number;
}

/**
 * Cantos que PARECEM fechados e não estão: cada ponta morre dentro da faixa de
 * espessura da outra, sem que os dois eixos se encontrem.
 *
 * ─── POR QUE ISTO É AUTOMÁTICO E A FERRAMENTA `Juntar` NÃO É ────────────────
 *
 * A ferramenta existe para o canto que o usuário VÊ aberto — as duas pontas
 * longe uma da outra, e a decisão de fechar (ou deixar aberto, como a borda de
 * um terraço) é dele. Aqui é outra coisa: as duas pontas se sobrepõem no
 * desenho. Uma folga de 25 mm entre paredes de 20 cm não é decisão de projeto,
 * é resto do vetorizador — e o desenho já afirma que o canto está fechado.
 *
 * Medido na planta do usuário depois da primeira rodada de conexão em T: das
 * dez pontas que sobraram, SETE eram isto, com folgas de 25 a 100 mm. O usuário
 * olhou a tela e disse "não funcionou", com razão: para quem vê a planta, um
 * canto sobreposto e um canto ligado são a mesma coisa.
 *
 * ─── A TRAVA ────────────────────────────────────────────────────────────────
 *
 * As DUAS pontas têm de estar soltas (grau 1) e cada uma dentro da faixa da
 * outra. Encostar numa parede cuja ponta já está ligada a um terceiro trecho
 * não é canto aberto — é um T, e T tem `encostosEmT`, que não move a hospedeira.
 */
export function cantosEncostados(
  model: BlueprintModel,
  level: Level,
  tolerance = DEFAULT_TOLERANCE_MM,
): CantoEncostado[] {
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  if (paredes.length < 2) return [];

  const grauDe = indiceDeGraus(model, level, tolerance);

  const soltas: { wallId: string; end: 'a' | 'b'; p: Point; oposta: Point; meia: number }[] = [];
  for (const w of paredes) {
    for (const end of ['a', 'b'] as const) {
      if (grauDe(w[end]) !== 1) continue;
      soltas.push({
        wallId: w.id,
        end,
        p: w[end],
        oposta: end === 'a' ? w.b : w.a,
        meia: w.thicknessMm / 2,
      });
    }
  }

  const achados: CantoEncostado[] = [];
  const usada = new Set<string>();
  // Ordem determinística antes de parear: o par escolhido não pode depender da
  // ordem em que as paredes entraram no modelo.
  soltas.sort((a, b) => `${a.wallId}${a.end}`.localeCompare(`${b.wallId}${b.end}`));

  for (let i = 0; i < soltas.length; i++) {
    for (let j = i + 1; j < soltas.length; j++) {
      const a = soltas[i];
      const b = soltas[j];
      if (a.wallId === b.wallId) continue;
      const ka = `${a.wallId}:${a.end}`;
      const kb = `${b.wallId}:${b.end}`;
      if (usada.has(ka) || usada.has(kb)) continue;

      // Cada ponta dentro da faixa DESENHADA da outra — é o que faz o canto
      // parecer fechado na tela.
      const d = Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y);
      if (d === 0) continue;
      if (d > a.meia + b.meia) continue;

      const canto = cantoEntreEixos(a.oposta, a.p, b.oposta, b.p);
      if (!canto) continue;
      // F2-4: o canto que o corpo já fecha (as pontas se sobrepõem e a mitra cobre a quina) não é apontado.
      const movimentos = [
        { wallId: a.wallId, end: a.end, to: canto },
        { wallId: b.wallId, end: b.end, to: canto },
      ];
      if (!reparoMudaOCorpo(paredes, movimentos)) continue;

      usada.add(ka);
      usada.add(kb);
      achados.push({
        movimentos,
        distanciaMm: Math.round(d),
      });
    }
  }
  return achados;
}

/** Uma ponta de parede que o ARRANJO considera solta. */
export interface PontaSoltaDoNivel {
  wallId: string;
  end: 'a' | 'b';
  p: Point;
  /** O outro extremo da mesma parede — a direção do eixo sai daqui. */
  oposta: Point;
  thicknessMm: number;
}

/**
 * As pontas que estão REALMENTE soltas: grau 1 no grafo planar.
 *
 * ─── POR QUE ISTO NÃO É "CONTAR COORDENADA REPETIDA" ────────────────────────
 *
 * Contar quantas paredes têm um extremo exatamente naquele ponto parece a mesma
 * coisa e não é — erra justamente na junção em T, que é a mais comum de todas.
 * O montante que morre no MEIO da hospedeira não divide vértice com ninguém: pela
 * contagem de coordenada ele tem grau 1 e vira "ponta solta"; pelo arranjo, que
 * divide a hospedeira na interseção, ele tem grau 3 e está ligado.
 *
 * ⚠️ ISSO CHEGOU AO USUÁRIO. Numa planta de 35 paredes já corrigida — 9 ambientes
 * fechados, UMA ponta solta de verdade — o painel desenhava QUINZE círculos
 * âmbar. Quatorze eram junções em T perfeitamente ligadas. Ele passou quatro
 * rodadas de correção olhando para marcações que não deviam existir, e a cada
 * rodada eu mexia na geometria em vez de no marcador.
 *
 * O critério é o do arranjo porque é ele que responde a pergunta que o aviso faz:
 * "o contorno fecha?". Área, piso e rodapé saem daí, não da contagem de pontos.
 *
 * `isFreeWallEnd` NÃO serve aqui: ela dá "não solta" para qualquer ponta que caia
 * dentro da faixa de espessura de outra parede, ligada ou não — que é exatamente
 * o defeito "parece ligado e não está" que o aviso existe para denunciar.
 */
/** P2.42: uma ponta solta que ALCANÇA outra parede se for esticada na própria direção. */
export interface ExtensaoAteEncontrar {
  wallId: string;
  end: 'a' | 'b';
  /**
   * Para onde a ponta vai: o cruzamento com a LINHA DE LOCALIZAÇÃO da parede alvo (F2-4) — o eixo na parede `EIXO`
   * (a de sempre), a face escolhida na `DIREITA`/`ESQUERDA`.
   */
  to: Point;
  alvoId: string;
  /** Quanto a ponta anda, em mm. */
  distanciaMm: number;
}

/** Até onde uma ponta pode ser esticada para achar parede. Meio metro fecha canto; 1,2 m já é vão. */
export const MAX_EXTENSAO_MM = 1200;

/**
 * PAREDE QUE TERMINA NO VAZIO (P2.42): a ponta solta que encontraria outra
 * parede se continuasse reta.
 *
 * ─── O QUE ISTO NÃO É ───────────────────────────────────────────────────────
 *
 * Não é `encostosSemJuncao` — lá a ponta já está DENTRO da faixa desenhada da
 * outra parede, e só falta alcançar o eixo (meia espessura). Não é
 * `cantosEncostados`, que junta duas pontas soltas que se sobrepõem. Aqui a
 * ponta morre a meio metro do nada: no desenho ela nem parece ligada, e por
 * isso nenhum dos dois passes automáticos a toca — nem deve, porque esticar
 * meio metro é decisão de quem conhece o projeto.
 *
 * ─── AS TRAVAS ──────────────────────────────────────────────────────────────
 *
 * 1. A ponta anda SÓ para frente, na direção da própria parede: esticar é
 *    continuar o traço, nunca girá-lo.
 * 2. O encontro tem de cair no corpo do alvo (com meia espessura de folga nas
 *    pontas dele), senão a parede iria "encontrar" o prolongamento imaginário
 *    de outra.
 * 3. Até `MAX_EXTENSAO_MM`. Acima disso não é canto mal fechado: é vão, ou
 *    parede que falta desenhar — e inventá-la fecharia um ambiente que não
 *    existe, mentindo na área e no quantitativo.
 * 4. Eixos quase paralelos não se cruzam de verdade: ficam de fora.
 * 5. F2-4 (17/12/2026): a ponta vai até a LINHA DE LOCALIZAÇÃO do alvo — eixo ou a face do `alinhamento`, como o
 *    Revit liga pela Linha de Localização —, e só é apontada quando a extensão MUDA O CORPO (`reparoMudaOCorpo`): a
 *    ponta que já está na face ou dentro do corpo do alvo fecha o ambiente e mede igual.
 */
export function extensoesAteEncontrar(
  model: BlueprintModel,
  level: Level,
  maxMm = MAX_EXTENSAO_MM,
  tolerance = DEFAULT_TOLERANCE_MM,
): ExtensaoAteEncontrar[] {
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  if (paredes.length === 0) return [];
  const grauDe = indiceDeGraus(model, level, tolerance);

  const achados: ExtensaoAteEncontrar[] = [];
  for (const w of paredes) {
    for (const end of ['a', 'b'] as const) {
      const p = w[end];
      if (grauDe(p) !== 1) continue;
      const oposta = end === 'a' ? w.b : w.a;
      const dx = p.x - oposta.x;
      const dy = p.y - oposta.y;
      const L = Math.hypot(dx, dy);
      if (L === 0) continue;
      const ux = dx / L;
      const uy = dy / L;

      let melhor: ExtensaoAteEncontrar | null = null;
      for (const o of paredes) {
        if (o.id === w.id) continue;
        const ox = o.b.x - o.a.x;
        const oy = o.b.y - o.a.y;
        const Lo = Math.hypot(ox, oy);
        if (Lo === 0) continue;
        const den = ux * oy - uy * ox;
        // TRAVA 4: quase paralelas não têm cruzamento útil.
        if (Math.abs(den) < 0.05 * Lo) continue;
        // A linha de localização do alvo: o eixo, ou a face do lado escolhido (normal de `deslocamentoParaManterFace`).
        const lado = o.alinhamento ?? 'EIXO';
        const meiaO = lado === 'EIXO' ? 0 : o.thicknessMm / 2;
        const nx = lado === 'DIREITA' ? oy / Lo : -oy / Lo;
        const ny = lado === 'DIREITA' ? -ox / Lo : ox / Lo;
        const la = { x: o.a.x + nx * meiaO, y: o.a.y + ny * meiaO };
        const t = ((la.x - p.x) * oy - (la.y - p.y) * ox) / den;
        // TRAVA 1 e 3: só para frente, e não mais que o teto.
        if (t <= 0 || t > maxMm) continue;
        const ponto = { x: p.x + ux * t, y: p.y + uy * t };
        // TRAVA 2: o encontro cai no corpo do alvo.
        const u = ((ponto.x - la.x) * ox + (ponto.y - la.y) * oy) / (Lo * Lo);
        const folga = o.thicknessMm / 2 / Lo;
        if (u < -folga || u > 1 + folga) continue;
        const distanciaMm = Math.round(t);
        if (!melhor || distanciaMm < melhor.distanciaMm) {
          melhor = { wallId: w.id, end, to: { x: Math.round(ponto.x), y: Math.round(ponto.y) }, alvoId: o.id, distanciaMm };
        }
      }
      if (melhor && reparoMudaOCorpo(paredes, [melhor])) achados.push(melhor);
    }
  }
  return achados;
}

/** Seno de 15°: abaixo disso duas paredes correm juntas, não se cruzam. */
const SENO_DE_CRUZAR = Math.sin((15 * Math.PI) / 180);

/**
 * As pontas que não se ligam a nada: grau 1 no grafo de eixos E sem o corpo de outra parede logo além delas.
 *
 * F2-4b (17/12/2026): desde os vazios entre corpos (kernel 0.131.0) a ponta que para na FACE da vizinha, ou dentro do
 * corpo dela, fecha o ambiente — e desde a F2-4a ninguém a leva mais ao eixo. Pelo grafo de eixos ela segue com grau 1;
 * a pergunta que esta lista responde ("o contorno fecha aqui?") é a do vazio, por isso a sonda: 1 mm além da ponta, na
 * direção da própria parede, há material de outra parede? A fresta de 3 mm antes da face não tem, e continua solta.
 */
export function pontasSoltasDoNivel(
  model: BlueprintModel,
  level: Level,
  tolerance = DEFAULT_TOLERANCE_MM,
): PontaSoltaDoNivel[] {
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  if (paredes.length === 0) return [];
  const grauDe = indiceDeGraus(model, level, tolerance);

  const soltas: PontaSoltaDoNivel[] = [];
  for (const w of paredes) {
    for (const [end, p, oposta] of [
      ['a', w.a, w.b],
      ['b', w.b, w.a],
    ] as const) {
      if (grauDe(p) !== 1) continue;
      soltas.push({ wallId: w.id, end, p, oposta, thicknessMm: w.thicknessMm });
    }
  }
  if (soltas.length === 0) return soltas;

  const corpos = pecasDasParedes(paredes);
  const caixas = corpos.map((c) => caixaDe(c.poligono));
  return soltas.filter((s) => {
    const L = Math.hypot(s.p.x - s.oposta.x, s.p.y - s.oposta.y);
    if (L === 0) return true;
    const ux = (s.p.x - s.oposta.x) / L;
    const uy = (s.p.y - s.oposta.y) / L;
    const sonda = { x: s.p.x + ux, y: s.p.y + uy };
    return !corpos.some((c, k) => {
      if (c.dono.tipo === 'PAREDE' && c.dono.id === s.wallId) return false;
      // Só a parede que CRUZA (T, L): a paralela sobreposta fecha o vazio mas soma o corpo duas vezes — essa ponta
      // segue solta, para Juntar paralelas / Unir em linha a acharem.
      if (c.eixo) {
        const ex = c.eixo.b.x - c.eixo.a.x;
        const ey = c.eixo.b.y - c.eixo.a.y;
        const Le = Math.hypot(ex, ey);
        if (Le === 0 || Math.abs(ux * ey - uy * ex) / Le < SENO_DE_CRUZAR) return false;
      }
      return naCaixa(caixas[k], sonda) && pointInPolygon(c.poligono, sonda);
    });
  });
}

/**
 * Consulta de grau por PROXIMIDADE, indexada em malha.
 *
 * O vértice do arranjo está a no máximo `tolerance` da ponta (foi ele que a
 * absorveu no snap), logo cai numa das 9 células vizinhas. Sem o índice seria uma
 * varredura de todos os vértices por ponta — O(V²), que é justamente o gargalo
 * que o arranjo já pagou caro para eliminar.
 */
function indiceDeGraus(
  model: BlueprintModel,
  level: Level,
  tolerance: number,
): (p: Point) => number {
  const graus = vertexDegrees(model, level, tolerance);
  const celula = (v: number) => Math.floor(v / tolerance);
  const chave = (cx: number, cy: number) => `${cx}:${cy}`;
  const malha = new Map<string, { p: Point; grau: number }[]>();
  for (const [k, grau] of graus) {
    const [x, y] = k.split(',').map(Number);
    const ck = chave(celula(x), celula(y));
    const balde = malha.get(ck);
    if (balde) balde.push({ p: { x, y }, grau });
    else malha.set(ck, [{ p: { x, y }, grau }]);
  }
  return (p: Point): number => {
    const cx = celula(p.x);
    const cy = celula(p.y);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const v of malha.get(chave(cx + dx, cy + dy)) ?? []) {
          if (distanceSq(v.p, p) <= tolerance * tolerance) return v.grau;
        }
      }
    }
    return 0;
  };
}

/**
 * Pontas soltas que NENHUMA ferramenta de reparo consegue refazer.
 *
 * O caso: a ponta ficou perto de um segmento PARALELO a ela. Dois eixos paralelos
 * não se cruzam, então não existe canto para calcular — `cantoEntreEixos` recusa
 * pelo `SENO_MINIMO_CANTO`, e por tabela recusam a ferramenta Juntar e o passe de
 * `encostosSemJuncao`/`cantosEncostados`. A lista de vãos também não pega: ela só
 * emparelha pontas na MESMA linha, e estas estão deslocadas de lado.
 *
 * **Por que isso merece diagnóstico próprio.** Sem ele o usuário fica num beco:
 * vê a bolinha âmbar, aciona "Conectar automaticamente", nada acontece, e nada
 * na tela diz por quê. É o desfecho normal de mover uma parede perpendicular a
 * si quando havia uma DIVISA colinear encostada nela — a divisa não acompanha
 * sozinha de propósito, porque entortá-la mudaria a medida e o rumo de uma linha
 * da escritura (ver `pontasDeslocadas`). A saída certa não é uma correção
 * automática: é selecionar os dois segmentos JUNTOS e mover o conjunto, que aí
 * ambos andam rígidos e a junta se preserva por construção.
 *
 * `temDivisa` distingue as duas orientações a dar, porque só uma delas precisa
 * explicar por que o sistema se recusou a acompanhar.
 */
export interface JuntaParalela {
  wallId: ObjectId;
  end: 'a' | 'b';
  p: Point;
  /** Algum dos vizinhos paralelos é uma DIVISA, não uma parede. */
  temDivisa: boolean;
}

/**
 * Afastamento LATERAL máximo entre a ponta solta e o vizinho paralelo, em mm.
 *
 * 5 m: perto o bastante para ter sido um encontro desfeito, longe o bastante
 * para cobrir um deslocamento grande. Acima disso a ponta está solta por outro
 * motivo, e apontar um vizinho distante seria palpite apresentado como
 * diagnóstico.
 */
const AFASTAMENTO_JUNTA_PARALELA_MM = 5000;

export function juntasParalelasSemCanto(
  model: BlueprintModel,
  level: Level,
  tolerance = DEFAULT_TOLERANCE_MM,
): JuntaParalela[] {
  const soltas = pontasSoltasDoNivel(model, level, tolerance);
  if (soltas.length === 0) return [];

  const vizinhos = [
    ...model.walls.filter((w) => w.levelId === level.id).map((w) => ({ id: w.id, a: w.a, b: w.b, divisa: false })),
    ...model.boundaries.filter((b) => b.levelId === level.id).map((b) => ({ id: b.id, a: b.a, b: b.b, divisa: true })),
  ];

  const achados: JuntaParalela[] = [];
  for (const solta of soltas) {
    const ux = solta.p.x - solta.oposta.x;
    const uy = solta.p.y - solta.oposta.y;
    const compU = Math.hypot(ux, uy);
    if (compU === 0) continue;

    let temDivisa = false;
    let achou = false;
    for (const v of vizinhos) {
      if (v.id === solta.wallId) continue;
      const vx = v.b.x - v.a.x;
      const vy = v.b.y - v.a.y;
      const compV = Math.hypot(vx, vy);
      if (compV === 0) continue;
      // Não paralelos: há canto, e a ferramenta Juntar resolve. Não é este aviso.
      if (Math.abs(ux * vy - uy * vx) / (compU * compV) >= SENO_MINIMO_CANTO) continue;

      for (const q of [v.a, v.b]) {
        const dx = q.x - solta.p.x;
        const dy = q.y - solta.p.y;
        // Decompõe o afastamento no eixo da parede solta. Uma junta desfeita por
        // deslocamento perpendicular deixa as duas pontas FRENTE A FRENTE: o que
        // a vizinha não conseguiu absorver é exatamente a parte perpendicular, e
        // a paralela ela absorveu deslizando no próprio eixo.
        //
        // Sem esta decomposição o aviso era largo demais. Em duas paredes
        // colineares de 2,4 m cada, ele acusava TRÊS pontas: além da junta que
        // realmente soltou, as duas extremidades distantes — que nunca foram
        // junta nenhuma e só caíam dentro do raio de busca.
        const aoLongo = Math.abs((dx * ux + dy * uy) / compU);
        if (aoLongo > solta.thicknessMm) continue;
        const lateral = Math.abs((dx * uy - dy * ux) / compU);
        // Lateral zero = mesma linha: é vão, não junta impossível, e a lista de
        // vãos é que trata.
        if (lateral === 0 || lateral > AFASTAMENTO_JUNTA_PARALELA_MM) continue;
        achou = true;
        temDivisa = temDivisa || v.divisa;
      }
    }
    if (achou) achados.push({ wallId: solta.wallId, end: solta.end, p: solta.p, temDivisa });
  }

  // Ordem determinística, como os outros diagnósticos: dois carregamentos da
  // mesma planta têm de produzir a mesma lista, na mesma ordem.
  achados.sort((x, y) => (x.wallId === y.wallId ? x.end.localeCompare(y.end) : x.wallId.localeCompare(y.wallId)));
  return achados;
}
