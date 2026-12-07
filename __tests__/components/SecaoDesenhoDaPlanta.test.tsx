// @vitest-environment jsdom
/**
 * Seção "Desenho" da gaveta Preferências da Planta (07/12/2026) — pedido: *"ao escolher juntar ambientes o app está
 * criando colunete. Coloque como opção em preferências e por padrão desabilitado"*.
 *
 * HOOK REAL (`usePreferenciaDaPlanta` com o catálogo do lançamento) e `preferenciasService` simulado, como a seção
 * Lançamento: o interruptor nasce DESLIGADO e ligar grava `planta.lancamento.pontasAoJuntar` no escopo USUARIO.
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

const ROTULO = 'Juntar ambientes: manter as pontas de parede do vão';

let cliente: QueryClient;

function montar() {
  return render(
    <QueryClientProvider client={cliente}>
      <SecaoDesenhoDaPlanta />
    </QueryClientProvider>,
  );
}

const interruptor = () => screen.getByRole('checkbox', { name: ROTULO }) as HTMLInputElement;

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
  it('é a região "Desenho"; sem escolha, manter as pontas vem DESLIGADO (padrão)', async () => {
    montar();
    expect(screen.getByRole('region', { name: 'Desenho' })).toBeInTheDocument();
    await waitFor(() => expect(m.listar).toHaveBeenCalled());
    expect(interruptor()).not.toBeChecked();
    expect(screen.getByText('Desligado')).toBeInTheDocument();
  });

  it('ligar grava planta.lancamento.pontasAoJuntar = true no escopo USUARIO e troca na hora', async () => {
    montar();
    await waitFor(() => expect(m.listar).toHaveBeenCalled());
    fireEvent.click(interruptor());
    await waitFor(() => expect(m.gravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.lancamento.pontasAoJuntar', true));
    expect(interruptor()).toBeChecked();
    expect(screen.getByText('Ligado')).toBeInTheDocument();
  });

  it('o valor já gravado no banco aparece ligado', async () => {
    m.banco = [{ escopo: 'USUARIO', chave: 'planta.lancamento.pontasAoJuntar', valor: true }];
    montar();
    await waitFor(() => expect(interruptor()).toBeChecked());
    expect(m.gravar).not.toHaveBeenCalled();
  });
});
