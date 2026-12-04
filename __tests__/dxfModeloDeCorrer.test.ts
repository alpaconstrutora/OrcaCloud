/**
 * O MODELO DA PORTA DE CORRER NA IMPORTAÇÃO (03/12/2026, kernel 0.110.0). Decisão do usuário: o vão
 * largo vira porta de correr de DUAS FOLHAS e o estreito, de DESLIZAR — "mas deve obedecer a hierarquia,
 * ou seja, quando vier com esse nome da importação deve fazer". O nome escrito manda (o do bloco antes
 * do da camada); a largura só decide quando nenhum nome diz o modelo.
 */
import { describe, expect, it } from 'vitest';
import type { SegmentoDxf } from '../utils/dxfLeitor';
import { aberturasDoDxf, modeloDaCorrerImportada, modeloDeCorrerPeloNome, type ParedeDoDxf } from '../utils/dxfParaKernel';

const parede = (ax: number, ay: number, bx: number, by: number, e = 150): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 15cm',
});
const traco = (camada: string, ax: number, ay: number, bx: number, by: number, bloco?: string) =>
  ({ camada, a: { x: ax, y: ay }, b: { x: bx, y: by }, ...(bloco ? { bloco } : {}) }) as SegmentoDxf;
const PAPEIS = { janela: ['JANELAS'], porta: ['PORTAS', 'PORTA DE CORRER', 'PORTA EMBUTIDA', 'PORTAS INTERNAS', 'PORTAS 2 FOLHAS'] };
/** Buraco de `largura` a partir de x=2000, com a linha dupla da folha na camada (e bloco) dados. */
function modelo(camada: string, largura: number, bloco?: string): string[] {
  const fim = 2000 + largura;
  const leitura = { segmentos: [traco(camada, 2000, 40, fim, 40, bloco), traco(camada, 2000, -40, fim, -40, bloco)], arcos: [] };
  const { paredes } = aberturasDoDxf([parede(0, 0, 2000, 0), parede(fim, 0, fim + 3000, 0)], leitura, 1, 'Parede 15cm', 2800, undefined, PAPEIS);
  return paredes.flatMap((p) => p.aberturas.filter((a) => (a as { correr?: boolean }).correr).map((a) => modeloDaCorrerImportada(a)));
}

describe('o modelo pelo nome', () => {
  it('cada nome e o que ele diz', () => {
    expect(modeloDeCorrerPeloNome([{ camada: 'PORTA DE CORRER' }])).toBeNull();
    expect(modeloDeCorrerPeloNome([{ camada: 'PORTAS INTERNAS' }])).toBeNull();
    expect(modeloDeCorrerPeloNome([{ camada: 'PORTA CORRER INTERNA' }])).toBe('embutida');
    expect(modeloDeCorrerPeloNome([{ camada: 'X', bloco: 'porta bolso 80' }])).toBe('embutida');
    expect(modeloDeCorrerPeloNome([{ camada: 'PORTAS 2 FOLHAS' }])).toBe('correr');
    expect(modeloDeCorrerPeloNome([{ camada: 'PORTA DESLIZANTE' }])).toBe('deslizar');
  });

  it('o bloco decide antes da camada', () => {
    expect(modeloDeCorrerPeloNome([{ camada: 'EMBUTIDA', bloco: 'PORTA DESLIZAR' }])).toBe('deslizar');
    expect(modeloDeCorrerPeloNome([{ camada: 'PORTA EMBUTIDA' }, { camada: 'X', bloco: 'CORRER DUAS FOLHAS' }])).toBe('correr');
  });

  it('sem nome, a largura: até 1,20 m deslizar, acima duas folhas; com nome, o nome', () => {
    expect(modeloDaCorrerImportada({ widthMm: 1200 })).toBe('deslizar');
    expect(modeloDaCorrerImportada({ widthMm: 1201 })).toBe('correr');
    expect(modeloDaCorrerImportada({ widthMm: 2000, modeloEscrito: 'deslizar' })).toBe('deslizar');
  });
});

describe('o modelo na importação, ponta a ponta', () => {
  it('camada "PORTA DE CORRER" sem modelo no nome: o vão largo é de duas folhas, o estreito de deslizar', () => {
    expect(modelo('PORTA DE CORRER', 1600)).toEqual(['correr']);
    expect(modelo('PORTA DE CORRER', 800)).toEqual(['deslizar']);
  });

  it('o nome escrito vence a largura', () => {
    expect(modelo('PORTA EMBUTIDA', 1600)).toEqual(['embutida']);
    expect(modelo('PORTAS 2 FOLHAS', 1000)).toEqual(['correr']);
    // O bloco antes da camada.
    expect(modelo('PORTA EMBUTIDA', 800, 'PORTA DESLIZAR')).toEqual(['deslizar']);
  });

  it('⚠️ "PORTAS INTERNAS" é porta de dentro de casa, não bolso: decide a largura', () => {
    expect(modelo('PORTAS INTERNAS', 900)).toEqual(['deslizar']);
  });

  it('bloco "PORTA EMBUTIDA" / "POCKET DOOR" numa camada PORTAS é porta de correr embutida, não de abrir', () => {
    // Pedido de 03/12/2026: o nome de bolso, quando também diz porta, declara porta de correr.
    expect(modelo('PORTAS', 800, 'PORTA EMBUTIDA')).toEqual(['embutida']);
    expect(modelo('PORTAS', 800, 'POCKET DOOR 80')).toEqual(['embutida']);
    expect(modelo('PORTAS', 800, 'PORTA BOLSO')).toEqual(['embutida']);
  });

  it('⚠️ "embutida" sem porta no nome não vira porta (luminária, armário embutido)', () => {
    expect(modelo('ILUMINACAO', 800, 'LUMINARIA EMBUTIDA')).toEqual([]);
    expect(modelo('MARCENARIA', 800, 'ARMARIO EMBUTIDO')).toEqual([]);
  });
});

describe('o modelo não vaza do vizinho (revisão de 03/12/2026)', () => {
  it('⚠️ o bloco de uma porta embutida VIZINHA, encostado na ponta do vão, não passa o modelo dela', () => {
    // Vão de 800 com a folha na camada de correr (deslizar pela largura); da ponta x=2800 sai, perpendicular,
    // um traço de 400 mm do bloco da porta ao lado — do tamanho de OUTRA porta, não deste vão.
    const segmentos = [
      traco('PORTA DE CORRER', 2000, 40, 2800, 40), traco('PORTA DE CORRER', 2000, -40, 2800, -40),
      traco('PORTAS', 2800, 0, 2800, 400, 'PORTA CORRER EMBUTIDA P9'),
    ];
    const { paredes } = aberturasDoDxf([parede(0, 0, 2000, 0), parede(2800, 0, 5800, 0)], { segmentos, arcos: [] }, 1, 'Parede 15cm', 2800, undefined, PAPEIS);
    const correr = paredes.flatMap((p) => p.aberturas.filter((a) => (a as { correr?: boolean }).correr));
    expect(correr.map((a) => modeloDaCorrerImportada(a))).toEqual(['deslizar']);
  });
});
