// @vitest-environment jsdom
/**
 * O CLIQUE ARMADO (09/12/2026): um painel pede "clique no desenho" (o contorno do lote no PDF, a camada do lote no
 * DXF guardado) — o próximo clique esquerdo devolve o PONTO DO MUNDO e não faz mais nada: a ferramenta ativa não
 * desenha. Escape desarma com `null`, como a região.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyCommand, emptyModel } from '../../utils/blueprintKernel';

const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;

function montar(onPontoArmado: ((p: { x: number; y: number } | null) => void) | null) {
  const onAddWall = vi.fn();
  render(
    <BlueprintCanvas
      model={base}
      tool="parede"
      levelId={base.levels[0].id}
      selectedIds={[]}
      onSelecionar={() => {}}
      onAddWall={onAddWall}
      onAddOpening={() => {}}
      onDelete={() => {}}
      larguraAberturaMm={900}
      espessuraMm={150}
      passoGradeMm={200}
      escala={0.05}
      dx={0}
      dy={0}
      onPontoArmado={onPontoArmado}
    />,
  );
  const c = document.querySelector('canvas')!;
  (c as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
  (c as unknown as { releasePointerCapture: () => void }).releasePointerCapture = () => {};
  return { c, onAddWall };
}

describe('canvas · clique armado', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it('o clique devolve o ponto do mundo e a ferramenta Parede não começa traço', () => {
    const onPontoArmado = vi.fn();
    const { c, onAddWall } = montar(onPontoArmado);
    fireEvent.pointerDown(c, { button: 0, pointerId: 1, clientX: 100, clientY: 50 });
    fireEvent.pointerUp(c, { button: 0, pointerId: 1, clientX: 100, clientY: 50 });
    fireEvent.pointerDown(c, { button: 0, pointerId: 1, clientX: 200, clientY: 50 });
    // O canvas enquadra a vista sozinho em jsdom: o que se prova é a consistência — inteiro, mesmo y, x maior à direita.
    expect(onPontoArmado).toHaveBeenCalledTimes(2);
    const [p1, p2] = onPontoArmado.mock.calls.map((c) => c[0] as { x: number; y: number });
    expect(Number.isInteger(p1.x) && Number.isInteger(p1.y)).toBe(true);
    expect(p2.y).toBe(p1.y);
    expect(p2.x).toBeGreaterThan(p1.x);
    expect(onAddWall).not.toHaveBeenCalled();
  });

  it('o mesmo clique volta também com o ímã das ferramentas (L3b: "Por um ponto" alinha por um canto)', () => {
    const onPontoArmado = vi.fn();
    const { c } = montar(onPontoArmado);
    fireEvent.pointerDown(c, { button: 0, pointerId: 1, clientX: 137, clientY: 61 });
    const [solto, encaixado] = onPontoArmado.mock.calls[0] as [{ x: number; y: number }, { x: number; y: number }];
    expect(Number.isInteger(encaixado.x) && Number.isInteger(encaixado.y)).toBe(true);
    // Sem nada desenhado, o ímã é a grade (200 mm): o encaixado cai nela, perto do solto.
    expect(encaixado.x % 200).toBe(0);
    expect(encaixado.y % 200).toBe(0);
    expect(Math.hypot(encaixado.x - solto.x, encaixado.y - solto.y)).toBeLessThanOrEqual(Math.hypot(100, 100) + 1);
  });

  it('Escape desarma com null', () => {
    const onPontoArmado = vi.fn();
    const { c } = montar(onPontoArmado);
    fireEvent.keyDown(c, { key: 'Escape' });
    expect(onPontoArmado).toHaveBeenCalledWith(null);
  });
});
