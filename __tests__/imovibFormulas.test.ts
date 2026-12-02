import { describe, it, expect } from 'vitest';
import { computeImovibMath, CAMPOS_DO_MOTOR } from '../utils/imovibMotor';
import { calcularIndicadores } from '../utils/imovibIndicadores';
import { formulasDoEstudo, ponteDoVgvAReceita, areaDaTorre, GRUPOS_DAS_FORMULAS, TEMAS_DOS_INDICADORES, type BlocoDaFormula, type IdDaFormula } from '../utils/imovibFormulas';
import { GRUPOS_DO_FLUXO } from '../utils/imovibVisaoDoFluxo';
import { ONDE_SE_EDITA } from '../constants/imovibNavegacao';
import { ESTUDOS_DE_REGRESSAO, baseStudy } from './fixtures/imovibEstudos';

/** Aba Fórmulas (pedido de 02/12/2026): a conta de cada indicador fecha com o motor. */

const montar = (s: any) => {
    const math = computeImovibMath(s);
    const ind = calcularIndicadores(math, s.discount_rate ?? 12);
    return { math, ind, blocos: formulasDoEstudo(s, math, ind) };
};
const bloco = (bs: BlocoDaFormula[], id: IdDaFormula) => bs.find(b => b.id === id)!;
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('as parcelas fecham com o valor do motor', () => {
    for (const [nome, estudo] of Object.entries(ESTUDOS_DE_REGRESSAO)) {
        it(`${nome}: VGV = Σ torres; lucro = Σ grupos do fluxo; margem, retorno e múltiplo pela mesma conta`, () => {
            const s = estudo();
            const { math, ind, blocos } = montar(s);
            expect(soma(Object.values(math.vgvPorBloco).map(b => b.vgv))).toBeCloseTo(math.vgvTotal, 2);
            const porGrupo = GRUPOS_DO_FLUXO.map(g => soma(math.monthlyFlows.map(f => soma(g.linhas.map(l => f.linhas[l.chave])))));
            expect(soma(porGrupo)).toBeCloseTo(ind.lucroLiquido, 2);
            if (ind.margemLiquidaSobreVgv != null) expect(ind.margemLiquidaSobreVgv).toBeCloseTo(ind.lucroLiquido / math.vgvTotal, 10);
            if (ind.retornoSobreCapital != null) expect(ind.retornoSobreCapital).toBeCloseTo(ind.lucroLiquido / -math.maxExposure, 10);
            // Um bloco por indicador, na ordem da tela; cada um mostra o valor.
            expect(blocos.map(b => b.id)).toEqual([
                'vgv', 'receitas', 'custo_obra', 'terreno', 'lucro', 'fluxo',
                'margem', 'roi', 'retorno', 'multiplo', 'vpl', 'tir', 'tirm', 'il', 'vpl_projeto', 'tir_projeto', 'payback', 'exposicao', 'custo_m2',
            ]);
            for (const b of blocos) expect(b.valor, b.id).not.toBe('');
        });
    }

    it('custo de obra no Completo: as parcelas das torres somam o custo do motor (sem área comum do empreendimento)', () => {
        const s = baseStudy();
        const { math, blocos } = montar(s);
        const porTorre = soma(s.blocks.map((b: any) => areaDaTorre(b) * (b.construction_cost_sqm ?? 0)));
        expect(porTorre).toBeCloseTo(math.constCostTotal, 2);
        expect(bloco(blocos, 'custo_obra').termos).toHaveLength(s.blocks.length);
    });
});

