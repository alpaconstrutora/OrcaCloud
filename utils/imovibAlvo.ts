/**
 * Calcular pelo alvo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 3). Puro.
 *
 * A pessoa diz o indicador e o valor que quer (TIR 15%, VPL zero, margem 20%, payback no mês 30…) e, para cada
 * alavanca, o sistema acha QUANTO mudar só aquela alavanca para chegar lá — e mostra o efeito nos outros
 * indicadores. Nada é gravado: cada linha leva à tela onde aquele valor se edita (§18.1).
 *
 * Como os indicadores se relacionam (o porquê das escolhas abaixo):
 *   - VGV = área vendável × preço: só o preço chega a um VGV-alvo.
 *   - Lucro e margem são nominais: prazo e recebimento quase não mexem neles.
 *   - VPL, TIR e payback dependem de QUANDO o dinheiro entra e sai: prazos e % na entrega das chaves pesam.
 *   - "TIR ≥ x" ⇔ "VPL descontado a x ≥ 0" (a TMA só entra no desconto do VPL — imovibMotor): o alvo de TIR se
 *     resolve pelo VPL com `discount_rate = x`, sem calcular a TIR a cada tentativa (cara).
 *   - A TMA não é alavanca: baixar a régua não melhora o projeto.
 *   - Exposição máxima, retorno sobre o capital (lucro ÷ exposição) e múltiplo (entradas ÷ saídas) dependem de
 *     QUANTO o caixa afunda: recebimento na obra, prazos e financiamento à produção pesam tanto quanto preço e custo.
 *   - Alavanca que não mexe no indicador neste estudo (juros sem financiamento, payback parado num degrau) não
 *     aparece: a linha só diria "não chega lá".
 *
 * "Chegar ao alvo" = ficar no lado bom da fronteira: indicador ≥ alvo (payback: mês ≤ alvo). A busca varre a faixa
 * da alavanca (IMOVIB_FAIXA_DAS_VARIAVEIS, a do teste de estresse) e refina a troca de sinal mais perto de zero —
 * funciona com indicador que não cresce sempre na mesma direção e com o payback, que anda em degraus.
 * Testes: __tests__/imovibAlvo.test.ts.
 */
import type { ImovibStudy } from '../types';
import { computeImovibMath, vgvSimplificadoAtivo, type ImovibAba, type ImovibMathOptions, type ImovibMathResult, type ImovibSubAba } from './imovibMotor';
import { aplicarVariacao, ROTULO_DA_VARIAVEL, type VariavelDoEstudo } from './imovibVariacoes';
import { calcularIndicadores } from './imovibIndicadores';
import { IMOVIB_DEFAULTS, IMOVIB_FAIXA_DAS_VARIAVEIS } from '../constants/imovibDefaults';
import { LIMITES_DA_AUDITORIA } from '../constants/imovibAuditoria';

export type IndicadorAlvo = 'vgv' | 'vpl' | 'tir' | 'margem' | 'roi' | 'lucro' | 'payback' | 'exposicao' | 'retorno_capital' | 'multiplo';

/** As alavancas que a pessoa controla. Índice da obra e distrato ficam fora: são mercado, não decisão. */
export type Alavanca = Extract<VariavelDoEstudo, 'preco' | 'custo_obra' | 'terreno' | 'velocidade_vendas' | 'prazo_obra' | 'juros_financiamento'> | 'entrega_chaves' | 'financiamento';

export const INDICADORES_DO_ALVO: { id: IndicadorAlvo; rotulo: string; unidade: string }[] = [
    { id: 'tir', rotulo: 'TIR', unidade: '% a.a.' },
    { id: 'vpl', rotulo: 'VPL', unidade: 'R$' },
    { id: 'margem', rotulo: 'Margem líquida sobre o VGV', unidade: '%' },
    { id: 'roi', rotulo: 'ROI (lucro ÷ custo total)', unidade: '%' },
    { id: 'lucro', rotulo: 'Lucro líquido', unidade: 'R$' },
    { id: 'vgv', rotulo: 'VGV', unidade: 'R$' },
    { id: 'payback', rotulo: 'Payback', unidade: 'mês' },
    { id: 'exposicao', rotulo: 'Exposição máxima de caixa', unidade: 'R$' },
    { id: 'retorno_capital', rotulo: 'Retorno sobre o capital', unidade: '%' },
    { id: 'multiplo', rotulo: 'Múltiplo do capital', unidade: '×' },
];

