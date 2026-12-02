// @vitest-environment jsdom
/**
 * Receitas › Preço e VGV (pedido de 02/12/2026): o modo do VGV (Completo / Simplificado pelo preço médio por
 * unidade) e o preço/m² por torre, que saiu de Orçamento › Custo de obra.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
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

import ImovibPrecoDeVendaTab from '../../components/ImovibPrecoDeVendaTab';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { ToastProvider } from '../../components/ui/toast';
import { computeImovibMath } from '../../utils/imovibMotor';
import { baseStudy } from '../fixtures/imovibEstudos';

const tela = (over: Record<string, unknown> = {}) => {
    const study = { ...baseStudy(over), id: 'estudo-1' } as never;
    const onDataChanged = vi.fn();
    render(
        <ToastProvider>
            <ImovibEdicaoProvider value={{ pode: true }}>
                <ImovibPrecoDeVendaTab study={study} math={computeImovibMath(study)} onDataChanged={onDataChanged} />
            </ImovibEdicaoProvider>
        </ToastProvider>,
    );
    return { study, user: userEvent.setup() };
};

describe('Receitas › Preço e VGV', () => {
    beforeEach(() => { updateStudy.mockClear(); salvarEconomiaDoBloco.mockClear(); });

    it('Completo: o preço/m² da torre sem espelho se edita aqui e grava ao sair do campo', async () => {
        const { study, user } = tela();
        const campo = screen.getByLabelText(/^Preço de venda/) as HTMLInputElement;
        await user.clear(campo);
        await user.type(campo, '12000');
        await user.tab();
        expect(salvarEconomiaDoBloco).toHaveBeenCalledTimes(1);
        expect(salvarEconomiaDoBloco.mock.calls[0][0]).toMatchObject({ id: (study as any).blocks[0].id });
        expect(Object.keys(salvarEconomiaDoBloco.mock.calls[0][1])).toEqual(['sales_price_sqm']);
    });

    it('passar para o Simplificado sem preço começa pelo preço médio de hoje (o VGV não pula)', async () => {
        const { study, user } = tela();
        const ticket = computeImovibMath(study).produto.ticketMedio!;
        await user.click(screen.getByRole('button', { name: /Simplificado/ }));
        expect(updateStudy).toHaveBeenCalledWith('estudo-1', { revenue_mode: 'simplified', revenue_simplified_unit_price: Math.round(ticket * 100) / 100 });
    });

    it('Simplificado com preço: mostra a conta e esconde o campo de preço/m² da torre', () => {
        tela({ revenue_mode: 'simplified', revenue_simplified_unit_price: 800_000 });
        expect(screen.getByLabelText('Preço médio de venda por unidade (R$)')).toBeTruthy();
        expect(screen.queryByLabelText(/^Preço de venda/)).toBeNull();
        expect(screen.getByText(/Unidades à venda × preço médio/)).toBeTruthy();
    });

    it('Simplificado sem preço avisa que o cálculo segue o Completo', () => {
        tela({ revenue_mode: 'simplified', revenue_simplified_unit_price: null });
        expect(screen.getByText('Sem o preço médio, o VGV segue o Completo.')).toBeTruthy();
    });
});
