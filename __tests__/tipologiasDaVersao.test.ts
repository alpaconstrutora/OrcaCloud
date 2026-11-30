/**
 * Item 1 do plano docs/planos/2026-11-29-portal-investidor-produto-e-quem-constroi.md — blocos reais da versão do
 * Garden (16/11).
 */
import { describe, it, expect } from 'vitest';
import { tipologiasDaVersao } from '../utils/tipologiasDaVersao';

const GARDEN = [
    { units: [{ is_vendavel: true, name: 'Sem tipologia', pavimentos: 1, private_area: 100.61538461538461, quantity: 26 }] },
    { units: [
        { is_vendavel: true, name: 'Sem tipologia', pavimentos: 1, private_area: 0, quantity: 3 },
        { is_vendavel: true, name: 'Tipo 1', pavimentos: 1, private_area: 81, quantity: 4 },
        { is_vendavel: true, name: 'Tipo 2', pavimentos: 1, private_area: 81, quantity: 3 },
        { is_vendavel: true, name: 'Tipo 3', pavimentos: 1, private_area: 127, quantity: 3 },
        { is_vendavel: true, name: 'Tipo 4', pavimentos: 1, private_area: 127, quantity: 4 },
    ] },
];

describe('tipologias da versão', () => {
    it('Garden: Tipo 1–4 e a Torre B sem tipologia; a linha de área 0 fica fora', () => {
        expect(tipologiasDaVersao(GARDEN)).toEqual([
            { tipologia: 'Tipo 1', areaPrivativa: 81, unidades: 4 },
            { tipologia: 'Tipo 2', areaPrivativa: 81, unidades: 3 },
            { tipologia: 'Tipo 3', areaPrivativa: 127, unidades: 3 },
            { tipologia: 'Tipo 4', areaPrivativa: 127, unidades: 4 },
            { tipologia: 'Tipologia não definida', areaPrivativa: 100.61538461538461, unidades: 26 },
        ]);
    });

    it('mesma tipologia em duas torres soma; pavimentos multiplicam; não vendável fica fora', () => {
        const t = tipologiasDaVersao([
            { units: [{ name: 'Tipo A', private_area: 70, quantity: 2, pavimentos: 5 }] },
            { units: [{ name: 'Tipo A', private_area: 70, quantity: 4 }, { name: 'Loja', private_area: 40, quantity: 1, is_vendavel: false }] },
        ]);
        expect(t).toEqual([{ tipologia: 'Tipo A', areaPrivativa: 70, unidades: 14 }]);
    });

    it('sem blocos: lista vazia', () => {
        expect(tipologiasDaVersao(null)).toEqual([]);
        expect(tipologiasDaVersao([{ units: [] }])).toEqual([]);
    });
});
