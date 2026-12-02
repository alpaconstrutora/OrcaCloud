import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Calculator, Loader2 } from 'lucide-react';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel } from './ui/sheet';
import type { ImovibStudy } from '../types';
import type { IrParaImovib } from '../hooks/useImovibMath';
import { rotuloDoLugar } from '../constants/imovibNavegacao';
import type { AlvoDoAchado } from '../utils/imovibAuditoria';
import {
    INDICADORES_DO_ALVO, sugestoesParaAlvo, valorAtualDoIndicador,
    type IndicadoresDoAlvo, type IndicadorAlvo, type ReferenciasDoAlvo, type SugestaoDoAlvo,
} from '../utils/imovibAlvo';

/**
 * Calcular pelo alvo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 3): a pessoa escolhe o
 * indicador e o valor que quer; cada linha diz quanto mudar UMA alavanca para chegar lá e o efeito nos outros
 * indicadores. Nada é gravado — "Ir para" abre a tela onde aquele valor se edita (§18.1). Tabela em painel: §6.9.
 */

const CAMPO = 'h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none';
const BOTAO = 'flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 shrink-0';
const TH = 'px-3 py-2 border-r border-gray-100 last:border-r-0 text-right whitespace-nowrap';
const TD = 'px-3 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-800 text-right tabular-nums whitespace-nowrap';

