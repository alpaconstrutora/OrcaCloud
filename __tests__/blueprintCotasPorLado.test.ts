/**
 * Cadeias de cota POR LADO, com a régua de face/eixo.
 *
 * Pedido de 24/08/2026, literal:
 *
 *   "Cota interna é traves da face interna sempre. A cota externa é atrave da
 *   face externa. Mas se existir uma cota intermediaria, por exemplo, se uma
 *   lateral tivermos 3 ambientes em serie … cotas começando e terminando no
 *   eixo para o ambiente do meio e dos dois ambientes da extremidade uma cota
 *   começando na face externa e a outra terminando no eixo do ambiente do
 *   centro."
 *
 * O teste central deste arquivo é exatamente esse caso.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  emptyModel,
  point,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';
import { DesenhistaDeProva, PAPEIS, desenharPlanta, enquadrar } from '../utils/blueprintExport';
import { gerarDxf } from '../utils/blueprintDxf';
import {
  cadeiasDoModelo,
  cadeiasDoLado,
  cadeiasPorLado,
  ladosDoContorno,
  parcialFecha,
  pontoDaCota,
  referencialDoLado,
  normalParaODentro,
  ambientesNaParede,
  cotasDeAmbiente,
} from '../utils/blueprintCotas';
import { contornoExternoDoNivel, pointInPolygon, wallLength, faceInternaMm } from '../utils/blueprintKernel';

const T = 200; // espessura de parede, mm
const H = 2800;

function base(): { model: BlueprintModel; levelId: string } {
  const r = applyCommand(emptyModel(), {
    type: 'AddLevel',
    name: 'Térreo',
    elevationMm: 0,
    defaultHeightMm: H,
  });
  return { model: r.model, levelId: r.model.levels[0].id };
}

const w = (
  levelId: string,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  t = T,
): Command => ({
  type: 'AddWall',
  levelId,
  a: point(ax, ay),
  b: point(bx, by),
  thicknessMm: t,
  heightMm: H,
});

/**
 * A LATERAL DO PEDIDO: 3 ambientes em série ao longo de X.
 *
 * Eixo de 0 a 9000, divisórias nos eixos 3000 e 6000. Parede de 200 mm.
 */
function tresAmbientes(): { model: BlueprintModel; levelId: string } {
  const { model, levelId } = base();
  const m = applyBatch(model, [
    w(levelId, 0, 0, 9000, 0), // fachada sul — o lado que vamos cotar
    w(levelId, 9000, 0, 9000, 4000),
    w(levelId, 9000, 4000, 0, 4000),
    w(levelId, 0, 4000, 0, 0),
    w(levelId, 3000, 0, 3000, 4000), // divisória 1
    w(levelId, 6000, 0, 6000, 4000), // divisória 2
  ]).model;
  return { model: m, levelId };
}

describe('ladosDoContorno', () => {
  it('funde as arestas colineares num lado só, guardando os intermediários', () => {
    const { model } = tresAmbientes();
    const anel = contornoExternoDoNivel(model, model.levels[0])[0];
    const lados = ladosDoContorno(anel);

    // Quatro lados, apesar dos vértices extras das divisórias.
    expect(lados).toHaveLength(4);

    // O lado sul tem os DOIS encontros de divisória guardados.
    const sul = lados.find(
      (l) => l.a.y === 0 && l.b.y === 0 && Math.abs(l.b.x - l.a.x) === 9000,
    );
    expect(sul).toBeDefined();
    expect(sul!.intermediarios).toHaveLength(2);
  });

  it('a ponta de largura zero (o contorno vai e volta pela mesma reta) não vira intermediário fora do lado', () => {
    // Quadrado 10 × 4 m com uma "agulha" no lado sul: vai até x = 11 500 e volta a 10 000 (Garden, 12/12/2026).
    const p = (x: number, y: number) => point(x, y);
    const anel = [p(0, 0), p(5000, 0), p(11500, 0), p(10000, 0), p(10000, 4000), p(0, 4000)];
    const lados = ladosDoContorno(anel);
    expect(lados).toHaveLength(4);
    for (const l of lados) {
      const comp = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
      for (const q of l.intermediarios) {
        const t = ((q.x - l.a.x) * (l.b.x - l.a.x) + (q.y - l.a.y) * (l.b.y - l.a.y)) / comp;
        expect(t).toBeGreaterThan(0);
        expect(t).toBeLessThan(comp);
      }
    }
    // Vértice repetido também some.
    expect(ladosDoContorno([p(0, 0), p(0, 0), p(4000, 0), p(4000, 3000), p(0, 3000)])).toHaveLength(4);
  });
});

describe('cadeiasDoLado — o caso do pedido', () => {
  const montar = () => {
    const { model } = tresAmbientes();
    const anel = contornoExternoDoNivel(model, model.levels[0])[0];
    const sul = ladosDoContorno(anel).find(
      (l) => l.a.y === 0 && l.b.y === 0 && Math.abs(l.b.x - l.a.x) === 9000,
    )!;
    return cadeiasDoLado(model, model.levels[0], sul)!;
  };

  it('a cota TOTAL vai de face externa a face externa', () => {
    const c = montar();
    // Eixo 9000 + meia espessura em cada canto = 9000 + 200 = 9200.
    expect(c.total.ate - c.total.de).toBeCloseTo(9200, 0);
    expect(c.total.rotulo).toBe('9,20');
  });

  it('a PARCIAL começa e termina na face externa e quebra nos EIXOS', () => {
    const c = montar();
    expect(c.parcial).toHaveLength(3);

    // Ambiente da extremidade: face externa (−100) até o eixo da divisória
    // (3000) = 3100.
    expect(c.parcial[0].ate - c.parcial[0].de).toBeCloseTo(3100, 0);
    expect(c.parcial[0].rotulo).toBe('3,10');

    // Ambiente do MEIO: eixo a eixo = 3000.
    expect(c.parcial[1].de).toBeCloseTo(3000, 0);
    expect(c.parcial[1].ate).toBeCloseTo(6000, 0);
    expect(c.parcial[1].rotulo).toBe('3,00');

    // Outra extremidade: eixo (6000) até a face externa (9100) = 3100.
    expect(c.parcial[2].ate - c.parcial[2].de).toBeCloseTo(3100, 0);
  });

  it('a parcial FECHA contra o total', () => {
    expect(parcialFecha(montar())).toBe(true);
  });

  it('as INTERNAS vão de face interna a face interna', () => {
    const c = montar();
    expect(c.internas).toHaveLength(3);

    // Extremidade: face interna do canto (+100) até a face da divisória
    // (3000 − 100) = 2800.
    expect(c.internas[0].de).toBeCloseTo(100, 0);
    expect(c.internas[0].ate).toBeCloseTo(2900, 0);
    expect(c.internas[0].rotulo).toBe('2,80');

    // Meio: entre as duas faces das divisórias = 3000 − 200 = 2800.
    expect(c.internas[1].rotulo).toBe('2,80');
  });

  it('a soma das internas + as paredes dá o total — nada some no caminho', () => {
    const c = montar();
    const somaInternas = c.internas.reduce((s, x) => s + (x.ate - x.de), 0);
    // 3 ambientes de 2800 = 8400; sobram 4 paredes de 200 = 800. Total 9200.
    expect(somaInternas + 4 * T).toBeCloseTo(c.total.ate - c.total.de, 0);
  });
});

describe('cadeiasDoLado — casos de contorno', () => {
  it('lado sem divisória tem UMA parcial, igual ao total', () => {
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 5000, 0),
      w(levelId, 5000, 0, 5000, 3000),
      w(levelId, 5000, 3000, 0, 3000),
      w(levelId, 0, 3000, 0, 0),
    ]).model;
    const anel = contornoExternoDoNivel(m, m.levels[0])[0];
    const lado = ladosDoContorno(anel)[0];
    const c = cadeiasDoLado(m, m.levels[0], lado)!;

    expect(c.parcial).toHaveLength(1);
    expect(c.parcial[0].ate - c.parcial[0].de).toBeCloseTo(c.total.ate - c.total.de, 0);
    expect(c.internas).toHaveLength(1);
  });

  it('LADO OBLÍQUO cota o comprimento REAL, sem projetar em X/Y', () => {
    // Triângulo retângulo de catetos 3000 e 4000: a hipotenusa mede 5000 de
    // eixo. Projetar em X ou Y daria 4000 ou 3000 — a coordenada local é o que
    // faz o lado inclinado não precisar de caso especial.
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 4000, 0),
      w(levelId, 4000, 0, 0, 3000),
      w(levelId, 0, 3000, 0, 0),
    ]).model;
    const anel = contornoExternoDoNivel(m, m.levels[0])[0];
    const hipotenusa = ladosDoContorno(anel).find(
      (l) => Math.round(Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y)) === 5000,
    );
    expect(hipotenusa).toBeDefined();
    const c = cadeiasDoLado(m, m.levels[0], hipotenusa!)!;
    expect(c.comprimentoMm).toBeCloseTo(5000, 0);
  });

  it('cadeiasPorLado devolve os quatro lados de um retângulo', () => {
    const { model } = tresAmbientes();
    const todas = cadeiasPorLado(model, model.levels[0]);
    expect(todas).toHaveLength(4);
    // E TODAS fecham — é a autoconferência que a prancha faz somando na mão.
    for (const c of todas) expect(parcialFecha(c)).toBe(true);
  });

  it('nível vazio não produz cadeia', () => {
    const { model } = base();
    expect(cadeiasPorLado(model, model.levels[0])).toHaveLength(0);
  });
});

