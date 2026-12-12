/**
 * A PLANTA DA PLANTA NO ESPELHO DO COMPRADOR (P0, 11/12/2026). Plano:
 * docs/planos/2026-12-11-planta-inteligente-no-espelho.md.
 *
 * Quem compra vê a planta da unidade e a do andar desenhadas PELA Planta Inteligente, e não uma imagem enviada à mão.
 * Os portais não abrem o estudo: a Planta desenha aqui, a tela de envio sobe a imagem e grava o que o Espelho lê.
 *
 * Três estilos, todos com o MESMO enquadramento, para os pinos e os polígonos servirem aos três:
 * - HUMANIZADA: a prancha humanizada (piso colorido, parede cheia, móveis), com nome e área de cada cômodo;
 * - TECNICA: a planta técnica com as cotas e os móveis em traço;
 * - COM_MEDIDAS: a humanizada com só as cotas gerais (parcial e total de cada lado).
 *
 * O desenho é o `desenharPlanta` das pranchas, sem carimbo; a imagem é recortada pela caixa do que foi desenhado
 * (`caixaDoDesenhado`). Tudo em MILÍMETRO DE PAPEL até virar fração (0–1) da imagem. Puro.
 */
import { areaUtilDoAmbiente, paredesDaArea, pointInPolygon, type BlueprintModel, type ObjectId, type Point, type Space } from './blueprintKernel';
import {
  boundingBox,
  desenharPlanta,
  enquadrar,
  FAIXA_COTA_MM,
  CARIMBO_MM,
  MARGEM_MM,
  type Desenhista,
  type Enquadramento,
  type EstiloTraco,
  type OpcoesExportacao,
} from './blueprintExport';
import { modeloDoPavimento } from './blueprintPranchas';
import { assinaturaDoDecorado, comMobiliarioSugerido, fnv1a, pecasDaUnidade, type PecasDaUnidade } from './espelhoDecoradoDaPlanta';
import { unidadesDoPredio } from './blueprintUnidadesDoPredio';
import { ROTULO_DO_USO_DO_APP, type RotuloDoUsoNoDesenho } from './blueprintUsosDaOrganizacao';
import type { UsoDoAmbiente } from './blueprintKernel/model';

import { ESTILOS_DA_PLANTA, ROTULO_DO_ESTILO, type EstiloDaPlanta, type PinoDoComodo } from './espelhoPlantaDaTipologia';

// Os tipos moram no módulo LEVE (os portais o carregam sem o desenho da Planta).
export { ESTILOS_DA_PLANTA, ROTULO_DO_ESTILO };
export type { EstiloDaPlanta, PinoDoComodo };

/**
 * A escala do desenho. O texto do `desenharPlanta` tem tamanho fixo de PAPEL: em 1:50 o nome do cômodo sumia na tela
 * do celular (a unidade dava 2.800 px para 13 px de letra — harness da P0); em 1:100 a letra é o dobro em relação ao
 * desenho, e os px por mm compensam a nitidez.
 */
export const DENOMINADOR_DA_PLANTA = 100;
/** Quantos px por mm de papel na imagem enviada: 1:100 × 12 px/mm ≈ 1 px a cada 8 mm reais. */
export const PX_POR_MM_DA_PLANTA = 12;
/** O respiro em volta do que foi desenhado, em mm de papel. */
const RESPIRO_MM = 4;
/** A altura do texto do nome do ambiente no `desenharPlanta` (`ESPESSURA_TEXTO_MM`), mm de papel. */
const ALTURA_DO_NOME_MM = 2.2;
/** O pino fica à ESQUERDA do nome (o nome sai do centro do cômodo para a direita), a esta distância em mm de papel. */
const PINO_ANTES_DO_NOME_MM = 3.5;

/** "Ambiente 73", "Ambiente", "" — o nome que a importação do DXF dá e que quem compra não deve ler. */
const NOME_GENERICO = /^\s*(ambiente\s*\d*)?\s*$/i;

/**
 * O nome de VENDA dos cômodos: o nome dado no estudo; se genérico, o rótulo do uso ("Banheiro"), numerado quando o
 * uso se repete na unidade ("Dormitório 1", "Dormitório 2", na ordem do desenho). Uso "Outro" sem nome fica sem nome
 * (sai só a área, e sem pino). Chave: id do ambiente.
 */
