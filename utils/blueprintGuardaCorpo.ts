/**
 * GUARDA-CORPO E CORRIMÃO (19/09/2026, roadmap E7.3) — a parte PURA: a
 * conferência normativa, a sugestão automática sobre borda de laje e ao longo
 * da escada, e o resumo da gaveta.
 *
 * ─── O QUE SE CONFERE ───────────────────────────────────────────────────────
 *
 * NBR 14718 (guarda-corpos para edificação): altura mínima de 1,10 m do piso
 * acabado — 1,30 m acima de 12 pavimentos ficam fora daqui: o desenho não sabe
 * a altura total da edificação com certeza suficiente para acusar. NBR 9050
 * 6.9.4: corrimão entre 0,80 e 0,92 m (duas alturas para acessibilidade). A
 * conferência é AVISO, não trava: o kernel aceita qualquer altura positiva.
 *
 * ─── O QUE SE SUGERE ────────────────────────────────────────────────────────
 *
 * 1. Borda LIVRE de laje em pavimento elevado: aresta do contorno da laje
 *    (estrutura LAJE) sem parede em cima — varanda, sacada, mezanino, laje de
 *    cobertura acessível. "Sem parede" = nenhum eixo de parede do pavimento
 *    passa a menos de meia espessura + folga dos pontos de amostra da aresta.
 *    Pavimento no chão (o mais baixo) não sugere: não há de onde cair.
 * 2. Escada/rampa: corrimão dos DOIS lados do eixo (NBR 9050 6.9.2), a
 *    meia largura, a 0,92 m — um por segmento do eixo.
 *
 * Idempotente: não repete peça sugerida ou confirmada que já cobre o mesmo
 * trecho (mesmo tipo, extremos a até `TOLERANCIA_MM`).
 */
import {
  ALTURA_MINIMA_DO_GUARDA_CORPO_MM,
  FAIXA_DO_CORRIMAO_MM,
  FORMA_ESTRUTURAL,
  comprimentoDoGuardaCorpo,
  contornoDaEscada,
  ehEscadaDeAcesso,
  medirEscada,
  nivelDeChegada,
  pointInPolygon,
  projecaoNoSegmento,
  signedArea,
  type BlueprintModel,
  type Command,
  type Escada,
  type GuardaCorpo,
  type ObjectId,
  type Point,
  type Wall,
} from './blueprintKernel';


import { textoEmCm as emCm } from './blueprintMedidaCm';

export interface HipotesesDeGuardaCorpo {
  /** Folga além de meia espessura para considerar "há parede" sobre a borda. */
  folgaDaParedeMm: number;
  /** Comprimento mínimo de borda livre para valer uma sugestão. */
  bordaMinimaMm: number;
  /** Altura sugerida para guarda-corpo e corrimão. */
  alturaGuardaCorpoMm: number;
  alturaCorrimaoMm: number;
  /** Corrimão dos dois lados da escada (NBR 9050) ou só de um. */
  corrimaoNosDoisLados: boolean;
  /**
   * F4b: a faixa de laje entre o furo da escada e uma parede ou outro furo mais estreita que isto não é piso de
   * passagem — ali não vai guarda-corpo (a folga da escada encostada no núcleo, o poço entre os lances). Ausente = 200.
   */
  faixaSemPassagemMm?: number;
}

export const HIPOTESES_DE_GUARDA_CORPO_PADRAO: HipotesesDeGuardaCorpo = {
  folgaDaParedeMm: 100,
  bordaMinimaMm: 600,
  alturaGuardaCorpoMm: 1100,
  alturaCorrimaoMm: 920,
  corrimaoNosDoisLados: true,
  faixaSemPassagemMm: 200,
};

const TOLERANCIA_MM = 300;

export interface AvisoDeGuardaCorpo {
  guardaCorpoId: ObjectId;
  gravidade: 'ERRO' | 'AVISO';
  norma: string;
  texto: string;
}

