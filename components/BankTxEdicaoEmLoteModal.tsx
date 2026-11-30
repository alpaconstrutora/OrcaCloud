import React, { useState } from 'react';
import CostCenterSelect, { CostCenterOption } from './CostCenterSelect';
import PlanoContasSelect from './PlanoContasSelect';
import ClientSelect, { type ClientOption } from './ClientSelect';
import SupplierSelect, { type SupplierOption } from './SupplierSelect';
import { X, AlertTriangle, Loader2, Tag, EyeOff } from 'lucide-react';
import { formatMoney } from './ui/Format';
import type { BankTransaction } from '../types';

interface ItemOption {
    id: string;
    name: string;
}

interface BankTxEdicaoEmLoteModalProps {
    transactions: BankTransaction[];
    categories: string[];
    /** Cadastros com id/documento — abrem os drawers padrão (ClientSelect/SupplierSelect).
     *  O extrato grava o NOME da contraparte; o drawer resolve id → nome ao escolher. */
    clienteRegistros: ClientOption[];
    credorRegistros: SupplierOption[];
    projects: ItemOption[];
    costCenters: CostCenterOption[];
    /** Plano de Contas (plano_de_contas) — dimensão distinta de Centro de Custo e de Categoria.
     *  `name` cru (o drawer já mostra o código ao lado). */
    planoContas: Array<ItemOption & { code?: string | null }>;
    /** Opcional: aba Extrato. Organizações para onde os lançamentos podem ir (as que a conta
     *  atende e o usuário grava). Sem a prop, o campo não aparece (Pendentes). */
    organizacoes?: ItemOption[];
    onClose: () => void;
    /** "Ignorar lançamentos": marca os selecionados como IGNORED (saem do saldo e das
     *  pendências, ficam no Extrato como "Ignorado"; reversível). O pai confirma com
     *  useConfirm e grava; devolve true se ignorou — aí o modal fecha. */
    onIgnore?: () => Promise<boolean>;
    onSave: (fields: Partial<Pick<BankTransaction, 'category' | 'counterparty_name' | 'project_id' | 'cost_center_id' | 'plano_de_contas_id' | 'organization_id'>>) => Promise<void>;
}

