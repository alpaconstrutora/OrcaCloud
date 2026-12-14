// @vitest-environment jsdom
/**
 * Anúncios do Market viram comparáveis do estudo, nas duas pontas (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md, F3):
 * - Estudo › Comparáveis › "Importar do Market" › Anúncios: bairro e faixa da
 *   régua do estudo de início; o que já é comparável vem marcado e desligado.
 * - Market › Tabela de Ocorrências: marcar linhas › "Enviar como comparável".
 * As duas gravam pelo mesmo conversor, com o vínculo ao anúncio.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getStudies = vi.fn();
const listarComparaveis = vi.fn();
const salvarComparaveis = vi.fn();
vi.mock('../../services/imovibService', () => ({
    imovibService: {
        getStudies: (...a: unknown[]) => getStudies(...a),
        listarComparaveis: (...a: unknown[]) => listarComparaveis(...a),
        salvarComparaveis: (...a: unknown[]) => salvarComparaveis(...a),
    },
}));
vi.mock('../../services/opuraMarketService', () => ({ opuraMarketService: {} }));
const mercado = vi.fn();
vi.mock('../../hooks/useMercadoDoEstudo', () => ({ useMercadoDoEstudo: () => mercado() }));

import ImovibImportarDoMarketSheet from '../../components/ImovibImportarDoMarketSheet';
import MarketTabelaOcorrencias from '../../components/market/MarketTabelaOcorrencias';
import { ToastProvider } from '../../components/ui/toast';
import { ConfirmProvider } from '../../components/ui/confirm';
import { useStore } from '../../store/useStore';
import { faixaDaRegua } from '../../utils/opuraMarketPainel';
import { REGRAS_PADRAO } from '../../utils/opuraMarketVocacao';
import type { OpuraMarketListing } from '../../types';

const anuncio = (id: string, o: Partial<OpuraMarketListing> = {}): OpuraMarketListing => ({
    id, cityId: 'c1', neighborhoodId: 'b1', source: 'Site imobiliariasulminas.com.br', sourceUrl: `https://exemplo.test/${id}`,
    propertyType: 'Apartamento', address: `Rua ${id}`, zipCode: null, areaPrivate: 100, areaTotal: 100, bedrooms: 2, suites: 0,
    bathrooms: 1, parkingSpaces: 1, price: 800000, pricePerM2: 8000, condoFee: null, iptu: null, latitude: null,
    longitude: null, description: null, constructionStandard: null, listingStatus: 'active',
    capturedAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-12T00:00:00Z', createdAt: '2026-12-01T00:00:00Z', sourceCode: id.toUpperCase(), ...o,
});
// a1: Centro, mesma faixa do estudo (R$ 8.000). a2: Centro, faixa de baixo. a3: outro bairro, mesma faixa.
const listings = [
    anuncio('a1', { pricePerM2: 8200, price: 820000 }),
    anuncio('a2', { pricePerM2: 3000, price: 300000 }),
    anuncio('a3', { neighborhoodId: 'b2', pricePerM2: 7900, price: 790000 }),
];
const nomes = new Map([['b1', 'Centro'], ['b2', 'Cambuí']]);
const EU = 'eu@exemplo.test';

const envolver = (ui: React.ReactElement) => render(<ToastProvider><ConfirmProvider>{ui}</ConfirmProvider></ToastProvider>);

beforeEach(() => {
    localStorage.clear();
    getStudies.mockReset();
    listarComparaveis.mockReset();
    salvarComparaveis.mockReset().mockImplementation(async (ls: object[]) => ls.map((l, i) => ({ ...l, id: `n${i}` })));
    mercado.mockReset().mockReturnValue({
        lendoLugar: false, cidade: { id: 'c1', name: 'Pouso Alegre', state: 'MG' }, bairro: { id: 'b1', name: 'Centro' },
        estado: 'pronto', erro: null, tentarDeNovo: vi.fn(),
        dados: { listings, nomes, cityConfig: null, saidas: null, fotos: [], cubs: {}, agora: new Date('2026-12-14T12:00:00Z') },
    });
    useStore.setState({ organizations: [{ id: 'org-1', name: 'Org Um', members: [{ email: EU, role: 'member' }] }], activeOrganizationId: 'org-1', activeEmpresaId: null, session: { user: { email: EU } } } as never);
});

describe('Estudo › Importar do Market › Anúncios', () => {
    it('de início, só o bairro e a faixa do estudo; o que já é comparável vem desligado; grava com o vínculo', async () => {
        expect(faixaDaRegua(3000, REGRAS_PADRAO).standard).not.toBe(faixaDaRegua(8000, REGRAS_PADRAO).standard);
        const onImportados = vi.fn();
        envolver(
            <ImovibImportarDoMarketSheet
                study={{ id: 'est', name: 'Garden', organization_id: 'org-1', opura_terrain_study_id: null } as never}
                marketCityId={null} marketNeighborhoodId={null} precoDoEstudo={8000}
                existentes={[{ id: 'x', study_id: 'est', name: 'Antigo', market_listing_id: 'a2' }]}
                hoje="2026-12-14" onClose={vi.fn()} onImportados={onImportados}
            />,
        );
        // Sem estudo de terreno: a origem é Anúncios.
        expect((screen.getByLabelText('Origem dos comparáveis') as HTMLSelectElement).value).toBe('anuncios');
        expect(screen.getByLabelText(/Importar Apartamento 2 dorm\. · Centro \(100 m² · imobiliariasulminas\.com\.br · código A1/)).toBeTruthy();
        expect(screen.queryByLabelText(/código A2/)).toBeNull();
        expect(screen.queryByLabelText(/código A3/)).toBeNull();

        // Fora da faixa: aparece o a2, já comparável → marcado e desligado.
        fireEvent.click(screen.getByLabelText(/Só a faixa do estudo/));
        const a2 = screen.getByLabelText(/código A2/) as HTMLInputElement;
        expect(a2.checked && a2.disabled).toBe(true);
        // Cidade toda: aparece o a3.
        fireEvent.click(screen.getByLabelText('Só no bairro Centro'));
        expect(screen.getByLabelText(/Importar Apartamento 2 dorm\. · Cambuí/)).toBeTruthy();

        const importar = screen.getByRole('button', { name: /Importar/ }) as HTMLButtonElement;
        expect(importar.disabled).toBe(true);
        fireEvent.click(screen.getByLabelText(/código A1/));
        fireEvent.click(screen.getByRole('button', { name: /Importar 1/ }));
        await waitFor(() => expect(onImportados).toHaveBeenCalled());
        expect(salvarComparaveis).toHaveBeenCalledWith([expect.objectContaining({
            study_id: 'est', name: 'Apartamento 2 dorm. · Centro', price_sqm: 8200, ticket: 820000, typical_area: 100,
            market_listing_id: 'a1', sort_order: 1, total_units: null, sold_units: null,
        })]);
    });
});

describe('Market › Tabela de Ocorrências › Enviar como comparável', () => {
    it('marca linhas, escolhe o estudo e envia só o que ainda não é comparável', async () => {
        getStudies.mockResolvedValue([{ id: 'est', name: 'Garden', organization_id: 'org-1' }]);
        listarComparaveis.mockResolvedValue([{ id: 'x', study_id: 'est', name: 'Antigo', market_listing_id: 'a3' }]);
        envolver(
            <MarketTabelaOcorrencias rows={listings} neighborhoods={[{ id: 'b1', name: 'Centro' }, { id: 'b2', name: 'Cambuí' }] as never}
                search="" onSearchChange={vi.fn()} filtroFonte={null} onVerNoMapa={vi.fn()} onDetalhes={vi.fn()} />,
        );
        const enviar = screen.getByRole('button', { name: /Enviar como comparável/ }) as HTMLButtonElement;
        expect(enviar.disabled).toBe(true);
        fireEvent.click(screen.getByLabelText('Selecionar Apartamento Rua a1'));
        fireEvent.click(screen.getByLabelText('Selecionar Apartamento Rua a3'));
        fireEvent.click(screen.getByRole('button', { name: 'Enviar como comparável (2)…' }));

        // Um estudo editável só: já vem escolhido; o a3 já está lá.
        await waitFor(() => expect((screen.getByLabelText('Estudo de destino') as HTMLSelectElement).value).toBe('est'));
        await screen.findByText('1 anúncio já está nos comparáveis deste estudo e não vai de novo.');
        expect(listarComparaveis).toHaveBeenCalledWith('est');
        fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 comparável' }));
        await waitFor(() => expect(salvarComparaveis).toHaveBeenCalledTimes(1));
        expect(salvarComparaveis.mock.calls[0][0]).toEqual([expect.objectContaining({ study_id: 'est', market_listing_id: 'a1', name: 'Apartamento 2 dorm. · Centro', sort_order: 1 })]);
        await waitFor(() => expect(screen.queryByLabelText('Estudo de destino')).toBeNull());
        // A seleção da tabela é limpa depois de enviar.
        expect((screen.getByRole('button', { name: /Enviar como comparável/ }) as HTMLButtonElement).disabled).toBe(true);
    });
});
