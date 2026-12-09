import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import {
    AlertCircle, Check, ChevronDown,
    Loader2, Plus, RefreshCw, Search, X, Filter,
    DollarSign, AlertTriangle, Landmark, MoveHorizontal, Layers,
} from 'lucide-react';
import { taxPayableService } from '../services/taxPayableService';
import { darfService } from '../services/darfService';
import { taxSettingsService } from '../services/taxSettingsService';
import type { TaxPayable, TaxPayableEffectiveStatus } from '../types/financial';
import type { Organization } from '../types';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { FilterFieldConfig, useAdvancedFilters, AdvancedFilterPanel, applyFilterRules, distinctOptions } from './ui/FilterUtils';
import { formatMoney as fmt, formatDateBR as fmtDate } from './ui/Format';
import { KpiCard } from './ui/KpiCard';
import { useConfirm } from './ui/confirm';
import { useOrgContext, useOrgWriteTarget } from '../hooks/useOrgContext';
import { useStore } from '../store/useStore';
import ActionIconButton from './ui/ActionIconButton';
import MoneyCentsInput from './ui/MoneyCentsInput';
import { agruparLinhas, chavePorMes, chavePorNome, chavePorRotulo, entradasDaPagina, linhasDaTela, type ChaveDeGrupo, type EntradaDaTela, MESES } from '../utils/agruparLinhas';
import { dataBR, motivoForaDeContasAPagar, motivoNaoAgrupavel, validarSelecaoParaDarf } from '../utils/darf';
import { FilterPopover } from './ui/FilterPopover';
import { filtrarPorOrigem, origemDoTributo, origensSelecionadas, ORIGENS_TRIBUTO, ORIGEM_TRIBUTO_LABEL, type OrigemTributo } from '../utils/tributoOrigem';
import DarfSheet from './financeiro/DarfSheet';
import DarfsTab from './financeiro/DarfsTab';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

// ─── helpers ────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
    PREVISTO:  'A pagar',
    PAGO:      'Pago',
    VENCIDO:   'Vencido',
    RETIDO:    'Retido pelo cliente',
    CANCELADO: 'Cancelado',
};

// Padrão guia seção 8 — texto simples, sem pílula
const STATUS_TEXT_COLORS: Record<string, string> = {
    PREVISTO:  'text-blue-700',
    PAGO:      'text-green-700',
    VENCIDO:   'text-red-600',
    RETIDO:    'text-amber-700',
    CANCELADO: 'text-gray-400',
};

