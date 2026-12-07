/**
 * CONTORNO DAS UNIDADES no canvas (07/12/2026): cada trecho sai com halo branco e, por cima, o tracejado violeta —
 * o mesmo traço da antiga "parede geminada", agora fechando a unidade inteira e só no trecho (não na parede toda).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  // 07/12/2026: fachada e área comum vão para a FACE DE FORA (`foraMm`), não o eixo.
  it('o trecho com face de fora é desenhado deslocado (meia parede), não no eixo', () => {
    const { ctx, tracos } = contextoFalso();
    desenharContornoDasUnidades(ctx, [{ a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, unidades: ['u1'], foraMm: -75 }], (p) => p);
    expect(tracos[1]).toMatchObject({ de: [0, -75], ate: [3000, -75] });
  });

  it('sem trechos não desenha nada', () => {
    const { ctx, tracos } = contextoFalso();
    desenharContornoDasUnidades(ctx, [], (p) => p);
    expect(tracos).toEqual([]);
  });
});

// Revisão de 07/12/2026: o traço antigo andava pelas paredes À VISTA, com o meio-tom de cada uma. O contorno vem dos
// ambientes — sem esta trava, ficava flutuando com a CONSTRUÇÃO oculta e a 100 % com outra disciplina isolada.
describe('teste-trava: o contorno segue a camada da arquitetura', () => {
  const fonte = (f: string) => readFileSync(resolve(__dirname, '../components/blueprint', f), 'utf8');
  it('o editor só passa o contorno com a arquitetura à vista (planta e tela Ambientes)', () => {
    expect(fonte('BlueprintEditor.tsx').match(/contornoDasUnidades(=\{|: )arquiteturaAVista \? contornoDasUnidadesDoNivel : undefined/g)).toHaveLength(2);
  });
  it('o canvas desenha em meio-tom quando as paredes do pavimento estão atenuadas, e não desenha sem parede à vista', () => {
    expect(fonte('BlueprintCanvas.tsx')).toMatch(/if \(contornoAVista && paredesDoNivel\.length > 0\) \{\s*meioTom\(paredesDoNivel\.some\(\(w\) => atenuados\.has\(w\.id\)\)\);/);
  });
});
