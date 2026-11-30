import React, { useEffect, useRef, useState } from 'react';
import { ImovibStudy } from '../types';
import { imovibService } from '../services/imovibService';
import { Calendar, Percent, Save, TrendingUp } from 'lucide-react';
import { IMOVIB_DEFAULTS } from '../constants/imovibDefaults';
import { useImovibMath } from '../hooks/useImovibMath';
import { useToast } from '../hooks/useToast';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import ImovibIndiceDeCorrecao from './ImovibIndiceDeCorrecao';
import type { ImovibStudyUpdate } from '../types';

interface ImovibDynamicFormProps {
    study: ImovibStudy;
    onDataChanged: () => void;
}

const ImovibDynamicForm: React.FC<ImovibDynamicFormProps> = ({ study, onDataChanged }) => {
    const [saving, setSaving] = useState(false);
    const { showToast } = useToast();
    const { pode, motivo } = useImovibEdicao();

    // Padrões vêm de IMOVIB_DEFAULTS — os MESMOS que o motor usa quando o campo está vazio.
    const D = IMOVIB_DEFAULTS;
    // No modo Completo com rubricas, imposto e corretagem vêm do CAPEX
    // (categorias 5 e 7) — estes campos não entram no cálculo.
    const { capexRubricasAtivas } = useImovibMath(study);
    // Item 6.3: fora do regime manual o imposto vem do regime, não deste campo.
    const impostoPeloRegime = (study.tax_regime ?? 'manual') !== 'manual';
    const motivoDeducoesForaDoCalculo = 'No modo Completo do Orçamento (CAPEX), imposto e corretagem vêm das rubricas das categorias 5 e 7. Este campo não entra no cálculo.';
    const initial = (v: number | null | undefined, padrao: number) => String(v ?? padrao);

    const [constructionDurationMonths, setConstructionDurationMonths] = useState(initial(study.construction_duration_months, D.construction_duration_months));
    const [salesDurationMonths, setSalesDurationMonths] = useState(initial(study.sales_duration_months, D.sales_duration_months));
    const [constructionStartMonth, setConstructionStartMonth] = useState(initial(study.construction_start_month, D.construction_start_month));
    const [salesStartMonth, setSalesStartMonth] = useState(initial(study.sales_start_month, D.sales_start_month));

    const [inflationRate, setInflationRate] = useState(initial(study.inflation_rate, D.inflation_rate));
    const [discountRate, setDiscountRate] = useState(initial(study.discount_rate, D.discount_rate));
    // Item 4.5 do plano 2026-11-11: de onde vem a TMA (vai para o Excel e, na Fase 10, para o memorial).
    const [origemDaTma, setOrigemDaTma] = useState(study.discount_rate_basis ?? '');
    const salvarOrigemDaTma = async () => {
        const texto = origemDaTma.trim();
        if (texto === (study.discount_rate_basis ?? '').trim()) return;
        try {
            await imovibService.updateStudy(study.id, { discount_rate_basis: texto || null });
            onDataChanged();
        } catch (e) {
            console.error(e);
            showToast(`Erro ao salvar a origem da TMA: ${(e as Error).message}`, 'error');
        }
    };

    // Advanced Finance
    const [taxRate, setTaxRate] = useState(initial(study.tax_rate, D.tax_rate));
    const [brokerageFee, setBrokerageFee] = useState(initial(study.brokerage_fee, D.brokerage_fee));
    // "% Financiado" saiu daqui (item 5.2): duplicava "Financ. à Produção" de
    // Receitas e Capital. Mesma regra do motor (useImovibMath, `actualFinPct`):
    // funding_debt_percent preenchido (inclusive 0) vale; vazio → financing_percent
    // legado. A tela mostra esse mesmo valor efetivo, só leitura.
    const usaLegado = study.funding_debt_percent == null;
    const financiadoEfetivo = usaLegado ? (study.financing_percent ?? D.financing_percent) : study.funding_debt_percent!;
    const financiadoOrigem = usaLegado && (study.financing_percent ?? 0) > 0
        ? 'valor legado deste estudo — passe a defini-lo na aba Capital'
        : 'definido na aba Capital';
    const [financingRateAnnual, setFinancingRateAnnual] = useState(initial(study.financing_rate_annual, D.financing_rate_annual));

    // Índices de correção (item 1.7 do plano 2026-11-11): gravam direto, campo a campo.
    const salvarCampos = async (campos: ImovibStudyUpdate) => {
        try {
            await imovibService.updateStudy(study.id, campos);
            onDataChanged();
        } catch (e) {
            console.error(e);
            showToast(`Erro ao salvar o índice de correção: ${(e as Error).message}`, 'error');
        }
    };
    const inflacaoGeral = study.inflation_rate ?? D.inflation_rate;

    type CampoNumerico = 'construction_duration_months' | 'sales_duration_months' | 'construction_start_month' | 'sales_start_month'
        | 'inflation_rate' | 'discount_rate' | 'tax_rate' | 'brokerage_fee' | 'financing_rate_annual';
    const INTEIROS: CampoNumerico[] = ['construction_duration_months', 'sales_duration_months', 'construction_start_month', 'sales_start_month'];

    /**
     * Grava UM campo ao sair dele, só se mudou (pendência da Fase 1 do plano
     * 2026-11-11). Vazio grava vazio (`null`) e o campo volta a mostrar o padrão — o
     * motor usa o padrão quando a coluna está vazia; antes, apagar gravava 0 e cada
     * saída de campo regravava os nove. Valor impossível (mês 0) é gravado como veio
     * e o motor avisa (cronograma_invalido) em vez de esconder.
     */
    // O que o banco tem agora, campo a campo: o estudo da tela só muda na recarga, e A → B → A
    // antes dela compararia com o A velho e não gravaria a volta (revisão das pendências).
    const gravados = useRef<Partial<Record<CampoNumerico, number | null>>>({});
    useEffect(() => { gravados.current = {}; }, [study]);
    const salvarNumero = async (campo: CampoNumerico, texto: string, setTexto: (t: string) => void) => {
        const t = texto.trim();
        const n = t === '' ? NaN : INTEIROS.includes(campo) ? parseInt(t, 10) : parseFloat(t);
        const valor = Number.isNaN(n) ? null : n;
        setTexto(String(valor ?? D[campo]));
        const gravado = campo in gravados.current ? gravados.current[campo] ?? null : study[campo] ?? null;
        // Coluna vazia mostra o padrão: sair do campo com o padrão nele não muda nada.
        if (valor === gravado || (gravado === null && valor === D[campo])) return;
        try {
            setSaving(true);
            await imovibService.updateStudy(study.id, { [campo]: valor } as ImovibStudyUpdate);
            gravados.current[campo] = valor;
            onDataChanged();
        } catch (e) {
            console.error(e);
            showToast(`Erro ao salvar as premissas dinâmicas: ${(e as Error).message}`, 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="bg-white rounded-[10px] p-6 border border-gray-100 shadow-sm mb-6">
            <div className="flex items-center justify-between mb-6 border-b border-gray-100 pb-3">
                <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-blue-600" />
                    Premissas Dinâmicas (Macroeconomia e Tempo)
                </h3>
                {saving && (
                    <span className="flex items-center gap-2 text-xs font-medium text-blue-600">
                        <Save className="w-3 h-3 animate-pulse" />
                        Salvando...
                    </span>
                )}
            </div>

            {/* Cada campo grava ao sair dele (salvarNumero). */}
            <fieldset disabled={!pode} title={!pode ? motivo : undefined} className="imovib-ro min-w-0 border-0 p-0 m-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Time Parameters */}
                <div className="space-y-4">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-900 border-b border-gray-100 pb-3">
                        <Calendar className="w-4 h-4" /> Cronograma (Meses)
                    </h4>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                        <div>
                            <label htmlFor="imovib-construction_duration_months" className="block text-xs font-semibold text-slate-500 mb-1.5">Duração Obras (Meses)</label>
                            <input
                                type="number"
                                id="imovib-construction_duration_months"
                                value={constructionDurationMonths}
                                onChange={(e) => setConstructionDurationMonths(e.target.value)}
                                onBlur={() => void salvarNumero('construction_duration_months', constructionDurationMonths, setConstructionDurationMonths)}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label htmlFor="imovib-construction_start_month" className="block text-xs font-semibold text-slate-500 mb-1.5">Mês Início Obras</label>
                            <input
                                type="number"
                                id="imovib-construction_start_month"
                                value={constructionStartMonth}
                                onChange={(e) => setConstructionStartMonth(e.target.value)}
                                onBlur={() => void salvarNumero('construction_start_month', constructionStartMonth, setConstructionStartMonth)}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label htmlFor="imovib-sales_duration_months" className="block text-xs font-semibold text-slate-500 mb-1.5">Duração Vendas (Meses)</label>
                            <input
                                type="number"
                                id="imovib-sales_duration_months"
                                value={salesDurationMonths}
                                onChange={(e) => setSalesDurationMonths(e.target.value)}
                                onBlur={() => void salvarNumero('sales_duration_months', salesDurationMonths, setSalesDurationMonths)}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label htmlFor="imovib-sales_start_month" className="block text-xs font-semibold text-slate-500 mb-1.5">Mês Início Vendas</label>
                            <input
                                type="number"
                                id="imovib-sales_start_month"
                                value={salesStartMonth}
                                onChange={(e) => setSalesStartMonth(e.target.value)}
                                onBlur={() => void salvarNumero('sales_start_month', salesStartMonth, setSalesStartMonth)}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                    </div>
                </div>

                {/* Macro Parameters */}
                <div className="space-y-4">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-900 border-b border-gray-100 pb-3">
                        <Percent className="w-4 h-4" /> Variáveis Macro (%)
                    </h4>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                        <div>
                            <label htmlFor="imovib-inflation_rate" className="block text-xs font-semibold text-slate-500 mb-1.5" title="Corrige receita e custo quando o índice das vendas ou da obra fica vazio, e deflaciona a visão real.">Inflação geral (% a.m.)</label>
                            <input
                                type="number"
                                step="0.01"
                                id="imovib-inflation_rate"
                                value={inflationRate}
                                onChange={(e) => setInflationRate(e.target.value)}
                                onBlur={() => void salvarNumero('inflation_rate', inflationRate, setInflationRate)}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label htmlFor="imovib-discount_rate" className="block text-xs font-semibold text-slate-500 mb-1.5">TMA / Desconto (Ano)</label>
                            <input
                                type="number"
                                step="0.1"
                                id="imovib-discount_rate"
                                value={discountRate}
                                onChange={(e) => setDiscountRate(e.target.value)}
                                onBlur={() => void salvarNumero('discount_rate', discountRate, setDiscountRate)}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                        <div className="col-span-2">
                            <label htmlFor="imovib-origem-tma" className="block text-xs font-semibold text-slate-500 mb-1.5">De onde vem esta taxa</label>
                            <input
                                id="imovib-origem-tma"
                                type="text"
                                value={origemDaTma}
                                placeholder="Ex.: CDI + 4 p.p., custo de oportunidade dos sócios"
                                onChange={(e) => setOrigemDaTma(e.target.value)}
                                onBlur={() => void salvarOrigemDaTma()}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Índices de correção: obra e vendas separados (item 1.7). */}
            <div className="mt-8 pt-8 border-t border-gray-100 space-y-4">
                <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-900 border-b border-gray-100 pb-3">
                    <Percent className="w-4 h-4" /> Índices de correção
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <ImovibIndiceDeCorrecao
                        rotulo="Índice da obra"
                        campoNome="inflation_index_obra"
                        campoTaxa="cost_index_rate_monthly"
                        nome={study.inflation_index_obra}
                        taxa={study.cost_index_rate_monthly}
                        inflacaoGeral={inflacaoGeral}
                        organizationId={study.organization_id}
                        salvar={salvarCampos}
                    />
                    <ImovibIndiceDeCorrecao
                        rotulo="Índice das vendas"
                        campoNome="inflation_index_vendas"
                        campoTaxa="sales_index_rate_monthly"
                        nome={study.inflation_index_vendas}
                        taxa={study.sales_index_rate_monthly}
                        inflacaoGeral={inflacaoGeral}
                        organizationId={study.organization_id}
                        salvar={salvarCampos}
                    />
                </div>
            </div>

            {/* Advanced Finance */}
            <div className="mt-8 pt-8 border-t border-gray-100 grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-900 border-b border-gray-100 pb-3">
                        Deduções Diretas (%)
                    </h4>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                        <div>
                            <label htmlFor="imovib-tax_rate" className="block text-xs font-semibold text-slate-500 mb-1.5">Impostos (Ex: RET)</label>
                            <input
                                type="number"
                                step="0.01"
                                id="imovib-tax_rate"
                                value={taxRate}
                                onChange={(e) => setTaxRate(e.target.value)}
                                onBlur={() => void salvarNumero('tax_rate', taxRate, setTaxRate)}
                                disabled={capexRubricasAtivas || impostoPeloRegime}
                                title={impostoPeloRegime ? 'O imposto vem do regime tributário escolhido em Orçamento (CAPEX): este campo não entra no cálculo.' : capexRubricasAtivas ? motivoDeducoesForaDoCalculo : undefined}
                                className="disabled:opacity-50 disabled:cursor-not-allowed w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none text-sm transition-colors text-red-700 enabled:hover:border-gray-400 disabled:bg-gray-50"
                            />
                        </div>
                        <div>
                            <label htmlFor="imovib-brokerage_fee" className="block text-xs font-semibold text-slate-500 mb-1.5">Comissão / Marketing</label>
                            <input
                                type="number"
                                step="0.01"
                                id="imovib-brokerage_fee"
                                value={brokerageFee}
                                onChange={(e) => setBrokerageFee(e.target.value)}
                                onBlur={() => void salvarNumero('brokerage_fee', brokerageFee, setBrokerageFee)}
                                disabled={capexRubricasAtivas}
                                title={capexRubricasAtivas ? motivoDeducoesForaDoCalculo : undefined}
                                className="disabled:opacity-50 disabled:cursor-not-allowed w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none text-sm transition-colors text-red-700 enabled:hover:border-gray-400 disabled:bg-gray-50"
                            />
                        </div>
                        <div className={`col-span-2 text-xs ${capexRubricasAtivas ? 'text-amber-700' : 'text-gray-500'}`}>
                            {capexRubricasAtivas
                                ? motivoDeducoesForaDoCalculo
                                : 'Calculadas como % direto sobre o VGV da receita bruta mensal de vendas.'}
                        </div>
                    </div>
                </div>

                <div className="space-y-4">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-900 border-b border-gray-100 pb-3">
                        Financiamento Obra (Plano Empresarial)
                    </h4>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                        <div>
                            <span className="block text-xs font-semibold text-slate-500 mb-1.5">% Financiado</span>
                            <div
                                title={`Valor usado no cálculo — ${financiadoOrigem}.`}
                                className="w-full h-9 px-3 flex items-center bg-gray-50 border border-gray-100 rounded-[6px] text-sm text-gray-700"
                            >
                                {financiadoEfetivo.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%
                            </div>
                            <span className="block text-xs text-gray-500 mt-1.5">{financiadoOrigem}</span>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Juros (a.a %)</label>
                            <input
                                type="number"
                                step="0.1"
                                id="imovib-financing_rate_annual"
                                value={financingRateAnnual}
                                onChange={(e) => setFinancingRateAnnual(e.target.value)}
                                onBlur={() => void salvarNumero('financing_rate_annual', financingRateAnnual, setFinancingRateAnnual)}
                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none text-sm transition-colors enabled:hover:border-gray-400"
                            />
                        </div>
                        <div className="col-span-2 text-xs text-gray-500">
                            O banco assume essa % do custo de obra mensal. Receitas futuras pagam a dívida e juros.
                        </div>
                    </div>
                </div>
            </div>
            </fieldset>
        </div>
    );
};

export default ImovibDynamicForm;
