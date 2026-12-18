import { point, pointInPolygon, polygonArea, type Point } from './geom';
import { roundToMm } from './units';
import { acabamentosDoAmbiente, contornoEmPlanta, type BlueprintModel, type Escada, type Level, type ObjectId } from './model';
import { recorteComum } from './sobreposicao';

/**
 * ESCADA E RAMPA — a geometria derivada do percurso e do desnível.
 *
 * ─── O QUE ESTE ARQUIVO EXISTE PARA IMPEDIR ─────────────────────────────────
 *
 * Uma escada que não chega ao piso de cima. É o erro clássico do desenho
 * paramétrico de escada, e ele não se denuncia: os degraus aparecem todos, a
 * planta fica bonita, e o último espelho tem 210 mm porque alguém digitou "20
 * degraus" numa altura que pedia 22. No corte a escada encosta na laje por um
 * canto e ninguém repara.
 *
 * A cura é não deixar o número ser digitado. O modelo guarda o ALVO de espelho;
 * a contagem e o espelho REAL saem daqui, e `espelho × n = desnível` fecha por
 * construção — não por conferência.
 *
 * ─── FONTE ÚNICA DOS DEGRAUS ────────────────────────────────────────────────
 *
 * `degrausDaEscada` serve a planta, a elevação, o corte, o 3D e o IFC. As cinco
 * reimplementariam a mesma distribuição ao longo de uma polilinha, cada uma com
 * o seu jeito de errar o último degrau — e o desenho passaria a discordar de si
 * mesmo entre duas vistas da mesma escada.
 */

// ⚠️ A escada NÃO se julga aqui (16/12/2026, F0 do gerador de escadas): Blondel, faixa de espelho e piso, largura,
// lance e inclinação da rampa são regras do escopo ESCADA no motor de Legislação (`utils/blueprintRegras.ts` — IT 08
// do CBMMG e NBR 9050 na semente; município e organização em `blueprint_rule_sets`). O kernel só MEDE.

/** Um espelho do lance, já posicionado no percurso. */
export interface DegrauDaEscada {
  /** 0-based. O espelho `i` sobe de `i × espelho` até `(i+1) × espelho`. */
  indice: number;
  /** Distância percorrida em planta até o pé deste espelho, em mm. */
  uMm: number;
  /** Cota do PISO deste degrau — o topo do espelho —, relativa à BASE do lance (`baseDaEscadaMm`). */
  cotaMm: number;
  /** As duas pontas da linha transversal, de uma borda à outra da escada. */
  a: Point;
  b: Point;
}

/** Um LANCE: o trecho do eixo entre dois patamares (ou entre a partida/chegada e um patamar). */
export interface LanceDaEscada {
  /** Onde começa e termina no eixo, em mm percorridos em planta. O 1º espelho fica no início; o último, no fim. */
  inicioMm: number;
  fimMm: number;
  /** Espelhos deste lance (≥ 1). */
  degraus: number;
  /** A pisada deste lance: `(fim − início) / (degraus − 1)`. Zero com 1 espelho. Igual em todo o lance. */
  pisoMm: number;
  /** Altura vencida pelo lance: `degraus × espelho`. */
  alturaMm: number;
}

/** Um PATAMAR plano: o trecho do eixo sem degrau, na cota do topo do lance anterior. */
export interface PatamarDaEscada {
  inicioMm: number;
  fimMm: number;
  /** Cota do patamar relativa à base do lance. */
  cotaMm: number;
}

export interface MedidaEscada {
  /**
   * Altura vencida, em mm, de PISO ACABADO a piso acabado: a cota do pavimento é a laje, e as camadas do piso do
   * ambiente ficam por cima (ver `pisosAcabadosDaEscada`). Vem do pavimento de CIMA — ver `nivelDeChegada`.
   */
  desnivelMm: number;
  /** Espessura do piso acabado onde a escada PARTE (Σ camadas do ambiente). `null` = sem camadas: altura em osso. */
  pisoNaPartidaMm: number | null;
  /** Espessura do piso acabado onde ela CHEGA. `null` = sem camadas (ou sem pavimento acima). */
  pisoNaChegadaMm: number | null;
  /** Os lances, na ordem do eixo. Um só sem `comPatamares`. Vazio na rampa. */
  lances: LanceDaEscada[];
  /** Os patamares, na ordem do eixo. Vazio sem `comPatamares` e na rampa. */
  patamares: PatamarDaEscada[];
  /** Para onde ela sobe. `null` = não há pavimento acima; caiu no pé-direito. */
  nivelDeChegada: Level | null;
  /** Número de ESPELHOS. Sempre ≥ 2. Zero na rampa. */
  degraus: number;
  /** Espelho REAL: `desnivel / degraus`. Fecha exato, por construção. */
  espelhoMm: number;
  /**
   * Piso (a pisada) de projeto: o comprimento dos LANCES dividido pelas pisadas, `Σlance / (degraus − nº de lances)`
   * — sem patamar, `comprimento / (degraus − 1)`. O de cada lance (que o arredondamento da contagem pode afastar
   * deste) está em `lances[].pisoMm`. Zero na rampa.
   */
  pisoMm: number;
  /** Comprimento do percurso em PLANTA, em mm. */
  comprimentoMm: number;
  /**
   * Comprimento REAL da rampa de subida — a hipotenusa.
   *
   * Não é o comprimento em planta, pelo mesmo motivo de `areaRealM2` no
   * telhado: quem executa percorre a inclinada, e é ela que entra no
   * quantitativo de guarda-corpo e de acabamento.
   */
  comprimentoInclinadoMm: number;
  /** Inclinação média em por cento. É o número que rege a RAMPA. */
  inclinacaoPct: number;
  /** `2 × espelho + piso`. Zero na rampa. */
  blondelMm: number;
  /** Pegada em planta, como polígono fechado. */
  contorno: Point[];
  areaPlantaMm2: number;
}

/**
 * O pavimento imediatamente ACIMA do de partida.
 *
 * "Imediatamente" é por `elevationMm`, e não pela ordem do array: a lista de
 * pavimentos é editável e nada garante que ela esteja ordenada por cota. `null`
 * quando não há nenhum acima.
 */
export function nivelDeChegada(model: BlueprintModel, escada: Escada): Level | null {
  const partida = model.levels.find((l) => l.id === escada.levelId);
  if (!partida) return null;
  // Escada de acesso (0.103.0): ela CHEGA ao próprio pavimento, vinda do terreno.
  if (ehEscadaDeAcesso(escada)) return partida;
  // Escada multiandares (E2.4): chegada declarada, se existir e estiver acima.
  if (escada.ateLevelId) {
    const declarada = model.levels.find((l) => l.id === escada.ateLevelId);
    if (declarada && declarada.elevationMm > partida.elevationMm) return declarada;
  }

  let melhor: Level | null = null;
  for (const l of model.levels) {
    if (l.elevationMm <= partida.elevationMm) continue;
    if (!melhor || l.elevationMm < melhor.elevationMm) melhor = l;
  }
  return melhor ? naCotaSobreAEscada(model, melhor, escada) : null;
}

/**
 * EMPATE NA COTA (0.130.0, F4c-2a): duas torres no mesmo desenho têm pavimentos nas mesmas cotas, e o "próximo acima"
 * era o primeiro do desenho — o andar da OUTRA torre. Entre os pavimentos na cota de `primeiro`, vale o que tem ambiente
 * ou laje sobre o FIM da escada (onde ela chega). Nenhum cobre: `primeiro` (o de sempre). Sem empate: `primeiro`.
 */
