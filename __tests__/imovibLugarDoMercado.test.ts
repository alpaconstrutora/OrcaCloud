import { describe, it, expect } from 'vitest';
import { lugarDoMercado, normalizarNome } from '../utils/imovibLugarDoMercado';

// Plano docs/planos/2026-12-14-imovib-mercado-do-painel.md: praça e bairro do
// estudo vêm do Empreendimento; sem vínculo ou sem casar o nome, valem os
// seletores gravados no estudo.

const cidades = [
    { id: 'c-cambui', name: 'Cambuí', state: 'MG' },
    { id: 'c-pouso', name: 'Pouso Alegre', state: 'MG' },
];
const bairros = [
    { id: 'b-centro', name: 'Centro' },
    { id: 'b-sb', name: 'São Benedito' },
];
const garden = { nome: '011 - Garden Cambuhy', terreno_city: 'cambui', terreno_neighborhood: 'CENTRO', terreno_state: 'mg' };

describe('normalizarNome', () => {
    it('ignora acento, caixa e espaços', () => {
        expect(normalizarNome('  São   Benedito ')).toBe('sao benedito');
        expect(normalizarNome(null)).toBe('');
    });
});

describe('lugarDoMercado', () => {
    it('Empreendimento com cidade e bairro que casam (sem acento/caixa): tudo vem dele, sem aviso', () => {
        const l = lugarDoMercado(garden, {}, cidades, bairros);
        expect(l).toEqual({ cidadeId: 'c-cambui', bairroId: 'b-centro', cidadeDoEmpreendimento: true, bairroDoEmpreendimento: true, aviso: null });
    });

    it('o Empreendimento vence a escolha gravada no estudo', () => {
        const l = lugarDoMercado(garden, { market_city_id: 'c-pouso', market_neighborhood_id: 'b-sb' }, cidades, bairros);
        expect(l.cidadeId).toBe('c-cambui');
        expect(l.bairroId).toBe('b-centro');
    });

    it('sem terreno, usa o endereço da obra', () => {
        const l = lugarDoMercado({ nome: 'X', endereco_city: 'Cambuí', endereco_neighborhood: 'sao benedito' }, {}, cidades, bairros);
        expect(l.cidadeId).toBe('c-cambui');
        expect(l.bairroId).toBe('b-sb');
    });

    it('enquanto os bairros não foram lidos, resolve só a cidade e não avisa', () => {
        const l = lugarDoMercado(garden, {}, cidades, null);
        expect(l).toMatchObject({ cidadeId: 'c-cambui', bairroId: null, cidadeDoEmpreendimento: true, bairroDoEmpreendimento: false, aviso: null });
    });

    it('Empreendimento sem bairro cai no seletor de bairro (e usa o bairro escolhido da mesma praça)', () => {
        const l = lugarDoMercado({ nome: 'Sem bairro', terreno_city: 'Cambuí' }, { market_city_id: 'c-cambui', market_neighborhood_id: 'b-sb' }, cidades, bairros);
        expect(l).toMatchObject({ cidadeId: 'c-cambui', bairroId: 'b-sb', cidadeDoEmpreendimento: true, bairroDoEmpreendimento: false });
        expect(l.aviso).toMatch(/não tem bairro no endereço/);
    });

    it('bairro do Empreendimento fora do Market: avisa e não aproveita bairro escolhido de outra praça', () => {
        const l = lugarDoMercado({ nome: 'Y', terreno_city: 'Cambuí', terreno_neighborhood: 'Jardim Inexistente' }, { market_city_id: 'c-pouso', market_neighborhood_id: 'b-sb' }, cidades, bairros);
        expect(l.bairroId).toBeNull();
        expect(l.aviso).toMatch(/Jardim Inexistente.*não está entre os bairros do Market em Cambuí/);
    });

    it('cidade do Empreendimento que não é praça: vale a escolha do estudo', () => {
        const l = lugarDoMercado({ nome: 'Z', terreno_city: 'Extrema' }, { market_city_id: 'c-pouso' }, cidades, bairros);
        expect(l).toMatchObject({ cidadeId: 'c-pouso', cidadeDoEmpreendimento: false });
        expect(l.aviso).toMatch(/Extrema.*não é uma praça do Market/);
    });

    it('UF diferente não casa a cidade de mesmo nome', () => {
        const l = lugarDoMercado({ nome: 'W', terreno_city: 'Cambuí', terreno_state: 'SP' }, {}, cidades, bairros);
        expect(l.cidadeId).toBeNull();
    });

    it('sem Empreendimento: seletores gravados; bairro só vale se for da praça escolhida', () => {
        expect(lugarDoMercado(null, { market_city_id: 'c-cambui', market_neighborhood_id: 'b-centro' }, cidades, bairros))
            .toMatchObject({ cidadeId: 'c-cambui', bairroId: 'b-centro', cidadeDoEmpreendimento: false });
        expect(lugarDoMercado(null, { market_city_id: 'c-cambui', market_neighborhood_id: 'b-outro' }, cidades, bairros).bairroId).toBeNull();
        expect(lugarDoMercado(null, {}, cidades, bairros).aviso).toMatch(/sem Empreendimento vinculado/);
    });
});
