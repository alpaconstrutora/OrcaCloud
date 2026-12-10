/** Guarda-corpo por peças (10/12/2026): a pintura das pegadas na tela, num contexto falso. Dados sintéticos. */
import { describe, expect, it } from 'vitest';
import { pintarPegadasNaTela } from '../utils/blueprintPegadasNaTela';
import type { PegadaDaPeca } from '../utils/blueprintGuardaCorpoPecas';

function contextoFalso() {
  const chamadas: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (alvo, k: string) => (k in alvo ? alvo[k] : (...args: unknown[]) => chamadas.push(`${k}(${JSON.stringify(args)})`)),
    set: (alvo, k: string, v) => {
      alvo[k] = v;
      chamadas.push(`${k}=${JSON.stringify(v)}`);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, chamadas };
}
const quadrado = (preenchimento: string | null, linhas = 0): PegadaDaPeca => ({
  pecaId: 'p1',
  contorno: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
  preenchimento,
  linhas: Array.from({ length: linhas }, () => ({ a: { x: 0, y: 0 }, b: { x: 10, y: 10 } })),
  zMaxMm: 100,
});
const id = (p: { x: number; y: number }) => p;

describe('pintarPegadasNaTela', () => {
  it('preenche na cor do material antes do fill, hachura e contorno; save/restore pareados', () => {
    const { ctx, chamadas } = contextoFalso();
    pintarPegadasNaTela(ctx, [quadrado('#f97316', 2)], id, { contorno: '#0f766e', tracejado: false });
    const iFill = chamadas.findIndex((c) => c.startsWith('fill('));
    expect(chamadas.slice(0, iFill).filter((c) => c.startsWith('fillStyle=')).pop()).toBe('fillStyle="#f97316"');
    expect(chamadas.filter((c) => c.startsWith('save(')).length).toBe(chamadas.filter((c) => c.startsWith('restore(')).length);
    expect(chamadas.some((c) => c === 'strokeStyle="#0f766e"')).toBe(true);
    expect(chamadas.some((c) => c === 'setLineDash([[6,4]])')).toBe(false);
  });

  it('sem preenchimento não chama fill; sugerido traceja o contorno', () => {
    const { ctx, chamadas } = contextoFalso();
    pintarPegadasNaTela(ctx, [quadrado(null)], id, { contorno: '#0f766e', tracejado: true });
    expect(chamadas.some((c) => c.startsWith('fill('))).toBe(false);
    expect(chamadas).toContain('setLineDash([[6,4]])');
  });
});
