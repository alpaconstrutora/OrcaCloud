/**
 * CORPO DA PAREDE — o que de fato existe em planta, recortado nas junções.
 *
 * ─── O PEDIDO (17/12/2026) ──────────────────────────────────────────────────
 *
 * *"Fisicamente uma parede termina na face externa na parede que se liga. Da
 * forma que está hoje todas as medidas das paredes ficam erradas."* O
 * quantitativo media cada parede pelo EIXO (`wallLength`), de ponta a ponta: o
 * ramo de um T contava meia espessura da hospedeira que não é dele (2,25 m² de
 * planta contados duas vezes na planta real de 06/12), e nenhuma face era a
 * face de verdade. Plano: `docs/planos/2026-12-17-paredes-bim-medidas-e-ligacao.md`.
 *
 * ─── A MESMA MITRA DO 3D, E NÃO UMA SEGUNDA ─────────────────────────────────
 *
 * `mitraDaPonta` (juncoes.ts) já recorta cada parede FACE A FACE — é o que o 3D
 * e a elevação desenham, provado sem sobreposição em `blueprintJuncoes.test.ts`.
 * Este módulo só transforma aquela mitra em POLÍGONO e em números. Uma segunda
 * régua para medir divergiria do desenho na primeira correção.
 *
 * ─── AS GRANDEZAS ───────────────────────────────────────────────────────────
 *
 * - `comprimentoMm` = área do corpo ÷ espessura: o comprimento que, vezes a
 *   espessura e a altura, dá o volume real. No canto em L de espessuras iguais
 *   é o próprio eixo (a mitra parte o quadrado do canto ao meio); no T é o eixo
 *   menos meia espessura da hospedeira; na ponta livre, o eixo.
 * - `faceEsquerdaMm`/`faceDireitaMm`: o comprimento de cada face, relativo ao
 *   sentido `a → b` (esquerda = `+rot90(a→b)`, a mesma convenção das camadas).
 * - `mioloMm2`: junção de 3+ pontas deixa um MIOLO que parede nenhuma cobre
 *   (`poligonoDaJuncao`). Ele é massa e entra no volume — dividido IGUALMENTE
 *   entre as paredes de maior espessura que chegam ao vértice (no "T de eixo
 *   partilhado", os dois trechos da hospedeira, que é por onde ela passa).
 *
 * É geometria DERIVADA: nada daqui vai para o payload canônico, e a fração de
 * milímetro é permitida (o invariante de mm inteiro é das coordenadas gravadas).
 *
 * ⚠️ Parede em ARCO e CORTINA de vidro ficam com a medida de antes (o retângulo
 * da corda): o corpo de arco não passa por `mitraDaPonta`. Declarado no plano.
 */
import type { Point } from './geom';
import { polygonArea } from './geom';
import { mitraDaPonta, poligonoDaJuncao, pontasNaJuncao } from './juncoes';
import type { BlueprintModel, ObjectId, Wall } from './model';
import { DEFAULT_TOLERANCE_MM } from './units';

export interface CorpoDaParede {
  wallId: ObjectId;
  /** Contorno em planta, anti-horário, já recortado pelas mitras das duas pontas. */
  poligono: Point[];
  areaPlantaMm2: number;
  /** `areaPlantaMm2 / thicknessMm`. */
  comprimentoMm: number;
  /** Face do lado `+rot90(a→b)`. */
  faceEsquerdaMm: number;
  /** Face do lado `−rot90(a→b)`. */
  faceDireitaMm: number;
  /** A parte dos miolos de junção de 3+ pontas que cabe a esta parede, em mm². */
  mioloMm2: number;
}

