import { describe, expect, it } from 'vitest';
import {
  circuloDoArco,
  gerarParedes,
  gerarPortas,
  histogramaEspessura,
  juntarColineares,
  mitrarCantos,
  mmPorPt,
  paraPixelSemRotacao,
  parearFaces,
  ptParaModelo,
  type ArcoBezier,
  type ParaPixel,
  type SegmentoVetor,
} from '../utils/blueprintVetor';
import type { Underlay } from '../utils/blueprintUnderlay';
import type { Point } from '../utils/blueprintKernel';

/** 1 pt de papel = 35,278 mm reais (escala 1:100 a 150 dpi). */
const MM_POR_PT = (25.4 / 72) * 100;

const seg = (
  ax: number,
  ay: number,
  bx: number,
  by: number,
  larguraPt = 0.6,
): SegmentoVetor => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, larguraPt });

describe('histogramaEspessura', () => {
  it('ordena por comprimento total, não por contagem', () => {
    // Muitos traços curtos de cota contra poucos traços longos de parede: é
    // exatamente a distribuição da prancha real, e quem ordenar por CONTAGEM
    // oferece a cota como primeira candidata a parede.
    const segs = [
      ...Array.from({ length: 50 }, (_, i) => seg(i, 0, i + 0.5, 0, 0.12)),
      seg(0, 10, 100, 10, 0.6),
      seg(0, 20, 100, 20, 0.6),
    ];
    const h = histogramaEspessura(segs);
    expect(h[0].larguraPt).toBe(0.6);
    expect(h[0].n).toBe(2);
    expect(h[1].larguraPt).toBe(0.12);
  });

  it('ignora segmento de comprimento zero', () => {
    expect(histogramaEspessura([seg(5, 5, 5, 5)])).toHaveLength(0);
  });
});

describe('juntarColineares', () => {
  it('junta pedaços encostados da mesma face', () => {
    const faces = juntarColineares([seg(0, 0, 10, 0), seg(10, 0, 25, 0)]);
    expect(faces).toHaveLength(1);
    expect(faces[0].u1 - faces[0].u0).toBeCloseTo(25, 5);
  });

  it('NÃO atravessa o vão de uma porta', () => {
    // 0,9 m de vão a 1:100 = 25,5 pt. Juntar aqui devolveria parede onde há
    // passagem — o erro que derrubou a rodada 3 do Spike C.
    const faces = juntarColineares([seg(0, 0, 10, 0), seg(35.5, 0, 60, 0)]);
    expect(faces).toHaveLength(2);
  });

  it('trata a mesma face desenhada ao contrário como uma só', () => {
    const faces = juntarColineares([seg(0, 0, 10, 0), seg(25, 0, 10, 0)]);
    expect(faces).toHaveLength(1);
  });

  it('não junta faces paralelas de offsets diferentes', () => {
    const faces = juntarColineares([seg(0, 0, 10, 0), seg(0, 5, 10, 5)]);
    expect(faces).toHaveLength(2);
  });
});

