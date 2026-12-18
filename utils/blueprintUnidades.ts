/**
 * UNIDADES (18/09/2026, roadmap E2.2): tudo o que a unidade TEM é derivado
 * daqui — o kernel só guarda número, tipologia, PCD e as etiquetas.
 *
 * ─── ÁREA PRIVATIVA ─────────────────────────────────────────────────────────
 *
 * Regra do usuário (05/12/2026, plano `docs/planos/2026-12-05-area-util-e-privativa-com-corredor.md`): só a
 * parede DIVIDIDA COM OUTRA UNIDADE vai pelo EIXO (a "geminada" entra pela METADE); a da fachada e a do
 * corredor/hall (área comum) vão pela FACE EXTERNA — entram inteiras. Antes daqui a parede da área comum entrava
 * pela metade.
 *
 * O anel do ambiente que o arranjo planar produz já corre no EIXO — então a soma das áreas de eixo dos ambientes
 * JÁ tem a metade de toda parede de borda. O que falta é a metade de FORA das paredes que entram inteiras:
 * `Σ comprimento do lado × espessura / 2`, lado a lado do anel.
 *
 * O lado do anel é classificado olhando o que há do OUTRO lado dele:
 * - outro ambiente da MESMA unidade → INTERNA (já inteira na soma);
 * - ambiente de OUTRA unidade → GEMINADA (metade, marcada na planta);
 * - ambiente sem unidade (hall, circulação — ou cômodo ainda por compor) → COMUM (soma a metade de fora);
 * - nenhum ambiente → EXTERNA (soma a metade de fora).
 *
 * Aproximação declarada: a metade externa é `comprimento × espessura/2` por
 * lado, sem o acerto de canto (`recuo² × tan(giro/2)`) que `areaRecuada`
 * faz — na casa dos 0,01 m² por canto, abaixo da tolerância da própria norma
 * (a área real é a que o cartório recebe, arredondada a 2 casas).
 *
 * ÁREA COMUM do pavimento = área construída do pavimento (face externa,
 * `areaConstruidaMm2`) − Σ privativas do pavimento. FRAÇÃO IDEAL = privativa
 * da unidade ÷ Σ privativas de TODAS as unidades do estudo (o critério
 * simplificado do art. 1.331 §3º do CC e do Quadro IV-B quando não há
 * coeficiente de padrão diferente entre unidades — quem precisa do coeficiente
 * tem o módulo Áreas NBR 12721, que recebe estas privativas como entrada).
 */
import {
  areaConstruidaMm2,
  paredesDaArea,
  pointInPolygon,
  type BlueprintModel,
  type Command,
  type Level,
  type ObjectId,
  type Space,
  type Unidade,
  type Wall,
} from './blueprintKernel';
import { paredeDoLado } from './blueprintLadoDaParede';

export type LadoDaUnidade = 'INTERNA' | 'GEMINADA' | 'COMUM' | 'EXTERNA';

/** O lado cuja parede entra INTEIRA na privativa (pela face externa): fachada e área comum. Ver o cabeçalho. */
export function ladoEntraInteiro(lado: LadoDaUnidade): boolean {
  return lado === 'EXTERNA' || lado === 'COMUM';
}

export interface ParedeDaUnidade {
  /** A parede — ou o GUARDA-CORPO, que conta como parede para a área (`paredesDaArea`, 08/12/2026). */
  wallId: ObjectId;
  /** Pavimento do lado: quem soma por pavimento não precisa achar a peça em `model.walls` (o guarda-corpo não está lá). */
  levelId: ObjectId;
  lado: LadoDaUnidade;
  /** Comprimento do trecho do anel que corre sobre a parede, em mm. */
  comprimentoMm: number;
  espessuraMm: number;
  /** A unidade do outro lado, quando GEMINADA. */
  vizinhaId?: ObjectId;
  /**
   * O AMBIENTE de área comum do outro lado, quando COMUM. A unidade leva a parede inteira; quem soma as partes
   * do pavimento (módulo NBR 12721) tira dele a metade que a unidade levou, para a área não contar duas vezes.
   */
  ambienteComumId?: ObjectId;
}