const TRIBUTO_COLUMNS: ColumnConfig[] = [
    { key: 'party_name', label: 'Tributo', sortable: true },
    { key: 'organization', label: 'Organização', sortable: true },
    { key: 'origem', label: 'Origem', sortable: true },
    { key: 'category', label: 'Categoria', sortable: true },
    { key: 'client_name', label: 'Cliente', sortable: true },
    { key: 'empreendimento_name', label: 'Empreendimento', sortable: true },
    { key: 'description', label: 'Descrição', sortable: true },
    { key: 'competencia', label: 'Competência', sortable: true },
    { key: 'due_date', label: 'Vencimento', sortable: true },
    { key: 'amount', label: 'Valor', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
    { key: 'darf', label: 'DARF', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Larguras padrão de coluna — redimensionável via useResizableColumns (§6.1).
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    party_name: 200, organization: 260, origem: 120, category: 170, client_name: 200, empreendimento_name: 220,
    description: 240, competencia: 140, due_date: 150, amount: 130, status: 130, darf: 190, actions: 340,
};

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica de fora: é célula fixa, não entra no
// arraste (mesmo padrão de ClientChargesModule.tsx).
const TRIBUTO_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    party_name: { label: 'Tributo', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    organization: { label: 'Organização', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    origem: { label: 'Origem', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    category: { label: 'Categoria', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    client_name: { label: 'Cliente', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    empreendimento_name: { label: 'Empreendimento', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    description: { label: 'Descrição', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    competencia: { label: 'Competência', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    due_date: { label: 'Vencimento', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    amount: { label: 'Valor', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
    darf: { label: 'DARF', className: 'px-6 py-2 border-r border-gray-100 text-left whitespace-nowrap overflow-hidden' },
};

// Guia §5.5: Tributo, Origem, Cliente e Empreendimento são LISTA COM BUSCA — vêm
// como texto da view, sem cadastro carregado aqui → valores distintos das linhas
// BASE (`rows`, antes do filtro avançado), pelo mesmo getValue da célula.
/** Nome da organização do tributo ('' quando a lista de organizações não o conhece). */
type NomeOrg = (orgId: string) => string;

function buildAdvancedFilterFields(rows: TaxPayable[], nomeOrg: NomeOrg): FilterFieldConfig[] {
    const dasLinhas = (key: string) => distinctOptions(rows, r => getAdvancedFilterValue(r, key, nomeOrg));
    return [
        { key: 'party_name', label: 'Tributo', type: 'text', options: dasLinhas('party_name') },
        { key: 'organization', label: 'Organização', type: 'text', options: dasLinhas('organization') },
        { key: 'origem', label: 'Origem', type: 'select', options: ORIGENS_TRIBUTO.map(value => ({ value, label: ORIGEM_TRIBUTO_LABEL[value] })) },
        { key: 'category', label: 'Categoria', type: 'text', options: dasLinhas('category') },
        { key: 'client_name', label: 'Cliente', type: 'text', options: dasLinhas('client_name') },
        { key: 'empreendimento_name', label: 'Empreendimento', type: 'text', options: dasLinhas('empreendimento_name') },
        { key: 'description', label: 'Descrição', type: 'text' },
        { key: 'competencia', label: 'Competência', type: 'text', options: dasLinhas('competencia') },
        { key: 'amount', label: 'Valor', type: 'number' },
        { key: 'due_date', label: 'Vencimento', type: 'date' },
        { key: 'status', label: 'Status', type: 'select', options: Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })) },
    ];
}

function getAdvancedFilterValue(r: TaxPayable, key: string, nomeOrg: NomeOrg): unknown {
    switch (key) {
        case 'party_name': return r.party_name ?? '';
        case 'organization': return nomeOrg(r.organization_id);
        case 'origem': return origemDoTributo(r);
        case 'category': return r.category ?? '';
        case 'client_name': return r.client_name ?? '';
        case 'empreendimento_name': return r.empreendimento_name ?? '';
        case 'description': return r.description ?? '';
        case 'amount': return r.amount ?? null;
        case 'competencia': return fmtCompetencia(r.transaction_date);
        case 'due_date': return r.due_date ?? null;
        case 'status': return r.effective_status;
        default: return null;
    }
}

function StatusBadge({ status }: { status: string }) {
    return (
        <span className={`inline-flex items-center gap-1 text-sm font-normal ${STATUS_TEXT_COLORS[status] ?? 'text-gray-600'}`}>
            {status === 'VENCIDO' && <AlertCircle className="w-3 h-3" />}
            {STATUS_LABEL[status] ?? status}
        </span>
    );
}

function today() { return new Date().toISOString().slice(0, 10); }

/** Competência = mês do fato gerador (transaction_date) — `aaaa-mm-dd` → `mm/aaaa`. */
function fmtCompetencia(iso?: string | null): string {
    const m = /^(\d{4})-(\d{2})/.exec(iso ?? '');
    return m ? `${m[2]}/${m[1]}` : '';
}

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna.
function renderTributoCell(key: string, r: TaxPayable, isVencido: boolean, onAbrirDarf: (darfId: string) => void, nomeOrg: NomeOrg): React.ReactNode {
    switch (key) {
        case 'organization': {
            const nome = nomeOrg(r.organization_id);
            return <span className="text-sm font-normal text-gray-600 truncate block" title={nome || undefined}>{nome || '—'}</span>;
        }
        case 'party_name':
            return (
                <span className="text-sm font-normal text-gray-900 truncate block" title={r.party_name ?? undefined}>
                    {r.party_name ?? <span className="text-gray-400 italic">—</span>}
                </span>
            );
        case 'origem':
            return <span className="text-sm font-normal text-gray-600 truncate block">{ORIGEM_TRIBUTO_LABEL[origemDoTributo(r)]}</span>;
        case 'category':
            return <span className="text-sm font-normal text-gray-600 truncate block" title={r.category ?? undefined}>{r.category ?? '—'}</span>;
        case 'client_name':
            return (
                <span className="text-sm font-normal text-gray-600 truncate block" title={r.client_name ?? undefined}>
                    {r.client_name ?? <span className="text-gray-400 italic">—</span>}
                </span>
            );
        case 'empreendimento_name':
            return (
                <span className="text-sm font-normal text-gray-600 truncate block" title={r.empreendimento_name ?? undefined}>
                    {r.empreendimento_name ?? <span className="text-gray-400 italic">—</span>}
                </span>
            );
        case 'description':
            return <span className="text-sm font-normal text-gray-700 truncate block" title={r.description ?? undefined}>{r.description ?? '—'}</span>;
        case 'competencia':
            return <span className="text-sm font-normal text-gray-600 whitespace-nowrap">{fmtCompetencia(r.transaction_date) || '—'}</span>;
        case 'due_date':
            return (
                <span className={`text-sm font-normal whitespace-nowrap ${isVencido ? 'text-red-600' : 'text-gray-600'}`}
                    title={r.darf_id && r.due_date_antes_darf ? `Vencimento original ${dataBR(r.due_date_antes_darf)} (antes do DARF)` : undefined}>
                    {fmtDate(r.due_date)}
                </span>
            );
        case 'amount':
            return <span className="text-sm font-medium text-gray-900 whitespace-nowrap">{fmt(r.amount)}</span>;
        case 'status':
            return <StatusBadge status={r.effective_status} />;
        case 'darf':
            // Link para a guia na aba DARFs (§7: item relacionado em azul).
            return r.darf_id ? (
                <button type="button" onClick={() => onAbrirDarf(r.darf_id!)}
                    className="text-sm font-normal text-blue-600 hover:text-blue-800 hover:underline whitespace-nowrap"
                    title="Abrir o DARF na aba DARFs">
                    DARF · venc. {dataBR(r.due_date)}
                </button>
            ) : <span className="text-sm font-normal text-gray-400">—</span>;
        default:
            return null;
    }
}

// "Agrupar" — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
type CampoAgrupar = 'tributo' | 'organizacao' | 'origem' | 'categoria' | 'cliente' | 'empreendimento' | 'competencia' | 'vencimento' | 'status';
const OPCOES_AGRUPAR: { value: CampoAgrupar; label: string }[] = [
    { value: 'tributo', label: 'Tributo' },
    { value: 'organizacao', label: 'Organização' },
    { value: 'origem', label: 'Origem' },
    { value: 'categoria', label: 'Categoria' },
    { value: 'cliente', label: 'Cliente' },
    { value: 'empreendimento', label: 'Empreendimento' },
    { value: 'competencia', label: 'Competência' },
    { value: 'vencimento', label: 'Vencimento (mês)' },
    { value: 'status', label: 'Status' },
];
const SEM_GRUPO: Record<CampoAgrupar, string> = {
    tributo: 'Sem tributo', organizacao: 'Sem organização', origem: 'Sem origem', categoria: 'Sem categoria', cliente: 'Sem cliente', empreendimento: 'Sem empreendimento',
    competencia: 'Sem competência', vencimento: 'Sem vencimento', status: 'Sem status',
};
function chaveDoGrupo(campo: CampoAgrupar, r: TaxPayable, nomeOrg: NomeOrg): ChaveDeGrupo {
    switch (campo) {
        case 'tributo': return chavePorNome(r.party_name);
        case 'organizacao': return chavePorNome(nomeOrg(r.organization_id));
        case 'origem': return chavePorRotulo(origemDoTributo(r), ORIGEM_TRIBUTO_LABEL);
        case 'categoria': return chavePorNome(r.category);
        case 'cliente': return chavePorNome(r.client_name);
        case 'empreendimento': return chavePorNome(r.empreendimento_name);
        case 'competencia': return chavePorMes(r.transaction_date);
        case 'vencimento': return chavePorMes(r.due_date);
        case 'status': return chavePorRotulo(r.effective_status, STATUS_LABEL);
    }
}

// ─── types ──────────────────────────────────────────────────

type StatusFilter = 'all' | TaxPayableEffectiveStatus;
type ViewId = 'tributos' | 'fechamento' | 'darfs';

// Título/subtítulo mudam com a aba ativa (§19.1/§20)
const VIEW_HEADERS: Record<ViewId, { title: string; subtitle: string }> = {
    tributos:   { title: 'Tributos a Pagar', subtitle: 'Gestão dos tributos (IRRF, PIS, COFINS, CSLL…) sobre Vendas de Ativos e Locações. O pagamento é feito em Contas a Pagar, pelo DARF enviado para aprovação; o FGTS vai avulso.' },
    fechamento: { title: 'Fechamento',       subtitle: 'Conferência e fechamento dos tributos apurados sobre Vendas de Ativos e Locações.' },
    darfs:      { title: 'DARFs',            subtitle: 'Guias que agrupam tributos da mesma competência. Enviada para aprovação, a guia vai para Contas a Pagar como um título só.' },
};
const VIEWS: { id: ViewId; label: string }[] = [
    { id: 'tributos',   label: 'Tributos a Pagar' },
    { id: 'fechamento', label: 'Fechamento' },
    { id: 'darfs',      label: 'DARFs' },
];

// ─── NovoLancamentoModal ─────────────────────────────────────

interface NovoModalProps {
    organizationId: string;
    /** Presente = modo edição (só lançamento manual chega aqui). Ausente = criação. */
    tributo?: TaxPayable;
    onSave: () => void;
    onClose: () => void;
}
function NovoLancamentoModal({ organizationId, tributo, onSave, onClose }: NovoModalProps) {
    const isEdit = !!tributo;
    const [form, setForm] = useState({
        party_name:  tributo?.party_name ?? '',
        description: tributo?.description ?? '',
        amount:      tributo ? String(tributo.amount ?? '') : '',
        due_date:    tributo?.due_date ?? today(),
        category:    tributo?.category ?? 'Manual',
        // Competência (mês de auferimento). Default = mês do vencimento existente/hoje.
        competencia: (tributo?.transaction_date ?? tributo?.due_date ?? today()).slice(0, 7),
    });
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [taxes, setTaxes] = useState<string[]>([]);

    useEffect(() => {
        let active = true;
        taxSettingsService.list(organizationId)
            .then(list => { if (active) setTaxes((list || []).filter(t => t.ativo).map(t => t.nome)); })
            .catch(() => { /* lista de tributos é opcional; campo aceita texto livre */ });
        return () => { active = false; };
    }, [organizationId]);

    async function handleSave() {
        if (!form.amount || !form.due_date || !form.description) {
            setErr('Preencha descrição, valor e vencimento.'); return;
        }
        setSaving(true);
        setErr(null);
        try {
            const amount = parseFloat(form.amount.replace(',', '.'));
            // Competência = 1º dia do mês escolhido (transaction_date).
            const competencia = form.competencia ? `${form.competencia}-01` : undefined;
            if (isEdit) {
                await taxPayableService.update(tributo!.id, {
                    due_date:    form.due_date,
                    amount,
                    description: form.description,
                    party_name:  form.party_name || null,
                    category:    form.category || null,
                    competencia,
                });
            } else {
                await taxPayableService.create(organizationId, {
                    due_date:    form.due_date,
                    amount,
                    description: form.description,
                    party_name:  form.party_name || undefined,
                    category:    form.category || 'Manual',
                    competencia,
                });
            }
            onSave();
        } catch (e) {
            setErr(e instanceof Error ? e.message : 'Erro ao salvar');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                    <h2 className="font-black text-slate-800 text-lg">{isEdit ? 'Editar tributo' : 'Novo tributo'}</h2>
                    <button onClick={onClose} className="p-1.5 pointer-coarse:p-2 hover:bg-gray-100 rounded-lg transition-colors">
                        <X className="w-4 h-4 text-gray-500" />
                    </button>
                </div>
                <div className="p-6 space-y-4">
                    {err && <p className="text-xs text-red-600 font-semibold bg-red-50 rounded-lg p-3">{err}</p>}
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Tributo</label>
                        <input
                            type="text"
                            list="tributos-pagar-nomes"
                            placeholder={taxes.length ? 'Selecione ou digite o tributo' : 'Ex: IRRF, PIS, COFINS...'}
                            value={form.party_name}
                            onChange={e => setForm(f => ({ ...f, party_name: e.target.value }))}
                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                        />
                        <datalist id="tributos-pagar-nomes">
                            {taxes.map(n => <option key={n} value={n} />)}
                        </datalist>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Descrição *</label>
                        <input
                            type="text"
                            placeholder="Descrição do tributo"
                            value={form.description}
                            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Valor (R$) *</label>
                            <MoneyCentsInput
                                placeholder="0,00"
                                value={form.amount}
                                onChange={v => setForm(f => ({ ...f, amount: v }))}
                                className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Vencimento *</label>
                            <input
                                type="date"
                                value={form.due_date}
                                onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))}
                                className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                            />
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Competência</label>
                        <input
                            type="month"
                            value={form.competencia}
                            onChange={e => setForm(f => ({ ...f, competencia: e.target.value }))}
                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                        />
                        <p className="text-[11px] text-slate-400 mt-1">Mês de auferimento (usado no fechamento por competência). Padrão: mês do vencimento.</p>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Origem</label>
                        <input
                            type="text"
                            placeholder="Ex: Venda de Ativo, Locação, Manual..."
                            value={form.category}
                            onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                        />
                    </div>
                </div>
                <div className="flex gap-3 px-6 pb-6">
                    <button onClick={onClose} className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors">
                        Cancelar
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-sm font-black transition-colors flex items-center justify-center gap-2"
                    >
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        Salvar
                    </button>
                </div>
            </div>
        </div>
    );
}

// ─── main ────────────────────────────────────────────────────

interface Props {
    /** Org ativa no seletor global do topo. Vazio = "Todas as organizações". */
    organizationId?: string;
    /** Fallback de org quando o seletor global está em "Todas" — não há seletor nesta tela. */
    organizations?: Organization[];
}

export default function TributosAPagarManager({ organizationId, organizations }: Props) {
    // `linhas` = tudo que o servidor devolveu; `rows` = o que o filtro de Origem deixa ver. KPIs,
    // filtro avançado, ordenação e agrupamento leem `rows`, então acompanham o recorte.
    const [linhas, setRows] = useState<TaxPayable[]>([]);
    // Aprovação de cada DARF: o tributo só aparece em Contas a Pagar com o DARF
    // enviado (pedido de 09/11/2026) — é o que decide o link "Ver em Contas a Pagar".
    const [aprovacaoDosDarfs, setAprovacaoDosDarfs] = useState<Map<string, string>>(new Map());
    const [loading, setLoading] = useState(true);
    const [error, setError]     = useState<string | null>(null);

    const [search, setSearch]           = usePersistedState('tributosPagarManagerFilters:search', '');
    const [statusFilter, setStatusFilter] = usePersistedState<StatusFilter>('tributosPagarManagerFilters:status', 'all');
    const [origensSalvas, setOrigens] = usePersistedState<OrigemTributo[]>('tributosPagarManagerFilters:origens', [...ORIGENS_TRIBUTO]);
    const origens = useMemo(() => origensSelecionadas(origensSalvas), [origensSalvas]);
    const rows = useMemo(() => filtrarPorOrigem(linhas, origens), [linhas, origens]);
    const [dueFrom, setDueFrom]         = usePersistedState('tributosPagarManagerFilters:dueFrom', '');
    const [dueTo, setDueTo]             = usePersistedState('tributosPagarManagerFilters:dueTo', '');
    // Ano e Mês do vencimento — independentes ENTRE SI (15/10/2026, mesmo recurso de
    // Boletos a Pagar): só o ano = o ano inteiro; só o mês = aquele mês em todos os anos;
    // os dois = aquele mês daquele ano. Somam-se a Venc. de/até (não substituem).
    const [vencAno, setVencAno] = usePersistedState('tributosPagarManagerFilters:vencAno', '');
    const [vencMes, setVencMes] = usePersistedState('tributosPagarManagerFilters:vencMes', '');
    const [showFilters, setShowFilters]  = useState(false);
    const [activeView, setActiveView] = usePersistedState<ViewId>('tributosPagarManager:view', 'tributos');
    // Seleção (§10) — só para agrupar em DARF. Pagar é em Contas a Pagar (PR #74).
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    // Âncora do Shift+clique (§10.1) — o "Agrupar" a zera quando as linhas mudam de lugar.
    const [lastCheckedIndex, setLastCheckedIndex] = useState<number | null>(null);
    const zerarAncora = useCallback(() => setLastCheckedIndex(null), []);
    const agrupamento = useAgrupamento<CampoAgrupar>('tributosPagarManagerFilters:groupBy', zerarAncora);
    const [darfSheetAberto, setDarfSheetAberto] = useState(false);
    const [focoDarfId, setFocoDarfId] = useState<string | null>(null);
    const abrirDarf = useCallback((darfId: string) => { setFocoDarfId(darfId); setActiveView('darfs'); }, [setActiveView]);
    const consumirFocoDarf = useCallback(() => setFocoDarfId(null), []);
    // Deep-link de Contas a Pagar ("Abrir em Tributos a Pagar › DARFs" na linha do DARF).
    const viewFocus = useStore(s => s.viewFocus);
    const setViewFocus = useStore(s => s.setViewFocus);
    useEffect(() => {
        if (viewFocus?.source !== 'DARF' || !viewFocus.ref) return;
        abrirDarf(viewFocus.ref);
        setViewFocus(null);
    }, [viewFocus, abrirDarf, setViewFocus]);

    // Filtro de status — dropdown dentro da toolbar acoplada. Antes eram 5 pílulas
    // lado a lado, que não cabiam junto dos outros grupos da barra; virou um único
    // botão que abre a lista (mesmo mecanismo do AdvancedFilterPanel/ColumnConfigButton:
    // clique fora + Escape). Padrão idêntico ao de BoletoManager.tsx.
    const [showStatusMenu, setShowStatusMenu] = useState(false);
    const statusMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && showStatusMenu) setShowStatusMenu(false);
        };
        const onClickOutside = (e: MouseEvent) => {
            if (showStatusMenu && statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) {
                setShowStatusMenu(false);
            }
        };
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('mousedown', onClickOutside);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('mousedown', onClickOutside);
        };
    }, [showStatusMenu]);

    // Competência (regime de fato gerador = transaction_date) — só filtra na aba Fechamento
    const [competencia, setCompetencia] = usePersistedState<string>('tributosPagarManager:competencia', today().slice(0, 7));
    // Regime de reconhecimento da org — define o rótulo do seletor (competência × recebimento)
    const [regime, setRegime] = useState<'CAIXA' | 'COMPETENCIA'>('CAIXA');
    const tableColumns = useTableColumns(TRIBUTO_COLUMNS, 'tributosPagarManagerColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'tributosPagarManagerColWidths');
    // Largura total = soma exata das colunas visíveis. NUNCA w-full/100% junto com
    // table-layout:fixed (§6.1).
    const tableTotalWidth = 40 // checkbox
        + (['party_name', 'organization', 'origem', 'category', 'client_name', 'empreendimento_name', 'description', 'competencia', 'due_date', 'amount', 'status', 'darf'] as const)
            .reduce((sum, key) => sum + (tableColumns.visibleColumns.includes(key) ? cols.getWidth(key) : 0), 0)
        + cols.getWidth('actions');
    /** Nome da organização — a coluna Organização, o painel do DARF e a aba DARFs dizem de qual org é cada linha/guia. */
    const nomeDaOrganizacao = useCallback(
        (orgId: string) => organizations?.find(o => o.id === orgId)?.name ?? null,
        [organizations],
    );
    const nomeOrg = useCallback<NomeOrg>(orgId => nomeDaOrganizacao(orgId) ?? '', [nomeDaOrganizacao]);
    const advancedFields = useMemo(() => buildAdvancedFilterFields(rows, nomeOrg), [rows, nomeOrg]);
    const advancedFilters = useAdvancedFilters(advancedFields, 'tributosPagarManagerFilters:advanced');

    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    const confirm = useConfirm();
    const [showNovo, setShowNovo]         = useState(false);
    const [editando, setEditando]         = useState<TaxPayable | null>(null);
    const [changingStatus, setChangingStatus] = useState<string | null>(null);
    const [generating, setGenerating]     = useState(false);
    // Pagamento mora em Contas a Pagar: daqui só se abre o título lá (deep-link).
    const navigateToFocus = useStore(s => s.navigateToFocus);

    // LEITURA: organização do seletor do topo; `null` = "Todas as organizações"
    // (os services não aplicam `.eq`, a RLS recorta). NUNCA `organizations[0]`,
    // que silenciosamente mostrava e gerava tributo da org errada.
    const { orgId: contextOrgId } = useOrgContext();
    const effectiveOrgId = organizationId || contextOrgId || null;

    // ESCRITA: tributo é registro operacional e a geração em lote é por-empresa
    // (REGRA #5, caso 3) → sempre uma organização específica.
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    const [novoOrgId, setNovoOrgId] = useState<string | null>(null);

    const handleNovoTributo = async () => {
        const target = await resolveWriteOrg('single');
        if (!target || target.kind !== 'org') return;
        setNovoOrgId(target.orgId);
        setShowNovo(true);
    };

    useEffect(() => {
        let active = true;
        taxPayableService.getRecognitionRegime(effectiveOrgId)
            .then(r => { if (active) setRegime(r); })
            .catch(() => { /* mantém default CAIXA */ });
        return () => { active = false; };
    }, [effectiveOrgId]);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            // DARF que não carregou não derruba a tela: o link fica ligado (sem motivo conhecido).
            const [data, darfs] = await Promise.all([
                taxPayableService.list(effectiveOrgId, { search, status: statusFilter, dueFrom: dueFrom || undefined, dueTo: dueTo || undefined }),
                darfService.list(effectiveOrgId).catch(err => { console.error('[Tributos] DARFs não carregados:', err); return null; }),
            ]);
            setRows(data);
            if (darfs) setAprovacaoDosDarfs(new Map(darfs.map(d => [d.id, d.aprovacao])));
            setSelectedIds(new Set());
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Erro ao carregar');
        } finally {
            setLoading(false);
        }
    }, [effectiveOrgId, search, statusFilter, dueFrom, dueTo]);

    useEffect(() => { load(); }, [load]);

    /**
     * Exclusão só de lançamento manual — os automáticos são espelho de um
     * negócio comercial e voltariam no próximo sync. O serviço repete essa trava.
     */
    async function handleDelete(t: TaxPayable) {
        const ok = await confirm({
            title: 'Excluir tributo?',
            message: (
                <>
                    Excluir <b>{t.description ?? '(sem descrição)'}</b> de <b>{t.party_name ?? '—'}</b>?
                    <div className="bg-gray-50 rounded-xl p-3 mt-3 flex justify-between items-center">
                        <span className="text-xs text-gray-500">Valor</span>
                        <span className="font-bold text-gray-900">{fmt(t.amount)}</span>
                    </div>
                    <p className="mt-3 text-xs text-gray-500">Essa ação não pode ser desfeita.</p>
                </>
            ),
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await taxPayableService.remove(t.id);
            await load();
            notify('Tributo excluído.');
        } catch (e) {
            notify(e instanceof Error ? e.message : 'Falha ao excluir', 'error');
        }
    }

    async function handleBackfill() {
        // Geração em lote é inerentemente por-empresa: em "Todas as organizações"
        // pergunta em qual gerar, em vez de não fazer nada (botão morto).
        const target = await resolveWriteOrg('single');
        if (!target || target.kind !== 'org') return;
        const backfillOrgId = target.orgId;
        const ok = await confirm({
            title: 'Gerar tributos dos negócios existentes?',
            message: (
                <>
                    Recalcula os tributos de <b>todas as Vendas de Ativos e Locações</b> desta organização,
                    a partir das alíquotas ativas em Configurações › Tributos e Impostos.
                    <p className="mt-3 text-xs text-gray-500">Idempotente: preserva os tributos já pagos ou agrupados em DARF e apenas atualiza/gera os pendentes.</p>
                </>
            ),
            variant: 'default',
            confirmLabel: 'Gerar',
        });
        if (!ok) return;
        setGenerating(true);
        try {
            const n = await taxPayableService.generateAllForOrganization(backfillOrgId);
            await load();
            notify(`${n} negócio${n !== 1 ? 's' : ''} processado${n !== 1 ? 's' : ''}.`);
        } catch (e) {
            notify('Erro: ' + (e instanceof Error ? e.message : 'Falha ao gerar'), 'error');
        } finally {
            setGenerating(false);
        }
    }

    async function handleChangeStatus(id: string, newStatus: string) {
        setChangingStatus(id);
        try {
            await taxPayableService.updateStatus(id, newStatus as Parameters<typeof taxPayableService.updateStatus>[1]);
            await load();
        } catch (e) {
            notify('Erro: ' + (e instanceof Error ? e.message : 'Falha'), 'error');
        } finally {
            setChangingStatus(null);
        }
    }

    const sorted = useMemo(() => {
        let result = applyFilterRules(rows, advancedFilters.rules, advancedFields, (r, k) => getAdvancedFilterValue(r, k, nomeOrg));
        if (vencAno) result = result.filter(r => (r.due_date ?? '').slice(0, 4) === vencAno);
        if (vencMes) result = result.filter(r => (r.due_date ?? '').slice(5, 7) === vencMes);
        // Fechamento: recorta pela competência (mês do fato gerador = transaction_date)
        if (activeView === 'fechamento' && competencia) {
            result = result.filter(r => (r.transaction_date ?? '').slice(0, 7) === competencia);
        }
        result = [...result];
        if (tableColumns.sortColumn) {
            result.sort((a, b) => {
                let va: string | number, vb: string | number;
                switch (tableColumns.sortColumn) {
                    case 'party_name':    va = (a.party_name ?? '').toLowerCase();    vb = (b.party_name ?? '').toLowerCase();    break;
                    case 'origem':        va = ORIGEM_TRIBUTO_LABEL[origemDoTributo(a)]; vb = ORIGEM_TRIBUTO_LABEL[origemDoTributo(b)]; break;
                    case 'organization':  va = nomeOrg(a.organization_id).toLowerCase(); vb = nomeOrg(b.organization_id).toLowerCase(); break;
                    case 'category':      va = (a.category ?? '').toLowerCase();      vb = (b.category ?? '').toLowerCase();      break;
                    case 'client_name':   va = (a.client_name ?? '').toLowerCase();   vb = (b.client_name ?? '').toLowerCase();   break;
                    case 'empreendimento_name':
                                          va = (a.empreendimento_name ?? '').toLowerCase(); vb = (b.empreendimento_name ?? '').toLowerCase(); break;
                    case 'description':   va = (a.description ?? '').toLowerCase();   vb = (b.description ?? '').toLowerCase();   break;
                    case 'competencia':   va = (a.transaction_date ?? '').slice(0, 7); vb = (b.transaction_date ?? '').slice(0, 7); break;
                    case 'due_date':      va = a.due_date ?? '';                      vb = b.due_date ?? '';                      break;
                    case 'amount':        va = a.amount ?? 0;                         vb = b.amount ?? 0;                         break;
                    case 'status':        va = a.effective_status;                    vb = b.effective_status;                    break;
                    case 'darf':          va = a.darf_id ? a.due_date ?? '' : '';     vb = b.darf_id ? b.due_date ?? '' : '';     break;
                    default:              return 0;
                }
                if (va < vb) return tableColumns.sortDirection === 'asc' ? -1 : 1;
                if (va > vb) return tableColumns.sortDirection === 'asc' ? 1 : -1;
                return 0;
            });
        }
        return result;
    }, [rows, advancedFilters.rules, advancedFields, nomeOrg, tableColumns.sortColumn, tableColumns.sortDirection, activeView, competencia, vencAno, vencMes]);
    // Anos com vencimento nos tributos carregados, mais recente primeiro.
    const anosVencimento = useMemo(
        () => [...new Set(rows.map(r => (r.due_date ?? '').slice(0, 4)).filter(a => /^\d{4}$/.test(a)))].sort().reverse(),
        [rows],
    );

    const { campo: groupBy, agrupando, recolhidos } = agrupamento;
    const grupos = useMemo(() => (groupBy === 'none' ? [] : agruparLinhas(sorted, {
        chave: r => chaveDoGrupo(groupBy, r, nomeOrg),
        semRotulo: SEM_GRUPO[groupBy],
        valor: r => r.amount,
        ordem: groupBy === 'status' ? Object.keys(STATUS_LABEL) : groupBy === 'competencia' || groupBy === 'vencimento' ? 'chave' : 'aparicao',
        direcao: agrupamento.direcao,
    })), [sorted, groupBy, agrupamento.direcao, nomeOrg]);
    const entradas: EntradaDaTela<TaxPayable>[] = useMemo(
        () => (agrupando ? entradasDaPagina(grupos, recolhidos) : sorted.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupando, grupos, recolhidos, sorted],
    );
    /** Linhas na ordem da tela, sem os grupos recolhidos — base do "selecionar todos" e do Shift+clique. */
    const linhasNaTela = useMemo(() => (agrupando ? linhasDaTela(grupos, recolhidos) : sorted), [agrupando, grupos, recolhidos, sorted]);
    /** Selecionável = pode entrar num DARF (em aberto, sem DARF). Os outros dizem o motivo no checkbox. */
    const selectableVisible = useMemo(() => linhasNaTela.filter(r => !motivoNaoAgrupavel(r)), [linhasNaTela]);
    const selectableIndexById = useMemo(() => new Map(selectableVisible.map((r, i) => [r.id, i])), [selectableVisible]);
    /** Selecionados do recorte inteiro (inclui grupo recolhido depois de marcado). */
    const selecionados = useMemo(() => sorted.filter(r => selectedIds.has(r.id) && !motivoNaoAgrupavel(r)), [sorted, selectedIds]);
    const allVisibleSelected = selectableVisible.length > 0 && selectableVisible.every(r => selectedIds.has(r.id));
    // Sem mínimo (09/11/2026): 1 tributo já vira DARF; a barra só barra org/competência/FGTS.
    const validacaoDarf = validarSelecaoParaDarf(selecionados);

    function handleRowCheck(id: string, index: number, shiftKey: boolean) {
        if (shiftKey && lastCheckedIndex !== null) {
            const [start, end] = lastCheckedIndex < index ? [lastCheckedIndex, index] : [index, lastCheckedIndex];
            const rangeIds = selectableVisible.slice(start, end + 1).map(r => r.id);
            setSelectedIds(prev => new Set([...prev, ...rangeIds]));
        } else {
            setSelectedIds(prev => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id); else next.add(id);
                return next;
            });
            setLastCheckedIndex(index);
        }
    }
    function toggleAllVisible() {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (allVisibleSelected) selectableVisible.forEach(r => next.delete(r.id));
            else selectableVisible.forEach(r => next.add(r.id));
            return next;
        });
    }

    /** DARF criado: os tributos ficam no DARF e passam a vencer na data dele (§22: estado local). */
    function aplicarDarfCriado(darfId: string, dueDate: string, ids: string[]) {
        const alvo = new Set(ids);
        const hoje = today();
        setRows(prev => prev.map(r => !alvo.has(r.id) ? r : {
            ...r,
            darf_id: darfId,
            due_date_antes_darf: r.due_date ?? null,
            due_date: dueDate,
            effective_status: r.business_status === 'PREVISTO' ? (dueDate < hoje ? 'VENCIDO' : 'PREVISTO') : r.effective_status,
        }));
        setAprovacaoDosDarfs(prev => new Map(prev).set(darfId, 'RASCUNHO'));
        setSelectedIds(new Set());
    }

    /** Células de uma linha: checkbox + colunas de dado + espaçador + Ações. */
    const colunasDaLinha = 1
        + tableColumns.orderedVisibleColumns.filter(k => k !== 'actions' && TRIBUTO_COLUMN_HEADERS[k]).length
        + 1
        + (tableColumns.visibleColumns.includes('actions') ? 1 : 0);

    const summary = useMemo(() => {
        const todayStr = today();
        const inicioMes = todayStr.slice(0, 7) + '-01';
        let aPagar = 0, vencidos = 0, pagoMes = 0;
        rows.forEach(r => {
            if (r.effective_status === 'PAGO') {
                if ((r.transaction_date ?? '') >= inicioMes) pagoMes += r.amount;
            } else if (r.effective_status === 'VENCIDO') {
                vencidos += r.amount;
            } else if (!['CANCELADO','PAGO','RETIDO'].includes(r.effective_status)) {
                aPagar += r.amount;
            }
        });
        return { aPagar, vencidos, pagoMes };
    }, [rows]);

    const STATUS_OPTIONS: StatusFilter[] = ['all','PREVISTO','PAGO','VENCIDO','RETIDO','CANCELADO'];

    return (
        <div className="space-y-6">
            {/* Cabeçalho de tela — §20 (título muda com a aba ativa) */}
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">{VIEW_HEADERS[activeView].title}</h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">{VIEW_HEADERS[activeView].subtitle}</p>
            </div>

            {/* Toolbar de abas — §19.1 */}
            <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                    {VIEWS.map(v => (
                        <button type="button" role="tab" aria-selected={activeView === v.id} tabIndex={activeView === v.id ? 0 : -1}
                            key={v.id}
                            onClick={() => setActiveView(v.id)}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                                activeView === v.id ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                            }`}
                        >
                            {v.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* KPI Cards — abaixo da toolbar de abas; só na aba Tributos a Pagar (§20.1: mb-3) */}
            {activeView === 'tributos' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-3">
                <KpiCard
                    label="A Pagar"
                    value={fmt(summary.aPagar)}
                    sub={`${rows.filter(r => !['CANCELADO','PAGO','RETIDO'].includes(r.effective_status)).length} tributos em aberto`}
                    icon={<DollarSign className="w-5 h-5" />}
                    color="rose"
                    onClick={() => setStatusFilter('all')}
                />
                <KpiCard
                    label="Vencidos"
                    value={fmt(summary.vencidos)}
                    sub={`${rows.filter(r => r.effective_status === 'VENCIDO').length} tributos vencidos`}
                    icon={<AlertTriangle className="w-5 h-5" />}
                    color={summary.vencidos > 0 ? 'red' : 'gray'}
                    onClick={() => setStatusFilter('VENCIDO')}
                />
                <KpiCard
                    label="Pago (mês)"
                    value={fmt(summary.pagoMes)}
                    sub={`${rows.filter(r => r.effective_status === 'PAGO').length} tributos quitados`}
                    icon={<Check className="w-5 h-5" />}
                    color="emerald"
                    onClick={() => setStatusFilter('PAGO')}
                />
            </div>
            )}

            {/* Banner de erro — FORA do card acoplado (§5.2), senão quebra a costura do border-b */}
            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-[10px] text-sm text-red-700 font-semibold">{error}</div>
            )}

            {activeView === 'darfs' ? (
                <DarfsTab
                    organizationId={effectiveOrgId}
                    nomeDaOrganizacao={nomeDaOrganizacao}
                    focoDarfId={focoDarfId}
                    onFocoConsumido={consumirFocoDarf}
                    onDarfsChanged={load}
                    notify={notify}
                />
            ) : (
            /* Toolbar acoplada à tabela (§5.2) */
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="flex flex-col gap-2.5 p-2 border-b border-gray-100 bg-white">
                    <div className="flex flex-wrap gap-2.5 items-center">
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por tributo, origem, empreendimento ou descrição..."
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                className="w-full h-9 pl-9 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                            {search && (
                                <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>

                        {/* Escopo — competência/recebimento mensal (só na aba Fechamento; rótulo
                            segue o regime da org). Morava na toolbar de botões (§5.3), que foi
                            removida; veio para cá junto das ações, para não sumir da tela. */}
                        {activeView === 'fechamento' && (
                            <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs text-gray-500 font-semibold whitespace-nowrap" title={regime === 'COMPETENCIA' ? 'Mês de auferimento da receita' : 'Mês de recebimento (regime de caixa)'}>
                                    {regime === 'COMPETENCIA' ? 'Competência' : 'Mês de recebimento'}
                                </span>
                                <input
                                    type="month"
                                    value={competencia}
                                    onChange={e => setCompetencia(e.target.value)}
                                    className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition-all enabled:hover:border-gray-400"
                                />
                            </div>
                        )}

                        {/* Filtro de status — dropdown (era um trilho de 5 pílulas) */}
                        <div className="relative shrink-0" ref={statusMenuRef}>
                            <button
                                onClick={() => setShowStatusMenu(v => !v)}
                                className={`flex items-center gap-2 h-9 px-3.5 rounded-[6px] border font-medium text-[13px] whitespace-nowrap transition-colors ${
                                    statusFilter !== 'all'
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                }`}
                            >
                                {statusFilter === 'all' ? 'Status' : STATUS_LABEL[statusFilter]}
                                <ChevronDown className="w-3.5 h-3.5" />
                            </button>

                            {showStatusMenu && (
                                <div className="absolute left-0 top-full mt-2 bg-white rounded-xl border border-gray-200 shadow-lg py-1 min-w-[180px] z-50">
                                    {STATUS_OPTIONS.map(s => (
                                        <button
                                            key={s}
                                            onClick={() => { setStatusFilter(s); setShowStatusMenu(false); }}
                                            className={`w-full flex items-center px-3 py-2 text-sm font-medium text-left transition-colors ${
                                                statusFilter === s ? 'text-blue-700 bg-blue-50' : 'text-gray-700 hover:bg-gray-50'
                                            }`}
                                        >
                                            {s === 'all' ? 'Todos' : STATUS_LABEL[s]}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Filtro de origem — Folha, Pró-labore, Comercial, Manual. Múltipla escolha: a guia do
                            mês costuma levar folha + pró-labore juntas (§5.4). */}
                        <FilterPopover<OrigemTributo>
                            multiple
                            label="Origem"
                            value={origens}
                            onChange={setOrigens}
                            options={ORIGENS_TRIBUTO.map(value => ({ value, label: ORIGEM_TRIBUTO_LABEL[value] }))}
                            padrao={ORIGENS_TRIBUTO}
                        />

                        <button
                            onClick={() => setShowFilters(v => !v)}
                            className={`h-9 flex items-center gap-1.5 px-3 rounded-[6px] text-sm font-medium border transition-all whitespace-nowrap ${showFilters ? 'border-blue-400 text-blue-700 bg-blue-50' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                        >
                            <Filter className="w-3.5 h-3.5" /> Filtros
                        </button>

                        <div className="flex items-center h-9">
                            <AdvancedFilterPanel fields={advancedFields} state={advancedFilters} />
                        </div>

                        {/* Agrupar — guia de UI §6.12 */}
                        <AgruparControles
                            opcoes={OPCOES_AGRUPAR}
                            campo={groupBy}
                            onCampo={agrupamento.setCampo}
                            direcao={agrupamento.direcao}
                            onDirecao={agrupamento.setDirecao}
                            chavesDosGrupos={grupos.map(g => g.key)}
                            algumRecolhido={recolhidos.size > 0}
                            onAlternarTodos={agrupamento.alternarTodos}
                            title="Agrupar os tributos"
                        />

                        <button
                            onClick={load}
                            className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95 shrink-0"
                            title="Atualizar"
                        >
                            <RefreshCw className="w-4 h-4" />
                        </button>

                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={TRIBUTO_COLUMNS.filter(c => c.key !== 'actions')}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                            />
                            {/* Autofit sob comando explícito — nunca automático (§6.1.2).
                                Duplo clique no divisor segue "restaurar padrão". */}
                            <button
                                onClick={() => cols.autoFit()}
                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                        {/* Ações — vieram da toolbar de botões (§5.3), removida a pedido. */}
                        <div className="flex items-center gap-2 shrink-0">
                            {/* Gerar — backfill dos negócios existentes (ação secundária) */}
                            <button
                                onClick={handleBackfill}
                                disabled={generating}
                                title="Gerar tributos das Vendas de Ativos e Locações já existentes"
                                className="h-9 flex items-center gap-1.5 px-3 rounded-[6px] text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition-all whitespace-nowrap"
                            >
                                {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Landmark className="w-3.5 h-3.5" />} Gerar
                            </button>

                            {/* Novo — ação primária §17 */}
                            <button
                                onClick={handleNovoTributo}
                                className="h-9 flex items-center gap-1.5 px-3.5 bg-rose-600 hover:bg-rose-700 text-white rounded-[6px] font-medium text-[13px] transition-all active:scale-95 whitespace-nowrap"
                            >
                                <Plus className="w-[15px] h-[15px]" /> Novo
                            </button>
                        </div>
                    </div>

                    {showFilters && (
                        <div className="flex items-center gap-3 flex-wrap">
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-semibold">Venc. de</span>
                                <input type="date" value={dueFrom} onChange={e => setDueFrom(e.target.value)}
                                    className="h-9 border border-gray-300 rounded-[6px] px-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white enabled:hover:border-gray-400" />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-semibold">até</span>
                                <input type="date" value={dueTo} onChange={e => setDueTo(e.target.value)}
                                    className="h-9 border border-gray-300 rounded-[6px] px-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white enabled:hover:border-gray-400" />
                            </div>
                            {(dueFrom || dueTo) && (
                                <button onClick={() => { setDueFrom(''); setDueTo(''); }}
                                    className="text-sm text-blue-600 font-medium hover:underline flex items-center gap-1">
                                    <X className="w-3 h-3" /> Limpar datas
                                </button>
                            )}

                            <div className="w-px h-6 bg-gray-200 shrink-0"></div>

                            {/* Ano/Mês do vencimento — independentes entre si e de Venc. de/até (somam-se). */}
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-semibold">Ano</span>
                                <select
                                    value={vencAno}
                                    onChange={e => setVencAno(e.target.value)}
                                    className="h-9 border border-gray-300 rounded-[6px] px-2.5 text-sm text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition-all bg-white enabled:hover:border-gray-400"
                                >
                                    <option value="">Todos</option>
                                    {anosVencimento.map(a => <option key={a} value={a}>{a}</option>)}
                                </select>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-semibold">Mês</span>
                                <select
                                    value={vencMes}
                                    onChange={e => setVencMes(e.target.value)}
                                    className="h-9 border border-gray-300 rounded-[6px] px-2.5 text-sm text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition-all bg-white enabled:hover:border-gray-400"
                                >
                                    <option value="">Todos</option>
                                    {MESES.map((nome, i) => (
                                        <option key={nome} value={String(i + 1).padStart(2, '0')}>{nome}</option>
                                    ))}
                                </select>
                            </div>
                            {(vencAno || vencMes) && (
                                <button onClick={() => { setVencAno(''); setVencMes(''); }}
                                    className="text-sm text-blue-600 font-medium hover:underline flex items-center gap-1">
                                    <X className="w-3 h-3" /> Limpar ano/mês
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* Conteúdo */}
                <div>
                    {loading ? (
                        <div className="text-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                            <p className="mt-2 text-gray-500 text-sm">Carregando tributos...</p>
                        </div>
                    ) : sorted.length === 0 ? (
                        <div className="text-center py-12">
                            <Landmark className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum tributo encontrado</h3>
                            <p className="text-sm text-gray-500">Os tributos são gerados ao salvar Vendas de Ativos / Locações, ou crie um lançamento manual.</p>
                        </div>
                    ) : (
                        <div className="overflow-auto max-h-[70vh]">
                        <table ref={cols.tableRef} data-fixas={2} className={`text-sm text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                {/* checkbox */}
                                <col style={{ width: '40px' }} />
                                {/* 'actions' está em TRIBUTO_COLUMNS só para reservar a chave no
                                    ColumnConfigButton/useTableColumns — a célula em si é fixa (fora do
                                    map), então é excluída aqui da lista arrastável/dinâmica. */}
                                {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio, para a
                                    borda de "Ações" não andar a cada redimensionamento. */}
                                <col />
                                {tableColumns.visibleColumns.includes('actions') && <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />}
                            </colgroup>
                            <thead>
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
                                        <input
                                            type="checkbox"
                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                                            checked={allVisibleSelected}
                                            disabled={selectableVisible.length === 0}
                                            onChange={toggleAllVisible}
                                            title="Selecionar todos os tributos em aberto (para agrupar em DARF)"
                                        />
                                    </th>
                                    {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                        const def = TRIBUTO_COLUMN_HEADERS[key];
                                        if (!def) return null;
                                        return (
                                            <SortableHeader key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                                sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection}
                                                onSort={tableColumns.handleColumnSort}
                                                onMoveColumn={tableColumns.moveColumn}
                                                className={def.className}>
                                                <cols.ResizeHandle colKey={key} />
                                            </SortableHeader>
                                        );
                                    })}
                                    {/* espaçador — casa com o <col /> sem largura, na mesma ordem */}
                                    <th aria-hidden="true" className="border-r border-gray-100" />
                                    {tableColumns.visibleColumns.includes('actions') && (
                                        <th className="px-6 py-2 text-left relative overflow-hidden text-table-header font-semibold text-gray-500">
                                            Ações
                                            <cols.ResizeHandle colKey="actions" />
                                        </th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {entradas.map(e => {
                                    if (e.tipo === 'grupo') return (
                                        <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                            colSpan={colunasDaLinha} onAlternar={agrupamento.alternar} tituloTotal="Soma do valor dos tributos do grupo" />
                                    );
                                    const r = e.item;
                                    const isVencido = r.effective_status === 'VENCIDO';
                                    const isPago = r.effective_status === 'PAGO';
                                    const isCancelado = r.effective_status === 'CANCELADO';
                                    // Retido: o cliente recolhe; a marcação vem da negociação
                                    // (aba Financeiro), não se paga nem se troca o status aqui.
                                    const isRetido = r.effective_status === 'RETIDO';
                                    // Só lançamento manual (sem reference_id) é editável/excluível.
                                    const isManual = !r.reference_id;
                                    // No DARF: valor/vencimento/status mudam só desagrupando (trava no banco).
                                    const motivoDarf = r.darf_id ? `Agrupado no DARF de venc. ${dataBR(r.due_date)} — desagrupe em DARFs para alterar` : null;
                                    const motivoSelecao = motivoNaoAgrupavel(r);
                                    // Fora de Contas a Pagar (solto, ou DARF não enviado): o link desliga e diz por quê.
                                    // DARF cuja aprovação não carregou: sem motivo conhecido, o link fica ligado.
                                    const motivoForaCP = r.darf_id && !aprovacaoDosDarfs.has(r.darf_id)
                                        ? null
                                        : motivoForaDeContasAPagar(r, r.darf_id ? aprovacaoDosDarfs.get(r.darf_id) : null);
                                    return (
                                        <tr key={r.id} className={`hover:bg-blue-50/50 transition-colors ${selectedIds.has(r.id) ? 'bg-blue-50/60' : isVencido ? 'bg-red-50/30' : ''}`}>
                                            <td className="w-10 px-4 py-2.5 border-r border-gray-100 text-center">
                                                {/* Desligado não mostra `title` em todo navegador: o motivo vai no span. */}
                                                <span title={motivoSelecao ?? 'Marque para agrupar em DARF (Shift+clique seleciona um intervalo)'} className="inline-flex">
                                                    <input
                                                        type="checkbox"
                                                        className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                                                        checked={!motivoSelecao && selectedIds.has(r.id)}
                                                        disabled={!!motivoSelecao}
                                                        onChange={e => handleRowCheck(r.id, selectableIndexById.get(r.id) ?? 0, (e.nativeEvent as MouseEvent).shiftKey)}
                                                    />
                                                </span>
                                            </td>
                                            {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                                <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                    {renderTributoCell(key, r, isVencido, abrirDarf, nomeOrg)}
                                                </td>
                                            ))}
                                            {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                            <td aria-hidden="true" className="border-r border-gray-100"></td>
                                            {tableColumns.visibleColumns.includes('actions') && (
                                            <td className="px-6 py-2.5 last:border-r-0">
                                                <div className="flex items-center gap-1.5">
                                                    {/* Pagar, dar baixa e estornar moram em Contas a Pagar (um só lugar para
                                                        pagar): daqui só se abre o título lá. */}
                                                    {!isCancelado && (
                                                        <span title={motivoForaCP ?? undefined} className="inline-flex">
                                                            <button
                                                                onClick={() => navigateToFocus('contas-a-pagar', r.id, 'CONTA_PAGAR')}
                                                                disabled={!!motivoForaCP}
                                                                className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-[6px] transition-all whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-blue-600"
                                                                title={motivoForaCP ? undefined
                                                                    : isPago ? 'Abrir em Contas a Pagar (recibo e estorno da baixa)'
                                                                    : isRetido ? 'Abrir em Contas a Pagar'
                                                                    : 'Abrir em Contas a Pagar para dar baixa'}
                                                            >
                                                                Ver em Contas a Pagar
                                                            </button>
                                                        </span>
                                                    )}
                                                    {!isPago && !isRetido && (
                                                        <span title={motivoDarf ?? undefined} className="inline-flex">
                                                            <select
                                                                value={r.business_status}
                                                                disabled={changingStatus === r.id || !!motivoDarf}
                                                                onChange={e => handleChangeStatus(r.id, e.target.value)}
                                                                className="text-sm font-normal border border-gray-200 rounded-[6px] px-2 py-1 bg-white focus:outline-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                                                            >
                                                                {(['PREVISTO','CANCELADO'] as const).map(s => (
                                                                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                                                                ))}
                                                            </select>
                                                        </span>
                                                    )}
                                                    {isManual && (
                                                        <>
                                                            <span title={motivoDarf ?? undefined} className="inline-flex">
                                                                <ActionIconButton
                                                                    kind="edit"
                                                                    title="Editar tributo"
                                                                    disabled={!!motivoDarf}
                                                                    onClick={() => setEditando(r)}
                                                                />
                                                            </span>
                                                            <span title={motivoDarf ?? undefined} className="inline-flex">
                                                                <ActionIconButton
                                                                    kind="delete"
                                                                    title="Excluir tributo"
                                                                    disabled={!!motivoDarf}
                                                                    onClick={() => handleDelete(r)}
                                                                />
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        </div>
                    )}

                    {!loading && sorted.length > 0 && (
                        <div className="px-4 py-2 border-t border-gray-100 text-xs text-gray-400">
                            {sorted.length} tributo{sorted.length !== 1 ? 's' : ''}
                        </div>
                    )}
                </div>
            </div>
            )}

            {/* Barra de lote (§10) — só "Agrupar em DARF": pagar é em Contas a Pagar. */}
            {activeView !== 'darfs' && selecionados.length > 0 && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-900/20">
                    <span className="flex-1 text-sm font-bold whitespace-nowrap">
                        {selecionados.length} selecionado{selecionados.length !== 1 ? 's' : ''}
                        <span className="ml-2 font-normal opacity-75">· {fmt(validacaoDarf.total)}</span>
                    </span>
                    <span title={validacaoDarf.motivo ?? (selecionados.length === 1 ? 'Com 1 tributo, o DARF precisa de multa ou juros' : undefined)} className="inline-flex">
                        <button
                            onClick={() => setDarfSheetAberto(true)}
                            disabled={!validacaoDarf.ok}
                            className="flex items-center gap-1.5 px-3 py-2 bg-white text-blue-700 rounded-xl text-sm font-semibold hover:bg-blue-50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                        >
                            <Layers className="w-3.5 h-3.5" />
                            Agrupar em DARF
                        </button>
                    </span>
                    <button
                        onClick={() => setSelectedIds(new Set())}
                        className="flex items-center gap-2 px-3 py-2 bg-blue-500 rounded-xl font-bold text-sm hover:bg-blue-400 transition-colors"
                    >
                        <X className="w-3.5 h-3.5" />
                        Desmarcar
                    </button>
                </div>
            )}

            {darfSheetAberto && validacaoDarf.ok && validacaoDarf.orgId && (
                <DarfSheet
                    open
                    organizationId={validacaoDarf.orgId}
                    organizacaoNome={effectiveOrgId ? null : nomeDaOrganizacao(validacaoDarf.orgId)}
                    tributos={selecionados}
                    onClose={() => setDarfSheetAberto(false)}
                    onSaved={({ darfId, dueDate, mensagem }) => {
                        aplicarDarfCriado(darfId, dueDate, selecionados.map(r => r.id));
                        setDarfSheetAberto(false);
                        notify(mensagem);
                    }}
                />
            )}

            {/* Modals */}
            {showNovo && novoOrgId && (
                <NovoLancamentoModal
                    organizationId={novoOrgId}
                    onSave={() => { setShowNovo(false); load(); }}
                    onClose={() => { setShowNovo(false); setNovoOrgId(null); }}
                />
            )}
            {/* Editar: a organização sai do próprio tributo aberto. */}
            {editando && (
                <NovoLancamentoModal
                    organizationId={editando.organization_id || effectiveOrgId || ''}
                    tributo={editando}
                    onSave={() => { setEditando(null); load(); }}
                    onClose={() => setEditando(null)}
                />
            )}

            {/* Toast de Notificação — §13 */}
            {notification && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {notification.message}
                </div>
            )}

            {orgTargetModal}
        </div>
    );
}