describe('parearFaces', () => {
  it('deriva o eixo entre duas faces opostas', () => {
    // 15 cm de parede = 4,25 pt.
    const faces = juntarColineares([seg(0, 0, 100, 0), seg(0, 4.25, 100, 4.25)]);
    const eixos = parearFaces(faces, { mmPorPt: MM_POR_PT });

    expect(eixos).toHaveLength(1);
    expect(eixos[0].espessuraPt * MM_POR_PT).toBeCloseTo(150, 0);
    expect(eixos[0].comprimentoPt).toBeCloseTo(100, 5);
    // O eixo fica na MEDIANA, não sobre uma das faces.
    expect(eixos[0].a.y).toBeCloseTo(4.25 / 2, 5);
  });

  it('⚠️ VERTICAL QUASE EXATA desenhada ao contrário ainda pareia, no lugar certo', () => {
    // Medido em 01/12/2026 no DXF da prefeitura (em METRO): a face de fora de uma parede de 20 cm
    // estava 0,04 mm torta e desenhada de cima para baixo. Ela cai do outro lado da emenda de ±90°
    // da direção canônica, e o `off` sai com o sinal trocado: o par a 0,2 m parecia estar a 3,26 km
    // e a parede sumia (199 m de parede numa prancha). Coordenadas reais do arquivo.
    const faces = juntarColineares([
      seg(1629.490914189792, -684.6901461171927, 1629.490871851321, -680.8101415305724, 0),
      seg(1629.690871851321, -684.4901415305724, 1629.690871851321, -680.9601415305723, 0),
    ], 0.5);
    expect(faces[0].ux * faces[1].ux + faces[0].uy * faces[1].uy).toBeLessThan(0); // o caso: sentidos opostos
    const eixos = parearFaces(faces, { mmPorPt: 1000, espessuraMaxMm: 500 });
    expect(eixos).toHaveLength(1);
    expect(eixos[0].espessuraPt * 1000).toBeCloseTo(200, 0);
    expect(eixos[0].comprimentoPt * 1000).toBeCloseTo(3530, 0);
    // O eixo no meio das duas faces — e não perto da origem, que é onde a média de `off` com sinais
    // trocados o punha.
    expect(eixos[0].a.x).toBeCloseTo(1629.59, 2);
    expect(eixos[0].b.x).toBeCloseTo(1629.59, 2);
    expect(Math.min(eixos[0].a.y, eixos[0].b.y)).toBeCloseTo(-684.49, 2);
  });

  it('face ao contrário consome o trecho no SEU referencial: a segunda parede interna não some', () => {
    // Fachada vertical desenhada para baixo e 0,04 mm torta; duas paredes internas encostadas nela,
    // em trechos diferentes. Se o consumo da fachada fosse anotado no referencial da outra face, os
    // trechos sairiam espelhados e o segundo par seria recusado (ou o primeiro aceito duas vezes).
    const faces = juntarColineares([
      seg(10.00004, 10, 10, 0, 0), // fachada, de cima para baixo, quase vertical
      seg(10.2, 0, 10.2, 4, 0),
      seg(10.2, 6, 10.2, 10, 0),
    ], 0.005);
    const eixos = parearFaces(faces, { mmPorPt: 1000, espessuraMaxMm: 500 });
    expect(eixos).toHaveLength(2);
    expect(eixos.map((e) => Math.round(e.comprimentoPt * 1000)).sort()).toEqual([4000, 4000]);
  });

  it('recusa par mais distante que uma parede plausível', () => {
    // Duas paredes em lados opostos de um cômodo de 3 m são paralelas e se
    // sobrepõem. Só a distância as separa do par verdadeiro.
    const faces = juntarColineares([seg(0, 0, 100, 0), seg(0, 85, 100, 85)]);
    expect(parearFaces(faces, { mmPorPt: MM_POR_PT })).toHaveLength(0);
  });

  it('recusa par que só se toca de raspão', () => {
    const faces = juntarColineares([seg(0, 0, 100, 0), seg(99, 4.25, 200, 4.25)]);
    expect(parearFaces(faces, { mmPorPt: MM_POR_PT })).toHaveLength(0);
  });

  it('recusa faces não paralelas', () => {
    const faces = juntarColineares([seg(0, 0, 100, 0), seg(0, 4.25, 100, 30)]);
    expect(parearFaces(faces, { mmPorPt: MM_POR_PT })).toHaveLength(0);
  });

  it('CONSUMO POR TRECHO: uma fachada longa emparelha com DUAS paredes internas', () => {
    // É o caso que a medição na prancha real ensinou. Consumindo a face
    // inteira no primeiro par, a segunda parede fica órfã — foi assim que as
    // verticais sumiam. Este teste falha se o consumo voltar a ser por face.
    const fachada = seg(0, 0, 300, 0);
    const internaA = seg(0, 4.25, 100, 4.25);
    const internaB = seg(200, 4.25, 300, 4.25);

    const faces = juntarColineares([fachada, internaA, internaB]);
    const eixos = parearFaces(faces, { mmPorPt: MM_POR_PT });

    expect(eixos).toHaveLength(2);
    const comprimentos = eixos.map((e) => Math.round(e.comprimentoPt)).sort((a, b) => a - b);
    expect(comprimentos).toEqual([100, 100]);
  });

  it('não devolve o mesmo trecho duas vezes com espessuras diferentes', () => {
    // Três faces paralelas: a do meio poderia parear com as duas. Sem a trava
    // de trecho livre, o mesmo pedaço de parede sairia em duplicata.
    const faces = juntarColineares([
      seg(0, 0, 100, 0),
      seg(0, 4.25, 100, 4.25),
      seg(0, 8.5, 100, 8.5),
    ]);
    const eixos = parearFaces(faces, { mmPorPt: MM_POR_PT });
    expect(eixos).toHaveLength(1);
  });

  it('pareia parede na diagonal', () => {
    const d = 4.25 / Math.SQRT2;
    const faces = juntarColineares([seg(0, 0, 100, 100), seg(d, -d, 100 + d, 100 - d)]);
    const eixos = parearFaces(faces, { mmPorPt: MM_POR_PT });
    expect(eixos).toHaveLength(1);
    expect(eixos[0].espessuraPt * MM_POR_PT).toBeCloseTo(150, 0);
  });
});

