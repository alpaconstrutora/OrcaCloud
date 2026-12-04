// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { KpiCard } from '../../components/ui/KpiCard';

// O valor do KPI quebra, nunca corta (04/12/2026). Num tablet, com 4 cartões lado a lado,
// o `truncate` mostrava "R$ 2.122.3…" em Contas a Pagar — o número sumia, e no toque não
// há `title` para recuperá-lo. Plano: docs/planos/2026-12-04-tablet-responsivo.md · guia §4

describe('KpiCard — valor e legenda nunca cortados', () => {
    it.each(['sm', 'md', 'lg'] as const)('tamanho %s: valor e legenda quebram em vez de cortar', (size) => {
        render(<KpiCard size={size} label="A pagar" value="R$ 2.122.362,98" sub="422 contas em aberto" color="blue" />);
        const valor = screen.getByText('R$ 2.122.362,98');
        const legenda = screen.getByText('422 contas em aberto');
        for (const el of [valor, legenda]) {
            expect(el.className).not.toMatch(/\btruncate\b/);
            expect(el.className).not.toMatch(/whitespace-nowrap/);
        }
        expect(valor).toHaveClass('break-words');
    });

    it('moeda do Intl: o espaço inquebrável vira espaço comum — a quebra cai entre "R$" e o número', () => {
        const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(2122362.98);
        expect(brl).toMatch(/ /); // premissa: o Intl separa com espaço inquebrável
        const { container } = render(<KpiCard label="A pagar" value={brl} color="blue" />);
        const valor = container.querySelector('.break-words') as HTMLElement;
        expect(valor.textContent).toBe('R$ 2.122.362,98');
        expect(valor.textContent).not.toMatch(/[  ]/);
    });

    it('destaque: o valor grande também quebra', () => {
        render(<KpiCard destaque label="Vencido a pagar" value="R$ 2.164.298" />);
        const valor = screen.getByText('R$ 2.164.298');
        expect(valor.className).not.toMatch(/\btruncate\b/);
        expect(valor).toHaveClass('break-words');
    });
});
