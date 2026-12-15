/**
 * O PAREADO MANDA SOBRE O NOME (pareador de camadas, 15/12/2026). Uma camada pareada a "Porta de correr" faz porta de
 * correr com qualquer nome, e os arcos dela não viram porta de abrir; uma pareada a "Porta de abrir" desliga a
 * leitura de correr, mesmo com nome de correr. Sem `abrir`/`correr` nada muda. Nomes neutros (repositório público).
 */
import { describe, expect, it } from 'vitest';
import { aberturasDoDxf, type PapeisDeEsquadria, type ParedeDoDxf } from '../utils/dxfParaKernel';

const pd = (ax: number, ay: number, bx: number, by: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: 150, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'PAR-15',
});
const sg = (x1: number, y1: number, x2: number, y2: number, camada: string) => ({ camada, a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
// O buraco de 700 entre dois trechos da mesma reta (a emenda).
const paredes = () => [pd(-3000, 0, 0, 0), pd(700, 0, 3000, 0)];
/** A folha de correr: um retângulo rente à face de baixo, de x0 a x1. */
const folha = (x0: number, x1: number, camada: string) => [sg(x0, -121, x1, -121, camada), sg(x1, -121, x1, -71, camada), sg(x1, -71, x0, -71, camada), sg(x0, -71, x0, -121, camada)];
const importar = (segmentos: ReturnType<typeof sg>[], papeis: PapeisDeEsquadria, arcos: Parameters<typeof aberturasDoDxf>[1]['arcos'] = []) =>
  aberturasDoDxf(paredes(), { segmentos, arcos }, 1, ['PAR-15'], 2800, undefined, papeis);
const aberturas = (r: ReturnType<typeof importar>) =>
  r.paredes.flatMap((p) => p.aberturas).map((a) => `${a.kind}${(a as { correr?: boolean }).correr ? '-correr' : ''}:${a.widthMm}`);
const correr = (r: ReturnType<typeof importar>) => aberturas(r).filter((a) => a.includes('-correr'));

describe('camada pareada a PORTA DE CORRER', () => {
  it('sem papel para "ESQ-PC" a folha estacionada não é lida (o nome não diz nada)', () => {
    expect(correr(importar(folha(-433, 267, 'ESQ-PC'), { janela: [], porta: [] }))).toEqual([]);
  });

  it('pareada a correr, a mesma folha faz a porta de correr de 700', () => {
    expect(correr(importar(folha(-433, 267, 'ESQ-PC'), { janela: [], porta: [], correr: ['ESQ-PC'] }))).toEqual(['door-correr:700']);
  });

  it('pareada a correr, a folha cobrindo o vão também faz porta de correr', () => {
    expect(correr(importar(folha(0, 700, 'ESQ-PC'), { janela: [], porta: [], correr: ['ESQ-PC'] }))).toEqual(['door-correr:700']);
  });

  // O arco de 90° com a dobradiça numa ponta do buraco e a folha fechada na outra.
  const arco = (camada: string) => [{ camada, centro: { x: 0, y: 0 }, raio: 700, anguloInicial: 0, anguloFinal: 90 }];

  it('o arco numa camada sem pareamento faz porta de abrir (controle)', () => {
    expect(aberturas(importar([], { janela: [], porta: [] }, arco('ESQ-PC')))).toEqual(['door:700']);
  });

  it('pareada a correr, o arco dela não vira porta de abrir', () => {
    const r = aberturas(importar([], { janela: [], porta: [], correr: ['ESQ-PC'] }, arco('ESQ-PC')));
    expect(r.filter((a) => a.startsWith('door') && !a.includes('-correr'))).toEqual([]);
  });
});

describe('camada pareada a PORTA DE ABRIR', () => {
  it('"Porta de Deslizar" com a folha cobrindo o vão: pelo nome é porta de correr', () => {
    expect(correr(importar(folha(0, 700, 'Porta de Deslizar'), { janela: [], porta: [] }))).toEqual(['door-correr:700']);
  });

  it('pareada a abrir, a mesma camada não faz porta de correr (o pareado vence o nome também para desligar)', () => {
    expect(correr(importar(folha(0, 700, 'Porta de Deslizar'), { janela: [], porta: [], abrir: ['Porta de Deslizar'] }))).toEqual([]);
  });

  it('pareada a abrir, a folha estacionada também não faz porta de correr', () => {
    expect(
      correr(importar(folha(-433, 267, 'Porta de Deslizar'), { janela: [], porta: ['Porta de Deslizar'], abrir: ['Porta de Deslizar'] })),
    ).toEqual([]);
  });

  it('pareada a abrir, o arco dela segue fazendo a porta de abrir', () => {
    const arco = [{ camada: 'ESQ-PA', centro: { x: 0, y: 0 }, raio: 700, anguloInicial: 0, anguloFinal: 90 }];
    expect(aberturas(importar([], { janela: [], porta: [], abrir: ['ESQ-PA'] }, arco))).toEqual(['door:700']);
  });
});

// REVISÃO (15/12/2026): a porta de correr tem de dizer de QUE CAMADA veio a folha — é por ela que a tela dá o modelo
// pareado. A folha estacionada inteira ao lado do vão, ou desenhada longe da face, não passava pela faixa da largura.
describe('a porta de correr leva a camada da folha', () => {
  const camadas = (r: ReturnType<typeof importar>) =>
    r.paredes.flatMap((p) => p.aberturas).filter((a) => (a as { correr?: boolean }).correr).map((a) => (a as { camadas?: string[] }).camadas ?? []);
  const folhaEm = (x0: number, x1: number, y0: number, y1: number, camada: string) => [sg(x0, y0, x1, y0, camada), sg(x1, y0, x1, y1, camada), sg(x1, y1, x0, y1, camada), sg(x0, y1, x0, y0, camada)];

  it('folha estacionada inteira ao lado do vão', () => {
    expect(camadas(importar(folha(-700, 0, 'ESQ-PC'), { janela: [], porta: [], correr: ['ESQ-PC'] }))).toEqual([['ESQ-PC']]);
  });

  it('folha cobrindo o vão, 25 cm fora da face', () => {
    expect(camadas(importar(folhaEm(0, 700, -300, -250, 'ESQ-PC'), { janela: [], porta: [], correr: ['ESQ-PC'] }))).toEqual([['ESQ-PC']]);
  });
});
