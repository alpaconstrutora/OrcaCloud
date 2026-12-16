// @vitest-environment jsdom
/**
 * GERAR ESCADA no canvas (F3, 16/12/2026): a caixa livre por dois cantos, como o shaft — o segundo clique entrega
 * `onCaixaDaEscada({ cantos })` e zera. Dois cliques no MESMO ponto (o duplo clique) entregam `{ ponto }`: o editor
 * usa o ambiente retangular que está ali. Esc entre os cliques desiste do primeiro.
 *
 * Vista inicial do canvas: escala 0,05 px/mm, origem a 60 px (`MARGEM_INICIAL_PX`).
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyCommand, emptyModel, type BlueprintModel } from '../../utils/blueprintKernel';

const ESCALA = 0.05;
const MARGEM = 60;
const naTela = (p: { x: number; y: number }) => ({ clientX: p.x * ESCALA + MARGEM, clientY: -p.y * ESCALA + MARGEM });

function montar() {
  const m: BlueprintModel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const onCaixaDaEscada = vi.fn();
  const r = render(
    <BlueprintCanvas
      model={m}
      tool="gerar-escada"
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
      onCaixaDaEscada={onCaixaDaEscada}
    />,
  );
  return { c: r.container.querySelector('canvas')!, onCaixaDaEscada };
}

const apertar = (c: Element, p: { x: number; y: number }) => {
  fireEvent.pointerMove(c, { pointerId: 1, ...naTela(p) });
  fireEvent.pointerDown(c, { button: 0, pointerId: 1, detail: 0, ...naTela(p) });
  fireEvent.pointerUp(c, { button: 0, pointerId: 1, detail: 0, ...naTela(p) });
};

describe('BlueprintCanvas · Gerar escada', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it('dois cantos: entrega a caixa e zera', () => {
    const { c, onCaixaDaEscada } = montar();
    apertar(c, { x: 1000, y: 1000 });
    expect(onCaixaDaEscada).not.toHaveBeenCalled();
    apertar(c, { x: 3400, y: 4600 });
    expect(onCaixaDaEscada).toHaveBeenCalledTimes(1);
    const [{ cantos }] = onCaixaDaEscada.mock.calls[0];
    expect(cantos).toEqual([{ x: 1000, y: 1000 }, { x: 3400, y: 4600 }]);
    // Zerou: o próximo clique é um primeiro canto de novo.
    apertar(c, { x: 5000, y: 5000 });
    expect(onCaixaDaEscada).toHaveBeenCalledTimes(1);
  });

  it('dois cliques no mesmo ponto: entrega o ponto (o ambiente de lá)', () => {
    const { c, onCaixaDaEscada } = montar();
    apertar(c, { x: 2000, y: 1500 });
    apertar(c, { x: 2000, y: 1500 });
    expect(onCaixaDaEscada).toHaveBeenCalledWith({ ponto: { x: 2000, y: 1500 } });
  });

  it('Esc entre os cliques desiste do primeiro canto', () => {
    const { c, onCaixaDaEscada } = montar();
    apertar(c, { x: 1000, y: 1000 });
    fireEvent.keyDown(c, { key: 'Escape' });
    apertar(c, { x: 3000, y: 3000 });
    expect(onCaixaDaEscada).not.toHaveBeenCalled();
    apertar(c, { x: 5000, y: 4000 });
    expect(onCaixaDaEscada.mock.calls[0][0].cantos).toEqual([{ x: 3000, y: 3000 }, { x: 5000, y: 4000 }]);
  });
});
