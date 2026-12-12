/**
 * Cotas da planta.
 *
 * ─── O QUE COTAR É A DECISÃO, NÃO COMO DESENHAR ─────────────────────────────
 *
 * Cotar tudo é o mesmo que não cotar: a folha vira ilegível e ninguém confere.
 * A convenção de planta baixa resolve isso com CADEIAS: uma linha de cota
 * externa por direção, quebrada nos eixos de parede, mais a cota TOTAL por fora
 * dela. Quem lê soma a cadeia e confere contra o total — se não fecha, o desenho
 * está errado, e isso aparece sem precisar de ferramenta nenhuma.
 *
 * ─── DE ONDE CADA COTA É MEDIDA ─────────────────────────────────────────────
 *
 * Até 24/08/2026 tudo saía do EIXO das paredes, porque é o eixo que o kernel
 * conhece — e a legenda declarava isso. Funcionava no papel e não era o que a
 * prancha de arquitetura faz nem o que se confere com a trena. A régua passou a
 * ser a do desenho técnico:
 *
 *   extremos do lado  → face EXTERNA
 *   divisória interna → EIXO
 *   cota de ambiente  → face INTERNA
 *
 * A razão do aviso antigo continua valendo, e por isso `AVISO_COTA_POR_FACE`
 * existe: cota sem dizer de onde é medida é cota que engana.
 *
 * ─── UMA FONTE PARA OS TRÊS DESTINOS ────────────────────────────────────────
 *
 * Canvas, PDF/SVG e DXF consomem as MESMAS cadeias, e a conversão local→mundo
 * mora só em `pontoDaCota`. Cota que diverge entre a tela, o papel e o arquivo
 * do CAD é pior que cota nenhuma — e divergiria no dia em que um dos três
 * fizesse a conta sozinho.
 */

import type { BlueprintModel, Boundary, Level, Point, Space, Wall } from './blueprintKernel';
import { anelDoTerreno, faixasRestritas, medirTerreno } from './blueprintTerreno';
import { FICHA_DO_PONTO_HIDRAULICO } from './blueprintHidraulica';
import {
  areCollinear,
  contornoExternoDoNivel,
  pointInPolygon,
  projecaoNoSegmento,
  SENO_MINIMO_MITRA,
  signedArea,
} from './blueprintKernel';

export interface SegmentoDeCota {
  /**
   * Este trecho é um VÃO (porta/janela), não parede.
   *
   * Só a cadeia de aberturas preenche. Serve ao renderizador, que dá destaque
   * ao vão — numa cadeia de esquadria o que se procura é onde estão os vãos, e
   * sem distinção eles se perdem no meio dos trechos de parede.
   */
  vao?: boolean;
  /** Posição inicial e final ao longo do eixo cotado, em mm reais. */
  de: number;
  ate: number;
  /** Rótulo já formatado, em metros — a convenção brasileira em planta baixa. */
  rotulo: string;
}

/**
 * Metros com dois decimais e vírgula. `4000` → `"4,00"`.
 *
 * Arredonda METADE PARA CIMA à mão, e não por `toFixed`. Em ponto flutuante
 * 0,075 é guardado como 0,07499999…, e `toFixed(2)` devolve "0,07" — meio
 * centímetro a menos numa cota, sem aviso. É a mesma convenção do `roundToMm`
 * do kernel; divergir dela faria a cota discordar do quantitativo.
 */
export function rotuloDeCota(mm: number): string {
  const cm = Math.sign(mm) * Math.round(Math.abs(mm) / 10);
  return (cm / 100).toFixed(2).replace('.', ',');
}

// ─────────────────────────────────────────────────────────────────────────────
// CADEIAS POR LADO — a convenção de prancha
//
// A cadeia global por eixo (acima) junta TODAS as coordenadas do modelo numa
// linha só. Numa planta em L isso produz uma cadeia que não corresponde a
// nenhum lado real da edificação, e cota tudo pelo eixo.
//
// Aqui a cadeia é por LADO do contorno externo, com a régua que o usuário pediu
// em 24/08/2026:
//
//   extremos do lado  → face EXTERNA
//   divisória interna → EIXO
//   cota de ambiente  → face INTERNA a face INTERNA
//
// A cadeia parcial é a do pedido, literal: "dos dois ambientes da extremidade
// uma cota começando na face externa e a outra terminando no eixo do ambiente
// do centro".
// ─────────────────────────────────────────────────────────────────────────────

/** Um lado do contorno: trecho reto, com os vértices que caem no meio dele. */
export interface LadoDoContorno {
  a: Point;
  b: Point;
  /**
   * Vértices colineares entre `a` e `b`, em ordem.
   *
   * NÃO são ruído a limpar: cada um é onde uma divisória encosta na fachada, e
   * é exatamente onde a cadeia parcial quebra.
   */
  intermediarios: Point[];
}

export interface CadeiasDoLado {
  lado: LadoDoContorno;
  /** Comprimento de EIXO do lado, em mm. */
  comprimentoMm: number;
  /** Face externa a face externa. */
  total: SegmentoDeCota;
  /** Face externa → eixo → … → face externa. */
  parcial: SegmentoDeCota[];
  /** Uma por ambiente ao longo do lado, de face interna a face interna. */
  internas: SegmentoDeCota[];
  /**
   * A cadeia de ESQUADRIAS: os vãos deste lado e os trechos de parede entre
   * eles, particionando o lado inteiro.
   *
   * Cadeia PRÓPRIA, e não misturada à da estrutura. A razão estava escrita
   * neste módulo desde o começo — "cotar vão de porta na mesma cadeia da
   * estrutura dobra o número de segmentos" —, e ela vale contra MISTURAR, não
   * contra existir: na prancha a esquadria tem a sua linha, mais perto do
   * desenho.
   *
   * Vazia quando o lado não tem abertura, e aí o renderizador não gasta linha.
   */
  aberturas: SegmentoDeCota[];
  /**
   * Onde está o OBJETO cotado, medido do eixo do lado para fora, em mm: a meia espessura da parede mais grossa do
   * lado (07/10/2026). O contorno corre pelo EIXO, mas a linha de chamada nasce na FACE — senão ela entra na parede.
   */
  faceExternaMm: number;
  /**
   * C12 (10/10/2026): até onde as PEÇAS do lado de fora (condensadora, reserva, bomba de recalque…)
   * avançam, medido do eixo do lado para fora, em mm; 0 quando não há. A cadeia de cotas daquele lado
   * vai além disto — antes passava por cima da condensadora encostada na fachada.
   */
  pecasForaMm: number;
}