/** Quanto menor, melhor: o alvo é um teto ("no máximo"), não um piso. */
export const ALVO_E_TETO: ReadonlySet<IndicadorAlvo> = new Set<IndicadorAlvo>(['payback', 'exposicao']);

/** Os indicadores do Resumo depois de uma mudança. */
export interface IndicadoresDoAlvo {
    vgv: number;
    vpl: number;
    /** % a.a.; null = sem TIR. */
    tir: number | null;
    /** % sobre o VGV; null sem VGV. */
    margem: number | null;
    /** Lucro ÷ custo total, %; null sem custo. */
    roi: number | null;
    lucro: number;
    /** Mês; null = não se paga no prazo; 0 = o caixa nunca fica negativo. */
    payback: number | null;
    /** R$ que o caixa acumulado chega a ficar negativo (positivo; 0 = nunca fica). */
    exposicao: number;
    /** Lucro ÷ exposição máxima, %; null = sem exposição. */
    retornoCapital: number | null;
    /** Entradas ÷ saídas de caixa (×); null = sem saídas. */
    multiplo: number | null;
}

export interface SugestaoDoAlvo {
    alavanca: Alavanca;
    rotulo: string;
    /** Mudança na unidade da alavanca (% / meses / p.p.); null = nenhum valor da faixa chega ao alvo. */
    delta: number | null;
    /** "+8,2%", "−6 meses"… */
    textoDaMudanca: string;
    /** O valor do estudo hoje e com a mudança, já em texto ("R$ 9.800/m² → R$ 10.604/m²"). */
    antes: string;
    depois: string;
    /** Os indicadores com a mudança (sem solução: no ponto que mais se aproxima). */
    indicadores: IndicadoresDoAlvo;
    /** Mudança que passa do que costuma ser realista (fora do mercado, perto do limite da faixa). */
    alerta: string | null;
    /** |delta| ÷ tamanho da faixa — para ordenar do menor esforço ao maior. */
    esforco: number;
    onde: { aba: ImovibAba; subAba?: ImovibSubAba };
}

export interface ReferenciasDoAlvo {
    /** Média dos comparáveis (R$/m²) — alerta de preço fora do mercado. */
    precoM2DoMercado?: number | null;
    /** CUB do padrão + acréscimo (R$/m²) — alerta de custo de obra longe do CUB. */
    cubSugerido?: number | null;
}

interface DefinicaoDaAlavanca {
    inteira: boolean;
    faixa: (s: ImovibStudy) => { min: number; max: number };
    aplicar: (s: ImovibStudy, d: number) => { study: ImovibStudy; options: ImovibMathOptions };
    onde: { aba: ImovibAba; subAba?: ImovibSubAba };
    unidade: string;
}

const D = IMOVIB_DEFAULTS;
const num = (x: number | null | undefined, padrao: number) => (x == null || Number.isNaN(x) ? padrao : x);
const F = IMOVIB_FAIXA_DAS_VARIAVEIS;
const pela = (v: VariavelDoEstudo) => (s: ImovibStudy, d: number) => aplicarVariacao(s, v, d);

/**
 * % do preço recebido na entrega das chaves: o que sai das chaves vai para as mensais durante a obra (e o contrário),
 * para o perfil seguir somando 100%. Só no cálculo pelo alvo — não entra em VariavelDoEstudo (cenários gravados,
 * Monte Carlo, grade e o simulador do portal leem aquela lista).
 */
export function aplicarEntregaDasChaves(study: ImovibStudy, delta: number): { study: ImovibStudy; options: ImovibMathOptions } {
    const chaves = num(study.revenue_handover_percent, D.revenue_handover_percent);
    const mensais = num(study.revenue_construction_percent, D.revenue_construction_percent);
    const d = Math.max(-chaves, Math.min(mensais, delta));
    return { study: { ...study, revenue_handover_percent: chaves + d, revenue_construction_percent: mensais - d }, options: {} };
}

