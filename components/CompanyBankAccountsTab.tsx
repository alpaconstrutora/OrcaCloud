import MoneyCentsInput from './ui/MoneyCentsInput';
import React, { useState, useEffect, useCallback } from 'react';
import {
    Landmark, Plus, Save, X,
    AlertCircle, Loader2, Star,
} from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import {
    CompanyBankAccount, CompanyBankAccountInsert,
    TipoConta, TipoPix,
    TIPO_CONTA_LABELS, TIPO_PIX_LABELS,
} from '../types';
import { companyService } from '../services/companyService';
import { validarChavePix } from '../utils/pixKey';
import { masterDataService, MasterBank } from '../services/masterDataService';
import Button from './ui/Button';
import { useConfirm } from './ui/confirm';

interface Props {
    companyId: string;
}

type FormData = {
    banco_codigo: string;
    banco_nome: string;
    agencia: string;
    conta: string;
    tipo_conta: TipoConta | '';
    pix_chave: string;
    pix_tipo: TipoPix | '';
    favorecido: string;
    limite_credito: string;
    is_principal: boolean;
    ativa: boolean;
};

const EMPTY: FormData = {
    banco_codigo: '', banco_nome: '', agencia: '', conta: '',
    tipo_conta: '', pix_chave: '', pix_tipo: '', favorecido: '',
    limite_credito: '', is_principal: false, ativa: true,
};

const cls = "w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all placeholder-gray-400 enabled:hover:border-gray-400";

const Field: React.FC<{ label: string; children: React.ReactNode; required?: boolean }> = ({ label, children, required }) => (
    <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1.5">
            {label}{required && <span className="text-red-500 ml-1">*</span>}
        </label>
        {children}
    </div>
);

