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
import { pointInPolygon, polygonArea } from './geom';
import { mitraDaPonta, poligonoDaJuncao, pontasNaJuncao } from './juncoes';
import type { BlueprintModel, ObjectId, OrigemDoLado, Wall } from './model';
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


/** Um trecho de linha em planta. */
export interface TrechoDeContorno {
  a: Point;
  b: Point;
}

/**
 * O CONTORNO UNIDO das paredes de um pavimento (17/12/2026, Tarefa 4 do plano
 * `2026-12-17-paredes-bim-medidas-e-ligacao.md`) — o que se desenha como parede: os corpos (`corpoDaParede`) e os
 * miolos das junções de 3+ pontas (`poligonoDaJuncao`), sem as linhas de dentro. O ramo de um T termina na face da
 * hospedeira, o canto não tem a linha da mitra, o cruzamento em X vira uma cruz.
 *
 * A regra é a da união, pedaço a pedaço: cada aresta é cortada onde encontra as dos outros polígonos, e um pedaço
 * é contorno quando de UM lado dele há parede e do outro não. Uma regra só para T, L, X, miolo e junção desalinhada
 * — tirar apenas as arestas repetidas não bastaria: no T a ponta do ramo cobre só um pedaço da face da hospedeira,
 * e no X os corpos se sobrepõem. Pedaço sobre aresta de outro polígono (as duas faces coincidem) sai uma vez só.
 */
export function silhuetaDasParedes(model: BlueprintModel, levelId: ObjectId): TrechoDeContorno[] {
  return silhuetaDosPoligonos(pecasDasParedes(model.walls.filter((w) => w.levelId === levelId)).map((p) => p.poligono));
}

/** Um polígono de corpo em planta e o eixo da peça dona dele (`null` no miolo de junção, que não tem eixo). */
export interface PecaDeCorpo {
  poligono: Point[];
  eixo: { a: Point; b: Point } | null;
  /** De quem é o material — o que um lado do vazio encostado nele tem atrás de si. */
  dono: OrigemDoLado;
}