/** Até quantos mm da fachada uma peça de fora ainda empurra a cadeia de cotas. */
const ALCANCE_DAS_PECAS_DE_FORA_MM = 2500;

/**
 * C12: o avanço das peças de fora do lado — terminais com ficha de medidas (equipamentos) e
 * componentes —, do eixo do lado até a borda mais afastada, pela meia diagonal da peça.
 */
export function pecasForaDoLado(model: BlueprintModel, level: Level, lado: LadoDoContorno): number {
  const { ux, uy, nx, ny } = referencialDoLado(lado);
  const comp = Math.hypot(lado.b.x - lado.a.x, lado.b.y - lado.a.y);
  const pecas: { p: Point; larg: number; prof: number }[] = [];
  for (const t of model.terminais ?? []) {
    if (t.levelId !== level.id || !t.tipoHidraulico) continue;
    const m = FICHA_DO_PONTO_HIDRAULICO[t.tipoHidraulico]?.medidasMm;
    const larg = t.larguraMm ?? m?.larguraMm ?? 0;
    const prof = t.profundidadeMm ?? m?.profundidadeMm ?? 0;
    if (larg > 0 && prof > 0) pecas.push({ p: t.at, larg, prof });
  }
  for (const c of model.componentes ?? []) if (c.levelId === level.id) pecas.push({ p: c.at, larg: c.larguraMm, prof: c.profundidadeMm });
  let alcance = 0;
  for (const { p, larg, prof } of pecas) {
    const r = Math.hypot(larg, prof) / 2;
    const dx = p.x - lado.a.x;
    const dy = p.y - lado.a.y;
    const ao = dx * ux + dy * uy;
    const fora = dx * nx + dy * ny;
    if (ao < -r || ao > comp + r || fora <= 0 || fora - r > ALCANCE_DAS_PECAS_DE_FORA_MM) continue;
    alcance = Math.max(alcance, fora + r);
  }
  return Math.round(alcance);
}

/**
 * O anel sem as PONTAS de largura zero: o vértice em que o contorno vai e VOLTA pela mesma reta (p → q → r colineares,
 * com r para trás) e o vértice repetido. Acontece no desenho importado (DXF) e na unidade recortada do prédio: sem
 * limpar, a volta entra no lado como "intermediário" FORA dele, e a cadeia parcial sai com cota negativa (−1,55 na
 * planta do Garden, 12/12/2026).
 */
function semPontas(anel: Point[]): Point[] {
  const pts = [...anel];
  let mudou = true;
  while (mudou && pts.length >= 3) {
    mudou = false;
    for (let i = 0; i < pts.length && pts.length >= 3; i++) {
      const p = pts[(i + pts.length - 1) % pts.length];
      const q = pts[i];
      const r = pts[(i + 1) % pts.length];
      const repetido = Math.abs(q.x - p.x) < 1 && Math.abs(q.y - p.y) < 1;
      const cross = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
      const volta = Math.abs(cross) < 1 && (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y) < 0;
      if (repetido || volta) {
        pts.splice(i, 1);
        mudou = true;
        i--;
      }
    }
  }
  return pts;
}

/** Funde arestas colineares consecutivas do anel em lados. */
export function ladosDoContorno(anelOriginal: Point[]): LadoDoContorno[] {
  const anel = semPontas(anelOriginal);
  const n = anel.length;
  if (n < 3) return [];

  const mesmaDirecao = (p: Point, q: Point, r: Point) => {
    const cross = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
    return Math.abs(cross) < 1; // mm² — o kernel trabalha em mm inteiro
  };

  // Começa num vértice que seja CANTO de verdade, senão um lado seria cortado
  // ao meio só porque o anel começou no meio dele.
  let inicio = 0;
  for (let i = 0; i < n; i++) {
    const p = anel[(i + n - 1) % n];
    const c = anel[i];
    const q = anel[(i + 1) % n];
    if (!mesmaDirecao(p, c, q)) {
      inicio = i;
      break;
    }
  }

  const lados: LadoDoContorno[] = [];
  let a = anel[inicio];
  let intermediarios: Point[] = [];

  for (let k = 1; k <= n; k++) {
    const atual = anel[(inicio + k) % n];
    const proximo = anel[(inicio + k + 1) % n];
    if (mesmaDirecao(a, atual, proximo) && k < n) {
      intermediarios.push(atual);
      continue;
    }
    lados.push({ a, b: atual, intermediarios });
    a = atual;
    intermediarios = [];
  }

  return lados;
}

/**
 * RECUO até a face da parede que fecha o lado em `p`, ao longo do lado.
 *
 * ⚠️ Não é "meia espessura da vizinha": é `(t/2) / sen(θ)`. Num canto reto os
 * dois coincidem, mas num lado oblíquo a face é atravessada mais longe. Sem o
 * fator, a cadeia divergiria da medida por parede (`recuoAteFace`, no kernel) —
 * e dois números diferentes para a mesma distância é o defeito que este módulo
 * inteiro existe para não ter.
 */
function recuoDoCanto(walls: Wall[], p: Point, ux: number, uy: number): number {
  let maior = 0;
  for (const w of walls) {
    // ENCOSTA PELA PONTA **OU PELO CORPO**.
    //
    // Antes só casava ponta exata, e isso é cego para a parede que CRUZA o
    // canto em vez de terminar nele — o caso comum num grid de cômodos e em
    // toda junção em T. O recuo saía zero, e a cota interna devolvia a medida
    // de EIXO A EIXO no lugar da de face a face: 3,00 onde o cômodo tem 2,80.
    //
    // É a mesma régua que `recuoAteFace` usa no kernel, e as duas medem a mesma
    // coisa por caminhos diferentes — divergir era o defeito.
    const proj = projecaoNoSegmento(p, w.a, w.b);
    if (!proj || proj.distanciaMm > w.thicknessMm / 2) continue;
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const comp = Math.hypot(dx, dy);
    if (comp === 0) continue;
    // Paralela ao lado é a própria fachada — não é a que fecha o canto.
    const sen = Math.abs(ux * (dy / comp) - uy * (dx / comp));
    // A MESMA régua do kernel (`SENO_MINIMO_MITRA`): rasante não fecha canto.
    // Duplicar o número aqui era o começo da divergência que este módulo existe
    // para não ter.
    if (sen < SENO_MINIMO_MITRA) continue;
    const recuo = w.thicknessMm / 2 / sen;
    if (recuo > maior) maior = recuo;
  }
  return maior;
}

