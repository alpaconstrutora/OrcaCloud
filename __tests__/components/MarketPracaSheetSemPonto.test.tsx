// @vitest-environment jsdom
/**
 * Gaveta "Cadastrar praça": bairro sem ponto não passa calado.
 * 12/12/2026: 85 bairros de Cambuí foram salvos sem ponto (o clique ia para o
 * mapa do módulo atrás da gaveta) e nada avisou: os anúncios deles seguiram fora
 * do mapa. Bairro NOVO sem ponto pede confirmação; bairro já gravado sem ponto
 * não trava (o usuário marca aos poucos), mas a contagem aparece.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const mapa = { on: vi.fn(), remove: vi.fn(), invalidateSize: vi.fn(), fitBounds: vi.fn(), setView: vi.fn() };
const camada = { addTo: () => camada, clearLayers: vi.fn() };
vi.mock('leaflet', () => ({
  default: {
    map: () => mapa,
    tileLayer: () => ({ addTo: vi.fn() }),
    layerGroup: () => camada,
    circleMarker: () => ({ bindTooltip: () => ({ addTo: vi.fn() }) }),
    latLngBounds: () => ({ pad: () => ({}) }),
  },
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
// Objetos ESTÁVEIS: um showToast/cidades novo a cada render refaz o efeito que carrega os bairros sem parar.
const toast = { showToast: vi.fn() };
vi.mock('../../hooks/useToast', () => ({ useToast: () => toast }));
const bairros = [
  { id: 'b1', name: 'Centro', centroidLat: -22.61, centroidLng: -46.06 },
  { id: 'b2', name: 'Agua Comprida', centroidLat: null, centroidLng: null },
  { id: 'b3', name: 'Collen', centroidLat: null, centroidLng: null },
];
const servico = vi.hoisted(() => ({
  listNeighborhoods: vi.fn(),
  getBairrosSemCadastro: vi.fn(),
  atualizarCidade: vi.fn(),
  criarBairro: vi.fn(),
  atualizarBairro: vi.fn(),
}));
vi.mock('../../services/opuraMarketService', () => ({ opuraMarketService: servico }));

import MarketPracaSheet from '../../components/market/MarketPracaSheet';
import { ConfirmProvider } from '../../components/ui/confirm';

const CIDADES = [{ id: 'c1', name: 'Cambuí', state: 'MG', centerLat: -22.61, centerLng: -46.06 } as never];

function abrir() {
  render(
    <ConfirmProvider>
      <MarketPracaSheet open onClose={() => {}} cidades={CIDADES} cidadeInicialId="c1" onSalvo={() => {}} />
    </ConfirmProvider>,
  );
  return waitFor(() => expect(screen.getByDisplayValue('Collen')).toBeTruthy());
}

function adicionarBairroNovo(nome: string) {
  fireEvent.click(screen.getByText('Adicionar bairro'));
  const vazios = screen.getAllByPlaceholderText('Nome do bairro, como aparece nos anúncios').filter((i) => (i as HTMLInputElement).value === '');
  fireEvent.change(vazios[0], { target: { value: nome } });
}

beforeEach(() => {
  vi.clearAllMocks();
  servico.listNeighborhoods.mockResolvedValue(bairros);
  servico.getBairrosSemCadastro.mockResolvedValue([]);
  servico.atualizarCidade.mockResolvedValue({ id: 'c1', name: 'Cambuí', state: 'MG' });
  servico.criarBairro.mockResolvedValue({});
  servico.atualizarBairro.mockResolvedValue({});
});

describe('Cadastrar praça — bairro sem ponto', () => {
  it('mostra quantos bairros da cidade estão sem ponto', async () => {
    await abrir();
    expect(screen.getByText(/2 de 3 bairros sem ponto/)).toBeTruthy();
  });

  it('bairro NOVO sem ponto pede confirmação; "Voltar e marcar" não grava nada', async () => {
    await abrir();
    adicionarBairroNovo('Edith Lopes');
    fireEvent.click(screen.getByText('Salvar praça'));
    await waitFor(() => expect(screen.getByText('Voltar e marcar')).toBeTruthy());
    expect(screen.getByText(/Edith Lopes/, { selector: 'p, li, strong, span' })).toBeTruthy();
    fireEvent.click(screen.getByText('Voltar e marcar'));
    await waitFor(() => expect(screen.queryByText('Voltar e marcar')).toBeNull());
    expect(servico.atualizarCidade).not.toHaveBeenCalled();
    expect(servico.criarBairro).not.toHaveBeenCalled();
  });

  it('confirmado, grava e o aviso diz quantos continuam sem ponto', async () => {
    await abrir();
    adicionarBairroNovo('Edith Lopes');
    fireEvent.click(screen.getByText('Salvar praça'));
    await waitFor(() => expect(screen.getByText('Salvar assim mesmo')).toBeTruthy());
    fireEvent.click(screen.getByText('Salvar assim mesmo'));
    await waitFor(() => expect(servico.criarBairro).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.showToast).toHaveBeenCalled());
    expect(toast.showToast.mock.calls.at(-1)![0]).toMatch(/3 bairros continuam sem ponto/);
  });

  it('só bairros já gravados sem ponto: salva sem perguntar e avisa a contagem', async () => {
    await abrir();
    fireEvent.change(screen.getByDisplayValue('Centro'), { target: { value: 'Centro ' } });
    fireEvent.click(screen.getByText('Salvar praça'));
    await waitFor(() => expect(toast.showToast).toHaveBeenCalled());
    expect(screen.queryByText('Salvar assim mesmo')).toBeNull();
    expect(toast.showToast.mock.calls.at(-1)![0]).toMatch(/2 bairros continuam sem ponto/);
  });
});
