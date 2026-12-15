/**
 * F3 dos 5 níveis (15/12/2026) — o envio por nível do levantamento ao orçamento: ids por nível × local, linhas com a
 * fração da torre, o filtro e a conversão do de-para, o plano de Adicionar / Atualizar / Retirar (com a troca de nível)
 * e a aplicação por id, que não toca o resto do orçamento. Dados SINTÉTICOS (o repositório é público).
 */
import { describe, it, expect } from 'vitest';
import type { BudgetEntry, SinapiItem } from '../types';
import type { Levantamento, LinhaDoLevantamento, NivelDoLevantamento } from '../utils/blueprintLevantamento';
import { linhasDaTela, type LinhaDaTela } from '../utils/blueprintLevantamentoNaTela';
import { refDoElemento } from '../utils/blueprintBudget';
import {
  aplicarPorId,
  idDoEnvio,
  indiceDoOrcamento,
  lancamentosDaLinha,
  planoDoEnvio,
  type ContextoDoEnvio,
  type MapeamentoDoEnvio,
} from '../utils/blueprintEnvioPorNivel';

const linha = (x: Partial<LinhaDoLevantamento> & Pick<LinhaDoLevantamento, 'medida' | 'ref' | 'valor'>): LinhaDoLevantamento => ({
  rotulo: x.ref,
  formula: 'área do contorno',
  variaveis: {},
  pavimento: null,
  torres: [],
  motivoDaTorre: 'SEM_TORRE',
  unidade: null,
  ambiente: null,
  ...x,
});

const LEV: Levantamento = {
  versao: 'levantamento-1',
  pavimentos: [
    { uid: 'p0', nome: 'Térreo', elevacaoMm: 0, situacao: { tipo: 'COMPARTILHADO', torres: [] } as never },
    { uid: 'p1', nome: 'Pavimento 1', elevacaoMm: 3000, situacao: { tipo: 'SEM_TORRE' } },
  ],
  torres: [
    { id: 'tA', nome: 'Torre A' },
    { id: 'tB', nome: 'Torre B' },
  ],
  unidades: [
    { chave: 'u101', numero: '101', pavimento: 'p0' },
    { chave: 'u305', numero: '305', pavimento: 'p0' },
  ],
  motivoSemTorre: null,
  medidas: [
    { medida: 'PISO', rotulo: 'Área de piso', dimensao: 'M2', total: 50, nivel: 'AMBIENTE', motivo: null },
    { medida: 'PAREDE', rotulo: 'Área de parede', dimensao: 'M2', total: 20, nivel: 'PAVIMENTO', motivo: 'A peça não é de um ambiente só.' },
  ],
  linhas: [
    linha({ medida: 'PISO', ref: 's1', rotulo: 'Sala 101', valor: 20, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 1 }], unidade: 'u101', ambiente: 's1' }),
    linha({ medida: 'PISO', ref: 's2', rotulo: 'Sala 305', valor: 18, pavimento: 'p0', torres: [{ torreId: 'tB', fracao: 1 }], unidade: 'u305', ambiente: 's2' }),
    linha({ medida: 'PISO', ref: 's3', rotulo: 'Banho', valor: 12, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 0.5 }, { torreId: 'tB', fracao: 0.5 }], ambiente: 's3' }),
    linha({ medida: 'PAREDE', ref: 'w1', rotulo: 'Parede da divisa', valor: 8, pavimento: 'p0', torres: [{ torreId: 'tA', fracao: 0.5 }, { torreId: 'tB', fracao: 0.5 }] }),
    linha({ medida: 'PAREDE', ref: 'w2', rotulo: 'Parede solta', valor: 12, pavimento: 'p1' }),
  ],
};