/**
 * Financiamento à produção, % do custo de obra (`funding_debt_percent`; vazio = o "% Financiado" antigo — a mesma
 * leitura do motor). Teto de 80%: o plano empresário raramente passa disso.
 */
const TETO_DO_FINANCIAMENTO_PCT = 80;
const financiamentoAtual = (s: ImovibStudy) => num(s.funding_debt_percent, num(s.financing_percent, D.financing_percent));
export function aplicarFinanciamento(study: ImovibStudy, delta: number): { study: ImovibStudy; options: ImovibMathOptions } {
    return { study: { ...study, funding_debt_percent: Math.max(0, financiamentoAtual(study) + delta) }, options: {} };
}

const ALAVANCAS: Record<Alavanca, DefinicaoDaAlavanca> = {
    preco: { inteira: false, faixa: () => F.preco, aplicar: pela('preco'), onde: { aba: 'receitas', subAba: 'preco' }, unidade: '%' },
    custo_obra: {
        inteira: false, faixa: () => F.custo_obra,
        // Só o custo/m² (o que se edita em Orçamento › Obra), não as rubricas fixas de base obra.
        aplicar: (s, d) => { const x = aplicarVariacao(s, 'custo_obra', d); return { study: x.study, options: { ...x.options, costDeltaSemRubricasFixas: true } }; }, onde: { aba: 'capex', subAba: 'obra' }, unidade: '%' },
    terreno: { inteira: false, faixa: () => F.terreno, aplicar: pela('terreno'), onde: { aba: 'premises', subAba: 'terreno' }, unidade: '%' },
    velocidade_vendas: {
        inteira: true, aplicar: pela('velocidade_vendas'), onde: { aba: 'premises', subAba: 'cronograma' }, unidade: 'meses',
        // A duração nunca abaixo de 1 mês.
        faixa: s => ({ min: Math.max(F.velocidade_vendas.min, 1 - num(s.sales_duration_months, D.sales_duration_months)), max: F.velocidade_vendas.max }),
    },
    prazo_obra: {
        inteira: true, aplicar: pela('prazo_obra'), onde: { aba: 'premises', subAba: 'cronograma' }, unidade: 'meses',
        faixa: s => ({ min: Math.max(F.prazo_obra.min, 1 - num(s.construction_duration_months, D.construction_duration_months)), max: F.prazo_obra.max }),
    },
    juros_financiamento: {
        inteira: false, aplicar: pela('juros_financiamento'), onde: { aba: 'capital', subAba: 'financiamento' }, unidade: 'p.p. a.a.',
        faixa: s => ({ min: Math.max(F.juros_financiamento.min, -num(s.financing_rate_annual, D.financing_rate_annual)), max: F.juros_financiamento.max }),
    },
    entrega_chaves: {
        inteira: false, aplicar: aplicarEntregaDasChaves, onde: { aba: 'receitas', subAba: 'curva' }, unidade: 'p.p.',
        faixa: s => ({ min: -num(s.revenue_handover_percent, D.revenue_handover_percent), max: num(s.revenue_construction_percent, D.revenue_construction_percent) }),
    },
    financiamento: {
        inteira: false, aplicar: aplicarFinanciamento, onde: { aba: 'capital', subAba: 'financiamento' }, unidade: 'p.p.',
        faixa: s => ({ min: -financiamentoAtual(s), max: Math.max(0, TETO_DO_FINANCIAMENTO_PCT - financiamentoAtual(s)) }),
    },
};

export const ROTULO_DA_ALAVANCA: Record<Alavanca, string> = {
    preco: ROTULO_DA_VARIAVEL.preco,
    custo_obra: ROTULO_DA_VARIAVEL.custo_obra,
    terreno: ROTULO_DA_VARIAVEL.terreno,
    velocidade_vendas: ROTULO_DA_VARIAVEL.velocidade_vendas,
    prazo_obra: ROTULO_DA_VARIAVEL.prazo_obra,
    juros_financiamento: ROTULO_DA_VARIAVEL.juros_financiamento,
    entrega_chaves: '% recebido na entrega das chaves',
    financiamento: 'Financiamento à produção (% da obra)',
};

