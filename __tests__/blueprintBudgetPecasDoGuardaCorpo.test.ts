/**
 * Guarda-corpo por peças (10/12/2026): o orçamento POR PEÇA — uma linha por (arranjo, código de material), somando
 * todos os guarda-corpos com lista; a unidade do item decide m, m² ou un. Soma à linha do item do guarda-corpo, não a
 * substitui. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type PecaDoGuardaCorpo } from '../utils/blueprintKernel';
import { codigosDasPecasDeGuardaCorpo, gerarLancamentosDasPecasDeGuardaCorpo, gerarLancamentosDeGuardaCorpos, GRUPO_DAS_PECAS_DO_GUARDA_CORPO, type ContextoGeracao } from '../utils/blueprintBudget';
import type { SinapiItem } from '../types/budget';
import { SinapiType } from '../types/budget';

const CTX: ContextoGeracao = { studyId: 'st1', studyName: 'Casa teste', snapshotId: 'sn1', snapshotHash: 'abcdef0123456789', revision: 3 };
const item = (code: string, unit: string): SinapiItem => ({ code, description: `Item ${code}`, unit, price: 10, type: SinapiType.COMPOSITION, category: 'Material' });
const itens = (...xs: SinapiItem[]) => new Map(xs.map((x) => [x.code, x]));

const MONTANTE: PecaDoGuardaCorpo = { id: 'p1', nome: 'Montante', arranjo: 'REPETIDA', de: { ref: 'PISO', mm: 0 }, ate: { ref: 'TOPO', mm: 50 }, larguraMm: 50, comprimentoMm: 50, espacamentoMm: 1500, material: 'MT-1' };
const VIDRO: PecaDoGuardaCorpo = { id: 'p2', nome: 'Vidro', arranjo: 'PAINEL', de: { ref: 'PISO', mm: 100 }, ate: { ref: 'TOPO', mm: 40 }, larguraMm: 10, material: 'VD-1' };
const CORRIMAO: PecaDoGuardaCorpo = { id: 'p3', nome: 'Corrimão', arranjo: 'CONTINUA', de: { ref: 'TOPO', mm: 40 }, ate: { ref: 'TOPO', mm: 0 }, larguraMm: 50, material: 'AL-1' };

function desenho(...guardas: { pontos: [number, number][]; pecas?: PecaDoGuardaCorpo[]; alturaMm?: number; itemCode?: string }[]): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return applyBatch(
    n,
    guardas.map((g) => ({ type: 'AddGuardaCorpo' as const, levelId: n.levels[0].id, tipo: 'GUARDA_CORPO' as const, pontos: g.pontos.map(([x, y]) => point(x, y)), alturaMm: g.alturaMm ?? 1100, itemCode: g.itemCode ?? '', ...(g.pecas ? { pecas: g.pecas } : {}) })),
  ).model;
}

describe('orçamento das peças do guarda-corpo', () => {
  it('gradil de 3 m com montante a cada 1,5 m (item em un): uma linha de 3 un', () => {
    const r = gerarLancamentosDasPecasDeGuardaCorpo(desenho({ pontos: [[0, 0], [3000, 0]], pecas: [MONTANTE] }), itens(item('MT-1', 'un')), CTX);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ id: 'bp:st1:guarda-corpo-peca:REPETIDA:MT-1', quantity: 3, group: GRUPO_DAS_PECAS_DO_GUARDA_CORPO });
    expect(GRUPO_DAS_PECAS_DO_GUARDA_CORPO).toBe('Guarda-corpos — peças');
  });

  it('painel de vidro (item em m²) de 0,10 a 1,06 m em 3 m: 2,88 m²', () => {
    const r = gerarLancamentosDasPecasDeGuardaCorpo(desenho({ pontos: [[0, 0], [3000, 0]], pecas: [VIDRO] }), itens(item('VD-1', 'm²')), CTX);
    expect(r.entries[0].quantity).toBeCloseTo(2.88, 9);
  });

  it('corrimão (item em m) em dois guarda-corpos: uma linha só, somando os comprimentos', () => {
    const m = desenho({ pontos: [[0, 0], [3000, 0]], pecas: [CORRIMAO] }, { pontos: [[0, 5000], [2000, 5000]], pecas: [CORRIMAO] });
    const r = gerarLancamentosDasPecasDeGuardaCorpo(m, itens(item('AL-1', 'm')), CTX);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBeCloseTo(5, 9);
  });

  it('item numa unidade que o arranjo não aceita: divergência, nenhuma linha', () => {
    const r = gerarLancamentosDasPecasDeGuardaCorpo(desenho({ pontos: [[0, 0], [3000, 0]], pecas: [MONTANTE] }), itens(item('MT-1', 'm²')), CTX);
    expect(r.entries).toEqual([]);
    expect(r.divergencias[0].motivo).toMatch(/Montante|repetida/i);
  });

  it('código fora do catálogo: divergência "não encontrado no catálogo"', () => {
    const r = gerarLancamentosDasPecasDeGuardaCorpo(desenho({ pontos: [[0, 0], [3000, 0]], pecas: [VIDRO] }), itens(), CTX);
    expect(r.entries).toEqual([]);
    expect(r.divergencias[0].motivo).toMatch(/não encontrado no catálogo/);
  });

  it('peça sem material e peça sem tamanho não geram linha', () => {
    const semMaterial = { ...CORRIMAO, id: 'p9', material: undefined };
    const r = gerarLancamentosDasPecasDeGuardaCorpo(desenho({ pontos: [[0, 0], [3000, 0]], pecas: [semMaterial, VIDRO], alturaMm: 100 }), itens(item('AL-1', 'm'), item('VD-1', 'm²')), CTX);
    expect(r.entries).toEqual([]);
    expect(r.divergencias).toEqual([]);
  });

  it('sem lista: nenhuma linha, e a linha do item do guarda-corpo é a mesma com ou sem peças', () => {
    const sem = desenho({ pontos: [[0, 0], [3000, 0]], itemCode: 'GC-1' });
    const com = desenho({ pontos: [[0, 0], [3000, 0]], itemCode: 'GC-1', pecas: [CORRIMAO] });
    expect(gerarLancamentosDasPecasDeGuardaCorpo(sem, itens(item('AL-1', 'm')), CTX).entries).toEqual([]);
    const linha = (m: BlueprintModel) => gerarLancamentosDeGuardaCorpos(computeQuantities(m), itens(item('GC-1', 'm')), CTX).entries.map((e) => e.quantity);
    expect(linha(com)).toEqual(linha(sem));
  });

  it('códigos: os materiais das peças, sem repetir', () => {
    const m = desenho({ pontos: [[0, 0], [3000, 0]], pecas: [CORRIMAO, VIDRO] }, { pontos: [[0, 5000], [2000, 5000]], pecas: [CORRIMAO] });
    expect(codigosDasPecasDeGuardaCorpo(m).sort()).toEqual(['AL-1', 'VD-1']);
  });
});
