import { describe, it, expect } from 'vitest';
import { computeImovibMath } from '../utils/imovibMotor';
import { aplicarVariacao } from '../utils/imovibVariacoes';
import { precoMinimo, custoMaximoDeObra } from '../utils/imovibEquilibrio';
import {
    aplicarEntregaDasChaves, aplicarFinanciamento, indicadoresDoAlvo, resolverAlavanca, sugestoesParaAlvo, valorAtualDoIndicador,
    type Alavanca, type IndicadorAlvo,
} from '../utils/imovibAlvo';
import { baseStudy } from './fixtures/imovibEstudos';

/** Calcular pelo alvo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 3). */

const aplicar = (s: any, alavanca: Alavanca, d: number) =>
    alavanca === 'entrega_chaves' ? aplicarEntregaDasChaves(s, d) : alavanca === 'financiamento' ? aplicarFinanciamento(s, d) : aplicarVariacao(s, alavanca, d);

const atinge = (indicador: IndicadorAlvo, alvo: number, s: any, alavanca: Alavanca, d: number) => {
    const x = aplicar(s, alavanca, d);
    const i = indicadoresDoAlvo(x.study, x.options);
    switch (indicador) {
        case 'tir': return i.tir! >= alvo - 0.01;
        case 'vpl': return i.vpl >= alvo - 1;
        case 'margem': return i.margem! >= alvo - 0.001;
        case 'roi': return i.roi! >= alvo - 0.001;
        case 'lucro': return i.lucro >= alvo - 1;
        case 'vgv': return i.vgv >= alvo - 1;
        case 'payback': return i.payback != null && i.payback <= alvo;
        case 'exposicao': return i.exposicao <= alvo + 1;
        case 'retorno_capital': return i.retornoCapital == null || i.retornoCapital >= alvo - 0.001;
        case 'multiplo': return i.multiplo == null || i.multiplo >= alvo - 1e-4;
    }
};

describe('a solução, aplicada e recalculada, chega ao alvo', () => {
    const s = baseStudy();
    const atual = indicadoresDoAlvo(s);
    const casos: [IndicadorAlvo, number, Alavanca[]][] = [
        ['tir', (atual.tir ?? 0) + 5, ['preco', 'custo_obra', 'terreno', 'entrega_chaves']],
        ['vpl', atual.vpl + 1_000_000, ['preco', 'custo_obra', 'terreno']],
        ['margem', (atual.margem ?? 0) + 3, ['preco', 'custo_obra', 'terreno']],
        ['roi', (atual.roi ?? 0) + 5, ['preco', 'custo_obra', 'terreno']],
        ['lucro', atual.lucro + 1_000_000, ['preco', 'custo_obra']],
        ['vgv', atual.vgv * 1.1, ['preco']],
        ['exposicao', atual.exposicao * 0.8, ['entrega_chaves', 'financiamento', 'custo_obra']],
        ['retorno_capital', (atual.retornoCapital ?? 0) + 5, ['preco', 'financiamento']],
        ['multiplo', (atual.multiplo ?? 1) + 0.05, ['preco', 'custo_obra']],
    ];
    for (const [indicador, alvo, alavancas] of casos) {
        for (const alavanca of alavancas) {
            it(`${indicador} pelo ${alavanca}`, () => {
                const { delta } = resolverAlavanca(s, indicador, alvo, alavanca);
                expect(delta, `${indicador}/${alavanca}`).not.toBeNull();
                expect(atinge(indicador, alvo, s, alavanca, delta!)).toBe(true);
                // E é a fronteira: um pouco menos de mudança já não chega.
                const menos = delta! * 0.97;
                expect(atinge(indicador, alvo, s, alavanca, menos)).toBe(false);
            });
        }
    }

    it('payback mais cedo pelo % nas chaves (degrau inteiro: chega no mês pedido)', () => {
        const alvo = (atual.payback ?? 30) - 2;
        const { delta } = resolverAlavanca(s, 'payback', alvo, 'entrega_chaves');
        expect(delta).not.toBeNull();
        expect(atinge('payback', alvo, s, 'entrega_chaves', delta!)).toBe(true);
    });
});

describe('o mesmo resultado dos Pontos de equilíbrio', () => {
    it('VPL zero pelo preço = o preço mínimo; pelo custo = o custo máximo', () => {
        const s = baseStudy({ land_cost: 9_000_000 });
        expect(resolverAlavanca(s, 'vpl', 0, 'preco').delta!).toBeCloseTo(precoMinimo(s).valor!, 1);
        expect(resolverAlavanca(s, 'vpl', 0, 'custo_obra').delta!).toBeCloseTo(custoMaximoDeObra(s).valor!, 1);
    });

    it('TIR = TMA é o mesmo que VPL zero (atalho pelo VPL descontado ao alvo)', () => {
        const s = baseStudy({ land_cost: 9_000_000 });
        const pelaTir = resolverAlavanca(s, 'tir', 12, 'preco').delta!;
        const peloVpl = resolverAlavanca(s, 'vpl', 0, 'preco').delta!;
        expect(pelaTir).toBeCloseTo(peloVpl, 1);
        const x = aplicarVariacao(s, 'preco', pelaTir);
        expect(computeImovibMath(x.study, x.options).annualIrr).toBeCloseTo(12, 1);
    });
});

