/**
 * Frente 3a, aparência (10/12/2026): UMA função decide a aparência de cada parte da esquadria — tela, PDF e 3D chamam
 * a mesma. Código → material da biblioteca → cor, hachura, opacidade; sem material, o desenho de hoje.
 * Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  aparenciaDaParte,
  corDaPeca3d,
  NEUTRO_DE_CORTE,
  pinturasDasPartes,
} from '../utils/blueprintAparenciaDaParte';
import type { ParteNaVista } from '../utils/blueprintFolhas';
import { indicePorCodigo, type Material } from '../utils/blueprintMateriais';
import { LIMITE_DE_SEGMENTOS } from '../utils/blueprintPadroes';

const mat = (codigo: string, over: Partial<Material> = {}): Material => ({
  id: codigo,
  organizationId: 'org',
  codigo,
  nome: codigo,
  fonte: 'INTERNA',
  unidade: 'm²',
  custo: 0,
  fabricante: null,
  densidadeKgM3: null,
  condutividadeWmK: null,
  cor: null,
  funcao: null,
  espessuraPadraoMm: null,
  propriedades: {},
  active: true,
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  ...over,
});

const H = { padrao: 'DIAGONAL' as const, escalaPct: 100, rotacaoGraus: 0 };
const mapa = indicePorCodigo([
  mat('AL', { cor: '#ffffff', propriedades: { opacidadePct: 30 } }),
  mat('VD', { propriedades: { hachura: H } }),
  mat('VD-COR', { cor: '#00ff00' }),
  mat('INATIVO', { cor: '#123456', active: false }),
  mat('NADA'),
]);

const ret = (parte: ParteNaVista['parte'], uMin = 0, uMax = 1000, vMin = 0, vMax = 1000): ParteNaVista => ({ parte, uMin, uMax, vMin, vMax });

describe('aparenciaDaParte', () => {
  it('achou o material: os campos dele', () => {
    expect(aparenciaDaParte('CAIXILHO', 'AL', mapa)).toEqual({ cor: '#ffffff', hachura: null, opacidade: 0.3, doMaterial: true });
    expect(aparenciaDaParte('VIDRO', 'VD', mapa)).toEqual({ cor: null, hachura: H, opacidade: null, doMaterial: true });
  });

  it('sem código, código desconhecido ou sem biblioteca: nada do material', () => {
    const nada = { cor: null, hachura: null, opacidade: null, doMaterial: false };
    expect(aparenciaDaParte('VIDRO', undefined, mapa)).toEqual(nada);
    expect(aparenciaDaParte('VIDRO', 'NAO-EXISTE', mapa)).toEqual(nada);
    expect(aparenciaDaParte('VIDRO', 'AL', undefined)).toEqual(nada);
  });

  it('material INATIVO continua pintando (desativar não apaga a cor das peças)', () => {
    expect(aparenciaDaParte('FOLHA', 'INATIVO', mapa).cor).toBe('#123456');
  });
});

describe('pinturasDasPartes — FACHADA', () => {
  it('parte sem material (ou material sem cor e sem hachura) não é pintada', () => {
    expect(pinturasDasPartes([ret('VIDRO')], undefined, mapa, 'FACHADA')).toEqual([]);
    expect(pinturasDasPartes([ret('VIDRO')], { VIDRO: 'NADA' }, mapa, 'FACHADA')).toEqual([]);
  });

  it('só cor: preenchido, sem linhas, com contorno', () => {
    const [p] = pinturasDasPartes([ret('VIDRO')], { VIDRO: 'VD-COR' }, mapa, 'FACHADA');
    expect(p).toMatchObject({ parte: 'VIDRO', preenchimento: '#00ff00', linhas: [], contorno: true });
  });

  it('só hachura: sem preenchimento, linhas dentro do retângulo', () => {
    const [p] = pinturasDasPartes([ret('VIDRO', 100, 1100, 200, 2200)], { VIDRO: 'VD' }, mapa, 'FACHADA');
    expect(p.preenchimento).toBeNull();
    expect(p.linhas.length).toBeGreaterThan(0);
    for (const s of p.linhas) {
      for (const q of [s.a, s.b]) {
        expect(q.x).toBeGreaterThanOrEqual(100 - 1e-6);
        expect(q.x).toBeLessThanOrEqual(1100 + 1e-6);
        expect(q.y).toBeGreaterThanOrEqual(200 - 1e-6);
        expect(q.y).toBeLessThanOrEqual(2200 + 1e-6);
      }
    }
  });

  it('ordem de pintura: vidro, folha, travessa, marco — qualquer que seja a de entrada', () => {
    const codigos = { CAIXILHO: 'AL', TRAVESSA: 'AL', FOLHA: 'AL', VIDRO: 'VD-COR' } as const;
    const ordem = pinturasDasPartes([ret('CAIXILHO'), ret('TRAVESSA'), ret('VIDRO'), ret('FOLHA')], codigos, mapa, 'FACHADA').map((p) => p.parte);
    expect(ordem).toEqual(['VIDRO', 'FOLHA', 'TRAVESSA', 'CAIXILHO']);
  });

  it('hachura densa num vidro grande respeita o limite de segmentos', () => {
    const densa = indicePorCodigo([mat('DENSA', { propriedades: { hachura: { ...H, escalaPct: 10 } } })]);
    const [p] = pinturasDasPartes([ret('VIDRO', 0, 4000, 0, 3000)], { VIDRO: 'DENSA' }, densa, 'FACHADA');
    expect(p.linhas.length).toBeLessThanOrEqual(LIMITE_DE_SEGMENTOS);
  });
});

describe('pinturasDasPartes — CORTE', () => {
  it('parte sem material sai no neutro de corte', () => {
    const r = pinturasDasPartes([ret('CAIXILHO'), ret('VIDRO')], undefined, mapa, 'CORTE');
    expect(r.map((p) => [p.parte, p.preenchimento])).toEqual([
      ['VIDRO', NEUTRO_DE_CORTE.VIDRO],
      ['CAIXILHO', NEUTRO_DE_CORTE.CAIXILHO],
    ]);
    expect(r.every((p) => p.contorno)).toBe(true);
  });

  it('com material, a cor dele', () => {
    const [p] = pinturasDasPartes([ret('VIDRO')], { VIDRO: 'VD-COR' }, mapa, 'CORTE');
    expect(p.preenchimento).toBe('#00ff00');
  });
});

describe('corDaPeca3d', () => {
  const nada = aparenciaDaParte('VIDRO', undefined, undefined);
  it('sem material: as cores de hoje', () => {
    expect(corDaPeca3d('VIDRO', nada)).toEqual({ cor: '#bae6fd', opacidade: 0.4 });
    expect(corDaPeca3d('FOLHA', nada)).toEqual({ cor: '#a16207', opacidade: 1 });
    expect(corDaPeca3d('TRAVESSA', nada)).toEqual({ cor: '#0f172a', opacidade: 1 });
    expect(corDaPeca3d('CAIXILHO', nada)).toEqual({ cor: '#475569', opacidade: 1 });
  });

  it('com material: cor e opacidade dele; o que faltar, o de hoje', () => {
    expect(corDaPeca3d('CAIXILHO', aparenciaDaParte('CAIXILHO', 'AL', mapa))).toEqual({ cor: '#ffffff', opacidade: 0.3 });
    expect(corDaPeca3d('VIDRO', aparenciaDaParte('VIDRO', 'VD-COR', mapa))).toEqual({ cor: '#00ff00', opacidade: 0.4 });
  });
});
