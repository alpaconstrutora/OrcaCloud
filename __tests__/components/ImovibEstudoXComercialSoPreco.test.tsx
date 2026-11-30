// @vitest-environment jsdom
/**
 * Garden, 30/11/2026 (usuário: "não consigo atualizar o acompanhamento, o botão está desabilitado com 'Escolha ao menos
 * uma unidade que mude'"): status igual em todas, só o PREÇO difere — nenhuma unidade mudava sem "Trazer também o
 * preço", e o motivo do botão não dizia isso. Agora a gaveta já abre trazendo o preço; desmarcado, o motivo diz o que fazer.
 */
import React from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({ atualizarEspelhoPeloComercial: vi.fn() }));
vi.mock('../../services/imovibService', () => ({ imovibService: svc }));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import ImovibEstudoXComercial from '../../components/ImovibEstudoXComercial';
import { ConfirmProvider } from '../../components/ui/confirm';

const linha = (unidade: string, statusEstudo: string, statusComercial: string, precoEstudo: number, precoComercial: number) => ({
    instanciaId: `i${unidade}`, unidade, torre: 'Torre B', statusEstudo, statusComercial: statusComercial as 'DISPONÍVEL',
    precoEstudo, precoComercial, negociado: false, statusDifere: statusEstudo !== statusComercial, precoDifere: precoEstudo !== precoComercial,
});
const SO_PRECO = [linha('005', 'DISPONÍVEL', 'DISPONÍVEL', 784_104, 717_142), linha('101', 'DISPONÍVEL', 'DISPONÍVEL', 981_451, 1_050_890)];

const abrir = async (linhas: ReturnType<typeof linha>[]) => {
    const user = userEvent.setup();
    render(<ConfirmProvider><ImovibEstudoXComercial linhas={linhas} onAtualizado={vi.fn()} /></ConfirmProvider>);
    await user.click(screen.getByRole('button', { name: /Comparar e atualizar/ }));
    return { user, gaveta: await screen.findByRole('dialog') };
};

beforeEach(() => { svc.atualizarEspelhoPeloComercial.mockReset().mockResolvedValue(undefined); });

describe('Unidades: estudo × Comercial — só o preço difere', () => {
    it('a gaveta já abre trazendo o preço, e o botão atualiza', async () => {
        const { user, gaveta } = await abrir(SO_PRECO);
        expect((within(gaveta).getByRole('checkbox', { name: /Trazer também o preço/ }) as HTMLInputElement).checked).toBe(true);
        const botao = within(gaveta).getByRole('button', { name: 'Atualizar o estudo (2)' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(false);
        await user.click(botao);
        await user.click(await screen.findByRole('button', { name: 'Atualizar o estudo' }));
        await waitFor(() => expect(svc.atualizarEspelhoPeloComercial).toHaveBeenCalledWith([
            { id: 'i005', price: 717_142 }, { id: 'i101', price: 1_050_890 },
        ]));
    });

    it('desmarcado o preço, o botão diz o que fazer', async () => {
        const { user, gaveta } = await abrir(SO_PRECO);
        await user.click(within(gaveta).getByRole('checkbox', { name: /Trazer também o preço/ }));
        const botao = within(gaveta).getByRole('button', { name: /Atualizar o estudo/ }) as HTMLButtonElement;
        expect(botao.disabled).toBe(true);
        expect(botao.parentElement!.getAttribute('title')).toBe('As unidades só diferem no preço: marque "Trazer também o preço".');
    });

    it('com status diferente, abre sem o preço (como antes)', async () => {
        const { gaveta } = await abrir([linha('002', 'DISPONÍVEL', 'RESERVADO', 816_498, 870_340)]);
        expect((within(gaveta).getByRole('checkbox', { name: /Trazer também o preço/ }) as HTMLInputElement).checked).toBe(false);
        expect((within(gaveta).getByRole('button', { name: 'Atualizar o estudo (1)' }) as HTMLButtonElement).disabled).toBe(false);
    });
});
