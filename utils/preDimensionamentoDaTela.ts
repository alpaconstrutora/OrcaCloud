/**
 * O que a gaveta "Pré-dimensionar" mostra (F2 do plano docs/planos/2026-12-17-pre-dimensionamento-estrutural.md): o
 * cálculo de `preDimensionamento.ts` mais o resumo, a prévia no desenho e o quanto os pilares avançam nos ambientes.
 * Função pura: roda no Web Worker (`preDimensionamento.worker.ts`) e, sem ele, no fio principal.
 */
import { aplicarLote, contornoEmPlanta, pilarNoAndar, pointInPolygon, type BlueprintModel, type ObjectId, type Point, type Structural, type StructuralKind } from './blueprintKernel';
import type { ClasseDeAgressividade } from './blueprintArmadura';
import type { PecaPrevista } from './blueprintPilaresAutomaticos';
import {
  assinaturaDoPreDimensionamento, preDimensionar,
  type PecaPreDimensionada, type PreDimensionamentoGuardado, type ResultadoDoPreDimensionamento, type SecaoDaPeca,
} from './preDimensionamento';

export interface PedidoDePreDimensionamento {
  model: BlueprintModel;
  fckMpa: number;
  caa: ClasseDeAgressividade;
  guardado: PreDimensionamentoGuardado;
}

export interface AmbienteQuePerdeArea {
  id: ObjectId;
  nome: string;
  levelId: ObjectId;
  perdaM2: number;
}

export interface PreDimensionamentoDaTela extends Pick<ResultadoDoPreDimensionamento, 'pecas' | 'comandos' | 'aplicadas'> {
  /** Carga permanente e sobrecarga no pé do prédio, kN. */
  fundacaoKn: number;
  /** Pisos que o pilar mais carregado segura. */
  pisos: number;
  ambientes: AmbienteQuePerdeArea[];
  /** Pilares que chegam ao pé do prédio sem bloco de fundação. */
  pilaresSemBloco: number;
  /** A assinatura do desenho depois de aplicar, para saber mais tarde se ele mudou. */
  assinaturaDepois: string;
}

export function calcularPreDimensionamento({ model, fckMpa, caa, guardado }: PedidoDePreDimensionamento): PreDimensionamentoDaTela {
  const r = preDimensionar(model, { fckMpa, caa, guardado });
  const depois = r.comandos.length ? aplicarLote(model, r.comandos).model : model;
  return {
    pecas: r.pecas,
    comandos: r.comandos,
    aplicadas: r.aplicadas,
    fundacaoKn: r.descida.fundacao.g + r.descida.fundacao.q,
    pisos: r.descida.pilares.reduce((n, p) => Math.max(n, p.pisos), 0),
    ambientes: ambientesQuePerdemArea(model, r.pecas),
    pilaresSemBloco: new Set(r.descida.fundacoes.flatMap((f) => (f.blocoId === null && f.pilarId !== null ? [f.pilarId] : []))).size,
    assinaturaDepois: assinaturaDoPreDimensionamento(depois, { fckMpa, caa, guardado }),
  };
}