/**
 * A NORMAL PARA FORA — a invariante que os três renderizadores consomem.
 *
 * Os números da cota podem estar todos certos e o desenho sair com as cotas
 * POR DENTRO da planta, sobrepostas à geometria. É defeito que passa em teste
 * de valor e só aparece no print; por isso é fixado aqui como invariante.
 */
describe('referencialDoLado — para que lado é fora', () => {
  it('a linha de cota cai FORA do contorno, nos quatro lados', () => {
    const { model } = tresAmbientes();
    const nivel = model.levels[0];
    const anel = contornoExternoDoNivel(model, nivel)[0];

    // Centro da edificação: 9000 × 4000 de eixo.
    const centro = { x: 4500, y: 2000 };

    for (const c of cadeiasPorLado(model, nivel)) {
      const meio = c.comprimentoMm / 2;
      const noEixo = pontoDaCota(c.lado, meio, 0);
      const afastado = pontoDaCota(c.lado, meio, 1000);

      const distEixo = Math.hypot(noEixo.x - centro.x, noEixo.y - centro.y);
      const distAfastado = Math.hypot(afastado.x - centro.x, afastado.y - centro.y);

      // Afastar tem de AUMENTAR a distância ao centro — senão é para dentro.
      expect(distAfastado).toBeGreaterThan(distEixo);

      // E o ponto afastado tem de cair fora do polígono do contorno.
      expect(pointInPolygon(afastado, anel)).toBe(false);
    }
  });

  it('a normal é perpendicular à direção do lado', () => {
    const { model } = tresAmbientes();
    for (const c of cadeiasPorLado(model, model.levels[0])) {
      const { ux, uy, nx, ny } = referencialDoLado(c.lado);
      expect(ux * nx + uy * ny).toBeCloseTo(0, 9);
      expect(Math.hypot(nx, ny)).toBeCloseTo(1, 9);
    }
  });
});

/**
 * OS TRÊS DESTINOS TÊM DE TRAZER OS MESMOS NÚMEROS.
 *
 * É a razão declarada de as cadeias serem compartilhadas: "cota que diverge
 * entre o papel e o arquivo do CAD é pior que cota nenhuma". A tela, o PDF e o
 * DXF passam todos por `cadeiasDoModelo` + `pontoDaCota` — este teste é o que
 * impede alguém de "otimizar" um deles fazendo a conta por conta própria.
 */
describe('tela × PDF × DXF', () => {
  it('os rótulos de cota são os mesmos nos três', () => {
    // Com ABERTURA: sem ela, um renderizador poderia deixar de desenhar a
    // cadeia de esquadria e este teste aprovaria assim mesmo.
    const { model: semPorta } = tresAmbientes();
    const fachada = semPorta.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const model = applyCommand(semPorta, {
      type: 'AddOpening',
      wallId: fachada.id,
      kind: 'window',
      offsetMm: 1000,
      widthMm: 1200,
      heightMm: 1200,
      sillMm: 900,
    }).model;

    // 1. A FONTE — é o que o canvas desenha.
    const daFonte = new Set(
      cadeiasDoModelo(model).flatMap((c) => [
        c.total.rotulo,
        ...c.parcial.map((s) => s.rotulo),
        ...c.internas.map((s) => s.rotulo),
        ...c.aberturas.map((s) => s.rotulo),
      ]),
    );
    // A janela de 1,20 tem de estar entre eles.
    expect(daFonte.has('1,20')).toBe(true);
    expect(daFonte.size).toBeGreaterThan(0);

    // 2. O PAPEL.
    const d = new DesenhistaDeProva();
    const op = {
      denominador: 100,
      papel: PAPEIS[0],
      titulo: 'teste',
      revisao: 1,
      hash: 'abc123',
      data: new Date('2026-08-24T12:00:00Z'),
      cotas: true,
    } as Parameters<typeof desenharPlanta>[2];
    desenharPlanta(d, model, op, enquadrar(model, 100, PAPEIS[0], true));
    const noPapel = new Set(d.textos());

    // 3. O CAD.
    const dxf = gerarDxf(model, { cotas: true });

    for (const rotulo of daFonte) {
      expect(noPapel.has(rotulo), `"${rotulo}" não saiu no PDF`).toBe(true);
      expect(dxf.includes(rotulo), `"${rotulo}" não saiu no DXF`).toBe(true);
    }
  });

  it('o número de EIXO não aparece em destino nenhum', () => {
    // A lateral tem 9000 de eixo e 9200 de face externa. Se "9,00" reaparecer,
    // alguém voltou a cotar pelo eixo em algum dos caminhos.
    const { model } = tresAmbientes();
    const d = new DesenhistaDeProva();
    const op = {
      denominador: 100,
      papel: PAPEIS[0],
      titulo: 'teste',
      revisao: 1,
      hash: 'abc123',
      data: new Date('2026-08-24T12:00:00Z'),
      cotas: true,
    } as Parameters<typeof desenharPlanta>[2];
    desenharPlanta(d, model, op, enquadrar(model, 100, PAPEIS[0], true));

    expect(d.textos()).not.toContain('9,00');
    expect(cadeiasDoModelo(model).some((c) => c.total.rotulo === '9,20')).toBe(true);
  });
});

/**
 * CADEIA DE ESQUADRIAS — a linha própria das aberturas.
 *
 * `blueprintCotas.ts` sempre registrou que abertura não entra na cadeia da
 * estrutura ("dobra o número de segmentos"). A razão vale contra MISTURAR, não
 * contra existir: na prancha a esquadria tem a sua linha.
 */
describe('cadeia de aberturas', () => {
  const comPorta = () => {
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 9000, 0),
      w(levelId, 9000, 0, 9000, 4000),
      w(levelId, 9000, 4000, 0, 4000),
      w(levelId, 0, 4000, 0, 0),
    ]).model;
    const sul = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    return applyCommand(m, {
      type: 'AddOpening',
      wallId: sul.id,
      kind: 'door',
      offsetMm: 4000,
      widthMm: 900,
      heightMm: 2100,
      sillMm: 0,
    }).model;
  };

  const ladoSul = (m: BlueprintModel) => {
    const anel = contornoExternoDoNivel(m, m.levels[0])[0];
    return ladosDoContorno(anel).find(
      (l) => l.a.y === 0 && l.b.y === 0 && Math.abs(l.b.x - l.a.x) === 9000,
    )!;
  };

  it('a porta de 0,90 a 4,00 do canto sai nessa posição', () => {
    const m = comPorta();
    const c = cadeiasDoLado(m, m.levels[0], ladoSul(m))!;

    const vaos = c.aberturas.filter((s) => s.vao);
    expect(vaos).toHaveLength(1);
    expect(vaos[0].de).toBeCloseTo(4000, 0);
    expect(vaos[0].rotulo).toBe('0,90');
  });

  it('a cadeia de esquadria FECHA contra o total', () => {
    const m = comPorta();
    const c = cadeiasDoLado(m, m.levels[0], ladoSul(m))!;
    const soma = c.aberturas.reduce((s, x) => s + (x.ate - x.de), 0);
    expect(soma).toBeCloseTo(c.total.ate - c.total.de, 0);
  });

  it('o trecho de PAREDE entre os vãos também é cotado', () => {
    const m = comPorta();
    const c = cadeiasDoLado(m, m.levels[0], ladoSul(m))!;
    // Antes da porta e depois dela: dois trechos de parede, nenhum marcado.
    const paredes = c.aberturas.filter((s) => !s.vao);
    expect(paredes).toHaveLength(2);
  });

  it('lado SEM abertura não gasta linha de cota', () => {
    const { model } = tresAmbientes();
    for (const c of cadeiasPorLado(model, model.levels[0])) {
      expect(c.aberturas).toHaveLength(0);
    }
  });

  it('a abertura NÃO contamina a cadeia da estrutura', () => {
    // É a razão original de excluí-la: misturar dobraria os segmentos.
    const m = comPorta();
    const c = cadeiasDoLado(m, m.levels[0], ladoSul(m))!;
    expect(c.parcial).toHaveLength(1);
    expect(c.internas).toHaveLength(1);
  });

  it('a abertura de uma parede de OUTRO lado não entra neste', () => {
    const m = comPorta();
    const anel = contornoExternoDoNivel(m, m.levels[0])[0];
    const leste = ladosDoContorno(anel).find(
      (l) => Math.abs(l.b.y - l.a.y) === 4000,
    )!;
    const c = cadeiasDoLado(m, m.levels[0], leste)!;
    expect(c.aberturas).toHaveLength(0);
  });
});