function naCotaSobreAEscada(model: BlueprintModel, primeiro: Level, escada: Escada): Level {
  const empatados = model.levels.filter((l) => l.elevationMm === primeiro.elevationMm);
  if (empatados.length < 2) return primeiro;
  const fim = escada.pontos[escada.pontos.length - 1];
  const cobre = (l: Level) =>
    (model.spaces ?? []).some((s) => s.levelId === l.id && pointInPolygon(s.ring, fim)) ||
    model.structures.some((s) => s.levelId === l.id && s.kind === 'LAJE' && pointInPolygon(contornoEmPlanta(s), fim));
  return empatados.find(cobre) ?? primeiro;
}

/**
 * Os pavimentos que a escada SERVE, de baixo para cima (0.130.0 — fonte única de rota de fuga, saídas, extintores e
 * iluminação de emergência, que contavam "o próximo da lista ordenada" e, com outra torre na mesma cota, pegavam o
 * pavimento dela). Acesso: só o próprio. Entre pavimentos: a partida, os do meio (cota entre as duas; no empate, o que
 * está sobre a escada) e a chegada (`nivelDeChegada`). Sem chegada (último pavimento): só a partida.
 */
export function pavimentosDaEscada(model: BlueprintModel, escada: Escada): ObjectId[] {
  const partida = model.levels.find((l) => l.id === escada.levelId);
  if (!partida) return [];
  if (ehEscadaDeAcesso(escada)) return [partida.id];
  const chegada = nivelDeChegada(model, escada);
  if (!chegada) return [partida.id];
  const cotas = [...new Set(model.levels.map((l) => l.elevationMm).filter((z) => z > partida.elevationMm && z < chegada.elevationMm))].sort((a, b) => a - b);
  const meio = cotas.map((z) => naCotaSobreAEscada(model, model.levels.find((l) => l.elevationMm === z)!, escada).id);
  return [partida.id, ...meio, chegada.id];
}

/** Σ das camadas do PISO do ambiente que contém `p` no pavimento. `null` = fora de ambiente ou ambiente sem camadas. */
function pisoAcabadoEm(model: BlueprintModel, levelId: ObjectId, p: Point): number | null {
  const space = (model.spaces ?? []).find((s) => s.levelId === levelId && pointInPolygon(s.ring, p) && !s.holes.some((h) => pointInPolygon(h, p)));
  if (!space) return null;
  const camadas = acabamentosDoAmbiente(model, space)?.piso;
  if (!camadas || camadas.length === 0) return null;
  return camadas.reduce((t, c) => t + c.espessuraMm, 0);
}

/**
 * O PISO ACABADO nas duas pontas (16/12/2026, F1 do gerador de escadas): a espessura das camadas do piso do ambiente
 * onde a escada parte (o 1º ponto do eixo, no pavimento de partida) e onde chega (o último, no de chegada).
 *
 * ⚠️ Nada de espessura padrão ("nada será fixo", pedido do usuário): sem camadas é `null`, a soma vale 0 e a altura
 * fica em osso — quem mostra a escada diz isso.
 *
 * Escada de ACESSO (16/12/2026, decisão do usuário: "somar"): a calçada não tem camada (`null`); a ponta que toca o
 * prédio vai ao piso ACABADO do ambiente (`acessoNoPredio`) — calçada abaixo, na chegada; calçada acima, na partida.
 */
export function pisosAcabadosDaEscada(model: BlueprintModel, escada: Escada): { partidaMm: number | null; chegadaMm: number | null } {
  if (escada.pontos.length === 0) return { partidaMm: null, chegadaMm: null };
  if (ehEscadaDeAcesso(escada)) {
    const a = acessoNoPredio(model, escada);
    if (!a) return { partidaMm: null, chegadaMm: null };
    return a.calcadaAbaixo ? { partidaMm: null, chegadaMm: a.pisoMm } : { partidaMm: a.pisoMm, chegadaMm: null };
  }
  const chegada = nivelDeChegada(model, escada);
  return {
    partidaMm: pisoAcabadoEm(model, escada.levelId, escada.pontos[0]),
    chegadaMm: chegada ? pisoAcabadoEm(model, chegada.id, escada.pontos[escada.pontos.length - 1]) : null,
  };
}

/**
 * A altura a vencer, de PISO ACABADO a piso acabado.
 *
 * Com pavimento acima: `(cota de chegada + piso de chegada) − (cota de partida + piso de partida)` — as cotas são das
 * lajes, e as camadas do piso de cada ambiente ficam por cima (`pisosAcabadosDaEscada`). SEM pavimento acima, cai no
 * pé-direito do de partida — o palpite honesto: a escada sobe para um andar ainda não desenhado, e o pé-direito é a
 * altura que o próprio pavimento declara; o topo fica onde sempre ficou (o lance começa no piso acabado).
 */
export function desnivelDaEscada(model: BlueprintModel, escada: Escada): number {
  const partida = model.levels.find((l) => l.id === escada.levelId);
  if (!partida) return 0;
  if (ehEscadaDeAcesso(escada)) return Math.abs(partida.elevationMm + (acessoNoPredio(model, escada)?.pisoMm ?? 0) - escada.desdeCotaMm!);
  const chegada = nivelDeChegada(model, escada);
  const pisos = pisosAcabadosDaEscada(model, escada);
  const naPartida = pisos.partidaMm ?? 0;
  if (!chegada) return partida.defaultHeightMm - naPartida;
  return chegada.elevationMm + (pisos.chegadaMm ?? 0) - (partida.elevationMm + naPartida);
}

/**
 * A ponta da escada de ACESSO que toca o prédio: o piso ACABADO do ambiente ali e de que lado fica a calçada. Os pontos
 * vão do baixo para o alto: calçada ABAIXO do piso, o prédio é a última ponta; ACIMA, a primeira. A ponta fica na face
 * da fachada, fora do ambiente — o piso é o do 1º ambiente no PROLONGAMENTO do eixo, para dentro, até 1 m (a parede e a
 * soleira). Sem ambiente ou sem camadas, `pisoMm` = null: a conta é na laje, como antes.
 */
const ALCANCE_DO_ACESSO_NO_PREDIO_MM = 1000;
function acessoNoPredio(model: BlueprintModel, escada: Escada): { calcadaAbaixo: boolean; pisoMm: number | null } | null {
  const piso = model.levels.find((l) => l.id === escada.levelId);
  const pts = escada.pontos;
  if (!piso || pts.length < 2 || !ehEscadaDeAcesso(escada)) return null;
  const pisoAdiante = (ponta: Point, antes: Point): number | null => {
    const dx = ponta.x - antes.x;
    const dy = ponta.y - antes.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) return null;
    for (let d = 0; d <= ALCANCE_DO_ACESSO_NO_PREDIO_MM; d += 25) {
      const p = point(ponta.x + (dx / len) * d, ponta.y + (dy / len) * d);
      const temAmbiente = (model.spaces ?? []).some((s) => s.levelId === piso.id && pointInPolygon(s.ring, p) && !s.holes.some((h) => pointInPolygon(h, p)));
      if (temAmbiente) return pisoAcabadoEm(model, piso.id, p);
    }
    return null;
  };
  // Calçada abaixo do piso ACABADO da última ponta (o prédio, se ela estiver abaixo) — senão o prédio é a primeira.
  const noFim = pisoAdiante(pts[pts.length - 1], pts[pts.length - 2]);
  if (escada.desdeCotaMm! < piso.elevationMm + (noFim ?? 0)) return { calcadaAbaixo: true, pisoMm: noFim };
  return { calcadaAbaixo: false, pisoMm: pisoAdiante(pts[0], pts[1]) };
}