describe('ptParaModelo', () => {
  const underlay: Underlay = {
    origemXMm: 0,
    origemYMm: 0,
    mmPorPixel: 10,
    rotacaoMrad: 0,
  };

  it('inverte o Y uma vez pela página e outra pelo modelo', () => {
    const alturaPagina = 800;
    // Um ponto no TOPO da página (y alto em pt) tem py pequeno na imagem, e
    // volta a ser Y alto (menos negativo) no modelo.
    const topo = ptParaModelo(underlay, { x: 0, y: 800 }, paraPixelSemRotacao(alturaPagina));
    const base = ptParaModelo(underlay, { x: 0, y: 0 }, paraPixelSemRotacao(alturaPagina));
    expect(topo.y).toBeGreaterThan(base.y);
  });

  it('a escala sai da aferição do fundo, sem número novo', () => {
    // 1 pt a 150 dpi = 2,0833 px; com 10 mm/px, 20,83 mm.
    const p0 = ptParaModelo(underlay, { x: 0, y: 0 }, paraPixelSemRotacao(100));
    const p1 = ptParaModelo(underlay, { x: 1, y: 0 }, paraPixelSemRotacao(100));
    expect(p1.x - p0.x).toBeCloseTo(10 * (150 / 72), 6);
    expect(mmPorPt(underlay)).toBeCloseTo(10 * (150 / 72), 6);
  });
});

describe('gerarParedes', () => {
  // Aferição que dá 1 pt = 35,278 mm, ou seja 1:100 a 150 dpi.
  const underlay: Underlay = {
    origemXMm: 0,
    origemYMm: 0,
    mmPorPixel: MM_POR_PT / (150 / 72),
    rotacaoMrad: 0,
  };

  it('devolve parede em milímetro inteiro, com espessura de construção', () => {
    const paredes = gerarParedes(
      [seg(0, 400, 100, 400), seg(0, 404.25, 100, 404.25)],
      underlay,
      paraPixelSemRotacao(800),
    );
    expect(paredes).toHaveLength(1);
    expect(paredes[0].espessuraMm).toBe(150);
    expect(Number.isInteger(paredes[0].a.x)).toBe(true);
    expect(Number.isInteger(paredes[0].a.y)).toBe(true);
    expect(paredes[0].comprimentoMm).toBeCloseTo(100 * MM_POR_PT, 0);
  });

  it('recorta pela região, e recusa parede que sai dela pela metade', () => {
    const segmentos = [seg(0, 400, 100, 400), seg(0, 404.25, 100, 404.25)];
    const inteira = gerarParedes(segmentos, underlay, paraPixelSemRotacao(800));
    expect(inteira).toHaveLength(1);

    // Região que corta a parede no meio: ela NÃO deve sair cortada.
    const meio = inteira[0];
    const limites = {
      x0: Math.min(meio.a.x, meio.b.x) - 10,
      x1: (meio.a.x + meio.b.x) / 2,
      y0: Math.min(meio.a.y, meio.b.y) - 10,
      y1: Math.max(meio.a.y, meio.b.y) + 10,
    };
    expect(gerarParedes(segmentos, underlay,
      paraPixelSemRotacao(800), limites)).toHaveLength(0);
  });

  it('encosta a espessura no centímetro — sem precisão falsa', () => {
    // 20,3 cm e 19,7 cm são a MESMA parede de 20 cm; a diferença é onde o CAD
    // pousou o traço. Deixá-las distintas geraria duas linhas de orçamento
    // para a mesma alvenaria.
    const grossa = 203 / MM_POR_PT;
    const fina = 197 / MM_POR_PT;
    const paredes = gerarParedes(
      [
        seg(0, 400, 100, 400),
        seg(0, 400 + grossa, 100, 400 + grossa),
        seg(0, 700, 100, 700),
        seg(0, 700 + fina, 100, 700 + fina),
      ],
      underlay,
      paraPixelSemRotacao(800),
    );
    expect(paredes).toHaveLength(2);
    expect(new Set(paredes.map((p) => p.espessuraMm))).toEqual(new Set([200]));
  });

  it('não confunde 12 cm com 10 cm ao arredondar', () => {
    // Um passo de 5 cm empurraria 12 para 10. Parede de projeto é especificada
    // em centímetro.
    const doze = 120 / MM_POR_PT;
    const paredes = gerarParedes(
      [seg(0, 400, 100, 400), seg(0, 400 + doze, 100, 400 + doze)],
      underlay,
      paraPixelSemRotacao(800),
    );
    expect(paredes[0].espessuraMm).toBe(120);
  });

  it('não devolve parede degenerada', () => {
    // Faces que mal se sobrepõem não podem virar uma parede de 0 mm.
    const paredes = gerarParedes([seg(0, 400, 1, 400), seg(0, 404.25, 1, 404.25)], underlay, paraPixelSemRotacao(800));
    expect(paredes.every((p) => p.comprimentoMm >= 1)).toBe(true);
  });
});

