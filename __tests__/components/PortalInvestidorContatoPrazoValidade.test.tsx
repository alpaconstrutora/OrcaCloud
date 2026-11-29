// @vitest-environment jsdom
/**
 * Itens 21, 26 e 28 do plano docs/planos/2026-11-28-portal-investidor-captacao.md (decisões do usuário em 29/11/2026).
 * - 21: contato "Em cada oportunidade" — com WhatsApp cadastrado, botão com link https://wa.me/…; sem, não aparece.
 * - 26: "de acordo" + prazo padrão "90 dias" — o portal mostra até quando o link vale.
 * - 28: "de acordo" — prazo da captação, campo da oportunidade, na apresentação.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';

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
        getMarcaByToken: () => Promise.resolve({ name: 'Alpa Construtora', logo_url: null }),
        getSummaryByToken: () => Promise.resolve({ valid: true, participations: [], contributions: [], projects: [] }),
        getReportsByToken: () => Promise.resolve([]),
        getOpportunitiesByToken: () => Promise.resolve([]),
        getAnnouncementsByToken: () => Promise.resolve([]),
        getSpesByToken: () => Promise.resolve([]),
        acknowledgeByToken: () => Promise.resolve({ vote_option: null, acknowledged_at: null }),
    },
    RespostaRecusadaError: class extends Error {},
}));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import InvestorDashboard from '../../components/InvestorDashboard';
import ApresentacaoDaOportunidade from '../../components/investor/ApresentacaoDaOportunidade';
import { ToastProvider } from '../../components/ui/toast';
import { ConfirmProvider } from '../../components/ui/confirm';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import { numeroDoWhatsApp, linkDoContato, textoDoPrazo } from '../../utils/contatoEPrazoDaOportunidade';

const garden = (extra: Record<string, unknown> = {}) => naVitrine({
    id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'viabilidade', opportunity_type: 'incorporacao', is_published: true,
    indicadores_da_versao: { vgv: 11_648_000, lucroLiquido: 2_377_356.9, exposicaoMaxima: 6_059_583.32, semExposicao: false, tma: 12, vpl: 706_968, tirAnual: 19 },
    resultados_da_versao: { duracao: 36 },
    local: { cidade: 'Cambuí', uf: 'MG', empreendimento_nome: '011 - Garden Cambuhy', empreendimento_codigo: '011' },
    ...extra,
} as never);

describe('item 21 › contato da oportunidade', () => {
    it('número brasileiro ganha o 55; vazio ou curto = sem botão', () => {
        expect(numeroDoWhatsApp('(35) 99999-1234')).toBe('5535999991234');
        expect(numeroDoWhatsApp('+55 35 99999-1234')).toBe('5535999991234');
        expect(linkDoContato({ contato_whatsapp: null }, 'X')).toBeNull();
        expect(linkDoContato({ contato_whatsapp: '1234' }, 'X')).toBeNull();
        expect(linkDoContato({ contato_whatsapp: '35999991234' }, 'Garden Cambuhy')).toBe(
            `https://wa.me/5535999991234?text=${encodeURIComponent('Olá! Vi a oportunidade Garden Cambuhy no portal do investidor e gostaria de conversar.')}`);
    });

    it('apresentação: com WhatsApp, botão "Falar no WhatsApp" para wa.me; sem, não aparece', () => {
        const { unmount } = render(<ApresentacaoDaOportunidade op={garden({ contato_whatsapp: '(35) 99999-1234' })} semSimulador />);
        const botao = screen.getByRole('link', { name: 'Falar no WhatsApp' });
        expect(botao.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5535999991234\?text=.*Garden%20Cambuhy/);
        unmount();
        render(<ApresentacaoDaOportunidade op={garden()} semSimulador />);
        expect(screen.queryByRole('link', { name: 'Falar no WhatsApp' })).toBeNull();
    });
});

describe('item 28 › prazo da captação', () => {
    it('data pura em dd/mm/aaaa, sem passar por fuso', () => {
        expect(textoDoPrazo({ captacao_ate: '2027-03-31' })).toBe('Captação até 31/03/2027');
        expect(textoDoPrazo({ captacao_ate: null })).toBeNull();
    });

    it('na seção Captação da apresentação', () => {
        render(<ApresentacaoDaOportunidade op={garden({ captacao_ate: '2027-03-31' })} semSimulador />);
        expect(within(screen.getByRole('region', { name: 'Captação' })).getByText('Captação até 31/03/2027')).toBeTruthy();
    });
});

describe('item 26 › validade do link à vista', () => {
    const montar = (linkValidoAte?: string | null) => render(
        <ToastProvider><ConfirmProvider>
            <InvestorDashboard settings={{} as never} organizationId="org" investorProfile={{ id: 'i1', name: 'Tiago', email: null, organization_id: 'org' } as never}
                portalToken="tok" isPreview linkValidoAte={linkValidoAte} />
        </ConfirmProvider></ToastProvider>,
    );

    it('pelo link: "válido até" com a data de vencimento', () => {
        montar('2027-02-27T15:00:00Z');
        expect(screen.getByText(/Acesso pelo seu link pessoal · válido até 27\/02\/2027/)).toBeTruthy();
    });

    it('sem a data (RPC antiga), só a indicação do link', () => {
        montar(null);
        expect(screen.getByText('Acesso pelo seu link pessoal')).toBeTruthy();
    });
});
