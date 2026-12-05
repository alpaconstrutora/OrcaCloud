/**
 * LADO DA FOLHA RECOLHIDA da porta de deslizar/embutida (04/12/2026, PC17 do tipo v3): a folha recolhia para a
 * ponta do vão encostada na parede de 20 cm — atravessando-a. Decisão do usuário: quando a folha cruza uma
 * parede, ela vai para o outro lado; vale na importação e no editor.
 */
import { describe, expect, it } from 'vitest';
import { comandosComLadoDaFolha, flipsDoLado, ladoDaFolhaNoModelo, ladoQueCabeDaFolha } from '../utils/blueprintFolhas';
import { applyCommand, emptyModel } from '../utils/blueprintKernel';
import { comandosParaAplicarTipoNoModelo } from '../utils/blueprintAplicarTipoDeEsquadria';

const W = { a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150 };
const vao = (offsetMm: number, hingeAtStart = true, swingReversed = false, embutida = false) => ({ offsetMm, widthMm: 700, hingeAtStart, swingReversed, embutida });
const parede = (ax: number, ay: number, bx: number, by: number, thicknessMm = 150) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm });

describe('ladoQueCabeDaFolha', () => {
  it('o lado atual cabe: não troca', () => {
    expect(ladoQueCabeDaFolha(W, vao(1500), [], [])).toEqual({ hingeAtStart: true, swingReversed: false });
  });

  it('a folha sairia pela ponta da parede (PC17): recolhe para a outra ponta', () => {
    expect(ladoQueCabeDaFolha(W, vao(150), [], [parede(-175, -2000, -175, 2000, 200)])).toEqual({ hingeAtStart: false, swingReversed: false });
  });

  it('a folha passaria por cima de outra abertura: recolhe para a outra ponta', () => {
    expect(ladoQueCabeDaFolha(W, vao(1500), [{ offsetMm: 900, widthMm: 400 }], [])).toEqual({ hingeAtStart: false, swingReversed: false });
  });

  it('parede encostada na face em que a folha corre: outra ponta; nas duas pontas, a outra face', () => {
    const naFace = parede(1000, 75, 1000, 2000);
    expect(ladoQueCabeDaFolha(W, vao(1500), [], [naFace])).toEqual({ hingeAtStart: false, swingReversed: false });
    const nasDuas = [naFace, parede(2500, 75, 2500, 2000)];
    expect(ladoQueCabeDaFolha(W, vao(1500), [], nasDuas)).toEqual({ hingeAtStart: true, swingReversed: true });
  });

  it('T grosso chegando ao eixo pela OUTRA face não atrapalha a folha de face (revisão: parede não é cápsula)', () => {
    // 200 mm chegando até o eixo da de 150 pela face de baixo: a ponta arredondada passaria da face de cima.
    const t = parede(1000, -2000, 1000, 0, 200);
    expect(ladoQueCabeDaFolha(W, vao(1600), [], [t])).toEqual({ hingeAtStart: true, swingReversed: false });
    expect(ladoQueCabeDaFolha(W, vao(1600, true, true), [], [t])).toEqual({ hingeAtStart: false, swingReversed: true });
  });

  it('parede encostada na OUTRA face não atrapalha a folha de face', () => {
    expect(ladoQueCabeDaFolha(W, vao(1500), [], [parede(1000, -75, 1000, -2000)])).toEqual({ hingeAtStart: true, swingReversed: false });
  });

  it('embutida: a face não importa; parede chegando ao eixo (T) no bolso troca a ponta', () => {
    expect(ladoQueCabeDaFolha(W, vao(1500, true, false, true), [], [parede(1000, 75, 1000, 2000)])).toEqual({ hingeAtStart: true, swingReversed: false });
    expect(ladoQueCabeDaFolha(W, vao(1500, true, false, true), [], [parede(1000, 0, 1000, 2000)])).toEqual({ hingeAtStart: false, swingReversed: false });
  });

  it('vão fechado entre duas pontas (a parede é só o vão): a folha corre na parede que continua na reta', () => {
    const soVao = { a: { x: 0, y: 0 }, b: { x: 700, y: 0 }, thicknessMm: 150 };
    const esquerda = parede(-3000, 0, 0, 0);
    const direita = parede(700, 0, 3000, 0);
    expect(ladoQueCabeDaFolha(soVao, vao(0), [], [esquerda, direita])).toEqual({ hingeAtStart: true, swingReversed: false });
    // Do lado do início, uma perpendicular no lugar da continuação: a folha vai para a direita.
    expect(ladoQueCabeDaFolha(soVao, vao(0), [], [parede(-100, -2000, -100, 2000, 200), direita])).toEqual({ hingeAtStart: false, swingReversed: false });
    expect(ladoQueCabeDaFolha(soVao, vao(0, true, false, true), [], [parede(-100, -2000, -100, 2000, 200), direita])).toEqual({ hingeAtStart: false, swingReversed: false });
  });

  it('nenhum lado cabe: fica como está', () => {
    const curta = { ...W, b: { x: 1000, y: 0 } };
    expect(ladoQueCabeDaFolha(curta, vao(150), [], [])).toEqual({ hingeAtStart: true, swingReversed: false });
  });
});

