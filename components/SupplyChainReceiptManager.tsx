import React from 'react';
import { Truck, Search, RefreshCw, AlertTriangle, Clock, Camera, MoveHorizontal } from 'lucide-react';
import { orderService } from '../services/orderService';
import { empreendimentoService } from '../services/empreendimentoService';
import { useOrgContext } from '../hooks/useOrgContext';
import EmpreendimentoCell, { resolveOrderEmpreendimento } from './empreendimento/EmpreendimentoCell';
import { PurchaseOrder } from '../types';
import OrderReceiptModal from './OrderReceiptModal';
import RecebimentoMobile from './suprimentos/recebimento/RecebimentoMobile';
import { podeReceber } from '../lib/recebimento';
import { fraseDoFinanceiro } from '../services/recebimentoFonte';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { KpiCard } from './ui/KpiCard';
import TabsBar, { TabsBarItem } from './ui/TabsBar';
import { useToast } from '../hooks/useToast';
import { totalEfetivoDoPedido } from '../utils/pedidoItemValor';
import { agruparLinhas, chavePorMes, chavePorNome, entradasDaPagina, type ChaveDeGrupo, type EntradaDaTela } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { ehFob, rotuloStatusLogistico } from '../utils/formaEntrega';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

const COLUMNS: ColumnConfig[] = [
    { key: 'number', label: 'Número', sortable: true },
    { key: 'empreendimento', label: 'Empreendimento', sortable: true },
    { key: 'obra', label: 'Obra', sortable: true },
    { key: 'orcamento', label: 'Orçamento', sortable: true },
    { key: 'supplier', label: 'Fornecedor', sortable: true },
    { key: 'status', label: 'Status Logístico', sortable: true },
    { key: 'date', label: 'Previsão', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Abas de recorte por status logístico (§19.1 via TabsBar). 'pending' agrupa os
// quatro status anteriores ao checkout; 'divergent' já era aceito pelo filtro mas
// não tinha botão — a aba expõe o que o KPI "Divergências" já contava.
type ReceiptTab = 'all' | 'pending' | 'received' | 'divergent';
const PENDING_STATUSES = ['Confirmado', 'Separação', 'Em Trânsito', 'Entregue'];

// Larguras padrão de coluna — redimensionável via useResizableColumns (§6.1).
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    number: 123, empreendimento: 184, obra: 180, orcamento: 160, supplier: 200, status: 178, date: 150, actions: 210,
};

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica de fora: é renderizada fixa fora do drag.
const RECEIPT_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    number: { label: 'Número', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    empreendimento: { label: 'Empreendimento', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    obra: { label: 'Obra', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    orcamento: { label: 'Orçamento', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    supplier: { label: 'Fornecedor', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    status: { label: 'Status Logístico', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    date: { label: 'Previsão', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// "Agrupar" — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
// A tabela não tem coluna de valor: o cabeçalho do grupo mostra só a contagem.
type CampoAgrupar = 'status' | 'fornecedor' | 'obra' | 'empreendimento' | 'previsao';
const OPCOES_AGRUPAR: { value: CampoAgrupar; label: string }[] = [
    { value: 'status', label: 'Status logístico' },
    { value: 'fornecedor', label: 'Fornecedor' },
    { value: 'obra', label: 'Obra' },
    { value: 'empreendimento', label: 'Empreendimento' },
    { value: 'previsao', label: 'Previsão (mês)' },
];
const SEM_GRUPO: Record<CampoAgrupar, string> = { status: 'Sem status', fornecedor: 'Sem fornecedor', obra: 'Sem obra', empreendimento: 'Sem empreendimento', previsao: 'Sem previsão' };
const ORDEM_STATUS_LOGISTICO = ['confirmado', 'separação', 'em trânsito', 'entregue', 'recebido', 'divergência'];

// Badge de status — sem estado próprio, movida para escopo de módulo para poder
// ser usada dentro de renderReceiptCell (função pura, fora do componente).
// FOB: texto pelo `rotuloStatusLogistico`, cor pelo status gravado.
const ReceiptStatusBadge = ({ status, fob = false }: { status: string; fob?: boolean }) => {
    const colors: Record<string, string> = {
        'Confirmado': 'text-gray-800',
        'Separação': 'text-blue-700',
        'Em Trânsito': 'text-indigo-800',
        'Entregue': 'text-amber-800',
        'Recebido': 'text-green-800',
        'Divergência': 'text-red-600',
    };
    return (
        <span className={`text-sm font-normal ${colors[status] || 'text-gray-600'}`}>
            {rotuloStatusLogistico(status, fob)}
        </span>
    );
};

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna.
function renderReceiptCell(
    key: string,
    order: PurchaseOrder,
    ctx: { empreendimentoByProject: Record<string, { id: string; name: string; towerName?: string }> },
): React.ReactNode {
    switch (key) {
        case 'number':
            return <span className="text-sm font-normal text-gray-600">#{order.number || order.id.slice(0, 8)}</span>;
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
        case 'supplier':
            return <span className="text-gray-700 text-sm font-normal">{order.supplierName}</span>;
        case 'status':
            return <ReceiptStatusBadge status={order.status} fob={ehFob(order.deliveryMethod)} />;
        case 'date':
            return (
                <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-gray-300" />
                    <span className="text-sm font-normal text-gray-600">
                        {order.deliveryDate ? new Date(order.deliveryDate).toLocaleDateString() : '-'}
                    </span>
                </div>
            );
        default:
            return null;
    }
}

interface SupplyChainReceiptManagerProps {
    onViewOrder: (id: string) => void;
}

const SupplyChainReceiptManager: React.FC<SupplyChainReceiptManagerProps> = ({ onViewOrder }) => {
    const [orders, setOrders] = React.useState<PurchaseOrder[]>([]);
    // Celular (< 768 px, lido uma vez — mesmo arranjo de SupplyChainOrderList): abre o
    // Recebimento mobile; a lista do computador continua a um toque.
    // docs/planos/2026-11-27-recebimento-mobile.md (Fase 4)
    const [isMobile] = React.useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
    const [listaCompletaNoCelular, setListaCompletaNoCelular] = React.useState(false);
    const naVersaoMobile = isMobile && !listaCompletaNoCelular;
    // A tela não recebe organização por prop — `useOrgContext` é a fonte oficial
    // (CLAUDE.md regra #5). `orgId` nulo = "Todas": não bloqueia, a RLS recorta.
    const { orgId } = useOrgContext();
    // Obra → empreendimento: o pedido não tem FK para empreendimento.
    const [empreendimentoByProject, setEmpreendimentoByProject] = React.useState<Record<string, { id: string; name: string; towerName?: string }>>({});
    const [loading, setLoading] = React.useState(true);
    const [searchTerm, setSearchTerm] = usePersistedState<string>('supplyChainReceiptFilters:search', '');
    const [filterStatus, setFilterStatus] = usePersistedState<ReceiptTab>('supplyChainReceiptFilters:status', 'all');
    const agrupamento = useAgrupamento<CampoAgrupar>('supplyChainReceiptFilters:groupBy');
    const [selectedOrder, setSelectedOrder] = React.useState<PurchaseOrder | null>(null);
    const [showReceiptModal, setShowReceiptModal] = React.useState(false);
    const { localToast, showToast } = useToast();
    const tableColumns = useTableColumns(COLUMNS, 'supplyChainReceiptColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'supplyChainReceiptColWidths');
    // Largura total = soma exata das colunas visíveis. NUNCA w-full/100% junto com
    // table-layout:fixed (§6.1).
    const tableTotalWidth = COLUMNS.filter(c => c.key !== 'actions')
        .reduce((sum, c) => sum + (tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0), 0)
        + cols.getWidth('actions');

    const loadOrders = async () => {
        try {
            setLoading(true);
            const data = await orderService.listOrders();
            // Filter only relevant statuses for receipt management
            const relevantStatuses = ['Confirmado', 'Separação', 'Em Trânsito', 'Entregue', 'Recebido', 'Divergência'];
            // REGRA #5 (28/11/2026, pedido do usuário): com uma organização no topo, só os
            // pedidos dela — antes a lista mostrava todas as orgs do usuário mesmo assim.
            // "Todas" (orgId nulo) não filtra: a RLS recorta.
            const filtered = data.filter(o => relevantStatuses.includes(o.status) && (!orgId || o.organizationId === orgId));
            setOrders(filtered);
        } catch (error) {
            console.error("Erro ao carregar pedidos para recebimento:", error);
            showToast('Erro ao carregar pedidos para recebimento', 'error');
        } finally {
            setLoading(false);
        }
    };

    React.useEffect(() => {
        // Na versão mobile a lista vem do Recebimento mobile; carrega ao abrir a completa.
        if (naVersaoMobile) return;
        loadOrders();
    }, [naVersaoMobile, orgId]);

    React.useEffect(() => {
        let cancelled = false;
        empreendimentoService.mapObrasToEmpreendimentos(orgId)
            .then(map => { if (!cancelled) setEmpreendimentoByProject(map); })
            .catch(() => { if (!cancelled) setEmpreendimentoByProject({}); });
        return () => { cancelled = true; };
    }, [orgId]);

    const filteredOrders = React.useMemo(() => {
        const calculateTotal = (order: PurchaseOrder) => totalEfetivoDoPedido(order.items);

        return orders
            .filter(order => {
                const matchesSearch = (
                    order.number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    order.supplierName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    order.projectName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    order.linkedProjectName?.toLowerCase().includes(searchTerm.toLowerCase())
                );
                const matchesStatus = filterStatus === 'all' ? true :
                    filterStatus === 'pending' ? PENDING_STATUSES.includes(order.status) :
                        filterStatus === 'received' ? order.status === 'Recebido' :
                            filterStatus === 'divergent' ? order.status === 'Divergência' : true;
                return matchesSearch && matchesStatus;
            })
            .sort((a, b) => {
                const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
                
                if (tableColumns.sortColumn === 'date') {
                    return (new Date(a.deliveryDate || '').getTime() - new Date(b.deliveryDate || '').getTime()) * dir;
                }
                if (tableColumns.sortColumn === 'obra') {
                    const nameA = a.projectClassification === 'ORCAMENTO' ? (a.linkedProjectName || '') : (a.projectName || '');
                    const nameB = b.projectClassification === 'ORCAMENTO' ? (b.linkedProjectName || '') : (b.projectName || '');
                    return nameA.localeCompare(nameB) * dir;
                }
                if (tableColumns.sortColumn === 'empreendimento') {
                    const nameA = resolveOrderEmpreendimento(a, empreendimentoByProject)?.name || '';
                    const nameB = resolveOrderEmpreendimento(b, empreendimentoByProject)?.name || '';
                    return nameA.localeCompare(nameB) * dir;
                }
                if (tableColumns.sortColumn === 'orcamento') {
                    const nameA = a.projectClassification === 'ORCAMENTO' ? (a.projectName || '') : '';
                    const nameB = b.projectClassification === 'ORCAMENTO' ? (b.projectName || '') : '';
                    return nameA.localeCompare(nameB) * dir;
                }
                if (tableColumns.sortColumn === 'supplier') {
                    return (a.supplierName || '').localeCompare(b.supplierName || '') * dir;
                }
                if (tableColumns.sortColumn === 'number') {
                    return (a.number || '').localeCompare(b.number || '') * dir;
                }
                if (tableColumns.sortColumn === 'status') {
                    return (a.status || '').localeCompare(b.status || '') * dir;
                }

                // Default fallback: Prioritize 'Entregue' and 'Em Trânsito' se não tiver ordenação ativa
                const priorityOrder: Record<string, number> = {
                    'Entregue': 0,
                    'Em Trânsito': 1,
                    'Confirmado': 2,
                    'Separação': 3,
                    'Divergência': 4,
                    'Recebido': 5
                };
                return (priorityOrder[a.status] || 99) - (priorityOrder[b.status] || 99);
            });
    }, [orders, searchTerm, filterStatus, tableColumns.sortColumn, tableColumns.sortDirection, empreendimentoByProject]);

    const groupBy = agrupamento.campo;
    const agrupando = groupBy !== 'none';
    const grupos = React.useMemo(() => {
        if (groupBy === 'none') return [];
        const chave = (o: PurchaseOrder): ChaveDeGrupo => {
            switch (groupBy) {
                case 'status': return chavePorNome(o.status);
                case 'fornecedor': return chavePorNome(o.supplierName);
                case 'obra': return chavePorNome(o.projectClassification === 'ORCAMENTO' ? o.linkedProjectName : o.projectName);
                case 'empreendimento': return chavePorNome(resolveOrderEmpreendimento(o, empreendimentoByProject)?.name);
                case 'previsao': return chavePorMes(o.deliveryDate);
            }
        };
        return agruparLinhas(filteredOrders, {
            chave,
            semRotulo: SEM_GRUPO[groupBy],
            ordem: groupBy === 'status' ? ORDEM_STATUS_LOGISTICO : groupBy === 'previsao' ? 'chave' : 'aparicao',
            direcao: agrupamento.direcao,
        });
    }, [groupBy, agrupamento.direcao, filteredOrders, empreendimentoByProject]);
    const entradas: EntradaDaTela<PurchaseOrder>[] = React.useMemo(
        () => (agrupando ? entradasDaPagina(grupos, agrupamento.recolhidos) : filteredOrders.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupando, grupos, agrupamento.recolhidos, filteredOrders],
    );

    // Contadores das abas — sobre a lista completa (não a filtrada), para a aba
    // inativa dizer quantos itens tem antes do clique.
    const receiptTabs: TabsBarItem<ReceiptTab>[] = [
        { id: 'all', label: 'Todos', badge: orders.length },
        { id: 'pending', label: 'Pendentes', badge: orders.filter(o => PENDING_STATUSES.includes(o.status)).length },
        { id: 'received', label: 'Recebidos', badge: orders.filter(o => o.status === 'Recebido').length },
        { id: 'divergent', label: 'Divergências', badge: orders.filter(o => o.status === 'Divergência').length },
    ];

    if (naVersaoMobile) {
        return <RecebimentoMobile onAbrirListaCompleta={() => setListaCompletaNoCelular(true)} onVerPedido={onViewOrder} />;
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Gerenciamento de Recebimento</h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">Controle de entregas, conferência de carga e checkouts de obra.</p>
            </div>

            {/* Toolbar de abas — §19.1, antes dos KPIs (anatomia). O título não muda por
                aba: as abas recortam o mesmo assunto, não trocam de assunto. */}
            <TabsBar<ReceiptTab> tabs={receiptTabs} value={filterStatus} onChange={setFilterStatus} />

            {/* KPIs — mb-3 pelo ritmo do §20.1 (12px até a barra de busca) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-3">
                <KpiCard shadow={false} size="sm" label="Prontos para Checkout" value={orders.filter(o => o.status === 'Entregue').length} sub="Aguardando conferência de carga" icon={<Truck className="w-4 h-4" />} color="amber" />
                <KpiCard shadow={false} size="sm" label="Em Trânsito" value={orders.filter(o => o.status === 'Em Trânsito').length} sub="A caminho do local" icon={<Clock className="w-4 h-4" />} color="indigo" />
                <KpiCard shadow={false} size="sm" label="Divergências Em Aberto" value={orders.filter(o => o.status === 'Divergência').length} sub="Requerem atenção imediata" icon={<AlertTriangle className="w-4 h-4" />} color="red" pulse={orders.some(o => o.status === 'Divergência')} />
            </div>

            {/* Toolbar acoplada à tabela — §5.2: busca + atualizar + colunas/autofit e a
                tabela num único card; a única linha entre eles é o border-b da toolbar.
                Sem toggle grid/lista: esta tela só tem visão em lista (§5, nota). O
                recorte por status mora na barra de abas acima (§5.3: escopo ≠ busca). */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-2 border-b border-gray-100 bg-white">
            <div className="flex flex-wrap gap-2.5 items-center">
                <div className="relative flex-[1_1_16rem] min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar por número, fornecedor ou obra..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                    />
                </div>

                <button
                    onClick={loadOrders}
                    className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                    title="Atualizar"
                >
                    <RefreshCw className="w-4 h-4" />
                </button>

                {/* Agrupar — guia de UI §6.12 */}
                <AgruparControles
                    opcoes={OPCOES_AGRUPAR}
                    campo={groupBy}
                    onCampo={agrupamento.setCampo}
                    direcao={agrupamento.direcao}
                    onDirecao={agrupamento.setDirecao}
                    chavesDosGrupos={grupos.map(g => g.key)}
                    algumRecolhido={agrupamento.recolhidos.size > 0}
                    onAlternarTodos={agrupamento.alternarTodos}
                    title="Agrupar os recebimentos"
                />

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
                        Duplo clique no divisor segue "restaurar padrão". Sem guarda de
                        viewMode: esta tela não tem alternância grade/lista. */}
                    <button
                        onClick={() => cols.autoFit()}
                        className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                        title="Ajustar largura das colunas ao conteúdo"
                    >
                        <MoveHorizontal className="w-4 h-4" />
                    </button>
                </div>
            </div>
            </div>

            {/* Conteúdo do card — sem bg/border/rounded próprios (o card pai já supre, §5.2) */}
            {loading ? (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-2 text-gray-500">Carregando fluxos de entrega...</p>
                </div>
            ) : filteredOrders.length > 0 ? (
                    <div className="overflow-x-auto">
                    <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                        <colgroup>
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
                                {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                    const def = RECEIPT_COLUMN_HEADERS[key];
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
                                        colSpan={tableColumns.orderedVisibleColumns.filter(k => k !== 'actions').length + 1 + (tableColumns.visibleColumns.includes('actions') ? 1 : 0)}
                                        onAlternar={agrupamento.alternar} semTotal />
                                );
                                const order = e.item;
                                return (
                                <tr
                                    key={order.id}
                                    className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                                    onClick={() => onViewOrder(order.id)}
                                >
                                    {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                        <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                            {renderReceiptCell(key, order, { empreendimentoByProject })}
                                        </td>
                                    ))}
                                    {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                                    {tableColumns.visibleColumns.includes('actions') && (
                                        <td className="px-6 py-2.5 text-right">
                                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); onViewOrder(order.id); }}
                                                    className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-[6px] transition-all whitespace-nowrap"
                                                >
                                                    Ver Detalhes
                                                </button>
                                                {/* Mesma regra do celular (lib/recebimento.ts): CIF já "Em Trânsito",
                                                    FOB depois da retirada. O "Editar Checkout" de pedido já conferido
                                                    saiu (28/11/2026, decisão do usuário): criava uma segunda conferência
                                                    por cima da primeira — com o parcial, o saldo ficaria errado. */}
                                                {podeReceber(order.status, ehFob(order.deliveryMethod)) ? (
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setSelectedOrder(order);
                                                            setShowReceiptModal(true);
                                                        }}
                                                        className="p-1.5 pointer-coarse:p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors ml-1"
                                                        title="Conferir e receber"
                                                    >
                                                        <Camera className="w-4 h-4" />
                                                    </button>
                                                ) : null}
                                            </div>
                                        </td>
                                    )}
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    </div>
            ) : (
                <div className="text-center py-12">
                    <Truck className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma entrega no radar</h3>
                    <p className="text-sm text-gray-500">No momento não há pedidos em trânsito ou aguardando conferência.</p>
                </div>
            )}
            </div>

            {/* Receipt Modal */}
            {showReceiptModal && selectedOrder && (
                <OrderReceiptModal
                    order={selectedOrder}
                    onClose={() => {
                        setShowReceiptModal(false);
                        setSelectedOrder(null);
                    }}
                    onSave={r => {
                        void loadOrders();
                        const fin = r ? fraseDoFinanceiro(r.financeiro) : null;
                        if (r) showToast(fin ? `Recebimento registrado. ${fin}` : 'Recebimento registrado.', 'success');
                    }}
                />
            )}

            {localToast && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    localToast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {localToast.message}
                </div>
            )}
        </div>
    );
};

export default SupplyChainReceiptManager;
