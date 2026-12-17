/**
 * O SEPARADOR QUE ENCOSTA NA PAREDE PELA FACE (08/12/2026, "Dividir ambiente" que não dividia; F2-4, 17/12/2026).
 *
 * Desde o kernel 0.131.0 o ambiente é o VAZIO entre os corpos das paredes, e o separador cuja ponta encosta na FACE
 * já divide o cômodo — não precisa mais ir até o eixo (até a F2-4 a ponta era levada ao eixo, com uma ligação por
 * dentro da parede no canto). Aqui só se acerta a ponta com a face, sem trecho dentro da parede:
 * - ponta que já encosta no corpo de uma parede (na face, ±1 mm): fica onde o ímã a pôs;
 * - ponta que entrou no corpo: volta, pela reta do traço, até a face por onde entrou;
 * - ponta que parou até 50 mm antes da face, com o traço indo de encontro à parede: prolonga reto até a face;
 * - traço paralelo à parede, ou ponta longe de qualquer parede (num separador no meio do cômodo): fica como está.
 *
 * O corpo é o retângulo do eixo ± meia espessura, esticado meia espessura além de cada ponta — cobre o canto de uma
 * junção em L, onde o vazio do cômodo faz a quina.
 */
import type { Point } from './blueprintKernel';

/** O que basta de uma parede (ou guarda-corpo, que conta como parede): o eixo e a espessura. */
export interface ParedeDoSeparador {
  a: Point;
  b: Point;
  thicknessMm: number;
}

/** Até onde, antes da face, a ponta ainda "encosta" na parede — a mesma folga do guarda-corpo no arranjo. */
const FOLGA_NA_PAREDE_MM = 50;
/** Abaixo disto o traço é paralelo à parede — os mesmos 15° do guarda-corpo. */
const SENO_PARALELO = Math.sin((15 * Math.PI) / 180);
/** Até aqui a ponta já está na face. */
const JA_ENCOSTA_MM = 1;

/** O corpo da parede no referencial dela: `t` ao longo do eixo (de `a`), `n` de lado; esticado meia espessura. */
interface Corpo {
  a: Point;
  ux: number;
  uy: number;
  t0: number;
  t1: number;
  meia: number;
}
function corpoDe(w: ParedeDoSeparador): Corpo | null {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  if (L === 0) return null;
  const meia = w.thicknessMm / 2;
  return { a: w.a, ux: (w.b.x - w.a.x) / L, uy: (w.b.y - w.a.y) / L, t0: -meia, t1: L + meia, meia };
}
const local = (c: Corpo, p: Point) => ({
  t: (p.x - c.a.x) * c.ux + (p.y - c.a.y) * c.uy,
  n: -(p.x - c.a.x) * c.uy + (p.y - c.a.y) * c.ux,
});
/** Distância de `p` ao corpo (0 dentro). */
function distAoCorpo(c: Corpo, p: Point): number {
  const { t, n } = local(c, p);
  const dt = Math.max(c.t0 - t, 0, t - c.t1);
  const dn = Math.max(Math.abs(n) - c.meia, 0);
  return Math.hypot(dt, dn);
}
/** Onde a reta que sai de `de` passando por `p` ENTRA no corpo (distância a partir de `de`), ou nada. */
function entrada(c: Corpo, de: Point, p: Point): number | null {
  const L = Math.hypot(p.x - de.x, p.y - de.y);
  if (L === 0) return null;
  const o = local(c, de);
  const d = { t: ((p.x - de.x) * c.ux + (p.y - de.y) * c.uy) / L, n: (-(p.x - de.x) * c.uy + (p.y - de.y) * c.ux) / L };
  let s0 = -Infinity;
  let s1 = Infinity;
  for (const [o0, d0, lo, hi] of [[o.t, d.t, c.t0, c.t1], [o.n, d.n, -c.meia, c.meia]] as const) {
    if (Math.abs(d0) < 1e-12) {
      if (o0 < lo || o0 > hi) return null;
      continue;
    }
    const a = (lo - o0) / d0;
    const b = (hi - o0) / d0;
    s0 = Math.max(s0, Math.min(a, b));
    s1 = Math.min(s1, Math.max(a, b));
  }
  return s0 <= s1 && s0 > 0 ? s0 : null;
}

/**
 * Os trechos a gravar para o separador traçado de `a` a `b`: hoje sempre UM, com as pontas acertadas na face (ver o
 * cabeçalho). Devolve lista porque a chamada já grava lote.
 *
 * @param paredes as do pavimento — paredes e guarda-corpos (`paredesDaArea`)
 */
export function trechosDoSeparador(
  paredes: readonly ParedeDoSeparador[],
  a: Point,
  b: Point,
): { a: Point; b: Point }[] {
  const corpos = paredes.map(corpoDe).filter((c): c is Corpo => !!c);
  const ponta = (p: Point, de: Point): Point => {
    const L = Math.hypot(p.x - de.x, p.y - de.y);
    if (L === 0) return p;
    const ux = (p.x - de.x) / L;
    const uy = (p.y - de.y) / L;
    let melhor: number | null = null;
    for (const c of corpos) {
      const d = distAoCorpo(c, p);
      if (d > FOLGA_NA_PAREDE_MM) continue;
      // Paralelo à parede: o traço corre rente à face — nada a acertar com ela.
      if (Math.abs(ux * c.uy - uy * c.ux) < SENO_PARALELO) continue;
      // Já na face (por fora, até 1 mm): fica.
      if (d > 0 && d <= JA_ENCOSTA_MM) return p;
      const s = entrada(c, de, p);
      if (s === null || s < L - FOLGA_NA_PAREDE_MM - 2 * c.meia - JA_ENCOSTA_MM || s > L + FOLGA_NA_PAREDE_MM) continue;
      if (melhor === null || s < melhor) melhor = s;
    }
    if (melhor === null || Math.abs(melhor - L) <= JA_ENCOSTA_MM) return p;
    return { x: Math.round(de.x + ux * melhor), y: Math.round(de.y + uy * melhor) };
  };
  return [{ a: ponta(a, b), b: ponta(b, a) }];
}
