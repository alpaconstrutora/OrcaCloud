import { describe, it, expect } from 'vitest';
import { computeImovibMath, calcularTirMensal, fluxoSemTirAtinge, motivoSemTir } from '../utils/imovibMotor';
import { terrenoMaximo } from '../utils/imovibEquilibrio';
import { baseStudy, rubrica } from './fixtures/imovibEstudos';

/**
 * Auditoria das fórmulas do Imovib (03/12/2026): cada teste fixa um erro de conta que a
 * auditoria comprovou e que foi corrigido.
 */
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('dívida liberada depois da quitação', () => {
    // Rubrica de pós-obra estende o fluxo além das receitas; com defasagem, a medição dos
    // últimos meses de obra cairia depois do mês da quitação e ficava em aberto para sempre.
    const estudo = () => baseStudy({
        funding_debt_percent: 60, financing_rate_annual: 10, financing_release_lag_months: 2,
        capex_items: [{ ...rubrica('6. Pós-obra', 'Manutenção', 'currency', 600_000, 'obra'), timing: 'pos_obra', timing_months: 6 }],
    });

    it('tudo o que o banco libera é pago', () => {
        const r = computeImovibMath(estudo());
        const liberado = soma(r.monthlyFlows.map(f => f.linhas.liberacaoDivida));
        const pago = -soma(r.monthlyFlows.map(f => f.linhas.pagamentoDaDivida));
        expect(liberado).toBeGreaterThan(0);
        expect(pago).toBeGreaterThanOrEqual(liberado - 0.01);
    });

    it('com juros, o lucro do acionista não passa o do projeto', () => {
        const r = computeImovibMath(estudo());
        expect(soma(r.monthlyFlows.map(f => f.net))).toBeLessThanOrEqual(soma(r.monthlyFlows.map(f => f.netProjeto)) + 0.01);
    });
});

describe('TIR de fluxo que recebe antes de pagar', () => {
    it('sem exposição não há TIR — a raiz seria o custo de um empréstimo (−20% a.a. com VPL positivo)', () => {
        expect(calcularTirMensal([100, -80]).taxa).toBeCloseTo(-0.2, 6);
        const r = computeImovibMath(baseStudy({
            land_cost: 0, tax_rate: 0, brokerage_fee: 0, construction_start_month: 30,
            revenue_downpayment_percent: 100, revenue_construction_percent: 0, revenue_handover_percent: 0,
        }));
        expect(r.maxExposure).toBeGreaterThanOrEqual(0);
        expect(r.vpl).toBeGreaterThan(0);
        expect(r.annualIrr).toBeNaN();
        expect(motivoSemTir(r.monthlyFlows.map(f => f.net))).toMatch(/nunca fica negativo/);
    });

    it('sem TIR, o VPL à taxa diz de que lado o fluxo está', () => {
        const misto = [30, 30, 30, -40, -40, -40, -40, -40, -40, 90, 90, 90];
        expect(calcularTirMensal(misto).taxa).toBeNaN();
        expect(fluxoSemTirAtinge(misto, 15)).toBe(true);
        expect(fluxoSemTirAtinge([-100, 300, -250], 15)).toBe(false);
        expect(fluxoSemTirAtinge([100, -80], 15)).toBe(true);
        expect(motivoSemTir(misto)).toBe('Sem TIR: o VPL é positivo a qualquer taxa');
    });

    it('terreno máximo pela TIR não desiste quando o terreno zero deixa o fluxo sem TIR', () => {
        const s = baseStudy({
            land_cost: 0, tax_rate: 0, brokerage_fee: 0, construction_start_month: 30,
            revenue_downpayment_percent: 100, revenue_construction_percent: 0, revenue_handover_percent: 0,
        });
        const p = terrenoMaximo(s, { tipo: 'tir', pctAnual: 15 });
        expect('valor' in p && p.valor > 0).toBe(true);
    });
});

