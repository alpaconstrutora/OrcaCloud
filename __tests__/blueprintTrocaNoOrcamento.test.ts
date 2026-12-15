/**
 * F3c dos 5 níveis (15/12/2026) — Trocar item / Trocar etapa na linha do orçamento. Decisão do usuário: a troca muda SÓ
 * a linha deste orçamento e "Atualizar para esta versão" mantém o trocado (`aplicarPorId`); "Voltar ao da planta"
 * desfaz. Dados SINTÉTICOS (o repositório é público).
 */
import { describe, it, expect } from 'vitest';
import type { BudgetEntry, SinapiItem } from '../types';
import { itensDasLinhas, mesmaUnidade, rotuloDaTroca, trocarNoOrcamento } from '../utils/blueprintTrocaNoOrcamento';
import { aplicarPorId } from '../utils/blueprintEnvioPorNivel';
import { linhasDoDesenho } from '../utils/blueprintItensDoDesenho';

const item = (code: string, unit = 'M2', price = 10): SinapiItem => ({ code, description: `Item ${code}`, unit, price, type: 'COMPOSICAO', category: '' }) as SinapiItem;
const entrada = (id: string, it: SinapiItem, x: Partial<BudgetEntry> = {}): BudgetEntry =>
  ({ id, sinapiItem: it, quantity: 50, group: 'Acabamentos', phase: 'Pisos', calculationMemory: { variables: { snapshot: 'snap-3' } }, ...x }) as BudgetEntry;

const PISO = 'bp:std:m1:total';
const CONTRAPISO = 'bp:std:m2:total';
const CAMADA = 'bp:std:camada:REV-1:REVESTIMENTO';
const MANUAL = 'manual-1';

const VERSAO = new Map<string, BudgetEntry>([
  [PISO, entrada(PISO, item('PISO-A'))],
  [CONTRAPISO, entrada(CONTRAPISO, item('CPISO'), { phase: 'Contrapiso' })],
  [CAMADA, entrada(CAMADA, item('REV-1'), { group: 'Planta Inteligente', phase: 'Revestimentos' })],
]);
const ORCAMENTO = [entrada(MANUAL, item('PISO-A')), ...VERSAO.values()].map((e) => ({ ...e, bdi: 25 }));
const TODOS = new Set([PISO, CONTRAPISO, CAMADA, MANUAL]);

describe('trocarNoOrcamento', () => {
  it('Trocar item: só as linhas da planta com o item que sai, marcadas; o resto do orçamento (à mão) não muda', () => {
    const r = trocarNoOrcamento(ORCAMENTO, TODOS, { tipo: 'ITEM', de: 'PISO-A', para: item('PISO-B', 'm²', 77) }, VERSAO, 'std');
    expect(r.trocadas).toBe(1);
    expect(r.recusadas).toEqual([]);
    const porId = new Map(r.budget.map((e) => [e.id, e]));
    expect(porId.get(PISO)).toMatchObject({ sinapiItem: { code: 'PISO-B', price: 77 }, quantity: 50, bdi: 25, trocadoNoOrcamento: { item: true } });
    expect(porId.get(MANUAL)!.sinapiItem.code).toBe('PISO-A');
    expect(porId.get(CONTRAPISO)).toBe(ORCAMENTO[2]);
  });

  it('Trocar item por um de outra unidade: recusa, dizendo por quê, e não muda nada', () => {
    const r = trocarNoOrcamento(ORCAMENTO, TODOS, { tipo: 'ITEM', de: 'PISO-A', para: item('PISO-M3', 'M3') }, VERSAO, 'std');
    expect(r.trocadas).toBe(0);
    expect(r.recusadas).toEqual([{ id: PISO, motivo: 'o item PISO-M3 é cotado em M3 e a linha em M2' }]);
    expect(r.budget).toEqual(ORCAMENTO);
  });

  it('Trocar etapa: grupo e fase novos, sem a subfase antiga; trocar de volta para a da planta tira a marca', () => {
    const comSub = ORCAMENTO.map((e) => (e.id === CAMADA ? { ...e, subPhase: 'Internas' } : e));
    const r = trocarNoOrcamento(comSub, new Set([CAMADA]), { tipo: 'ETAPA', group: 'Alvenaria', phase: 'Reboco' }, VERSAO, 'std');
    const trocada = r.budget.find((e) => e.id === CAMADA)!;
    expect(trocada).toMatchObject({ group: 'Alvenaria', phase: 'Reboco', trocadoNoOrcamento: { etapa: true } });
    expect(trocada.subPhase).toBeUndefined();
    const deVolta = trocarNoOrcamento(r.budget, new Set([CAMADA]), { tipo: 'ETAPA', group: 'Planta Inteligente', phase: 'Revestimentos' }, VERSAO, 'std');
    expect(deVolta.budget.find((e) => e.id === CAMADA)!.trocadoNoOrcamento).toBeUndefined();
  });

  it('Voltar ao da planta: item e etapa desta versão, sem a marca; a linha que a versão não gera mais fica, com o motivo', () => {
    const trocado = trocarNoOrcamento(ORCAMENTO, TODOS, { tipo: 'ITEM', de: 'PISO-A', para: item('PISO-B') }, VERSAO, 'std').budget;
    const etapa = trocarNoOrcamento(trocado, new Set([PISO]), { tipo: 'ETAPA', group: 'Outro', phase: 'Outra' }, VERSAO, 'std').budget;
    expect(etapa.find((e) => e.id === PISO)!.trocadoNoOrcamento).toEqual({ item: true, etapa: true });
    const semVersao = new Map(VERSAO);
    semVersao.delete(CONTRAPISO);
    const comContrapisoTrocado = trocarNoOrcamento(etapa, new Set([CONTRAPISO]), { tipo: 'ETAPA', group: 'X', phase: 'Y' }, VERSAO, 'std').budget;
    const r = trocarNoOrcamento(comContrapisoTrocado, TODOS, { tipo: 'VOLTAR' }, semVersao, 'std');
    expect(r.trocadas).toBe(1);
    expect(r.recusadas).toEqual([{ id: CONTRAPISO, motivo: 'esta versão da planta não gera mais a linha' }]);
    const piso = r.budget.find((e) => e.id === PISO)!;
    expect(piso).toMatchObject({ sinapiItem: { code: 'PISO-A' }, group: 'Acabamentos', phase: 'Pisos', bdi: 25 });
    expect(piso.trocadoNoOrcamento).toBeUndefined();
  });

  it('itensDasLinhas: os itens distintos das linhas, com quantas cada', () => {
    expect(itensDasLinhas(ORCAMENTO, TODOS).map((i) => [i.item.code, i.linhas])).toEqual([
      ['PISO-A', 2],
      ['CPISO', 1],
      ['REV-1', 1],
    ]);
  });

  it('mesmaUnidade e rotuloDaTroca', () => {
    expect(mesmaUnidade(' M2 ', 'm²')).toBe(true);
    expect(mesmaUnidade('M3', 'M2')).toBe(false);
    expect(rotuloDaTroca(undefined)).toBeNull();
    expect(rotuloDaTroca({ item: true })).toBe('item trocado');
    expect(rotuloDaTroca({ item: true, etapa: true })).toBe('item e etapa trocados');
  });
});

