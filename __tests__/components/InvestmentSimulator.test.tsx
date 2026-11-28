// @vitest-environment jsdom
/**
 * Simulador honesto (item 2.4 do plano docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md):
 * sem versão não aparece (antes: custo R$ 58 mi, VGV R$ 92 mi, TIR 18,4%, ROI 62% e CDI 10,5% fixos).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { InvestmentSimulator, simular, podeSimular } from '../../components/investor/InvestmentSimulator';
import { numerosDaVitrine } from '../../utils/oportunidadeNumerosDaVersao';

const GARDEN = numerosDaVitrine({
    indicadores_da_versao: { vgv: 11_648_000, lucroLiquido: 2_000_000, exposicaoMaxima: 8_000_000, semExposicao: false, tma: 12 },
    resultados_da_versao: { duracao: 36 },
    local: null,
});

describe('simulador de aporte', () => {
    it('sem versão: não renderiza nada (nenhum número inventado)', () => {
        const vazio = numerosDaVitrine({ indicadores_da_versao: null, resultados_da_versao: null, local: null });
        expect(podeSimular(vazio)).toBe(false);
        const { container } = render(<InvestmentSimulator numeros={vazio} />);
        expect(container.textContent).toBe('');
        expect(container.textContent).not.toMatch(/92\.000\.000|58\.000\.000|18,4|10,5/);
    });

    it('participação e lucro proporcionais à versão; régua = TMA do estudo no prazo', () => {
        const r = simular(800_000, GARDEN);
        expect(r.participacaoPct).toBeCloseTo(10, 10);
        expect(r.retorno).toBeCloseTo(200_000, 6);
        expect(r.acimaDaTma).toBeNull(); // sem VPL na versão, sem régua (nunca um número inventado)
    });

    it('régua = parte do aporte no VPL: projeto com TIR acima da TMA nunca aparece perdendo para ela', () => {
        // Números da versão publicada do Garden 01 (16/11/2026). Até 28/11 a régua era "o aporte à TMA pelos
        // 36 meses" = R$ 40.493 contra lucro de R$ 39.233: o projeto de TIR 19% parecia render menos que 12% a.a.
        const garden = numerosDaVitrine({
            indicadores_da_versao: { lucroLiquido: 2_377_356.9, exposicaoMaxima: 6_059_583.32, semExposicao: false, tma: 12, vpl: 706_968.37, tirAnual: 19 },
            resultados_da_versao: { duracao: 36 },
            local: null,
        });
        const r = simular(100_000, garden);
        expect(r.retorno).toBeCloseTo(39_232.6, 0);
        expect(r.acimaDaTma).toBeCloseTo(11_666.9, 0);
        render(<InvestmentSimulator numeros={garden} />);
        expect(screen.getByText(/Acima da taxa mínima de 12% a\.a\./)).toBeTruthy();
        expect(screen.getByText(/TIR do projeto 19% a\.a\./)).toBeTruthy();
        expect(screen.queryByText(/O mesmo valor à TMA/)).toBeNull();
    });

    it('VPL negativo: diz "Abaixo da taxa mínima" em vermelho, com o valor positivo', () => {
        const ruim = numerosDaVitrine({
            indicadores_da_versao: { lucroLiquido: 500_000, exposicaoMaxima: 5_000_000, semExposicao: false, tma: 12, vpl: -250_000 },
            resultados_da_versao: { duracao: 36 },
            local: null,
        });
        expect(simular(100_000, ruim).acimaDaTma).toBeCloseTo(-5_000, 6);
        render(<InvestmentSimulator numeros={ruim} />);
        expect(screen.getByText(/Abaixo da taxa mínima/)).toBeTruthy();
        expect(screen.getByText(/^R\$\s?5\.000$/).className).toMatch(/text-red-700/);
    });

    it('com versão: mostra os números e diz que é simulação, com o ticket mínimo como valor inicial', () => {
        render(<InvestmentSimulator numeros={GARDEN} ticketMinimo={800_000} versao="Comitê de novembro" />);
        expect(screen.getByText('10%')).toBeTruthy();
        expect(screen.getByText(/R\$\s?200\.000/)).toBeTruthy();
        expect(screen.getByText(/versão "Comitê de novembro"/)).toBeTruthy();
        expect(screen.getByText(/não promessa de rentabilidade/)).toBeTruthy();
    });
});
