/**
 * MÓVEL E LOUÇA NO ORÇAMENTO (frente 3c, 11/12/2026): as peças com `itemCode`, agrupadas por código, viram uma linha em
 * UN (a contagem de peças). Item fora do catálogo ou cotado em outra unidade é divergência. Só o que é NOVO conta; o
 * pai de conjunto não conta (contam os filhos). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { codigosDosComponentes, gerarLancamentosDeComponentes, GRUPO_DOS_COMPONENTES, type ContextoGeracao } from '../utils/blueprintBudget';
import type { SinapiItem } from '../types/budget';
import { SinapiType } from '../types/budget';

const CTX: ContextoGeracao = { studyId: 'st1', studyName: 'Casa teste', snapshotId: 'sn1', snapshotHash: 'abcdef0123456789', revision: 3 };
const item = (code: string, unit: string): SinapiItem => ({ code, description: `Item ${code}`, unit, price: 10, type: SinapiType.COMPOSITION, category: 'Material' });
const itens = (...xs: SinapiItem[]) => new Map(xs.map((x) => [x.code, x]));

function desenho(extra: (t: string) => Command[] = () => []): BlueprintModel {
  const n = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = n.levels[0].id;
  return applyBatch(n, [
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(0, 0), itemCode: 'X', modelo: 'Vaso R · 40' },
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(2000, 0), itemCode: 'X', modelo: 'Vaso R · 40' },
    { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: point(4000, 0), itemCode: 'X' },
    { type: 'AddComponente', levelId: t, tipoId: 'LAVATORIO', at: point(6000, 0) },
    ...extra(t),
  ]).model;
}

describe('gerarLancamentosDeComponentes', () => {
  it('3 vasos NOVO com o item X: uma linha de 3 UN no grupo dos móveis', () => {
    const r = gerarLancamentosDeComponentes(desenho(), itens(item('X', 'UN')), CTX);
    expect(r.divergencias).toEqual([]);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ id: 'bp:st1:componente:X', quantity: 3, group: GRUPO_DOS_COMPONENTES });
    expect(GRUPO_DOS_COMPONENTES).toBe('Móveis, louças e equipamentos');
    expect(r.entries[0].notes).toMatch(/Vaso R · 40/);
    expect(codigosDosComponentes(desenho())).toEqual(['X']);
  });

  it('pequenos adiados: com equivalência de unidade, a memória grava a quantidade convertida e o fator', () => {
    const eqs = new Map([['X', [{ itemCode: 'X', unidadeBase: 'CX', unidade: 'UN', fator: 0.5 }]]]);
    const r = gerarLancamentosDeComponentes(desenho(), itens(item('X', 'CX')), CTX, eqs);
    expect(r.entries[0].quantity).toBe(1.5);
    expect(r.entries[0].calculationMemory).toMatchObject({ result: 1.5, variables: { unidades: 3, fator: 0.5 } });
    expect(r.entries[0].calculationMemory!.formula).toMatch(/× fator/);
  });

  it('Review Focus 4: item cotado em m² → divergência e nenhuma linha', () => {
    const r = gerarLancamentosDeComponentes(desenho(), itens(item('X', 'm²')), CTX);
    expect(r.entries).toEqual([]);
    expect(r.divergencias).toHaveLength(1);
    expect(r.divergencias[0]).toMatchObject({ itemCode: 'X', medida: 'COMPONENTE' });
  });

  it('Review Focus 4: código fora do catálogo → divergência', () => {
    const r = gerarLancamentosDeComponentes(desenho(), itens(), CTX);
    expect(r.entries).toEqual([]);
    expect(r.divergencias[0].motivo).toMatch(/não encontrado/);
  });

  it('Review Focus 4: peça existente ou demolida não conta; pai de conjunto com item não conta', () => {
    let m = desenho((t) => [{ type: 'AddConjunto', levelId: t, tipoId: 'CONJUNTO_BANHEIRO', at: point(0, 6000) }]);
    const [a, b] = m.componentes!;
    m = applyBatch(m, [
      { type: 'SetFase', ids: [a.id], fase: 'EXISTENTE' },
      { type: 'SetFase', ids: [b.id], fase: 'DEMOLIR' },
    ]).model;
    const pai = m.componentes!.find((c) => c.tipoId === 'CONJUNTO_BANHEIRO')!;
    m = applyCommand(m, { type: 'SetComponenteProps', componenteId: pai.id, itemCode: 'X' }).model;
    const r = gerarLancamentosDeComponentes(m, itens(item('X', 'UN')), CTX);
    expect(r.entries[0].quantity).toBe(1);
  });
});