export interface MedidaDaUnidade {
  id: ObjectId;
  uid: string;
  numero: string;
  tipologia: string | null;
  pcd: boolean;
  /** Pavimentos que a unidade ocupa (duplex tem dois). */
  levelIds: ObjectId[];
  ambientes: Space[];
  /** Σ área de eixo dos ambientes. */
  areaDeEixoMm2: number;
  /** Metade de fora das paredes que entram inteiras: externas e de área comum (ver cabeçalho). */
  areaDasParedesExternasMm2: number;
  /** Privativa = eixo + metade de fora das externas e das de área comum. */
  areaPrivativaMm2: number;
  paredes: ParedeDaUnidade[];
  /** Unidades com que divide parede. */
  geminadaCom: ObjectId[];
}

export interface PavimentoDoQuadro {
  levelId: ObjectId;
  nome: string;
  unidades: number;
  areaConstruidaMm2: number;
  areaPrivativaMm2: number;
  /** Construída − privativas. Nunca negativa (o desenho pode estar aberto). */
  areaComumMm2: number;
}

export interface QuadroDeUnidades {
  unidades: (MedidaDaUnidade & { fracaoIdeal: number })[];
  pavimentos: PavimentoDoQuadro[];
  totalPrivativaMm2: number;
  /** Paredes divididas por duas unidades diferentes — a marca na planta. */
  paredesGeminadas: Set<ObjectId>;
}

/** Ponto a `dist` mm do meio de a→b, do lado esquerdo (+) ou direito (−) do sentido a→b. */
export function pontoAoLado(a: { x: number; y: number }, b: { x: number; y: number }, dist: number): { x: number; y: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = Math.hypot(dx, dy) || 1;
  return { x: (a.x + b.x) / 2 + (-dy / c) * dist, y: (a.y + b.y) / 2 + (dx / c) * dist };
}

export function dentroDoAmbiente(s: Space, p: { x: number; y: number }): boolean {
  return pointInPolygon(s.ring, p) && !s.holes.some((h) => pointInPolygon(h, p));
}

/** Um pedaço de lado do ambiente com um vizinho só do outro lado (`null` = fora de qualquer ambiente). */
interface PedacoDoLado {
  a: { x: number; y: number };
  b: { x: number; y: number };
  esqDentro: boolean;
  /** Os dois lados dentro do próprio ambiente: parede SOLTA que o anel percorre ida e volta. */
  solta: boolean;
  vizinho: Space | null;
}

/**
 * O lado a→b de `s` partido onde o VIZINHO muda (18/12/2026). A prova era um ponto só, no meio do lado: a parede do
 * banheiro que encosta na área técnica e segue para a fachada contava inteira como externa — no tracejado e na área
 * privativa. Parte nos vértices dos outros ambientes que caem sobre o lado e junta de volta os pedaços de mesmo vizinho:
 * lado de um vizinho só sai inteiro, como antes.
 */
function pedacosDoLado(s: Space, outros: readonly Space[], a: PedacoDoLado['a'], b: PedacoDoLado['b'], eps: number): PedacoDoLado[] {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1) return [];
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const cortes: { t: number; p: PedacoDoLado['a'] }[] = [];
  for (const o of outros) {
    for (const anel of [o.ring, ...o.holes]) {
      for (const p of anel) {
        const dx = p.x - a.x;
        const dy = p.y - a.y;
        if (Math.abs(dx * u.y - dy * u.x) > 1) continue;
        const t = dx * u.x + dy * u.y;
        if (t >= 1 && t <= L - 1) cortes.push({ t, p: { x: p.x, y: p.y } });
      }
    }
  }
  cortes.sort((x, y) => x.t - y.t);
  const pontos = [a];
  let ultimo = 0;
  for (const c of cortes) {
    if (c.t - ultimo < 1) continue;
    pontos.push(c.p);
    ultimo = c.t;
  }
  pontos.push(b);
  const saida: PedacoDoLado[] = [];
  for (let i = 1; i < pontos.length; i++) {
    const p = pontos[i - 1];
    const q = pontos[i];
    const esq = pontoAoLado(p, q, eps);
    const dir = pontoAoLado(p, q, -eps);
    const esqDentro = dentroDoAmbiente(s, esq);
    const solta = esqDentro && dentroDoAmbiente(s, dir);
    const fora = esqDentro ? dir : esq;
    const vizinho = solta ? null : (outros.find((x) => dentroDoAmbiente(x, fora)) ?? null);
    const ant = saida[saida.length - 1];
    if (ant && ant.solta === solta && ant.vizinho === vizinho && ant.esqDentro === esqDentro) ant.b = q;
    else saida.push({ a: p, b: q, esqDentro, solta, vizinho });
  }
  return saida;
}