describe('lucro real: juros abatem o IRPJ/CSLL', () => {
    const imposto = (juros: number) => -soma(computeImovibMath(baseStudy({
        tax_regime: 'real', funding_debt_percent: 60, financing_rate_annual: juros,
    })).monthlyFlows.map(f => f.linhas.impostos));

    it('mais juros, menos imposto', () => {
        expect(imposto(20)).toBeLessThan(imposto(0) - 1_000);
    });
});

describe('regime tributário: rubrica de imposto em R$ não soma ao imposto do regime', () => {
    it('a rubrica "7." em R$ fica fora e aparece na lista dos impostos fora do cálculo', () => {
        const comRubrica = computeImovibMath(baseStudy({
            tax_regime: 'ret', patrimonio_afetacao: true,
            capex_items: [rubrica('2. Projetos', 'Projetos', 'currency', 100_000, 'obra'), rubrica('7. Impostos', 'ISS', 'currency', 500_000, 'vgv')],
        }));
        const semRubrica = computeImovibMath(baseStudy({
            tax_regime: 'ret', patrimonio_afetacao: true,
            capex_items: [rubrica('2. Projetos', 'Projetos', 'currency', 100_000, 'obra')],
        }));
        expect(soma(comRubrica.monthlyFlows.map(f => f.net))).toBeCloseTo(soma(semRubrica.monthlyFlows.map(f => f.net)), 2);
        expect(comRubrica.impostosForaDoCalculo.join()).toMatch(/ISS/);
        expect(comRubrica.capexValorPorRubrica['ISS']).toBe(0);
    });
});

describe('rubrica de obra sem momento: o valor exibido leva o índice de custo, como o fluxo', () => {
    it('capexRubricas.obra = o que o fluxo desembolsa', () => {
        const r = computeImovibMath(baseStudy({
            cost_index_rate_monthly: 1,
            capex_items: [rubrica('3. Obra', 'Administração', 'percent', 10, 'obra')],
        }));
        const fluxo = -soma(r.monthlyFlows.map(f => f.linhas.rubricasObra));
        expect(fluxo).toBeGreaterThan(r.constCostTotal * 0.1 * 1.05);
        expect(r.capexRubricas.obra).toBeCloseTo(fluxo, 2);
        expect(r.capexValorPorRubrica['Administração']).toBeCloseTo(fluxo, 2);
    });
});

describe('Calcular pelo alvo: custo de obra', () => {
    it('quem aplica a sugestão no custo/m² da torre chega ao alvo, mesmo com rubrica fixa de base obra', async () => {
        const { resolverAlavanca, valorAtualDoIndicador } = await import('../utils/imovibAlvo');
        const s = baseStudy({ capex_items: [rubrica('2. Projetos', 'Projetos', 'currency', 3_000_000, 'obra')] });
        const alvo = (valorAtualDoIndicador(s, 'tir') ?? 0) + 5;
        const { delta } = resolverAlavanca(s, 'tir', alvo, 'custo_obra');
        expect(delta).not.toBeNull();
        const aplicado = { ...s, blocks: [{ ...s.blocks[0], construction_cost_sqm: s.blocks[0].construction_cost_sqm * (1 + delta! / 100) }] };
        expect(computeImovibMath(aplicado).annualIrr).toBeGreaterThanOrEqual(alvo - 0.05);
    });
});

describe('rubrica em R$ sobre o VGV com valor negativo', () => {
    it('o fluxo usa o mesmo valor que a tela de rubricas mostra', () => {
        const r = computeImovibMath(baseStudy({ capex_items: [rubrica('8. Outros', 'Crédito', 'currency', -100_000, 'vgv')] }));
        const fluxo = -soma(r.monthlyFlows.map(f => f.linhas.rubricasVendas));
        expect(fluxo).toBeCloseTo(-100_000, 2);
        expect(r.capexValorPorRubrica['Crédito']).toBeCloseTo(fluxo, 2);
        expect(r.capexRubricas.vgv).toBeCloseTo(fluxo, 2);
    });
});