/**
 * O EIXO QUE A FERRAMENTA ESCADA ACEITA (18/12/2026, a escada desenhada em volta da caixa do Garden): reta, L ou U — até
 * 4 pontos — e aberto. O eixo que volta ao primeiro ponto é o CONTORNO de uma caixa, não o caminho de quem sobe: a escada
 * sairia meia largura para fora de cada lado. `null` = aceito; senão, o motivo para a tela. A rampa pode ziguezaguear.
 * Só a ferramenta confere — a escada já gravada (e a cópia viva dela) não é reconferida.
 */
export function problemaDoEixoDaEscada(pontos: readonly Point[], tipo: Escada['tipo'] = 'ESCADA'): string | null {
  if (tipo !== 'ESCADA' || pontos.length < 2) return null;
  const [p0, pn] = [pontos[0], pontos[pontos.length - 1]];
  if (pontos.length > 2 && Math.hypot(pn.x - p0.x, pn.y - p0.y) < 1) {
    return 'Desenhe só os lados por onde a escada passa (reta, L ou U), sem voltar ao primeiro ponto. Para encaixar a escada numa caixa, use Gerar escada.';
  }
  if (pontos.length > 4) {
    return `A escada é reta, em L ou em U: até 4 pontos (recebeu ${pontos.length}). Para encaixar a escada numa caixa, use Gerar escada.`;
  }
  return null;
}

/**
 * A LINHA DESENHADA EM L E EM U É O CONTORNO DE FORA (18/12/2026, o print da escada do Garden: tratada como eixo, a linha
 * rente às paredes punha a escada 60 cm para fora de cada lado e deixava 1,20 m vazio no meio do U). O eixo anda meia
 * largura para o lado das dobras — o lado de dentro —, e cada vértice vai à interseção dos lados deslocados. A reta não
 * tem lado de dentro: a linha continua sendo o eixo. Recusa (com o motivo) o Z, que dobra para os dois lados, e o
 * contorno estreito demais: no U, os lados paralelos precisam de duas larguras entre si (as pernas encostadas, vão 0).
 */
export function eixoPeloContornoDeFora(pontos: readonly Point[], larguraMm: number): { pontos: Point[] } | { motivo: string } {
  if (pontos.length < 3) return { pontos: pontos.map((p) => ({ ...p })) };
  const dirs = pontos.slice(1).map((b, i) => {
    const a = pontos[i];
    const c = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / c, y: (b.y - a.y) / c, c };
  });
  if (dirs.some((d) => !(d.c > 0))) return { motivo: 'A escada tem dois pontos no mesmo lugar.' };
  const giros = dirs.slice(1).map((d, i) => Math.sign(dirs[i].x * d.y - dirs[i].y * d.x)).filter((g) => g !== 0);
  if (giros.length === 0) return { pontos: pontos.map((p) => ({ ...p })) };
  if (giros.some((g) => g !== giros[0])) {
    return { motivo: 'A escada dobra para os dois lados (Z): não há lado de dentro para a largura. Desenhe reta, L ou U.' };
  }
  const h = larguraMm / 2;
  // A normal para DENTRO: à esquerda quando as dobras giram à esquerda.
  const dentro = dirs.map((d) => (giros[0] > 0 ? { x: -d.y, y: d.x } : { x: d.y, y: -d.x }));
  const linha = (i: number) => ({ p: { x: pontos[i].x + dentro[i].x * h, y: pontos[i].y + dentro[i].y * h }, d: dirs[i] });
  const saida: { x: number; y: number }[] = [linha(0).p];
  for (let k = 1; k + 1 < pontos.length; k++) {
    const a = linha(k - 1);
    const b = linha(k);
    const det = a.d.x * b.d.y - a.d.y * b.d.x;
    if (Math.abs(det) < 1e-9) {
      saida.push({ x: pontos[k].x + dentro[k].x * h, y: pontos[k].y + dentro[k].y * h });
      continue;
    }
    const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / det;
    saida.push({ x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t });
  }
  const n = pontos.length - 1;
  saida.push({ x: pontos[n].x + dentro[n - 1].x * h, y: pontos[n].y + dentro[n - 1].y * h });
  const eixo = saida.map((p) => point(Math.round(p.x), Math.round(p.y)));
  // Cada lado tem de continuar no mesmo sentido; e, entre duas dobras do mesmo lado (o U), caber uma largura.
  const metros = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');
  for (let i = 0; i < n; i++) {
    const v = { x: eixo[i + 1].x - eixo[i].x, y: eixo[i + 1].y - eixo[i].y };
    const ao = v.x * dirs[i].x + v.y * dirs[i].y;
    const meio = i > 0 && i < n - 1;
    if (ao <= 0 || (meio && ao < larguraMm - 1)) {
      return { motivo: `O lado de ${metros(dirs[i].c)} m não comporta a escada de ${metros(larguraMm)} m de largura: ${meio ? `no U, precisa de ${metros(2 * larguraMm)} m (as duas pernas)` : 'diminua a largura ou aumente o lado'}.` };
    }
  }
  return { pontos: eixo };
}

/**
 * O VÃO ENTRE LANÇOS PARALELOS (18/12/2026, IT 08 CBMMG 5.7.2.1 c): em cada volta do U — duas dobras seguidas para o
 * mesmo lado, com os lanços de fora em sentidos opostos —, a distância entre os eixos dos dois lanços menos a largura,
 * em mm inteiros (o arredondamento das pontas giradas não conta). Vazio sem volta de U. Medido do eixo, como tudo na
 * escada; quem julga é a regra.
 */
export function vaosEntreLancesParalelos(escada: Pick<Escada, 'pontos' | 'larguraMm'>): number[] {
  const pts = escada.pontos;
  const dir = (a: Point, b: Point) => {
    const c = Math.hypot(b.x - a.x, b.y - a.y);
    return c === 0 ? null : { x: (b.x - a.x) / c, y: (b.y - a.y) / c, c };
  };
  const saida: number[] = [];
  for (let k = 1; k + 2 < pts.length; k++) {
    const d0 = dir(pts[k - 1], pts[k]);
    const d1 = dir(pts[k], pts[k + 1]);
    const d2 = dir(pts[k + 1], pts[k + 2]);
    if (!d0 || !d1 || !d2) continue;
    const g1 = d0.x * d1.y - d0.y * d1.x;
    const g2 = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(g1) < 0.05 || Math.abs(g2) < 0.05 || Math.sign(g1) !== Math.sign(g2)) continue;
    if (d0.x * d2.x + d0.y * d2.y > -0.95) continue;
    // O eixo é gravado em mm inteiros: girado, cada ponta anda até 0,7 mm e o U de 10 cm do gerador, num ambiente a 30°,
    // media 99,3 mm — a regra recusaria o U em todo ambiente girado. A até 1,5 mm de um centímetro inteiro, vale o cm.
    const vao = d1.c - escada.larguraMm;
    const cm = Math.round(vao / 10) * 10;
    saida.push(Math.abs(vao - cm) <= 1.5 ? cm : Math.round(vao));
  }
  return saida;
}

