/**
 * GRELHA DE VIGAS — vigas contínuas, simplesmente apoiadas nos pilares (NBR 6118:2014, 14.6.6.1), que compartilham o
 * deslocamento vertical onde se cruzam. Só números, em kN e m: quem lê o desenho é `descidaDeCargas.ts`.
 *
 * Um sistema só por conjunto de vigas ligadas: viga apoiada em viga sai daqui sem precisar de ordem, e um ciclo
 * (A em B, B em C, C em A) também. Sem torção: no cruzamento cada viga gira sozinha.
 */

export interface VigaDaGrelha {
  /** Comprimento, m. */
  L: number;
  /** Rigidez à flexão. Só a proporção entre as vigas importa para as reações. */
  EI: number;
  /** Em ordem de `x`, incluindo as duas pontas. `no` é o ponto da grelha: o mesmo número em duas vigas = cruzam ali. */
  nos: { x: number; no: number }[];
  /** Cargas concentradas para baixo, kN: permanente e sobrecarga. */
  cargas: { x: number; g: number; q: number }[];
}

/** Duas vigas alinhadas que seguem contínuas no mesmo nó. `sentido` = −1 quando foram desenhadas em sentidos opostos. */
export interface ContinuidadeDeVigas {
  a: number;
  noA: number;
  b: number;
  noB: number;
  sentido: 1 | -1;
}

export interface ForcaGQ {
  g: number;
  q: number;
}

export interface EsforcosDaViga {
  /** Maior momento que traciona embaixo e maior (em módulo) que traciona em cima, g + q. */
  mMaxKnM: number;
  mMinKnM: number;
  vMaxKn: number;
  /** Momento ao longo da viga (`x` a partir do primeiro nó), por caso; reto entre um ponto e o seguinte. */
  diagrama: { x: number; g: number; q: number }[];
}

export interface ResultadoDaGrelha {
  /** Reação para cima em cada nó apoiado. Negativa = arrancamento. */
  reacoes: Map<number, ForcaGQ>;
  vigas: EsforcosDaViga[];
}

/**
 * Mola de giro mínima em cada nó, como fração de 4EI/L. Sem ela uma viga presa num ponto só seria um mecanismo e o
 * sistema não teria solução. Não recebe força vertical, então a soma das reações continua exata; no momento de uma viga
 * comum o efeito é desprezível.
 */
const MOLA_DE_GIRO = 1e-6;

/** Fatoração LLᵀ guardando só do primeiro elemento não nulo de cada linha até a diagonal. */
class MatrizEnvelope {
  private readonly linhas: Float64Array[];
  constructor(private readonly inicio: Int32Array) {
    this.linhas = Array.from(inicio, (j0, i) => new Float64Array(i - j0 + 1));
  }
  somar(i: number, j: number, v: number): void {
    if (j > i) [i, j] = [j, i];
    this.linhas[i][j - this.inicio[i]] += v;
  }
  fatorar(): void {
    for (let i = 0; i < this.linhas.length; i++) {
      const li = this.linhas[i];
      const i0 = this.inicio[i];
      for (let j = i0; j <= i; j++) {
        const lj = this.linhas[j];
        const j0 = this.inicio[j];
        let s = li[j - i0];
        for (let k = Math.max(i0, j0); k < j; k++) s -= li[k - i0] * lj[k - j0];
        li[j - i0] = j < i ? s / lj[j - j0] : Math.sqrt(s);
      }
    }
  }
  resolver(b: Float64Array): void {
    const n = this.linhas.length;
    for (let i = 0; i < n; i++) {
      const li = this.linhas[i];
      const i0 = this.inicio[i];
      let s = b[i];
      for (let k = i0; k < i; k++) s -= li[k - i0] * b[k];
      b[i] = s / li[i - i0];
    }
    for (let i = n - 1; i >= 0; i--) {
      const li = this.linhas[i];
      const i0 = this.inicio[i];
      b[i] /= li[i - i0];
      for (let k = i0; k < i; k++) b[k] -= li[k - i0] * b[i];
    }
  }
}

