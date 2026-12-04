/**
 * LARGURA DA PORTA PELO NOME DA CAMADA (04/12/2026). Pedido do usuário: "Primeiro o app verifica a dimensão
 * da aberta e confere com a camada. Vou nomear as camadas da seguinte forma. Porta de abrir 90 cm, Porta de
 * abrir 80cm. Ao importar fazer o pareamento. Se não houver camada nomeada. Seguir a dimensão do vão."
 * Decisão: até 5 cm de diferença vale o NOME; acima vale o VÃO e a porta vai para o resumo.
 */
import { describe, expect, it } from 'vitest';
import type { SegmentoDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, larguraDoNome, type ParedeDoDxf } from '../utils/dxfParaKernel';

describe('larguraDoNome', () => {
  it('número COM unidade, ou a forma largura × altura', () => {
    expect(larguraDoNome('Porta de abrir 90 cm')).toBe(900);
    expect(larguraDoNome('Porta de abrir 80cm')).toBe(800);
    expect(larguraDoNome('PORTA 900 mm')).toBe(900);
    expect(larguraDoNome('porta 0,90 m')).toBe(900);
    expect(larguraDoNome('porta 0.9m')).toBe(900);
    expect(larguraDoNome('P 90x210')).toBe(900);
    expect(larguraDoNome('PORTA 900X2100')).toBe(900);
    expect(larguraDoNome('Porta de correr 2 folhas 160 cm')).toBe(1600);
  });

  it('⚠️ número solto é código, não largura — os nomes das plantas reais continuam sem largura', () => {
    for (const nome of ['PORTA - P1', 'P12 - Porta', 'PORTAS', 'P90', 'PORTA DE CORRER', 'PORTAS 2 FOLHAS', 'PORTA - P7 (2)', 'P13']) {
      expect(larguraDoNome(nome)).toBeNull();
    }
  });

  it('medida fora do que é porta não vale (0,5 cm, 90 m)', () => {
    expect(larguraDoNome('porta 5 mm')).toBeNull();
    expect(larguraDoNome('porta 90 m')).toBeNull();
  });
});

describe('o nome manda dentro de 5 cm; acima, o vão — e o resumo aponta', () => {
  const parede = (ax: number, ay: number, bx: number, by: number, e = 150): ParedeDoDxf => ({
    a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
  });
  /** Porta de abrir num buraco de `vao` a partir de x=2000: arco de raio `vao` com a dobradiça no começo. */
  function importar(camada: string, vao: number) {
    const fim = 2000 + vao;
    const arcos = [{ camada, centro: { x: 2000, y: 75 }, raio: vao, anguloInicial: 0, anguloFinal: 90 }];
    const r = aberturasDoDxf([parede(0, 0, 2000, 0), parede(fim, 0, fim + 3000, 0)], { segmentos: [] as SegmentoDxf[], arcos }, 1, 'Parede 15cm', 2800, undefined, { janela: [], porta: [camada] });
    const portas = r.paredes.flatMap((p) => p.aberturas.filter((a) => a.kind === 'door'));
    return { portas, resumo: r.resumo };
  }

  it('vão de 897 na camada "Porta de abrir 90 cm" sai com 900, sem aviso', () => {
    const { portas, resumo } = importar('Porta de abrir 90 cm', 897);
    expect(portas.map((p) => p.widthMm)).toEqual([900]);
    expect(resumo.larguraDivergente).toEqual([]);
  });

  it('vão de 700 na camada "Porta de abrir 90 cm": fica o vão e o resumo aponta', () => {
    const { portas, resumo } = importar('Porta de abrir 90 cm', 700);
    expect(portas.map((p) => p.widthMm)).toEqual([700]);
    expect(resumo.larguraDivergente).toEqual([{ nome: 'Porta de abrir 90 cm', declaradaMm: 900, medidaMm: 700 }]);
  });

  it('sem largura no nome: o vão', () => {
    const { portas, resumo } = importar('PORTAS', 897);
    expect(portas.map((p) => p.widthMm)).toEqual([897]);
    expect(resumo.larguraDivergente).toEqual([]);
  });

  it('a porta de abrir ajusta pelo lado da FECHADURA: a dobradiça fica no batente', () => {
    const { portas } = importar('Porta de abrir 90 cm', 897);
    // dobradiça no começo do buraco (x=2000) → a porta continua começando ali.
    expect(portas.map((p) => [p.offsetMm, p.hingeAtStart])).toEqual([[2000, true]]);
  });
});