/**
 * Quais alavancas mexem em cada indicador (VGV só pelo preço). Lucro e margem são nominais: prazo e recebimento
 * ficam fora; o financiamento entra pelos juros que custa.
 */
const TODAS: Alavanca[] = ['preco', 'custo_obra', 'terreno', 'velocidade_vendas', 'prazo_obra', 'entrega_chaves', 'financiamento', 'juros_financiamento'];
const ALAVANCAS_DO_INDICADOR: Record<IndicadorAlvo, Alavanca[]> = {
    vgv: ['preco'],
    vpl: TODAS,
    tir: TODAS,
    margem: ['preco', 'custo_obra', 'terreno', 'financiamento', 'juros_financiamento'],
    roi: ['preco', 'custo_obra', 'terreno', 'financiamento', 'juros_financiamento'],
    lucro: ['preco', 'custo_obra', 'terreno', 'financiamento', 'juros_financiamento'],
    payback: TODAS,
    exposicao: TODAS,
    retorno_capital: TODAS,
    multiplo: TODAS,
};

const tmaDe = (s: ImovibStudy) => num(s.discount_rate, D.discount_rate);
const lucroDe = (r: ImovibMathResult) => r.monthlyFlows.reduce((a, f) => a + f.net, 0);
const paybackDe = (r: ImovibMathResult, tma: number): number | null => {
    const ind = calcularIndicadores(r, tma);
    return ind.semExposicao ? 0 : ind.paybackSimplesMes;
};

const exposicaoDe = (r: ImovibMathResult) => Math.max(0, -r.maxExposure);
/** O custo total do ROI (o mesmo de `calcularIndicadores`). */
const custoDe = (r: ImovibMathResult) => r.monthlyFlows.reduce((a, f) => a + f.cost, 0);

/** Os indicadores do Resumo para um estudo (com a TIR — uma conta cara, só para mostrar). */
export function indicadoresDoAlvo(study: ImovibStudy, options: ImovibMathOptions = {}): IndicadoresDoAlvo {
    const r = computeImovibMath(study, options);
    const lucro = lucroDe(r);
    const ind = calcularIndicadores(r, tmaDe(study));
    return {
        vgv: r.vgvTotal,
        vpl: r.vpl,
        tir: Number.isFinite(r.annualIrr) ? r.annualIrr : null,
        margem: r.vgvTotal > 0 ? (lucro / r.vgvTotal) * 100 : null,
        roi: ind.margemSobreCusto == null ? null : ind.margemSobreCusto * 100,
        lucro,
        payback: ind.semExposicao ? 0 : ind.paybackSimplesMes,
        exposicao: exposicaoDe(r),
        retornoCapital: ind.retornoSobreCapital == null ? null : ind.retornoSobreCapital * 100,
        multiplo: ind.multiploDoCapital,
    };
}

/**
 * Folga até o alvo, positiva no lado bom (indicador ≥ alvo; payback ≤ alvo). A TIR sai do VPL descontado ao alvo.
 * Sem VGV a margem não existe: −∞ (nunca "chega").
 */
function folga(indicador: IndicadorAlvo, alvo: number, study: ImovibStudy, options: ImovibMathOptions): number {
    if (indicador === 'tir') return computeImovibMath({ ...study, discount_rate: alvo }, { ...options, semTir: true }).vpl;
    const r = computeImovibMath(study, { ...options, semTir: true });
    switch (indicador) {
        case 'vgv': return r.vgvTotal - alvo;
        case 'vpl': return r.vpl - alvo;
        case 'lucro': return lucroDe(r) - alvo;
        case 'margem': return r.vgvTotal > 0 ? (lucroDe(r) / r.vgvTotal) * 100 - alvo : -Infinity;
        case 'roi': return custoDe(r) > 0 ? (lucroDe(r) / custoDe(r)) * 100 - alvo : -Infinity;
        case 'payback': {
            const p = paybackDe(r, tmaDe(study));
            return p == null ? -Infinity : alvo - p;
        }
        case 'exposicao': return alvo - exposicaoDe(r);
        // Sem exposição (o caixa nunca fica negativo) o retorno é ilimitado: bom se houver lucro.
        case 'retorno_capital': return r.maxExposure < 0 ? (lucroDe(r) / -r.maxExposure) * 100 - alvo : lucroDe(r) >= 0 ? Infinity : -Infinity;
        case 'multiplo': {
            const m = calcularIndicadores(r, tmaDe(study)).multiploDoCapital;
            return m != null ? m - alvo : lucroDe(r) > 0 ? Infinity : -Infinity;
        }
    }
}

