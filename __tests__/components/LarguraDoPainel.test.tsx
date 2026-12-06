// @vitest-environment jsdom
/**
 * O PUXADOR DE LARGURA (`usePainelRedimensionavel`) ganhou opções em 06/12/2026 (a lista da tela Ambientes).
 * Sem opções, é o painel do editor de sempre: 307 px, 240–560, chave `blueprint:larguraDoPainel`.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { LARGURA_MAX, LARGURA_PADRAO, usePainelRedimensionavel } from '../../components/blueprint/LarguraDoPainel';

function Painel() {
  const { largura, caixaRef, Puxador } = usePainelRedimensionavel();
  return (
    <div ref={caixaRef} data-testid="painel" style={{ width: largura }}>
      <Puxador />
    </div>
  );
}

describe('usePainelRedimensionavel sem opções (o painel do editor)', () => {
  beforeEach(() => localStorage.clear());

  it('abre com 307 px e grava na chave de sempre', () => {
    render(<Painel />);
    expect(screen.getByTestId('painel').style.width).toBe(`${LARGURA_PADRAO}px`);
    fireEvent.keyDown(screen.getByRole('separator', { name: 'Largura do painel' }), { key: 'ArrowLeft' });
    expect(localStorage.getItem('blueprint:larguraDoPainel')).toBe(String(LARGURA_PADRAO + 16));
  });

  it('não passa do teto de 560 px', () => {
    localStorage.setItem('blueprint:larguraDoPainel', '9999');
    render(<Painel />);
    expect(screen.getByTestId('painel').style.width).toBe(`${LARGURA_MAX}px`);
  });
});
