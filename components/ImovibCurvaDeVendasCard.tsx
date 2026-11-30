import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { ImovibStudy, ImovibStudyUpdate } from '../types';
import type { ImovibMathResult } from '../hooks/useImovibMath';
import type { TipoCurvaDeVendas } from '../utils/imovibCurvas';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import ImovibInputRow from './ImovibInputRow';
import { ChartCard, ChartEmpty } from './analysis/chartKit';
import { GraficoVendasPorMes } from './ImovibGraficos';
import { dadosDasVendas } from '../utils/imovibGraficos';

interface ImovibCurvaDeVendasCardProps {
    study: ImovibStudy;
    math: ImovibMathResult;
    salvar: (campos: ImovibStudyUpdate) => Promise<void>;
}

const TIPOS: { id: TipoCurvaDeVendas; rotulo: string; desc: string }[] = [
    { id: 'linear', rotulo: 'Linear', desc: 'A mesma fração do VGV todo mês, do início ao fim das vendas.' },
    { id: 'lancamento', rotulo: 'Lançamento forte', desc: 'Uma parte do VGV nos primeiros meses; o resto em partes iguais depois.' },
    { id: 'vso', rotulo: 'VSO (sobre o estoque)', desc: 'A cada mês vende um percentual do estoque que resta. Pode não vender tudo no prazo.' },
    { id: 'custom', rotulo: 'Personalizada', desc: 'Um peso por mês de venda; o sistema normaliza para 100%.' },
];

const fmtPct = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/**
 * Curva de vendas (item 1.5 do plano docs/planos/2026-11-11-imovib-viabilidade-de-excelencia.md).
 * O gráfico lê `math.vendasPorMes`, o mesmo número que o motor usa — a tela não
 * recalcula a curva.
 */