/**
 * As três cadeias de um lado, em coordenada LOCAL ao lado.
 *
 * `de`/`ate` são medidos ao longo da direção do lado, a partir do canto de
 * eixo `lado.a`. Um valor negativo é o quanto a face externa avança para fora
 * do canto — é assim que a cota total fica maior que o eixo.
 *
 * Coordenada local, e não X/Y, é o que faz LADO OBLÍQUO funcionar sem caso
 * especial: a cadeia é unidimensional ao longo do lado, e quem gira o texto é o
 * renderizador.
 */
export function cadeiasDoLado(
  model: BlueprintModel,
  level: Level,
  lado: LadoDoContorno,
): CadeiasDoLado | null {
  const paredes = model.walls.filter((w) => w.levelId === level.id);
  const dx = lado.b.x - lado.a.x;
  const dy = lado.b.y - lado.a.y;
  const comprimentoMm = Math.hypot(dx, dy);
  if (comprimentoMm < 1) return null;
  const ux = dx / comprimentoMm;
  const uy = dy / comprimentoMm;

  /** Posição de um ponto do anel na régua do lado. */
  const t = (p: Point) => (p.x - lado.a.x) * ux + (p.y - lado.a.y) * uy;

  // Quanto a face externa avança além do canto de eixo: meia espessura da
  // parede que fecha aquele canto.
  const avancoInicio = recuoDoCanto(paredes, lado.a, ux, uy);
  const avancoFim = recuoDoCanto(paredes, lado.b, ux, uy);

  const inicioExterno = -avancoInicio;
  const fimExterno = comprimentoMm + avancoFim;

  const total: SegmentoDeCota = {
    de: inicioExterno,
    ate: fimExterno,
    rotulo: rotuloDeCota(fimExterno - inicioExterno),
  };

  // Eixos das divisórias que encostam neste lado, em ordem.
  const eixos = lado.intermediarios.map(t).sort((x, y) => x - y);

  // PARCIAL: face externa → eixo → … → face externa.
  const pontosParcial = [inicioExterno, ...eixos, fimExterno];
  const parcial: SegmentoDeCota[] = pontosParcial.slice(0, -1).map((de, i) => ({
    de,
    ate: pontosParcial[i + 1],
    rotulo: rotuloDeCota(pontosParcial[i + 1] - de),
  }));

  // INTERNAS: face interna a face interna, ambiente a ambiente.
  //
  // No extremo, a face interna recua meia espessura da parede que fecha o
  // canto; numa divisória, recua meia espessura DELA para cada lado.
  const meiaDivisoria = lado.intermediarios.map((p) => recuoDoCanto(paredes, p, ux, uy));
  const internas: SegmentoDeCota[] = [];
  let cursor = avancoInicio; // face interna do canto inicial
  for (let i = 0; i < eixos.length; i++) {
    const ate = eixos[i] - meiaDivisoria[i];
    if (ate > cursor) internas.push({ de: cursor, ate, rotulo: rotuloDeCota(ate - cursor) });
    cursor = eixos[i] + meiaDivisoria[i];
  }
  const ultimo = comprimentoMm - avancoFim;
  if (ultimo > cursor) {
    internas.push({ de: cursor, ate: ultimo, rotulo: rotuloDeCota(ultimo - cursor) });
  }

  // ── ABERTURAS: os vãos deste lado, e a parede entre eles ────────────────
  //
  // A abertura mora numa PAREDE (`wallId` + `offsetMm` + `widthMm`), não no
  // lado. As duas bordas do vão vão para a régua do lado por projeção — o que
  // resolve de graça a parede desenhada no sentido contrário ao do lado, que
  // daria offset "de trás para frente" se fosse lido cru.
  const vaos: { de: number; ate: number }[] = [];
  for (const o of model.openings) {
    const w = paredes.find((x) => x.id === o.wallId);
    if (!w) continue;
    // Só as aberturas de paredes que compõem ESTE lado.
    if (!areCollinear(lado.a, lado.b, w.a) || !areCollinear(lado.a, lado.b, w.b)) continue;

    const comp = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (comp === 0) continue;
    const wx = (w.b.x - w.a.x) / comp;
    const wy = (w.b.y - w.a.y) / comp;

    const borda = (d: number) => t({ x: w.a.x + wx * d, y: w.a.y + wy * d } as Point);
    const t1 = borda(o.offsetMm);
    const t2 = borda(o.offsetMm + o.widthMm);
    const de = Math.min(t1, t2);
    const ate = Math.max(t1, t2);
    // Fora do trecho do lado: é abertura de outra parede colinear, adiante.
    if (ate < 0 || de > comprimentoMm) continue;
    vaos.push({ de, ate });
  }
  vaos.sort((a, b) => a.de - b.de);

  const aberturas: SegmentoDeCota[] = [];
  if (vaos.length > 0) {
    // Particiona o lado inteiro, do mesmo extremo da parcial: assim a cadeia de
    // esquadria FECHA contra o total, e quem soma na mão confere as duas.
    let cursor = inicioExterno;
    for (const v of vaos) {
      if (v.de > cursor) {
        aberturas.push({ de: cursor, ate: v.de, rotulo: rotuloDeCota(v.de - cursor) });
      }
      aberturas.push({ de: v.de, ate: v.ate, rotulo: rotuloDeCota(v.ate - v.de), vao: true });
      cursor = v.ate;
    }
    if (fimExterno > cursor) {
      aberturas.push({ de: cursor, ate: fimExterno, rotulo: rotuloDeCota(fimExterno - cursor) });
    }
  }

  // A FACE do lado: a meia espessura da parede mais grossa que corre SOBRE ele (as duas pontas na reta do lado e
  // algum trecho dentro dele).
  let faceExternaMm = 0;
  for (const w of paredes) {
    if (!areCollinear(lado.a, lado.b, w.a) || !areCollinear(lado.a, lado.b, w.b)) continue;
    const ta = t(w.a);
    const tb = t(w.b);
    if (Math.max(ta, tb) <= 0 || Math.min(ta, tb) >= comprimentoMm) continue;
    faceExternaMm = Math.max(faceExternaMm, w.thicknessMm / 2);
  }

  return { lado, comprimentoMm, total, parcial, internas, aberturas, faceExternaMm, pecasForaMm: pecasForaDoLado(model, level, lado) };
}

