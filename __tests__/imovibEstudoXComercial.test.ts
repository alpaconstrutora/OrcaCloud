/**
 * Acompanhamento › Unidades: estudo × Comercial (30/11/2026). Cenário do Garden: permuta só no estudo, reserva só no
 * Comercial, uma vendida com valor negociado e uma sem unidade no empreendimento (fora do VGV, fora da comparação).
 */
import { describe, it, expect } from 'vitest';
import { atualizacoesDoEstudo, compararEstudoComComercial } from '../utils/imovibEstudoXComercial';
import { vgvDoEspelho } from '../lib/salesAnalysis';

const inst = (id: string, name: string, status: string, price: number, extra = {}) => ({ id, name, block_id: 'bA', status, price, ...extra });
const instancias = [
    inst('i102', '102', 'PERMUTADO', 796_446),
    inst('i002', '002', 'DISPONÍVEL', 816_498),
    inst('i301', '301', 'DISPONÍVEL', 820_621),
    inst('i303', '303', 'DISPONÍVEL', 508_840),
    inst('i999', '999', 'DISPONÍVEL', 500_000, { fora_do_vgv: 'sem_unidade' as const }),
];
const unidades = [
    { id: 'u102', status: 'DISPONIVEL', commercial_property_id: 'p102', imovib_instance_id: 'i102' },
    { id: 'u002', status: 'RESERVADO', commercial_property_id: 'p002', imovib_instance_id: 'i002' },
    { id: 'u301', status: 'VENDIDO', commercial_property_id: 'p301', imovib_instance_id: 'i301' },
    { id: 'u303', status: 'DISPONIVEL', commercial_property_id: 'p303', imovib_instance_id: 'i303' },
];
const imoveis = [
    { id: 'p102', status: 'AVAILABLE', price: 870_340 },
    { id: 'p002', status: 'RESERVED', price: 870_340 },
    { id: 'p301', status: 'SOLD', price: 942_868 },
    { id: 'p303', status: 'AVAILABLE', price: 508_840 },
] as never[];
const deals = [
    { id: 'd5', type: 'SALE', status: 'PENDING', property_id: 'p002', value: 870_340 },
    { id: 'd9', type: 'SALE', status: 'CONTRATO', property_id: 'p301', value: 900_000 },
] as never[];

describe('estudo × Comercial, unidade a unidade', () => {
    const linhas = compararEstudoComComercial(instancias, { bA: 'Torre A' }, unidades, deals, imoveis);

    it('compara status e preço; a sem unidade no empreendimento fica de fora', () => {
        expect(linhas.map(l => [l.unidade, l.statusEstudo, l.statusComercial, l.precoComercial, l.negociado, l.statusDifere, l.precoDifere])).toEqual([
            ['002', 'DISPONÍVEL', 'RESERVADO', 870_340, false, true, true],
            ['102', 'PERMUTADO', 'DISPONÍVEL', 870_340, false, true, true],
            ['301', 'DISPONÍVEL', 'VENDIDO', 900_000, true, true, true],
            ['303', 'DISPONÍVEL', 'DISPONÍVEL', 508_840, false, false, false],
        ]);
        expect(linhas.every(l => l.torre === 'Torre A')).toBe(true);
    });

    it('o lado do Comercial é a mesma regra do VGV do espelho (vendido pelo negociado, o resto pela tabela)', () => {
        const v = vgvDoEspelho(unidades, deals, imoveis);
        const soma = linhas.reduce((s, l) => s + (l.statusComercial === 'PERMUTADO' ? 0 : l.precoComercial), 0);
        expect(soma).toBe(v.vgvTotal);
    });

    it('atualiza só as escolhidas: status sempre que difere; preço só se pedido', () => {
        const escolhidas = new Set(['i102', 'i301', 'i303']);
        expect(atualizacoesDoEstudo(linhas, escolhidas, false)).toEqual([
            { id: 'i102', status: 'DISPONÍVEL' },
            { id: 'i301', status: 'VENDIDO' },
        ]);
        expect(atualizacoesDoEstudo(linhas, escolhidas, true)).toEqual([
            { id: 'i102', status: 'DISPONÍVEL', price: 870_340 },
            { id: 'i301', status: 'VENDIDO', price: 900_000 },
        ]);
    });
});