const mi = (x: number) => (Math.abs(x) >= 1e6
    ? `${x < 0 ? '−' : ''}R$ ${(Math.abs(x) / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`
    : x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
const pct = (x: number | null, suf = '%') => (x == null ? '—' : `${x.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${suf}`);
const mes = (x: number | null) => (x == null ? 'não se paga' : x === 0 ? 'sem exposição' : `mês ${x}`);

const vezes = (x: number | null) => (x == null ? '—' : `${x.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}×`);

// Sempre à vista: os da primeira linha de cartões do Resumo + payback. VGV (só muda com o preço), ROI, retorno sobre
// o capital e múltiplo aparecem quando são o alvo.
const SO_QUANDO_ALVO: ReadonlySet<IndicadorAlvo> = new Set<IndicadorAlvo>(['vgv', 'roi', 'retorno_capital', 'multiplo']);
const COLUNAS: { id: IndicadorAlvo; rotulo: string; fmt: (i: IndicadoresDoAlvo) => string }[] = [
    { id: 'vgv', rotulo: 'VGV', fmt: i => mi(i.vgv) },
    { id: 'vpl', rotulo: 'VPL', fmt: i => mi(i.vpl) },
    { id: 'tir', rotulo: 'TIR a.a.', fmt: i => pct(i.tir) },
    { id: 'margem', rotulo: 'Margem', fmt: i => pct(i.margem) },
    { id: 'roi', rotulo: 'ROI', fmt: i => pct(i.roi) },
    { id: 'lucro', rotulo: 'Lucro', fmt: i => mi(i.lucro) },
    { id: 'payback', rotulo: 'Payback', fmt: i => mes(i.payback) },
    { id: 'exposicao', rotulo: 'Exposição', fmt: i => (i.exposicao === 0 ? 'nenhuma' : mi(i.exposicao)) },
    { id: 'retorno_capital', rotulo: 'Retorno s/ capital', fmt: i => pct(i.retornoCapital) },
    { id: 'multiplo', rotulo: 'Múltiplo', fmt: i => vezes(i.multiplo) },
];

/** O indicador no meio da frase ("Para a TIR de pelo menos…"). */
const NA_FRASE: Record<IndicadorAlvo, string> = {
    tir: 'a TIR', vpl: 'o VPL', margem: 'a margem líquida', roi: 'o ROI', lucro: 'o lucro líquido', vgv: 'o VGV', payback: 'o payback',
    exposicao: 'a exposição máxima de caixa', retorno_capital: 'o retorno sobre o capital', multiplo: 'o múltiplo do capital',
};

/** "chegar a pelo menos 15%" · "chegar até o mês 30" · "ficar em no máximo R$ 5 mi". */
const VERBO: Partial<Record<IndicadorAlvo, string>> = { payback: 'chegar até o', exposicao: 'ficar em no máximo' };

/** Valor de hoje no campo: percentuais com 1 casa, múltiplo com 2; R$ e payback inteiros. */
const CASAS: Record<IndicadorAlvo, number> = { tir: 1, margem: 1, roi: 1, retorno_capital: 1, multiplo: 2, vgv: 0, vpl: 0, lucro: 0, payback: 0, exposicao: 0 };
const valorInicial = (x: number | null, indicador: IndicadorAlvo) => {
    if (x == null) return '';
    const f = 10 ** CASAS[indicador];
    return String(Math.round(x * f) / f).replace('.', ',');
};

interface Props {
    open: boolean;
    onClose: () => void;
    study: ImovibStudy;
    referencias?: ReferenciasDoAlvo;
    onIrPara?: IrParaImovib;
    /** Abre já com este indicador e valor (atalho de um critério da Auditoria); sem ele, TIR com o valor de hoje. */
    inicial?: AlvoDoAchado;
}

const ImovibCalcularPeloAlvoSheet: React.FC<Props> = ({ open, onClose, study, referencias, onIrPara, inicial }) => {
    const [indicador, setIndicador] = useState<IndicadorAlvo>(inicial?.indicador ?? 'tir');
    const hoje = useMemo(() => (open ? valorAtualDoIndicador(study, indicador) : null), [open, study, indicador]);
    const [alvo, setAlvo] = useState('');
    const [linhas, setLinhas] = useState<{ indicador: IndicadorAlvo; alvo: number; sugestoes: SugestaoDoAlvo[] } | null>(null);
    const [calculando, setCalculando] = useState(false);
    // Trocar o indicador (ou o estudo mudar) recomeça do valor de hoje e limpa o resultado anterior.
    // Só a 1ª vez, se veio de um critério da Auditoria, abre com o mínimo exigido em vez do valor de hoje.
    const usarInicial = useRef(!!inicial);
    useEffect(() => {
        const valor = usarInicial.current && inicial ? inicial.valor : hoje;
        usarInicial.current = false;
        setAlvo(valorInicial(valor, indicador)); setLinhas(null);
    }, [hoje]); // eslint-disable-line react-hooks/exhaustive-deps

    const def = INDICADORES_DO_ALVO.find(i => i.id === indicador)!;
    // A exposição aparece negativa no Resumo ("−R$ 5 mi"): com ou sem o sinal, é o quanto o caixa pode afundar.
    const digitado = Number(alvo.replace(/\./g, '').replace(',', '.'));
    const alvoNum = indicador === 'exposicao' ? Math.abs(digitado) : digitado;
    const motivo = !alvo.trim() || !Number.isFinite(alvoNum) ? 'Digite o valor que quer para o indicador.'
        : indicador === 'payback' && (!Number.isInteger(alvoNum) || alvoNum < 1) ? 'O payback é um mês: digite um número inteiro a partir de 1.'
            : indicador === 'vgv' && alvoNum <= 0 ? 'O VGV precisa ser maior que zero.'
                : indicador === 'multiplo' && alvoNum <= 0 ? 'O múltiplo precisa ser maior que zero.'
                : calculando ? 'Calculando…' : undefined;

    const calcular = () => {
        if (motivo) return;
        setCalculando(true);
        // Deixa a tela mostrar "Calculando…" antes da conta (cada alavanca roda o motor dezenas de vezes).
        setTimeout(() => {
            try { setLinhas({ indicador, alvo: alvoNum, sugestoes: sugestoesParaAlvo(study, indicador, alvoNum, referencias) }); }
            finally { setCalculando(false); }
        }, 30);
    };

    // "12% a.a.", "15%", "R$ 1,5 mi", "mês 30" — sem espaço antes do %.
    // O indicador pedido vem primeiro: com 7 colunas a tabela rola de lado, e o alvo nunca fica escondido na borda.
    const colunas = COLUNAS.filter(c => !SO_QUANDO_ALVO.has(c.id) || linhas?.indicador === c.id)
        .sort((a, b) => Number(b.id === linhas?.indicador) - Number(a.id === linhas?.indicador));
    const fmtAlvo = (x: number) => (indicador === 'payback' ? `mês ${x}` : indicador === 'multiplo' ? vezes(x) : def.unidade === 'R$' ? mi(x) : pct(x, def.unidade));

    return (
        <Sheet open={open} onClose={onClose} size="4xl">
            <SheetHeader onClose={onClose}>
                <SheetTitle>Calcular pelo alvo</SheetTitle>
                <SheetDescription>
                    Escolha um indicador e o valor que você quer. Para cada alavanca, o quanto mudar só ela para chegar lá e o efeito
                    nos outros indicadores. Nada é gravado: altere o valor na tela indicada.
                </SheetDescription>
            </SheetHeader>
            <SheetPanel className="px-6 py-5 space-y-5">
                <form className="flex flex-wrap items-end gap-x-6 gap-y-4" onSubmit={e => { e.preventDefault(); calcular(); }}>
                    <div className="space-y-1.5">
                        <label htmlFor="imovib-alvo-indicador" className="block text-xs font-semibold text-slate-500">Indicador</label>
                        <select id="imovib-alvo-indicador" value={indicador} onChange={e => setIndicador(e.target.value as IndicadorAlvo)} className={`${CAMPO} cursor-pointer`}>
                            {INDICADORES_DO_ALVO.map(i => <option key={i.id} value={i.id}>{i.rotulo}</option>)}
                        </select>
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="imovib-alvo-valor" className="block text-xs font-semibold text-slate-500">Valor que eu quero ({def.unidade})</label>
                        <input id="imovib-alvo-valor" inputMode="decimal" value={alvo} onChange={e => { setAlvo(e.target.value); setLinhas(null); }} className={`${CAMPO} w-44 text-right tabular-nums`} />
                    </div>
                    <span className="inline-flex" title={motivo}>
                        <button type="submit" disabled={!!motivo} className={BOTAO}>
                            {calculando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Calculator className="w-4 h-4" aria-hidden="true" />}
                            {calculando ? 'Calculando…' : 'Calcular'}
                        </button>
                    </span>
                    <p className="text-sm text-gray-600 pb-2">Hoje: <span className="font-medium text-gray-900">{hoje == null ? '—' : fmtAlvo(hoje)}</span></p>
                </form>

                {linhas && (
                    <section aria-labelledby="imovib-alvo-resultado" className="space-y-2">
                        <h3 id="imovib-alvo-resultado" className="text-sm font-semibold text-gray-900">
                            Para {NA_FRASE[linhas.indicador]} {VERBO[linhas.indicador] ?? 'chegar a pelo menos'} {fmtAlvo(linhas.alvo)}, mudando uma alavanca de cada vez
                        </h3>
                        {/* Toda alavanca inerte (ex.: VGV sem área vendável): nada a sugerir. */}
                        {linhas.sugestoes.length === 0 ? (
                            <p className="text-sm text-gray-600">Nenhuma alavanca muda {NA_FRASE[linhas.indicador]} neste estudo.</p>
                        ) : (<>
                            <div className="overflow-x-auto rounded-[10px] border border-gray-100">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                            <th className="px-4 py-2 border-r border-gray-100">Alavanca e mudança</th>
                                            {colunas.map(c => (
                                                <th key={c.id} className={`${TH} ${c.id === linhas.indicador ? 'text-blue-700' : ''}`}>{c.rotulo}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {linhas.sugestoes.map(s => (
                                            <tr key={s.alavanca} className="align-top">
                                                <td className="px-4 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-800 min-w-[13rem]">
                                                    <p className="font-medium text-gray-900">{s.rotulo}</p>
                                                    <p className={s.delta == null ? 'text-amber-700' : 'text-gray-900'}>
                                                        {s.textoDaMudanca}
                                                    </p>
                                                    <p className="text-xs text-gray-600">{s.antes} → {s.depois}</p>
                                                    {s.alerta && <p className="text-xs text-amber-700 mt-0.5">{s.alerta}</p>}
                                                    {/* Dentro da célula, não numa coluna no fim: a tabela larga escondia o atalho. */}
                                                    {onIrPara && (
                                                        <button type="button" onClick={() => { onClose(); onIrPara(s.onde.aba, s.onde.subAba); }}
                                                            title={`Abre ${rotuloDoLugar(s.onde.aba, s.onde.subAba)}, onde este valor se edita`}
                                                            className="-ml-2 mt-1 inline-flex items-center gap-1 h-8 px-2 rounded-[6px] text-sm font-medium text-blue-600 hover:text-blue-800 hover:bg-blue-50 whitespace-nowrap">
                                                            Ir para {rotuloDoLugar(s.onde.aba, s.onde.subAba)} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                                        </button>
                                                    )}
                                                </td>
                                                {colunas.map(c => (
                                                    <td key={c.id} className={`${TD} ${c.id === linhas.indicador ? 'text-blue-700' : ''}`}>{c.fmt(s.indicadores)}</td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <p className="text-xs text-gray-600">
                                Ordenado do que pede menos mudança ao que pede mais, dentro da faixa do teste de estresse. Cada linha muda só uma
                                alavanca; combinar duas pede menos de cada uma. Alavanca que não mexe neste indicador não aparece.
                            </p>
                        </>)}
                    </section>
                )}
            </SheetPanel>
        </Sheet>
    );
};

export default ImovibCalcularPeloAlvoSheet;