/** Todas as cadeias de todos os lados do nível. */
export function cadeiasPorLado(model: BlueprintModel, level: Level): CadeiasDoLado[] {
  return contornoExternoDoNivel(model, level)
    .flatMap((anel) => ladosDoContorno(anel))
    .map((lado) => cadeiasDoLado(model, level, lado))
    .filter((c): c is CadeiasDoLado => c !== null);
}

/**
 * A cadeia parcial fecha contra o total?
 *
 * Mesma conferência que quem lê a planta faz somando os números na mão — e é
 * ela que transforma desenho errado em erro, em vez de folha impressa.
 */
export function parcialFecha(c: CadeiasDoLado): boolean {
  const soma = c.parcial.reduce((s, seg) => s + (seg.ate - seg.de), 0);
  return Math.abs(soma - (c.total.ate - c.total.de)) < 1;
}

export const AVISO_COTA_POR_FACE =
  'Cotas: total e parciais pela FACE EXTERNA nos extremos e pelo EIXO nas ' +
  'divisórias; cota de ambiente pela FACE INTERNA.';

/**
 * Referencial de um lado: direção ao longo e normal para FORA.
 *
 * ⚠️ A normal para fora depende do SENTIDO DE GIRO do anel, e a garantia mora
 * em `canonicalizeRing` (kernel), que força anti-horário. Num anel
 * anti-horário o interior fica à ESQUERDA de cada aresta dirigida, logo o
 * exterior fica à direita — e a normal para fora é `(uy, −ux)`.
 *
 * Se algum dia o contorno deixar de vir anti-horário, a cota inteira sai
 * desenhada POR DENTRO da planta. É o tipo de defeito que passa em teste de
 * unidade (os números continuam certos) e salta aos olhos no print — por isso
 * há um teste de invariante, e não só de valor.
 */
export function referencialDoLado(lado: LadoDoContorno): {
  ux: number;
  uy: number;
  /** Normal unitária apontando para FORA da edificação. */
  nx: number;
  ny: number;
} {
  const dx = lado.b.x - lado.a.x;
  const dy = lado.b.y - lado.a.y;
  const comp = Math.hypot(dx, dy) || 1;
  const ux = dx / comp;
  const uy = dy / comp;
  return { ux, uy, nx: uy, ny: -ux };
}

/**
 * Ponto do mundo de uma posição na régua do lado, já afastado para fora.
 *
 * É a única conversão local→mundo do módulo, e os TRÊS renderizadores (canvas,
 * PDF/SVG e DXF) passam por ela. Cota que diverge entre a tela e o CAD é pior
 * que cota nenhuma — e divergiria no dia em que um deles fizesse a conta
 * sozinho.
 */
export function pontoDaCota(
  lado: LadoDoContorno,
  t: number,
  afastamentoMm: number,
): { x: number; y: number } {
  const { ux, uy, nx, ny } = referencialDoLado(lado);
  return {
    x: lado.a.x + ux * t + nx * afastamentoMm,
    y: lado.a.y + uy * t + ny * afastamentoMm,
  };
}

/**
 * Afastamento de cada linha de cota, em mm REAIS do modelo.
 *
 * A ordem é a da prancha: o que descreve o miolo fica perto do desenho, o que
 * descreve o todo fica por fora. Quem converte para papel/tela é o
 * renderizador, que aplica a própria escala.
 */
export const AFASTAMENTO_COTA = {
  /** Esquadria é o que se lê junto do desenho — fica na linha mais interna. */
  aberturas: 1,
  internas: 2,
  parcial: 3,
  total: 4,
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// LINHAS DE CHAMADA (07/10/2026)
//
// *"veja que o início e fim das cotas encostam aonde inicia e termina a medida"* — na prancha de referência cada
// quebra da cadeia tem uma linha de chamada: nasce PERTO do objeto (com uma pequena folga, para não se confundir
// com ele), atravessa as linhas de cota e passa um pouco além da última que a usa. O tique a 45° fica no cruzamento.
//
// A MESMA regra nas três saídas — tela, PDF/SVG e DXF —, cada uma na sua unidade (px de tela, mm de papel, mm
// reais). As medidas abaixo são convenção GRÁFICA (não mudam nenhum número do projeto).
// ─────────────────────────────────────────────────────────────────────────────

export const LINHA_DE_CHAMADA = {
  /** Folga entre o objeto e o início da chamada. */
  folgaTelaPx: 4,
  folgaPapelMm: 1,
  /** Quanto a chamada passa além da linha de cota mais externa que a usa. */
  ultrapassaTelaPx: 4,
  ultrapassaPapelMm: 1.5,
} as const;

/** Uma linha de chamada de um lado: a posição na régua dele e a linha de cota mais externa que quebra ali. */
export interface ChamadaDeCota {
  t: number;
  nivel: number;
}

/** Abaixo disto (mm) duas quebras são o mesmo ponto — uma chamada só. */
const MESMA_CHAMADA_MM = 1;

/**
 * As linhas de chamada de UM lado: uma por ponto de quebra de qualquer das cadeias dele (início e fim de cada
 * trecho), cada uma indo até a cadeia mais externa que quebra ali. Pontos a menos de 1 mm viram um só.
 */
export function chamadasDoLado(
  cadeias: readonly { segmentos: readonly { de: number; ate: number }[]; nivel: number }[],
): ChamadaDeCota[] {
  const pontos: ChamadaDeCota[] = [];
  for (const c of cadeias) for (const s of c.segmentos) for (const t of [s.de, s.ate]) pontos.push({ t, nivel: c.nivel });
  pontos.sort((x, y) => x.t - y.t);
  const saida: ChamadaDeCota[] = [];
  for (const p of pontos) {
    const ultima = saida[saida.length - 1];
    if (ultima && p.t - ultima.t < MESMA_CHAMADA_MM) ultima.nivel = Math.max(ultima.nivel, p.nivel);
    else saida.push({ ...p });
  }
  return saida;
}

/**
 * Cadeias de TODOS os níveis do modelo.
 *
 * A exportação (PDF/SVG e DXF) desenha o modelo inteiro e não tem noção de
 * nível — era por isso que a cadeia antiga era do modelo, não do nível. Este
 * atalho preserva esse contrato sem obrigar cada renderizador a percorrer
 * níveis por conta própria.
 */
export function cadeiasDoModelo(model: BlueprintModel): CadeiasDoLado[] {
  return model.levels.flatMap((nivel) => cadeiasPorLado(model, nivel));
}

/** O que existe de cada lado de uma parede. */
export interface AmbientesNaParede {
  /** Normal unitária do eixo. Define qual lado é o "positivo". */
  normal: Point;
  /** Há ambiente derivado do lado positivo da normal? */
  positivo: boolean;
  /** E do lado negativo? */
  negativo: boolean;
}

/**
 * De que lados desta parede há AMBIENTE, em coordenadas do modelo.
 *
 * ─── POR QUE ISTO PRECISA EXISTIR ───────────────────────────────────────────
 *
 * A cota de face interna ("int. 2,70 m") era jogada para o lado OPOSTO ao da
 * cota de eixo, e o lado da cota de eixo é escolhido por uma normal normalizada
 * pela direção da TELA — para o rótulo não depender do sentido em que a parede
 * foi desenhada. A consequência estava escrita no código como limitação aceita:
 * o lado oposto não é necessariamente o interior.
 *
 * Num retângulo isso erra em DUAS das quatro paredes, e na tela o número interno
 * aparece por fora enquanto o da parede vizinha aparece por dentro. Lido junto,
 * parece que as duas medidas foram trocadas.
 *
 * ⚠️ **Saber só "para onde é o dentro" não basta**, e essa foi a primeira
 * tentativa: numa DIVISÓRIA os dois lados são dentro, ela devolvia `null`, e o
 * lado voltava a ser o da tela. Numa planta real a maioria das paredes é
 * divisória — então a correção não alcançava justamente o caso comum, e um
 * cômodo continuava lendo o número de EIXO onde o vizinho lia o interno.
 *
 * Por isso a função devolve os FATOS dos dois lados, e quem desenha decide:
 * perímetro ganha interno para dentro e eixo para fora; divisória ganha o
 * interno repetido nos dois lados, e nenhum eixo — o eixo é o número "de fora",
 * e divisória não tem lado de fora.
 *
 * `null` só para parede degenerada.
 */
export function ambientesNaParede(spaces: Space[], wall: Wall): AmbientesNaParede | null {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const comp = Math.hypot(dx, dy);
  if (comp === 0) return null;

  // Normal unitária do eixo, e o passo que sai da faixa desenhada da parede.
  // `+1` mm além da meia espessura: em cima da face o teste de pertinência fica
  // na fronteira do polígono, e fronteira é onde predicado de ponto-em-polígono
  // não tem resposta estável.
  const normal = { x: -dy / comp, y: dx / comp };
  const passo = wall.thicknessMm / 2 + 1;
  const meio = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };

  const temAmbiente = (sinal: 1 | -1) => {
    const p = {
      x: Math.round(meio.x + normal.x * passo * sinal),
      y: Math.round(meio.y + normal.y * passo * sinal),
    };
    return spaces.some((s) => pointInPolygon(s.ring, p));
  };

  return { normal, positivo: temAmbiente(1), negativo: temAmbiente(-1) };
}