/** Escada de ACESSO (0.103.0): liga o terreno (`desdeCotaMm`) ao piso do pavimento — não liga pavimentos. */
export function ehEscadaDeAcesso(escada: Pick<Escada, 'desdeCotaMm'>): boolean {
  return escada.desdeCotaMm !== undefined && escada.desdeCotaMm !== null;
}

/**
 * Onde o lance COMEÇA, relativo à cota do pavimento da escada (a laje), mm: numa escada entre pavimentos, o piso
 * ACABADO da partida (as camadas do ambiente; 0 sem camadas); na de acesso com a calçada abaixo do piso, negativo (sobe
 * da calçada até o piso); com a calçada acima, 0 (sobe do piso até a calçada — os pontos vão do baixo para o alto).
 * Quem põe a escada em cota absoluta soma isto ao pavimento; as cotas dos degraus e das fatias são relativas a isto.
 */
export function baseDaEscadaMm(model: BlueprintModel, escada: Escada): number {
  if (!ehEscadaDeAcesso(escada)) return pisosAcabadosDaEscada(model, escada).partidaMm ?? 0;
  const piso = model.levels.find((l) => l.id === escada.levelId);
  if (!piso) return 0;
  const a = acessoNoPredio(model, escada);
  // Calçada abaixo do piso ACABADO: o lance começa nela (pode ficar entre a laje e o acabado). Acima: no piso acabado.
  if (!a) return Math.min(0, escada.desdeCotaMm! - piso.elevationMm);
  return a.calcadaAbaixo ? escada.desdeCotaMm! - piso.elevationMm : a.pisoMm ?? 0;
}

/** Comprimento do percurso em planta. */
export function comprimentoDoPercurso(pontos: Point[]): number {
  let total = 0;
  for (let i = 0; i + 1 < pontos.length; i++) {
    total += Math.hypot(pontos[i + 1].x - pontos[i].x, pontos[i + 1].y - pontos[i].y);
  }
  return total;
}

/** Onde um `u` do percurso cai, e para onde o percurso aponta ali. */
function noPercurso(pontos: Point[], u: number): { p: Point; dir: Point } {
  let restante = Math.max(0, u);
  for (let i = 0; i + 1 < pontos.length; i++) {
    const dx = pontos[i + 1].x - pontos[i].x;
    const dy = pontos[i + 1].y - pontos[i].y;
    const comp = Math.hypot(dx, dy);
    if (comp === 0) continue;
    const dir = { x: dx / comp, y: dy / comp };
    // `<=` e não `<`: no fim exato de um trecho a resposta é a ponta dele, com
    // a direção DELE. Com `<`, o último degrau — que cai exatamente no fim do
    // percurso — cairia no laço seguinte e sairia sem trecho nenhum.
    if (restante <= comp || i + 2 === pontos.length) {
      return { p: { x: pontos[i].x + dir.x * restante, y: pontos[i].y + dir.y * restante }, dir };
    }
    restante -= comp;
  }
  return { p: pontos[0], dir: { x: 1, y: 0 } };
}

/** Cruzamento de duas retas dadas por ponto e direção. `null` se quase paralelas. */
function cruzamento(p: Point, u: Point, q: Point, v: Point): Point | null {
  const den = u.x * v.y - u.y * v.x;
  // Os dois vetores já vêm unitários, então o denominador É o seno do ângulo —
  // comparável com uma tolerância fixa, o que o produto cru não seria.
  if (Math.abs(den) < 0.05) return null;
  const t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / den;
  return { x: p.x + t * u.x, y: p.y + t * u.y };
}

/**
 * A PEGADA em planta: o percurso engrossado pela largura, com os cantos
 * mitrados.
 *
 * Mitra, e não a união dos retângulos de cada trecho: no patamar em L a união
 * deixa um entalhe no canto interno e uma sobra no externo, e o desenho mostra
 * uma escada com um degrau faltando bem onde ela vira. A mitra é o que o
 * desenho de arquitetura mostra, e é o que `cantosDaParede` já faz na parede
 * pela mesma razão.
 *
 * Quase paralelo cai no ponto deslocado simples: ali a mitra vai para o
 * infinito, e um vértice a 40 m de distância é pior que um canto quadrado.
 */
export function contornoDaEscada(escada: Escada): Point[] {
  const { esquerda, direita } = bordasDaEscada(escada);
  if (esquerda.length === 0) return [];
  // Esquerda na ida, direita na volta: o anel fecha sem cruzar a si mesmo.
  return [...esquerda, ...direita.slice().reverse()];
}

/**
 * As duas BORDAS do percurso, uma de cada lado do eixo, com um ponto por
 * vértice do eixo — `esquerda[k]` e `direita[k]` são os dois lados do vértice
 * `pontos[k]`. É essa correspondência por índice que permite fatiar a escada em
 * prismas (ver `fatiasDaEscada`) sem reconstruir a mitra.
 */
export function bordasDaEscada(escada: Escada): { esquerda: Point[]; direita: Point[] } {
  const pts = escada.pontos;
  const meia = escada.larguraMm / 2;

  const trechos: { p: Point; dir: Point; n: Point }[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const comp = Math.hypot(dx, dy);
    if (comp === 0) continue;
    const dir = { x: dx / comp, y: dy / comp };
    trechos.push({ p: pts[i], dir, n: { x: -dir.y, y: dir.x } });
  }
  if (trechos.length === 0) return { esquerda: [], direita: [] };

  const borda = (lado: 1 | -1): Point[] => {
    const saida: Point[] = [];
    const desloca = (p: Point, n: Point) => ({ x: p.x + n.x * meia * lado, y: p.y + n.y * meia * lado });

    saida.push(desloca(trechos[0].p, trechos[0].n));
    for (let i = 0; i + 1 < trechos.length; i++) {
      const a = trechos[i];
      const b = trechos[i + 1];
      const pa = desloca(a.p, a.n);
      const pb = desloca(b.p, b.n);
      saida.push(cruzamento(pa, a.dir, pb, b.dir) ?? pb);
    }
    const ultimo = trechos[trechos.length - 1];
    saida.push(desloca(pts[pts.length - 1], ultimo.n));
    return saida.map((p) => point(roundToMm(p.x), roundToMm(p.y)));
  };

  return { esquerda: borda(1), direita: borda(-1) };
}

/**
 * Os espelhos, distribuídos ao longo do percurso, LANCE a lance.
 *
 * Em cada lance de `k` espelhos, as linhas transversais ficam em `u = início, início + piso, …, fim` — a última no fim
 * do lance, porque o topo dela é o patamar (ou, no último lance, o piso de cima). Sem patamar há um lance só, do 0 ao
 * fim do eixo: `u = 0, piso, …, (n−1)·piso`, como sempre foi. Rampa não tem degrau: devolve lista vazia.
 */
