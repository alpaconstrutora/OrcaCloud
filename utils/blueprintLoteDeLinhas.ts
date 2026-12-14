// utils/blueprintLoteDeLinhas.ts
//
// O LOTE A PARTIR DE LINHAS (09/12/2026).
//
// Pedido: *"implemente um novo meio de criar lote: inserir > importar (pdf ou imagem, sketchup, dxf/dwg). no caso do
// dxf/dwg o lote/terreno deve ser pareado como já é feito com componentes (paredes, portas etc), via nome da camada"*
// e *"ao selecionar uma linha importada ou desenhada … essa linha ou polilinha se transforma em terreno/lote"*.
//
// Cinco entradas (camada do DXF, traço do PDF vetorial, grupo do SketchUp, anotação Linha, divisa avulsa) e uma
// pergunta só: "estes traços soltos fecham que contorno?". A resposta mora aqui, uma vez — e os comandos também:
// o lançamento do contorno do arquivo de levantamento (`lancarLoteDoArquivo`) passa a usar `comandosDoTerreno`.
//
// ⚠️ PURO. Devolve contornos e comandos; quem chama aplica a lista inteira de uma vez (um Ctrl+Z desfaz tudo).

import type { BlueprintModel, BoundaryPapel, Command, ObjectId, Point } from './blueprintKernel';
import { comandosParaApagarLote } from './blueprintSubstituirLote';

/**
 * O nome de camada (DXF) ou de grupo (SketchUp) que declara o lote. Era o critério do contorno no levantamento
 * topográfico (P2.65), agora com acento ("Matrícula", "Perímetro").
 *
 * ⚠️ `quadra` NÃO entra: a quadra contém vários lotes e costuma ser o maior contorno do arquivo — lançaria o
 * quarteirão inteiro como divisa do imóvel.
 */
export const NOME_DE_CAMADA_DE_LOTE = /divis|limit|lote|per[ií]metr|terreno|matr[ií]c|im[oó]vel/i;

/** Abaixo disto o anel não é lote: é tampa, batente, risco de cota. */
const AREA_MINIMA_MM2 = 1e6;
/** Vértice a menos disto da reta dos vizinhos é o mesmo lado partido em dois trechos. */
const COLINEAR_MM = 1;

type Seg = { a: Point; b: Point };

export interface Contornos {
  /** Contornos FECHADOS, abertos (sem repetir o primeiro vértice). */
  aneis: Point[][];
  /** Cadeias que não fecham — para a tela dizer quanto falta. */
  abertos: Point[][];
}

interface Grafo {
  nos: Point[];
  /** Arestas únicas (i < j). */
  arestas: [number, number][];
  /** Para cada segmento de entrada, o índice da aresta (ou -1 se degenerou num ponto). */
  arestaDoSegmento: number[];
}

/** Funde as pontas a até `tol` num nó só (malha de células, como o índice de graus do arranjo). */
function montarGrafo(segs: readonly Seg[], tol: number): Grafo {
  const nos: Point[] = [];
  const celula = new Map<string, number[]>();
  const t = Math.max(tol, 1e-6);
  const chave = (cx: number, cy: number) => `${cx}:${cy}`;
  const no = (p: Point): number => {
    const cx = Math.floor(p.x / t);
    const cy = Math.floor(p.y / t);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of celula.get(chave(cx + dx, cy + dy)) ?? []) {
          if (Math.hypot(nos[i].x - p.x, nos[i].y - p.y) <= tol) return i;
        }
      }
    }
    nos.push({ x: p.x, y: p.y });
    const k = chave(cx, cy);
    celula.set(k, [...(celula.get(k) ?? []), nos.length - 1]);
    return nos.length - 1;
  };
  const indice = new Map<string, number>();
  const arestas: [number, number][] = [];
  const arestaDoSegmento: number[] = [];
  for (const s of segs) {
    const i = no(s.a);
    const j = no(s.b);
    if (i === j) {
      arestaDoSegmento.push(-1);
      continue;
    }
    const k = i < j ? `${i}-${j}` : `${j}-${i}`;
    let e = indice.get(k);
    if (e === undefined) {
      e = arestas.length;
      arestas.push(i < j ? [i, j] : [j, i]);
      indice.set(k, e);
    }
    arestaDoSegmento.push(e);
  }
  return { nos, arestas, arestaDoSegmento };
}