/** Conferência normativa de UMA peça. Vazio = conforme. */
export function conferirGuardaCorpo(g: GuardaCorpo): AvisoDeGuardaCorpo[] {
  const out: AvisoDeGuardaCorpo[] = [];
  if (g.tipo === 'GUARDA_CORPO' && g.alturaMm < ALTURA_MINIMA_DO_GUARDA_CORPO_MM) {
    out.push({ guardaCorpoId: g.id, gravidade: 'ERRO', norma: 'NBR 14718', texto: `altura ${emCm(g.alturaMm)} cm abaixo do mínimo de 110 cm` });
  }
  if (g.tipo === 'CORRIMAO' && (g.alturaMm < FAIXA_DO_CORRIMAO_MM[0] || g.alturaMm > FAIXA_DO_CORRIMAO_MM[1])) {
    out.push({ guardaCorpoId: g.id, gravidade: 'AVISO', norma: 'NBR 9050 6.9.4', texto: `altura ${emCm(g.alturaMm)} cm fora da faixa 80–92 cm` });
  }
  if (g.material === 'VIDRO' && g.tipo === 'GUARDA_CORPO' && !g.itemCode) {
    out.push({ guardaCorpoId: g.id, gravidade: 'AVISO', norma: 'NBR 7199', texto: 'vidro de guarda-corpo tem de ser laminado ou temperado-laminado — escolha o item para o orçamento saber qual' });
  }
  return out;
}

export function conferirGuardaCorpos(model: BlueprintModel, levelId?: ObjectId | null): AvisoDeGuardaCorpo[] {
  return (model.guardaCorpos ?? []).filter((g) => !levelId || g.levelId === levelId).flatMap(conferirGuardaCorpo);
}

// ─── Sugestão ────────────────────────────────────────────────────────────────

export interface SugestaoDeGuardaCorpo {
  origem: 'LAJE' | 'ESCADA';
  origemId: ObjectId;
  rotulo: string;
  comando: Extract<Command, { type: 'AddGuardaCorpo' }>;
  comprimentoMm: number;
}

export interface ResultadoDaSugestao {
  sugestoes: SugestaoDeGuardaCorpo[];
  /** Por que nada (ou pouco) saiu — para a gaveta dizer em vez de ficar vazia. */
  motivos: string[];
  jaExistentes: number;
}

function temParedeSobre(p: Point, paredes: Wall[], folgaMm: number): boolean {
  for (const w of paredes) {
    const pr = projecaoNoSegmento(p, w.a, w.b);
    if (pr && pr.u >= -0.02 && pr.u <= 1.02 && pr.distanciaMm <= w.thicknessMm / 2 + folgaMm) return true;
  }
  return false;
}

function jaCoberto(existentes: readonly GuardaCorpo[], tipo: GuardaCorpo['tipo'], a: Point, b: Point): boolean {
  const perto = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) <= TOLERANCIA_MM;
  return existentes.some((g) => {
    if (g.tipo !== tipo) return false;
    const ini = g.pontos[0];
    const fim = g.pontos[g.pontos.length - 1];
    return (perto(ini, a) && perto(fim, b)) || (perto(ini, b) && perto(fim, a));
  });
}

/**
 * Os corrimãos de UMA escada ou rampa (NBR 9050 6.9.2): a meia largura, dos dois lados, um por segmento do eixo. A
 * escada pode ainda não existir no modelo (o gerador de escadas aplica a escada e os corrimãos num lote só).
 */