describe('normalParaODentro — de que lado da parede fica o cômodo', () => {
  /**
   * Print do usuário em 28/08/2026: "as medidas internas e externas estão
   * trocadas em um dos lados".
   *
   * Estavam. A cota de face interna era jogada para o lado OPOSTO ao da cota de
   * eixo, e o lado da de eixo saía de uma normal normalizada pela orientação da
   * TELA — não pelo cômodo. Num retângulo isso erra em DUAS das quatro paredes.
   */
  function retangulo() {
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 6000, 0), // baixo
      w(levelId, 6000, 0, 6000, 4000), // direita
      w(levelId, 6000, 4000, 0, 4000), // cima
      w(levelId, 0, 4000, 0, 0), // esquerda
    ]).model;
    return m;
  }

  it('nas QUATRO paredes do retângulo a normal aponta para dentro', () => {
    const m = retangulo();
    expect(m.spaces).toHaveLength(1);
    // O centro do cômodo: andar na direção devolvida tem de aproximar dele.
    const centro = { x: 3000, y: 2000 };
    for (const parede of m.walls) {
      const n = normalParaODentro(m.spaces, parede)!;
      expect(n).not.toBeNull();
      const meio = {
        x: (parede.a.x + parede.b.x) / 2,
        y: (parede.a.y + parede.b.y) / 2,
      };
      const antes = Math.hypot(meio.x - centro.x, meio.y - centro.y);
      const depois = Math.hypot(meio.x + n.x * 500 - centro.x, meio.y + n.y * 500 - centro.y);
      expect(depois).toBeLessThan(antes);
    }
  });

  it('a normal é UNITÁRIA e perpendicular ao eixo da parede', () => {
    const m = retangulo();
    for (const parede of m.walls) {
      const n = normalParaODentro(m.spaces, parede)!;
      expect(Math.hypot(n.x, n.y)).toBeCloseTo(1, 6);
      const dx = parede.b.x - parede.a.x;
      const dy = parede.b.y - parede.a.y;
      expect(Math.abs(n.x * dx + n.y * dy)).toBeLessThan(1e-6);
    }
  });

  it('parede ENTRE dois ambientes devolve null — ali não existe "o interior"', () => {
    // A divisória do meio, com cômodo dos dois lados.
    const { model } = tresAmbientes();
    const divisoria = model.walls.find((x) => x.a.x === 3000 && x.b.x === 3000)!;
    expect(model.spaces.length).toBeGreaterThan(1);
    expect(normalParaODentro(model.spaces, divisoria)).toBeNull();

    // E a fachada do mesmo desenho continua tendo resposta.
    const fachada = model.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    expect(normalParaODentro(model.spaces, fachada)).not.toBeNull();
  });

  it('parede solta, sem ambiente nenhum, devolve null', () => {
    const { model, levelId } = base();
    const m = applyBatch(model, [w(levelId, 0, 0, 4000, 0)]).model;
    expect(m.spaces).toHaveLength(0);
    expect(normalParaODentro(m.spaces, m.walls[0])).toBeNull();
  });

  it('não depende do SENTIDO em que a parede foi desenhada', () => {
    // O defeito original nascia justamente de uma normal que dependia da
    // orientação. Desenhar o mesmo retângulo no sentido inverso não pode mudar
    // para que lado o número interno cai.
    const { model, levelId } = base();
    const horario = applyBatch(model, [
      w(levelId, 0, 0, 0, 4000),
      w(levelId, 0, 4000, 6000, 4000),
      w(levelId, 6000, 4000, 6000, 0),
      w(levelId, 6000, 0, 0, 0),
    ]).model;
    const centro = { x: 3000, y: 2000 };
    for (const parede of horario.walls) {
      const n = normalParaODentro(horario.spaces, parede)!;
      const meio = {
        x: (parede.a.x + parede.b.x) / 2,
        y: (parede.a.y + parede.b.y) / 2,
      };
      const antes = Math.hypot(meio.x - centro.x, meio.y - centro.y);
      const depois = Math.hypot(meio.x + n.x * 500 - centro.x, meio.y + n.y * 500 - centro.y);
      expect(depois).toBeLessThan(antes);
    }
  });
});

describe('ambientesNaParede — perímetro × divisória', () => {
  /**
   * Print do usuário em 28/08/2026: "tenho duas paredes com dimensões iguais,
   * porém com medidas internas diferentes, uma com 2,20 e outra com 2,35".
   *
   * Os números estavam certos — o que variava era QUAL dos dois ficava visível
   * de dentro do cômodo. `normalParaODentro` sozinha devolvia `null` na
   * divisória, o lado voltava a ser o da orientação da tela, e um cômodo lia o
   * interno enquanto o vizinho lia o eixo. Numa planta real a maioria das
   * paredes é divisória, então a correção anterior não alcançava o caso comum.
   */
  function doisComodos() {
    const { model, levelId } = base();
    return applyBatch(model, [
      w(levelId, 0, 0, 2500, 0),
      w(levelId, 2500, 0, 2500, 5600),
      w(levelId, 2500, 5600, 0, 5600),
      w(levelId, 0, 5600, 0, 0),
      w(levelId, 0, 2800, 2500, 2800), // divisória: parede ÚNICA entre os dois
    ]).model;
  }

  it('a divisória tem ambiente dos DOIS lados', () => {
    const m = doisComodos();
    expect(m.spaces).toHaveLength(2);
    const divisoria = m.walls.find((x) => x.a.y === 2800 && x.b.y === 2800)!;
    const amb = ambientesNaParede(m.spaces, divisoria)!;
    expect(amb.positivo).toBe(true);
    expect(amb.negativo).toBe(true);
    // É justamente por isso que a função anterior não sabia responder.
    expect(normalParaODentro(m.spaces, divisoria)).toBeNull();
  });

  it('a parede de perímetro tem ambiente de UM lado só', () => {
    const m = doisComodos();
    for (const y of [0, 5600]) {
      const parede = m.walls.find((x) => x.a.y === y && x.b.y === y)!;
      const amb = ambientesNaParede(m.spaces, parede)!;
      expect(amb.positivo).not.toBe(amb.negativo);
    }
  });

  it('as três paredes horizontais medem o MESMO — o número nunca foi o problema', () => {
    // A queixa era de leitura, não de cálculo: eixo e face interna são iguais
    // nas três. O que mudava era qual delas o cômodo enxergava.
    const m = doisComodos();
    const horizontais = m.walls.filter((x) => x.a.y === x.b.y);
    expect(horizontais).toHaveLength(3);
    const eixos = horizontais.map((x) => Math.round(wallLength(x)));
    const internas = horizontais.map((x) => Math.round(faceInternaMm(m.walls, x)));
    expect(new Set(eixos).size).toBe(1);
    expect(new Set(internas).size).toBe(1);
    expect(internas[0]).toBeLessThan(eixos[0]);
  });

  it('parede sem ambiente nenhum não tem lado', () => {
    const { model, levelId } = base();
    const m = applyBatch(model, [w(levelId, 0, 0, 4000, 0)]).model;
    const amb = ambientesNaParede(m.spaces, m.walls[0])!;
    expect(amb.positivo).toBe(false);
    expect(amb.negativo).toBe(false);
  });

  it('a normal é unitária e perpendicular ao eixo', () => {
    const m = doisComodos();
    for (const parede of m.walls) {
      const amb = ambientesNaParede(m.spaces, parede)!;
      expect(Math.hypot(amb.normal.x, amb.normal.y)).toBeCloseTo(1, 6);
      const dx = parede.b.x - parede.a.x;
      const dy = parede.b.y - parede.a.y;
      expect(Math.abs(amb.normal.x * dx + amb.normal.y * dy)).toBeLessThan(1e-6);
    }
  });
});