/** A parte de `wall` no miolo do vértice `p` (0 se não há miolo ou se ela não é das mais grossas ali). */
function parteDoMiolo(walls: Wall[], wall: Wall, p: Point): number {
  const anel = poligonoDaJuncao(walls, p);
  if (!anel) return 0;
  const pontas = pontasNaJuncao(walls, p);
  if (!pontas.length) return 0;
  const maior = Math.max(...pontas.map((x) => x.meiaMm));
  const donas = new Set(pontas.filter((x) => x.meiaMm === maior).map((x) => x.wallId));
  if (!donas.has(wall.id)) return 0;
  return Math.abs(polygonArea(anel)) / donas.size;
}

/**
 * O que `wall` cede nos CRUZAMENTOS em X — duas paredes que se atravessam no
 * meio do vão, sem nenhuma cortada ali (achado na planta real de 06/12/2026:
 * 0,04 m² contados nas duas a cada cruzamento de 200 × 200).
 *
 * A mitra só trata PONTAS; o pedaço comum de um X é o paralelogramo
 * `t1·t2/|sen θ|`. Fisicamente uma das duas é interrompida: a mais FINA cede o
 * pedaço inteiro; com espessuras iguais, cada uma cede metade.
 *
 * Ponta que morre DENTRO do corpo da outra (T, ou T que passou um pouco do
 * eixo) não é cruzamento — é a mitra que recua essa ponta até a face. Por isso
 * o ponto de cruzamento precisa estar longe das quatro pontas: mais que a
 * metade da espessura da outra (medida ao longo da parede) mais a tolerância.
 */
function cedidoNosCruzamentos(walls: Wall[], wall: Wall): number {
  // Devolve COMPRIMENTO (mm, ao longo de `wall`): a faixa `t_outra/|sen θ|` que as duas faces perdem.
  // Vezes a própria espessura dá o paralelogramo `t1·t2/|sen θ|`.
  const ax = wall.a.x, ay = wall.a.y;
  const ux = wall.b.x - ax, uy = wall.b.y - ay;
  const L1 = Math.hypot(ux, uy);
  if (L1 === 0) return 0;
  let cedido = 0;
  for (const o of walls) {
    if (o.id === wall.id) continue;
    const vx = o.b.x - o.a.x, vy = o.b.y - o.a.y;
    const L2 = Math.hypot(vx, vy);
    if (L2 === 0) continue;
    const den = ux * vy - uy * vx;
    const sen = Math.abs(den) / (L1 * L2);
    if (sen < 1e-6) continue; // paralelas não se cruzam
    const wx = o.a.x - ax, wy = o.a.y - ay;
    const s = (wx * vy - wy * vx) / den; // fração em `wall`
    const r = (wx * uy - wy * ux) / den; // fração em `o`
    const folgaEmMim = (o.thicknessMm / 2) / sen + DEFAULT_TOLERANCE_MM;
    const folgaNela = (wall.thicknessMm / 2) / sen + DEFAULT_TOLERANCE_MM;
    if (s * L1 <= folgaEmMim || (1 - s) * L1 <= folgaEmMim) continue;
    if (r * L2 <= folgaNela || (1 - r) * L2 <= folgaNela) continue;
    const faixa = o.thicknessMm / sen;
    if (Math.abs(wall.thicknessMm - o.thicknessMm) < 0.5) cedido += faixa / 2;
    else if (wall.thicknessMm < o.thicknessMm) cedido += faixa;
  }
  return cedido;
}

/**
 * O corpo de `wall` contra as vizinhas em `walls`.
 *
 * `walls` deve vir recortado ao MESMO pavimento (coordenada não carrega nível —
 * ver `pontasNaJuncao`); `corposDoNivel` já faz isso.
 */
