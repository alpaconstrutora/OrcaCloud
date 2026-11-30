/**
 * Plano docs/planos/2026-11-29-imovib-areas-comuns-do-empreendimento.md (itens 2 e 3) — decisão do usuário
 * (29/11/2026): "Somar, com custo próprio". Garden: aba Áreas comuns com Corredor 30, Estacionamento 1 350 e
 * Estacionamento 2 500 (não vendáveis).
 */
import { describe, it, expect } from 'vitest';
import { derivarEstruturaDoEmpreendimento } from '../utils/imovibEstrutura';
import { computeImovibMath } from '../utils/imovibMotor';
import type { ImovibBlock } from '../types/imovib';
import { baseStudy } from './fixtures/imovibEstudos';

const bloco: ImovibBlock = { id: 'bloco-a', study_id: 'estudo', name: 'Torre A', construction_cost_sqm: 3000, sales_price_sqm: 8000, units: [] };
const torres = [{ id: 't-a', name: 'Torre A', imovib_block_id: 'bloco-a', sort_order: 1 }];
const unidades = [{ tower_id: 't-a', typology: 'Tipo 1', private_area: 100, common_area: 0, is_vendavel: true }];
const GARDEN = [{ area: 30, is_vendavel: false }, { area: 350, is_vendavel: false }, { area: 500, is_vendavel: false }];

const estudo = (custoComum: number | null) => {
    const d = derivarEstruturaDoEmpreendimento('estudo', torres, unidades, [bloco], GARDEN);
    return baseStudy({
        capex_mode: 'detailed', capex_items: [],
        common_area_cost_sqm: custoComum,
        blocks: d.blocos,
        estrutura: { origem: 'empreendimento', torres: 1, unidades: 1, blocos_fora_do_calculo: [], area_comum: d.areaComum },
    });
};

describe('áreas comuns do Empreendimento no estudo', () => {
    it('a estrutura soma as não vendáveis da aba (Garden: 880 m²); vendável fica fora', () => {
        expect(derivarEstruturaDoEmpreendimento('estudo', torres, unidades, [bloco], GARDEN).areaComum).toBe(880);
        expect(derivarEstruturaDoEmpreendimento('estudo', torres, unidades, [bloco], [...GARDEN, { area: 40, is_vendavel: true }]).areaComum).toBe(880);
        expect(derivarEstruturaDoEmpreendimento('estudo', torres, unidades, [bloco]).areaComum).toBe(0);
    });

    it('com custo próprio: construída = privativa + 880 e custo de obra + 880 × custo', () => {
        const sem = computeImovibMath(estudo(null));
        const com = computeImovibMath(estudo(1500));
        expect(com.totalBlockArea).toBe(100 + 880);
        expect(com.constCostTotal - sem.constCostTotal).toBeCloseTo(880 * 1500, 2);
    });

    it('sem custo próprio: a área entra na construída e o custo fica o de antes (só a torre)', () => {
        const r = computeImovibMath(estudo(null));
        expect(r.totalBlockArea).toBe(980);
        expect(r.constCostTotal).toBeCloseTo(100 * 3000, 2);
    });

    it('estudo sem Empreendimento vinculado não muda', () => {
        const s = estudo(1500);
        s.estrutura = { ...s.estrutura, origem: 'estudo' };
        expect(computeImovibMath(s).totalBlockArea).toBe(100);
    });
});