describe('cota INTERNA por ambiente × vão livre da PAREDE', () => {
  /**
   * A raiz de toda a confusão de 28/08/2026, e o motivo de o usuário pedir
   * "implemente opção de cota interna. ao fazer isso voce vai identificar o
   * erro". Ele estava certo.
   *
   * São DOIS números diferentes, ambos corretos, que estavam com o mesmo nome:
   *
   *   faceInternaMm(parede)  → vão da PAREDE entre as faces das pontas DELA.
   *                            Ignora as divisórias que a cortam no meio.
   *   cadeia `internas`      → cada AMBIENTE, de face a face. Quebra em cada
   *                            divisória.
   *
   * Numa fachada que atravessa três cômodos o primeiro dá os três somados. Era
   * o "int. 5,67 m" aparecendo ao lado de uma cozinha de 2,20.
   */
  function comDivisoria() {
    const { model, levelId } = base();
    return applyBatch(model, [
      w(levelId, 0, 0, 6000, 0),
      w(levelId, 6000, 0, 6000, 4000),
      w(levelId, 6000, 4000, 0, 4000),
      w(levelId, 0, 4000, 0, 0),
      w(levelId, 0, 2000, 6000, 2000), // divisória: corta os dois lados verticais
    ]).model;
  }

  it('o vão livre da PAREDE ignora a divisória que a corta no meio', () => {
    const m = comDivisoria();
    const lateral = m.walls.find((x) => x.a.x === 0 && x.b.x === 0)!;
    // Parede de 4,00 m; T=200, então 0,10 de recuo em cada ponta.
    expect(Math.round(wallLength(lateral))).toBe(4000);
    expect(Math.round(faceInternaMm(m.walls, lateral))).toBe(3800);
  });

  it('a cadeia INTERNA quebra na divisória — e é ela que responde por ambiente', () => {
    const m = comDivisoria();
    const cadeias = cadeiasPorLado(m, m.levels[0]);
    const lateral = cadeias.find((c) => c.lado.a.x === 0 && c.lado.b.x === 0)!;
    // DOIS segmentos, um por cômodo, e nenhum deles é o 3,80 da parede.
    expect(lateral.internas).toHaveLength(2);
    for (const seg of lateral.internas) {
      expect(Math.round(seg.ate - seg.de)).toBe(1800);
    }
  });

  it('a soma dos ambientes + a divisória fecha contra o vão livre da parede', () => {
    // A prova de que os dois números são coerentes entre si, e de que a
    // diferença é a divisória — não um erro de conta em nenhum dos dois.
    const m = comDivisoria();
    const lateral = m.walls.find((x) => x.a.x === 0 && x.b.x === 0)!;
    const cadeias = cadeiasPorLado(m, m.levels[0]);
    const lado = cadeias.find((c) => c.lado.a.x === 0 && c.lado.b.x === 0)!;
    const somaAmbientes = lado.internas.reduce((t, s) => t + (s.ate - s.de), 0);
    const divisoria = m.walls.find((x) => x.a.y === 2000 && x.b.y === 2000)!;
    expect(Math.round(somaAmbientes + divisoria.thicknessMm)).toBe(
      Math.round(faceInternaMm(m.walls, lateral)),
    );
  });

  it('sem divisória os dois coincidem — é por isso que o retângulo simples não denunciava', () => {
    // Foi exatamente o caso em que eu testei antes e declarei corrigido.
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 6000, 0),
      w(levelId, 6000, 0, 6000, 4000),
      w(levelId, 6000, 4000, 0, 4000),
      w(levelId, 0, 4000, 0, 0),
    ]).model;
    const lateral = m.walls.find((x) => x.a.x === 0 && x.b.x === 0)!;
    const lado = cadeiasPorLado(m, m.levels[0]).find(
      (c) => c.lado.a.x === 0 && c.lado.b.x === 0,
    )!;
    expect(lado.internas).toHaveLength(1);
    expect(Math.round(lado.internas[0].ate - lado.internas[0].de)).toBe(
      Math.round(faceInternaMm(m.walls, lateral)),
    );
  });
});

describe('cotasDeAmbiente — a cota no próprio cômodo', () => {
  /**
   * "cliquei em cota interna e nada apareceu" (28/08/2026).
   *
   * A cadeia por lado cota o CONTORNO EXTERNO. Cômodo que não encosta em
   * fachada nenhuma não aparece nela, e mesmo os que encostam têm o número
   * desenhado lá na borda do prédio — longe do cômodo que se está olhando.
   * Numa planta real, ligar a cota interna e olhar para uma cozinha no miolo
   * não mostrava nada acontecer.
   */

  /** 3x3 cômodos: o do MEIO não toca fachada nenhuma. */
  function novePecas() {
    const { model, levelId } = base();
    const cmds: Command[] = [];
    // Contorno 9,00 x 9,00
    cmds.push(w(levelId, 0, 0, 9000, 0));
    cmds.push(w(levelId, 9000, 0, 9000, 9000));
    cmds.push(w(levelId, 9000, 9000, 0, 9000));
    cmds.push(w(levelId, 0, 9000, 0, 0));
    // Duas divisórias em cada direção
    for (const x of [3000, 6000]) cmds.push(w(levelId, x, 0, x, 9000));
    for (const y of [3000, 6000]) cmds.push(w(levelId, 0, y, 9000, y));
    return applyBatch(model, cmds).model;
  }

  it('o cômodo do MEIO, que não toca fachada, ganha cota', () => {
    const m = novePecas();
    expect(m.spaces).toHaveLength(9);
    const nivel = m.levels[0];

    // O ambiente central: contém (4500, 4500).
    const central = m.spaces.find(
      (sp) => pointInPolygon(sp.ring, { x: 4500, y: 4500 }),
    )!;
    expect(central).toBeDefined();

    // A cadeia por lado NÃO o alcança — é a limitação que o botão expôs.
    const ladosDoPredio = cadeiasPorLado(m, nivel);
    expect(ladosDoPredio.length).toBe(4);

    // A cota por ambiente, sim. UMA por direção — não uma por aresta.
    const cotas = cotasDeAmbiente(m, nivel);
    const doCentral = cotas.filter((c) => c.spaceId === central.id);
    expect(doCentral.length).toBe(2);
    // 3,00 de eixo a eixo, menos meia espessura (T=200) de cada lado = 2,80.
    for (const c of doCentral) expect(Math.round(c.ate - c.de)).toBe(2800);
  });

  it('todo ambiente do nível recebe cota — nenhum fica de fora', () => {
    const m = novePecas();
    const cotas = cotasDeAmbiente(m, m.levels[0]);
    const comCota = new Set(cotas.map((c) => c.spaceId));
    expect(comCota.size).toBe(m.spaces.length);
  });

  it('a cota sai DENTRO do cômodo — afastamento negativo cai no interior', () => {
    // O renderizador desenha com `pontoDaCota(lado, t, -afastamento)`. Aqui se
    // prova que esse sinal cai dentro do anel, e não fora dele.
    const m = novePecas();
    const nivel = m.levels[0];
    for (const c of cotasDeAmbiente(m, nivel)) {
      const space = m.spaces.find((sp) => sp.id === c.spaceId)!;
      const meio = (c.de + c.ate) / 2;
      const dentro = pontoDaCota(c.lado, meio, -200);
      expect(pointInPolygon(space.ring, { x: Math.round(dentro.x), y: Math.round(dentro.y) })).toBe(true);
    }
  });

  it('a cota sai FORA DA FAIXA DA PAREDE, não só dentro do anel', () => {
    /**
     * Print de 28/08/2026: "não faz o menor sentido cotas dentro da parede".
     *
     * O anel do ambiente corre pelo EIXO, e a parede ocupa meia espessura para
     * cada lado dele. Afastar "um tanto para dentro" a partir do eixo ainda cai
     * na faixa desenhada — parede de 200 mm engole qualquer folga menor que 100.
     */
    const m = novePecas();
    const cotas = cotasDeAmbiente(m, m.levels[0]);
    expect(cotas.length).toBeGreaterThan(0);

    for (const c of cotas) {
      // T=200 no helper, então a meia espessura tem de ser reconhecida.
      expect(c.meiaEspessuraMm).toBe(100);

      // Afastando pela meia espessura + 1 mm, o ponto está FORA de toda parede.
      const meio = (c.de + c.ate) / 2;
      const p = pontoDaCota(c.lado, meio, -(c.meiaEspessuraMm + 1));
      const alvo = { x: Math.round(p.x), y: Math.round(p.y) };
      for (const w of m.walls) {
        const dx = w.b.x - w.a.x;
        const dy = w.b.y - w.a.y;
        const comp2 = dx * dx + dy * dy;
        const t = Math.max(0, Math.min(1, ((alvo.x - w.a.x) * dx + (alvo.y - w.a.y) * dy) / comp2));
        const d = Math.hypot(w.a.x + t * dx - alvo.x, w.a.y + t * dy - alvo.y);
        expect(d).toBeGreaterThan(w.thicknessMm / 2 - 1);
      }
    }
  });

  it('bate com a cadeia por lado onde as duas se aplicam', () => {
    // Retângulo simples: o único ambiente encosta nas quatro fachadas, então a
    // cadeia por lado e a cota por ambiente têm de dar o mesmo número.
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 6000, 0),
      w(levelId, 6000, 0, 6000, 4000),
      w(levelId, 6000, 4000, 0, 4000),
      w(levelId, 0, 4000, 0, 0),
    ]).model;
    const nivel = m.levels[0];
    // A cadeia cota os QUATRO lados; a cota de ambiente dá UMA por direção.
    // Os VALORES têm de coincidir — é a mesma medida, contada uma vez só.
    const daCadeia = [
      ...new Set(cadeiasPorLado(m, nivel).flatMap((c) => c.internas).map((s) => Math.round(s.ate - s.de))),
    ].sort((a, b) => a - b);
    const doAmbiente = [
      ...new Set(cotasDeAmbiente(m, nivel).map((c) => Math.round(c.ate - c.de))),
    ].sort((a, b) => a - b);
    expect(doAmbiente).toEqual(daCadeia);
  });
});

