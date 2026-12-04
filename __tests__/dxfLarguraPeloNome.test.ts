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

describe('o nome não empurra a porta para dentro de parede nem de outra porta (revisão de 04/12/2026)', () => {
  const pd = (ax: number, ay: number, bx: number, by: number, e = 150): ParedeDoDxf => ({
    a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
  });
  type Arco = { camada: string; centro: { x: number; y: number }; raio: number; anguloInicial: number; anguloFinal: number };
  const importar = (paredes: ParedeDoDxf[], arcos: Arco[]) => {
    const r = aberturasDoDxf(paredes, { segmentos: [] as SegmentoDxf[], arcos }, 1, 'Parede 15cm', 2800, undefined, { janela: [], porta: arcos.map((a) => a.camada) });
    return { r, portas: r.paredes.flatMap((p) => p.aberturas.filter((a) => a.kind === 'door')) };
  };
  const NOME = 'Porta de abrir 90 cm';

  it('dobradiça no FIM do buraco: a porta cresce para o começo e continua terminando na dobradiça', () => {
    const { r, portas } = importar([pd(0, 0, 2000, 0), pd(2897, 0, 6000, 0)], [{ camada: NOME, centro: { x: 2897, y: 75 }, raio: 897, anguloInicial: 90, anguloFinal: 180 }]);
    expect(portas.map((p) => [p.offsetMm, p.widthMm, p.hingeAtStart])).toEqual([[1997, 900, false]]);
    expect(r.paredes.flatMap((p) => p.aberturas).some((a) => 'nomesDaLargura' in a)).toBe(false);
  });

  it('no canto, crescer entraria no corpo da parede perpendicular: fica o vão, e o resumo aponta', () => {
    const { r, portas } = importar([pd(0, -3000, 0, 75), pd(945, 0, 4000, 0)], [{ camada: NOME, centro: { x: 945, y: 0 }, raio: 870, anguloInicial: 90, anguloFinal: 180 }]);
    expect(portas.map((p) => [p.offsetMm, p.widthMm])).toEqual([[75, 870]]);
    expect(r.resumo.larguraDivergente).toEqual([{ nome: NOME, declaradaMm: 900, medidaMm: 870 }]);
  });

  it('duas portas dos lados de um pilarete não crescem as duas para o mesmo pilarete', () => {
    const { portas } = importar([pd(0, 0, 2000, 0), pd(2870, 0, 2900, 0), pd(3770, 0, 6000, 0)], [
      { camada: NOME, centro: { x: 2000, y: 0 }, raio: 870, anguloInicial: 0, anguloFinal: 90 },
      { camada: NOME, centro: { x: 3770, y: 0 }, raio: 870, anguloInicial: 90, anguloFinal: 180 },
    ]);
    const iv = portas.map((p) => [p.offsetMm, p.offsetMm + p.widthMm]).sort((a, b) => a[0] - b[0]);
    expect(iv[0][1]).toBeLessThanOrEqual(iv[1][0]);
  });
});
