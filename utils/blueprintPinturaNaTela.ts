/**
 * Frente 3a, aparência (10/12/2026): as partes da esquadria no CANVAS da fachada e do corte (`ElevationCanvas`).
 * O QUE pintar vem de `pinturasDasPartes` — a mesma conta do PDF.
 */
import type { PinturaNaVista } from './blueprintAparenciaDaParte';

/** Frente 3a, aparência: preenchimento, hachura e contorno das partes — o QUE pintar vem de `pinturasDasPartes`. */
export function pintarPartesNaTela(
  ctx: CanvasRenderingContext2D,
  pinturas: readonly PinturaNaVista[],
  retangulo: (uMin: number, uMax: number, vMin: number, vMax: number) => { x: number; y: number; w: number; h: number },
  paraTela: (p: { x: number; y: number }) => { x: number; y: number },
): void {
  // save/restore: quem desenha depois (o símbolo das folhas) não pode herdar o traço do contorno.
  ctx.save();
  for (const p of pinturas) {
    const r = retangulo(p.uMin, p.uMax, p.vMin, p.vMax);
    if (p.preenchimento) {
      ctx.fillStyle = p.preenchimento;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    if (p.linhas.length) {
      ctx.save();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (const s of p.linhas) {
        const a = paraTela(s.a);
        const b = paraTela(s.b);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (p.contorno) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.75;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
  }
  ctx.restore();
}
