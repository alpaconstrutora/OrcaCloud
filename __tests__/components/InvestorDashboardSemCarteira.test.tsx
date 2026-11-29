// @vitest-environment jsdom
/**
 * Quem ainda não investiu (28/11/2026, avaliação do portal para captação — plano
 * docs/planos/2026-11-28-portal-investidor-captacao.md, item 4): o link abria no Resumo com "Patrimônio R$ 0,00" e
 * "Nenhuma participação registrada". Sem participação, aporte nem sócio de SPE, as abas da carteira saem e o portal
 * abre em Oportunidades. Quem tem carteira, ou quem não tem oportunidade para ver, segue como antes.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const dados = vi.hoisted(() => ({
    summary: { valid: true, participations: [] as unknown[], contributions: [] as unknown[], projects: [] as unknown[] },
    opps: [] as unknown[],
    spes: [] as unknown[],
    falha: false,
}));

vi.mock('../../lib/supabase', () => {
    const q: Record<string, unknown> = {};
    const fim = Promise.resolve({ data: [], error: null });
    for (const m of ['from', 'select', 'eq', 'in', 'order', 'limit', 'is', 'not', 'or', 'gte', 'lte', 'neq', 'ilike']) q[m] = () => q;
    q.then = (ok: (r: unknown) => unknown) => fim.then(ok);
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.single = () => Promise.resolve({ data: null, error: null });
    q.rpc = () => Promise.resolve({ data: { valid: true }, error: null });
    q.channel = () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) });
    q.removeChannel = () => {};
    q.auth = { getUser: () => Promise.resolve({ data: { user: null } }) };
    return { supabase: q };
});
vi.mock('../../services/investorPortalTokenService', () => ({
    investorPortalTokenService: {
        getMarcaByToken: () => Promise.resolve(null),
        getSummaryByToken: () => (dados.falha ? Promise.reject(new Error('fora')) : Promise.resolve(dados.summary)),
        getReportsByToken: () => Promise.resolve([]),
        getOpportunitiesByToken: () => Promise.resolve(dados.opps),
        getAnnouncementsByToken: () => Promise.resolve([]),
        getSpesByToken: () => Promise.resolve(dados.spes),
        acknowledgeByToken: () => Promise.resolve({ vote_option: null, acknowledged_at: null }),
    },
    RespostaRecusadaError: class extends Error {},
}));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import InvestorDashboard from '../../components/InvestorDashboard';
import { ToastProvider } from '../../components/ui/toast';
import { ConfirmProvider } from '../../components/ui/confirm';

const investidor = { id: 'i1', name: 'Tiago', email: 'tiago@exemplo.com.br', organization_id: 'org' } as never;
const GARDEN = { id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'viabilidade', is_published: true };

const montar = () => render(
    <ToastProvider><ConfirmProvider>
        <InvestorDashboard settings={{} as never} organizationId="org" investorProfile={investidor} portalToken="tok" />
    </ConfirmProvider></ToastProvider>,
);
/** Nomes das abas da barra lateral (a barra do celular repete os mesmos rótulos). */
const abas = () => screen.getAllByRole('button').map(b => b.textContent?.trim() ?? '');

beforeEach(() => {
    dados.summary = { valid: true, participations: [], contributions: [], projects: [] };
    dados.opps = [];
    dados.spes = [];
    dados.falha = false;
});

describe('portal do investidor: quem ainda não investiu', () => {
    it('sem carteira e com oportunidade: abre em Oportunidades, sem Resumo, Carteira, Financeiro nem Espelho', async () => {
        dados.opps = [GARDEN];
        montar();
        expect(await screen.findByText('1 empreendimento aberto para captação')).toBeTruthy();
        expect(screen.queryByText('Nenhuma participação registrada')).toBeNull();
        const nomes = abas();
        for (const fora of ['Resumo', 'Carteira', 'Financeiro', 'Espelho de Vendas']) expect(nomes).not.toContain(fora);
        expect(nomes).toContain('Comunicados');
    });

    it('com aporte registrado: a carteira continua (Resumo e Carteira na barra)', async () => {
        dados.opps = [GARDEN];
        dados.summary = { ...dados.summary, contributions: [{ id: 'c1', type: 'aporte', status: 'liquidado', amount: 1000, paid_date: '2026-10-01' }] };
        montar();
        await waitFor(() => expect(abas()).toContain('Carteira'));
        expect(abas()).toContain('Resumo');
    });

    it('sem oportunidade publicada: nada some (não sobra só Comunicados)', async () => {
        montar();
        await waitFor(() => expect(abas()).toContain('Carteira'));
        expect(abas()).toContain('Resumo');
    });

    it('leitura que falhou não esconde a carteira de ninguém', async () => {
        dados.opps = [GARDEN];
        dados.falha = true;
        montar();
        expect(await screen.findByText('Dados indisponíveis')).toBeTruthy();
        expect(abas()).toContain('Carteira');
    });
});
