// @vitest-environment jsdom
/**
 * Acompanhamento › Unidades: estudo × Comercial (30/11/2026, decisão do usuário: a sincronia Comercial × Imovib mora
 * no Acompanhamento). O cartão conta o que diverge; a gaveta grava no espelho do estudo só as escolhidas.
 */
import React from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const realizado = vi.hoisted(() => ({ doEstudo: vi.fn() }));
const svc = vi.hoisted(() => ({ listarVersoes: vi.fn(), snapshotDaVersao: vi.fn(), atualizarEspelhoPeloComercial: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../../services/imovibRealizadoService', () => ({ imovibRealizadoService: realizado }));
vi.mock('../../services/imovibService', () => ({ imovibService: svc }));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: toast }) }));

import ImovibAcompanhamentoTab from '../../components/ImovibAcompanhamentoTab';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { ConfirmProvider } from '../../components/ui/confirm';
import { baseStudy } from '../fixtures/imovibEstudos';

const vinculado = { origem: 'empreendimento' as const, empreendimento_id: 'emp-1', empreendimento_nome: 'Garden', blueprint_study_id: null, torres: 1, unidades: 3, blocos_fora_do_calculo: [] };
const ESPELHO = {
    vendido: { count: 0, value: 0 }, vendidasSemNegociacao: 0, reservado: { count: 1, value: 870_340 },
    disponivel: { count: 2, value: 1_379_180 }, permutado: { count: 0, value: 0 }, naoVendaveis: 0, vgvTotal: 2_249_520,
};
const linha = (unidade: string, statusEstudo: string, statusComercial: string, precoEstudo: number, precoComercial: number) => ({
    instanciaId: `i${unidade}`, unidade, torre: 'Torre A', statusEstudo, statusComercial, precoEstudo, precoComercial, negociado: false,
    statusDifere: statusEstudo !== statusComercial, precoDifere: precoEstudo !== precoComercial,
});
const LINHAS = [
    linha('002', 'DISPONÍVEL', 'RESERVADO', 816_498, 870_340),
    linha('102', 'PERMUTADO', 'DISPONÍVEL', 796_446, 870_340),
    linha('303', 'DISPONÍVEL', 'DISPONÍVEL', 508_840, 508_840),
];
const dados = (estudoXComercial = LINHAS) => ({ obras: [], obrasDeOutraOrganizacao: [], financeiro: [], aConciliar: { entradas: 0, saidas: 0 }, vendas: [], vendidasSemNegociacao: 0, espelho: ESPELHO, estudoXComercial });

const tela = (onDataChanged = vi.fn(), pode = true) => render(
    <ImovibEdicaoProvider value={pode ? { pode: true } : { pode: false, motivo: 'Sem permissão para editar.' }}>
        <ConfirmProvider>
            <ImovibAcompanhamentoTab study={{ ...baseStudy({ estrutura: vinculado, base_date: '2026-01' }), organization_id: 'org', version: '1.0', created_at: '', updated_at: '' } as never} onDataChanged={onDataChanged} />
        </ConfirmProvider>
    </ImovibEdicaoProvider>,
);

beforeEach(() => {
    realizado.doEstudo.mockReset().mockResolvedValue(dados());
    svc.listarVersoes.mockReset().mockResolvedValue([]);
    svc.atualizarEspelhoPeloComercial.mockReset().mockResolvedValue(undefined);
    toast.mockReset();
});

describe('Acompanhamento › Unidades: estudo × Comercial', () => {
    it('o cartão conta o que diverge; tudo de acordo, só diz isso', async () => {
        const { unmount } = tela();
        const cartao = await screen.findByRole('region', { name: 'Unidades: estudo × Comercial' });
        expect(cartao.textContent).toMatch(/2 com status e 2 com preço diferente do Comercial › Venda de Ativos, de 3 unidades/);
        expect(within(cartao).getByRole('button', { name: 'Comparar e atualizar (2)' })).toBeTruthy();
        unmount();
        realizado.doEstudo.mockResolvedValue(dados([linha('303', 'DISPONÍVEL', 'DISPONÍVEL', 508_840, 508_840)]));
        tela();
        const ok = await screen.findByRole('region', { name: 'Unidades: estudo × Comercial' });
        expect(ok.textContent).toMatch(/está de acordo com o Comercial/);
        expect(within(ok).queryByRole('button')).toBeNull();
    });

    it('a gaveta grava só as escolhidas: status; o preço só com "Trazer também o preço"; depois recarrega', async () => {
        const user = userEvent.setup();
        const aoMudar = vi.fn();
        tela(aoMudar);
        await user.click(await screen.findByRole('button', { name: 'Comparar e atualizar (2)' }));
        const gaveta = await screen.findByRole('dialog');
        // A 102 é uma permuta prevista: fica de fora (plano).
        await user.click(within(gaveta).getByRole('checkbox', { name: 'Atualizar a unidade 102 pelo Comercial' }));
        await user.click(within(gaveta).getByRole('button', { name: 'Atualizar o estudo (1)' }));
        await user.click(await screen.findByRole('button', { name: 'Atualizar o estudo' }));
        await waitFor(() => expect(svc.atualizarEspelhoPeloComercial).toHaveBeenCalledWith([{ id: 'i002', status: 'RESERVADO' }]));
        expect(aoMudar).toHaveBeenCalled();
    });

    it('com o preço marcado, vai o preço do Comercial junto', async () => {
        const user = userEvent.setup();
        tela();
        await user.click(await screen.findByRole('button', { name: 'Comparar e atualizar (2)' }));
        const gaveta = await screen.findByRole('dialog');
        await user.click(within(gaveta).getByRole('checkbox', { name: /Trazer também o preço/ }));
        await user.click(within(gaveta).getByRole('button', { name: 'Atualizar o estudo (2)' }));
        await user.click(await screen.findByRole('button', { name: 'Atualizar o estudo' }));
        await waitFor(() => expect(svc.atualizarEspelhoPeloComercial).toHaveBeenCalledWith([
            { id: 'i002', status: 'RESERVADO', price: 870_340 },
            { id: 'i102', status: 'DISPONÍVEL', price: 870_340 },
        ]));
    });

    it('sem permissão: o botão de atualizar fica desligado e diz por quê', async () => {
        const user = userEvent.setup();
        tela(vi.fn(), false);
        await user.click(await screen.findByRole('button', { name: 'Comparar e atualizar (2)' }));
        const gaveta = await screen.findByRole('dialog');
        const botao = within(gaveta).getByRole('button', { name: 'Atualizar o estudo (2)' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(true);
        expect(botao.parentElement!.getAttribute('title')).toBe('Sem permissão para editar.');
    });
});
