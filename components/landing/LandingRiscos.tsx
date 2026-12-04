import React from 'react';
import type { ImovibRisk } from '../../types/imovib';
import { nivelDoRiscoDoEstudo, rotuloDaCategoria, severidade } from '../../constants/imovibRiscos';

const NIVEL: Record<string, string> = { baixo: 'baixo', medio: 'médio', alto: 'alto', critico: 'crítico' };

/**
 * Os riscos da versão publicada — o banco já tirou os "Só uso interno" — do mais severo ao menos (a mesma ordem do
 * portal, `severidade` de constants/imovibRiscos), cada um com o que se faz a respeito. Nenhum, a seção não existe.
 */
const LandingRiscos: React.FC<{ riscos: ImovibRisk[] | undefined }> = ({ riscos }) => {
    const lista = [...(riscos ?? [])].sort((a, b) => severidade(b) - severidade(a));
    if (!lista.length) return null;
    return (
        <section aria-label="Riscos" className="bg-[color:var(--landing-fundo-2)]">
            <div className="mx-auto max-w-6xl px-6 py-24 sm:px-10 sm:py-32">
                <h2 className="landing-serifa text-4xl sm:text-5xl">Riscos e como tratamos</h2>
                <ol className="mt-12 border-t border-[color:var(--landing-linha)]">
                    {lista.map(r => (
                        <li key={r.id} className="grid gap-3 border-b border-[color:var(--landing-linha)] py-8 lg:grid-cols-[2fr_3fr] lg:gap-10">
                            <div>
                                <p className="text-sm text-[color:var(--landing-texto-2)]">
                                    {rotuloDaCategoria(r.category)} · risco {NIVEL[nivelDoRiscoDoEstudo(r)] ?? ''}
                                </p>
                                <p className="landing-serifa mt-2 text-2xl leading-snug">{r.description}</p>
                            </div>
                            {r.mitigation?.trim() && (
                                <p className="max-w-[65ch] leading-relaxed text-[color:var(--landing-texto-2)] lg:pt-7">{r.mitigation}</p>
                            )}
                        </li>
                    ))}
                </ol>
            </div>
        </section>
    );
};

export default LandingRiscos;