describe('cotasDeAmbiente — cada cota rente à parede que ela mede', () => {
  /**
   * Três prints do usuário em 28/08/2026, três condições que só juntas fecham:
   *
   *   "qual o sentido de termos 2,20 dos dois lados?"      → sem repetir a
   *                                                          parede comum
   *   "a medida tem que ir ate a extremidade"              → de canto a canto
   *   "as cotas devem estar proximas das paredes cotadas"  → rente à parede
   *
   * A tentativa de cadeia única por direção falhava na terceira: no "L" ela
   * caía na fachada direita, que é inteiriça, mostrando ali uma quebra que só
   * existe do outro lado do cômodo.
   */
  function comRecorteEmL() {
    const { model, levelId } = base();
    const t = 150;
    return applyBatch(model, [
      w(levelId, 0, 0, 9850, 0, t),
      w(levelId, 9850, 0, 9850, 5820, t),
      w(levelId, 9850, 5820, 0, 5820, t),
      w(levelId, 0, 5820, 0, 0, t),
      w(levelId, 0, 2970, 2350, 2970, t), // fundo da cozinha
      w(levelId, 2350, 2970, 2350, 5820, t), // lateral da cozinha
    ]).model;
  }

  /** Onde a cota está desenhada, em coordenadas do modelo. */
  const linhaDe = (c: { lado: { a: { x: number; y: number }; b: { x: number; y: number } } }) =>
    Math.abs(c.lado.a.y - c.lado.b.y) < 1
      ? { eixo: 'horizontal' as const, em: c.lado.a.y }
      : { eixo: 'vertical' as const, em: c.lado.a.x };

  it('cada cota fica rente à parede que ela mede', () => {
    const m = comRecorteEmL();
    const cotas = cotasDeAmbiente(m, m.levels[0]);
    const mapa = cotas.map((c) => ({ v: Math.round(c.ate - c.de), ...linhaDe(c) }));

    // 9,70 na fachada de baixo (y=0), 5,67 na direita (x=9850).
    expect(mapa).toContainEqual({ v: 9700, eixo: 'horizontal', em: 0 });
    expect(mapa).toContainEqual({ v: 5670, eixo: 'vertical', em: 9850 });
    // 7,35 rente ao trecho de CIMA (y=5820), não jogado lá embaixo.
    expect(mapa).toContainEqual({ v: 7350, eixo: 'horizontal', em: 5820 });
    // 2,82 rente ao trecho ESQUERDO de baixo (x=0), não na fachada direita.
    expect(mapa).toContainEqual({ v: 2820, eixo: 'vertical', em: 0 });
  });

  it('entre arestas iguais, o cômodo fica com a EXCLUSIVA e libera a comum', () => {
    /**
     * A cozinha é retângulo: 2,20 em cima e embaixo, 2,70 à esquerda e à
     * direita. Se ela ficasse com as paredes COMUNS (o recorte), o ambiente
     * grande perderia aqueles dois trechos e sua descrição ficaria incompleta —
     * eram as duas medidas que o usuário apontou como faltando, com setas.
     */
    const m = comRecorteEmL();
    const cotas = cotasDeAmbiente(m, m.levels[0]);
    const cozinha = m.spaces.reduce((a, b) => (a.areaMm2 <= b.areaMm2 ? a : b));
    const grande = m.spaces.reduce((a, b) => (a.areaMm2 >= b.areaMm2 ? a : b));

    // A cozinha fica com as EXTERNAS: topo (y=5820) e esquerda (x=0).
    const daCozinha = cotas.filter((c) => c.spaceId === cozinha.id).map(linhaDe);
    expect(daCozinha).toContainEqual({ eixo: 'horizontal', em: 5820 });
    expect(daCozinha).toContainEqual({ eixo: 'vertical', em: 0 });

    // E as do recorte sobram para o ambiente grande — as duas setas do print.
    const doGrande = cotas.filter((c) => c.spaceId === grande.id).map(linhaDe);
    expect(doGrande).toContainEqual({ eixo: 'horizontal', em: 2970 });
    expect(doGrande).toContainEqual({ eixo: 'vertical', em: 2350 });
  });

  it('nenhum TRECHO de parede é cotado duas vezes', () => {
    const m = comRecorteEmL();
    const cotas = cotasDeAmbiente(m, m.levels[0]);
    // Chave pelos EXTREMOS EM COORDENADA DO MUNDO: `de`/`ate` são relativos ao
    // início de cada aresta, e comparar esses números crus faria trechos
    // diferentes parecerem iguais.
    const chaves = cotas.map((c) => {
      const dx = c.lado.b.x - c.lado.a.x;
      const dy = c.lado.b.y - c.lado.a.y;
      const k = Math.hypot(dx, dy) || 1;
      const p = (t: number) => [
        Math.round(c.lado.a.x + (dx / k) * t),
        Math.round(c.lado.a.y + (dy / k) * t),
      ];
      const [x0, y0] = p(c.de);
      const [x1, y1] = p(c.ate);
      return [`${x0},${y0}`, `${x1},${y1}`].sort().join('→');
    });
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it('no canto REENTRANTE a medida avança até a quina, e as parciais fecham', () => {
    /**
     * O print circulado de 28/08/2026: a cota terminava ANTES do canto.
     *
     * Ali, vista do ambiente grande, não há parede cruzando a linha — a parede
     * da cozinha sobe, ela não atravessa. Recuar meia espessura naquele extremo
     * fazia a cota parar no vazio. No reentrante ela avança até a face externa
     * da quina.
     *
     * A prova é a soma: com o avanço as parciais fecham SOZINHAS contra a
     * extensão. Antes só fechavam somando a espessura por fora, que já era o
     * sintoma de a cota parar no lugar errado.
     */
    const m = comRecorteEmL();
    const v = cotasDeAmbiente(m, m.levels[0]).map((c) => Math.round(c.ate - c.de)).sort((a, b) => a - b);
    expect(v).toEqual([2200, 2350, 2700, 2820, 2850, 5670, 7350, 9700]);

    // Fecham sem sobra, nas duas direções.
    expect(2350 + 7350).toBe(9700);
    expect(2820 + 2850).toBe(5670);

    // E a cozinha, que só tem cantos comuns, continua recuando: 2,20 e 2,70.
    const cozinha = m.spaces.reduce((a, b) => (a.areaMm2 <= b.areaMm2 ? a : b));
    const dela = cotasDeAmbiente(m, m.levels[0])
      .filter((c) => c.spaceId === cozinha.id)
      .map((c) => Math.round(c.ate - c.de))
      .sort((a, b) => a - b);
    expect(dela).toEqual([2200, 2700]);
  });

  it('nenhuma medida repetida na mesma direção dentro do mesmo cômodo', () => {
    // A cozinha é retângulo: os dois lados horizontais medem igual, e mostrar os
    // dois é ruído.
    const m = comRecorteEmL();
    const cotas = cotasDeAmbiente(m, m.levels[0]);
    for (const sp of m.spaces) {
      const chaves = cotas
        .filter((c) => c.spaceId === sp.id)
        .map((c) => `${linhaDe(c).eixo}|${Math.round(c.ate - c.de)}`);
      expect(new Set(chaves).size).toBe(chaves.length);
    }
  });

  it('cômodo retangular sozinho recebe as duas medidas, uma por direção', () => {
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 6000, 0),
      w(levelId, 6000, 0, 6000, 4000),
      w(levelId, 6000, 4000, 0, 4000),
      w(levelId, 0, 4000, 0, 0),
    ]).model;
    const v = cotasDeAmbiente(m, m.levels[0]).map((c) => Math.round(c.ate - c.de)).sort((a, b) => a - b);
    expect(v).toEqual([3800, 5800]);
  });
});

describe('cotasDeAmbiente — medidas iguais em lugares diferentes', () => {
  /**
   * Print de 28/08/2026: "veja que faltou uma cota".
   *
   * Num cômodo em "U" — dois recortes no topo — o trecho sob um recorte media o
   * mesmo que o trecho sob o outro. O agrupamento era por DIREÇÃO + MEDIDA, e a
   * segunda sumia como se fosse repetição. São paredes diferentes, em lugares
   * diferentes: o critério tem de ser a POSIÇÃO.
   *
   * Duas arestas só são redundantes quando são os lados OPOSTOS do mesmo trecho
   * do cômodo — mesma direção E mesmo intervalo. É o caso do retângulo, onde a
   * mesma medida aparece nos dois lados e um deles basta.
   */
  function emU() {
    const { model, levelId } = base();
    const t = 150;
    return applyBatch(model, [
      w(levelId, 0, 0, 9850, 0, t),
      w(levelId, 9850, 0, 9850, 5820, t),
      w(levelId, 9850, 5820, 0, 5820, t),
      w(levelId, 0, 5820, 0, 0, t),
      // recorte da ESQUERDA
      w(levelId, 0, 2970, 2350, 2970, t),
      w(levelId, 2350, 2970, 2350, 5820, t),
      // recorte da DIREITA, do MESMO tamanho
      w(levelId, 7500, 2970, 9850, 2970, t),
      w(levelId, 7500, 2970, 7500, 5820, t),
    ]).model;
  }

  it('os DOIS trechos de mesma medida aparecem — um por recorte', () => {
    const m = emU();
    expect(m.spaces).toHaveLength(3);
    const grande = m.spaces.reduce((a, b) => (a.areaMm2 >= b.areaMm2 ? a : b));
    const doGrande = cotasDeAmbiente(m, m.levels[0]).filter((c) => c.spaceId === grande.id);

    // As duas horizontais sob os recortes medem igual e estão em X diferentes.
    const sobRecortes = doGrande
      .filter((c) => Math.abs(c.lado.a.y - c.lado.b.y) < 1 && Math.abs(c.lado.a.y - 2970) < 1)
      .map((c) => Math.round(c.ate - c.de));
    expect(sobRecortes).toHaveLength(2);
    expect(sobRecortes[0]).toBe(sobRecortes[1]);
  });

  it('num retângulo os lados opostos continuam colapsando num só', () => {
    // O agrupamento por posição não pode fazer o retângulo mostrar as quatro.
    const { model, levelId } = base();
    const m = applyBatch(model, [
      w(levelId, 0, 0, 6000, 0),
      w(levelId, 6000, 0, 6000, 4000),
      w(levelId, 6000, 4000, 0, 4000),
      w(levelId, 0, 4000, 0, 0),
    ]).model;
    expect(cotasDeAmbiente(m, m.levels[0])).toHaveLength(2);
  });
});