describe('"Atualizar para esta versão" mantém o trocado (aplicarPorId)', () => {
  const trocado = trocarNoOrcamento(ORCAMENTO, new Set([PISO]), { tipo: 'ITEM', de: 'PISO-A', para: item('PISO-B') }, VERSAO, 'std').budget;
  const comEtapa = trocarNoOrcamento(trocado, new Set([CAMADA]), { tipo: 'ETAPA', group: 'Alvenaria', phase: 'Reboco' }, VERSAO, 'std').budget;

  it('a versão nova traz a quantidade; o item e a etapa trocados ficam, com a marca', () => {
    const v4 = [
      entrada(PISO, item('PISO-A'), { quantity: 61, calculationMemory: { variables: { snapshot: 'snap-4' } } }),
      entrada(CAMADA, item('REV-1'), { quantity: 130, group: 'Planta Inteligente', phase: 'Revestimentos' }),
    ];
    const r = aplicarPorId(comEtapa, { por: v4, tirar: [] }, 'std');
    expect(r.trocasDesfeitas).toBe(0);
    const porId = new Map(r.budget.map((e) => [e.id, e]));
    expect(porId.get(PISO)).toMatchObject({ quantity: 61, sinapiItem: { code: 'PISO-B' }, phase: 'Pisos', bdi: 25, trocadoNoOrcamento: { item: true } });
    expect(porId.get(PISO)!.calculationMemory?.variables?.snapshot).toBe('snap-4');
    expect(porId.get(CAMADA)).toMatchObject({ quantity: 130, sinapiItem: { code: 'REV-1' }, group: 'Alvenaria', phase: 'Reboco', trocadoNoOrcamento: { etapa: true } });
  });

  it('a versão passou a cotar a linha noutra unidade: o item trocado cai (a quantidade não serviria) e conta', () => {
    const r = aplicarPorId(comEtapa, { por: [entrada(PISO, item('PISO-ML', 'M'), { quantity: 30 })], tirar: [] }, 'std');
    expect(r.trocasDesfeitas).toBe(1);
    const piso = r.budget.find((e) => e.id === PISO)!;
    expect(piso.sinapiItem.code).toBe('PISO-ML');
    expect(piso.trocadoNoOrcamento).toBeUndefined();
  });

  it('a situação do item do desenho com item trocado não é "quantidade mudou" e diz que o Atualizar mantém', () => {
    const comItem = trocarNoOrcamento(ORCAMENTO, new Set([CAMADA]), { tipo: 'ITEM', de: 'REV-1', para: item('REV-2') }, VERSAO, 'std').budget;
    const [l] = linhasDoDesenho([VERSAO.get(CAMADA)!], comItem, 'std', 'snap-3');
    expect(l.situacao).toBe('NO_ORCAMENTO');
    expect(l.troca).toBe('item trocado');
    expect(l.noOrcamento?.sinapiItem.code).toBe('REV-2');
    expect(l.detalhe).toMatch(/Item trocado neste orçamento: "Atualizar para esta versão" mantém/);
  });
});
