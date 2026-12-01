/**
 * Valor Total do Contrato CALCULADO (Negociação › Financeiro › Condições, 30/11/2026).
 * Plano: docs/planos/2026-11-30-negociacao-financeiro-subabas.md, item 3.
 * O caso do print: locação do Salão, mensal R$ 4.556,00 × 30 parcelas = R$ 136.680,00.
 */
import { describe, it, expect } from 'vitest';
import { totalCalculadoDoContrato } from '../utils/jurosParcelamento';

const base = {
    seriePrincipal: null,
    totalDoPlano: 0,
    jurosNoPlano: 0,
    precoSemJurosGravado: null,
};
const semEspaco = (t: string) => t.replace(/ /g, ' ');

describe('totalCalculadoDoContrato', () => {
    it('locação: mensal (soma das unidades) × nº de parcelas da série', () => {
        const r = totalCalculadoDoContrato({
            ...base,
            tipo: 'RENTAL',
            somaDasUnidades: 4556,
            // a série gravada ainda está com o valor antigo (4.560): a conta usa o mensal de agora
            seriePrincipal: { parcelas: 30, subtotal: 136800 },
            totalDoPlano: 136800,
        });
        expect(r?.valor).toBe(136680);
        expect(semEspaco(r!.conta)).toBe('R$ 4.556,00 × 30 parcelas');
    });

    it('locação: demais linhas do plano entram na soma e na conta', () => {
        const r = totalCalculadoDoContrato({
            ...base,
            tipo: 'RENTAL',
            somaDasUnidades: 1000,
            seriePrincipal: { parcelas: 12, subtotal: 12000 },
            totalDoPlano: 12500,
        });
        expect(r?.valor).toBe(12500);
        expect(semEspaco(r!.conta)).toBe('R$ 1.000,00 × 12 parcelas + R$ 500,00 de outros pagamentos');
    });

    it('locação sem série ou sem unidades: não há cálculo', () => {
        expect(totalCalculadoDoContrato({ ...base, tipo: 'RENTAL', somaDasUnidades: 4556 })).toBeNull();
        expect(totalCalculadoDoContrato({
            ...base, tipo: 'RENTAL', somaDasUnidades: 0, seriePrincipal: { parcelas: 30, subtotal: 1 }, totalDoPlano: 1,
        })).toBeNull();
    });

    it('venda: soma das unidades', () => {
        const r = totalCalculadoDoContrato({ ...base, tipo: 'SALE', somaDasUnidades: 350000 });
        expect(r).toEqual({ valor: 350000, conta: 'Soma das unidades' });
    });

    it('venda com juros gravados: soma das unidades + juros do plano', () => {
        const r = totalCalculadoDoContrato({
            ...base, tipo: 'SALE', somaDasUnidades: 100000, jurosNoPlano: 6618.53, precoSemJurosGravado: 100000,
        });
        expect(r?.valor).toBe(106618.53);
        expect(semEspaco(r!.conta)).toBe('Soma das unidades + juros de R$ 6.618,53');
    });

    it('venda: juros sem preço sem juros gravado não entram (o total foi digitado)', () => {
        const r = totalCalculadoDoContrato({ ...base, tipo: 'SALE', somaDasUnidades: 100000, jurosNoPlano: 500 });
        expect(r?.valor).toBe(100000);
    });

    it('serviço: não há cálculo', () => {
        expect(totalCalculadoDoContrato({ ...base, tipo: 'SERVICE', somaDasUnidades: 1000 })).toBeNull();
    });
});
