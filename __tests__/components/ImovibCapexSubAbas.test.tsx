// @vitest-environment jsdom
/**
 * Imovib › Orçamento (CAPEX) em sub-abas (30/11/2026, pedido do usuário: "a tela ficou grande com vários painéis
 * empilhados"): Custo de obra · Rubricas (só no Completo) · Impostos · Pós-obra e estoque, com a linha de resumo
 * sempre visível. O preço de venda/m² da torre com espelho fica só leitura, com o motivo.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../../services/imovibService', () => ({
    imovibService: {
        seedCapexTemplate: vi.fn().mockResolvedValue([]),
        upsertCapexItems: vi.fn().mockResolvedValue([]),
        updateStudy: vi.fn().mockResolvedValue({}),
    },
}));
vi.mock('../../services/empreendimentoService', () => ({
    empreendimentoService: { listRegulatoryZonesByImovibStudy: vi.fn().mockResolvedValue([]), getById: vi.fn().mockResolvedValue(null), camposDoEmpreendimento: vi.fn().mockResolvedValue(null) },
}));
vi.mock('../../lib/supabase', () => ({
    supabase: { from: vi.fn(() => ({ select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }) })), rpc: vi.fn(), functions: { invoke: vi.fn() } },
}));

import ImovibCapexForm from '../../components/ImovibCapexForm';
import { ConfirmProvider } from '../../components/ui/confirm';
import { ToastProvider } from '../../components/ui/toast';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { baseStudy, instancia, rubrica } from '../fixtures/imovibEstudos';

const estudo = (over: Record<string, unknown> = {}) => ({
    ...baseStudy(over), organization_id: 'org', version: '1.0', created_at: '', updated_at: '',
    capex_seeded_at: '2026-10-12', capex_mode: 'detailed',
    capex_items: [rubrica('5. Marketing e Vendas', 'Corretagem', 'percent', 5, 'vgv')],
    ...over,
});
const montar = (over: Record<string, unknown> = {}) => render(
    <ToastProvider><ConfirmProvider>
        <ImovibEdicaoProvider value={{ pode: true }}>
            <ImovibCapexForm study={estudo(over) as never} onDataChanged={vi.fn()} />
        </ImovibEdicaoProvider>
    </ConfirmProvider></ToastProvider>,
);
const abas = () => screen.getAllByRole('tab').map(t => t.textContent);

beforeEach(() => { window.localStorage.clear(); });

describe('CAPEX em sub-abas', () => {
    it('modo Completo: quatro sub-abas, abre em Custo de obra; cada uma mostra o seu', async () => {
        const user = userEvent.setup();
        montar();
        await screen.findByRole('region', { name: 'Custo de obra' });
        expect(abas()).toEqual(['Custo de obra', 'Rubricas', 'Impostos', 'Pós-obra e estoque']);
        expect(screen.queryByRole('region', { name: 'Rubricas' })).toBeNull();
        await user.click(screen.getByRole('tab', { name: 'Rubricas' }));
        expect(await screen.findByRole('region', { name: 'Rubricas' })).toBeTruthy();
        expect(screen.queryByRole('region', { name: 'Custo de obra' })).toBeNull();
        await user.click(screen.getByRole('tab', { name: 'Impostos' }));
        expect(await screen.findByRole('region', { name: 'Regime tributário' })).toBeTruthy();
        // A escolha fica no navegador.
        expect(window.localStorage.getItem('imovib:capex:sub-aba')).toBe('"impostos"');
    });

    it('modo Simplificado: sem a sub-aba Rubricas; quem estava nela volta para Custo de obra', async () => {
        window.localStorage.setItem('imovib:capex:sub-aba', JSON.stringify('rubricas'));
        montar({ capex_mode: 'simplified', capex_simplified_cost_sqm: 3000 });
        await screen.findByRole('region', { name: 'Custo de obra' });
        expect(abas()).toEqual(['Custo de obra', 'Impostos', 'Pós-obra e estoque']);
    });

    it('Simplificado sem custo/m² não vale (regra do motor): Rubricas continua e a tela diz por quê', async () => {
        window.localStorage.setItem('imovib:capex:sub-aba', JSON.stringify('rubricas'));
        montar({ capex_mode: 'simplified', capex_simplified_cost_sqm: 0 });
        await screen.findByRole('region', { name: 'Rubricas' });
        expect(abas()).toEqual(['Custo de obra', 'Rubricas', 'Impostos', 'Pós-obra e estoque']);
        expect(screen.getByTestId('capex-resumo').textContent).toMatch(/Rubricas R\$/);
        await userEvent.setup().click(screen.getByRole('tab', { name: 'Custo de obra' }));
        expect(screen.getByRole('status').textContent).toMatch(/Sem custo\/m² informado, o Simplificado não vale/);
    });

    it('linha de resumo visível em todas: obra, rubricas (no Completo) e terreno', async () => {
        const user = userEvent.setup();
        montar();
        const resumo = await screen.findByTestId('capex-resumo');
        expect(resumo.textContent).toMatch(/^Obra R\$\s?[\d.]+ · Rubricas R\$\s?[\d.]+ · Terreno R\$\s?5\.000\.000 \(terreno: editar em Premissas › Terreno\)$/);
        await user.click(screen.getByRole('tab', { name: 'Pós-obra e estoque' }));
        expect(screen.getByTestId('capex-resumo')).toBeTruthy();
    });

    // 02/12/2026: o preço de venda se edita em Receitas › Preço e VGV (§18.1); aqui só se mostra.
    it('preço de venda: só leitura nos dois casos (espelho e preço/m²); nenhum campo de venda no Orçamento', async () => {
        const { unmount } = montar({ unit_instances: [instancia('i1', 'b1', 700_000)] });
        const custo = await screen.findByRole('region', { name: 'Custo de obra' });
        expect(within(custo).getByText('pelo espelho')).toBeTruthy();
        expect(within(custo).queryByLabelText(/^Venda/)).toBeNull();
        unmount();
        montar({ unit_instances: [] });
        const semEspelho = await screen.findByRole('region', { name: 'Custo de obra' });
        expect(within(semEspelho).queryByLabelText(/^Venda/)).toBeNull();
        expect(within(semEspelho).queryByText('pelo espelho')).toBeNull();
        expect(within(semEspelho).getAllByText(/R\$\s?[\d.,]+\/m²$/).length).toBeGreaterThan(0);
    });
});
