import React, { useEffect } from 'react';
import { Landmark, PieChart } from 'lucide-react';
import { TabsBar, type TabsBarItem } from './ui/TabsBar';
import { usePersistedState } from './ui/TableUtils';
import { ImovibStudy, ImovibStudyUpdate } from '../types';
import { imovibService } from '../services/imovibService';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import { useToast } from '../hooks/useToast';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import { useImovibMath, type ImovibSubAbaDeCapital } from '../hooks/useImovibMath';
import { calcularIndicadores } from '../utils/imovibIndicadores';
import {
    composicaoDoCapital, ROTULO_DO_CAPITAL, ROTULO_DOS_JUROS_NA_OBRA, ROTULO_DA_AMORTIZACAO, COR_DO_CAPITAL,
    ChaveDoCapital, PremissasDoFinanciamento,
} from '../utils/imovibFinanciamento';
import ImovibInputRow from './ImovibInputRow';
import ImovibSelectRow from './ImovibSelectRow';
import ImovibFontesCard from './ImovibFontesCard';
import ImovibAportesCard from './ImovibAportesCard';
import ImovibSociosCard from './ImovibSociosCard';

type SubAbaDeCapital = ImovibSubAbaDeCapital;
const CHAVE_DA_SUB_ABA = 'imovib:capital:sub-aba';
/** Atalho de outra aba (Dinâmica) para Capital › Financiamento e permutas: grava a sub-aba antes de a Capital montar. */
export const abrirCapitalNoFinanciamento = () => {
    try { window.localStorage.setItem(CHAVE_DA_SUB_ABA, JSON.stringify('financiamento')); } catch { /* sem storage: abre na última */ }
};
const SUB_ABAS: TabsBarItem<SubAbaDeCapital>[] = [
    { id: 'financiamento', label: 'Financiamento e permutas' },
    { id: 'fontes', label: 'Outras fontes' },
    { id: 'aportes', label: 'Aportes' },
    { id: 'socios', label: 'Sócios' },
];

interface ImovibCapitalFormProps {
    study: ImovibStudy;
    onDataChanged: () => void;
    /** Sub-aba pedida de fora (aviso, auditoria); `n` muda a cada pedido para reabrir a mesma depois de o usuário ter trocado. */
    subAba?: { sub: SubAbaDeCapital; n: number } | null;
}

const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
const fmtPct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/**
 * Aba Capital do estudo (decisão D7 do plano
 * docs/planos/2026-11-11-imovib-viabilidade-de-excelencia.md). Fase 4: de onde
 * vem o dinheiro (calculado, D2), regras do financiamento à produção (4.1),
 * permutas, outras fontes (4.4) e aportes e distribuições (4.3). Os campos gravam
 * ao sair; os números vêm do motor.
 */