export function corrimaosDaEscada(
  e: Pick<Escada, 'levelId' | 'pontos' | 'larguraMm' | 'tipo' | 'rotulo'> & { id?: ObjectId },
  existentes: readonly GuardaCorpo[],
  hip: HipotesesDeGuardaCorpo = HIPOTESES_DE_GUARDA_CORPO_PADRAO,
  patamares: readonly { inicioMm: number; fimMm: number }[] = [],
): { sugestoes: SugestaoDeGuardaCorpo[]; jaExistentes: number } {
  const sugestoes: SugestaoDeGuardaCorpo[] = [];
  let jaExistentes = 0;
  let s0 = 0;
  for (let i = 1; i < e.pontos.length; i++) {
    const a = e.pontos[i - 1];
    const b = e.pontos[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = Math.hypot(dx, dy);
    const s1 = s0 + L;
    // O segmento que é SÓ patamar (a virada da U): o corrimão dele atravessaria os lances.
    const soPatamar = patamares.some((p) => p.inicioMm <= s0 + 1 && p.fimMm >= s1 - 1);
    s0 = s1;
    if (L < 1 || soPatamar) continue;
    const nx = (-dy / L) * (e.larguraMm / 2);
    const ny = (dx / L) * (e.larguraMm / 2);
    const lados: [number, string][] = hip.corrimaoNosDoisLados ? [[1, 'esquerdo'], [-1, 'direito']] : [[1, 'esquerdo']];
    for (const [s, nome] of lados) {
      const p1 = { x: Math.round(a.x + nx * s), y: Math.round(a.y + ny * s) };
      const p2 = { x: Math.round(b.x + nx * s), y: Math.round(b.y + ny * s) };
      if (jaCoberto(existentes, 'CORRIMAO', p1, p2)) {
        jaExistentes++;
        continue;
      }
      const rotulo = `${e.rotulo || (e.tipo === 'RAMPA' ? 'Rampa' : 'Escada')} · corrimão ${nome}${e.pontos.length > 2 ? ` · lance ${i}` : ''}`;
      sugestoes.push({
        origem: 'ESCADA',
        origemId: e.id ?? '',
        rotulo,
        comprimentoMm: L,
        comando: { type: 'AddGuardaCorpo', levelId: e.levelId, tipo: 'CORRIMAO', pontos: [p1, p2], alturaMm: hip.alturaCorrimaoMm, material: 'METALICO', rotulo, sugerido: true },
      });
    }
  }
  return { sugestoes, jaExistentes };
}

function patamaresDe(model: BlueprintModel, e: Escada): readonly { inicioMm: number; fimMm: number }[] {
  try {
    return medirEscada(model, e).patamares;
  } catch {
    return [];
  }
}

function distanciaAoSegmento(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const pertoOuDentro = (anel: readonly Point[], p: Point, tolMm: number) =>
  pointInPolygon(anel as Point[], p) || anel.some((a, i) => distanciaAoSegmento(p, a, anel[(i + 1) % anel.length]) <= tolMm);

/** Passo da amostragem da borda do furo. */
const PASSO_DA_BORDA_MM = 50;

/**
 * AS PROTEÇÕES DE UMA ESCADA que já está no modelo (F4a do gerador de escadas, 16/12/2026) — uma função só para a
 * tela "Gerar escada", a casa automática e o prédio:
 *
 * 1. Corrimãos dos dois lados de cada LANCE (NBR 9050 6.9.2); o segmento que é só patamar fica sem.
 * 2. GUARDA-CORPO DO FURO no pavimento de CIMA: o contorno real da escada (o mesmo do furo da laje) onde se pode
 *    cair — fora da parede de cima, fora da CHEGADA (o último degrau), fora da saída de outra escada do pavimento de
 *    cima (a casa de 3: o lance que sobe sai da borda do furo de baixo) e fora da faixa estreita demais para ser piso
 *    (`faixaSemPassagemMm`: a folga contra a parede, o poço entre os lances). O trecho livre segue pelas quinas (um
 *    guarda-corpo em L na chegada da U de lances desiguais); abaixo de `bordaMinimaMm`, fica de fora.
 *
 * Idempotente: o que já existe no mesmo trecho não se repete.
 */
/**
 * As proteções das escadas do desenho (F4c-2b, o prédio): `protecoesDaEscada` de cada uma, menos o que cairia
 * num andar CÓPIA VIVA — lá o kernel recusa, e o corrimão vem do tipo pela cópia. Com a escada empilhada andar a andar,
 * o furo só ganha guarda-corpo onde nenhuma escada continua (a cobertura). Idempotente.
 */
export function protecoesDasEscadas(model: BlueprintModel, hip: HipotesesDeGuardaCorpo = HIPOTESES_DE_GUARDA_CORPO_PADRAO, soAs?: readonly ObjectId[]): Command[] {
  const copias = new Set(model.levels.filter((l) => l.tipoDeId !== undefined).map((l) => l.id));
  // A escada do andar cópia entra: a do último andar é a que dá o guarda-corpo da cobertura. `soAs`: só estas escadas
  // (a montagem do pavimento tipo protege a que acabou de gerar, não as de outra torre do desenho).
  return (model.stairs ?? [])
    .filter((e) => !soAs || soAs.includes(e.id))
    .flatMap((e) => protecoesDaEscada(model, e.id, hip))
    .filter((c) => !('levelId' in c) || !copias.has((c as { levelId: ObjectId }).levelId));
}

export function protecoesDaEscada(model: BlueprintModel, escadaId: ObjectId, hip: HipotesesDeGuardaCorpo = HIPOTESES_DE_GUARDA_CORPO_PADRAO): Command[] {
  const e = (model.stairs ?? []).find((x) => x.id === escadaId);
  if (!e) return [];
  const deBaixo = (model.guardaCorpos ?? []).filter((g) => g.levelId === e.levelId);
  const out: Command[] = corrimaosDaEscada(e, deBaixo, hip, patamaresDe(model, e)).sugestoes.map((s) => s.comando);
  const cima = ehEscadaDeAcesso(e) ? null : nivelDeChegada(model, e);
  if (!cima || e.pontos.length < 2) return out;

  const paredes = model.walls.filter((w) => w.levelId === cima.id);
  const outras = (model.stairs ?? []).filter((x) => x.levelId === cima.id && x.id !== e.id).map((x) => contornoDaEscada(x));
  const emCima = (model.guardaCorpos ?? []).filter((g) => g.levelId === cima.id);
  const pl = e.pontos[e.pontos.length - 1];
  const pa = e.pontos[e.pontos.length - 2];
  const Lc = Math.hypot(pl.x - pa.x, pl.y - pa.y) || 1;
  const nrm = { x: (-(pl.y - pa.y) / Lc) * (e.larguraMm / 2), y: ((pl.x - pa.x) / Lc) * (e.larguraMm / 2) };
  const chegadaA = { x: pl.x + nrm.x, y: pl.y + nrm.y };
  const chegadaB = { x: pl.x - nrm.x, y: pl.y - nrm.y };
  // Só a parede PARALELA ao lado cobre a borda: a perpendicular, com a folga, roubaria 10 cm da ponta do guarda-corpo.
  // A SONDA, `faixa` para fora do furo: caindo em parede ou noutro furo, a faixa de laje ali não é piso de passagem.
  const faixa = hip.faixaSemPassagemMm ?? HIPOTESES_DE_GUARDA_CORPO_PADRAO.faixaSemPassagemMm ?? 200;
  const furos = [contornoDaEscada(e), ...outras];
  const livre = (p: Point, paralelas: Wall[], fora: Point) => {
    if (temParedeSobre(p, paralelas, hip.folgaDaParedeMm) || distanciaAoSegmento(p, chegadaA, chegadaB) <= 10 || outras.some((c) => pertoOuDentro(c, p, 10))) return false;
    const q = { x: p.x + fora.x * faixa, y: p.y + fora.y * faixa };
    return !temParedeSobre(q, paredes, 0) && !furos.some((c) => pointInPolygon(c, q));
  };

  // O contorno REAL (o do furo da laje, `furosDaEscada`), no sentido anti-horário: a normal de fora é (dy, −dx).
  const contorno = contornoDaEscada(e);
  const borda = signedArea(contorno) < 0 ? [...contorno].reverse() : contorno;
  const nome = `${e.rotulo || (e.tipo === 'RAMPA' ? 'Rampa' : 'Escada')} · guarda-corpo do furo`;
  // Cada lado em pedaços de ~5 cm, em ordem ao longo do contorno; o pedaço vale pelo meio dele.
  const pedacos: { a: Point; b: Point; lado: number; livre: boolean }[] = [];
  for (let i = 0; i < borda.length; i++) {
    const a = borda[i];
    const b = borda[(i + 1) % borda.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) continue;
    const fora = { x: (b.y - a.y) / L, y: -(b.x - a.x) / L };
    const paralelas = paredes.filter((w) => {
      const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
      return Math.abs(((b.x - a.x) * (w.b.y - w.a.y) - (b.y - a.y) * (w.b.x - w.a.x)) / (L * Lw)) < 0.17;
    });
    const n = Math.max(1, Math.ceil(L / PASSO_DA_BORDA_MM));
    const em = (t: number) => ({ x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) });
    for (let k = 0; k < n; k++) pedacos.push({ a: em(k / n), b: em((k + 1) / n), lado: i, livre: livre({ x: a.x + ((b.x - a.x) * (k + 0.5)) / n, y: a.y + ((b.y - a.y) * (k + 0.5)) / n }, paralelas, fora) });
  }
  // Os trechos livres seguidos — dobrando as quinas: um guarda-corpo em L, não dois pedaços que não se tocam.
  const inicio = pedacos.findIndex((x) => !x.livre);
  const trechos: Point[][] = [];
  if (inicio < 0 && pedacos.length) trechos.push([...borda, borda[0]]);
  else {
    // Começa logo depois de um pedaço preso: nenhum trecho livre fica partido na volta do contorno.
    let atual: Point[] | null = null;
    let lado = -1;
    for (let k = 1; k <= pedacos.length; k++) {
      const x = pedacos[(inicio + k) % pedacos.length];
      if (!x.livre) {
        if (atual) trechos.push(atual);
        atual = null;
      } else if (!atual) atual = [x.a, x.b];
      else if (x.lado === lado) atual[atual.length - 1] = x.b;
      else atual.push(x.b);
      lado = x.lado;
    }
    if (atual) trechos.push(atual);
  }
  for (const pts of trechos) {
    const total = pts.slice(1).reduce((acc, p, i) => acc + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);
    if (total < hip.bordaMinimaMm || jaCoberto(emCima, 'GUARDA_CORPO', pts[0], pts[pts.length - 1])) continue;
    out.push({ type: 'AddGuardaCorpo', levelId: cima.id, tipo: 'GUARDA_CORPO', pontos: pts, alturaMm: hip.alturaGuardaCorpoMm, material: 'METALICO', rotulo: nome, sugerido: true });
  }
  return out;
}

/**
 * Sugere guarda-corpos e corrimãos do pavimento. Puro: devolve comandos
 * `AddGuardaCorpo sugerido:true`; quem grava é o editor, num lote.
 */
export function sugerirGuardaCorpos(model: BlueprintModel, levelId: ObjectId, hip: HipotesesDeGuardaCorpo = HIPOTESES_DE_GUARDA_CORPO_PADRAO): ResultadoDaSugestao {
  const nivel = model.levels.find((l) => l.id === levelId);
  const sugestoes: SugestaoDeGuardaCorpo[] = [];
  const motivos: string[] = [];
  let jaExistentes = 0;
  if (!nivel) return { sugestoes, motivos: ['pavimento inexistente'], jaExistentes };
  const existentes = (model.guardaCorpos ?? []).filter((g) => g.levelId === levelId);
  const paredes = model.walls.filter((w) => w.levelId === levelId);
  const maisBaixo = Math.min(...model.levels.map((l) => l.elevationMm));

  // 1. Bordas livres de laje (só em pavimento elevado).
  const lajes = (model.structures ?? []).filter((s) => s.levelId === levelId && FORMA_ESTRUTURAL[s.kind] === 'AREA');
  if (nivel.elevationMm <= maisBaixo) {
    if (lajes.length) motivos.push(`${nivel.name} é o pavimento mais baixo — borda de laje no chão não pede guarda-corpo`);
  } else if (lajes.length === 0) {
    motivos.push(`sem laje em ${nivel.name} — desenhe a laje (Estrutural) para a borda livre ser reconhecida`);
  } else {
    for (const laje of lajes) {
      const anel = laje.pontos;
      for (let i = 0; i < anel.length; i++) {
        const a = anel[i];
        const b = anel[(i + 1) % anel.length];
        const compMm = Math.hypot(b.x - a.x, b.y - a.y);
        if (compMm < hip.bordaMinimaMm) continue;
        // Amostras ao longo da aresta: a borda é livre quando NENHUMA amostra tem parede em cima.
        const n = Math.max(3, Math.ceil(compMm / 500));
        let livres = 0;
        for (let k = 1; k < n; k++) {
          const t = k / n;
          const p = { x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) };
          if (!temParedeSobre(p, paredes, hip.folgaDaParedeMm)) livres++;
        }
        if (livres < n - 1) continue;
        if (jaCoberto(existentes, 'GUARDA_CORPO', a, b)) {
          jaExistentes++;
          continue;
        }
        const rotulo = `${laje.rotulo || 'Laje'} · borda ${i + 1}`;
        sugestoes.push({
          origem: 'LAJE',
          origemId: laje.id,
          rotulo,
          comprimentoMm: compMm,
          comando: { type: 'AddGuardaCorpo', levelId, tipo: 'GUARDA_CORPO', pontos: [{ ...a }, { ...b }], alturaMm: hip.alturaGuardaCorpoMm, material: 'METALICO', rotulo, sugerido: true },
        });
      }
    }
    if (sugestoes.length === 0 && jaExistentes === 0) motivos.push(`toda borda de laje em ${nivel.name} tem parede em cima — nenhuma borda livre`);
  }

  // 2. Escadas e rampas: corrimão a meia largura, dos dois lados, por segmento do eixo.
  const escadas = (model.stairs ?? []).filter((e) => e.levelId === levelId);
  for (const e of escadas) {
    const r = corrimaosDaEscada(e, existentes, hip, patamaresDe(model, e));
    sugestoes.push(...r.sugestoes);
    jaExistentes += r.jaExistentes;
  }
  if (escadas.length === 0) motivos.push(`sem escada ou rampa partindo de ${nivel.name}`);

  return { sugestoes, motivos, jaExistentes };
}

export interface ResumoDosGuardaCorpos {
  pecas: number;
  guardaCorpoM: number;
  corrimaoM: number;
  sugeridos: number;
  semMaterial: number;
  avisos: number;
  erros: number;
}

export function resumirGuardaCorpos(model: BlueprintModel, levelId?: ObjectId | null): ResumoDosGuardaCorpos {
  const lista = (model.guardaCorpos ?? []).filter((g) => !levelId || g.levelId === levelId);
  const avisos = lista.flatMap(conferirGuardaCorpo);
  return {
    pecas: lista.length,
    guardaCorpoM: lista.filter((g) => g.tipo === 'GUARDA_CORPO').reduce((s, g) => s + comprimentoDoGuardaCorpo(g), 0) / 1000,
    corrimaoM: lista.filter((g) => g.tipo === 'CORRIMAO').reduce((s, g) => s + comprimentoDoGuardaCorpo(g), 0) / 1000,
    sugeridos: lista.filter((g) => g.sugerido).length,
    semMaterial: lista.filter((g) => !g.itemCode).length,
    avisos: avisos.filter((a) => a.gravidade === 'AVISO').length,
    erros: avisos.filter((a) => a.gravidade === 'ERRO').length,
  };
}