describe('variáveis', () => {
    it('toda variável de campo é do motor e tem lugar no mapa único; nenhuma se repete na página', () => {
        for (const estudo of Object.values(ESTUDOS_DE_REGRESSAO)) {
            const { blocos } = montar(estudo());
            const campos = blocos.flatMap(b => b.variaveis).flatMap(v => (v.tipo === 'campo' ? [v.campo] : []));
            for (const c of campos) {
                expect((CAMPOS_DO_MOTOR as readonly string[]).includes(c as string), String(c)).toBe(true);
                expect(ONDE_SE_EDITA[c], String(c)).toBeDefined();
            }
            expect(new Set(campos).size).toBe(campos.length);
        }
    });

    it('VGV: no Simplificado pede o preço médio; no Completo, não', () => {
        const completo = bloco(montar(baseStudy()).blocos, 'vgv');
        expect(completo.variaveis.some(v => v.tipo === 'campo' && v.campo === 'revenue_simplified_unit_price')).toBe(false);
        const simples = montar(baseStudy({ revenue_mode: 'simplified', revenue_simplified_unit_price: 700_000 }));
        const vgv = bloco(simples.blocos, 'vgv');
        expect(vgv.variaveis.some(v => v.tipo === 'campo' && v.campo === 'revenue_simplified_unit_price')).toBe(true);
        expect(vgv.formula).toContain(`${simples.math.produto.unidadesVendaveis} unidades à venda`);
    });

    it('custo de obra: no CAPEX simplificado as variáveis são as do simplificado, não as das torres', () => {
        const { blocos } = montar(baseStudy({ capex_mode: 'simplified', capex_simplified_cost_sqm: 4_000 }));
        const vs = bloco(blocos, 'custo_obra').variaveis;
        expect(vs.some(v => v.tipo === 'campo' && v.campo === 'capex_simplified_cost_sqm')).toBe(true);
        expect(vs.some(v => v.tipo === 'torre')).toBe(false);
    });

    it('imposto e corretagem ficam desligados, com o motivo, quando vêm das rubricas', () => {
        const { blocos } = montar(ESTUDOS_DE_REGRESSAO.completo());
        const vs = bloco(blocos, 'lucro').variaveis;
        const imposto = vs.find(v => v.tipo === 'campo' && v.campo === 'tax_rate');
        expect(imposto && imposto.tipo === 'campo' && imposto.indisponivel).toMatch(/rubricas/);
        // Fora do cálculo, o atalho leva a quem manda no valor agora.
        expect(imposto!.onde).toEqual({ aba: 'capex', subAba: 'rubricas' });
        const semRubricas = bloco(montar(baseStudy()).blocos, 'lucro').variaveis.find(v => v.tipo === 'campo' && v.campo === 'tax_rate');
        expect(semRubricas && semRubricas.tipo === 'campo' && semRubricas.indisponivel).toBeFalsy();
    });

    it('a TMA é variável do VPL e vem com o padrão do motor', () => {
        const tma = bloco(montar(baseStudy({ discount_rate: null })).blocos, 'vpl').variaveis[0];
        expect(tma).toMatchObject({ tipo: 'campo', campo: 'discount_rate', valor: 12, padrao: 12, onde: { aba: 'viability_dynamic' } });
    });
});

describe('grupos do fluxo abertos nas linhas (pedido de 02/12/2026)', () => {
    it('cada grupo lista as linhas com valor e a conta cita cada uma; as linhas fora são só as zeradas', () => {
        const s = ESTUDOS_DE_REGRESSAO.completo();
        const { math, blocos } = montar(s);
        const termos = bloco(blocos, 'lucro').termos;
        for (const g of GRUPOS_DO_FLUXO) {
            const t = termos.find(x => x.rotulo === g.rotulo)!;
            const comValor = g.linhas.filter(l => Math.abs(soma(math.monthlyFlows.map(f => f.linhas[l.chave]))) >= 0.5);
            expect(t.partes!.map(p => p.rotulo)).toEqual(comValor.map(l => l.rotulo));
            for (const l of comValor) expect(t.formula!.toLowerCase()).toContain(l.rotulo.toLowerCase());
        }
        const receitas = termos.find(x => x.rotulo === 'Receitas e deduções')!;
        expect(receitas.formula).toMatch(/ − impostos/);
    });
});

