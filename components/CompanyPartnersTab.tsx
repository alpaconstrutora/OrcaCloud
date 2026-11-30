import React, { useState, useEffect, useCallback } from 'react';
import {
    Users, Plus, Save, X,
    AlertCircle, Loader2, Crown, PenLine,
} from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import {
    Company, CompanyPartner, CompanyPartnerInsert,
} from '../types';
import { companyService } from '../services/companyService';
import { validarChavePix, deduzirTipoChave, TIPOS_CHAVE_PIX, type TipoChavePix } from '../utils/pixKey';
import Button from './ui/Button';
import { useConfirm } from './ui/confirm';

interface Props {
    companyId: string;
    companies: Company[];
}

type FormData = {
    tipo_pessoa: 'pf' | 'pj';
    nome: string;
    documento: string;
    participacao_pct: string;
    is_administrador: boolean;
    is_assinante_legal: boolean;
    pj_company_id: string;
    data_entrada: string;
    data_saida: string;
    pix_tipo: TipoChavePix | '';
    pix_chave: string;
};

const EMPTY: FormData = {
    tipo_pessoa: 'pf', nome: '', documento: '', participacao_pct: '',
    is_administrador: false, is_assinante_legal: false,
    pj_company_id: '', data_entrada: '', data_saida: '',
    pix_tipo: '', pix_chave: '',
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

const CompanyPartnersTab: React.FC<Props> = ({ companyId, companies }) => {
    const confirmar = useConfirm();
    const [partners, setPartners] = useState<CompanyPartner[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState<FormData>(EMPTY);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setPartners(await companyService.listPartners(companyId));
        } catch (e: unknown) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    }, [companyId]);

    useEffect(() => { load(); }, [load]);

    const openNew = () => { setEditingId(null); setForm(EMPTY); setShowForm(true); setError(null); };

    const openEdit = (p: CompanyPartner) => {
        setEditingId(p.id);
        setForm({
            tipo_pessoa: p.tipo_pessoa,
            nome: p.nome,
            documento: p.documento ?? '',
            participacao_pct: String(p.participacao_pct),
            is_administrador: p.is_administrador,
            is_assinante_legal: p.is_assinante_legal,
            pj_company_id: p.pj_company_id ?? '',
            data_entrada: p.data_entrada ?? '',
            data_saida: p.data_saida ?? '',
            // Chave antiga sem tipo: deduz quando não há dúvida (o usuário confere).
            pix_tipo: p.pix_tipo ?? deduzirTipoChave(p.pix_chave) ?? '',
            pix_chave: p.pix_chave ?? '',
        });
        setShowForm(true);
        setError(null);
    };

    const cancel = () => { setShowForm(false); setEditingId(null); setError(null); };

    const set = (field: keyof FormData, value: string | boolean) =>
        setForm(prev => ({ ...prev, [field]: value }));

    const totalPct = partners
        .filter(p => !p.data_saida)
        .reduce((s, p) => s + p.participacao_pct, 0);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.nome.trim()) { setError('Nome é obrigatório.'); return; }
        const pct = parseFloat(form.participacao_pct);
        if (isNaN(pct) || pct < 0 || pct > 100) {
            setError('Participação deve ser entre 0 e 100.');
            return;
        }
        // Chave PIX (pró-labore pela Asaas): validada e guardada no formato da Asaas.
        let pixChave: string | null = null;
        if (form.pix_chave.trim()) {
            const r = validarChavePix(form.pix_tipo || null, form.pix_chave);
            if (!r.ok) { setError(`Chave PIX: ${r.motivo}`); return; }
            pixChave = r.chave;
        }
        setSaving(true);
        setError(null);
        try {
            const payload: CompanyPartnerInsert = {
                company_id: companyId,
                tipo_pessoa: form.tipo_pessoa,
                nome: form.nome.trim(),
                documento: form.documento.trim() || undefined,
                participacao_pct: pct,
                is_administrador: form.is_administrador,
                is_assinante_legal: form.is_assinante_legal,
                pj_company_id: form.pj_company_id || undefined,
                data_entrada: form.data_entrada || undefined,
                data_saida: form.data_saida || undefined,
                // null (não undefined) para APAGAR a chave: undefined some do JSON.
                pix_chave: pixChave,
                pix_tipo: pixChave ? (form.pix_tipo || null) : null,
            };
            if (editingId) {
                await companyService.updatePartner(editingId, payload);
            } else {
                await companyService.createPartner(payload);
            }
            await load();
            cancel();
        } catch (e: unknown) {
            setError((e as Error).message);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string, nome: string) => {
        // §14 — confirmação do app, não o `confirm()` nativo.
        if (!await confirmar({ title: 'Remover sócio?', message: `Remover "${nome}" do quadro societário?`, variant: 'danger', confirmLabel: 'Remover' })) return;
        try {
            await companyService.removePartner(id);
            setPartners(prev => prev.filter(p => p.id !== id));
        } catch (e: unknown) {
            setError((e as Error).message);
        }
    };

    return (
        <div className="space-y-4">
            {/* Cabeçalho */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <p className="text-sm font-semibold text-gray-900">
                        Quadro Societário
                    </p>
                    {!loading && partners.length > 0 && (
                        <span className={`text-sm font-normal ${
                            Math.abs(totalPct - 100) < 0.01 ? 'text-green-700' : 'text-amber-700'
                        }`}>
                            {totalPct.toFixed(2)}% distribuídos
                        </span>
                    )}
                </div>
                {!showForm && (
                    <Button onClick={openNew} className="gap-1.5">
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar Sócio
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
                            {editingId ? 'Editar Sócio' : 'Novo Sócio'}
                        </p>
                        <button type="button" onClick={cancel} className="text-gray-400 hover:text-gray-600">
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        <Field label="Tipo" required>
                            <select className={cls} value={form.tipo_pessoa}
                                onChange={e => set('tipo_pessoa', e.target.value)}>
                                <option value="pf">Pessoa Física (PF)</option>
                                <option value="pj">Pessoa Jurídica (PJ)</option>
                            </select>
                        </Field>
                        <Field label="Nome / Razão Social" required>
                            <input className={cls} value={form.nome}
                                onChange={e => set('nome', e.target.value)} />
                        </Field>
                        <Field label={form.tipo_pessoa === 'pf' ? 'CPF' : 'CNPJ'}>
                            <input className={cls} value={form.documento}
                                onChange={e => set('documento', e.target.value)} />
                        </Field>
                        <Field label="Participação (%)" required>
                            <input type="number" min="0" max="100" step="0.01"
                                className={cls} value={form.participacao_pct}
                                onChange={e => set('participacao_pct', e.target.value)} />
                        </Field>
                        <Field label="Entrada no Quadro">
                            <input type="date" className={cls} value={form.data_entrada}
                                onChange={e => set('data_entrada', e.target.value)} />
                        </Field>
                        <Field label="Saída do Quadro">
                            <input type="date" className={cls} value={form.data_saida}
                                onChange={e => set('data_saida', e.target.value)} />
                        </Field>
                        {form.tipo_pessoa === 'pj' && companies.length > 0 && (
                            <Field label="Empresa do Grupo">
                                <select className={cls} value={form.pj_company_id}
                                    onChange={e => set('pj_company_id', e.target.value)}>
                                    <option value="">Empresa externa</option>
                                    {companies.map(c => (
                                        <option key={c.id} value={c.id}>{c.razao_social}</option>
                                    ))}
                                </select>
                            </Field>
                        )}
                        <Field label="Tipo da chave PIX">
                            <select className={cls} value={form.pix_tipo}
                                onChange={e => set('pix_tipo', e.target.value)}>
                                <option value="">— sem PIX —</option>
                                {TIPOS_CHAVE_PIX.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                            </select>
                        </Field>
                        <Field label="Chave PIX">
                            <input className={cls} value={form.pix_chave}
                                onChange={e => set('pix_chave', e.target.value)}
                                placeholder="Usada para pagar o pró-labore por PIX" />
                            {form.pix_chave.trim() && !validarChavePix(form.pix_tipo || null, form.pix_chave).ok && (
                                <p className="mt-1 text-xs text-red-600">{validarChavePix(form.pix_tipo || null, form.pix_chave).motivo}</p>
                            )}
                        </Field>
                        <div className="flex flex-col gap-2 justify-end pb-1">
                            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                                <input type="checkbox" checked={form.is_administrador}
                                    onChange={e => set('is_administrador', e.target.checked)} />
                                Administrador
                            </label>
                            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                                <input type="checkbox" checked={form.is_assinante_legal}
                                    onChange={e => set('is_assinante_legal', e.target.checked)} />
                                Assinante Legal
                            </label>
                        </div>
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
            ) : partners.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-gray-400 gap-2">
                    <Users className="w-8 h-8 opacity-30" />
                    <p className="text-sm font-medium">Nenhum sócio cadastrado.</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {partners.map(p => (
                        <div key={p.id}
                            className={`flex items-center gap-4 bg-white border rounded-[6px] px-4 py-3 ${
                                p.data_saida ? 'border-gray-100 opacity-60' : 'border-gray-200'
                            }`}>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-semibold text-gray-900">{p.nome}</span>
                                    <span className="text-sm font-normal text-gray-500">
                                        {p.tipo_pessoa === 'pf' ? 'PF' : 'PJ'}
                                    </span>
                                    {p.is_administrador && (
                                        <span className="flex items-center gap-1 text-sm font-normal text-amber-700">
                                            <Crown className="w-3 h-3" /> Admin
                                        </span>
                                    )}
                                    {p.is_assinante_legal && (
                                        <span className="flex items-center gap-1 text-sm font-normal text-purple-700">
                                            <PenLine className="w-3 h-3" /> Assinante
                                        </span>
                                    )}
                                    {p.data_saida && (
                                        <span className="text-sm font-normal text-red-500">
                                            Saiu
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-3 mt-0.5">
                                    {p.documento && (
                                        <span className="text-xs text-gray-400">{p.documento}</span>
                                    )}
                                    {p.data_entrada && (
                                        <span className="text-xs text-gray-400">
                                            Entrada: {new Date(p.data_entrada).toLocaleDateString('pt-BR')}
                                        </span>
                                    )}
                                    {p.data_saida && (
                                        <span className="text-xs text-gray-400">
                                            Saída: {new Date(p.data_saida).toLocaleDateString('pt-BR')}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="text-right flex-shrink-0 mr-2">
                                <p className="text-lg font-semibold text-blue-600 tabular-nums">
                                    {p.participacao_pct.toFixed(2)}%
                                </p>
                            </div>

                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                <ActionIconButton kind="edit" size="sm" onClick={() => openEdit(p)} />
                                <ActionIconButton kind="delete" size="sm" onClick={() => handleDelete(p.id, p.nome)} />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default CompanyPartnersTab;