const ImovibCurvaDeVendasCard: React.FC<ImovibCurvaDeVendasCardProps> = ({ study, math, salvar }) => {
    const D = IMOVIB_DEFAULTS;
    const { pode, motivo } = useImovibEdicao();
    const tipo = (study.sales_curve_type ?? D.sales_curve_type) as TipoCurvaDeVendas;
    // Mesma validação do motor (montarPremissas): valor impossível usa o padrão.
    const mesValido = (x: number | null | undefined, padrao: number) => (x == null || Number.isNaN(x) || x < 1 ? padrao : Math.round(x));
    const duracao = mesValido(study.sales_duration_months, D.sales_duration_months);
    const inicio = mesValido(study.sales_start_month, D.sales_start_month);
    const vsoRegiao = study.vso_regional_percent ?? null;

    // Pesos da curva personalizada: rascunho local, grava ao sair de cada campo.
    const pesosGravados = useMemo(
        () => Array.from({ length: Math.max(0, duracao) }, (_, i) => Number(study.sales_curve_custom?.[i]) || 0),
        [study.sales_curve_custom, duracao],
    );
    const [pesos, setPesos] = useState<string[]>(pesosGravados.map(String));
    // Recarga que chega enquanto um mês é digitado atualiza os outros e preserva
    // esse (antes, o rascunho voltava ao gravado e o valor sumia sem gravar).
    const mesEmEdicao = useRef<number | null>(null);
    useEffect(() => {
        setPesos(prev => pesosGravados.map((g, i) => (i === mesEmEdicao.current && prev[i] !== undefined ? prev[i] : String(g))));
    }, [pesosGravados]);

    const dados = useMemo(() => dadosDasVendas(math, inicio), [math, inicio]);

    const descricao = TIPOS.find(t => t.id === tipo)?.desc;


    // Gráfico sem vendas: a causa certa, na ordem em que o motor desconta (VGV → permutas → curva).
    // Antes, sem vendas a culpa era sempre da VSO, mesmo com permuta de 100%.
    // Mesma conta do motor, sem limitar as permutas a 0–100% (o motor não limita).
    const vendavelPct = (1 - (study.swap_physical_percent ?? D.swap_physical_percent) / 100)
        * (1 - (study.swap_financial_percent ?? D.swap_financial_percent) / 100);
    const motivoSemVendas = !(math.vgvTotal > 0)
        ? 'Sem VGV para distribuir: informe o preço de venda em Orçamento › Por torre.'
        : vendavelPct <= 0
            ? 'As permutas ficam com todo o VGV: não sobra nada para vender. Confira as permutas em Capital.'
            : tipo === 'vso' && !((study.sales_vso_percent ?? D.sales_vso_percent) > 0)
                ? 'A curva não vende nada no prazo: com VSO de 0%, o estoque inteiro fica sem vender.'
                : 'A curva não vende nada no prazo: confira os percentuais da curva acima.';

    return (
        <div className="bg-white rounded-[10px] p-6 border border-gray-200 space-y-6">
            <div>
                <div className="flex items-center gap-3 mb-2">
                    <div className="p-2 bg-blue-50 text-blue-600 rounded-[6px]">
                        <TrendingUp className="w-5 h-5" />
                    </div>
                    <h2 className="text-lg font-semibold text-gray-900">Curva de vendas</h2>
                </div>
                <p className="text-slate-500 text-sm">
                    Quanto do VGV é vendido em cada mês, do mês {inicio} ao mês {inicio + duracao - 1} (prazo das vendas na aba Dinâmica).
                </p>
            </div>

            <fieldset disabled={!pode} title={!pode ? motivo : undefined} className="imovib-ro min-w-0 border-0 p-0 m-0 grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-3">
                    <div>
                        <label htmlFor="imovib-curva-tipo" className="block text-xs font-semibold text-slate-500 mb-1.5">Tipo da curva</label>
                        <select
                            id="imovib-curva-tipo"
                            value={tipo}
                            onChange={(e) => salvar({ sales_curve_type: e.target.value as TipoCurvaDeVendas })}
                            className="h-9 w-full px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 cursor-pointer enabled:hover:border-gray-400"
                        >
                            {TIPOS.map(t => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
                        </select>
                        {descricao && <p className="text-xs text-slate-500 mt-1.5">{descricao}</p>}
                    </div>

                    {tipo === 'lancamento' && (
                        <>
                            <ImovibInputRow label="Vendido no lançamento" desc="Percentual do VGV" value={study.sales_launch_percent ?? D.sales_launch_percent} padrao={D.sales_launch_percent} onCommit={(v) => salvar({ sales_launch_percent: v })} />
                            <ImovibInputRow label="Meses do lançamento" value={study.sales_launch_months ?? D.sales_launch_months} padrao={D.sales_launch_months} unidade="meses" step="1" onCommit={(v) => salvar({ sales_launch_months: v == null ? null : Math.round(v) })} />
                        </>
                    )}

                    {tipo === 'vso' && (
                        <>
                            <ImovibInputRow label="VSO mensal" desc="Percentual do estoque que resta vendido a cada mês" value={study.sales_vso_percent ?? D.sales_vso_percent} padrao={D.sales_vso_percent} onCommit={(v) => salvar({ sales_vso_percent: v })} />
                            <button
                                type="button"
                                disabled={!(vsoRegiao != null && vsoRegiao > 0)}
                                title={vsoRegiao != null && vsoRegiao > 0 ? undefined : 'Preencha a VSO histórica da região em Premissas › Mercado.'}
                                onClick={() => vsoRegiao != null && salvar({ sales_vso_percent: vsoRegiao })}
                                className="h-9 px-3.5 text-[13px] font-medium rounded-[6px] border border-gray-200 bg-white text-slate-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {vsoRegiao != null && vsoRegiao > 0 ? `Usar a VSO da região (${fmtPct(vsoRegiao)}%)` : 'Usar a VSO da região'}
                            </button>
                        </>
                    )}

                    {tipo === 'custom' && (
                        <div>
                            <p className="text-xs font-semibold text-slate-500 mb-1.5">Peso de cada mês de venda</p>
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                                {pesos.map((p, i) => (
                                    <label key={i} className="block">
                                        <span className="block text-xs text-slate-500 mb-1">Mês {inicio + i}</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step="1"
                                            value={p}
                                            aria-label={`Peso do mês ${inicio + i}`}
                                            onFocus={() => { mesEmEdicao.current = i; }}
                                            onChange={(e) => setPesos(prev => prev.map((x, j) => (j === i ? e.target.value : x)))}
                                            onBlur={() => {
                                                mesEmEdicao.current = null;
                                                const novos = pesos.map(x => Math.max(0, parseFloat(x) || 0));
                                                if (novos.some((n, j) => n !== pesosGravados[j])) salvar({ sales_curve_custom: novos });
                                            }}
                                            className="h-9 w-full px-2 bg-white border border-gray-300 rounded-[6px] text-sm text-slate-700 text-right outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 enabled:hover:border-gray-400"
                                        />
                                    </label>
                                ))}
                            </div>
                            <p className="text-xs text-slate-500 mt-1.5">Todos os pesos zerados contam como curva linear.</p>
                        </div>
                    )}

                    {math.estoqueNaoVendidoPct > 0 && (
                        <p role="status" className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-[6px] p-3">
                            {fmtPct(math.estoqueNaoVendidoPct * 100)}% do VGV vendável fica em estoque no fim do prazo e não entra na receita.
                        </p>
                    )}
                </div>

                <ChartCard title="Vendas por mês" subtitle="VGV vendido no mês (eixo da esquerda) e estoque que resta (eixo da direita), sem correção.">
                    {dados.length === 0 || dados.every(d => d.vendas === 0) ? (
                        <ChartEmpty>{motivoSemVendas}</ChartEmpty>
                    ) : (
                        <GraficoVendasPorMes dados={dados} />
                    )}
                </ChartCard>
            </fieldset>
        </div>
    );
};

export default ImovibCurvaDeVendasCard;
