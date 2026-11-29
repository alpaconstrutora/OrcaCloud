// @vitest-environment jsdom
/**
 * "Configurar abas visíveis do investidor" (29/11/2026, pedido do usuário: "verifique por que o botão configurar abas
 * visiveis do investidor não esta funcionando"). Duas causas, as duas conferidas na tela do Tiago:
 * 1. o modal central tinha 1.073 px numa tela de 911 e não rolava: título e fechar fora da tela (num notebook, a
 *    primeira e a última aba também) → painel lateral com rolagem, igual ao do Portal do Cliente;
 * 2. para quem ainda não investiu as abas da carteira não aparecem no link (regra de 28/11), mas o painel dizia
 *    "Visível" → diz "Aparece quando ele tiver participação". A mesma regra decide as duas coisas.
 */
import React from 'react';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({ opps: [] as unknown[] }));
vi.mock('../../hooks/useOrgContext', async (orig) => ({
    ...(await orig<typeof import('../../hooks/useOrgContext')>()),
    useOrgContext: () => ({ orgId: null, isAllOrgs: true, source: 'all' }),
}));
vi.mock('../../services/investorPortalService', async (orig) => ({
    ...(await orig<typeof import('../../services/investorPortalService')>()),
    investorPortalService: {
        listOpportunities: () => Promise.resolve(svc.opps),
        listReports: () => Promise.resolve([]),
        listCompetitors: () => Promise.resolve([]),
        sociosDoInvestidor: () => Promise.resolve([]),
    },
}));
vi.mock('../../lib/supabase', () => {
    const q: Record<string, unknown> = {};
    const fim = Promise.resolve({ data: [], error: null });
    for (const m of ['from', 'select', 'eq', 'in', 'order', 'limit', 'is', 'not', 'or', 'gte', 'lte', 'neq', 'ilike']) q[m] = () => q;
    q.then = (ok: (r: unknown) => unknown) => fim.then(ok);
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.single = () => Promise.resolve({ data: null, error: null });
    q.rpc = () => Promise.resolve({ data: null, error: null });
    q.channel = () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) });
    q.removeChannel = () => {};
    q.auth = { getUser: () => Promise.resolve({ data: { user: null } }) };
    return { supabase: q };
});
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import InvestorDashboard from '../../components/InvestorDashboard';
import { ToastProvider } from '../../components/ui/toast';
import { ConfirmProvider } from '../../components/ui/confirm';

const tiago = {
    id: 'i1', name: 'Tiago', email: null, organization_id: 'alpa',
    settings: { investorPortalTabs: ['dashboard', 'holdings', 'opportunities', 'comunicados', 'espelho'] },
} as never;
// Gestor = acesso total pelo e-mail (lib/acessoTotal.ts), o mesmo dos outros testes do gestor.
const gestor = { group: 'DESENVOLVEDOR', role: 'DEVELOPER', email: 'desenvolvedor@alpaconstrutora.com.br' };
const GARDEN = { id: 'op1', organization_id: 'spe', title: 'Garden 01', status: 'viabilidade' };

const abrirPainel = async () => {
    render(
        <ToastProvider><ConfirmProvider>
            <InvestorDashboard settings={{} as never} investorProfile={tiago} profile={gestor} />
        </ConfirmProvider></ToastProvider>,
    );
    fireEvent.click(await screen.findByTitle('Configurar abas visíveis do investidor'));
    return screen.findByRole('dialog');
};
/** O texto à direita da aba no painel ("Visível", "Oculta" ou o aviso). */
const estado = (painel: HTMLElement, aba: string) =>
    within(painel).getAllByRole('button').find(b => b.textContent?.startsWith(aba))?.textContent?.slice(aba.length);

beforeEach(() => { svc.opps = []; });

describe('gestor › Configurar abas do investidor', () => {
    it('abre no painel lateral, com título e fechar à mão', async () => {
        const painel = await abrirPainel();
        expect(within(painel).getByText('Abas do Portal do Investidor')).toBeTruthy();
        expect(within(painel).getByText('O que Tiago vê ao abrir o portal')).toBeTruthy();
        expect(within(painel).getByLabelText('Fechar painel')).toBeTruthy();
        expect(within(painel).getByText('Cada clique salva na hora.')).toBeTruthy();
    });

    it('sem carteira e com oportunidade publicada: as abas da carteira ligadas avisam que só aparecem com participação', async () => {
        svc.opps = [{ ...GARDEN, is_published: true }];
        const painel = await abrirPainel();
        await waitFor(() => expect(estado(painel, 'Carteira')).toBe('Aparece quando ele tiver participação'));
        expect(estado(painel, 'Espelho de Vendas')).toBe('Aparece quando ele tiver participação');
        expect(estado(painel, 'Resumo')).toBe('Aparece quando ele tiver participação');
        expect(estado(painel, 'Oportunidades')).toBe(' Visível');
        expect(estado(painel, 'Comunicados')).toBe(' Visível');
        expect(estado(painel, 'Financeiro')).toBe(' Oculta');   // desligada continua "Oculta"
    });

    it('só oportunidade NÃO publicada: o investidor vê a carteira, então o painel diz "Visível"', async () => {
        svc.opps = [{ ...GARDEN, is_published: false }];
        const painel = await abrirPainel();
        await waitFor(() => expect(estado(painel, 'Carteira')).toBe(' Visível'));
        expect(estado(painel, 'Espelho de Vendas')).toBe(' Visível');
    });
});
