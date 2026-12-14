import React from 'react';
import TabelaDaLeitura from './TabelaDaLeitura';
import type { CATALOGO_DE_LEITURAS, ResultadoDaLeitura } from '../../utils/opuraMarketLeituras';

/**
 * O catálogo de leituras do Painel do mercado com caixa de marcar e prévia
 * (plano docs/planos/2026-12-14-imovib-mercado-do-painel.md). Uma lista só para
 * as duas pontas: "Importar do Painel do mercado" no estudo (F1) e "Enviar ao
 * estudo de viabilidade" no Market (F2). Leitura indisponível no recorte fica
 * desligada e diz o motivo.
 */
export interface ItemDaLista {
    c: (typeof CATALOGO_DE_LEITURAS)[number];
    r: ResultadoDaLeitura;
}

interface Props {
    itens: readonly ItemDaLista[];
    escolhidos: ReadonlySet<string>;
    onAlternar: (id: string) => void;
    /** Verbo do nome acessível da caixa ("Importar Tempo no ar", "Enviar Tempo no ar"). */
    verbo?: string;
    /** Conteúdo extra embaixo de um item (ex.: os seletores do cruzamento no estudo). */
    extra?: (id: string) => React.ReactNode;
}

export default function ListaDeLeituras({ itens, escolhidos, onAlternar, verbo = 'Importar', extra }: Props) {
    const [aberta, setAberta] = React.useState<string | null>(null);
    return (
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-[10px]">
            {itens.map(({ c, r }) => (
                <li key={c.id} className="px-3 py-2.5 space-y-2">
                    <div className="flex items-start gap-3">
                        <input
                            type="checkbox"
                            className="mt-1"
                            aria-label={`${verbo} ${c.titulo}`}
                            disabled={!r.ok}
                            title={r.ok ? undefined : r.motivo}
                            checked={r.ok && escolhidos.has(c.id)}
                            onChange={() => onAlternar(c.id)}
                        />
                        <span className="flex-1 min-w-0">
                            <span className="block text-sm text-gray-800">{r.ok ? r.leitura.titulo : c.titulo}</span>
                            <span className={`block text-xs ${r.ok ? 'text-gray-500' : 'text-amber-700'}`}>{r.ok ? c.descricao : r.motivo}</span>
                        </span>
                        {r.ok && (
                            <button type="button" onClick={() => setAberta(a => (a === c.id ? null : c.id))}
                                aria-expanded={aberta === c.id}
                                className="shrink-0 text-xs font-medium text-blue-600 hover:text-blue-800">
                                {aberta === c.id ? 'Esconder' : 'Ver prévia'}
                            </button>
                        )}
                    </div>
                    {extra?.(c.id)}
                    {r.ok && aberta === c.id && (
                        <div className="pl-7 space-y-1">
                            <TabelaDaLeitura tabela={r.leitura.tabela} rotulo={`Prévia: ${r.leitura.titulo}`} />
                            {r.leitura.nota && <p className="text-xs text-gray-500">{r.leitura.nota}</p>}
                        </div>
                    )}
                </li>
            ))}
        </ul>
    );
}