/** O que é parede num pavimento (`doNivel` já recortado a ele): o corpo de cada uma e o miolo de cada junção de 3+ pontas. */
export function pecasDasParedes(doNivel: Wall[]): PecaDeCorpo[] {
  // DESEMPENHO (17/12/2026, kernel 0.131.0: roda a cada comando, no arranjo dos vazios). A junção num ponto só
  // enxerga parede com PONTA a até a tolerância dele ou que PASSA a até meia espessura dela (`pontasNaJuncao`,
  // `encostoEm`); cruzar cada ponta com o pavimento inteiro custava 400 ms numa planta de 792 paredes. Cada ponto
  // recebe só as paredes cuja caixa, alargada por esse alcance, o contém — na ordem original, então o polígono é o
  // mesmo de antes.
  const CELULA = 2000;
  const grade = new Map<string, number[]>();
  doNivel.forEach((w, i) => {
    const r = Math.max(w.thicknessMm / 2, DEFAULT_TOLERANCE_MM) + 1;
    for (let cx = Math.floor((Math.min(w.a.x, w.b.x) - r) / CELULA); cx <= Math.floor((Math.max(w.a.x, w.b.x) + r) / CELULA); cx++) {
      for (let cy = Math.floor((Math.min(w.a.y, w.b.y) - r) / CELULA); cy <= Math.floor((Math.max(w.a.y, w.b.y) + r) / CELULA); cy++) {
        const k = `${cx},${cy}`;
        const lista = grade.get(k);
        if (lista) lista.push(i);
        else grade.set(k, [i]);
      }
    }
  });
  const perto = (p: Point): number[] => grade.get(`${Math.floor(p.x / CELULA)},${Math.floor(p.y / CELULA)}`) ?? [];
  const vizinhas = (...pontos: Point[]): Wall[] => [...new Set(pontos.flatMap(perto))].sort((x, y) => x - y).map((i) => doNivel[i]);

  const polis: PecaDeCorpo[] = [];
  for (const w of doNivel) {
    const c = corpoDaParede(vizinhas(w.a, w.b), w);
    if (c.poligono.length >= 3 && Math.abs(polygonArea(c.poligono)) > 1) polis.push({ poligono: c.poligono, eixo: { a: w.a, b: w.b }, dono: { tipo: 'PAREDE', id: w.id } });
  }
  const vistos = new Set<string>();
  for (const w of doNivel) {
    for (const p of [w.a, w.b]) {
      const chave = `${Math.round(p.x)}|${Math.round(p.y)}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const anel = poligonoDaJuncao(vizinhas(p), p);
      if (anel && anel.length >= 3 && Math.abs(polygonArea(anel)) > 1) polis.push({ poligono: anel, eixo: null, dono: { tipo: 'PAREDE', id: null } });
    }
  }
  return polis;
}

/** O contorno da UNIÃO de polígonos quaisquer, pela regra de `silhuetaDasParedes`. */
export function silhuetaDosPoligonos(polis: readonly Point[][]): TrechoDeContorno[] {
  const TOL = 0.5; // mm: abaixo disto, dois pontos são o mesmo e uma linha está sobre a outra
  const LADO = 1; // mm: distância do ponto de prova de cada lado do pedaço (> TOL)
  const caixas = polis.map((pl) => ({
    x0: Math.min(...pl.map((p) => p.x)) - LADO, x1: Math.max(...pl.map((p) => p.x)) + LADO,
    y0: Math.min(...pl.map((p) => p.y)) - LADO, y1: Math.max(...pl.map((p) => p.y)) + LADO,
  }));
  // Grade sobre as caixas (17/12/2026): a união roda a cada comando no arranjo dos vazios, e cruzar cada aresta com
  // todos os polígonos era O(P²). Candidatos em ordem crescente de índice — o resultado é o mesmo da varredura.
  const CELULA = 2000;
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
  const candidatos = (x0: number, y0: number, x1: number, y1: number): number[] => {
    const achados = new Set<number>();
    for (let cx = Math.floor(x0 / CELULA); cx <= Math.floor(x1 / CELULA); cx++) {
      for (let cy = Math.floor(y0 / CELULA); cy <= Math.floor(y1 / CELULA); cy++) {
        for (const k of grade.get(`${cx},${cy}`) ?? []) achados.add(k);
      }
    }
    return [...achados].sort((x, y) => x - y);
  };
  const dentroDeAlguma = (p: Point) =>
    candidatos(p.x, p.y, p.x, p.y).some((k) => p.x >= caixas[k].x0 && p.x <= caixas[k].x1 && p.y >= caixas[k].y0 && p.y <= caixas[k].y1 && pointInPolygon(polis[k], p));

  const saida: TrechoDeContorno[] = [];
  polis.forEach((pl, i) => {
    for (let e = 0; e < pl.length; e++) {
      const p = pl[e];
      const q = pl[(e + 1) % pl.length];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < TOL) continue;
      const ux = (q.x - p.x) / L;
      const uy = (q.y - p.y) / L;
      const lateral = (r: Point) => (r.x - p.x) * uy - (r.y - p.y) * ux; // distância com sinal à reta da aresta
      const aoLongo = (r: Point) => (r.x - p.x) * ux + (r.y - p.y) * uy;
      const cortes = [0, L];
      /** Polígonos ANTERIORES com aresta sobre esta, por intervalo — o pedaço já saiu por eles. */
      const jaDesenhado: [number, number][] = [];
      for (const j of candidatos(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y))) {
        const outro = polis[j];
        if (j === i) continue;
        const c = caixas[j];
        if (Math.max(p.x, q.x) < c.x0 || Math.min(p.x, q.x) > c.x1 || Math.max(p.y, q.y) < c.y0 || Math.min(p.y, q.y) > c.y1) continue;
        for (let f = 0; f < outro.length; f++) {
          const r = outro[f];
          const s2 = outro[(f + 1) % outro.length];
          const d1 = lateral(r);
          const d2 = lateral(s2);
          if (Math.abs(d1) < TOL && Math.abs(d2) < TOL) {
            const t1 = aoLongo(r);
            const t2 = aoLongo(s2);
            cortes.push(t1, t2);
            if (j < i) jaDesenhado.push([Math.min(t1, t2), Math.max(t1, t2)]);
          } else if (d1 * d2 <= 0) {
            const k = d1 / (d1 - d2);
            const x = { x: r.x + (s2.x - r.x) * k, y: r.y + (s2.y - r.y) * k };
            cortes.push(aoLongo(x));
          }
        }
      }
      const ts = cortes.filter((t) => t >= 0 && t <= L).sort((x, y) => x - y);
      let aberto: number | null = null;
      let fim = 0;
      const fechar = () => {
        if (aberto !== null && fim - aberto > TOL) {
          saida.push({ a: { x: p.x + ux * aberto, y: p.y + uy * aberto }, b: { x: p.x + ux * fim, y: p.y + uy * fim } });
        }
        aberto = null;
      };
      for (let k = 1; k < ts.length; k++) {
        const t0 = ts[k - 1];
        const t1 = ts[k];
        if (t1 - t0 <= TOL / 10) continue;
        const tm = (t0 + t1) / 2;
        const m = { x: p.x + ux * tm, y: p.y + uy * tm };
        const esquerda = dentroDeAlguma({ x: m.x - uy * LADO, y: m.y + ux * LADO });
        const direita = dentroDeAlguma({ x: m.x + uy * LADO, y: m.y - ux * LADO });
        const contorno = esquerda !== direita && !jaDesenhado.some(([x0, x1]) => tm > x0 && tm < x1);
        if (contorno) {
          if (aberto === null) aberto = t0;
          fim = t1;
        } else fechar();
      }
      fechar();
    }
  });
  return saida;
}