/** Um trecho do contorno de unidade(s), no eixo das paredes. */
export interface TrechoDoContorno {
  a: { x: number; y: number };
  b: { x: number; y: number };
  /** As unidades de que este trecho é borda — duas numa parede entre unidades. */
  unidades: ObjectId[];
  /**
   * Onde o tracejado corre, em mm a partir do eixo, à ESQUERDA de a→b (negativo = à direita). Fachada e área comum:
   * meia parede para fora, a face externa (a parede entra inteira na unidade, como na privativa). Entre unidades e no
   * separador: ausente (no eixo). `tracadoDoContorno` aplica e emenda os cantos.
   */
  foraMm?: number;
}

type Ponto = { x: number; y: number };
type Peca = { a: Ponto; b: Ponto };

/**
 * O contorno COMO APARECE durante o arraste (07/12/2026): o modelo só muda ao soltar, e o tracejado ficava no lugar
 * antigo enquanto a parede andava. Cada trecho apoiado numa peça (parede ou limite) que o arraste desloca vai junto.
 * Peça que andou inteira (as duas pontas): o trecho anda com ela. Peça que esticou por uma ponta (a vizinha): o ponto
 * que estava NESSA ponta vai com ela, e os outros guardam a distância até a ponta parada — o encontro com uma parede
 * em T no meio dela não sai do lugar. Trecho sem peça arrastada fica onde está. Sem destino, devolve o mesmo array.
 */
export function deslocarContorno(
  trechos: readonly TrechoDoContorno[],
  pecas: readonly (Peca & { id: string })[],
  destinos: ReadonlyMap<string, Peca>,
): readonly TrechoDoContorno[] {
  if (destinos.size === 0) return trechos;
  const movidas = pecas.filter((p) => destinos.has(p.id));
  const TOL_MM = 2;
  // A fração de `q` ao longo da peça, se `q` está sobre ela (no eixo e dentro das pontas).
  const fracao = (p: Peca, q: Ponto): number | null => {
    const dx = p.b.x - p.a.x;
    const dy = p.b.y - p.a.y;
    const L = Math.hypot(dx, dy);
    if (L === 0) return null;
    const t = ((q.x - p.a.x) * dx + (q.y - p.a.y) * dy) / (L * L);
    const dist = Math.abs((q.x - p.a.x) * dy - (q.y - p.a.y) * dx) / L;
    return dist <= TOL_MM && t >= -TOL_MM / L && t <= 1 + TOL_MM / L ? t : null;
  };
  const em = (p: Peca, t: number): Ponto => ({ x: p.a.x + (p.b.x - p.a.x) * t, y: p.a.y + (p.b.y - p.a.y) * t });
  const igual = (u: Ponto, v: Ponto) => u.x === v.x && u.y === v.y;
  const levar = (p: Peca, d: Peca, q: Ponto, t: number): Ponto => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);
    const Ld = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y);
    const naPonta = (s: number) => Math.abs(t - s) * L <= TOL_MM;
    if (igual(d.a, p.a) && !igual(d.b, p.b)) {
      // Parada em `a`: a ponta `b` vai com a peça; o resto guarda a distância até `a`.
      if (naPonta(1) || Ld === 0) return d.b;
      return em(d, Math.min(1, (t * L) / Ld));
    }
    if (igual(d.b, p.b) && !igual(d.a, p.a)) {
      if (naPonta(0) || Ld === 0) return d.a;
      return em(d, Math.max(0, 1 - ((1 - t) * L) / Ld));
    }
    return em(d, t);
  };
  return trechos.map((tr) => {
    for (const p of movidas) {
      const ta = fracao(p, tr.a);
      const tb = ta == null ? null : fracao(p, tr.b);
      if (ta == null || tb == null) continue;
      const d = destinos.get(p.id)!;
      return { ...tr, a: levar(p, d, tr.a, ta), b: levar(p, d, tr.b, tb) };
    }
    return tr;
  });
}