/** Componentes conexos, como listas de índices de aresta. */
function componentes(g: Grafo): number[][] {
  const pai = g.nos.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  for (const [i, j] of g.arestas) pai[raiz(i)] = raiz(j);
  const porRaiz = new Map<number, number[]>();
  g.arestas.forEach(([i], e) => {
    const r = raiz(i);
    porRaiz.set(r, [...(porRaiz.get(r) ?? []), e]);
  });
  return [...porRaiz.values()];
}

function areaMm2(anel: readonly Point[]): number {
  let d = 0;
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    d += a.x * b.y - b.x * a.y;
  }
  return Math.abs(d) / 2;
}

/** Tira o vértice que está na reta dos vizinhos (o mesmo lado em dois trechos). */
function semColineares(pts: Point[], fechado: boolean): Point[] {
  let atual = pts;
  for (let mudou = true; mudou && atual.length > (fechado ? 3 : 2); ) {
    mudou = false;
    const n = atual.length;
    for (let i = 0; i < n; i++) {
      if (!fechado && (i === 0 || i === n - 1)) continue;
      const a = atual[(i - 1 + n) % n];
      const p = atual[i];
      const b = atual[(i + 1) % n];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L === 0) continue;
      const dist = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L;
      if (dist <= COLINEAR_MM) {
        atual = atual.filter((_, k) => k !== i);
        mudou = true;
        break;
      }
    }
  }
  return atual;
}

/**
 * O contorno de um componente. Pontas penduradas (cota, risco que sai do lote) são podadas antes; o que sobra
 * com todos os nós de grau 2 é o anel. Componente que não fecha volta como cadeia aberta.
 */
function contornoDoComponente(g: Grafo, arestasDoComp: readonly number[]): { anel: Point[] | null; aberto: Point[] | null } {
  const viz = new Map<number, Set<number>>();
  const ligar = (i: number, j: number) => {
    if (!viz.has(i)) viz.set(i, new Set());
    viz.get(i)!.add(j);
  };
  for (const e of arestasDoComp) {
    const [i, j] = g.arestas[e];
    ligar(i, j);
    ligar(j, i);
  }
  const original = new Map([...viz].map(([k, v]) => [k, new Set(v)]));

  // Poda das pontas penduradas.
  for (let podou = true; podou; ) {
    podou = false;
    for (const [i, v] of viz) {
      if (v.size <= 1) {
        for (const j of v) viz.get(j)?.delete(i);
        viz.delete(i);
        podou = true;
      }
    }
  }
  if (viz.size >= 3 && [...viz.values()].every((v) => v.size === 2)) {
    const inicio = viz.keys().next().value!;
    const ordem = [inicio];
    let anterior = -1;
    let atual = inicio;
    for (;;) {
      const prox = [...viz.get(atual)!].find((j) => j !== anterior)!;
      if (prox === inicio) break;
      ordem.push(prox);
      anterior = atual;
      atual = prox;
      if (ordem.length > viz.size) break;
    }
    const anel = semColineares(ordem.map((i) => ({ ...g.nos[i] })), true);
    return { anel: anel.length >= 3 && areaMm2(anel) >= AREA_MINIMA_MM2 ? anel : null, aberto: null };
  }

  // Não fecha: a cadeia a partir de uma ponta (caminho simples) — o que a tela precisa para dizer quanto falta.
  const pontas = [...original].filter(([, v]) => v.size === 1).map(([k]) => k);
  if (pontas.length !== 2 || [...original.values()].some((v) => v.size > 2)) return { anel: null, aberto: null };
  const ordem = [pontas[0]];
  let anterior = -1;
  let atual = pontas[0];
  while (atual !== pontas[1]) {
    const prox = [...original.get(atual)!].find((j) => j !== anterior);
    if (prox === undefined) break;
    ordem.push(prox);
    anterior = atual;
    atual = prox;
  }
  return { anel: null, aberto: semColineares(ordem.map((i) => ({ ...g.nos[i] })), false) };
}

