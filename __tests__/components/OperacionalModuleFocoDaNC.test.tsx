// @vitest-environment jsdom
/**
 * Qualidade SiAC, fase 3a — Task 7: "NC de OE leva à OE". A aba "Não conformidades" da Qualidade
 * navega com `navigateToFocus('operacional', <id da OE>, 'QUALIDADE_NC')`; o Controle Operacional
 * consome o foco: abre a obra da OE e a tela da OE na aba "ncs" — e limpa o foco (uma vez só).
 * As telas filhas são simuladas: aqui só importa QUAL OE e QUAL aba abrem.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

const getById = vi.fn();
vi.mock('../../services/workOrderService', () => ({
    workOrderService: { getById: (...a: unknown[]) => getById(...a) },
}));

vi.mock('../../components/OperacionalDetail', () => ({
    default: ({ workOrderId, abaInicial }: { workOrderId: string; abaInicial?: string }) => (
        <div data-testid="tela-da-oe" data-oe={workOrderId} data-aba={abaInicial ?? ''}>tela da OE</div>
    ),
}));
vi.mock('../../components/OperacionalList', () => ({ default: () => <div data-testid="lista-de-oes">lista</div> }));
vi.mock('../../components/OperacionalForm', () => ({ default: () => null }));
vi.mock('../../components/OperacionalDashboard', () => ({ default: () => null }));
vi.mock('../../components/OperacionalDiary', () => ({ default: () => null }));
vi.mock('../../components/OperacionalKanban', () => ({ default: () => null }));
vi.mock('../../components/OperacionalTemplateManager', () => ({ default: () => null }));
vi.mock('../../components/ProjectList', () => ({ default: () => null }));

import { useStore } from '../../store/useStore';
import OperacionalModule from '../../components/OperacionalModule';

const OBRA = { id: 'p1', name: 'Residencial Sol', organization_id: 'org-a', settings: { classification: 'OBRA', organizationId: 'org-a' }, budget: [] };

beforeEach(() => {
    vi.clearAllMocks();
    getById.mockResolvedValue({ id: 'wo-1', project_id: 'p1' });
    useStore.setState({ viewFocus: null });
});

describe('Controle Operacional — foco vindo da NC da Qualidade', () => {
    it('foco QUALIDADE_NC: abre a obra da OE e a OE na aba de NCs; limpa o foco', async () => {
        useStore.setState({ viewFocus: { ref: 'wo-1', source: 'QUALIDADE_NC' } });
        render(<OperacionalModule activeOrganizationId="org-a" projects={[OBRA] as never} activeSection="operacional" />);
        const tela = await screen.findByTestId('tela-da-oe');
        expect(tela.getAttribute('data-oe')).toBe('wo-1');
        expect(tela.getAttribute('data-aba')).toBe('ncs');
        expect(getById).toHaveBeenCalledWith('wo-1');
        await waitFor(() => expect(useStore.getState().viewFocus).toBeNull());
    });

    it('foco de outra origem não é consumido aqui', async () => {
        useStore.setState({ viewFocus: { ref: 'x', source: 'BOLETO' } });
        render(<OperacionalModule activeOrganizationId="org-a" projects={[OBRA] as never} activeSection="operacional" />);
        await new Promise(r => setTimeout(r, 0));
        expect(getById).not.toHaveBeenCalled();
        expect(screen.queryByTestId('tela-da-oe')).toBeNull();
        expect(useStore.getState().viewFocus).toEqual({ ref: 'x', source: 'BOLETO' });
    });
});