/**
 * Para que lado desta parede fica o AMBIENTE, quando há um só.
 *
 * `null` quando a pergunta não tem resposta única — parede entre dois ambientes
 * ou parede que não fecha nenhum. Quem precisa distinguir esses dois casos usa
 * `ambientesNaParede`, que devolve os fatos crus.
 */
export function normalParaODentro(spaces: Space[], wall: Wall): Point | null {
  const amb = ambientesNaParede(spaces, wall);
  if (!amb || amb.positivo === amb.negativo) return null;
  return amb.positivo ? amb.normal : { x: -amb.normal.x, y: -amb.normal.y };
}

/** Uma cota de AMBIENTE: um lado do cômodo, medido de face a face. */
export interface CotaDeAmbiente {
  spaceId: string;
  /** O lado do anel do ambiente. O renderizador usa `pontoDaCota` com ele. */
  lado: LadoDoContorno;
  /** Extremos na régua do lado, já recuados até as faces internas. */
  de: number;
  ate: number;
  rotulo: string;
  /**
   * Meia espessura da parede que FORMA este lado, em mm.
   *
   * O anel do ambiente corre pelo EIXO das paredes, e a parede ocupa metade da
   * espessura para cada lado dele. Sem descontar isto, uma cota afastada "um
   * tanto para dentro" ainda cai DENTRO DA FAIXA DA PAREDE — que foi o que o
   * usuário viu no print de 28/08/2026: "não faz o menor sentido cotas dentro
   * da parede".
   *
   * Vai daqui, e não do renderizador, porque é geometria do modelo: o
   * renderizador só sabe de pixels, e a folga em pixel tem de ser SOMADA a esta,
   * não substituí-la.
   */
  meiaEspessuraMm: number;
}

/**
 * A medida de cada AMBIENTE, cada cota RENTE À PAREDE QUE ELA MEDE.
 *
 * ─── AS TRÊS REGRAS, E POR QUE AS TRÊS JUNTAS ───────────────────────────────
 *
 * Custou três tentativas até as três condições ficarem claras, cada uma vinda de
 * um print do usuário em 28/08/2026:
 *
 * 1. **Rente à parede medida.** Uma cadeia desenhada numa linha só, longe das
 *    paredes que a quebram, MENTE sobre a parede em que está desenhada: num
 *    ambiente em "L" a cadeia vertical caía na fachada direita, que é inteiriça,
 *    mostrando ali uma quebra que só existe do outro lado do cômodo.
 * 2. **Sem repetir a parede comum.** Cotar toda aresta de todo ambiente fazia a
 *    parede entre dois cômodos sair cotada duas vezes, colada nos dois lados —
 *    "qual o sentido de termos 2,20 dos dois lados?".
 * 3. **Chegando à extremidade.** A cota tem de ir de canto a canto da parede,
 *    não parar antes.
 *
 * A regra que satisfaz as três: **uma cota por ARESTA do anel do ambiente**,
 * desenhada rente a ela, com duas exclusões — a aresta cuja parede já foi cotada
 * por outro cômodo, e a aresta que repetiria, na mesma direção, uma medida que
 * este mesmo cômodo já mostra.
 *
 * Num "L" isso dá exatamente a prancha: 9,70 rente à fachada de baixo, 5,67
 * rente à direita, 7,35 rente ao trecho de cima e 2,82 rente ao trecho de baixo
 * à esquerda — e as duas paredes do recorte cotadas uma vez, pela cozinha.
 * Somam: 2,20 + 0,15 + 7,35 = 9,70, e 2,82 + 0,15 + 2,70 = 5,67.
 *
 * Os cômodos são percorridos do MENOR para o maior: a parede compartilhada fica
 * com o cômodo pequeno, que tem menos arestas para se descrever. Ordem estável,
 * então dois carregamentos da mesma planta desenham a mesma coisa.
 */