/**
 * CONTORNO DAS UNIDADES (07/12/2026 — *"continue o tracejado fechando cada unidade por inteiro para verificação
 * visual"*). Os lados (anel e furos) dos ambientes de cada unidade do pavimento cujo outro lado NÃO é ambiente da
 * mesma unidade — fachada, área comum ou outra unidade. Parede de dentro e separador de dentro saem. O mesmo teste de
 * ponto ao lado de `medirUnidade`, mas sem exigir parede (o separador entre unidades também é borda). O trecho entre
 * duas unidades sai uma vez só, com as duas.
 */
export function contornoDasUnidades(model: BlueprintModel, levelId: ObjectId): TrechoDoContorno[] {
  const porEtiqueta = unidadePorEtiqueta(model);
  const espacos = model.spaces.filter((s) => s.levelId === levelId);
  // O guarda-corpo fecha o ambiente (varanda) e tem corpo: a linha corre na face dele como na da parede (print de
  // 08/12/2026 — alinhado à fachada de 200 mm, o tracejado corria no eixo dele e dava um degrau até a face da parede
  // que continua). A MESMA lista da área (`paredesDaArea`): contorno e área veem a mesma peça.
  const paredesDoNivel = paredesDaArea(model).filter((w) => w.levelId === levelId);
  // ÁREAS COMUNS (07/12/2026 — *"a linha tracejada que separa as unidades também deve separar as áreas comuns"*;
  // decisão: cada uma com contorno próprio). Ambiente com nome e sem unidade = um grupo `comum:<uid da etiqueta>`.
  // A FORÇA do grupo decide onde a linha corre: unidade 2, área comum 1 (1,5 com "Paredes inteiras"), sem etiqueta ou fachada 0. Força igual (unidade
  // × unidade, comum × comum): no eixo. Diferente: na face voltada para o lado MAIS FRACO — a parede entra inteira no
  // mais forte (unidade × comum e unidade × fachada, como na privativa; comum × fachada, face de fora).
  const comParedesInteiras = new Set(model.labels.filter((l) => l.paredesInteiras).map((l) => l.uid));
  const grupoDe = (s: Space): { id: ObjectId; forca: number } | null => {
    if (!s.labelUid) return null;
    const u = porEtiqueta.get(s.labelUid);
    if (u) return { id: u.id, forca: 2 };
    // PAREDES INTEIRAS (18/12/2026): a área comum marcada pelo usuário fica com a parede contra outra área comum (a
    // linha vai para a face do lado da outra) — e continua abaixo da unidade. As duas marcadas: força igual, no eixo.
    return { id: `comum:${s.labelUid}`, forca: comParedesInteiras.has(s.labelUid) ? 1.5 : 1 };
  };
  const EPS_MM = 20;
  const chave = (p: { x: number; y: number }) => `${Math.round(p.x)},${Math.round(p.y)}`;
  const trechos = new Map<string, TrechoDoContorno>();
  for (const s of espacos) {
    const grupo = grupoDe(s);
    if (!grupo) continue;
    const u = grupo.id;
    const outros = espacos.filter((x) => x.id !== s.id);
    for (const anel of [s.ring, ...s.holes]) {
      const pedacos = anel.flatMap((p, i) => pedacosDoLado(s, outros, p, anel[(i + 1) % anel.length], EPS_MM));
      for (const { a, b, esqDentro, solta, vizinho } of pedacos) {
        // Parede solta no meio do ambiente: é de dentro.
        if (solta) continue;
        const doVizinho = vizinho ? grupoDe(vizinho) : null;
        if (doVizinho?.id === u) continue;
        // Força igual: no eixo. Diferente: na face do lado mais fraco (sinal: −1 = à direita de a→b). No separador
        // (sem parede), na linha dele.
        const forcaDoVizinho = doVizinho?.forca ?? 0;
        const parede = forcaDoVizinho === grupo.forca ? null : paredeDoLado(paredesDoNivel, a, b);
        const paraFora = forcaDoVizinho < grupo.forca ? 1 : -1;
        const foraMm = parede ? ((esqDentro ? -1 : 1) * paraFora * parede.thicknessMm) / 2 : 0;
        const k = [chave(a), chave(b)].sort().join('|');
        const ja = trechos.get(k);
        if (ja) {
          if (!ja.unidades.includes(u)) ja.unidades.push(u);
        } else trechos.set(k, { a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, unidades: [u], ...(foraMm ? { foraMm } : {}) });
      }
    }
  }
  return [...trechos.values()];
}

