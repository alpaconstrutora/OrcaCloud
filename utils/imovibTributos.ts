import type { ImovibStudy } from '../types';
import { HIPOTESES_TRIBUTARIAS } from '../constants/imovibDefaults';

/**
 * Tributos por regime (item 6.1 do plano
 * docs/planos/2026-11-11-imovib-viabilidade-de-excelencia.md, decisão D4). Puro;
 * o motor (utils/imovibMotor.ts) põe o resultado na linha `impostos`.
 * Testes: __tests__/imovibTributos.test.ts.
 *
 * Lucro real é ESTIMATIVA (a tela diz isso): PIS/Cofins sobre a receita menos o
 * crédito sobre o custo, com o crédito que sobra passando para os meses
 * seguintes; IRPJ/CSLL sobre o lucro de cada ano do estudo (blocos de 12 meses:
 * receita − custo − deduções − PIS/Cofins), pago no último mês do ano. O prejuízo
 * acumulado compensa o lucro dos anos seguintes SEM limite (decisão do usuário de
 * 11/11/2026, na revisão da Fase 6: sem compensação, o imposto passava do lucro
 * do projeto, porque na incorporação o custo vem antes da receita).
 */

export type RegimeTributarioDoEstudo = 'manual' | 'ret' | 'ret_his' | 'presumido' | 'real';

export const ROTULO_DO_REGIME: Record<RegimeTributarioDoEstudo, string> = {
    manual: 'Manual (rubricas de imposto ou Dinâmica)',
    ret: 'RET (patrimônio de afetação)',
    ret_his: 'RET de interesse social',
    presumido: 'Lucro presumido',
    real: 'Lucro real (estimativa)',
};

export type HipotesesTributarias = { -readonly [K in keyof typeof HIPOTESES_TRIBUTARIAS]: number };

/** As alíquotas que o estudo informou (`tax_hypotheses`) sobre os padrões. */
export function hipotesesDoEstudo(study: Pick<ImovibStudy, 'tax_hypotheses'>): HipotesesTributarias {
    const h = { ...HIPOTESES_TRIBUTARIAS } as HipotesesTributarias;
    const doEstudo = study.tax_hypotheses ?? {};
    (Object.keys(h) as (keyof HipotesesTributarias)[]).forEach(k => {
        const v = Number(doEstudo[k]);
        if (doEstudo[k] != null && Number.isFinite(v) && v >= 0) h[k] = v;
    });
    return h;
}

/**
 * Isenção do adicional de IRPJ por trimestre: 10% sobre os primeiros R$ 60 mil de base presumida (Lei 9.249/95,
 * art. 3º, §1º; apuração trimestral, Lei 9.430/96, art. 1º) = R$ 6.000.
 */
export const ISENCAO_DO_ADICIONAL_POR_TRIMESTRE = 6_000;

/**
 * Lucro presumido: a alíquota cheia sobre a receita, menos a isenção do adicional de IRPJ em cada trimestre do
 * estudo (blocos de 3 meses a partir do mês 1 — o estudo não tem calendário fiscal). A isenção é repartida entre os
 * meses do trimestre pela receita, para nenhum mês ficar negativo. Antes o adicional saía sobre toda a receita
 * (auditoria de 03/12/2026: até R$ 24 mil por ano a mais, pesando em trimestres de receita baixa).
 */
function presumido(receitaPorMes: number[], h: HipotesesTributarias): number[] {
    const n = receitaPorMes.length;
    const imposto = receitaPorMes.map(r => (Math.max(0, r) * h.presumidoPct) / 100);
    const adicionalPct = Math.min(h.presumidoAdicionalPct, h.presumidoPct);
    if (!(adicionalPct > 0)) return imposto;
    for (let ini = 0; ini < n; ini += 3) {
        const fim = Math.min(n, ini + 3);
        let receita = 0;
        for (let i = ini; i < fim; i++) receita += Math.max(0, receitaPorMes[i]);
        if (!(receita > 0)) continue;
        const isento = Math.min((receita * adicionalPct) / 100, ISENCAO_DO_ADICIONAL_POR_TRIMESTRE);
        for (let i = ini; i < fim; i++) imposto[i] -= isento * (Math.max(0, receitaPorMes[i]) / receita);
    }
    return imposto;
}

/**
 * Imposto de cada mês (≥ 0, índice 0 = mês 1). `custoPorMes` e `deducoesPorMes`
 * (corretagem, outras deduções, devolução de distrato; ≥ 0) só valem no lucro real.
 */
export function impostoPorMes(
    regime: Exclude<RegimeTributarioDoEstudo, 'manual'>,
    receitaPorMes: number[],
    custoPorMes: number[],
    h: HipotesesTributarias,
    deducoesPorMes: number[] = [],
    /** Juros do mês (lucro real): abatem o IRPJ/CSLL — despesa financeira, RIR/2018 art. 311 —, sem crédito de PIS/Cofins. */
    despesaFinanceiraPorMes: number[] = [],
): number[] {
    const n = receitaPorMes.length;
    const pct = (x: number) => x / 100;
    if (regime === 'ret') return receitaPorMes.map(r => Math.max(0, r) * pct(h.retPct));
    if (regime === 'ret_his') return receitaPorMes.map(r => Math.max(0, r) * pct(h.retHisPct));
    if (regime === 'presumido') return presumido(receitaPorMes, h);

    // Lucro real (estimativa).
    const imposto = new Array<number>(n).fill(0);
    let credito = 0;
    for (let i = 0; i < n; i++) {
        credito += Math.max(0, custoPorMes[i] ?? 0) * pct(h.realCreditoSobreCustoPct);
        const debito = Math.max(0, receitaPorMes[i]) * pct(h.realPisCofinsPct);
        const usado = Math.min(debito, credito);
        credito -= usado;
        imposto[i] = debito - usado;
    }
    let prejuizo = 0;
    for (let ini = 0; ini < n; ini += 12) {
        const fim = Math.min(n, ini + 12) - 1;
        let lucro = 0;
        for (let i = ini; i <= fim; i++) lucro += (receitaPorMes[i] ?? 0) - (custoPorMes[i] ?? 0) - (deducoesPorMes[i] ?? 0) - (despesaFinanceiraPorMes[i] ?? 0) - imposto[i];
        if (lucro <= 0) { prejuizo -= lucro; continue; }
        const compensado = Math.min(prejuizo, lucro);
        prejuizo -= compensado;
        imposto[fim] += (lucro - compensado) * pct(h.realIrCsPct);
    }
    return imposto;
}
