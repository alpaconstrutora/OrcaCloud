/**
 * Item 1 do plano docs/planos/2026-11-29-portal-investidor-premissas-orcamento-fluxo.md.
 */
import { describe, it, expect } from 'vitest';
import { orcamentoPorEtapa } from '../utils/orcamentoPorEtapa';

const rubricas = [
    { id: 'itbi', category: '1. Terreno' },
    { id: 'proj', category: '2. Projetos e Consultorias' },
    { id: 'pos', category: '10. Pós-obra' },
    { id: 'cont', category: '9. Contingência' },
    { id: 'zero', category: '6. Legais e Incorporação' },
];
const valores = { itbi: 30_000, proj: 120_000, pos: 10_000, cont: 50_000, zero: 0 };

describe('orçamento por etapa', () => {
    it('terreno + rubricas de "1." = Terreno; construção = Obra (custo direto); categorias na ordem do CAPEX', () => {
        expect(orcamentoPorEtapa(rubricas, valores, 1_000_000, 7_518_000)).toEqual([
            { etapa: 'Terreno', valor: 1_030_000 },
            { etapa: 'Obra (custo direto)', valor: 7_518_000 },
            { etapa: 'Projetos e Consultorias', valor: 120_000 },
            { etapa: 'Contingência', valor: 50_000 },
            { etapa: 'Pós-obra', valor: 10_000 },
        ]);
    });

    it('categoria sem valor e etapa zerada não aparecem', () => {
        const e = orcamentoPorEtapa([{ id: 'zero', category: '6. Legais e Incorporação' }], { zero: 0 }, 0, 100);
        expect(e).toEqual([{ etapa: 'Obra (custo direto)', valor: 100 }]);
    });
});