/**
 * Em quais vértices do anel o cômodo CONTORNA a ponta de uma parede.
 *
 * Num canto comum o ambiente está por dentro, e a face interna RECUA meia
 * espessura — é a cota livre de sempre. Num canto REENTRANTE, o ambiente
 * contorna a quina por fora, e ali não há parede cruzando a linha de cota: a
 * parede segue na outra direção. Recuar naquele extremo faz a cota terminar no
 * vazio, antes do canto — foi o que o usuário circulou em 28/08/2026, depois de
 * repetir várias vezes que "a medida tem que ir ate o final, canto, extremidade".
 *
 * No reentrante a medida AVANÇA meia espessura, até a face externa da quina. É
 * também o que faz as parciais fecharem sem sobra: 2,35 + 7,35 = 9,70, em vez de
 * 2,20 + 7,35 + 0,15.
 *
 * O anel vem anti-horário do arranjo: giro à esquerda é canto comum, à direita é
 * reentrante.
 */
function verticesReentrantes(anel: Point[]): Set<string> {
  const n = anel.length;
  const fora = new Set<string>();
  if (n < 3) return fora;
  const horario = signedArea(anel) < 0;
  for (let i = 0; i < n; i++) {
    const a = anel[(i + n - 1) % n];
    const b = anel[i];
    const c = anel[(i + 1) % n];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross === 0) continue;
    if (horario ? cross > 0 : cross < 0) fora.add(`${b.x},${b.y}`);
  }
  return fora;
}

export function cotasDeAmbiente(model: BlueprintModel, level: Level): CotaDeAmbiente[] {
  const paredes = model.walls.filter((w) => w.levelId === level.id);

  interface Candidata {
    space: Space;
    lado: LadoDoContorno;
    de: number;
    ate: number;
    meiaEspessuraMm: number;
    /** Identifica o TRECHO de parede, para o mesmo pedaço não sair duas vezes. */
    trecho: string | null;
    /** Direção sem sinal + INTERVALO: lados opostos do mesmo trecho do cômodo. */
    grupo: string;
  }

  const candidatas: Candidata[] = [];

  for (const space of model.spaces) {
    if (space.levelId !== level.id) continue;
    const reentrantes = verticesReentrantes(space.ring);
    for (const lado of ladosDoContorno(space.ring)) {
      const dx = lado.b.x - lado.a.x;
      const dy = lado.b.y - lado.a.y;
      const comprimento = Math.hypot(dx, dy);
      if (comprimento < 1) continue;
      const ux = dx / comprimento;
      const uy = dy / comprimento;

      // Canto comum RECUA até a face interna; reentrante AVANÇA até a face
      // externa da quina, que é onde a parede de fato termina.
      const sinalA = reentrantes.has(`${lado.a.x},${lado.a.y}`) ? -1 : 1;
      const sinalB = reentrantes.has(`${lado.b.x},${lado.b.y}`) ? -1 : 1;
      const de = sinalA * recuoDoCanto(paredes, lado.a, ux, uy);
      const ate = comprimento - sinalB * recuoDoCanto(paredes, lado.b, ux, uy);
      if (ate <= de) continue;

      const meio = { x: lado.a.x + ux * ((de + ate) / 2), y: lado.a.y + uy * ((de + ate) / 2) } as Point;
      let formadora: Wall | null = null;
      let meiaEspessuraMm = 0;
      for (const w of paredes) {
        const wdx = w.b.x - w.a.x;
        const wdy = w.b.y - w.a.y;
        const wcomp = Math.hypot(wdx, wdy);
        if (wcomp === 0) continue;
        if (Math.abs(ux * (wdy / wcomp) - uy * (wdx / wcomp)) >= SENO_MINIMO_MITRA) continue;
        const proj = projecaoNoSegmento(meio, w.a, w.b);
        if (!proj || proj.distanciaMm > w.thicknessMm / 2) continue;
        if (w.thicknessMm / 2 > meiaEspessuraMm) {
          meiaEspessuraMm = w.thicknessMm / 2;
          formadora = w;
        }
      }

      let trecho: string | null = null;
      if (formadora) {
        const fdx = formadora.b.x - formadora.a.x;
        const fdy = formadora.b.y - formadora.a.y;
        const fcomp = Math.hypot(fdx, fdy) || 1;
        const emT = (p: Point) =>
          Math.round(((p.x - formadora!.a.x) * fdx + (p.y - formadora!.a.y) * fdy) / fcomp);
        const t0 = emT(lado.a);
        const t1 = emT(lado.b);
        trecho = `${formadora.id}|${Math.min(t0, t1)}|${Math.max(t0, t1)}`;
      }

      let nx = ux;
      let ny = uy;
      if (nx < -1e-9 || (Math.abs(nx) < 1e-9 && ny < 0)) {
        nx = -nx;
        ny = -ny;
      }
      // ⚠️ O GRUPO É A POSIÇÃO, NÃO A MEDIDA.
      //
      // Duas arestas só são redundantes quando são os lados OPOSTOS do mesmo
      // trecho do cômodo — mesma direção e mesmo intervalo. Aí uma delas basta,
      // e é o caso do retângulo, onde a mesma medida aparece nos dois lados.
      //
      // Agrupar pelo NÚMERO parecia equivalente e apagava cota de verdade: num
      // cômodo em "U", o trecho sob um dos recortes media 2,35 e o sob o outro
      // também — paredes diferentes, em lugares diferentes, e a segunda sumia
      // como se fosse repetição. Foi o que o usuário viu faltando em 28/08/2026.
      const t0 = Math.round(lado.a.x * nx + lado.a.y * ny);
      const t1 = Math.round(lado.b.x * nx + lado.b.y * ny);
      candidatas.push({
        space,
        lado,
        de,
        ate,
        meiaEspessuraMm,
        trecho,
        grupo: `${nx.toFixed(4)},${ny.toFixed(4)}|${Math.min(t0, t1)}|${Math.max(t0, t1)}`,
      });
    }
  }

  /** Quantos ambientes encostam em cada trecho de parede. 2 = parede comum. */
  const usos = new Map<string, number>();
  for (const c of candidatas) {
    if (c.trecho) usos.set(c.trecho, (usos.get(c.trecho) ?? 0) + 1);
  }

  const saida: CotaDeAmbiente[] = [];
  const trechosUsados = new Set<string>();
  const espacos = [...new Set(candidatas.map((c) => c.space))].sort((a, b) =>
    a.areaMm2 !== b.areaMm2 ? a.areaMm2 - b.areaMm2 : a.id.localeCompare(b.id),
  );

  for (const space of espacos) {
    const minhas = candidatas.filter((c) => c.space === space);
    const porGrupo = new Map<string, Candidata[]>();
    for (const c of minhas) {
      const lista = porGrupo.get(c.grupo);
      if (lista) lista.push(c);
      else porGrupo.set(c.grupo, [c]);
    }

    for (const lista of porGrupo.values()) {
      // ⚠️ ENTRE ARESTAS EQUIVALENTES, FICA COM A EXCLUSIVA.
      //
      // Num cômodo retangular a mesma medida aparece nas duas paredes opostas, e
      // só uma delas é desenhada. Se a escolhida for a parede COMUM com o
      // vizinho, o vizinho perde aquele trecho — e a descrição dele fica
      // incompleta, sem nada no lugar. Ficando com a exclusiva, a parede comum
      // sobra para quem precisa dela, e nenhuma parede é cotada duas vezes.
      const ordenada = [...lista].sort((a, b) => {
        const ea = a.trecho ? (usos.get(a.trecho) ?? 1) : 1;
        const eb = b.trecho ? (usos.get(b.trecho) ?? 1) : 1;
        return ea !== eb ? ea - eb : (a.trecho ?? '').localeCompare(b.trecho ?? '');
      });
      const escolhida = ordenada.find((c) => !c.trecho || !trechosUsados.has(c.trecho));
      if (!escolhida) continue;
      if (escolhida.trecho) trechosUsados.add(escolhida.trecho);
      saida.push({
        spaceId: space.id,
        lado: escolhida.lado,
        de: escolhida.de,
        ate: escolhida.ate,
        rotulo: rotuloDeCota(escolhida.ate - escolhida.de),
        meiaEspessuraMm: escolhida.meiaEspessuraMm,
      });
    }
  }
  return saida;
}


