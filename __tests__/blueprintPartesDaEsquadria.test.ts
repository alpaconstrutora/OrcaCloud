/**
 * PARTES DA ESQUADRIA — uma geometria para o 3D e para a medida do orçamento (frente 3a, 09/12/2026).
 *
 * O orçamento mede marco, folha, vidro e travessa pelos MESMOS retângulos que o 3D desenha (`retangulosDasPartes`) —
 * a medida não pode discordar do que se vê. O pano de cada folha decide folha × vidro (`panoDaFolha`): "Esquadrias de
 * correr sem parte fixa e todos de vidro" (usuário). Sem folhas desenhadas, nada a medir.
 */
import { describe, expect, it } from 'vitest';
import { pecas3dDasFolhas } from '../utils/blueprintFolhas';
import { medidasDasPartes } from '../utils/blueprintPartesDaEsquadria';
import type { ConfiguracaoDaEsquadria, Opening } from '../utils/blueprintKernel';

const PAREDE = { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thicknessMm: 150 };
const abertura = (kind: Opening['kind'], widthMm: number, heightMm: number, sillMm: number, configuracao?: ConfiguracaoDaEsquadria) => ({
  kind,
  offsetMm: 500,
  widthMm,
  heightMm,
  sillMm,
  hingeAtStart: true,
  swingReversed: false,
  ...(configuracao ? { configuracao } : {}),
});

describe('medidas das partes da esquadria', () => {
  it('porta de abrir 80 × 210 de 1 folha: marco em metros (batentes + verga), folha cega em m²', () => {
    const m = medidasDasPartes(abertura('door', 800, 2100, 0, { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] }), 150);
    expect(m.CAIXILHO.comprimentoM).toBeCloseTo(4.9, 6);
    expect(m.CAIXILHO.unidades).toBe(1);
    expect(m.FOLHA.areaM2).toBeCloseTo(1.435, 6);
    expect(m.FOLHA.unidades).toBe(1);
    expect(m.VIDRO).toEqual({ comprimentoM: 0, areaM2: 0, unidades: 0 });
    expect(m.TRAVESSA).toEqual({ comprimentoM: 0, areaM2: 0, unidades: 0 });
  });

  it('a mesma porta com o pano declarado vidro: a área passa da folha para o vidro', () => {
    const m = medidasDasPartes(abertura('door', 800, 2100, 0, { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100, pano: 'VIDRO' }] }), 150);
    expect(m.FOLHA.areaM2).toBe(0);
    expect(m.VIDRO.areaM2).toBeCloseTo(1.435, 6);
    expect(m.VIDRO.unidades).toBe(1);
  });

  it('porta de correr de 2 folhas sem pano declarado: as duas são vidro', () => {
    const m = medidasDasPartes(abertura('sliding', 2000, 2100, 0, { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] }), 150);
    expect(m.VIDRO.unidades).toBe(2);
    expect(m.VIDRO.areaM2).toBeGreaterThan(3.5);
    expect(m.FOLHA.unidades).toBe(0);
  });

  it('janela de 2 folhas com bandeira: a travessa mede a largura; vidro em 3 panos', () => {
    const m = medidasDasPartes(
      abertura('window', 1200, 1500, 900, { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }], bandeira: { alturaMm: 400, mecanismo: 'BASCULANTE' } }),
      150,
    );
    expect(m.TRAVESSA.comprimentoM).toBeCloseTo(1.2, 6);
    expect(m.TRAVESSA.unidades).toBe(1);
    expect(m.VIDRO.unidades).toBe(3);
    expect(m.FOLHA.unidades).toBe(0);
  });

  it('sem folhas desenhadas: tudo zero (o orçamento avisa; não inventa folha)', () => {
    const m = medidasDasPartes(abertura('door', 800, 2100, 0), 150);
    for (const p of ['CAIXILHO', 'FOLHA', 'VIDRO', 'TRAVESSA'] as const) expect(m[p]).toEqual({ comprimentoM: 0, areaM2: 0, unidades: 0 });
  });

  it('o 3D e a medida saem da mesma geometria: a área das peças de vidro do 3D é a do vidro medido', () => {
    const o = abertura('door', 800, 2100, 0, { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100, pano: 'VIDRO' }] });
    const pecas = pecas3dDasFolhas(o, PAREDE);
    expect(pecas.some((p) => p.material === 'VIDRO')).toBe(true);
    expect(pecas.some((p) => p.material === 'FOLHA')).toBe(false);
    const area = pecas.filter((p) => p.material === 'VIDRO').reduce((s, p) => s + (p.comprimentoMm * p.alturaMm) / 1e6, 0);
    expect(area).toBeCloseTo(medidasDasPartes(o, 150).VIDRO.areaM2, 6);
  });
});