describe('gerarParedes · esquadrejar (09/12/2026)', () => {
  // Um L: a parede de baixo certa e a vertical 2° torta (80 pt de altura, a ponta de cima 2,79 pt para a direita).
  const underlay: Underlay = { origemXMm: 0, origemYMm: 0, mmPorPixel: MM_POR_PT / (150 / 72), rotacaoMrad: 0 };
  const t = Math.tan((2 * Math.PI) / 180) * 80;
  const segmentos = [
    seg(0, 400, 104.25, 400), seg(0, 404.25, 100, 404.25),
    seg(100, 404.25, 100 + t, 484.25), seg(104.25, 400, 104.25 + t, 484.25),
  ];
  const fora = (p: { a: Point; b: Point }) => Math.min(Math.abs(p.b.x - p.a.x), Math.abs(p.b.y - p.a.y));

  it('sem a opção, a vertical sai torta como no arquivo', () => {
    const paredes = gerarParedes(segmentos, underlay, paraPixelSemRotacao(800));
    expect(paredes).toHaveLength(2);
    expect(Math.max(...paredes.map(fora))).toBeGreaterThan(50);
  });

  it('com esquadrejarGraus, as duas saem no esquadro e o canto continua fechado', () => {
    const paredes = gerarParedes(segmentos, underlay, paraPixelSemRotacao(800), null, { esquadrejarGraus: 3 });
    expect(paredes).toHaveLength(2);
    for (const p of paredes) expect(fora(p)).toBeLessThanOrEqual(1);
    const pontas = paredes.flatMap((p) => [p.a, p.b]);
    const menor = Math.min(...[pontas[0], pontas[1]].flatMap((q) => [pontas[2], pontas[3]].map((r) => Math.hypot(q.x - r.x, q.y - r.y))));
    expect(menor).toBeLessThanOrEqual(1);
  });
});

