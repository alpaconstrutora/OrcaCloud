/**
 * O LOTE A PARTIR DE LINHAS (09/12/2026). Pedido: "implemente um novo meio de criar lote: inserir > importar (pdf ou
 * imagem, sketchup, dxf/dwg) … pareado via nome da camada" e "ao selecionar uma linha importada ou desenhada … essa
 * linha ou polilinha se transforma em terreno/lote". O núcleo é um só: traços soltos → contornos → comandos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import {
  comandosDaLinhaParaTerreno,
  comandosDoLoteImportado,
  comandosDoTerreno,
  comandosDosLotes,
  contornoDosTriangulos,
  contornoPeloClique,
  contornosDosSegmentos,
  NOME_DE_CAMADA_DE_LOTE,
} from '../utils/blueprintLoteDeLinhas';

const seg = (ax: number, ay: number, bx: number, by: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });
/** Quadrado 10 × 20 m, lados fora de ordem e com sentidos trocados (como chegam de um DXF). */
const QUADRADO = [seg(10000, 0, 10000, 20000), seg(0, 0, 10000, 0), seg(0, 20000, 0, 0), seg(0, 20000, 10000, 20000)];
const areaM2 = (anel: { x: number; y: number }[]) => {
  let d = 0;
  for (let i = 0; i < anel.length; i++) {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    d += a.x * b.y - b.x * a.y;
  }
  return Math.abs(d) / 2 / 1e6;
};

describe('contornosDosSegmentos', () => {
  it('lados embaralhados de um quadrado fecham UM anel de 4 vértices', () => {
    const { aneis, abertos } = contornosDosSegmentos(QUADRADO);
    expect(aneis).toHaveLength(1);
    expect(aneis[0]).toHaveLength(4);
    expect(areaM2(aneis[0])).toBeCloseTo(200, 3);
    expect(abertos).toHaveLength(0);
  });

  it('um lado em dois trechos colineares não vira vértice a mais', () => {
    const partido = [...QUADRADO.slice(1), seg(10000, 0, 10000, 8000), seg(10000, 8000, 10000, 20000)];
    expect(contornosDosSegmentos(partido).aneis[0]).toHaveLength(4);
  });

  it('folga de 3 mm entre pontas fecha; de 50 mm não fecha e sai como aberto', () => {
    const folga = (d: number) => [seg(0, 0, 10000, 0), seg(10000, 0, 10000, 20000), seg(10000, 20000, 0, 20000), seg(0, 20000, 0, d)];
    expect(contornosDosSegmentos(folga(3)).aneis).toHaveLength(1);
    const r = contornosDosSegmentos(folga(50));
    expect(r.aneis).toHaveLength(0);
    expect(r.abertos).toHaveLength(1);
  });

  it('dois lotes separados: dois anéis', () => {
    const outro = QUADRADO.map((s) => seg(s.a.x + 30000, s.a.y, s.b.x + 30000, s.b.y));
    expect(contornosDosSegmentos([...QUADRADO, ...outro]).aneis).toHaveLength(2);
  });

  it('linha pendurada num canto (cota, chamada) não impede o anel', () => {
    const r = contornosDosSegmentos([...QUADRADO, seg(10000, 20000, 14000, 24000)]);
    expect(r.aneis).toHaveLength(1);
    expect(r.aneis[0]).toHaveLength(4);
  });

  it('anel menor que 1 m² é descartado (tampa, batente, risco)', () => {
    expect(contornosDosSegmentos([seg(0, 0, 500, 0), seg(500, 0, 500, 500), seg(500, 500, 0, 500), seg(0, 500, 0, 0)]).aneis).toHaveLength(0);
  });
});

