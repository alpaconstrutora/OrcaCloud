// @vitest-environment jsdom
/**
 * NOME DO AMBIENTE EM CIMA DE OUTRO (print de 08/12/2026, depois de dividir a Circulação): "circulação ficou dentro do
 * shaft". O Shaft é um cômodo fechado de separadores DENTRO da Circulação — um buraco dela. O canvas achava a etiqueta
 * do ambiente por "o ponto está no anel", sem descontar o buraco, e a do Shaft (que está no anel externo da
 * Circulação) podia vir primeiro: o nome da Circulação saía no ponto do Shaft. A etiqueta do ambiente é a que o kernel
 * ligou a ele (`Space.labelUid`), que já desconta buraco. Contexto 2D falso por Proxy (molde:
 * `BlueprintCanvasGuardaCorpoNaParede.test.tsx`).
 */
import React from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';

function cena(): { m: BlueprintModel; circulacao: string; shaft: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const s = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddBoundary', levelId: t, a: point(ax, ay), b: point(bx, by), kind: 'DIVISA' });
  m = applyBatch(m, [
    w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0),
    // O Shaft solto no meio da Circulação: 4 separadores, um buraco dela.
    s(5000, 1000, 7000, 1000), s(7000, 1000, 7000, 2500), s(7000, 2500, 5000, 2500), s(5000, 2500, 5000, 1000),
  ]).model;
  const shaft = m.spaces.find((x) => x.holes.length === 0 && x.ring.every((p) => p.x >= 5000))!.id;
  // O Shaft é NOMEADO PRIMEIRO: a etiqueta dele vem antes na lista — e está no anel externo da Circulação.
  m = applyCommand(m, { type: 'NameSpace', spaceId: shaft, name: 'Shaft' }).model;
  const circ = m.spaces.find((x) => x.holes.length === 1)!.id;
  m = applyCommand(m, { type: 'NameSpace', spaceId: circ, name: 'Circulação' }).model;
  return { m, circulacao: m.spaces.find((x) => x.name === 'Circulação')!.id, shaft: m.spaces.find((x) => x.name === 'Shaft')!.id };
}

describe('BlueprintCanvas · rótulo do ambiente com buraco', () => {
  let textos: { texto: string; x: number; y: number }[] = [];
  const original = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    textos = [];
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    const estado: Record<string | symbol, unknown> = {};
    const ctx: unknown = new Proxy(estado, {
      get(alvo, prop) {
        if (prop in alvo) return alvo[prop];
        if (prop === 'canvas') return { width: 800, height: 600 };
        if (prop === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 5, actualBoundingBoxDescent: 2 });
        if (prop === 'getLineDash') return () => [];
        if (prop === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
        return (...args: unknown[]) => {
          if (prop === 'fillText') textos.push({ texto: String(args[0]), x: Number(args[1]), y: Number(args[2]) });
          return { addColorStop() {}, setTransform() {} };
        };
      },
      set(alvo, prop, valor) {
        alvo[prop] = valor;
        return true;
      },
    });
    HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = original;
  });

  it('⚠️ o nome da Circulação NÃO sai no ponto do Shaft (o buraco dela)', () => {
    const { m, circulacao, shaft } = cena();
    render(
      <BlueprintCanvas
        model={m}
        tool="selecionar"
        levelId={m.levels[0].id}
        selectedIds={[]}
        onSelecionar={() => {}}
        onAddWall={() => {}}
        onAddOpening={() => {}}
        onDelete={() => {}}
        larguraAberturaMm={900}
        espessuraMm={150}
        passoGradeMm={200}
        escala={0.05}
        dx={0}
        dy={0}
        mostrarRotulosAmbiente
        rotulosDeAmbiente={[
          { spaceId: circulacao, linhas: ['Circulação'] },
          { spaceId: shaft, linhas: ['Shaft'] },
        ]}
      />,
    );
    const c = textos.filter((t) => t.texto === 'Circulação').at(-1);
    const s = textos.filter((t) => t.texto === 'Shaft').at(-1);
    expect(c).toBeDefined();
    expect(s).toBeDefined();
    expect(Math.hypot(c!.x - s!.x, c!.y - s!.y)).toBeGreaterThan(20);
  });
});
