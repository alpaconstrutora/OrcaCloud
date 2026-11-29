/**
 * Item 1 do plano docs/planos/2026-11-29-portal-investidor-calendario-de-aportes.md — decisão do usuário (29/11/2026):
 * "Seguir a curva (Recomendado)". Curva real do Garden (versão publicada de 16/11, congelada).
 */
import { describe, it, expect } from 'vitest';
import { calendarioDeAportes } from '../utils/calendarioDeAportes';

const ACC_DO_GARDEN = [-3302733.97, -3273462.18, -3242098.48, -3208550.35, -3172718.13, -3339124.76, -3503841.43, -3666744.48,
    -3827698.53, -3986554.84, -4143149.18, -4297299.31, -4450396.24, -4599458.35, -4745353.36, -4887780.51, -5026393.02,
    -5160786.69, -5290484.25, -5414913.57, -5533376.05, -5644999.38, -5748663.22, -5842875.43, -5925549.37, -5993558.88,
    -6041700.52, -6059583.32, 57288.31, 525893, 831398.91, 1138126.85, 1446081.7, 1755268.37, 2065691.79, 2377356.9];
const garden = ACC_DO_GARDEN.map((acc, i) => ({ name: `Mês ${i + 1}`, acc }));
const EXPO = 6059583.317888486;
const soma = (xs: { valor: number }[]) => Math.round(xs.reduce((a, p) => a + p.valor, 0) * 100) / 100;

describe('calendário de aportes pela curva da versão', () => {
    it('Garden, R$ 500.000: soma exata, 1ª parcela no mês 1 (~54,5%), última no mês 28', () => {
        const c = calendarioDeAportes(garden, EXPO, 500_000);
        expect(soma(c)).toBe(500_000);
        expect(c[0]).toEqual({ mes: 1, rotulo: 'Mês 1', valor: 272_521.54 });
        expect(c[c.length - 1].mes).toBe(28);
        expect(c.every(p => p.valor > 0)).toBe(true);
    });

    it('meses em que a curva sobe (2 a 5: o caixa volta) não têm parcela; o mês 6 volta a pedir', () => {
        const meses = calendarioDeAportes(garden, EXPO, 500_000).map(p => p.mes);
        expect(meses.slice(0, 2)).toEqual([1, 6]);
        expect(meses).not.toContain(29);
    });

    it('o dobro do aporte dobra cada parcela', () => {
        const um = calendarioDeAportes(garden, EXPO, 500_000);
        const dois = calendarioDeAportes(garden, EXPO, 1_000_000);
        expect(dois[0].valor).toBeCloseTo(um[0].valor * 2, 1);
        expect(soma(dois)).toBe(1_000_000);
    });

    it('sem curva, sem exposição ou sem aporte: calendário vazio', () => {
        expect(calendarioDeAportes(null, EXPO, 500_000)).toEqual([]);
        expect(calendarioDeAportes(garden, 0, 500_000)).toEqual([]);
        expect(calendarioDeAportes(garden, EXPO, 0)).toEqual([]);
        expect(calendarioDeAportes([{ name: 'Mês 1', acc: 10 }, { name: 'Mês 2', acc: 20 }], 1, 100)).toEqual([]);
    });
});
