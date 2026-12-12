// @vitest-environment jsdom
/** Detalhe do anúncio (12/12/2026): código, data de publicação / dias no ar e comodidades. */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import MarketAnuncioDetalhe from '../../components/market/MarketAnuncioDetalhe';

const base = {
  id: 'l1', cityId: 'c1', neighborhoodId: null, neighborhoodNameRaw: null, organizationId: 'o1', propertyType: 'Casa',
  price: 430000, source: 'Sul Minas', sourceUrl: null, latitude: null, longitude: null, geoPrecision: null,
  bedrooms: 3, bathrooms: 1, suites: 0, parkingSpaces: 3, listingStatus: 'active',
  capturedAt: '2026-12-12T16:46:00Z', lastSeenAt: '2026-12-12T18:00:00Z',
};
const abrir = (o: Record<string, unknown>) =>
  render(<MarketAnuncioDetalhe anuncio={{ ...base, ...o } as never} cities={[]} neighborhoods={[]} onClose={() => {}} />);

describe('Detalhe do anúncio — dados publicados pela fonte', () => {
  it('Sul Minas: código e data de publicação na fonte, com dias no ar', () => {
    abrir({ sourceCode: '1740', publishedAt: '2023-07-24T13:42:25Z' });
    expect(screen.getByText('1740')).toBeTruthy();
    expect(screen.getByText('Publicado na fonte')).toBeTruthy();
    expect(screen.getByText(/^24\/07\/2023 · há \d+ dias no ar$/)).toBeTruthy();
    expect(screen.queryByText(/A fonte não publica a data/)).toBeNull();
  });

  it('Arbo: sem data na fonte, conta da 1ª captura e diz isso; comodidades aparecem', () => {
    abrir({ sourceCode: 'CA0017_YASM', amenities: ['Lavanderia', 'Churrasqueira'] });
    expect(screen.getByText('No Market desde')).toBeTruthy();
    expect(screen.getByText(/A fonte não publica a data do anúncio/)).toBeTruthy();
    expect(screen.getByText('Lavanderia')).toBeTruthy();
    expect(screen.getByText('Churrasqueira')).toBeTruthy();
  });
});