describe('alavancas e limites', () => {
    it('% nas chaves: o que sai das chaves vai para as mensais (o perfil segue somando 100%)', () => {
        const s = baseStudy();
        const x = aplicarEntregaDasChaves(s, -20).study;
        expect(x.revenue_handover_percent).toBe(50);
        expect(x.revenue_construction_percent).toBe(40);
        expect(x.revenue_downpayment_percent! + x.revenue_construction_percent! + x.revenue_handover_percent!).toBe(100);
        // Nunca negativo dos dois lados.
        expect(aplicarEntregaDasChaves(s, -999).study.revenue_handover_percent).toBe(0);
        expect(aplicarEntregaDasChaves(s, 999).study.revenue_construction_percent).toBe(0);
    });

    it('alvo impossível na faixa: sem solução, com o ponto que mais se aproxima', () => {
        const [primeira] = sugestoesParaAlvo(baseStudy(), 'tir', 900);
        expect(primeira.delta).toBeNull();
        expect(primeira.textoDaMudanca).toMatch(/^Não chega lá entre /);
        expect(primeira.depois).toMatch(/\(o mais perto\)$/);
    });

    it('VGV só tem o preço como alavanca; a TMA nunca é alavanca', () => {
        expect(sugestoesParaAlvo(baseStudy(), 'vgv', 30_000_000).map(x => x.alavanca)).toEqual(['preco']);
        for (const ind of ['vpl', 'tir', 'margem', 'lucro', 'payback'] as IndicadorAlvo[]) {
            expect(sugestoesParaAlvo(baseStudy(), ind, 0).map(x => x.alavanca)).not.toContain('tma' as never);
        }
    });

    it('linhas ordenadas do menor esforço ao maior; cada uma diz onde editar e o efeito nos outros indicadores', () => {
        const s = baseStudy();
        const linhas = sugestoesParaAlvo(s, 'tir', (indicadoresDoAlvo(s).tir ?? 0) + 3);
        for (let i = 1; i < linhas.length; i++) expect(linhas[i].esforco).toBeGreaterThanOrEqual(linhas[i - 1].esforco);
        const preco = linhas.find(l => l.alavanca === 'preco')!;
        expect(preco.onde).toEqual({ aba: 'receitas', subAba: 'preco' });
        expect(preco.indicadores.vgv).toBeGreaterThan(indicadoresDoAlvo(s).vgv);
        expect(preco.antes).toMatch(/\/m²$/);
    });

    it('preço que sai do mercado ganha alerta (comparáveis)', () => {
        const s = baseStudy({ land_cost: 9_000_000 });
        const linha = sugestoesParaAlvo(s, 'tir', 25, { precoM2DoMercado: 10_000 }).find(l => l.alavanca === 'preco')!;
        expect(linha.delta).not.toBeNull();
        expect(linha.alerta).toMatch(/acima da média dos comparáveis/);
    });

    it('valor de hoje: o ponto de partida do campo', () => {
        const s = baseStudy();
        expect(valorAtualDoIndicador(s, 'vpl')).toBeCloseTo(computeImovibMath(s).vpl, 6);
    });

    it('rápido o bastante para a tela (todas as alavancas da TIR)', () => {
        const t0 = performance.now();
        sugestoesParaAlvo(baseStudy(), 'tir', 20);
        expect(performance.now() - t0).toBeLessThan(3000);
    });
});

describe('exposição, retorno sobre o capital e múltiplo', () => {
    it('os valores de hoje batem com os cartões do Resumo (calcularIndicadores)', () => {
        const s = baseStudy();
        const r = computeImovibMath(s);
        const i = indicadoresDoAlvo(s);
        expect(i.exposicao).toBeCloseTo(Math.max(0, -r.maxExposure), 2);
        expect(valorAtualDoIndicador(s, 'exposicao')).toBe(i.exposicao);
        expect(i.retornoCapital).toBeCloseTo((i.lucro / i.exposicao) * 100, 6);
    });

    it('mais financiamento à produção reduz a exposição', () => {
        const s = baseStudy();
        const antes = indicadoresDoAlvo(s).exposicao;
        const x = aplicarFinanciamento(s, 50);
        expect(x.study.funding_debt_percent).toBe(50);
        expect(indicadoresDoAlvo(x.study, x.options).exposicao).toBeLessThan(antes);
    });
});

describe('alavanca que não mexe no indicador não aparece', () => {
    it('juros sem financiamento somem; com financiamento, aparecem', () => {
        const semDivida = baseStudy();
        const vpl = indicadoresDoAlvo(semDivida).vpl;
        expect(sugestoesParaAlvo(semDivida, 'vpl', vpl + 1_000_000).map(l => l.alavanca)).not.toContain('juros_financiamento');
        const comDivida = baseStudy({ funding_debt_percent: 60, financing_rate_annual: 14 });
        const vpl2 = indicadoresDoAlvo(comDivida).vpl;
        expect(sugestoesParaAlvo(comDivida, 'vpl', vpl2 + 1_000_000).map(l => l.alavanca)).toContain('juros_financiamento');
    });
});
