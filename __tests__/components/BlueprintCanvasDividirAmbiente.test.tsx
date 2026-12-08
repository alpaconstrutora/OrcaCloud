// @vitest-environment jsdom
/**
 * 08/12/2026: "o botão dividir ambiente: verifique se os snap estão ativados [...] verifique se travar 90 graus está
 * funcionando". O Dividir da tela Ambientes é a ferramenta `separador` do canvas, com a grade ADAPTATIVA
 * (`passoGradeMm={null}`, como a tela monta): o ímã prende na FACE da parede e a trava 90° endireita o 2º clique.
 *
 * Vista inicial: escala 0,05 px/mm, origem a 60 px (ver `BlueprintCanvasContorno`). Ímã de 12 px = 240 mm.
 */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../../utils/blueprintKernel';

const ESCALA = 0.05;
const MARGEM = 60;
const naTela = (p: { x: number; y: number }) => ({ clientX: p.x * ESCALA + MARGEM, clientY: -p.y * ESCALA + MARGEM });

function montar(ortogonal: boolean, encaixesAtivos?: ReadonlySet<string>) {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  // Uma sala 8 × 3 m (y para baixo na tela = y negativo no modelo).
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, -3000), w(8000, -3000, 0, -3000), w(0, -3000, 0, 0)]).model;
  const onAddLimite = vi.fn();
  const r = render(
    <BlueprintCanvas
      model={m}
      tool="separador"
      levelId={t}
      selectedIds={[]}
      onSelecionar={() => {}}
      onAddWall={() => {}}
      onAddOpening={() => {}}
      onDelete={() => {}}
      onAddLimite={onAddLimite}
      larguraAberturaMm={900}
      espessuraMm={150}
      passoGradeMm={null}
      escala={ESCALA}
      dx={0}
      dy={0}
      ortogonal={ortogonal}
      encaixesAtivos={encaixesAtivos}
    />,
  );
  const c = r.container.querySelector('canvas')!;
  (c as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
  return { c, onAddLimite };
}

function clicar(c: HTMLCanvasElement, p: { x: number; y: number }, shift = false) {
  const t = naTela(p);
  fireEvent.pointerMove(c, { pointerId: 1, shiftKey: shift, ...t });
  fireEvent.pointerDown(c, { button: 0, pointerId: 1, shiftKey: shift, ...t });
  fireEvent.pointerUp(c, { button: 0, pointerId: 1, shiftKey: shift, ...t });
}

describe('BlueprintCanvas · Dividir ambiente (separador da tela Ambientes)', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(cleanup);

  it('ímã: as duas pontas prendem na FACE interna das paredes (y = -75 e y = -2925)', () => {
    const { c, onAddLimite } = montar(false);
    clicar(c, { x: 3013, y: -90 });
    clicar(c, { x: 3013, y: -2900 });
    expect(onAddLimite).toHaveBeenCalledTimes(1);
    const [a, b] = onAddLimite.mock.calls[0];
    expect(a).toEqual({ x: 3013, y: -75 });
    expect(b).toEqual({ x: 3013, y: -2925 });
  });

  it('trava 90° LIGADA: o 2º clique torto sai vertical; desligada, sai torto', () => {
    const lig = montar(true);
    clicar(lig.c, { x: 3013, y: -90 });
    clicar(lig.c, { x: 3400, y: -2900 });
    const [a, b] = lig.onAddLimite.mock.calls[0];
    expect(b.x).toBe(a.x);
    cleanup();

    const des = montar(false);
    clicar(des.c, { x: 3013, y: -90 });
    clicar(des.c, { x: 3400, y: -2900 });
    const [a2, b2] = des.onAddLimite.mock.calls[0];
    expect(b2.x).not.toBe(a2.x);
  });

  it('trava ligada: Shift libera o traço torto', () => {
    const { c, onAddLimite } = montar(true);
    clicar(c, { x: 3013, y: -90 });
    clicar(c, { x: 3400, y: -2900 }, true);
    const [a, b] = onAddLimite.mock.calls[0];
    expect(b.x).not.toBe(a.x);
  });

  it('encaixe DESLIGADO no menu não prende: sem "Sobre", a ponta não vai para a face (cai na grade)', () => {
    const { c, onAddLimite } = montar(false, new Set(['EXTREMIDADE']));
    clicar(c, { x: 3013, y: -90 });
    clicar(c, { x: 3013, y: -2900 });
    const [a] = onAddLimite.mock.calls[0];
    expect(a.y).not.toBe(-75);
  });
});
