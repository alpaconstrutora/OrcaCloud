import { useApagarAviso } from '../hooks/useApagarAviso';
import React from 'react';
import { Package, Plus, Search, Filter, LayoutDashboard, Table2, ArrowRight, Clock, Truck, DollarSign, Calendar, Copy, Trash2, AlertCircle, AlertTriangle, FileCheck, X, RefreshCw, MoveHorizontal, SlidersHorizontal, Zap } from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { supabase } from '../lib/supabase';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { FilterFieldConfig, useAdvancedFilters, AdvancedFilterPanel, applyFilterRules, distinctOptions } from './ui/FilterUtils';
import { KpiCard } from './ui/KpiCard';
import { useConfirm } from './ui/confirm';
import { formatMoney, formatDateBR } from './ui/Format';
import EmpreendimentoCell, { resolveOrderEmpreendimento } from './empreendimento/EmpreendimentoCell';
import { totalEfetivoDoPedido } from '../utils/pedidoItemValor';
import { agruparLinhas, chavePorMes, chavePorNome, entradasDaPagina, linhasDaTela, type ChaveDeGrupo, type EntradaDaTela } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

// Número da NF-e (não confundir com a chave de acesso de 44 dígitos) — mesmos
// dígitos 26-34 da chave, convenção usada em FiscalDocuments.tsx.
const nfNumber = (accessKey: string | null | undefined) =>
    accessKey && accessKey.length === 44 ? String(Number(accessKey.slice(25, 34))) : null;

