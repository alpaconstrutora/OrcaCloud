/**
 * F2 (13/12/2026) — o que o envio da Planta TIRA do orçamento e já tinha coisa pendurada.
 *
 * A linha que volta com o mesmo id não perde nada (contrato, compra e cronograma se penduram no id);
 * a que some deixa o vínculo apontando para nada. Dados sintéticos — o repositório é público.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BudgetEntry } from '../types/budget';
import { linhasQueSaem } from '../utils/blueprintBudget';

vi.mock('../services/sinapiService', async (importOriginal) => {
  const real = await importOriginal<typeof import('../services/sinapiService')>();
  return { ...real, sinapiService: { getItemsByCodes: vi.fn(async () => []), getReferences: vi.fn(async () => []) } };
});
vi.mock('../services/blueprintMaterialService', () => ({ blueprintMaterialService: { byCodigos: vi.fn(async () => []) } }));

// O banco: o orçamento (budget + cronograma), os filhos dele e as tabelas que citam linha por id.
const banco = vi.hoisted(() => {
  const estado = {
    orcamento: { budget: [] as unknown[], s_schedule: null as unknown },
    filhos: [] as unknown[],
    citados: { contract_items: [] as string[], procurement_plan_items: [] as string[] },
    falharEm: null as string | null,
    consultasIn: [] as { tabela: string; ids: string[] }[],
  };
  const consulta = (tabela: string) => {
    const q: Record<string, unknown> = {};
    let filtroFilhos = false;
    q.select = () => q;
    q.eq = (col: string) => {
      if (col === 'settings->>linkedProjectId') filtroFilhos = true;
      return q;
    };
    q.not = () => q;
    q.order = () => q;
    q.single = () =>
      Promise.resolve(tabela === 'projects' ? { data: estado.orcamento, error: null } : { data: null, error: null });
    q.in = (col: string, ids: string[]) => {
      estado.consultasIn.push({ tabela, ids });
      if (estado.falharEm === tabela) return Promise.resolve({ data: null, error: { message: 'rede' } });
      const lista = (estado.citados as Record<string, string[]>)[tabela] ?? [];
      return Promise.resolve({ data: lista.filter((id) => ids.includes(id)).map((id) => ({ [col]: id })), error: null });
    };
    q.then = (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: tabela === 'projects' && filtroFilhos ? estado.filhos : [], error: null }).then(ok);
    return q;
  };
  return { estado, consulta };
});
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => banco.consulta(t), rpc: () => Promise.resolve({ data: [], error: null }) } }));

import { idsTrabalhadosNoCronograma, linhasQueSaemComVinculo } from '../services/blueprintBudgetService';

const linha = (id: string, description = id): BudgetEntry =>
  ({ id, sinapiItem: { code: '1', description, unit: 'M2', price: 1 }, quantity: 1, phase: '', group: 'G' }) as unknown as BudgetEntry;

describe('linhasQueSaem', () => {
  const atual = [
    linha('manual-1'),
    linha('bp:est:map_a:total'),
    linha('bp:est:map_b:total'),
    linha('bp:est:med:forma_1'),
    linha('bp:outra:map_a:total'),
  ];

  it('derivado: só as do estudo que NÃO voltam; medição, linha à mão e outra planta ficam de fora', () => {
    const saem = linhasQueSaem(atual, [linha('bp:est:map_a:total')], 'est', 'DERIVADO');
    expect(saem.map((e) => e.id)).toEqual(['bp:est:map_b:total']);
  });

  it('medido: só as medições que não voltam', () => {
    expect(linhasQueSaem(atual, [], 'est', 'MEDIDO').map((e) => e.id)).toEqual(['bp:est:med:forma_1']);
  });

  it('tudo volta com o mesmo id: nada sai', () => {
    expect(linhasQueSaem(atual, [linha('bp:est:map_a:total'), linha('bp:est:map_b:total')], 'est', 'DERIVADO')).toEqual([]);
  });
});

describe('idsTrabalhadosNoCronograma', () => {
  it('conta estrutura, data e distribuição com percentual — não a lista que o editor completa sozinho', () => {
    const ids = idsTrabalhadosNoCronograma({
      startDate: '2026-01-01',
      duration: 1,
      periods: [],
      outline: [{ id: 'g', type: 'group', name: 'G', children: [{ id: 'x', type: 'item', name: 'X', budgetItemId: 'a', children: [] }] }],
      itemSchedules: [{ id: 'b', startDate: '2026-02-01' }, { id: 'c' }],
      distributions: [
        { itemId: 'd', periodId: 'p', percentage: 30, value: 1 },
        { itemId: 'e', periodId: 'p', percentage: 0, value: 0 },
      ],
    } as never);
    expect([...ids].sort()).toEqual(['a', 'b', 'd']);
  });

  it('sem cronograma, nada', () => {
    expect(idsTrabalhadosNoCronograma(null).size).toBe(0);
  });
});

describe('linhasQueSaemComVinculo', () => {
  beforeEach(() => {
    banco.estado.orcamento = {
      budget: [linha('bp:est:map_a:total', 'Piso'), linha('bp:est:map_b:total', 'Alvenaria'), linha('bp:est:map_c:total', 'Forro'), linha('manual-1')],
      s_schedule: null,
    };
    banco.estado.filhos = [];
    banco.estado.citados = { contract_items: [], procurement_plan_items: [] };
    banco.estado.falharEm = null;
    banco.estado.consultasIn = [];
  });

  it('lista só as que saem E têm vínculo, dizendo qual', async () => {
    banco.estado.citados.contract_items = ['bp:est:map_b:total', 'manual-1'];
    banco.estado.citados.procurement_plan_items = ['bp:est:map_a:total'];
    // map_a volta no envio: a compra pendurada nela continua valendo e não aparece.
    const r = await linhasQueSaemComVinculo('orc', [linha('bp:est:map_a:total')], 'est', 'DERIVADO');
    expect(r).toEqual([{ id: 'bp:est:map_b:total', descricao: 'Alvenaria', vinculos: ['contrato'] }]);
  });

  it('cronograma do próprio orçamento e do planejamento pendurado nele — o diário não conta', async () => {
    banco.estado.orcamento.s_schedule = { distributions: [{ itemId: 'bp:est:map_b:total', periodId: 'p', percentage: 50, value: 1 }] };
    banco.estado.filhos = [
      { id: 'pl', s_classification: 'PLANEJAMENTO', s_schedule: { itemSchedules: [{ id: 'bp:est:map_c:total', startDate: '2026-03-01' }] } },
      { id: 'di', s_classification: 'DIARIO', s_schedule: { itemSchedules: [{ id: 'bp:est:map_a:total', startDate: '2026-03-01' }] } },
    ];
    const r = await linhasQueSaemComVinculo('orc', [], 'est', 'DERIVADO');
    expect(r.map((l) => [l.id, l.vinculos])).toEqual([
      ['bp:est:map_b:total', ['cronograma']],
      ['bp:est:map_c:total', ['cronograma']],
    ]);
  });

  it('nada sai: não consulta contrato nem compras', async () => {
    const r = await linhasQueSaemComVinculo(
      'orc',
      [linha('bp:est:map_a:total'), linha('bp:est:map_b:total'), linha('bp:est:map_c:total')],
      'est',
      'DERIVADO',
    );
    expect(r).toEqual([]);
    expect(banco.estado.consultasIn).toEqual([]);
  });

  it('muitos ids: consulta em lotes (o .in vai na URL)', async () => {
    banco.estado.orcamento.budget = Array.from({ length: 250 }, (_, i) => linha(`bp:est:map_${i}:total`));
    await linhasQueSaemComVinculo('orc', [], 'est', 'DERIVADO');
    const tamanhos = banco.estado.consultasIn.filter((c) => c.tabela === 'contract_items').map((c) => c.ids.length);
    expect(tamanhos).toEqual([100, 100, 50]);
  });

  it('consulta que cai é ERRO, não lista vazia', async () => {
    banco.estado.falharEm = 'procurement_plan_items';
    await expect(linhasQueSaemComVinculo('orc', [], 'est', 'DERIVADO')).rejects.toThrow(/procurement_plan_items/);
  });
});