describe('contornoPeloClique', () => {
  const outro = QUADRADO.map((s) => seg(s.a.x + 30000, s.a.y, s.b.x + 30000, s.b.y));
  it('pega só o contorno do traço clicado, não o do vizinho', () => {
    const r = contornoPeloClique([...QUADRADO, ...outro], { x: 30020, y: 7000 }, 300);
    expect(r.anel).not.toBeNull();
    expect(Math.min(...r.anel!.map((p) => p.x))).toBe(30000);
  });

  it('clique longe de qualquer traço: nada', () => {
    expect(contornoPeloClique(QUADRADO, { x: 5000, y: 10000 }, 300).anel).toBeNull();
  });

  it('traço que não fecha: devolve o aberto para a tela dizer quanto falta', () => {
    const r = contornoPeloClique(QUADRADO.slice(0, 3), { x: 10010, y: 5000 }, 300);
    expect(r.anel).toBeNull();
    expect(r.aberto?.length).toBeGreaterThanOrEqual(3);
  });
});

describe('contornoDosTriangulos (SketchUp)', () => {
  it('dois triângulos horizontais formando um retângulo: um anel de 4 vértices', () => {
    const tri = (a: number[], b: number[], c: number[]) => ({ p: [a, b, c] as [[number, number, number], [number, number, number], [number, number, number]], origem: 'Terreno' });
    const aneis = contornoDosTriangulos([tri([0, 0, 0], [10000, 0, 0], [10000, 20000, 0]), tri([0, 0, 0], [10000, 20000, 0], [0, 20000, 0])]);
    expect(aneis).toHaveLength(1);
    expect(aneis[0]).toHaveLength(4);
    expect(areaM2(aneis[0])).toBeCloseTo(200, 3);
  });

  it('terreno com espessura (topo e fundo na mesma planta) dá UM anel — o do topo', () => {
    type T = [[number, number, number], [number, number, number], [number, number, number]];
    const tri = (p: T) => ({ p, origem: 'Terreno' });
    const topo = [tri([[0, 0, 0], [10000, 0, 0], [10000, 20000, 0]]), tri([[0, 0, 0], [10000, 20000, 0], [0, 20000, 0]])];
    // O fundo, a −300 mm, com a normal para baixo (sentido inverso).
    const fundo = [tri([[0, 0, -300], [10000, 20000, -300], [10000, 0, -300]]), tri([[0, 0, -300], [0, 20000, -300], [10000, 20000, -300]])];
    const aneis = contornoDosTriangulos([...topo, ...fundo]);
    expect(aneis).toHaveLength(1);
    expect(areaM2(aneis[0])).toBeCloseTo(200, 3);
  });

  it('terreno em declive (face inclinada) também conta; face com a normal para baixo sozinha também', () => {
    type T = [[number, number, number], [number, number, number], [number, number, number]];
    const tri = (p: T) => ({ p, origem: 'Terreno' });
    const declive = [tri([[0, 0, 0], [10000, 0, 0], [10000, 20000, 3000]]), tri([[0, 0, 0], [10000, 20000, 3000], [0, 20000, 3000]])];
    expect(contornoDosTriangulos(declive)).toHaveLength(1);
    const avesso = [tri([[0, 0, 0], [10000, 20000, 0], [10000, 0, 0]]), tri([[0, 0, 0], [0, 20000, 0], [10000, 20000, 0]])];
    expect(contornoDosTriangulos(avesso)).toHaveLength(1);
  });

  it('face vertical (parede) não entra', () => {
    const t = { p: [[0, 0, 0], [10000, 0, 0], [10000, 0, 3000]] as [[number, number, number], [number, number, number], [number, number, number]], origem: 'Terreno' };
    expect(contornoDosTriangulos([t])).toHaveLength(0);
  });
});