const COLUMNS: ColumnConfig[] = [
    { key: 'number', label: 'Número', sortable: true },
    { key: 'organization', label: 'Organização', sortable: true },
    { key: 'empreendimento', label: 'Empreendimento', sortable: true },
    { key: 'obra', label: 'Obra', sortable: true },
    { key: 'orcamento', label: 'Orçamento', sortable: true },
    { key: 'costCenter', label: 'Centro de Custo', sortable: true },
    { key: 'chartOfAccounts', label: 'Plano de Contas', sortable: true },
    { key: 'supplier', label: 'Fornecedor', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
    { key: 'nfe', label: 'NF-e', sortable: false },
    { key: 'date', label: 'Data do Pedido', sortable: true },
    { key: 'value', label: 'Valor Total', sortable: true },
    { key: 'items', label: 'Itens', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Larguras padrão de coluna — redimensionável via useResizableColumns (§6.1).
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    number: 123, organization: 200, empreendimento: 184, obra: 160, orcamento: 144, costCenter: 160, chartOfAccounts: 160, supplier: 200, status: 140, nfe: 160, date: 171, value: 141, items: 102, actions: 270,
};

// Todos os status da união `PurchaseOrder['status']` — o `satisfies Record<...>`
// faz o compilador acusar quando a união ganhar um valor que ficou fora daqui
// (a lista copiada à mão perdeu "Em Negociação" assim). Ordem = ordem do fluxo.
const ORDER_STATUS_KEYS = {
    'Rascunho': true, 'Enviado': true, 'Em Negociação': true, 'Confirmado': true, 'Separação': true,
    'Em Trânsito': true, 'Entregue': true, 'Recebido': true, 'Divergência': true, 'Cancelado': true,
} satisfies Record<PurchaseOrder['status'], true>;

// F6.3 (rollout do Filtro Avançado — ver PLANO_MODULO_TABELAS.md). Complementa a
// busca/filtro "Sem NF-e" já existentes, não os substitui.
// §5.5: fornecedor, obra, empreendimento, CC e plano de contas viram lista com
// busca — valores distintos das linhas carregadas (antes de busca/filtro), pelo
// MESMO getAdvancedFilterValue que o filtro compara. Por isso é builder + useMemo.
// "Agrupar" — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
type CampoAgrupar = 'status' | 'organizacao' | 'fornecedor' | 'obra' | 'empreendimento' | 'centro_custo' | 'plano_contas' | 'data';
const OPCOES_AGRUPAR: { value: CampoAgrupar; label: string }[] = [
    { value: 'status', label: 'Status' },
    { value: 'organizacao', label: 'Organização' },
    { value: 'fornecedor', label: 'Fornecedor' },
    { value: 'obra', label: 'Obra' },
    { value: 'empreendimento', label: 'Empreendimento' },
    { value: 'centro_custo', label: 'Centro de Custo' },
    { value: 'plano_contas', label: 'Plano de Contas' },
    { value: 'data', label: 'Data do pedido (mês)' },
];
const SEM_GRUPO: Record<CampoAgrupar, string> = {
    status: 'Sem status', organizacao: 'Sem organização', fornecedor: 'Sem fornecedor', obra: 'Sem obra', empreendimento: 'Sem empreendimento',
    centro_custo: 'Sem centro de custo', plano_contas: 'Sem plano de contas', data: 'Sem data',
};

function buildAdvancedFilterFields(
    orders: any[],
    empreendimentoByProject: Record<string, { id: string; name: string; towerName?: string }>,
): FilterFieldConfig[] {
    const distinct = (key: string) => distinctOptions(orders, o => getAdvancedFilterValue(o, key, empreendimentoByProject));
    return [
        { key: 'number', label: 'Número', type: 'text' },
        { key: 'organization', label: 'Organização', type: 'text', options: distinct('organization') },
        { key: 'supplier', label: 'Fornecedor', type: 'text', options: distinct('supplier') },
        { key: 'obra', label: 'Obra', type: 'text', options: distinct('obra') },
        { key: 'empreendimento', label: 'Empreendimento', type: 'text', options: distinct('empreendimento') },
        { key: 'costCenter', label: 'Centro de Custo', type: 'text', options: distinct('costCenter') },
        { key: 'chartOfAccounts', label: 'Plano de Contas', type: 'text', options: distinct('chartOfAccounts') },
        { key: 'status', label: 'Status', type: 'select', options: Object.keys(ORDER_STATUS_KEYS).map(s => ({ value: s, label: s })) },
        { key: 'value', label: 'Valor Total', type: 'number' },
        { key: 'date', label: 'Data do Pedido', type: 'date' },
    ];
}

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica de fora: é renderizada fixa fora do
// drag (ver filter abaixo, no componente).
const ORDER_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    number: { label: 'Número', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    organization: { label: 'Organização', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    empreendimento: { label: 'Empreendimento', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    obra: { label: 'Obra', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    orcamento: { label: 'Orçamento', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    costCenter: { label: 'Centro de Custo', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    chartOfAccounts: { label: 'Plano de Contas', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    supplier: { label: 'Fornecedor', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    nfe: { label: 'NF-e', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    date: { label: 'Data do Pedido', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    value: { label: 'Valor Total', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    items: { label: 'Itens', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// Badge de status — sem estado próprio, movida para escopo de módulo para poder
// ser usada dentro de renderOrderCell (função pura, fora do componente).
// FOB: o texto segue `rotuloStatusLogistico` (Entregue = "Retirado" etc.); a cor
// continua pelo status gravado.
const StatusBadge = ({ status, fob = false }: { status: string; fob?: boolean }) => {
    const colors: Record<string, string> = {
        'Confirmado': 'text-gray-800',
        'Separação': 'text-blue-700',
        'Em Trânsito': 'text-indigo-800',
        'Entregue': 'text-amber-800',
        'Recebido': 'text-green-800',
        'Divergência': 'text-red-600',
        'Rascunho': 'text-gray-600',
        'Enviado': 'text-blue-600',
        'Cancelado': 'text-red-600',
    };
    return (
        <span className={`text-sm font-normal ${colors[status] || 'text-gray-600'}`}>
            {rotuloStatusLogistico(status, fob)}
        </span>
    );
};

// Pedido Fast (docs/planos/2026-11-14-pedido-fast.md): texto colorido ao lado do
// número, como o status (§8) — sem pílula, sem fundo.
const MarcaFast: React.FC = () => (
    <span className="ml-1.5 text-sm font-normal text-violet-700" title="Pedido Fast — compra de balcão, itens lidos da foto da nota">· Fast</span>
);

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna.
function renderOrderCell(
    key: string,
    order: any,
    ctx: { nfeNumbersByOrderId: Record<string, string[]>; empreendimentoByProject: Record<string, { id: string; name: string; towerName?: string }> },
): React.ReactNode {
    switch (key) {
        case 'number':
            return (
                <span className="text-sm font-normal text-gray-600">
                    {order.number || order.id.slice(0, 8)}
                    {order.origem === 'FAST' && <MarcaFast />}
                </span>
            );
        case 'organization':
            return <span className="text-sm font-normal text-gray-700">{order.organizationName || '-'}</span>;
        case 'empreendimento':
            return <EmpreendimentoCell value={resolveOrderEmpreendimento(order, ctx.empreendimentoByProject)} />;
        case 'obra':
            return (
                <span className="text-sm font-normal text-gray-700">
                    {order.projectClassification === 'ORCAMENTO' ? (order.linkedProjectName || '-') : order.projectName}
                </span>
            );
        case 'orcamento':
            return <span className="text-sm font-normal text-blue-600">{order.projectClassification === 'ORCAMENTO' ? order.projectName : '-'}</span>;
        case 'costCenter':
            return <span className="text-sm font-normal text-gray-700">{order.costCenter || '-'}</span>;
        case 'chartOfAccounts':
            return <span className="text-sm font-normal text-gray-700">{order.chartOfAccounts || '-'}</span>;
        case 'supplier':
            return <span className="text-sm font-normal text-gray-700">{order.supplierName || '-'}</span>;
        case 'status':
            return <StatusBadge status={order.status} fob={ehFob(order.deliveryMethod)} />;
        case 'nfe': {
            const numbers = ctx.nfeNumbersByOrderId[order.id];
            if (!numbers?.length) return <span className="text-sm font-normal text-gray-400">-</span>;
            return (
                <span className="inline-flex items-center gap-1 text-sm font-normal text-emerald-600">
                    <FileCheck className="w-4 h-4 shrink-0" />NF-e: {numbers.join(', ')}
                </span>
            );
        }
        case 'date':
            return <span className="text-sm font-normal text-gray-600">{order.created_at ? new Date(order.created_at).toLocaleDateString('pt-BR') : '-'}</span>;
        case 'value':
            return <span className="text-sm font-medium text-gray-800">{formatMoney(totalEfetivoDoPedido(order.items))}</span>;
        case 'items':
            return <span className="text-sm font-normal text-gray-600">{order.items?.length || 0} itens</span>;
        default:
            return null;
    }
}

function getAdvancedFilterValue(
    order: any,
    key: string,
    empreendimentoByProject: Record<string, { id: string; name: string; towerName?: string }> = {},
): unknown {
    switch (key) {
        case 'number': return order.number ?? '';
        case 'supplier': return order.supplierName ?? '';
        case 'organization': return order.organizationName ?? '';
        case 'obra': return order.projectClassification === 'ORCAMENTO' ? (order.linkedProjectName || '') : (order.projectName || '');
        case 'empreendimento': return resolveOrderEmpreendimento(order, empreendimentoByProject)?.name ?? '';
        case 'costCenter': return order.costCenter ?? '';
        case 'chartOfAccounts': return order.chartOfAccounts ?? '';
        case 'status': return order.status;
        case 'value': return totalEfetivoDoPedido(order.items);
        case 'date': return order.created_at ? String(order.created_at).slice(0, 10) : null;
        default: return null;
    }
}
import { InlineDisclosureMenu } from './ui/inline-disclosure-menu';
import { orderService } from '../services/orderService';
import { kpiService } from '../services/kpiService';
import { empreendimentoService } from '../services/empreendimentoService';
import { useOrgContext } from '../hooks/useOrgContext';
import { PurchaseOrder } from '../types';
import { ehFob, rotuloStatusLogistico } from '../utils/formaEntrega';
import PreferenciasPedidoSheet from './suprimentos/PreferenciasPedidoSheet';
import PedidoFastFluxo from './suprimentos/PedidoFastFluxo';
import PedidoFastMobile, { useObrasDoFast } from './suprimentos/PedidoFastMobile';
import { fontePedidoFastLogado } from '../services/pedidoFastService';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel } from './ui/sheet';

interface SupplyChainOrderListProps {
    onCreateNew: () => void;
    onViewDetails: (orderId: string) => void;
    onViewLogistics: (orderId: string) => void;
    onEdit?: (orderId: string) => void;
    version?: number;
}

const SupplyChainOrderList: React.FC<SupplyChainOrderListProps> = ({ onCreateNew, onViewDetails, onViewLogistics, onEdit, version }) => {
    const [orders, setOrders] = React.useState<any[]>([]);
    // A tela não recebe organização por prop — `useOrgContext` é a fonte oficial
    // (CLAUDE.md regra #5). `orgId` nulo = "Todas": não bloqueia, a RLS recorta.
    const { orgId } = useOrgContext();
    // Obra → empreendimento: o pedido não tem FK para empreendimento.
    const [empreendimentoByProject, setEmpreendimentoByProject] = React.useState<Record<string, { id: string; name: string; towerName?: string }>>({});
    const [loading, setLoading] = React.useState(true);
    // F2: filtros sobrevivem a navegação/reload.
    const [searchTerm, setSearchTerm] = usePersistedState<string>('supplyChainOrderFilters:search', '');
    const [viewMode, setViewMode] = usePersistedState<'grid' | 'list'>('supplyChainOrderFilters:viewMode', 'list');
    const tableColumns = useTableColumns(COLUMNS, 'supplyChainOrderColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'supplyChainOrderColWidths');
    // Largura total = soma exata das colunas visíveis. NUNCA w-full/100% junto com
    // table-layout:fixed (§6.1). Checkbox de 40px é largura fixa, não redimensionável
    // — autoFit() já desconta colunas sem data-col-key da distribuição de folga.
    const tableTotalWidth = 40
        + COLUMNS.filter(c => c.key !== 'actions')
            .reduce((sum, c) => sum + (tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0), 0)
        + cols.getWidth('actions');
    const advancedFields = React.useMemo(() => buildAdvancedFilterFields(orders, empreendimentoByProject), [orders, empreendimentoByProject]);
    const advancedFilters = useAdvancedFilters(advancedFields, 'supplyChainOrderFilters:advanced');
    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    // Preferências: padrões do pedido NOVO (empresa + pessoal). Plano 2026-11-09-pedido-compra-preferencias.
    const [preferenciasAbertas, setPreferenciasAbertas] = React.useState(false);
    // Pedido Fast: Sheet no desktop; no celular (< 768 px, lido uma vez, como
    // TasksModule/DiaryProjectsList) a tela abre no PedidoFastMobile, com a lista
    // completa a um toque.
    const [fastAberto, setFastAberto] = React.useState(false);
    const [fastPendente, setFastPendente] = React.useState(false);
    const [isMobile] = React.useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
    const [listaCompletaNoCelular, setListaCompletaNoCelular] = React.useState(false);
    const obrasDoFast = useObrasDoFast();
    const confirm = useConfirm();
    // Pedido → número(s) da NF-e vinculada (mais de uma NF-e por pedido é possível
    // em entregas parciais). Vazio/ausente = sem NF-e.
    const [nfeNumbersByOrderId, setNfeNumbersByOrderId] = React.useState<Record<string, string[]>>({});
    const [nfFilter, setNfFilter] = usePersistedState<'all' | 'sem-nf'>('supplyChainOrderFilters:nf', 'all');
    const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
    const [lastCheckedIndex, setLastCheckedIndex] = React.useState<number | null>(null);
    const zerarAncora = React.useCallback(() => setLastCheckedIndex(null), []);
    const agrupamento = useAgrupamento<CampoAgrupar>('supplyChainOrderFilters:groupBy', zerarAncora);
    const [bulkLoading, setBulkLoading] = React.useState(false);

    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                setLoading(true);
                const [data, nfeRes, empMap] = await Promise.all([
                    orderService.listOrders(),
                    supabase
                        .from('nfe_invoices')
                        .select('purchase_order_id, access_key')
                        .not('purchase_order_id', 'is', null),
                    empreendimentoService.mapObrasToEmpreendimentos(orgId).catch(() => ({})),
                ]);
                if (!cancelled) {
                    setOrders(data);
                    const byOrder: Record<string, string[]> = {};
                    ((nfeRes.data ?? []) as { purchase_order_id: string; access_key: string }[]).forEach(r => {
                        const num = nfNumber(r.access_key);
                        if (!num) return;
                        (byOrder[r.purchase_order_id] ??= []).push(num);
                    });
                    setNfeNumbersByOrderId(byOrder);
                    setEmpreendimentoByProject(empMap);
                }
            } catch (error) {
                console.error("Erro ao carregar pedidos:", error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [version, orgId]);

    const loadOrders = async () => {
        try {
            setLoading(true);
            const data = await orderService.listOrders();
            setOrders(data);
            setSelectedIds(new Set());
        } catch (error) {
            console.error("Erro ao carregar pedidos:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string, number: string) => {
        const ok = await confirm({
            title: `Excluir o pedido ${number}?`,
            message: 'Esta ação não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            setLoading(true);
            await orderService.deleteOrder(id);
            await loadOrders();
        } catch (error: any) {
            console.error("Erro ao excluir pedido:", error);
            notify(`Erro ao excluir pedido: ${error.message || 'Erro desconhecido'}`, "error");
        } finally {
            setLoading(false);
        }
    };

    const canDeleteOrder = (status: string) =>
        !['Entregue', 'Recebido', 'Divergência'].includes(status);

    const handleDuplicate = async (id: string) => {
        try {
            setLoading(true);
            await orderService.duplicateOrder(id);
            await loadOrders();
            notify("Pedido duplicado com sucesso! O novo pedido está como Rascunho.");
        } catch (error) {
            console.error("Erro ao duplicar pedido:", error);
            // Mensagem crua: quando a obra/empreendimento está sem código, ela
            // explica o que cadastrar — engolir isso deixa o usuário sem saída.
            notify(error instanceof Error ? error.message : "Erro ao duplicar pedido.", "error");
        } finally {
            setLoading(false);
        }
    };

    const filteredOrders = React.useMemo(() => {
        const calculateTotal = (order: any) => totalEfetivoDoPedido(order.items);

        let filtered = (orders || []).filter(order => {
            const matchSearch =
                order.number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                order.supplierName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                order.projectName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                order.linkedProjectName?.toLowerCase().includes(searchTerm.toLowerCase());
            const matchNf = nfFilter === 'all' || !nfeNumbersByOrderId[order.id]?.length;
            return matchSearch && matchNf;
        });

        filtered = applyFilterRules(filtered, advancedFilters.rules, advancedFields,
            (order, key) => getAdvancedFilterValue(order, key, empreendimentoByProject));

        // TableUtils sort takes priority when set
        if (tableColumns.sortColumn) {
            const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
            return [...filtered].sort((a, b) => {
                if (tableColumns.sortColumn === 'number') return (a.number || '').localeCompare(b.number || '') * dir;
                if (tableColumns.sortColumn === 'empreendimento') {
                    const na = resolveOrderEmpreendimento(a, empreendimentoByProject)?.name || '';
                    const nb = resolveOrderEmpreendimento(b, empreendimentoByProject)?.name || '';
                    return na.localeCompare(nb) * dir;
                }
                if (tableColumns.sortColumn === 'obra') {
                    const na = a.projectClassification === 'ORCAMENTO' ? (a.linkedProjectName || '') : a.projectName || '';
                    const nb = b.projectClassification === 'ORCAMENTO' ? (b.linkedProjectName || '') : b.projectName || '';
                    return na.localeCompare(nb) * dir;
                }
                if (tableColumns.sortColumn === 'costCenter') return (a.costCenter || '').localeCompare(b.costCenter || '') * dir;
                if (tableColumns.sortColumn === 'chartOfAccounts') return (a.chartOfAccounts || '').localeCompare(b.chartOfAccounts || '') * dir;
                if (tableColumns.sortColumn === 'organization') return (a.organizationName || '').localeCompare(b.organizationName || '') * dir;
                if (tableColumns.sortColumn === 'supplier') return (a.supplierName || '').localeCompare(b.supplierName || '') * dir;
                if (tableColumns.sortColumn === 'date') return (new Date(a.created_at || '').getTime() - new Date(b.created_at || '').getTime()) * dir;
                if (tableColumns.sortColumn === 'value') return (calculateTotal(a) - calculateTotal(b)) * dir;
                if (tableColumns.sortColumn === 'orcamento') {
                    const na = a.projectClassification === 'ORCAMENTO' ? (a.projectName || '') : '-';
                    const nb = b.projectClassification === 'ORCAMENTO' ? (b.projectName || '') : '-';
                    return na.localeCompare(nb) * dir;
                }
                if (tableColumns.sortColumn === 'items') {
                    const ca = a.items?.length || 0;
                    const cb = b.items?.length || 0;
                    return (ca - cb) * dir;
                }
                if (tableColumns.sortColumn === 'status') {
                    // Mesma lista (na ordem do fluxo) do filtro avançado — a cópia à mão
                    // não tinha 'Em Negociação' e mandava esses pedidos para o fim.
                    const statusOrder: string[] = Object.keys(ORDER_STATUS_KEYS);
                    const oa = statusOrder.indexOf(a.status) >= 0 ? statusOrder.indexOf(a.status) : 99;
                    const ob = statusOrder.indexOf(b.status) >= 0 ? statusOrder.indexOf(b.status) : 99;
                    return (oa - ob) * dir;
                }
                return 0;
            });
        }

        return filtered;
    }, [orders, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection, nfFilter, nfeNumbersByOrderId, advancedFilters.rules, advancedFields, empreendimentoByProject]);

    // "Agrupar" só no modo lista (a grade não tem linha de grupo).
    const groupBy = agrupamento.campo;
    const agrupando = viewMode === 'list' && groupBy !== 'none';
    const grupos = React.useMemo(() => {
        if (groupBy === 'none') return [];
        const chave = (o: any): ChaveDeGrupo => {
            switch (groupBy) {
                case 'status': return chavePorNome(o.status);
                case 'organizacao': return chavePorNome(o.organizationName);
                case 'fornecedor': return chavePorNome(o.supplierName);
                case 'obra': return chavePorNome(o.projectClassification === 'ORCAMENTO' ? o.linkedProjectName : o.projectName);
                case 'empreendimento': return chavePorNome(resolveOrderEmpreendimento(o, empreendimentoByProject)?.name);
                case 'centro_custo': return chavePorNome(o.costCenter);
                case 'plano_contas': return chavePorNome(o.chartOfAccounts);
                case 'data': return chavePorMes(o.created_at ? String(o.created_at) : null);
            }
        };
        return agruparLinhas(filteredOrders, {
            chave,
            semRotulo: SEM_GRUPO[groupBy],
            valor: o => totalEfetivoDoPedido(o.items),
            ordem: groupBy === 'status' ? Object.keys(ORDER_STATUS_KEYS).map(s => s.toLowerCase()) : groupBy === 'data' ? 'chave' : 'aparicao',
            direcao: agrupamento.direcao,
        });
    }, [groupBy, agrupamento.direcao, filteredOrders, empreendimentoByProject]);
    /** Linhas na ordem da tela, sem os grupos recolhidos — base do "selecionar todos" e do Shift+clique. */
    const linhasNaTela = React.useMemo(
        () => (agrupando ? linhasDaTela(grupos, agrupamento.recolhidos) : filteredOrders),
        [agrupando, grupos, agrupamento.recolhidos, filteredOrders],
    );
    const entradas: EntradaDaTela<any>[] = React.useMemo(
        () => (agrupando ? entradasDaPagina(grupos, agrupamento.recolhidos) : filteredOrders.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupando, grupos, agrupamento.recolhidos, filteredOrders],
    );

    /** Selecionáveis NA TELA (sem os grupos recolhidos) — base do "selecionar todos". */
    const selectableVisible = React.useMemo(
        () => linhasNaTela.filter(o => canDeleteOrder(o.status)),
        [linhasNaTela],
    );
    /** Selecionados do recorte inteiro (inclui grupo recolhido depois de marcado) — base do lote. */
    const selectedVisible = React.useMemo(
        () => filteredOrders.filter(o => canDeleteOrder(o.status) && selectedIds.has(o.id)),
        [filteredOrders, selectedIds],
    );
    const allVisibleSelected = selectableVisible.length > 0 && selectableVisible.every(o => selectedIds.has(o.id));

    function toggleRow(id: string) {
        setSelectedIds(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    }
    // §10.1: Shift+clique seleciona o intervalo entre a última linha marcada e a atual.
    function handleRowCheck(id: string, index: number, shiftKey: boolean) {
        if (shiftKey && lastCheckedIndex !== null) {
            const [start, end] = lastCheckedIndex < index ? [lastCheckedIndex, index] : [index, lastCheckedIndex];
            const rangeIds = linhasNaTela.slice(start, end + 1)
                .filter(o => canDeleteOrder(o.status))
                .map(o => o.id);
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
                selectableVisible.forEach(o => next.delete(o.id));
                return next;
            }
            const next = new Set(prev);
            selectableVisible.forEach(o => next.add(o.id));
            return next;
        });
    }
    const clearSelection = () => setSelectedIds(new Set());

    async function handleBulkDelete() {
        const alvos = selectedVisible;
        if (alvos.length === 0) return;
        const ok = await confirm({
            title: `Excluir ${alvos.length} pedido${alvos.length !== 1 ? 's' : ''}?`,
            message: 'Esta ação não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        setBulkLoading(true);
        const falhas: string[] = [];
        let okCount = 0;
        for (const o of alvos) {
            try {
                await orderService.deleteOrder(o.id);
                okCount++;
            } catch {
                falhas.push(o.number || o.id);
            }
        }
        setSelectedIds(new Set());
        await loadOrders();
        setBulkLoading(false);
        if (falhas.length) {
            notify(`${okCount} excluído(s). Falha em ${falhas.length}: ${falhas.join(', ')}`, 'error');
        } else {
            notify(`${okCount} pedido(s) excluído(s) com sucesso.`);
        }
    }

    if (isMobile && !listaCompletaNoCelular) {
        return <PedidoFastMobile onAbrirListaCompleta={() => setListaCompletaNoCelular(true)} onVerPedido={onViewDetails} />;
    }

    return (
        <>
        <div className="space-y-6">
            {/* Título e botões: os botões descem para baixo do título quando não cabem (§20 — título
                nunca espremido). Era `flex-col md:flex-row`: entre 768 e ~1100 px o título quebrava
                palavra por palavra ("Pedidos / de / Compra") para caber ao lado dos botões. */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="min-w-0 flex-[1_1_20rem]">
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">Pedidos de Compra</h1>
                    <p className="text-gray-400 text-sm mt-1.5 font-medium">Gerencie suas cotações e pedidos de materiais com precisão executiva.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 ml-auto">
                    <button
                        type="button"
                        onClick={() => setPreferenciasAbertas(true)}
                        title="Padrões que já vêm preenchidos em todo pedido novo"
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 font-medium text-[13px] transition-all active:scale-95"
                    >
                        <SlidersHorizontal className="w-[15px] h-[15px]" />
                        Preferências
                    </button>
                    <button
                        type="button"
                        onClick={() => setFastAberto(true)}
                        title="Compra de balcão já feita: foto da nota + obra, e o app cria o pedido"
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 font-medium text-[13px] transition-all active:scale-95"
                    >
                        <Zap className="w-[15px] h-[15px] text-violet-600" />
                        Pedido Fast
                    </button>
                    <button
                        onClick={onCreateNew}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
                    >
                        <Plus className="w-[15px] h-[15px]" />
                        Novo pedido
                    </button>
                </div>
            </div>

            {/* Dashboard Cards */}
            {(() => {
                const kpis = kpiService.compute(orders);
                const valorTotal = orders.reduce((sum, order) => sum + totalEfetivoDoPedido(order.items), 0);
                const divergenceHigh = kpis.divergenceRate !== null && kpis.divergenceRate > 20;
                return (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <KpiCard
                            shadow={false}
                            size="sm"
                            label="Total de Pedidos"
                            value={orders.length}
                            sub="Todos os pedidos registrados"
                            icon={<Package className="w-4 h-4" />}
                            color="blue"
                        />
                        <KpiCard
                            shadow={false}
                            size="sm"
                            label="Valor Total"
                            value={new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(valorTotal)}
                            sub="Soma de todos os pedidos"
                            icon={<DollarSign className="w-4 h-4" />}
                            color="emerald"
                        />
                        <KpiCard
                            shadow={false}
                            size="sm"
                            label="Em Aberto"
                            value={orders.filter(o => ['Rascunho', 'Enviado'].includes(o.status)).length}
                            sub="Rascunhos e Enviados"
                            icon={<Filter className="w-4 h-4" />}
                            color="amber"
                            pulse
                        />
                        <KpiCard
                            shadow={false}
                            size="sm"
                            label="Taxa de Divergência"
                            value={kpis.divergenceRate !== null ? `${kpis.divergenceRate}%` : '—'}
                            sub={`${kpis.divergenceCount} divergência(s) em ${kpis.divergenceCount + kpis.receivedCount} pedido(s)`}
                            icon={<AlertTriangle className="w-4 h-4" />}
                            color={divergenceHigh ? 'red' : 'amber'}
                        />
                    </div>
                );
            })()}

            {/* Toolbar acoplada à tabela (§5.2, padrão OpuraDocsModule/GED) — toolbar e
                conteúdo dividem um único card (border/rounded/shadow só no container
                pai); a costura visível entre os dois é o border-b da toolbar. */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="flex flex-wrap gap-2.5 items-center p-2 border-b border-gray-100 bg-white">
                <div className="relative flex-[1_1_16rem] min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar por número ou fornecedor..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                    />
                </div>

                <button
                    onClick={() => setNfFilter(f => f === 'sem-nf' ? 'all' : 'sem-nf')}
                    title={nfFilter === 'sem-nf' ? 'Mostrando apenas pedidos sem NF-e — clique para ver todos' : 'Filtrar pedidos sem NF-e vinculada'}
                    className={`flex items-center gap-1.5 h-9 px-3 rounded-[6px] transition-all active:scale-95 text-sm font-medium whitespace-nowrap ${
                        nfFilter === 'sem-nf'
                            ? 'bg-amber-500 text-white'
                            : 'bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white'
                    }`}
                >
                    <FileCheck className="w-4 h-4" />
                    Sem NF-e
                </button>

                <button
                    onClick={loadOrders}
                    className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                    title="Atualizar"
                >
                    <RefreshCw className="w-4 h-4" />
                </button>

                <div className="flex items-center h-9">
                    <AdvancedFilterPanel fields={advancedFields} state={advancedFilters} />
                </div>

                {/* Agrupar — guia de UI §6.12. Só no modo lista. */}
                {viewMode === 'list' && (
                    <AgruparControles
                        opcoes={OPCOES_AGRUPAR}
                        campo={groupBy}
                        onCampo={agrupamento.setCampo}
                        direcao={agrupamento.direcao}
                        onDirecao={agrupamento.setDirecao}
                        chavesDosGrupos={grupos.map(g => g.key)}
                        algumRecolhido={agrupamento.recolhidos.size > 0}
                        onAlternarTodos={agrupamento.alternarTodos}
                        title="Agrupar os pedidos"
                    />
                )}

                <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                    <ColumnConfigButton
                        columns={COLUMNS.filter(c => c.key !== 'actions')}
                        visibleColumns={tableColumns.visibleColumns}
                        showColumnConfig={tableColumns.showColumnConfig}
                        onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                        onToggleColumn={tableColumns.toggleColumn}
                        onReset={tableColumns.resetColumns}
                    />
                    {/* Autofit sob comando explícito — nunca automático (§6.1.2).
                        Duplo clique no divisor segue "restaurar padrão". Só em modo
                        lista: no modo blocos não há coluna para ajustar. */}
                    {viewMode === 'list' && (
                        <button
                            onClick={() => cols.autoFit()}
                            className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                            title="Ajustar largura das colunas ao conteúdo"
                        >
                            <MoveHorizontal className="w-4 h-4" />
                        </button>
                    )}
                    <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
                    <button
                        onClick={() => setViewMode('grid')}
                        className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'grid'
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-400 hover:text-gray-600'
                            }`}
                        title="Visualização em Grade"
                    >
                        <LayoutDashboard className="w-4 h-4" />
                    </button>
                    <button
                        onClick={() => setViewMode('list')}
                        className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'list'
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-400 hover:text-gray-600'
                            }`}
                        title="Visualização em Lista"
                    >
                        <Table2 className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* Barra de ação em massa (F3, só na visão em lista) — fixa no rodapé, fora do fluxo (§10) */}
            {viewMode === 'list' && selectedVisible.length > 0 && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-900/20">
                    <span className="flex-1 text-sm font-bold whitespace-nowrap">
                        {selectedVisible.length} selecionado{selectedVisible.length !== 1 ? 's' : ''}
                        <span className="ml-2 font-normal opacity-75">
                            · {formatMoney(selectedVisible.reduce((sum, o) => sum + totalEfetivoDoPedido(o.items), 0))}
                        </span>
                    </span>
                    <button
                        onClick={handleBulkDelete}
                        disabled={bulkLoading}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-blue-700 text-sm font-semibold hover:bg-blue-50 disabled:opacity-60 transition-colors"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir
                    </button>
                    <button
                        onClick={clearSelection}
                        className="flex items-center gap-2 px-3 py-2 bg-blue-500 rounded-xl font-bold text-sm uppercase tracking-widest hover:bg-blue-400 transition-colors"
                    >
                        <X className="w-3.5 h-3.5" />
                        Desmarcar
                    </button>
                </div>
            )}

            {/* List — sem bg/border/rounded próprios: já está dentro do card acoplado
                toolbar+conteúdo (ver abertura acima) */}
            {loading ? (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-2 text-gray-500">Carregando pedidos...</p>
                </div>
            ) : filteredOrders.length > 0 ? (
                viewMode === 'list' ? (
                    <div>
                        <div className="overflow-x-auto">
                        <table ref={cols.tableRef} data-fixas={2} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                {/* checkbox */}
                                <col style={{ width: '40px' }} />
                                {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio, para a
                                    borda de "Ações" não andar a cada redimensionamento. */}
                                <col />
                                {tableColumns.visibleColumns.includes('actions') && <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />}
                            </colgroup>
                            {/* thead em sentence case (§6.2) — escala compacta; uppercase={false} porque
                                SortableHeader força uppercase internamente por padrão. */}
                            <thead>
                                <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
                                        <input
                                            type="checkbox"
                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                                            checked={allVisibleSelected}
                                            disabled={selectableVisible.length === 0}
                                            onChange={toggleAllVisible}
                                            title="Selecionar todos (excluíveis)"
                                        />
                                    </th>
                                    {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                        const def = ORDER_COLUMN_HEADERS[key];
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
                                        <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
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
                                            colSpan={1 + tableColumns.orderedVisibleColumns.filter(k => k !== 'actions').length + 1 + (tableColumns.visibleColumns.includes('actions') ? 1 : 0)}
                                            onAlternar={agrupamento.alternar} tituloTotal="Soma do valor total dos pedidos do grupo" />
                                    );
                                    const order = e.item;
                                    const rowIndex = e.indice;
                                    return (
                                    <tr
                                        key={order.id}
                                        className={`hover:bg-blue-50/50 transition-colors cursor-pointer group ${selectedIds.has(order.id) ? 'bg-blue-50/60' : ''}`}
                                        onClick={() => onViewDetails(order.id)}
                                    >
                                        <td className="w-10 px-4 py-2.5 border-r border-gray-100 text-center" onClick={e => e.stopPropagation()}>
                                            {canDeleteOrder(order.status) ? (
                                                <input
                                                    type="checkbox"
                                                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                    title="Dica: segure Shift e clique para selecionar um intervalo"
                                                    checked={selectedIds.has(order.id)}
                                                    onChange={(e) => handleRowCheck(order.id, rowIndex, (e.nativeEvent as MouseEvent).shiftKey)}
                                                />
                                            ) : null}
                                        </td>
                                        {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                            <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                {renderOrderCell(key, order, { nfeNumbersByOrderId, empreendimentoByProject })}
                                            </td>
                                        ))}
                                        {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                        <td aria-hidden="true" className="border-r border-gray-100"></td>
                                        {tableColumns.visibleColumns.includes('actions') && (
                                            <td className="px-6 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); onViewDetails(order.id); }}
                                                        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-[6px] transition-all"
                                                    >
                                                        Ver Detalhes
                                                    </button>
                                                    <ActionIconButton kind="edit" className="ml-1" title="Editar Pedido" onClick={(e) => { e.stopPropagation(); onEdit?.(order.id); }} />
                                                    <ActionIconButton kind="duplicate" title="Duplicar Pedido" onClick={(e) => { e.stopPropagation(); handleDuplicate(order.id); }} />
                                                    <InlineDisclosureMenu
                                                        menuItems={[
                                                            {
                                                                icon: <Truck className="w-[18px] h-[18px]" />,
                                                                label: 'Logística',
                                                                onClick: () => onViewLogistics(order.id),
                                                            },
                                                        ]}
                                                        showDelete
                                                        onDelete={async () => {
                                                            try {
                                                                setLoading(true);
                                                                await orderService.deleteOrder(order.id);
                                                                await loadOrders();
                                                            } catch (error: any) {
                                                                notify(`Erro ao excluir pedido: ${error.message || 'Erro desconhecido'}`, 'error');
                                                            } finally {
                                                                setLoading(false);
                                                            }
                                                        }}
                                                        deleteDisabled={!canDeleteOrder(order.status)}
                                                        deleteDisabledTitle={!canDeleteOrder(order.status) ? `Pedido "${order.status}" não pode ser excluído` : undefined}
                                                    />
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        </div>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-4">
                        {filteredOrders.map(order => (
                            <div
                                key={order.id}
                                className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm hover:shadow-xl transition-all group overflow-hidden relative cursor-pointer"
                                onClick={() => onViewDetails(order.id)}
                            >
                                <div className="flex justify-between items-start mb-6">
                                    <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl group-hover:bg-blue-600 group-hover:text-white transition-all">
                                        <Package className="w-6 h-6" />
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                        {!!nfeNumbersByOrderId[order.id]?.length && (
                                            <span className="inline-flex items-center gap-1 text-sm font-normal text-emerald-600">
                                                <FileCheck className="w-4 h-4 shrink-0" />NF-e: {nfeNumbersByOrderId[order.id].join(', ')}
                                            </span>
                                        )}
                                        <StatusBadge status={order.status} fob={ehFob(order.deliveryMethod)} />
                                    </div>
                                </div>

                                <h3 className="text-lg font-bold text-gray-900 mb-1">
                                    {order.number || order.id.slice(0, 8)}
                                    {order.origem === 'FAST' && <MarcaFast />}
                                </h3>
                                {/* Estilo herdado do card legado (uppercase/bold) — mantido para o
                                    bloco não ficar com duas tipografias; migração do card é outro escopo. */}
                                <p className="text-xs text-gray-400 font-bold uppercase tracking-widest mb-1">
                                    Fornecedor: {order.supplierName || 'Não especificado'}
                                </p>
                                <p className="text-xs text-gray-400 font-bold uppercase tracking-widest mb-6">
                                    Empreendimento: {resolveOrderEmpreendimento(order, empreendimentoByProject)?.name || 'Não vinculado'}
                                </p>

                                <div className="grid grid-cols-2 gap-4 py-4 border-t border-gray-50 mb-6">
                                    <div>
                                        <p className="text-xs text-gray-400 font-semibold uppercase tracking-widest mb-1">Pedido</p>
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                                            <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                                            {order.created_at ? new Date(order.created_at).toLocaleDateString('pt-BR') : '-'}
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-400 font-semibold uppercase tracking-widest mb-1">Entrega</p>
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                                            <Clock className="w-3.5 h-3.5 text-blue-500" />
                                            {order.deliveryDate ? formatDateBR(order.deliveryDate) : '-'}
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-400 font-semibold uppercase tracking-widest mb-1">Itens</p>
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                                            <Package className="w-3.5 h-3.5 text-blue-500" />
                                            {order.items?.length || 0} Materiais
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between pt-6 border-t border-gray-50">
                                    <div className="flex flex-col">
                                        <p className="text-xs text-gray-400 font-semibold uppercase tracking-widest mb-1">Total</p>
                                        <span className="text-base font-bold text-gray-900">
                                            {formatMoney(totalEfetivoDoPedido(order.items))}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                        <button
                                            onClick={() => onViewDetails(order.id)}
                                            className="flex items-center gap-2 bg-gray-50 text-gray-900 px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-600 hover:text-white transition-all shadow-sm active:scale-95"
                                        >
                                            Ver Detalhes <ArrowRight className="w-3.5 h-3.5" />
                                        </button>
                                        <ActionIconButton kind="edit" className="ml-2" title="Editar Pedido" onClick={() => onEdit?.(order.id)} />
                                        <ActionIconButton kind="duplicate" title="Duplicar Pedido" onClick={() => handleDuplicate(order.id)} />
                                        <InlineDisclosureMenu
                                            menuItems={[
                                                {
                                                    icon: <Truck className="w-[18px] h-[18px]" />,
                                                    label: 'Logística',
                                                    onClick: () => onViewLogistics(order.id),
                                                },
                                            ]}
                                            showDelete
                                            onDelete={async () => {
                                                try {
                                                    setLoading(true);
                                                    await orderService.deleteOrder(order.id);
                                                    await loadOrders();
                                                } catch (error: any) {
                                                    notify(`Erro ao excluir pedido: ${error.message || 'Erro desconhecido'}`, 'error');
                                                } finally {
                                                    setLoading(false);
                                                }
                                            }}
                                            deleteDisabled={!canDeleteOrder(order.status)}
                                            deleteDisabledTitle={!canDeleteOrder(order.status) ? `Pedido "${order.status}" não pode ser excluído` : undefined}
                                        />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )
            ) : (
                <div className="text-center py-12">
                    <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum pedido encontrado</h3>
                    <p className="text-sm text-gray-500 mb-6">Comece criando um novo pedido de compra para suas obras.</p>
                    <button
                        onClick={onCreateNew}
                        className="text-blue-600 font-bold hover:underline"
                    >
                        Criar meu primeiro pedido
                    </button>
                </div>
            )}
            </div>
        </div>

        <PreferenciasPedidoSheet open={preferenciasAbertas} onClose={() => setPreferenciasAbertas(false)} notify={notify} />

        <Sheet open={fastAberto} onClose={() => { setFastAberto(false); setFastPendente(false); }} size="lg" dirty={fastPendente}>
            <SheetHeader onClose={async () => {
                // O X do cabeçalho não passa pela guarda `dirty` do Sheet (só Esc/fundo passam) — §25.
                if (fastPendente && !(await confirm({
                    title: 'Sair sem criar o pedido?',
                    message: 'A foto já tirada não vira pedido se você fechar agora.',
                    variant: 'warning',
                    confirmLabel: 'Fechar',
                    cancelLabel: 'Continuar',
                }))) return;
                setFastAberto(false);
                setFastPendente(false);
            }}>
                <SheetTitle>Pedido Fast</SheetTitle>
                <SheetDescription>Compra de balcão já feita: foto da nota ou recibo e a obra.</SheetDescription>
            </SheetHeader>
            <SheetPanel className="px-6 py-5 bg-gray-50">
                {/* key: reabrir o Sheet começa um pedido novo */}
                {fastAberto && (
                    <PedidoFastFluxo
                        fonte={fontePedidoFastLogado}
                        obras={obrasDoFast}
                        onPendenteChange={setFastPendente}
                        // O Edge não devolve o pedido mapeado (obra, fornecedor, empreendimento):
                        // recarregar é a exceção que o §22 admite.
                        onCriado={() => { void loadOrders(); }}
                        onVerPedido={(id) => { setFastAberto(false); onViewDetails(id); }}
                    />
                )}
            </SheetPanel>
        </Sheet>

        {/* Notification toast */}
        {notification && (
            <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                {notification.message}
            </div>
        )}
        </>
    );
};

export default SupplyChainOrderList;
