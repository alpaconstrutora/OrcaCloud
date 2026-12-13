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
import { contornoDaUnidade, contornosDaUniao } from './espelhoContornoDaUnidade';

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
  const p = pecasDaUnidade(model, unidadeId, 'planta');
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
// A humanizada EXTERNA (P1b, 12/12/2026): os pinos postos sozinhos, ajustados à mão
// ─────────────────────────────────────────────────────────────────────────────
//
// Quem envia pode trocar a humanizada gerada por uma imagem feita fora (render). Os pinos dos cômodos vão para ela
// SOZINHOS: a caixa da unidade na planta gerada é encaixada na caixa do desenho dentro do render (o que não é o fundo
// liso em volta), eixo a eixo. O render não tem a escala exata do projeto, então quem envia arrasta os que ficaram
// fora do lugar. (O alinhamento por 2 pontos da primeira versão foi tirado: com dois pontos perto, o erro crescia do
// outro lado da planta — print do usuário, 12/12.)

type Ponto2 = { x: number; y: number };

/** Uma caixa em fração (0–1) de uma imagem. */
export interface CaixaNaImagem {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Um ponto do desenho (mm reais) em fração da imagem gerada — sem prender em 0–1. */
export function pontoDoDesenhoNaImagem(desenho: DesenhoDaPlanta, p: Ponto2): Ponto2 {
  const q = desenho.noPapel(p as Point);
  return { x: (q.x - desenho.caixa.x) / desenho.caixa.largura, y: (q.y - desenho.caixa.y) / desenho.caixa.altura };
}

/** A caixa da UNIDADE na imagem gerada (as paredes, até a face de fora): sem as faixas de cota e o respiro. */
export function caixaDaUnidadeNaImagem(desenho: DesenhoDaPlanta): CaixaNaImagem | null {
  const b = boundingBox(desenho.modelo, false);
  if (!b) return null;
  const meia = Math.max(0, ...desenho.modelo.walls.map((w) => w.thicknessMm)) / 2;
  const cantos = [
    { x: b.minX - meia, y: b.minY - meia },
    { x: b.maxX + meia, y: b.minY - meia },
    { x: b.minX - meia, y: b.maxY + meia },
    { x: b.maxX + meia, y: b.maxY + meia },
  ].map((p) => pontoDoDesenhoNaImagem(desenho, p));
  return {
    x0: Math.min(...cantos.map((c) => c.x)),
    y0: Math.min(...cantos.map((c) => c.y)),
    x1: Math.max(...cantos.map((c) => c.x)),
    y1: Math.max(...cantos.map((c) => c.y)),
  };
}

/** A diferença de cor que separa o desenho do fundo (0–255 por canal). */
const DIFERENCA_DO_FUNDO = 40;

/**
 * Onde está o DESENHO dentro do render: tudo o que não é o fundo liso em volta. O fundo é a cor dos quatro cantos;
 * uma linha (ou coluna) é do desenho quando tem pixel diferente do fundo em mais de 1% dela — a sombra fraca e o
 * ruído do JPEG não contam. Sem fundo liso (o desenho encosta na borda) = a imagem inteira. Nada achado = null.
 */
export function caixaDoConteudo(px: { data: ArrayLike<number>; width: number; height: number }): CaixaNaImagem | null {
  const { data, width: L, height: A } = px;
  if (L < 4 || A < 4) return null;
  const cor = (x: number, y: number) => {
    const i = (y * L + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  const cantos = [cor(0, 0), cor(L - 1, 0), cor(0, A - 1), cor(L - 1, A - 1)];
  const fundo = [0, 1, 2, 3].map((k) => cantos.reduce((t, c) => t + c[k], 0) / 4);
  const ehDesenho = (x: number, y: number) => {
    const c = cor(x, y);
    // Fundo transparente: só conta o que tem tinta.
    if (fundo[3] < 16) return c[3] >= 16;
    return Math.max(Math.abs(c[0] - fundo[0]), Math.abs(c[1] - fundo[1]), Math.abs(c[2] - fundo[2])) > DIFERENCA_DO_FUNDO;
  };
  const porLinha = new Array<number>(A).fill(0);
  const porColuna = new Array<number>(L).fill(0);
  for (let y = 0; y < A; y++) {
    for (let x = 0; x < L; x++) {
      if (ehDesenho(x, y)) {
        porLinha[y] += 1;
        porColuna[x] += 1;
      }
    }
  }
  const linhas = porLinha.map((n, y) => (n > L * 0.01 ? y : -1)).filter((y) => y >= 0);
  const colunas = porColuna.map((n, x) => (n > A * 0.01 ? x : -1)).filter((x) => x >= 0);
  if (linhas.length === 0 || colunas.length === 0) return null;
  const caixa = { x0: colunas[0] / L, y0: linhas[0] / A, x1: (colunas[colunas.length - 1] + 1) / L, y1: (linhas[linhas.length - 1] + 1) / A };
  // Um borrão pequeno não é a planta: melhor a imagem inteira do que encolher os pinos num canto.
  return (caixa.x1 - caixa.x0) * (caixa.y1 - caixa.y0) < 0.1 ? null : caixa;
}

/** A imagem inteira, com uma folga: quando não dá para ler o render (ou ele não tem fundo liso). */
export const CAIXA_DA_IMAGEM_INTEIRA: CaixaNaImagem = { x0: 0.03, y0: 0.03, x1: 0.97, y1: 0.97 };

/** Os pinos da gerada levados para o render: a caixa da unidade encaixada na caixa do desenho, eixo a eixo. */
export function pinosNaCaixa(pinos: readonly PinoDoComodo[], de: CaixaNaImagem, para: CaixaNaImagem): PinoDoComodo[] {
  const r = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
  const leva = (v: number, a0: number, a1: number, b0: number, b1: number) => (a1 - a0 > 0 ? b0 + ((v - a0) / (a1 - a0)) * (b1 - b0) : (b0 + b1) / 2);
  return pinos.map((p) => ({ ...p, x: r(leva(p.x, de.x0, de.x1, para.x0, para.x1)), y: r(leva(p.y, de.y0, de.y1, para.y0, para.y1)) }));
}

// ─────────────────────────────────────────────────────────────────────────────
// A planta do ANDAR (P2, 12/12/2026): o prédio inteiro, por torre, para o Espelho
// ─────────────────────────────────────────────────────────────────────────────
//
// A Planta envia a cada torre do Empreendimento a planta de cada pavimento nos três estilos e o polígono de cada
// unidade LIGADA (`empreendimento_units.blueprint_unidade_chave`). O pavimento-tipo é desenhado UMA vez e serve aos
// andares das cópias (a cópia viva tem a mesma geometria); cada unidade leva o andar dela no Empreendimento. A unidade
// sem ligação não entra — o envio diz quantas são e aponta para "Trazer unidades do Empreendimento". Dois prédios no
// mesmo pavimento do desenho (duas torres lado a lado): cada torre recebe o recorte das unidades dela.

/** A unidade do Empreendimento ligada a uma chave do prédio (`uid` ou `uid:levelUid`). */
export interface LigacaoDaUnidade {
  unitId: string;
  torreId: string;
  /** O andar da unidade no Empreendimento (0 = térreo) — é por ele que o Espelho agrupa. */
  andar: number;
}

/** Um retângulo do desenho, em mm reais. */
export type RecorteDoPavimento = Retangulo;

export interface UnidadeDoPlano {
  chave: string;
  numero: string;
  unitId: string;
  andar: number;
  /** Os cômodos da unidade (mm reais) — no pavimento-tipo, iguais aos da cópia. */
  aneis: Point[][];
}

export interface PavimentoDoPlano {
  /** O pavimento DESENHADO: o tipo, quando há cópias. */
  levelId: ObjectId;
  nome: string;
  elevacaoMm: number;
  alturaMm: number;
  /** Os andares do Empreendimento que esta imagem cobre. */
  andares: number[];
  /** Os pavimentos do desenho com unidade ligada que esta imagem cobre (o tipo e as cópias), de baixo para cima. */
  pavimentosDoDesenho: string[];
  unidades: UnidadeDoPlano[];
  /** Só com outra torre no mesmo pavimento: a caixa das unidades desta, com folga. */
  recorte: RecorteDoPavimento | null;
}

export interface PlanoDaTorre {
  torreId: string;
  torre: string;
  pavimentos: PavimentoDoPlano[];
  /** O desenho dos pavimentos e as ligações: mudou = "a planta do prédio no Espelho está desatualizada". */
  assinatura: string;
}

export interface UnidadeForaDoEnvio {
  chave: string;
  numero: string;
  pavimento: string;
  motivo: string;
}

export interface PlanoDoPredio {
  torres: PlanoDaTorre[];
  /** As unidades do desenho sem ligação com uma unidade das torres — não aparecem no Espelho. */
  semLigacao: UnidadeForaDoEnvio[];
  /** As que têm ligação mas não cabem numa planta de andar (duplex). */
  foraDoEnvio: UnidadeForaDoEnvio[];
  /** Os pavimentos com unidade mas nenhuma ligada: ficam fora inteiros. */
  pavimentosFora: { pavimento: string; motivo: string }[];
}

export const MOTIVO_SEM_LIGACAO =
  'sem ligação com uma unidade do Empreendimento — ligue em Ambientes › "Trazer unidades do Empreendimento"';
/** A folga em volta das unidades de uma torre quando o pavimento tem duas, em mm reais. */
const FOLGA_DO_RECORTE_MM = 1500;
/** O lado maior da imagem de um pavimento, em px (o andar inteiro em 12 px/mm passaria do limite do bucket). */
export const LADO_MAXIMO_DA_PLANTA_DO_ANDAR_PX = 5000;

const centroDe = (pts: readonly Point[]): Point =>
  ({ x: pts.reduce((t, p) => t + p.x, 0) / pts.length, y: pts.reduce((t, p) => t + p.y, 0) / pts.length }) as Point;

/** O que o desenho do pavimento mostra, sem os ids (que mudam sem o desenho mudar): a base da assinatura. */
function assinaturaDoDesenhoDoPavimento(model: BlueprintModel, levelId: ObjectId, recorte: RecorteDoPavimento | null, rotuloDoUso?: RotuloDoUsoNoDesenho): string {
  const m = modeloDoPavimentoDeVenda(model, levelId, rotuloDoUso);
  const visivel = { walls: m.walls, openings: m.openings, spaces: m.spaces, labels: m.labels, componentes: m.componentes ?? [], guardaCorpos: m.guardaCorpos ?? [], boundaries: m.boundaries, stairs: m.stairs, nucleos: m.nucleos ?? [], muros: m.muros ?? [], recorte };
  return fnv1a(JSON.stringify(visivel, (k, v) => (k === 'id' || k === 'uid' || k === 'hash' || /(Id|Uid|Ids|Uids)$/.test(k) ? undefined : v)));
}

/**
 * O PLANO do envio do prédio: por torre, os pavimentos a desenhar (o tipo uma vez), os andares de cada um e as unidades
 * ligadas; e o que fica de fora, com o motivo. Leve (não desenha): a tela o usa para a situação e para o "N sem ligação".
 */
export function planoDoPredioNoEspelho(
  model: BlueprintModel,
  entrada: { ligacoes: ReadonlyMap<string, LigacaoDaUnidade>; torres: readonly { id: string; nome: string }[]; rotuloDoUso?: RotuloDoUsoNoDesenho },
): PlanoDoPredio {
  const nivelPorId = new Map(model.levels.map((l) => [l.id, l]));
  const torresValidas = new Set(entrada.torres.map((t) => t.id));
  const grupoDe = (levelId: ObjectId) => {
    const l = nivelPorId.get(levelId);
    return l?.tipoDeId !== undefined && nivelPorId.has(l.tipoDeId) ? l.tipoDeId : levelId;
  };
  const semLigacao: UnidadeForaDoEnvio[] = [];
  const foraDoEnvio: UnidadeForaDoEnvio[] = [];
  // grupo → torre → unidades (e de que pavimento do desenho cada uma veio).
  const porGrupo = new Map<ObjectId, Map<string, { u: UnidadeDoPlano; levelId: ObjectId }[]>>();
  const comUnidade = new Set<ObjectId>();
  const comLigada = new Set<ObjectId>();
  for (const u of unidadesDoPredio(model).unidades) {
    const niveis = [...new Set(u.medida.ambientes.map((s) => s.levelId))];
    if (niveis.length === 0) continue;
    const nome = niveis.map((id) => nivelPorId.get(id)?.name ?? '').join(' + ');
    if (niveis.length > 1) {
      foraDoEnvio.push({ chave: u.chave, numero: u.numero, pavimento: nome, motivo: 'atravessa pavimentos (duplex): a planta do andar mostra uma unidade num pavimento só' });
      continue;
    }
    const levelId = niveis[0];
    comUnidade.add(levelId);
    const lig = entrada.ligacoes.get(u.chave);
    if (!lig || !torresValidas.has(lig.torreId)) {
      semLigacao.push({ chave: u.chave, numero: u.numero, pavimento: nome, motivo: MOTIVO_SEM_LIGACAO });
      continue;
    }
    comLigada.add(levelId);
    const g = grupoDe(levelId);
    const daTorre = porGrupo.get(g) ?? new Map();
    porGrupo.set(g, daTorre);
    const lista = daTorre.get(lig.torreId) ?? [];
    daTorre.set(lig.torreId, lista);
    lista.push({ u: { chave: u.chave, numero: u.numero, unitId: lig.unitId, andar: lig.andar, aneis: u.medida.ambientes.map((s) => s.ring.map((p) => ({ x: p.x, y: p.y }) as Point)) }, levelId });
  }
  const pavimentosFora = model.levels
    .filter((l) => comUnidade.has(l.id) && !comLigada.has(l.id))
    .sort((a, b) => a.elevationMm - b.elevationMm)
    .map((l) => ({ pavimento: l.name, motivo: 'nenhuma unidade ligada ao Empreendimento: o andar fica fora do Espelho' }));

  const torres: PlanoDaTorre[] = [];
  for (const t of entrada.torres) {
    const pavimentos: PavimentoDoPlano[] = [];
    for (const [g, daTorre] of porGrupo) {
      const lista = daTorre.get(t.id);
      if (!lista || lista.length === 0) continue;
      const tipo = nivelPorId.get(g)!;
      let recorte: RecorteDoPavimento | null = null;
      if (daTorre.size > 1) {
        const pts = lista.flatMap((x) => x.u.aneis.flat());
        recorte = {
          minX: Math.min(...pts.map((p) => p.x)) - FOLGA_DO_RECORTE_MM,
          minY: Math.min(...pts.map((p) => p.y)) - FOLGA_DO_RECORTE_MM,
          maxX: Math.max(...pts.map((p) => p.x)) + FOLGA_DO_RECORTE_MM,
          maxY: Math.max(...pts.map((p) => p.y)) + FOLGA_DO_RECORTE_MM,
        };
      }
      const niveis = [...new Set(lista.map((x) => x.levelId))].map((id) => nivelPorId.get(id)!).sort((a, b) => a.elevationMm - b.elevationMm);
      pavimentos.push({
        levelId: g,
        nome: tipo.name,
        elevacaoMm: tipo.elevationMm,
        alturaMm: tipo.defaultHeightMm,
        andares: [...new Set(lista.map((x) => x.u.andar))].sort((a, b) => a - b),
        pavimentosDoDesenho: niveis.map((l) => l.name),
        unidades: lista.map((x) => x.u).sort((a, b) => a.andar - b.andar || a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true })),
        recorte,
      });
    }
    if (pavimentos.length === 0) continue;
    pavimentos.sort((a, b) => a.andares[0] - b.andares[0] || a.elevacaoMm - b.elevacaoMm);
    const assinatura = fnv1a(
      JSON.stringify({
        v: 2, // P3 (13/12/2026): o envio passou a levar a forma exata — os de antes aparecem desatualizados.
        pavimentos: pavimentos.map((p) => ({
          desenho: assinaturaDoDesenhoDoPavimento(model, p.levelId, p.recorte, entrada.rotuloDoUso),
          andares: p.andares,
          unidades: p.unidades.map((u) => [u.chave, u.unitId, u.andar]),
        })),
      }),
    );
    torres.push({ torreId: t.id, torre: t.nome, pavimentos, assinatura });
  }
  return { torres, semLigacao, foraDoEnvio, pavimentosFora };
}

/** O anel cortado pelo retângulo (Sutherland–Hodgman: o retângulo é convexo). Menos de 3 pontos = fora. */
function anelNoRetangulo(anel: readonly Point[], r: Retangulo): Point[] {
  const lados: [(p: Point) => boolean, (a: Point, b: Point) => Point][] = [
    [(p) => p.x >= r.minX, (a, b) => ({ x: r.minX, y: a.y + ((b.y - a.y) * (r.minX - a.x)) / (b.x - a.x) }) as Point],
    [(p) => p.x <= r.maxX, (a, b) => ({ x: r.maxX, y: a.y + ((b.y - a.y) * (r.maxX - a.x)) / (b.x - a.x) }) as Point],
    [(p) => p.y >= r.minY, (a, b) => ({ x: a.x + ((b.x - a.x) * (r.minY - a.y)) / (b.y - a.y), y: r.minY }) as Point],
    [(p) => p.y <= r.maxY, (a, b) => ({ x: a.x + ((b.x - a.x) * (r.maxY - a.y)) / (b.y - a.y), y: r.maxY }) as Point],
  ];
  let saida = [...anel];
  for (const [dentro, corte] of lados) {
    const entrada = saida;
    saida = [];
    for (let i = 0; i < entrada.length; i++) {
      const a = entrada[(i + entrada.length - 1) % entrada.length];
      const b = entrada[i];
      if (dentro(b)) {
        if (!dentro(a)) saida.push(corte(a, b));
        saida.push(b);
      } else if (dentro(a)) saida.push(corte(a, b));
    }
    if (saida.length < 3) return [];
  }
  return saida;
}

/**
 * O modelo só do que cai no retângulo (a torre de um pavimento com duas): paredes aparadas, cômodos cortados (o hall
 * que atravessa vira o trecho dele), o resto pelo centro.
 */
function recortarModelo(m: BlueprintModel, r: Retangulo): BlueprintModel {
  const dentro = (p: Point) => p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;
  const spaces = m.spaces.flatMap((s) => {
    if (s.ring.length < 3) return [];
    if (s.ring.every(dentro) && s.holes.every((h) => h.every(dentro))) return [s];
    const ring = anelNoRetangulo(s.ring, r);
    return ring.length >= 3 ? [{ ...s, ring, holes: s.holes.map((h) => anelNoRetangulo(h, r)).filter((h) => h.length >= 3) }] : [];
  });
  const etiquetas = new Set(spaces.map((s) => s.labelUid).filter((u): u is string => !!u));
  return {
    ...m,
    ...aparar(m.walls, m.openings, r),
    spaces,
    labels: m.labels.filter((l) => etiquetas.has(l.uid)),
    componentes: (m.componentes ?? []).filter((c) => dentro(c.at)),
    guardaCorpos: (m.guardaCorpos ?? []).filter((g) => g.pontos.length > 0 && g.pontos.every(dentro)),
    boundaries: m.boundaries.filter((b) => dentro(centroDe([b.a, b.b]))),
    stairs: m.stairs.filter((e) => e.pontos.length > 0 && dentro(centroDe(e.pontos))),
    nucleos: (m.nucleos ?? []).filter((n) => n.ring.length > 0 && dentro(centroDe(n.ring))),
    muros: (m.muros ?? []).filter((x) => x.pontos.length > 0 && dentro(centroDe(x.pontos))),
  };
}

export interface PavimentoDesenhado {
  desenhos: Record<EstiloDaPlanta, DesenhoDaPlanta>;
  /**
   * Como vai à coluna: os cômodos de cada unidade em fração da imagem ([x, y], 4 casas) e, para o prédio exato no 3D
   * (P3), o contorno da unidade em mm do desenho — a união dos cômodos; ausente quando a união não fecha num anel só.
   */
  unidades: { unit_id: string; andar: number; poligonos: [number, number][][]; anelMm?: [number, number][] }[];
  /** Os cômodos com nome e sem unidade (hall, lazer), em fração. */
  comuns: { nome: string; poligono: [number, number][] }[];
  /** P3: o resto do andar (tudo o que não é das unidades enviadas), em mm do desenho — sai neutro no 3D. */
  comunsMm: [number, number][][];
}

/**
 * O desenho de um pavimento do plano nos três estilos (mesmo enquadramento) e os polígonos em fração da imagem.
 * `null` = nada a desenhar (o pavimento não tem parede nem cômodo).
 */
export function desenharPavimentoNoEspelho(model: BlueprintModel, pav: PavimentoDoPlano, rotuloDoUso?: RotuloDoUsoNoDesenho): PavimentoDesenhado | null {
  const base = modeloDoPavimentoDeVenda(model, pav.levelId, rotuloDoUso);
  const modelo = pav.recorte ? recortarModelo(base, pav.recorte) : base;
  const desenhos = planejarOsTresEstilos(modelo, pav.nome);
  if (!desenhos) return null;
  const d = desenhos.HUMANIZADA;
  const naImagem = (anel: readonly Point[]): [number, number][] =>
    anel.map((p) => {
      const f = fracaoDaImagem(d, d.noPapel(p));
      return [f.x, f.y];
    });
  const daUnidade = new Set((model.unidades ?? []).flatMap((u) => u.etiquetaUids));
  // P3: em mm inteiros, nas coordenadas do desenho — as mesmas do contorno da torre (`contorno_na_planta`).
  const emMm = (anel: readonly Ponto2[]): [number, number][] => anel.map((p) => [p.x, p.y]);
  const chaveDoAnel = (anel: readonly Point[]) => anel.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
  const dasEnviadas = new Set(pav.unidades.flatMap((u) => u.aneis.map(chaveDoAnel)));
  return {
    desenhos,
    unidades: pav.unidades.map((u) => {
      const contorno = contornoDaUnidade(u.aneis);
      return {
        unit_id: u.unitId,
        andar: u.andar,
        poligonos: u.aneis.filter((a) => a.length >= 3).map(naImagem),
        ...(contorno ? { anelMm: emMm(contorno) } : {}),
      };
    }),
    comunsMm: contornosDaUniao(modelo.spaces.filter((s) => s.ring.length >= 3 && !dasEnviadas.has(chaveDoAnel(s.ring))).map((s) => s.ring)).map(emMm),
    comuns: modelo.spaces
      .filter((s) => s.ring.length >= 3 && (s.name ?? '').trim() && !(s.labelUid && daUnidade.has(s.labelUid)))
      .map((s) => ({ nome: (s.name ?? '').trim(), poligono: naImagem(s.ring) })),
  };
}

/** Os px por mm de papel da imagem do pavimento: os da planta, menos quando o lado maior passaria do máximo. */
export function pxPorMmDoPavimento(desenho: DesenhoDaPlanta): number {
  const lado = Math.max(desenho.caixa.largura, desenho.caixa.altura);
  return lado > 0 ? Math.min(PX_POR_MM_DA_PLANTA, LADO_MAXIMO_DA_PLANTA_DO_ANDAR_PX / lado) : PX_POR_MM_DA_PLANTA;
}

/** A planta do prédio que uma torre tem no Espelho (o que a tela da Planta precisa para dizer "desatualizada"). */
export interface PlantaDoPredioNaTorre {
  assinatura: string | null;
  em: string | null;
}

export interface SituacaoDoPredioNoEspelho {
  tipo: 'NUNCA' | 'EM_DIA' | 'MUDOU';
  /** O envio mais recente entre as torres do plano. */
  enviadoEm: string | null;
  /** As torres cujo desenho ou ligações mudaram depois do envio (ou que nunca receberam a planta). */
  desatualizadas: string[];
}

/** NUNCA = nenhuma torre do plano tem planta; MUDOU = alguma tem assinatura diferente (ou não tem); EM_DIA = todas iguais. */
export function situacaoDoPredioNoEspelho(plano: PlanoDoPredio, gravadas: ReadonlyMap<string, PlantaDoPredioNaTorre>): SituacaoDoPredioNoEspelho {
  const enviadas = plano.torres.map((t) => gravadas.get(t.torreId)).filter((g): g is PlantaDoPredioNaTorre => !!g);
  if (enviadas.length === 0) return { tipo: 'NUNCA', enviadoEm: null, desatualizadas: [] };
  const enviadoEm = enviadas.map((g) => g.em).filter((em): em is string => !!em).sort().at(-1) ?? null;
  const desatualizadas = plano.torres.filter((t) => gravadas.get(t.torreId)?.assinatura !== t.assinatura).map((t) => t.torre);
  return { tipo: desatualizadas.length ? 'MUDOU' : 'EM_DIA', enviadoEm, desatualizadas };
}

/** Por que não há o que enviar: nenhuma unidade do desenho ligada a uma unidade das torres. */
export const MOTIVO_SEM_UNIDADE_LIGADA =
  'Nenhuma unidade do desenho está ligada a uma unidade das torres do Empreendimento — ligue em Ambientes › "Trazer unidades do Empreendimento".';

/** "térreo, 1–3, 5": os andares do Empreendimento em faixas (três ou mais seguidos viram "a–b"). */
export function textoDosAndares(andares: readonly number[]): string {
  const nome = (n: number) => (n === 0 ? 'térreo' : String(n));
  const partes: string[] = [];
  const ord = [...new Set(andares)].sort((a, b) => a - b);
  for (let i = 0; i < ord.length; ) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1] === ord[j] + 1) j++;
    if (j - i >= 2) partes.push(`${nome(ord[i])}–${nome(ord[j])}`);
    else for (let k = i; k <= j; k++) partes.push(nome(ord[k]));
    i = j + 1;
  }
  return partes.join(', ');
}