describe('comandos', () => {
  function modeloComTerreno(): BlueprintModel {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const levelId = m.levels[0].id;
    m = applyBatch(m, [[0, 0, 5000, 0], [5000, 0, 5000, 5000], [5000, 5000, 0, 5000], [0, 5000, 0, 0]].map(([ax, ay, bx, by]): Command => ({ type: 'AddBoundary', levelId, a: point(ax, ay), b: point(bx, by), kind: 'TERRENO' }))).model;
    return m;
  }

  it('comandosDoTerreno: um lado por aresta, fechando no primeiro; com substituir, apaga o terreno antigo', () => {
    const m = modeloComTerreno();
    const anel = contornosDosSegmentos(QUADRADO).aneis[0];
    const cmds = comandosDoTerreno(m, m.levels[0].id, anel, { substituir: true });
    expect(cmds.filter((c) => c.type === 'DeleteBoundary')).toHaveLength(4);
    const novos = cmds.filter((c): c is Extract<Command, { type: 'AddBoundary' }> => c.type === 'AddBoundary');
    expect(novos).toHaveLength(4);
    expect(novos.every((c) => c.kind === 'TERRENO')).toBe(true);
    expect(novos[3].b).toEqual(novos[0].a);
    const depois = applyBatch(m, cmds).model;
    expect(depois.boundaries.filter((b) => b.kind === 'TERRENO')).toHaveLength(4);
  });

  it('comandosDoTerreno sem substituir mantém o terreno que existe', () => {
    const m = modeloComTerreno();
    const cmds = comandosDoTerreno(m, m.levels[0].id, contornosDosSegmentos(QUADRADO).aneis[0], { substituir: false });
    expect(cmds.some((c) => c.type === 'DeleteBoundary')).toBe(false);
  });

  it('comandosDosLotes: um AddLote por anel, numerando a partir do pedido', () => {
    const outro = QUADRADO.map((s) => seg(s.a.x + 30000, s.a.y, s.b.x + 30000, s.b.y));
    const aneis = contornosDosSegmentos([...QUADRADO, ...outro]).aneis;
    const cmds = comandosDosLotes('lvl_0001', aneis, 3);
    expect(cmds.map((c) => (c as Extract<Command, { type: 'AddLote' }>).numero)).toEqual(['3', '4']);
  });

  it('comandosDoLoteImportado: o escolhido vira terreno, os demais lotes numerados depois do maior lote solto do pavimento', () => {
    let m = modeloComTerreno();
    const levelId = m.levels[0].id;
    m = applyCommand(m, { type: 'AddLote', levelId, numero: '7', pontos: [point(0, 0), point(1000, 0), point(1000, 1000)] }).model;
    const outro = QUADRADO.map((s) => seg(s.a.x + 30000, s.a.y, s.b.x + 30000, s.b.y));
    const aneis = contornosDosSegmentos([...QUADRADO, ...outro]).aneis;
    const cmds = comandosDoLoteImportado(m, levelId, aneis, { terreno: 1, criarLotes: true, substituir: true });
    expect(cmds.filter((c) => c.type === 'DeleteBoundary')).toHaveLength(4);
    const terreno = cmds.filter((c): c is Extract<Command, { type: 'AddBoundary' }> => c.type === 'AddBoundary');
    expect(Math.min(...terreno.map((c) => c.a.x))).toBe(aneis[1].reduce((mn, p) => Math.min(mn, p.x), Infinity));
    const lotes = cmds.filter((c): c is Extract<Command, { type: 'AddLote' }> => c.type === 'AddLote');
    expect(lotes.map((c) => c.numero)).toEqual(['8']);
    expect(applyBatch(m, cmds).model.lotes).toHaveLength(2);
  });

  it('comandosDoLoteImportado: sem terreno escolhido e sem lotes, nada', () => {
    const m = modeloComTerreno();
    expect(comandosDoLoteImportado(m, m.levels[0].id, contornosDosSegmentos(QUADRADO).aneis, { terreno: null, criarLotes: false, substituir: true })).toEqual([]);
  });

  it('nome de camada de lote: lote, terreno, divisa, limite, perímetro, matrícula — quadra NÃO', () => {
    for (const n of ['LOTE', 'Terreno', 'TOP-DIVISA', 'limite do imóvel', 'PERIMETRO', 'Matrícula 123']) expect(NOME_DE_CAMADA_DE_LOTE.test(n)).toBe(true);
    for (const n of ['QUADRA', 'PAREDE', 'MURO']) expect(NOME_DE_CAMADA_DE_LOTE.test(n)).toBe(false);
  });
});

