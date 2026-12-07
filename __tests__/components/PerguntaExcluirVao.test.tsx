// @vitest-environment jsdom
/**
 * 07/12/2026 — *"ao excluir um vão o app deve perguntar ao usuário se gera parede ou não"*: a pergunta de três saídas
 * (fechar com parede · deixar aberto · cancelar) que o editor faz antes de excluir um vão livre.
 */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { usePerguntaDoVao, type EscolhaDoVao } from '../../components/blueprint/PerguntaExcluirVao';

function montar() {
  const ref: { perguntar?: (rotulos: string[]) => Promise<EscolhaDoVao | null> } = {};
  function Harness() {
    const { perguntar, dialogo } = usePerguntaDoVao();
    ref.perguntar = perguntar;
    return dialogo;
  }
  render(<Harness />);
  return ref;
}

describe('usePerguntaDoVao', () => {
  afterEach(cleanup);

  it('um vão: o título diz qual; "Deixar aberto" responde ABERTO e fecha', async () => {
    const user = userEvent.setup();
    const ref = montar();
    let resposta: Promise<EscolhaDoVao | null>;
    act(() => {
      resposta = ref.perguntar!(['VL4']);
    });
    // O título é o nome do diálogo (leitor de tela).
    expect(await screen.findByRole('dialog', { name: 'Excluir o vão VL4' })).toBeInTheDocument();
    expect(screen.getByText(/os ambientes dos dois lados viram um só/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Deixar aberto' }));
    await expect(resposta!).resolves.toBe('ABERTO');
    expect(screen.queryByText('Excluir o vão VL4')).toBeNull();
  });

  it('vários vãos: "Fechar com parede" responde PAREDE', async () => {
    const user = userEvent.setup();
    const ref = montar();
    let resposta: Promise<EscolhaDoVao | null>;
    act(() => {
      resposta = ref.perguntar!(['VL1', 'VL2']);
    });
    expect(await screen.findByText('Excluir 2 vãos (VL1, VL2)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar com parede' }));
    await expect(resposta!).resolves.toBe('PAREDE');
  });

  it('Cancelar não exclui (responde nulo), e é o botão com o foco — Enter não exclui por engano', async () => {
    const user = userEvent.setup();
    const ref = montar();
    let resposta: Promise<EscolhaDoVao | null>;
    act(() => {
      resposta = ref.perguntar!(['VL4']);
    });
    const cancelar = await screen.findByRole('button', { name: 'Cancelar' });
    expect(cancelar).toHaveFocus();
    await user.click(cancelar);
    await expect(resposta!).resolves.toBeNull();
  });
});
