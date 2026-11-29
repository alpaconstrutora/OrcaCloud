// @vitest-environment jsdom
/**
 * Itens 1 e 3 do plano docs/planos/2026-11-29-portal-investidor-produto-e-quem-constroi.md (item 34 do plano da
 * captação): tipologias da versão, endereço + "Ver no mapa" e quem constrói, na Apresentação.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ApresentacaoDaOportunidade from '../../components/investor/ApresentacaoDaOportunidade';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import { enderecoPorExtenso, linkDoMapa, quemConstroi } from '../../utils/localizacaoDaOportunidade';

const LOCAL = { cidade: 'Cambuí', uf: 'MG', obra_id: null, endereco: 'Praça Coronel Justiniano, 10', bairro: 'Centro', cep: '37600-000' };
const garden = (local: Record<string, unknown>) => naVitrine({
    id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'viabilidade', opportunity_type: 'incorporacao', is_published: true,
    indicadores_da_versao: null, resultados_da_versao: null, local,
} as never);

describe('localização e quem constrói (puros)', () => {
    it('endereço por extenso e mapa pelo endereço; com coordenada, o mapa vai pela coordenada', () => {
        expect(enderecoPorExtenso(LOCAL)).toBe('Praça Coronel Justiniano, 10 — Centro, Cambuí/MG, CEP 37600-000');
        expect(linkDoMapa(LOCAL)).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Praça Coronel Justiniano, 10 — Centro, Cambuí/MG, CEP 37600-000')}`);
        expect(linkDoMapa({ ...LOCAL, latitude: -22.61, longitude: -46.05 })).toBe('https://www.google.com/maps/search/?api=1&query=-22.61,-46.05');
        expect(linkDoMapa({ cidade: 'Cambuí', uf: 'MG', obra_id: null })).toBeNull();
    });

    it('quem constrói: só os preenchidos', () => {
        expect(quemConstroi({ ...LOCAL, incorporadora: 'Alpa Incorporadora', construtora: '  ' })).toEqual([{ papel: 'Incorporadora', nome: 'Alpa Incorporadora' }]);
        expect(quemConstroi(LOCAL)).toEqual([]);
    });
});

describe('Apresentação › produto e quem constrói', () => {
    it('tipologias da versão em cartões, depois da ficha técnica', () => {
        render(<ApresentacaoDaOportunidade op={garden(LOCAL)} semSimulador tipologias={[
            { tipologia: 'Tipo 1', areaPrivativa: 81, unidades: 4 },
            { tipologia: 'Tipologia não definida', areaPrivativa: 100.61538461538461, unidades: 26 },
        ]} />);
        const t = screen.getByRole('region', { name: 'Tipologias' });
        expect(within(t).getByText('Tipo 1')).toBeTruthy();
        expect(within(t).getByText('100,6 m² privativos')).toBeTruthy();
        expect(within(t).getByText('26 unidades')).toBeTruthy();
    });

    it('endereço, "Ver no mapa" e quem constrói', () => {
        render(<ApresentacaoDaOportunidade op={garden({ ...LOCAL, incorporadora: 'Alpa Incorporadora', construtora: 'Alpa Construtora' })} semSimulador />);
        const s = screen.getByRole('region', { name: 'Localização e quem constrói' });
        expect(within(s).getByText('Praça Coronel Justiniano, 10 — Centro, Cambuí/MG, CEP 37600-000')).toBeTruthy();
        expect(within(s).getByRole('link', { name: /Ver no mapa/ }).getAttribute('href')).toMatch(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
        expect(within(s).getByText('Alpa Construtora')).toBeTruthy();
    });

    it('sem tipologias, sem endereço e sem quem constrói (vitrine antiga): as duas seções somem', () => {
        render(<ApresentacaoDaOportunidade op={garden({ cidade: 'Cambuí', uf: 'MG', obra_id: null })} semSimulador />);
        expect(screen.queryByRole('region', { name: 'Tipologias' })).toBeNull();
        expect(screen.queryByRole('region', { name: 'Localização e quem constrói' })).toBeNull();
    });
});