describe('linha selecionada → Lote/Terreno', () => {
  function base(): { m: BlueprintModel; levelId: string } {
    const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    return { m, levelId: m.levels[0].id };
  }

  it('anotação Linha fechada: some a anotação e nascem 4 divisas TERRENO, fechando', () => {
    let { m, levelId } = base();
    m = applyCommand(m, { type: 'AddAnotacao', vista: { tipo: 'PLANTA', levelId }, tipo: 'LINHA', pontos: [point(0, 0), point(10000, 0), point(10000, 20000), point(0, 20000), point(0, 0)] }).model;
    const id = m.anotacoes![0].id;
    const r = comandosDaLinhaParaTerreno(m, levelId, [id], { substituir: true });
    expect(r.fecha).toBe(true);
    const depois = applyBatch(m, r.comandos).model;
    expect(depois.anotacoes ?? []).toHaveLength(0);
    expect(depois.boundaries.filter((b) => b.kind === 'TERRENO')).toHaveLength(4);
  });

  it('linha aberta: entra assim mesmo, e diz quanto falta para fechar', () => {
    let { m, levelId } = base();
    m = applyCommand(m, { type: 'AddAnotacao', vista: { tipo: 'PLANTA', levelId }, tipo: 'LINHA', pontos: [point(0, 0), point(10000, 0), point(10000, 20000), point(3000, 20000)] }).model;
    const r = comandosDaLinhaParaTerreno(m, levelId, [m.anotacoes![0].id], { substituir: true });
    expect(r.fecha).toBe(false);
    expect(r.faltamM).toBeCloseTo(Math.hypot(3000, 20000) / 1000, 2);
    expect(applyBatch(m, r.comandos).model.boundaries.filter((b) => b.kind === 'TERRENO')).toHaveLength(3);
  });

  it('divisas avulsas: viram TERRENO no mesmo lugar, com o papel que tinham; o terreno antigo sai com substituir', () => {
    let { m, levelId } = base();
    const lado = (ax: number, ay: number, bx: number, by: number, kind: 'DIVISA' | 'TERRENO'): Command => ({ type: 'AddBoundary', levelId, a: point(ax, ay), b: point(bx, by), kind });
    m = applyBatch(m, [lado(0, 0, 5000, 0, 'DIVISA'), lado(5000, 0, 5000, 5000, 'DIVISA'), lado(5000, 5000, 0, 5000, 'DIVISA'), lado(0, 5000, 0, 0, 'DIVISA'), lado(90000, 0, 95000, 0, 'TERRENO')]).model;
    const divisas = m.boundaries.filter((b) => b.kind === 'DIVISA');
    m = applyCommand(m, { type: 'SetBoundaryPapel', boundaryId: divisas[0].id, papel: 'FRENTE' }).model;
    const r = comandosDaLinhaParaTerreno(m, levelId, divisas.map((d) => d.id), { substituir: true });
    expect(r.fecha).toBe(true);
    const depois = applyBatch(m, r.comandos).model;
    expect(depois.boundaries.filter((b) => b.kind === 'DIVISA')).toHaveLength(0);
    const ter = depois.boundaries.filter((b) => b.kind === 'TERRENO');
    expect(ter).toHaveLength(4);
    expect(ter.some((b) => b.a.x === 90000)).toBe(false);
    expect(ter.find((b) => b.a.y === 0 && b.b.y === 0)?.papel).toBe('FRENTE');
  });

  it('o que não é linha (texto, cota) nem divisa avulsa fica de fora', () => {
    let { m, levelId } = base();
    m = applyCommand(m, { type: 'AddAnotacao', vista: { tipo: 'PLANTA', levelId }, tipo: 'TEXTO', pontos: [point(0, 0)], texto: 'Sala' }).model;
    expect(comandosDaLinhaParaTerreno(m, levelId, [m.anotacoes![0].id], { substituir: true }).comandos).toEqual([]);
  });
});
