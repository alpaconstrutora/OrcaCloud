import { useApagarAviso } from '../hooks/useApagarAviso';
import MoneyCentsInput from './ui/MoneyCentsInput';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle, Check, ChevronDown, ChevronUp,
    Loader2, Plus, RefreshCw, Search, TrendingUp, X, Filter,
    FileText, QrCode, Copy, ExternalLink, DollarSign, AlertTriangle, MoveHorizontal, Undo2, Receipt, Download,
} from 'lucide-react';
import { receivableService, filtrarRecebiveis, aplicarStatusLocal } from '../services/receivableService';
import { clientChargeService } from '../services/clientChargeService';
import { asaasConfigService } from '../services/asaasConfigService';
import { clientService } from '../services/clientService';
import { financialRegistryService } from '../services/financialRegistryService';
import { financialReceiptService, type ReciboAtivo } from '../services/financialReceiptService';
import BaixaRecebivelSheet, { type DadosDaBaixa, tituloDeRecebivel } from './financeiro/BaixaRecebivelSheet';
import { mensagemResultadoBaixa } from '../utils/baixaRecebivel';
import { numeroRecibo } from '../utils/reciboRecebimento';
import { agruparRecebiveis, OPCOES_AGRUPAR_RECEBIVEL, type CampoAgruparRecebivel } from '../utils/recebivelGrupos';
import { linhasDaTela, MESES } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';
import { useOrgContext, useOrgWriteTarget } from '../hooks/useOrgContext';
import { useStore } from '../store/useStore';
import type { ClientCharge, BillingType } from '../services/clientChargeService';
import type { Receivable, ReceivableEffectiveStatus, InadimplenciaFaixa } from '../types/financial';
import type { Organization, CostCenter } from '../types';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { FilterFieldConfig, useAdvancedFilters, AdvancedFilterPanel, applyFilterRules, distinctOptions } from './ui/FilterUtils';
import { formatMoney as fmt, formatDateBR as fmtDate } from './ui/Format';
import { KpiCard } from './ui/KpiCard';
import { useConfirm } from './ui/confirm';
import ActionIconButton from './ui/ActionIconButton';
import QrPixCobranca from './financeiro/QrPixCobranca';

// ─── helpers ────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
    PREVISTO:    'Previsto',
    EMITIDO:     'Emitido',
    ENVIADO:     'Enviado',
    RECEBIDO:    'Recebido',
    PARCIAL:     'Parcial',
    VENCIDO:     'Vencido',
    RENEGOCIADO: 'Renegociado',
    CANCELADO:   'Cancelado',
};

// Padrão guia seção 8 — texto simples, sem pílula
const STATUS_TEXT_COLORS: Record<string, string> = {
    PREVISTO:    'text-gray-600',
    EMITIDO:     'text-blue-700',
    ENVIADO:     'text-purple-700',
    RECEBIDO:    'text-green-700',
    PARCIAL:     'text-orange-700',
    VENCIDO:     'text-red-600',
    RENEGOCIADO: 'text-yellow-700',
    CANCELADO:   'text-gray-400',
};

