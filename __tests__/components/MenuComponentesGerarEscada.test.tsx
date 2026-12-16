// @vitest-environment jsdom
/**
 * GERAR ESCADA no menu (F3 do plano `docs/planos/2026-12-16-gerador-de-escadas.md`, 16/12/2026): fica em Circulação,
 * logo depois de Escada; escolher entrega a ferramenta `gerar-escada`, e com ela ativa o botão mostra o item.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import MenuComponentes, { fichaDoComponente } from '../../components/blueprint/MenuComponentes';

describe('MenuComponentes · Gerar escada', () => {
  it('em Circulação, depois de Escada; escolher entrega a ferramenta gerar-escada', async () => {
    const user = userEvent.setup();
    const onEscolher = vi.fn();
    render(<MenuComponentes tool="selecionar" tipoAbertura="door" tipoEstrutural="PILAR" onEscolher={onEscolher} />);
    await user.click(screen.getByRole('button', { name: /componentes/i }));
    const menu = screen.getByRole('menu');
    const itens = within(menu).getAllByRole('menuitemradio').map((b) => b.textContent ?? '');
    const escada = itens.findIndex((t) => /^Escada/.test(t));
    expect(itens[escada + 1]).toMatch(/^Gerar escada/);
    await user.click(within(menu).getByRole('menuitemradio', { name: /gerar escada/i }));
    expect(onEscolher).toHaveBeenCalledWith({ tool: 'gerar-escada' });
  });

  it('com a ferramenta ativa, o botão diz "Gerar escada"', () => {
    render(<MenuComponentes tool="gerar-escada" tipoAbertura="door" tipoEstrutural="PILAR" onEscolher={() => {}} />);
    expect(screen.getByRole('button', { name: /gerar escada/i })).toBeTruthy();
    expect(fichaDoComponente('GERAR_ESCADA')?.rotulo).toBe('Gerar escada');
  });
});
