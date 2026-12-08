/**
 * O SEPARADOR QUE ENCOSTA NA PAREDE PELA FACE (08/12/2026, "Dividir ambiente" que não dividia).
 *
 * O ímã prende o traço na FACE da parede — é a linha que se vê. Mas o arranjo, que monta os ambientes, enxerga a
 * parede pelo EIXO: o separador de face a face fica meia espessura antes dele, solto no ar, e o cômodo segue inteiro.
 * O usuário via a linha tracejada no meio da Circulação e "não sei o que a ferramenta dividir fez".
 *
 * Aqui cada ponta que cai no corpo de uma parede vai até o eixo dela, com a MESMA regra que o arranjo já aplica ao
 * guarda-corpo (`trechosDoGuardaCorpo` em `blueprintKernel/arrangement.ts`):
 * - traço TRANSVERSAL à parede: a ponta é o pé no eixo — prolonga RETO, um trecho só;
 * - traço PARALELO à parede (correndo rente à face dela): só liga numa PONTA da parede, o canto, nunca de lado —
 *   puxar ao eixo fecharia uma faixa entre o traço e a parede;
 * - pé fora da reta do traço (a ponta num CANTO, no encontro de duas paredes): uma LIGAÇÃO por dentro da parede até o
 *   eixo, e o traço visível fica onde o usuário o pôs.
 *
 * Por que aqui e não no arranjo: no arranjo valeria para todo separador já desenhado, e os de propósito pela face
 * (a escada do usuário, 08/12/2026: "se foi criado manualmente o usuário se sobrepõe") ganhariam faixas novas.
 */
import type { Point } from './blueprintKernel';

/** O que basta de uma parede (ou guarda-corpo, que conta como parede): o eixo e a espessura. */
export interface ParedeDoSeparador {
  a: Point;
  b: Point;
  thicknessMm: number;
}

/** Folga além da face com que a ponta ainda "encosta" na parede — a mesma do guarda-corpo no arranjo. */
const FOLGA_NA_PAREDE_MM = 50;
/** Abaixo disto o traço é paralelo à parede — os mesmos 15° do guarda-corpo. */
const SENO_PARALELO = Math.sin((15 * Math.PI) / 180);
/** Até aqui a ponta já está no eixo (ou num separador): nada a ligar. */
const JA_ENCOSTA_MM = 1;

const dist = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);

function distAoSegmento(p: Point, a: Point, b: Point): number {
  const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2));
  return dist(p, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
}

/** Onde a ponta `p` (do traço que vem de `de`) encosta no eixo de uma parede, ou nada. */
function noEixo(p: Point, de: Point, paredes: readonly ParedeDoSeparador[]): Point | null {
  const Lg = dist(p, de) || 1;
  let melhor: { q: Point; d: number } | null = null;
  for (const w of paredes) {
    const L = dist(w.a, w.b);
    if (L === 0) continue;
    const ux = (w.b.x - w.a.x) / L;
    const uy = (w.b.y - w.a.y) / L;
    const alcance = w.thicknessMm / 2 + FOLGA_NA_PAREDE_MM;
    const t = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy;
    const paralelo = Math.abs(((p.x - de.x) * -uy + (p.y - de.y) * ux) / Lg) < SENO_PARALELO;
    let q: Point;
    if (paralelo) {
      q = t <= L / 2 ? w.a : w.b;
    } else {
      if (t < -alcance || t > L + alcance) continue;
      const tc = Math.max(0, Math.min(L, t));
      q = { x: Math.round(w.a.x + ux * tc), y: Math.round(w.a.y + uy * tc) };
    }
    const d = dist(p, q);
    if (d > (paralelo ? alcance : Math.hypot(alcance, Math.max(0, -t, t - L)))) continue;
    if (!melhor || d < melhor.d) melhor = { q, d };
  }
  return melhor?.q ?? null;
}

/**
 * Os trechos a gravar para o separador traçado de `a` a `b`: o traço (com as pontas prolongadas até o eixo quando o
 * pé está na reta dele) e, para a ponta num canto, a ligação até o eixo. Pontas já no eixo ou longe de qualquer
 * parede (num separador no meio do cômodo, por exemplo) ficam como estão.
 *
 * @param paredes as do pavimento — paredes e guarda-corpos (`paredesDaArea`)
 */
export function trechosDoSeparador(
  paredes: readonly ParedeDoSeparador[],
  a: Point,
  b: Point,
): { a: Point; b: Point }[] {
  const noEixoJa = (p: Point) => paredes.some((w) => distAoSegmento(p, w.a, w.b) <= JA_ENCOSTA_MM);
  const L = dist(a, b);
  const ligacoes: { a: Point; b: Point }[] = [];
  const ponta = (p: Point, de: Point): Point => {
    if (L === 0 || noEixoJa(p)) return p;
    // ⚠️ A PAREDE ANTES do separador existente (print de 08/12/2026, depois do #994): o separador de face a face da
    // tentativa anterior ficou no mesmo lugar, solto. Contar a ponta em cima dele como "presa" deixava o traço novo
    // tão solto quanto o velho, e a tela recusava. Separador só segura a ponta quando não há parede ao alcance.
    const q = noEixo(p, de, paredes);
    if (!q) return p;
    // O pé está NA RETA do traço: a ponta vai até ele (prolonga, ou apara o que passou do eixo).
    const desvio = Math.abs((q.x - p.x) * (p.y - de.y) - (q.y - p.y) * (p.x - de.x)) / L;
    if (desvio <= JA_ENCOSTA_MM) return q;
    ligacoes.push({ a: p, b: q });
    return p;
  };
  const novaA = ponta(a, b);
  const novaB = ponta(b, a);
  return [{ a: novaA, b: novaB }, ...ligacoes];
}
