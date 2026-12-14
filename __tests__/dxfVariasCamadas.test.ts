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

describe('faces agrupadas em milímetro real, qualquer que seja a unidade', () => {
  it('⚠️ "pó" de desenho 50 mm ao lado da face, em DXF em METRO, não puxa a parede para fora do lugar', () => {
    // Coordenadas reais da prancha da prefeitura (01/12/2026), em metro, a 1,6 km da origem: a face
    // externa de 5,40 m, a interna em dois pedaços (cortada pela parede de 15 cm) e um traço de
    // 0,002 mm a 50 mm da externa. Agrupando retas paralelas em 0,1 UNIDADE (= 100 mm), o pó e a
    // face externa viravam uma reta só, na posição do pó: a parede saía com 150 mm, 25 mm fora.
    const c = 'Parede 20cm';
    const segs = [
      seg(c, 1647.990871851322, -686.090141530572, 1647.990873528726, -686.090141530572),
      seg(c, 1647.990873528726, -686.1401415305724, 1653.390871851252, -686.1401415305724),
      seg(c, 1648.190871851322, -685.9401415305723, 1650.940873530532, -685.9401415305723),
      seg(c, 1651.090873528726, -685.9401415305723, 1653.190870173723, -685.9401415305723),
    ];
    const paredes = paredesDasCamadas(segs, [c], 1000);
    expect(paredes).toHaveLength(1);
    expect(paredes[0].espessuraMm).toBe(200);
    expect(paredes[0].a.y).toBe(-686040);
    expect(paredes[0].b.y).toBe(-686040);
  });
});

describe('par entre camadas marcadas, só com o que sobrou', () => {
  it('face sem par na própria camada acha o par na outra camada marcada', () => {
    // A mesma parede de 200 mm desenhada com uma face em cada camada (≈16 m assim na prancha da prefeitura).
    const segs = [seg('Parede 20cm', 0, 0, 3000, 0), seg('Parede 15cm', 0, 200, 3000, 200)];
    const paredes = paredesDasCamadas(segs, ['Parede 20cm', 'Parede 15cm'], 1);
    expect(paredes).toHaveLength(1);
    expect(paredes[0].espessuraMm).toBe(200);
    expect(paredes[0].a.y).toBe(100);
  });

  it('camada NÃO marcada não entra no par (a camada 0 tem de tudo)', () => {
    const segs = [seg('Parede 20cm', 0, 0, 3000, 0), seg('0', 0, 200, 3000, 200)];
    expect(paredesDasCamadas(segs, ['Parede 20cm'], 1)).toHaveLength(0);
  });

  it('⚠️ tampas de ponta de frente num vão estreito NÃO viram parede', () => {
    // Ponta de uma parede de 15 cm (tampa x=0, 150 de comprimento) de frente para a ponta de
    // uma de 20 cm (tampa x=450), cada uma na sua camada: 450 de "espessura" × 150 de comprimento.
    const segs = [
      seg('Parede 15cm', 0, 0, 0, 150), seg('Parede 15cm', 0, 0, -2000, 0), seg('Parede 15cm', 0, 150, -2000, 150),
      seg('Parede 20cm', 450, 0, 450, 150), seg('Parede 20cm', 450, -25, 2450, -25), seg('Parede 20cm', 450, 175, 2450, 175),
    ];
    const paredes = paredesDasCamadas(segs, ['Parede 15cm', 'Parede 20cm'], 1);
    expect(paredes.map((p) => p.espessuraMm).sort()).toEqual([150, 200]);
  });
});

describe('empate de cobertura decidido pela distância, não pelo arredondamento (14/12/2026)', () => {
  it('⚠️ caixa de churrasqueira de 10 cm: as laterais saem com 100 mm, sem "parede" de 500 mm entre as faces internas', () => {
    // Os traços REAIS da camada "Parede 10 cm" do `tipo limpa tipos.dwg` (em METRO, com as casas do arquivo):
    // caixa de 70 × 70 cm com paredes de 10 cm e uma prateleira de 10 cm no meio. O par certo (faces a 100 mm) e
    // o errado (as duas faces internas, a 500 mm) cobrem 100% cada; em ponto flutuante o errado saía com uma
    // cobertura um fio MAIOR, o desempate pela distância nunca era usado — nascia um bloco de 500 mm e a lateral
    // esquerda sumia.
    const c = 'Parede 10 cm';
    const segs = [
      seg(c, 44.57641735270636, 3.704151868982535, 44.5764173527059, 4.404151868982467),
      seg(c, 44.47641735270599, 4.00415186898249, 44.47641735270599, 4.404151868982467),
      seg(c, 43.87641726831998, 3.704151868982535, 43.87641726831998, 4.404151868982581),
      seg(c, 43.97641735270599, 3.704151868982535, 43.97641735270599, 3.904151868982581),
      seg(c, 43.97641735270599, 4.00415186898249, 43.97641735270599, 4.404151868982467),
      seg(c, 43.97641735270599, 3.904151868982581, 44.47641735270599, 3.904151868982581),
      seg(c, 43.97641735270599, 4.00415186898249, 44.47641735270599, 4.00415186898249),
      seg(c, 43.87641726831998, 4.404151868982467, 44.57641735270636, 4.404151868982467),
      seg(c, 44.47641726831944, 3.904151868982581, 44.47641726831989, 3.704151868982876),
      // A churrasqueira espelhada da outra unidade, 12 m acima: as faces dela caem no MESMO grupo de reta e
      // mudam o resíduo — só com as duas o defeito aparece (a de cima sozinha saía certa).
      seg(c, 43.87628325517562, 16.87568020306571, 43.87628325517608, 16.17568020306578),
      seg(c, 43.97628325517599, 16.87568020306571, 43.97628325517599, 16.67568020306567),
      seg(c, 44.576283339562, 16.87568020306571, 44.576283339562, 16.17568020306567),
      seg(c, 44.47628325517599, 16.87568020306571, 44.47628325517599, 16.67568020306567),
      seg(c, 44.47628325517599, 16.67568020306567, 43.97628325517599, 16.67568020306567),
      seg(c, 44.47628325517599, 16.57568020306576, 43.97628325517599, 16.57568020306576),
      seg(c, 44.576283339562, 16.17568020306578, 43.87628325517562, 16.17568020306578),
      seg(c, 44.47628325517599, 16.57568020306576, 44.47628325517599, 16.17568020306578),
      seg(c, 43.97628325517599, 16.57568020306576, 43.97628325517599, 16.17568020306578),
    ];
    const paredes = paredesDasCamadas(segs, [c], 1000);
    expect(paredes.map((p) => p.espessuraMm).filter((e) => e > 150)).toEqual([]);
    const verticaisDeBaixo = paredes.filter((p) => p.a.x === p.b.x && p.a.y < 10000).map((p) => p.a.x);
    expect(verticaisDeBaixo).toContain(43926);
    expect(verticaisDeBaixo).toContain(44526);
  });
});
