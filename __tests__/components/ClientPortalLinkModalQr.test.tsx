// @vitest-environment jsdom
/**
 * Janela "Link de Acesso" do Portal do Cliente — botão "QR code"
 * (plano docs/planos/2026-11-30-portal-cliente-link-whatsapp-qr-instalar.md, parte 2).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const TOKEN = '11111111-2222-3333-4444-555555555555';

vi.mock('../../services/clientPortalService', () => ({
    clientPortalService: {
        getTokenForClient: vi.fn(async () => ({ token: TOKEN, is_active: true, expires_at: '2027-12-31T00:00:00Z', last_used_at: null })),
        getCondominioForClient: vi.fn(async () => ({ unidades: [] })),
        buildPortalUrl: (t: string) => `https://app.exemplo/portal-cliente?token=${t}`,
        generateToken: vi.fn(),
        revokeToken: vi.fn(),
    },
}));
vi.mock('../../hooks/useOrgContext', () => ({
    useOrgContext: () => ({ orgId: 'org-1' }),
    useOrgWriteTarget: () => ({ resolveWriteOrg: vi.fn(), orgTargetModal: null }),
    targetOrgIds: () => [],
}));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../components/portal/ConvitePortalBloco', () => ({ default: () => null }));

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async (texto: string) => `data:image/png;base64,QR:${texto}`) } }));

import ClientPortalLinkModal from '../../components/client/ClientPortalLinkModal';

const LINK = `https://app.exemplo/portal-cliente?token=${TOKEN}`;
const cliente = { id: 'c1', name: 'José Roberto Gomes', phone: '11987654321', organization_id: 'org-1' } as any;

beforeEach(() => cleanup());

describe('ClientPortalLinkModal — QR code', () => {
    it('escondido até pedir; mostra o QR do link e o "Baixar imagem"', async () => {
        render(<ClientPortalLinkModal client={cliente} onClose={() => {}} />);
        const botao = await screen.findByRole('button', { name: /QR code/ });
        expect(screen.queryByAltText('QR code do link do portal')).not.toBeInTheDocument();
        fireEvent.click(botao);
        const img = await screen.findByAltText('QR code do link do portal');
        expect(img).toHaveAttribute('src', `data:image/png;base64,QR:${LINK}`);
        const baixar = screen.getByRole('link', { name: /Baixar imagem/ });
        expect(baixar).toHaveAttribute('download', 'portal-Jose_Roberto_Gomes.png');
        expect(baixar).toHaveAttribute('href', `data:image/png;base64,QR:${LINK}`);
        fireEvent.click(botao);
        expect(screen.queryByAltText('QR code do link do portal')).not.toBeInTheDocument();
    });

    it('revogar o link tira o QR da janela', async () => {
        render(<ClientPortalLinkModal client={cliente} onClose={() => {}} />);
        fireEvent.click(await screen.findByRole('button', { name: /QR code/ }));
        await screen.findByAltText('QR code do link do portal');
        fireEvent.click(screen.getByRole('button', { name: /Revogar acesso/ }));
        await waitFor(() => expect(screen.queryByAltText('QR code do link do portal')).not.toBeInTheDocument());
        expect(screen.getByText('Nenhum link ativo')).toBeInTheDocument();
    });
});
