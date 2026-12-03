import { describe, it, expect } from 'vitest';
import { resultadosDoEstudo, diferencaEntreVersoes, INDICADORES_DA_VERSAO, type ResultadosDaVersao } from '../utils/imovibVersoes';
import { computeImovibMath } from '../utils/imovibMotor';
import { calcularIndicadores } from '../utils/imovibIndicadores';
import { baseStudy, withCost } from './fixtures/imovibEstudos';

/**
 * Versões congeladas (item 10.2 do plano
 * docs/planos/2026-11-11-imovib-viabilidade-de-excelencia.md, decisão D5): o estudo
 * inteiro e os indicadores do momento; comparar duas versões.
 */
const versao = (study: ReturnType<typeof baseStudy>) => ({ snapshot: study, results: resultadosDoEstudo(study) });

describe('10.2 — versões congeladas', () => {
    it('duas versões iguais não têm diferença', () => {
        const d = diferencaEntreVersoes(versao(baseStudy()), versao(baseStudy()));
        expect(d.premissas).toEqual([]);
        expect(d.indicadores.every(i => i.a === i.b)).toBe(true);
    });

    it('mudar uma premissa aparece com o valor antes e depois, e os indicadores mudam', () => {
        const d = diferencaEntreVersoes(versao(baseStudy()), versao(baseStudy({ discount_rate: 15 })));
        expect(d.premissas).toEqual([expect.objectContaining({ campo: 'discount_rate', premissa: 'TMA', antes: 12, depois: 15, unidade: '% a.a.' })]);
        const vpl = d.indicadores.find(i => i.chave === 'vpl')!;
        expect(vpl.b).toBeLessThan(vpl.a as number);
    });

    it('recalcular o snapshot logo depois de congelar reproduz os resultados gravados (ida e volta pelo JSON do banco)', () => {
        const estudo = withCost(14_000, { funding_debt_percent: 60, financing_rate_annual: 14 });
        const gravado = JSON.parse(JSON.stringify(versao(estudo)));
        expect(resultadosDoEstudo(gravado.snapshot)).toEqual(gravado.results);
    });

    it('TIR que não existe é gravada como vazia (o JSON não tem NaN), não como 0', () => {
        const r = resultadosDoEstudo(baseStudy({ blocks: [] }));
        expect(r.tirAnual).toBeNull();
        expect(JSON.parse(JSON.stringify(r)).tirAnual).toBeNull();
    });

    it('os indicadores comparados têm rótulo e unidade', () => {
        expect(INDICADORES_DA_VERSAO.map(i => i.chave)).toEqual(expect.arrayContaining(['vgv', 'vpl', 'tirAnual', 'exposicaoMaxima', 'lucroLiquido']));
        for (const i of INDICADORES_DA_VERSAO) expect(i.rotulo && i.unidade).toBeTruthy();
    });
});

describe('10.2 (revisão) — a comparação vê mudança em lista e na estrutura', () => {
    it('mudar o mês de uma parcela do terreno aparece (antes só contava as parcelas)', () => {
        const a = baseStudy({ land_payment_schedule: [{ month: 1, percent: 50 }, { month: 6, percent: 50 }] });
        const b = baseStudy({ land_payment_schedule: [{ month: 1, percent: 50 }, { month: 30, percent: 50 }] });
        const d = diferencaEntreVersoes(versao(a), versao(b));
        expect(d.premissas.map(p => p.premissa)).toContain('Pagamento do terreno');
    });

    it('mudar preço por torre, rubrica, espelho ou fonte aparece como mudança de estrutura', () => {
        const a = baseStudy();
        const b = baseStudy();
        b.blocks[0].sales_price_sqm = 12_000;
        const d = diferencaEntreVersoes(versao(a), versao(b));
        expect(d.premissas.map(p => p.premissa)).toContain('Torres, tipologias e preços');
    });

    it('a exposição máxima sai positiva (o mesmo sinal do parecer e do relatório)', () => {
        expect(resultadosDoEstudo(withCost(14_000)).exposicaoMaxima).toBeGreaterThan(0);
    });
});

