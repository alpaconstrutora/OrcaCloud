// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

// Página pública do pedido (/pedido/<token>) — quem abre é o FORNECEDOR, pelo link que chega
// no WhatsApp/e-mail. O botão de entrar leva ao login EXCLUSIVO do Portal do Fornecedor
// (/portal-fornecedor), nunca à escolha de portais (/), que confunde o fornecedor (28/11/2026).
vi.mock('../../lib/supabase', () => ({
    supabase: {
        rpc: vi.fn(async () => ({
            data: {
                id: 'p1', number: 'PCO-015-001-0001', status: 'Enviado',
                // Itens crus do banco: o preço é `unitPrice` (camelCase) e, sem cotação, quotedUnitPrice é null.
                items: [{ description: 'Cimento', quantity: 2, unit: 'kg', unitPrice: 12.5, total: 25, quotedUnitPrice: null, quotedTotal: null }],
                created_at: '2026-11-28T12:00:00Z', supplier_name: 'MCC', project_name: '014 - Capitão Zeferino',
            },
            error: null,
        })),
    },
}));

import PublicOrderView from '../../components/PublicOrderView';

describe('PublicOrderView · entrar como fornecedor', () => {
    it('todo link de entrar leva ao login do Portal do Fornecedor, não à escolha de portais', async () => {
        render(<PublicOrderView token="tok" />);
        const links = await screen.findAllByRole('link', { name: /acessar/i });
        expect(links.length).toBe(2); // topo ("sistema completo") e o botão do fim
        for (const link of links) expect(link.getAttribute('href')).toBe('/portal-fornecedor');
    });

    it('o preço unitário vem de unitPrice (o item cru do banco) — nunca R$ NaN', async () => {
        render(<PublicOrderView token="tok" />);
        const linha = await screen.findByText(/2 kg ×/);
        expect(linha.textContent).not.toMatch(/NaN/);
        expect(linha.textContent?.replace(/\s/g, ' ')).toMatch(/R\$ 12,50/);
    });
});
