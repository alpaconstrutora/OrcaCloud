/**
 * Frente 3a, aparência — revisão final (10/12/2026): pintar as partes na tela NÃO pode vazar o traço para quem
 * desenha depois (o símbolo das folhas herdava o contorno escuro e saía diferente do PDF).
 */
import { describe, expect, it } from 'vitest';
import { pintarPartesNaTela } from '../utils/blueprintPinturaNaTela';
import type { PinturaDaParte, PinturaNaVista } from '../utils/blueprintAparenciaDaParte';

function ctxFalso() {
  const estado = { strokeStyle: '#475569', fillStyle: '#ffffff', lineWidth: 1.25 };
  const pilha: (typeof estado)[] = [];
  const ctx = {
    get strokeStyle() { return estado.strokeStyle; },
    set strokeStyle(v: string) { estado.strokeStyle = v; },
    get fillStyle() { return estado.fillStyle; },
    set fillStyle(v: string) { estado.fillStyle = v; },
    get lineWidth() { return estado.lineWidth; },
    set lineWidth(v: number) { estado.lineWidth = v; },
    save() { pilha.push({ ...estado }); },
    restore() { Object.assign(estado, pilha.pop()); },
    fillRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

const parte: PinturaDaParte = { parte: 'VIDRO', uMin: 0, uMax: 10, vMin: 0, vMax: 10, preenchimento: '#00ff00', linhas: [{ a: { x: 0, y: 0 }, b: { x: 10, y: 10 } }] as PinturaDaParte['linhas'], contorno: true };

describe('pintarPartesNaTela', () => {
  it('devolve o traço e o preenchimento como estavam', () => {
    const ctx = ctxFalso();
    pintarPartesNaTela(ctx, [parte], (uMin, uMax, vMin, vMax) => ({ x: uMin, y: vMin, w: uMax - uMin, h: vMax - vMin }), (p) => p);
    expect(ctx.strokeStyle).toBe('#475569');
    expect(ctx.lineWidth).toBe(1.25);
    expect(ctx.fillStyle).toBe('#ffffff');
  });
});

describe('pintarPartesNaTela · pintura genérica (guarda-corpo, entrega 2)', () => {
  it('aceita uma pintura sem `parte` e devolve o traço como estava', () => {
    const ctx = ctxFalso();
    const generica: PinturaNaVista = { uMin: 0, uMax: 10, vMin: 0, vMax: 10, preenchimento: null, linhas: [], contorno: true };
    pintarPartesNaTela(ctx, [generica], (uMin, uMax, vMin, vMax) => ({ x: uMin, y: vMin, w: uMax - uMin, h: vMax - vMin }), (p) => p);
    expect(ctx.strokeStyle).toBe('#475569');
    expect(ctx.lineWidth).toBe(1.25);
  });
});
