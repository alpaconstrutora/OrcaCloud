/**
 * Guarda-corpo por peças (10/12/2026): a pintura das pegadas na planta — o QUE pintar vem de `pegadasDoGuardaCorpo`.
 * Molde de `blueprintPinturaNaTela.ts`.
 */
import type { PegadaDaPeca } from './blueprintGuardaCorpoPecas';

export function pintarPegadasNaTela(
  ctx: CanvasRenderingContext2D,
  pegadas: readonly PegadaDaPeca[],
  paraTela: (p: { x: number; y: number }) => { x: number; y: number },
  estilo: { contorno: string; tracejado: boolean },
): void {
  // save/restore: o traço e o tracejado não vazam para o que se desenha depois.
  ctx.save();
  for (const p of pegadas) {
    if (p.contorno.length < 3) continue;
    const caminho = () => {
      ctx.beginPath();
      p.contorno.forEach((q, i) => {
        const t = paraTela(q);
        if (i === 0) ctx.moveTo(t.x, t.y);
        else ctx.lineTo(t.x, t.y);
      });
      ctx.closePath();
    };
    if (p.preenchimento) {
      caminho();
      ctx.fillStyle = p.preenchimento;
      ctx.fill();
    }
    if (p.linhas.length) {
      ctx.save();
      ctx.setLineDash([]);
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
    caminho();
    ctx.setLineDash(estilo.tracejado ? [6, 4] : []);
    ctx.strokeStyle = estilo.contorno;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}
