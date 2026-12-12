import { describe, it, expect } from 'vitest';
import { atualizacaoDoBairro } from '../utils/opuraMarketBairroDoAnuncio';

/** Bairro escolhido à mão no detalhe do anúncio (12/12/2026; Sul Minas não publica bairro). */
const centro = { id: 'c', name: 'Centro', centroidLat: -22.61, centroidLng: -46.06 };
const semPonto = { id: 'a', name: 'Agua Comprida', centroidLat: null, centroidLng: null };

describe('bairro escolhido à mão para o anúncio', () => {
  it('grava o bairro e o nome dele como nome de origem', () => {
    expect(atualizacaoDoBairro({ latitude: -22.7, geoPrecision: 'manual' }, centro))
      .toEqual({ neighborhood_id: 'c', neighborhood_name_raw: 'Centro' });
  });

  it('anúncio sem posição ganha o ponto do bairro (precisão "bairro")', () => {
    expect(atualizacaoDoBairro({ latitude: null, geoPrecision: null }, centro)).toEqual({
      neighborhood_id: 'c', neighborhood_name_raw: 'Centro',
      latitude: -22.61, longitude: -46.06, geom: 'SRID=4326;POINT(-46.06 -22.61)', geo_precision: 'bairro',
    });
    expect(atualizacaoDoBairro({ latitude: null, geoPrecision: 'nao_encontrado' }, centro)).toMatchObject({ geo_precision: 'bairro' });
  });

  it('o ponto do bairro ANTIGO troca pelo do novo', () => {
    expect(atualizacaoDoBairro({ latitude: -22.5, geoPrecision: 'bairro' }, centro)).toMatchObject({ latitude: -22.61, geo_precision: 'bairro' });
  });

  it('bairro ainda sem ponto: o anúncio fica sem posição (não mantém o ponto do bairro antigo)', () => {
    expect(atualizacaoDoBairro({ latitude: -22.5, geoPrecision: 'bairro' }, semPonto)).toEqual({
      neighborhood_id: 'a', neighborhood_name_raw: 'Agua Comprida', latitude: null, longitude: null, geom: null, geo_precision: null,
    });
  });

  it('posição da fonte, do endereço, da rua ou marcada à mão não é tocada', () => {
    for (const geoPrecision of ['fonte', 'endereco', 'rua', 'manual'] as const) {
      expect(Object.keys(atualizacaoDoBairro({ latitude: -22.7, geoPrecision }, centro))).toEqual(['neighborhood_id', 'neighborhood_name_raw']);
    }
  });
});
