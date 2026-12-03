import React, { useEffect, useRef, useState } from 'react';

export interface ImovibInputRowProps {
    label: string;
    desc?: string;
    value: number;
    /** A cada tecla com número válido — atualiza o estado do pai (soma 100%, etc.). */
    onChange?: (valor: number) => void;
    /** Ao sair do campo — grava. `null` = campo apagado, volta ao padrão (só com `padrao`). */
    onCommit: (valor: number | null) => unknown;
    /**
     * Padrão da premissa. Com ele, apagar o campo e sair grava vazio (`null`) e o
     * campo mostra o padrão — o motor usa o padrão quando a coluna está vazia.
     * Sem ele, campo apagado grava 0. Devolver `false` recusa o valor e o campo volta.
     */
    padrao?: number;
    /** Texto depois do número, dentro do campo. */
    unidade?: string;
    step?: string;
    /** Explicação no `title` do campo (premissa com regra legal, padrão etc.). */
    title?: string;
}

/**
 * Linha "rótulo + campo numérico" das abas Receitas e Capital do Imovib. Saiu de
 * ImovibFundingForm na Fase 1 do plano 2026-11-11 (D7: a aba foi dividida).
 *
 * Fica no nível do MÓDULO de propósito (item 5.3 do plano 2026-10-12): declarada
 * dentro do render, cada tecla criava um componente novo, o React desmontava o
 * <input> e o foco caía. O texto digitado fica num rascunho local: no meio de
 * "12,5" o navegador entrega "" para um <input type="number"> (entrada
 * incompleta), e converter isso em 0 na hora fazia o React trocar o "12," por "0".
 */
const ImovibInputRow: React.FC<ImovibInputRowProps> = ({ label, desc, value, onChange, onCommit, unidade = '%', step = '0.01', title, padrao }) => {
    const [texto, setTexto] = useState<string>(String(value));
    const [editando, setEditando] = useState(false);
    // Valor de quando o campo ganhou o foco: sair sem mudar não grava. Comparar
    // com `value` não serve — o pai o atualiza a cada tecla (onChange).
    const valorAoFocar = useRef(value);

    // Só quando o VALOR muda por fora (recarga do estudo) e ninguém está digitando.
    // Reagir também à saída do campo (`editando` → false) punha de volta o valor
    // antigo do pai até a recarga chegar: o usuário via 0 e achava que não gravou.
    const editandoRef = useRef(false);
    editandoRef.current = editando;
    useEffect(() => {
        if (!editandoRef.current) setTexto(String(value));
    }, [value]);

    return (
        <div className="flex items-center justify-between p-4 bg-slate-50 rounded-[10px] border border-slate-100 hover:border-slate-300 transition-colors group">
            <div className="flex-1 pr-4">
                <span className="text-sm font-semibold text-slate-800 block mb-0.5">{label}</span>
                {desc && <span className="text-xs text-slate-500 block">{desc}</span>}
            </div>
            <div className="relative w-36 shrink-0">
                <input
                    type="number"
                    value={texto}
                    title={title ?? (padrao != null ? `Apague o campo para voltar ao padrão (${padrao.toLocaleString('pt-BR')} ${unidade}).` : undefined)}
                    onFocus={() => { valorAoFocar.current = value; setEditando(true); }}
                    onChange={(e) => {
                        setTexto(e.target.value);
                        const n = parseFloat(e.target.value);
                        if (!Number.isNaN(n)) onChange?.(n);
                    }}
                    onBlur={() => {
                        setEditando(false);
                        if (texto.trim() === '' && padrao != null) {
                            setTexto(String(padrao));
                            onChange?.(padrao);
                            // Já mostrava o padrão (coluna vazia, ou o próprio valor do padrão):
                            // o cálculo não muda — não regrava a cada saída do campo.
                            if (valorAoFocar.current !== padrao) onCommit(null);
                            return;
                        }
                        const n = parseFloat(texto) || 0;
                        setTexto(String(n));
                        onChange?.(n);
                        // `false` = o pai recusou o valor (ex.: alíquota negativa): o campo volta. Também quando a
                        // gravação é assíncrona e falha (Promise de `false` — aba Fórmulas; auditoria de 03/12/2026).
                        if (n !== valorAoFocar.current) {
                            const anterior = valorAoFocar.current;
                            const volta = () => { setTexto(String(anterior)); onChange?.(anterior); };
                            const r = onCommit(n);
                            if (r === false) volta();
                            else if (r instanceof Promise) void r.then(ok => { if (ok === false) volta(); }, () => volta());
                        }
                    }}
                    step={step}
                    aria-label={label}
                    className="w-full h-9 pr-14 pl-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-right transition-all enabled:hover:border-gray-400"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-400 pointer-events-none">{unidade}</span>
            </div>
        </div>
    );
};

export default ImovibInputRow;
