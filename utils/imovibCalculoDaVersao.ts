/**
 * Cálculo congelado na versão (Fase 6 do plano
 * docs/planos/2026-11-15-imovib-investidor-relatorio-e-dashboard.md — pedido do usuário, 15/11:
 * os números de uma versão publicada nunca mudam).
 *
 * A versão já guardava o estudo (snapshot); agora guarda também o RESULTADO: indicadores do
 * painel, dados dos gráficos, capa e seções do relatório. O painel e o PDF leem daqui, sem chamar o
 * motor — uma correção futura do motor não muda o que o investidor recebeu. A simulação do painel
 * ("e se…") continua calculando na hora, de propósito.
 *
 * - `investidor`: vai ao Portal do Investidor (sem parecer, critérios nem notas de fonte).
 * - `interno`: as seções da edição interna (com parecer); fica no banco, nunca vai ao portal.
 *
 * Testes: __tests__/imovibCalculoDaVersao.test.ts.
 */
import type { ImovibStudy, ImovibScenario } from '../types';
import { computeImovibMath, type ImovibMathResult } from './imovibMotor';
import { calcularIndicadores, textoDoPayback } from './imovibIndicadores';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import { tornado, CHOQUES_PADRAO, type BarraDoTornado } from './imovibSensibilidade';
import type { VariavelDoEstudo } from './imovibVariacoes';
import { marcosDoEstudo, type MarcoDoEstudo } from './imovibCronograma';
import { orcamentoPorEtapa, type EtapaDoOrcamento } from './orcamentoPorEtapa';
import {
    fluxoAnual, dadosDosCenarios, dadosDasVendas, fatiasDoCapital,
    type AnoDoFluxo, type LinhaDoCenario, type MesDeVendas, type FatiaDoCapital,
} from './imovibGraficos';
import { secoesDoRelatorio, capaDoRelatorio, type DadosDoRelatorio, type SecaoDoRelatorio, type CapaDoRelatorio } from './imovibRelatorio';

/** Muda quando o formato do cálculo congelado mudar (a tela sabe ler as versões antigas). */
export const VERSAO_DO_CALCULO = 1;

export interface IndicadoresDoPainel {
    tma: number;
    vpl: number;
    /** % a.a.; null = sem TIR. */
    tirAnual: number | null;
    /** % sobre o VGV; null = sem VGV. */
    margemLiquidaPct: number | null;
    exposicaoMaxima: number;
    mesDaExposicaoMaxima: number | null;
    semExposicao: boolean;
    vgv: number;
    lucroLiquido: number;
    /** Já em texto ("Mês 29", "Sem exposição"...). */
    payback: string;
    multiplo: number | null;
    // Congelados desde 02/12/2026 (#927). Versão anterior não tem: o painel não mostra ROI nem IL, e o retorno sobre
    // o capital sai do lucro e da exposição que ela guardou (`retornoCapitalDoPainel`).
    /** Lucro ÷ exposição máxima, em %; null = sem exposição. */
    retornoCapitalPct?: number | null;
    /** ROI = lucro ÷ custo total, em %. */
    roiPct?: number | null;
    /** VP das entradas ÷ VP das saídas, à TMA. */
    indiceDeLucratividade?: number | null;
}

/** Retorno sobre o capital da versão — a de antes de 02/12/2026 não guardava: lucro ÷ a exposição dela. */
export function retornoCapitalDoPainel(ind: IndicadoresDoPainel): number | null {
    if (ind.retornoCapitalPct !== undefined) return ind.retornoCapitalPct;
    if (ind.semExposicao || !(ind.exposicaoMaxima > 0)) return null;
    const v = (ind.lucroLiquido / ind.exposicaoMaxima) * 100;
    return Number.isFinite(v) ? v : null;
}