/**
 * CADEIAS DO LOTE (04/10/2026) — *"as medidas devem estar nas laterais externas da planta e não dentro da planta.
 * veja exemplo de uma planta baixa"*: por fora da divisa, o lado repartido pelo que está implantado e o total.
 */
describe('cadeiasDoLote', () => {
  const lote = [{ x: 0, y: 0 }, { x: 12000, y: 0 }, { x: 12000, y: 30000 }, { x: 0, y: 30000 }];
  const torre = [{ x: 1000, y: 4000 }, { x: 11000, y: 4000 }, { x: 11000, y: 24000 }, { x: 1000, y: 24000 }];
  const rotulos = (c: { parcial: { rotulo: string }[] }) => c.parcial.map((s) => s.rotulo);

  it('lote 12 × 30 com uma torre: cada lado repartido pela torre (afastamento | torre | afastamento) e o total', async () => {
    const { cadeiasDoLote } = await import('../utils/blueprintCotas');
    const cs = cadeiasDoLote(lote, torre);
    expect(cs).toHaveLength(4);
    const porTotal = (r: string) => cs.filter((c) => c.total.rotulo === r);
    expect(porTotal('12,00')).toHaveLength(2);
    expect(porTotal('30,00')).toHaveLength(2);
    for (const c of porTotal('12,00')) expect(rotulos(c)).toEqual(['1,00', '10,00', '1,00']);
    // Os dois lados de 30 m: 4 m da frente, 20 m de torre, 6 m dos fundos (a ordem depende do sentido do lado).
    for (const c of porTotal('30,00')) expect([rotulos(c).join(' | '), [...rotulos(c)].reverse().join(' | ')]).toContain('4,00 | 20,00 | 6,00');
  });

  it('⚠️ a cota sai POR FORA, qualquer que seja o sentido em que o lote foi desenhado', async () => {
    const { cadeiasDoLote, pontoDaCota } = await import('../utils/blueprintCotas');
    for (const anel of [lote, [...lote].reverse()]) {
      for (const c of cadeiasDoLote(anel, torre)) {
        const meio = pontoDaCota(c.lado, (c.total.de + c.total.ate) / 2, 500);
        expect(pointInPolygon(lote, meio as never)).toBe(false);
      }
    }
  });

  it('sem nada implantado, só o total; quebra colada no canto não reparte', async () => {
    const { cadeiasDoLote } = await import('../utils/blueprintCotas');
    for (const c of cadeiasDoLote(lote, [])) expect(c.parcial).toEqual([]);
    const encostada = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 10000 }, { x: 0, y: 10000 }];
    const frente = cadeiasDoLote(lote, encostada).find((c) => c.total.rotulo === '12,00' && c.lado.a.y === 0 && c.lado.b.y === 0)!;
    expect(rotulos(frente)).toEqual(['6,00', '6,00']);
  });

  it('a parcial fecha contra o total', async () => {
    const { cadeiasDoLote } = await import('../utils/blueprintCotas');
    for (const c of cadeiasDoLote(lote, torre)) {
      const soma = c.parcial.reduce((s, x) => s + (x.ate - x.de), 0);
      expect(soma).toBeCloseTo(c.total.ate - c.total.de, 6);
    }
  });
});

/**
 * LINHAS DE CHAMADA (07/10/2026) — *"veja que o início e fim das cotas encostam aonde inicia e termina a medida"*.
 * Uma por quebra do lado, da FACE do objeto (+ folga) até além da linha de cota mais externa que quebra ali; a mesma
 * regra (`LINHA_DE_CHAMADA`) na tela, no PDF e no DXF.
 */
describe('linhas de chamada', () => {
  /** As LINEs de uma camada do DXF R12, lidas par a par (código / valor). */
  function linhasDoDxf(dxf: string, camada: string): { a: { x: number; y: number }; b: { x: number; y: number } }[] {
    const v = dxf.split(/\r?\n/).map((s) => s.trim());
    const out: { a: { x: number; y: number }; b: { x: number; y: number } }[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      if (v[i] !== '0' || v[i + 1] !== 'LINE') continue;
      const campos: Record<string, string> = {};
      for (let k = i + 2; k + 1 < v.length && v[k] !== '0'; k += 2) campos[v[k]] = v[k + 1];
      if (campos['8'] !== camada) continue;
      out.push({ a: { x: Number(campos['10']), y: Number(campos['20']) }, b: { x: Number(campos['11']), y: Number(campos['21']) } });
    }
    return out;
  }

  it('faceExternaMm = meia espessura da parede mais grossa do lado', () => {
    const { model } = tresAmbientes();
    for (const c of cadeiasDoModelo(model)) expect(c.faceExternaMm).toBe(T / 2);
    const { model: m0, levelId } = base();
    const grossa = applyBatch(m0, [w(levelId, 0, 0, 5000, 0, 300), w(levelId, 5000, 0, 9000, 0), w(levelId, 9000, 0, 9000, 4000), w(levelId, 9000, 4000, 0, 4000), w(levelId, 0, 4000, 0, 0)]).model;
    const sul = cadeiasDoModelo(grossa).find((c) => c.lado.a.y === 0 && c.lado.b.y === 0)!;
    expect(sul.faceExternaMm).toBe(150);
  });

  it('chamadasDoLado: uma por quebra, indo até a cadeia mais externa que quebra ali', async () => {
    const { chamadasDoLado } = await import('../utils/blueprintCotas');
    const ch = chamadasDoLado([
      { segmentos: [{ de: 0, ate: 3000 }, { de: 3000, ate: 9000 }], nivel: 1 },
      { segmentos: [{ de: 0, ate: 9000.4 }], nivel: 2 },
    ]);
    expect(ch).toEqual([
      { t: 0, nivel: 2 },
      { t: 3000, nivel: 1 },
      { t: 9000, nivel: 2 },
    ]);
  });

  it('DXF: tique nas pontas e chamada em cada quebra, da face + folga até além da linha', async () => {
    const { LINHA_DE_CHAMADA, AFASTAMENTO_COTA } = await import('../utils/blueprintCotas');
    const { model } = tresAmbientes();
    const dxf = gerarDxf(model, { cotas: true });
    const linhas = linhasDoDxf(dxf, 'PLANTA-COTAS');
    // Escala do DXF: o maior comprimento / 10 = 900 → passo 720, folga 540, 144 mm por "mm de papel".
    const mmPorPapel = (900 * 0.8) / 5;
    const inicio = -(T / 2 + LINHA_DE_CHAMADA.folgaPapelMm * mmPorPapel);
    // As chamadas do lado SUL (y = 0, fora = −y): verticais abaixo da fachada.
    const sul = linhas.filter((l) => Math.abs(l.a.x - l.b.x) < 1e-6 && l.a.y < 0 && l.b.y < 0);
    const xs = [...new Set(sul.map((l) => Math.round(l.a.x)))].sort((a, b) => a - b);
    // total (faces externas), parcial (eixos das divisórias) e internas (faces internas).
    expect(xs).toEqual([-100, 100, 2900, 3000, 3100, 5900, 6000, 6100, 8900, 9100]);
    for (const l of sul) expect(Math.max(l.a.y, l.b.y)).toBeCloseTo(inicio, 3); // nasce FORA da parede, com folga
    const linhaDoTotal = -(540 + 720 * (AFASTAMENTO_COTA.total - 1));
    const doCanto = sul.find((l) => Math.round(l.a.x) === -100)!;
    expect(Math.min(doCanto.a.y, doCanto.b.y)).toBeCloseTo(linhaDoTotal - LINHA_DE_CHAMADA.ultrapassaPapelMm * mmPorPapel, 3);
    // Tiques: segmentos a 45°.
    const tiques = linhas.filter((l) => Math.abs(Math.abs(l.b.x - l.a.x) - Math.abs(l.b.y - l.a.y)) < 1e-6 && l.a.x !== l.b.x);
    expect(tiques.length).toBeGreaterThan(0);
  });

  it('PDF: as chamadas nascem afastadas do eixo (na face + folga), não dentro da parede', () => {
    const { model } = tresAmbientes();
    const d = new DesenhistaDeProva();
    const op = { denominador: 100, papel: PAPEIS[0], titulo: 't', revisao: 1, hash: 'abc', data: new Date('2026-10-07T12:00:00Z'), cotas: true } as Parameters<typeof desenharPlanta>[2];
    desenharPlanta(d, model, op, enquadrar(model, 100, PAPEIS[0], true));
    const chamadas = d.chamadas.filter((c) => c.tipo === 'linha' && (c.args[4] as { cor: string }).cor === '#999999');
    // 10 quebras em cada lado longo (sul e norte); as laterais de 4 m têm total + 2 internas = 4 quebras.
    expect(chamadas).toHaveLength(10 + 10 + 4 + 4);
    // Comprimento de cada uma ≥ do início (face 0,1 mm + folga 1 mm em 1:100) até além da 1ª linha (4 mm + 1,5 mm).
    for (const c of chamadas) {
      const [x1, y1, x2, y2] = c.args as number[];
      expect(Math.hypot(x2 - x1, y2 - y1)).toBeGreaterThan(4 + 1.5 - 1.1 - 1e-6);
    }
  });

  it('as cotas do LOTE saem no PDF e no DXF (por fora da divisa, com o total do lado)', () => {
    const { model: m0, levelId } = base();
    const d = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddBoundary', levelId, a: point(ax, ay), b: point(bx, by), kind: 'TERRENO' }) as Command;
    const model = applyBatch(m0, [
      d(-2000, -3000, 11000, -3000),
      d(11000, -3000, 11000, 10000),
      d(11000, 10000, -2000, 10000),
      d(-2000, 10000, -2000, -3000),
      w(levelId, 0, 0, 9000, 0),
      w(levelId, 9000, 0, 9000, 4000),
      w(levelId, 9000, 4000, 0, 4000),
      w(levelId, 0, 4000, 0, 0),
    ]).model;
    const papel = new DesenhistaDeProva();
    const op = { denominador: 100, papel: PAPEIS[0], titulo: 't', revisao: 1, hash: 'abc', data: new Date('2026-10-07T12:00:00Z'), cotas: true } as Parameters<typeof desenharPlanta>[2];
    desenharPlanta(papel, model, op, enquadrar(model, 100, PAPEIS[0], true));
    const dxf = gerarDxf(model, { cotas: true });
    // O lote 13 × 13, repartido pelas paredes: 2,00 | 9,00 | 2,00 na frente; 3,00 | 4,00 | 6,00 na lateral.
    for (const r of ['13,00', '2,00', '9,00', '3,00', '6,00']) {
      expect(papel.textos(), `"${r}" no PDF`).toContain(r);
      expect(dxf.includes(`\n${r}\n`) || dxf.includes(`\r\n${r}\r\n`), `"${r}" no DXF`).toBe(true);
    }
  });
});


