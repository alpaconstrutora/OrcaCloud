import React, { useState } from 'react';
import {
    Building2, Plus, X, ChevronDown, Loader2, Search,
    AlertTriangle, FileText, DollarSign, Eye,
    CheckCircle2, Clock, CreditCard
} from 'lucide-react';
import { KpiCard, kpiColorFromClass } from './ui/KpiCard';
import ActionIconButton from './ui/ActionIconButton';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    laborService, Contractor, ContractorTipo,
    ContractorDocument, ContractorMeasurement
} from '../services/laborService';
import { laborKeys } from '../lib/queryKeys';
import { STALE } from '../lib/queryClient';
import Button from './ui/Button';
import { useConfirm } from './ui/confirm';
import { usePersistedState } from './ui/TableUtils';
import TabsBar from './ui/TabsBar';
import StandardTable, { StandardTableColumn } from './ui/StandardTable';
import MoneyCentsInput from './ui/MoneyCentsInput';
import { chavePorNome, chavePorRotulo } from '../utils/agruparLinhas';

// Colunas da tabela padrão (§6.10)
const MEAS_COLUMNS: StandardTableColumn[] = [
    { key: 'empreiteiro', label: 'Empreiteiro', sortable: true, width: 220 },
    { key: 'obra', label: 'Obra', sortable: true, width: 180 },
    { key: 'medicao', label: 'Medição', sortable: true, width: 100 },
    { key: 'periodo', label: 'Período', sortable: true, width: 200 },
    { key: 'bruto', label: 'Bruto', sortable: true, width: 130, align: 'right' },
    { key: 'liquido', label: 'Líquido', sortable: true, width: 130, align: 'right' },
    { key: 'nf', label: 'NF', sortable: true, width: 110 },
    { key: 'status', label: 'Status', sortable: true, width: 120 },
];

const inputCls = 'w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300 transition-all enabled:hover:border-gray-400';
// Área de texto não leva h-9: mantém a altura de várias linhas.
const inputClsArea = 'w-full px-3 py-2.5 bg-white border border-gray-300 rounded-[6px] text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300 transition-all enabled:hover:border-gray-400';
const InputGroup: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-500">{label}</label>
        {children}
    </div>
);

const TIPO_LABELS: Record<ContractorTipo, string> = {
    EMPREITEIRO:       'Empreiteiro',
    SUBEMPREITEIRO:    'Subempreiteiro',
    FORNECEDOR_SERVICO:'Fornecedor de Serviço',
    COOPERATIVA:       'Cooperativa',
    MEI:               'MEI',
    AUTONOMO:          'Autônomo',
};

const STATUS_MEAS: Record<string, { bg: string; text: string }> = {
    PENDENTE:   { bg: 'bg-amber-100',   text: 'text-amber-700' },
    APROVADO:   { bg: 'bg-blue-100',    text: 'text-blue-700' },
    PAGO:       { bg: 'bg-emerald-100', text: 'text-emerald-700' },
    CONTESTADO: { bg: 'bg-rose-100',    text: 'text-rose-700' },
};

// "Agrupar" das medições (guia de UI §6.12). Chave = o MESMO texto que a célula mostra
// (o status aparece cru: PENDENTE). Constante de módulo: o StandardTable memoiza os
// grupos pela identidade deste objeto.
const SEM_GRUPO_MEDICAO: Record<string, string> = { empreiteiro: 'Sem empreiteiro', obra: 'Sem obra', status: 'Sem status' };
const AGRUPAR_MEDICOES = {
    opcoes: [
        { value: 'empreiteiro', label: 'Empreiteiro' },
        { value: 'obra', label: 'Obra' },
        { value: 'status', label: 'Status' },
    ],
    chave: (campo: string, m: ContractorMeasurement) => {
        switch (campo) {
            case 'empreiteiro': return chavePorNome(m.contractor_name);
            case 'obra': return chavePorNome(m.project_name);
            case 'status': return chavePorRotulo(m.status, {});
            default: return null;
        }
    },
    semRotulo: (campo: string) => SEM_GRUPO_MEDICAO[campo] ?? 'Sem valor',
    // Status na ordem do fluxo (Pendente → Aprovado → Pago → Contestado); nomes A→Z.
    ordem: (campo: string) => (campo === 'status' ? Object.keys(STATUS_MEAS) : undefined),
    valor: (m: ContractorMeasurement) => m.valor_liquido,
    title: 'Agrupar as medições',
    tituloTotal: 'Soma do valor líquido das medições do grupo',
};