/** Traços soltos → contornos fechados (lotes) e cadeias que não fecham. `tolMm`: pontas a até isto são a mesma. */
export function contornosDosSegmentos(segs: readonly Seg[], tolMm = 5): Contornos {
  const g = montarGrafo(segs, tolMm);
  const aneis: Point[][] = [];
  const abertos: Point[][] = [];
  for (const comp of componentes(g)) {
    const r = contornoDoComponente(g, comp);
    if (r.anel) aneis.push(r.anel);
    else if (r.aberto && r.aberto.length >= 2) abertos.push(r.aberto);
  }
  aneis.sort((u, v) => areaMm2(v) - areaMm2(u));
  return { aneis, abertos };
}

function distanciaAoSegmento(p: Point, s: Seg): number {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - s.a.x - t * dx, p.y - s.a.y - t * dy);
}

/**
 * O contorno do traço CLICADO (PDF vetorial, desenho do DXF): o segmento mais perto do clique, a até `raioMm`, e
 * os ligados a ele. `anel: null` com `aberto` = o traço não fecha; os dois `null` = clique longe de tudo.
 */
/** O índice do segmento mais perto de `p`, a até `raioMm`; -1 = nenhum (o clique "na camada" do desenho do DXF). */
export function segmentoMaisPerto(segs: readonly Seg[], p: Point, raioMm: number): number {
  let melhor = -1;
  let dMelhor = Infinity;
  segs.forEach((s, i) => {
    const d = distanciaAoSegmento(p, s);
    if (d < dMelhor) {
      dMelhor = d;
      melhor = i;
    }
  });
  return dMelhor <= raioMm ? melhor : -1;
}

export function contornoPeloClique(segs: readonly Seg[], p: Point, raioMm: number, tolMm = 5): { anel: Point[] | null; aberto: Point[] | null } {
  const melhor = segmentoMaisPerto(segs, p, raioMm);
  if (melhor < 0) return { anel: null, aberto: null };
  const g = montarGrafo(segs, tolMm);
  const e = g.arestaDoSegmento[melhor];
  if (e < 0) return { anel: null, aberto: null };
  const comp = componentes(g).find((c) => c.includes(e))!;
  return contornoDoComponente(g, comp);
}

/**
 * SketchUp: o contorno da SUPERFÍCIE de um grupo (o chão do terreno), em planta. Entram as faces que olham para CIMA
 * (normal com |z| ≥ 0,2: a plana e a em declive; a vertical, que é parede ou saia, não); aresta usada por um triângulo
 * só é borda — a diagonal que triangula o retângulo aparece duas vezes e sai. O fundo de um terreno com espessura olha
 * para baixo e fica de fora (senão as bordas do topo e do fundo, na mesma planta, se anulariam); só sem nenhuma face
 * para cima (face única desenhada do avesso) valem as que olham para baixo.
 */
