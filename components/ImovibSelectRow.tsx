import React from 'react';

/**
 * Linha "rótulo + lista de escolha" no mesmo desenho de ImovibInputRow (aba Capital). `indisponiveis`: opção que
 * aparece desligada, com o motivo na própria opção ("Retorno preferencial (ainda não calculado)").
 */
function ImovibSelectRow<T extends string>({ id, label, desc, value, opcoes, indisponiveis, onCommit }: {
    id: string; label: string; desc?: string; value: T; opcoes: Record<T, string>;
    indisponiveis?: Partial<Record<T, string>>; onCommit: (v: T) => void;
}) {
    return (
        <div className="flex items-center justify-between p-4 bg-slate-50 rounded-[10px] border border-slate-100 hover:border-slate-300 transition-colors">
            <div className="flex-1 pr-4">
                {/* Mesmo desenho do ImovibInputRow: título da linha em <span>, não rótulo de campo (§21). */}
                <span id={`${id}-titulo`} className="text-sm font-semibold text-slate-800 block mb-0.5">{label}</span>
                {desc && <span className="text-xs text-slate-500 block">{desc}</span>}
            </div>
            <select
                id={id}
                aria-labelledby={`${id}-titulo`}
                value={value}
                onChange={e => { if (e.target.value !== value) onCommit(e.target.value as T); }}
                className="w-48 shrink-0 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 cursor-pointer enabled:hover:border-gray-400"
            >
                {(Object.keys(opcoes) as T[]).map(k => {
                    const motivo = indisponiveis?.[k];
                    return <option key={k} value={k} disabled={!!motivo}>{motivo ? `${opcoes[k]} (${motivo})` : opcoes[k]}</option>;
                })}
            </select>
        </div>
    );
}

export default ImovibSelectRow;
