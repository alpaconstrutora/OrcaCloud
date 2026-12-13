import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../lib/supabase';
import { fetchAllPages } from '../lib/supabasePaginate';
import type { DinamicaDoBairro } from '../utils/opuraMarketIndicadores';
import { caixaDoRaio, noRaio, type ConcorrenteMonitorado, type Ponto } from '../utils/marketConcorrentes';
import { atualizacaoDoBairro } from '../utils/opuraMarketBairroDoAnuncio';
import type { AnuncioDaPagina } from '../supabase/functions/opura-market-import/logica';
import {
  OpuraMarketCity,
  OpuraMarketNeighborhood,
  OpuraMarketListing,
  OpuraMarketDevelopment,
  OpuraMarketTerrainStudy,
  OpuraMarketMonitoredCompetitor,
  OpuraMarketNeighborhoodStats,
  OpuraMarketNeighborhoodSerie,
  OpuraMarketCityConfig,
  OpuraMarketRadiusStats,
  PrecoObservado
} from '../types';

const numOuNulo = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

function mapearCidade(city: any): OpuraMarketCity {
  return {
    id: city.id,
    name: city.name,
    state: city.state,
    country: city.country,
    isActive: city.is_active,
    centerLat: numOuNulo(city.center_lat),
    centerLng: numOuNulo(city.center_lng),
    createdAt: city.created_at,
    updatedAt: city.updated_at
  };
}

function mapearBairro(n: any): OpuraMarketNeighborhood {
  return {
    id: n.id,
    cityId: n.city_id,
    name: n.name,
    bairroScore: numOuNulo(n.bairro_score),
    ticketMedio: numOuNulo(n.ticket_medio),
    pricePerM2Medio: numOuNulo(n.price_per_m2_medio),
    areaMedia: numOuNulo(n.area_media),
    dominantTypology: n.dominant_typology,
    predominantStandard: n.predominant_standard,
    saturationLevel: n.saturation_level,
    potentialScore: numOuNulo(n.potential_score),
    competitorsCount: numOuNulo(n.competitors_count),
    geom: n.geom,
    centroidLat: numOuNulo(n.centroid_lat),
    centroidLng: numOuNulo(n.centroid_lng),
    createdAt: n.created_at,
    updatedAt: n.updated_at
  };
}

/** Ponto em WKT para o PostgREST gravar em coluna geometry. */
const pontoWkt = (lat: number, lng: number) => `SRID=4326;POINT(${lng} ${lat})`;

function getPolygonWkt(coords: [number, number][]): string {
  if (!coords || coords.length < 3) return '';
  const closedCoords = [...coords];
  const first = closedCoords[0];
  const last = closedCoords[closedCoords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    closedCoords.push(first);
  }
  const pointsStr = closedCoords.map(c => `${c[0]} ${c[1]}`).join(', ');
  return `SRID=4326;POLYGON((${pointsStr}))`;
}

/** Uma linha da planilha já mapeada pelo modal — a function valida de novo. */
export interface LinhaPlanilhaMercado {
  endereco: string;
  bairro?: string | null;
  preco: number;
  area: number;
  tipo?: string | null;
  quartos?: number;
  suites?: number;
  banheiros?: number;
  vagas?: number;
  padrao?: string | null;
  descricao?: string | null;
}

export interface ResultadoImportacaoMercado {
  novos: number;
  duplicados: number;
  atualizados?: number;
  semLocalizacao: number;
  pendentes: number;
  invalidas?: number;
  /** Planilha: linhas iguais a um anúncio já importado (ou repetidas na própria planilha), puladas. */
  repetidas?: number;
  lidos?: number;
  ignorados?: Record<string, number>;
  /** Feed salvo: anúncios que tinham saído e voltaram. */
  reativados?: number;
  /** Site Arbo: anúncios que continuam no site sem mudança (não relidos nesta rodada). */
  mantidos?: number;
  /** Feed salvo: anúncios que deixaram de vir no XML (vendidos ou retirados). */
  saidas?: number;
  /** Por que as saídas não foram registradas nesta execução, se não foram. */
  saidasIgnoradas?: string | null;
  /** API da Conexão 381 e site Arbo: anúncios lidos no site nesta rodada e os que ficaram para a próxima. */
  detalhes?: { buscados: number; semDetalhe: number; adiados: number; limite: number };
  totalNaFonte?: number;
}

/**
 * Conectores de fonte (mesmos valores do CHECK de opura_market_feeds.tipo).
 * Plano 2026-10-10-opura-market-fontes.
 */
export type TipoDeFonteMercado = 'vrsync' | 'api_conexao381' | 'portal_zap' | 'portal_olx' | 'site_arbo' | 'site_sulminas';

export const ROTULO_DA_FONTE: Record<TipoDeFonteMercado, string> = {
  vrsync: 'Feed XML (VRSync)',
  api_conexao381: 'API do site da Conexão 381',
  portal_zap: 'ZAP Imóveis e VivaReal',
  portal_olx: 'OLX',
  site_arbo: 'Site de imobiliária (Arbo)',
  site_sulminas: 'Site da Imobiliária Sul Minas',
};

/**
 * Fonte de anúncios salva por organização + cidade, reimportada pelo cron
 * quando ligada (planos 2026-10-10-opura-market-pendencias, item 1, e
 * 2026-10-10-opura-market-fontes). Pode haver várias por praça.
 */
export interface FonteMercado {
  id: string;
  tipo: TipoDeFonteMercado;
  url: string;
  ativo: boolean;
  ultimaExecucao: string | null;
  ultimoResultado: ResultadoImportacaoMercado | null;
  ultimoErro: string | null;
  /** Ajustes do conector (ex.: `max_detalhes` da Conexão 381). */
  config: Record<string, unknown>;
}

const COLUNAS_DA_FONTE = 'id, tipo, url, ativo, config, ultima_execucao, ultimo_resultado, ultimo_erro';

