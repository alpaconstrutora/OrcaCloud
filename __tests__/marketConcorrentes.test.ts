/**
 * Fase 7.7 de docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md: concorrentes monitorados do
 * Market (raio do estudo de terreno) e a importação deles como comparáveis do Imovib.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    caixaDoRaio, comparavelDoConcorrente, distanciaEmKm, jaEhComparavel, noRaio, comparavelDoAnuncio, anuncioJaEhComparavel, nomeDoAnuncio,
    type ConcorrenteMonitorado,
} from '../utils/marketConcorrentes';
import type { OpuraMarketListing } from '../types';

const centro = { latitude: -15.6, longitude: -56.1 };
const conc = (over: Partial<ConcorrenteMonitorado> = {}): ConcorrenteMonitorado => ({
    id: 'c1', studyId: 't1', origem: 'anuncio', nome: 'Apartamento · 2 quarto(s)', endereco: 'Rua A, 10',
    preco: 500_000, area: 62.5, precoM2: null, totalDeUnidades: null, incorporadora: null, lancamento: null,
    posicao: { latitude: -15.605, longitude: -56.1 }, listingId: 'l1', developmentId: null, ...over,
});

describe('raio', () => {
    it('distância com uma casa e filtro do raio em ordem', () => {
        expect(distanciaEmKm(centro, { latitude: -15.609, longitude: -56.1 })).toBe(1);
        const r = noRaio([
            { id: 'longe', latitude: -15.7, longitude: -56.1 },
            { id: 'perto', latitude: -15.601, longitude: -56.1 },
            { id: 'meio', latitude: -15.605, longitude: -56.1 },
            { id: 'sem', latitude: null, longitude: null },
        ], centro, 1000);
        expect(r.map(x => x.id)).toEqual(['perto', 'meio']);
    });
    it('a caixa contém o raio', () => {
        const c = caixaDoRaio(centro, 1000);
        expect(c.latMin).toBeLessThan(-15.608);
        expect(c.latMax).toBeGreaterThan(-15.592);
    });
});

describe('comparavelDoConcorrente', () => {
    it('anúncio: preço/m² pela área, distância do terreno, vendidas em branco', () => {
        const c = comparavelDoConcorrente(conc(), 'est', centro, '2026-11-21', 3);
        expect(c).toMatchObject({ study_id: 'est', name: 'Apartamento · 2 quarto(s)', ticket: 500_000, typical_area: 62.5,
            price_sqm: 8000, distance_km: 0.6, sold_units: null, collected_at: '2026-11-21', sort_order: 3, source: 'Ópura Market (anúncio)' });
    });
    it('lançamento: unidades e incorporadora; sem posição, sem distância', () => {
        const c = comparavelDoConcorrente(conc({ origem: 'lancamento', totalDeUnidades: 120, incorporadora: 'X', precoM2: 9000, posicao: null }), 'est', centro, '2026-11-21', 0);
        expect(c).toMatchObject({ total_units: 120, developer: 'X', price_sqm: 9000, distance_km: null });
    });
    it('não importa duas vezes o mesmo nome e endereço', () => {
        expect(jaEhComparavel(conc(), [{ name: ' apartamento · 2 quarto(s) ', address: 'Rua A, 10' }])).toBe(true);
        expect(jaEhComparavel(conc(), [{ name: 'Outro', address: 'Rua A, 10' }])).toBe(false);
    });
});

describe('anúncio do Market como comparável (F3, plano 2026-12-14-imovib-mercado-do-painel)', () => {
    const anuncio = (o: Partial<OpuraMarketListing> = {}): OpuraMarketListing => ({
        id: 'a1', cityId: 'c1', neighborhoodId: 'b1', source: 'Site imobiliariasulminas.com.br', sourceUrl: 'https://exemplo.test/a1',
        propertyType: 'Apartamento', address: 'Rua B, 20', zipCode: null, areaPrivate: 120, areaTotal: 150, bedrooms: 3, suites: 1,
        bathrooms: 2, parkingSpaces: 2, price: 960_000, pricePerM2: 8000, condoFee: null, iptu: null, latitude: null, longitude: null,
        description: null, constructionStandard: null, listingStatus: 'active', capturedAt: '', lastSeenAt: '', createdAt: '', sourceCode: '1740', ...o,
    });
    it('leva preço, R$/m² gravado, área privativa, fonte, código, link e o vínculo; VSO em branco', () => {
        expect(comparavelDoAnuncio(anuncio(), 'est', 'Centro', '2026-12-14', 4)).toEqual({
            study_id: 'est', name: 'Apartamento 3 dorm. · Centro', developer: null, address: 'Rua B, 20', distance_km: null,
            launch_date: null, total_units: null, sold_units: null, typical_area: 120, price_sqm: 8000, ticket: 960_000,
            appreciation_pct: null, source: 'Ópura Market (anúncio)', collected_at: '2026-12-14',
            notes: 'imobiliariasulminas.com.br, código 1740 · https://exemplo.test/a1', sort_order: 4, market_listing_id: 'a1',
        });
    });
    it('terreno usa a área total e não fala em dormitórios; sem bairro, só o tipo', () => {
        const c = comparavelDoAnuncio(anuncio({ propertyType: 'Terreno', bedrooms: 0, areaPrivate: null, areaTotal: 360, pricePerM2: 500, sourceUrl: null, sourceCode: null }), 'est', null, '2026-12-14', 0);
        expect(c).toMatchObject({ name: 'Terreno', typical_area: 360, price_sqm: 500, notes: 'imobiliariasulminas.com.br' });
        expect(nomeDoAnuncio({ propertyType: 'Terreno', bedrooms: 2 }, 'Centro')).toBe('Terreno · Centro');
    });
    it('já é comparável pelo vínculo; os antigos (sem vínculo) pelo nome e endereço', () => {
        expect(anuncioJaEhComparavel(anuncio(), 'Centro', [{ name: 'Qualquer', address: null, market_listing_id: 'a1' }])).toBe(true);
        expect(anuncioJaEhComparavel(anuncio(), 'Centro', [{ name: 'apartamento 3 dorm. · centro', address: 'Rua B, 20', market_listing_id: null }])).toBe(true);
        // Mesmo nome e endereço, mas vínculo com OUTRO anúncio: são unidades diferentes do mesmo prédio.
        expect(anuncioJaEhComparavel(anuncio(), 'Centro', [{ name: 'Apartamento 3 dorm. · Centro', address: 'Rua B, 20', market_listing_id: 'a2' }])).toBe(false);
    });
    it('o concorrente que é anúncio leva o vínculo: não entra de novo pela outra origem', () => {
        expect(comparavelDoConcorrente(conc(), 'est', centro, '2026-12-14', 0).market_listing_id).toBe('l1');
        expect(comparavelDoConcorrente(conc({ origem: 'proprio', listingId: null }), 'est', centro, '2026-12-14', 0).market_listing_id).toBeNull();
    });
});

describe('migration 995000', () => {
    const sql = readFileSync(join(__dirname, '../supabase/migrations/aplicar_20271121995000_market_concorrentes_monitorados.sql'), 'utf8')
        .replace(/--.*$/gm, '');
    it('a policy confere a org do estudo de terreno e a do anúncio, não só a da linha', () => {
        expect(sql).toMatch(/FROM public\.opura_market_terrain_studies s\s+WHERE s\.id = study_id AND s\.organization_id = opura_market_monitored_competitors\.organization_id/);
        expect(sql).toMatch(/listing_id IS NULL OR EXISTS/);
    });
});