const CompanyBankAccountsTab: React.FC<Props> = ({ companyId }) => {
    const confirmar = useConfirm();
    const [accounts, setAccounts] = useState<CompanyBankAccount[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState<FormData>(EMPTY);
    const [banks, setBanks] = useState<MasterBank[]>([]);

    useEffect(() => { masterDataService.listBanks().then(setBanks); }, []);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setAccounts(await companyService.listBankAccounts(companyId));
        } catch (e: unknown) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    }, [companyId]);

    useEffect(() => { load(); }, [load]);

    const openNew = () => { setEditingId(null); setForm(EMPTY); setShowForm(true); setError(null); };

    const openEdit = (a: CompanyBankAccount) => {
        setEditingId(a.id);
        setForm({
            banco_codigo: a.banco_codigo,
            banco_nome: a.banco_nome ?? '',
            agencia: a.agencia ?? '',
            conta: a.conta ?? '',
            tipo_conta: a.tipo_conta ?? '',
            pix_chave: a.pix_chave ?? '',
            pix_tipo: a.pix_tipo ?? '',
            favorecido: a.favorecido ?? '',
            limite_credito: a.limite_credito != null ? String(a.limite_credito) : '',
            is_principal: a.is_principal,
            ativa: a.ativa,
        });
        setShowForm(true);
        setError(null);
    };

    const cancel = () => { setShowForm(false); setEditingId(null); setError(null); };

    const set = (field: keyof FormData, value: string | boolean) =>
        setForm(prev => ({ ...prev, [field]: value }));

    const handleBancoChange = (codigo: string) => {
        const banco = banks.find(b => b.code === codigo);
        setForm(prev => ({
            ...prev,
            banco_codigo: codigo,
            banco_nome: banco ? banco.name : prev.banco_nome,
        }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.banco_codigo.trim()) { setError('Código do banco é obrigatório.'); return; }
        // Chave PIX validada contra o tipo (é a que paga o sócio pela Asaas).
        let pixChave: string | undefined;
        if (form.pix_chave.trim()) {
            const r = validarChavePix(form.pix_tipo || null, form.pix_chave);
            if (!r.ok) { setError(`Chave PIX: ${r.motivo}`); return; }
            pixChave = r.chave;
        }
        setSaving(true);
        setError(null);
        try {
            const payload: CompanyBankAccountInsert = {
                company_id: companyId,
                banco_codigo: form.banco_codigo.trim(),
                banco_nome: form.banco_nome.trim() || undefined,
                agencia: form.agencia.trim() || undefined,
                conta: form.conta.trim() || undefined,
                tipo_conta: (form.tipo_conta as TipoConta) || undefined,
                pix_chave: pixChave,
                pix_tipo: (form.pix_tipo as TipoPix) || undefined,
                favorecido: form.favorecido.trim() || undefined,
                limite_credito: form.limite_credito ? parseFloat(form.limite_credito) : undefined,
                is_principal: form.is_principal,
                ativa: form.ativa,
            };
            if (editingId) {
                await companyService.updateBankAccount(editingId, payload);
            } else {
                await companyService.createBankAccount(payload);
            }
            await load();
            cancel();
        } catch (e: unknown) {
            setError((e as Error).message);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        // §14 — confirmação do app, não o `confirm()` nativo.
        if (!await confirmar({ title: 'Remover conta bancária?', message: 'Remover esta conta bancária?', variant: 'danger', confirmLabel: 'Remover' })) return;
        try {
            await companyService.removeBankAccount(id);
            setAccounts(prev => prev.filter(a => a.id !== id));
        } catch (e: unknown) {
            setError((e as Error).message);
        }
    };

    return (
        <div className="space-y-4">
            {/* Cabeçalho */}
            <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-900">
                    Contas Bancárias
                </p>
                {!showForm && (
                    <Button onClick={openNew} className="gap-1.5">
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar Conta
                    </Button>
                )}
            </div>

            {error && (
                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-[6px] text-red-700 text-sm">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    {error}
                </div>
            )}

            {/* Formulário */}
            {showForm && (
                <form onSubmit={handleSubmit}
                    className="bg-white border border-gray-200 rounded-[10px] p-4 space-y-4">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-gray-900">
                            {editingId ? 'Editar Conta' : 'Nova Conta'}
                        </p>
                        <button type="button" onClick={cancel} className="text-gray-400 hover:text-gray-600">
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    {/* Banco */}
                    <div>
                        <p className="text-sm font-semibold text-gray-900 mb-3">
                            Banco
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <Field label="Código do Banco" required>
                                <input list="bancos-list" className={cls}
                                    value={form.banco_codigo}
                                    onChange={e => handleBancoChange(e.target.value)}
                                    placeholder="ex: 341" />
                                <datalist id="bancos-list">
                                    {banks.map(b => (
                                        <option key={b.code} value={b.code}>{b.name}</option>
                                    ))}
                                </datalist>
                            </Field>
                            <div className="md:col-span-2">
                                <Field label="Nome do Banco">
                                    <input className={cls} value={form.banco_nome}
                                        onChange={e => set('banco_nome', e.target.value)}
                                        placeholder="Preenchido automaticamente" />
                                </Field>
                            </div>
                        </div>
                    </div>

                    {/* Dados da conta */}
                    <div>
                        <p className="text-sm font-semibold text-gray-900 mb-3">
                            Dados da Conta
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <Field label="Tipo de Conta">
                                <select className={cls} value={form.tipo_conta}
                                    onChange={e => set('tipo_conta', e.target.value)}>
                                    <option value="">Selecione</option>
                                    {(Object.entries(TIPO_CONTA_LABELS) as [TipoConta, string][]).map(([v, l]) => (
                                        <option key={v} value={v}>{l}</option>
                                    ))}
                                </select>
                            </Field>
                            <Field label="Agência">
                                <input className={cls} value={form.agencia}
                                    placeholder="0000"
                                    onChange={e => set('agencia', e.target.value)} />
                            </Field>
                            <Field label="Conta / Dígito">
                                <input className={cls} value={form.conta}
                                    placeholder="00000-0"
                                    onChange={e => set('conta', e.target.value)} />
                            </Field>
                            <Field label="Favorecido">
                                <input className={cls} value={form.favorecido}
                                    onChange={e => set('favorecido', e.target.value)} />
                            </Field>
                            <Field label="Limite de Crédito (R$)">
                                <MoneyCentsInput className={cls}
                                    value={form.limite_credito}
                                    onChange={v => set('limite_credito', v)} />
                            </Field>
                        </div>
                    </div>

                    {/* PIX */}
                    <div>
                        <p className="text-sm font-semibold text-gray-900 mb-3">
                            PIX
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <Field label="Tipo de Chave">
                                <select className={cls} value={form.pix_tipo}
                                    onChange={e => set('pix_tipo', e.target.value)}>
                                    <option value="">Sem PIX</option>
                                    {(Object.entries(TIPO_PIX_LABELS) as [TipoPix, string][]).map(([v, l]) => (
                                        <option key={v} value={v}>{l}</option>
                                    ))}
                                </select>
                            </Field>
                            {form.pix_tipo && (
                                <Field label="Chave PIX">
                                    <input className={cls} value={form.pix_chave}
                                        onChange={e => set('pix_chave', e.target.value)} />
                                </Field>
                            )}
                        </div>
                    </div>

                    {/* Flags */}
                    <div className="flex gap-6">
                        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                            <input type="checkbox" checked={form.is_principal}
                                onChange={e => set('is_principal', e.target.checked)} />
                            Conta Principal
                        </label>
                        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                            <input type="checkbox" checked={form.ativa}
                                onChange={e => set('ativa', e.target.checked)} />
                            Ativa
                        </label>
                    </div>

                    <div className="flex justify-end gap-2 pt-1 border-t border-gray-200">
                        <button type="button" onClick={cancel}
                            className="h-9 px-3.5 rounded-[6px] text-[13px] font-medium text-gray-600 hover:text-gray-800 hover:bg-gray-100 transition-colors">
                            Cancelar
                        </button>
                        <Button type="submit" disabled={saving} className="gap-1.5">
                            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            Salvar
                        </Button>
                    </div>
                </form>
            )}

            {/* Lista */}
            {loading ? (
                <div className="flex justify-center py-10">
                    <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
                </div>
            ) : accounts.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-gray-400 gap-2">
                    <Landmark className="w-8 h-8 opacity-30" />
                    <p className="text-sm font-medium">Nenhuma conta cadastrada.</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {accounts.map(a => (
                        <div key={a.id}
                            className={`flex items-center gap-4 bg-white border rounded-[6px] px-4 py-3 ${
                                !a.ativa ? 'border-gray-100 opacity-60' :
                                a.is_principal ? 'border-blue-200 bg-blue-50/30' :
                                'border-gray-200'
                            }`}>
                            {/* Ícone banco */}
                            <div className="w-10 h-10 rounded-[6px] bg-gray-100 flex items-center justify-center flex-shrink-0">
                                <Landmark className="w-5 h-5 text-gray-400" />
                            </div>

                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-semibold text-gray-900">
                                        {a.banco_nome ?? a.banco_codigo}
                                    </span>
                                    {a.is_principal && (
                                        <span className="flex items-center gap-1 text-sm font-normal text-blue-700">
                                            <Star className="w-3 h-3" /> Principal
                                        </span>
                                    )}
                                    {a.tipo_conta && (
                                        <span className="text-sm font-normal text-gray-500">
                                            {TIPO_CONTA_LABELS[a.tipo_conta]}
                                        </span>
                                    )}
                                    {!a.ativa && (
                                        <span className="text-sm font-normal text-gray-500">
                                            Inativa
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                    <span className="text-xs text-gray-400">
                                        Banco {a.banco_codigo}
                                        {a.agencia && ` | Ag. ${a.agencia}`}
                                        {a.conta && ` | CC ${a.conta}`}
                                    </span>
                                    {a.pix_chave && (
                                        <span className="text-xs text-gray-400">
                                            PIX ({TIPO_PIX_LABELS[a.pix_tipo!]}): {a.pix_chave}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {a.limite_credito != null && (
                                <div className="text-right flex-shrink-0 mr-2">
                                    <p className="text-xs font-semibold text-slate-500">Limite</p>
                                    <p className="text-sm font-semibold text-gray-700">
                                        {a.limite_credito.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                    </p>
                                </div>
                            )}

                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                <ActionIconButton kind="edit" size="sm" onClick={() => openEdit(a)} />
                                <ActionIconButton kind="delete" size="sm" onClick={() => handleDelete(a.id)} />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default CompanyBankAccountsTab;
