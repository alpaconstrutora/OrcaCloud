// @vitest-environment jsdom
/**
 * As folhas da PORTA DE CORRER (03/12/2026, kernel 0.110.0): na de correr, o painel só oferece os
 * mecanismos que ela aceita (de correr e fixa) — oferecer "De abrir" seria um clique que o kernel
 * recusa. A entrada e a saída do modelo são o seletor "Modelo" do painel da abertura, então aqui não
 * há "Configurar folhas" nem "Desenho padrão" na porta de correr.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PainelFolhas from '../../components/blueprint/PainelFolhas';
import { folhasIguais } from '../../utils/blueprintKernel';

describe('PainelFolhas · porta de correr', () => {
  it('na de correr, o mecanismo da folha é só de correr ou fixa', () => {
    render(<PainelFolhas abertura={{ id: 'o1', kind: 'sliding', heightMm: 2100, configuracao: { folhas: folhasIguais(2, 'CORRER') } }} onConfiguracao={vi.fn()} />);
    const opcoes = within(screen.getByRole('combobox', { name: 'Mecanismo da folha 1' })).getAllByRole('option').map((o) => o.textContent);
    expect(opcoes).toEqual(['De correr', 'Fixa']);
    expect(screen.queryByRole('button', { name: 'Desenho padrão' })).not.toBeInTheDocument();
  });

  it('a de deslizar e a embutida não mostram folhas', () => {
    const { container } = render(<PainelFolhas abertura={{ id: 'o1', kind: 'sliding', heightMm: 2100 }} onConfiguracao={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('a janela continua com todos os mecanismos', () => {
    render(<PainelFolhas abertura={{ id: 'o1', kind: 'window', heightMm: 1200, configuracao: { folhas: folhasIguais(2, 'CORRER') } }} onConfiguracao={vi.fn()} />);
    expect(within(screen.getByRole('combobox', { name: 'Mecanismo da folha 1' })).getAllByRole('option')).toHaveLength(7);
  });
});