const BankTxEdicaoEmLoteModal: React.FC<BankTxEdicaoEmLoteModalProps> = ({
    transactions, categories, clienteRegistros, credorRegistros, projects, costCenters, planoContas, organizacoes, onClose, onIgnore, onSave,
}) => {
    const [ignoring, setIgnoring] = useState(false);
    async function handleIgnorar() {
        if (!onIgnore) return;
        setIgnoring(true);
        setErrorMsg(null);
        try {
            if (await onIgnore()) onClose();
        } catch (err: unknown) {
            setErrorMsg(err instanceof Error ? err.message : String(err));
        } finally {
            setIgnoring(false);
        }
    }
    const [category, setCategory] = useState('');
    const [clientName, setClientName] = useState('');
    const [supplierName, setSupplierName] = useState('');
    const [projectId, setProjectId] = useState('');
    const [costCenterId, setCostCenterId] = useState('');
    const [planoContasId, setPlanoContasId] = useState('');
    const [organizationId, setOrganizationId] = useState('');
    const [saving, setSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const totalValor = transactions.reduce((s, t) => s + (t.amount ?? 0), 0);

    const contrapartes = [...new Set(transactions.map(t => t.counterparty_name ?? ''))];
    const mixedContraparte = contrapartes.length > 1;

    const entityName = clientName || supplierName;
    const noneChanged = !category && !entityName && !projectId && !costCenterId && !planoContasId && !organizationId;

    async function handleSalvar() {
        setSaving(true);
        setErrorMsg(null);
        try {
            const fields: Partial<Pick<BankTransaction, 'category' | 'counterparty_name' | 'project_id' | 'cost_center_id' | 'plano_de_contas_id' | 'organization_id'>> = {};
            if (category) fields.category = category;
            if (entityName) fields.counterparty_name = entityName;
            if (projectId) fields.project_id = projectId;
            if (costCenterId) fields.cost_center_id = costCenterId;
            if (planoContasId) fields.plano_de_contas_id = planoContasId;
            if (organizationId) fields.organization_id = organizationId;
            await onSave(fields);
            onClose();
        } catch (err: unknown) {
            setErrorMsg(err instanceof Error ? err.message : String(err));
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">

                {/* Header */}
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
                    <div>
                        <h2 className="text-lg font-black text-gray-900">Edição em Lote</h2>
                        <p className="text-xs text-gray-400 mt-0.5">
                            {transactions.length} lançamento{transactions.length !== 1 ? 's' : ''} selecionado{transactions.length !== 1 ? 's' : ''} · {formatMoney(totalValor)}
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        disabled={saving}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 transition-colors disabled:opacity-50"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="overflow-y-auto flex-1 px-6 py-4 space-y-5">

                    {/* Aviso contrapartes misturadas */}
                    {mixedContraparte && (
                        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs">
                            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            <span>
                                Os lançamentos selecionados têm <strong>{contrapartes.length} contrapartes distintas</strong>.
                                A edição se aplica a todos igualmente.
                            </span>
                        </div>
                    )}

                    {/* Lista resumida */}
                    <div className="bg-gray-50 rounded-2xl border border-gray-100 divide-y divide-gray-100 max-h-36 overflow-y-auto">
                        {transactions.map(t => (
                            <div key={t.id} className="flex items-center justify-between px-4 py-2 text-xs">
                                <span className="text-gray-700 font-medium truncate max-w-[60%]">
                                    {t.description_normalized ?? t.description_raw ?? '—'}
                                </span>
                                <span className="text-gray-500 font-bold flex-shrink-0 ml-2">
                                    {t.direction === 'DEBIT' ? '-' : '+'} {formatMoney(t.amount)}
                                </span>
                            </div>
                        ))}
                    </div>

                    {errorMsg && (
                        <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            <span>{errorMsg}</span>
                        </div>
                    )}

                    {/* Campos de edição */}
                    <div className="space-y-4">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-gray-400 pb-1 border-b border-gray-100">
                            <Tag className="w-3.5 h-3.5" />
                            Alterar campos — deixe vazio para não alterar
                        </div>

                        {organizacoes && (
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Organização</label>
                                <select
                                    value={organizationId}
                                    onChange={e => setOrganizationId(e.target.value)}
                                    disabled={saving || organizacoes.length < 2}
                                    title={organizacoes.length < 2 ? 'A conta só atende a organização dona. Para lançar em outra, marque "Atende também" na conta (Minha Organização › Contas).' : undefined}
                                    className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-700 outline-none focus:border-blue-400 disabled:opacity-50 enabled:hover:border-gray-400 disabled:bg-gray-50"
                                >
                                    <option value="">— Não alterar —</option>
                                    {organizacoes.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                                </select>
                                {organizationId && (
                                    <p className="text-xs text-gray-500 mt-1">
                                        Obra, Centro de Custo e Plano de Contas de outra organização são limpos. Lançamento conciliado não muda.
                                    </p>
                                )}
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Categoria</label>
                            <select
                                value={category}
                                onChange={e => setCategory(e.target.value)}
                                disabled={saving}
                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-700 outline-none focus:border-blue-400 disabled:opacity-50 enabled:hover:border-gray-400 disabled:bg-gray-50"
                            >
                                <option value="">— Não alterar —</option>
                                {categories.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Cliente</label>
                                {/* Drawers padrão do app (mesmos das células do Extrato). O estado continua
                                    sendo o NOME — é o que bank_transactions.counterparty_name guarda. */}
                                <ClientSelect
                                    clients={clienteRegistros}
                                    value={clienteRegistros.find(c => c.name === clientName)?.id ?? ''}
                                    onChange={id => { const nome = clienteRegistros.find(c => c.id === id)?.name ?? ''; setClientName(nome); if (nome) setSupplierName(''); }}
                                    placeholder="— Não alterar —"
                                    icon={null}
                                    disabled={saving || !!supplierName}
                                    fallbackLabel={clientName || undefined}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Credor</label>
                                <SupplierSelect
                                    suppliers={credorRegistros}
                                    value={credorRegistros.find(s => s.name === supplierName)?.id ?? ''}
                                    onChange={id => { const nome = credorRegistros.find(s => s.id === id)?.name ?? ''; setSupplierName(nome); if (nome) setClientName(''); }}
                                    placeholder="— Não alterar —"
                                    title="Selecionar Credor"
                                    size="sm"
                                    disabled={saving || !!clientName}
                                    fallbackLabel={supplierName || undefined}
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Obra / Projeto</label>
                            <select
                                value={projectId}
                                onChange={e => setProjectId(e.target.value)}
                                disabled={saving}
                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-700 outline-none focus:border-blue-400 disabled:opacity-50 enabled:hover:border-gray-400 disabled:bg-gray-50"
                            >
                                <option value="">— Não alterar —</option>
                                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Centro de Custo</label>
                            <CostCenterSelect
                                costCenters={costCenters}
                                value={costCenterId}
                                onChange={setCostCenterId}
                                placeholder="— Não alterar —"
                                disabled={saving}
                                hoverCls="hover:bg-blue-50"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Plano de Contas</label>
                            {/* Mesmo drawer e mesma lista do Centro de Custo acima (accordion por nível). */}
                            <PlanoContasSelect
                                planoContas={planoContas}
                                value={planoContasId}
                                onChange={setPlanoContasId}
                                placeholder="— Não alterar —"
                                hoverCls="hover:bg-blue-50"
                                disabled={saving}
                            />
                        </div>

                        {noneChanged && (
                            <p className="text-xs text-gray-400 text-center">Selecione ao menos um campo para habilitar as ações.</p>
                        )}
                    </div>
                </div>

                {/* Footer — "Ignorar" à esquerda, separado das ações de gravar: não depende de
                    campo escolhido e é a saída para duplicata / linha que não é movimento real. */}
                <div className="px-6 pb-6 pt-4 border-t border-gray-100 flex items-center gap-3">
                    {onIgnore && (
                        <button
                            onClick={handleIgnorar}
                            disabled={saving || ignoring}
                            title="Marcar os lançamentos selecionados como ignorados (não são movimento real). Pode ser revertido."
                            className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 font-bold text-button uppercase tracking-widest hover:bg-amber-100 transition-colors disabled:opacity-50 shrink-0"
                        >
                            {ignoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <EyeOff className="w-3.5 h-3.5" />}
                            Ignorar ({transactions.length})
                        </button>
                    )}
                    <button
                        onClick={onClose}
                        disabled={saving || ignoring}
                        className="flex-1 px-4 py-3 rounded-2xl bg-gray-100 text-gray-700 font-bold text-button uppercase tracking-widest hover:bg-gray-200 transition-colors disabled:opacity-50"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={handleSalvar}
                        disabled={saving || ignoring || noneChanged}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-blue-600 text-white font-bold text-button uppercase tracking-widest hover:bg-blue-700 transition-colors disabled:opacity-40 shadow-lg shadow-blue-900/20"
                    >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        Salvar
                    </button>
                </div>
            </div>
        </div>
    );
};

export default BankTxEdicaoEmLoteModal;
