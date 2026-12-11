/**
 * GUARDA-CORPO NAS VISTAS (entrega 2, 10/12/2026 — `docs/planos/2026-12-10-guarda-corpo-entrega2-plano.md`).
 *
 * Fachada, corte, PDF e DXF leem a MESMA conta da planta, do 3D e do orçamento (`solidosDoGuardaCorpo`): cada sólido
 * vira um retângulo no plano da vista (`u × v`, com a profundidade para o algoritmo do pintor). Sem peça com tamanho,
 * o desenho simples — uma caixa por trecho com a espessura do guarda-corpo, como o painel do 3D de hoje.
 *
 * ⚠️ Daqui só se importa TIPO de `blueprintElevation`/`blueprintCorte`: as duas importam este módulo.
 */
import { DEFAULT_TOLERANCE_MM, ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM, type ArranjoDePeca, type BlueprintModel, type GuardaCorpo, type MaterialDeGuardaCorpo, type ObjectId, type Point } from './blueprintKernel';
import type { BaseElevacao } from './blueprintElevation';
import { pontosDesenhadosDoGuardaCorpo, type ParedeDaLinha } from './blueprintGuardaCorpoNaParede';
import { aparenciaDaPeca, desenhaPorPecas, solidosDoGuardaCorpo, type SolidoDaPeca } from './blueprintGuardaCorpoPecas';
import type { PinturaNaVista } from './blueprintAparenciaDaParte';
import type { Material } from './blueprintMateriais';
import { linhasDoPadrao } from './blueprintPadroes';

export interface RetanguloDoGuardaCorpo {
  /** null = o desenho simples. */
  pecaId: string | null;
  arranjo: ArranjoDePeca | null;
  /** O código do material da peça (biblioteca), copiado para quem pinta. */
  material: string | null;
  uMin: number;
  uMax: number;
  /** Cota ABSOLUTA (com a do pavimento), mm inteiros. */
  vMin: number;
  vMax: number;
  /** `round(dot(centro, d))` — maior = mais longe de quem olha. */
  profundidade: number;
  /** Só o corte põe true: o plano atravessa o sólido e o retângulo é a SEÇÃO. */
  cortado: boolean;
}

export interface GuardaCorpoNaVista {
  guardaCorpoId: ObjectId;
  levelId: ObjectId;
  vedacao: MaterialDeGuardaCorpo;
  /** Sem peça com tamanho (`desenhaPorPecas` falso): o desenho simples. */
  simples: boolean;
  retangulos: RetanguloDoGuardaCorpo[];
}

/**
 * Os sólidos que as vistas desenham: os das peças ou, no desenho simples, uma caixa por trecho dos pontos desenhados
 * — largura `espessuraMm` (ou a nominal), do piso à altura (`pecaId` vazio).
 */
export function solidosDaVista(g: GuardaCorpo, paredes: readonly ParedeDaLinha[]): SolidoDaPeca[] {
  if (desenhaPorPecas(g)) return solidosDoGuardaCorpo(g, paredes);
  const pontos = pontosDesenhadosDoGuardaCorpo(g.pontos, paredes);
  const saida: SolidoDaPeca[] = [];
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1];
    const b = pontos[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) continue;
    saida.push({
      pecaId: '',
      arranjo: 'PAINEL',
      trecho: i,
      centro: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      direcao: { x: (b.x - a.x) / L, y: (b.y - a.y) / L },
      comprimentoMm: L,
      larguraMm: g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM,
      zMinMm: 0,
      zMaxMm: g.alturaMm,
    });
  }
  return saida;
}

/** Os quatro cantos do sólido em planta. */
export function cantosDoSolido(s: SolidoDaPeca): Point[] {
  const u = s.direcao;
  const n = { x: -u.y, y: u.x };
  const c = s.comprimentoMm / 2;
  const l = s.larguraMm / 2;
  const canto = (a: number, b: number): Point => ({ x: s.centro.x + u.x * a + n.x * b, y: s.centro.y + u.y * a + n.y * b });
  return [canto(-c, -l), canto(c, -l), canto(c, l), canto(-c, l)];
}

const dot = (p: Point, v: Point) => p.x * v.x + p.y * v.y;

/** O sólido no plano da vista: o mín/máx de `u` dos cantos, a faixa de altura na cota absoluta, arredondados ao mm. */
export function retanguloDoSolido(
  s: SolidoDaPeca,
  base: Pick<BaseElevacao, 'u' | 'd'>,
  elevacaoDoNivelMm: number,
): Omit<RetanguloDoGuardaCorpo, 'pecaId' | 'arranjo' | 'material' | 'cortado'> {
  const us = cantosDoSolido(s).map((p) => dot(p, base.u));
  return {
    uMin: Math.round(Math.min(...us)),
    uMax: Math.round(Math.max(...us)),
    vMin: Math.round(elevacaoDoNivelMm + s.zMinMm),
    vMax: Math.round(elevacaoDoNivelMm + s.zMaxMm),
    profundidade: Math.round(dot(s.centro, base.d)),
  };
}

