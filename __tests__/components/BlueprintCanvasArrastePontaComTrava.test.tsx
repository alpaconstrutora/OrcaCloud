// @vitest-environment jsdom
/**
 * "Ao encostar uma parede na outra, em vez de unir exatamente na posição, a parede avança sobre a outra" (print de
 * 08/12/2026). As duas paredes alinhadas pela FACE, com espessuras diferentes, têm os EIXOS deslocados. Arrastando a
 * ponta de uma até a ponta da outra com a trava 90° ligada (o padrão), o ímã achava a ponta — e a trava, aplicada
 * DEPOIS, a tirava de lá (mantinha o x do próprio eixo). As pontas não se uniam, e cada parede, com a ponta dentro do
 * corpo da outra, avançava meia espessura como num T. Regra de todo CAD, já usada no terreno e na divisa: o ENCAIXE
 * vence a trava.
 *
 * Vista inicial: escala 0,05 px/mm, origem a 60 px (ver `BlueprintCanvasContorno`).
 */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point } from '../../utils/blueprintKernel';

const ESCALA = 0.05;
const MARGEM = 60;
const naTela = (p: { x: number; y: number }) => ({ clientX: p.x * ESCALA + MARGEM, clientY: -p.y * ESCALA + MARGEM });

function montar(ortogonal: boolean) {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  // De cima: 150 mm, eixo em x = 0. De baixo: 200 mm, eixo em x = 13 (faces da esquerda quase alinhadas).
  m = applyBatch(m, [
    { type: 'AddWall', levelId: t, a: point(0, -3000), b: point(0, -6000), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddWall', levelId: t, a: point(13, -9000), b: point(13, -3500), thicknessMm: 200, heightMm: 2800 },
  ]).model;
  const baixo = m.walls.find((w) => w.thicknessMm === 200)!;
  const onMoveVertex = vi.fn();
  const r = render(
    <BlueprintCanvas
      model={m}
      tool="selecionar"
      levelId={t}
      selectedIds={[baixo.id]}
      onSelecionar={() => {}}
      onAddWall={() => {}}
      onAddOpening={() => {}}
      onDelete={() => {}}
      onMoveVertex={onMoveVertex}
      larguraAberturaMm={900}
      espessuraMm={150}
      passoGradeMm={100}
      escala={ESCALA}
      dx={0}
      dy={0}
      ortogonal={ortogonal}
    />,
  );
  const c = r.container.querySelector('canvas')!;
  (c as unknown as { setPointerCapture: () => void; releasePointerCapture: () => void }).setPointerCapture = () => {};
  (c as unknown as { releasePointerCapture: () => void }).releasePointerCapture = () => {};
  return { c, onMoveVertex, baixo };
}

function arrastar(c: HTMLCanvasElement, de: { x: number; y: number }, ate: { x: number; y: number }) {
  fireEvent.pointerMove(c, { pointerId: 1, ...naTela(de) });
  fireEvent.pointerDown(c, { button: 0, pointerId: 1, ...naTela(de) });
  fireEvent.pointerMove(c, { pointerId: 1, buttons: 1, ...naTela(ate) });
  fireEvent.pointerUp(c, { button: 0, pointerId: 1, ...naTela(ate) });
}

describe('BlueprintCanvas · arrastar a ponta da parede com a trava 90°', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(cleanup);

  it('⚠️ trava LIGADA: a ponta solta EXATAMENTE na ponta da outra parede (o encaixe vence a trava)', () => {
    const { c, onMoveVertex, baixo } = montar(true);
    arrastar(c, { x: 13, y: -3500 }, { x: 10, y: -3010 });
    expect(onMoveVertex).toHaveBeenCalledWith(baixo.id, 'b', { x: 0, y: -3000 });
  });

  it('trava ligada, longe de qualquer ponta: continua endireitando (x do próprio eixo)', () => {
    const { c, onMoveVertex, baixo } = montar(true);
    arrastar(c, { x: 13, y: -3500 }, { x: 700, y: -2000 });
    const [, , destino] = onMoveVertex.mock.calls[0];
    expect(onMoveVertex.mock.calls[0][0]).toBe(baixo.id);
    expect(destino.x).toBe(13);
  });
});
