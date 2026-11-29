// @vitest-environment jsdom
/**
 * Item 3 do plano docs/planos/2026-11-29-portal-investidor-calendario-de-aportes.md: o calendário de aportes no
 * simulador, pela curva da versão (decisão do usuário, 29/11/2026: "Seguir a curva").
 */
import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { InvestmentSimulator } from '../../components/investor/InvestmentSimulator';
import { numerosDaVitrine } from '../../utils/oportunidadeNumerosDaVersao';

const EXPO = 6059583.317888486;
const GARDEN = numerosDaVitrine({
    indicadores_da_versao: { vgv: 11_648_000, lucroLiquido: 2_377_356.9, exposicaoMaxima: EXPO, semExposicao: false, tma: 12, vpl: 706_968 },
    resultados_da_versao: { duracao: 36 },
    local: null,
});
// Começo da curva real do Garden: o mês 1 (terreno), o caixa voltando nos meses 2–5 e o pico no mês 6 desta amostra.
const CURVA = [-3302733.97, -3273462.18, -3242098.48, -3208550.35, -3172718.13, -EXPO, 57288.31]
    .map((acc, i) => ({ name: `Mês ${i + 1}`, acc }));

const abrir = () => {
    fireEvent.click(screen.getByText('Ver o calendário de aportes'));
    return screen.getByRole('region', { name: 'Calendário de aportes' });
};

describe('simulador › calendário de aportes', () => {
    it('R$ 500.000: Mês 1 com R$ 272.521,54, o resto no mês do pico, e o total R$ 500.000,00', () => {
        render(<InvestmentSimulator numeros={GARDEN} ticketMinimo={500_000} curva={CURVA} />);
        const cal = abrir();
        const linhas = within(cal).getAllByRole('row').map(r => r.textContent?.replace(/\s/g, ' '));
        expect(linhas).toEqual(['MêsAporte', 'Mês 1R$ 272.521,54', 'Mês 6R$ 227.478,46', 'TotalR$ 500.000,00']);
    });

    it('trocar o valor do aporte refaz o calendário (o dobro dobra a 1ª parcela)', () => {
        render(<InvestmentSimulator numeros={GARDEN} ticketMinimo={500_000} curva={CURVA} />);
        fireEvent.change(screen.getByLabelText('Valor do aporte (R$)'), { target: { value: '1.000.000,00' } });
        const cal = abrir();
        expect(within(cal).getByText('R$ 545.043,08')).toBeTruthy();
        expect(within(cal).getByText('R$ 1.000.000,00')).toBeTruthy();
    });

    it('sem curva (versão antiga ou vitrine sem a chave), o calendário não aparece', () => {
        render(<InvestmentSimulator numeros={GARDEN} ticketMinimo={500_000} />);
        expect(screen.queryByText('Ver o calendário de aportes')).toBeNull();
    });
});