/**
 * O TRAÇADO do contorno: cada trecho na sua face (`foraMm`) e os cantos emendados SEM BURACO. Em cada nó, as pontas de
 * CADA UNIDADE se ligam aos pares (o contorno dela entra e sai do nó): as duas linhas deslocadas vão até o cruzamento.
 * Uma ponta que serve a duas unidades (o eixo entre elas) vai até o cruzamento mais distante, e assim encosta nas duas
 * faces — o T da fachada com espessuras diferentes, a cruz com um quadrante de área comum (revisão de 07/12/2026).
 * Paralelas em faces diferentes (fachada que vira parede com o vizinho) ganham o degrau; ângulo fechado demais, cujo
 * cruzamento iria longe, liga as duas pontas direto. Recebe o contorno já deslocado pelo arraste: a face anda junto.
 */
export function tracadoDoContorno(trechos: readonly TrechoDoContorno[]): Peca[] {
  const chave = (p: Ponto) => `${Math.round(p.x)},${Math.round(p.y)}`;
  const linhas = trechos.map((t) => {
    const dx = t.b.x - t.a.x;
    const dy = t.b.y - t.a.y;
    const L = Math.hypot(dx, dy) || 1;
    const d = t.foraMm ?? 0;
    const nx = (-dy / L) * d;
    const ny = (dx / L) * d;
    return { ux: dx / L, uy: dy / L, d, a: { x: t.a.x + nx, y: t.a.y + ny }, b: { x: t.b.x + nx, y: t.b.y + ny } };
  });
  type Ponta = { i: number; ponta: 'a' | 'b' };
  const pontas = new Map<string, Ponta[]>();
  trechos.forEach((t, i) => {
    for (const ponta of ['a', 'b'] as const) {
      const k = chave(t[ponta]);
      pontas.set(k, [...(pontas.get(k) ?? []), { i, ponta }]);
    }
  });
  /** Direção que SAI do trecho pela ponta (para medir "mais longe"). */
  const saindo = (f: Ponta) => (f.ponta === 'a' ? { x: -linhas[f.i].ux, y: -linhas[f.i].uy } : { x: linhas[f.i].ux, y: linhas[f.i].uy });
  const angulo = (f: Ponta) => {
    const s = saindo(f);
    return Math.atan2(-s.y, -s.x); // a direção do trecho visto do nó
  };
  const alvo = new Map<string, { p: Ponto; alcance: number }>(); // "i:ponta" → até onde a ponta vai
  const extras: Peca[] = [];
  const feitos = new Set<string>();
  const nomeDe = (f: Ponta) => `${f.i}:${f.ponta}`;
  const levar = (f: Ponta, p: Ponto) => {
    const proprio = linhas[f.i][f.ponta];
    const s = saindo(f);
    const alcance = (p.x - proprio.x) * s.x + (p.y - proprio.y) * s.y;
    const ja = alvo.get(nomeDe(f));
    if (!ja || alcance > ja.alcance) alvo.set(nomeDe(f), { p, alcance });
  };
  /** Onde a linha `L` cruza a linha `H`; `null` se paralelas. */
  const cruzamento = (L: (typeof linhas)[number], H: (typeof linhas)[number]): Ponto | null => {
    const den = L.ux * H.uy - L.uy * H.ux;
    if (Math.abs(den) < 1e-6) return null;
    const t = ((H.a.x - L.a.x) * H.uy - (H.a.y - L.a.y) * H.ux) / den;
    return { x: L.a.x + L.ux * t, y: L.a.y + L.uy * t };
  };
  const ligar = (f: Ponta, g: Ponta, eixo: Ponto, fins: readonly Ponta[]) => {
    const par = [nomeDe(f), nomeDe(g)].sort().join('|');
    if (feitos.has(par)) return;
    feitos.add(par);
    const L = linhas[f.i];
    const G = linhas[g.i];
    const pf = L[f.ponta];
    const pg = G[g.ponta];
    const den = L.ux * G.uy - L.uy * G.ux;
    if (Math.abs(den) < 1e-6) {
      // Paralelas: na mesma linha nada a fazer; em faces diferentes, o degrau entre elas.
      if (Math.hypot(pf.x - pg.x, pf.y - pg.y) < 1) return;
      // Com outra linha atravessando o nó (a do vizinho, ou a da área comum), o degrau cai NELA — senão a face passava
      // do encontro até o eixo e subia dentro da parede (print do Corredor, 07/12/2026). A mais perto do nó.
      let melhor: { qf: Ponto; qg: Ponto; dist: number } | null = null;
      for (const h of fins) {
        if (h.i === f.i || h.i === g.i) continue;
        const H = linhas[h.i];
        const qf = cruzamento(L, H);
        const qg = cruzamento(G, H);
        if (!qf || !qg) continue;
        const dist = Math.hypot(qf.x - eixo.x, qf.y - eixo.y);
        if (dist > 4 * Math.max(Math.abs(L.d), Math.abs(G.d), Math.abs(H.d), 1)) continue;
        if (!melhor || dist < melhor.dist) melhor = { qf, qg, dist };
      }
      if (!melhor) {
        extras.push({ a: { ...pf }, b: { ...pg } });
        return;
      }
      levar(f, melhor.qf);
      levar(g, melhor.qg);
      extras.push({ a: { ...melhor.qf }, b: { ...melhor.qg } });
      return;
    }
    const t = ((G.a.x - L.a.x) * G.uy - (G.a.y - L.a.y) * G.ux) / den;
    const p = { x: L.a.x + L.ux * t, y: L.a.y + L.uy * t };
    if (Math.hypot(p.x - eixo.x, p.y - eixo.y) > 4 * Math.max(Math.abs(L.d), Math.abs(G.d), 1)) {
      extras.push({ a: { ...pf }, b: { ...pg } });
      return;
    }
    levar(f, p);
    levar(g, p);
  };
  for (const fins of pontas.values()) {
    if (fins.length < 2) continue;
    const eixo = trechos[fins[0].i][fins[0].ponta];
    const porUnidade = new Map<ObjectId, Ponta[]>();
    for (const f of fins) for (const u of trechos[f.i].unidades) porUnidade.set(u, [...(porUnidade.get(u) ?? []), f]);
    for (const daUnidade of porUnidade.values()) {
      if (daUnidade.length < 2) continue;
      if (daUnidade.length === 2) {
        ligar(daUnidade[0], daUnidade[1], eixo, fins);
        continue;
      }
      // Mais de duas (a unidade passa pelo nó mais de uma vez): vizinhas em ângulo, ao redor do nó.
      const ordem = [...daUnidade].sort((x, y) => angulo(x) - angulo(y));
      ordem.forEach((f, k) => ligar(f, ordem[(k + 1) % ordem.length], eixo, fins));
    }
  }
  const saida: Peca[] = linhas.map((l, i) => ({
    a: { ...(alvo.get(`${i}:a`)?.p ?? l.a) },
    b: { ...(alvo.get(`${i}:b`)?.p ?? l.b) },
  }));
  return [...saida, ...extras];
}