describe('do VGV à receita (pedido de 02/12/2026)', () => {
    for (const [nome, estudo] of Object.entries(ESTUDOS_DE_REGRESSAO)) {
        it(`${nome}: os passos somam as receitas e deduções do motor; o vendido = Σ vendas`, () => {
            const s = estudo();
            const math = computeImovibMath(s);
            const ponte = ponteDoVgvAReceita(s, math);
            const valor = (rotulo: string) => ponte.find(p => p.rotulo.startsWith(rotulo))?.valor ?? 0;
            const receitas = soma(math.monthlyFlows.map(f => soma(GRUPOS_DO_FLUXO[0].linhas.map(l => f.linhas[l.chave]))));
            const passos = ponte.filter(p => !p.rotulo.startsWith('=') && p.rotulo !== 'VGV');
            // VGV + passos até o vendido = vendido; vendido + passos depois = receitas.
            expect(valor('= Vendido')).toBeCloseTo(soma(math.vendasPorMes), 2);
            expect(math.vgvTotal + soma(passos.map(p => p.valor))).toBeCloseTo(receitas, 2);
        });
    }

    it('curva VSO deixa estoque: o passo do estoque aparece; distrato zerado não aparece', () => {
        const s = baseStudy({ sales_curve_type: 'vso', sales_vso_percent: 5, cancellation_rate_percent: 0 });
        const ponte = ponteDoVgvAReceita(s, computeImovibMath(s));
        expect(ponte.some(p => p.rotulo.startsWith('− Estoque não vendido'))).toBe(true);
        expect(ponte.some(p => p.rotulo.startsWith('− Distrato'))).toBe(false);
    });
});

describe('sub-abas (pedido de 02/12/2026: a página única ficou longa)', () => {
    it('cada bloco está em uma sub-aba só, na ordem da tela; TODOS os indicadores na sub-aba Indicadores (pedido de 02/12/2026)', () => {
        const { blocos } = montar(baseStudy());
        expect(GRUPOS_DAS_FORMULAS.flatMap(g => g.blocos)).toEqual(blocos.map(b => b.id));
        const indicadores = GRUPOS_DAS_FORMULAS.find(g => g.id === 'indicadores')!.blocos;
        expect(indicadores).toEqual(TEMAS_DOS_INDICADORES.flatMap(t => t.blocos));
        // As bases ficam fora: VGV, ponte, custos, lucro e fluxo.
        for (const base of ['vgv', 'receitas', 'custo_obra', 'terreno', 'lucro', 'fluxo'] as IdDaFormula[]) expect(indicadores).not.toContain(base);
    });

    it('a abertura do fluxo por grupo aparece só no Lucro; o Fluxo leva a ela e ao mês a mês', () => {
        const { blocos } = montar(ESTUDOS_DE_REGRESSAO.completo());
        const comPartes = blocos.filter(b => b.termos.some(t => t.partes && t.partes.length > 0)).map(b => b.id);
        expect(comPartes).toEqual(['lucro']);
        const fluxo = bloco(blocos, 'fluxo').termos;
        expect(fluxo.map(t => t.para ?? t.onde?.aba)).toEqual(['lucro', 'viability_dynamic']);
        // Os indicadores sobre o fluxo não repetem o atalho em cada linha: o cartão do tema leva a ele.
        for (const t of TEMAS_DOS_INDICADORES.filter(x => x.base === 'fluxo')) {
            for (const id of t.blocos) expect(bloco(blocos, id).termos.some(x => x.para === 'fluxo'), id).toBe(false);
        }
    });
});

describe('ROI, custo total por m², índice de lucratividade (pedido de 02/12/2026)', () => {
    for (const [nome, estudo] of Object.entries(ESTUDOS_DE_REGRESSAO)) {
        it(`${nome}: o custo total do ROI é o grupo Custos do lucro; o índice fecha com o VPL; o custo/m² com a área`, () => {
            const s = estudo();
            const { math, ind } = montar(s);
            const custos = GRUPOS_DO_FLUXO.find(g => g.id === 'custos')!;
            const grupo = -soma(math.monthlyFlows.map(f => soma(custos.linhas.map(l => f.linhas[l.chave]))));
            expect(ind.custoTotal).toBeCloseTo(grupo, 2);
            if (ind.margemSobreCusto != null) expect(ind.margemSobreCusto).toBeCloseTo(ind.lucroLiquido / ind.custoTotal, 10);
            const { vpEntradas, vpSaidas } = ind.valoresATma;
            expect(vpEntradas - vpSaidas).toBeCloseTo(math.vpl, 2);
            if (ind.indiceDeLucratividade != null) expect(ind.indiceDeLucratividade).toBeCloseTo(vpEntradas / vpSaidas, 10);
            if (math.produto.custoTotalPorM2Privativo != null) {
                expect(math.produto.custoTotalPorM2Privativo * math.produto.areaPrivativaDoCusto).toBeCloseTo(ind.custoTotal, 2);
            }
        });
    }
});