export function corpoDaParede(walls: Wall[], wall: Wall): CorpoDaParede {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const L = Math.hypot(dx, dy);
  const t = wall.thicknessMm;
  const h = t / 2;
  const vazio: CorpoDaParede = { wallId: wall.id, poligono: [], areaPlantaMm2: 0, comprimentoMm: 0, faceEsquerdaMm: 0, faceDireitaMm: 0, mioloMm2: 0 };
  if (L === 0 || t <= 0) return vazio;

  const u = { x: dx / L, y: dy / L };
  const n = { x: -u.y, y: u.x };
  const em = (x: number, y: number): Point => ({ x: wall.a.x + u.x * x + n.x * y, y: wall.a.y + u.y * x + n.y * y });

  const semRecorte = !!wall.arco || !!wall.cortina;
  const mA = semRecorte ? { esquerdaMm: 0, direitaMm: 0 } : mitraDaPonta(walls, wall, 'a');
  const mB = semRecorte ? { esquerdaMm: 0, direitaMm: 0 } : mitraDaPonta(walls, wall, 'b');

  // Extensão de cada face ao longo do eixo, a partir de `a`. Face que a mitra
  // "virou do avesso" (parede curta presa entre duas grossas: os recuos somam
  // mais que o eixo) colapsa num ponto — a parede está inteira dentro das
  // vizinhas e não tem material próprio naquela face.
  const face = (ini: number, fim: number): [number, number] => (fim >= ini ? [ini, fim] : [(ini + fim) / 2, (ini + fim) / 2]);
  const [eIni, eFim] = face(-mA.esquerdaMm, L + mB.esquerdaMm);
  const [dIni, dFim] = face(-mA.direitaMm, L + mB.direitaMm);

  const poligono = [em(dIni, -h), em(dFim, -h), em(eFim, h), em(eIni, h)];
  // No cruzamento em X a parede interrompida perde a faixa da outra nas DUAS faces (o reboco não atravessa
  // a outra parede). O polígono continua o trapézio inteiro: é desenho; os números é que não contam o X duas vezes.
  const cortado = semRecorte ? 0 : cedidoNosCruzamentos(walls, wall);
  const faceEsquerdaMm = Math.max(0, eFim - eIni - cortado);
  const faceDireitaMm = Math.max(0, dFim - dIni - cortado);
  // Trapézio (as duas faces são paralelas): área exata sem depender da orientação do anel.
  const areaPlantaMm2 = ((faceEsquerdaMm + faceDireitaMm) / 2) * t;

  const mioloMm2 = semRecorte ? 0 : parteDoMiolo(walls, wall, wall.a) + parteDoMiolo(walls, wall, wall.b);

  return { wallId: wall.id, poligono, areaPlantaMm2, comprimentoMm: areaPlantaMm2 / t, faceEsquerdaMm, faceDireitaMm, mioloMm2 };
}

/** Os corpos de todas as paredes de um pavimento, por id. */
export function corposDoNivel(model: BlueprintModel, levelId: ObjectId): Map<ObjectId, CorpoDaParede> {
  const doNivel = model.walls.filter((w) => w.levelId === levelId);
  return new Map(doNivel.map((w) => [w.id, corpoDaParede(doNivel, w)]));
}

/**
 * Comprimento da reta no MEIO da camada `indice`, recortada pela mitra.
 *
 * As camadas vão da face ESQUERDA para a DIREITA (convenção de `Wall.camadas`).
 * Como as duas faces são retas paralelas e a mitra é reta, o comprimento varia
 * linearmente pela espessura — a mesma interpolação do 3D (`geometriaDaParede`).
 * Sem camadas (ou índice fora), devolve a média das faces.
 */
export function faceDaCamadaMm(corpo: CorpoDaParede, wall: Wall, indice: number): number {
  const camadas = wall.camadas ?? [];
  const t = wall.thicknessMm;
  if (!camadas.length || indice < 0 || indice >= camadas.length || t <= 0) {
    return (corpo.faceEsquerdaMm + corpo.faceDireitaMm) / 2;
  }
  let s = camadas[indice].espessuraMm / 2;
  for (let j = 0; j < indice; j++) s += camadas[j].espessuraMm;
  // Fração a partir da face direita (1 = na esquerda).
  const f = (t - s) / t;
  return corpo.faceDireitaMm + (corpo.faceEsquerdaMm - corpo.faceDireitaMm) * f;
}