export function degrausDaEscada(model: BlueprintModel, escada: Escada): DegrauDaEscada[] {
  if (escada.tipo === 'RAMPA') return [];

  const m = medirEscada(model, escada);
  if (m.degraus < 2) return [];

  const meia = escada.larguraMm / 2;
  const saida: DegrauDaEscada[] = [];
  for (const lance of m.lances) {
    for (let j = 0; j < lance.degraus; j++) {
      const i = saida.length;
      const u = lance.inicioMm + j * lance.pisoMm;
      const { p, dir } = noPercurso(escada.pontos, u);
      const n = { x: -dir.y, y: dir.x };
      saida.push({
        indice: i,
        uMm: u,
        cotaMm: (i + 1) * m.espelhoMm,
        a: { x: p.x + n.x * meia, y: p.y + n.y * meia },
        b: { x: p.x - n.x * meia, y: p.y - n.y * meia },
      });
    }
  }
  return saida;
}

/**
 * Os trechos do eixo que são PATAMAR (0.128.0), em ordem. Vazio sem `comPatamares`. Vale também na RAMPA (16/12/2026:
 * a NBR 9050 6.6.2 limita o desnível de cada segmento — o patamar plano é o que separa os segmentos).
 *
 * Cada vértice interno vira um patamar centrado nele: na DOBRA, meia largura para cada lado — o quadrado da largura
 * (IT 08 CBMMG 5.7.3.3 b); no vértice ALINHADO, `patamarMm` (ausente = a largura). Dois patamares separados por menos
 * de meia largura viram um só: a faixa entre eles é o vão entre os lances do U (IT 08 5.7.2.1 c pede 10 cm), não um
 * lance — um "lance" mais curto que meia largura não cabe nem um degrau honesto.
 *
 * NO U, O TRECHO DO MEIO É PATAMAR INTEIRO (0.135.0, pedido de 18/12/2026: "quando o U faz ângulo de 90 graus não pode
 * ter degrau e sim um patamar"): duas dobras seguidas para o MESMO lado são a volta do U, e o que fica entre elas é o
 * patamar da volta, por mais afastados que estejam os dois lances (o eixo desenhado com os lances a 2,40 m punha 4
 * degraus no meio da volta). Dobras para lados opostos (o Z) continuam separadas pelo lance do meio. Só na ESCADA.
 *
 * ⚠️ Dobras de 90° e 180° (L e U, as do gerador). Num ângulo agudo, o recorte do patamar deixa de ser retângulo.
 */
function trechosDePatamar(escada: Escada): { inicioMm: number; fimMm: number }[] {
  if (!escada.comPatamares) return [];
  const pts = escada.pontos;
  const total = comprimentoDoPercurso(pts);
  const brutos: { inicioMm: number; fimMm: number; giro: number }[] = [];
  let u = 0;
  for (let k = 1; k + 1 < pts.length; k++) {
    u += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    const c1 = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    const c2 = Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].y - pts[k].y);
    if (c1 === 0 || c2 === 0) continue;
    const d1 = { x: (pts[k].x - pts[k - 1].x) / c1, y: (pts[k].y - pts[k - 1].y) / c1 };
    const d2 = { x: (pts[k + 1].x - pts[k].x) / c2, y: (pts[k + 1].y - pts[k].y) / c2 };
    const alinhado = Math.abs(d1.x * d2.y - d1.y * d2.x) < 0.05 && d1.x * d2.x + d1.y * d2.y > 0;
    const meio = (alinhado ? escada.patamarMm ?? escada.larguraMm : escada.larguraMm) / 2;
    // O lado da dobra (o sinal do produto vetorial); 0 no vértice alinhado.
    const giro = alinhado ? 0 : Math.sign(d1.x * d2.y - d1.y * d2.x);
    brutos.push({ inicioMm: Math.max(0, u - meio), fimMm: Math.min(total, u + meio), giro });
  }
  const juntos: { inicioMm: number; fimMm: number; giro: number }[] = [];
  for (const t of brutos) {
    const ultimo = juntos[juntos.length - 1];
    // Só na escada: a rampa em ziguezague tem trecho inclinado entre as dobras e segue como era.
    const voltaDoU = escada.tipo === 'ESCADA' && !!ultimo && t.giro !== 0 && ultimo.giro === t.giro;
    if (ultimo && (voltaDoU || t.inicioMm - ultimo.fimMm < escada.larguraMm / 2)) {
      ultimo.fimMm = Math.max(ultimo.fimMm, t.fimMm);
      ultimo.giro = t.giro;
    } else juntos.push({ ...t });
  }
  return juntos.map(({ inicioMm, fimMm }) => ({ inicioMm, fimMm }));
}

/**
 * Reparte `n` espelhos pelos lances de comprimentos `L`: a pisada comum é `P = ΣL / (n − lances)` (cada lance de `k`
 * espelhos tem `k − 1` pisadas), cada lance pede `L/P + 1`, e os espelhos que o arredondamento para baixo deixa sobrar
 * vão para os maiores restos (empate: o lance de baixo). A soma fecha em `n` por construção.
 */
function repartirEspelhos(comprimentos: number[], n: number): number[] {
  if (comprimentos.length === 1) return [n];
  const pisadas = n - comprimentos.length;
  const soma = comprimentos.reduce((t, x) => t + x, 0);
  if (pisadas <= 0 || soma <= 0) {
    // Degenerado (menos espelhos que lances): um por lance enquanto houver, o resto no primeiro.
    const k = comprimentos.map(() => Math.max(1, Math.floor(n / comprimentos.length)));
    k[0] += n - k.reduce((t, x) => t + x, 0);
    return k;
  }
  const P = soma / pisadas;
  const pedidos = comprimentos.map((L) => L / P + 1);
  const k = pedidos.map((x) => Math.max(1, Math.floor(x + 1e-9)));
  let sobra = n - k.reduce((t, x) => t + x, 0);
  const ordem = pedidos.map((x, i) => ({ i, resto: x - Math.floor(x + 1e-9) })).sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (let j = 0; sobra > 0; j = (j + 1) % ordem.length, sobra--) k[ordem[j].i]++;
  for (let j = ordem.length - 1; sobra < 0; j = (j - 1 + ordem.length) % ordem.length) {
    if (k[ordem[j].i] > 1) {
      k[ordem[j].i]--;
      sobra++;
    }
  }
  return k;
}

/**
 * O PISO POR BLONDEL (0.135.0): com `alvoBlondelMm`, a pisada é `alvo − 2 × espelho` e cada lance ocupa só
 * `(espelhos − 1) × pisada` do seu trecho. Os degraus ENCOSTAM nos patamares: o 1º lance termina no patamar (a sobra
 * fica antes do 1º degrau, na partida), o último começa nele (a sobra fica depois do último, na chegada), um lance só
 * começa na partida, e o do meio fica centrado (a sobra vai para os patamares dos dois lados). Os espelhos se repartem
 * como sempre (`repartirEspelhos`) e, onde um lance não comporta a sua parte, o excesso passa ao que tem folga.
 * `null` = sem alvo, ou o eixo não comporta os espelhos nessa pisada (a conta de sempre, e a regra de Blondel acusa).
 */
