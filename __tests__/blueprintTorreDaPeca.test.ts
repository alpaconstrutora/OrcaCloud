/**
 * De qual torre é a peça (14/12/2026) — `utils/blueprintTorreDaPeca.ts`. O caso que motivou: duas torres COLADAS
 * (0 m entre elas) desenhadas num pavimento só. Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md
 * (F0.4/F0.5). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { situacoesDosPavimentos, situacaoDoPavimento, type TorreDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import { torreDaPeca, type ContextoDasTorres } from '../utils/blueprintTorreDaPeca';
import type { TorresDoPavimento } from '../utils/blueprintTorresDosAmbientes';

const torre = (torreId: string, vinculos: [number, string][]): TorreDosVinculos => ({
  torreId,
  nome: `Torre ${torreId}`,
  andaresDoCadastro: [{ numero: 1, nome: 'Pavimento 1' }],
  vinculos: new Map(vinculos),
  ambientes: new Set(),
});

// "junto" é compartilhado (andar 1 das duas); "so-A" é só da Torre A; "solto" não está ligado.
const SITUACOES = situacoesDosPavimentos([torre('A', [[1, 'junto'], [2, 'so-A']]), torre('B', [[1, 'junto']])]);
const UNIDADES: Record<string, string> = { '101': 'A', '201': 'B' };

const JUNTO: TorresDoPavimento = {
  ambientes: new Map([
    ['hall-a', { partes: [{ torreId: 'A', fracao: 1 }], motivo: 'VIZINHAS' }],
    ['corredor', { partes: [{ torreId: 'A', fracao: 0.5 }, { torreId: 'B', fracao: 0.5 }], motivo: 'DIVIDIDO' }],
    ['escolhido', { partes: [{ torreId: 'B', fracao: 1 }], motivo: 'ESCOLHA' }],
    ['ilhado', { partes: [], motivo: 'SEM_TORRE' }],
  ]),
  paredes: new Map([
    ['divisa', { partes: [{ torreId: 'A', fracao: 0.5 }, { torreId: 'B', fracao: 0.5 }], motivo: 'DIVISA' }],
    ['da-b', { partes: [{ torreId: 'B', fracao: 1 }], motivo: 'AMBIENTES' }],
  ]),
};

const ctx: ContextoDasTorres = {
  situacaoDoPavimento: (uid) => situacaoDoPavimento(SITUACOES, uid),
  torreDaUnidade: (chave) => UNIDADES[chave] ?? null,
  torresDoPavimento: (uid) => (uid === 'junto' ? JUNTO : null),
};

describe('torreDaPeca', () => {
  it('1. peça numa unidade ligada ao Empreendimento: a torre DA UNIDADE, mesmo em pavimento ligado a outra torre', () => {
    // 16/12/2026, Garden: "Torre B · Pavimento 1" ligado só ao andar 1 da Torre B tem a 101–104, que no
    // Empreendimento são da Torre A — o menu mostrava todas na Torre B. Pedido: "A fonte deve ser empreendimento".
    expect(torreDaPeca({ levelUid: 'so-A', unidade: '201', spaceId: 'escolhido' }, ctx)).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'UNIDADE' });
  });

  it('2. pavimento de uma torre só: a peça fora de unidade ligada é dela', () => {
    expect(torreDaPeca({ levelUid: 'so-A', spaceId: 'escolhido' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PAVIMENTO' });
    expect(torreDaPeca({ levelUid: 'so-A', unidade: '999' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PAVIMENTO' });
  });

  it('3. peça numa unidade ligada ao Empreendimento: a torre da unidade (também em pavimento não ligado)', () => {
    expect(torreDaPeca({ levelUid: 'junto', unidade: '201', spaceId: 'hall-a' }, ctx)).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'UNIDADE' });
    expect(torreDaPeca({ levelUid: 'solto', unidade: '101' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'UNIDADE' });
  });

  it('4. peça num ambiente: a torre dele — pelas vizinhas, escolhida ou dividida', () => {
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'hall-a' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'VIZINHAS' });
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'escolhido' }, ctx).motivo).toBe('ESCOLHA');
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'corredor' }, ctx).partes).toHaveLength(2);
  });

  it('5. parede: a dos ambientes dos lados; entre torres, a divisa meio a meio', () => {
    expect(torreDaPeca({ levelUid: 'junto', wallId: 'divisa' }, ctx)).toEqual({
      partes: [
        { torreId: 'A', fracao: 0.5 },
        { torreId: 'B', fracao: 0.5 },
      ],
      motivo: 'DIVISA',
    });
    expect(torreDaPeca({ levelUid: 'junto', wallId: 'da-b' }, ctx).motivo).toBe('AMBIENTES');
  });

  it('o ambiente sem torre cede à parede; nada disso = sem torre', () => {
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'ilhado', wallId: 'da-b' }, ctx).motivo).toBe('AMBIENTES');
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'ilhado' }, ctx)).toEqual({ partes: [], motivo: 'SEM_TORRE' });
    expect(torreDaPeca({ levelUid: 'solto', unidade: '999' }, ctx)).toEqual({ partes: [], motivo: 'SEM_TORRE' });
  });
});