/** uid da etiqueta → unidade. */
export function unidadePorEtiqueta(model: BlueprintModel): Map<string, Unidade> {
  const m = new Map<string, Unidade>();
  for (const u of model.unidades ?? []) for (const uid of u.etiquetaUids) m.set(uid, u);
  return m;
}

/** Os ambientes que compõem a unidade (pela etiqueta). */
export function ambientesDaUnidade(model: BlueprintModel, u: Unidade): Space[] {
  const uids = new Set(u.etiquetaUids);
  return model.spaces.filter((s) => s.labelUid && uids.has(s.labelUid));
}

export function medirUnidade(model: BlueprintModel, u: Unidade): MedidaDaUnidade {
  const paredesParaArea = paredesDaArea(model);
  const porEtiqueta = unidadePorEtiqueta(model);
  const ambientes = ambientesDaUnidade(model, u);
  const paredes: ParedeDaUnidade[] = [];
  const geminadaCom = new Set<ObjectId>();
  let externasMm2 = 0;
  for (const s of ambientes) {
    // Guarda-corpo conta como parede (08/12/2026): o da varanda na fachada entra inteiro, como ela.
    const paredesDoNivel = paredesParaArea.filter((w) => w.levelId === s.levelId);
    const outros = model.spaces.filter((x) => x.levelId === s.levelId && x.id !== s.id);
    // Anel e furos: o furo é um "lado" também (o poço de luz no meio da sala é área comum).
    const contornos = [s.ring, ...s.holes];
    for (const anel of contornos) {
      const n = anel.length;
      for (let i = 0; i < n; i++) {
        const a = anel[i];
        const b = anel[(i + 1) % n];
        const w = paredeDoLado(paredesDoNivel, a, b);
        if (!w) continue;
        // Um ponto de cada lado do lado; o que NÃO está neste ambiente é o "outro lado".
        const eps = Math.max(1, Math.min(w.thicknessMm / 2, 20));
        for (const pedaco of pedacosDoLado(s, outros, a, b, eps)) {
          const { solta, vizinho } = pedaco;
          const comprimentoMm = Math.hypot(pedaco.b.x - pedaco.a.x, pedaco.b.y - pedaco.a.y);
          // Parede SOLTA dentro do ambiente (o anel a percorre ida e volta): os dois lados são deste ambiente — é de
          // dentro. Antes caía como EXTERNA duas vezes e somava a espessura à privativa (revisão de 07/12/2026).
          let lado: LadoDaUnidade;
          let vizinhaId: ObjectId | undefined;
          let ambienteComumId: ObjectId | undefined;
          if (solta) {
            lado = 'INTERNA';
          } else if (!vizinho) {
            lado = 'EXTERNA';
          } else {
            const dona = vizinho.labelUid ? porEtiqueta.get(vizinho.labelUid) : undefined;
            if (dona && dona.id === u.id) lado = 'INTERNA';
            else if (dona) {
              lado = 'GEMINADA';
              vizinhaId = dona.id;
              geminadaCom.add(dona.id);
            } else {
              lado = 'COMUM';
              ambienteComumId = vizinho.id;
            }
          }
          // Corredor/hall entra inteiro como a fachada (05/12/2026): a metade de fora soma.
          if (ladoEntraInteiro(lado)) externasMm2 += (comprimentoMm * w.thicknessMm) / 2;
          paredes.push({ wallId: w.id, levelId: s.levelId, lado, comprimentoMm: Math.round(comprimentoMm), espessuraMm: w.thicknessMm, ...(vizinhaId ? { vizinhaId } : {}), ...(ambienteComumId ? { ambienteComumId } : {}) });
        }
      }
    }
  }
  const areaDeEixoMm2 = ambientes.reduce((soma, s) => soma + s.areaMm2, 0);
  const areaDasParedesExternasMm2 = Math.round(externasMm2);
  return {
    id: u.id,
    uid: u.uid,
    numero: u.numero,
    tipologia: u.tipologia ?? null,
    pcd: u.pcd,
    levelIds: [...new Set(ambientes.map((s) => s.levelId))],
    ambientes,
    areaDeEixoMm2,
    areaDasParedesExternasMm2,
    areaPrivativaMm2: areaDeEixoMm2 + areaDasParedesExternasMm2,
    paredes,
    geminadaCom: [...geminadaCom],
  };
}