function pelaFormulaDeBlondel(
  escada: Escada,
  limites: readonly { inicioMm: number; fimMm: number }[],
  degraus: number,
  espelhoMm: number,
): { pisoMm: number; contagens: number[]; lances: { inicioMm: number; fimMm: number }[] } | null {
  if (escada.alvoBlondelMm === undefined) return null;
  const P = escada.alvoBlondelMm - 2 * espelhoMm;
  if (!(P > 0)) return null;
  const comprimentos = limites.map((l) => l.fimMm - l.inicioMm);
  const capacidades = comprimentos.map((L) => Math.floor(L / P + 1e-6) + 1);
  if (capacidades.reduce((t, c) => t + c, 0) < degraus) return null;
  const k = repartirEspelhos(comprimentos, degraus).map((x, i) => Math.min(x, capacidades[i]));
  for (let falta = degraus - k.reduce((t, x) => t + x, 0); falta > 0; falta--) {
    let melhor = -1;
    k.forEach((x, i) => {
      if (x < capacidades[i] && (melhor < 0 || capacidades[i] - x > capacidades[melhor] - k[melhor])) melhor = i;
    });
    k[melhor]++;
  }
  const ultimo = limites.length - 1;
  const lances = limites.map((l, i) => {
    const ocupa = Math.max(0, k[i] - 1) * P;
    if (limites.length === 1 || i === ultimo) return { inicioMm: l.inicioMm, fimMm: l.inicioMm + ocupa };
    if (i === 0) return { inicioMm: l.fimMm - ocupa, fimMm: l.fimMm };
    const folga = (l.fimMm - l.inicioMm - ocupa) / 2;
    return { inicioMm: l.inicioMm + folga, fimMm: l.inicioMm + folga + ocupa };
  });
  return { pisoMm: P, contagens: k, lances };
}

/** Fecho convexo em anel HORÁRIO (área com sinal negativa) — o mesmo sentido do degrau: esquerda na ida, direita na volta. */
function fechoHorario(pontos: Point[]): Point[] {
  const ps = [...new Map(pontos.map((p) => [`${p.x},${p.y}`, p])).values()].sort((a, b) => a.x - b.x || a.y - b.y);
  if (ps.length < 3) return ps;
  const cruz = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const baixo: Point[] = [];
  for (const p of ps) {
    while (baixo.length >= 2 && cruz(baixo[baixo.length - 2], baixo[baixo.length - 1], p) <= 0) baixo.pop();
    baixo.push(p);
  }
  const cima: Point[] = [];
  for (const p of [...ps].reverse()) {
    while (cima.length >= 2 && cruz(cima[cima.length - 2], cima[cima.length - 1], p) <= 0) cima.pop();
    cima.push(p);
  }
  // Monotone chain dá o anel anti-horário; invertido, fica horário.
  return [...baixo.slice(0, -1), ...cima.slice(0, -1)].reverse();
}

/**
 * Tudo o que se deriva de uma escada ou rampa.
 *
 * ⚠️ `espelhoMm` e `pisoMm` NÃO são arredondados para milímetro inteiro. É
 * deliberado: `espelho × degraus` tem de dar o desnível EXATO, e arredondar
 * cada espelho para o milímetro faria o lance errar o piso de cima por até
 * meio milímetro vezes o número de degraus. Quem mostra na tela arredonda ali;
 * quem desenha usa o número cheio.
 */
export function medirEscada(model: BlueprintModel, escada: Escada): MedidaEscada {
  const desnivelMm = desnivelDaEscada(model, escada);
  const comprimentoMm = comprimentoDoPercurso(escada.pontos);
  const contorno = contornoDaEscada(escada);
  const chegada = nivelDeChegada(model, escada);

  const inclinacaoPct = comprimentoMm > 0 ? (desnivelMm / comprimentoMm) * 100 : 0;
  const comprimentoInclinadoMm = Math.hypot(comprimentoMm, desnivelMm);

  const pisos = pisosAcabadosDaEscada(model, escada);
  const pisoNaPartidaMm = pisos.partidaMm;
  const pisoNaChegadaMm = pisos.chegadaMm;

  // Os LANCES são o eixo MENOS os patamares (0.128.0; na rampa, 16/12/2026). Sem `comPatamares`, um lance só.
  const trechos = trechosDePatamar(escada);
  const limites: { inicioMm: number; fimMm: number }[] = [];
  let de = 0;
  for (const t of trechos) {
    limites.push({ inicioMm: de, fimMm: Math.max(de, t.inicioMm) });
    de = t.fimMm;
  }
  limites.push({ inicioMm: de, fimMm: Math.max(de, comprimentoMm) });

  if (escada.tipo === 'RAMPA' && trechos.length > 0) {
    // RAMPA COM PATAMAR: o desnível se reparte só nos lances, todos com a MESMA inclinação (a do desnível sobre a soma
    // dos lances); cada patamar fica plano na cota do topo do lance de baixo.
    const somaDosLances = limites.reduce((t, l) => t + (l.fimMm - l.inicioMm), 0);
    const alturaDe = (l: { inicioMm: number; fimMm: number }) => (somaDosLances > 0 ? (desnivelMm * (l.fimMm - l.inicioMm)) / somaDosLances : 0);
    const lances: LanceDaEscada[] = limites.map((l) => ({ ...l, degraus: 0, pisoMm: 0, alturaMm: alturaDe(l) }));
    let acumulado = 0;
    const patamares: PatamarDaEscada[] = trechos.map((t, i) => {
      acumulado += lances[i].alturaMm;
      return { ...t, cotaMm: acumulado };
    });
    return {
      desnivelMm,
      pisoNaPartidaMm,
      pisoNaChegadaMm,
      lances,
      patamares,
      nivelDeChegada: chegada,
      degraus: 0,
      espelhoMm: 0,
      pisoMm: 0,
      comprimentoMm,
      comprimentoInclinadoMm: Math.hypot(somaDosLances, desnivelMm) + trechos.reduce((t, p) => t + (p.fimMm - p.inicioMm), 0),
      inclinacaoPct: somaDosLances > 0 ? (desnivelMm / somaDosLances) * 100 : 0,
      blondelMm: 0,
      contorno,
      areaPlantaMm2: contorno.length >= 3 ? Math.round(polygonArea(contorno)) : 0,
    };
  }

  if (escada.tipo === 'RAMPA') {
    return {
      desnivelMm,
      pisoNaPartidaMm,
      pisoNaChegadaMm,
      lances: [],
      patamares: [],
      nivelDeChegada: chegada,
      degraus: 0,
      espelhoMm: 0,
      pisoMm: 0,
      comprimentoMm,
      comprimentoInclinadoMm,
      inclinacaoPct,
      blondelMm: 0,
      contorno,
      areaPlantaMm2: contorno.length >= 3 ? Math.round(polygonArea(contorno)) : 0,
    };
  }

  // ── A CONTA QUE FECHA POR CONSTRUÇÃO ─────────────────────────────────────
  //
  // `n` é o número de espelhos, arredondado a partir do alvo; `espelho` é o que
  // sobra da divisão, e por isso `espelho × n === desnivel` sem folga. O piso
  // divide o percurso por `n − 1` porque o topo do último espelho É o piso de
  // cima: um lance de `n` espelhos tem `n − 1` pisadas.
  const degraus = Math.max(2, Math.round(desnivelMm / escada.alvoEspelhoMm) || 2);
  const espelhoMm = desnivelMm / degraus;

  // ── LANCES E PATAMARES (0.128.0) ─────────────────────────────────────────
  // A contagem de cada lance sai da geometria (`repartirEspelhos`), e o patamar fica na cota do topo do lance de baixo.
  // Sem `comPatamares`, um lance só do 0 ao fim — a conta de sempre.
  const porBlondel = pelaFormulaDeBlondel(escada, limites, degraus, espelhoMm);
  const contagens = porBlondel?.contagens ?? repartirEspelhos(limites.map((l) => l.fimMm - l.inicioMm), degraus);
  const lances: LanceDaEscada[] = porBlondel
    ? porBlondel.lances.map((l, i) => ({ ...l, degraus: contagens[i], pisoMm: contagens[i] > 1 ? porBlondel.pisoMm : 0, alturaMm: contagens[i] * espelhoMm }))
    : limites.map((l, i) => ({
        ...l,
        degraus: contagens[i],
        pisoMm: contagens[i] > 1 ? (l.fimMm - l.inicioMm) / (contagens[i] - 1) : 0,
        alturaMm: contagens[i] * espelhoMm,
      }));
  let acumulado = 0;
  // O patamar vai do último espelho de um lance ao primeiro do seguinte: pelo eixo dividido é o trecho do vértice; por
  // Blondel, o lance do meio que sobra deixa o resto para os patamares dos dois lados.
  const patamares: PatamarDaEscada[] = trechos.map((t, i) => {
    acumulado += contagens[i];
    const entre = porBlondel ? { inicioMm: lances[i].fimMm, fimMm: lances[i + 1].inicioMm } : t;
    return { ...entre, cotaMm: acumulado * espelhoMm };
  });
  const somaDosLances = lances.reduce((t, l) => t + (l.fimMm - l.inicioMm), 0);
  const pisoMm = porBlondel ? porBlondel.pisoMm : degraus > lances.length ? somaDosLances / (degraus - lances.length) : 0;
  const blondelMm = 2 * espelhoMm + pisoMm;

  return {
    desnivelMm,
    pisoNaPartidaMm,
    pisoNaChegadaMm,
    lances,
    patamares,
    nivelDeChegada: chegada,
    degraus,
    espelhoMm,
    pisoMm,
    comprimentoMm,
    comprimentoInclinadoMm,
    inclinacaoPct,
    blondelMm,
    contorno,
    areaPlantaMm2: contorno.length >= 3 ? Math.round(polygonArea(contorno)) : 0,
  };
}