export function nomesDeVenda(
  ambientes: readonly Space[],
  etiquetaDe: (labelUid: string | undefined) => { uso?: UsoDoAmbiente | null } | undefined,
  rotuloDoUso: RotuloDoUsoNoDesenho = ROTULO_DO_USO_DO_APP,
): Map<string, string> {
  const base = new Map<string, string>();
  for (const s of ambientes) {
    const nome = (s.name ?? '').trim();
    if (!NOME_GENERICO.test(nome)) {
      base.set(s.id, nome);
      continue;
    }
    const uso = etiquetaDe(s.labelUid)?.uso ?? null;
    base.set(s.id, uso && uso !== 'OUTRO' ? rotuloDoUso(s.id, uso) : '');
  }
  const total = new Map<string, number>();
  for (const s of ambientes) if (NOME_GENERICO.test(s.name ?? '')) total.set(base.get(s.id)!, (total.get(base.get(s.id)!) ?? 0) + 1);
  const visto = new Map<string, number>();
  const saida = new Map<string, string>();
  for (const s of ambientes) {
    const nome = base.get(s.id)!;
    if (nome && NOME_GENERICO.test(s.name ?? '') && (total.get(nome) ?? 0) > 1) {
      const n = (visto.get(nome) ?? 0) + 1;
      visto.set(nome, n);
      saida.set(s.id, `${nome} ${n}`);
    } else saida.set(s.id, nome);
  }
  return saida;
}

const OPCOES_DO_ESTILO: Record<EstiloDaPlanta, Partial<OpcoesExportacao>> = {
  HUMANIZADA: { humanizada: true, cotas: false },
  // Só as cotas GERAIS também na técnica (decisão do usuário, 11/12): no desenho importado (DXF) as cotas de cada
  // cômodo se sobrepõem (Garden, 12/12/2026) — a técnica é o desenho em linha, sem cor, com o mobiliário.
  TECNICA: { humanizada: false, cotas: true, cotasGerais: true, mobiliario: true },
  COM_MEDIDAS: { humanizada: true, cotas: true, cotasGerais: true },
};

// ─────────────────────────────────────────────────────────────────────────────
// O que desenhar
// ─────────────────────────────────────────────────────────────────────────────

/** O que não vai a uma planta de venda: eixos, anotações, terreno, loteamento, instalações. */
function semOQueNaoEDeVenda(m: BlueprintModel): BlueprintModel {
  return {
    ...m,
    eixos: [],
    anotacoes: [],
    sections: [],
    restricoes: [],
    structures: [],
    roofs: [],
    quadras: [],
    lotes: [],
    vias: [],
    areasPublicas: [],
    trechos: [],
    terminais: [],
    quadros: [],
    vagas: [],
  };
}

const dentroDeAlgum = (aneis: readonly Point[][], p: Point) => aneis.some((a) => a.length >= 3 && pointInPolygon(a as Point[], p));

interface Retangulo {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** O trecho [t0, t1] (0–1) do segmento dentro do retângulo (Liang–Barsky); `null` = fora. */
function trechoDentro(a: Point, b: Point, r: Retangulo): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a.x - r.minX],
    [dx, r.maxX - a.x],
    [-dy, a.y - r.minY],
    [dy, r.maxY - a.y],
  ] as const) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

/**
 * As paredes APARADAS no retângulo, com os vãos que couberem no trecho que ficou (o `offsetMm` é contado de `a`).
 * A fachada que atravessa o prédio inteiro vira o trecho dela junto da unidade. Desenho, não modelo do kernel.
 */
function aparar(walls: BlueprintModel['walls'], openings: BlueprintModel['openings'], r: Retangulo): Pick<BlueprintModel, 'walls' | 'openings'> {
  const paredes: BlueprintModel['walls'] = [];
  const vaos: BlueprintModel['openings'] = [];
  for (const w of walls) {
    const t = trechoDentro(w.a, w.b, r);
    if (!t) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const em = (k: number) => ({ x: w.a.x + (w.b.x - w.a.x) * k, y: w.a.y + (w.b.y - w.a.y) * k }) as Point;
    const inicio = t[0] * L;
    const comprimento = (t[1] - t[0]) * L;
    if (comprimento < 1) continue;
    paredes.push(t[0] === 0 && t[1] === 1 ? w : { ...w, a: em(t[0]), b: em(t[1]) });
    for (const o of openings) {
      if (o.wallId !== w.id) continue;
      const offsetMm = o.offsetMm - inicio;
      if (offsetMm >= 0 && offsetMm + o.widthMm <= comprimento + 0.5) vaos.push(offsetMm === o.offsetMm ? o : { ...o, offsetMm });
    }
  }
  return { walls: paredes, openings: vaos };
}

