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
                items: [{ description: 'Cimento', quantity: 1, unit: 'kg', unit_price: 10, total: 10 }],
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
});
