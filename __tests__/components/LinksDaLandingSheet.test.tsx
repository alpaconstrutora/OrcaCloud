// @vitest-environment jsdom
/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md, Task 5): o gestor cria um link por
 * pessoa, copia, manda pelo WhatsApp, renova e desliga.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const listarLinks = vi.fn();
const criarLink = vi.fn();
const desligarLink = vi.fn();
const renovarLink = vi.fn();
vi.mock('../../services/landingDaOportunidadeService', () => ({
    landingService: {
        listarLinks: (...a: unknown[]) => listarLinks(...a),
        criarLink: (...a: unknown[]) => criarLink(...a),
        desligarLink: (...a: unknown[]) => desligarLink(...a),
        renovarLink: (...a: unknown[]) => renovarLink(...a),
    },
}));

import LinksDaLandingSheet from '../../components/investor/LinksDaLandingSheet';
import { ConfirmProvider } from '../../components/ui/confirm';

const futuro = new Date(Date.now() + 30 * 864e5).toISOString();
const passado = new Date(Date.now() - 864e5).toISOString();
const link = (over: Record<string, unknown> = {}) => ({
    id: 'l1', token: 'c'.repeat(64), opportunity_id: 'opp', organization_id: 'g', investor_id: null,
    nome: 'Maria Lima', telefone: '(19) 99999-0000', ativo: true, expira_em: futuro, criado_em: new Date().toISOString(), aberturas: 0, ultima_abertura: null, ...over,
});

const montar = () => render(
    <ConfirmProvider>
        <LinksDaLandingSheet open onClose={() => {}} opportunityId="opp" tituloDaOportunidade="Garden Cambuhy" />
    </ConfirmProvider>,
);
const linhaDe = (nome: string) => screen.getByText(nome).closest('tr') as HTMLElement;

beforeEach(() => {
    localStorage.clear();
    [listarLinks, criarLink, desligarLink, renovarLink].forEach(f => f.mockReset());
    desligarLink.mockResolvedValue(undefined);
    renovarLink.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('LinksDaLandingSheet', () => {
    it('cria o link só com nome; a linha aparece', async () => {
        listarLinks.mockResolvedValue([]);
        criarLink.mockResolvedValue(link({ id: 'l2', nome: 'João Silva', telefone: null }));
        montar();
        const criar = await screen.findByRole('button', { name: 'Criar link' }) as HTMLButtonElement;
        expect(criar.disabled).toBe(true);
        expect(criar.getAttribute('title')).toBe('Informe para quem é o link.');

        fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'João Silva' } });
        expect(criar.disabled).toBe(false);
        fireEvent.click(criar);
        await waitFor(() => expect(criarLink).toHaveBeenCalledWith('opp', { nome: 'João Silva', telefone: null }));
        expect(await screen.findByText('João Silva')).toBeTruthy();
    });

    it('WhatsApp desligado sem telefone, dizendo por quê', async () => {
        listarLinks.mockResolvedValue([link({ telefone: null })]);
        montar();
        await screen.findByText('Maria Lima');
        const zap = within(linhaDe('Maria Lima')).getByRole('button', { name: 'Enviar pelo WhatsApp' }) as HTMLButtonElement;
        expect(zap.disabled).toBe(true);
        expect(zap.getAttribute('title')).toMatch(/telefone/i);
    });

    it('desligar pede confirmação e marca a linha', async () => {
        listarLinks.mockResolvedValue([link()]);
        montar();
        await screen.findByText('Maria Lima');
        expect(linhaDe('Maria Lima').textContent).toContain('Ativo');
        fireEvent.click(within(linhaDe('Maria Lima')).getByRole('button', { name: 'Desligar' }));
        expect(desligarLink).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole('button', { name: 'Desligar link' }));
        await waitFor(() => expect(desligarLink).toHaveBeenCalledWith('l1'));
        await waitFor(() => expect(linhaDe('Maria Lima').textContent).toContain('Desligado'));
    });

    it('vencido aparece como Vencido e renova por 90 dias', async () => {
        listarLinks.mockResolvedValue([link({ expira_em: passado })]);
        montar();
        await screen.findByText('Maria Lima');
        expect(linhaDe('Maria Lima').textContent).toContain('Vencido');
        fireEvent.click(within(linhaDe('Maria Lima')).getByRole('button', { name: 'Renovar 90 dias' }));
        await waitFor(() => expect(renovarLink).toHaveBeenCalledWith('l1'));
        await waitFor(() => expect(linhaDe('Maria Lima').textContent).toContain('Ativo'));
    });

    it('E4: mostra quantas vezes abriu e quando; sem abertura diz "Ainda não abriu"', async () => {
        const iso = new Date(new Date().getFullYear(), 0, 5, 11, 46).toISOString();
        listarLinks.mockResolvedValue([link(), link({ id: 'l2', nome: 'Ana Souza', aberturas: 3, ultima_abertura: iso })]);
        montar();
        await screen.findByText('Ana Souza');
        expect(within(linhaDe('Ana Souza')).getByText('3 vezes')).toBeTruthy();
        expect(within(linhaDe('Ana Souza')).getByText('última 05/01 11:46')).toBeTruthy();
        expect(within(linhaDe('Maria Lima')).getByText('Ainda não abriu')).toBeTruthy();
    });

    it('E4: link recém-criado aparece como "Ainda não abriu"', async () => {
        listarLinks.mockResolvedValue([]);
        criarLink.mockResolvedValue(link({ id: 'l3', nome: 'João Silva', telefone: null }));
        montar();
        fireEvent.change(await screen.findByLabelText('Nome'), { target: { value: 'João Silva' } });
        fireEvent.click(screen.getByRole('button', { name: 'Criar link' }));
        await screen.findByText('João Silva');
        expect(within(linhaDe('João Silva')).getByText('Ainda não abriu')).toBeTruthy();
    });

    it('E4: o texto da janela avisa que a equipe não conta', async () => {
        listarLinks.mockResolvedValue([]);
        montar();
        expect(await screen.findByText(/Aberturas de quem é da sua organização não contam\./)).toBeTruthy();
    });

    it('E4: janela média, 3 colunas — telefone sob o nome, validade sob a situação', async () => {
        listarLinks.mockResolvedValue([link()]);
        montar();
        await screen.findByText('Maria Lima');
        const linha = linhaDe('Maria Lima');
        expect(within(linha).getByText('(19) 99999-0000')).toBeTruthy();
        expect(within(linha).getByText(/^até \d{2}\/\d{2}\/\d{4}$/)).toBeTruthy();
        expect(screen.getAllByRole('columnheader').map(h => h.textContent?.trim()).filter(Boolean)).toEqual(['Para quem', 'Situação', 'Aberturas', 'Ações']);
    });
});