const RECEBER_COLUMNS: ColumnConfig[] = [
    { key: 'party_name', label: 'Cliente / Parte', sortable: true },
    { key: 'description', label: 'Descrição', sortable: true },
    // Derivado do contrato de origem (receivableService.enrichWithEmpreendimento),
    // não é coluna de vw_receivables. Antes de Obra: Empreendimento → Obra.
    { key: 'empreendimento_name', label: 'Empreendimento', sortable: true },
    { key: 'project_name', label: 'Obra', sortable: true },
    { key: 'due_date', label: 'Vencimento', sortable: true },
    { key: 'amount', label: 'Valor bruto', sortable: true },
    // Tributos gerados sobre a parcela (PIS/COFINS/INSS, campo computado
    // tributos_da_parcela) e o líquido = Valor bruto − Tributos. Resolvidos depois
    // da lista (receivableService.resolveTributos); "—" enquanto não chegam.
    { key: 'tributos', label: 'Tributos', sortable: true },
    { key: 'valor_liquido', label: 'Valor líquido', sortable: true },
    // Valor a receber ≠ líquido: é o que o CLIENTE paga = bruto − só os tributos
    // que ele retém (negociação › aba Financeiro). Sem retenção = o bruto inteiro.
    // Campo computado valor_esperado — o mesmo valor que a conciliação confere.
    { key: 'valor_a_receber', label: 'Valor a receber', sortable: true },
    // Recibo ANTES de Status, de propósito: a tabela é mais larga que a tela e
    // a coluna Ações fica fora da área visível — o ícone de recibo ali passava
    // despercebido (26/09/2026). Depois de Status ainda terminava em 1655px
    // numa tela de 1600 (medido com Playwright); aqui cabe inteira.
    // Ordena pelo número do recibo.
    { key: 'recibo', label: 'Recibo', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
    // Duas dimensões DIFERENTES (ver migration 20270822000013): Centro de
    // Custo é cost_centers_v2, Plano de Contas é plano_de_contas. Resolvidas
    // no client — vw_receivables só expõe os UUIDs.
    { key: 'cost_center_name', label: 'Centro de Custo', sortable: true },
    { key: 'plano_de_contas_name', label: 'Plano de Contas', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica de fora de propósito: é coluna
// estrutural fixa (não aparece no ColumnConfigButton, sempre por último após o
// espaçador) — ver bloco dedicado no thead/tbody.
const RECEBER_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    party_name: { label: 'Cliente / Parte', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    description: { label: 'Descrição', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    empreendimento_name: { label: 'Empreendimento', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    project_name: { label: 'Obra', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    due_date: { label: 'Vencimento', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    amount: { label: 'Valor bruto', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    tributos: { label: 'Tributos', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    valor_liquido: { label: 'Valor líquido', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    valor_a_receber: { label: 'Valor a receber', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    status: { label: 'Status', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    recibo: { label: 'Recibo', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    cost_center_name: { label: 'Centro de Custo', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
    plano_de_contas_name: { label: 'Plano de Contas', className: 'px-6 py-2 text-left whitespace-nowrap border-r border-gray-100 relative overflow-hidden' },
};

const DEFAULT_COL_WIDTHS: Record<string, number> = {
    party_name: 200, description: 220, empreendimento_name: 180, project_name: 160, due_date: 150, amount: 140, tributos: 130, valor_liquido: 150, valor_a_receber: 150, status: 150, recibo: 130,
    cost_center_name: 180, plano_de_contas_name: 180, actions: 260,
};

// F6.3 (rollout do Filtro Avançado — ver PLANO_MODULO_TABELAS.md). Roda client-side
// por cima de `rowsFiltrados` (período vem do servidor; busca e status, de memória).
// Cliente/Parte, Empreendimento, Obra, CC e Plano são LISTA COM BUSCA (guia §5.5):
// parte/empreendimento/obra vêm como texto da view (sem cadastro carregado aqui) →
// valores distintos das linhas BASE (`rows`, antes de busca/status); CC e Plano, dos
// catálogos que a tela já carrega para resolver o nome da célula.
function buildAdvancedFilterFields(
    rows: Receivable[],
    costCenters: { name: string }[],
    planoContas: { name: string }[],
): FilterFieldConfig[] {
    const dasLinhas = (key: string) => distinctOptions(rows, r => getAdvancedFilterValue(r, key));
    return [
        { key: 'party_name', label: 'Cliente / Parte', type: 'text', options: dasLinhas('party_name') },
        { key: 'description', label: 'Descrição', type: 'text' },
        { key: 'empreendimento_name', label: 'Empreendimento', type: 'text', options: dasLinhas('empreendimento_name') },
        { key: 'project_name', label: 'Obra', type: 'text', options: dasLinhas('project_name') },
        { key: 'amount', label: 'Valor bruto', type: 'number' },
        { key: 'tributos', label: 'Tributos', type: 'number' },
        { key: 'valor_liquido', label: 'Valor líquido', type: 'number' },
        { key: 'valor_a_receber', label: 'Valor a receber', type: 'number' },
        { key: 'due_date', label: 'Vencimento', type: 'date' },
        { key: 'status', label: 'Status', type: 'select', options: Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })) },
        { key: 'cost_center_name', label: 'Centro de Custo', type: 'text', options: distinctOptions(costCenters, c => c.name) },
        { key: 'plano_de_contas_name', label: 'Plano de Contas', type: 'text', options: distinctOptions(planoContas, c => c.name) },
    ];
}

function getAdvancedFilterValue(r: Receivable, key: string): unknown {
    switch (key) {
        case 'party_name': return r.party_name ?? '';
        case 'description': return r.description ?? '';
        case 'empreendimento_name': return r.empreendimento_name ?? '';
        case 'project_name': return r.project_name ?? '';
        case 'amount': return r.amount ?? null;
        case 'tributos': return r.tributos ?? null;
        case 'valor_liquido': return valorLiquido(r);
        case 'valor_a_receber': return r.valor_a_receber ?? null;
        case 'due_date': return r.due_date ?? null;
        case 'status': return r.effective_status;
        case 'cost_center_name': return r.cost_center_name ?? '';
        case 'plano_de_contas_name': return r.plano_de_contas_name ?? '';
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

/** Valor − tributos da parcela. `null` enquanto os tributos não chegaram. */
function valorLiquido(r: Receivable): number | null {
    return r.tributos === undefined ? null : (r.amount ?? 0) - r.tributos;
}

/** Item de `rowsWithNames` — Receivable + os 2 nomes resolvidos no client (a
 *  view só traz os UUIDs, ver comentário perto de `rowsWithNames`). */
type ReceberRow = Receivable & { cost_center_name: string; plano_de_contas_name: string };

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna. Estilo por coluna (truncate/
// whitespace-nowrap/cor) que antes vivia na className do <td> agora vai no <span>
// interno, porque o <td> em si virou uniforme (mesmo padrão de ClientList.tsx).
// SEM `max-w-*` no span: a largura já é a do <col> (table-layout fixed) — o
// max-w mantinha o texto cortado mesmo depois de o usuário alargar a coluna ou
// clicar em "ajustar ao conteúdo" (14/09/2026). Célula cortada leva `title`.
function renderReceberCell(key: string, r: ReceberRow): React.ReactNode {
    switch (key) {
        case 'party_name':
            return r.party_name != null
                ? <span className="block text-sm font-normal text-gray-700 truncate" title={r.party_name}>{r.party_name}</span>
                : <span className="text-sm text-gray-400 italic">—</span>;
        case 'description':
            return <span className="block text-sm font-normal text-gray-700 truncate" title={r.description ?? undefined}>{r.description ?? '—'}</span>;
        case 'empreendimento_name':
            return r.empreendimento_name
                ? <span className="block text-sm font-normal text-gray-700 truncate" title={r.empreendimento_name}>{r.empreendimento_name}</span>
                : <span className="text-sm text-gray-400 italic">—</span>;
        case 'project_name':
            return <span className="block text-sm font-normal text-gray-700 truncate" title={r.project_name ?? undefined}>{r.project_name ?? '—'}</span>;
        case 'due_date': {
            const isVencido = r.effective_status === 'VENCIDO';
            return <span className={`text-sm font-normal whitespace-nowrap ${isVencido ? 'text-red-600' : 'text-gray-600'}`}>{fmtDate(r.due_date)}</span>;
        }
        case 'amount':
            return <span className="text-sm font-medium text-gray-800 whitespace-nowrap">{fmt(r.amount)}</span>;
        case 'tributos':
            return r.tributos === undefined
                ? <span className="text-sm text-gray-400 italic">—</span>
                : <span className="text-sm font-medium text-gray-800 whitespace-nowrap">{fmt(r.tributos)}</span>;
        case 'valor_a_receber':
            return r.valor_a_receber === undefined
                ? <span className="text-sm text-gray-400 italic">—</span>
                : <span className="text-sm font-medium text-gray-800 whitespace-nowrap">{fmt(r.valor_a_receber)}</span>;
        case 'valor_liquido': {
            const liquido = valorLiquido(r);
            return liquido === null
                ? <span className="text-sm text-gray-400 italic">—</span>
                : <span className="text-sm font-medium text-gray-800 whitespace-nowrap">{fmt(liquido)}</span>;
        }
        case 'status':
            return <StatusBadge status={r.effective_status} />;
        case 'cost_center_name':
            return <span className="block text-sm font-normal text-gray-700 truncate" title={r.cost_center_name || undefined}>{r.cost_center_name || '—'}</span>;
        case 'plano_de_contas_name':
            return <span className="block text-sm font-normal text-gray-700 truncate" title={r.plano_de_contas_name || undefined}>{r.plano_de_contas_name || '—'}</span>;
        default:
            return null;
    }
}

// ─── types ──────────────────────────────────────────────────

type StatusFilter = 'all' | ReceivableEffectiveStatus;

// ─── NovoLancamentoModal ─────────────────────────────────────

interface NovoModalProps {
    organizationId: string;
    /** Presente = modo edição (só lançamento manual chega aqui). Ausente = criação. */
    receivable?: Receivable;
    onSave: () => void;
    onClose: () => void;
}
function NovoLancamentoModal({ organizationId, receivable, onSave, onClose }: NovoModalProps) {
    const isEdit = !!receivable;
    const [form, setForm] = useState({
        party_name:  receivable?.party_name ?? '',
        description: receivable?.description ?? '',
        amount:      receivable ? String(receivable.amount ?? '') : '',
        due_date:    receivable?.due_date ?? today(),
        category:    receivable?.category ?? '',
    });
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [clients, setClients] = useState<{ id: string; name: string }[]>([]);

    useEffect(() => {
        let active = true;
        clientService.listClients(organizationId)
            .then(list => {
                if (active) {
                    setClients(
                        (list || [])
                            .filter((c: any) => c?.name)
                            .map((c: any) => ({ id: c.id, name: c.name })),
                    );
                }
            })
            .catch(() => { /* lista de clientes é opcional; campo aceita texto livre */ });
        return () => { active = false; };
    }, [organizationId]);

    async function handleSave() {
        if (!form.amount || !form.due_date || !form.description) {
            setErr('Preencha descrição, valor e vencimento.'); return;
        }
        setSaving(true);
        setErr(null);
        try {
            const matched = form.party_name
                ? clients.find(c => c.name.trim().toLowerCase() === form.party_name.trim().toLowerCase())
                : undefined;
            const amount = parseFloat(form.amount.replace(',', '.'));
            if (isEdit) {
                await receivableService.update(receivable!.id, {
                    due_date:    form.due_date,
                    amount,
                    description: form.description,
                    // null (não undefined) para de fato limpar no banco quando o
                    // usuário apaga o campo — undefined seria ignorado pelo update.
                    party_id:    matched?.id ?? null,
                    party_name:  form.party_name || null,
                    category:    form.category || null,
                });
            } else {
                await receivableService.create(organizationId, {
                    due_date:    form.due_date,
                    amount,
                    description: form.description,
                    party_id:    matched?.id,
                    party_name:  form.party_name || undefined,
                    party_type:  'CLIENT',
                    category:    form.category || undefined,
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
                    <h2 className="font-black text-slate-800 text-lg">{isEdit ? 'Editar recebível' : 'Novo recebível'}</h2>
                    <button onClick={onClose} className="p-1.5 pointer-coarse:p-2 hover:bg-gray-100 rounded-lg transition-colors">
                        <X className="w-4 h-4 text-gray-500" />
                    </button>
                </div>
                <div className="p-6 space-y-4">
                    {err && <p className="text-xs text-red-600 font-semibold bg-red-50 rounded-lg p-3">{err}</p>}
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Cliente / Parte</label>
                        <input
                            type="text"
                            list="contas-receber-clientes"
                            placeholder={clients.length ? 'Selecione ou digite o cliente' : 'Nome do cliente'}
                            value={form.party_name}
                            onChange={e => setForm(f => ({ ...f, party_name: e.target.value }))}
                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                        />
                        <datalist id="contas-receber-clientes">
                            {clients.map(c => <option key={c.id} value={c.name} />)}
                        </datalist>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Descrição *</label>
                        <input
                            type="text"
                            placeholder="Descrição do recebível"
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
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Categoria</label>
                        <input
                            type="text"
                            placeholder="Ex: Medição, Parcela, Locação..."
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

// ─── EmitirCobrancaModal ─────────────────────────────────────

interface EmitModalProps {
    organizationId: string;
    receivable: Receivable;
    existing?: ClientCharge;
    onDone: () => void;
    onClose: () => void;
}
function EmitirCobrancaModal({ organizationId, receivable, existing, onDone, onClose }: EmitModalProps) {
    const [billingType, setBillingType] = useState<BillingType>(existing?.billing_type ?? 'BOLETO');
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [result, setResult] = useState<ClientCharge | null>(existing ?? null);
    const [copied, setCopied] = useState(false);

    // Edição p/ "cancelar e reemitir" (corrige dados antes de gerar novo boleto)
    const [editMode, setEditMode] = useState(false);
    const [editAmount, setEditAmount] = useState(String(receivable.amount ?? ''));
    const [editDue, setEditDue] = useState(receivable.due_date ?? today());
    const [editDesc, setEditDesc] = useState(receivable.description ?? '');

    // Multa/juros/desconto — pré-carregados da config da org, ajustáveis por cobrança
    const [fine, setFine] = useState('2');
    const [interest, setInterest] = useState('1');
    const [discount, setDiscount] = useState('0');
    const [discountDays, setDiscountDays] = useState('0');
    const [saveDefault, setSaveDefault] = useState(false);

    useEffect(() => {
        if (existing) return; // já emitida: não precisa de config
        asaasConfigService.get(organizationId)
            .then(cfg => {
                setFine(String(cfg.fine_percent));
                setInterest(String(cfg.interest_percent_month));
                setDiscount(String(cfg.discount_percent));
                setDiscountDays(String(cfg.discount_days));
            })
            .catch(() => { /* usa os defaults dos useState */ });
    }, [organizationId, existing]);

    function chargesPayload() {
        return {
            fine_percent:           parseFloat(fine.replace(',', '.')) || 0,
            interest_percent_month: parseFloat(interest.replace(',', '.')) || 0,
            discount_percent:       parseFloat(discount.replace(',', '.')) || 0,
            discount_days:          parseInt(discountDays) || 0,
        };
    }

    async function persistDefaultIfNeeded(p: ReturnType<typeof chargesPayload>) {
        if (!saveDefault) return;
        await asaasConfigService.save({
            organization_id: organizationId,
            fine_percent: p.fine_percent,
            interest_percent_month: p.interest_percent_month,
            discount_percent: p.discount_percent,
            discount_days: p.discount_days,
        }).catch(() => { /* não bloqueia a emissão */ });
    }

    async function handleEmit() {
        setLoading(true);
        setErr(null);
        try {
            const p = chargesPayload();
            await persistDefaultIfNeeded(p);
            const res = await clientChargeService.emit(organizationId, receivable.id, billingType, p);
            setResult(res.charge);
            onDone();
        } catch (e) {
            setErr(e instanceof Error ? e.message : 'Erro ao emitir cobrança');
        } finally {
            setLoading(false);
        }
    }

    async function handleReemit() {
        const amountNum = parseFloat(editAmount.replace(',', '.'));
        if (!amountNum || amountNum <= 0 || !editDue) {
            setErr('Informe valor e vencimento válidos.'); return;
        }
        setLoading(true);
        setErr(null);
        try {
            // 1. Cancela o boleto atual no Asaas e reverte para PREVISTO
            await clientChargeService.cancel(organizationId, receivable.id);
            // 2. Corrige os dados do recebível
            await receivableService.update(receivable.id, {
                amount:      amountNum,
                due_date:    editDue,
                description: editDesc || undefined,
            });
            // 3. Emite novo boleto com os dados corrigidos
            const res = await clientChargeService.emit(organizationId, receivable.id, billingType, chargesPayload());
            setResult(res.charge);
            setEditMode(false);
            onDone();
        } catch (e) {
            setErr(e instanceof Error ? e.message : 'Erro ao reemitir cobrança');
        } finally {
            setLoading(false);
        }
    }

    function copyPix() {
        if (!result?.pix_payload) return;
        navigator.clipboard.writeText(result.pix_payload);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                    <h2 className="font-black text-slate-800 text-lg">Emitir Cobrança</h2>
                    <button onClick={onClose} className="p-1.5 pointer-coarse:p-2 hover:bg-gray-100 rounded-lg transition-colors">
                        <X className="w-4 h-4 text-gray-500" />
                    </button>
                </div>
                <div className="p-6 space-y-4">
                    <div className="bg-gray-50 rounded-xl p-3 space-y-1">
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Cliente</span>
                            <span className="font-bold text-gray-800">{receivable.party_name ?? '—'}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Valor</span>
                            <span className="font-black text-gray-900">{fmt(receivable.amount)}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Vencimento</span>
                            <span className="font-mono text-gray-700">{fmtDate(receivable.due_date)}</span>
                        </div>
                    </div>

                    {!result && (
                        <>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-2">Forma de cobrança</label>
                                <div className="grid grid-cols-3 gap-2">
                                    {([
                                        { v: 'BOLETO' as BillingType, label: 'Boleto', icon: FileText },
                                        { v: 'PIX' as BillingType, label: 'PIX', icon: QrCode },
                                        { v: 'UNDEFINED' as BillingType, label: 'Boleto+PIX', icon: Check },
                                    ]).map(opt => (
                                        <button
                                            key={opt.v}
                                            onClick={() => setBillingType(opt.v)}
                                            className={`flex flex-col items-center gap-1 py-3 rounded-xl border text-button font-bold transition-all ${
                                                billingType === opt.v
                                                    ? 'border-green-500 bg-green-50 text-green-700'
                                                    : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                                            }`}
                                        >
                                            <opt.icon className="w-4 h-4" />
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Multa, juros e desconto */}
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-2">Encargos por atraso</label>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <span className="text-xs text-gray-400 font-bold">Multa (%)</span>
                                        <input type="number" min={0} step="0.1" value={fine}
                                            onChange={e => setFine(e.target.value)}
                                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-white enabled:hover:border-gray-400" />
                                    </div>
                                    <div>
                                        <span className="text-xs text-gray-400 font-bold">Juros ao mês (%)</span>
                                        <input type="number" min={0} step="0.1" value={interest}
                                            onChange={e => setInterest(e.target.value)}
                                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-white enabled:hover:border-gray-400" />
                                    </div>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-2">Desconto p/ pagamento antecipado</label>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <span className="text-xs text-gray-400 font-bold">Desconto (%)</span>
                                        <input type="number" min={0} step="0.1" value={discount}
                                            onChange={e => setDiscount(e.target.value)}
                                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-white enabled:hover:border-gray-400" />
                                    </div>
                                    <div>
                                        <span className="text-xs text-gray-400 font-bold">Até (dias antes)</span>
                                        <input type="number" min={0} step="1" value={discountDays}
                                            onChange={e => setDiscountDays(e.target.value)}
                                            className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-white enabled:hover:border-gray-400" />
                                    </div>
                                </div>
                            </div>
                            <label className="flex items-center gap-2 text-form-label text-gray-600 font-semibold cursor-pointer">
                                <input type="checkbox" checked={saveDefault} onChange={e => setSaveDefault(e.target.checked)}
                                    className="rounded border-gray-300 text-green-600 focus:ring-green-500" />
                                Salvar como padrão da empresa
                            </label>

                            {err && <p className="text-xs text-red-600 font-semibold bg-red-50 rounded-lg p-3">{err}</p>}
                        </>
                    )}

                    {result && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2 text-green-700 text-sm font-bold">
                                <Check className="w-4 h-4" /> Cobrança emitida via Asaas
                            </div>
                            {result.bank_slip_url && (
                                <a href={result.bank_slip_url} target="_blank" rel="noreferrer"
                                    className="flex items-center justify-between px-4 py-3 bg-blue-50 hover:bg-blue-100 rounded-xl text-sm font-bold text-blue-700 transition-colors">
                                    <span className="flex items-center gap-2"><FileText className="w-4 h-4" /> Abrir boleto (PDF)</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                            )}
                            {result.invoice_url && (
                                <a href={result.invoice_url} target="_blank" rel="noreferrer"
                                    className="flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 rounded-xl text-sm font-bold text-gray-700 transition-colors">
                                    <span className="flex items-center gap-2"><ExternalLink className="w-4 h-4" /> Página de pagamento</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                            )}
                            {result.pix_payload && (
                                <QrPixCobranca chargeId={result.id} imagem={result.pix_qr_image} />
                            )}
                            {result.pix_payload && (
                                <button onClick={copyPix}
                                    className="w-full flex items-center justify-between px-4 py-3 bg-emerald-50 hover:bg-emerald-100 rounded-xl text-sm font-bold text-emerald-700 transition-colors">
                                    <span className="flex items-center gap-2"><QrCode className="w-4 h-4" /> {copied ? 'Copiado!' : 'Copiar PIX copia-e-cola'}</span>
                                    <Copy className="w-3.5 h-3.5" />
                                </button>
                            )}

                            {/* Cancelar e reemitir */}
                            <div className="border-t border-gray-100 pt-3 mt-1">
                                {!editMode ? (
                                    <button
                                        onClick={() => { setErr(null); setEditMode(true); }}
                                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-amber-200 bg-amber-50 hover:bg-amber-100 rounded-xl text-sm font-bold text-amber-700 transition-colors"
                                    >
                                        <RefreshCw className="w-4 h-4" /> Editar e reemitir boleto
                                    </button>
                                ) : (
                                    <div className="space-y-3">
                                        <p className="text-xs text-amber-700 font-semibold bg-amber-50 rounded-lg p-2.5 leading-snug">
                                            O boleto atual será <b>cancelado no Asaas</b> e um novo será emitido com os dados corrigidos.
                                        </p>
                                        {err && <p className="text-xs text-red-600 font-semibold bg-red-50 rounded-lg p-3">{err}</p>}
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-1">Valor (R$)</label>
                                                <MoneyCentsInput
                                                    value={editAmount}
                                                    onChange={v => setEditAmount(v)}
                                                    className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white enabled:hover:border-gray-400"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-1">Vencimento</label>
                                                <input
                                                    type="date"
                                                    value={editDue}
                                                    onChange={e => setEditDue(e.target.value)}
                                                    className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white enabled:hover:border-gray-400"
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-500 mb-1">Descrição</label>
                                            <input
                                                type="text"
                                                value={editDesc}
                                                onChange={e => setEditDesc(e.target.value)}
                                                className="w-full border border-gray-300 rounded-[6px] px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white enabled:hover:border-gray-400"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-500 mb-1">Forma de cobrança</label>
                                            <div className="grid grid-cols-3 gap-2">
                                                {([
                                                    { v: 'BOLETO' as BillingType, label: 'Boleto', icon: FileText },
                                                    { v: 'PIX' as BillingType, label: 'PIX', icon: QrCode },
                                                    { v: 'UNDEFINED' as BillingType, label: 'Boleto+PIX', icon: Check },
                                                ]).map(opt => (
                                                    <button
                                                        key={opt.v}
                                                        onClick={() => setBillingType(opt.v)}
                                                        className={`flex flex-col items-center gap-1 py-2.5 rounded-xl border text-form-label font-bold transition-all ${
                                                            billingType === opt.v
                                                                ? 'border-amber-500 bg-amber-50 text-amber-700'
                                                                : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                                                        }`}
                                                    >
                                                        <opt.icon className="w-4 h-4" />
                                                        {opt.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => setEditMode(false)}
                                                disabled={loading}
                                                className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors"
                                            >
                                                Voltar
                                            </button>
                                            <button
                                                onClick={handleReemit}
                                                disabled={loading}
                                                className="flex-1 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-sm font-black transition-colors flex items-center justify-center gap-2"
                                            >
                                                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                                Cancelar e reemitir
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
                <div className="flex gap-3 px-6 pb-6">
                    <button onClick={onClose} className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors">
                        {result ? 'Fechar' : 'Cancelar'}
                    </button>
                    {!result && (
                        <button
                            onClick={handleEmit}
                            disabled={loading}
                            className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl text-sm font-black transition-colors flex items-center justify-center gap-2"
                        >
                            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                            Emitir
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── main ────────────────────────────────────────────────────

interface Props {
    organizationId?: string;
    organizations?: Organization[];
}

export default function ContasReceberManager({ organizationId, organizations }: Props) {
    const [rows, setRows]         = useState<Receivable[]>([]);
    const [inadimplencia, setInad] = useState<InadimplenciaFaixa[]>([]);
    const [loading, setLoading]   = useState(true);
    const [error, setError]       = useState<string | null>(null);

    // F2: filtros + ordenação sobrevivem a navegação/reload.
    const [search, setSearch]           = usePersistedState('contasReceberManagerFilters:search', '');
    const [statusFilter, setStatusFilter] = usePersistedState<StatusFilter>('contasReceberManagerFilters:status', 'all');
    const [dueFrom, setDueFrom]         = usePersistedState('contasReceberManagerFilters:dueFrom', '');
    const [dueTo, setDueTo]             = usePersistedState('contasReceberManagerFilters:dueTo', '');
    // Competência mensal (vencimento) — atalho de 1 campo para o range dueFrom/dueTo;
    // os dois ficam mutuamente exclusivos (mesmo padrão de BankReconciliation.tsx).
    const [competencia, setCompetencia] = usePersistedState('contasReceberManagerFilters:competencia', '');
    // Ano e Mês do vencimento — independentes ENTRE SI (15/10/2026, mesmo recurso de
    // Boletos a Pagar): só o ano = o ano inteiro; só o mês = aquele mês em todos os anos;
    // os dois = aquele mês daquele ano. Somam-se aos filtros acima (não substituem).
    const [vencAno, setVencAno] = usePersistedState('contasReceberManagerFilters:vencAno', '');
    const [vencMes, setVencMes] = usePersistedState('contasReceberManagerFilters:vencMes', '');
    const [showFilters, setShowFilters]  = useState(false);
    const [showInad, setShowInad]        = useState(false);
    // Âncora do Shift+clique (§10.1) — aqui em cima porque o "Agrupar" a zera
    // quando as linhas mudam de lugar.
    const [lastCheckedIndex, setLastCheckedIndex] = useState<number | null>(null);
    const zerarAncora = useCallback(() => setLastCheckedIndex(null), []);
    // "Agrupar" — guia de UI §6.12 (peças compartilhadas com o resto do Financeiro).
    const agrupamento = useAgrupamento<Exclude<CampoAgruparRecebivel, 'none'>>('contasReceberManagerFilters:groupBy', zerarAncora);
    const { campo: groupBy, direcao: direcaoGrupos, agrupando, recolhidos: gruposRecolhidos } = agrupamento;
    // storageKey explícito — antes usava o default 'tableColumns' e colidia com
    // qualquer outro componente que também não passasse a chave.
    const tableColumns = useTableColumns(RECEBER_COLUMNS, 'contasReceberManagerColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'contasReceberManagerColWidths');

    // Toast de Notificação — Seção 13 do guia
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    const confirm = useConfirm();
    const [showNovo, setShowNovo]         = useState(false);
    const [editando, setEditando]         = useState<Receivable | null>(null);
    const [changingStatus, setChangingStatus] = useState<string | null>(null);
    const [charges, setCharges]           = useState<Record<string, ClientCharge>>({});
    const [emitindo, setEmitindo]         = useState<Receivable | null>(null);
    const [selectedIds, setSelectedIds]   = useState<Set<string>>(new Set());
    // Painel de baixa (1 título ou lote) e recibos numerados — ver
    // docs/planos/2026-09-26-contas-receber-recibo-na-baixa.md
    const [baixando, setBaixando]         = useState<Receivable[] | null>(null);
    const [baixaProgresso, setBaixaProgresso] = useState<string | null>(null);
    const [recibos, setRecibos]           = useState<Map<string, ReciboAtivo>>(new Map());
    const [gerandoRecibo, setGerandoRecibo] = useState<string | null>(null);

    // Deep-link (aviso "recibo disponível", pagamento próximo/em atraso): o
    // clique na notificação chega aqui como viewFocus CONTA_RECEBER com o id do
    // título. Mesmo contrato de ContasPagarManager (CONTA_PAGAR).
    const viewFocus = useStore(s => s.viewFocus);
    const setViewFocus = useStore(s => s.setViewFocus);
    const focusId = viewFocus?.source === 'CONTA_RECEBER' ? viewFocus.ref : undefined;
    // "Cobrar em Contas a Receber" da Central de Clientes: chega como viewFocus
    // VENCIDOS_DO_CLIENTE com o id do cliente (= `party_id` do título). Recorte
    // NÃO persistido: é a resposta àquele clique (mesmo contrato do #233).
    const recorteClientePedido = viewFocus?.source === 'VENCIDOS_DO_CLIENTE' ? viewFocus.ref : undefined;
    const [recorteCliente, setRecorteCliente] = useState<string | null>(null);
    const [destacado, setDestacado] = useState<string | null>(null);
    /** Quando o foco limpou o período, espera a recarga que isso dispara
     *  (valor = loadSeq no momento da limpeza) antes de concluir "não achei". */
    const focoAguardaCarga = useRef<number | null>(null);
    const focoLimpouFiltros = useRef(false);
    // Duas dimensões DIFERENTES (ver migration 20270822000013) — carregadas uma
    // vez por organização para resolver os UUIDs de vw_receivables em nome.
    const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
    const [planoContas, setPlanoContas] = useState<CostCenter[]>([]);

    // LEITURA: a organização vem do seletor do topo. `null` = "Todas as
    // organizações" — os services não aplicam `.eq('organization_id',…)` e a RLS
    // recorta. NUNCA `organizations[0]` (lia a org errada) nem guard que
    // bloqueia o carregamento (deixava a tela em branco).
    const { orgId: contextOrgId } = useOrgContext();
    const effectiveOrgId = organizationId || contextOrgId || null;

    // ESCRITA: novo lançamento é registro operacional → exige uma organização.
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    const [novoOrgId, setNovoOrgId] = useState<string | null>(null);

    const handleNovoLancamento = async () => {
        const target = await resolveWriteOrg('single');
        if (!target || target.kind !== 'org') return;
        setNovoOrgId(target.orgId);
        setShowNovo(true);
    };

    useEffect(() => {
        let ativo = true;
        Promise.all([
            financialRegistryService.listCostCenters(effectiveOrgId ?? undefined),
            financialRegistryService.listPlanoContas(effectiveOrgId ?? undefined),
        ])
            .then(([cc, pc]) => {
                if (!ativo) return;
                setCostCenters(cc);
                setPlanoContas(pc);
            })
            .catch(err => console.error('[ContasReceberManager] Erro ao carregar Centro de Custo / Plano de Contas:', err));
        return () => { ativo = false; };
    }, [effectiveOrgId]);

    const costCenterNameById = useMemo(() => new Map(costCenters.map(c => [c.id, c.name])), [costCenters]);
    const planoContasNameById = useMemo(() => new Map(planoContas.map(c => [c.id, c.name])), [planoContas]);
    // Campos do filtro avançado dependem das linhas e dos catálogos carregados (§5.5).
    const advancedFields = useMemo(() => buildAdvancedFilterFields(rows, costCenters, planoContas), [rows, costCenters, planoContas]);
    const advancedFilters = useAdvancedFilters(advancedFields, 'contasReceberManagerFilters:advanced');

    /** Contador de carga: resposta de um `load()` antigo que chega depois de um
     *  novo (troca rápida de organização/período) é descartada — inclusive a
     *  etapa de Empreendimento, que termina bem depois da lista. */
    const loadSeq = React.useRef(0);

    /**
     * Só organização e período vão ao servidor. Busca e status filtram em
     * memória (`rowsFiltrados`): até 18/09/2026 eram dependências daqui e cada
     * tecla digitada refazia as 8 requisições e trocava a tabela pelo spinner.
     *
     * A tabela aparece assim que `vw_receivables` responde; o Empreendimento
     * (cadeia contratos → negócios → unidades) preenche a coluna em seguida, sem
     * segurar a lista — antes ficava dentro do `list()` e a tela esperava por
     * ele (medido: ~330 ms a mais com RTT de 50 ms; segundos em rede lenta).
     */
    const load = useCallback(async () => {
        const seq = ++loadSeq.current;
        setLoading(true);
        setError(null);
        try {
            const [data, inad, chargeMap] = await Promise.all([
                receivableService.list(effectiveOrgId, { dueFrom: dueFrom || undefined, dueTo: dueTo || undefined }),
                receivableService.getInadimplencia(effectiveOrgId),
                clientChargeService.byTransaction(effectiveOrgId).catch(() => ({} as Record<string, ClientCharge>)),
            ]);
            if (seq !== loadSeq.current) return;
            setRows(data);
            setInad(inad.filter(f => f.count > 0));
            setCharges(chargeMap);
            setSelectedIds(new Set());
            setLoading(false);

            // Nº do recibo ativo de cada título recebido — só alimenta o
            // tooltip do botão Recibo; não segura a lista nem derruba a tela.
            const recebidos = data.filter(r => r.effective_status === 'RECEBIDO').map(r => r.id);
            financialReceiptService.listarAtivos(recebidos)
                .then(m => { if (seq === loadSeq.current) setRecibos(m); })
                .catch(err => console.error('[ContasReceberManager] Erro ao carregar recibos:', err));

            // Tributos por parcela — mesma regra: não segura a lista, e só a
            // coluna derivada é copiada por id (baixa/estorno no meio fica).
            receivableService.resolveTributos(data.map(r => r.id))
                .then(m => {
                    if (seq !== loadSeq.current || m.size === 0) return;
                    setRows(prev => prev.map(r => {
                        const t = m.get(r.id);
                        return t ? { ...r, tributos: t.tributos, valor_a_receber: t.valorAReceber } : r;
                    }));
                });

            const comEmpreendimento = await receivableService.resolveEmpreendimentos(data, effectiveOrgId);
            if (seq !== loadSeq.current) return;
            // Mudança local (baixa/estorno) entre a lista e o Empreendimento chegar
            // não pode ser desfeita: só a coluna derivada é copiada, por id.
            const empPorId = new Map(comEmpreendimento.map(r => [r.id, r]));
            setRows(prev => prev.map(r => {
                const e = empPorId.get(r.id);
                return e && e.empreendimento_id ? { ...r, empreendimento_id: e.empreendimento_id, empreendimento_name: e.empreendimento_name } : r;
            }));
        } catch (e) {
            if (seq !== loadSeq.current) return;
            setError(e instanceof Error ? e.message : 'Erro ao carregar');
            setLoading(false);
        }
    }, [effectiveOrgId, dueFrom, dueTo]);

    useEffect(() => { load(); }, [load]);

    /** KPI de inadimplência vem de RPC — reconsultado em silêncio (sem spinner)
     *  depois de uma mudança de status, já que a lista é atualizada em memória. */
    async function refreshInadimplencia() {
        try {
            const inad = await receivableService.getInadimplencia(effectiveOrgId);
            setInad(inad.filter(f => f.count > 0));
        } catch { /* KPI secundário — a lista já está certa */ }
    }

    /** §22 — aplica a mudança de status na linha local em vez de recarregar a
     *  tabela inteira. `null` (CANCELADO) tira a linha, como a view faria. */
    function aplicarStatusNaLista(ids: string[], novo: Parameters<typeof aplicarStatusLocal>[1]) {
        const alvo = new Set(ids);
        const hoje = today();
        setRows(prev => prev.flatMap(r => {
            if (!alvo.has(r.id)) return [r];
            const atualizado = aplicarStatusLocal(r, novo, hoje);
            return atualizado ? [atualizado] : [];
        }));
        setSelectedIds(prev => {
            if (![...prev].some(id => alvo.has(id))) return prev;
            const next = new Set(prev);
            alvo.forEach(id => next.delete(id));
            return next;
        });
        void refreshInadimplencia();
    }

    /** competência 'YYYY-MM' → { from: 'YYYY-MM-01', to: 'YYYY-MM-<último dia>' } */
    function competenciaToRange(comp: string): { from: string; to: string } {
        const [y, m] = comp.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        return { from: `${comp}-01`, to: `${comp}-${String(lastDay).padStart(2, '0')}` };
    }

    /** Competência e range manual (painel "Filtros") são mutuamente exclusivos —
     *  mesmo padrão de BankReconciliation.tsx: escolher a competência preenche
     *  dueFrom/dueTo; editar o range manual limpa a competência. */
    function handleCompetenciaChange(value: string) {
        setCompetencia(value);
        if (value) {
            const { from, to } = competenciaToRange(value);
            setDueFrom(from);
            setDueTo(to);
        } else {
            setDueFrom('');
            setDueTo('');
        }
    }
    function handleDueFromChange(value: string) { setDueFrom(value); setCompetencia(''); }
    function handleDueToChange(value: string) { setDueTo(value); setCompetencia(''); }
    function clearDueRange() { setDueFrom(''); setDueTo(''); setCompetencia(''); }

    /** Baixa abre o painel (data + forma + "emitir recibo"); a confirmação
     *  vem em `confirmarBaixa`. */
    function handleBaixa(receivable: Receivable) {
        setBaixando([receivable]);
    }

    const logoDaOrg = (orgId: string) => organizations?.find(o => o.id === orgId)?.logoUrl ?? null;

    function guardarReciboNaLista(txId: string, recibo: ReciboAtivo) {
        setRecibos(prev => new Map(prev).set(txId, recibo));
    }

    /**
     * Baixa (1 título ou lote) com os dados do painel e, se pedido, um recibo
     * por título. Sequencial: cada recibo é um download, e a numeração sai na
     * ordem da lista. Falha de recibo não desfaz a baixa — o título fica
     * recebido e o botão Recibo da linha emite depois.
     */
    async function confirmarBaixa(dados: DadosDaBaixa) {
        const alvos = baixando ?? [];
        const nomeDe = (r: Receivable) => r.party_name ?? r.description ?? r.id;
        const okIds: string[] = [];
        const falhasBaixa: string[] = [];
        const falhasRecibo: string[] = [];
        let emitidos = 0;
        let naoGuardados = 0;

        for (const [i, r] of alvos.entries()) {
            setBaixaProgresso(alvos.length > 1 ? `Baixando ${i + 1} de ${alvos.length}…` : null);
            try {
                await receivableService.darBaixa(r.id, {
                    paymentDate: dados.paymentDate, paymentType: dados.paymentType,
                    // Só existe com 1 título de valor variável (o painel não mostra o campo em lote).
                    valorPago: dados.valorPago ?? null,
                });
                okIds.push(r.id);
            } catch {
                falhasBaixa.push(nomeDe(r));
                continue;
            }
            if (!dados.emitirRecibo) continue;
            try {
                const { recibo, guardado } = await financialReceiptService.baixarPdf(r.id, { logoUrl: logoDaOrg(r.organization_id) });
                guardarReciboNaLista(r.id, recibo);
                emitidos++;
                if (!guardado) naoGuardados++;
            } catch (e) {
                console.error('[ContasReceberManager] Recibo não gerado:', e);
                falhasRecibo.push(nomeDe(r));
            }
        }

        setBaixaProgresso(null);
        if (okIds.length) aplicarStatusNaLista(okIds, 'RECEBIDO');
        // §22: parcela variável passou a valer o que foi recebido (só existe com 1 título).
        if (okIds.length === 1 && dados.valorPago) {
            const valor = dados.valorPago;
            setRows(prev => prev.map(r => (r.id === okIds[0] ? { ...r, amount: valor } : r)));
        }
        setBaixando(null);
        const { texto, erro } = mensagemResultadoBaixa({
            baixados: okIds.length, falhasBaixa, emitirRecibo: dados.emitirRecibo,
            recibos: emitidos, falhasRecibo, naoGuardados,
        });
        notify(texto, erro ? 'error' : 'success');
    }

    /** Célula da coluna Recibo: "Nº 000004" baixa o PDF guardado; "Emitir" no
     *  recebido sem recibo (baixado antes do recibo existir); "—" em aberto. */
    function renderReciboCell(r: Receivable): React.ReactNode {
        if (r.effective_status !== 'RECEBIDO') return <span className="text-sm text-gray-400">—</span>;
        if (gerandoRecibo === r.id) return <Loader2 className="w-4 h-4 animate-spin text-blue-600" />;
        const rec = recibos.get(r.id);
        return (
            <button
                type="button"
                onClick={() => handleRecibo(r)}
                title={rec ? `Baixar o recibo Nº ${numeroRecibo(rec.receipt_number)}` : 'Emitir o recibo deste recebimento'}
                className="inline-flex items-center gap-1.5 text-sm font-normal text-blue-600 hover:text-blue-800 hover:underline whitespace-nowrap pointer-coarse:py-1.5 pointer-coarse:-my-1.5"
            >
                {rec ? <Download className="w-3.5 h-3.5" /> : <Receipt className="w-3.5 h-3.5" />}
                {rec ? `Nº ${numeroRecibo(rec.receipt_number)}` : 'Emitir'}
            </button>
        );
    }

    /** Reimprime o recibo ativo — ou emite agora, para título baixado antes do
     *  recibo existir (a RPC usa a data de pagamento já gravada no título). */
    async function handleRecibo(r: Receivable) {
        setGerandoRecibo(r.id);
        try {
            const { recibo, guardado } = await financialReceiptService.baixarPdf(r.id, { logoUrl: logoDaOrg(r.organization_id) });
            guardarReciboNaLista(r.id, recibo);
            const n = numeroRecibo(recibo.receipt_number);
            notify(guardado
                ? `Recibo Nº ${n} baixado.`
                : `Recibo Nº ${n} baixado, mas a cópia não ficou guardada — reimprima para guardar.`);
        } catch (e) {
            notify('Erro ao gerar o recibo: ' + (e instanceof Error ? e.message : 'falha desconhecida'), 'error');
        } finally {
            setGerandoRecibo(null);
        }
    }

    /**
     * Exclusão só de lançamento manual — os demais são espelho de outro módulo
     * (negócio, contrato, NF-e) e voltariam no próximo sync. O serviço repete
     * essa trava no banco; aqui é só o gate da UI.
     */
    async function handleDelete(r: Receivable) {
        const ok = await confirm({
            title: 'Excluir lançamento?',
            message: (
                <>
                    Excluir <b>{r.description ?? '(sem descrição)'}</b> de <b>{r.party_name ?? '—'}</b>?
                    <div className="bg-gray-50 rounded-xl p-3 mt-3 flex justify-between items-center">
                        <span className="text-xs text-gray-500">Valor</span>
                        <span className="font-bold text-gray-900">{fmt(r.amount)}</span>
                    </div>
                    <p className="mt-3 text-xs text-gray-500">Essa ação não pode ser desfeita.</p>
                </>
            ),
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await receivableService.remove(r.id);
            // §22 — tira a linha do array local em vez de recarregar a tabela.
            setRows(prev => prev.filter(x => x.id !== r.id));
            setSelectedIds(prev => { if (!prev.has(r.id)) return prev; const next = new Set(prev); next.delete(r.id); return next; });
            void refreshInadimplencia();
            notify('Lançamento excluído.');
        } catch (e) {
            notify(e instanceof Error ? e.message : 'Falha ao excluir', 'error');
        }
    }

    /**
     * Estorna a baixa: o título volta a Previsto. Confirma antes (§14) — é
     * reversão financeira.
     *
     * Até 15/08/2026 não havia caminho de volta: o `<select>` de status é
     * renderizado só quando `!isRecebido`, então quitar era mão única. Mesmo
     * buraco existia em Contas a Pagar e em Tributos a Pagar.
     */
    async function estornar(r: Receivable) {
        const ok = await confirm({
            title: 'Estornar a baixa deste título?',
            message: 'O título volta para Previsto e a data de recebimento é apagada.',
            variant: 'warning',
            confirmLabel: 'Estornar',
        });
        if (!ok) return;
        await handleChangeStatus(r.id, 'PREVISTO');
    }

    async function handleChangeStatus(id: string, newStatus: string) {
        setChangingStatus(id);
        try {
            const novo = newStatus as Parameters<typeof receivableService.updateStatus>[1];
            await receivableService.updateStatus(id, novo);
            aplicarStatusNaLista([id], novo);
            // Fora de RECEBIDO, a trigger cancela o recibo no banco; a próxima
            // baixa emite outro número.
            if (novo !== 'RECEBIDO') {
                setRecibos(prev => {
                    if (!prev.has(id)) return prev;
                    const next = new Map(prev);
                    next.delete(id);
                    return next;
                });
            }
        } catch (e) {
            notify('Erro: ' + (e instanceof Error ? e.message : 'Falha'), 'error');
        } finally {
            setChangingStatus(null);
        }
    }

    /** Busca e status em memória — nenhuma requisição ao digitar. Os KPIs
     *  seguem este recorte (como sempre seguiram: a lista filtrada era a que
     *  voltava do servidor). */
    const rowsFiltrados = useMemo(
        () => filtrarRecebiveis(rows, { search, status: statusFilter })
            .filter(r => !vencAno || (r.due_date ?? '').slice(0, 4) === vencAno)
            .filter(r => !vencMes || (r.due_date ?? '').slice(5, 7) === vencMes)
            .filter(r => !recorteCliente || (r.party_id === recorteCliente && r.effective_status === 'VENCIDO')),
        [rows, search, statusFilter, vencAno, vencMes, recorteCliente],
    );
    const nomeDoRecorte = useMemo(
        () => (recorteCliente ? rows.find(r => r.party_id === recorteCliente)?.party_name ?? 'este cliente' : ''),
        [rows, recorteCliente],
    );
    // Anos com vencimento nos recebíveis carregados, mais recente primeiro.
    const anosVencimento = useMemo(
        () => [...new Set(rows.map(r => (r.due_date ?? '').slice(0, 4)).filter(a => /^\d{4}$/.test(a)))].sort().reverse(),
        [rows],
    );

    /** Injeta os nomes resolvidos de Centro de Custo/Plano de Contas — a view só
     *  traz os UUIDs (ver comentário na migration 20270847000000). */
    const rowsWithNames = useMemo(() => rowsFiltrados.map(r => ({
        ...r,
        cost_center_name: r.cost_center_id ? (costCenterNameById.get(r.cost_center_id) ?? '') : '',
        plano_de_contas_name: r.plano_de_contas_id ? (planoContasNameById.get(r.plano_de_contas_id) ?? '') : '',
    })), [rowsFiltrados, costCenterNameById, planoContasNameById]);

    const sorted = useMemo(() => {
        let result = applyFilterRules(rowsWithNames, advancedFilters.rules, advancedFields, getAdvancedFilterValue);
        result = [...result];
        if (tableColumns.sortColumn) {
            result.sort((a, b) => {
                let va: string | number, vb: string | number;
                switch (tableColumns.sortColumn) {
                    case 'party_name':    va = (a.party_name ?? '').toLowerCase();    vb = (b.party_name ?? '').toLowerCase();    break;
                    case 'description':   va = (a.description ?? '').toLowerCase();   vb = (b.description ?? '').toLowerCase();   break;
                    case 'empreendimento_name': va = (a.empreendimento_name ?? '').toLowerCase(); vb = (b.empreendimento_name ?? '').toLowerCase(); break;
                    case 'project_name':  va = (a.project_name ?? '').toLowerCase();  vb = (b.project_name ?? '').toLowerCase();  break;
                    case 'due_date':      va = a.due_date ?? '';                      vb = b.due_date ?? '';                      break;
                    case 'amount':        va = a.amount ?? 0;                         vb = b.amount ?? 0;                         break;
                    case 'tributos':      va = a.tributos ?? 0;                       vb = b.tributos ?? 0;                       break;
                    case 'valor_liquido': va = valorLiquido(a) ?? a.amount ?? 0;      vb = valorLiquido(b) ?? b.amount ?? 0;      break;
                    case 'valor_a_receber': va = a.valor_a_receber ?? a.amount ?? 0;  vb = b.valor_a_receber ?? b.amount ?? 0;  break;
                    case 'cost_center_name':    va = (a.cost_center_name ?? '').toLowerCase();    vb = (b.cost_center_name ?? '').toLowerCase();    break;
                    case 'plano_de_contas_name': va = (a.plano_de_contas_name ?? '').toLowerCase(); vb = (b.plano_de_contas_name ?? '').toLowerCase(); break;
                    case 'status':        va = a.effective_status;                    vb = b.effective_status;                    break;
                    // Sem recibo = -1: recebidos sem recibo e títulos em aberto ficam juntos numa ponta.
                    case 'recibo':        va = recibos.get(a.id)?.receipt_number ?? -1; vb = recibos.get(b.id)?.receipt_number ?? -1; break;
                    default:              return 0;
                }
                if (va < vb) return tableColumns.sortDirection === 'asc' ? -1 : 1;
                if (va > vb) return tableColumns.sortDirection === 'asc' ? 1 : -1;
                return 0;
            });
        }
        return result;
    // `rowsWithNames`, não `rows`: com `rows` o memo não reagia ao catálogo de
    // CC/Plano chegar depois da lista — ficava mascarado enquanto a lista era a
    // mais lenta das duas.
    }, [rowsWithNames, advancedFilters.rules, advancedFields, tableColumns.sortColumn, tableColumns.sortDirection, recibos]);

    const grupos = useMemo(() => agruparRecebiveis(sorted, groupBy, STATUS_LABEL, direcaoGrupos), [sorted, groupBy, direcaoGrupos]);

    // As linhas NA ORDEM DA TELA (grupos recolhidos ficam de fora). É sobre esta lista que
    // o "selecionar todos" e o Shift+clique trabalham — com `sorted`, agrupado, o intervalo
    // marcaria títulos que não estão entre as duas linhas clicadas (mesma solução de BoletoManager).
    const linhasNaTela = useMemo(
        () => (agrupando ? linhasDaTela(grupos, gruposRecolhidos) : sorted),
        [agrupando, grupos, gruposRecolhidos, sorted],
    );

    /** Células de uma linha da tabela: checkbox + colunas de dado + espaçador + Ações. */
    const colunasDaLinha = 1
        + tableColumns.orderedVisibleColumns.filter(k => RECEBER_COLUMN_HEADERS[k]).length
        + 1
        + (tableColumns.visibleColumns.includes('actions') ? 1 : 0);

    useEffect(() => {
        if (!focusId || loading) return;
        if (focoAguardaCarga.current !== null && loadSeq.current <= focoAguardaCarga.current) return;
        focoAguardaCarga.current = null;

        if (!rows.some(r => r.id === focusId)) {
            // Fora do período carregado? Limpa o período uma vez e espera a recarga.
            if ((dueFrom || dueTo || competencia) && !focoLimpouFiltros.current) {
                focoLimpouFiltros.current = true;
                focoAguardaCarga.current = loadSeq.current;
                clearDueRange();
                return;
            }
            setViewFocus(null);
            focoLimpouFiltros.current = false;
            notify('Título não encontrado — confira a organização selecionada no topo.', 'error');
            return;
        }
        if (!sorted.some(r => r.id === focusId)) {
            // Carregado, mas escondido pela busca/status/filtro avançado.
            focoLimpouFiltros.current = true;
            setSearch('');
            setStatusFilter('all');
            advancedFilters.clearRules();
            return;
        }
        setViewFocus(null);
        setDestacado(focusId);
        // Título dentro de um grupo recolhido não teria linha para rolar até ela.
        const grupoDoFoco = agrupando ? grupos.find(g => g.itens.some(r => r.id === focusId)) : undefined;
        if (grupoDoFoco) agrupamento.expandir(grupoDoFoco.key);
        const limpou = focoLimpouFiltros.current;
        focoLimpouFiltros.current = false;
        requestAnimationFrame(() => document.getElementById(`receber-row-${focusId}`)?.scrollIntoView({ block: 'center' }));
        notify(limpou
            ? 'Filtros limpos para exibir o título destacado. O recibo está na coluna Recibo.'
            : 'Título destacado. O recibo está na coluna Recibo.');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusId, loading, rows, sorted]);

    useEffect(() => {
        if (!recorteClientePedido) return;
        // A Central conta TODO o vencido do cliente. Busca, status, período e filtro
        // avançado guardados de uma visita anterior recortariam por cima (a lição do
        // #233 na Conciliação: "Ver tarifas" abria vazio por filtro antigo).
        setSearch('');
        setStatusFilter('all');
        clearDueRange();
        setVencAno('');
        setVencMes('');
        advancedFilters.clearRules();
        setRecorteCliente(recorteClientePedido);
        setViewFocus(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recorteClientePedido]);

    // O destaque some sozinho — é orientação, não estado.
    useEffect(() => {
        if (!destacado) return;
        const t = setTimeout(() => setDestacado(null), 8000);
        return () => clearTimeout(t);
    }, [destacado]);

    /** Mesmo critério do botão "Baixar" por linha: só não-RECEBIDO pode ser baixado. */
    const isSelectable = (r: Receivable) => r.effective_status !== 'RECEBIDO';
    /** Selecionáveis NA TELA (sem os grupos recolhidos) — base do "selecionar todos" e do Shift+clique. */
    const selectableVisible = useMemo(() => linhasNaTela.filter(isSelectable), [linhasNaTela]);
    const selectableIndexById = useMemo(
        () => new Map(selectableVisible.map((r, i) => [r.id, i])),
        [selectableVisible],
    );
    /** Selecionados do recorte INTEIRO (inclui grupo recolhido depois de marcado) — base do lote. */
    const selectedVisible = useMemo(
        () => sorted.filter(r => isSelectable(r) && selectedIds.has(r.id)),
        [sorted, selectedIds],
    );
    const allVisibleSelected = selectableVisible.length > 0 && selectableVisible.every(r => selectedIds.has(r.id));
    const selectedTotal = selectedVisible.reduce((s, r) => s + (r.amount ?? 0), 0);

    function toggleRow(id: string) {
        setSelectedIds(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    }


    /** F4 (§10.1) — Shift+clique seleciona o intervalo entre a última linha marcada e a atual. */
    function handleRowCheck(id: string, index: number, shiftKey: boolean) {
        if (shiftKey && lastCheckedIndex !== null) {
            const [start, end] = lastCheckedIndex < index ? [lastCheckedIndex, index] : [index, lastCheckedIndex];
            const rangeIds = selectableVisible.slice(start, end + 1).map(r => r.id);
            setSelectedIds(prev => new Set([...prev, ...rangeIds]));
        } else {
            toggleRow(id);
            setLastCheckedIndex(index);
        }
    }
    function toggleAllVisible() {
        setSelectedIds(prev => {
            if (allVisibleSelected) {
                const next = new Set(prev);
                selectableVisible.forEach(r => next.delete(r.id));
                return next;
            }
            const next = new Set(prev);
            selectableVisible.forEach(r => next.add(r.id));
            return next;
        });
    }
    const clearSelection = () => setSelectedIds(new Set());

    /** Lote abre o mesmo painel com todos os selecionados visíveis. */
    function handleBulkBaixa() {
        if (selectedVisible.length === 0) return;
        setBaixando(selectedVisible);
    }

    const summary = useMemo(() => {
        const todayStr = today();
        const inicioMes = todayStr.slice(0, 7) + '-01';
        let aReceber = 0, vencidos = 0, recebidoMes = 0;
        rowsFiltrados.forEach(r => {
            if (r.effective_status === 'RECEBIDO') {
                if ((r.transaction_date ?? '') >= inicioMes) recebidoMes += r.amount;
            } else if (r.effective_status === 'VENCIDO') {
                vencidos += r.amount;
            } else if (!['CANCELADO','RECEBIDO'].includes(r.effective_status)) {
                aReceber += r.amount;
            }
        });
        return { aReceber, vencidos, recebidoMes };
    }, [rowsFiltrados]);

    const STATUS_OPTIONS: StatusFilter[] = ['all','PREVISTO','EMITIDO','ENVIADO','RECEBIDO','PARCIAL','VENCIDO','RENEGOCIADO'];

    return (
        <div className="space-y-6">
            {/* Cabeçalho de tela — §20 (flat, sem banda/logo; a sidebar já dá o contexto — §18) */}
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Contas a Receber</h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">Recebíveis de contratos, medições e parcelamentos.</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <KpiCard
                    label="A Receber"
                    value={fmt(summary.aReceber)}
                    sub={`${rowsFiltrados.filter(r => !['CANCELADO','RECEBIDO'].includes(r.effective_status)).length} títulos em aberto`}
                    icon={<DollarSign className="w-5 h-5" />}
                    color="blue"
                    onClick={() => setStatusFilter('all')}
                />
                <KpiCard
                    label="Vencidos"
                    value={fmt(summary.vencidos)}
                    sub={`${rowsFiltrados.filter(r => r.effective_status === 'VENCIDO').length} títulos vencidos`}
                    icon={<AlertTriangle className="w-5 h-5" />}
                    color={summary.vencidos > 0 ? 'red' : 'gray'}
                    onClick={() => setStatusFilter('VENCIDO')}
                />
                <KpiCard
                    label="Recebido (mês)"
                    value={fmt(summary.recebidoMes)}
                    sub={`${rowsFiltrados.filter(r => r.effective_status === 'RECEBIDO').length} títulos quitados`}
                    icon={<Check className="w-5 h-5" />}
                    color="emerald"
                    onClick={() => setStatusFilter('RECEBIDO')}
                />
            </div>

            {/* Inadimplência — bloco flat com radius compacto (§16), fora do card acoplado */}
            {inadimplencia.length > 0 && (
                <div className="bg-red-50 border border-red-100 rounded-[10px] px-4 py-3">
                    <button
                        onClick={() => setShowInad(v => !v)}
                        className="flex items-center gap-2 text-xs font-semibold text-red-700"
                    >
                        <AlertCircle className="w-3.5 h-3.5" />
                        Inadimplência
                        {showInad ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                    {showInad && (
                        <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {inadimplencia.map(f => (
                                <div key={f.faixa} className="bg-white rounded-[6px] p-2 border border-red-100">
                                    <p className="text-xs text-red-500 font-semibold">{f.faixa}</p>
                                    <p className="text-sm font-bold text-red-700">{fmt(f.valor)}</p>
                                    <p className="text-xs text-red-400">{f.count} título{f.count !== 1 ? 's' : ''}</p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Banner de erro fica FORA do card acoplado (§5.2) — dentro quebra a
                costura visível do border-b da toolbar. */}
            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-[10px] text-sm text-red-700 font-semibold">{error}</div>
            )}

            {recorteCliente && (
                <div role="status" className="flex flex-wrap items-center gap-3 bg-blue-50 border border-blue-200 rounded-[10px] px-4 py-2.5 text-sm text-blue-900">
                    <span>
                        Mostrando só os títulos vencidos de <span className="font-semibold">{nomeDoRecorte}</span>, de
                        qualquer período, vindo da Central de Clientes (a busca, os filtros e o período anteriores foram limpos).
                    </span>
                    <button type="button" onClick={() => setRecorteCliente(null)}
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 hover:underline">
                        <X className="w-3.5 h-3.5" aria-hidden="true" /> Mostrar todos os títulos
                    </button>
                </div>
            )}

            {/* Toolbar acoplada à tabela (§5.2) — toolbar e tabela dividem um único card;
                a costura visível entre elas é o border-b da toolbar. */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-2 border-b border-gray-100 bg-white space-y-3">
                    <div className="flex flex-wrap gap-2.5 items-center">
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por cliente, descrição, empreendimento ou obra..."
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

                        {/* Status — dropdown em vez de pills, para não competir por espaço
                            com os demais controles da toolbar (§5.3) */}
                        <div className="relative flex items-center h-9 shrink-0">
                            <select
                                value={statusFilter}
                                onChange={e => setStatusFilter(e.target.value as StatusFilter)}
                                className="h-9 pl-3 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer appearance-none enabled:hover:border-gray-400"
                            >
                                {STATUS_OPTIONS.map(s => (
                                    <option key={s} value={s}>{s === 'all' ? 'Todos' : STATUS_LABEL[s]}</option>
                                ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-gray-400 pointer-events-none absolute right-2.5" />
                        </div>

                        <button
                            onClick={() => setShowFilters(v => !v)}
                            className={`h-9 flex items-center gap-1.5 px-3 rounded-[6px] text-sm font-medium border transition-all whitespace-nowrap ${showFilters ? 'border-blue-400 text-blue-700 bg-blue-50' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                        >
                            <Filter className="w-3.5 h-3.5" /> Filtros
                        </button>

                        <div className="flex items-center h-9">
                            <AdvancedFilterPanel fields={advancedFields} state={advancedFilters} />
                        </div>

                        {/* Agrupar + ordem dos grupos (Crescente/Decrescente) — guia de UI §6.12 */}
                        <AgruparControles
                            opcoes={OPCOES_AGRUPAR_RECEBIVEL}
                            campo={groupBy}
                            onCampo={agrupamento.setCampo}
                            direcao={direcaoGrupos}
                            onDirecao={agrupamento.setDirecao}
                            chavesDosGrupos={grupos.map(g => g.key)}
                            algumRecolhido={gruposRecolhidos.size > 0}
                            onAlternarTodos={agrupamento.alternarTodos}
                            title="Agrupar os títulos"
                        />

                        <button
                            onClick={load}
                            className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95 shrink-0"
                            title="Atualizar"
                        >
                            <RefreshCw className="w-4 h-4" />
                        </button>

                        {/* Separador entre grupo "filtrar" e grupo "visualizar/ações" (§5.1) */}
                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                        {/* Agrupador ColumnConfig — sem viewMode nesta tela (não há grid/lista) */}
                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={RECEBER_COLUMNS.filter(c => c.key !== 'actions')}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                            />
                            {/* Autofit sob comando explícito, nunca automático (§6.1.2) */}
                            <button
                                onClick={() => cols.autoFit()}
                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Novo — CTA compacto §17 (verde = accent semântico "recebível" do módulo) */}
                        <button
                            onClick={handleNovoLancamento}
                            className="h-9 flex items-center gap-1.5 px-3.5 bg-green-600 hover:bg-green-700 text-white rounded-[6px] font-medium text-[13px] transition-all active:scale-95 shrink-0"
                        >
                            <Plus className="w-[15px] h-[15px]" /> Novo
                        </button>
                    </div>

                    {showFilters && (
                        <div className="bg-gray-50 border border-gray-200 rounded-[10px] p-4 flex items-center gap-3 flex-wrap">
                            {/* Competência mensal — atalho de 1 campo para o range de vencimento
                                (mutuamente exclusivo com o range manual ao lado, mesmo padrão de
                                BankReconciliation.tsx). */}
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-semibold">Competência</span>
                                <input
                                    type="month"
                                    value={competencia}
                                    onChange={e => handleCompetenciaChange(e.target.value)}
                                    className="h-9 border border-gray-300 rounded-[6px] px-2.5 text-sm text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition-all bg-white enabled:hover:border-gray-400"
                                />
                                {competencia && (
                                    <button onClick={() => handleCompetenciaChange('')}
                                        className="text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-[4px] p-1 pointer-coarse:p-2 transition-all"
                                        title="Limpar competência">
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            <div className="w-px h-6 bg-gray-200 shrink-0"></div>

                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-semibold">Venc. de</span>
                                <input type="date" value={dueFrom} onChange={e => handleDueFromChange(e.target.value)}
                                    className="h-9 border border-gray-300 rounded-[6px] px-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white enabled:hover:border-gray-400" />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-semibold">até</span>
                                <input type="date" value={dueTo} onChange={e => handleDueToChange(e.target.value)}
                                    className="h-9 border border-gray-300 rounded-[6px] px-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all bg-white enabled:hover:border-gray-400" />
                            </div>
                            {(dueFrom || dueTo) && (
                                <button onClick={clearDueRange}
                                    className="text-sm text-blue-600 font-medium hover:underline flex items-center gap-1">
                                    <X className="w-3 h-3" /> Limpar datas
                                </button>
                            )}

                            <div className="w-px h-6 bg-gray-200 shrink-0"></div>

                            {/* Ano/Mês do vencimento — independentes entre si e dos filtros acima (somam-se a eles). */}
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

                {/* Conteúdo — tabela sem bg/border/rounded próprios (já dentro do card acoplado §5.2) */}
                <div>
                    {loading ? (
                        <div className="text-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                            <p className="mt-2 text-gray-500 text-sm">Carregando recebíveis...</p>
                        </div>
                    ) : sorted.length === 0 ? (
                        <div className="text-center py-12">
                            <TrendingUp className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum recebível encontrado</h3>
                            <p className="text-sm text-gray-500">Ajuste os filtros ou crie um novo lançamento.</p>
                        </div>
                    ) : (
                        <div className="overflow-auto max-h-[70vh]">
                        <table ref={cols.tableRef} data-fixas={2} className={`text-sm text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: RECEBER_COLUMNS.reduce((sum, c) => sum + (c.key === 'actions' ? 0 : tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0), 40 + cols.getWidth('actions')), minWidth: '100%' }}>
                            <colgroup>
                                <col style={{ width: '40px' }} />
                                {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio,
                                    para a borda de "Ações" não andar a cada redimensionamento. */}
                                <col />
                                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                            </colgroup>
                            {/* thead sentence case (§6.2) — uppercase={false} porque SortableHeader
                                força uppercase internamente por padrão. */}
                            <thead>
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    <th className="px-6 py-2 text-center border-r border-gray-100">
                                        <input
                                            type="checkbox"
                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                                            checked={allVisibleSelected}
                                            disabled={selectableVisible.length === 0}
                                            onChange={toggleAllVisible}
                                            title="Selecionar todos (não recebidos)"
                                        />
                                    </th>
                                    {tableColumns.orderedVisibleColumns.map(key => {
                                        const def = RECEBER_COLUMN_HEADERS[key];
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
                                        <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500 relative overflow-hidden">
                                            Ações
                                            <cols.ResizeHandle colKey="actions" />
                                        </th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {grupos.map(grupo => {
                                    const recolhido = gruposRecolhidos.has(grupo.key);
                                    const renderLinha = (r: ReceberRow) => {
                                        const isVencido = r.effective_status === 'VENCIDO';
                                        const isRecebido = r.effective_status === 'RECEBIDO';
                                        // Só lançamento manual é editável/excluível aqui: os demais
                                        // são espelho de outro módulo e voltariam no próximo sync.
                                        const isManual = r.source_system === 'MANUAL';
                                        return (
                                            <tr key={r.id} id={`receber-row-${r.id}`} className={`hover:bg-blue-50/50 transition-colors ${destacado === r.id ? 'bg-amber-50' : selectedIds.has(r.id) ? 'bg-blue-50/60' : isVencido ? 'bg-red-50/30' : ''}`}>
                                                <td className="px-6 py-2.5 text-center border-r border-gray-100">
                                                    {isSelectable(r) ? (
                                                        <input
                                                            type="checkbox"
                                                            title="Dica: segure Shift e clique para selecionar um intervalo"
                                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                            checked={selectedIds.has(r.id)}
                                                            onChange={e => handleRowCheck(r.id, selectableIndexById.get(r.id) ?? 0, (e.nativeEvent as MouseEvent).shiftKey)}
                                                        />
                                                    ) : null}
                                                </td>
                                                {tableColumns.orderedVisibleColumns.map(key => {
                                                    if (!RECEBER_COLUMN_HEADERS[key]) return null;
                                                    return (
                                                        <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                            {key === 'recibo' ? renderReciboCell(r) : renderReceberCell(key, r)}
                                                        </td>
                                                    );
                                                })}
                                                {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                                <td aria-hidden="true" className="border-r border-gray-100"></td>
                                                {tableColumns.visibleColumns.includes('actions') && (
                                                <td className="px-6 py-2.5">
                                                    <div className="flex items-center gap-1.5">
                                                        {!isRecebido && (
                                                            <button
                                                                onClick={() => handleBaixa(r)}
                                                                className="text-green-700 hover:text-green-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-green-50 rounded-[6px] transition-all flex items-center gap-1"
                                                            >
                                                                <Check className="w-3.5 h-3.5" /> Baixar
                                                            </button>
                                                        )}
                                                        {!isRecebido && (
                                                            charges[r.id] ? (
                                                                <button
                                                                    onClick={() => setEmitindo(r)}
                                                                    className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-[6px] transition-all flex items-center gap-1"
                                                                    title="Ver cobrança emitida"
                                                                >
                                                                    <FileText className="w-3.5 h-3.5" /> Cobrança
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    onClick={() => setEmitindo(r)}
                                                                    className="text-violet-700 hover:text-violet-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-violet-50 rounded-[6px] transition-all flex items-center gap-1"
                                                                    title="Emitir boleto/PIX via Asaas"
                                                                >
                                                                    <FileText className="w-3.5 h-3.5" /> Emitir
                                                                </button>
                                                            )
                                                        )}
                                                        {isRecebido && (
                                                            <ActionIconButton
                                                                kind="download"
                                                                title={recibos.has(r.id)
                                                                    ? `Reimprimir recibo Nº ${numeroRecibo(recibos.get(r.id)!.receipt_number)}`
                                                                    : 'Emitir recibo'}
                                                                icon={gerandoRecibo === r.id
                                                                    ? <Loader2 className="w-4 h-4 animate-spin" />
                                                                    : <Receipt className="w-4 h-4" />}
                                                                disabled={gerandoRecibo === r.id}
                                                                onClick={() => handleRecibo(r)}
                                                            />
                                                        )}
                                                        {isRecebido && (
                                                            <ActionIconButton
                                                                kind="settings"
                                                                title="Estornar baixa"
                                                                icon={<Undo2 className="w-4 h-4" />}
                                                                disabled={changingStatus === r.id}
                                                                onClick={() => estornar(r)}
                                                            />
                                                        )}
                                                        {!isRecebido && (
                                                            <select
                                                                value={r.business_status}
                                                                disabled={changingStatus === r.id}
                                                                onChange={e => handleChangeStatus(r.id, e.target.value)}
                                                                className="text-sm font-normal border border-gray-300 rounded-[6px] px-2 py-1 bg-white focus:outline-none cursor-pointer enabled:hover:border-gray-400 disabled:bg-gray-50"
                                                            >
                                                                {(['PREVISTO','EMITIDO','ENVIADO','PARCIAL','RENEGOCIADO','CANCELADO'] as const).map(s => (
                                                                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                                                                ))}
                                                            </select>
                                                        )}
                                                        {isManual && (
                                                            <>
                                                                <ActionIconButton
                                                                    kind="edit"
                                                                    title="Editar lançamento"
                                                                    onClick={() => setEditando(r)}
                                                                />
                                                                <ActionIconButton
                                                                    kind="delete"
                                                                    title="Excluir lançamento"
                                                                    onClick={() => handleDelete(r)}
                                                                />
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                                )}
                                            </tr>
                                        );
                                    };
                                    if (!agrupando) return <React.Fragment key="todos">{grupo.itens.map(renderLinha)}</React.Fragment>;
                                    return (
                                        <React.Fragment key={grupo.key}>
                                            <LinhaDeGrupo
                                                grupo={grupo}
                                                recolhido={recolhido}
                                                colSpan={colunasDaLinha}
                                                onAlternar={agrupamento.alternar}
                                                tituloTotal="Soma do valor bruto dos títulos do grupo"
                                            />
                                            {!recolhido && grupo.itens.map(renderLinha)}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                        </div>
                    )}

                    {/* Contagem — rodapé dentro do card acoplado */}
                    {!loading && sorted.length > 0 && (
                        <div className="px-4 py-2 border-t border-gray-100 text-xs text-gray-400">
                            {sorted.length} título{sorted.length !== 1 ? 's' : ''}
                        </div>
                    )}
                </div>
            </div>

            {/* Barra de ação em massa (F3) — §10: fixa no rodapé, paleta azul */}
            {selectedVisible.length > 0 && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-900/20">
                    <span className="flex-1 text-sm font-bold whitespace-nowrap">
                        {selectedVisible.length} selecionado{selectedVisible.length !== 1 ? 's' : ''}
                        <span className="ml-2 font-normal opacity-75">· {fmt(selectedTotal)}</span>
                    </span>
                    <button
                        onClick={handleBulkBaixa}
                        disabled={!!baixando}
                        className="flex items-center gap-1.5 px-3 py-2 bg-white text-green-700 rounded-xl text-sm font-semibold hover:bg-green-50 disabled:opacity-60 transition-colors"
                    >
                        {baixando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Baixar (Recebido)
                    </button>
                    <button
                        onClick={clearSelection}
                        className="flex items-center gap-2 px-3 py-2 bg-blue-500 rounded-xl font-bold text-sm hover:bg-blue-400 transition-colors"
                    >
                        <X className="w-3.5 h-3.5" />
                        Desmarcar
                    </button>
                </div>
            )}

            {/* Modals */}
            {showNovo && novoOrgId && (
                <NovoLancamentoModal
                    organizationId={novoOrgId}
                    onSave={() => { setShowNovo(false); load(); }}
                    onClose={() => { setShowNovo(false); setNovoOrgId(null); }}
                />
            )}
            {/* Editar/emitir: a organização sai do próprio registro aberto, então
                funciona igual em "Todas as organizações". */}
            {editando && (
                <NovoLancamentoModal
                    organizationId={editando.organization_id || effectiveOrgId || ''}
                    receivable={editando}
                    onSave={() => { setEditando(null); load(); }}
                    onClose={() => setEditando(null)}
                />
            )}
            {emitindo && (
                <EmitirCobrancaModal
                    organizationId={emitindo.organization_id || effectiveOrgId || ''}
                    receivable={emitindo}
                    existing={charges[emitindo.id]}
                    onDone={load}
                    onClose={() => setEmitindo(null)}
                />
            )}

            <BaixaRecebivelSheet
                titulos={baixando?.map(tituloDeRecebivel) ?? null}
                onClose={() => setBaixando(null)}
                onConfirm={confirmarBaixa}
                progresso={baixaProgresso}
            />

            {/* Toast de Notificação — padrão guia seção 13 */}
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
