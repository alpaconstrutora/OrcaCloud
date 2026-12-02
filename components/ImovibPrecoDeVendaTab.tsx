import React, { useState } from 'react';
import { LayoutList, Zap } from 'lucide-react';
import MoneyCentsInput from './ui/MoneyCentsInput';
import { imovibService } from '../services/imovibService';
import { useToast } from '../hooks/useToast';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import type { ImovibMathResult } from '../hooks/useImovibMath';
import { vgvSimplificadoAtivo } from '../utils/imovibMotor';
import type { ImovibBlock, ImovibStudy, ImovibStudyUpdate } from '../types';

/**
 * Receitas › Preço e VGV (pedido do usuário, 02/12/2026): o preço de venda é receita — o preço/m² por torre saiu de
 * Orçamento › Custo de obra e mora AQUI (§18.1, uma operação um lugar; Orçamento só mostra). E o modo do VGV, no
 * desenho do CAPEX: Completo (como sempre foi — espelho de vendas, ou área vendável × preço/m² na torre sem espelho)
 * ou Simplificado (unidades à venda × preço médio por unidade). Simplificado sem preço = Completo (regra do motor,
 * `vgvSimplificadoAtivo`).
 */

const CAMPO = 'w-40 h-9 px-3 bg-white border border-gray-300 rounded-[6px] focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm font-medium text-slate-800 text-right enabled:hover:border-gray-400';
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const brl2 = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });

const BOTAO_DO_MODO = (ativo: boolean) => `flex items-center gap-1.5 h-8 px-3 rounded-[6px] font-medium text-[13px] transition-all ${ativo ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:text-slate-700'}`;

interface Props {
    study: ImovibStudy;
    math: ImovibMathResult;
    onDataChanged: () => void;
}

