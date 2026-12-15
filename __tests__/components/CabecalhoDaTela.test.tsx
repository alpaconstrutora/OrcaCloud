// @vitest-environment jsdom
/**
 * O CABEÇALHO DAS TELAS DA PLANTA (15/12/2026): o texto explicativo sob o título saiu da página — "o usuário que
 * entendeu uma vez não precisa ler o mesmo texto pela vida toda". Ele mora no botão Ajuda, ao lado do título.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LayoutGrid } from 'lucide-react';
import CabecalhoDaTela from '../../components/blueprint/CabecalhoDaTela';

const AJUDA = 'Os ambientes do pavimento, derivados do desenho.';

describe('CabecalhoDaTela', () => {
  it('não imprime o texto explicativo; o botão Ajuda mostra e Esc esconde', () => {
    render(<CabecalhoDaTela titulo="Ambientes" ajuda={AJUDA} icone={LayoutGrid} secao="Analisar" nomeDoEstudo="Estudo X" onVoltar={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Ambientes' })).toBeInTheDocument();
    expect(screen.queryByText(AJUDA)).toBeNull();
    const ajuda = screen.getByRole('button', { name: 'Ajuda desta tela' });
    expect(ajuda).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(ajuda);
    expect(screen.getByText(AJUDA)).toBeInTheDocument();
    expect(ajuda).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText(AJUDA)).toBeNull();
  });

  it('voltar ao editor; a trilha diz o estudo e a seção', () => {
    const onVoltar = vi.fn();
    render(<CabecalhoDaTela titulo="Ambientes" ajuda={AJUDA} icone={LayoutGrid} secao="Analisar" nomeDoEstudo="Estudo X" onVoltar={onVoltar} />);
    expect(screen.getByText('Estudo X')).toBeInTheDocument();
    expect(screen.getByText('Planta Inteligente · Analisar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    expect(onVoltar).toHaveBeenCalled();
  });

  it('com `voltar` (tela dentro de tela): a trilha leva de volta à de origem', () => {
    const onClick = vi.fn();
    render(<CabecalhoDaTela titulo="Detalhe" ajuda={AJUDA} icone={LayoutGrid} nomeDoEstudo="Estudo X" onVoltar={vi.fn()} voltar={{ rotulo: 'Ambientes', onClick }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar a Ambientes' }));
    expect(onClick).toHaveBeenCalled();
  });
});