/**
 * DETALHES DO LOTE nas cotas (08/10/2026) — *"existe um recuo que deve ser incluído tanto nas medidas e eixos"*;
 * *"todos os detalhes devem ser considerados"*: o envelope recuado, as faixas de restrição e as divisas internas
 * repartem a cadeia do lado do lote.
 */
describe('cadeias do lote pelos detalhes', () => {
  const loteCom = (extra: Command[] = []) => {
    const { model, levelId } = base();
    const d = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddBoundary', levelId, a: point(ax, ay), b: point(bx, by), kind: 'TERRENO' }) as Command;
    return applyBatch(model, [d(0, 0, 10000, 0), d(10000, 0, 10000, 30000), d(10000, 30000, 0, 30000), d(0, 30000, 0, 0), ...extra]).model;
  };
  const rotulos = (c: { parcial: { rotulo: string }[] }) => c.parcial.map((s) => s.rotulo);
  const ordenado = (c: { parcial: { rotulo: string }[] }) => [rotulos(c).join(' | '), [...rotulos(c)].reverse().join(' | ')];

  it('o recuo reparte a lateral: 5,00 | 22,00 | 3,00; frente e fundos (sem recuo lateral) só o total', async () => {
    const { cadeiasDoContorno, detalhesDoLote, anelDoLoteFechado } = await import('../utils/blueprintCotas');
    const m = loteCom();
    const envelope = [[point(0, 5000), point(10000, 5000), point(10000, 27000), point(0, 27000)]];
    const cs = cadeiasDoContorno(anelDoLoteFechado(m.boundaries), [], [], detalhesDoLote(m.boundaries, envelope));
    const laterais = cs.filter((c) => c.total.rotulo === '30,00');
    expect(laterais).toHaveLength(2);
    for (const c of laterais) expect(ordenado(c)).toContain('5,00 | 22,00 | 3,00');
    for (const c of cs.filter((c) => c.total.rotulo === '10,00')) expect(c.parcial).toEqual([]);
  });

  it('faixa de restrição e divisa interna repartem também — e saem no PDF e no DXF', async () => {
    const { cadeiasDoContorno, detalhesDoLote, anelDoLoteFechado } = await import('../utils/blueprintCotas');
    const m0 = loteCom();
    const t = m0.levels[0].id;
    const m = applyBatch(m0, [
      { type: 'AddBoundary', levelId: t, a: point(10000, 30000), b: point(0, 30000), kind: 'RESTRICAO', restricao: { tipo: 'APP', faixaMm: 4000 } },
      { type: 'AddBoundary', levelId: t, a: point(6000, 0), b: point(6000, 12000), kind: 'DIVISA' },
    ] as Command[]).model;
    const cs = cadeiasDoContorno(anelDoLoteFechado(m.boundaries), [], [], detalhesDoLote(m.boundaries));
    const frente = cs.find((c) => c.total.rotulo === '10,00' && c.lado.a.y === 0 && c.lado.b.y === 0)!;
    expect(ordenado(frente)).toContain('6,00 | 4,00');
    // A lateral: a ponta da divisa (12 m da frente) e a faixa da APP (4 m dos fundos).
    for (const c of cs.filter((c) => c.total.rotulo === '30,00')) expect(ordenado(c)).toContain('12,00 | 14,00 | 4,00');
    // As mesmas cotas na prancha e no CAD.
    const papel = new DesenhistaDeProva();
    const op = { denominador: 200, papel: PAPEIS[1], titulo: 't', revisao: 1, hash: 'abc', data: new Date('2026-10-08T12:00:00Z'), cotas: true } as Parameters<typeof desenharPlanta>[2];
    desenharPlanta(papel, m, op, enquadrar(m, 200, PAPEIS[1], true));
    const dxf = gerarDxf(m, { titulo: 't', revisao: 1, hash: 'h', cotas: true });
    for (const r of ['6,00', '4,00', '12,00', '14,00']) {
      expect(papel.textos(), `"${r}" no PDF`).toContain(r);
      expect(dxf.includes(`\n${r}\n`) || dxf.includes(`\r\n${r}\r\n`), `"${r}" no DXF`).toBe(true);
    }
  });
});

/** 08/10/2026 — o número do trecho curto vai para FORA dele também no PDF. */
describe('PDF: rótulo do trecho curto por fora', () => {
  it('a faixa de 1,50 m (APP) em 1:500: o "1,50" fica além da ponta do lado do lote', () => {
    const { model: m0 } = base();
    const t = m0.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddBoundary', levelId: t, a: point(ax, ay), b: point(bx, by), kind: 'TERRENO' }) as Command;
    const m = applyBatch(m0, [
      d(0, 0, 10000, 0), d(10000, 0, 10000, 30000), d(10000, 30000, 0, 30000), d(0, 30000, 0, 0),
      { type: 'AddBoundary', levelId: t, a: point(10000, 30000), b: point(0, 30000), kind: 'RESTRICAO', restricao: { tipo: 'APP', faixaMm: 1500 } } as Command,
    ]).model;
    const papel = new DesenhistaDeProva();
    const op = { denominador: 500, papel: PAPEIS[0], titulo: 't', revisao: 1, hash: 'abc', data: new Date('2026-10-08T12:00:00Z'), cotas: true } as Parameters<typeof desenharPlanta>[2];
    desenharPlanta(papel, m, op, enquadrar(m, 500, PAPEIS[0], true));
    const textos = papel.chamadas.filter((c) => c.tipo === 'texto');
    const de150 = textos.filter((c) => c.args[2] === '1,50').map((c) => c.args[1] as number);
    const de2850 = textos.filter((c) => c.args[2] === '28,50').map((c) => c.args[1] as number);
    expect(de150).toHaveLength(2);
    expect(de2850).toHaveLength(2);
    // O lado tem 60 mm de papel; o trecho de 1,50 m tem 3 mm, menos que o texto (~4,4 mm): o número sai além da
    // ponta do lado — mais longe do meio do lado do que a metade dele.
    const meio = de2850.reduce((a, b) => a + b, 0) / 2;
    for (const y of de150) expect(Math.abs(y - meio)).toBeGreaterThan(30);
  });
});

/**
 * PENDÊNCIAS 3, 4 e 5 (10/10/2026): eixo traço-ponto no DXF, número do trecho curto por fora também no DXF (a regra
 * única `ondeFicaORotulo`) e a largura do texto medida pelo `Desenhista` (estimada pela Helvetica sem ele).
 */