interface Elemento {
  viga: number;
  l: number;
  x0: number;
  /** Grau de liberdade de [w1, giro1, w2, giro2]; −1 = apoiado. */
  gl: [number, number, number, number];
  nos: [number, number];
  /** Giro da viga em relação ao grau de liberdade comum (continuidade desenhada ao contrário). */
  sinal: 1 | -1;
  k: number[][];
  /** Forças nodais equivalentes às cargas, por caso. */
  f: { g: number[]; q: number[] };
  cargas: VigaDaGrelha['cargas'];
}

export function resolverGrelha(vigas: readonly VigaDaGrelha[], apoiados: ReadonlySet<number>, continuidades: readonly ContinuidadeDeVigas[]): ResultadoDaGrelha {
  // ─── Sentido de cada viga: as contínuas giram juntas, com o sinal de quem foi desenhada ao contrário.
  const vizinhas: { para: number; sentido: 1 | -1 }[][] = vigas.map(() => []);
  for (const c of continuidades) {
    vizinhas[c.a].push({ para: c.b, sentido: c.sentido });
    vizinhas[c.b].push({ para: c.a, sentido: c.sentido });
  }
  const sinais: (1 | -1 | 0)[] = vigas.map(() => 0);
  for (let i = 0; i < vigas.length; i++) {
    if (sinais[i]) continue;
    sinais[i] = 1;
    const pilha = [i];
    while (pilha.length) {
      const v = pilha.pop()!;
      for (const z of vizinhas[v]) {
        if (sinais[z.para]) continue;
        sinais[z.para] = (sinais[v] * z.sentido) as 1 | -1;
        pilha.push(z.para);
      }
    }
  }

  // ─── Graus de liberdade: w por nó não apoiado, giro por (viga, nó), unido nas continuidades. Numerados nó a nó, na
  //     ordem em que o chamador os numerou (por posição), para a faixa da matriz ficar estreita.
  const chaveDoGiro = (v: number, no: number) => `${v}:${no}`;
  const pai = new Map<string, string>();
  const raiz = (k: string): string => {
    let r = k;
    while (pai.get(r) !== undefined) r = pai.get(r)!;
    return r;
  };
  for (const c of continuidades) {
    const ra = raiz(chaveDoGiro(c.a, c.noA));
    const rb = raiz(chaveDoGiro(c.b, c.noB));
    if (ra !== rb) pai.set(rb, ra);
  }
  const vigasDoNo = new Map<number, number[]>();
  vigas.forEach((v, i) => v.nos.forEach((n) => vigasDoNo.set(n.no, [...(vigasDoNo.get(n.no) ?? []), i])));
  const glW = new Map<number, number>();
  const glGiro = new Map<string, number>();
  let n = 0;
  for (const no of [...vigasDoNo.keys()].sort((a, b) => a - b)) {
    if (!apoiados.has(no)) glW.set(no, n++);
    for (const v of vigasDoNo.get(no)!) {
      const r = raiz(chaveDoGiro(v, no));
      if (!glGiro.has(r)) glGiro.set(r, n++);
    }
  }

  // ─── Elementos entre nós seguidos.
  const elementos: Elemento[] = [];
  vigas.forEach((v, i) => {
    for (let e = 0; e + 1 < v.nos.length; e++) {
      const x0 = v.nos[e].x;
      const l = v.nos[e + 1].x - x0;
      const ultimo = e + 2 === v.nos.length;
      const c = v.EI / (l * l * l);
      const k = [
        [12 * c, 6 * l * c, -12 * c, 6 * l * c],
        [6 * l * c, 4 * l * l * c, -6 * l * c, 2 * l * l * c],
        [-12 * c, -6 * l * c, 12 * c, -6 * l * c],
        [6 * l * c, 2 * l * l * c, -6 * l * c, 4 * l * l * c],
      ];
      const cargas = v.cargas.filter((p) => (e === 0 || p.x >= x0) && (ultimo || p.x < x0 + l));
      const f = { g: [0, 0, 0, 0], q: [0, 0, 0, 0] };
      for (const p of cargas) {
        const s = Math.max(0, Math.min(1, (p.x - x0) / l));
        const forma = [1 - 3 * s * s + 2 * s ** 3, l * (s - 2 * s * s + s ** 3), 3 * s * s - 2 * s ** 3, l * (s ** 3 - s * s)];
        for (let a = 0; a < 4; a++) {
          f.g[a] -= p.g * forma[a];
          f.q[a] -= p.q * forma[a];
        }
      }
      const [n1, n2] = [v.nos[e].no, v.nos[e + 1].no];
      elementos.push({
        viga: i, l, x0, k, f, cargas,
        nos: [n1, n2],
        sinal: sinais[i] as 1 | -1,
        gl: [glW.get(n1) ?? -1, glGiro.get(raiz(chaveDoGiro(i, n1)))!, glW.get(n2) ?? -1, glGiro.get(raiz(chaveDoGiro(i, n2)))!],
      });
    }
  });

  // ─── Montagem e solução: uma fatoração, dois carregamentos.
  const inicio = Int32Array.from({ length: n }, (_, i) => i);
  for (const el of elementos) {
    const livres = el.gl.filter((d) => d >= 0);
    const menor = Math.min(...livres);
    for (const d of livres) inicio[d] = Math.min(inicio[d], menor);
  }
  const K = new MatrizEnvelope(inicio);
  const u = { g: new Float64Array(n), q: new Float64Array(n) };
  for (const el of elementos) {
    const s = [1, el.sinal, 1, el.sinal];
    for (let a = 0; a < 4; a++) {
      const i = el.gl[a];
      if (i < 0) continue;
      u.g[i] += s[a] * el.f.g[a];
      u.q[i] += s[a] * el.f.q[a];
      for (let b = 0; b < 4; b++) {
        const j = el.gl[b];
        if (j >= 0 && j <= i) K.somar(i, j, s[a] * s[b] * el.k[a][b]);
      }
    }
    K.somar(el.gl[1], el.gl[1], MOLA_DE_GIRO * el.k[1][1]);
    K.somar(el.gl[3], el.gl[3], MOLA_DE_GIRO * el.k[3][3]);
  }
  K.fatorar();
  K.resolver(u.g);
  K.resolver(u.q);

  // ─── Reações e esforços: a força nas pontas de cada elemento, e dali a estática.
  const reacoes = new Map<number, ForcaGQ>();
  for (const no of vigasDoNo.keys()) if (apoiados.has(no)) reacoes.set(no, { g: 0, q: 0 });
  const saida: EsforcosDaViga[] = vigas.map(() => ({ mMaxKnM: 0, mMinKnM: 0, vMaxKn: 0, diagrama: [] }));
  for (const el of elementos) {
    const s = [1, el.sinal, 1, el.sinal];
    const ponta = (caso: 'g' | 'q') =>
      el.k.map((linha, a) => linha.reduce((t, kab, b) => t + (el.gl[b] >= 0 ? kab * s[b] * u[caso][el.gl[b]] : 0), 0) - el.f[caso][a]);
    const pg = ponta('g');
    const pq = ponta('q');
    for (const [a, no] of [[0, el.nos[0]], [2, el.nos[1]]] as const) {
      const r = reacoes.get(no);
      if (r) {
        r.g += pg[a];
        r.q += pq[a];
      }
    }
    const e = saida[el.viga];
    const anotar = (x: number, g: number, q: number) => {
      e.mMaxKnM = Math.max(e.mMaxKnM, g + q);
      e.mMinKnM = Math.min(e.mMinKnM, g + q);
      e.diagrama.push({ x: el.x0 + x, g, q });
    };
    e.vMaxKn = Math.max(e.vMaxKn, Math.abs(pg[0] + pq[0]), Math.abs(pg[2] + pq[2]));
    const cortante = { g: pg[0], q: pq[0] };
    const m = { g: -pg[1], q: -pq[1] };
    let x = 0;
    anotar(0, m.g, m.q);
    for (const p of [...el.cargas].sort((a, b) => a.x - b.x)) {
      const xp = Math.max(0, Math.min(el.l, p.x - el.x0));
      m.g += cortante.g * (xp - x);
      m.q += cortante.q * (xp - x);
      anotar(xp, m.g, m.q);
      cortante.g -= p.g;
      cortante.q -= p.q;
      x = xp;
    }
    anotar(el.l, pg[3], pq[3]);
  }
  return { reacoes, vigas: saida };
}
