// @vitest-environment jsdom
/**
 * Item 3 do plano docs/planos/2026-11-29-portal-investidor-premissas-orcamento-fluxo.md: a aba Viabilidade mostra as
 * premissas, o orçamento por etapa e o fluxo anual CONGELADOS na versão (antes, só no PDF). Desde 30/11/2026 o
 * detalhamento saiu do fim do painel para as "Evidências do estudo" (DetalhamentoDoEstudo, recolhido).
 */
import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../../lib/supabase', () => {
    const q: Record<string, unknown> = {};
    for (const m of ['from', 'select', 'eq', 'in', 'order', 'limit']) q[m] = () => q;
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    q.rpc = () => Promise.resolve({ data: null, error: null });
    return { supabase: q };
});
vi.mock('html2canvas', () => ({ default: async () => { throw new Error('sem captura no jsdom'); } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import { DetalhamentoDoEstudo } from '../../components/investor/portal/ImovibPainelDoInvestidor';
import { calculoDaVersao } from '../../utils/imovibCalculoDaVersao';
import { versaoPublicadaDoSnapshot } from '../../utils/imovibVersoes';
import { baseStudy } from '../fixtures/imovibEstudos';

const versao = { id: 'v1', label: 'Comitê', created_at: '2026-11-15T13:40:00Z' };
const organizacao = { name: 'Alpa', logo_url: null };
const dados = () => ({ study: baseStudy() as never, comparaveis: [], riscos: [], cenarios: [], dueDiligence: [], socios: [], hoje: '2026-11-15' });

const versaoCom = (mexer?: (c: ReturnType<typeof calculoDaVersao>) => void) => {
    const calculo = calculoDaVersao(dados(), versao);
    mexer?.(calculo);
    return versaoPublicadaDoSnapshot({ ...(baseStudy() as object), calculo } as never, versao, organizacao);
};
const montar = (vp: ReturnType<typeof versaoCom> | null) => render(<DetalhamentoDoEstudo calculo={vp?.calculo ?? null} />);

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('Viabilidade › premissas, orçamento e fluxo da versão', () => {
    it('com o orçamento congelado: as três tabelas, com os números da versão', () => {
        const vp = versaoCom();
        montar(vp);
        const cartao = screen.getByRole('region', { name: 'Premissas, orçamento e fluxo' });
        const orc = within(cartao).getByRole('table', { name: 'Orçamento por etapa' });
        expect(within(orc).getByText('Terreno')).toBeTruthy();
        expect(within(orc).getByText('Total')).toBeTruthy();
        const fluxo = within(cartao).getByRole('table', { name: 'Fluxo de caixa anual' });
        expect(within(fluxo).getAllByRole('row').length).toBe(1 + vp.calculo!.graficos.fluxoAnual.length);
        fireEvent.click(within(cartao).getByText('Ver as premissas do estudo'));
        const premissas = vp.calculo!.secoes.find(s => s.id === 'premissas')!.tabelas[0];
        expect(within(cartao).getAllByRole('row').length).toBeGreaterThanOrEqual(premissas.linhas.length);
    });

    it('versão de antes do orçamento congelado (o Garden de 16/11): só fluxo e premissas', () => {
        montar(versaoCom(c => { delete c.investidor.graficos.orcamento; }));
        const cartao = screen.getByRole('region', { name: 'Premissas, orçamento e fluxo' });
        expect(within(cartao).queryByRole('table', { name: 'Orçamento por etapa' })).toBeNull();
        expect(within(cartao).getByRole('table', { name: 'Fluxo de caixa anual' })).toBeTruthy();
    });

    it('sem versão publicada (prévia do estudo): o cartão não aparece', () => {
        montar(null);
        expect(screen.queryByRole('region', { name: 'Premissas, orçamento e fluxo' })).toBeNull();
    });
});