describe('PÁGINA GIRADA — o defeito que chegou a produção', () => {
  /**
   * A prancha do usuário, medida em 22/08/2026:
   *
   *     page.rotate = 270 · page.view = [0, 0, 2384, 3370]
   *     viewport 150dpi = 7021 × 4967
   *     transform = [0, -2.0833, -2.0833, 0, 7020.83, 4966.67]
   *
   * A MediaBox é RETRATO e o desenho gira 270° para virar paisagem. A versão
   * defeituosa espelhava o Y pela altura do VIEWPORT (2384) e ignorava o giro:
   * as paredes caíam dezenas de metros ACIMA da imagem, o recorte da tela
   * corretamente não achava nenhuma, e o painel dizia "0 paredes na área
   * visível" com a planta bem visível.
   */
  const GIRADA: ParaPixel = [0, -150 / 72, -150 / 72, 0, 3370 * (150 / 72), 2384 * (150 / 72)];
  const underlay: Underlay = {
    origemXMm: 0,
    origemYMm: 0,
    mmPorPixel: MM_POR_PT / (150 / 72),
    rotacaoMrad: 0,
  };

  it('leva o canto do espaço do PDF ao canto certo da imagem', () => {
    // user(2384, 3370) é o canto que a rotação leva ao pixel (0, 0).
    const canto = ptParaModelo(underlay, { x: 2384, y: 3370 }, GIRADA);
    expect(canto.x).toBeCloseTo(0, 3);
    expect(canto.y).toBeCloseTo(0, 3);
  });

  it('TROCA os eixos — é o que o espelho de Y não fazia', () => {
    // Andar em X no espaço do PDF move em Y na imagem, e vice-versa. Um
    // espelho de Y mantinha os eixos, e era esse o erro.
    const o = ptParaModelo(underlay, { x: 0, y: 0 }, GIRADA);
    const emX = ptParaModelo(underlay, { x: 100, y: 0 }, GIRADA);
    const emY = ptParaModelo(underlay, { x: 0, y: 100 }, GIRADA);

    expect(Math.abs(emX.x - o.x)).toBeLessThan(1e-6);
    expect(Math.abs(emX.y - o.y)).toBeGreaterThan(1000);
    expect(Math.abs(emY.y - o.y)).toBeLessThan(1e-6);
    expect(Math.abs(emY.x - o.x)).toBeGreaterThan(1000);
  });

  it('A PAREDE CAI DENTRO DA IMAGEM — a invariante que faltava', () => {
    // É esta a conferência cuja ausência deixou o defeito passar: eu media
    // QUANTAS paredes saíam, nunca ONDE elas caíam. Contagem certa com posição
    // errada passa em tudo — e foi o usuário quem viu.
    const LARGURA_PX = 3370 * (150 / 72);
    const ALTURA_PX = 2384 * (150 / 72);
    const caixa = {
      x0: 0,
      x1: LARGURA_PX * underlay.mmPorPixel,
      y0: -ALTURA_PX * underlay.mmPorPixel,
      y1: 0,
    };

    // Coordenadas REAIS da planta das LOJAS na prancha do usuário: y≈3000, que
    // só existe porque o espaço do PDF é retrato (0..3370). É justamente a
    // faixa y > 2384 que o espelho pela altura do viewport jogava para fora.
    const paredes = gerarParedes(
      [seg(1000, 3000, 1000, 3100), seg(1004.25, 3000, 1004.25, 3100)],
      underlay,
      GIRADA,
    );
    expect(paredes.length).toBeGreaterThan(0);
    for (const p of paredes) {
      for (const v of [p.a, p.b]) {
        expect(v.x).toBeGreaterThanOrEqual(caixa.x0);
        expect(v.x).toBeLessThanOrEqual(caixa.x1);
        expect(v.y).toBeGreaterThanOrEqual(caixa.y0);
        expect(v.y).toBeLessThanOrEqual(caixa.y1);
      }
    }
  });

  it('a versão antiga REPROVA nessa mesma invariante', () => {
    // Contra-caso: sem ele, o teste acima poderia estar aprovando por acaso.
    const ALTURA_PX = 2384 * (150 / 72);
    const antiga = gerarParedes(
      [seg(1000, 3000, 1000, 3100), seg(1004.25, 3000, 1004.25, 3100)],
      underlay,
      paraPixelSemRotacao(2384),
    );
    expect(antiga.length).toBeGreaterThan(0);
    // Y POSITIVO = acima da imagem, que ocupa Y negativo. É exatamente para
    // onde as paredes do usuário foram: dezenas de metros fora do desenho.
    expect(antiga[0].a.y).toBeGreaterThan(0);
    expect(antiga[0].a.y).toBeGreaterThan(0.2 * ALTURA_PX * underlay.mmPorPixel);
  });
});

describe('ESBELTEZ — o topo da parede não é parede', () => {
  const underlay: Underlay = {
    origemXMm: 0,
    origemYMm: 0,
    mmPorPixel: MM_POR_PT / (150 / 72),
    rotacaoMrad: 0,
  };
  const M = paraPixelSemRotacao(800);
  /** 15 cm de parede = 4,25 pt. */
  const ESP = 4.25;

  it('descarta o par que tem o comprimento da própria espessura', () => {
    // É a assinatura do topo: duas faces curtas paralelas, distantes uma
    // espessura, sobrepondo-se por uma espessura. O desenho mostrou que elas
    // caem exatamente na ponta de cada parede, atravessadas.
    const topo = gerarParedes(
      [seg(0, 400, 0, 400 + ESP), seg(ESP, 400, ESP, 400 + ESP)],
      underlay,
      M,
    );
    expect(topo).toHaveLength(0);
  });

  it('mantém a parede esbelta', () => {
    const parede = gerarParedes(
      [seg(0, 400, 100, 400), seg(0, 400 + ESP, 100, 400 + ESP)],
      underlay,
      M,
    );
    expect(parede).toHaveLength(1);
  });

  it('o corte é RAZÃO, não comprimento fixo — acompanha a espessura', () => {
    // Uma parede de 40 cm com 10 cm de espessura é esbelta (4) e fica; a mesma
    // 40 cm com 30 cm de espessura é atarracada (1,3) e sai. Um limite fixo de
    // "50 cm" trataria as duas igual.
    const espFina = 100 / MM_POR_PT;
    const espGrossa = 300 / MM_POR_PT;
    const comp = 400 / MM_POR_PT;

    expect(
      gerarParedes([seg(0, 400, comp, 400), seg(0, 400 + espFina, comp, 400 + espFina)], underlay, M),
    ).toHaveLength(1);
    expect(
      gerarParedes([seg(0, 400, comp, 400), seg(0, 400 + espGrossa, comp, 400 + espGrossa)], underlay, M),
    ).toHaveLength(0);
  });

  it('dá para desligar, e desligado o topo volta', () => {
    const comTopo = gerarParedes(
      [seg(0, 400, 0, 400 + ESP), seg(ESP, 400, ESP, 400 + ESP)],
      underlay,
      M,
      null,
      { esbeltezMinima: 0 },
    );
    expect(comTopo.length).toBeGreaterThan(0);
  });
});

