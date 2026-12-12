import type { OpuraMarketListing, OpuraMarketNeighborhood } from '../types/market';

/**
 * Bairro escolhido à mão para um anúncio (ÒPURA Market, 12/12/2026): o site da
 * Sul Minas não publica bairro, e o usuário preenche olhando o anúncio original.
 *
 * Grava o bairro e, no `neighborhood_name_raw`, o nome dele: sem isso, o gatilho
 * que liga anúncios a bairro pelo nome de origem podia religar o anúncio ao nome
 * antigo quando esse bairro fosse cadastrado.
 *
 * Posição: só a que é do BAIRRO (ou nenhuma) muda. Sem posição ou com o ponto do
 * bairro antigo, o anúncio ganha o ponto do bairro escolhido; se ele ainda não
 * tem ponto, o anúncio fica sem posição (o gatilho do cadastro de bairros dá o
 * ponto quando ele for marcado). Posição da fonte, do endereço ou marcada à mão
 * não é tocada. O ponto de bairro não entra na deduplicação (só posição exata).
 */
export function atualizacaoDoBairro(
  anuncio: Pick<OpuraMarketListing, 'latitude' | 'geoPrecision'>,
  bairro: Pick<OpuraMarketNeighborhood, 'id' | 'name' | 'centroidLat' | 'centroidLng'>,
): Record<string, unknown> {
  const mudanca: Record<string, unknown> = { neighborhood_id: bairro.id, neighborhood_name_raw: bairro.name };
  const posicaoDoBairro = anuncio.latitude == null || anuncio.geoPrecision === 'bairro' || anuncio.geoPrecision === 'nao_encontrado';
  if (!posicaoDoBairro) return mudanca;
  if (bairro.centroidLat != null && bairro.centroidLng != null) {
    return {
      ...mudanca,
      latitude: bairro.centroidLat,
      longitude: bairro.centroidLng,
      geom: `SRID=4326;POINT(${bairro.centroidLng} ${bairro.centroidLat})`,
      geo_precision: 'bairro',
    };
  }
  return { ...mudanca, latitude: null, longitude: null, geom: null, geo_precision: null };
}
