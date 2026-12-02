/**
 * PORTA DE CORREDOR e FAIXA COLADA (02/12/2026, prancha do tipo): as duas portas de um corredor saíam
 * deitadas numa "parede" de 50 mm ao longo dele (um revestimento colado na face da parede), com uma
 * "janela" de 3,85 m entre elas.
 */
import { describe, expect, it } from 'vitest';
import type { ArcoDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const parede = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
});
const arco = (x: number, y: number, raio: number, de: number, ate: number) =>
  ({ camada: 'PORTAS', centro: { x, y }, raio, anguloInicial: de, anguloFinal: ate }) as ArcoDxf;
// Corredor de 1 m livre: parede de cima no eixo y=0 (faces ±75), de baixo no eixo y=−1150.
const CORREDOR = [parede(0, 0, 6000, 0, 150), parede(0, -1150, 6000, -1150, 150)];

describe('faixa colada na face', () => {
  it('par de linhas a 50 mm encostado na face de uma parede mais grossa não vira parede', () => {
    const { paredes } = aberturasDoDxf([parede(0, 0, 6000, 0, 150), parede(500, -100, 5500, -100, 50)], { segmentos: [], arcos: [] }, 1, 'Parede 15cm', 2800);
    expect(paredes.map((p) => p.espessuraMm)).toEqual([150]);
  });

  it('parede fina SOLTA (não colada em outra) continua', () => {
    const { paredes } = aberturasDoDxf([parede(0, 0, 6000, 0, 150), parede(500, -1000, 5500, -1000, 50)], { segmentos: [], arcos: [] }, 1, 'Parede 15cm', 2800);
    expect(paredes.map((p) => p.espessuraMm).sort()).toEqual([150, 50]);
  });
});

describe('porta de corredor', () => {
  it('a folha fechada atravessa o corredor: nasce a parede de eixo a eixo, com a porta no lugar da folha', () => {
    // Dobradiça em (3000, −80), folha de 858: aberta ao longo do corredor (180°), fechada para baixo (270°).
    const { paredes, resumo } = aberturasDoDxf(CORREDOR, { segmentos: [], arcos: [arco(3000, -80, 858, 180, 270)] }, 1, 'Parede 15cm', 2800);
    const nova = paredes.find((p) => p.a.x === 3000 && p.b.x === 3000)!;
    expect(nova).toBeTruthy();
    expect([nova.a.y, nova.b.y].sort((x, y) => x - y)).toEqual([-1150, 0]);
    expect(nova.aberturas).toHaveLength(1);
    expect(nova.aberturas[0]).toMatchObject({ kind: 'door', offsetMm: 80, widthMm: 858, hingeAtStart: true });
    expect(resumo.portas).toBe(1);
  });

  it('⚠️ já existe parede contínua nesse plano: não cria outra por cima (o arco não cria o vão)', () => {
    const { paredes } = aberturasDoDxf([...CORREDOR, parede(3000, 0, 3000, -1150, 150)], { segmentos: [], arcos: [arco(3000, -80, 858, 180, 270)] }, 1, 'Parede 15cm', 2800);
    expect(paredes.filter((p) => p.a.x === 3000 && p.b.x === 3000)).toHaveLength(1);
  });

  it('a folha que não chega perto da parede da frente não vira porta', () => {
    const corredorLargo = [parede(0, 0, 6000, 0, 150), parede(0, -2500, 6000, -2500, 150)];
    const { paredes } = aberturasDoDxf(corredorLargo, { segmentos: [], arcos: [arco(3000, -80, 858, 180, 270)] }, 1, 'Parede 15cm', 2800);
    expect(paredes).toHaveLength(2);
  });
});
