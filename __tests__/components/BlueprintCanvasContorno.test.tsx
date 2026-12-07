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
