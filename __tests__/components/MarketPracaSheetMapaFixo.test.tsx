// @vitest-environment jsdom
/**
 * Gaveta "Cadastrar praça": o mini mapa fica FORA da área que rola.
 * 12/12/2026: com 89 bairros de Cambuí, o "Marcar" do fim da lista deixava o
 * mapa lá em cima, fora da tela; o usuário clicava no mapa do módulo atrás da
 * gaveta e salvou 85 bairros sem ponto.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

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
const bairros = Array.from({ length: 89 }, (_, i) => ({ id: `b${i}`, name: `Bairro ${i}`, centroidLat: null, centroidLng: null }));
vi.mock('../../services/opuraMarketService', () => ({
  opuraMarketService: {
    listNeighborhoods: () => Promise.resolve(bairros),
    getBairrosSemCadastro: () => Promise.resolve([]),
  },
}));

import MarketPracaSheet from '../../components/market/MarketPracaSheet';
import { ConfirmProvider } from '../../components/ui/confirm';

const CIDADES = [{ id: 'c1', name: 'Cambuí', state: 'MG', centerLat: -22.61, centerLng: -46.06 } as never];

describe('Cadastrar praça — mapa fixo', () => {
  it('o mini mapa não fica dentro da área que rola com a lista de bairros', async () => {
    render(
      <ConfirmProvider>
      <MarketPracaSheet
        open
        onClose={() => {}}
        cidades={CIDADES}
        cidadeInicialId="c1"
        onSalvo={() => {}}
      />
      </ConfirmProvider>,
    );
    await waitFor(() => expect(screen.getByDisplayValue('Bairro 88')).toBeTruthy());
    const rolagem = screen.getByDisplayValue('Bairro 88').closest('.overflow-y-auto');
    expect(rolagem).toBeTruthy();
    const ajuda = screen.getByText(/Clique em "Marcar" ao lado do item e depois no ponto do mapa/);
    expect(rolagem!.contains(ajuda)).toBe(false);
  });
});
