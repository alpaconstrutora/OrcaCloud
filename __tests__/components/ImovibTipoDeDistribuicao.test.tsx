// @vitest-environment jsdom
/**
 * Plano docs/planos/2026-11-30-imovib-tipo-de-distribuicao.md: campo "Tipo de distribuição" na aba Capital (card
 * Aportes e distribuições); só a simples é calculada — o preferencial aparece desligado com o motivo — e o simulador
 * do portal diz a regra.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({ updateStudy: vi.fn(), salvarFonte: vi.fn(), excluirFonte: vi.fn(), listarSocios: vi.fn() }));
vi.mock('../../services/imovibService', () => ({ imovibService: svc }));
vi.mock('../../lib/supabase', () => ({ supabase: {} }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import ImovibCapitalForm from '../../components/ImovibCapitalForm';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { ConfirmProvider } from '../../components/ui/confirm';
import { InvestmentSimulator } from '../../components/investor/InvestmentSimulator';
import { numerosDaVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import { tipoDaDistribuicao, textoDaDistribuicao } from '../../utils/imovibDistribuicao';
import { baseStudy } from '../fixtures/imovibEstudos';

beforeEach(() => {
    for (const f of Object.values(svc)) f.mockReset();
    svc.updateStudy.mockResolvedValue({});
    svc.listarSocios.mockResolvedValue([]);
});

describe('tipo de distribuição', () => {
    it('estudo ou versão sem o campo (anteriores a ele) = simples', () => {
        expect(tipoDaDistribuicao({})).toBe('simples');
        expect(tipoDaDistribuicao(null)).toBe('simples');
        expect(tipoDaDistribuicao({ distribution_type: 'simples' })).toBe('simples');
        expect(textoDaDistribuicao('simples')).toBe('Distribuição simples: o capital aportado volta primeiro; o lucro é dividido na proporção da participação.');
    });

    it('aba Capital: "Simples" escolhida, com a regra; o preferencial desligado diz por quê', () => {
        // O campo mora em Capital › Aportes (sub-abas desde 30/11/2026).
        window.localStorage.setItem('imovib:capital:sub-aba', JSON.stringify('aportes'));
        render(
            <ConfirmProvider>
                <ImovibEdicaoProvider value={{ pode: true, motivo: '' }}>
                    <ImovibCapitalForm study={{ ...baseStudy(), organization_id: 'org', version: '1.0', created_at: '', updated_at: '' } as never} onDataChanged={vi.fn()} />
                </ImovibEdicaoProvider>
            </ConfirmProvider>,
        );
        const campo = document.getElementById('imovib-tipo-de-distribuicao') as HTMLSelectElement;
        expect(campo.value).toBe('simples');
        expect(screen.getByText('Tipo de distribuição')).toBeTruthy();
        expect(screen.getByText('O capital aportado volta primeiro; o lucro é dividido na proporção da participação.')).toBeTruthy();
        const preferencial = Array.from(campo.options).find(o => o.value === 'preferencial')!;
        expect(preferencial.disabled).toBe(true);
        expect(preferencial.textContent).toBe('Retorno preferencial (ainda não calculado)');
    });

    it('simulador do portal diz a regra da distribuição', () => {
        const numeros = numerosDaVitrine({
            indicadores_da_versao: { vgv: 11_648_000, lucroLiquido: 2_000_000, exposicaoMaxima: 8_000_000, semExposicao: false, tma: 12 },
            resultados_da_versao: { duracao: 36 },
            local: null,
        });
        render(<InvestmentSimulator numeros={numeros} />);
        expect(screen.getByText(/^Distribuição simples: o capital aportado volta primeiro/)).toBeTruthy();
    });
});