const mapearFonte = (d: any): FonteMercado => ({
  id: d.id,
  tipo: d.tipo,
  url: d.url,
  ativo: !!d.ativo,
  config: d.config && typeof d.config === 'object' ? d.config : {},
  ultimaExecucao: d.ultima_execucao ?? null,
  ultimoResultado: d.ultimo_resultado ?? null,
  ultimoErro: d.ultimo_erro ?? null,
});

export interface ResultadoLocalizacaoMercado {
  localizados: number;
  naoEncontrados: number;
  restantes: number;
}

/** Modo 'relocalizar': só grava quando a posição melhora (plano 2026-10-10, item 2). */
export interface ResultadoRelocalizacaoMercado {
  melhorados: number;
  semMudanca: number;
  restantes: number;
}

/** Bairro citado nos anúncios e ainda não cadastrado na praça. */
export interface BairroSemCadastro {
  nome: string;
  anuncios: number;
  semPosicao: number;
}

/** Um anúncio de página de busca, com o que a revisão do lote precisa (Fase C2). */
export interface ItemDoLote extends AnuncioDaPagina {
  jaGravado: boolean;
  bairroCadastrado: boolean;
  /** `gravavel` = preço, área e a cidade da praça; `texto` = o que a tabela mostra. */
  situacao: { gravavel: boolean; texto: string };
}

/** Resposta do modo 'ler-lote'. */
export interface LeituraDoLote {
  site: string;
  itens: ItemDoLote[];
}

/** Resposta do modo 'ler-anuncio' da Edge Function opura-market-import. */
export interface LeituraDeAnuncio extends AnuncioDaPagina {
  /** O site não deixou ler a página (ex.: "A página do anúncio respondeu HTTP 403."). */
  falhaLeitura: string | null;
  /** O bairro lido casa com um bairro cadastrado da praça. */
  bairroCadastrado: boolean;
  /** O mesmo link já está gravado nesta organização e praça. */
  jaGravado: { status: string | null; preco: number | null } | null;
}

/**
 * Corte de tempo da chamada à Edge Function. Ela trabalha até ~100 s
 * (geocodificação a 1 por segundo; detalhes da Conexão 381) e o limite dela é
 * 150 s. O client global corta em 20 s (lib/supabase.ts): até 10/10/2026 "Importar
 * agora", "Localizar" e "Tentar de novo" mostravam "Failed to send a request"
 * enquanto o servidor terminava o trabalho. Mesmo desenho do motor de conciliação.
 */
const IMPORTACAO_TIMEOUT_MS = 170_000;