export interface DadosDosGraficos {
    curvaS: { name: string; net: number; acc: number }[];
    fluxoAnual: AnoDoFluxo[];
    tornado: BarraDoTornado[];
    choques: Record<VariavelDoEstudo, number>;
    cenarios: LinhaDoCenario[];
    marcos: MarcoDoEstudo[];
    vendas: MesDeVendas[];
    capital: FatiaDoCapital[];
    /**
     * Orçamento por etapa (plano 2026-11-29-portal-investidor-premissas-orcamento-fluxo, item 2). Congelado desde
     * 29/11/2026: versões anteriores não têm o campo, e o portal não mostra a parte do orçamento.
     */
    orcamento?: EtapaDoOrcamento[];
}

export interface CalculoDaVersao {
    versaoDoCalculo: number;
    investidor: { capa: CapaDoRelatorio; secoes: SecaoDoRelatorio[]; indicadores: IndicadoresDoPainel; graficos: DadosDosGraficos };
    interno: { secoes: SecaoDoRelatorio[] };
}

const finito = (v: number | null | undefined): number | null => (v == null || !Number.isFinite(v) ? null : v);
/** Como volta do jsonb do banco: NaN vira null, undefined some. */
const comoNoBanco = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function indicadoresDoEstudo(study: ImovibStudy): IndicadoresDoPainel {
    return indicadoresDoResultado(computeImovibMath(study), study.discount_rate ?? IMOVIB_DEFAULTS.discount_rate);
}

/** Os indicadores do painel a partir de um resultado do motor já calculado (o Resumo do Imovib não recalcula). */
export function indicadoresDoResultado(r: ImovibMathResult, tma: number): IndicadoresDoPainel {
    const ind = calcularIndicadores(r, tma);
    return {
        tma,
        vpl: r.vpl,
        tirAnual: finito(r.annualIrr),
        margemLiquidaPct: ind.margemLiquidaSobreVgv == null ? null : ind.margemLiquidaSobreVgv * 100,
        exposicaoMaxima: Math.max(0, -r.maxExposure),
        mesDaExposicaoMaxima: ind.mesDaExposicaoMaxima,
        semExposicao: ind.semExposicao,
        vgv: r.vgvTotal,
        lucroLiquido: ind.lucroLiquido,
        payback: textoDoPayback(ind),
        multiplo: finito(ind.multiploDoCapital),
        retornoCapitalPct: ind.retornoSobreCapital == null ? null : finito(ind.retornoSobreCapital * 100),
        roiPct: ind.margemSobreCusto == null ? null : finito(ind.margemSobreCusto * 100),
        indiceDeLucratividade: finito(ind.indiceDeLucratividade),
    };
}

const num = (v: number, casas = 2) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas });

/** Tom da régua de cada indicador: o texto diz acima/abaixo; a cor só reforça (nunca é o único sinal). */
export type TomDaRegua = 'bom' | 'atencao' | 'neutro';

/** Faixa usual da margem líquida da incorporação sobre o VGV (decisão do usuário, 30/11/2026). */
export const FAIXA_DA_MARGEM = { min: 15, max: 25 } as const;

export interface ReguaDoIndicador { tom: TomDaRegua; texto: string }

/**
 * A régua de cada indicador do investidor (avaliação da Viabilidade, 30/11/2026): o número sozinho não diz se é bom.
 * VPL e TIR contra a taxa mínima; margem contra a faixa usual de 15% a 25%; payback "mês X de Y".
 * `meses` = duração do fluxo (meses da curva de caixa). Usada no portal (Viabilidade) e no Resumo do Imovib.
 */
/** Só os campos que a régua lê (a landing recebe só estes). */
export type IndicadoresDaRegua = Pick<IndicadoresDoPainel, 'tma' | 'vpl' | 'tirAnual' | 'semExposicao' | 'margemLiquidaPct' | 'payback'>;