export interface ModeloDaUnidade {
  modelo: BlueprintModel;
  pecas: PecasDaUnidade;
  /** Os cômodos da unidade, na ordem do desenho. */
  ambientes: Space[];
  moveisSugeridos: number;
}

/**
 * O modelo SÓ da unidade: as paredes que a cercam e dividem (com os vãos), os cômodos dela, os móveis dentro, os
 * separadores e guarda-corpos dela. Unidade sem móvel sai com o kit sugerido de cada cômodo (como o corte 3D) — o
 * estudo não muda. As recusas são as do corte: sem tipologia, sem ambiente, duplex, sem parede.
 */
export function modeloDaUnidade(
  model: BlueprintModel,
  unidadeId: ObjectId,
  opcoes: { mobiliarSugerido?: boolean; rotuloDoUso?: RotuloDoUsoNoDesenho } = {},
): { ok: true; unidade: ModeloDaUnidade } | { ok: false; motivo: string } {
  const p = pecasDaUnidade(model, unidadeId);
  if ('motivo' in p) return { ok: false, motivo: p.motivo };
  const mobiliar = opcoes.mobiliarSugerido ?? p.moveis.size === 0;
  const { modelo: base, moveisSugeridos } = mobiliar ? comMobiliarioSugerido(model, p) : { modelo: model, moveisSugeridos: 0 };
  const nivel = base.levels.find((l) => l.id === p.levelId);
  if (!nivel) return { ok: false, motivo: 'O pavimento da unidade não existe mais no desenho.' };

  // Os cômodos com o nome de VENDA (o genérico da importação vira o uso) — é ele que o desenho escreve e o pino leva.
  const etiquetaPorUid = new Map(base.labels.map((l) => [l.uid, l]));
  const doEstudo = base.spaces.filter((s) => p.ambienteIds.has(s.id));
  const nomes = nomesDeVenda(doEstudo, (uid) => (uid ? etiquetaPorUid.get(uid) : undefined), opcoes.rotuloDoUso);
  const ambientes = doEstudo.map((s) => (nomes.get(s.id) === (s.name ?? '') ? s : { ...s, name: nomes.get(s.id) }));
  const etiquetas = new Set(ambientes.map((s) => s.labelUid).filter((u): u is string => !!u));
  const xs = p.aneis.flat().map((q) => q.x);
  const ys = p.aneis.flat().map((q) => q.y);
  const folga = 400;
  const naCaixa = (q: Point) => q.x >= Math.min(...xs) - folga && q.x <= Math.max(...xs) + folga && q.y >= Math.min(...ys) - folga && q.y <= Math.max(...ys) + folga;
  const meio = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) as Point;

  const doPavimento = modeloDoPavimento(base, p.levelId);
  const daUnidade = doPavimento.walls.filter((w) => p.paredes.has(w.id));
  // Os cômodos vão até a FACE das paredes: a caixa cresce a parede mais grossa da unidade, e a fachada que atravessa
  // o prédio para na face de fora da última parede da unidade.
  const alem = Math.max(0, ...daUnidade.map((w) => w.thicknessMm));
  const aparadas = aparar(
    daUnidade,
    doPavimento.openings,
    { minX: Math.min(...xs) - alem, minY: Math.min(...ys) - alem, maxX: Math.max(...xs) + alem, maxY: Math.max(...ys) + alem },
  );
  const modelo: BlueprintModel = {
    ...semOQueNaoEDeVenda(doPavimento),
    levels: [nivel],
    ...aparadas,
    spaces: ambientes,
    labels: doPavimento.labels.filter((l) => etiquetas.has(l.uid)),
    // Os móveis da unidade: os do estudo dentro dela e os do kit (que nascem dentro do cômodo).
    componentes: (doPavimento.componentes ?? []).filter((c) => dentroDeAlgum(p.aneis, c.at)),
    guardaCorpos: (doPavimento.guardaCorpos ?? []).filter((g) => g.pontos.length > 0 && g.pontos.every(naCaixa)),
    // Só os separadores de dentro da unidade (a divisa do lote e os das vizinhas ficam de fora).
    boundaries: doPavimento.boundaries.filter((b) => b.levelId === p.levelId && b.kind === 'DIVISA' && dentroDeAlgum(p.aneis, meio(b.a, b.b))),
    stairs: [],
    nucleos: [],
    muros: [],
    unidades: (base.unidades ?? []).filter((u) => u.id === unidadeId),
    ambientesDeclarados: [],
  };
  return { ok: true, unidade: { modelo, pecas: p, ambientes, moveisSugeridos } };
}

