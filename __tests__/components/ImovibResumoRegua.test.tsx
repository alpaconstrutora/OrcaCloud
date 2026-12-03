// @vitest-environment jsdom
/**
 * Resumo do Imovib com a régua da Viabilidade do investidor (#894), pedido de 03/12/2026: VPL e TIR contra a TMA,
 * margem contra a faixa usual de 15% a 25% do VGV e payback "mês X de Y" — a mesma função do portal.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';

// Qualquer leitura do serviço (due diligence, listas) devolve vazio: aqui só interessam os cartões.
vi.mock('../../services/imovibService', () => ({
    imovibService: new Proxy({}, { get: () => vi.fn().mockResolvedValue([]) }),
}));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import ImovibExecutiveSummary from '../../components/ImovibExecutiveSummary';
import { ToastProvider } from '../../components/ui/toast';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { computeImovibMath } from '../../hooks/useImovibMath';
import { indicadoresDoResultado, reguaDosIndicadores } from '../../utils/imovibCalculoDaVersao';
import { baseStudy } from '../fixtures/imovibEstudos';

const estudo = { ...baseStudy({}), organization_id: 'org', version: '1.0', created_at: '', updated_at: '' };

describe('Resumo do Imovib: a régua nos cartões', () => {
    it('VPL, TIR, margem e payback dizem onde o número fica — com o mesmo texto do portal', async () => {
        render(
            <ToastProvider>
                <ImovibEdicaoProvider value={{ pode: true, motivo: '' }}>
                    <ImovibExecutiveSummary study={estudo as never} />
                </ImovibEdicaoProvider>
            </ToastProvider>,
        );
        const r = computeImovibMath(estudo as never);
        const regua = reguaDosIndicadores(indicadoresDoResultado(r, estudo.discount_rate ?? 12), r.monthlyFlows.length);

        const vpl = regua.vpl.texto.charAt(0).toUpperCase() + regua.vpl.texto.slice(1);
        expect(await screen.findByText(vpl)).toBeTruthy();
        expect(screen.getByText((texto) => texto.startsWith('Margem de ') && texto.endsWith(`: ${regua.margem.texto}`))).toBeTruthy();
        expect(regua.margem.texto).toMatch(/faixa usual da incorporação \(15% a 25% do VGV\)/);
        expect(screen.getByText(`Do acionista, ${regua.tir.texto}`)).toBeTruthy();
        expect(regua.payback).toMatch(/^Mês \d+ de \d+$/);
        expect(screen.getByText(regua.payback)).toBeTruthy();
    });
});