describe('ladoDaFolhaNoModelo e flipsDoLado (o editor)', () => {
  // PC17 no editor: parede de 15 cm saindo da de 20 (outro nível tem uma parede que não conta).
  const modelo = {
    walls: [
      { id: 'w15', levelId: 'n1', a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150 },
      { id: 'w20', levelId: 'n1', a: { x: -100, y: -2000 }, b: { x: -100, y: 2000 }, thicknessMm: 200 },
      { id: 'w2', levelId: 'n2', a: { x: 1000, y: 75 }, b: { x: 1000, y: 2000 }, thicknessMm: 150 },
    ],
    openings: [{ id: 'o1', wallId: 'w15', offsetMm: 2300, widthMm: 600 }],
  };

  it('deslizar recolhendo para a de 20: vai para o outro lado; a de outro nível não conta', () => {
    expect(ladoDaFolhaNoModelo(modelo, 'w15', { kind: 'sliding', offsetMm: 50, widthMm: 700, embutida: false })).toEqual({ hingeAtStart: false, swingReversed: false });
  });

  it('a de duas folhas (correr) e as outras aberturas ficam como vieram', () => {
    const duas = { kind: 'sliding' as const, offsetMm: 50, widthMm: 700, embutida: false, configuracao: { folhas: [{ mecanismo: 'CORRER' as const, larguraPct: 50 }, { mecanismo: 'CORRER' as const, larguraPct: 50 }] } };
    expect(ladoDaFolhaNoModelo(modelo, 'w15', duas)).toEqual({ hingeAtStart: true, swingReversed: false });
    expect(ladoDaFolhaNoModelo(modelo, 'w15', { kind: 'door', offsetMm: 50, widthMm: 700 })).toEqual({ hingeAtStart: true, swingReversed: false });
    // O modelo pedido vence o que a abertura tem (trocar de duas folhas para deslizar).
    expect(ladoDaFolhaNoModelo(modelo, 'w15', { ...duas, modelo: 'deslizar' })).toEqual({ hingeAtStart: false, swingReversed: false });
  });

  it('a própria abertura (id), ao ser movida, não é "outra abertura" no caminho da folha', () => {
    // Movendo a o1 para 1500: a folha (para o fim) passa por onde ELA estava — não conta.
    expect(ladoDaFolhaNoModelo(modelo, 'w15', { id: 'o1', kind: 'sliding', offsetMm: 1500, widthMm: 700, hingeAtStart: false, embutida: false })).toEqual({ hingeAtStart: false, swingReversed: false });
  });

  it('flipsDoLado: um FlipOpening por eixo que muda', () => {
    expect(flipsDoLado('o1', { hingeAtStart: true, swingReversed: false }, { hingeAtStart: false, swingReversed: true })).toEqual([
      { type: 'FlipOpening', openingId: 'o1', axis: 'hinge' },
      { type: 'FlipOpening', openingId: 'o1', axis: 'swing' },
    ]);
    expect(flipsDoLado('o1', { hingeAtStart: true, swingReversed: false }, { hingeAtStart: true, swingReversed: false })).toEqual([]);
  });
});

