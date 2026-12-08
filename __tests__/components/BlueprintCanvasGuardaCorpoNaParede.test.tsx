// @vitest-environment jsdom
/**
 * GUARDA-CORPO ALINHADO À FACHADA NO CANVAS (print de 08/12/2026, depois de "Alinhar às paredes"): a ponta presa no T da
 * fachada fica no eixo da parede que sai para dentro, e as faces do guarda-corpo entravam meia espessura dela (75 mm)
 * na alvenaria. O desenho para na face da parede atravessada. Contexto 2D falso por Proxy que grava as chamadas e a cor
 * do traço de cada uma (molde: `BlueprintCanvasEixos.test.tsx`).
 */
import React from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel } from '../../utils/blueprintKernel';

const COR_GUARDA_CORPO = '#0f766e';

function cena(): BlueprintModel {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  return applyBatch(m, [
    { type: 'AddWall', levelId: t, a: point(0, 0), b: point(0, 3000), thicknessMm: 200, heightMm: 2800 },
    { type: 'AddWall', levelId: t, a: point(0, 3000), b: point(2000, 3000), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [point(0, 3000), point(0, 6000)], espessuraMm: 200 },
  ]).model;
}

describe('BlueprintCanvas · guarda-corpo na linha da fachada', () => {
  type Chamada = { metodo: string; args: unknown[]; cor: unknown };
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
          chamadas.push({ metodo: String(prop), args, cor: alvo.strokeStyle });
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

  it('a ponta no T com a parede de 150 para na face dela: as linhas não entram 75 mm na alvenaria', () => {
    const m = cena();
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
      />,
    );
    // O canvas ajusta a vista ao desenho: a escala sai da largura entre as faces (200 mm). Do topo (y = 6000) à face da
    // parede atravessada (y = 3075) são 2925 mm; até o eixo dela (y = 3000), 3000 — que é onde as linhas paravam.
    const pts = chamadas
      .filter((c) => c.cor === COR_GUARDA_CORPO && (c.metodo === 'moveTo' || c.metodo === 'lineTo'))
      .map((c) => ({ x: Number(c.args[0]), y: Number(c.args[1]) }));
    expect(pts.length).toBeGreaterThan(0);
    const vao = (v: number[]) => Math.max(...v) - Math.min(...v);
    const pxPorMm = vao(pts.map((p) => p.x)) / 200;
    expect(vao(pts.map((p) => p.y)) / pxPorMm).toBeCloseTo(2925, 0);
  });
});