/** Quanto de uma laje a escada tira, e de qual. */
export interface FuroDaEscada {
  escadaId: ObjectId;
  /** A peça `LAJE` atravessada. */
  structuralId: ObjectId;
  /** Área do furo em planta, em mm². */
  areaMm2: number;
  /** O contorno do furo — a interseção das duas pegadas. */
  contorno: Point[];
}

/**
 * O FURO NA LAJE: onde a escada passa, não há laje.
 *
 * ─── DERIVADO A CADA LEITURA, NUNCA GRAVADO ─────────────────────────────────
 *
 * É a regra que `sobreposicao.ts` já escreveu para o pilar dentro da parede: a
 * DECISÃO vive no modelo, o NÚMERO não. Um furo gravado ficaria obsoleto no
 * instante em que alguém movesse a escada — e um desconto obsoleto não some da
 * tela, vira um número plausível, que é a pior espécie de erro num orçamento.
 *
 * ─── QUAL LAJE ──────────────────────────────────────────────────────────────
 *
 * A que está ACIMA do piso de partida e não passa do de chegada, medida em cota
 * ABSOLUTA. Absoluta porque a laje de teto tanto é desenhada no pavimento de
 * baixo com base no pé-direito quanto no de cima com base zero, e as duas
 * convenções aparecem em projeto real — comparar cota relativa acertaria uma e
 * erraria a outra.
 *
 * A laje de PISO fica de fora pela mesma conta: a base dela está NO piso de
 * partida, não acima dele. A escada apoia nela, não a atravessa.
 *
 * ⚠️ NÃO há "quem cede" aqui, ao contrário do par parede/pilar. Onde passa a
 * escada não há laje — não é disputa de volume entre dois componentes que
 * coexistem, é ausência. Por isso a escada não tem `cedeSobreposicao`.
 */
export function furosDaEscada(model: BlueprintModel): FuroDaEscada[] {
  const lajes = (model.structures ?? []).filter((s) => s.kind === 'LAJE');
  if (lajes.length === 0) return [];

  const cotaDoNivel = (levelId: ObjectId): number | null =>
    model.levels.find((l) => l.id === levelId)?.elevationMm ?? null;

  const saida: FuroDaEscada[] = [];
  for (const escada of model.stairs ?? []) {
    const trecho = trechoVerticalDaEscada(model, escada);
    if (!trecho) continue;
    const { partida, chegada } = trecho;
    const pegada = contornoDaEscada(escada);
    if (pegada.length < 3) continue;

    for (const laje of lajes) {
      const base = cotaDoNivel(laje.levelId);
      if (base === null) continue;
      const cotaDaLaje = base + laje.baseMm;
      if (cotaDaLaje <= partida || cotaDaLaje > chegada) continue;

      const contorno = recorteComum(pegada, contornoEmPlanta(laje));
      if (contorno.length < 3) continue;
      const areaMm2 = Math.round(polygonArea(contorno));
      if (areaMm2 <= 0) continue;

      saida.push({ escadaId: escada.id, structuralId: laje.id, areaMm2, contorno });
    }
  }
  return saida;
}

/**
 * De que cota a que cota (absolutas) a escada sobe — a conta que decide o que ela atravessa. A escada de acesso
 * (0.103.0) fica no terreno e não atravessa nada: `null`. O topo é o piso ACABADO de cima (0.128.0): o lance começa no
 * piso acabado da partida (`baseDaEscadaMm`).
 */
function trechoVerticalDaEscada(model: BlueprintModel, escada: Escada): { partida: number; chegada: number } | null {
  if (ehEscadaDeAcesso(escada)) return null;
  const partida = model.levels.find((l) => l.id === escada.levelId)?.elevationMm;
  if (partida === undefined) return null;
  return { partida, chegada: partida + baseDaEscadaMm(model, escada) + desnivelDaEscada(model, escada) };
}

/**
 * O VÃO das escadas no PISO de um pavimento (16/12/2026), recortado pelo contorno `anel` desse piso. É o furo da laje
 * fina que o 3D desenha no contorno do nível quando a planta não tem LAJE estrutural — sem ele, o piso do Pavimento 1
 * cobria o 2º lance da escada. A MESMA regra de `furosDaEscada`: fura o piso cuja cota fica acima da partida e até a
 * chegada; o piso de partida, a escada apoia nele.
 */
export function vaosDaEscadaNoPiso(model: BlueprintModel, levelId: ObjectId, anel: readonly Point[]): Point[][] {
  const cota = model.levels.find((l) => l.id === levelId)?.elevationMm;
  if (cota === undefined || anel.length < 3) return [];
  const saida: Point[][] = [];
  for (const escada of model.stairs ?? []) {
    const trecho = trechoVerticalDaEscada(model, escada);
    if (!trecho || cota <= trecho.partida || cota > trecho.chegada) continue;
    const pegada = contornoDaEscada(escada);
    if (pegada.length < 3) continue;
    const vao = recorteComum(pegada, [...anel]);
    if (vao.length >= 3 && Math.abs(polygonArea(vao)) > 0) saida.push(vao);
  }
  return saida;
}

