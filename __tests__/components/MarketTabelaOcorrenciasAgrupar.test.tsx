// @vitest-environment jsdom
/**
 * Tabela de ocorrências do ÒPURA Market (12/12/2026): Agrupar com preço e R$/m²
 * médios, coluna "Publicado em" (data da fonte ou 1ª captura), busca pelo código.
 */
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import MarketTabelaOcorrencias, { mediasDosGrupos, dataDePublicacao, diasNoAr } from '../../components/market/MarketTabelaOcorrencias';

const anuncio = (o: Record<string, unknown>) => ({
  id: String(o.id), cityId: 'c1', neighborhoodId: null, neighborhoodNameRaw: null, source: 'Sul Minas', sourceUrl: null,
  propertyType: 'Casa', address: null, zipCode: null, areaPrivate: 100, areaTotal: 100, bedrooms: 2, suites: 0, bathrooms: 1,
  parkingSpaces: 1, price: 400000, pricePerM2: 4000, condoFee: null, iptu: null, latitude: null, longitude: null,
  description: null, constructionStandard: null, listingStatus: 'active', capturedAt: '2026-12-12T16:46:00Z',
  lastSeenAt: '2026-12-12T18:00:00Z', createdAt: '2026-12-12T16:46:00Z', publishedAt: null, sourceCode: null, amenities: null, ...o,
}) as never;

const linhas = [
  anuncio({ id: 1, price: 400000, pricePerM2: 4000, publishedAt: '2023-07-24T13:42:25Z', sourceCode: '1740' }),
  anuncio({ id: 2, price: 600000, pricePerM2: 6000, sourceCode: 'CA0044_YASM' }),
  anuncio({ id: 3, propertyType: 'Terreno', price: 200000, pricePerM2: null }),
];

function abrir(search = '') {
  render(<MarketTabelaOcorrencias rows={linhas} neighborhoods={[]} search={search} onSearchChange={() => {}} filtroFonte={null}
    onVerNoMapa={() => {}} onDetalhes={() => {}} />);
}

beforeEach(() => localStorage.clear());

describe('tabela de ocorrências — Agrupar', () => {
  it('médias por grupo: preço de todos, R$/m² só de quem tem', () => {
    const m = mediasDosGrupos('propertyType', linhas as never, []);
    expect(m.get('Casa')).toEqual({ preco: 500000, m2: 5000 });
    expect(m.get('Terreno')).toEqual({ preco: 200000, m2: null });
  });

  it('agrupa por tipo, com contagem e médias no cabeçalho do grupo', () => {
    abrir();
    fireEvent.change(screen.getByTitle('Agrupar os anúncios'), { target: { value: 'propertyType' } });
    const casa = screen.getByText('Casa', { selector: 'span[title="Casa"].font-semibold' }).closest('div')!;
    expect(within(casa).getByText('2 anúncios')).toBeTruthy();
    expect(within(casa).getByText('preço médio R$ 500.000 · R$ 5.000/m² médio')).toBeTruthy();
  });
});

describe('tabela de ocorrências — publicação e código', () => {
  it('data da fonte quando publicada; sem ela, a 1ª captura marcada como captura', () => {
    expect(dataDePublicacao(linhas[0] as never)).toEqual({ data: '2023-07-24T13:42:25Z', captura: false });
    expect(dataDePublicacao(linhas[1] as never)).toEqual({ data: '2026-12-12T16:46:00Z', captura: true });
    abrir();
    expect(screen.getByText('24/07/2023')).toBeTruthy();
    expect(screen.getAllByText('12/12/2026 (captura)')).toHaveLength(2);
  });

  it('dias no ar: até hoje se ativo; até a última vez visto se saiu', () => {
    const hoje = new Date('2026-12-12T12:00:00Z');
    expect(diasNoAr(linhas[0] as never, hoje)).toBe(1236);
    expect(diasNoAr(anuncio({ id: 9, publishedAt: '2026-12-01T12:00:00Z', listingStatus: 'inactive', lastSeenAt: '2026-12-05T12:00:00Z' }) as never, hoje)).toBe(4);
  });

  it('a busca acha pelo código do anúncio', () => {
    abrir('CA0044');
    expect(screen.getAllByText('12/12/2026 (captura)')).toHaveLength(1);
    expect(screen.queryByText('24/07/2023')).toBeNull();
  });
});
