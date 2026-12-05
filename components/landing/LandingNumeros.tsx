import React from 'react';
import type { VersaoDaLanding } from '../../services/landingDaOportunidadeService';
import { reguaDosIndicadores } from '../../utils/imovibCalculoDaVersao';
import { fmtBRL, fmtPct } from '../../utils/format';

/**
 * Os números da versão publicada, com a mesma régua do Portal e do Resumo do Imovib (VPL/TIR contra a taxa mínima,
 * margem contra a faixa usual, payback "mês X de Y"). Nada é recalculado aqui.
 */
const LandingNumeros: React.FC<{ versao: VersaoDaLanding }> = ({ versao }) => {
    const ind = versao.calculo?.indicadores;
    if (!ind) return null;
    const meses = versao.calculo?.graficos?.curvaS?.length ?? 0;
    const regua = reguaDosIndicadores(ind, meses);
    const tir = ind.tirAnual != null && Number.isFinite(ind.tirAnual) ? `${fmtPct(ind.tirAnual)} a.a.` : '—';

    const linhas: { rotulo: string; valor: string; nota?: string }[] = [
        { rotulo: 'VGV', valor: fmtBRL(ind.vgv), nota: 'valor geral de vendas' },
        { rotulo: 'Lucro líquido', valor: fmtBRL(ind.lucroLiquido) },
        { rotulo: 'TIR', valor: tir, nota: regua.tir.texto },
        { rotulo: 'VPL', valor: fmtBRL(ind.vpl), nota: regua.vpl.texto },
        { rotulo: 'Margem líquida', valor: ind.margemLiquidaPct != null ? fmtPct(ind.margemLiquidaPct) : '—', nota: regua.margem.texto },
        { rotulo: 'Payback', valor: regua.payback, nota: 'quando o caixa volta ao positivo' },
    ];

    return (
        <section aria-label="Os números" className="bg-[color:var(--landing-fundo-2)]">
            <div className="mx-auto max-w-6xl px-6 py-24 sm:px-10 sm:py-32">
                <h2 className="landing-serifa text-4xl sm:text-5xl">Os números</h2>
                <p className="mt-4 max-w-2xl text-[color:var(--landing-texto-2)]">Da versão publicada do estudo de viabilidade ({versao.versao.label}).</p>
                <dl className="mt-14 grid border-t border-[color:var(--landing-linha)] sm:grid-cols-2 lg:grid-cols-3">
                    {linhas.map(l => (
                        <div key={l.rotulo} className="border-b border-[color:var(--landing-linha)] py-8 sm:pr-10">
                            <dt className="text-sm text-[color:var(--landing-texto-2)]">{l.rotulo}</dt>
                            <dd className="landing-serifa landing-numero mt-2 text-4xl sm:text-[2.75rem]">{l.valor}</dd>
                            {l.nota && <dd className="mt-3 text-sm leading-snug text-[color:var(--landing-texto-2)]">{l.nota}</dd>}
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
};

export default LandingNumeros;
