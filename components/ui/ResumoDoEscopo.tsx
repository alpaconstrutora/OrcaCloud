import React from 'react';

/**
 * Resumo numérico de um ESCOPO (a torre escolhida, o período…) em TEXTO, na mesma linha e DEPOIS do seletor
 * que o define — guia §19.1.1 (29/11/2026). Nasceu em Torres & Unidades: os `KpiCard` com borda ao lado das
 * abas e dos botões de escopo pareciam botões, e vinham antes do seletor (o número antes do controle).
 *
 * Valor `font-semibold tabular-nums` na cor semântica (tom 700, AA sobre branco), rótulo `text-gray-600`,
 * separador `·`. `complemento` (ex.: o total geral) fecha a linha em `text-gray-500`; `aviso` sai em âmbar.
 */
export interface ItemDoResumo {
    valor: string;
    rotulo: string;
    /** Classe de cor do valor, por extenso (o JIT não enxerga classe montada). Padrão: `text-gray-900`. */
    cor?: string;
    /** O que o número é — vira `title`. */
    titulo?: string;
}

interface Props {
    itens: ItemDoResumo[];
    /** Texto em âmbar logo depois dos itens — algo que pede atenção (ex.: "faltam 880 m² do rateio"). */
    aviso?: React.ReactNode;
    /** Fecha a linha em cinza — o total do qual o escopo é parte (ex.: "de 41 unidades no total"). */
    complemento?: React.ReactNode;
    complementoTitulo?: string;
    'data-testid'?: string;
}

export function ResumoDoEscopo({ itens, aviso, complemento, complementoTitulo, 'data-testid': testId }: Props) {
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid={testId}>
            {itens.map((it, i) => (
                <React.Fragment key={it.rotulo}>
                    {i > 0 && <span aria-hidden="true" className="text-gray-300">·</span>}
                    <span className="whitespace-nowrap" title={it.titulo}>
                        <span className={`font-semibold tabular-nums ${it.cor ?? 'text-gray-900'}`}>{it.valor}</span>{' '}
                        <span className="text-gray-600">{it.rotulo}</span>
                    </span>
                </React.Fragment>
            ))}
            {aviso && <span className="text-amber-700 whitespace-nowrap">{aviso}</span>}
            {complemento && (
                <span className="text-gray-500 whitespace-nowrap" title={complementoTitulo}>
                    {complemento}
                </span>
            )}
        </div>
    );
}

export default ResumoDoEscopo;