/** Fronteira entre `ruim` (g < 0) e `bom` (g ≥ 0) por bissecção; devolve o ponto do lado BOM. */
function fronteira(g: (d: number) => number, ruim: number, bom: number, inteira: boolean): number {
    let a = ruim, b = bom;
    const tolerancia = inteira ? 1 : Math.max(1e-3, Math.abs(bom - ruim) * 1e-4);
    for (let i = 0; i < 60 && Math.abs(b - a) > tolerancia; i++) {
        const meio = inteira ? Math.round((a + b) / 2) : (a + b) / 2;
        if (meio === a || meio === b) break;
        if (g(meio) >= 0) b = meio; else a = meio;
    }
    return b;
}

/**
 * Menor mudança (em módulo) da alavanca que deixa o indicador no lado bom do alvo. Se o estudo já está no lado
 * bom, é a maior piora que ele aguenta antes de sair (a fronteira mais perto de zero, nos dois sentidos).
 * null = nenhum ponto da faixa chega; `melhor` = o ponto da faixa que mais se aproxima.
 */
export function resolverAlavanca(study: ImovibStudy, indicador: IndicadorAlvo, alvo: number, alavanca: Alavanca): { delta: number | null; melhor: number; inerte: boolean } {
    const def = ALAVANCAS[alavanca];
    const { min, max } = def.faixa(study);
    const g = (d: number) => { const x = def.aplicar(study, d); return folga(indicador, alvo, x.study, x.options); };
    // Pontos da varredura: inteiros na alavanca inteira (faixas de até ~60 meses), 24 trechos na contínua; o zero sempre.
    const passo = def.inteira ? Math.max(1, Math.ceil((max - min) / 60)) : (max - min) / 24;
    const pontos = new Set<number>([0]);
    for (let d = min; d <= max + 1e-9; d += passo) pontos.add(def.inteira ? Math.round(d) : d);
    pontos.add(max);
    const xs = [...pontos].filter(d => d >= min - 1e-9 && d <= max + 1e-9).sort((a, b) => a - b);
    const ys = xs.map(g);
    // A alavanca não mexe no indicador em nenhum ponto da faixa (juros sem financiamento, faixa vazia).
    const inerte = ys.every(y => y === ys[0] || Math.abs(y - ys[0]) <= 1e-9 * Math.max(1, Math.abs(ys[0])));

    let melhorDelta: number | null = null;
    for (let i = 0; i < xs.length - 1; i++) {
        const [xa, xb, ya, yb] = [xs[i], xs[i + 1], ys[i], ys[i + 1]];
        if ((ya >= 0) === (yb >= 0)) continue;
        const d = ya >= 0 ? fronteira(g, xb, xa, def.inteira) : fronteira(g, xa, xb, def.inteira);
        if (melhorDelta == null || Math.abs(d) < Math.abs(melhorDelta)) melhorDelta = d;
    }
    // Toda a faixa no lado bom (o alvo já está garantido em qualquer ponto): a menor mudança é nenhuma.
    if (melhorDelta == null && ys.every(y => y >= 0)) melhorDelta = 0;
    // Sem solução: o ponto que mais se aproxima; no empate (payback parado em degrau), a MENOR mudança — se a alavanca
    // não move o indicador, o mais perto é ficar como está (o texto diz a faixa inteira que foi tentada).
    // Na TIR, o "mais perto" se mede pela TIR de verdade: com o fluxo trocando de sinal mais de uma vez (mensais altas),
    // o VPL descontado ao alvo melhora enquanto a TIR piora — conta cara, só quando não há solução.
    const notas = melhorDelta == null && indicador === 'tir'
        ? xs.map(d => { const x = def.aplicar(study, d); const t = computeImovibMath(x.study, x.options).annualIrr; return Number.isFinite(t) ? t : -Infinity; })
        : ys;
    const iMelhor = notas.reduce((m, y, i) => (y > notas[m] || (y === notas[m] && Math.abs(xs[i]) < Math.abs(xs[m])) ? i : m), 0);
    return { delta: melhorDelta, melhor: xs[iMelhor], inerte };
}

