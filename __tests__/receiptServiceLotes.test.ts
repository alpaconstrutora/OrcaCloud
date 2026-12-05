/**
 * Detalhe do pedido no computador (teste real da fase 3a, 04/12/2026): com só o retido
 * pendente, o "Receber" seguia ligado. O detalhe já lê os recibos (`receiptService.listByOrder`);
 * eles passam a trazer os lotes da FVM e o índice do item, para a tela decidir com a MESMA regra
 * do celular (`aguardandoDecisaoDoRetido` de lib/recebimento.ts) — sem leitura nova.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const select = vi.fn();
vi.mock('../lib/supabase', () => ({
    supabase: {
        from: vi.fn(() => ({
            select: (...a: unknown[]) => {
                select(...a);
                const q = { eq: () => q, order: async () => ({ data: LINHAS, error: null }) };
                return q;
            },
        })),
    },
}));

import { receiptService, anterioresDosRecibos } from '../services/receiptService';
import { aguardandoDecisaoDoRetido, saldoPorItem } from '../lib/recebimento';

const item = (o: Record<string, unknown>) => ({
    id: 'i', receipt_id: 'r', order_item_code: 'C1', description: 'Cimento', unit: 'un',
    quantity_ordered: 10, quantity_received: 0, issue: null, notes: null, order_item_index: 0, ...o,
});
// O caso do teste real: Cimento 10 (8 na conf. 1, com 1 retido; 2 na conf. 2) e Prego 5.
let LINHAS: unknown[] = [];

const ITENS = [
    { code: 'C1', description: 'Cimento', unit: 'un', quantity: 10 },
    { code: 'P1', description: 'Prego', unit: 'un', quantity: 5 },
];

beforeEach(() => {
    select.mockClear();
    LINHAS = [
        { id: 'r2', order_id: 'po', received_at: '2026-12-04T19:51:00Z', status: 'Parcial', version: 1, created_at: '2026-12-04T19:51:00Z',
          purchase_receipt_items: [item({ quantity_ordered: 2, quantity_received: 2, purchase_receipt_item_quality: [] })] },
        { id: 'r1', order_id: 'po', received_at: '2026-12-04T19:48:00Z', status: 'Parcial', version: 1, created_at: '2026-12-04T19:48:00Z',
          purchase_receipt_items: [
              item({ quantity_received: 8, purchase_receipt_item_quality: [
                  { destino: null, quantidade_reprovada: 0 }, { destino: 'retido', quantidade_reprovada: '1' }] }),
              item({ order_item_code: 'P1', description: 'Prego', quantity_ordered: 5, quantity_received: 5, order_item_index: 1 }),
          ] },
    ];
});

describe('receiptService.listByOrder traz os lotes da FVM e o índice do item', () => {
    it('lê os lotes no MESMO select dos recibos (embed), sem consulta nova', async () => {
        await receiptService.listByOrder('po');
        expect(select).toHaveBeenCalledTimes(1);
        expect(String(select.mock.calls[0][0])).toContain('purchase_receipt_item_quality(destino, quantidade_reprovada)');
    });

    it('mapeia lotes e índice; item sem a chave (RPC do portal do fornecedor) fica sem lotes', async () => {
        const recibos = await receiptService.listByOrder('po');
        expect(recibos[1].items[0].lotes).toEqual([{ destino: null, quantidadeReprovada: 0 }, { destino: 'retido', quantidadeReprovada: 1 }]);
        expect(recibos[1].items[1].orderItemIndex).toBe(1);
        expect(recibos[1].items[1].lotes).toEqual([]);
        expect(receiptService.mapReceiptItem({ quantity_received: 3 }).lotes).toEqual([]);
    });
});

describe('anterioresDosRecibos + a regra do celular', () => {
    it('só sobra o retido: aguardando a decisão da qualidade (o "Receber" não confere nada)', async () => {
        const anteriores = anterioresDosRecibos(await receiptService.listByOrder('po'));
        const saldo = saldoPorItem(ITENS, anteriores);
        expect(saldo).toEqual([0, 0]);
        expect(aguardandoDecisaoDoRetido(saldo, anteriores)).toBe(true);
    });

    it('com saldo, ou com o retido já decidido: segue recebendo', async () => {
        const so1 = anterioresDosRecibos((await receiptService.listByOrder('po')).slice(1));
        expect(aguardandoDecisaoDoRetido(saldoPorItem(ITENS, so1), so1)).toBe(false);
        (LINHAS[1] as { purchase_receipt_items: { purchase_receipt_item_quality?: { destino: string }[] }[] })
            .purchase_receipt_items[0].purchase_receipt_item_quality![1].destino = 'aceito_restricao';
        const decidido = anterioresDosRecibos(await receiptService.listByOrder('po'));
        expect(aguardandoDecisaoDoRetido(saldoPorItem(ITENS, decidido), decidido)).toBe(false);
    });
});
