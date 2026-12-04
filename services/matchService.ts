import { supabase } from '../lib/supabase';
import type { PurchaseOrderItem } from '../types/supplyChain';
import { unitarioEfetivoDoItem, valorEfetivoDoItem } from '../utils/pedidoItemValor';
import { recebidoPorItem } from '../utils/recebidoPorItem';
import type { LoteQueConta } from '../lib/recebimento';

// ── Tipos do 3-Way Match ──────────────────────────────────────────────────────

export type MatchStatus = 'ok' | 'partial' | 'excess' | 'missing' | 'pending';

export interface MatchLine {
  code: string;
  description: string;
  unit: string;
  orderedQty: number;
  orderedValue: number;
  receivedQty: number;
  invoicedValue: number;   // proporcional da NF pelo peso do item no pedido
  qtyStatus: MatchStatus;
  valueStatus: MatchStatus;
}

export interface ThreeWayMatchData {
  orderId: string;
  orderNumber: string;
  supplierName: string;
  orderTotal: number;
  receiptTotal: number;    // soma dos quantitativos recebidos * preço do pedido
  invoiceTotal: number;    // soma das NF-es vinculadas
  lines: MatchLine[];
  invoices: { id: string; issuerName: string; total: number; approvedAt: string | null }[];
  overallStatus: MatchStatus;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function qtyStatus(ordered: number, received: number): MatchStatus {
  if (received === 0)             return 'missing';
  if (received === ordered)       return 'ok';
  if (received < ordered)         return 'partial';
  return 'excess';
}

function valueStatus(ordered: number, invoiced: number): MatchStatus {
  if (invoiced === 0)                          return 'pending';
  const pct = Math.abs(invoiced - ordered) / ordered;
  if (pct <= 0.005)                            return 'ok';      // tolerância 0,5%
  if (invoiced < ordered)                      return 'partial';
  return 'excess';
}

function worstStatus(statuses: MatchStatus[]): MatchStatus {
  const rank: Record<MatchStatus, number> = { ok: 0, pending: 1, partial: 2, missing: 3, excess: 3 };
  return statuses.sort((a, b) => rank[b] - rank[a])[0] ?? 'ok';
}

// ── Service ──────────────────────────────────────────────────────────────────

export const matchService = {
  async getThreeWayMatch(orderId: string): Promise<ThreeWayMatchData | null> {
    // 1. Pedido
    //
    // ⚠️ Aqui havia `suppliers(name)` como embed. `purchase_orders` NÃO tem FK
    // para `suppliers` (confirmado em pg_constraint: as FKs são para
    // cost_centers_v2, companies, organizations, plano_de_contas e projects),
    // então o PostgREST recusava a consulta inteira com HTTP 400 — e o
    // `if (orderErr || !order) return null` transformava isso em "Pedido não
    // encontrado" na tela. O 3-Way Match nunca carregou para ninguém, e a
    // mensagem que ele mostrava culpava o pedido em vez de admitir a falha.
    //
    // O `orderService.listOrders` já resolvia isso buscando o fornecedor numa
    // consulta separada, com comentário explicando; este serviço não recebeu o
    // mesmo tratamento.
    const { data: order, error: orderErr } = await supabase
      .from('purchase_orders')
      .select('id, number, supplier_id, items')
      .eq('id', orderId)
      .single<{
        id: string; number: string; supplier_id: string;
        items: PurchaseOrderItem[];
      }>();
    // Falha de consulta NÃO é "pedido inexistente": propaga, para a tela poder
    // dizer a verdade. Só `null` significa mesmo "não achei o pedido".
    if (orderErr) throw orderErr;
    if (!order) return null;

    const { data: supplier } = await supabase
      .from('suppliers')
      .select('name')
      .eq('id', order.supplier_id)
      .maybeSingle<{ name: string }>();

    // 2. Recebimentos — com os lotes da FVM de cada item (Qualidade SiAC fase 3a): o devolvido e
    // o retido sem decisão não contam como recebidos (utils/recebidoPorItem → quantidadeQueConta).
    // A RLS de `purchase_receipt_item_quality` é de membro da org do pedido; quem não a lê recebe
    // a lista de lotes vazia (= a quantidade recebida inteira, como antes).
    const { data: receipts, error: receiptsErr } = await supabase
      .from('purchase_receipts')
      .select('id, status, purchase_receipt_items(order_item_code, description, unit, quantity_received, purchase_receipt_item_quality(destino, quantidade_reprovada))')
      .eq('order_id', orderId);
    // Falha na leitura dos recibos (ex.: o embed dos lotes) sobe — calada, viraria "recebido 0".
    if (receiptsErr) throw receiptsErr;

    // 3. NF-es vinculadas a este pedido
    const { data: invoices } = await supabase
      .from('nfe_invoices')
      .select('id, issuer_name, total_value, approved_at')
      .eq('purchase_order_id', orderId);

    const orderItems: PurchaseOrderItem[] = order.items ?? [];

    // ── Recebido por item ──────────────────────────────────────────────────
    // Por código E, sem código, por descrição + unidade (utils/recebidoPorItem).
    // Só por código, todo item avulso (code '') caía na mesma chave e cada
    // linha mostrava a soma do pedido inteiro — PCO-011-017-0002, 19/10/2026.
    type LoteRecebido = { destino: LoteQueConta['destino'] | null; quantidade_reprovada: number | string | null };
    type LinhaRecebida = {
      order_item_code: string | null; description: string | null; unit: string | null; quantity_received: number;
      purchase_receipt_item_quality?: LoteRecebido[] | null;
    };
    const recebidos = (receipts ?? []).flatMap(r =>
      ((r.purchase_receipt_items as LinhaRecebida[] | null) ?? []).map(i => ({
        code: i.order_item_code,
        description: i.description,
        unit: i.unit,
        quantityReceived: Number(i.quantity_received),
        lotes: (i.purchase_receipt_item_quality ?? []).map(q => ({
          destino: q.destino, quantidadeReprovada: Number(q.quantidade_reprovada) || 0,
        })),
      })),
    );
    const recebidoDoItem = recebidoPorItem(orderItems, recebidos);
    // Valor do item = cotado quando houver, senão referência (utils/pedidoItemValor);
    // item sem total gravado cai no produto qty × unitário efetivo.
    const valorDoItem = (i: PurchaseOrderItem) => valorEfetivoDoItem(i) || i.quantity * unitarioEfetivoDoItem(i);
    const orderTotal  = orderItems.reduce((s, i) => s + valorDoItem(i), 0);
    const invoiceTotal = (invoices ?? []).reduce((s, i) => s + Number(i.total_value), 0);

    // ── Construir linhas ───────────────────────────────────────────────────
    const lines: MatchLine[] = orderItems.map((item, idx) => {
      const rcvd    = recebidoDoItem[idx] ?? 0;
      const weight  = orderTotal > 0 ? valorDoItem(item) / orderTotal : 0;
      const invPart = invoiceTotal * weight;

      return {
        code:          item.code,
        description:   item.description,
        unit:          item.unit,
        orderedQty:    item.quantity,
        orderedValue:  valorDoItem(item),
        receivedQty:   rcvd,
        invoicedValue: invPart,
        qtyStatus:     qtyStatus(item.quantity, rcvd),
        valueStatus:   valueStatus(valorDoItem(item), invPart),
      };
    });

    const receiptTotal = lines.reduce((s, l) => {
      const unitPrice = orderTotal > 0 ? l.orderedValue / (l.orderedQty || 1) : 0;
      return s + l.receivedQty * unitPrice;
    }, 0);

    const overallStatus = worstStatus([
      ...lines.map(l => l.qtyStatus),
      valueStatus(orderTotal, invoiceTotal),
    ]);

    return {
      orderId,
      orderNumber: order.number,
      supplierName: supplier?.name ?? '—',
      orderTotal,
      receiptTotal,
      invoiceTotal,
      lines,
      invoices: (invoices ?? []).map(i => ({
        id: i.id,
        issuerName: i.issuer_name,
        total: Number(i.total_value),
        approvedAt: i.approved_at,
      })),
      overallStatus,
    };
  },
};