// ─────────────────────────────────────────────────────────────────────────────
// CADEIAS DO LOTE (04/10/2026)
//
// *"as medidas devem estar nas laterais externas da planta e não dentro da
// planta. veja exemplo de uma planta baixa"* — e o exemplo é a prancha de
// sempre: por FORA da divisa, uma linha com o lado repartido pelo que está
// implantado (afastamento | edificação | afastamento) e, mais para fora, o total
// do lado. Nada escrito dentro do lote.
//
// A mesma estrutura das cadeias das paredes (`LadoDoContorno` + `pontoDaCota`),
// para o canvas desenhar com o MESMO traço e a normal para fora vir da mesma
// conta. A diferença está nas quebras: aqui são pontos de FORA do lado (os
// vértices dos blocos e do contorno das paredes), projetados nele.
// ─────────────────────────────────────────────────────────────────────────────

export interface CadeiasDoLote {
  lado: LadoDoContorno;
  /** O lado inteiro, de vértice a vértice do lote. */
  total: SegmentoDeCota;
  /** O lado repartido pelas quebras; vazio quando nada o reparte (aí só o total). */
  parcial: SegmentoDeCota[];
}

/** Abaixo disto duas quebras são a mesma (e uma quebra colada no canto não reparte nada). */
const QUEBRA_MINIMA_MM = 5;

/**
 * As cadeias de cota de um contorno (o lote, ou um bloco quando não há lote).
 *
 * O anel é posto em sentido ANTI-HORÁRIO aqui — é a premissa de
 * `referencialDoLado` para a normal apontar para FORA (ver o aviso lá). As
 * `quebras` são projetadas em cada lado; as que caem dentro dele (longe dos
 * cantos) repartem a cadeia parcial. Vértices colineares do próprio contorno
 * (um marco no meio de um lado reto) também quebram.
 */
export function cadeiasDoLote(anel: Point[], quebras: Point[]): CadeiasDoLote[] {
  if (anel.length < 3) return [];
  const antiHorario = signedArea(anel) < 0 ? [...anel].reverse() : anel;
  const cadeias: CadeiasDoLote[] = [];
  for (const lado of ladosDoContorno(antiHorario)) {
    const { ux, uy } = referencialDoLado(lado);
    const comp = Math.hypot(lado.b.x - lado.a.x, lado.b.y - lado.a.y);
    if (comp < 1) continue;
    const t = (p: Point) => (p.x - lado.a.x) * ux + (p.y - lado.a.y) * uy;
    const ts = [...quebras, ...lado.intermediarios]
      .map(t)
      .filter((v) => v > QUEBRA_MINIMA_MM && v < comp - QUEBRA_MINIMA_MM)
      .sort((x, y) => x - y)
      .filter((v, i, arr) => i === 0 || v - arr[i - 1] >= QUEBRA_MINIMA_MM);
    const total: SegmentoDeCota = { de: 0, ate: comp, rotulo: rotuloDeCota(comp) };
    const pontos = [0, ...ts, comp];
    const parcial: SegmentoDeCota[] =
      ts.length === 0 ? [] : pontos.slice(0, -1).map((de, i) => ({ de, ate: pontos[i + 1], rotulo: rotuloDeCota(pontos[i + 1] - de) }));
    cadeias.push({ lado, total, parcial });
  }
  return cadeias;
}

/**
 * As cadeias por fora do contorno do nível — a MESMA conta na tela e na exportação (07/10/2026).
 *
 * Com o lote FECHADO: os lados do lote, repartidos pelos vértices dos blocos e do contorno das paredes. Sem lote: em
 * volta de cada bloco. `anelDoLote` nulo = o lote não fecha.
 */
export function cadeiasDoContorno(
  anelDoLote: Point[] | null,
  blocos: readonly Point[][],
  cadeiasDasParedes: readonly CadeiasDoLado[],
  /** Os DETALHES do lote (`detalhesDoLote`): recuos, faixas de restrição, divisas internas. */
  detalhes: readonly Point[] = [],
): CadeiasDoLote[] {
  if (anelDoLote && anelDoLote.length >= 3) {
    const quebras = [...blocos.flat(), ...cadeiasDasParedes.flatMap((c) => [c.lado.a, c.lado.b, ...c.lado.intermediarios]), ...detalhes];
    return cadeiasDoLote(anelDoLote, quebras);
  }
  return blocos.filter((pts) => pts.length >= 3).flatMap((pts) => cadeiasDoLote(pts, []));
}