const ImovibCapitalForm: React.FC<ImovibCapitalFormProps> = ({ study, onDataChanged, subAba: pedido }) => {
    const D = IMOVIB_DEFAULTS;
    const { showToast } = useToast();
    const { pode, motivo } = useImovibEdicao();
    const r = useImovibMath(study);
    const [subAba, setSubAba] = usePersistedState<SubAbaDeCapital>(CHAVE_DA_SUB_ABA, 'financiamento');
    useEffect(() => { if (pedido) setSubAba(pedido.sub); }, [pedido?.sub, pedido?.n]); // eslint-disable-line react-hooks/exhaustive-deps
    const composicao = composicaoDoCapital(r.capital);
    const mesDaExposicao = calcularIndicadores(r, study.discount_rate ?? D.discount_rate).mesDaExposicaoMaxima;

    const salvar = async (campos: ImovibStudyUpdate) => {
        try {
            await imovibService.updateStudy(study.id, campos);
            onDataChanged();
        } catch (e) {
            console.error('Falha ao salvar a estrutura de capital', campos, e);
            showToast(`Erro ao salvar a estrutura de capital: ${(e as Error).message}`, 'error');
        }
    };

    return (
        <div className="space-y-6">
            {/* 30/11/2026 (análise das abas do Imovib): composição + 4 blocos empilhados, três com tabela — viraram sub-abas no
                nível 2 (§19.1.1). "De onde vem o dinheiro" vira a linha fixa acima do trilho: em texto (aba com sub-abas não usa
                KpiCard) e a barra, visível em todas as sub-abas. */}
            <section aria-label="De onde vem o dinheiro" className="space-y-2">
                <p className="text-sm text-gray-700"
                    title={`Calculado pelo fluxo de caixa. O capital próprio necessário é a maior exposição de caixa do incorporador${mesDaExposicao != null ? ` (mês ${mesDaExposicao})` : ''}; o resto é o que o banco libera, o que os compradores pagam até as chaves (sem o repasse), a permuta e as outras fontes.`}>
                    <span className="font-medium text-gray-900">De onde vem o dinheiro:</span>{' '}
                    {composicao.map((c, i) => (
                        <React.Fragment key={c.chave}>
                            {i > 0 && ' · '}
                            {/* A bolinha liga o texto à cor da barra (a legenda saiu com os cartões). */}
                            <span aria-hidden="true" className="inline-block w-2 h-2 rounded-full align-middle mr-1" style={{ backgroundColor: COR_DO_CAPITAL[c.chave] }} />
                            {ROTULO_DO_CAPITAL[c.chave]} <span className="font-semibold text-gray-900 tabular-nums">{fmtBRL(c.valor)}</span>{' '}
                            <span className="text-slate-600 tabular-nums">({fmtPct(c.pct)})</span>
                        </React.Fragment>
                    ))}
                </p>
                {composicao.some(c => c.pct > 0) && (
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100" role="img"
                        aria-label={composicao.map(c => `${ROTULO_DO_CAPITAL[c.chave]}: ${fmtPct(c.pct)}`).join('; ')}>
                        {composicao.filter(c => c.pct > 0).map(c => (
                            <div key={c.chave} style={{ width: `${c.pct}%`, backgroundColor: COR_DO_CAPITAL[c.chave] }} title={`${ROTULO_DO_CAPITAL[c.chave]}: ${fmtPct(c.pct)}`} />
                        ))}
                    </div>
                )}
            </section>

            <TabsBar<SubAbaDeCapital> nivel={2} tabs={SUB_ABAS} value={subAba} onChange={setSubAba} />

            {subAba === 'financiamento' && (
            <fieldset disabled={!pode} title={!pode ? motivo : undefined} className="imovib-ro min-w-0 border-0 p-0 m-0 grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-[10px] p-6 border border-gray-200 flex flex-col">
                    <div className="mb-6">
                        <div className="flex items-center gap-3 mb-2">
                            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-[6px]">
                                <Landmark className="w-5 h-5" />
                            </div>
                            <h2 className="text-lg font-semibold text-gray-900">Financiamento à produção</h2>
                        </div>
                        <p className="text-slate-500 text-sm">
                            Plano empresário ou banco: quanto o banco financia, quando libera, os juros e como se paga.
                        </p>
                    </div>
                    <div className="space-y-3">
                        <ImovibInputRow
                            label="Financiamento à produção"
                            desc="Percentual do custo de obra"
                            value={study.funding_debt_percent ?? D.funding_debt_percent}
                            onCommit={(v) => salvar({ funding_debt_percent: v ?? 0 })}
                        />
                        {/* 30/11/2026: os juros moravam na aba Dinâmica — o financiamento inteiro se configura aqui. Vazio grava null = o padrão, como lá. */}
                        <ImovibInputRow
                            label="Juros do financiamento"
                            desc="Taxa ao ano sobre o saldo devedor"
                            unidade="% a.a." step="0.1"
                            value={study.financing_rate_annual ?? D.financing_rate_annual} padrao={D.financing_rate_annual}
                            onCommit={(v) => salvar({ financing_rate_annual: v } as ImovibStudyUpdate)}
                        />
                        <ImovibInputRow
                            label="Defasagem da liberação"
                            desc="Meses entre a medição da obra e o dinheiro do banco"
                            unidade="meses" step="1"
                            value={study.financing_release_lag_months ?? D.financing_release_lag_months} padrao={D.financing_release_lag_months}
                            onCommit={(v) => salvar({ financing_release_lag_months: v == null ? null : Math.max(0, Math.round(v)) })}
                        />
                        <ImovibInputRow
                            label="Vendas mínimas para liberar"
                            desc="% do VGV vendável vendido antes da 1ª liberação; o que ficou retido é liberado de uma vez"
                            value={study.financing_min_sales_percent ?? D.financing_min_sales_percent} padrao={D.financing_min_sales_percent}
                            onCommit={(v) => salvar({ financing_min_sales_percent: v })}
                        />
                        <ImovibSelectRow<PremissasDoFinanciamento['jurosNaObra']>
                            id="imovib-capital-juros"
                            label="Juros na obra"
                            desc="Somam ao saldo devedor ou saem do caixa todo mês"
                            value={study.financing_interest_mode ?? D.financing_interest_mode}
                            opcoes={ROTULO_DOS_JUROS_NA_OBRA}
                            onCommit={(v) => salvar({ financing_interest_mode: v })}
                        />
                        <ImovibSelectRow<PremissasDoFinanciamento['amortizaCom']>
                            id="imovib-capital-amortizacao"
                            label="O que amortiza o saldo"
                            desc="Saldo que sobra no fim do estudo é quitado com capital próprio"
                            value={study.financing_amortization ?? D.financing_amortization}
                            opcoes={ROTULO_DA_AMORTIZACAO}
                            onCommit={(v) => salvar({ financing_amortization: v })}
                        />
                    </div>
                </div>

                <div className="bg-white rounded-[10px] p-6 border border-gray-200 flex flex-col">
                    <div className="mb-6">
                        <div className="flex items-center gap-3 mb-2">
                            <div className="p-2 bg-slate-50 text-slate-500 rounded-[6px]">
                                <PieChart className="w-5 h-5" />
                            </div>
                            <h2 className="text-lg font-semibold text-gray-900">Permutas</h2>
                        </div>
                        <p className="text-slate-500 text-sm">Compromissos assumidos em troca do terreno.</p>
                    </div>
                    <div className="space-y-3">
                        <ImovibInputRow
                            label="Permuta financeira"
                            desc="Percentual do VGV que fica com o terrenista"
                            value={study.swap_financial_percent ?? D.swap_financial_percent} padrao={D.swap_financial_percent}
                            onCommit={(v) => salvar({ swap_financial_percent: v })}
                        />
                        <ImovibInputRow
                            label="Permuta física"
                            desc="Percentual das unidades entregues ao terrenista"
                            value={study.swap_physical_percent ?? D.swap_physical_percent} padrao={D.swap_physical_percent}
                            onCommit={(v) => salvar({ swap_physical_percent: v })}
                        />
                    </div>
                </div>
            </fieldset>
            )}

            {subAba === 'fontes' && <ImovibFontesCard study={study} onDataChanged={onDataChanged} />}
            {subAba === 'aportes' && <ImovibAportesCard study={study} resultado={r} onSalvar={salvar} />}
            {subAba === 'socios' && <ImovibSociosCard study={study} resultado={r} />}
        </div>
    );
};

export default ImovibCapitalForm;
