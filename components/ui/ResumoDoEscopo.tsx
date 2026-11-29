import React from 'react';

/**
 * Resumo numérico de um ESCOPO (a torre escolhida, o período…) em TEXTO, na linha do seletor que o define,
 * ALINHADO À DIREITA — guia §19.1.1. O seletor à esquerda é o que se clica; o resumo à direita é o que se lê.
 *
 * Enxuto (29/11/2026, "não ficou poluído e confuso?"): só o que não está em outro lugar da tela (a contagem de
 * unidades já está no botão da torre e na sub-aba), UMA cor nos valores (quatro cores numa linha eram ruído) e a
 * soma escrita como soma — `partes` unidas por "+" e `total` depois de "=", em negrito. Sem `total`, as partes
 * vão separadas por "·". `aviso` sai em âmbar; `complemento` (o total do qual o escopo é parte) fecha a linha em cinza.
 */
export interface ItemDoResumo {
    valor: string;
    rotulo?: string;
    /** O detalhe do número — vira `title`. */
    titulo?: string;
    'data-testid'?: string;
}

interface Props {
    /** O que descreve o escopo e não se soma (ex.: "6 pav. · 4 un/pav" da torre), antes das partes, separado por "·". */
    antes?: ItemDoResumo[];
    partes: ItemDoResumo[];
    /** A soma das partes. */
    total?: ItemDoResumo;
    aviso?: React.ReactNode;
    complemento?: React.ReactNode;
    complementoTitulo?: string;
    'data-testid'?: string;
}

const Item = ({ it, forte }: { it: ItemDoResumo; forte?: boolean }) => (
    <span className="whitespace-nowrap" title={it.titulo} data-testid={it['data-testid']}>
        <span className={`tabular-nums text-gray-900 ${forte ? 'font-semibold' : 'font-medium'}`}>{it.valor}</span>
        {it.rotulo && <> <span className="text-gray-600">{it.rotulo}</span></>}
    </span>
);

const Sinal = ({ s }: { s: string }) => <span aria-hidden="true" className="text-gray-400">{s}</span>;

export function ResumoDoEscopo({ antes = [], partes, total, aviso, complemento, complementoTitulo, 'data-testid': testId }: Props) {
    if (antes.length === 0 && partes.length === 0 && !aviso && !complemento) return null;
    return (
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-sm" data-testid={testId}>
            {antes.map((it, i) => (
                <React.Fragment key={`antes-${it.rotulo}-${i}`}>
                    {i > 0 && <Sinal s="·" />}
                    <Item it={it} />
                </React.Fragment>
            ))}
            {antes.length > 0 && partes.length > 0 && <Sinal s="·" />}
            {partes.map((it, i) => (
                <React.Fragment key={`${it.rotulo}-${i}`}>
                    {i > 0 && <Sinal s={total ? '+' : '·'} />}
                    <Item it={it} />
                </React.Fragment>
            ))}
            {total && <><Sinal s="=" /><Item it={total} forte /></>}
            {aviso && <>{partes.length > 0 && <Sinal s="·" />}<span className="text-amber-700 whitespace-nowrap">{aviso}</span></>}
            {complemento && (
                <span className="text-gray-500 whitespace-nowrap pl-2 ml-1 border-l border-gray-200" title={complementoTitulo}>
                    {complemento}
                </span>
            )}
        </div>
    );
}

export default ResumoDoEscopo;
