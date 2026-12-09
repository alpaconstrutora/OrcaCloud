/**
 * ESQUADREJAR AS PAREDES IMPORTADAS (09/12/2026).
 *
 * A importação copia o ângulo do arquivo: nada no caminho (DXF/DWG, PDF, SketchUp) põe parede no esquadro, e o
 * pareamento de faces aceita até 2° entre as faces. Medido no ALLAN.pdf: 71 de 133 faces fora do esquadro, 11 delas
 * por mais de 3°. Pergunta do usuário: "o app importa as linhas exatamente como está no arquivo … algumas delas não
 * estar totalmente em 90 graus?" — e a decisão dele: a tela de importação PERGUNTA, e quem decide é a pessoa.
 *
 * Como corrige:
 *   1. A DIREÇÃO DA PLANTA é a que mais comprimento de parede segue (módulo 90°). É a moda, não a média: numa sala com
 *      três paredes certas e uma torta, a média puxaria as três certas para fora. Planta toda girada (17°) continua
 *      girada — o esquadro é o dela, não o da tela.
 *   2. Os pedaços NA MESMA LINHA (a parede interrompida pelo vão da porta) giram JUNTOS, projetados na mesma reta: se
 *      cada pedaço girasse sobre o próprio meio, ficariam paralelos e desalinhados.
 *   3. Cada pedaço mantém o comprimento e o lugar ao longo da linha (as aberturas medem da ponta `a`).
 *   4. As pontas que se TOCAVAM (canto em L, T no meio da outra) são religadas no novo cruzamento dos eixos.
 *   5. Fora do limite (ala a 45°, parede de propósito inclinada) não é erro de desenho: fica como no arquivo e é contada.
 */

type Ponto = { x: number; y: number };
type ParedeComPontas = { a: Ponto; b: Ponto; comprimentoMm?: number };

export const LIMITE_DO_ESQUADRO_GRAUS = 3;

export interface ResultadoDoEsquadro<T> {
  paredes: T[];
  /** Paredes postas no esquadro. */
  esquadrejadas: number;
  /** Paredes que ficaram como no arquivo por estarem mais tortas que o limite. */
  foraDoLimite: number;
  /** Quanto a ponta `a` andou AO LONGO do eixo (mm, + = no sentido de `b`): as aberturas medem dela. */
  deslocamentoDeA: number[];
}

/** Pedaços com direção a até isto são candidatos à mesma linha. */
const MESMA_LINHA_RAD = (0.5 * Math.PI) / 180;
/**
 * …e com o meio a até isto da reta do outro. Os pedaços de uma mesma parede (o vão da porta no meio) ficam a 1–2 mm
 * da mesma reta. Mais folga que isto junta paredes vizinhas diferentes: medido na prancha da prefeitura, com 20 mm
 * uma parede certa foi puxada 9 mm para a linha de outras tortas e o vão livre de 75 cm ao lado dela sumiu.
 */
const MESMA_LINHA_MM = 5;
/** Direção da planta a até isto de 0°/90° É 0°/90° (o resto é arredondamento do desenho ao milímetro). */
const PRUMO_RAD = (0.01 * Math.PI) / 180;
/** Paredes a até isto da direção de referência contam para a moda. */
const MODA_RAD = (0.1 * Math.PI) / 180;
/** Ponta a até isto do eixo de outra parede é uma junção. */
const TOQUE_MM = 2;
/** Religar uma ponta nunca a leva mais longe que isto (o teto da mitragem). */
const RELIGAR_MAX_MM = 300;

/** Ângulo reduzido a (−π/4, π/4]: a distância ao múltiplo de 90° mais perto. */
function resto90(t: number): number {
  const q = Math.PI / 2;
  let d = t - Math.round(t / q) * q;
  if (d <= -q / 2) d += q;
  return d;
}
/** Ângulo reduzido a (−π/2, π/2]: direção sem sentido. */
function resto180(t: number): number {
  let d = t - Math.round(t / Math.PI) * Math.PI;
  if (d <= -Math.PI / 2) d += Math.PI;
  return d;
}

const anguloDe = (p: ParedeComPontas) => Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x);
const comprimentoDe = (p: ParedeComPontas) => Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y);

