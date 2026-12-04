// @vitest-environment jsdom
/**
 * "Link para o cliente" no Estoque em 3D do corretor (E2 de docs/planos/2026-12-02-espelho-publico-do-comprador.md):
 * gerar, copiar, WhatsApp, QR e desativar — só pelo token do portal.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,QR') } }));
vi.mock('../../services/espelhoPublicoService', async (importOriginal) => {
    const real = await importOriginal<typeof import('../../services/espelhoPublicoService')>();
    return { ...real, espelhoPublicoService: { meusLinks: vi.fn(), gerarLink: vi.fn(), revogarLink: vi.fn() } };
});

import LinkDoComprador from '../../components/broker/LinkDoComprador';
import { espelhoPublicoService } from '../../services/espelhoPublicoService';

const svc = espelhoPublicoService as unknown as Record<'meusLinks' | 'gerarLink' | 'revogarLink', ReturnType<typeof vi.fn>>;
const TOKEN = 'f'.repeat(64);
const URL_DO_LINK = `${window.location.origin}/espelho/${TOKEN}`;

beforeEach(() => {
    vi.clearAllMocks();
    svc.meusLinks.mockResolvedValue([]);
    svc.gerarLink.mockResolvedValue({ token: TOKEN, building_id: 'predio', criado_em: '2026-12-04T15:00:00Z' });
    svc.revogarLink.mockResolvedValue(undefined);
});

describe('LinkDoComprador', () => {
    it('dentro do app (sem token do portal): Gerar fica desligado e diz por quê', () => {
        render(<LinkDoComprador portalToken={null} buildingId="predio" buildingName="Garden" />);
        const gerar = screen.getByRole('button', { name: /Gerar link/ });
        expect(gerar).toBeDisabled();
        expect(screen.getByText('O link para o cliente é gerado no portal do corretor, aberto pelo link de acesso dele.')).toBeTruthy();
        expect(svc.meusLinks).not.toHaveBeenCalled();
    });

    it('gera o link do prédio e oferece copiar, WhatsApp e QR', async () => {
        render(<LinkDoComprador portalToken="portal-tok" buildingId="predio" buildingName="Garden" />);
        await waitFor(() => expect(screen.getByRole('button', { name: /Gerar link/ })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: /Gerar link/ }));
        expect(svc.gerarLink).toHaveBeenCalledWith('portal-tok', 'predio');
        expect(((await screen.findByLabelText('Endereço do link para o cliente')) as HTMLInputElement).value).toBe(URL_DO_LINK);
        const wa = screen.getByRole('link', { name: /Enviar no WhatsApp/ }).getAttribute('href')!;
        expect(decodeURIComponent(wa)).toBe(`https://wa.me/?text=Veja o Garden em 3D, com as unidades disponíveis, os valores e a condição de pagamento: ${URL_DO_LINK}`);
        fireEvent.click(screen.getByRole('button', { name: /QR code/ }));
        expect(((await screen.findByAltText('QR code do link do Garden')) as HTMLImageElement).src).toBe('data:image/png;base64,QR');
    });

    it('mostra o link que já existe para o prédio e desativa só depois de confirmar', async () => {
        svc.meusLinks.mockResolvedValue([
            { token: 'e'.repeat(64), building_id: 'outro', criado_em: '' },
            { token: TOKEN, building_id: 'predio', criado_em: '' },
        ]);
        render(<LinkDoComprador portalToken="portal-tok" buildingId="predio" buildingName="Garden" />);
        expect(((await screen.findByLabelText('Endereço do link para o cliente')) as HTMLInputElement).value).toBe(URL_DO_LINK);

        fireEvent.click(screen.getByRole('button', { name: 'Desativar' }));
        expect(svc.revogarLink).not.toHaveBeenCalled();
        const dialogo = screen.getByRole('alertdialog', { name: 'Desativar o link' });
        fireEvent.click(dialogo.querySelector('button')!);
        await waitFor(() => expect(svc.revogarLink).toHaveBeenCalledWith('portal-tok', TOKEN));
        expect(await screen.findByText('Link desativado. Quem tiver o endereço não abre mais.')).toBeTruthy();
        expect(screen.getByRole('button', { name: /Gerar link/ })).toBeTruthy();
    });

    it('corretor sem acesso ao prédio: a mensagem do servidor aparece', async () => {
        svc.gerarLink.mockRejectedValue(new Error('Você não tem unidade deste empreendimento no seu portal.'));
        render(<LinkDoComprador portalToken="portal-tok" buildingId="predio" buildingName="Garden" />);
        await waitFor(() => expect(screen.getByRole('button', { name: /Gerar link/ })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: /Gerar link/ }));
        expect((await screen.findByRole('alert')).textContent).toBe('Você não tem unidade deste empreendimento no seu portal.');
    });
});
