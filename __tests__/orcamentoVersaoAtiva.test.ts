import { describe, it, expect } from 'vitest';
import { espelharNaVersaoAtiva } from '../utils/orcamentoVersaoAtiva';
import type { BudgetEntry, ProjectSettings } from '../types';

const linha = (id: string, quantity: number): BudgetEntry =>
  ({ id, quantity, phase: '', group: 'G', sinapiItem: { code: 'X', description: 'x', unit: 'M2', price: 1, type: 'COMPOSICAO', category: 'c' } }) as unknown as BudgetEntry;

describe('espelharNaVersaoAtiva', () => {
  it('copia os itens para a versão ativa e só para ela', () => {
    const settings = {
      activeVersionId: 'v2',
      versions: [
        { id: 'v1', item: 1, date: 'd', description: 'a', budget: [linha('a', 1)], settings: {} },
        { id: 'v2', item: 2, date: 'd', description: 'b', budget: [linha('a', 1)], settings: {} },
      ],
    } as unknown as ProjectSettings;
    const budget = [linha('a', 1), linha('bp:e:m:total', 7)];

    const r = espelharNaVersaoAtiva(settings, budget);

    expect(r.versions![1].budget).toEqual(budget);
    expect(r.versions![1].budget).not.toBe(budget); // cópia, não referência
    expect(r.versions![0].budget).toEqual([linha('a', 1)]);
  });

  it('sem versão ativa devolve os settings como vieram', () => {
    const settings = { versions: [] } as unknown as ProjectSettings;
    expect(espelharNaVersaoAtiva(settings, [linha('a', 1)])).toBe(settings);
    const semVersoes = { activeVersionId: 'v1' } as unknown as ProjectSettings;
    expect(espelharNaVersaoAtiva(semVersoes, [linha('a', 1)])).toBe(semVersoes);
  });
});