const item = (code: string, unit = 'M2') => ({ code, description: `Item ${code}`, unit, price: 10 }) as unknown as SinapiItem;
const mapeamento = (id: string, medida: string) => ({ id, medida, phase: 'Acabamentos', budget_group: 'Revestimentos' });
const ENVIO: MapeamentoDoEnvio[] = [
  { mapeamento: mapeamento('m1', 'PISO'), item: item('87251'), conversao: { dimensao: 'M2', fator: 1 }, refs: null },
  { mapeamento: mapeamento('m2', 'PAREDE'), item: item('87500'), conversao: { dimensao: 'M2', fator: 1 }, refs: null },
];
const contexto = (envio: MapeamentoDoEnvio[] = ENVIO): ContextoDoEnvio => ({
  studyId: 'std',
  snapshotId: 'snap-2',
  procedencia: 'Gerado da planta de teste, versão 2.',
  envio,
  mapeamentos: [
    { id: 'm1', medida: 'PISO' },
    { id: 'm2', medida: 'PAREDE' },
    { id: 'm9', medida: 'PISO' },
  ],
  alcance: new Map(LEV.medidas.map((m) => [m.medida, m.nivel])),
});
const CTX = contexto();

const tela = (nivel: NivelDoLevantamento): LinhaDaTela[] =>
  linhasDaTela(LEV, nivel, new Map(LEV.medidas.map((m) => [m.medida, { estado: 'COM_ITEM' as const, detalhe: '', itens: [] }])));
const achar = (nivel: NivelDoLevantamento, medida: string, local: string) => tela(nivel).find((l) => l.medida === medida && l.local === local)!;
const entrada = (id: string, quantity: number, extra: Partial<BudgetEntry> = {}) =>
  ({ id, quantity, sinapiItem: item('87251'), phase: 'X', group: 'Y', calculationMemory: { variables: { snapshot: 'snap-1' } }, ...extra }) as BudgetEntry;
const ids = (b: readonly BudgetEntry[]) => b.map((e) => String(e.id));

describe('ids por nível', () => {
  it('cada nível tem o seu fim de id; Global e Ambiente são os de antes (total e o uid do ambiente)', () => {
    expect(idDoEnvio('std', 'm1', 'GLOBAL', null)).toBe('bp:std:m1:total');
    expect(idDoEnvio('std', 'm1', 'TORRE', 'tA')).toBe('bp:std:m1:torre~tA');
    expect(idDoEnvio('std', 'm1', 'TORRE', null)).toBe('bp:std:m1:torre~comum');
    expect(idDoEnvio('std', 'm1', 'PAVIMENTO', 'p0')).toBe('bp:std:m1:pav~p0');
    expect(idDoEnvio('std', 'm1', 'UNIDADE', null)).toBe('bp:std:m1:un~comum');
    expect(idDoEnvio('std', 'm1', 'AMBIENTE', 's1')).toBe('bp:std:m1:s1');
  });

  it('o custo por elemento (4D) não lê o id por nível como uma peça', () => {
    expect(refDoElemento('bp:std:m1:pav~p0')).toBeNull();
    expect(refDoElemento('bp:std:m1:torre~tA')).toBeNull();
    expect(refDoElemento('bp:std:m1:s1')).toBe('s1');
  });
});

