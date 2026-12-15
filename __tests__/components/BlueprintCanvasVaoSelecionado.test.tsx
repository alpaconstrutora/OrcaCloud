// @vitest-environment jsdom
/**
 * O VÃO SE VÊ (15/12/2026, pedido do usuário na tela Ambientes): *"não consigo selecionar o vão, não mostra o vão
 * selecionado"*. O vão livre selecionado só pintava os dois batentes de vermelho — num vão de 1 m na planta inteira,
 * invisível. Agora a abertura selecionada ganha o miolo pintado e contornado; e quem passa `aberturasEmDestaque`
 * (a ferramenta "Excluir vão") vê em âmbar todos os vãos que dá para clicar. Contexto 2D falso por Proxy que grava
 * cada `fill`/`stroke` com a cor do momento (molde: `BlueprintCanvasParedesPropostas.test.tsx`).
 */
import React from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BlueprintCanvas, { COR_ABERTURA_EM_DESTAQUE, COR_ABERTURA_SELECIONADA } from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel } from '../../utils/blueprintKernel';

function comVao(): { m: BlueprintModel; vao: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const lv = m.levels[0].id;
  m = applyBatch(m, [{ type: 'AddWall', levelId: lv, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 }]).model;
  m = applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind: 'passage', offsetMm: 1500, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
  return { m, vao: m.openings[0].id };
}

describe('BlueprintCanvas · o vão selecionado e os vãos em destaque se veem', () => {
  type Pintura = { metodo: 'fill' | 'stroke'; cor: unknown };
  let pinturas: Pintura[] = [];
  const original = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    pinturas = [];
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
        return () => {
          if (prop === 'fill') pinturas.push({ metodo: 'fill', cor: alvo.fillStyle });
          if (prop === 'stroke') pinturas.push({ metodo: 'stroke', cor: alvo.strokeStyle });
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
  const pintou = (metodo: 'fill' | 'stroke', cor: string) => pinturas.some((p) => p.metodo === metodo && p.cor === cor);

  it('vão livre selecionado: o miolo é pintado e contornado na cor da seleção (não só os batentes)', () => {
    const { m, vao } = comVao();
    desenhar(m);
    expect(pintou('fill', COR_ABERTURA_SELECIONADA.fundo)).toBe(false);
    pinturas = [];
    desenhar(m, { selectedIds: [vao] });
    expect(pintou('fill', COR_ABERTURA_SELECIONADA.fundo)).toBe(true);
    expect(pintou('stroke', COR_ABERTURA_SELECIONADA.contorno)).toBe(true);
  });

  it('aberturasEmDestaque: os vãos clicáveis aparecem em âmbar; sem a prop, nada', () => {
    const { m, vao } = comVao();
    desenhar(m);
    expect(pintou('fill', COR_ABERTURA_EM_DESTAQUE.fundo)).toBe(false);
    pinturas = [];
    desenhar(m, { aberturasEmDestaque: new Set([vao]) });
    expect(pintou('fill', COR_ABERTURA_EM_DESTAQUE.fundo)).toBe(true);
    expect(pintou('stroke', COR_ABERTURA_EM_DESTAQUE.contorno)).toBe(true);
  });

  it('selecionado vence o destaque: o vão marcado fica vermelho, não âmbar', () => {
    const { m, vao } = comVao();
    desenhar(m, { selectedIds: [vao], aberturasEmDestaque: new Set([vao]) });
    expect(pintou('fill', COR_ABERTURA_SELECIONADA.fundo)).toBe(true);
    expect(pintou('fill', COR_ABERTURA_EM_DESTAQUE.fundo)).toBe(false);
  });
});
