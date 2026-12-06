// @vitest-environment jsdom
/**
 * DUPLO CLIQUE NO CÔMODO (06/12/2026): *"inclua o duplo clique para abrir a tela de ambientes com ele
 * selecionado"*. Com a ferramenta Selecionar, o duplo clique no miolo de um ambiente chama
 * `onAbrirAmbiente(id)`. Peça por cima (parede, ponto, móvel…) continua com o comportamento de sempre.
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

/** Sala 4 × 3 m. Com `ponto`, uma tomada no centro. */
function cena(ponto = false): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  if (ponto) m = applyCommand(m, { type: 'AddTerminal', levelId: t, disciplina: 'ELETRICA', tipo: 'TOMADA', at: point(2000, 1500), cotaMm: 300 }).model;
  return m;
}

function montar(m: BlueprintModel, tool: 'selecionar' | 'parede' = 'selecionar') {
  const onAbrirAmbiente = vi.fn();
  const r = render(
    <BlueprintCanvas
      model={m}
      tool={tool}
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
      onAbrirAmbiente={onAbrirAmbiente}
    />,
  );
  return { c: r.container.querySelector('canvas')!, onAbrirAmbiente };
}

describe('BlueprintCanvas · duplo clique no cômodo abre a tela Ambientes', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it('no miolo da sala chama onAbrirAmbiente com o id dela', () => {
    const m = cena();
    const { c, onAbrirAmbiente } = montar(m);
    fireEvent.doubleClick(c, naTela({ x: 2000, y: 1500 }));
    expect(onAbrirAmbiente).toHaveBeenCalledWith(m.spaces[0].id);
  });

  it('em cima da parede não abre', () => {
    const { c, onAbrirAmbiente } = montar(cena());
    fireEvent.doubleClick(c, naTela({ x: 2000, y: 0 }));
    expect(onAbrirAmbiente).not.toHaveBeenCalled();
  });

  it('com outra ferramenta (parede) não abre', () => {
    const { c, onAbrirAmbiente } = montar(cena(), 'parede');
    fireEvent.doubleClick(c, naTela({ x: 2000, y: 1500 }));
    expect(onAbrirAmbiente).not.toHaveBeenCalled();
  });

  it('com um ponto elétrico sob o cursor não abre', () => {
    const { c, onAbrirAmbiente } = montar(cena(true));
    fireEvent.doubleClick(c, naTela({ x: 2000, y: 1500 }));
    expect(onAbrirAmbiente).not.toHaveBeenCalled();
  });

  it('com um pilar solto no miolo não abre (o duplo clique é do pilar)', () => {
    const m0 = cena();
    const m = applyCommand(m0, { type: 'AddStructural', levelId: m0.levels[0].id, kind: 'PILAR', pontos: [point(2000, 1500)], larguraMm: 300, profundidadeMm: 300, alturaMm: 2800 } as Command).model;
    const { c, onAbrirAmbiente } = montar(m);
    fireEvent.doubleClick(c, naTela({ x: 2000, y: 1500 }));
    expect(onAbrirAmbiente).not.toHaveBeenCalled();
  });

  it('com um muro atravessando o miolo não abre', () => {
    const m0 = cena();
    const m = applyCommand(m0, { type: 'AddMuro', levelId: m0.levels[0].id, pontos: [point(500, 1500), point(3500, 1500)] }).model;
    const { c, onAbrirAmbiente } = montar(m);
    fireEvent.doubleClick(c, naTela({ x: 2000, y: 1500 }));
    expect(onAbrirAmbiente).not.toHaveBeenCalled();
  });

  it('laje cobrindo a sala é fundo: abre o ambiente', () => {
    const m0 = cena();
    const m = applyCommand(m0, { type: 'AddStructural', levelId: m0.levels[0].id, kind: 'LAJE', pontos: [point(0, 0), point(4000, 0), point(4000, 3000), point(0, 3000)], larguraMm: 120, alturaMm: 120, baseMm: 2680 } as Command).model;
    const { c, onAbrirAmbiente } = montar(m);
    fireEvent.doubleClick(c, naTela({ x: 2000, y: 1500 }));
    expect(onAbrirAmbiente).toHaveBeenCalledWith(m.spaces[0].id);
  });

  it('fora de qualquer ambiente não abre', () => {
    const { c, onAbrirAmbiente } = montar(cena());
    fireEvent.doubleClick(c, naTela({ x: 9000, y: 9000 }));
    expect(onAbrirAmbiente).not.toHaveBeenCalled();
  });
});
