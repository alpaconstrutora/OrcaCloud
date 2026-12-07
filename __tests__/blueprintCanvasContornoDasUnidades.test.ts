/**
 * CONTORNO DAS UNIDADES no canvas (07/12/2026): cada trecho sai com halo branco e, por cima, o tracejado violeta —
 * o mesmo traço da antiga "parede geminada", agora fechando a unidade inteira e só no trecho (não na parede toda).
 */
import { describe, expect, it } from 'vitest';
import { desenharContornoDasUnidades } from '../components/blueprint/BlueprintCanvas';

function contextoFalso() {
  const tracos: { de: [number, number]; ate: [number, number]; cor: string; largura: number; tracejado: number[] }[] = [];
  let de: [number, number] = [0, 0];
  let ate: [number, number] = [0, 0];
  let tracejado: number[] = [];
  const ctx = {
    strokeStyle: '',
    lineWidth: 1,
    save() {},
    restore() {},
    beginPath() {},
    setLineDash(d: number[]) {
      tracejado = d;
    },
    moveTo(x: number, y: number) {
      de = [x, y];
    },
    lineTo(x: number, y: number) {
      ate = [x, y];
    },
    stroke() {
      tracos.push({ de, ate, cor: String(ctx.strokeStyle), largura: ctx.lineWidth, tracejado });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, tracos };
}

describe('desenharContornoDasUnidades', () => {
  it('cada trecho: halo branco cheio e tracejado violeta [8,5], nas coordenadas de tela', () => {
    const { ctx, tracos } = contextoFalso();
    const paraTela = (p: { x: number; y: number }) => ({ x: p.x / 10, y: p.y / 10 });
    desenharContornoDasUnidades(ctx, [{ a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, unidades: ['u1'] }], paraTela);
    expect(tracos).toEqual([
      { de: [0, 0], ate: [300, 0], cor: 'rgba(255,255,255,0.9)', largura: 5, tracejado: [] },
      { de: [0, 0], ate: [300, 0], cor: '#7c3aed', largura: 2, tracejado: [8, 5] },
    ]);
  });

  it('sem trechos não desenha nada', () => {
    const { ctx, tracos } = contextoFalso();
    desenharContornoDasUnidades(ctx, [], (p) => p);
    expect(tracos).toEqual([]);
  });
});
