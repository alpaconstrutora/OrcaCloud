import React from 'react';
import type { MarcoDoEstudo } from '../../utils/imovibCronograma';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** 'AAAA-MM' → "jan/2027"; sem data, "mês N". */
const quando = (m: MarcoDoEstudo) => {
    const d = m.data?.match(/^(\d{4})-(\d{2})/);
    const mes = d ? Number(d[2]) : 0;
    return d && mes >= 1 && mes <= 12 ? `${MESES[mes - 1]}/${d[1]}` : `mês ${m.mes}`;
};

/** Os marcos da versão publicada que têm mês, em ordem. Nenhum, a seção não existe. */
const LandingCronograma: React.FC<{ marcos: MarcoDoEstudo[] | undefined }> = ({ marcos }) => {
    const lista = (marcos ?? []).filter(m => m.mes != null).sort((a, b) => a.mes! - b.mes!);
    if (!lista.length) return null;
    return (
        <section aria-label="Cronograma" className="mx-auto max-w-6xl px-6 py-24 sm:px-10 sm:py-32">
            <h2 className="landing-serifa text-4xl sm:text-5xl">Cronograma</h2>
            <ol className="mt-12 border-l border-[color:var(--landing-linha)]">
                {lista.map(m => (
                    <li key={m.id} className="relative pb-10 pl-8 last:pb-0">
                        <span aria-hidden="true" className="absolute -left-[5px] top-2 h-[9px] w-[9px] rounded-full bg-[color:var(--landing-ouro)]" />
                        <p className="landing-numero text-sm text-[color:var(--landing-ouro)]">{quando(m)}</p>
                        <p className="landing-serifa mt-1 text-2xl">{m.rotulo}</p>
                    </li>
                ))}
            </ol>
        </section>
    );
};

export default LandingCronograma;