describe('lancamentosDaLinha', () => {
  it('a quantidade é a da linha (com a fração da torre), no item, etapa e grupo do de-para, com o local', () => {
    const [e] = lancamentosDaLinha(achar('TORRE', 'PISO', 'Torre A'), CTX);
    expect(e).toMatchObject({
      id: 'bp:std:m1:torre~tA',
      quantity: 26,
      phase: 'Acabamentos',
      group: 'Revestimentos',
      discipline: 'Planta Inteligente',
      location: { tower: 'Torre A' },
      notes: 'Gerado da planta de teste, versão 2.',
    });
    expect(e.sinapiItem.code).toBe('87251');
    expect(e.calculationMemory).toMatchObject({ formula: 'soma de 2 elementos', result: 26, variables: { nivel: 'Torre', local: 'Torre A', elementos: 2, snapshot: 'snap-2' } });
  });

  it('o filtro de ambientes do de-para vale por linha: só os elementos que ele deixa entrar somam', () => {
    const comFiltro = contexto([{ ...ENVIO[0], refs: ['s3'] }]);
    expect(lancamentosDaLinha(achar('TORRE', 'PISO', 'Torre A'), comFiltro).map((e) => e.quantity)).toEqual([6]);
    // Nada do filtro neste local: nenhuma linha.
    expect(lancamentosDaLinha(achar('UNIDADE', 'PISO', 'Un. 101'), comFiltro)).toEqual([]);
  });

  it('a equivalência de unidades converte, e a memória diz o fator', () => {
    const conv = contexto([{ ...ENVIO[0], item: item('A1', 'KG'), conversao: { dimensao: 'KG', fator: 2, unidadeInformada: { unidade: 'M2', unidadeBase: 'KG', fator: 2 } } }]);
    const [e] = lancamentosDaLinha(achar('GLOBAL', 'PISO', 'Toda a obra'), conv);
    expect(e.quantity).toBe(100);
    expect(e.unidadeInformada).toEqual({ unidade: 'M2', unidadeBase: 'KG', fator: 2 });
    expect(e.calculationMemory?.formula).toBe('(soma de 3 elementos) × fator');
    expect(e.location).toBeUndefined();
  });

  it('dois mapeamentos da mesma medida = duas linhas, cada uma com o seu id', () => {
    const dois = contexto([...ENVIO, { ...ENVIO[0], mapeamento: mapeamento('m9', 'PISO'), item: item('99999') }]);
    expect(ids(lancamentosDaLinha(achar('PAVIMENTO', 'PISO', 'Térreo'), dois))).toEqual(['bp:std:m1:pav~p0', 'bp:std:m9:pav~p0']);
  });
});

describe('planoDoEnvio', () => {
  it('ADICIONAR só a Torre A: uma linha, nada sai', () => {
    const p = planoDoEnvio('ADICIONAR', [achar('TORRE', 'PISO', 'Torre A')], [entrada('manual', 1)], CTX);
    expect(ids(p.por)).toEqual(['bp:std:m1:torre~tA']);
    expect(p.tirar).toEqual([]);
    expect(p.trocas).toEqual([]);
  });

  it('ADICIONAR noutro nível TROCA o nível da medida: as linhas do nível antigo (de todo mapeamento dela) saem', () => {
    const orcamento = [entrada('bp:std:m1:total', 50), entrada('bp:std:m9:total', 3), entrada('bp:std:m2:total', 20)];
    const p = planoDoEnvio('ADICIONAR', [achar('TORRE', 'PISO', 'Torre A')], orcamento, CTX);
    expect(p.tirar.sort()).toEqual(['bp:std:m1:total', 'bp:std:m9:total']);
    expect(p.trocas).toEqual([{ medida: 'PISO', rotulo: 'Área de piso', de: ['GLOBAL'], para: 'TORRE', saem: 2 }]);
  });

  it('o "por elemento" antigo: do ambiente é o nível Ambiente (não troca); da parede é "por peça" (troca)', () => {
    const doAmbiente = planoDoEnvio('ADICIONAR', [achar('AMBIENTE', 'PISO', 'Sala 101')], [entrada('bp:std:m1:s2', 18)], CTX);
    expect(doAmbiente.trocas).toEqual([]);
    const daParede = planoDoEnvio('ADICIONAR', [achar('PAVIMENTO', 'PAREDE', 'Térreo')], [entrada('bp:std:m2:w1', 8)], CTX);
    expect(daParede.trocas).toEqual([{ medida: 'PAREDE', rotulo: 'Área de parede', de: ['ELEMENTO'], para: 'PAVIMENTO', saem: 1 }]);
  });

  it('ATUALIZAR regrava só as marcadas que estão no orçamento; o mapeamento que não gera mais tira a dele', () => {
    const orcamento = [entrada('bp:std:m1:torre~tA', 20), entrada('bp:std:m9:torre~tA', 5)];
    const p = planoDoEnvio('ATUALIZAR', [achar('TORRE', 'PISO', 'Torre A'), achar('TORRE', 'PISO', 'Torre B')], orcamento, CTX);
    expect(ids(p.por)).toEqual(['bp:std:m1:torre~tA']);
    expect(p.tirar).toEqual(['bp:std:m9:torre~tA']);
    expect(p.ignoradas).toBe(1);
  });

  it('RETIRAR tira só as marcadas que estão lá', () => {
    const orcamento = [entrada('bp:std:m1:torre~tA', 26), entrada('bp:std:m1:torre~tB', 24)];
    const p = planoDoEnvio('RETIRAR', [achar('TORRE', 'PISO', 'Torre A'), achar('TORRE', 'PAREDE', 'Torre A')], orcamento, CTX);
    expect(p).toMatchObject({ por: [], tirar: ['bp:std:m1:torre~tA'], ignoradas: 1 });
  });

  it('a linha de um mapeamento apagado é órfã: nenhuma medida a reclama', () => {
    const indice = indiceDoOrcamento([entrada('bp:std:apagado:total', 9), entrada('bp:std:m1:total', 50)], CTX);
    expect(ids(indice.orfas)).toEqual(['bp:std:apagado:total']);
  });
});

