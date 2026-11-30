/**
 * Item 1 do plano docs/planos/2026-11-29-portal-investidor-produto-e-quem-constroi.md — blocos reais da versão do
 * Garden (16/11).
 */
import { describe, it, expect } from 'vitest';
import { tipologiasDasUnidades, tipologiasDaVersao } from '../utils/tipologiasDaVersao';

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

/** 30/11/2026 — as unidades do Empreendimento do Garden (Gestão de Unidades), como a vitrine as conta. */
const UNIDADES_DO_GARDEN = [
    { typology: 'Tipo 1', private_area: '81', unidades: 3 }, { typology: 'Tipo 2', private_area: '81', unidades: 3 },
    { typology: 'Tipo 3', private_area: '127', unidades: 3 }, { typology: 'Tipo 4', private_area: '127', unidades: 4 },
    { typology: 'Tipo 9', private_area: '81', unidades: 1 }, { typology: 'Tipo 10', private_area: '104', unidades: 1 },
    { typology: 'Tipo 11', private_area: '108', unidades: 1 }, { typology: 'Tipo 5', private_area: '104', unidades: 5 },
    { typology: 'Tipo 6', private_area: '108', unidades: 5 }, { typology: 'Tipo 7', private_area: '113', unidades: 6 },
    { typology: 'Tipo 8', private_area: '111', unidades: 6 },
];

describe('tipologias do empreendimento', () => {
    it('Garden: as 11 tipologias, em ordem de número (Tipo 10 depois do 9)', () => {
        const t = tipologiasDasUnidades(UNIDADES_DO_GARDEN);
        expect(t.map(x => x.tipologia)).toEqual(['Tipo 1', 'Tipo 2', 'Tipo 3', 'Tipo 4', 'Tipo 5', 'Tipo 6', 'Tipo 7', 'Tipo 8', 'Tipo 9', 'Tipo 10', 'Tipo 11']);
        expect(t.reduce((s, x) => s + x.unidades, 0)).toBe(38);
        expect(t[6]).toEqual({ tipologia: 'Tipo 7', areaPrivativa: 113, unidades: 6 });
    });

    it('linha a linha (o gestor) conta 1 por unidade; sem área a tipologia aparece sem o m²; não vendável fica fora', () => {
        expect(tipologiasDasUnidades([
            { typology: 'Tipo A', private_area: 70 }, { typology: ' tipo a ', private_area: 70 },
            { typology: null, private_area: null }, { typology: 'Loja', private_area: 40, is_vendavel: false },
        ])).toEqual([
            { tipologia: 'Tipo A', areaPrivativa: 70, unidades: 2 },
            { tipologia: 'Tipologia não definida', areaPrivativa: null, unidades: 1 },
        ]);
        expect(tipologiasDasUnidades(null)).toEqual([]);
    });
});
