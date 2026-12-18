/**
 * ONDE A PEÇA ESTÁ (17/12/2026 — saiu de `blueprintLevantamento.ts`): o pavimento e, quando há, o ambiente, a parede ou
 * um ponto dela. Usado pelo levantamento (a torre e a unidade de cada linha) e pela planta (a parte da OUTRA torre,
 * em cinza e travada no pavimento de uma torre só).
 */
import { pointInPolygon, type BlueprintModel, type Point } from './blueprintKernel';

/** Onde a peça está: o pavimento e, quando há, o ambiente, a parede ou um ponto dela. */
export interface PecaNoDesenho {
  /** O id da peça (o que o canvas e a seleção usam). */
  id: string;
  levelId: string;
  spaceId?: string;
  wallId?: string;
  /** A porta/janela (a torre dela sai dos ambientes dos lados, não da parede inteira). */
  openingId?: string;
  ponto?: Point;
  ehAmbiente?: true;
}

const meio = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const media = (ps: readonly Point[]): Point | undefined =>
  ps.length === 0 ? undefined : { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };

/** Um ponto da peça, para achar o ambiente em que ela está: `at`, o meio de `a`–`b`, o centro de `pontos`/`ring`. */
function pontoDe(x: Record<string, unknown>): Point | undefined {
  const ehPonto = (p: unknown): p is Point => !!p && typeof (p as Point).x === 'number' && typeof (p as Point).y === 'number';
  if (ehPonto(x.at)) return x.at;
  if (ehPonto(x.a) && ehPonto(x.b)) return meio(x.a, x.b);
  for (const k of ['pontos', 'ring', 'contorno'] as const) {
    const v = x[k];
    if (Array.isArray(v) && v.every(ehPonto)) return media(v);
  }
  return undefined;
}

/**
 * uid (ou id, no ambiente sem etiqueta) → onde a peça está. As listas do modelo com `uid` e `levelId` entram todas —
 * uma peça nova do kernel entra sem mexer aqui; a abertura herda o pavimento e a parede da parede dela.
 */
export function indiceDasPecas(model: BlueprintModel): Map<string, PecaNoDesenho> {
  const out = new Map<string, PecaNoDesenho>();
  for (const s of model.spaces) {
    const p: PecaNoDesenho = { id: s.id, levelId: s.levelId, spaceId: s.id, ehAmbiente: true };
    out.set(s.id, p);
    if (s.labelUid) out.set(s.labelUid, p);
  }
  const paredes = new Map(model.walls.map((w) => [w.id, w]));
  for (const w of model.walls) out.set(w.uid, { id: w.id, levelId: w.levelId, wallId: w.id, ponto: meio(w.a, w.b) });
  for (const o of model.openings) {
    const w = paredes.get(o.wallId);
    if (w) out.set(o.uid, { id: o.id, levelId: w.levelId, wallId: w.id, openingId: o.id });
  }
  for (const [chave, lista] of Object.entries(model)) {
    if (!Array.isArray(lista) || chave === 'levels' || chave === 'walls' || chave === 'openings' || chave === 'spaces') continue;
    for (const x of lista as unknown[]) {
      if (!x || typeof x !== 'object') continue;
      const r = x as Record<string, unknown>;
      if (typeof r.uid !== 'string' || typeof r.levelId !== 'string' || out.has(r.uid)) continue;
      out.set(r.uid, { id: typeof r.id === 'string' ? r.id : r.uid, levelId: r.levelId, ponto: pontoDe(r) });
    }
  }
  return out;
}

/** O ambiente do pavimento que contém o ponto (fora dos furos); undefined = nenhum. */
export function ambienteDoPontoNoPavimento(model: BlueprintModel, levelId: string, p: Point): string | undefined {
  return model.spaces.find((s) => s.levelId === levelId && s.ring.length >= 3 && pointInPolygon(s.ring, p) && !s.holes.some((h) => pointInPolygon(h, p)))?.id;
}