const ImovibPrecoDeVendaTab: React.FC<Props> = ({ study, math, onDataChanged }) => {
    const { showToast } = useToast();
    const { pode, motivo } = useImovibEdicao();
    const [modo, setModo] = useState<'detailed' | 'simplified'>(study.revenue_mode ?? 'detailed');
    const [precoMedio, setPrecoMedio] = useState<number | null>(null);
    const [precosDaTorre, setPrecosDaTorre] = useState<Record<string, number>>({});

    const simplificado = vgvSimplificadoAtivo(study);
    const unidades = math.produto.unidadesVendaveis;
    const ticket = math.produto.ticketMedio;
    const precoGravado = study.revenue_simplified_unit_price ?? 0;
    // Equivalente por m² (pedido de 02/12/2026): preço por unidade ÷ área privativa média das unidades à venda com área
    // (as sem área ficam fora da média, como no R$/m² do motor). Os dois campos andam juntos; grava-se o por unidade.
    const [precoM2, setPrecoM2] = useState<number | null>(null);
    const unidadesComArea = unidades - math.produto.unidadesSemArea;
    const areaMedia = unidadesComArea > 0 && math.areaPrivativaVendavel > 0 ? math.areaPrivativaVendavel / unidadesComArea : null;
    const centavos = (x: number) => Math.round(x * 100) / 100;
    const precoNaTela = precoMedio ?? precoGravado;
    const m2NaTela = precoM2 ?? (areaMedia && precoNaTela > 0 ? centavos(precoNaTela / areaMedia) : 0);

    const salvar = async (campos: ImovibStudyUpdate, erro: string): Promise<boolean> => {
        try {
            await imovibService.updateStudy(study.id, campos);
            onDataChanged();
            return true;
        } catch (e) {
            console.error(erro, campos, e);
            showToast(`${erro}: ${(e as Error).message}`, 'error');
            return false;
        }
    };

    const trocarModo = async (novo: 'detailed' | 'simplified') => {
        if (novo === modo) return;
        const anterior = modo;
        setModo(novo);
        // O app já sabe o preço médio de hoje: ao passar para o Simplificado sem preço, começa por ele (o VGV não pula).
        const campos: ImovibStudyUpdate = novo === 'simplified' && !precoGravado && ticket && ticket > 0
            ? { revenue_mode: novo, revenue_simplified_unit_price: Math.round(ticket * 100) / 100 }
            : { revenue_mode: novo };
        if (!(await salvar(campos, 'Erro ao salvar o modo do VGV'))) setModo(anterior);
    };

    const gravarPrecoMedio = async (valor = precoMedio) => {
        setPrecoM2(null);
        if (valor == null || valor === precoGravado) { setPrecoMedio(null); return; }
        await salvar({ revenue_simplified_unit_price: valor || null }, 'Erro ao salvar o preço médio por unidade');
        setPrecoMedio(null);
    };

    // Digitar o R$/m² recalcula o por unidade na hora (o que vai ao banco).
    const mudarPrecoM2 = (m2: number) => {
        setPrecoM2(m2);
        if (areaMedia) setPrecoMedio(centavos(m2 * areaMedia));
    };

    // Só grava o que mudou: sair do campo sem editar não cria a linha do bloco (imovibService.salvarEconomiaDoBloco).
    const gravarPrecoDaTorre = async (block: ImovibBlock) => {
        const valor = precosDaTorre[block.id];
        try {
            if (valor != null && valor !== (block.sales_price_sqm || 0)) {
                await imovibService.salvarEconomiaDoBloco(block, { sales_price_sqm: valor });
                onDataChanged();
            }
        } catch (e) {
            console.error('Falha ao salvar o preço de venda da torre', e);
            showToast(`Erro ao salvar o preço de venda de ${block.name}: ${(e as Error).message}`, 'error');
        } finally {
            setPrecosDaTorre(prev => { const n = { ...prev }; delete n[block.id]; return n; });
        }
    };

    const blocos = study.blocks ?? [];
    return (
        <section aria-label="Preço e VGV" className="bg-white rounded-[10px] p-6 border border-gray-200 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-gray-900">Como o VGV é calculado</h2>
                    <p className="text-sm text-gray-600 mt-1">
                        {modo === 'simplified'
                            ? 'Simplificado: unidades à venda × preço médio por unidade. Os preços do espelho e o preço/m² das torres ficam fora do cálculo.'
                            : 'Completo: o preço de cada unidade do espelho de vendas; torre sem espelho, área privativa vendável × preço/m² da torre.'}
                    </p>
                </div>
                <fieldset disabled={!pode} title={!pode ? motivo : undefined} aria-label="Modo do VGV"
                    className="imovib-ro min-w-0 border-0 m-0 flex items-center h-9 bg-slate-100 rounded-[6px] p-0.5 gap-0.5 shrink-0">
                    <button type="button" aria-pressed={modo === 'detailed'} onClick={() => void trocarModo('detailed')} className={BOTAO_DO_MODO(modo === 'detailed')}>
                        <LayoutList className="w-3.5 h-3.5" aria-hidden="true" /> Completo
                    </button>
                    <button type="button" aria-pressed={modo === 'simplified'} onClick={() => void trocarModo('simplified')} className={BOTAO_DO_MODO(modo === 'simplified')}>
                        <Zap className="w-3.5 h-3.5" aria-hidden="true" /> Simplificado
                    </button>
                </fieldset>
            </div>

            <p className="text-sm text-gray-700" data-testid="vgv-resumo">
                VGV <span className="font-semibold text-gray-900 tabular-nums">{math.vgvTotal > 0 ? brl(math.vgvTotal) : '—'}</span>
                {' · '}{unidades.toLocaleString('pt-BR')} {unidades === 1 ? 'unidade' : 'unidades'} à venda
                {ticket != null && <> · preço médio <span className="font-semibold text-gray-900 tabular-nums">{brl(ticket)}</span> por unidade</>}
                {math.produto.vgvPorM2Privativo != null && <> · <span className="tabular-nums">{brl(math.produto.vgvPorM2Privativo)}</span>/m² privativo</>}
            </p>

            {modo === 'simplified' && (
                <fieldset disabled={!pode} title={!pode ? motivo : undefined} className="imovib-ro min-w-0 border-0 p-0 m-0 bg-slate-50 border border-slate-200 rounded-[10px] p-4 space-y-2">
                    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                        <div className="space-y-1.5">
                            <label htmlFor="imovib-preco-medio" className="block text-xs font-semibold text-slate-500">Preço médio de venda por unidade (R$)</label>
                            <MoneyCentsInput id="imovib-preco-medio" value={precoNaTela}
                                onChange={v => { setPrecoM2(null); setPrecoMedio(v === '' ? 0 : Number(v)); }} onBlur={() => void gravarPrecoMedio()} className={CAMPO} />
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor="imovib-preco-medio-m2" className="block text-xs font-semibold text-slate-500">Equivalente por m² privativo (R$/m²)</label>
                            <span className="inline-flex" title={areaMedia ? undefined : 'Sem área privativa nas unidades à venda: não há m² para converter.'}>
                                <MoneyCentsInput id="imovib-preco-medio-m2" value={m2NaTela} disabled={!areaMedia}
                                    onChange={v => mudarPrecoM2(v === '' ? 0 : Number(v))} onBlur={() => void gravarPrecoMedio()} className={CAMPO} />
                            </span>
                        </div>
                        {areaMedia && (
                            <span className="text-sm text-slate-600 pb-2 tabular-nums">
                                área privativa média {areaMedia.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {simplificado ? (
                            <span className="text-sm text-slate-700 tabular-nums">
                                {unidades.toLocaleString('pt-BR')} × {brl2(precoGravado)} = <span className="font-semibold text-slate-900">{brl(math.vgvTotal)}</span>
                            </span>
                        ) : (
                            // §8: aviso só quando muda o cálculo — sem preço o motor segue o Completo.
                            <span className="text-sm text-amber-700">Sem o preço médio, o VGV segue o Completo.</span>
                        )}
                    </div>
                    {/* Permutadas não entram: a parte do terrenista sai das unidades à venda (motor). */}
                    <p className="text-xs text-slate-600">Unidades à venda: as do espelho (sem as permutadas e as fora do empreendimento) e, em torre sem espelho, as das tipologias vendáveis.</p>
                </fieldset>
            )}

            {blocos.length > 0 && (
                <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-gray-900">Por torre</h3>
                    <fieldset disabled={!pode} title={!pode ? motivo : undefined} className="imovib-ro min-w-0 border-0 p-0 m-0 divide-y divide-gray-100 border-y border-gray-100">
                        {blocos.map(block => {
                            const v = math.vgvPorBloco[block.id];
                            // Unidades do espelho à venda sem preço: o motor as avalia por área × preço/m² da torre.
                            const semPreco = v?.fonte === 'espelho'
                                ? (study.unit_instances ?? []).filter(i => i.block_id === block.id && !i.fora_do_vgv && i.status !== 'PERMUTADO' && !((i.price ?? 0) > 0)).length
                                : 0;
                            const quandoConta = v?.fonte === 'preco_m2' ? 'Entra no VGV: área privativa vendável × preço/m²'
                                : v?.fonte === 'preco_medio' ? 'Fora do cálculo: no Simplificado o VGV é unidades × preço médio'
                                    : semPreco > 0 ? `VGV pelo espelho; o preço/m² vale para ${semPreco === 1 ? 'a unidade' : `as ${semPreco} unidades`} sem preço`
                                        : 'VGV pelo espelho: todas as unidades têm preço, o preço/m² fica fora do cálculo';
                            return (
                                <div key={block.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                                    <span className="text-sm font-medium text-slate-700 min-w-[120px]">{block.name}</span>
                                    {/* Pedido de 02/12/2026: editável sempre, aqui; ao lado, quando o valor entra no cálculo. */}
                                    <label className="flex text-xs font-semibold text-slate-500 items-center gap-2">
                                        Preço de venda
                                        <MoneyCentsInput id={`imovib-preco-torre-${block.id}`} value={precosDaTorre[block.id] ?? block.sales_price_sqm ?? 0}
                                            onChange={x => setPrecosDaTorre(prev => ({ ...prev, [block.id]: x === '' ? 0 : Number(x) }))}
                                            onBlur={() => void gravarPrecoDaTorre(block)} className={CAMPO} />
                                        <span className="text-slate-500">/m²</span>
                                    </label>
                                    <span className={`text-sm ${semPreco > 0 || v?.fonte === 'preco_m2' ? 'text-slate-700' : 'text-slate-600'}`}>{quandoConta}</span>
                                    <span className="ml-auto text-sm text-slate-700">VGV da torre <span className="font-semibold text-slate-900 tabular-nums">{v && v.vgv > 0 ? brl(v.vgv) : '—'}</span></span>
                                </div>
                            );
                        })}
                    </fieldset>
                </div>
            )}
        </section>
    );
};

export default ImovibPrecoDeVendaTab;
