// @vitest-environment jsdom
/**
 * Aba Fórmulas (pedido de 02/12/2026): as variáveis se editam na própria aba (decisão do usuário) e cada uma leva à
 * tela de origem.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const updateStudy = vi.fn().mockResolvedValue(undefined);
const salvarEconomiaDoBloco = vi.fn().mockResolvedValue(undefined);
vi.mock('../../services/imovibService', () => ({
    imovibService: {
        updateStudy: (...a: unknown[]) => updateStudy(...a),
        salvarEconomiaDoBloco: (...a: unknown[]) => salvarEconomiaDoBloco(...a),
    },
}));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn(), functions: { invoke: vi.fn() } } }));

import ImovibFormulasTab from '../../components/ImovibFormulasTab';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { ToastProvider } from '../../components/ui/toast';
import { baseStudy } from '../fixtures/imovibEstudos';

const tela = (pode = true, over: Record<string, unknown> = {}) => {
    const study = { ...baseStudy(over), id: 'estudo-1' } as any;
    const onIrPara = vi.fn();
    const onDataChanged = vi.fn();
    render(
        <ToastProvider>
            <ImovibEdicaoProvider value={pode ? { pode: true } : { pode: false, motivo: 'Fulano está editando a versão 2' }}>
                <ImovibFormulasTab study={study} onDataChanged={onDataChanged} onIrPara={onIrPara} />
            </ImovibEdicaoProvider>
        </ToastProvider>,
    );
    return { study, onIrPara, onDataChanged, user: userEvent.setup() };
};
const cartao = (nome: string) => screen.getByRole('region', { name: nome });
const subAba = (user: ReturnType<typeof userEvent.setup>, nome: string) => user.click(screen.getByRole('tab', { name: nome }));

describe('Aba Fórmulas', () => {
    beforeEach(() => { updateStudy.mockClear(); salvarEconomiaDoBloco.mockClear(); });

    it('abre em Receita; cada sub-aba mostra só os blocos dela; Indicadores tem todos, por tema', async () => {
        const { user } = tela();
        expect(cartao('VGV')).toBeTruthy();
        expect(screen.queryByRole('region', { name: 'Fluxo do acionista' })).toBeNull();
        await subAba(user, 'Lucro e caixa');
        expect(cartao('Lucro líquido')).toBeTruthy();
        expect(cartao('Fluxo do acionista')).toBeTruthy();
        await subAba(user, 'Indicadores');
        const porTema = ['Rentabilidade', 'Valor no tempo', 'Prazo e caixa', 'Produto'].map(t => within(cartao(t)).getAllByRole('region').length);
        expect(porTema).toEqual([4, 6, 2, 1]);
        expect(screen.queryByRole('region', { name: 'VGV' })).toBeNull();
    });

    it('o resumo do topo e o "Ver a conta" levam à sub-aba do bloco', async () => {
        const { user } = tela();
        await user.click(within(screen.getByRole('navigation', { name: 'Resumo das contas' })).getByRole('button', { name: /^Payback/ }));
        expect(cartao('Payback')).toBeTruthy();
        // ROI → lucro líquido, que mora em Lucro e caixa.
        await user.click(within(cartao('ROI')).getAllByRole('button', { name: /Ver a conta/ })[0]);
        expect(cartao('Lucro líquido')).toBeTruthy();
        // O cartão do tema leva ao fluxo.
        await subAba(user, 'Indicadores');
        await user.click(within(cartao('Valor no tempo')).getByRole('button', { name: /Ver o fluxo do acionista/ }));
        expect(cartao('Fluxo do acionista')).toBeTruthy();
    });

    it('mudar a TMA no VPL grava o campo do estudo e pede a recarga', async () => {
        const { user, onDataChanged } = tela();
        await subAba(user, 'Indicadores');
        const campo = within(cartao('VPL')).getByRole('spinbutton') as HTMLInputElement;
        await user.clear(campo);
        await user.type(campo, '15');
        await user.tab();
        expect(updateStudy).toHaveBeenCalledWith('estudo-1', { discount_rate: 15 });
        expect(onDataChanged).toHaveBeenCalled();
    });

    it('mês arredonda para inteiro a partir de 1', async () => {
        const { user } = tela();
        await subAba(user, 'Lucro e caixa');
        const fluxo = cartao('Fluxo do acionista');
        const duracao = within(fluxo).getAllByRole('spinbutton')[1] as HTMLInputElement; // duração da obra
        await user.clear(duracao);
        await user.type(duracao, '30.6');
        await user.tab();
        expect(updateStudy).toHaveBeenCalledWith('estudo-1', { construction_duration_months: 31 });
    });

    it('custo de obra da torre grava pela economia do bloco', async () => {
        const { user, study } = tela();
        await subAba(user, 'Custos');
        const b = study.blocks[0];
        const campo = screen.getByLabelText(`Custo de obra/m² — ${b.name}`) as HTMLInputElement;
        await user.clear(campo);
        await user.type(campo, '500000');
        await user.tab();
        expect(salvarEconomiaDoBloco).toHaveBeenCalledTimes(1);
        expect(salvarEconomiaDoBloco.mock.calls[0][1]).toEqual({ construction_cost_sqm: 5000 });
    });

    it('"Editar em …" leva à tela de origem; "Ver a conta" fica na aba', async () => {
        const { user, onIrPara } = tela();
        await subAba(user, 'Indicadores');
        await user.click(within(cartao('VPL')).getByRole('button', { name: /Editar em Dinâmica/ }));
        expect(onIrPara).toHaveBeenCalledWith('viability_dynamic', undefined);
        expect(within(cartao('Margem líquida')).getAllByRole('button', { name: /Ver a conta/ })).toHaveLength(2);
    });

    it('sem permissão: campos desligados com o motivo, atalhos seguem valendo', async () => {
        const { user, onIrPara } = tela(false);
        await subAba(user, 'Indicadores');
        const campo = within(cartao('VPL')).getByRole('spinbutton') as HTMLInputElement;
        expect(campo.matches(':disabled')).toBe(true);
        expect(campo.closest('fieldset')!.getAttribute('title')).toBe('Fulano está editando a versão 2');
        await user.click(within(cartao('VPL')).getByRole('button', { name: /Editar em Dinâmica/ }));
        expect(onIrPara).toHaveBeenCalled();
    });
});