/** Peça (ou caixa simples) que some em `u` — vista de topo, mais fina que a tolerância. */
export const degenerado = (r: { uMin: number; uMax: number }) => r.uMax - r.uMin < DEFAULT_TOLERANCE_MM;

/** As paredes do pavimento do guarda-corpo — a mesma chamada do 3D e do orçamento. */
export const paredesDoGuardaCorpo = (model: BlueprintModel, g: GuardaCorpo): ParedeDaLinha[] => model.walls.filter((w) => w.levelId === g.levelId);

/** De onde vem a peça do retângulo: id, arranjo e código do material (null no desenho simples). */
export function origemDoSolido(g: GuardaCorpo, s: SolidoDaPeca): Pick<RetanguloDoGuardaCorpo, 'pecaId' | 'arranjo' | 'material'> {
  if (!s.pecaId) return { pecaId: null, arranjo: null, material: null };
  const p = g.pecas?.find((x) => x.id === s.pecaId);
  return { pecaId: s.pecaId, arranjo: s.arranjo, material: p?.material ?? null };
}

/**
 * Os guarda-corpos dos pavimentos da vista, na fachada. Com peças, um retângulo por sólido; no desenho simples, UM
 * retângulo só — o envelope das caixas, sem preenchimento —, com a profundidade da média dos pontos desenhados.
 */
export function guardaCorposNaFachada(model: BlueprintModel, levelIds: readonly ObjectId[], base: Pick<BaseElevacao, 'u' | 'd'>): GuardaCorpoNaVista[] {
  const saida: GuardaCorpoNaVista[] = [];
  for (const g of model.guardaCorpos ?? []) {
    if (!levelIds.includes(g.levelId)) continue;
    const nivel = model.levels.find((l) => l.id === g.levelId);
    if (!nivel) continue;
    const paredes = paredesDoGuardaCorpo(model, g);
    const simples = !desenhaPorPecas(g);
    const solidos = solidosDaVista(g, paredes);
    let retangulos: RetanguloDoGuardaCorpo[] = solidos
      .map((s) => ({ ...origemDoSolido(g, s), ...retanguloDoSolido(s, base, nivel.elevationMm), cortado: false }))
      .filter((r) => !degenerado(r));
    if (simples && retangulos.length > 0) {
      const pontos = pontosDesenhadosDoGuardaCorpo(g.pontos, paredes);
      const meio = { x: pontos.reduce((t, p) => t + p.x, 0) / pontos.length, y: pontos.reduce((t, p) => t + p.y, 0) / pontos.length };
      retangulos = [
        {
          pecaId: null,
          arranjo: null,
          material: null,
          uMin: Math.min(...retangulos.map((r) => r.uMin)),
          uMax: Math.max(...retangulos.map((r) => r.uMax)),
          vMin: retangulos[0].vMin,
          vMax: retangulos[0].vMax,
          profundidade: Math.round(dot(meio, base.d)),
          cortado: false,
        },
      ];
    }
    if (retangulos.length === 0) continue;
    saida.push({ guardaCorpoId: g.id, levelId: g.levelId, vedacao: g.material, simples, retangulos });
  }
  return saida;
}

// ─── Pintura (tela e PDF) ────────────────────────────────────────────────────────────────────────────────────────────

export interface PinturaDoGuardaCorpo extends PinturaNaVista {
  profundidade: number;
  cortado: boolean;
}

/**
 * Como pintar cada retângulo, na ordem de `retangulos`; o contorno sempre. Fachada: a cor DECLARADA do material e a
 * hachura dele (peça sem material = só contorno, como a esquadria). Corte: a seção cheia na cor da peça (material ou o
 * padrão por vedação da entrega 1); o que está atrás, só contorno. Desenho simples: sem preenchimento; atravessado, na
 * cor do painel da vedação. Sem transparência: o papel não compõe alfa.
 */
export function pinturasDoGuardaCorpo(g: GuardaCorpoNaVista, porCodigo: ReadonlyMap<string, Material> | undefined, modo: 'FACHADA' | 'CORTE'): PinturaDoGuardaCorpo[] {
  return g.retangulos.map((r) => {
    const base = { uMin: r.uMin, uMax: r.uMax, vMin: r.vMin, vMax: r.vMax, profundidade: r.profundidade, cortado: r.cortado, contorno: true };
    if (!r.arranjo) {
      const cor = r.cortado ? aparenciaDaPeca({ arranjo: 'PAINEL' }, g.vedacao).cor : null;
      return { ...base, preenchimento: cor, linhas: [] };
    }
    if (modo === 'CORTE' && !r.cortado) return { ...base, preenchimento: null, linhas: [] };
    const ap = aparenciaDaPeca({ arranjo: r.arranjo, material: r.material ?? undefined }, g.vedacao, porCodigo);
    const anel: Point[] = [
      { x: r.uMin, y: r.vMin },
      { x: r.uMax, y: r.vMin },
      { x: r.uMax, y: r.vMax },
      { x: r.uMin, y: r.vMax },
    ];
    return {
      ...base,
      preenchimento: r.cortado ? ap.cor : ap.corDoMaterial,
      linhas: ap.hachura ? linhasDoPadrao(ap.hachura, anel, [], 0) : [],
    };
  });
}
