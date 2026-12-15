// @vitest-environment jsdom
/**
 * FERRAMENTA AMBIENTE (06/12/2026, pendentes do #962): na tela Ambientes, o clique num cômodo marca ou
 * desmarca a linha dele.
 *   - M7: o duplo clique disparava DOIS `onClicarAmbiente` (um por pointerdown) — marcava e desmarcava. O
 *     2º apertão do duplo clique (`detail > 1`) não conta de novo.
 *   - M6: o rodapé caía na dica de parede ("Clique numa parede para selecionar · Delete remove").
 *
 * Vista inicial do canvas: escala 0,05 px/mm, origem a 60 px (`MARGEM_INICIAL_PX`).
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';

const ESCALA = 0.05;
const MARGEM = 60;
const naTela = (p: { x: number; y: number }) => ({ clientX: p.x * ESCALA + MARGEM, clientY: -p.y * ESCALA + MARGEM });

/** Sala 4 × 3 m. */
function cena(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  return applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
}

function montar(m: BlueprintModel, dica?: string) {
  const onClicarAmbiente = vi.fn();
  const r = render(
    <BlueprintCanvas
      model={m}
      tool="ambiente"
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
      onClicarAmbiente={onClicarAmbiente}
      dica={dica}
    />,
  );
  return { c: r.container.querySelector('canvas')!, onClicarAmbiente };
}

describe('BlueprintCanvas · ferramenta Ambiente', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it('um clique no cômodo chama onClicarAmbiente uma vez', () => {
    const m = cena();
    const { c, onClicarAmbiente } = montar(m);
    apertar(c, { x: 2000, y: 1500 });
    expect(onClicarAmbiente).toHaveBeenCalledTimes(1);
    expect(onClicarAmbiente).toHaveBeenCalledWith(m.spaces[0].id);
  });

  // No navegador o `pointerdown` vem SEMPRE com `detail` 0 (Pointer Events); só `click`/`dblclick` contam. A
  // sequência real de um duplo clique: pointerdown(0) click(1) pointerdown(0) click(2) dblclick(2).
  const apertar = (c: Element, p: { x: number; y: number }) => {
    fireEvent.pointerDown(c, { button: 0, pointerId: 1, detail: 0, ...naTela(p) });
    fireEvent.pointerUp(c, { button: 0, pointerId: 1, detail: 0, ...naTela(p) });
  };

  it('o 2º apertão do duplo clique (pointerdown com detail 0, logo em seguida) não chama de novo', () => {
    const agora = vi.spyOn(Date, 'now');
    try {
      const { c, onClicarAmbiente } = montar(cena());
      agora.mockReturnValue(10_000);
      apertar(c, { x: 2000, y: 1500 });
      agora.mockReturnValue(10_250);
      apertar(c, { x: 2000, y: 1500 });
      fireEvent.doubleClick(c, { detail: 2, ...naTela({ x: 2000, y: 1500 }) });
      expect(onClicarAmbiente).toHaveBeenCalledTimes(1);
    } finally {
      agora.mockRestore();
    }
  });

  it('dois cliques no mesmo cômodo com folga (não é duplo clique) marcam e desmarcam', () => {
    const agora = vi.spyOn(Date, 'now');
    try {
      const { c, onClicarAmbiente } = montar(cena());
      agora.mockReturnValue(10_000);
      apertar(c, { x: 2000, y: 1500 });
      agora.mockReturnValue(11_000);
      apertar(c, { x: 2000, y: 1500 });
      expect(onClicarAmbiente).toHaveBeenCalledTimes(2);
    } finally {
      agora.mockRestore();
    }
  });

  it('o rodapé não mostra a dica de parede', () => {
    montar(cena());
    expect(screen.queryByText(/Clique numa parede para selecionar/)).toBeNull();
    expect(screen.getByText(/Clique num ambiente para escolhê-lo/)).toBeTruthy();
  });

  it('dica vazia (tela Ambientes parada, 15/12/2026): sem rodapé nenhum — nem a dica, nem a grade', () => {
    montar(cena(), '');
    expect(screen.queryByText(/Clique num ambiente para escolhê-lo/)).toBeNull();
    expect(screen.queryByText(/grade/)).toBeNull();
  });

  it('a dica passada por quem usa o canvas vale no lugar da padrão', () => {
    montar(cena(), 'Clique num cômodo para marcar ou desmarcar');
    expect(screen.getByText(/Clique num cômodo para marcar ou desmarcar/)).toBeTruthy();
    expect(screen.queryByText(/Clique num ambiente para escolhê-lo/)).toBeNull();
  });
});
