// @vitest-environment jsdom
/**
 * CORTAR TRECHO (07/12/2026, ponto 6): com a parede escolhida, dois cliques no canvas marcam o trecho que sai. Cada
 * clique vale pela projeção no EIXO da parede (presa às pontas); o segundo entrega `onCortarTrecho(a, b)` e zera.
 * Esc entre os cliques desiste do primeiro.
 *
 * Vista inicial do canvas: escala 0,05 px/mm, origem a 60 px (`MARGEM_INICIAL_PX`).
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';

const ESCALA = 0.05;
const MARGEM = 60;
const naTela = (p: { x: number; y: number }) => ({ clientX: p.x * ESCALA + MARGEM, clientY: -p.y * ESCALA + MARGEM });

/** Dois cômodos 4 × 3 m lado a lado; a parede do meio corre em x = 4000. */
function cena(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  return applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
}

function montar(m: BlueprintModel) {
  const onCortarTrecho = vi.fn();
  const parede = m.walls.find((w) => w.a.x === 4000 && w.b.x === 4000)!;
  const r = render(
    <BlueprintCanvas
      model={m}
      tool="cortar-trecho"
      levelId={m.levels[0].id}
      selectedIds={[parede.id]}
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
      paredeDoCorteDeTrecho={{ a: parede.a, b: parede.b }}
      onCortarTrecho={onCortarTrecho}
    />,
  );
  return { c: r.container.querySelector('canvas')!, onCortarTrecho };
}

const apertar = (c: Element, p: { x: number; y: number }) => {
  fireEvent.pointerMove(c, { pointerId: 1, ...naTela(p) });
  fireEvent.pointerDown(c, { button: 0, pointerId: 1, detail: 0, ...naTela(p) });
  fireEvent.pointerUp(c, { button: 0, pointerId: 1, detail: 0, ...naTela(p) });
};

describe('BlueprintCanvas · Cortar trecho', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it('dois cliques ao lado da parede: entrega os dois pontos já no eixo dela (x = 4000)', () => {
    const { c, onCortarTrecho } = montar(cena());
    apertar(c, { x: 4200, y: 1000 });
    expect(onCortarTrecho).not.toHaveBeenCalled();
    apertar(c, { x: 3800, y: 2000 });
    expect(onCortarTrecho).toHaveBeenCalledTimes(1);
    const [a, b] = onCortarTrecho.mock.calls[0];
    expect(a.x).toBe(4000);
    expect(b.x).toBe(4000);
    expect(Math.abs(a.y - 1000)).toBeLessThanOrEqual(100);
    expect(Math.abs(b.y - 2000)).toBeLessThanOrEqual(100);
  });

  it('clique além da ponta da parede vale a ponta', () => {
    const { c, onCortarTrecho } = montar(cena());
    apertar(c, { x: 4000, y: 1500 });
    apertar(c, { x: 4000, y: 5000 });
    expect(onCortarTrecho.mock.calls[0][1]).toEqual({ x: 4000, y: 3000 });
  });

  it('Esc entre os cliques desiste do primeiro: o próximo par recomeça', () => {
    const { c, onCortarTrecho } = montar(cena());
    apertar(c, { x: 4000, y: 500 });
    fireEvent.keyDown(c, { key: 'Escape' });
    apertar(c, { x: 4000, y: 1500 });
    expect(onCortarTrecho).not.toHaveBeenCalled();
    apertar(c, { x: 4000, y: 2500 });
    expect(onCortarTrecho).toHaveBeenCalledTimes(1);
    expect(onCortarTrecho.mock.calls[0][0].y).toBeGreaterThan(1000);
  });
});
