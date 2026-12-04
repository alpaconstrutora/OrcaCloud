import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 3-Way Match × FVM (Qualidade SiAC fase 3a): o recebido de cada item é o que CONTA
 * (recebida − devolvida − retida sem decisão) — `matchService` lê os lotes de cada item do
 * recibo junto (`purchase_receipt_item_quality`) e soma por `utils/recebidoPorItem`.
 */

const chamadas: { tabela: string; metodo: string; args: unknown[] }[] = [];
let respostaPorTabela: Record<string, { data: unknown; error: unknown }> = {};

function cadeia(tabela: string) {
  const r = () => respostaPorTabela[tabela] ?? { data: null, error: null };
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in']) {
    c[m] = (...args: unknown[]) => { chamadas.push({ tabela, metodo: m, args }); return c; };
  }
  c.single = () => Promise.resolve(r());
  c.maybeSingle = () => Promise.resolve(r());
  c.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r()).then(ok, ko);
  return c;
}

vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => cadeia(t) } }));

import { matchService } from '../services/matchService';

beforeEach(() => {
  chamadas.length = 0;
  respostaPorTabela = {
    purchase_orders: {
      data: { id: 'po1', number: 'PC-001', supplier_id: 's1', items: [
        { code: 'C1', description: 'Cimento', unit: 'sc', quantity: 200, unitPrice: 10, total: 2000 },
        { code: 'P1', description: 'Prego', unit: 'kg', quantity: 10, unitPrice: 5, total: 50 },
      ] },
      error: null,
    },
    suppliers: { data: { name: 'Casa do Cimento' }, error: null },
    nfe_invoices: { data: [], error: null },
  };
});

describe('matchService.getThreeWayMatch — FVM', () => {
  it('lê os lotes de cada item do recibo e não soma o devolvido nem o retido sem decisão', async () => {
    respostaPorTabela.purchase_receipts = {
      data: [{
        id: 'r1', status: 'Parcial',
        purchase_receipt_items: [
          { order_item_code: 'C1', description: 'Cimento', unit: 'sc', quantity_received: 200,
            purchase_receipt_item_quality: [
              { destino: 'devolvido', quantidade_reprovada: 20 },
              { destino: 'retido', quantidade_reprovada: '5' },
            ] },
          { order_item_code: 'P1', description: 'Prego', unit: 'kg', quantity_received: 10, purchase_receipt_item_quality: null },
        ],
      }],
      error: null,
    };
    const r = await matchService.getThreeWayMatch('po1');
    const sel = chamadas.find((c) => c.tabela === 'purchase_receipts' && c.metodo === 'select')?.args[0] as string;
    expect(sel).toContain('purchase_receipt_item_quality(destino, quantidade_reprovada)');
    expect(r?.lines.map((l) => l.receivedQty)).toEqual([175, 10]);
    expect(r?.lines.map((l) => l.qtyStatus)).toEqual(['partial', 'ok']);
  });

  it('erro na leitura dos recibos sobe — não vira "recebido 0" calado', async () => {
    respostaPorTabela.purchase_receipts = { data: null, error: { message: 'Could not find a relationship', code: 'PGRST200' } };
    await expect(matchService.getThreeWayMatch('po1')).rejects.toMatchObject({ message: 'Could not find a relationship' });
  });
});
