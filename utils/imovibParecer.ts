/**
 * Parecer e critérios (item 10.3 do plano
 * docs/planos/2026-11-11-imovib-viabilidade-de-excelencia.md). Quatro critérios com
 * o valor do estudo, o mínimo (editável no estudo; vazio = padrão) e se atende.
 * Valor que não existe (TIR sem troca de sinal, margem sem VGV) e critério sem
 * mínimo (exposição) dão `atende` nulo — "não dá para dizer", nunca "não atende".
 * O parecer em si é de uma pessoa: o sistema não o escolhe.
 * Testes: __tests__/imovibParecer.test.ts.
 */
import type { ImovibStudy } from '../types';
import { fluxoSemTirAtinge, type ImovibMathResult } from './imovibMotor';
import type { IndicadoresDoEstudo } from './imovibIndicadores';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';

export interface CriterioDoParecer {
    id: 'tir_acima_da_tma' | 'margem_minima' | 'exposicao_maxima' | 'vpl_positivo';
    rotulo: string;
    valor: number | null;
    minimo: number | null;
    unidade: '% a.a.' | '%' | 'R$';
    atende: boolean | null;
}

export type Parecer = NonNullable<ImovibStudy['recommendation']>;

export const ROTULO_DO_PARECER: Record<Parecer, string> = {
    aprovar: 'Aprovar',
    aprovar_com_condicoes: 'Aprovar com condições',
    renegociar: 'Renegociar',
    reprovar: 'Reprovar',
};

const finito = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : x);
const compara = (valor: number | null, minimo: number | null, ok: (v: number, m: number) => boolean) =>
    valor == null || minimo == null ? null : ok(valor, minimo);

/**
 * Sem TIR, o VPL à taxa mínima ainda responde: sem raiz, ele tem o mesmo sinal a
 * qualquer taxa (só saída nunca recupera; sem exposição é retorno sem capital; fluxo
 * misto sem raiz também — antes ficava "sem como avaliar"). Auditoria de 03/12/2026.
 */
const tirDeUmLadoSo = (r: ImovibMathResult, minimoTir: number): boolean | null =>
    fluxoSemTirAtinge(r.monthlyFlows.map(f => f.net), minimoTir);

export function criteriosDoParecer(study: ImovibStudy, r: ImovibMathResult, ind: IndicadoresDoEstudo): CriterioDoParecer[] {
    const tma = study.discount_rate ?? IMOVIB_DEFAULTS.discount_rate;
    const tir = finito(r.annualIrr);
    const minimoTir = tma + (study.hurdle_irr_spread ?? IMOVIB_DEFAULTS.hurdle_irr_spread);
    const margem = ind.margemLiquidaSobreVgv == null ? null : ind.margemLiquidaSobreVgv * 100;
    const minimoMargem = study.hurdle_margin_percent ?? IMOVIB_DEFAULTS.hurdle_margin_percent;
    const exposicao = Math.max(0, -r.maxExposure);
    // O Resumo mostrava a exposição negativa, e quem digitava o limite assim reprovava
    // sempre (o "Calcular pelo alvo" já usava o módulo). Auditoria de 03/12/2026.
    const limiteExposicao = study.hurdle_max_exposure == null ? null : Math.abs(study.hurdle_max_exposure);
    return [
        { id: 'tir_acima_da_tma', rotulo: 'TIR acima da TMA', valor: tir, minimo: minimoTir, unidade: '% a.a.', atende: tir != null ? tir >= minimoTir : tirDeUmLadoSo(r, minimoTir) },
        { id: 'margem_minima', rotulo: 'Margem líquida sobre o VGV', valor: margem, minimo: minimoMargem, unidade: '%', atende: compara(margem, minimoMargem, (v, m) => v >= m) },
        { id: 'exposicao_maxima', rotulo: 'Exposição máxima de caixa', valor: exposicao, minimo: limiteExposicao, unidade: 'R$', atende: compara(exposicao, limiteExposicao, (v, m) => v <= m) },
        { id: 'vpl_positivo', rotulo: 'VPL positivo', valor: finito(r.vpl), minimo: 0, unidade: 'R$', atende: compara(finito(r.vpl), 0, (v) => v > 0) },
    ];
}
