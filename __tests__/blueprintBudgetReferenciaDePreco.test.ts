import { describe, it, expect, vi, beforeEach } from 'vitest';

// Dublês mínimos: o que importa é O QUE chega ao catálogo, não o banco.
const getItemsByCodes = vi.fn(async () => [] as unknown[]);
const getReferences = vi.fn(async () => [
  { referenceDate: '2026-11-01', label: '11/2026', status: 'published' },
  { referenceDate: '2026-10-01', label: '10/2026', status: 'published' },
]);
vi.mock('../services/sinapiService', async (importOriginal) => {
  const real = await importOriginal<typeof import('../services/sinapiService')>();
  return { ...real, sinapiService: { getItemsByCodes: (...a: unknown[]) => getItemsByCodes(...a), getReferences: () => getReferences() } };
});
vi.mock('../services/blueprintMaterialService', () => ({ blueprintMaterialService: { byCodigos: vi.fn(async () => []) } }));

// Hoisted: o `sinapiService` real (importOriginal) já consulta o banco ao ser importado.
const banco = vi.hoisted(() => {
  const estado = { settingsDoProjeto: {} as Record<string, unknown> };
  const consulta = (tabela: string) => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.not = () => q;
    q.neq = () => q;
    q.order = () => q;
    q.limit = () => Promise.resolve({ data: [], error: null, count: 0 });
    q.in = () => Promise.resolve({ data: [], error: null });
    q.single = () => Promise.resolve({ data: tabela === 'projects' ? { settings: estado.settingsDoProjeto } : null, error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok);
    return q;
  };
  return { estado, consulta };
});
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => banco.consulta(t), rpc: () => Promise.resolve({ data: [], error: null }) } }));

import { referenciaDoOrcamento, resolverItens } from '../services/blueprintBudgetService';

describe('preço da Planta = preço do orçamento de destino', () => {
  beforeEach(() => {
    getItemsByCodes.mockClear();
    banco.estado.settingsDoProjeto = {};
  });

  it('resolverItens repassa UF, encargos e competência ao catálogo', async () => {
    await resolverItens(['87251'], 'org-1', { state: 'MG', chargeType: 'DESONERADO', referenceDate: '2026-10-01' });
    expect(getItemsByCodes).toHaveBeenCalledWith(['87251'], 'MG', 'DESONERADO', '2026-10-01');
  });

  it('sem referência, o catálogo recebe o padrão (undefined), como antes', async () => {
    await resolverItens(['87251'], 'org-1');
    expect(getItemsByCodes).toHaveBeenCalledWith(['87251'], undefined, undefined, undefined);
  });

  it('referenciaDoOrcamento lê os settings e converte o rótulo legado MM/AAAA', async () => {
    banco.estado.settingsDoProjeto = { location: 'MG', socialChargesMode: 'NAO_DESONERADO', referenceMonth: '10/2026' };
    expect(await referenciaDoOrcamento('prj-1')).toEqual({ state: 'MG', chargeType: 'NAO_DESONERADO', referenceDate: '2026-10-01' });
  });

  it('orçamento sem competência fixada usa a mais recente publicada (como o editor)', async () => {
    banco.estado.settingsDoProjeto = { location: 'SP' };
    expect(await referenciaDoOrcamento('prj-1')).toEqual({ state: 'SP', chargeType: undefined, referenceDate: '2026-11-01' });
  });
});