/**
 * OS DETALHES DO LOTE que repartem as cotas por fora da divisa (08/10/2026) — *"as medidas e eixos contemplam início e
 * fim do terreno e isso está correto, porém tem que considerar outros pontos. como por exemplo na imagem existe um
 * recuo"*; e *"todos os detalhes devem ser considerados, seja recuo ou outra informação semelhante"*.
 *
 * Os vértices de: o ENVELOPE recuado (cada peça — os recuos e os recortes das restrições; vem de fora porque os recuos
 * são da zona, não do modelo), o retângulo de cada FAIXA DE RESTRIÇÃO (APP, curso d'água, servidão, não edificável) e
 * as pontas de cada DIVISA interna. Projetados em cada lado do lote por `cadeiasDoLote`: o que cai no meio do lado o
 * reparte (o recuo de frente vira um trecho da cadeia da lateral); o que coincide com um canto não reparte nada.
 */
export function detalhesDoLote(
  limitesDoNivel: readonly Boundary[],
  envelopePecas: readonly Point[][] = [],
  /** SUB-REGIÕES (10/10/2026): só quando "Cotas das sub-regiões" está ligado em Exibir — quem chama decide. */
  subRegioes: readonly Point[][] = [],
): Point[] {
  const limites = [...limitesDoNivel];
  const terreno = medirTerreno(limites.filter((x) => x.kind === 'TERRENO'));
  return [
    ...envelopePecas.filter((p) => p.length >= 3).flat(),
    ...subRegioes.filter((p) => p.length >= 3).flat(),
    ...faixasRestritas(terreno, limites).flatMap((f) => f.anel),
    ...limites.filter((b) => b.kind !== 'TERRENO').flatMap((b) => [b.a, b.b]),
  ];
}

/** O anel do lote do nível, ou nulo quando as divisas TERRENO não fecham. */
export function anelDoLoteFechado(limitesDoNivel: readonly Boundary[]): Point[] | null {
  const anel = anelDoTerreno([...limitesDoNivel]);
  const fechado = !!medirTerreno(limitesDoNivel.filter((x) => x.kind === 'TERRENO'))?.fechado;
  return fechado && anel.length >= 3 ? anel : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// ONDE FICA O NÚMERO DE UM TRECHO DE COTA (10/10/2026)
//
// A regra do número que não cabe no trecho, antes duplicada no canvas e no PDF (e ausente no DXF): cabe → no meio;
// senão, no 1º trecho da cadeia ANTES do início, no último DEPOIS do fim, num trecho do meio do OUTRO LADO da linha.
// As três saídas chamam esta função — divergir era o defeito que o módulo inteiro existe para não ter.
// ─────────────────────────────────────────────────────────────────────────────

export type PosicaoDoRotulo = 'MEIO' | 'ANTES' | 'DEPOIS' | 'OUTRO_LADO';

export function ondeFicaORotulo(indice: number, total: number, comprimento: number, larguraDoTexto: number, folga = 0): PosicaoDoRotulo {
  if (comprimento >= larguraDoTexto + folga) return 'MEIO';
  if (indice === 0 && total > 1) return 'ANTES';
  if (indice === total - 1) return 'DEPOIS';
  return 'OUTRO_LADO';
}

/**
 * Largura da Helvetica por caractere, em milésimos da altura (AFM). A fonte padrão do jsPDF; serve de estimativa para
 * quem não sabe medir texto (o `Desenhista` de prova, o DXF). Os números de cota são dígitos e vírgula.
 */
const LARGURA_HELVETICA: Record<string, number> = {
  ' ': 278, ',': 278, '.': 278, ':': 278, ';': 278, '-': 333, '(': 333, ')': 333, '/': 278, '²': 333, '%': 889,
  i: 222, j: 222, l: 222, f: 278, t: 278, r: 333, I: 278, m: 833, w: 722, M: 833, W: 944,
};

/** Largura estimada de um texto em Helvetica, na unidade da altura dada. */
export function larguraEstimadaDoTexto(texto: string, altura: number): number {
  let milesimos = 0;
  for (const ch of texto) {
    if (ch in LARGURA_HELVETICA) milesimos += LARGURA_HELVETICA[ch];
    else if (/[0-9]/.test(ch)) milesimos += 556;
    else if (/[A-ZÀ-Ý]/.test(ch)) milesimos += 667;
    else milesimos += 556;
  }
  return (milesimos / 1000) * altura;
}

// ─────────────────────────────────────────────────────────────────────────────
// AS COTAS DO LOTE ALÉM DAS DA EDIFICAÇÃO (10/10/2026)
//
// *"corrigir: … no PDF, quando a casa fica perto da divisa (2 m no teste), as cotas da casa e as do lote se sobrepõem
// na lateral e os números se misturam"*. As cadeias da edificação ficam a uma distância fixa (px de tela, mm de papel,
// mm reais) da PAREDE; com a parede perto da divisa, elas atravessam a divisa e caem onde a cadeia do lote começa.
// A medida: até onde o que já foi desenhado das cotas (linhas, tiques, chamadas, números) passa PARA FORA de cada lado
// do lote, dentro do comprimento dele. A cadeia do lote começa além disso — a chamada dela continua nascendo na divisa
// e cruza as da casa, como na prancha. Cada saída mede na sua unidade.
// ─────────────────────────────────────────────────────────────────────────────

/** Um lado na unidade de quem desenha: origem, direção unitária ao longo, normal unitária PARA FORA e o comprimento. */
export interface LadoNaSaida {
  a: { x: number; y: number };
  u: { x: number; y: number };
  n: { x: number; y: number };
  comprimento: number;
}

/** Quanto os pontos passam para fora do lado (0 se nenhum passa), contando só os que caem ao longo dele. */
export function alcanceAlemDoLado(pontos: readonly { x: number; y: number }[], lado: LadoNaSaida): number {
  let maior = 0;
  for (const q of pontos) {
    const dx = q.x - lado.a.x;
    const dy = q.y - lado.a.y;
    const t = dx * lado.u.x + dy * lado.u.y;
    if (t < 0 || t > lado.comprimento) continue;
    const d = dx * lado.n.x + dy * lado.n.y;
    if (d > maior) maior = d;
  }
  return maior;
}

/**
 * Quanto a cadeia do lote tem de se afastar a MAIS (na unidade de quem desenha) para a primeira linha dela ficar além
 * do `alcance` com um `respiro` — `folgaInicial` é onde ela já começaria sem nada no caminho.
 */
export function deslocamentoDaCadeiaDoLote(alcance: number, respiro: number, folgaInicial: number): number {
  return alcance > 0 ? Math.max(0, alcance + respiro - folgaInicial) : 0;
}

