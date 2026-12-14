/**
 * MODELOS DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`), Quantitativos:
 *   - a parede carrega o nome do MODELO no quantitativo, e a tela soma m² por modelo;
 *   - a peça estrutural com MATERIAL gera a linha do orçamento pelo código dela (m³); sem código, segue o de-para — e o
 *     de-para de volume deixa a peça com código de fora (senão o concreto entraria duas vezes).
 * Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, computeQuantities, emptyModel, point, type CamadaParede } from '../utils/blueprintKernel';
import { gerarLancamentos, gerarLancamentosDeEstruturas, codigosDoQuantitativo, type MapeamentoResolvido } from '../utils/blueprintBudget';
import { totaisPorModeloDeParede } from '../utils/blueprintModelosDeComposicao';
import { SinapiType, type SinapiItem } from '../types/budget';

const CTX = { studyId: 'e1', studyName: 'Casa', snapshotId: 's1', snapshotHash: 'abcdef0123456789', revision: 1 };
const camada = (itemCode: string, espessuraMm: number): CamadaParede => ({ itemCode, espessuraMm, descricao: itemCode, funcao: 'VEDACAO' });
const item = (code: string, unit: string): SinapiItem => ({ code, description: `Item ${code}`, unit, price: 100, type: SinapiType.COMPOSITION, category: 'Material' });

function modelo() {
  const base = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const levelId = base.model.levels[0].id;
  return applyBatch(base.model, [
    { type: 'AddWall', levelId, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800, camadas: [camada('TST-BLOCO', 150)], modelo: 'Alvenaria 15' },
    { type: 'AddWall', levelId, a: point(4000, 0), b: point(4000, 3000), thicknessMm: 150, heightMm: 2800, camadas: [camada('TST-BLOCO', 150)], modelo: 'Alvenaria 15' },
    { type: 'AddWall', levelId, a: point(4000, 3000), b: point(0, 3000), thicknessMm: 150, heightMm: 2800 },
    // Dois pilares 20 × 40 × 280: um com material, outro sem.
    { type: 'AddStructural', levelId, kind: 'PILAR', pontos: [point(8000, 0)], larguraMm: 200, profundidadeMm: 400, alturaMm: 2800, baseMm: 0, itemCode: 'TST-C30', descricao: 'Concreto C30' },
    { type: 'AddStructural', levelId, kind: 'PILAR', pontos: [point(9000, 0)], larguraMm: 200, profundidadeMm: 400, alturaMm: 2800, baseMm: 0 },
  ]).model;
}

describe('quantitativo · modelo da parede e material da peça', () => {
  it('a parede com modelo leva o nome; a sem modelo não ganha a chave', () => {
    const q = computeQuantities(modelo());
    expect(q.paredes.filter((p) => p.modelo === 'Alvenaria 15')).toHaveLength(2);
    expect(q.paredes.filter((p) => !('modelo' in p))).toHaveLength(1);
  });

  it('a peça com material leva o código e a descrição; a sem material não ganha as chaves', () => {
    const q = computeQuantities(modelo());
    const [com, sem] = q.estruturas;
    expect(com).toMatchObject({ itemCode: 'TST-C30', descricao: 'Concreto C30' });
    expect('itemCode' in sem).toBe(false);
    expect(codigosDoQuantitativo(q)).toContain('TST-C30');
  });

  it('total por modelo: m² de uma face e comprimento, um grupo por modelo e "Sem modelo" à parte', () => {
    const q = computeQuantities(modelo());
    const t = totaisPorModeloDeParede(q.paredes);
    expect(t.map((x) => x.modelo)).toEqual(['Alvenaria 15', null]);
    const alv = t[0];
    expect(alv.paredes).toBe(2);
    const esperada = q.paredes.filter((p) => p.modelo === 'Alvenaria 15').reduce((s, p) => s + p.areaFaceLiquidaM2, 0);
    expect(alv.areaFaceM2).toBeCloseTo(esperada, 9);
    // Sem modelo nenhum no desenho: lista vazia (a tela não mostra o bloco).
    expect(totaisPorModeloDeParede(q.paredes.map(({ modelo: _m, ...p }) => p))).toEqual([]);
  });
});

describe('orçamento · estrutura com material', () => {
  it('a peça com código gera a linha pelo código, em m³', () => {
    const q = computeQuantities(modelo());
    const r = gerarLancamentosDeEstruturas(q, new Map([['TST-C30', item('TST-C30', 'M3')]]), CTX);
    expect(r.divergencias).toHaveLength(0);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBeCloseTo(q.estruturas[0].volumeConcretoM3, 9);
    expect(r.entries[0].sinapiItem.code).toBe('TST-C30');
  });

  it('item em outra unidade, ou fora do catálogo: divergência e nenhuma linha', () => {
    const q = computeQuantities(modelo());
    const m2 = gerarLancamentosDeEstruturas(q, new Map([['TST-C30', item('TST-C30', 'M2')]]), CTX);
    expect(m2.entries).toHaveLength(0);
    expect(m2.divergencias[0].motivo).toContain('M3');
    const fora = gerarLancamentosDeEstruturas(q, new Map(), CTX);
    expect(fora.entries).toHaveLength(0);
    expect(fora.divergencias[0].motivo).toContain('TST-C30');
  });

  it('o de-para de volume de concreto deixa de fora a peça com código (o concreto não entra duas vezes)', () => {
    const q = computeQuantities(modelo());
    const resolvidos: MapeamentoResolvido[] = [
      {
        mapeamento: { id: 'm1', organization_id: 'org', medida: 'VOLUME_CONCRETO_PILAR', item_code: '92873', phase: '', budget_group: 'Estrutura', agrupamento: 'TOTAL', filtro_ambiente: [], active: true },
        item: item('92873', 'M3'),
      },
    ];
    const r = gerarLancamentos(q, resolvidos, CTX);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].quantity).toBeCloseTo(q.estruturas[1].volumeConcretoM3, 9);
  });
});