/** Ordem natural de número: "2" antes de "10", "101" antes de "102", letras depois. */
export function compararNumeros(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

/**
 * A privativa da unidade SÓ NESTE pavimento — a dos ambientes dele (eixo) mais as paredes deles que entram inteiras.
 * Unidade que atravessa pavimentos (duplex) tem uma por pavimento. `null`: a unidade não tem ambiente aqui.
 */
function privativaNoPavimentoMm2(model: BlueprintModel, m: MedidaDaUnidade, levelId: ObjectId): number | null {
  const daqui = m.ambientes.filter((s) => s.levelId === levelId);
  if (daqui.length === 0) return null;
  const eixo = daqui.reduce((s, x) => s + x.areaMm2, 0);
  const paredes = m.paredes
    .filter((p) => ladoEntraInteiro(p.lado) && p.levelId === levelId)
    .reduce((s, p) => s + (p.comprimentoMm * p.espessuraMm) / 2, 0);
  return eixo + paredes;
}

/**
 * ÁREAS COM PAREDES do pavimento (tela Ambientes, 07/12/2026: "área total levando em conta as áreas das paredes e
 * soleiras"): a privativa de cada unidade NESTE pavimento e o que sobra da construída — a área comum, com as paredes
 * dela. A soma das duas é a construída, a mesma do cabeçalho; as regras são as do quadro (`quadroDeUnidades`).
 */
export function areasComParedesDoPavimento(
  model: BlueprintModel,
  levelId: ObjectId | null,
): { construidaMm2: number; porUnidade: Map<ObjectId, number>; comumMm2: number } {
  const nivel = model.levels.find((l) => l.id === levelId);
  const porUnidade = new Map<ObjectId, number>();
  if (!nivel) return { construidaMm2: 0, porUnidade, comumMm2: 0 };
  for (const u of model.unidades ?? []) {
    const daqui = privativaNoPavimentoMm2(model, medirUnidade(model, u), nivel.id);
    if (daqui !== null) porUnidade.set(u.id, Math.round(daqui));
  }
  const construidaMm2 = areaConstruidaMm2(model, nivel);
  const privativas = [...porUnidade.values()].reduce((s, v) => s + v, 0);
  return { construidaMm2, porUnidade, comumMm2: Math.max(0, construidaMm2 - privativas) };
}

export function quadroDeUnidades(model: BlueprintModel): QuadroDeUnidades {
  const medidas = (model.unidades ?? []).map((u) => medirUnidade(model, u)).sort((x, y) => compararNumeros(x.numero, y.numero));
  const totalPrivativaMm2 = medidas.reduce((s, m) => s + m.areaPrivativaMm2, 0);
  const paredesGeminadas = new Set<ObjectId>();
  for (const m of medidas) for (const p of m.paredes) if (p.lado === 'GEMINADA') paredesGeminadas.add(p.wallId);
  const pavimentos: PavimentoDoQuadro[] = model.levels.map((l: Level) => {
    const construida = areaConstruidaMm2(model, l);
    // Unidade que atravessa pavimentos: a privativa de cada pavimento é a dos
    // ambientes DAQUELE pavimento (+ as paredes deles que entram inteiras).
    let privativa = 0;
    let n = 0;
    for (const m of medidas) {
      const daqui = privativaNoPavimentoMm2(model, m, l.id);
      if (daqui === null) continue;
      n++;
      privativa += daqui;
    }
    privativa = Math.round(privativa);
    return { levelId: l.id, nome: l.name, unidades: n, areaConstruidaMm2: construida, areaPrivativaMm2: privativa, areaComumMm2: Math.max(0, construida - privativa) };
  });
  return {
    unidades: medidas.map((m) => ({ ...m, fracaoIdeal: totalPrivativaMm2 > 0 ? m.areaPrivativaMm2 / totalPrivativaMm2 : 0 })),
    pavimentos,
    totalPrivativaMm2,
    paredesGeminadas,
  };
}

/** "Un. 101 · 2 dorm. · PCD" — a linha da etiqueta na planta e o título nas listas. */
export function rotuloDaUnidade(u: Pick<Unidade, 'numero' | 'tipologia' | 'pcd'>, curto = false): string {
  const partes = [`Un. ${u.numero}`];
  if (!curto && u.tipologia) partes.push(u.tipologia);
  if (u.pcd) partes.push('PCD');
  return partes.join(' · ');
}

/** Fração ideal como texto: "0,125000" e "125,000 ‰". */
export function formatarFracao(f: number): { decimal: string; milesimos: string } {
  return {
    decimal: f.toFixed(6).replace('.', ','),
    milesimos: `${(f * 1000).toFixed(3).replace('.', ',')} ‰`,
  };
}

export function mm2ParaM2(mm2: number): number {
  return Math.round(mm2 / 10_000) / 100;
}
