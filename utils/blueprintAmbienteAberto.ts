/**
 * AMBIENTE ABERTO PARA FORA (18/12/2026): varanda, área técnica — o que tem um trecho de lado sem parede dando para o
 * exterior (fechado por guarda-corpo ou separador). A parede entre ele e o quarto é de FACHADA, embora tenha ambiente
 * dos dois lados. Puro.
 */
import type { BlueprintModel, Space, Wall } from './blueprintKernel';
import { pointInPolygon } from './blueprintKernel';

type P = { x: number; y: number };

/** Menos que isto sem parede é encontro de peças (pilar, ponta que não encosta), não um lado aberto. */
const LADO_ABERTO_MIN_MM = 600;
const PASSO_MM = 100;

export const noAmbiente = (s: Space, p: P): boolean => pointInPolygon(s.ring, p as never) && !s.holes.some((h) => pointInPolygon(h, p as never));

function noCorpo(w: Wall, p: P): boolean {
  const dx = w.b.x - w.a.x;
  const dy = w.b.y - w.a.y;
  const L2 = dx * dx + dy * dy;
  if (L2 === 0) return false;
  const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / L2));
  return Math.hypot(p.x - w.a.x - t * dx, p.y - w.a.y - t * dy) <= w.thicknessMm / 2 + 10;
}

export function ambienteAberto(model: Pick<BlueprintModel, 'walls' | 'spaces'>, s: Space): boolean {
  const xs = s.ring.map((p) => p.x);
  const ys = s.ring.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 500, Math.max(...xs) + 500, Math.min(...ys) - 500, Math.max(...ys) + 500];
  const paredes = model.walls.filter(
    (w) => w.levelId === s.levelId && Math.max(w.a.x, w.b.x) >= x0 && Math.min(w.a.x, w.b.x) <= x1 && Math.max(w.a.y, w.b.y) >= y0 && Math.min(w.a.y, w.b.y) <= y1,
  );
  const outros = model.spaces.filter((o) => o.levelId === s.levelId && o.id !== s.id);
  for (let i = 0; i < s.ring.length; i++) {
    const a = s.ring[i];
    const b = s.ring[(i + 1) % s.ring.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < LADO_ABERTO_MIN_MM) continue;
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // Para que lado do lado i fica o ambiente: o outro é o de fora.
    const sinal = noAmbiente(s, { x: meio.x - u.y * 20, y: meio.y + u.x * 20 }) ? -1 : 1;
    const n = Math.ceil(L / PASSO_MM);
    let semParede = 0;
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) * L) / n;
      const p = { x: a.x + u.x * t, y: a.y + u.y * t };
      const fora = { x: p.x - sinal * u.y * 60, y: p.y + sinal * u.x * 60 };
      semParede = paredes.some((w) => noCorpo(w, p)) || outros.some((o) => noAmbiente(o, fora)) ? 0 : semParede + L / n;
      if (semParede >= LADO_ABERTO_MIN_MM) return true;
    }
  }
  return false;
}