describe('DXF e texto (pendências 3, 4 e 5)', () => {
  /** As entidades de um DXF R12 lidas par a par. */
  function entidades(dxf: string): { tipo: string; campos: Record<string, string[]> }[] {
    const v = dxf.split(/\r?\n/).map((x) => x.trim());
    const out: { tipo: string; campos: Record<string, string[]> }[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      if (v[i] !== '0') continue;
      const campos: Record<string, string[]> = {};
      for (let k = i + 2; k + 1 < v.length && v[k] !== '0'; k += 2) (campos[v[k]] ??= []).push(v[k + 1]);
      out.push({ tipo: v[i + 1], campos });
    }
    return out;
  }
  const loteComApp = (faixaMm = 1500) => {
    const { model: m0 } = base();
    const t = m0.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddBoundary', levelId: t, a: point(ax, ay), b: point(bx, by), kind: 'TERRENO' }) as Command;
    return applyBatch(m0, [
      d(0, 0, 10000, 0), d(10000, 0, 10000, 30000), d(10000, 30000, 0, 30000), d(0, 30000, 0, 0),
      { type: 'AddBoundary', levelId: t, a: point(10000, 30000), b: point(0, 30000), kind: 'RESTRICAO', restricao: { tipo: 'APP', faixaMm } } as Command,
      { type: 'AddEixo', a: point(0, -3000), b: point(0, 33000) } as Command,
    ]).model;
  };

  it('ondeFicaORotulo: no meio quando cabe; senão antes do início, depois do fim ou do outro lado', async () => {
    const { ondeFicaORotulo } = await import('../utils/blueprintCotas');
    expect(ondeFicaORotulo(1, 3, 100, 20)).toBe('MEIO');
    expect(ondeFicaORotulo(0, 3, 10, 20)).toBe('ANTES');
    expect(ondeFicaORotulo(2, 3, 10, 20)).toBe('DEPOIS');
    expect(ondeFicaORotulo(1, 3, 10, 20)).toBe('OUTRO_LADO');
    expect(ondeFicaORotulo(0, 1, 10, 20)).toBe('DEPOIS'); // o total sozinho: depois do fim
  });

  it('larguraEstimadaDoTexto: Helvetica — dígito 0,556 e vírgula 0,278 da altura', async () => {
    const { larguraEstimadaDoTexto } = await import('../utils/blueprintCotas');
    expect(larguraEstimadaDoTexto('1,50', 2)).toBeCloseTo((3 * 0.556 + 0.278) * 2, 6);
    expect(larguraEstimadaDoTexto('27,00', 2)).toBeGreaterThan(larguraEstimadaDoTexto('1,50', 2));
  });

  it('DXF: tabela LTYPE com CONTINUOUS, EIXO (traço-ponto) e TRACEJADO (separador, F3); a malha usa EIXO; $LTSCALE declarado', () => {
    const dxf = gerarDxf(loteComApp(), { titulo: 't', revisao: 1, hash: 'h', cotas: true });
    const e = entidades(dxf);
    const tipos = e.filter((x) => x.tipo === 'LTYPE');
    expect(tipos.map((x) => x.campos['2']?.[0])).toEqual(['CONTINUOUS', 'EIXO', 'TRACEJADO']);
    // A contagem declarada no cabeçalho da tabela bate com os tipos que vêm nela.
    expect(dxf).toMatch(/\n\s*2\nLTYPE\n\s*70\n\s*3\n/);
    const eixo = tipos.find((x) => x.campos['2']?.[0] === 'EIXO')!;
    expect(eixo.campos['73']?.[0]).toBe('4');
    expect(eixo.campos['49']?.map(Number).map((n) => Math.sign(n))).toEqual([1, -1, 0, -1]);
    const separador = tipos.find((x) => x.campos['2']?.[0] === 'TRACEJADO')!;
    expect(separador.campos['73']?.[0]).toBe('2');
    expect(separador.campos['49']?.map(Number).map((n) => Math.sign(n))).toEqual([1, -1]);
    const camadas = e.filter((x) => x.tipo === 'LAYER');
    expect(camadas.find((x) => x.campos['2']?.[0] === 'PLANTA-MALHA-EIXOS')?.campos['6']?.[0]).toBe('EIXO');
    expect(camadas.find((x) => x.campos['2']?.[0] === 'PLANTA-SEPARADORES')?.campos['6']?.[0]).toBe('TRACEJADO');
    expect(camadas.find((x) => x.campos['2']?.[0] === 'PLANTA-COTAS')?.campos['6']?.[0]).toBe('CONTINUOUS');
    expect(dxf).toContain('$LTSCALE');
    // A tabela de tipos vem ANTES da de camadas (quem lê declara antes de usar).
    expect(dxf.indexOf('LTYPE')).toBeLessThan(dxf.indexOf('\nLAYER\n'));
  });

  it('DXF: o número que não cabe sai POR FORA do trecho (além da ponta do lado do lote); o que cabe fica no meio', () => {
    // A escala do DXF é a do desenho (30 m → texto de 1,05 m): a faixa de 1,50 m cabe; a de 0,80 m não.
    const ler = (faixaMm: number, rotulo: string) =>
      entidades(gerarDxf(loteComApp(faixaMm), { titulo: 't', revisao: 1, hash: 'h', cotas: true }))
        .filter((x) => x.tipo === 'TEXT' && x.campos['8']?.[0] === 'PLANTA-COTAS' && x.campos['1']?.[0] === rotulo)
        .map((x) => Number(x.campos['20']?.[0]));
    const de080 = ler(800, '0,80');
    expect(de080).toHaveLength(2);
    // As laterais vão de y = 0 a 30 000: o trecho curto é o último (29 200 → 30 000), o número fica além de 30 000.
    for (const y of de080) expect(y).toBeGreaterThan(30000);
    const de150 = ler(1500, '1,50');
    for (const y of de150) expect(y).toBeLessThan(30000);
  });

  it('PDF: o Desenhista que MEDE o texto decide o "cabe?" — texto estreito fica no meio do trecho', () => {
    const m = loteComApp();
    const op = { denominador: 500, papel: PAPEIS[0], titulo: 't', revisao: 1, hash: 'abc', data: new Date('2026-10-10T12:00:00Z'), cotas: true } as Parameters<typeof desenharPlanta>[2];
    const ys = (d: DesenhistaDeProva) => d.chamadas.filter((c) => c.tipo === 'texto' && c.args[2] === '1,50').map((c) => c.args[1] as number);
    const ref = (d: DesenhistaDeProva) => d.chamadas.filter((c) => c.tipo === 'texto' && c.args[2] === '28,50').map((c) => c.args[1] as number);
    // Estimado (sem medida): 1,50 não cabe em 3 mm → por fora.
    const estimado = new DesenhistaDeProva();
    desenharPlanta(estimado, m, op, enquadrar(m, 500, PAPEIS[0], true));
    // Medido estreito (0,5 mm): cabe → no meio do trecho, perto da ponta do lado.
    const medido = Object.assign(new DesenhistaDeProva(), { larguraDoTexto: () => 0.5 });
    desenharPlanta(medido, m, op, enquadrar(m, 500, PAPEIS[0], true));
    const meio = ref(estimado).reduce((a, b) => a + b, 0) / 2;
    // O centro do trecho está a 30 mm do meio do lado (1:500); por fora, além da ponta do lado (31,5 mm + o texto).
    for (const y of ys(estimado)) expect(Math.abs(y - meio)).toBeGreaterThan(32);
    for (const y of ys(medido)) expect(Math.abs(y - meio)).toBeLessThan(31);
  });
});

describe('C12 (10/10/2026) · a cadeia de cotas vai além da condensadora na fachada', () => {
  it('o lado com a condensadora encostada por fora mede o avanço dela; os outros lados e a peça de dentro não', async () => {
    const k = await import('../utils/blueprintKernel');
    const { cadeiasPorLado, pecasForaDoLado } = await import('../utils/blueprintCotas');
    const m0 = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m0.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(m0, [
      w(0, 0, 8000, 0), w(8000, 0, 8000, 4000), w(8000, 4000, 0, 4000), w(0, 4000, 0, 0),
      // A condensadora 850 × 330 a 500 mm da fachada de y = 0, POR FORA; a evaporadora por dentro.
      { type: 'AddTerminal', levelId: t, disciplina: 'FRIGORIGENA', tipo: 'CD', tipoHidraulico: 'CONDENSADORA_SPLIT', at: k.point(3000, -500), cotaMm: 300 } as never,
      { type: 'AddTerminal', levelId: t, disciplina: 'FRIGORIGENA', tipo: 'EV', tipoHidraulico: 'EVAPORADORA_HI_WALL', at: k.point(3000, 300), cotaMm: 2200 } as never,
    ]).model;
    const cadeias = cadeiasPorLado(m, m.levels[0]);
    const doLadoSul = cadeias.find((c) => c.lado.a.y === 0 && c.lado.b.y === 0)!;
    const raio = Math.hypot(850, 330) / 2;
    expect(doLadoSul.pecasForaMm).toBe(Math.round(500 + raio));
    for (const c of cadeias) if (c !== doLadoSul) expect(c.pecasForaMm).toBe(0);
    expect(pecasForaDoLado(m, m.levels[0], doLadoSul.lado)).toBe(doLadoSul.pecasForaMm);
  });
});