// ── Formulário de Empreiteiro ─────────────────────────────────────────────────

interface ContractorFormProps {
    orgId: string | null;
    contractor?: Contractor | null;
    onClose: () => void;
    onSaved: () => void;
}

const ContractorForm: React.FC<ContractorFormProps> = ({ orgId, contractor, onClose, onSaved }) => {
    const isEditing = !!contractor;
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState<Partial<Contractor>>({
        org_id: orgId ?? undefined,
        razao_social: contractor?.razao_social || '',
        nome_fantasia: contractor?.nome_fantasia || '',
        cnpj: contractor?.cnpj || '',
        tipo: contractor?.tipo || 'EMPREITEIRO',
        especialidade: contractor?.especialidade || '',
        contato_nome: contractor?.contato_nome || '',
        contato_telefone: contractor?.contato_telefone || '',
        contato_email: contractor?.contato_email || '',
        endereco: contractor?.endereco || '',
        banco_nome: contractor?.banco_nome || '',
        banco_agencia: contractor?.banco_agencia || '',
        banco_conta: contractor?.banco_conta || '',
        banco_pix: contractor?.banco_pix || '',
        retencao_inss_pct: contractor?.retencao_inss_pct ?? 11,
        retencao_iss_pct: contractor?.retencao_iss_pct ?? 0,
        retencao_irrf_pct: contractor?.retencao_irrf_pct ?? 0,
        contrato_inicio: contractor?.contrato_inicio || '',
        contrato_fim: contractor?.contrato_fim || '',
        valor_contrato: contractor?.valor_contrato ?? undefined,
        status: contractor?.status || 'ATIVO',
        notas: contractor?.notas || '',
    });

    const set = <K extends keyof Contractor>(k: K, v: Contractor[K]) => setForm(p => ({ ...p, [k]: v }));

    const handleSave = async () => {
        // Escrita exige organização específica (REGRA #5, exceção 4):
        // em "Todas as organizações" não há org para gravar.
        if (!orgId) { alert('Selecione uma organização específica no seletor do topo para cadastrar.'); return; }
        if (!form.razao_social?.trim()) { alert('Razão social é obrigatória.'); return; }
        setSaving(true);
        try {
            if (isEditing && contractor?.id) {
                await laborService.updateContractor(contractor.id, form);
            } else {
                await laborService.createContractor(form as Omit<Contractor, 'id' | 'created_at' | 'updated_at'>);
            }
            onSaved();
        } catch (err: any) { alert('Erro: ' + err.message); }
        finally { setSaving(false); }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-6 py-5 border-b flex items-center justify-between bg-gradient-to-r from-blue-700 to-blue-800">
                    <div>
                        <h2 className="text-lg font-black text-white">{isEditing ? 'Editar' : 'Novo'} Empreiteiro / Terceiro</h2>
                        <p className="text-blue-200 text-xs mt-0.5">Dados cadastrais e financeiros</p>
                    </div>
                    <button onClick={onClose} className="p-2 bg-white/10 hover:bg-white/20 rounded-xl text-white"><X className="w-5 h-5" /></button>
                </div>
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                            <InputGroup label="Razão Social *">
                                <input value={form.razao_social} onChange={e => set('razao_social', e.target.value)} className={inputCls} />
                            </InputGroup>
                        </div>
                        <InputGroup label="Nome Fantasia">
                            <input value={form.nome_fantasia || ''} onChange={e => set('nome_fantasia', e.target.value)} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="CNPJ / CPF">
                            <input value={form.cnpj || ''} onChange={e => set('cnpj', e.target.value)} className={inputCls} placeholder="00.000.000/0000-00" />
                        </InputGroup>
                        <InputGroup label="Tipo *">
                            <div className="relative">
                                <select value={form.tipo} onChange={e => set('tipo', e.target.value as ContractorTipo)} className={inputCls + ' appearance-none pr-8'}>
                                    {(Object.entries(TIPO_LABELS) as [ContractorTipo, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </select>
                                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                            </div>
                        </InputGroup>
                        <InputGroup label="Especialidade">
                            <input value={form.especialidade || ''} onChange={e => set('especialidade', e.target.value)} className={inputCls} placeholder="Ex: Elétrica, Hidráulica..." />
                        </InputGroup>
                        <InputGroup label="Contato">
                            <input value={form.contato_nome || ''} onChange={e => set('contato_nome', e.target.value)} className={inputCls} placeholder="Nome do responsável" />
                        </InputGroup>
                        <InputGroup label="Telefone">
                            <input value={form.contato_telefone || ''} onChange={e => set('contato_telefone', e.target.value)} className={inputCls} placeholder="(11) 99999-9999" />
                        </InputGroup>
                        <InputGroup label="E-mail">
                            <input type="email" value={form.contato_email || ''} onChange={e => set('contato_email', e.target.value)} className={inputCls} />
                        </InputGroup>
                    </div>
                    <div>
                        <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Retenções Padrão (%)</p>
                        <div className="grid grid-cols-3 gap-4">
                            <InputGroup label="INSS (%)">
                                <input type="number" min="0" max="100" step="0.1" value={form.retencao_inss_pct} onChange={e => set('retencao_inss_pct', parseFloat(e.target.value) || 0)} className={inputCls} />
                            </InputGroup>
                            <InputGroup label="ISS (%)">
                                <input type="number" min="0" max="100" step="0.1" value={form.retencao_iss_pct} onChange={e => set('retencao_iss_pct', parseFloat(e.target.value) || 0)} className={inputCls} />
                            </InputGroup>
                            <InputGroup label="IRRF (%)">
                                <input type="number" min="0" max="100" step="0.1" value={form.retencao_irrf_pct} onChange={e => set('retencao_irrf_pct', parseFloat(e.target.value) || 0)} className={inputCls} />
                            </InputGroup>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <InputGroup label="Início do Contrato">
                            <input type="date" value={form.contrato_inicio || ''} onChange={e => set('contrato_inicio', e.target.value)} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="Fim do Contrato">
                            <input type="date" value={form.contrato_fim || ''} onChange={e => set('contrato_fim', e.target.value)} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="Valor do Contrato (R$)">
                            <MoneyCentsInput value={form.valor_contrato ?? ''} onChange={v => set('valor_contrato', Number(v) || undefined)} className={inputCls} />
                        </InputGroup>
                    </div>
                    <div>
                        <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Dados Bancários</p>
                        <div className="grid grid-cols-2 gap-4">
                            <InputGroup label="Banco">
                                <input value={form.banco_nome || ''} onChange={e => set('banco_nome', e.target.value)} className={inputCls} />
                            </InputGroup>
                            <InputGroup label="Agência">
                                <input value={form.banco_agencia || ''} onChange={e => set('banco_agencia', e.target.value)} className={inputCls} />
                            </InputGroup>
                            <InputGroup label="Conta">
                                <input value={form.banco_conta || ''} onChange={e => set('banco_conta', e.target.value)} className={inputCls} />
                            </InputGroup>
                            <InputGroup label="PIX">
                                <input value={form.banco_pix || ''} onChange={e => set('banco_pix', e.target.value)} className={inputCls} />
                            </InputGroup>
                        </div>
                    </div>
                </div>
                <div className="px-6 py-4 border-t flex justify-end gap-3 bg-slate-50/50">
                    <Button variant="ghost" size="md" onClick={onClose} className="font-bold rounded-xl">Cancelar</Button>
                    <Button variant="primary" size="md" onClick={handleSave} disabled={saving} className="flex items-center gap-2 rounded-xl font-bold disabled:opacity-50">
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                        {saving ? 'Salvando...' : (isEditing ? 'Salvar' : 'Cadastrar')}
                    </Button>
                </div>
            </div>
        </div>
    );
};

// ── Formulário de Medição ─────────────────────────────────────────────────────

interface MeasurementFormProps {
    orgId: string | null;
    contractors: Contractor[];
    projects: { id: string; name: string }[];
    onClose: () => void;
    onSaved: () => void;
}

const MeasurementForm: React.FC<MeasurementFormProps> = ({ orgId, contractors, projects, onClose, onSaved }) => {
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({
        org_id: orgId ?? undefined,
        contractor_id: '',
        project_id: '',
        project_name: '',
        numero_medicao: 1,
        periodo_inicio: new Date().toISOString().split('T')[0],
        periodo_fim: new Date().toISOString().split('T')[0],
        descricao: '',
        valor_bruto: 0,
        retencao_inss: 0,
        retencao_iss: 0,
        retencao_irrf: 0,
        outras_retencoes: 0,
        status: 'PENDENTE' as ContractorMeasurement['status'],
        nota_fiscal: '',
        notas: '',
    });

    const selectedContractor = contractors.find(c => c.id === form.contractor_id);

    const applyRetentions = () => {
        if (!selectedContractor) return;
        setForm(p => ({
            ...p,
            retencao_inss: parseFloat((p.valor_bruto * selectedContractor.retencao_inss_pct / 100).toFixed(2)),
            retencao_iss:  parseFloat((p.valor_bruto * selectedContractor.retencao_iss_pct  / 100).toFixed(2)),
            retencao_irrf: parseFloat((p.valor_bruto * selectedContractor.retencao_irrf_pct / 100).toFixed(2)),
        }));
    };

    const valorLiquido = form.valor_bruto - form.retencao_inss - form.retencao_iss - form.retencao_irrf - form.outras_retencoes;

    const handleSave = async () => {
        if (!form.contractor_id || form.valor_bruto <= 0) { alert('Empreiteiro e valor bruto são obrigatórios.'); return; }
        if (!orgId) { alert('Selecione uma organização específica no seletor do topo para gravar.'); return; }
        setSaving(true);
        try {
            const project = projects.find(p => p.id === form.project_id);
            await laborService.createContractorMeasurement({ ...form, org_id: orgId, project_name: project?.name || form.project_name });
            onSaved();
        } catch (err: any) { alert('Erro: ' + err.message); }
        finally { setSaving(false); }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-6 py-5 border-b flex items-center justify-between bg-gradient-to-r from-indigo-600 to-indigo-700">
                    <h2 className="text-lg font-black text-white">Nova Medição</h2>
                    <button onClick={onClose} className="p-2 bg-white/10 hover:bg-white/20 rounded-xl text-white"><X className="w-5 h-5" /></button>
                </div>
                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                    <InputGroup label="Empreiteiro *">
                        <div className="relative">
                            <select value={form.contractor_id} onChange={e => setForm(p => ({ ...p, contractor_id: e.target.value }))} className={inputCls + ' appearance-none pr-8'}>
                                <option value="">Selecione...</option>
                                {contractors.filter(c => c.status === 'ATIVO').map(c => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
                            </select>
                            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                        </div>
                    </InputGroup>
                    <div className="grid grid-cols-2 gap-4">
                        <InputGroup label="Obra">
                            <div className="relative">
                                <select value={form.project_id} onChange={e => setForm(p => ({ ...p, project_id: e.target.value }))} className={inputCls + ' appearance-none pr-8'}>
                                    <option value="">Sem obra</option>
                                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                            </div>
                        </InputGroup>
                        <InputGroup label="Nº Medição">
                            <input type="number" min="1" value={form.numero_medicao} onChange={e => setForm(p => ({ ...p, numero_medicao: parseInt(e.target.value) || 1 }))} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="Período Início">
                            <input type="date" value={form.periodo_inicio} onChange={e => setForm(p => ({ ...p, periodo_inicio: e.target.value }))} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="Período Fim">
                            <input type="date" value={form.periodo_fim} onChange={e => setForm(p => ({ ...p, periodo_fim: e.target.value }))} className={inputCls} />
                        </InputGroup>
                    </div>
                    <div className="flex items-end gap-2">
                        <div className="flex-1">
                            <InputGroup label="Valor Bruto (R$) *">
                                <MoneyCentsInput value={form.valor_bruto || ''} onChange={v => setForm(p => ({ ...p, valor_bruto: v === '' ? 0 : Number(v) }))} className={inputCls} />
                            </InputGroup>
                        </div>
                        {selectedContractor && (
                            <button onClick={applyRetentions} className="px-3 py-2.5 bg-indigo-100 text-indigo-700 rounded-xl text-form-input font-black hover:bg-indigo-200 transition-all whitespace-nowrap mb-0.5">
                                Aplicar retenções padrão
                            </button>
                        )}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <InputGroup label="Retenção INSS (R$)">
                            <MoneyCentsInput value={form.retencao_inss} onChange={v => setForm(p => ({ ...p, retencao_inss: v === '' ? 0 : Number(v) }))} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="Retenção ISS (R$)">
                            <MoneyCentsInput value={form.retencao_iss} onChange={v => setForm(p => ({ ...p, retencao_iss: v === '' ? 0 : Number(v) }))} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="Retenção IRRF (R$)">
                            <MoneyCentsInput value={form.retencao_irrf} onChange={v => setForm(p => ({ ...p, retencao_irrf: v === '' ? 0 : Number(v) }))} className={inputCls} />
                        </InputGroup>
                        <InputGroup label="Outras Retenções (R$)">
                            <MoneyCentsInput value={form.outras_retencoes} onChange={v => setForm(p => ({ ...p, outras_retencoes: v === '' ? 0 : Number(v) }))} className={inputCls} />
                        </InputGroup>
                    </div>
                    <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-100 flex items-center justify-between">
                        <span className="text-xs font-black text-indigo-800">Valor Líquido a Pagar</span>
                        <span className="text-lg font-black text-indigo-900">R$ {valorLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <InputGroup label="Nº Nota Fiscal">
                        <input value={form.nota_fiscal} onChange={e => setForm(p => ({ ...p, nota_fiscal: e.target.value }))} className={inputCls} />
                    </InputGroup>
                    <InputGroup label="Observações">
                        <textarea value={form.notas} onChange={e => setForm(p => ({ ...p, notas: e.target.value }))} className={inputClsArea + ' resize-none h-16'} />
                    </InputGroup>
                </div>
                <div className="px-6 py-4 border-t flex justify-end gap-3 bg-slate-50/50">
                    <Button variant="ghost" size="md" onClick={onClose} className="font-bold rounded-xl">Cancelar</Button>
                    <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 shadow-lg disabled:opacity-50">
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                        {saving ? 'Salvando...' : 'Registrar Medição'}
                    </button>
                </div>
            </div>
        </div>
    );
};

// ── Componente principal ─────────────────────────────────────────────────────

interface LaborContractorsProps {
    orgId: string | null;
    projects?: { id: string; name: string }[];
    organizations: Array<{ id: string; name: string }>;
    onRefresh: () => void;
}

type CView = 'contractors' | 'measurements' | 'documents';

const LaborContractors: React.FC<LaborContractorsProps> = ({ orgId, projects = [], organizations, onRefresh }) => {
    const qc = useQueryClient();
    const confirm = useConfirm();
    const [view, setView] = useState<CView>('contractors');
    const [search, setSearch] = usePersistedState<string>('laborContractors:search', '');
    const [showContractorForm, setShowContractorForm] = useState(false);
    const [editingContractor, setEditingContractor] = useState<Contractor | null>(null);
    const [showMeasForm, setShowMeasForm] = useState(false);

    const contractorsKey = [...laborKeys.all, 'contractors', orgId];
    const measKey        = [...laborKeys.all, 'contractorMeasurements', orgId];
    const docsKey        = [...laborKeys.all, 'contractorDocs', orgId];

    // Sem `enabled: !!orgId` nas queries desta tela — com "Todas as organizações"
    // a RLS recorta sozinha e a tela não pode ficar vazia (REGRA #5).
    const { data: contractors = [], isLoading: loadingC } = useQuery({
        queryKey: contractorsKey,
        queryFn: () => laborService.listContractors(orgId),
        staleTime: STALE.normal,
    });

    const { data: measurements = [], isLoading: loadingM } = useQuery({
        queryKey: measKey,
        queryFn: () => laborService.listContractorMeasurements(orgId),
        staleTime: STALE.fast, enabled: view === 'measurements',
    });

    const { data: docAlerts = [] } = useQuery({
        queryKey: docsKey,
        queryFn: () => laborService.getContractorDocumentAlerts(orgId),
        staleTime: STALE.normal,
    });

    const invalidate = () => {
        qc.invalidateQueries({ queryKey: contractorsKey });
        qc.invalidateQueries({ queryKey: measKey });
        qc.invalidateQueries({ queryKey: docsKey });
    };

    const deleteContractor = useMutation({ mutationFn: (id: string) => laborService.deleteContractor(id), onSuccess: invalidate });
    const updateMeas = useMutation({
        mutationFn: ({ id, status }: { id: string; status: ContractorMeasurement['status'] }) =>
            laborService.updateContractorMeasurement(id, { status }),
        onSuccess: invalidate,
    });

    const active = contractors.filter(c => c.status === 'ATIVO').length;
    const pendingMeas = measurements.filter(m => m.status === 'PENDENTE').length;
    const totalPending = measurements.filter(m => m.status === 'PENDENTE').reduce((s, m) => s + (m.valor_liquido || 0), 0);

    const filteredC = contractors.filter(c => !search || c.razao_social.toLowerCase().includes(search.toLowerCase()) || (c.especialidade || '').toLowerCase().includes(search.toLowerCase()));

    return (
        <div className="space-y-6">
            {/* 1. Título */}
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Empreiteiros</h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">Cadastro de empreiteiros, medições com retenções e documentos.</p>
            </div>

            {docAlerts.length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                        <p className="text-xs font-black text-amber-900 uppercase tracking-tight">{docAlerts.length} documento{docAlerts.length > 1 ? 's' : ''} vencendo em 30 dias</p>
                        <p className="text-xs text-amber-700 mt-1">{docAlerts.slice(0, 3).map(d => `${d.contractor_name} — ${d.titulo}`).join(' · ')}</p>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: 'Empreiteiros Ativos',   value: active,                 bg: 'bg-blue-50',    text: 'text-blue-700' },
                    { label: 'Medições Pendentes',     value: pendingMeas,            bg: 'bg-amber-50',   text: 'text-amber-700' },
                    { label: 'A Pagar (líquido)',      value: `R$ ${(totalPending/1000).toFixed(0)}k`, bg: 'bg-indigo-50', text: 'text-indigo-700' },
                    { label: 'Docs Vencendo',          value: docAlerts.length,       bg: 'bg-rose-50',    text: 'text-rose-700' },
                ].map(({ label, value, bg }) => (
                    <KpiCard key={label} label={label} value={value} color={kpiColorFromClass(bg)} />
                ))}
            </div>

            {/* Toolbar de abas (§19.1) — busca da lista de cadastro e ação primária (§17) à direita */}
            <TabsBar
                tabs={[
                    { id: 'contractors', label: 'Cadastro', icon: <Building2 className="w-4 h-4" /> },
                    { id: 'measurements', label: 'Medições', icon: <DollarSign className="w-4 h-4" /> },
                    { id: 'documents', label: 'Documentos', icon: <FileText className="w-4 h-4" />, badge: docAlerts.length },
                ]}
                value={view}
                onChange={setView}
            >
                {view === 'contractors' && (
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar..."
                            className="h-9 pl-9 pr-4 w-48 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400" />
                    </div>
                )}
                {view !== 'documents' && (
                    <button
                        onClick={() => view === 'measurements' ? setShowMeasForm(true) : (setEditingContractor(null), setShowContractorForm(true))}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0">
                        <Plus className="w-[15px] h-[15px]" />
                        {view === 'measurements' ? 'Nova medição' : 'Novo empreiteiro'}
                    </button>
                )}
            </TabsBar>

            {/* Cadastro */}
            {view === 'contractors' && (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                    {loadingC ? <div className="flex items-center justify-center py-16"><Loader2 className="w-7 h-7 text-indigo-500 animate-spin" /></div>
                    : filteredC.length === 0 ? (
                        <div className="text-center py-16">
                            <Building2 className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                            <p className="text-sm font-black text-slate-400">Nenhum empreiteiro cadastrado</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-50">
                            {filteredC.map(c => (
                                <div key={c.id} className="flex items-center gap-4 px-4 py-4 hover:bg-slate-50/50">
                                    <div className={`p-2.5 rounded-xl ${c.status === 'ATIVO' ? 'bg-blue-100' : 'bg-slate-100'} shrink-0`}>
                                        <Building2 className={`w-4 h-4 ${c.status === 'ATIVO' ? 'text-blue-600' : 'text-slate-400'}`} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-bold text-slate-900">{c.razao_social}</p>
                                        <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                            <span className="text-xs font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg">{TIPO_LABELS[c.tipo]}</span>
                                            {c.especialidade && <span className="text-xs text-slate-400">{c.especialidade}</span>}
                                            {c.cnpj && <span className="text-xs text-slate-400 font-mono">{c.cnpj}</span>}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <ActionIconButton kind="edit" size="sm" icon={<Eye className="w-3.5 h-3.5" />} onClick={() => { setEditingContractor(c); setShowContractorForm(true); }} />
                                        <ActionIconButton kind="delete" size="sm" title="Inativar" onClick={async () => { const ok = await confirm({ title: 'Inativar empreiteiro?', message: 'Ele deixará de aparecer para novos contratos.', variant: 'warning', confirmLabel: 'Inativar' }); if (ok) deleteContractor.mutate(c.id); }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Medições */}
            {/* Medições — tabela padrão (§6.10) */}
            {view === 'measurements' && (
                <StandardTable<ContractorMeasurement>
                    storageKey="labor:contractors:medicoes"
                    columns={MEAS_COLUMNS}
                    rows={measurements}
                    rowKey={m => m.id}
                    loading={loadingM}
                    searchText={m => `${m.contractor_name ?? ''} ${m.project_name ?? ''} ${m.numero_medicao} ${m.nota_fiscal ?? ''} ${m.status}`}
                    searchPlaceholder="Buscar empreiteiro, obra ou NF..."
                    agrupamento={AGRUPAR_MEDICOES}
                    sortValue={(key, m) => {
                        switch (key) {
                            case 'empreiteiro': return m.contractor_name ?? '';
                            case 'obra': return m.project_name ?? '';
                            case 'medicao': return m.numero_medicao;
                            case 'periodo': return m.periodo_inicio;
                            case 'bruto': return m.valor_bruto;
                            case 'liquido': return m.valor_liquido ?? 0;
                            case 'nf': return m.nota_fiscal ?? '';
                            case 'status': return m.status;
                            default: return null;
                        }
                    }}
                    renderCell={(key, m) => {
                        const st = STATUS_MEAS[m.status];
                        switch (key) {
                            case 'empreiteiro': return <span className="text-sm font-normal text-gray-700">{m.contractor_name}</span>;
                            case 'obra': return <span className="text-sm font-normal text-gray-600">{m.project_name || '—'}</span>;
                            case 'medicao': return <span className="text-sm font-normal text-gray-700">#{m.numero_medicao}</span>;
                            case 'periodo': return <span className="text-sm font-normal text-gray-600">{m.periodo_inicio} → {m.periodo_fim}</span>;
                            case 'bruto': return <span className="text-sm font-medium text-gray-800">R$ {m.valor_bruto.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>;
                            case 'liquido': return <span className="text-sm font-medium text-emerald-700">R$ {(m.valor_liquido || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>;
                            case 'nf': return <span className="text-sm font-normal text-gray-600">{m.nota_fiscal || '—'}</span>;
                            case 'status': return <span className={`text-sm font-normal ${st.text}`}>{m.status}</span>;
                            default: return null;
                        }
                    }}
                    actions={{
                        width: 110,
                        render: m => (
                            <>
                                {m.status === 'PENDENTE' && (
                                    <button onClick={() => updateMeas.mutate({ id: m.id, status: 'APROVADO' })}
                                        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all inline-flex items-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Aprovar
                                    </button>
                                )}
                                {m.status === 'APROVADO' && (
                                    <button onClick={() => updateMeas.mutate({ id: m.id, status: 'PAGO' })}
                                        className="text-emerald-700 hover:text-emerald-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-emerald-50 rounded-lg transition-all inline-flex items-center gap-1">
                                        <DollarSign className="w-3.5 h-3.5" /> Pago
                                    </button>
                                )}
                            </>
                        ),
                    }}
                    empty={{ icon: <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-4" />, title: 'Nenhuma medição registrada' }}
                />
            )}

            {/* Documentos (alertas) */}
            {view === 'documents' && (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                    {docAlerts.length === 0 ? (
                        <div className="text-center py-16">
                            <CheckCircle2 className="w-10 h-10 text-emerald-200 mx-auto mb-3" />
                            <p className="text-sm font-black text-slate-400">Todos os documentos estão em dia</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-50">
                            {docAlerts.map(d => {
                                const today = new Date().toISOString().split('T')[0];
                                const vencido = d.data_validade && d.data_validade < today;
                                return (
                                    <div key={d.id} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50/50">
                                        <div className={`p-2 rounded-xl ${vencido ? 'bg-rose-100' : 'bg-amber-100'} shrink-0`}>
                                            <FileText className={`w-4 h-4 ${vencido ? 'text-rose-600' : 'text-amber-600'}`} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-bold text-slate-900">{d.contractor_name}</p>
                                            <p className="text-xs text-slate-500">{d.titulo} · Vence {d.data_validade}</p>
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-black ${vencido ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>
                                            {vencido ? 'Vencido' : 'Vencendo'}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {showContractorForm && (
                <ContractorForm orgId={orgId} contractor={editingContractor}
                    onClose={() => { setShowContractorForm(false); setEditingContractor(null); }}
                    onSaved={() => { setShowContractorForm(false); setEditingContractor(null); invalidate(); }} />
            )}
            {showMeasForm && (
                <MeasurementForm orgId={orgId} contractors={contractors} projects={projects}
                    onClose={() => setShowMeasForm(false)}
                    onSaved={() => { setShowMeasForm(false); invalidate(); }} />
            )}
        </div>
    );
};

export default LaborContractors;
