/**
 * Concorrentes monitorados do Market e a ponte para os comparáveis do Imovib
 * (Fase 7.7 de docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md). Puro, sem I/O.
 *
 * Um concorrente pertence a um estudo de terreno do Market (opura_market_monitored_competitors) e é um
 * anúncio, um lançamento ou um nome/preço digitado. O estudo do Imovib criado a partir daquele estudo de
 * terreno (`imovib_studies.opura_terrain_study_id`) importa os concorrentes como comparáveis.
 */
import type { ImovibComparable } from './imovibMercado';
import type { OpuraMarketListing } from '../types';
import { areaDo, m2Do } from './opuraMarketPainel';

export interface Ponto { latitude: number; longitude: number }

export interface ConcorrenteMonitorado {
    id: string;
    studyId: string;
    origem: 'anuncio' | 'lancamento' | 'proprio';
    nome: string;
    endereco: string | null;
    /** Preço total (anúncio: preço pedido; lançamento: ticket médio; próprio: o digitado). */
    preco: number | null;
    area: number | null;
    precoM2: number | null;
    totalDeUnidades: number | null;
    incorporadora: string | null;
    lancamento: string | null;
    posicao: Ponto | null;
    listingId: string | null;
    developmentId: string | null;
}

/** Distância em km com uma casa (haversine). */
export function distanciaEmKm(a: Ponto, b: Ponto): number {
    const rad = (g: number) => (g * Math.PI) / 180;
    const dLat = rad(b.latitude - a.latitude);
    const dLon = rad(b.longitude - a.longitude);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
    return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** Caixa de latitude/longitude que contém o raio (para filtrar no banco antes da conta exata). */
export function caixaDoRaio(centro: Ponto, raioM: number): { latMin: number; latMax: number; lngMin: number; lngMax: number } {
    const dLat = raioM / 111_320;
    const dLng = raioM / (111_320 * Math.max(0.01, Math.cos((centro.latitude * Math.PI) / 180)));
    return { latMin: centro.latitude - dLat, latMax: centro.latitude + dLat, lngMin: centro.longitude - dLng, lngMax: centro.longitude + dLng };
}

/** Só o que está dentro do raio, do mais perto ao mais longe. */
export function noRaio<T extends { latitude: number | null; longitude: number | null }>(itens: T[], centro: Ponto, raioM: number): (T & { distanciaKm: number })[] {
    return itens
        .filter((i): i is T & Ponto => i.latitude != null && i.longitude != null)
        .map(i => ({ ...i, distanciaKm: distanciaEmKm(centro, i) }))
        .filter(i => i.distanciaKm * 1000 <= raioM)
        .sort((a, b) => a.distanciaKm - b.distanciaKm);
}

/** Preço por m²: o informado, senão preço ÷ área. */
const precoPorM2 = (c: Pick<ConcorrenteMonitorado, 'preco' | 'area' | 'precoM2'>): number | null =>
    c.precoM2 != null && c.precoM2 > 0 ? c.precoM2
        : c.preco != null && c.preco > 0 && c.area != null && c.area > 0 ? Math.round((c.preco / c.area) * 100) / 100
            : null;

/** O concorrente como comparável do estudo (o que o Market não tem — vendidas, valorização — fica em branco). */
export function comparavelDoConcorrente(
    c: ConcorrenteMonitorado,
    estudoId: string,
    centro: Ponto | null,
    hoje: string,
    ordem: number,
): Omit<ImovibComparable, 'id' | 'created_at'> {
    return {
        study_id: estudoId,
        name: c.nome,
        developer: c.incorporadora,
        address: c.endereco,
        distance_km: centro && c.posicao ? distanciaEmKm(centro, c.posicao) : null,
        launch_date: c.lancamento,
        total_units: c.totalDeUnidades != null && c.totalDeUnidades > 0 ? c.totalDeUnidades : null,
        sold_units: null,
        typical_area: c.area,
        price_sqm: precoPorM2(c),
        ticket: c.preco,
        appreciation_pct: null,
        source: c.origem === 'anuncio' ? 'Ópura Market (anúncio)' : c.origem === 'lancamento' ? 'Ópura Market (lançamento)' : 'Ópura Market (monitorado)',
        collected_at: hoje,
        notes: null,
        sort_order: ordem,
        // O mesmo anúncio não entra duas vezes, venha do concorrente ou do anúncio direto.
        market_listing_id: c.listingId,
    };
}

/** Já está entre os comparáveis (mesmo nome e endereço)? Evita importar duas vezes. */
export function jaEhComparavel(c: Pick<ConcorrenteMonitorado, 'nome' | 'endereco'>, comparaveis: Pick<ImovibComparable, 'name' | 'address'>[]): boolean {
    const n = (s: string | null | undefined) => String(s ?? '').trim().toLowerCase();
    return comparaveis.some(x => n(x.name) === n(c.nome) && n(x.address) === n(c.endereco));
}

// ── Anúncio do Market → comparável (F3 do plano docs/planos/2026-12-14-imovib-mercado-do-painel.md) ──

/** "Site imobiliariasulminas.com.br" → "imobiliariasulminas.com.br" (o rótulo do Painel; o eixo não comporta o prefixo). */
export const nomeDaFonte = (f: string) => f.replace(/^Site\s+/i, '');

/** Nome do comparável que veio de um anúncio: "Apartamento 3 dorm. · Centro". */
export function nomeDoAnuncio(l: Pick<OpuraMarketListing, 'propertyType' | 'bedrooms'>, bairro: string | null): string {
    const dorm = l.bedrooms > 0 && l.propertyType !== 'Terreno' ? ` ${l.bedrooms} dorm.` : '';
    return `${l.propertyType}${dorm}${bairro ? ` · ${bairro}` : ''}`;
}

/**
 * O anúncio como comparável do estudo. Um anúncio é uma unidade à venda, não um
 * empreendimento: total, vendidas e lançamento ficam em branco (o anúncio não
 * entra na VSO, só no preço médio). A fonte, o código e o link vão nas notas.
 */
export function comparavelDoAnuncio(
    l: OpuraMarketListing,
    estudoId: string,
    bairro: string | null,
    hoje: string,
    ordem: number,
): Omit<ImovibComparable, 'id' | 'created_at'> {
    const fonte = [nomeDaFonte(l.source), l.sourceCode ? `código ${l.sourceCode}` : null].filter(Boolean).join(', ');
    return {
        study_id: estudoId,
        name: nomeDoAnuncio(l, bairro),
        developer: null,
        address: l.address,
        distance_km: null,
        launch_date: null,
        total_units: null,
        sold_units: null,
        typical_area: areaDo(l),
        price_sqm: m2Do(l),
        ticket: l.price > 0 ? l.price : null,
        appreciation_pct: null,
        source: 'Ópura Market (anúncio)',
        collected_at: hoje,
        notes: [fonte, l.sourceUrl].filter(Boolean).join(' · ') || null,
        sort_order: ordem,
        market_listing_id: l.id,
    };
}

/** O anúncio já é comparável do estudo: pelo vínculo; nos antigos (sem vínculo), pelo nome e endereço. */
export function anuncioJaEhComparavel(
    l: Pick<OpuraMarketListing, 'id' | 'address' | 'propertyType' | 'bedrooms'>,
    bairro: string | null,
    comparaveis: Pick<ImovibComparable, 'name' | 'address' | 'market_listing_id'>[],
): boolean {
    return comparaveis.some(c => c.market_listing_id === l.id)
        || jaEhComparavel({ nome: nomeDoAnuncio(l, bairro), endereco: l.address }, comparaveis.filter(c => !c.market_listing_id));
}
