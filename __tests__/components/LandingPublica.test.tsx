// @vitest-environment jsdom
/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md, Task 4): a porta pública
 * `/apresentacao/<token>` — link que não vale, captação encerrada, e o "Tenho interesse" que registra e abre o WhatsApp.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('leaflet', () => ({ default: {} }));
const ler = vi.fn();
const registrarInteresse = vi.fn();
vi.mock('../../services/landingDaOportunidadeService', () => ({
    landingService: { ler: (...a: unknown[]) => ler(...a), registrarInteresse: (...a: unknown[]) => registrarInteresse(...a) },
}));

import LandingPublica from '../../components/landing/LandingPublica';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';

const T = 'b'.repeat(64);
const abrir = vi.fn();

beforeEach(() => {
    ler.mockReset(); registrarInteresse.mockReset(); abrir.mockReset();
    window.open = abrir as unknown as typeof window.open;
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as never;
});
afterEach(cleanup);

const ativa = (contato: string | null = '(19) 99999-0000') => ({
    estado: 'ativa' as const,
    oportunidade: naVitrine({ id: 'o1', organization_id: 'g', title: 'Garden Cambuhy', ticket_min: 100000, contato_whatsapp: contato }),
    versao: null,
    destinatario: { nome: 'Ana Souza', telefone: '(19) 98888-7777' },
});

const valor = () => screen.getByLabelText('Quanto pretende investir') as HTMLInputElement;
const botao = () => screen.getByRole('button', { name: 'Tenho interesse' }) as HTMLButtonElement;
const digitar = (reais: number) => fireEvent.change(valor(), { target: { value: String(reais * 100) } });

describe('LandingPublica', () => {
    it('link que não vale: só o aviso', async () => {
        ler.mockResolvedValue(null);
        render(<LandingPublica token={T} />);
        expect(await screen.findByText('Este link não está mais disponível.')).toBeTruthy();
        expect(screen.queryByRole('heading', { level: 1, name: /Garden/ })).toBeNull();
        expect(ler).toHaveBeenCalledWith(T);
    });

    it('captação encerrada sem contato: aviso e nenhum WhatsApp', async () => {
        ler.mockResolvedValue({ estado: 'encerrada', oportunidade: { title: 'Garden Cambuhy', contato_whatsapp: null } });
        const { container } = render(<LandingPublica token={T} />);
        expect(await screen.findByText('A captação de Garden Cambuhy foi encerrada.')).toBeTruthy();
        expect(container.querySelector('a[href*="wa.me"]')).toBeNull();
    });

    it('captação encerrada com contato: botão do WhatsApp', async () => {
        ler.mockResolvedValue({ estado: 'encerrada', oportunidade: { title: 'Garden Cambuhy', contato_whatsapp: '(19) 99999-0000' } });
        const { container } = render(<LandingPublica token={T} />);
        await screen.findByText('A captação de Garden Cambuhy foi encerrada.');
        expect(container.querySelector('a[href^="https://wa.me/5519999990000"]')).not.toBeNull();
    });

    it('ativa: pré-preenche, trava abaixo do mínimo e, ao enviar, abre o WhatsApp', async () => {
        ler.mockResolvedValue(ativa());
        registrarInteresse.mockResolvedValue(undefined);
        render(<LandingPublica token={T} />);
        expect(((await screen.findByLabelText('Seu nome')) as HTMLInputElement).value).toBe('Ana Souza');
        expect((screen.getByLabelText('Seu telefone (WhatsApp)') as HTMLInputElement).value).toBe('(19) 98888-7777');

        digitar(50000);
        expect(botao().disabled).toBe(true);
        expect(botao().getAttribute('title')?.replace(/\s/g, ' ')).toContain('R$ 100.000');

        digitar(150000);
        expect(botao().disabled).toBe(false);
        fireEvent.click(botao());
        await waitFor(() => expect(registrarInteresse).toHaveBeenCalledWith(T, { nome: 'Ana Souza', telefone: '(19) 98888-7777', valor: 150000 }));
        await screen.findByText('Interesse registrado. Abrimos o WhatsApp para você falar com a equipe.');
        expect(abrir).toHaveBeenCalledTimes(1);
        const [url, alvo] = abrir.mock.calls[0];
        expect(url).toMatch(/^https:\/\/wa\.me\/5519999990000\?text=/);
        expect(decodeURIComponent(url)).toContain('Garden Cambuhy');
        expect(alvo).toBe('_blank');
    });

    it('ativa sem contato: registra e avisa que a equipe fala com a pessoa', async () => {
        ler.mockResolvedValue(ativa(null));
        registrarInteresse.mockResolvedValue(undefined);
        render(<LandingPublica token={T} />);
        await screen.findByLabelText('Seu nome');
        digitar(150000);
        fireEvent.click(botao());
        await screen.findByText('Interesse registrado. A equipe vai falar com você.');
        expect(abrir).not.toHaveBeenCalled();
    });

    it('recusa do banco: mostra o motivo e mantém o valor', async () => {
        ler.mockResolvedValue(ativa());
        registrarInteresse.mockRejectedValue(new Error('Valor abaixo do mínimo'));
        render(<LandingPublica token={T} />);
        await screen.findByLabelText('Seu nome');
        digitar(150000);
        fireEvent.click(botao());
        expect(await screen.findByText('Valor abaixo do mínimo')).toBeTruthy();
        expect(valor().value).toBe('150.000,00');
        expect(abrir).not.toHaveBeenCalled();
    });
});