/** Deixado para depois na revisão das pendências: payback "Mês 1" antigo × vazio novo parecia mudança. */
describe('payback de estudo sem exposição', () => {
    // Tudo à vista no sinal, sem terreno e sem obra: o caixa nunca fica negativo.
    const semExposicao = () => {
        const e = baseStudy({ land_cost: 0, revenue_downpayment_percent: 100, revenue_construction_percent: 0, revenue_handover_percent: 0, tax_rate: 0, brokerage_fee: 0 });
        e.blocks[0].construction_cost_sqm = 0;
        return e;
    };

    it('a versão nova guarda semExposicao', () => {
        expect(resultadosDoEstudo(semExposicao()).semExposicao).toBe(true);
        expect(resultadosDoEstudo(baseStudy()).semExposicao).toBe(false);
    });

    it('versão antiga (payback "Mês 1", sem o campo) × nova: não aparece como mudança, e diz "Sem exposição"', () => {
        const nova = versao(semExposicao());
        const antiga = { snapshot: nova.snapshot, results: { ...nova.results, paybackMes: 1, semExposicao: undefined } };
        const linha = diferencaEntreVersoes(antiga as never, nova).indicadores.find(i => i.chave === 'paybackMes')!;
        expect(linha.a).toBe(linha.b);
        expect(linha.textoA).toBe('Sem exposição');
        expect(linha.textoB).toBe('Sem exposição');
    });

    it('estudo com exposição: o payback segue como número', () => {
        const linha = diferencaEntreVersoes(versao(baseStudy()), versao(baseStudy())).indicadores.find(i => i.chave === 'paybackMes')!;
        expect(linha.textoA).toBeUndefined();
        expect(typeof linha.a).toBe('number');
    });
});

describe('indicadores do #927 na versão (verificação de 02/12/2026)', () => {
    const estudo = () => withCost(14_000, { funding_debt_percent: 60, financing_rate_annual: 14 });

    it('a versão congela ROI, retorno sobre o capital, IL, TIRM e custo/m² — os mesmos números do Imovib', () => {
        const s = estudo();
        const m = computeImovibMath(s);
        const ind = calcularIndicadores(m, s.discount_rate ?? 12);
        const r = resultadosDoEstudo(s);
        expect(r.custoTotal).toBeCloseTo(ind.custoTotal, 6);
        expect(r.roiPct).toBeCloseTo((r.lucroLiquido / r.custoTotal!) * 100, 6);
        expect(r.retornoCapitalPct).toBeCloseTo((r.lucroLiquido / r.exposicaoMaxima) * 100, 6);
        expect(r.indiceDeLucratividade).toBeCloseTo(ind.indiceDeLucratividade!, 9);
        expect(r.tirmAnual).toBeCloseTo(ind.tirModificadaAnual!, 9);
        expect(r.custoTotalPorM2Privativo).toBeCloseTo(m.produto.custoTotalPorM2Privativo!, 6);
        for (const c of ['custoTotal', 'roiPct', 'retornoCapitalPct', 'indiceDeLucratividade', 'tirmAnual', 'custoTotalPorM2Privativo']) {
            expect(INDICADORES_DA_VERSAO.map(i => i.chave), c).toContain(c);
        }
    });

    it('versão antiga (sem os campos novos) × nova: ROI sai "—"; o retorno sobre o capital sai do lucro e da exposição dela', () => {
        const nova = resultadosDoEstudo(estudo());
        const { custoTotal, roiPct, retornoCapitalPct, indiceDeLucratividade, tirmAnual, custoTotalPorM2Privativo, ...antiga } = nova;
        void custoTotal; void roiPct; void indiceDeLucratividade; void tirmAnual; void custoTotalPorM2Privativo;
        const d = diferencaEntreVersoes({ snapshot: estudo(), results: antiga as ResultadosDaVersao }, { snapshot: estudo(), results: nova });
        const linha = (c: string) => d.indicadores.find(i => i.chave === c)!;
        expect(linha('roiPct').a).toBeNull();
        expect(linha('roiPct').b).toBeCloseTo(nova.roiPct!, 9);
        expect(linha('retornoCapitalPct').a).toBeCloseTo(retornoCapitalPct!, 9);
        expect(linha('retornoCapitalPct').b).toBeCloseTo(retornoCapitalPct!, 9);
    });
});
