// @vitest-environment jsdom
/**
 * `useEscolha` (07/12/2026): a pergunta com MAIS DE DUAS saídas no mesmo provedor do `useConfirm` (guia §14) — o
 * primeiro uso é excluir vão livre (fechar com parede · trocar por separador · juntar os ambientes · cancelar).
 */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfirmProvider, useEscolha, type EscolhaOptions } from '../../components/ui/confirm';

function montar() {
  const ref: { escolher?: <V extends string>(o: EscolhaOptions<V>) => Promise<V | null> } = {};
  function Harness() {
    ref.escolher = useEscolha();
    return <button type="button">fora</button>;
  }
  render(
    <ConfirmProvider>
      <Harness />
    </ConfirmProvider>,
  );
  return ref;
}
const OPCOES: EscolhaOptions<'A' | 'B' | 'C'> = {
  title: 'Excluir o vão VL4',
  message: 'O que fica no lugar?',
  opcoes: [
    { valor: 'A', rotulo: 'Fechar com parede', descricao: 'A parede continua por baixo do vão.' },
    { valor: 'B', rotulo: 'Trocar por separador', descricao: 'Linha sem material.' },
    { valor: 'C', rotulo: 'Juntar os ambientes', desligadaPor: 'Vão de fachada: o ambiente deixaria de fechar' },
  ],
};

describe('useEscolha', () => {
  afterEach(cleanup);

  it('o título é o nome do diálogo; cada opção com a descrição; a escolhida resolve o valor e fecha', async () => {
    const user = userEvent.setup();
    const ref = montar();
    let r!: Promise<string | null>;
    act(() => {
      r = ref.escolher!(OPCOES);
    });
    const dialogo = await screen.findByRole('dialog', { name: 'Excluir o vão VL4' });
    expect(dialogo).toHaveTextContent('Linha sem material.');
    await user.click(screen.getByRole('button', { name: /^Trocar por separador/ }));
    await expect(r).resolves.toBe('B');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opção desligada diz o motivo (no título e no texto) e não responde', async () => {
    const ref = montar();
    act(() => {
      void ref.escolher!(OPCOES);
    });
    const juntar = await screen.findByRole('button', { name: /^Juntar os ambientes/ });
    expect(juntar).toBeDisabled();
    expect(juntar.closest('[title]')).toHaveAttribute('title', 'Vão de fachada: o ambiente deixaria de fechar');
    expect(screen.getByRole('dialog')).toHaveTextContent('Vão de fachada: o ambiente deixaria de fechar');
  });

  it('Cancelar tem o foco e responde nulo; o foco volta para quem estava com ele antes', async () => {
    const user = userEvent.setup();
    const ref = montar();
    const fora = screen.getByRole('button', { name: 'fora' });
    fora.focus();
    let r!: Promise<string | null>;
    act(() => {
      r = ref.escolher!(OPCOES);
    });
    const cancelar = await screen.findByRole('button', { name: 'Cancelar' });
    expect(cancelar).toHaveFocus();
    await user.click(cancelar);
    await expect(r).resolves.toBeNull();
    expect(fora).toHaveFocus();
  });

  it('Esc responde nulo', async () => {
    const user = userEvent.setup();
    const ref = montar();
    let r!: Promise<string | null>;
    act(() => {
      r = ref.escolher!(OPCOES);
    });
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await expect(r).resolves.toBeNull();
  });
});
