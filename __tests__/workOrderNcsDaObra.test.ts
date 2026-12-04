import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * NC abertas no snapshot do Diário da obra (Qualidade SiAC fase 3a): `non_conformances` agora
 * guarda também NC de RECEBIMENTO (sem OE). O diário só lista NC das OEs da obra — filtro pela OE
 * (`work_orders!inner` + `project_id`): NC de recebimento nunca aparece nem conta dentro de OE/obra.
 * Uma leitura só, usada pelo `OperacionalDiary` (gerar) e por `workOrderService.reviewDiary`.
 */

const chamadas: { tabela: string; metodo: string; args: unknown[] }[] = [];
let respostaPorTabela: Record<string, { data: unknown; error: unknown }> = {};

function cadeia(tabela: string) {
  const r = () => respostaPorTabela[tabela] ?? { data: [], error: null };
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'update']) {
    c[m] = (...args: unknown[]) => { chamadas.push({ tabela, metodo: m, args }); return c; };
  }
  c.single = () => Promise.resolve(r());
  c.maybeSingle = () => Promise.resolve(r());
  c.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r()).then(ok, ko);
  return c;
}

vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => cadeia(t) } }));

import { workOrderService } from '../services/workOrderService';

const doNc = (metodo: string) => chamadas.filter((c) => c.tabela === 'non_conformances' && c.metodo === metodo);

beforeEach(() => {
  chamadas.length = 0;
  respostaPorTabela = {};
});

describe('NC abertas da obra (snapshot do diário)', () => {
  it('ncsAbertasDaObra: só NC de OE da obra (inner join pela OE), abertas ou em tratamento, sem o embed', async () => {
    respostaPorTabela.non_conformances = {
      data: [{ id: 'nc1', description: 'Fôrma torta', severity: 'major', status: 'open', work_order: { project_id: 'p1' } }],
      error: null,
    };
    const r = await workOrderService.ncsAbertasDaObra('p1');
    expect(doNc('select')[0].args[0]).toContain('work_order:work_orders!inner(project_id)');
    expect(doNc('eq').map((c) => c.args)).toEqual([['work_order.project_id', 'p1']]);
    expect(doNc('in').map((c) => c.args)).toEqual([['status', ['open', 'in_treatment']]]);
    expect(r).toEqual([{ id: 'nc1', description: 'Fôrma torta', severity: 'major', status: 'open' }]);
  });

  it('ncsAbertasDaObra: erro sobe (não vira snapshot sem NC calado)', async () => {
    respostaPorTabela.non_conformances = { data: null, error: { message: 'permission denied' } };
    await expect(workOrderService.ncsAbertasDaObra('p1')).rejects.toMatchObject({ message: 'permission denied' });
  });

  it('reviewDiary grava no snapshot só as NC das OEs da obra do diário', async () => {
    respostaPorTabela.site_diary = { data: { project_id: 'p1', diary_date: '2026-12-04' }, error: null };
    respostaPorTabela.work_orders = { data: [], error: null };
    respostaPorTabela.non_conformances = {
      data: [{ id: 'nc1', description: 'Fôrma torta', severity: 'major', status: 'open', work_order: { project_id: 'p1' } }],
      error: null,
    };
    await workOrderService.reviewDiary('d1', {});
    expect(doNc('eq').map((c) => c.args)).toEqual([['work_order.project_id', 'p1']]);
    const update = chamadas.find((c) => c.tabela === 'site_diary' && c.metodo === 'update');
    expect((update?.args[0] as { snapshot: { nonConformances: unknown[] } }).snapshot.nonConformances)
      .toEqual([{ id: 'nc1', description: 'Fôrma torta', severity: 'major', status: 'open' }]);
  });
});

describe('NC de recebimento (sem OE) — tratada na Qualidade', () => {
  it('lerNC: a NC inteira pelo id (vale para NC sem OE: a RLS de recebimento recorta); sem linha → null', async () => {
    respostaPorTabela.non_conformances = { data: { id: 'nc-r', work_order_id: null, receipt_quality_id: 'q-1', status: 'open' }, error: null };
    const nc = await workOrderService.lerNC('nc-r');
    expect(doNc('select')[0].args[0]).toBe('*');
    expect(doNc('eq').map((c) => c.args)).toEqual([['id', 'nc-r']]);
    expect(nc).toMatchObject({ id: 'nc-r', work_order_id: null });
    respostaPorTabela.non_conformances = { data: null, error: null };
    expect(await workOrderService.lerNC('nc-r')).toBeNull();
  });

  it('lerNC: erro sobe', async () => {
    respostaPorTabela.non_conformances = { data: null, error: { message: 'permission denied' } };
    await expect(workOrderService.lerNC('nc-r')).rejects.toMatchObject({ message: 'permission denied' });
  });
});
