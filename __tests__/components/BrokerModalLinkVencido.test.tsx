// @vitest-environment jsdom
/**
 * Ficha do corretor › Acesso ao Portal: link vencido não pode aparecer como ativo.
 *
 * Caso real (11/12/2026): o corretor Geraldo Salles (Alpa) recebia "Link inválido
 * ou expirado" enquanto a ficha mostrava o link em verde, porque a tela olhava só
 * `is_active` e o token tinha vencido em 26/10 (`broker_portal_get_data` exige
 * `expires_at > now()`).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';

const getTokenForBroker = vi.fn();
vi.mock('../../services/brokerPortalService', () => ({
    brokerPortalService: {
        getTokenForBroker: (...a: unknown[]) => getTokenForBroker(...a),
        buildPortalUrl: (t: string) => `https://app.exemplo/portal-corretor?token=${t}`,
        generateToken: vi.fn(),
        revokeToken: vi.fn(),
    },
}));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

import BrokerModal from '../../components/BrokerModal';

const corretor = { id: 'b1', name: 'Corretor Teste', email: 'c@exemplo.com', is_active: true } as any;
const abrir = () => render(
    <BrokerModal isOpen onClose={() => {}} onSave={async () => {}} initialData={corretor} organizationId="org-1" />,
);

beforeEach(() => { cleanup(); getTokenForBroker.mockReset(); });

describe('BrokerModal — situação do link do portal', () => {
    it('link vencido: diz que expirou e oferece gerar um novo, sem mostrar o link', async () => {
        getTokenForBroker.mockResolvedValue({ token: 'tok-velho', is_active: true, expires_at: '2026-10-26T19:38:19Z' });
        abrir();
        expect(await screen.findByText(/Link expirado em 26\/10\/2026/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Gerar novo link/ })).toBeInTheDocument();
        expect(screen.queryByText(/tok-velho/)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Copiar Link/ })).not.toBeInTheDocument();
    });

    it('link dentro da validade: mostra o link e o copiar', async () => {
        getTokenForBroker.mockResolvedValue({ token: 'tok-bom', is_active: true, expires_at: '2099-01-01T00:00:00Z' });
        abrir();
        expect(await screen.findByText(/tok-bom/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Copiar Link/ })).toBeInTheDocument();
        expect(screen.queryByText(/Link expirado/)).not.toBeInTheDocument();
    });
});
