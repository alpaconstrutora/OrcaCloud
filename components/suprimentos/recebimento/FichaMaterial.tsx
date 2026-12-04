import React from 'react';
import {
    resultadoDaFicha,
    type QualidadeDoLote, type RespostaDaFicha, type RespostaDoItemDaFicha,
} from '../../../lib/recebimento';
import type { ItemDaFichaDoMaterial } from '../../../services/recebimentoFonte';

/**
 * Ficha de verificação de UM lote de material controlado na conferência do recebimento
 * (Qualidade SiAC fase 3a — docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md, Task 6).
 *
 * Só o miolo: lote (ou "A granel, sem lote"), validade, cada item ATIVO da ficha com critério e
 * método (conforme / não conforme / não se aplica + observação) e, com algum não conforme, a
 * quantidade reprovada, o destino ("Devolvido" / "Retido aguardando decisão") e o problema. Quem
 * abre (`ConferenciaForm`) decide a moldura: painel lateral no computador, tela cheia no celular.
 *
 * O estado mora em quem abre (fechar a ficha não perde nada); o que vai para a Edge sai de
 * `loteParaEnvio`, e se a ficha está completa quem diz é `fichaMaterialCompleta`/`motivosDaFvm`
 * (lib/recebimento.ts) — a mesma regra que a Edge e o núcleo aplicam.
 *
 * Fornecedor não vê nada disto: a ficha só existe na conferência de quem recebe.
 */

export interface RespostaEmEdicao { status: RespostaDaFicha | null; obs: string }

/** Um lote como está nos campos (texto), antes de virar `QualidadeDoLote`. */
export interface LoteEmEdicao {
    /** Só conta com mais de um lote ("+ outro lote"); um lote só = a quantidade recebida. */
    quantidade: string;
    lote: string;
    semLote: boolean;
    /** 'AAAA-MM-DD' ou vazio. */
    validade: string;
    /** Por id do item da ficha. */
    respostas: Record<string, RespostaEmEdicao>;
    quantidadeReprovada: string;
    destino: 'devolvido' | 'retido' | null;
    problema: string;
}

export const loteVazio = (quantidade = ''): LoteEmEdicao => ({
    quantidade, lote: '', semLote: false, validade: '', respostas: {}, quantidadeReprovada: '', destino: null, problema: '',
});

export const numeroDoCampo = (s: string) => Number(s.replace(',', '.'));

/**
 * O lote no formato da Edge/núcleo. Ficha sem nenhuma resposta = ainda não preenchida
 * (`fichaResultado` nulo → "Preencha a ficha…"); com resposta, o resultado sai das respostas
 * (algum não conforme ⇒ reprovado). Aprovado nunca leva quantidade reprovada, destino nem problema.
 */
export function loteParaEnvio(l: LoteEmEdicao, materialId: string, itens: ItemDaFichaDoMaterial[], quantidade: number): QualidadeDoLote {
    const respostas: RespostaDoItemDaFicha[] = itens
        .filter(i => l.respostas[i.id]?.status)
        .map(i => ({ checklistItemId: i.id, responseStatus: l.respostas[i.id].status, notes: l.respostas[i.id].obs.trim() || null }));
    const resultado = respostas.length > 0 || itens.length === 0 ? resultadoDaFicha(respostas) : null;
    const reprovado = resultado === 'reprovado';
    return {
        controlledItemId: materialId,
        lote: l.semLote ? null : (l.lote.trim() || null),
        semLote: l.semLote,
        validade: l.validade || null,
        quantidade,
        fichaResultado: resultado,
        quantidadeReprovada: reprovado ? numeroDoCampo(l.quantidadeReprovada) : 0,
        destino: reprovado ? l.destino : null,
        problema: reprovado ? (l.problema.trim() || null) : null,
        respostas,
    };
}

/** Material marcado SEM ficha: grava só a marca (um lote 'sem_ficha' com toda a quantidade). */
export const loteSemFicha = (materialId: string, quantidade: number): QualidadeDoLote => ({
    controlledItemId: materialId, lote: null, semLote: false, validade: null, quantidade,
    fichaResultado: 'sem_ficha', quantidadeReprovada: 0, destino: null, problema: null, respostas: [],
});

const CAMPO = 'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 placeholder:text-gray-400 enabled:hover:border-gray-400 disabled:bg-gray-50';
const ROTULO = 'block text-xs font-semibold text-slate-500';
const CARTAO = 'bg-white rounded-[10px] border border-gray-100 shadow-sm p-4 space-y-4';
const OPCAO = 'flex items-center gap-2 min-h-9 text-sm text-gray-800';

const RESPOSTAS: [RespostaDaFicha, string][] = [
    ['conforme', 'Conforme'],
    ['nao_conforme', 'Não conforme'],
    ['nao_aplicavel', 'Não se aplica'],
];

const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

interface Props {
    /** Prefixo dos ids dos campos (único por item/lote). */
    idBase: string;
    itens: ItemDaFichaDoMaterial[];
    valor: LoteEmEdicao;
    /** Quantidade deste lote (limite da reprovada). */
    quantidadeDoLote: number;
    unidade: string;
    onChange: (patch: Partial<LoteEmEdicao>) => void;
    /** O que ainda falta nesta ficha (motivos da regra, sem os da nota fiscal). */
    pendencias: string[];
}