describe('MITRAGEM — encostar as pontas no canto', () => {
  const underlay: Underlay = {
    origemXMm: 0,
    origemYMm: 0,
    mmPorPixel: MM_POR_PT / (150 / 72),
    rotacaoMrad: 0,
  };
  const pt = (mm: number) => mm / MM_POR_PT;
  const P = (x: number, y: number) => ({ x, y }) as Point;
  const par = (a: Point, b: Point, esp: number, comp = Math.hypot(b.x - a.x, b.y - a.y)) =>
    ({ a, b, espessuraMm: esp, comprimentoMm: comp });

  it('duas paredes de canto passam a COMPARTILHAR o vértice', () => {
    // O caso medido: 21 paredes, 42 pontas soltas, nenhuma encostando em
    // outra. O eixo para antes do canto porque a face é interrompida pela
    // parede perpendicular.
    const h = par(P(0, 0), P(3000, 0), 150);
    const v = par(P(3150, 150), P(3150, 4000), 150);
    const [a, b] = mitrarCantos([h, v]);

    // A horizontal estica em X até a reta da vertical; a vertical estica em Y
    // até a reta da horizontal. As duas chegam em (3150, 0).
    expect(a.b).toEqual(P(3150, 0));
    expect(b.a).toEqual(P(3150, 0));
  });

  it('NÃO fecha um vão de porta', () => {
    // 90 cm entre duas paredes colineares é porta, e fechar isso com parede
    // faria a planta fechar bonito com um cômodo a menos — o erro que ninguém
    // veria. Os vãos medidos na prancha real estão acima de 60 cm; o limite de
    // mitragem é 30.
    const e = par(P(0, 0), P(2000, 0), 150);
    const d = par(P(2900, 0), P(5000, 0), 150);
    const [a, b] = mitrarCantos([e, d]);
    expect(a.b).toEqual(P(2000, 0));
    expect(b.a).toEqual(P(2900, 0));
  });

  it('respeita o limite: 40 cm de folga não é canto', () => {
    const h = par(P(0, 0), P(3000, 0), 150);
    const v = par(P(3400, 150), P(3400, 4000), 150);
    const [a] = mitrarCantos([h, v]);
    expect(a.b).toEqual(P(3000, 0));
  });

  it('nunca ENCURTA uma parede', () => {
    // A parede que já passa do cruzamento não pode ser puxada de volta:
    // encolher mudaria geometria derivada de traço real.
    const h = par(P(0, 0), P(5000, 0), 150);
    const v = par(P(2000, -2000), P(2000, 2000), 150);
    const [a] = mitrarCantos([h, v]);
    expect(a.b).toEqual(P(5000, 0));
    expect(a.comprimentoMm).toBeCloseTo(5000, 6);
  });

  it('fecha o T: ponta que morre no MEIO de outra parede', () => {
    const longa = par(P(0, 0), P(5000, 0), 150);
    const perna = par(P(2500, 120), P(2500, 3000), 150);
    const [, b] = mitrarCantos([longa, perna]);
    expect(b.a).toEqual(P(2500, 0));
  });

  it('atualiza o comprimento depois de esticar', () => {
    const h = par(P(0, 0), P(3000, 0), 150);
    const v = par(P(3150, 150), P(3150, 4000), 150);
    const [a] = mitrarCantos([h, v]);
    expect(a.comprimentoMm).toBeCloseTo(3150, 6);
  });

  it('gerarParedes aplica a mitragem, e dá para desligar', () => {
    // Duas paredes em L cujos eixos param antes do canto, montadas em pt.
    const segsL: SegmentoVetor[] = [
      seg(0, 400, 100, 400),
      seg(0, 400 + pt(150), 100, 400 + pt(150)),
      seg(100 + pt(150), 400 + pt(150), 100 + pt(150), 500),
      seg(100 + pt(300), 400 + pt(150), 100 + pt(300), 500),
    ];
    const M = paraPixelSemRotacao(800);
    const com = gerarParedes(segsL, underlay, M);
    const sem = gerarParedes(segsL, underlay, M, null, { mitragemMm: 0 });

    const soltas = (ps: { a: Point; b: Point }[]) => {
      const g = new Map<string, number>();
      for (const p of ps) for (const e of [p.a, p.b]) {
        const k = `${e.x},${e.y}`;
        g.set(k, (g.get(k) ?? 0) + 1);
      }
      return [...g.values()].filter((n) => n === 1).length;
    };
    expect(com.length).toBe(sem.length);
    expect(soltas(com)).toBeLessThan(soltas(sem));
  });
});