export function contornoDosTriangulos(tris: readonly { p: readonly [readonly number[], readonly number[], readonly number[]] }[]): Point[][] {
  const paraCima: (readonly number[])[][] = [];
  const paraBaixo: (readonly number[])[][] = [];
  for (const t of tris) {
    const [a, b, c] = t.p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const n = Math.hypot(nx, ny, nz);
    if (n === 0 || Math.abs(nz) / n < 0.2) continue;
    (nz > 0 ? paraCima : paraBaixo).push([a, b, c]);
  }
  const bordas = (faces: (readonly number[])[][]) => {
    const conta = new Map<string, { a: Point; b: Point; n: number }>();
    for (const f of faces) {
      const pts = f.map((v) => ({ x: Math.round(v[0]), y: Math.round(v[1]) }));
      for (let i = 0; i < 3; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % 3];
        const k = p.x < q.x || (p.x === q.x && p.y < q.y) ? `${p.x},${p.y};${q.x},${q.y}` : `${q.x},${q.y};${p.x},${p.y}`;
        const atual = conta.get(k);
        if (atual) atual.n++;
        else conta.set(k, { a: p, b: q, n: 1 });
      }
    }
    return contornosDosSegmentos([...conta.values()].filter((e) => e.n === 1)).aneis;
  };
  return bordas(paraCima.length > 0 ? paraCima : paraBaixo);
}

/**
 * O terreno do nível pelo anel: um `AddBoundary` TERRENO por lado, fechando no primeiro. Com `substituir`, o lote do
 * ESTUDO (qualquer pavimento, com os vértices nomeados e, com `apagarMuros`, os muros dele) sai no mesmo lote de
 * comandos — um Ctrl+Z traz o antigo de volta. Até 14/12/2026 só saía o do pavimento ativo, e o lote de outro pavimento
 * ficava: dois lotes no estudo.
 */
export function comandosDoTerreno(
  model: BlueprintModel,
  levelId: ObjectId,
  anel: readonly Point[],
  opcoes: { substituir: boolean; apagarMuros?: boolean },
): Command[] {
  const cmds: Command[] = opcoes.substituir ? comandosParaApagarLote(model, { muros: opcoes.apagarMuros }) : [];
  const pts = anel.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a.x === b.x && a.y === b.y) return;
    cmds.push({ type: 'AddBoundary', levelId, a, b: { ...b }, kind: 'TERRENO' });
  });
  return cmds;
}

/** Os lados TERRENO de uma cadeia ABERTA (linha que não fecha): entra assim mesmo, e o Quadro de divisas diz "não fecha". */
export function comandosDoTerrenoAberto(levelId: ObjectId, cadeia: readonly Point[]): Command[] {
  const pts = cadeia.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  const cmds: Command[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    if (pts[i].x === pts[i + 1].x && pts[i].y === pts[i + 1].y) continue;
    cmds.push({ type: 'AddBoundary', levelId, a: pts[i], b: { ...pts[i + 1] }, kind: 'TERRENO' });
  }
  return cmds;
}

/** Os demais contornos como LOTES do loteamento, numerados a partir de `numeroInicial`. */
export function comandosDosLotes(levelId: ObjectId, aneis: readonly Point[][], numeroInicial: number, quadraId?: ObjectId | null): Command[] {
  return aneis.map((anel, i) => ({
    type: 'AddLote' as const,
    levelId,
    ...(quadraId ? { quadraId } : {}),
    numero: String(numeroInicial + i),
    pontos: anel.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
  }));
}

/** Área (m²) e perímetro (m) — para a lista da tela. */
export function medidasDoAnel(anel: readonly Point[]): { areaM2: number; perimetroM: number } {
  let perim = 0;
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    perim += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { areaM2: areaMm2(anel) / 1e6, perimetroM: perim / 1000 };
}

/**
 * O que a tela "Contornos do lote" decidiu, em comandos: o contorno `terreno` vira o terreno do estudo e, com
 * `criarLotes`, os demais viram lotes soltos do loteamento — numerados depois do maior lote SEM quadra do
 * pavimento (como a subdivisão faz dentro da quadra: duas importações não dão dois lotes "1").
 */
