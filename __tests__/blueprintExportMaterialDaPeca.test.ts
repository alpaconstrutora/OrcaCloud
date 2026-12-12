/**
 * PDF DA PLANTA COM O MATERIAL DA PARTE (frente 3c, entrega 2, 11/12/2026): na humanizada, o fundo do móvel é a cor do
 * material do corpo (no papel, já sobre o branco); na técnica com mobiliário, a cor entra embaixo dos traços. Sem
 * biblioteca, o PDF de hoje. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel, point, type BlueprintModel } from '../utils/blueprintKernel';
import { DesenhistaDeProva, PAPEIS, desenharPlanta, enquadrar } from '../utils/blueprintExport';
import type { Material } from '../utils/blueprintMateriais';

const material = (codigo: string, cor: string, opacidadePct?: number): Material => ({
  id: codigo, organizationId: 'o1', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'un', custo: 0, fabricante: null, densidadeKgM3: null,
  condutividadeWmK: null, cor, funcao: null, espessuraPadraoMm: null, propriedades: opacidadePct ? { opacidadePct } : {}, active: true, createdAt: '', updatedAt: '',
});
const POR_CODIGO = new Map([['ZZ-MAD', material('ZZ-MAD', '#ff00ff', 50)]]);

function casa(): BlueprintModel {
  const m0 = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }]).model;
  const t = m0.levels[0].id;
  return applyBatch(m0, [
    { type: 'AddWall', levelId: t, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddWall', levelId: t, a: point(4000, 0), b: point(4000, 3000), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddWall', levelId: t, a: point(4000, 3000), b: point(0, 3000), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddWall', levelId: t, a: point(0, 3000), b: point(0, 0), thicknessMm: 150, heightMm: 2800 },
    { type: 'AddComponente', levelId: t, tipoId: 'MESA_JANTAR', at: point(2000, 1500), materiais: { CORPO: 'ZZ-MAD' } },
  ]).model;
}

const poligonos = (humanizada: boolean, porCodigo?: ReadonlyMap<string, Material>) => {
  const m = casa();
  const papel = PAPEIS[1];
  const opcoes = { denominador: 50, papel, titulo: 'Casa', revisao: 1, hash: 'abcdef0123456789abcd', aviso: '', cotas: false, humanizada, mobiliario: true, materiaisPorCodigo: porCodigo } as unknown as Parameters<typeof desenharPlanta>[2];
  const d = new DesenhistaDeProva();
  desenharPlanta(d, m, opcoes, enquadrar(m, 50, papel, false));
  return d.chamadas.map((c, i) => ({ i, tipo: c.tipo, cor: c.tipo === 'poligono' ? (c.args[1] as string) : null }));
};

describe('PDF da planta com o material da parte', () => {
  // #ff00ff a 50% sobre o branco = #ff80ff.
  it('humanizada: o fundo do móvel é a cor do material no papel', () => {
    expect(poligonos(true, POR_CODIGO).some((c) => c.cor === '#ff80ff')).toBe(true);
  });

  it('técnica com mobiliário: a cor entra antes (embaixo) dos traços do símbolo', () => {
    const q = poligonos(false, POR_CODIGO);
    const fundo = q.findIndex((c) => c.cor === '#ff80ff');
    expect(fundo).toBeGreaterThan(-1);
    expect(q.slice(fundo + 1).some((c) => c.tipo === 'linha')).toBe(true);
  });

  it('sem biblioteca: o PDF de hoje (Review Focus 1)', () => {
    expect(poligonos(true).some((c) => c.cor === '#ff80ff')).toBe(false);
    expect(poligonos(false).some((c) => c.cor === '#ff80ff')).toBe(false);
  });
});
