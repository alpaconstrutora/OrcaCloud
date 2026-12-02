/**
 * TOCO GIRADO (02/12/2026): o pedaço de parede entre a porta e o batente, mais curto do que a parede
 * é grossa, era lido atravessado (tampas da ponta como faces). Desvirado quando, girado, cai na reta de
 * outra parede da mesma espessura a uma porta de distância — e aí a porta emenda.
 */
import { describe, expect, it } from 'vitest';
import { aberturasDoDxf, type ParedeDoDxf } from '../utils/dxfParaKernel';

const parede = (ax: number, ay: number, bx: number, by: number, e: number): ParedeDoDxf => ({
  a: { x: ax, y: ay }, b: { x: bx, y: by }, espessuraMm: e, comprimentoMm: Math.round(Math.hypot(bx - ax, by - ay)), camada: 'Parede 20cm',
});
const SEM_SIMBOLOS = { segmentos: [], arcos: [] };

describe('toco girado', () => {
  it('pedaço de 250 de uma parede de 200, lido atravessado, é desvirado e a porta de 900 emenda', () => {
    // Parede de 200 até x=3000; porta de 900; o toco de x=3900 a 4150 foi lido como "parede" vertical
    // de 250 de espessura e 200 de comprimento.
    const { paredes } = aberturasDoDxf([parede(0, 0, 3000, 0, 200), parede(4025, -100, 4025, 100, 250)], SEM_SIMBOLOS, 1, 'Parede 20cm', 2800);
    expect(paredes).toHaveLength(1);
    expect(paredes[0]).toMatchObject({ espessuraMm: 200 });
    expect([paredes[0].a.x, paredes[0].b.x].sort((x, y) => x - y)).toEqual([0, 4150]);
    expect(paredes[0].aberturas.map((o) => [o.kind, o.widthMm])).toEqual([['passage', 900]]);
  });

  it('sem parede da mesma espessura na reta girada, fica como foi lido', () => {
    const { paredes } = aberturasDoDxf([parede(0, 0, 3000, 0, 150), parede(4025, -100, 4025, 100, 250)], SEM_SIMBOLOS, 1, 'Parede 20cm', 2800);
    expect(paredes.find((p) => p.espessuraMm === 250)).toBeTruthy();
  });

  it('⚠️ parede da mesma espessura LONGE (mais que uma porta) não desvira — o quadrado do canto ficava emendado num poço', () => {
    const { paredes } = aberturasDoDxf([parede(0, 0, 3000, 0, 200), parede(7325, -100, 7325, 100, 250)], SEM_SIMBOLOS, 1, 'Parede 20cm', 2800);
    expect(paredes.find((p) => p.espessuraMm === 250)).toBeTruthy();
  });
  it('BATENTE CURTO (02/12/2026): 50 mm de uma parede de 150 lido deitado (150 × 50) é desvirado e a porta emenda', () => {
    // Parede vertical de 150 até y=3000; porta de 850; batente de y=3850 a 3900 lido como "parede"
    // horizontal de 150 de comprimento e 50 de espessura.
    const { paredes } = aberturasDoDxf([parede(0, 0, 0, 3000, 150), parede(-75, 3875, 75, 3875, 50)], SEM_SIMBOLOS, 1, 'Parede 20cm', 2800);
    expect(paredes).toHaveLength(1);
    expect(paredes[0]).toMatchObject({ espessuraMm: 150 });
    expect([paredes[0].a.y, paredes[0].b.y].sort((x, y) => x - y)).toEqual([0, 3900]);
    expect(paredes[0].aberturas.map((o) => [o.kind, o.widthMm])).toEqual([['passage', 850]]);
  });

  it('batente curto que, como foi lido, JÁ tem vizinho na reta fica como está', () => {
    // Uma parede de 50 na reta horizontal dele: a leitura original tem apoio, não há o que desvirar.
    const { paredes } = aberturasDoDxf(
      [parede(0, 0, 0, 3000, 150), parede(-75, 3875, 75, 3875, 50), parede(1000, 3875, 3000, 3875, 50)],
      SEM_SIMBOLOS, 1, 'Parede 20cm', 2800,
    );
    expect(paredes.some((p) => p.espessuraMm === 150 && Math.max(p.a.y, p.b.y) === 3900)).toBe(false);
  });
});