describe('aplicarPorId', () => {
  const RESTO = [
    entrada('manual', 7),
    entrada('bp:std:med:forma-1', 3),
    entrada('bp:std:camada:123:REVESTIMENTO', 4),
    entrada('bp:outro:m1:total', 5),
  ];

  it('envio parcial não apaga o resto: à mão, medidas à mão, a família direta, outra planta e a outra torre ficam', () => {
    const orcamento = [...RESTO, entrada('bp:std:m1:torre~tB', 24)];
    const p = planoDoEnvio('ADICIONAR', [achar('TORRE', 'PISO', 'Torre A')], orcamento, CTX);
    const r = aplicarPorId(orcamento, p, 'std');
    expect(ids(r.budget)).toEqual([...ids(RESTO), 'bp:std:m1:torre~tB', 'bp:std:m1:torre~tA']);
    expect(r).toMatchObject({ adicionadas: 1, atualizadas: 0, removidas: 0 });
  });

  it('a linha que volta pelo mesmo id fica no lugar, com o que a pessoa pôs nela; quantidade e memória vêm da versão', () => {
    const minha = entrada('bp:std:m1:torre~tA', 20, { bdi: 25, costCenterId: 'cc-1', location: { room: 'velho' } });
    const r = aplicarPorId([entrada('manual', 1), minha, entrada('fim', 2)], planoDoEnvio('ATUALIZAR', [achar('TORRE', 'PISO', 'Torre A')], [minha], CTX), 'std');
    expect(ids(r.budget)).toEqual(['manual', 'bp:std:m1:torre~tA', 'fim']);
    expect(r.budget[1]).toMatchObject({ quantity: 26, bdi: 25, costCenterId: 'cc-1', location: { tower: 'Torre A' } });
    expect(r.budget[1].calculationMemory?.variables?.snapshot).toBe('snap-2');
    expect(r).toMatchObject({ adicionadas: 0, atualizadas: 1, removidas: 0 });
  });

  it('troca de nível aplicada: o Global sai, as torres entram', () => {
    const orcamento = [entrada('manual', 1), entrada('bp:std:m1:total', 50)];
    const p = planoDoEnvio('ADICIONAR', tela('TORRE').filter((l) => l.medida === 'PISO'), orcamento, CTX);
    const r = aplicarPorId(orcamento, p, 'std');
    expect(ids(r.budget)).toEqual(['manual', 'bp:std:m1:torre~tA', 'bp:std:m1:torre~tB']);
    expect(r.budget.slice(1).reduce((s, e) => s + e.quantity, 0)).toBeCloseTo(50);
  });

  it('pedir para tocar o que não é do de-para desta planta é erro (medida à mão, família direta, outra planta)', () => {
    for (const id of ['bp:std:med:forma-1', 'bp:std:camada:123:REVESTIMENTO', 'bp:outro:m1:total', 'manual']) {
      expect(() => aplicarPorId(RESTO, { por: [], tirar: [id] }, 'std')).toThrow(/não é do de-para da planta std/);
      expect(() => aplicarPorId(RESTO, { por: [entrada(id, 1)], tirar: [] }, 'std')).toThrow(/não é do de-para/);
    }
  });
});