export function comandosDoLoteImportado(
  model: BlueprintModel,
  levelId: ObjectId,
  aneis: readonly Point[][],
  escolha: { terreno: number | null; criarLotes: boolean; substituir: boolean; apagarMuros?: boolean },
): Command[] {
  const cmds: Command[] = [];
  const doTerreno = escolha.terreno !== null ? aneis[escolha.terreno] : undefined;
  if (doTerreno) cmds.push(...comandosDoTerreno(model, levelId, doTerreno, { substituir: escolha.substituir, apagarMuros: escolha.apagarMuros }));
  if (escolha.criarLotes) {
    const demais = aneis.filter((_, i) => i !== escolha.terreno);
    const maior = (model.lotes ?? [])
      .filter((l) => l.levelId === levelId && !l.quadraId)
      .reduce((mx, l) => Math.max(mx, Number(String(l.numero).replace(/\D/g, '')) || 0), 0);
    cmds.push(...comandosDosLotes(levelId, demais, maior + 1));
  }
  return cmds;
}

/**
 * A LINHA SELECIONADA PASSA PARA A CAMADA LOTE/TERRENO (09/12/2026). Pedido: "ao selecionar uma linha importada ou
 * desenhada, que pode ser alterada para a camada lote/terreno e essa linha ou polilinha se transforma em
 * terreno/lote". Entram a anotação LINHA da planta do pavimento e a divisa avulsa (DIVISA); cada trecho vira uma
 * divisa TERRENO no mesmo lugar — a divisa leva o papel que tinha (FRENTE…) — e a original sai, num lote só.
 * Linha que não fecha entra assim mesmo: `fecha` e `faltamM` dizem quanto falta (o Quadro de divisas diz "não fecha").
 */
export function comandosDaLinhaParaTerreno(
  model: BlueprintModel,
  levelId: ObjectId,
  ids: readonly ObjectId[],
  opcoes: { substituir: boolean; apagarMuros?: boolean },
): { comandos: Command[]; fecha: boolean; faltamM: number | null } {
  const sel = new Set(ids);
  const trechos: { a: Point; b: Point; papel: BoundaryPapel | null }[] = [];
  const apagar: Command[] = [];
  for (const an of model.anotacoes ?? []) {
    if (!sel.has(an.id) || an.tipo !== 'LINHA' || an.vista.tipo !== 'PLANTA' || an.vista.levelId !== levelId) continue;
    for (let i = 0; i + 1 < an.pontos.length; i++) trechos.push({ a: an.pontos[i], b: an.pontos[i + 1], papel: null });
    apagar.push({ type: 'DeleteAnotacao', anotacaoId: an.id });
  }
  for (const b of model.boundaries) {
    if (!sel.has(b.id) || b.kind !== 'DIVISA' || b.levelId !== levelId) continue;
    trechos.push({ a: b.a, b: b.b, papel: b.papel ?? null });
    apagar.push({ type: 'DeleteBoundary', boundaryId: b.id });
  }
  if (trechos.length === 0) return { comandos: [], fecha: false, faltamM: null };
  const comandos: Command[] = [...apagar];
  // O lote do ESTUDO (L1): não só o do pavimento ativo.
  if (opcoes.substituir) comandos.push(...comandosParaApagarLote(model, { muros: opcoes.apagarMuros }));
  for (const t of trechos) {
    const a = { x: Math.round(t.a.x), y: Math.round(t.a.y) };
    const b = { x: Math.round(t.b.x), y: Math.round(t.b.y) };
    if (a.x === b.x && a.y === b.y) continue;
    comandos.push({ type: 'AddBoundary', levelId, a, b, kind: 'TERRENO', ...(t.papel ? { papel: t.papel } : {}) });
  }
  const { aneis, abertos } = contornosDosSegmentos(trechos);
  const fecha = aneis.length === 1 && abertos.length === 0;
  const aberto = abertos[0];
  const faltamM = fecha || !aberto || aberto.length < 2 ? null : Math.hypot(aberto[aberto.length - 1].x - aberto[0].x, aberto[aberto.length - 1].y - aberto[0].y) / 1000;
  return { comandos, fecha, faltamM };
}