describe('comandosComLadoDaFolha (o lote do editor, no kernel de verdade)', () => {
  const montar = () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = m.levels[0].id;
    m = applyCommand(m, { type: 'AddWall', levelId, a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150, heightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddWall', levelId, a: { x: -100, y: -2000 }, b: { x: -100, y: 2000 }, thicknessMm: 200, heightMm: 2800 }).model;
    const wallId = m.walls[0].id;
    m = applyCommand(m, { type: 'AddOpening', wallId, kind: 'sliding', embutida: false, offsetMm: 1500, widthMm: 700, heightMm: 2100, sillMm: 0 }).model;
    return { m, id: m.openings[0].id };
  };

  it('mover a de deslizar para junto da parede de 20: o lote leva o FlipOpening e a folha vai para o outro lado', () => {
    const { m, id } = montar();
    const cmds = comandosComLadoDaFolha(m, id, [{ type: 'MoveOpening', openingId: id, offsetMm: 50 }]);
    expect(cmds).toEqual([{ type: 'MoveOpening', openingId: id, offsetMm: 50 }, { type: 'FlipOpening', openingId: id, axis: 'hinge' }]);
    let depois = m;
    for (const c of cmds) depois = applyCommand(depois, c).model;
    expect(depois.openings[0]).toMatchObject({ offsetMm: 50, hingeAtStart: false });
  });

  it('mover para onde a folha cabe: só o MoveOpening', () => {
    const { m, id } = montar();
    expect(comandosComLadoDaFolha(m, id, [{ type: 'MoveOpening', openingId: id, offsetMm: 1200 }])).toEqual([{ type: 'MoveOpening', openingId: id, offsetMm: 1200 }]);
  });

  it('abertura sem hingeAtStart/swingReversed (rascunho antigo): sem giro que ninguém pediu (05/12)', () => {
    // Sem os campos, o lado é o padrão (ponta inicial, face de cá) — como `ladoDaFolhaNoModelo` já entende.
    const { m, id } = montar();
    const { hingeAtStart: _h, swingReversed: _s, ...crua } = m.openings[0];
    const semCampos = { ...m, openings: [crua as typeof m.openings[0]] };
    expect(comandosComLadoDaFolha(semCampos, id, [{ type: 'MoveOpening', openingId: id, offsetMm: 1200 }])).toEqual([{ type: 'MoveOpening', openingId: id, offsetMm: 1200 }]);
  });

  it('o kernel recusa o lote: seguem só os comandos pedidos (a recusa aparece no run do editor)', () => {
    const { m, id } = montar();
    const fora = [{ type: 'MoveOpening' as const, openingId: id, offsetMm: 2900 }];
    expect(comandosComLadoDaFolha(m, id, fora)).toEqual(fora);
  });
});

describe('aplicar tipo de esquadria passa pelo lado da folha (05/12)', () => {
  it('porta de abrir junto da parede de 20 vira a de deslizar do tipo: a folha recolhe para o lado que cabe, no mesmo lote', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = m.levels[0].id;
    m = applyCommand(m, { type: 'AddWall', levelId, a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150, heightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddWall', levelId, a: { x: -100, y: -2000 }, b: { x: -100, y: 2000 }, thicknessMm: 200, heightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind: 'door', offsetMm: 50, widthMm: 700, heightMm: 2100, sillMm: 0 }).model;
    const id = m.openings[0].id;
    const tipo = { nome: 'PD1', kind: 'sliding' as const, widthMm: 700, heightMm: 2100, sillMm: 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null };
    const cmds = comandosParaAplicarTipoNoModelo(m, id, tipo);
    expect(cmds.at(-1)).toEqual({ type: 'FlipOpening', openingId: id, axis: 'hinge' });
    let depois = m;
    for (const c of cmds) depois = applyCommand(depois, c).model;
    expect(depois.openings[0]).toMatchObject({ kind: 'sliding', hingeAtStart: false, esquadria: { nome: 'PD1' } });
  });
});
