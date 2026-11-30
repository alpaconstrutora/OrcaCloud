import React, { useState, useEffect, useCallback } from 'react';
import {
    GitBranch, Plus, Save, X,
    AlertCircle, Loader2, Package,
} from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { CompanyBranch, CompanyBranchInsert } from '../types';
import CityStateSelect from './CityStateSelect';
import { companyService } from '../services/companyService';
import Button from './ui/Button';
import { useConfirm } from './ui/confirm';

interface Props {
    companyId: string;
}

type FormData = {
    codigo: string;
    nome: string;
    cnpj_proprio: string;
    cep: string;
    logradouro: string;
    numero: string;
    complemento: string;
    bairro: string;
    cidade: string;
    uf: string;
    estoque_proprio: boolean;
    ativa: boolean;
};

const EMPTY: FormData = {
    codigo: '', nome: '', cnpj_proprio: '',
    cep: '', logradouro: '', numero: '', complemento: '',
    bairro: '', cidade: '', uf: '', estoque_proprio: false, ativa: true,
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

const CompanyBranchesTab: React.FC<Props> = ({ companyId }) => {
    const confirmar = useConfirm();
    const [branches, setBranches] = useState<CompanyBranch[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState<FormData>(EMPTY);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setBranches(await companyService.listBranches(companyId));
        } catch (e: unknown) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    }, [companyId]);

    useEffect(() => { load(); }, [load]);

    const openNew = () => { setEditingId(null); setForm(EMPTY); setShowForm(true); setError(null); };

    const openEdit = (b: CompanyBranch) => {
        setEditingId(b.id);
        setForm({
            codigo: b.codigo, nome: b.nome,
            cnpj_proprio: b.cnpj_proprio ?? '',
            cep: b.endereco?.cep ?? '',
            logradouro: b.endereco?.logradouro ?? '',
            numero: b.endereco?.numero ?? '',
            complemento: b.endereco?.complemento ?? '',
            bairro: b.endereco?.bairro ?? '',
            cidade: b.endereco?.cidade ?? '',
            uf: b.endereco?.uf ?? '',
            estoque_proprio: b.estoque_proprio,
            ativa: b.ativa,
        });
        setShowForm(true); setError(null);
    };

    const cancel = () => { setShowForm(false); setEditingId(null); setError(null); };
    const set = (field: keyof FormData, value: string | boolean) =>
        setForm(prev => ({ ...prev, [field]: value }));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.codigo.trim()) { setError('Código é obrigatório.'); return; }
        if (!form.nome.trim()) { setError('Nome é obrigatório.'); return; }
        setSaving(true); setError(null);
        try {
            const payload: CompanyBranchInsert = {
                company_id: companyId,
                codigo: form.codigo.trim(),
                nome: form.nome.trim(),
                cnpj_proprio: form.cnpj_proprio.trim() || undefined,
                endereco: {
                    cep: form.cep, logradouro: form.logradouro, numero: form.numero,
                    complemento: form.complemento, bairro: form.bairro,
                    cidade: form.cidade, uf: form.uf,
                },
                estoque_proprio: form.estoque_proprio,
                ativa: form.ativa,
            };
            if (editingId) {
                await companyService.updateBranch(editingId, payload);
            } else {
                await companyService.createBranch(payload);
            }
            await load(); cancel();
        } catch (e: unknown) {
            setError((e as Error).message);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string, nome: string) => {
        // §14 — confirmação do app, não o `confirm()` nativo.
        if (!await confirmar({ title: 'Excluir filial?', message: `Excluir filial "${nome}"?`, variant: 'danger', confirmLabel: 'Excluir' })) return;
        try {
            await companyService.removeBranch(id);
            setBranches(prev => prev.filter(b => b.id !== id));
        } catch (e: unknown) {
            setError((e as Error).message);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-900">Filiais</p>
                {!showForm && (
                    <Button onClick={openNew} className="gap-1.5">
                        <Plus className="w-3.5 h-3.5" /> Adicionar Filial
                    </Button>
                )}
            </div>

            {error && (
                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-[6px] text-red-700 text-sm">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />{error}
                </div>
            )}

            {showForm && (
                <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-[10px] p-4 space-y-4">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-gray-900">
                            {editingId ? 'Editar Filial' : 'Nova Filial'}
                        </p>
                        <button type="button" onClick={cancel} className="text-gray-400 hover:text-gray-600">
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div>
                        <p className="text-sm font-semibold text-gray-900 mb-3">Identificação</p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <Field label="Código" required>
                                <input className={cls} placeholder="ex: 0001" value={form.codigo}
                                    onChange={e => set('codigo', e.target.value)} />
                            </Field>
                            <div className="md:col-span-2">
                                <Field label="Nome / Descrição" required>
                                    <input className={cls} value={form.nome}
                                        onChange={e => set('nome', e.target.value)} />
                                </Field>
                            </div>
                            <Field label="CNPJ Próprio">
                                <input className={cls} placeholder="Se tiver CNPJ diferente"
                                    value={form.cnpj_proprio}
                                    onChange={e => set('cnpj_proprio', e.target.value)} />
                            </Field>
                        </div>
                    </div>

                    <div>
                        <p className="text-sm font-semibold text-gray-900 mb-3">Endereço</p>
                        <CityStateSelect
                            cep={form.cep}
                            stateCode={form.uf}
                            cityName={form.cidade}
                            onChange={({ cep, stateCode, cityName }) => setForm(prev => ({
                                ...prev,
                                cep: cep ?? '',
                                uf: stateCode ?? '',
                                cidade: cityName ?? '',
                            }))}
                            inputCls={cls}
                            labelCls="block text-xs font-semibold text-slate-500 mb-1.5"
                        />
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                            <div className="col-span-2">
                                <Field label="Logradouro">
                                    <input className={cls} value={form.logradouro}
                                        onChange={e => set('logradouro', e.target.value)} />
                                </Field>
                            </div>
                            <Field label="Número">
                                <input className={cls} value={form.numero}
                                    onChange={e => set('numero', e.target.value)} />
                            </Field>
                            <Field label="Bairro">
                                <input className={cls} value={form.bairro}
                                    onChange={e => set('bairro', e.target.value)} />
                            </Field>
                        </div>
                    </div>

                    <div className="flex gap-6">
                        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                            <input type="checkbox" checked={form.estoque_proprio}
                                onChange={e => set('estoque_proprio', e.target.checked)} />
                            Estoque próprio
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

            {loading ? (
                <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>
            ) : branches.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-gray-400 gap-2">
                    <GitBranch className="w-8 h-8 opacity-30" />
                    <p className="text-sm font-medium">Nenhuma filial cadastrada.</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {branches.map(b => (
                        <div key={b.id}
                            className={`flex items-center gap-4 bg-white border rounded-[6px] px-4 py-3 ${!b.ativa ? 'border-gray-100 opacity-60' : 'border-gray-200'}`}>
                            <div className="w-10 h-10 rounded-[6px] bg-gray-100 flex items-center justify-center flex-shrink-0">
                                <span className="text-xs font-semibold text-gray-600">{b.codigo}</span>
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-semibold text-gray-900">{b.nome}</span>
                                    {!b.ativa && (
                                        <span className="text-sm font-normal text-gray-500">Inativa</span>
                                    )}
                                    {b.estoque_proprio && (
                                        <span className="flex items-center gap-1 text-sm font-normal text-blue-600">
                                            <Package className="w-3 h-3" /> Estoque
                                        </span>
                                    )}
                                    {b.cnpj_proprio && (
                                        <span className="text-sm font-normal text-gray-500">CNPJ próprio</span>
                                    )}
                                </div>
                                {(b.endereco?.cidade || b.endereco?.uf) && (
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        {[b.endereco.logradouro, b.endereco.numero, b.endereco.cidade, b.endereco.uf].filter(Boolean).join(', ')}
                                    </p>
                                )}
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                <ActionIconButton kind="edit" size="sm" onClick={() => openEdit(b)} />
                                <ActionIconButton kind="delete" size="sm" onClick={() => handleDelete(b.id, b.nome)} />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default CompanyBranchesTab;