const cm = (mm: number) => (mm / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** A seção como se escreve na prancha, em cm: pilar 19 × 60, viga 14 × 50, laje 10, bloco 150 × 150 × 60. */
export function textoDaSecao(kind: StructuralKind, s: SecaoDaPeca, circular = false): string {
  if (kind === 'LAJE') return cm(s.alturaMm);
  if (kind === 'BLOCO_COROAMENTO') return `${cm(s.larguraMm)} × ${cm(s.profundidadeMm)} × ${cm(s.alturaMm)}`;
  if (kind !== 'PILAR') return `${cm(s.larguraMm)} × ${cm(s.alturaMm)}`;
  if (circular) return `Ø ${cm(s.larguraMm)}`;
  return `${cm(Math.min(s.larguraMm, s.profundidadeMm))} × ${cm(Math.max(s.larguraMm, s.profundidadeMm))}`;
}

const pecaCom = (s: Structural, sec: SecaoDaPeca): PecaPrevista => ({
  kind: s.kind,
  pontos: sec.centro ? [sec.centro] : s.pontos,
  larguraMm: sec.larguraMm,
  profundidadeMm: sec.profundidadeMm,
  rotacaoDeg: s.rotacaoDeg,
  circular: s.circular,
});

/** As peças que mudam no pavimento aberto, para o tracejado do desenho. No andar que repete um tipo, a seção dali. */
export function previaDoPreDimensionamento(model: BlueprintModel, pecas: readonly PecaPreDimensionada[], levelId: ObjectId): PecaPrevista[] {
  const porId = new Map((model.structures ?? []).map((s) => [s.id, s]));
  return pecas.flatMap((p) => {
    const s = p.muda ? p.ids.map((id) => porId.get(id)).find((x) => x?.levelId === levelId) : undefined;
    if (!s) return [];
    const { diametroMm = 0, propostas = [] } = p.estacas ?? {};
    const medida = p.estacas ? `· ${propostas.length} est.` : textoDaSecao(p.kind, p.proposta, s.circular);
    return [
      { ...pecaCom(s, p.proposta), rotulo: `${p.rotulo ?? ''} ${medida}`.trim() },
      ...propostas.map((at): PecaPrevista => ({ kind: 'ESTACA', pontos: [at], larguraMm: diametroMm, profundidadeMm: diametroMm, rotacaoDeg: 0, circular: true })),
    ];
  });
}

/** "Torre · 2º pav a 5º pav": o primeiro e o último nome, sem repetir o começo comum ("Torre · "). Nomes de baixo para cima. */
export function textoDosAndares(nomes: readonly string[]): string {
  const [a, b] = [nomes[0] ?? '', nomes[nomes.length - 1] ?? ''];
  if (nomes.length < 2 || a === b) return a;
  const comum = /^.* · /.exec(a)?.[0] ?? '';
  return `${a} a ${b.startsWith(comum) ? b.slice(comum.length) : b}`;
}

/** O pilar do tipo que muda de seção subindo, como na prancha: "19 × 60 de 2º pav a 5º pav · 19 × 40 de 6º pav a 8º pav". */
export function textoDaSecaoPorAndar(model: BlueprintModel, s: Structural): string | null {
  if (!s.porAndar?.length) return null;
  const trechos: { secao: string; nomes: string[] }[] = [];
  for (const l of model.levels.filter((n) => n.id === s.levelId || n.tipoDeId === s.levelId).sort((a, b) => a.elevationMm - b.elevationMm)) {
    const secao = textoDaSecao('PILAR', pilarNoAndar(s, l.id), s.circular);
    const ultimo = trechos[trechos.length - 1];
    if (ultimo?.secao === secao) ultimo.nomes.push(l.name);
    else trechos.push({ secao, nomes: [l.name] });
  }
  return trechos.map((t) => `${t.secao} ${t.nomes.length > 1 ? 'de' : 'em'} ${textoDosAndares(t.nomes)}`).join(' · ');
}

/** Passo da amostragem da área, mm (ajustado para caber inteiro no pilar). */
const GRADE = 10;

/**
 * Quanto do piso os pilares novos tomam de cada ambiente, além do que os atuais já tomavam. Conta só o que sai para fora
 * das paredes; a área útil do app é medida pelas paredes e não muda com o pilar.
 */
export function ambientesQuePerdemArea(model: BlueprintModel, pecas: readonly PecaPreDimensionada[]): AmbienteQuePerdeArea[] {
  const porId = new Map((model.structures ?? []).map((s) => [s.id, s]));
  const perda = new Map<ObjectId, number>();
  for (const [p, id] of pecas.flatMap((p) => (p.kind === 'PILAR' && p.muda ? p.ids.map((id) => [p, id] as const) : []))) {
    const s = porId.get(id);
    if (!s) continue;
    const [antes, depois] = [contornoEmPlanta(s), contornoEmPlanta({ ...s, larguraMm: p.proposta.larguraMm, profundidadeMm: p.proposta.profundidadeMm, pontos: [p.proposta.centro ?? s.pontos[0]] })];
    const xs = [...antes, ...depois].map((k) => k.x);
    const ys = [...antes, ...depois].map((k) => k.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const ambientes = model.spaces.filter((e) => e.levelId === s.levelId);
    const paredes = model.walls.filter((w) => w.levelId === s.levelId && distancia(w.a, w.b, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }) < Math.hypot(x1 - x0, y1 - y0) / 2 + w.thicknessMm / 2);
    const [nx, ny] = [Math.ceil((x1 - x0) / GRADE), Math.ceil((y1 - y0) / GRADE)];
    const celulaM2 = ((x1 - x0) / nx) * ((y1 - y0) / ny) / 1e6;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const k = { x: x0 + ((i + 0.5) / nx) * (x1 - x0), y: y0 + ((j + 0.5) / ny) * (y1 - y0) };
        const sinal = Number(pointInPolygon(depois, k)) - Number(pointInPolygon(antes, k));
        if (!sinal || paredes.some((w) => distancia(w.a, w.b, k) <= w.thicknessMm / 2)) continue;
        const e = ambientes.find((a) => pointInPolygon(a.ring, k) && !a.holes.some((h) => pointInPolygon(h, k)));
        if (e) perda.set(e.id, (perda.get(e.id) ?? 0) + sinal * celulaM2);
      }
    }
  }
  return model.spaces
    .flatMap((e) => ((perda.get(e.id) ?? 0) >= 0.005 ? [{ id: e.id, nome: e.name ?? '', levelId: e.levelId, perdaM2: perda.get(e.id)! }] : []))
    .sort((a, b) => b.perdaM2 - a.perdaM2);
}

function distancia(a: Point, b: Point, p: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
