/**
 * Parecer da IA sobre a Auditoria do estudo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 2). Puro.
 *
 * A IA NÃO lê o estudo cru: recebe só o que está aqui — identificação, premissas-chave, indicadores e os achados das
 * regras (utils/imovibAuditoria.ts). A `assinatura` é o SHA-256 desse mesmo JSON: a Edge grava a do que leu, e a tela
 * compara com a de agora para dizer "o estudo mudou desde este parecer". Os dois lados fazem `JSON.stringify` do mesmo
 * objeto (a Edge do que recebeu, na mesma ordem de chaves).
 * Testes: __tests__/imovibParecerIa.test.ts.
 */
import type { ImovibStudy } from '../types';
import type { ImovibMathResult } from './imovibMotor';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import { calcularIndicadores } from './imovibIndicadores';
import { memorialDePremissas } from './imovibMemorial';
import { ROTULO_DA_GRAVIDADE, ROTULO_DO_TIPO, type AchadoDaAuditoria } from './imovibAuditoria';

export interface EntradaDoParecer {
    estudo: { nome: string; segmento: string | null; subclassificacao: string | null; fase: string | null };
    indicadores: Record<string, number | null>;
    premissas: { premissa: string; valor: string; padrao: boolean }[];
    achados: { gravidade: string; tipo: string; titulo: string; detalhe?: string; valor?: string; referencia?: string }[];
}

/** O que a IA devolve e o estudo guarda (imovib_studies.auditoria_ia). */
export interface ParecerDaIa {
    texto: string;
    pontos: { titulo: string; detalhe: string; prioridade: 'alta' | 'media' | 'baixa' }[];
    /** Leituras da própria IA, fora das regras — a tela marca como "observação da IA". */
    observacoes: string[];
    gerado_em: string;
    gerado_por: string;
    gerado_por_nome: string | null;
    modelo: string;
    assinatura: string;
}

/** Premissas que a IA recebe (as que mais pesam no resultado). */
const PREMISSAS: (keyof ImovibStudy)[] = [
    'land_cost', 'sales_start_month', 'sales_duration_months', 'construction_start_month', 'construction_duration_months',
    'sales_curve_type', 'revenue_downpayment_percent', 'revenue_construction_percent', 'revenue_intermediate_percent',
    'revenue_handover_percent', 'revenue_post_handover_percent', 'discount_rate', 'inflation_rate', 'tax_regime',
    'brokerage_fee', 'cancellation_rate_percent', 'default_rate_percent', 'funding_debt_percent', 'financing_rate_annual',
    'swap_physical_percent', 'swap_financial_percent',
];

const arred = (x: number | null | undefined, casas = 2) =>
    x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** casas) / 10 ** casas;

export function entradaDoParecer(study: ImovibStudy, math: ImovibMathResult, achados: readonly AchadoDaAuditoria[]): EntradaDoParecer {
    const tma = study.discount_rate ?? IMOVIB_DEFAULTS.discount_rate;
    const ind = calcularIndicadores(math, tma);
    const memorial = new Map(memorialDePremissas(study).map(l => [l.campo, l]));
    return {
        estudo: {
            nome: study.name,
            segmento: study.segment ?? null,
            subclassificacao: study.sub_classification ?? null,
            fase: study.phase ?? null,
        },
        indicadores: {
            vgv: arred(math.vgvTotal, 0),
            vgv_liquido: arred(math.netVgvTotal, 0),
            custo_de_obra: arred(math.constCostTotal, 0),
            terreno: arred(math.landCost, 0),
            vpl: arred(math.vpl, 0),
            tir_anual_pct: arred(math.annualIrr),
            tma_anual_pct: arred(tma),
            lucro_liquido: arred(ind.lucroLiquido, 0),
            margem_liquida_sobre_vgv_pct: ind.margemLiquidaSobreVgv == null ? null : arred(ind.margemLiquidaSobreVgv * 100),
            custo_total: arred(ind.custoTotal, 0),
            roi_lucro_sobre_custo_total_pct: ind.margemSobreCusto == null ? null : arred(ind.margemSobreCusto * 100),
            retorno_sobre_capital_pct: ind.retornoSobreCapital == null ? null : arred(ind.retornoSobreCapital * 100),
            indice_de_lucratividade: arred(ind.indiceDeLucratividade),
            exposicao_maxima: arred(Math.max(0, -math.maxExposure), 0),
            mes_da_exposicao_maxima: ind.mesDaExposicaoMaxima,
            payback_mes: ind.paybackSimplesMes,
            duracao_meses: math.duration,
            multiplo_do_capital: arred(ind.multiploDoCapital),
            estoque_nao_vendido_pct: arred(math.estoqueNaoVendidoPct * 100),
        },
        premissas: PREMISSAS.flatMap(c => {
            const l = memorial.get(c);
            if (!l) return [];
            const valor = l.valor == null ? '—' : typeof l.valor === 'number' ? `${l.valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${l.unidade ? ` ${l.unidade}` : ''}` : String(l.valor);
            return [{ premissa: l.premissa, valor, padrao: l.ehPadrao }];
        }),
        achados: achados.map(a => ({
            gravidade: ROTULO_DA_GRAVIDADE[a.gravidade],
            tipo: ROTULO_DO_TIPO[a.tipo],
            titulo: a.titulo,
            ...(a.detalhe ? { detalhe: a.detalhe } : {}),
            ...(a.valor ? { valor: a.valor } : {}),
            ...(a.referencia ? { referencia: a.referencia } : {}),
        })),
    };
}

/** SHA-256 (hex) do JSON da entrada — a mesma conta da Edge imovib-auditoria-ia. */
export async function assinaturaDaEntrada(entrada: EntradaDoParecer): Promise<string> {
    const bytes = new TextEncoder().encode(JSON.stringify(entrada));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