/**
 * Um PRISMA da escada: quatro cantos em planta, base no piso e uma cota de topo
 * por canto.
 *
 * Na escada, cada fatia é um DEGRAU (topo plano: as quatro cotas iguais). Na
 * rampa, cada fatia é um TRECHO do percurso (topo inclinado: a cota sobe ao
 * longo do caminho). Nos dois casos o sólido é CONVEXO, e é isso que as vistas
 * exploram — a silhueta de um prisma convexo em qualquer direção é o fecho
 * convexo dos oito cantos projetados, sem caso especial.
 */
export interface FatiaDaEscada {
  indice: number;
  /** Cantos em planta, em ordem de anel. */
  cantos: Point[];
  /** Cota do topo em cada canto, relativa ao piso do pavimento. Mesma ordem. */
  cotasMm: number[];
}

/** A cota do percurso a `u` mm do início, relativa ao piso. Só a rampa a usa. */
function cotaNoPercurso(desnivelMm: number, comprimentoMm: number, u: number): number {
  if (comprimentoMm <= 0) return 0;
  return (desnivelMm * Math.max(0, Math.min(comprimentoMm, u))) / comprimentoMm;
}

/**
 * FONTE ÚNICA dos sólidos da escada — a elevação, o corte e o 3D partem daqui.
 *
 * A escada sólida é a união de `n − 1` caixas: o degrau `i` ocupa o trecho entre
 * o espelho `i` e o `i + 1`, do piso até a cota do topo do espelho `i`. O último
 * espelho não tem caixa própria: o topo dele É o piso de cima.
 *
 * A rampa é um prisma por trecho do eixo, com os cantos vindos das bordas
 * mitradas (`bordasDaEscada`) — no patamar em L os dois trechos dividem o
 * vértice mitrado, então a união fecha sem fresta e sem sobra.
 */
export function fatiasDaEscada(model: BlueprintModel, escada: Escada): FatiaDaEscada[] {
  const m = medirEscada(model, escada);

  if (escada.tipo === 'RAMPA' && m.patamares.length > 0) {
    // Com patamar (16/12/2026): cada lance é um prisma inclinado entre as transversais das pontas (dentro de um lance
    // não há vértice — todo vértice interno é patamar), e cada patamar, o fecho plano das bordas, como na escada.
    const saida: FatiaDaEscada[] = [];
    let cota = 0;
    m.lances.forEach((l, i) => {
      if (l.fimMm > l.inicioMm) {
        const [a0, b0] = ladosNoEixo(escada, l.inicioMm);
        const [a1, b1] = ladosNoEixo(escada, l.fimMm);
        saida.push({ indice: saida.length, cantos: [a0, a1, b1, b0], cotasMm: [cota, cota + l.alturaMm, cota + l.alturaMm, cota] });
      }
      cota += l.alturaMm;
      const p = m.patamares[i];
      if (p) {
        const cantos = fechoHorario(bordasEntre(escada, p.inicioMm, p.fimMm));
        saida.push({ indice: saida.length, cantos, cotasMm: cantos.map(() => p.cotaMm) });
      }
    });
    return saida;
  }

  if (escada.tipo === 'RAMPA') {
    const { esquerda, direita } = bordasDaEscada(escada);
    if (esquerda.length < 2) return [];
    const saida: FatiaDaEscada[] = [];
    let u = 0;
    for (let k = 0; k + 1 < escada.pontos.length; k++) {
      const trecho = Math.hypot(
        escada.pontos[k + 1].x - escada.pontos[k].x,
        escada.pontos[k + 1].y - escada.pontos[k].y,
      );
      const cotaA = cotaNoPercurso(m.desnivelMm, m.comprimentoMm, u);
      const cotaB = cotaNoPercurso(m.desnivelMm, m.comprimentoMm, u + trecho);
      saida.push({
        indice: k,
        cantos: [esquerda[k], esquerda[k + 1], direita[k + 1], direita[k]],
        cotasMm: [cotaA, cotaB, cotaB, cotaA],
      });
      u += trecho;
    }
    return saida;
  }

  const degraus = degrausDaEscada(model, escada);
  // O último espelho de cada lance: dele até o 1º do lance seguinte, a fatia é o PATAMAR.
  let ultimoDoLance = -1;
  const fimDoLance = new Set<number>();
  for (const l of m.lances) {
    ultimoDoLance += l.degraus;
    fimDoLance.add(ultimoDoLance);
  }
  const saida: FatiaDaEscada[] = [];
  for (let i = 0; i + 1 < degraus.length; i++) {
    const de = degraus[i];
    const ate = degraus[i + 1];
    if (fimDoLance.has(i) && m.patamares.length > 0) {
      // PATAMAR: o fecho convexo das bordas entre os dois espelhos, com as mitras dos vértices do meio. Na dobra de 90°
      // (L) é o quadrado da largura; no U, o retângulo que junta os dois lances. Convexo, em anel horário: as vistas e o
      // IFC o tratam como mais um degrau, só que mais comprido.
      const cantos = fechoHorario(bordasEntre(escada, de.uMm, ate.uMm));
      saida.push({ indice: i, cantos, cotasMm: cantos.map(() => de.cotaMm) });
      continue;
    }
    saida.push({
      indice: i,
      cantos: [de.a, ate.a, ate.b, de.b],
      cotasMm: [de.cotaMm, de.cotaMm, de.cotaMm, de.cotaMm],
    });
  }
  // A CHEGADA LIVRE (0.135.0, piso por Blondel): do último espelho ao fim do eixo, o plano na cota de cima — senão o
  // furo da laje (a pegada inteira) deixaria um buraco onde a escada já chegou. Pela conta de sempre o último espelho
  // fica no fim do eixo e não há chegada livre.
  const ultimo = degraus[degraus.length - 1];
  if (ultimo && m.comprimentoMm - ultimo.uMm > 1) {
    const cantos = fechoHorario(bordasEntre(escada, ultimo.uMm, m.comprimentoMm));
    saida.push({ indice: saida.length, cantos, cotasMm: cantos.map(() => ultimo.cotaMm) });
  }
  return saida;
}

/** As bordas da escada entre `u0` e `u1` do eixo: as duas pontas transversais e as mitras dos vértices no meio. */
function bordasEntre(escada: Escada, u0: number, u1: number): Point[] {
  const saida = [...ladosNoEixo(escada, u0), ...ladosNoEixo(escada, u1)];
  const { esquerda, direita } = bordasDaEscada(escada);
  if (esquerda.length === escada.pontos.length) {
    let u = 0;
    for (let k = 1; k + 1 < escada.pontos.length; k++) {
      u += Math.hypot(escada.pontos[k].x - escada.pontos[k - 1].x, escada.pontos[k].y - escada.pontos[k - 1].y);
      if (u > u0 && u < u1) saida.push(esquerda[k], direita[k]);
    }
  }
  return saida;
}

/** Os dois lados da escada na transversal a `u` mm do eixo: [esquerda (+n), direita (−n)], em mm inteiro. */
function ladosNoEixo(escada: Escada, u: number): [Point, Point] {
  const meia = escada.larguraMm / 2;
  const { p, dir } = noPercurso(escada.pontos, u);
  const n = { x: -dir.y, y: dir.x };
  return [point(roundToMm(p.x + n.x * meia), roundToMm(p.y + n.y * meia)), point(roundToMm(p.x - n.x * meia), roundToMm(p.y - n.y * meia))];
}