const FichaMaterial: React.FC<Props> = ({ idBase, itens, valor, quantidadeDoLote, unidade, onChange, pendencias }) => {
    const responder = (id: string, patch: Partial<RespostaEmEdicao>) => {
        const atual = valor.respostas[id] ?? { status: null, obs: '' };
        onChange({ respostas: { ...valor.respostas, [id]: { ...atual, ...patch } } });
    };
    const algumNaoConforme = itens.some(i => valor.respostas[i.id]?.status === 'nao_conforme');

    return (
        <div className="space-y-6">
            <div className={CARTAO}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                    <div className="space-y-1.5">
                        <label htmlFor={`${idBase}-lote`} className={ROTULO}>Lote</label>
                        <input id={`${idBase}-lote`} type="text" value={valor.semLote ? '' : valor.lote} disabled={valor.semLote} maxLength={100}
                            onChange={e => onChange({ lote: e.target.value })}
                            title={valor.semLote ? 'Material a granel, sem lote' : undefined}
                            className={CAMPO} />
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor={`${idBase}-validade`} className={ROTULO}>Validade (opcional)</label>
                        <input id={`${idBase}-validade`} type="date" value={valor.validade} onChange={e => onChange({ validade: e.target.value })}
                            className={CAMPO} />
                    </div>
                </div>
                <label className={OPCAO}>
                    <input type="checkbox" checked={valor.semLote} onChange={e => onChange({ semLote: e.target.checked })}
                        className="w-4 h-4 rounded text-blue-600" />
                    A granel, sem lote
                </label>
            </div>

            <div className={CARTAO}>
                <h3 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-3">Itens da ficha</h3>
                {itens.length === 0 ? (
                    <p className="text-sm text-gray-700">A ficha deste material não tem itens a verificar.</p>
                ) : (
                    <ul className="space-y-5">
                        {itens.map(it => {
                            const r = valor.respostas[it.id] ?? { status: null, obs: '' };
                            return (
                                <li key={it.id}>
                                    <fieldset className="space-y-1.5">
                                        <legend className="text-sm font-medium text-gray-900">{it.descricao}</legend>
                                        {(it.criterio || it.metodo) && (
                                            <p className="text-xs text-gray-600">
                                                {[it.criterio ? `Critério: ${it.criterio}` : null, it.metodo ? `Método: ${it.metodo}` : null].filter(Boolean).join(' · ')}
                                            </p>
                                        )}
                                        <div className="flex flex-wrap gap-x-5">
                                            {RESPOSTAS.map(([v, rot]) => (
                                                <label key={v} className={OPCAO}>
                                                    <input type="radio" name={`${idBase}-resp-${it.id}`} checked={r.status === v}
                                                        onChange={() => responder(it.id, { status: v })} className="w-4 h-4 text-blue-600" />
                                                    {rot}
                                                </label>
                                            ))}
                                        </div>
                                        <input type="text" value={r.obs} maxLength={1000} onChange={e => responder(it.id, { obs: e.target.value })}
                                            aria-label={`Observação de ${it.descricao}`}
                                            placeholder={r.status === 'nao_aplicavel' ? 'Observação (obrigatória em "não se aplica")' : 'Observação (opcional)'}
                                            className={CAMPO} />
                                    </fieldset>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            {algumNaoConforme && (
                <div className={CARTAO}>
                    <h3 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-3">Não conforme</h3>
                    <div className="space-y-1.5">
                        <label htmlFor={`${idBase}-reprovada`} className={ROTULO}>Quantidade reprovada</label>
                        <input id={`${idBase}-reprovada`} type="text" inputMode="decimal" value={valor.quantidadeReprovada}
                            onChange={e => onChange({ quantidadeReprovada: e.target.value })}
                            className={`${CAMPO} tabular-nums`} />
                        <p className="text-xs text-gray-600">Até {qtd(quantidadeDoLote)} {unidade} (o lote). O resto do lote fica aceito.</p>
                    </div>
                    <fieldset className="space-y-1.5">
                        <legend className={`${ROTULO} mb-1.5`}>Destino do reprovado</legend>
                        {([['devolvido', 'Devolvido'], ['retido', 'Retido aguardando decisão']] as const).map(([v, rot]) => (
                            <label key={v} className={OPCAO}>
                                <input type="radio" name={`${idBase}-destino`} checked={valor.destino === v} onChange={() => onChange({ destino: v })}
                                    className="w-4 h-4 text-blue-600" />
                                {rot}
                            </label>
                        ))}
                    </fieldset>
                    <div className="space-y-1.5">
                        <label htmlFor={`${idBase}-problema`} className={ROTULO}>Problema</label>
                        <input id={`${idBase}-problema`} type="text" value={valor.problema} maxLength={1000}
                            onChange={e => onChange({ problema: e.target.value })}
                            placeholder="O que estava errado (vai para a não conformidade)"
                            className={CAMPO} />
                    </div>
                </div>
            )}

            {pendencias.length > 0 && (
                <div className="space-y-1">
                    {pendencias.map(m => <p key={m} className="text-xs text-red-700">{m}</p>)}
                </div>
            )}
        </div>
    );
};

export default FichaMaterial;
