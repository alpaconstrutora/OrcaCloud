/**
 * Local da linha do orçamento (F4 dos 5 níveis): texto, filtro e agrupar por torre/pavimento.
 * Dados sintéticos.
 */
import { describe, it, expect } from 'vitest';
import { SinapiType } from '../types';
import type { BudgetEntry } from '../types';
import { SEM_LOCAL, TODOS_OS_LOCAIS, blocosPorLocal, opcoesDoFiltroDeLocal, passaNoFiltroDeLocal, textoDoLocal } from '../utils/localDaLinha';

const linha = (id: string, location?: BudgetEntry['location']): BudgetEntry => ({
  id,
  sinapiItem: { code: `C${id}`, description: `Item ${id}`, unit: 'm2', price: 10, type: SinapiType.COMPOSITION, category: 'Serviço' },
  quantity: 1, group: 'G', phase: 'F', subPhase: 'S',
  ...(location ? { location } : {}),
});

describe('textoDoLocal', () => {
  it('junta as partes sem prefixo em dobro', () => {
    expect(textoDoLocal({ tower: 'Torre A', floor: 'Pavimento 1', unit: '101', room: 'Sala' })).toBe('Torre A / Pavimento 1 / Un. 101 / Amb. Sala');
    expect(textoDoLocal({ block: 'B', tower: 'A', floor: 'Térreo' })).toBe('Bloco B / Torre A / Pav. Térreo');
    expect(textoDoLocal({ floor: 'Pav. 2' })).toBe('Pav. 2');
  });
  it('vazio sem local', () => {
    expect(textoDoLocal(undefined)).toBe('');
    expect(textoDoLocal({})).toBe('');
  });
});

describe('filtro de local', () => {
  const linhas = [
    linha('1', { tower: 'Torre A', floor: 'Pavimento 1', unit: '101' }),
    linha('2', { tower: 'Torre A', floor: 'Pavimento 2' }),
    linha('3', { tower: 'Torre B', floor: 'Pavimento 1' }),
    linha('4'),
  ];
  const { torres, pavimentos, algumaSemLocal } = opcoesDoFiltroDeLocal(linhas);

  it('oferece as torres, os pavimentos com a torre e "sem local"', () => {
    expect(torres.map(o => o.rotulo)).toEqual(['Torre A', 'Torre B']);
    expect(pavimentos.map(o => o.rotulo)).toEqual(['Torre A / Pavimento 1', 'Torre A / Pavimento 2', 'Torre B / Pavimento 1']);
    expect(algumaSemLocal).toBe(true);
  });

  it('torre, pavimento DA torre, sem local e todos', () => {
    const ids = (f: string) => linhas.filter(l => passaNoFiltroDeLocal(l, f)).map(l => l.id);
    expect(ids(torres[0].valor)).toEqual(['1', '2']);
    // "Pavimento 1" da Torre A não traz o Pavimento 1 da Torre B.
    expect(ids(pavimentos[0].valor)).toEqual(['1']);
    expect(ids(SEM_LOCAL)).toEqual(['4']);
    expect(ids(TODOS_OS_LOCAIS)).toEqual(['1', '2', '3', '4']);
  });
});

describe('blocosPorLocal', () => {
  const linhas = [
    linha('1', { tower: 'Torre B', floor: 'Pavimento 1' }),
    linha('2'),
    linha('3', { tower: 'Torre A', floor: 'Pavimento 1' }),
    linha('4', { tower: 'Torre B', floor: 'Pavimento 2' }),
    linha('5', { tower: 'Torre A' }),
  ];

  it('por torre: na ordem em que aparecem, "Sem torre" no fim, linhas na ordem do orçamento', () => {
    expect(blocosPorLocal(linhas, 'TORRE').map(b => [b.rotulo, b.linhas.map(l => l.id)])).toEqual([
      ['Torre B', ['1', '4']],
      ['Torre A', ['3', '5']],
      ['Sem torre', ['2']],
    ]);
  });

  it('por pavimento: torre + pavimento; quem não tem pavimento vai para "Sem pavimento"', () => {
    expect(blocosPorLocal(linhas, 'PAVIMENTO').map(b => [b.rotulo, b.linhas.map(l => l.id)])).toEqual([
      ['Torre B / Pavimento 1', ['1']],
      ['Torre A / Pavimento 1', ['3']],
      ['Torre B / Pavimento 2', ['4']],
      ['Sem pavimento', ['2', '5']],
    ]);
  });
});
