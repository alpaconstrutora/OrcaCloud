// @vitest-environment jsdom
/**
 * PLANTA PINTADA PELO MATERIAL DA PARTE (frente 3c, entrega 2, 11/12/2026): o componente com material no corpo e a
 * escada com material no degrau enchem o contorno com a cor do material, e os traços continuam por cima. Sem
 * biblioteca, o desenho de hoje. Contexto 2D falso por Proxy que grava as chamadas e o `fillStyle` de cada uma (molde:
 * `BlueprintCanvasGuardaCorpoNaParede.test.tsx`). Dados sintéticos.
 */
import React from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import BlueprintCanvas from '../../components/blueprint/BlueprintCanvas';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel } from '../../utils/blueprintKernel';
import type { Material } from '../../utils/blueprintMateriais';

const material = (codigo: string, cor: string): Material => ({
  id: codigo, organizationId: 'o1', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'un', custo: 0, fabricante: null, densidadeKgM3: null,
  condutividadeWmK: null, cor, funcao: null, espessuraPadraoMm: null, propriedades: {}, active: true, createdAt: '', updatedAt: '',
});
const POR_CODIGO = new Map([['ZZ-LOU', material('ZZ-LOU', '#ff00ff')], ['ZZ-GR', material('ZZ-GR', '#00ffaa')]]);

function cena(): BlueprintModel {
  const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const m = applyCommand(m0, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  return applyBatch(m, [
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), materiais: { CORPO: 'ZZ-LOU' } },
    { type: 'AddEscada', levelId: t, pontos: [point(0, 2000), point(4500, 2000)], larguraMm: 1200, alvoEspelhoMm: 175, materiais: { DEGRAU: 'ZZ-GR' } },
  ]).model;
}

describe('BlueprintCanvas · planta pintada pelo material', () => {
  type Chamada = { metodo: string; args: unknown[]; fundo: unknown };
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
          chamadas.push({ metodo: String(prop), args, fundo: alvo.fillStyle });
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

  const desenhar = (porCodigo?: ReadonlyMap<string, Material>, selecionar = false) => {
    const m = cena();
    render(
      <BlueprintCanvas
        model={m}
        tool="selecionar"
        levelId={m.levels[0].id}
        selectedIds={selecionar ? [m.componentes![0].id] : []}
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
        componentes={m.componentes}
        materiaisPorCodigo={porCodigo}
      />,
    );
    return chamadas.slice(chamadas.map((c) => c.metodo).lastIndexOf('clearRect'));
  };

  it('o vaso e a escada enchem o contorno com a cor do material; os traços vêm depois', () => {
    const q = desenhar(POR_CODIGO);
    const doVaso = q.findIndex((c) => c.metodo === 'fill' && c.fundo === '#ff00ff');
    const daEscada = q.findIndex((c) => c.metodo === 'fill' && c.fundo === '#00ffaa');
    expect(doVaso).toBeGreaterThan(-1);
    expect(daEscada).toBeGreaterThan(-1);
    expect(q.slice(doVaso + 1).some((c) => c.metodo === 'stroke')).toBe(true);
  });

  it('vaso SELECIONADO com hachura: a caixa da seleção é riscada antes da hachura (revisão final, achado 2)', () => {
    const comHachura = new Map(POR_CODIGO);
    comHachura.set('ZZ-LOU', { ...material('ZZ-LOU', '#ff00ff'), propriedades: { hachura: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 0 } } });
    const q = desenhar(comHachura, true);
    const doVaso = q.findIndex((c) => c.metodo === 'fill' && c.fundo === '#ff00ff');
    expect(doVaso).toBeGreaterThan(-1);
    const depois = q.slice(doVaso + 1).map((c) => c.metodo);
    // O path corrente ainda é a caixa: o stroke dela vem antes de qualquer beginPath novo (o da hachura).
    expect(depois.indexOf('stroke')).toBeGreaterThan(-1);
    expect(depois.indexOf('stroke')).toBeLessThan(depois.indexOf('beginPath'));
  });

  it('sem biblioteca: nenhuma cor de material (o desenho de hoje — Review Focus 1)', () => {
    const q = desenhar(undefined);
    expect(q.some((c) => c.metodo === 'fill' && (c.fundo === '#ff00ff' || c.fundo === '#00ffaa'))).toBe(false);
  });
});
