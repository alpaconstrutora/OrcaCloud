// @vitest-environment jsdom
/**
 * Checkout de obra no computador (`OrderReceiptModal`) — Qualidade SiAC fase 3a: pedido 'Entregue'
 * sem saldo a receber e só com material RETIDO aguardando decisão não abre a conferência vazia;
 * mostra que espera a decisão da qualidade (docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { PedidoAberto } from '../../services/recebimentoFonte';

vi.mock('../../lib/supabase', () => ({ supabase: {} }));
const abrir = vi.hoisted(() => vi.fn());
vi.mock('../../services/recebimentoFonte', async importOriginal => ({
    ...(await importOriginal<typeof import('../../services/recebimentoFonte')>()),
    criarFonteRecebimento: () => ({
        modo: 'logado', listar: vi.fn(), abrir, receber: vi.fn(), registrarRetirada: vi.fn(), enviarDocumento: vi.fn(), assinar: vi.fn(async () => ({})),
    }),
}));

import OrderReceiptModal from '../../components/OrderReceiptModal';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { PurchaseOrder } from '../../types';

const lote = (destino: 'retido' | 'aceito_restricao') => ({
    id: 'q1', controlled_item_id: 'mat-cim', material: 'Cimento Portland', lote: 'L-1', sem_lote: false, validade: null,
    quantidade: 10, ficha_resultado: 'reprovado' as const, quantidade_reprovada: 2, destino, problema: 'umidade',
    restricao: null, decidido_em: null,
});

const pedido = (destino: 'retido' | 'aceito_restricao', recebida = 10): PedidoAberto => ({
    id: 'po1', numero: 'PC-001', org_id: 'o1', org_nome: 'Alpa', obra: 'Garden', fornecedor: 'Casa do Cimento',
    status: 'Entregue', fob: false, previsao: null, versao: 4, notas_recebimento: null, data_retirada: null, retirado_por: null,
    itens: [{ indice: 0, code: 'C1', description: 'Cimento', unit: 'sc', quantity: 10, controlledItemId: 'mat-cim', material: null }],
    colaboradores: [], divergencias: [], documentos: [],
    conferencias: [{
        id: 'r1', status: 'Parcial', recebido_em: '2026-12-04T10:00:00Z', notas: null, foto: null, origem: 'APP', recebido_por: 'Ana',
        itens: [{ indice: 0, code: 'C1', description: 'Cimento', unit: 'sc', pedida: 10, recebida, problema: null, obs: null, lotes: [lote(destino)] }],
    }],
});

const montar = () => render(
    <ConfirmProvider>
        <OrderReceiptModal order={{ id: 'po1', number: 'PC-001' } as PurchaseOrder} onClose={() => {}} onSave={() => {}} />
    </ConfirmProvider>,
);

describe('OrderReceiptModal — retido aguardando decisão', () => {
    it('sem saldo e só retido pendente: mostra a espera, sem o formulário de conferir', async () => {
        abrir.mockResolvedValueOnce(pedido('retido'));
        montar();
        expect(await screen.findByText('Aguardando a decisão da qualidade sobre o material retido.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /recebimento|divergência/i })).toBeNull();
    });

    it('com saldo, mesmo com retido pendente: confere normalmente', async () => {
        abrir.mockResolvedValueOnce(pedido('retido', 6));
        montar();
        expect(await screen.findByLabelText('Quantidade recebida')).toBeTruthy();
        expect(screen.queryByText('Aguardando a decisão da qualidade sobre o material retido.')).toBeNull();
    });
});
