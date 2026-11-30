// @vitest-environment jsdom
/**
 * Novo desenho da Apresentação (29/11/2026, referência "Smart Construction"): o arco da TIR só existe com régua (TMA)
 * e o caixa acumulado lê a curva da versão — fundo, janela de exposição e retorno.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ApresentacaoDaOportunidade, { leituraDaCurva, reguaDaTir } from '../../components/investor/ApresentacaoDaOportunidade';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';

const CURVA = [
    { name: 'jan/27', acc: -100 }, { name: 'fev/27', acc: -400 }, { name: 'mar/27', acc: -600 },
    { name: 'abr/27', acc: -300 }, { name: 'mai/27', acc: 200 }, { name: 'jun/27', acc: 900 },
];

const garden = (extra: Record<string, unknown> = {}) => naVitrine({
    id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'viabilidade', opportunity_type: 'incorporacao', is_published: true,
    indicadores_da_versao: { vgv: 11_648_000, lucroLiquido: 2_377_356.9, exposicaoMaxima: 600, semExposicao: false, tma: 12, vpl: 706_968, tirAnual: 19 },
    resultados_da_versao: { duracao: 6 },
    local: { cidade: 'Cambuí', uf: 'MG' },
    curva_de_exposicao: CURVA,
    ...extra,
} as never);

describe('régua da TIR', () => {
    it('vai de 0 ao dobro da TMA, com o traço na TMA', () => {
        expect(reguaDaTir(19, 12)).toEqual({ fracao: 19 / 24, marca: 0.5 });
    });
    it('TIR acima do dobro da TMA alarga a régua; sem TMA não há régua', () => {
        const r = reguaDaTir(40, 12)!;
        expect(r.fracao).toBeLessThan(1);
        expect(r.marca).toBeCloseTo(12 / 46);
        expect(reguaDaTir(19, null)).toBeNull();
        expect(reguaDaTir(null, 12)).toBeNull();
    });
    it('o cartão da TIR leva o arco com os números no nome acessível', () => {
        render(<ApresentacaoDaOportunidade op={garden()} />);
        expect(within(screen.getByRole('region', { name: 'Capa' })).getByRole('img', { name: /TIR de 19% ao ano; a TMA do estudo é 12% ao ano/ })).toBeTruthy();
    });
});

describe('caixa acumulado', () => {
    it('acha o fundo, a janela de exposição e o retorno', () => {
        const l = leituraDaCurva(CURVA)!;
        expect(l.fundo).toBe(2);
        expect(l.pior).toBe(-600);
        expect(l.exposicao).toEqual({ inicio: 0, fim: 3 });
        expect(l.retorno).toBe(4);
        expect(l.final).toBe(900);
    });
    it('menos de 3 meses não é gráfico', () => {
        expect(leituraDaCurva(CURVA.slice(0, 2))).toBeNull();
        expect(leituraDaCurva(null)).toBeNull();
    });
    it('o gráfico diz os números em texto', () => {
        render(<ApresentacaoDaOportunidade op={garden()} />);
        const caixa = screen.getByRole('region', { name: 'Caixa acumulado' });
        expect(within(caixa).getByRole('img', { name: /exposição máxima de R\$\s?600 em mar\/27; volta a ficar positivo em mai\/27; termina em R\$\s?900/ })).toBeTruthy();
    });
    it('sem curva na versão, o cartão some', () => {
        render(<ApresentacaoDaOportunidade op={garden({ curva_de_exposicao: null })} />);
        expect(screen.queryByRole('region', { name: 'Caixa acumulado' })).toBeNull();
    });
});
