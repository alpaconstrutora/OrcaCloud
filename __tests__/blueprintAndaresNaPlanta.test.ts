/**
 * Qual pavimento da Planta é cada andar de cada torre (14/12/2026) — `utils/blueprintAndaresNaPlanta.ts`.
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md (F0). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import {
  andaresParaCopias,
  aplicarVinculos,
  escolherTorreDosAmbientes,
  lerAmbientesNaPlanta,
  lerAndaresNaPlanta,
  montarAndaresNaPlanta,
  religarPavimento,
  situacaoDoPavimento,
  situacoesDosPavimentos,
  textoDaSituacao,
  torresDaSituacao,
  type TorreDosVinculos,
} from '../utils/blueprintAndaresNaPlanta';

const ANDARES = [
  { numero: 0, nome: 'Térreo' },
  { numero: 1, nome: 'Pavimento 1' },
  { numero: 2, nome: 'Pavimento 2' },
];
const torre = (torreId: string, nome: string, vinculos: [number, string][] = []): TorreDosVinculos => ({
  torreId,
  nome,
  andaresDoCadastro: ANDARES,
  vinculos: new Map(vinculos),
  ambientes: new Set(),
});

describe('lerAndaresNaPlanta / montarAndaresNaPlanta', () => {
  it('ida e volta: o que se grava é o que se lê (a leitura sai em ordem de andar)', () => {
    const gravado = montarAndaresNaPlanta('estudo-1', new Map([[2, 'u2'], [-1, 'u-1'], [0, 'u0']]));
    expect(gravado).toEqual({ v: 1, estudo_id: 'estudo-1', andares: { '-1': 'u-1', '0': 'u0', '2': 'u2' } });
    expect([...lerAndaresNaPlanta(gravado, 'estudo-1')]).toEqual([[-1, 'u-1'], [0, 'u0'], [2, 'u2']]);
  });

  it('de outro estudo, ou fora do formato: nada ligado (nunca erro)', () => {
    const gravado = montarAndaresNaPlanta('estudo-1', new Map([[0, 'u0']]));
    expect(lerAndaresNaPlanta(gravado, 'estudo-2').size).toBe(0);
    for (const ruim of [null, undefined, 'x', 3, [], { estudo_id: 'estudo-1' }, { estudo_id: 'estudo-1', andares: [] }]) {
      expect(lerAndaresNaPlanta(ruim, 'estudo-1').size).toBe(0);
    }
    // Chave que não é andar, ou uid vazio: a entrada some, as outras ficam.
    expect([...lerAndaresNaPlanta({ v: 1, estudo_id: 'e', andares: { abc: 'u', '1.5': 'u', '3': '', '4': 'u4' } }, 'e')]).toEqual([[4, 'u4']]);
  });
});

describe('situacoesDosPavimentos', () => {
  it('pavimento de uma torre só: "Torre A · andares"; de duas: compartilhado; fora: sem torre', () => {
    const torres = [
      torre('A', 'Torre A', [[0, 'terreo-A'], [1, 'junto'], [2, 'junto']]),
      torre('B', 'Torre B', [[1, 'junto']]),
    ];
    const s = situacoesDosPavimentos(torres);
    const terreo = situacaoDoPavimento(s, 'terreo-A');
    expect(terreo).toMatchObject({ tipo: 'TORRE', torreId: 'A' });
    expect(textoDaSituacao(terreo)).toBe('Torre A · Térreo');

    const junto = situacaoDoPavimento(s, 'junto');
    expect(junto.tipo).toBe('COMPARTILHADO');
    expect(textoDaSituacao(junto)).toBe('Compartilhado: Torre A e Torre B');
    expect(torresDaSituacao(junto)).toEqual(['A', 'B']);

    const solto = situacaoDoPavimento(s, 'outro');
    expect(solto.tipo).toBe('SEM_TORRE');
    expect(textoDaSituacao(solto)).toBe('Não ligado aos andares');
    expect(torresDaSituacao(solto)).toEqual([]);
  });

  it('um pavimento que desenha dois andares da MESMA torre continua sendo dela (não compartilhado)', () => {
    const s = situacoesDosPavimentos([torre('A', 'Torre A', [[1, 'tipo'], [2, 'tipo']])]);
    expect(textoDaSituacao(situacaoDoPavimento(s, 'tipo'))).toBe('Torre A · Pavimento 1, Pavimento 2');
  });

  it('três torres no mesmo pavimento: a frase junta com vírgula e "e"', () => {
    const s = situacoesDosPavimentos([torre('A', 'Torre A', [[0, 'p']]), torre('B', 'Torre B', [[0, 'p']]), torre('C', 'Torre C', [[0, 'p']])]);
    expect(textoDaSituacao(situacaoDoPavimento(s, 'p'))).toBe('Compartilhado: Torre A, Torre B e Torre C');
  });

  it('andar fora do cadastro ainda aparece, com nome genérico', () => {
    const s = situacoesDosPavimentos([torre('A', 'Torre A', [[9, 'p']])]);
    expect(textoDaSituacao(situacaoDoPavimento(s, 'p'))).toBe('Torre A · Andar 9');
  });
});

describe('aplicarVinculos (importação)', () => {
  it('só devolve as torres que mudaram; reimportar o mesmo não grava nada', () => {
    const torres = [torre('A', 'Torre A', [[0, 'u0']]), torre('B', 'Torre B')];
    const r = aplicarVinculos(torres, [
      { torreId: 'A', andar: 0, levelUid: 'u0' },
      { torreId: 'B', andar: 0, levelUid: 'b0' },
    ]);
    expect([...r.keys()]).toEqual(['B']);
    expect([...r.get('B')!]).toEqual([[0, 'b0']]);
    expect(aplicarVinculos(torres, [{ torreId: 'A', andar: 0, levelUid: 'u0' }]).size).toBe(0);
  });

  it('o andar troca de pavimento (um andar é de um pavimento só) e o resto da torre fica', () => {
    const torres = [torre('A', 'Torre A', [[0, 'velho'], [1, 'u1']])];
    const r = aplicarVinculos(torres, [{ torreId: 'A', andar: 0, levelUid: 'novo' }]);
    expect([...r.get('A')!]).toEqual([[0, 'novo'], [1, 'u1']]);
  });

  it('torre que não existe mais é ignorada', () => {
    expect(aplicarVinculos([torre('A', 'Torre A')], [{ torreId: 'X', andar: 0, levelUid: 'u' }]).size).toBe(0);
  });
});

describe('religarPavimento (Ligar aos andares)', () => {
  it('marcar andares de duas torres torna o pavimento compartilhado; tirar a marca solta o andar', () => {
    const torres = [torre('A', 'Torre A', [[1, 'p'], [2, 'p']]), torre('B', 'Torre B')];
    const r = religarPavimento(torres, 'p', [
      { torreId: 'A', andar: 1 },
      { torreId: 'B', andar: 1 },
    ]);
    expect([...r.get('A')!]).toEqual([[1, 'p']]);
    expect([...r.get('B')!]).toEqual([[1, 'p']]);
  });

  it('marcar um andar que apontava para outro pavimento o tira de lá', () => {
    const torres = [torre('A', 'Torre A', [[0, 'outro']])];
    const r = religarPavimento(torres, 'p', [{ torreId: 'A', andar: 0 }]);
    expect([...r.get('A')!]).toEqual([[0, 'p']]);
  });

  it('nada mudou: nenhuma torre a gravar', () => {
    const torres = [torre('A', 'Torre A', [[0, 'p']]), torre('B', 'Torre B', [[0, 'q']])];
    expect(religarPavimento(torres, 'p', [{ torreId: 'A', andar: 0 }]).size).toBe(0);
  });

  it('desmarcar tudo deixa o pavimento sem torre', () => {
    const torres = [torre('A', 'Torre A', [[0, 'p'], [1, 'q']])];
    const r = religarPavimento(torres, 'p', []);
    expect([...r.get('A')!]).toEqual([[1, 'q']]);
  });
});

describe('ambientes escolhidos por torre (F0.4)', () => {
  it('ida e volta; sem ambientes a chave nem vai ao JSON; outro estudo ou formato estranho = nenhum', () => {
    const gravado = montarAndaresNaPlanta('estudo-1', new Map([[1, 'u1']]), ['et-2', 'et-1', 'et-2']);
    expect(gravado).toEqual({ v: 1, estudo_id: 'estudo-1', andares: { '1': 'u1' }, ambientes: ['et-1', 'et-2'] });
    expect([...lerAmbientesNaPlanta(gravado, 'estudo-1')]).toEqual(['et-1', 'et-2']);
    expect(montarAndaresNaPlanta('estudo-1', new Map())).not.toHaveProperty('ambientes');
    expect(lerAmbientesNaPlanta(gravado, 'outro').size).toBe(0);
    expect(lerAmbientesNaPlanta({ v: 1, estudo_id: 'estudo-1', andares: {}, ambientes: 'et-1' }, 'estudo-1').size).toBe(0);
    expect([...lerAmbientesNaPlanta({ v: 1, estudo_id: 'estudo-1', andares: {}, ambientes: ['et-1', 3, ''] }, 'estudo-1')]).toEqual(['et-1']);
  });

  it('escolher a torre tira o ambiente da outra; automática tira de todas; repetir não muda nada', () => {
    const a = { ...torre('A', 'Torre A'), ambientes: new Set(['et-1']) };
    const b = torre('B', 'Torre B');
    const paraB = escolherTorreDosAmbientes([a, b], ['et-1', 'et-2'], 'B');
    expect([...paraB.get('A')!]).toEqual([]);
    expect([...paraB.get('B')!].sort()).toEqual(['et-1', 'et-2']);
    const auto = escolherTorreDosAmbientes([a, b], ['et-1'], null);
    expect([...auto.keys()]).toEqual(['A']);
    expect(escolherTorreDosAmbientes([a, b], ['et-1'], 'A').size).toBe(0);
  });
});

describe('andaresParaCopias — repetir o pavimento tipo e ligar cada cópia a um andar (16/12/2026)', () => {
  // Pedido: "dê ao usuário a opção de ligar a cópia ao pavimento que ele quiser". No Garden, as 6 cópias de
  // "Torre B · Pavimento 1" nasceram sem andar e caíram em "Não ligados aos andares".
  const CADASTRO = [0, 1, 2, 3, 4, 5, 6].map((numero) => ({ numero, nome: numero === 0 ? 'Térreo' : `Pavimento ${numero}` }));
  const t = (torreId: string, nome: string, vinculos: [number, string][]): TorreDosVinculos => ({ torreId, nome, andaresDoCadastro: CADASTRO, vinculos: new Map(vinculos), ambientes: new Set() });
  const TORRES = [t('A', 'Torre A', [[1, 'pA1']]), t('B', 'Torre B', [[0, 'pB0'], [1, 'tipo'], [3, 'pB3']])];

  it('sugere os próximos andares LIVRES da torre do tipo, acima do andar dele; faltando, sem andar', () => {
    const r = andaresParaCopias(TORRES, 'tipo', 5);
    expect(r.doTipo).toEqual({ torreId: 'B', andar: 1 });
    expect(r.sugeridos).toEqual([{ torreId: 'B', andar: 2 }, { torreId: 'B', andar: 4 }, { torreId: 'B', andar: 5 }, { torreId: 'B', andar: 6 }, null]);
  });

  it('as opções são todos os andares de todas as torres, com quem os ocupa hoje', () => {
    const r = andaresParaCopias(TORRES, 'tipo', 1);
    expect(r.opcoes).toHaveLength(14);
    expect(r.opcoes.find((o) => o.torreId === 'B' && o.andar === 3)).toEqual({ torreId: 'B', andar: 3, rotulo: 'Torre B · Pavimento 3', hoje: 'pB3' });
    expect(r.opcoes.find((o) => o.torreId === 'A' && o.andar === 2)).toMatchObject({ rotulo: 'Torre A · Pavimento 2', hoje: null });
  });

  it('tipo sem torre (ou de duas): nada sugerido — o usuário escolhe', () => {
    expect(andaresParaCopias(TORRES, 'solto', 2)).toMatchObject({ doTipo: null, sugeridos: [null, null] });
    const junto = [t('A', 'Torre A', [[1, 'j']]), t('B', 'Torre B', [[1, 'j']])];
    expect(andaresParaCopias(junto, 'j', 1)).toMatchObject({ doTipo: null, sugeridos: [null] });
  });
});
