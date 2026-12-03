import React, { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { NumerosDaVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import MoneyCentsInput from '../ui/MoneyCentsInput';
import { calendarioDeAportes, type MesDaCurva } from '../../utils/calendarioDeAportes';
import { textoDaDistribuicao } from '../../utils/imovibDistribuicao';

const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
const fmtPct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const fmtBRLCentavos = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

/**
 * Quanto um aporte renderia NAS PREMISSAS DA VERSÃO congelada do Imovib (plano
 * docs/planos/2026-11-21-imovib-oportunidades-consolidacao.md, item 2.4).
 *
 * Antes: sem dado, mostrava custo R$ 58 mi, VGV R$ 92 mi, TIR 18,4%, ROI 62% e CDI 10,5% fixos — números
 * inventados na aba pública. Agora:
 *  - participação = aporte ÷ capital que o projeto exige (exposição máxima da versão);
 *  - retorno = aporte × lucro ÷ exposição (o "retorno sobre o capital" do Imovib);
 *  - régua = a TMA do estudo, pelo VPL: aporte × VPL ÷ exposição = quanto o aporte rende ACIMA da TMA, a valor
 *    presente. Até 28/11/2026 a régua era "o aporte à TMA pelo prazo inteiro", que supõe o capital parado os 36
 *    meses — no Garden (TIR 19% a.a., TMA 12%, VPL +R$ 707 mil) mostrava o projeto PERDENDO para a TMA
 *    (R$ 39 mil × R$ 40 mil por R$ 100 mil), porque a exposição só chega ao máximo no mês 28;
 *  - sem versão, sem exposição ou sem lucro: o simulador não aparece (`podeSimular`).
 * Puro na conta (`simular`), testado em __tests__/components/InvestmentSimulator.test.tsx.
 */
export const podeSimular = (n: NumerosDaVitrine) =>
    n.comVersao && (n.exposicao_maxima ?? 0) > 0 && n.lucro_liquido != null;

export function simular(aporte: number, n: NumerosDaVitrine) {
    const exposicao = n.exposicao_maxima ?? 0;
    const lucro = n.lucro_liquido ?? 0;
    // Fase 4: a participação é sobre a META da captação (fontes de investidor do estudo, senão a exposição).
    const base = n.captacaoReal?.meta ?? exposicao;
    const participacaoPct = base > 0 ? (aporte / base) * 100 : 0;
    const retorno = exposicao > 0 ? aporte * (lucro / exposicao) : 0;
    // Mesma proporção do lucro: a parte do aporte no VPL do incorporador, depois do financiamento (VPL > 0 ⇔ TIR acima da TMA).
    const acimaDaTma = n.tma != null && n.vpl != null && exposicao > 0 ? aporte * (n.vpl / exposicao) : null;
    return { participacaoPct, retorno, acimaDaTma };
}

export const InvestmentSimulator: React.FC<{
    numeros: NumerosDaVitrine;
    ticketMinimo?: number | null;
    versao?: string | null;
    /** Caixa acumulado da versão — calendário de aportes (plano 2026-11-29-portal-investidor-calendario-de-aportes). */
    curva?: MesDaCurva[] | null;
}> = ({ numeros, ticketMinimo, versao, curva }) => {
    const [aporte, setAporte] = useState<number>(ticketMinimo && ticketMinimo > 0 ? ticketMinimo : 100_000);
    if (!podeSimular(numeros)) return null;
    const r = simular(aporte, numeros);
    // Decisão do usuário (29/11/2026): "Seguir a curva" — a parte do aporte no capital novo de cada mês.
    const parcelas = calendarioDeAportes(curva, numeros.exposicao_maxima, aporte);
    const totalDasParcelas = parcelas.reduce((a, p) => a + p.valor, 0);
    const abaixoDoTicket = !!ticketMinimo && aporte < ticketMinimo;

    return (
        <section className="bg-white rounded-[10px] border border-gray-100 p-6 shadow-sm space-y-5" aria-labelledby="simulador-titulo">
            <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-indigo-600" />
                <h3 id="simulador-titulo" className="text-lg font-semibold text-gray-900">Simulador de aporte</h3>
            </div>
            <div className="max-w-xs space-y-1.5">
                <label htmlFor="simulador-aporte" className="block text-xs font-semibold text-slate-500">Valor do aporte (R$)</label>
                <MoneyCentsInput id="simulador-aporte" value={aporte} onChange={v => setAporte(Number(v) || 0)}
                    className="w-full px-3 h-9 border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white enabled:hover:border-gray-400" />
                {abaixoDoTicket && <p className="text-xs text-amber-700">Abaixo do ticket mínimo de {fmtBRL(ticketMinimo!)}.</p>}
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div className="rounded-[10px] bg-slate-50 border border-slate-100 p-4">
                    <dt className="text-xs text-slate-500">Participação na captação</dt>
                    <dd className="text-lg font-semibold text-slate-900 mt-1">{fmtPct(r.participacaoPct)}</dd>
                </div>
                <div className="rounded-[10px] bg-slate-50 border border-slate-100 p-4">
                    <dt className="text-xs text-slate-500">Lucro estimado sobre o aporte</dt>
                    <dd className="text-lg font-semibold text-emerald-700 mt-1">{fmtBRL(r.retorno)}</dd>
                </div>
                <div className="rounded-[10px] bg-slate-50 border border-slate-100 p-4">
                    <dt className="text-xs text-slate-500">
                        {r.acimaDaTma != null && r.acimaDaTma < 0 ? 'Abaixo' : 'Acima'} da taxa mínima{numeros.tma != null ? ` de ${fmtPct(numeros.tma)} a.a.` : ''}
                    </dt>
                    <dd className={`text-lg font-semibold mt-1 ${r.acimaDaTma != null && r.acimaDaTma < 0 ? 'text-red-700' : 'text-slate-900'}`}>
                        {r.acimaDaTma == null ? '—' : fmtBRL(Math.abs(r.acimaDaTma))}
                    </dd>
                    <p className="text-xs text-slate-500 mt-1">
                        A valor presente{numeros.tir_pct != null ? ` · TIR ${fmtPct(Math.round(numeros.tir_pct * 10) / 10)} a.a.` : ''}
                    </p>
                </div>
            </dl>
            {parcelas.length > 0 && (
                <details className="rounded-[10px] border border-slate-100">
                    <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-slate-700">Ver o calendário de aportes</summary>
                    <section aria-label="Calendário de aportes" className="px-4 pb-4 space-y-2">
                        <p className="text-xs text-slate-500">
                            Estimativa pela curva de caixa da versão publicada: em cada mês, a sua parte do capital novo que a obra exige.
                            As chamadas de capital de verdade seguem a SPE.
                        </p>
                        <div className="max-h-72 overflow-auto">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-white">
                                    <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                                        <th className="py-1.5 font-medium">Mês</th>
                                        <th className="py-1.5 font-medium text-right">Aporte</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {parcelas.map(p => (
                                        <tr key={p.mes} className="border-b border-slate-50">
                                            <td className="py-1.5 text-slate-700">{p.rotulo}</td>
                                            <td className="py-1.5 text-right tabular-nums text-slate-900">{fmtBRLCentavos(p.valor)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td className="pt-2 font-semibold text-slate-900">Total</td>
                                        <td className="pt-2 text-right tabular-nums font-semibold text-slate-900">{fmtBRLCentavos(totalDasParcelas)}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </section>
                </details>
            )}
            <p className="text-xs text-slate-500">
                Proporcional aos números {versao ? `da versão "${versao}"` : 'da versão publicada'} do estudo de viabilidade: lucro líquido
                {' '}{fmtBRL(numeros.lucro_liquido ?? 0)} sobre o capital máximo exigido de {fmtBRL(numeros.exposicao_maxima ?? 0)}.
                Simulação, não promessa de rentabilidade.
            </p>
            {/* Plano 2026-11-30-imovib-tipo-de-distribuicao: só a simples é calculada, e o simulador reparte na proporção do aporte. */}
            <p className="text-xs text-slate-500">{textoDaDistribuicao('simples')}</p>
        </section>
    );
};
