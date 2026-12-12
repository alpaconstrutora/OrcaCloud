/**
 * ORÇAMENTO DAS PARTES DA ESQUADRIA — frente 3a "material por parte" (09/12/2026).
 *
 * Pedido: "comece pelo orçamento (o código do material de cada parte)". Decisão (b): a linha do item do MODELO
 * (`gerarLancamentosDeEsquadrias`) continua, e cada parte com código soma uma linha própria, medida pela mesma
 * geometria do 3D (`medidasDasPartes`). Dados sintéticos (repositório público).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { codigosDoQuantitativo, gerarLancamentosDasPartesDeEsquadria, gerarLancamentosDeEsquadrias, type ContextoGeracao } from '../utils/blueprintBudget';
import { medidasDasPartes } from '../utils/blueprintPartesDaEsquadria';
import type { SinapiItem } from '../types/budget';
import { SinapiType } from '../types/budget';

const CTX: ContextoGeracao = { studyId: 'st1', studyName: 'Casa teste', snapshotId: 'sn1', snapshotHash: 'abcdef0123456789', revision: 3 };
const item = (code: string, unit: string): SinapiItem => ({ code, description: `Item ${code}`, unit, price: 10, type: SinapiType.COMPOSITION, category: 'Material' });
const itens = (...xs: SinapiItem[]) => new Map(xs.map((x) => [x.code, x]));

function parede(): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return applyCommand(n, { type: 'AddWall', levelId: n.levels[0].id, a: point(0, 0), b: point(8000, 0), thicknessMm: 150, heightMm: 2800 }).model;
}
const MATERIAIS = { VIDRO: 'VID-6', CAIXILHO: 'PERF-AL', FOLHA: 'FOLHA-MAD' };
const correr = (w: BlueprintModel, offsetMm: number, extra: Partial<Extract<Command, { type: 'AddOpening' }>> = {}): Command => ({
  type: 'AddOpening',
  wallId: w.walls[0].id,
  kind: 'sliding',
  offsetMm,
  widthMm: 2000,
  heightMm: 2100,
  sillMm: 0,
  esquadria: { nome: 'P2', itemCode: 'PORTA-P2', descricao: 'Porta de correr', materiais: MATERIAIS },
  configuracao: { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] },
  ...extra,
});
const duasP2 = () => {
  const w = parede();
  return applyBatch(w, [correr(w, 500), correr(w, 4000)]).model;
};

describe('orçamento das partes da esquadria', () => {
  it('duas P2 de correr: uma linha de vidro (m², 2 × a área medida) e uma de marco (m); folha de medida zero não entra', () => {
    const m = duasP2();
    const r = gerarLancamentosDasPartesDeEsquadria(m, itens(item('VID-6', 'm²'), item('PERF-AL', 'm'), item('FOLHA-MAD', 'un')), CTX);
    const vidro = r.entries.find((e) => e.sinapiItem.code === 'VID-6');
    const areaDeUma = medidasDasPartes(m.openings[0], 150).VIDRO.areaM2;
    expect(vidro?.quantity).toBeCloseTo(2 * areaDeUma, 6);
    expect(vidro?.id).toBe('bp:st1:esquadria-parte:VIDRO:VID-6');
    expect(vidro?.group).toBe('Esquadrias — partes');
    expect(vidro?.notes).toMatch(/P2 × 2/);
    const marco = r.entries.find((e) => e.sinapiItem.code === 'PERF-AL');
    expect(marco?.quantity).toBeCloseTo(2 * medidasDasPartes(m.openings[0], 150).CAIXILHO.comprimentoM, 6);
    expect(r.entries.some((e) => e.sinapiItem.code === 'FOLHA-MAD')).toBe(false);
    expect(r.divergencias.filter((d) => d.itemCode === 'FOLHA-MAD')).toEqual([]);
  });

  it('pequenos adiados (3c): com equivalência, a memória das partes e a do modelo gravam a quantidade convertida', () => {
    const m = duasP2();
    const eqs = new Map([
      ['VID-6', [{ itemCode: 'VID-6', unidadeBase: 'CX', unidade: 'M2', fator: 0.25 }]],
      ['PORTA-P2', [{ itemCode: 'PORTA-P2', unidadeBase: 'KG', unidade: 'UN', fator: 12 }]],
    ]);
    const partes = gerarLancamentosDasPartesDeEsquadria(m, itens(item('VID-6', 'CX'), item('PERF-AL', 'm')), CTX, eqs);
    const vidro = partes.entries.find((e) => e.sinapiItem.code === 'VID-6')!;
    expect(vidro.calculationMemory!.result).toBeCloseTo(vidro.quantity, 6);
    expect(vidro.calculationMemory!.variables).toMatchObject({ fator: 0.25 });
    const modelo = gerarLancamentosDeEsquadrias(computeQuantities(m), itens(item('PORTA-P2', 'KG')), CTX, eqs);
    expect(modelo.entries[0].quantity).toBe(24);
    expect(modelo.entries[0].calculationMemory!.result).toBe(24);
  });

  it('item do vidro em kg: divergência que diz a parte e o código, e nenhuma linha', () => {
    const r = gerarLancamentosDasPartesDeEsquadria(duasP2(), itens(item('VID-6', 'kg'), item('PERF-AL', 'm'), item('FOLHA-MAD', 'un')), CTX);
    expect(r.entries.some((e) => e.sinapiItem.code === 'VID-6')).toBe(false);
    const d = r.divergencias.find((x) => x.itemCode === 'VID-6');
    expect(d?.motivo).toMatch(/VIDRO|vidro/);
    expect(d?.motivo).toMatch(/VID-6/);
  });

  it('código fora do catálogo: divergência "não encontrado"', () => {
    const r = gerarLancamentosDasPartesDeEsquadria(duasP2(), itens(item('PERF-AL', 'm'), item('FOLHA-MAD', 'un')), CTX);
    expect(r.divergencias.find((x) => x.itemCode === 'VID-6')?.motivo).toMatch(/não encontrado/);
  });

  it('peça com materiais e sem folhas desenhadas: divergência com a contagem, e nenhuma linha', () => {
    const w = parede();
    const m = applyBatch(w, [correr(w, 500, { configuracao: undefined }), correr(w, 4000, { configuracao: undefined })]).model;
    const r = gerarLancamentosDasPartesDeEsquadria(m, itens(item('VID-6', 'm²'), item('PERF-AL', 'm'), item('FOLHA-MAD', 'un')), CTX);
    expect(r.entries).toEqual([]);
    expect(r.divergencias.some((d) => /sem folhas desenhadas/.test(d.motivo) && /2/.test(d.motivo))).toBe(true);
  });

  it('peça a demolir não entra', () => {
    const m0 = duasP2();
    const m = applyCommand(m0, { type: 'SetFase', ids: m0.openings.map((o) => o.id), fase: 'DEMOLIR' }).model;
    const r = gerarLancamentosDasPartesDeEsquadria(m, itens(item('VID-6', 'm²'), item('PERF-AL', 'm'), item('FOLHA-MAD', 'un')), CTX);
    expect(r.entries).toEqual([]);
    expect(r.divergencias).toEqual([]);
  });

  it('os códigos das partes entram na busca do catálogo', () => {
    const codigos = codigosDoQuantitativo(computeQuantities(duasP2()));
    expect(codigos).toEqual(expect.arrayContaining(['VID-6', 'PERF-AL', 'FOLHA-MAD', 'PORTA-P2']));
  });

  it('decisão (b): a linha do item do modelo continua — as partes SOMAM', () => {
    const r = gerarLancamentosDeEsquadrias(computeQuantities(duasP2()), itens(item('PORTA-P2', 'un')), CTX);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBe(2);
  });
});