/**
 * PORTA PELO ARCO DE GIRO.
 *
 * O símbolo é sempre o mesmo: dobradiça no centro do arco, raio = largura do
 * vão, uma ponta do arco sobre a parede (a ombreira) e a outra perpendicular
 * (a ponta da folha). O que estes testes protegem é justamente a parte que
 * pareceria funcionar estando errada: confundir a ponta da folha com a
 * ombreira dá um vão ATRAVESSADO na parede, com a largura certa.
 */
describe('circuloDoArco e gerarPortas', () => {
  const underlay: Underlay = {
    origemXMm: 0,
    origemYMm: 0,
    mmPorPixel: MM_POR_PT / (150 / 72),
    rotacaoMrad: 0,
  };
  const M = paraPixelSemRotacao(800);
  /** Constante de Bézier para aproximar um quarto de circunferência. */
  const K = (4 / 3) * (Math.SQRT2 - 1);

  /** Quarto de arco de 0° a 90°, centro (cx, cy), raio r — em pt do PDF. */
  const quarto = (cx: number, cy: number, r: number): ArcoBezier => ({
    ini: { x: cx + r, y: cy },
    c1: { x: cx + r, y: cy + K * r },
    c2: { x: cx + K * r, y: cy + r },
    fim: { x: cx, y: cy + r },
  });

  /** Raio em pt que dá uma folha de `mm` na escala do fixture (1:100). */
  const raioDe = (mm: number) => mm / MM_POR_PT;

  it('acha centro e raio de um quarto de circunferência', () => {
    const c = circuloDoArco(quarto(100, 400, 20));
    expect(c).not.toBeNull();
    expect(c!.centro.x).toBeCloseTo(100, 1);
    expect(c!.centro.y).toBeCloseTo(400, 1);
    expect(c!.raioPt).toBeCloseTo(20, 1);
  });

  it('RECUSA o que não é arco de círculo', () => {
    // Reta disfarçada de curva: os quatro pontos colineares.
    expect(
      circuloDoArco({
        ini: { x: 0, y: 0 },
        c1: { x: 1, y: 0 },
        c2: { x: 2, y: 0 },
        fim: { x: 3, y: 0 },
      }),
    ).toBeNull();

    // Curva de verdade, mas não circular — as pontas não distam R do centro.
    expect(
      circuloDoArco({
        ini: { x: 0, y: 0 },
        c1: { x: 0, y: 40 },
        c2: { x: 10, y: 41 },
        fim: { x: 60, y: 2 },
      }),
    ).toBeNull();
  });

  it('põe a porta na parede, com a largura do RAIO', () => {
    const r = raioDe(800);
    const arco = quarto(100, 400, r);
    // A parede corre pelo eixo X do PDF, passando pela dobradiça.
    const a = ptParaModelo(underlay, { x: 50, y: 400 }, M);
    const b = ptParaModelo(underlay, { x: 200, y: 400 }, M);
    const portas = gerarPortas([arco], [{ id: 'w1', a, b }], underlay, M);

    expect(portas).toHaveLength(1);
    expect(portas[0].wallId).toBe('w1');
    expect(portas[0].widthMm).toBeGreaterThan(780);
    expect(portas[0].widthMm).toBeLessThan(820);
    // A dobradiça está a 50 pt da ponta `a` da parede.
    expect(portas[0].offsetMm).toBeCloseTo(50 * MM_POR_PT, -1);
    expect(portas[0].hingeAtStart).toBe(true);
  });

  it('NÃO confunde a ponta da folha com a ombreira', () => {
    // Mesmo arco, mas a parede corre pelo eixo Y — ou seja, é a ponta
    // PERPENDICULAR que cai sobre ela. A ombreira verdadeira passa a ser a
    // outra ponta, e o vão tem de sair com a mesma largura de sempre, nunca
    // atravessado.
    const r = raioDe(800);
    const arco = quarto(100, 400, r);
    const a = ptParaModelo(underlay, { x: 100, y: 350 }, M);
    const b = ptParaModelo(underlay, { x: 100, y: 500 }, M);
    const portas = gerarPortas([arco], [{ id: 'wv', a, b }], underlay, M);

    expect(portas).toHaveLength(1);
    expect(portas[0].widthMm).toBeGreaterThan(780);
    expect(portas[0].widthMm).toBeLessThan(820);
  });

  it('descarta curva pequena demais para ser folha (letra, canto)', () => {
    // Raio de 100 mm: contorno de letra, arredondamento de canto.
    const arco = quarto(100, 400, raioDe(100));
    const a = ptParaModelo(underlay, { x: 50, y: 400 }, M);
    const b = ptParaModelo(underlay, { x: 200, y: 400 }, M);
    expect(gerarPortas([arco], [{ id: 'w1', a, b }], underlay, M)).toHaveLength(0);
  });

  it('descarta curva grande demais para ser folha', () => {
    const arco = quarto(100, 400, raioDe(4000));
    const a = ptParaModelo(underlay, { x: 0, y: 400 }, M);
    const b = ptParaModelo(underlay, { x: 400, y: 400 }, M);
    expect(gerarPortas([arco], [{ id: 'w1', a, b }], underlay, M)).toHaveLength(0);
  });

  it('sem parede sob a dobradiça, não inventa porta', () => {
    const arco = quarto(100, 400, raioDe(800));
    // Parede longe: a dobradiça não cai sobre ela.
    const a = ptParaModelo(underlay, { x: 50, y: 700 }, M);
    const b = ptParaModelo(underlay, { x: 200, y: 700 }, M);
    expect(gerarPortas([arco], [{ id: 'w1', a, b }], underlay, M)).toHaveLength(0);
  });

  it('respeita a região, como as paredes', () => {
    const arco = quarto(100, 400, raioDe(800));
    const a = ptParaModelo(underlay, { x: 50, y: 400 }, M);
    const b = ptParaModelo(underlay, { x: 200, y: 400 }, M);
    const alvo = [{ id: 'w1', a, b }];
    const fora = { x0: 1e6, y0: 1e6, x1: 2e6, y1: 2e6 };
    expect(gerarPortas([arco], alvo, underlay, M, fora)).toHaveLength(0);
    // Sem recorte, a mesma porta aparece — a região é o único motivo da ausência.
    expect(gerarPortas([arco], alvo, underlay, M, null)).toHaveLength(1);
  });

  it('mede a dobradiça até a FACE, não até o eixo', () => {
    // Medido na prancha A0 real: os cinco arcos de porta da PAV.01 têm a
    // dobradiça a 184-873 mm do EIXO da parede gerada. Contra o eixo, nenhum
    // dos cinco casava; descontando a meia espessura, três passam a casar —
    // que é o número certo, porque os outros dois são portas cuja parede
    // hospedeira não chegou a ser gerada.
    const r = raioDe(800);
    // 200 mm do eixo de uma parede de 20 cm — ou seja, 100 mm ALÉM da face.
    // É a distância real medida na prancha (184, 189 e 205 mm).
    const desloc = 200 / MM_POR_PT;
    const arco = quarto(100, 400 + desloc, r);
    const a = ptParaModelo(underlay, { x: 50, y: 400 }, M);
    const b = ptParaModelo(underlay, { x: 200, y: 400 }, M);

    // Sem espessura declarada, a face é o eixo e a dobradiça fica longe demais.
    expect(gerarPortas([arco], [{ id: 'w1', a, b }], underlay, M)).toHaveLength(0);

    // Com a espessura, a mesma dobradiça cai NA FACE e a porta aparece.
    expect(
      gerarPortas([arco], [{ id: 'w1', a, b, espessuraMm: 200 }], underlay, M),
    ).toHaveLength(1);
  });

  it('nunca devolve vão que estoure a parede — o kernel recusaria o lote', () => {
    const r = raioDe(800);
    const arco = quarto(100, 400, r);
    // Parede que acaba logo depois da dobradiça: o vão não cabe.
    const a = ptParaModelo(underlay, { x: 95, y: 400 }, M);
    const b = ptParaModelo(underlay, { x: 105, y: 400 }, M);
    for (const p of gerarPortas([arco], [{ id: 'w1', a, b }], underlay, M)) {
      const comprimento = Math.hypot(b.x - a.x, b.y - a.y);
      expect(p.offsetMm + p.widthMm).toBeLessThanOrEqual(Math.round(comprimento));
    }
  });
});