const brl = (x: number) => x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const mi = (x: number) => (Math.abs(x) >= 1e6 ? `R$ ${(x / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi` : brl(x));
const n1 = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const sinal = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '');

function textoDaMudanca(alavanca: Alavanca, d: number, limite = false): string {
    const u = ALAVANCAS[alavanca].unidade;
    // Mudança que arredonda para zero na tela ("−0%") é nenhuma (o limite de uma faixa, se for zero, é "0").
    if (u === 'meses' ? Math.round(d) === 0 : Math.abs(d) < 0.05) return limite ? `0 ${u}` : 'Nenhuma';
    if (u === 'meses') return `${sinal(d)}${Math.abs(d)} ${Math.abs(d) === 1 ? 'mês' : 'meses'}`;
    if (u === '%') return `${sinal(d)}${n1(Math.abs(d))}%`;
    return `${sinal(d)}${n1(Math.abs(d))} ${u}`;
}

/** O valor que a pessoa edita na tela de origem, hoje e com a mudança. */
function antesEDepois(alavanca: Alavanca, study: ImovibStudy, base: ImovibMathResult, d: number): { antes: string; depois: string } {
    switch (alavanca) {
        case 'preco': {
            // VGV simplificado: o que se edita é o preço médio por unidade.
            if (vgvSimplificadoAtivo(study)) {
                const p = study.revenue_simplified_unit_price!;
                return { antes: `${brl(p)} por unidade`, depois: `${brl(p * (1 + d / 100))} por unidade` };
            }
            const m2 = base.produto.vgvPorM2Privativo;
            return m2
                ? { antes: `${brl(m2)}/m²`, depois: `${brl(m2 * (1 + d / 100))}/m²` }
                : { antes: `VGV ${mi(base.vgvTotal)}`, depois: `VGV ${mi(base.vgvTotal * (1 + d / 100))}` };
        }
        case 'custo_obra': return { antes: mi(base.constCostTotal), depois: mi(base.constCostTotal * (1 + d / 100)) };
        case 'terreno': return { antes: mi(base.landCost), depois: mi(base.landCost * (1 + d / 100)) };
        case 'velocidade_vendas': { const m = num(study.sales_duration_months, D.sales_duration_months); return { antes: `${m} meses`, depois: `${Math.max(1, Math.round(m + d))} meses` }; }
        case 'prazo_obra': { const m = num(study.construction_duration_months, D.construction_duration_months); return { antes: `${m} meses`, depois: `${Math.max(1, Math.round(m + d))} meses` }; }
        case 'juros_financiamento': { const j = num(study.financing_rate_annual, D.financing_rate_annual); return { antes: `${n1(j)}% a.a.`, depois: `${n1(j + d)}% a.a.` }; }
        case 'financiamento': {
            const f = financiamentoAtual(study);
            return { antes: `${n1(f)}% da obra`, depois: `${n1(Math.max(0, f + d))}% da obra` };
        }
        case 'entrega_chaves': {
            const x = aplicarEntregaDasChaves(study, d).study;
            return {
                antes: `${n1(num(study.revenue_handover_percent, D.revenue_handover_percent))}% nas chaves`,
                depois: `${n1(x.revenue_handover_percent!)}% nas chaves (mensais ${n1(x.revenue_construction_percent!)}%)`,
            };
        }
    }
}

