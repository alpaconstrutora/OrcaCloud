/**
 * GUARDA-CORPO E MURO PELA CAMADA (02/12/2026): `trechosDasCamadas` lê a camada como as paredes — par
 * de faces vira eixo com a espessura medida —, e o traço sem par vira o elemento pela própria linha.
 */
import { describe, expect, it } from 'vitest';
import type { SegmentoDxf } from '../utils/dxfLeitor';
import { trechosDasCamadas } from '../utils/dxfParaKernel';

const seg = (camada: string, ax: number, ay: number, bx: number, by: number): SegmentoDxf =>
  ({ camada, a: { x: ax, y: ay }, b: { x: bx, y: by } }) as SegmentoDxf;
const GC = { espessuraMinMm: 20, espessuraMaxMm: 200 };

describe('trechosDasCamadas', () => {
  it('par de linhas a 40 mm vira um trecho pelo eixo, com a espessura', () => {
    const t = trechosDasCamadas([seg('GUARDA CORPO', 0, 0, 3000, 0), seg('GUARDA CORPO', 0, 40, 3000, 40)], ['GUARDA CORPO'], 1, GC);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ espessuraMm: 40, camada: 'GUARDA CORPO' });
    expect(t[0].a.y).toBe(20);
    expect(Math.abs(t[0].b.x - t[0].a.x)).toBe(3000);
  });

  it('linha simples (o muro do contorno do lote) vira trecho pela própria linha, sem espessura', () => {
    const t = trechosDasCamadas([seg('TOP - MURO', 0, 0, 20000, 0)], ['TOP - MURO'], 1, { espessuraMinMm: 50, espessuraMaxMm: 500 });
    expect(t).toEqual([{ a: { x: 0, y: 0 }, b: { x: 20000, y: 0 }, espessuraMm: null, camada: 'TOP - MURO' }]);
  });

  it('risco curto solto (tampa, batente) não vira elemento', () => {
    expect(trechosDasCamadas([seg('GUARDA CORPO', 0, 0, 200, 0)], ['GUARDA CORPO'], 1, GC)).toEqual([]);
  });

  it('só as camadas pedidas', () => {
    expect(trechosDasCamadas([seg('COTAS', 0, 0, 3000, 0)], ['GUARDA CORPO'], 1, GC)).toEqual([]);
  });

  it('em metro: a unidade do arquivo vira mm do kernel', () => {
    const t = trechosDasCamadas([seg('GUARDA CORPO', 0, 0, 3, 0), seg('GUARDA CORPO', 0, 0.04, 3, 0.04)], ['GUARDA CORPO'], 1000, GC);
    expect(t).toHaveLength(1);
    expect(t[0].espessuraMm).toBe(40);
  });
});
