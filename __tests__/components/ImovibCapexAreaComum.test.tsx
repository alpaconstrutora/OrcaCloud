// @vitest-environment jsdom
/**
 * Item 4 do plano docs/planos/2026-11-29-imovib-areas-comuns-do-empreendimento.md: na aba Orçamento (CAPEX), a linha
 * "Áreas comuns do empreendimento" mostra os m² da aba Áreas comuns e grava o custo próprio ao sair do campo.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const updateStudy = vi.fn();
vi.mock('../../services/imovibService', () => ({
    imovibService: {
        seedCapexTemplate: vi.fn().mockResolvedValue([]),
        upsertCapexItems: vi.fn().mockResolvedValue([]),
        updateStudy: (...a: unknown[]) => updateStudy(...a),
    },
}));
vi.mock('../../services/empreendimentoService', () => ({
    empreendimentoService: { listRegulatoryZonesByImovibStudy: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../lib/supabase', () => ({
    supabase: { from: vi.fn(() => ({ select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }) })), rpc: vi.fn(), functions: { invoke: vi.fn() } },
}));

import ImovibCapexForm from '../../components/ImovibCapexForm';
import { ConfirmProvider } from '../../components/ui/confirm';
import { ToastProvider } from '../../components/ui/toast';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';

const estudo = (areaComum: number) => ({
    id: 'estudo-1', name: 'Garden', capex_mode: 'detailed', capex_seeded_at: '2026-10-12', capex_items: [],
    blocks: [{ id: 'b1', study_id: 'estudo-1', name: 'Torre A', construction_cost_sqm: 3000, sales_price_sqm: 8000, units: [] }],
    estrutura: { origem: 'empreendimento', torres: 1, unidades: 0, blocos_fora_do_calculo: [], area_comum: areaComum },
}) as never;

const montar = (areaComum: number) => render(
    <ToastProvider><ConfirmProvider>
        <ImovibEdicaoProvider value={{ pode: true }}>
            <ImovibCapexForm study={estudo(areaComum)} onDataChanged={vi.fn()} />
        </ImovibEdicaoProvider>
    </ConfirmProvider></ToastProvider>,
);

beforeEach(() => { updateStudy.mockReset().mockResolvedValue({}); });

describe('CAPEX › áreas comuns do empreendimento', () => {
    it('mostra os 880 m² e grava o custo próprio ao sair do campo', async () => {
        montar(880);
        expect(await screen.findByText('Áreas comuns do empreendimento')).toBeTruthy();
        expect(screen.getByText(/880 m² \(aba Áreas comuns do Empreendimento\)/)).toBeTruthy();
        const campo = document.getElementById('imovib-custo-area-comum') as HTMLInputElement;
        fireEvent.change(campo, { target: { value: '1.500,00' } });
        fireEvent.blur(campo);
        await waitFor(() => expect(updateStudy).toHaveBeenCalledWith('estudo-1', { common_area_cost_sqm: 1500 }));
    });

    it('sem área comum no Empreendimento, a linha não aparece', () => {
        montar(0);
        expect(screen.queryByText('Áreas comuns do empreendimento')).toBeNull();
    });
});
