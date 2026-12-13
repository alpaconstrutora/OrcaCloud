// @vitest-environment jsdom
/**
 * Regras da Praça: régua de apartamento e de casa, e a sugestão de limites pelos
 * anúncios (Pedido posterior 6 do plano docs/planos/2026-12-13-opura-market-painel-do-mercado.md).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CityRulesModal } from '../../components/CityRulesModal';
import type { OpuraMarketCityConfig, OpuraMarketListing } from '../../types';

vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

let seq = 0;
const anuncio = (o: Partial<OpuraMarketListing> = {}): OpuraMarketListing => ({
  id: String(++seq), cityId: 'c1', neighborhoodId: 'b1', source: 'Sul Minas', sourceUrl: null,
  propertyType: 'Apartamento', address: null, zipCode: null, areaPrivate: 100, areaTotal: 120, bedrooms: 2, suites: 0,
  bathrooms: 1, parkingSpaces: 1, price: 600000, pricePerM2: 6000, condoFee: null, iptu: null, latitude: null,
  longitude: null, description: null, constructionStandard: null, listingStatus: 'active',
  capturedAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-12T00:00:00Z', createdAt: '2026-12-01T00:00:00Z', ...o,
});
// 100 apartamentos de R$ 4.000 a 7.960/m² e 40 casas de R$ 2.000 a 5.900/m².
const ANUNCIOS = [
  ...Array.from({ length: 100 }, (_, i) => anuncio({ pricePerM2: 4000 + i * 40 })),
  ...Array.from({ length: 40 }, (_, i) => anuncio({ propertyType: 'Casa', pricePerM2: 2000 + i * 100, areaTotal: 300 })),
];

function abrir(initialConfig: OpuraMarketCityConfig | null = null) {
  const onSave = vi.fn(async (_c: OpuraMarketCityConfig) => {});
  render(<CityRulesModal isOpen onClose={() => {}} onSave={onSave} organizationId="o1" cityId="c1" cityName="Cambuí"
    initialConfig={initialConfig} anuncios={ANUNCIOS} />);
  return onSave;
}
const valor = (rotulo: string) => (screen.getByLabelText(rotulo) as HTMLInputElement).value;

describe('Regras da Praça', () => {
  it('sugestão pelos anúncios: mostra os percentis e só vale ao clicar em "Usar sugestão"', async () => {
    const onSave = abrir();
    expect(screen.getByText(/Sugestão pelos 100 anúncios de apartamento da praça/).closest('p')?.textContent)
      .toMatch(/R\$ 5\.000 · R\$ 6\.000 · R\$ 7\.000 · R\$ 7\.600/);
    expect(valor('Econômico ➜ Médio')).toBe('3.200,00'); // régua padrão até usar a sugestão
    fireEvent.click(screen.getByText('Usar sugestão'));
    expect(valor('Econômico ➜ Médio')).toBe('5.000,00');
    fireEvent.click(screen.getByText(/Salvar Regras da Praça/));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const salvo = onSave.mock.calls[0][0];
    expect(salvo.rules.map(r => r.maxPrice)).toEqual([5000, 6000, 7000, 7600, null]);
    expect(salvo.rules[1].tipologias.length).toBeGreaterThan(0); // tipologias preservadas
    expect('rulesCasa' in salvo).toBe(false); // a régua da casa não foi mexida: não vai
  });

  it('casa: régua própria, sem tipologias, salva só quando mexida', async () => {
    const onSave = abrir();
    fireEvent.click(screen.getByRole('tab', { name: 'Casa' }));
    expect(screen.getByText(/A régua de casa ainda não foi definida/)).toBeTruthy();
    expect(screen.queryByText(/Personalização do Mix de Tipologias/i)).toBeNull();
    expect(screen.getByText(/Sugestão pelos 40 anúncios de casa da praça/)).toBeTruthy();
    fireEvent.click(screen.getByText('Usar sugestão'));
    fireEvent.click(screen.getByText(/Salvar Regras da Praça/));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const salvo = onSave.mock.calls[0][0];
    expect(salvo.rulesCasa?.map(r => r.maxPrice)).toEqual([3000, 4000, 4900, 5500, null]);
    expect(salvo.rulesCasa?.every(r => r.tipologias.length === 0)).toBe(true);
    expect(salvo.rules.map(r => r.maxPrice)).toEqual([3200, 4300, 5500, 7500, null]); // apartamento intacto
  });

  it('régua de casa salva abre com os valores dela', () => {
    abrir({ organizationId: 'o1', cityId: 'c1', rules: [], rulesCasa: [
      { standard: 'Econômico', minPrice: 0, maxPrice: 2500, tipologias: [] },
      { standard: 'Médio', minPrice: 2500, maxPrice: 3500, tipologias: [] },
      { standard: 'Médio-Alto', minPrice: 3500, maxPrice: 4500, tipologias: [] },
      { standard: 'Alto Padrão', minPrice: 4500, maxPrice: 6500, tipologias: [] },
      { standard: 'Luxo', minPrice: 6500, maxPrice: null, tipologias: [] },
    ] });
    fireEvent.click(screen.getByRole('tab', { name: 'Casa' }));
    expect(valor('Econômico ➜ Médio')).toBe('2.500,00');
    expect(screen.queryByText(/A régua de casa ainda não foi definida/)).toBeNull();
  });
});
