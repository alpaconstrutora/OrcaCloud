// @vitest-environment jsdom
/**
 * Ficha do corretor › "Gerar Link de Acesso" (11/12/2026): o clique "não fazia nada".
 * O link ia para a organização do SELETOR DO TOPO — em "Todas" ela é nula (a seção
 * nem aparecia / o botão saía calado) e noutra org a RPC recusava com o erro engolido.
 * O link é do cadastro do corretor: vai para `broker.organization_id`, e erro aparece.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const generateToken = vi.fn();
const getTokenForBroker = vi.fn();
vi.mock('../../services/brokerPortalService', () => ({
    brokerPortalService: {
        generateToken: (...a: unknown[]) => generateToken(...a),
        getTokenForBroker: (...a: unknown[]) => getTokenForBroker(...a),
        buildPortalUrl: (t: string) => `https://app.exemplo/portal-corretor?token=${t}`,
        revokeToken: vi.fn(),
    },
}));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

import BrokerModal from '../../components/BrokerModal';

const corretor = { id: 'b1', name: 'Corretor Teste', email: 'c@exemplo.com', is_active: true, organization_id: 'org-do-corretor' } as any;

beforeEach(() => {
    cleanup();
    generateToken.mockReset();
    getTokenForBroker.mockReset();
    getTokenForBroker.mockResolvedValue(null);
});

describe('BrokerModal — gerar link', () => {
    it('topo em "Todas": a seção aparece e o link vai para a organização do cadastro', async () => {
        generateToken.mockResolvedValue('tok-novo');
        render(<BrokerModal isOpen onClose={() => {}} onSave={async () => {}} initialData={corretor} organizationId={undefined} />);
        const botao = await screen.findByRole('button', { name: /Gerar Link de Acesso/ });
        getTokenForBroker.mockResolvedValue({ token: 'tok-novo', is_active: true, expires_at: '2099-01-01T00:00:00Z' });
        fireEvent.click(botao);
        await waitFor(() => expect(generateToken).toHaveBeenCalledWith('b1', 'org-do-corretor'));
        expect(await screen.findByText(/tok-novo/)).toBeInTheDocument();
    });

    it('topo noutra organização: ainda usa a do cadastro', async () => {
        generateToken.mockResolvedValue('tok-novo');
        render(<BrokerModal isOpen onClose={() => {}} onSave={async () => {}} initialData={corretor} organizationId="org-do-topo" />);
        fireEvent.click(await screen.findByRole('button', { name: /Gerar Link de Acesso/ }));
        await waitFor(() => expect(generateToken).toHaveBeenCalledWith('b1', 'org-do-corretor'));
    });

    it('a RPC recusa: o motivo aparece na tela', async () => {
        generateToken.mockRejectedValue(new Error('Só owner ou admin da organização pode gerar ou revogar o link do portal.'));
        render(<BrokerModal isOpen onClose={() => {}} onSave={async () => {}} initialData={corretor} organizationId="org-do-corretor" />);
        fireEvent.click(await screen.findByRole('button', { name: /Gerar Link de Acesso/ }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Só owner ou admin');
    });
});
