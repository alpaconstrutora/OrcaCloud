// @vitest-environment jsdom
/**
 * 07/12/2026: a ferramenta "Contorno" — o "Criar ambiente › Polígono de separadores" da tela Ambientes. Mesmo
 * gesto do Platô (fecha no 1º canto ou com duplo clique; gravata recusada), mas entrega em `onContornoDesenhado`.
 *
 * Vista inicial do canvas: escala 0,05 px/mm, origem a 60 px (ver `BlueprintCanvasArrastePeca`). A grade de 100 mm
 * encaixa os cliques — os pontos usados são múltiplos de 1000.
 */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyCommand, emptyModel } from '../../utils/blueprintKernel';

const ESCALA = 0.05;
const MARGEM = 60;
const naTela = (p: { x: number; y: number }) => ({ clientX: p.x * ESCALA + MARGEM, clientY: -p.y * ESCALA + MARGEM });

const plato = vi.fn();
function montar(onPlatoDesenhado: ReturnType<typeof vi.fn>, onPlatoRecusado?: ReturnType<typeof vi.fn>) {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const r = render(
    <BlueprintCanvas
      model={m}
      tool="contorno"
      levelId={m.levels[0].id}
      selectedIds={[]}
      onSelecionar={() => {}}
      onAddWall={() => {}}
      onAddOpening={() => {}}
      onDelete={() => {}}
      larguraAberturaMm={900}
      espessuraMm={150}
      passoGradeMm={100}
      escala={ESCALA}
      dx={0}
      dy={0}
      ortogonal
      onContornoDesenhado={onPlatoDesenhado}
      onContornoRecusado={onPlatoRecusado}
      onPlatoDesenhado={plato}
    />,
  );
  const c = r.container.querySelector('canvas')!;
  (c as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
  return c;
}

function clicar(c: HTMLCanvasElement, p: { x: number; y: number }, shift = false) {
  const t = naTela(p);
  fireEvent.pointerMove(c, { pointerId: 1, shiftKey: shift, ...t });
  fireEvent.pointerDown(c, { button: 0, pointerId: 1, shiftKey: shift, ...t });
  fireEvent.pointerUp(c, { button: 0, pointerId: 1, shiftKey: shift, ...t });
}
const duplo = (c: HTMLCanvasElement, p: { x: number; y: number }) => fireEvent.doubleClick(c, naTela(p));

describe('BlueprintCanvas · ferramenta Contorno', () => {
  beforeEach(() => {
    plato.mockClear();
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(cleanup);

  it('4 cantos + clique no 1º entrega o contorno com os 4 pontos (e não é platô)', () => {
    const fn = vi.fn();
    const c = montar(fn);
    const cantos = [{ x: 0, y: 0 }, { x: 8000, y: 0 }, { x: 8000, y: -6000 }, { x: 0, y: -6000 }];
    cantos.forEach((p) => clicar(c, p));
    clicar(c, cantos[0]);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0]).toEqual(cantos);
    expect(plato).not.toHaveBeenCalled();
  });

  it('3 cantos + duplo clique fecha com 3 pontos', () => {
    const fn = vi.fn();
    const c = montar(fn);
    clicar(c, { x: 0, y: 0 });
    clicar(c, { x: 8000, y: 0 });
    clicar(c, { x: 8000, y: -6000 });
    duplo(c, { x: 8000, y: -6000 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0]).toHaveLength(3);
  });

  it('contorno que se cruza não grava e diz por quê', () => {
    const fn = vi.fn();
    const recusa = vi.fn();
    const c = montar(fn, recusa);
    clicar(c, { x: 0, y: 0 }, true);
    clicar(c, { x: 8000, y: -6000 }, true);
    clicar(c, { x: 8000, y: 0 }, true);
    clicar(c, { x: 0, y: -6000 }, true);
    duplo(c, { x: 0, y: -6000 });
    expect(fn).not.toHaveBeenCalled();
    expect(recusa).toHaveBeenCalledWith('O contorno não pode se cruzar — desenhe de novo, sem cruzar os lados.');
  });
});

// Revisão de 07/12/2026: a cadeia ficava presa ao trocar de ferramenta — o Polígono herdava as pontas do Dividir, e o
// Dividir gravava um separador a partir do último canto do Polígono.
describe('BlueprintCanvas · o gesto em curso não passa de uma ferramenta para outra', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(cleanup);

  function comTroca() {
    const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const onContorno = vi.fn();
    const onAddLimite = vi.fn();
    const props = (tool: string, levelId = m.levels[0].id) => (
      <BlueprintCanvas
        model={m}
        tool={tool as never}
        levelId={levelId}
        selectedIds={[]}
        onSelecionar={() => {}}
        onAddWall={() => {}}
        onAddOpening={() => {}}
        onDelete={() => {}}
        larguraAberturaMm={900}
        espessuraMm={0}
        passoGradeMm={100}
        escala={ESCALA}
        dx={0}
        dy={0}
        ortogonal
        onContornoDesenhado={onContorno}
        onAddLimite={onAddLimite}
      />
    );
    const r = render(props('separador'));
    const c = r.container.querySelector('canvas')!;
    (c as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
    return { c, trocar: (tool: string, levelId?: string) => r.rerender(props(tool, levelId)), onContorno, onAddLimite };
  }

  it('Dividir e depois Polígono: o contorno começa do zero', () => {
    const { c, trocar, onContorno } = comTroca();
    clicar(c, { x: 0, y: 0 });
    clicar(c, { x: 4000, y: 0 });
    trocar('ambiente');
    trocar('contorno');
    const cantos = [{ x: 5000, y: 0 }, { x: 8000, y: 0 }, { x: 8000, y: -3000 }];
    cantos.forEach((p) => clicar(c, p));
    duplo(c, cantos[2]);
    expect(onContorno).toHaveBeenCalledWith(cantos);
  });

  it('Polígono pela metade e depois Dividir: o 1º clique só começa o separador', () => {
    const { c, trocar, onAddLimite } = comTroca();
    trocar('contorno');
    clicar(c, { x: 0, y: 0 });
    clicar(c, { x: 4000, y: 0 });
    trocar('separador');
    clicar(c, { x: 0, y: -3000 });
    expect(onAddLimite).not.toHaveBeenCalled();
    clicar(c, { x: 4000, y: -3000 });
    expect(onAddLimite).toHaveBeenCalledWith({ x: 0, y: -3000 }, { x: 4000, y: -3000 }, 'DIVISA');
  });

  it('trocar de pavimento no meio do gesto também começa do zero', () => {
    const { c, trocar, onAddLimite } = comTroca();
    clicar(c, { x: 0, y: 0 });
    trocar('separador', 'outro');
    clicar(c, { x: 0, y: -3000 });
    expect(onAddLimite).not.toHaveBeenCalled();
  });
});

// 15/12/2026, caso real (Garden, tela Ambientes): *"A criação de ambientes com polígono não está gerando ambiente e os
// snaps falham"* — "O contorno não pode se cruzar". O duplo clique de verdade são DOIS apertões + dblclick; com a trava
// 90° o 2º apertão era travado a partir do canto que o 1º acabara de criar e virava um canto a mais, na mesma reta
// (ida e volta = "cruza"). E clicar perto do 1º canto (fora dos 8 px do fecho, dentro dos 12 do ímã) não fechava.
describe('BlueprintCanvas · Contorno: duplo clique real, fecho e ímã (15/12/2026)', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(cleanup);

  const duploReal = (c: HTMLCanvasElement, p: { x: number; y: number }) => {
    clicar(c, p);
    clicar(c, p);
    duplo(c, p);
  };

  it('duplo clique REAL no último canto, fora do alinhamento, com a trava: o 2º apertão não vira canto', () => {
    const fn = vi.fn();
    const recusa = vi.fn();
    const c = montar(fn, recusa);
    clicar(c, { x: 0, y: 0 });
    clicar(c, { x: 8000, y: 0 });
    clicar(c, { x: 8000, y: -6000 });
    duploReal(c, { x: 0, y: -6200 });
    expect(recusa).not.toHaveBeenCalled();
    expect(fn).toHaveBeenCalledWith([{ x: 0, y: 0 }, { x: 8000, y: 0 }, { x: 8000, y: -6000 }, { x: 0, y: -6000 }]);
  });

  it('clicar a 10 px do 1º canto (dentro do ímã) FECHA o contorno', () => {
    const fn = vi.fn();
    const c = montar(fn);
    const cantos = [{ x: 0, y: 0 }, { x: 8000, y: 0 }, { x: 8000, y: -6000 }, { x: 0, y: -6000 }];
    cantos.forEach((p) => clicar(c, p));
    clicar(c, { x: 0, y: 200 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0]).toEqual(cantos);
  });

  it('o encaixe num PONTO vence a trava: o canto fica onde o ímã prendeu', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddWall', levelId: m.levels[0].id, a: { x: 3000, y: -6100 }, b: { x: 3000, y: -9000 }, thicknessMm: 100, heightMm: 2800 } as never).model;
    const fn = vi.fn();
    const r = render(
      <BlueprintCanvas model={m} tool="contorno" levelId={m.levels[0].id} selectedIds={[]} onSelecionar={() => {}} onAddWall={() => {}}
        onAddOpening={() => {}} onDelete={() => {}} larguraAberturaMm={900} espessuraMm={0} passoGradeMm={100} escala={ESCALA} dx={0} dy={0}
        ortogonal onContornoDesenhado={fn} />,
    );
    const c = r.container.querySelector('canvas')!;
    (c as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
    clicar(c, { x: 0, y: 0 });
    clicar(c, { x: 8000, y: 0 });
    clicar(c, { x: 8000, y: -6000 });
    duploReal(c, { x: 3000, y: -6100 });
    expect(fn).toHaveBeenCalledTimes(1);
    const quarto = fn.mock.calls[0][0][3];
    expect(quarto.y).toBe(-6100);
    expect(Math.abs(quarto.x - 3000)).toBeLessThanOrEqual(50);
  });

  it('menos de 3 cantos: não grava e diz por quê (antes limpava calado)', () => {
    const fn = vi.fn();
    const recusa = vi.fn();
    const c = montar(fn, recusa);
    clicar(c, { x: 0, y: 0 });
    clicar(c, { x: 8000, y: 0 });
    duploReal(c, { x: 8000, y: 0 });
    expect(fn).not.toHaveBeenCalled();
    expect(recusa).toHaveBeenCalledWith(expect.stringContaining('pelo menos 3 cantos'));
  });
});