async function invocarImportacao<T>(body: Record<string, unknown>): Promise<T> {
  const { data: sessao } = await supabase.auth.getSession();
  let resp: Response;
  try {
    resp = await fetch(`${SUPABASE_URL}/functions/v1/opura-market-import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${sessao.session?.access_token ?? SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(IMPORTACAO_TIMEOUT_MS),
    });
  } catch (e) {
    const nome = (e as { name?: string })?.name;
    if (nome === 'TimeoutError' || nome === 'AbortError') {
      throw new Error('O servidor não respondeu em 3 minutos. A importação pode ter terminado mesmo assim: confira a "Última importação" da fonte.');
    }
    throw new Error(`Sem conexão com o servidor: ${e instanceof Error ? e.message : String(e)}`);
  }
  // Resposta 4xx/5xx: a mensagem útil está no corpo (`{ error }`).
  const corpo = await resp.json().catch(() => null);
  if (!resp.ok || corpo?.error) throw new Error(corpo?.error || `Falha na importação (HTTP ${resp.status}).`);
  return corpo as T;
}

/** Linha de opura_market_listings → OpuraMarketListing (listListings e anunciosNoRaio). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapearAnuncio(l: any): OpuraMarketListing {
  return {
    id: l.id,
    cityId: l.city_id,
    neighborhoodId: l.neighborhood_id,
    // Sem este campo a tela tratava todo anúncio como "Global": o selo
    // "Privado (Importado)" e o botão de excluir nunca apareciam.
    organizationId: l.organization_id ?? null,
    source: l.source,
    sourceUrl: l.source_url,
    propertyType: l.property_type,
    address: l.address,
    zipCode: l.zip_code,
    areaPrivate: l.area_private ? Number(l.area_private) : null,
    areaTotal: l.area_total ? Number(l.area_total) : null,
    bedrooms: l.bedrooms || 0,
    suites: l.suites || 0,
    bathrooms: l.bathrooms || 0,
    parkingSpaces: l.parking_spaces || 0,
    price: Number(l.price),
    pricePerM2: l.price_per_m2 ? Number(l.price_per_m2) : null,
    condoFee: l.condo_fee ? Number(l.condo_fee) : null,
    iptu: l.iptu ? Number(l.iptu) : null,
    latitude: l.latitude ? Number(l.latitude) : null,
    longitude: l.longitude ? Number(l.longitude) : null,
    description: l.description,
    constructionStandard: l.construction_standard,
    listingStatus: l.listing_status,
    capturedAt: l.captured_at,
    lastSeenAt: l.last_seen_at,
    parentListingId: l.parent_listing_id,
    neighborhoodNameRaw: l.neighborhood_name_raw ?? null,
    geoPrecision: l.geo_precision ?? null,
    createdAt: l.created_at,
    publishedAt: l.published_at ?? null,
    sourceCode: l.source_code ?? null,
    amenities: Array.isArray(l.amenities) && l.amenities.length ? l.amenities : null,
    precoOcultoNaFonte: l.preco_oculto_na_fonte === true,
    removedAt: l.removed_at ?? null,
  };
}

export const opuraMarketService = {
  // Cidades
  async listCities(): Promise<OpuraMarketCity[]> {
    const { data, error } = await supabase
      .from('opura_market_cities')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching market cities:', error);
      throw new Error(`Failed to fetch cities: ${error.message}`);
    }

    return (data || []).map(mapearCidade);
  },

  // Bairros
  async listNeighborhoods(cityId: string): Promise<OpuraMarketNeighborhood[]> {
    const { data, error } = await supabase
      .from('opura_market_neighborhoods')
      .select('*')
      .eq('city_id', cityId)
      .order('name', { ascending: true });

    if (error) {
      console.error(`Error fetching neighborhoods for city ${cityId}:`, error);
      throw new Error(`Failed to fetch neighborhoods: ${error.message}`);
    }

    // Vazio continua vazio: "não calculado" não pode virar 0 na tela.
    return (data || []).map(mapearBairro);
  },

  // ── Cadastro de praça (Fase 4.4) ──────────────────────────────────────────
  // Cidades e bairros são globais: só o superadministrador da plataforma grava
  // (policies com public.is_superadmin(), migration aplicar_20271007000300).

  /** O usuário logado é superadministrador? Lê a própria linha em `superadmins`. */
  async ehSuperadmin(email: string | null | undefined): Promise<boolean> {
    if (!email) return false;
    const { data, error } = await supabase
      .from('superadmins')
      .select('email')
      .eq('email', email.toLowerCase())
      .maybeSingle();
    if (error) return false;
    return !!data;
  },

  async criarCidade(c: { name: string; state: string; centerLat: number; centerLng: number }): Promise<OpuraMarketCity> {
    const { data, error } = await supabase
      .from('opura_market_cities')
      .insert({ name: c.name.trim(), state: c.state.trim().toUpperCase(), center_lat: c.centerLat, center_lng: c.centerLng, is_active: true })
      .select()
      .single();
    if (error) throw new Error(`Falha ao criar a cidade: ${error.message}`);
    return mapearCidade(data);
  },

  async atualizarCidade(id: string, c: { name: string; state: string; centerLat: number | null; centerLng: number | null }): Promise<OpuraMarketCity> {
    const { data, error } = await supabase
      .from('opura_market_cities')
      .update({ name: c.name.trim(), state: c.state.trim().toUpperCase(), center_lat: c.centerLat, center_lng: c.centerLng, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(`Falha ao salvar a cidade: ${error.message}`);
    return mapearCidade(data);
  },

  /** Cria o bairro. O gatilho no banco vincula os anúncios da cidade com o mesmo nome de origem. */
  async criarBairro(b: { cityId: string; name: string; lat: number | null; lng: number | null }): Promise<OpuraMarketNeighborhood> {
    const { data, error } = await supabase
      .from('opura_market_neighborhoods')
      .insert({ city_id: b.cityId, name: b.name.trim(), geom: b.lat != null && b.lng != null ? pontoWkt(b.lat, b.lng) : null })
      .select()
      .single();
    if (error) throw new Error(`Falha ao criar o bairro "${b.name}": ${error.message}`);
    return mapearBairro(data);
  },

  async atualizarBairro(id: string, b: { name: string; lat: number | null; lng: number | null }): Promise<OpuraMarketNeighborhood> {
    const { data, error } = await supabase
      .from('opura_market_neighborhoods')
      .update({ name: b.name.trim(), geom: b.lat != null && b.lng != null ? pontoWkt(b.lat, b.lng) : null, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(`Falha ao salvar o bairro "${b.name}": ${error.message}`);
    return mapearBairro(data);
  },

  // ── DNA do bairro na leitura (Fase 4.5) ───────────────────────────────────
  // SECURITY INVOKER: cada organização vê a média do que ela enxerga.
  // `tipos`: só esses tipos de imóvel entram nas médias (plano 2026-10-19-opura-market-media-por-tipo).
  async getNeighborhoodStats(cityId: string, tipos: readonly string[]): Promise<OpuraMarketNeighborhoodStats[]> {
    const { data, error } = await supabase.rpc('get_market_neighborhood_stats', { p_city_id: cityId, p_tipos: tipos });
    if (error) throw new Error(`Falha ao calcular o DNA dos bairros: ${error.message}`);
    return (data || []).map((r: any) => ({
      neighborhoodId: r.neighborhood_id,
      total: Number(r.total || 0),
      pricePerM2Avg: numOuNulo(r.price_per_m2_avg),
      ticketAvg: numOuNulo(r.ticket_avg),
      areaAvg: numOuNulo(r.area_avg),
      tipologia: r.tipologia ?? null
    }));
  },

  /**
   * Por bairro: ativos, saídas na janela, preço por m² atual e no início da
   * janela, e o início do histórico de feed salvo na cidade (plano 2026-10-10,
   * item 3). RPC SECURITY INVOKER.
   */
  async getDinamicaDosBairros(cityId: string, meses: number, tipos: readonly string[]): Promise<Record<string, DinamicaDoBairro>> {
    if (!cityId) return {};
    const { data, error } = await supabase.rpc('get_market_neighborhood_dinamica', { p_city_id: cityId, p_meses: meses, p_tipos: tipos });
    if (error) throw new Error(`Falha ao ler a dinâmica dos bairros: ${error.message}`);
    const num = (v: unknown) => (v == null ? null : Number(v));
    return Object.fromEntries((data ?? []).map((r: any) => [r.neighborhood_id, {
      ativos: Number(r.ativos) || 0,
      saidas: Number(r.saidas) || 0,
      precoAtual: num(r.preco_m2_atual),
      precoInicioJanela: num(r.preco_m2_inicio),
      inicioHistorico: r.inicio_historico ?? null,
    } as DinamicaDoBairro]));
  },

  async getNeighborhoodSeries(neighborhoodId: string, tipos: readonly string[]): Promise<OpuraMarketNeighborhoodSerie[]> {
    const { data, error } = await supabase.rpc('get_market_neighborhood_series', { p_neighborhood_id: neighborhoodId, p_tipos: tipos });
    if (error) throw new Error(`Falha ao buscar a evolução do bairro: ${error.message}`);
    return (data || []).map((r: any) => ({
      mes: r.mes,
      pricePerM2Avg: numOuNulo(r.price_per_m2_avg),
      total: Number(r.total || 0)
    }));
  },

  // Anúncios de Imóveis (Listings)
  async listListings(
    cityId: string,
    filters?: {
      neighborhoodId?: string;
      propertyType?: string;
      constructionStandard?: string;
      bedrooms?: number;
    }
  ): Promise<OpuraMarketListing[]> {
    // Paginado: o PostgREST devolve no máximo 1000 linhas e cortava a praça em
    // silêncio (810 anúncios em 13/12/2026, crescendo a cada importação).
    const { data, error } = await fetchAllPages(() => {
      let query = supabase
        .from('opura_market_listings')
        .select('*')
        .eq('city_id', cityId)
        .eq('listing_status', 'active')
        .is('parent_listing_id', null);
      if (filters?.neighborhoodId) query = query.eq('neighborhood_id', filters.neighborhoodId);
      if (filters?.propertyType) query = query.eq('property_type', filters.propertyType);
      if (filters?.constructionStandard) query = query.eq('construction_standard', filters.constructionStandard);
      if (filters?.bedrooms !== undefined) query = query.eq('bedrooms', filters.bedrooms);
      return query.order('id');
    });

    if (error) {
      console.error('Error fetching market listings:', error);
      throw new Error(`Failed to fetch listings: ${(error as { message?: string }).message ?? String(error)}`);
    }

    return data.map(mapearAnuncio);
  },

  /**
   * Anúncios que saíram do ar desde `desde` (a importação marca 'inactive' +
   * removed_at quando o anúncio some da fonte). É a base da velocidade aproximada
   * do Painel do mercado; `listListings` só traz os ativos.
   */
  async listarSaidasDoAr(cityId: string, desde: Date): Promise<OpuraMarketListing[]> {
    const { data, error } = await fetchAllPages(() => supabase
      .from('opura_market_listings')
      .select('*')
      .eq('city_id', cityId)
      .eq('listing_status', 'inactive')
      .is('parent_listing_id', null)
      .gte('removed_at', desde.toISOString())
      .order('id'));
    if (error) throw new Error(`Falha ao ler os anúncios que saíram do ar: ${(error as { message?: string }).message ?? String(error)}`);
    return data.map(mapearAnuncio);
  },

  /**
   * Fotos de preço dos anúncios da praça (opura_market_price_history): uma quando
   * o anúncio nasce e uma a cada mudança de preço, gravadas por gatilho no banco.
   * A RLS da tabela é a mesma dos anúncios.
   */
  async listarHistoricoDePreco(cityId: string): Promise<PrecoObservado[]> {
    const { data, error } = await fetchAllPages(() => supabase
      .from('opura_market_price_history')
      .select('id, listing_id, price, price_per_m2, observed_at')
      .eq('city_id', cityId)
      .order('id'));
    if (error) throw new Error(`Falha ao ler o histórico de preço: ${(error as { message?: string }).message ?? String(error)}`);
    return data.map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      listingId: r.listing_id as string,
      price: Number(r.price),
      pricePerM2: r.price_per_m2 == null ? null : Number(r.price_per_m2),
      observedAt: r.observed_at as string,
    }));
  },

  // ── Concorrentes monitorados (Fase 7.7 do plano 2026-11-21-imovib-oportunidades-consolidacao) ──

  /** Centro e raio do estudo de terreno (onde procurar concorrentes). */
  async centroDoEstudoDeTerreno(id: string): Promise<{ latitude: number; longitude: number; raioM: number; organizationId: string } | null> {
    const { data, error } = await supabase
      .from('opura_market_terrain_studies')
      .select('latitude, longitude, analysis_radius_meters, organization_id')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`Falha ao ler o estudo de terreno: ${error.message}`);
    if (!data || data.latitude == null || data.longitude == null) return null;
    return { latitude: Number(data.latitude), longitude: Number(data.longitude), raioM: Number(data.analysis_radius_meters) || 1000, organizationId: data.organization_id };
  },

  /** Anúncios ativos com posição dentro do raio, do mais perto ao mais longe. */
  async anunciosNoRaio(centro: Ponto, raioM: number): Promise<(OpuraMarketListing & { distanciaKm: number })[]> {
    const c = caixaDoRaio(centro, raioM);
    // Paginado: o `.limit(500)` sem ordem cortava a caixa num subconjunto
    // arbitrário, e o recorte do círculo vinha depois.
    const { data, error } = await fetchAllPages(() => supabase
      .from('opura_market_listings')
      .select('*')
      .eq('listing_status', 'active')
      .is('parent_listing_id', null)
      .gte('latitude', c.latMin).lte('latitude', c.latMax)
      .gte('longitude', c.lngMin).lte('longitude', c.lngMax)
      .order('id'));
    if (error) throw new Error(`Falha ao ler os anúncios do raio: ${(error as { message?: string }).message ?? String(error)}`);
    return noRaio(data.map(mapearAnuncio), centro, raioM);
  },

  async listarConcorrentes(studyId: string): Promise<ConcorrenteMonitorado[]> {
    const { data, error } = await supabase
      .from('opura_market_monitored_competitors')
      .select('id, study_id, custom_name, custom_price, listing_id, development_id, '
        + 'listing:opura_market_listings(id, address, property_type, bedrooms, price, price_per_m2, area_private, latitude, longitude), '
        + 'development:opura_market_developments(id, name, developer, address, units_total, area_average, ticket_average, price_per_m2_average, launch_date)')
      .eq('study_id', studyId)
      .eq('is_active', true)
      .order('created_at', { ascending: true });
    if (error) throw new Error(`Falha ao ler os concorrentes: ${error.message}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data || []).map((r: any): ConcorrenteMonitorado => {
      const l = r.listing;
      const d = r.development;
      const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
      if (l) {
        return {
          id: r.id, studyId: r.study_id, origem: 'anuncio',
          nome: r.custom_name || [l.property_type, l.bedrooms ? `${l.bedrooms} quarto(s)` : null].filter(Boolean).join(' · ') || 'Anúncio',
          endereco: l.address ?? null, preco: num(r.custom_price) ?? num(l.price), area: num(l.area_private), precoM2: num(l.price_per_m2),
          totalDeUnidades: null, incorporadora: null, lancamento: null,
          posicao: l.latitude != null && l.longitude != null ? { latitude: Number(l.latitude), longitude: Number(l.longitude) } : null,
          listingId: r.listing_id, developmentId: null,
        };
      }
      if (d) {
        return {
          id: r.id, studyId: r.study_id, origem: 'lancamento',
          nome: r.custom_name || d.name, endereco: d.address ?? null, preco: num(r.custom_price) ?? num(d.ticket_average),
          area: num(d.area_average), precoM2: num(d.price_per_m2_average), totalDeUnidades: num(d.units_total),
          incorporadora: d.developer ?? null, lancamento: d.launch_date ?? null, posicao: null,
          listingId: null, developmentId: r.development_id,
        };
      }
      return {
        id: r.id, studyId: r.study_id, origem: 'proprio', nome: r.custom_name || 'Concorrente', endereco: null,
        preco: num(r.custom_price), area: null, precoM2: null, totalDeUnidades: null, incorporadora: null, lancamento: null,
        posicao: null, listingId: null, developmentId: null,
      };
    });
  },

  /** Monitora anúncios do raio e/ou um concorrente com nome e preço próprios. */
  async adicionarConcorrentes(
    organizationId: string,
    studyId: string,
    itens: ({ listingId: string } | { customName: string; customPrice: number | null })[],
  ): Promise<void> {
    if (!itens.length) return;
    const { data, error } = await supabase
      .from('opura_market_monitored_competitors')
      .insert(itens.map(i => ({
        organization_id: organizationId,
        study_id: studyId,
        listing_id: 'listingId' in i ? i.listingId : null,
        custom_name: 'customName' in i ? i.customName.trim() : null,
        custom_price: 'customName' in i ? i.customPrice : null,
      })))
      .select('id');
    if (error) throw new Error(`Falha ao adicionar concorrentes: ${error.message}`);
    if ((data?.length ?? 0) < itens.length) throw new Error('Sem permissão para monitorar concorrentes neste estudo.');
  },

  async removerConcorrente(id: string): Promise<void> {
    const { data, error } = await supabase.from('opura_market_monitored_competitors').delete().eq('id', id).select('id');
    if (error) throw new Error(`Falha ao tirar o concorrente: ${error.message}`);
    if (!data?.length) throw new Error('Sem permissão para tirar este concorrente.');
  },

  // Empreendimentos (Developments)
  async listDevelopments(cityId: string): Promise<OpuraMarketDevelopment[]> {
    const { data, error } = await supabase
      .from('opura_market_developments')
      .select('*')
      .eq('city_id', cityId)
      .order('launch_date', { ascending: false });

    if (error) {
      console.error('Error fetching market developments:', error);
      throw new Error(`Failed to fetch developments: ${error.message}`);
    }

    return (data || []).map(d => ({
      id: d.id,
      cityId: d.city_id,
      neighborhoodId: d.neighborhood_id,
      name: d.name,
      developer: d.developer,
      address: d.address,
      unitsTotal: d.units_total || 0,
      areaAverage: d.area_average ? Number(d.area_average) : null,
      ticketAverage: d.ticket_average ? Number(d.ticket_average) : null,
      pricePerM2Average: d.price_per_m2_average ? Number(d.price_per_m2_average) : null,
      constructionStandard: d.construction_standard,
      launchDate: d.launch_date,
      status: d.status,
      geom: d.geom,
      createdAt: d.created_at,
      updatedAt: d.updated_at
    }));
  },

  // RPC - Estatísticas de Raio PostGIS. Só os `tipos` de imóvel pedidos entram
  // nas médias (plano 2026-10-19-opura-market-media-por-tipo); eles voltam no
  // resultado para o estudo salvo saber com que recorte foi medido.
  async getTerrainRadiusStats(
    latitude: number,
    longitude: number,
    radiusMeters: number,
    tipos: readonly string[]
  ): Promise<OpuraMarketRadiusStats> {
    const { data, error } = await supabase.rpc('get_terrain_radius_statistics', {
      p_latitude: latitude,
      p_longitude: longitude,
      p_radius_meters: radiusMeters,
      p_tipos: tipos
    });

    if (error) {
      console.error('Error calling get_terrain_radius_statistics RPC:', error);
      throw new Error(`Failed to calculate radius statistics: ${error.message}`);
    }

    // Como a RPC retorna uma tabela de 1 linha, pegamos o primeiro item
    const stats = (data && data.length > 0) ? data[0] : null;

    return {
      totalListings: stats ? stats.total_listings : 0,
      pricePerM2Avg: stats ? Number(stats.price_per_m2_avg || 0) : 0,
      ticketAvg: stats ? Number(stats.ticket_avg || 0) : 0,
      areaAvg: stats ? Number(stats.area_avg || 0) : 0,
      bedroomsAvg: stats ? Number(stats.bedrooms_avg || 0) : 0,
      suitesAvg: stats ? Number(stats.suites_avg || 0) : 0,
      tipos: [...tipos]
    };
  },

  // Estudos de Terrenos Privados (Com base na Regra 1 - sem travar leitura caso organizationId seja indefinido)
  async listTerrainStudies(organizationId?: string): Promise<OpuraMarketTerrainStudy[]> {
    let query = supabase
      .from('opura_market_terrain_studies')
      .select('*')
      .order('created_at', { ascending: false });

    if (organizationId) {
      query = query.eq('organization_id', organizationId);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching terrain studies:', error);
      throw new Error(`Failed to fetch terrain studies: ${error.message}`);
    }

    return (data || []).map(s => ({
      id: s.id,
      organizationId: s.organization_id,
      name: s.name,
      address: s.address,
      terrainArea: Number(s.terrain_area),
      coefficientsZone: s.coefficients_zone,
      analysisRadiusMeters: s.analysis_radius_meters,
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
      recommendedProductMix: s.recommended_product_mix,
      recommendedStandard: s.recommended_standard,
      estimatedVgv: s.estimated_vgv ? Number(s.estimated_vgv) : null,
      estimatedAbsorptionVelocity: s.estimated_absorption_velocity ? Number(s.estimated_absorption_velocity) : null,
      riskScore: s.risk_score ? Number(s.risk_score) : null,
      createdBy: s.created_by,
      polygonGeom: s.coefficients_zone?.polygonCoords || null,
      radiusStats: s.radius_stats ?? null,
      createdAt: s.created_at,
      updatedAt: s.updated_at
    }));
  },

  // Criar Estudo de Terreno Privado
  async createTerrainStudy(
    study: Omit<OpuraMarketTerrainStudy, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<OpuraMarketTerrainStudy> {
    // PostGIS exige a coluna geom formatada em WKT (Well-Known Text) ou GeoJSON
    // Inserimos como POINT(longitude latitude)
    const dbPayload = {
      organization_id: study.organizationId || null,
      name: study.name,
      address: study.address,
      terrain_area: study.terrainArea,
      coefficients_zone: {
        ...(study.coefficientsZone || {}),
        polygonCoords: study.polygonGeom || null
      },
      analysis_radius_meters: study.analysisRadiusMeters,
      latitude: study.latitude,
      longitude: study.longitude,
      geom: `SRID=4326;POINT(${study.longitude} ${study.latitude})`,
      polygon_geom: study.polygonGeom ? getPolygonWkt(study.polygonGeom) : null,
      radius_stats: study.radiusStats ?? null,
      recommended_product_mix: study.recommendedProductMix,
      recommended_standard: study.recommendedStandard,
      estimated_vgv: study.estimatedVgv,
      estimated_absorption_velocity: study.estimatedAbsorptionVelocity,
      risk_score: study.riskScore,
      created_by: study.createdBy
    };

    const { data, error } = await supabase
      .from('opura_market_terrain_studies')
      .insert(dbPayload)
      .select()
      .single();

    if (error) {
      console.error('Error creating terrain study:', error);
      throw new Error(`Failed to create terrain study: ${error.message}`);
    }

    return {
      id: data.id,
      organizationId: data.organization_id,
      name: data.name,
      address: data.address,
      terrainArea: Number(data.terrain_area),
      coefficientsZone: data.coefficients_zone,
      analysisRadiusMeters: data.analysis_radius_meters,
      latitude: Number(data.latitude),
      longitude: Number(data.longitude),
      recommendedProductMix: data.recommended_product_mix,
      recommendedStandard: data.recommended_standard,
      estimatedVgv: data.estimated_vgv ? Number(data.estimated_vgv) : null,
      estimatedAbsorptionVelocity: data.estimated_absorption_velocity ? Number(data.estimated_absorption_velocity) : null,
      riskScore: data.risk_score ? Number(data.risk_score) : null,
      createdBy: data.created_by,
      polygonGeom: data.coefficients_zone?.polygonCoords || null,
      radiusStats: data.radius_stats ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  },

  // Deletar Estudo de Terreno Privado
  /**
   * Um estudo de terreno pelo id — o que a viabilidade mostra do estudo de mercado
   * de origem (item 7.2 do plano 2026-11-11). Sem acesso ou apagado: null.
   */
  async getTerrainStudy(id: string): Promise<(Pick<OpuraMarketTerrainStudy, 'id' | 'name' | 'createdAt' | 'radiusStats' | 'estimatedAbsorptionVelocity' | 'analysisRadiusMeters'> & { updatedAt: string | null }) | null> {
    const { data, error } = await supabase
      .from('opura_market_terrain_studies')
      .select('id, name, created_at, updated_at, radius_stats, estimated_absorption_velocity, analysis_radius_meters')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`Falha ao ler o estudo de mercado: ${error.message}`);
    if (!data) return null;
    return {
      id: data.id,
      name: data.name,
      createdAt: data.created_at,
      // Quando a absorção foi gravada: o Market reaberto com outras hipóteses e não
      // salvo continua com a gravada (pendência da Fase 7 do plano Imovib 2026-11-11).
      updatedAt: data.updated_at ?? null,
      radiusStats: data.radius_stats ?? null,
      estimatedAbsorptionVelocity: data.estimated_absorption_velocity ? Number(data.estimated_absorption_velocity) : null,
      analysisRadiusMeters: data.analysis_radius_meters,
    };
  },

  async deleteTerrainStudy(id: string): Promise<void> {
    const { error } = await supabase
      .from('opura_market_terrain_studies')
      .delete()
      .eq('id', id);

    if (error) {
      console.error(`Error deleting terrain study ${id}:`, error);
      throw new Error(`Failed to delete terrain study: ${error.message}`);
    }
  },

  // Calcula a área geodésica exata do polígono usando a RPC do Supabase
  async calculatePolygonArea(geojson: any): Promise<number> {
    const { data, error } = await supabase.rpc('calculate_polygon_area', {
      p_polygon_geojson: geojson
    });

    if (error) {
      console.error('Error calling calculate_polygon_area RPC:', error);
      throw new Error(`Falha ao calcular a área do polígono: ${error.message}`);
    }

    return Number(data || 0);
  },

  // Importação de anúncios — roda na Edge Function `opura-market-import`
  // (Fase 3 revisada, D7, do plano 2026-10-07-opura-market-intelligence.md).
  // A geocodificação (OpenStreetMap) e a deduplicação (gatilho no banco) acontecem
  // no servidor. Antes, as duas rodavam aqui no navegador, com proxies de CORS
  // de terceiros para o robô e geocodificação pelo nome do bairro.
  async importarPlanilha(
    organizationId: string,
    cityId: string,
    linhas: LinhaPlanilhaMercado[]
  ): Promise<ResultadoImportacaoMercado> {
    return invocarImportacao({ modo: 'planilha', organizationId, cityId, linhas });
  },

  async importarFeed(
    organizationId: string,
    cityId: string,
    origem: { feedUrl?: string; feedXml?: string }
  ): Promise<ResultadoImportacaoMercado> {
    return invocarImportacao({ modo: 'feed', organizationId, cityId, ...origem });
  },

  /** Fontes salvas da organização nesta cidade, mais antigas primeiro. */
  async listarFontes(organizationId: string, cityId: string): Promise<FonteMercado[]> {
    if (!organizationId || !cityId) return [];
    const { data, error } = await supabase
      .from('opura_market_feeds')
      .select(COLUNAS_DA_FONTE)
      .eq('organization_id', organizationId)
      .eq('city_id', cityId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(`Falha ao ler as fontes: ${error.message}`);
    return (data ?? []).map(mapearFonte);
  },

  /** Cria uma fonte. Já existe a mesma (tipo + link) na praça → erro claro, não duplica. */
  async criarFonte(p: { organizationId: string; cityId: string; tipo: TipoDeFonteMercado; url: string; ativo: boolean; email: string | null }): Promise<FonteMercado> {
    const { data, error } = await supabase
      .from('opura_market_feeds')
      .insert({ organization_id: p.organizationId, city_id: p.cityId, tipo: p.tipo, url: p.url.trim(), ativo: p.ativo, created_by: p.email })
      .select(COLUNAS_DA_FONTE)
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('Esta fonte já está cadastrada nesta praça.');
      throw new Error(`Falha ao salvar a fonte: ${error.message}`);
    }
    return mapearFonte(data);
  },

  /** Liga ou desliga a importação diária de uma fonte. */
  async ligarFonte(id: string, ativo: boolean): Promise<FonteMercado> {
    const { data, error } = await supabase
      .from('opura_market_feeds')
      .update({ ativo, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(COLUNAS_DA_FONTE)
      .single();
    if (error) throw new Error(`Falha ao alterar a fonte: ${error.message}`);
    return mapearFonte(data);
  },

  /** Grava os ajustes do conector da fonte (substitui o `config` inteiro). */
  async salvarConfigDaFonte(id: string, config: Record<string, unknown>): Promise<FonteMercado> {
    const { data, error } = await supabase
      .from('opura_market_feeds')
      .update({ config, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(COLUNAS_DA_FONTE)
      .single();
    if (error) throw new Error(`Falha ao salvar o ajuste da fonte: ${error.message}`);
    return mapearFonte(data);
  },

  /** Remove a fonte. Os anúncios dela ficam (perdem só o vínculo, `feed_id` vira nulo). */
  async removerFonte(id: string): Promise<void> {
    const { error } = await supabase.from('opura_market_feeds').delete().eq('id', id);
    if (error) throw new Error(`Falha ao remover a fonte: ${error.message}`);
  },

  /** "Importar agora": roda a fonte no servidor e devolve o resultado. */
  async importarFonteAgora(organizationId: string, fonteId: string): Promise<ResultadoImportacaoMercado> {
    return invocarImportacao({ modo: 'importar-fonte', organizationId, fonteId });
  },

  /**
   * Lê UM anúncio pelo link, no servidor, sem gravar (Fase B do plano
   * 2026-10-10-opura-market-fontes). Site que bloqueia a leitura não é erro:
   * volta o anúncio em branco e `falhaLeitura` diz o motivo.
   */
  async lerAnuncioPorLink(
    organizationId: string,
    cityId: string,
    url: string,
    /** Pedaços da página tirados no NAVEGADOR pelo favorito (Fase C); sem eles, o servidor baixa a página. */
    pacote?: Record<string, unknown>
  ): Promise<LeituraDeAnuncio> {
    return invocarImportacao({ modo: 'ler-anuncio', organizationId, cityId, url, ...(pacote ? { pacote } : {}) });
  },

  /** Página de BUSCA enviada pelo favorito (Fase C2): lê os anúncios da lista, sem gravar. */
  async lerLoteDoNavegador(organizationId: string, cityId: string, url: string, pacote: Record<string, unknown>): Promise<LeituraDoLote> {
    return invocarImportacao({ modo: 'ler-lote', organizationId, cityId, url, pacote });
  },

  /** Grava os anúncios marcados na revisão do lote. Link já gravado = atualiza o preço. */
  async gravarLote(organizationId: string, cityId: string, anuncios: AnuncioDaPagina['anuncio'][], site: string): Promise<ResultadoImportacaoMercado> {
    return invocarImportacao({ modo: 'gravar-lote', organizationId, cityId, anuncios, site });
  },

  /** Grava o anúncio conferido na tela. O mesmo link de novo atualiza, não duplica. */
  async gravarAnuncioDeLink(
    organizationId: string,
    cityId: string,
    anuncio: Record<string, unknown>,
    site: string
  ): Promise<ResultadoImportacaoMercado> {
    return invocarImportacao({ modo: 'gravar-anuncio', organizationId, cityId, anuncio, site });
  },

  /** Geocodifica os anúncios da organização na cidade que ainda não têm coordenada. */
  async localizarPendentes(organizationId: string, cityId: string): Promise<ResultadoLocalizacaoMercado> {
    return invocarImportacao({ modo: 'localizar', organizationId, cityId });
  },

  /** Tenta de novo os anúncios só no bairro ou não encontrados; nunca piora uma posição. */
  async relocalizarAproximados(organizationId: string, cityId: string): Promise<ResultadoRelocalizacaoMercado> {
    return invocarImportacao({ modo: 'relocalizar', organizationId, cityId });
  },

  /**
   * Posição marcada pelo usuário no mapa (precisão 'manual'). A RLS de UPDATE só
   * deixa membros da organização dona do anúncio; anúncio global não é editável.
   */
  async atualizarPosicaoDoAnuncio(id: string, lat: number, lng: number): Promise<void> {
    const { data, error } = await supabase
      .from('opura_market_listings')
      .update({ latitude: lat, longitude: lng, geom: pontoWkt(lat, lng), geo_precision: 'manual' })
      .eq('id', id)
      .select('id');
    if (error) throw new Error(`Falha ao gravar a posição: ${error.message}`);
    if (!data || data.length === 0) throw new Error('Sem permissão para alterar este anúncio (ele não é da organização selecionada).');
  },

  /**
   * Bairro escolhido à mão para o anúncio (regra em `atualizacaoDoBairro`). Mesma
   * RLS de UPDATE da posição: só membros da organização dona do anúncio.
   */
  async atualizarBairroDoAnuncio(
    anuncio: Pick<OpuraMarketListing, 'id' | 'latitude' | 'geoPrecision'>,
    bairro: Pick<OpuraMarketNeighborhood, 'id' | 'name' | 'centroidLat' | 'centroidLng'>,
  ): Promise<void> {
    const { data, error } = await supabase
      .from('opura_market_listings')
      .update(atualizacaoDoBairro(anuncio, bairro))
      .eq('id', anuncio.id)
      .select('id');
    if (error) throw new Error(`Falha ao gravar o bairro: ${error.message}`);
    if (!data || data.length === 0) throw new Error('Sem permissão para alterar este anúncio (ele não é da organização selecionada).');
  },

  /** Bairros citados nos anúncios da cidade e ainda não cadastrados (RPC SECURITY INVOKER). */
  async getBairrosSemCadastro(cityId: string): Promise<BairroSemCadastro[]> {
    if (!cityId) return [];
    const { data, error } = await supabase.rpc('get_market_bairros_sem_cadastro', { p_city_id: cityId });
    if (error) throw new Error(`Falha ao listar bairros sem cadastro: ${error.message}`);
    return (data ?? []).map((r: { nome: string; anuncios: number; sem_posicao: number }) => ({
      nome: r.nome, anuncios: Number(r.anuncios), semPosicao: Number(r.sem_posicao),
    }));
  },

  /**
   * Exclui vários anúncios de uma vez (cópias repetidas). Devolve quantos o banco
   * de fato apagou: a RLS recusa em silêncio o que não é da organização, e quem
   * chama compara com o pedido.
   */
  async excluirAnuncios(ids: string[]): Promise<number> {
    let apagados = 0;
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase
        .from('opura_market_listings')
        .delete()
        .in('id', ids.slice(i, i + 100))
        .select('id');
      if (error) throw new Error(`Falha ao excluir anúncios: ${error.message}`);
      apagados += data?.length ?? 0;
    }
    return apagados;
  },

  /** Dos anúncios dados, os que algum estudo monitora como concorrente (a exclusão seria recusada). */
  async anunciosMonitorados(ids: string[]): Promise<Set<string>> {
    const usados = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase
        .from('opura_market_monitored_competitors')
        .select('listing_id')
        .in('listing_id', ids.slice(i, i + 100));
      if (error) throw new Error(`Falha ao conferir concorrentes monitorados: ${error.message}`);
      for (const r of data ?? []) if (r.listing_id) usados.add(r.listing_id as string);
    }
    return usados;
  },

  // Deletar anúncio/ocorrência individual
  async deleteListing(id: string): Promise<void> {
    const { error } = await supabase
      .from('opura_market_listings')
      .delete()
      .eq('id', id);

    if (error) {
      console.error(`Error deleting market listing ${id}:`, error);
      throw new Error(`Failed to delete listing: ${error.message}`);
    }
  },


  // Configurações de Praça (City Configs)
  async getCityConfig(organizationId?: string, cityId?: string): Promise<OpuraMarketCityConfig | null> {
    if (!organizationId || !cityId) return null;
    const { data, error } = await supabase
      .from('opura_market_city_configs')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('city_id', cityId)
      .maybeSingle();

    if (error) {
      console.error(`Error fetching city config for org ${organizationId} and city ${cityId}:`, error);
      throw new Error(`Falha ao carregar configurações da praça: ${error.message}`);
    }

    if (!data) return null;

    return {
      id: data.id,
      organizationId: data.organization_id,
      cityId: data.city_id,
      rules: data.rules,
      rulesCasa: data.rules_casa ?? null,
      hipotesesIndicadores: data.hipoteses_indicadores ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  },

  async saveCityConfig(config: OpuraMarketCityConfig): Promise<OpuraMarketCityConfig> {
    const dbPayload: Record<string, unknown> = {
      organization_id: config.organizationId,
      city_id: config.cityId,
      rules: config.rules,
      updated_at: new Date().toISOString()
    };
    // Só vai no upsert quando foi informado: salvar as regras não apaga as hipóteses.
    if (config.hipotesesIndicadores !== undefined) dbPayload.hipoteses_indicadores = config.hipotesesIndicadores;
    if (config.rulesCasa !== undefined) dbPayload.rules_casa = config.rulesCasa;

    const { data, error } = await supabase
      .from('opura_market_city_configs')
      .upsert(
        dbPayload, 
        { onConflict: 'organization_id,city_id' }
      )
      .select()
      .single();

    if (error) {
      console.error('Error saving city config:', error);
      throw new Error(`Falha ao salvar configurações da praça: ${error.message}`);
    }

    return {
      id: data.id,
      organizationId: data.organization_id,
      cityId: data.city_id,
      rules: data.rules,
      rulesCasa: data.rules_casa ?? null,
      hipotesesIndicadores: data.hipoteses_indicadores ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }
};
