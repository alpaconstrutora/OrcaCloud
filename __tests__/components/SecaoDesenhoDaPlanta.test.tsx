// @vitest-environment jsdom
/**
 * Seção "Desenho" da gaveta Preferências da Planta (07/12/2026) — pedido: *"ao escolher juntar ambientes o app está
 * criando colunete. Coloque como opção em preferências e por padrão desabilitado"*.
 *
 * HOOK REAL (`usePreferenciaDaPlanta` com o catálogo do lançamento) e `preferenciasService` simulado, como a seção
 * Lançamento: as duas opções (15/12/2026: padrão = manter as pontas) e a escolha grava `planta.lancamento.pontasAoJuntar` no escopo USUARIO.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  banco: [] as { escopo: string; chave: string; valor: unknown }[],
  listar: vi.fn(async () => [] as unknown[]),
  gravar: vi.fn(async (..._a: unknown[]) => {}),
}));

vi.mock('../../services/preferenciasService', () => ({
  preferenciasService: {
    listarDoUsuario: (...a: unknown[]) => m.listar(...(a as [])),
    listarDaPrancha: vi.fn(async () => []),
    gravar: (...a: unknown[]) => m.gravar(...a),
    gravarVarios: vi.fn(async () => {}),
    apagarDoEstudo: vi.fn(async () => {}),
  },
}));

import SecaoDesenhoDaPlanta from '../../components/preferencias/SecaoDesenhoDaPlanta';
import { useStore } from '../../store/useStore';

const MANTER = 'Manter a ponta de parede junto de porta (batente); sem porta, não fica ponta';
const INTEIRA = 'Tirar a parede inteira entre os dois ambientes';
const opcao = (nome: string) => screen.getByRole('radio', { name: nome }) as HTMLInputElement;

let cliente: QueryClient;

function montar() {
  return render(
    <QueryClientProvider client={cliente}>
      <SecaoDesenhoDaPlanta />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  m.banco = [];
  m.listar.mockReset().mockImplementation(async () => [...m.banco]);
  m.gravar.mockReset().mockImplementation(async (...a: unknown[]) => {
    const [escopo, , chaveGravada, valor] = a as [string, unknown, string, unknown];
    m.banco = m.banco.filter((l) => !(l.escopo === escopo && l.chave === chaveGravada));
    if (valor !== null) m.banco.push({ escopo, chave: chaveGravada, valor });
  });
  useStore.setState({ session: { user: { id: 'usr_1' } } as never });
});
afterEach(() => {
  cleanup();
  useStore.setState({ session: null as never });
  cliente.clear();
});

describe('SecaoDesenhoDaPlanta', () => {
  // 15/12/2026: *"Manter as pontas, mas inserir em preferências as duas opções para o usuário decidir"*.
  it('é a região "Desenho"; "Juntar os ambientes" tem as duas opções e, sem escolha, MANTER AS PONTAS vem marcada', async () => {
    montar();
    expect(screen.getByRole('region', { name: 'Desenho' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Juntar os ambientes' })).toBeInTheDocument();
    await waitFor(() => expect(m.listar).toHaveBeenCalled());
    expect(opcao(MANTER)).toBeChecked();
    expect(opcao(INTEIRA)).not.toBeChecked();
  });

  it('escolher "tirar a parede inteira" grava planta.lancamento.pontasAoJuntar = false no escopo USUARIO e troca na hora', async () => {
    montar();
    await waitFor(() => expect(m.listar).toHaveBeenCalled());
    fireEvent.click(opcao(INTEIRA));
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.lancamento.pontasAoJuntar', false));
    expect(opcao(INTEIRA)).toBeChecked();
    expect(opcao(MANTER)).not.toBeChecked();
  });

  it('o valor já gravado no banco (parede inteira) aparece marcado', async () => {
    m.banco = [{ escopo: 'USUARIO', chave: 'planta.lancamento.pontasAoJuntar', valor: false }];
    montar();
    await waitFor(() => expect(opcao(INTEIRA)).toBeChecked());
    expect(m.gravar).not.toHaveBeenCalled();
  });
});
