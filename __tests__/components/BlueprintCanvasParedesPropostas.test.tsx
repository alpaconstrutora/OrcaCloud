// @vitest-environment jsdom
/**
 * A PRÉVIA DA IMPORTAÇÃO (09/12/2026): as paredes que o Importar vai trazer, tracejadas no desenho — é ali que a pessoa
 * compara "Manter como no arquivo" com "Esquadrejar" antes de importar. Contexto 2D falso por Proxy que grava as
 * chamadas (molde: `BlueprintCanvasEixos.test.tsx`).
 */
import React from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyCommand, emptyModel, point, type BlueprintModel } from '../../utils/blueprintKernel';

const vazio = (): BlueprintModel => applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;

describe('BlueprintCanvas · paredes propostas da importação', () => {
  type Chamada = { metodo: string; args: unknown[] };
  let chamadas: Chamada[] = [];
  const original = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    chamadas = [];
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
          chamadas.push({ metodo: String(prop), args });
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

  const desenhar = (m: BlueprintModel, extra: Partial<React.ComponentProps<typeof BlueprintCanvas>> = {}) =>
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
        {...extra}
      />,
    );

  const tracos = () => chamadas.filter((c) => c.metodo === 'lineTo').length;
  const tracejados = () => chamadas.filter((c) => c.metodo === 'setLineDash' && Array.isArray(c.args[0]) && (c.args[0] as number[]).length > 0).length;

  it('sem prévia, nada a mais; com duas paredes propostas, as duas aparecem tracejadas', () => {
    desenhar(vazio());
    const antes = { tracos: tracos(), tracejados: tracejados() };
    chamadas = [];
    desenhar(vazio(), {
      paredesPropostas: [
        { a: point(0, 0), b: point(4000, 0), espessuraMm: 150 },
        { a: point(4000, 0), b: point(4000, 3000), espessuraMm: 150 },
      ],
    });
    expect(tracos() - antes.tracos).toBeGreaterThanOrEqual(2);
    expect(tracejados()).toBeGreaterThan(antes.tracejados);
  });
});
