// @vitest-environment jsdom
/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md, Task 6): o investidor cadastrado
 * abre a apresentação de dentro do portal. O token do portal fica na memória (nunca em endereço ou texto) e o interesse
 * segue o caminho de hoje (fn_investor_portal_submit_interest).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('leaflet', () => ({ default: {} }));
const lerPeloPortal = vi.fn();
vi.mock('../../services/landingDaOportunidadeService', () => ({
    landingService: { lerPeloPortal: (...a: unknown[]) => lerPeloPortal(...a) },
}));
const submitInterestByToken = vi.fn();
vi.mock('../../services/investorPortalTokenService', () => ({
    investorPortalTokenService: { submitInterestByToken: (...a: unknown[]) => submitInterestByToken(...a) },
}));

import LandingNoPortal from '../../components/landing/LandingNoPortal';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';

const TOKEN = 'tok-secreto-9f3';

beforeEach(() => {
    lerPeloPortal.mockReset(); submitInterestByToken.mockReset();
    window.open = vi.fn() as never;
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as never;
});
afterEach(cleanup);

const ativa = {
    estado: 'ativa' as const,
    oportunidade: naVitrine({ id: 'opp1', organization_id: 'g', title: 'Garden Cambuhy', ticket_min: 100000, contato_whatsapp: '(19) 99999-0000' }),
    versao: null,
    destinatario: { nome: 'Carlos Investidor', telefone: '(19) 97777-6666' },
};

describe('LandingNoPortal', () => {
    it('lê pelo token do portal, registra pelo caminho do investidor e não expõe o token', async () => {
        lerPeloPortal.mockResolvedValue(ativa);
        submitInterestByToken.mockResolvedValue('i1');
        const { container } = render(<LandingNoPortal portalToken={TOKEN} opportunityId="opp1" onVoltar={() => {}} />);
        expect(((await screen.findByLabelText('Seu nome')) as HTMLInputElement).value).toBe('Carlos Investidor');
        expect(lerPeloPortal).toHaveBeenCalledWith(TOKEN, 'opp1');

        fireEvent.change(screen.getByLabelText('Quanto pretende investir'), { target: { value: '15000000' } });
        fireEvent.click(screen.getByRole('button', { name: 'Tenho interesse' }));
        await waitFor(() => expect(submitInterestByToken).toHaveBeenCalledWith(TOKEN, expect.objectContaining({
            opportunityId: 'opp1', valor: 150000, name: 'Carlos Investidor', phone: '(19) 97777-6666', role: 'investidor',
        })));
        await screen.findByText(/Interesse registrado/);

        expect(container.innerHTML).not.toContain(TOKEN);
        expect(window.location.href).not.toContain(TOKEN);
    });

    it('"Voltar ao portal" fecha', async () => {
        lerPeloPortal.mockResolvedValue(ativa);
        const onVoltar = vi.fn();
        render(<LandingNoPortal portalToken={TOKEN} opportunityId="opp1" onVoltar={onVoltar} />);
        await screen.findByLabelText('Seu nome');
        fireEvent.click(screen.getByRole('button', { name: 'Voltar ao portal' }));
        expect(onVoltar).toHaveBeenCalledTimes(1);
    });

    it('apresentação indisponível: aviso e volta', async () => {
        lerPeloPortal.mockResolvedValue(null);
        const onVoltar = vi.fn();
        render(<LandingNoPortal portalToken={TOKEN} opportunityId="opp1" onVoltar={onVoltar} />);
        expect(await screen.findByText('Esta apresentação não está disponível.')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Voltar ao portal' }));
        expect(onVoltar).toHaveBeenCalled();
    });
});