/**
 * O modelo SÓ do pavimento, sem o que não é de venda; os separadores de fora (divisa do lote) ficam de fora. Os
 * cômodos com o nome de venda, numerados por unidade como na planta da unidade.
 */
export function modeloDoPavimentoDeVenda(model: BlueprintModel, levelId: ObjectId, rotuloDoUso?: RotuloDoUsoNoDesenho): BlueprintModel {
  const m = modeloDoPavimento(model, levelId);
  const etiquetaPorUid = new Map(m.labels.map((l) => [l.uid, l]));
  const etiquetaDe = (uid: string | undefined) => (uid ? etiquetaPorUid.get(uid) : undefined);
  // A numeração ("Dormitório 2") é da unidade: agrupa os cômodos pela unidade dona da etiqueta.
  const donaDe = new Map<string, string>();
  for (const u of model.unidades ?? []) for (const e of u.etiquetaUids) donaDe.set(e, u.id);
  const grupos = new Map<string, Space[]>();
  for (const s of m.spaces) {
    const chave = (s.labelUid && donaDe.get(s.labelUid)) || `sem:${s.id}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), s]);
  }
  const nomes = new Map<string, string>();
  for (const lista of grupos.values()) for (const [id, nome] of nomesDeVenda(lista, etiquetaDe, rotuloDoUso)) nomes.set(id, nome);
  return {
    ...semOQueNaoEDeVenda(m),
    spaces: m.spaces.map((s) => (nomes.get(s.id) === (s.name ?? '') ? s : { ...s, name: nomes.get(s.id) })),
    levels: m.levels.filter((l) => l.id === levelId),
    boundaries: m.boundaries.filter((b) => b.levelId === levelId && b.kind === 'DIVISA'),
    ambientesDeclarados: [],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// O desenho: enquadramento sem carimbo e a caixa do que saiu no papel
// ─────────────────────────────────────────────────────────────────────────────

export interface DesenhoDaPlanta {
  modelo: BlueprintModel;
  estilo: EstiloDaPlanta;
  opcoes: OpcoesExportacao;
  enq: Enquadramento;
  /** A caixa do desenhado (mm de papel), com o respiro: é a imagem. */
  caixa: { x: number; y: number; largura: number; altura: number };
  /** Onde um ponto do desenho (mm reais) cai no papel — a MESMA conta de `desenharPlanta`. */
  noPapel: (p: Point) => { x: number; y: number };
}

/** Um `Desenhista` que só mede: a caixa (mm de papel) de tudo o que se desenhou. */
export class DesenhistaQueMede implements Desenhista {
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;
  private crescer(x: number, y: number, r = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.minX = Math.min(this.minX, x - r);
    this.minY = Math.min(this.minY, y - r);
    this.maxX = Math.max(this.maxX, x + r);
    this.maxY = Math.max(this.maxY, y + r);
  }
  linha(x1: number, y1: number, x2: number, y2: number, e: EstiloTraco): void {
    this.crescer(x1, y1, e.espessuraMm / 2);
    this.crescer(x2, y2, e.espessuraMm / 2);
  }
  poligono(pontos: { x: number; y: number }[]): void {
    for (const p of pontos) this.crescer(p.x, p.y);
  }
  texto(x: number, y: number, texto: string, alturaMm: number, _cor?: string, opcoes?: { anguloGraus?: number; centralizar?: boolean }): void {
    // A largura pela Helvetica média (0,55 da altura por letra); girado, vale a diagonal — basta para não cortar.
    const largura = texto.length * alturaMm * 0.55;
    const meia = opcoes?.anguloGraus ? Math.hypot(largura, alturaMm) : 0;
    if (meia > 0) {
      this.crescer(x, y, meia);
      return;
    }
    const x0 = opcoes?.centralizar ? x - largura / 2 : x;
    this.crescer(x0, y - alturaMm);
    this.crescer(x0 + largura, y + alturaMm * 0.3);
  }
  retangulo(x: number, y: number, w: number, h: number): void {
    this.crescer(x, y);
    this.crescer(x + w, y + h);
  }
  circulo(cx: number, cy: number, raio: number): void {
    this.crescer(cx, cy, raio);
  }
  caixa(): { x: number; y: number; largura: number; altura: number } | null {
    if (!Number.isFinite(this.minX)) return null;
    return { x: this.minX, y: this.minY, largura: this.maxX - this.minX, altura: this.maxY - this.minY };
  }
}

/**
 * O desenho de um modelo (o da unidade ou o do pavimento) num estilo. A folha é feita sob medida: o desenho em 1:50
 * mais as faixas das cotas de todos os lados — nunca "não cabe". `null` = nada a desenhar.
 */
export function planejarDesenho(modelo: BlueprintModel, estilo: EstiloDaPlanta, titulo = ''): DesenhoDaPlanta | null {
  const bb = boundingBox(modelo);
  if (!bb) return null;
  const denominador = DENOMINADOR_DA_PLANTA;
  const folgaMm = Math.max(0, ...modelo.walls.map((w) => w.thicknessMm)) / 2;
  const larguraDoDesenho = (bb.maxX - bb.minX + 2 * folgaMm) / denominador;
  const alturaDoDesenho = (bb.maxY - bb.minY + 2 * folgaMm) / denominador;
  // As cotas saem dos QUATRO lados: a folha tem a faixa dos dois lados, além da que o enquadramento desconta.
  const faixas = 3 * FAIXA_COTA_MM;
  const papel = {
    id: 'ESPELHO',
    larguraMm: Math.ceil(larguraDoDesenho + 2 * MARGEM_MM + faixas),
    alturaMm: Math.ceil(alturaDoDesenho + 2 * MARGEM_MM + CARIMBO_MM + faixas),
  };
  const base = OPCOES_DO_ESTILO[estilo];
  const opcoes: OpcoesExportacao = {
    ...base,
    eixos: false,
    semCarimbo: true,
    denominador,
    papel,
    titulo,
    revisao: 0,
    hash: '',
  };
  // Sempre com a faixa das cotas: os três estilos ficam no MESMO lugar da folha (os pinos valem para todos).
  const enq = enquadrar(modelo, denominador, papel, true);
  const medidor = new DesenhistaQueMede();
  desenharPlanta(medidor, modelo, opcoes, enq);
  const c = medidor.caixa();
  if (!c) return null;
  const caixa = { x: c.x - RESPIRO_MM, y: c.y - RESPIRO_MM, largura: c.largura + 2 * RESPIRO_MM, altura: c.altura + 2 * RESPIRO_MM };
  const noPapel = (p: Point) => ({
    x: enq.offsetXMm + (p.x - bb.minX + folgaMm) / denominador,
    y: enq.offsetYMm + (enq.desenhoAlturaMm - (p.y - bb.minY + folgaMm) / denominador),
  });
  return { modelo, estilo, opcoes, enq, caixa, noPapel };
}

/**
 * Os três estilos com o MESMO enquadramento — a mesma caixa (a que cabe os três) e o mesmo `noPapel` —, para os pinos e
 * os polígonos servirem a qualquer um. `null` = nada a desenhar.
 */
export function planejarOsTresEstilos(modelo: BlueprintModel, titulo = ''): Record<EstiloDaPlanta, DesenhoDaPlanta> | null {
  const desenhos = ESTILOS_DA_PLANTA.map((e) => planejarDesenho(modelo, e, titulo));
  if (desenhos.some((d) => !d)) return null;
  const ds = desenhos as DesenhoDaPlanta[];
  const x0 = Math.min(...ds.map((d) => d.caixa.x));
  const y0 = Math.min(...ds.map((d) => d.caixa.y));
  const x1 = Math.max(...ds.map((d) => d.caixa.x + d.caixa.largura));
  const y1 = Math.max(...ds.map((d) => d.caixa.y + d.caixa.altura));
  const caixa = { x: x0, y: y0, largura: x1 - x0, altura: y1 - y0 };
  return Object.fromEntries(ds.map((d) => [d.estilo, { ...d, caixa }])) as Record<EstiloDaPlanta, DesenhoDaPlanta>;
}

/**
 * Desenha no `d`, deslocado para a caixa começar em (0, 0) — quem desenha cria a superfície com
 * `caixa.largura × caixa.altura` (mm de papel) e nada fica de fora.
 */
export function desenharNaCaixa(d: Desenhista, desenho: DesenhoDaPlanta): void {
  const dx = -desenho.caixa.x;
  const dy = -desenho.caixa.y;
  const mover: Desenhista = {
    linha: (x1, y1, x2, y2, e) => d.linha(x1 + dx, y1 + dy, x2 + dx, y2 + dy, e),
    poligono: (pontos, cor) => d.poligono(pontos.map((p) => ({ x: p.x + dx, y: p.y + dy })), cor),
    texto: (x, y, t, h, cor, op) => d.texto(x + dx, y + dy, t, h, cor, op),
    retangulo: (x, y, w, h, e) => d.retangulo(x + dx, y + dy, w, h, e),
    ...(d.recortar ? { recortar: (x: number, y: number, w: number, h: number) => d.recortar!(x + dx, y + dy, w, h) } : {}),
    ...(d.fimDoRecorte ? { fimDoRecorte: () => d.fimDoRecorte!() } : {}),
    ...(d.larguraDoTexto ? { larguraDoTexto: (t: string, h: number) => d.larguraDoTexto!(t, h) } : {}),
    ...(d.circulo ? { circulo: (cx: number, cy: number, r: number, e: EstiloTraco, p: string) => d.circulo!(cx + dx, cy + dy, r, e, p) } : {}),
  };
  desenharPlanta(mover, desenho.modelo, desenho.opcoes, desenho.enq);
}

/** O tamanho da imagem em px. */
export function tamanhoDaImagem(desenho: DesenhoDaPlanta, pxPorMm = PX_POR_MM_DA_PLANTA): { largura: number; altura: number } {
  return { largura: Math.round(desenho.caixa.largura * pxPorMm), altura: Math.round(desenho.caixa.altura * pxPorMm) };
}

/** Um ponto do papel em fração (0–1) da imagem, com 4 casas. */
export function fracaoDaImagem(desenho: DesenhoDaPlanta, p: { x: number; y: number }): { x: number; y: number } {
  const r = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
  return { x: r((p.x - desenho.caixa.x) / desenho.caixa.largura), y: r((p.y - desenho.caixa.y) / desenho.caixa.altura) };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pinos dos cômodos e polígonos das unidades
// ─────────────────────────────────────────────────────────────────────────────

/** O ponto em que `desenharPlanta` escreve o nome do ambiente (a média dos vértices), em mm reais. */
function pontoDoNome(s: Space): Point {
  return { x: s.ring.reduce((t, p) => t + p.x, 0) / s.ring.length, y: s.ring.reduce((t, p) => t + p.y, 0) / s.ring.length } as Point;
}

/**
 * Um pino por cômodo COM NOME, à esquerda do nome escrito no desenho (o nome sai do centro para a direita) — sem
 * cobri-lo; se ali já é fora do cômodo, no ponto da etiqueta. Na ordem do desenho.
 */
export function pinosDosComodos(desenho: DesenhoDaPlanta, ambientes: readonly Space[]): PinoDoComodo[] {
  const paredes = paredesDaArea(desenho.modelo);
  const etiquetaDe = new Map(desenho.modelo.labels.map((l) => [l.uid, l]));
  const den = desenho.opcoes.denominador;
  const pinos: PinoDoComodo[] = [];
  for (const s of ambientes) {
    const nome = (s.name ?? '').trim();
    if (!nome || s.ring.length < 3) continue;
    const c = pontoDoNome(s);
    // Na altura do meio da letra (o texto sai com a base no ponto), recuado para a esquerda.
    const antes = { x: c.x - PINO_ANTES_DO_NOME_MM * den, y: c.y + (ALTURA_DO_NOME_MM / 3) * den } as Point;
    const etiqueta = s.labelUid ? etiquetaDe.get(s.labelUid) : undefined;
    const onde = pointInPolygon(s.ring, antes) ? antes : (etiqueta?.at ?? c);
    pinos.push({ ...fracaoDaImagem(desenho, desenho.noPapel(onde)), nome, area_m2: Math.round(areaUtilDoAmbiente(s, paredes) / 10_000) / 100 });
  }
  return pinos;
}

export interface UnidadeNoPavimento {
  /** A chave da unidade no prédio (`uid`, ou `uid:levelUid` na cópia do pavimento-tipo) — a de `blueprint_unidade_chave`. */
  chave: string;
  numero: string;
  tipologia: string | null;
  /** Os cômodos da unidade em fração da imagem — o contorno pintado pela situação. */
  poligonos: { x: number; y: number }[][];
}

/** As unidades que têm cômodo neste pavimento, com os polígonos em fração da imagem do desenho. */
export function unidadesNoPavimento(model: BlueprintModel, levelId: ObjectId, desenho: DesenhoDaPlanta): UnidadeNoPavimento[] {
  const saida: UnidadeNoPavimento[] = [];
  for (const u of unidadesDoPredio(model).unidades) {
    const ambientes = u.medida.ambientes.filter((s) => s.levelId === levelId);
    if (ambientes.length === 0) continue;
    saida.push({
      chave: u.chave,
      numero: u.numero,
      tipologia: u.tipologia,
      poligonos: ambientes.map((s) => s.ring.map((p) => fracaoDaImagem(desenho, desenho.noPapel(p)))),
    });
  }
  return saida;
}

// ─────────────────────────────────────────────────────────────────────────────
// O envio ao Espelho (P1): tudo o que a Tela Unidades precisa para gravar a planta da tipologia
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A assinatura da planta: a do corte (cômodos, paredes, vãos, móveis, número, tipologia — começa pelo uid da unidade,
 * então `unidadeDaAssinatura` e `situacaoDoCorte` servem igual) mais os NOMES de venda, que a planta escreve e o pino
 * leva. Mudou = "o desenho mudou desde o envio".
 */
export function assinaturaDaPlanta(model: BlueprintModel, unidadeId: ObjectId, rotuloDoUso?: RotuloDoUsoNoDesenho): string | null {
  const base = assinaturaDoDecorado(model, unidadeId);
  const r = base === null ? null : modeloDaUnidade(model, unidadeId, { mobiliarSugerido: false, rotuloDoUso });
  if (!base || !r?.ok) return null;
  return `${base}~${fnv1a(JSON.stringify(r.unidade.ambientes.map((s) => s.name ?? '').sort()))}`;
}

export interface PlantaParaOEspelho {
  numero: string;
  tipologia: string;
  /** Os três estilos no mesmo enquadramento. */
  desenhos: Record<EstiloDaPlanta, DesenhoDaPlanta>;
  pinos: PinoDoComodo[];
  assinatura: string;
  moveisDoEstudo: number;
  moveisSugeridos: number;
}

/** A planta da unidade pronta para virar os três PNGs da tipologia. As recusas são as de `modeloDaUnidade`. */
export function plantaParaOEspelho(
  model: BlueprintModel,
  unidadeId: ObjectId,
  opcoes: { mobiliarSugerido?: boolean; rotuloDoUso?: RotuloDoUsoNoDesenho } = {},
): { ok: true; planta: PlantaParaOEspelho } | { ok: false; motivo: string } {
  const r = modeloDaUnidade(model, unidadeId, opcoes);
  if (!r.ok) return r;
  const { modelo, pecas, ambientes, moveisSugeridos } = r.unidade;
  const tipologia = (pecas.tipologia ?? '').trim();
  const desenhos = planejarOsTresEstilos(modelo, pecas.numero);
  const assinatura = assinaturaDaPlanta(model, unidadeId, opcoes.rotuloDoUso);
  if (!desenhos || !assinatura) return { ok: false, motivo: 'A unidade não tem o que desenhar (sem parede nem cômodo).' };
  return {
    ok: true,
    planta: {
      numero: pecas.numero,
      tipologia,
      desenhos,
      pinos: pinosDosComodos(desenhos.HUMANIZADA, ambientes),
      assinatura,
      moveisDoEstudo: pecas.moveis.size,
      moveisSugeridos,
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// A humanizada EXTERNA (P1b, 12/12/2026): o alinhamento de 2 pontos
// ─────────────────────────────────────────────────────────────────────────────
//
// Quem envia pode trocar a humanizada gerada por uma imagem feita fora (render). Os pinos dos cômodos vão para ela pelo
// alinhamento de 2 pontos: o mesmo lugar marcado na planta gerada e na externa (dois cantos opostos da unidade). Do
// lado do desenho o ponto é guardado em mm REAIS, e não em fração da imagem gerada: o enquadramento muda quando o
// desenho muda, e o alinhamento continua valendo no envio seguinte.

type Ponto2 = { x: number; y: number };

/** A distância mínima entre os 2 pontos do desenho: perto demais, um clique torto gira tudo. */
export const DISTANCIA_MINIMA_DO_ALINHAMENTO_MM = 1000;
/** Na imagem externa: 5% da diagonal. */
const DISTANCIA_MINIMA_NA_EXTERNA = 0.05;

/** O inverso de `noPapel` (mm reais → mm de papel é afim: escala, giro, espelho e deslocamento). */
function doPapelParaODesenho(desenho: DesenhoDaPlanta): (q: Ponto2) => Point {
  const o = desenho.noPapel({ x: 0, y: 0 } as Point);
  const ex = desenho.noPapel({ x: 1000, y: 0 } as Point);
  const ey = desenho.noPapel({ x: 0, y: 1000 } as Point);
  const a = (ex.x - o.x) / 1000;
  const c = (ex.y - o.y) / 1000;
  const b = (ey.x - o.x) / 1000;
  const d = (ey.y - o.y) / 1000;
  const det = a * d - b * c;
  return (q) => {
    const u = q.x - o.x;
    const v = q.y - o.y;
    return { x: (d * u - b * v) / det, y: (-c * u + a * v) / det } as Point;
  };
}

/** Um ponto clicado na imagem GERADA (fração 0–1) em mm reais do desenho. */
export function pontoDaImagemNoDesenho(desenho: DesenhoDaPlanta, f: Ponto2): Point {
  return doPapelParaODesenho(desenho)({ x: desenho.caixa.x + f.x * desenho.caixa.largura, y: desenho.caixa.y + f.y * desenho.caixa.altura });
}

/** Um ponto do desenho (mm reais) em fração da imagem gerada — sem prender em 0–1 (o enquadramento pode ter mudado). */
export function pontoDoDesenhoNaImagem(desenho: DesenhoDaPlanta, p: Ponto2): Ponto2 {
  const q = desenho.noPapel(p as Point);
  return { x: (q.x - desenho.caixa.x) / desenho.caixa.largura, y: (q.y - desenho.caixa.y) / desenho.caixa.altura };
}

/**
 * Os pinos da gerada levados para a imagem externa: a semelhança (escala, giro e deslocamento — sem deformar) que leva
 * os 2 pontos do desenho aos 2 da externa. A conta é em mm de papel de um lado e em pixel da externa do outro (os dois
 * com a mesma escala nos dois eixos; em fração, uma imagem não quadrada deformaria). Pino que cai fora da externa sai
 * da lista e vai em `fora`, para a tela avisar.
 */
export function pinosNaHumanizadaExterna(
  desenho: DesenhoDaPlanta,
  pinos: readonly PinoDoComodo[],
  alinhamento: { desenho: readonly Ponto2[]; imagem: readonly Ponto2[] },
  tamanho: { largura: number; altura: number },
): { ok: true; pinos: PinoDoComodo[]; fora: string[] } | { ok: false; motivo: string } {
  const [d1, d2] = alinhamento.desenho;
  const [i1, i2] = alinhamento.imagem;
  if (!d1 || !d2 || !i1 || !i2) return { ok: false, motivo: 'Marque os 2 pontos na planta gerada e na imagem externa.' };
  if (Math.hypot(d2.x - d1.x, d2.y - d1.y) < DISTANCIA_MINIMA_DO_ALINHAMENTO_MM) {
    return { ok: false, motivo: 'Os 2 pontos da planta gerada estão perto demais: use dois cantos opostos da unidade.' };
  }
  const L = tamanho.largura;
  const H = tamanho.altura;
  if (!(L > 0 && H > 0)) return { ok: false, motivo: 'A imagem externa ainda não carregou.' };
  const e1 = { x: i1.x * L, y: i1.y * H };
  const e2 = { x: i2.x * L, y: i2.y * H };
  if (Math.hypot(e2.x - e1.x, e2.y - e1.y) < DISTANCIA_MINIMA_NA_EXTERNA * Math.hypot(L, H)) {
    return { ok: false, motivo: 'Os 2 pontos da imagem externa estão perto demais: use os mesmos cantos opostos da unidade.' };
  }
  // Do lado gerado, em mm de papel a partir do canto da imagem.
  const noPapel = (p: Ponto2) => {
    const q = desenho.noPapel(p as Point);
    return { x: q.x - desenho.caixa.x, y: q.y - desenho.caixa.y };
  };
  const g1 = noPapel(d1);
  const g2 = noPapel(d2);
  // A semelhança como número complexo: e = a·(g − g1) + e1, a = (e2 − e1) / (g2 − g1).
  const gx = g2.x - g1.x;
  const gy = g2.y - g1.y;
  const ux = e2.x - e1.x;
  const uy = e2.y - e1.y;
  const n = gx * gx + gy * gy;
  const ar = (ux * gx + uy * gy) / n;
  const ai = (uy * gx - ux * gy) / n;
  const r = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
  const saida: PinoDoComodo[] = [];
  const fora: string[] = [];
  for (const p of pinos) {
    const px = p.x * desenho.caixa.largura - g1.x;
    const py = p.y * desenho.caixa.altura - g1.y;
    const x = (ar * px - ai * py + e1.x) / L;
    const y = (ai * px + ar * py + e1.y) / H;
    // Meio por cento de folga na borda (o arredondamento); além disso, o pino está fora da imagem.
    if (x < -0.005 || x > 1.005 || y < -0.005 || y > 1.005) fora.push(p.nome);
    else saida.push({ ...p, x: r(x), y: r(y) });
  }
  return { ok: true, pinos: saida, fora };
}