/** Mudança fora do que costuma ser realista: preço fora do mercado, custo longe do CUB, limite da faixa. */
function alertaDe(alavanca: Alavanca, d: number, base: ImovibMathResult, study: ImovibStudy, ref: ReferenciasDoAlvo): string | null {
    const L = LIMITES_DA_AUDITORIA;
    if (alavanca === 'preco' && ref.precoM2DoMercado && base.produto.vgvPorM2Privativo) {
        const pos = ((base.produto.vgvPorM2Privativo * (1 + d / 100)) / ref.precoM2DoMercado - 1) * 100;
        if (Math.abs(pos) > L.precoVersusComparaveisPct) return `O preço fica ${n1(Math.abs(pos))}% ${pos > 0 ? 'acima' : 'abaixo'} da média dos comparáveis (${brl(ref.precoM2DoMercado)}/m²).`;
    }
    if (alavanca === 'custo_obra' && ref.cubSugerido) {
        const custos = (study.blocks ?? []).map(b => b.construction_cost_sqm ?? 0).filter(c => c > 0);
        if (custos.length) {
            const medio = custos.reduce((a, b) => a + b, 0) / custos.length;
            const pos = ((medio * (1 + d / 100)) / ref.cubSugerido - 1) * 100;
            if (Math.abs(pos) > L.custoVersusCubPct) return `O custo/m² fica ${n1(Math.abs(pos))}% ${pos > 0 ? 'acima' : 'abaixo'} do CUB + acréscimo (${brl(ref.cubSugerido)}/m²).`;
        }
    }
    const { min, max } = ALAVANCAS[alavanca].faixa(study);
    const largura = max - min;
    if (largura > 0 && (d - min < largura * 0.05 || max - d < largura * 0.05) && d !== 0) return 'No limite do que o teste de estresse considera.';
    return null;
}

/**
 * Uma linha por alavanca que mexe no indicador, da que pede menos esforço (fração da faixa) à que pede mais; as
 * sem solução por último. Calcular só ao pedir (na tela, no botão): cada alavanca roda o motor dezenas de vezes.
 */
export function sugestoesParaAlvo(study: ImovibStudy, indicador: IndicadorAlvo, alvo: number, ref: ReferenciasDoAlvo = {}): SugestaoDoAlvo[] {
    const base = computeImovibMath(study, { semTir: true });
    const linhas = ALAVANCAS_DO_INDICADOR[indicador].flatMap((alavanca): SugestaoDoAlvo[] => {
        const def = ALAVANCAS[alavanca];
        const { delta, melhor, inerte } = resolverAlavanca(study, indicador, alvo, alavanca);
        if (inerte) return [];
        const d = delta ?? melhor;
        const x = def.aplicar(study, d);
        const { min, max } = def.faixa(study);
        const { antes, depois } = antesEDepois(alavanca, study, base, d);
        return [{
            alavanca,
            rotulo: ROTULO_DA_ALAVANCA[alavanca],
            delta,
            // Sem solução: diz a faixa inteira que foi tentada; o "depois" e os indicadores são do ponto mais perto.
            textoDaMudanca: delta == null ? `Não chega lá entre ${textoDaMudanca(alavanca, min, true)} e ${textoDaMudanca(alavanca, max, true)}` : textoDaMudanca(alavanca, delta),
            antes,
            depois: delta == null ? `${depois} (o mais perto)` : depois,
            indicadores: indicadoresDoAlvo(x.study, x.options),
            // Sem mudança, o alerta só repetiria o estado de hoje (a Auditoria já aponta).
            alerta: delta == null || textoDaMudanca(alavanca, delta) === 'Nenhuma' ? null : alertaDe(alavanca, delta, base, study, ref),
            esforco: delta == null ? Infinity : max > min ? Math.abs(delta) / (max - min) : 0,
            onde: def.onde,
        }];
    });
    return linhas.sort((a, b) => a.esforco - b.esforco);
}

/** O valor de hoje do indicador (ponto de partida do campo do alvo). */
export function valorAtualDoIndicador(study: ImovibStudy, indicador: IndicadorAlvo): number | null {
    const i = indicadoresDoAlvo(study);
    const valor: Record<IndicadorAlvo, number | null> = {
        vgv: i.vgv, vpl: i.vpl, tir: i.tir, margem: i.margem, roi: i.roi, lucro: i.lucro, payback: i.payback,
        exposicao: i.exposicao, retorno_capital: i.retornoCapital, multiplo: i.multiplo,
    };
    return valor[indicador];
}