export function reguaDosIndicadores(ind: IndicadoresDaRegua, meses: number): { vpl: ReguaDoIndicador; tir: ReguaDoIndicador; margem: ReguaDoIndicador; payback: string } {
    const taxa = `${num(ind.tma)}% a.a.`;
    const vpl: ReguaDoIndicador = ind.vpl >= 0
        ? { tom: 'bom', texto: `quanto rende acima da taxa mínima de ${taxa}, em valor de hoje` }
        : { tom: 'atencao', texto: `quanto falta para render a taxa mínima de ${taxa}, em valor de hoje` };
    const tirOk = ind.tirAnual != null && Number.isFinite(ind.tirAnual);
    // Sem TIR nem sempre é ruim (auditoria de 03/12/2026): sem exposição o motor não calcula TIR, e fluxo sem raiz com
    // VPL positivo rende acima de qualquer taxa. Antes toda falta de TIR virava "o caixa não volta ao positivo".
    const tirR: ReguaDoIndicador = !tirOk
        ? ind.semExposicao ? { tom: 'bom', texto: 'o caixa nunca fica negativo: não há capital a remunerar' }
            : ind.vpl > 0 ? { tom: 'bom', texto: 'rende acima de qualquer taxa' }
                : { tom: 'atencao', texto: 'o caixa não volta ao positivo' }
        : ind.tirAnual! >= ind.tma
            ? { tom: 'bom', texto: `acima da taxa mínima de ${taxa}` }
            : { tom: 'atencao', texto: `abaixo da taxa mínima de ${taxa}` };
    const faixa = `${FAIXA_DA_MARGEM.min}% a ${FAIXA_DA_MARGEM.max}%`;
    const m = ind.margemLiquidaPct;
    const margem: ReguaDoIndicador = m == null
        ? { tom: 'neutro', texto: 'sobre o VGV' }
        : m < FAIXA_DA_MARGEM.min
            ? { tom: 'atencao', texto: `abaixo da faixa usual da incorporação (${faixa} do VGV)` }
            : m <= FAIXA_DA_MARGEM.max
                ? { tom: 'bom', texto: `na faixa usual da incorporação (${faixa} do VGV)` }
                : { tom: 'bom', texto: `acima da faixa usual da incorporação (${faixa} do VGV)` };
    const payback = /^Mês \d+$/.test(ind.payback) && meses > 0 ? `${ind.payback} de ${meses}` : ind.payback;
    return { vpl, tir: tirR, margem, payback };
}

export function graficosDoEstudo(study: ImovibStudy, cenarios: ImovibScenario[]): DadosDosGraficos {
    const r = computeImovibMath(study);
    return {
        curvaS: r.monthlyFlows.map(f => ({ name: f.name, net: f.net, acc: f.acc })),
        fluxoAnual: fluxoAnual(r.monthlyFlows),
        tornado: tornado(study, 'vpl', CHOQUES_PADRAO),
        choques: { ...CHOQUES_PADRAO },
        cenarios: dadosDosCenarios(study, cenarios, r),
        marcos: marcosDoEstudo(study, r),
        vendas: dadosDasVendas(r, Number(study.sales_start_month ?? IMOVIB_DEFAULTS.sales_start_month)),
        capital: fatiasDoCapital(r.capital),
        orcamento: orcamentoPorEtapa(study.capex_items ?? [], r.capexValorPorRubrica, r.landCost, r.constCostTotal),
    };
}

/** Tudo o que a versão mostra, calculado uma vez no congelamento. */
export function calculoDaVersao(d: DadosDoRelatorio, versao: { label: string; created_at: string }): CalculoDaVersao {
    return comoNoBanco({
        versaoDoCalculo: VERSAO_DO_CALCULO,
        investidor: {
            capa: capaDoRelatorio(d, { edicao: 'investidor', versao }),
            secoes: secoesDoRelatorio(d, { edicao: 'investidor', versao }),
            indicadores: indicadoresDoEstudo(d.study),
            graficos: graficosDoEstudo(d.study, d.cenarios),
        },
        interno: { secoes: secoesDoRelatorio(d, { versao }) },
    });
}