function distanciaAoSegmento(q: Ponto, p: ParedeComPontas): number {
  const vx = p.b.x - p.a.x;
  const vy = p.b.y - p.a.y;
  const l2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((q.x - p.a.x) * vx + (q.y - p.a.y) * vy) / l2));
  return Math.hypot(q.x - (p.a.x + vx * t), q.y - (p.a.y + vy * t));
}

/** Cruzamento das RETAS das duas paredes; null se quase paralelas. */
function cruzamento(p: ParedeComPontas, q: ParedeComPontas): Ponto | null {
  const r = { x: p.b.x - p.a.x, y: p.b.y - p.a.y };
  const s = { x: q.b.x - q.a.x, y: q.b.y - q.a.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9 * Math.hypot(r.x, r.y) * Math.hypot(s.x, s.y) + 1e-12) return null;
  // Abaixo de ~5° entre as duas, o cruzamento vai para longe: não é canto.
  if (Math.abs(den) / (Math.hypot(r.x, r.y) * Math.hypot(s.x, s.y)) < Math.sin((5 * Math.PI) / 180)) return null;
  const t = ((q.a.x - p.a.x) * s.y - (q.a.y - p.a.y) * s.x) / den;
  return { x: p.a.x + r.x * t, y: p.a.y + r.y * t };
}

/** A direção (módulo 90°) que mais comprimento de parede segue. */
function direcaoDaPlanta(paredes: readonly ParedeComPontas[]): number {
  const angs = paredes.map(anguloDe);
  const lens = paredes.map(comprimentoDe);
  let melhor = 0;
  let melhorPeso = -1;
  for (let i = 0; i < angs.length; i++) {
    let peso = 0;
    for (let j = 0; j < angs.length; j++) if (Math.abs(resto90(angs[j] - angs[i])) <= MODA_RAD) peso += lens[j];
    if (peso > melhorPeso) {
      melhorPeso = peso;
      melhor = i;
    }
  }
  // Refina pela média ponderada de quem está na moda (o arredondamento a mm espalha um pouco).
  let soma = 0;
  let pesos = 0;
  for (let j = 0; j < angs.length; j++) {
    const d = resto90(angs[j] - angs[melhor]);
    if (Math.abs(d) <= MODA_RAD) {
      soma += d * lens[j];
      pesos += lens[j];
    }
  }
  return angs[melhor] + (pesos > 0 ? soma / pesos : 0);
}

