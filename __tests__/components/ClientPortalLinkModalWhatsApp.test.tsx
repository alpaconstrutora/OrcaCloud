// @vitest-environment jsdom
/**
 * Janela "Link de Acesso" do Portal do Cliente — botão "Enviar por WhatsApp"
 * (plano docs/planos/2026-11-30-portal-cliente-link-whatsapp-qr-instalar.md, parte 1).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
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

import ClientPortalLinkModal, { mensagemDoLinkDoPortal } from '../../components/client/ClientPortalLinkModal';

const LINK = `https://app.exemplo/portal-cliente?token=${TOKEN}`;
const cliente = (extra: Record<string, unknown>) => ({ id: 'c1', name: 'José Roberto Gomes', organization_id: 'org-1', ...extra }) as any;

beforeEach(() => cleanup());

describe('mensagemDoLinkDoPortal', () => {
    it('usa o apelido quando há', () => {
        expect(mensagemDoLinkDoPortal({ name: 'José Roberto Gomes', nickname: 'Zé' }, LINK))
            .toBe(`Olá, Zé! Este é o seu acesso ao Portal do Cliente: ${LINK}`);
    });
    it('sem apelido, o primeiro nome', () => {
        expect(mensagemDoLinkDoPortal({ name: '  José Roberto Gomes ' }, LINK))
            .toBe(`Olá, José! Este é o seu acesso ao Portal do Cliente: ${LINK}`);
    });
});

describe('ClientPortalLinkModal — Enviar por WhatsApp', () => {
    it('com telefone: abre a conversa do cliente com o link', async () => {
        render(<ClientPortalLinkModal client={cliente({ phone: '(11) 98765-4321' })} onClose={() => {}} />);
        const botao = await screen.findByRole('link', { name: /Enviar por WhatsApp/ });
        const href = new URL(botao.getAttribute('href')!);
        expect(href.origin + href.pathname).toBe('https://wa.me/5511987654321');
        expect(href.searchParams.get('text')).toBe(`Olá, José! Este é o seu acesso ao Portal do Cliente: ${LINK}`);
        expect(botao).toHaveAttribute('target', '_blank');
        expect(screen.queryByText(/sem telefone no cadastro/)).not.toBeInTheDocument();
    });

    it('sem telefone: o WhatsApp pede o contato, e a janela avisa', async () => {
        render(<ClientPortalLinkModal client={cliente({ phone: '' })} onClose={() => {}} />);
        const botao = await screen.findByRole('link', { name: /Enviar por WhatsApp/ });
        expect(botao.getAttribute('href')!.startsWith('https://wa.me/?text=')).toBe(true);
        expect(screen.getByText(/Cliente sem telefone no cadastro: escolha o contato no WhatsApp/)).toBeInTheDocument();
    });
});
