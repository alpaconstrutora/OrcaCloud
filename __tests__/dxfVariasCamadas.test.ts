/**
 * Várias camadas de parede numa importação só (01/12/2026).
 *
 * O projeto real separa a parede por espessura (`Parede 15cm`, `Parede 20cm`).
 * Com uma camada por importação a segunda ficava de fora sem aviso: 412 m de
 * parede de 15 cm faltando numa prancha. Aqui ficam as duas regras que tornam
 * seguro ler várias de uma vez.
 */
import { describe, expect, it } from 'vitest';
import { camadasDeParedePeloNome, paredesDasCamadas } from '../utils/dxfParaKernel';
import type { SegmentoDxf } from '../utils/dxfLeitor';

const seg = (camada: string, x1: number, y1: number, x2: number, y2: number): SegmentoDxf => ({
  camada,
  a: { x: x1, y: y1 },
  b: { x: x2, y: y2 },
});

describe('paredesDasCamadas', () => {
  it('lê as paredes de cada camada marcada, com a camada de origem', () => {
    const segs = [
      seg('Parede 20cm', 0, 0, 4000, 0), seg('Parede 20cm', 0, 200, 4000, 200),
      seg('Parede 15cm', 0, 3000, 4000, 3000), seg('Parede 15cm', 0, 3150, 4000, 3150),
      seg('COTAS', 0, -500, 4000, -500),
    ];
    const paredes = paredesDasCamadas(segs, ['Parede 20cm', 'Parede 15cm'], 1);
    expect(paredes.map((p) => [p.camada, p.espessuraMm]).sort()).toEqual([['Parede 15cm', 150], ['Parede 20cm', 200]]);
  });

  it('⚠️ face de uma camada NÃO se pareia com face de outra', () => {
    // A face de cima da parede de 20 cm (y=200) e a de baixo da de 15 cm (y=350) estão a 150 mm:
    // pareadas juntas dariam uma "parede" fantasma entre as duas.
    const segs = [
      seg('Parede 20cm', 0, 0, 4000, 0), seg('Parede 20cm', 0, 200, 4000, 200),
      seg('Parede 15cm', 0, 350, 4000, 350), seg('Parede 15cm', 0, 500, 4000, 500),
    ];
    const paredes = paredesDasCamadas(segs, ['Parede 20cm', 'Parede 15cm'], 1);
    expect(paredes).toHaveLength(2);
    expect(paredes.find((p) => p.camada === 'Parede 15cm')!.a.y).toBe(425);
  });

  it('o canto ENTRE camadas fecha: a mitragem é no conjunto', () => {
    // Parede horizontal de 20 cm e vertical de 15 cm que se encontram em L. As faces de uma são
    // interrompidas pela outra, então sem mitrar juntas o canto ficaria aberto.
    const segs = [
      seg('Parede 20cm', 0, 0, 4000, 0), seg('Parede 20cm', 150, 200, 4000, 200),
      seg('Parede 15cm', 0, 0, 0, 3000), seg('Parede 15cm', 150, 200, 150, 3000),
    ];
    const paredes = paredesDasCamadas(segs, ['Parede 20cm', 'Parede 15cm'], 1);
    const h = paredes.find((p) => p.camada === 'Parede 20cm')!;
    const v = paredes.find((p) => p.camada === 'Parede 15cm')!;
    const pontasH = [h.a, h.b];
    const pontasV = [v.a, v.b];
    const encontram = pontasH.some((p) => pontasV.some((q) => p.x === q.x && p.y === q.y));
    expect(encontram).toBe(true);
  });

  it('camada repetida na lista não duplica parede', () => {
    const segs = [seg('PAREDE', 0, 0, 4000, 0), seg('PAREDE', 0, 150, 4000, 150)];
    expect(paredesDasCamadas(segs, ['PAREDE', 'PAREDE'], 1)).toHaveLength(1);
  });
});

describe('camadasDeParedePeloNome', () => {
  it('acha parede, alvenaria e wall em qualquer caixa; deixa o resto de fora', () => {
    const porCamada = ['Parede 15cm', 'PAREDE', 'A-WALL', 'Alvenaria', 'COTAS', 'JANELAS', '0', 'ARQ-LAYOUT'].map((camada) => ({ camada }));
    expect(camadasDeParedePeloNome(porCamada)).toEqual(['Parede 15cm', 'PAREDE', 'A-WALL', 'Alvenaria']);
  });
});