export function esquadrejarParedes<T extends ParedeComPontas>(paredes: readonly T[], limiteGraus = LIMITE_DO_ESQUADRO_GRAUS): ResultadoDoEsquadro<T> {
  const n = paredes.length;
  const semMudanca = (): ResultadoDoEsquadro<T> => ({ paredes: paredes.slice(), esquadrejadas: 0, foraDoLimite: 0, deslocamentoDeA: paredes.map(() => 0) });
  if (n === 0 || !(limiteGraus > 0)) return semMudanca();
  const limite = (limiteGraus * Math.PI) / 180;
  const bruta = direcaoDaPlanta(paredes);
  const base = Math.abs(resto90(bruta)) < PRUMO_RAD ? bruta - resto90(bruta) : bruta;
  const angs = paredes.map(anguloDe);
  const lens = paredes.map(comprimentoDe);
  const meios = paredes.map((p) => ({ x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 }));

  // ── Pedaços na mesma linha: um grupo só (união-busca) ──
  const pai = paredes.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  const distARetaDe = (q: Ponto, i: number) => {
    const ux = Math.cos(angs[i]);
    const uy = Math.sin(angs[i]);
    return Math.abs((q.x - paredes[i].a.x) * uy - (q.y - paredes[i].a.y) * ux);
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(resto180(angs[i] - angs[j])) > MESMA_LINHA_RAD) continue;
      if (distARetaDe(meios[j], i) > MESMA_LINHA_MM || distARetaDe(meios[i], j) > MESMA_LINHA_MM) continue;
      pai[raiz(i)] = raiz(j);
    }
  }
  const grupos = new Map<number, number[]>();
  for (let i = 0; i < n; i++) grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i]);

  // ── As junções de antes (para religar depois) ──
  const toques: { i: number; ponta: 'a' | 'b'; j: number }[] = [];
  for (let i = 0; i < n; i++) {
    for (const ponta of ['a', 'b'] as const) {
      let melhor = -1;
      let melhorD = TOQUE_MM;
      for (let j = 0; j < n; j++) {
        if (j === i || raiz(j) === raiz(i)) continue;
        const d = distanciaAoSegmento(paredes[i][ponta], paredes[j]);
        if (d <= melhorD) {
          melhorD = d;
          melhor = j;
        }
      }
      if (melhor >= 0) toques.push({ i, ponta, j: melhor });
    }
  }

  // ── Girar cada grupo para a direção da planta ──
  const novas: T[] = paredes.slice();
  const girou = new Array<boolean>(n).fill(false);
  let esquadrejadas = 0;
  let foraDoLimite = 0;
  // Já no esquadro na precisão do milímetro: a parede é a referência, nunca se move.
  const jaNoEsquadro = (k: number) => Math.abs(resto90(angs[k] - base)) * (lens[k] / 2) < 0.5;
  for (const membros of grupos.values()) {
    const ref = angs[membros[0]];
    let somaL = 0;
    let somaD = 0;
    let cx = 0;
    let cy = 0;
    for (const k of membros) {
      somaL += lens[k];
      somaD += resto180(angs[k] - ref) * lens[k];
      cx += meios[k].x * lens[k];
      cy += meios[k].y * lens[k];
    }
    if (somaL <= 0) continue;
    const angGrupo = ref + somaD / somaL;
    const delta = resto90(angGrupo - base);
    if (Math.abs(delta) > limite) {
      foraDoLimite += membros.length;
      continue;
    }
    const alvo = angGrupo - delta;
    const ux = Math.cos(alvo);
    const uy = Math.sin(alvo);
    cx /= somaL;
    cy /= somaL;
    // Com um pedaço já certo na linha, a linha é a dele (a mais longa delas): o desenho já disse onde ela passa.
    const certos = membros.filter(jaNoEsquadro).sort((x, y) => lens[y] - lens[x]);
    if (certos.length > 0) {
      cx = meios[certos[0]].x;
      cy = meios[certos[0]].y;
    }
    for (const k of membros) {
      const p = paredes[k];
      if (jaNoEsquadro(k)) continue;
      const t = (meios[k].x - cx) * ux + (meios[k].y - cy) * uy;
      const mx = cx + ux * t;
      const my = cy + uy * t;
      const sentido = (p.b.x - p.a.x) * ux + (p.b.y - p.a.y) * uy >= 0 ? 1 : -1;
      const meia = lens[k] / 2;
      novas[k] = {
        ...p,
        a: { x: Math.round(mx - sentido * ux * meia), y: Math.round(my - sentido * uy * meia) },
        b: { x: Math.round(mx + sentido * ux * meia), y: Math.round(my + sentido * uy * meia) },
      };
      girou[k] = true;
      esquadrejadas++;
    }
  }
  if (esquadrejadas === 0) return { ...semMudanca(), foraDoLimite };

  // ── Religar as pontas que se tocavam ──
  const aGirada = novas.map((p) => ({ ...p.a }));
  for (const { i, ponta, j } of toques) {
    if (!girou[i] && !girou[j]) continue;
    const x = cruzamento(novas[i], novas[j]);
    if (!x) continue;
    const atual = novas[i][ponta];
    if (Math.hypot(x.x - atual.x, x.y - atual.y) > RELIGAR_MAX_MM) continue;
    novas[i] = { ...novas[i], [ponta]: { x: Math.round(x.x), y: Math.round(x.y) } };
  }

  const deslocamentoDeA = novas.map((p, k) => {
    const L = comprimentoDe(p) || 1;
    const d = ((p.a.x - aGirada[k].x) * (p.b.x - p.a.x) + (p.a.y - aGirada[k].y) * (p.b.y - p.a.y)) / L;
    return Math.round(d) + 0;
  });
  const finais = novas.map((p, k) => (p === paredes[k] || !('comprimentoMm' in p) ? p : { ...p, comprimentoMm: Math.round(comprimentoDe(p)) }));
  return { paredes: finais, esquadrejadas, foraDoLimite, deslocamentoDeA };
}
