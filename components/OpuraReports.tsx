import React from 'react';
import { RefreshCw, AlertTriangle, Download, BarChart3, ArrowLeft, ArrowLeftRight, TrendingUp, TrendingDown, ArrowDownUp, Activity } from 'lucide-react';
import {
    opuraAnalyticsService,
    type OpuraDimension,
    type OpuraDateField,
    type OpuraFilters,
    type OpuraEntryFilters,
    type OpuraPivotRow,
    type OpuraEntry,
    type OpuraCompareRow,
} from '../services/opuraAnalyticsService';
import { useToast } from '../hooks/useToast';
import Button from './ui/Button';
import { TabsBar } from './ui/TabsBar';
import StandardTable, { type StandardTableColumn } from './ui/StandardTable';
import { FilterPopover } from './ui/FilterPopover';
import { usePersistedState } from './ui/TableUtils';
import { SegmentedProgress } from './ui/SegmentedProgress';
import { costCenterService } from '../services/costCenterService';
import type { CostCenterV2 } from '../types/financial';
import { buildCostCenterRows, rotuloDoGrupo, SEM_GRUPO_LABEL } from '../utils/opuraCostCenterTree';
import { chavePorNome } from '../utils/agruparLinhas';

// ── Formatadores ──────────────────────────────────────────────────────────────

function fBRL(v: number | null): string {
    if (v === null || v === undefined) return '—';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
}
// Valores sempre por extenso ("R$ 1.000,00"), nunca abreviados ("R$ 1k") —
// pedido do usuário em 2026-09-13; é relatório, o número exato é o dado.

// ── Dimensões disponíveis (espelha a whitelist de fn_opura_pivot) ──────────────
// São as abas da tela (§19.1): cada uma troca a visão inteira, então o subtítulo
// muda junto (§20).

const DIMENSIONS: { value: OpuraDimension; label: string }[] = [
    { value: 'supplier',        label: 'Fornecedor' },
    { value: 'project',         label: 'Obra' },
    { value: 'client',          label: 'Cliente' },
    { value: 'contract',        label: 'Contrato' },
    { value: 'venda_ativos',    label: 'Vendas de Ativos' },
    { value: 'locacoes',        label: 'Locações' },
    { value: 'locacoes_locatario', label: 'Gestão de Locações' },
    { value: 'contratos_servico',  label: 'Contratos de Serviço' },
    { value: 'purchase_order',  label: 'Pedido de Compra' },
    { value: 'cost_center',     label: 'Centro de Custo' },
    { value: 'plano_de_contas', label: 'Plano de Contas' },
    { value: 'category',        label: 'Categoria' },
    { value: 'category_parent', label: 'Subcategoria (pai)' },
    { value: 'account',         label: 'Conta Bancária' },
    { value: 'contraparte',     label: 'Contraparte' },
    { value: 'dre_group',       label: 'Grupo DRE' },
    { value: 'user',            label: 'Usuário' },
    { value: 'tx_month',        label: 'Mês (lançamento)' },
    { value: 'due_month',       label: 'Mês (vencimento)' },
    { value: 'pay_month',       label: 'Mês (pagamento)' },
    { value: 'comp_month',      label: 'Mês (competência)' },
];

const DATE_FIELDS: { value: OpuraDateField; label: string }[] = [
    { value: 'transaction', label: 'Lançamento' },
    { value: 'due',         label: 'Vencimento' },
    { value: 'payment',     label: 'Pagamento' },
    { value: 'competencia', label: 'Competência' },
];

type Direction = '' | 'CREDIT' | 'DEBIT';
type Status = '' | 'CONCILIATED' | 'PENDING';

const DIRECTION_OPTIONS: { value: Direction; label: string }[] = [
    { value: '',       label: 'Tudo' },
    { value: 'CREDIT', label: 'Entradas' },
    { value: 'DEBIT',  label: 'Saídas' },
];
const STATUS_OPTIONS: { value: Status; label: string }[] = [
    { value: '',            label: 'Tudo' },
    { value: 'CONCILIATED', label: 'Realizado' },
    { value: 'PENDING',     label: 'Previsto' },
];

// ── Linhas da tabela ───────────────────────────────────────────────────────────

/**
 * Uma linha do pivot pronta para a tabela. Nas dimensões planas é a linha da
 * RPC; em Centro de Custo é um centro de custo com o seu grupo ao lado
 * (`buildCostCenterRows`) — colunas Grupo de centro de custo / Centro de custo.
 */
interface ReportRow {
    rowId: string;
    key: string | null;
    label: string;
    code: string | null;
    /** Linha "(lançado no grupo)" — lançamento legado gravado direto no grupo. */
    synthetic: boolean;
    /** Grupo do centro de custo, como a célula mostra ("006 Condomínios"); null = sem grupo. */
    groupLabel: string | null;
    /** Texto em que a busca procura — em Centro de Custo inclui o grupo. */
    searchText: string;
    qtd: number;
    /** Para o TOTAL da tela (ver OpuraPivotRow.qtd_titulos); a coluna Qtd mostra `qtd`. */
    qtdTitulos: number;
    realizado: number; // credit − debit conciliado
    previsto: number;  // credit − debit pendente
    vencido: number;
}

function flatRowsToReport(rows: OpuraPivotRow[]): ReportRow[] {
    return rows.map((r, i) => ({
        rowId: r.dimension_key ?? `row-${i}`,
        key: r.dimension_key,
        label: r.dimension_label,
        code: null,
        synthetic: false,
        groupLabel: null,
        searchText: r.dimension_label,
        qtd: r.qtd,
        qtdTitulos: r.qtd_titulos ?? r.qtd,
        realizado: r.net_realizado,
        previsto: r.credit_previsto - r.debit_previsto,
        vencido: r.vencido,
    }));
}

// Colunas de DADO (§2/§6.10). O rótulo da 1ª muda com a aba. Em Centro de Custo
// a 1ª vira DUAS — Grupo de centro de custo e Centro de custo (pedido de
// 13/11/2026; até então era uma árvore recuada numa coluna só, que não ordenava).
// Agora toda coluna ordena (§6.3); a leitura por grupo vem do "Agrupar" (§6.12).
function pivotColumns(dimLabel: string, costCenter: boolean): StandardTableColumn[] {
    const first: StandardTableColumn[] = costCenter
        ? [
            { key: 'grupo',  label: 'Grupo de centro de custo', sortable: true, width: 260 },
            { key: 'centro', label: 'Centro de custo',          sortable: true, width: 300 },
        ]
        : [{ key: 'label', label: dimLabel, sortable: true, width: 360 }];
    return [
        ...first,
        { key: 'qtd',       label: 'Qtd',       sortable: true, width: 90,  align: 'right' },
        { key: 'realizado', label: 'Realizado', sortable: true, width: 170, align: 'right' },
        { key: 'previsto',  label: 'Previsto',  sortable: true, width: 170, align: 'right' },
        { key: 'vencido',   label: 'Vencido',   sortable: true, width: 170, align: 'right' },
        // Barra de proporção do realizado (|realizado| ÷ maior da lista) — última
        // coluna, depois de Vencido (pedido de 2026-09-13; antes vivia dentro do
        // rótulo). Ordena por |realizado|.
        { key: 'progresso', label: 'Progresso', sortable: true, width: 170 },
    ];
}

// "Agrupar" (§6.12) da aba Centro de Custo — uma opção só: o grupo. Abre agrupado
// (era a leitura que a árvore dava); o usuário pode tirar, e a escolha persiste.
const CC_AGRUPAR_OPCOES = [{ value: 'grupo', label: 'Grupo de centro de custo' }];

// Extrato da linha clicada — tela in-flow (não drawer): com a largura da página,
// as datas e os vínculos que no drawer viravam uma linha cinza ganham coluna.
// As visíveis somam 1270 px: cabem em 1600 px com a sidebar aberta, sem rolar a
// tabela — Valor é a coluna que importa e não pode nascer fora da tela.
// Pagamento e Conta nascem ocultas (o Status já diz se foi pago); ligam na engrenagem.
const ENTRY_COLUMNS: StandardTableColumn[] = [
    { key: 'transaction_date', label: 'Lançamento',  sortable: true, width: 110 },
    { key: 'due_date',         label: 'Vencimento',  sortable: true, width: 110 },
    { key: 'payment_date',     label: 'Pagamento',   sortable: true, width: 110, defaultHidden: true },
    { key: 'description',      label: 'Descrição',   sortable: true, width: 280 },
    { key: 'category_name',    label: 'Categoria',   sortable: true, width: 170 },
    { key: 'party',            label: 'Contraparte', sortable: true, width: 190 },
    { key: 'project_name',     label: 'Obra',        sortable: true, width: 160 },
    { key: 'account_name',     label: 'Conta',       sortable: true, width: 180, defaultHidden: true },
    { key: 'status',           label: 'Status',      sortable: true, width: 100 },
    { key: 'amount',           label: 'Valor',       sortable: true, width: 150, align: 'right' },
];

const ENTRIES_PAGE = 200;

function fDate(d: string | null | undefined): string {
    return d ? d.slice(0, 10).split('-').reverse().join('/') : '—';
}

function compareColumns(dimLabel: string): StandardTableColumn[] {
    return [
        { key: 'label',    label: dimLabel,    sortable: true, width: 360 },
        { key: 'valorA',   label: 'Período A', sortable: true, width: 170, align: 'right' },
        { key: 'valorB',   label: 'Período B', sortable: true, width: 170, align: 'right' },
        { key: 'delta',    label: 'Δ',         sortable: true, width: 170, align: 'right' },
        { key: 'variacao', label: 'Var.',      sortable: true, width: 110, align: 'right' },
    ];
}

// ── Componente principal ───────────────────────────────────────────────────────

interface OpuraReportsProps {
    organizationId: string | null;
}

const OpuraReports: React.FC<OpuraReportsProps> = ({ organizationId }) => {
    const { localToast, showToast } = useToast();
    const now = new Date();
    // Filtros de escopo persistem (§3): a dimensão é a aba, o período/direção/
    // status são o recorte — reabrir a tela devolve o mesmo relatório.
    const [dimension, setDimension] = usePersistedState<OpuraDimension>('opuraReports:dimension', 'supplier');
    const [dateField, setDateField] = usePersistedState<OpuraDateField>('opuraReports:dateField', 'transaction');
    const [dateFrom, setDateFrom]   = usePersistedState<string>('opuraReports:dateFrom', `${now.getFullYear()}-01-01`);
    const [dateTo, setDateTo]       = usePersistedState<string>('opuraReports:dateTo', `${now.getFullYear()}-12-31`);
    const [direction, setDirection] = usePersistedState<Direction>('opuraReports:direction', '');
    const [status, setStatus]       = usePersistedState<Status>('opuraReports:status', '');

    const [pivotRows, setPivotRows] = React.useState<OpuraPivotRow[]>([]);
    const [loading, setLoading] = React.useState(false);
    const [error, setError]     = React.useState<string | null>(null);

    // Comparativo temporal (Cat 5)
    const [compareMode, setCompareMode] = usePersistedState<boolean>('opuraReports:compareMode', false);
    const [dateFromB, setDateFromB] = usePersistedState<string>('opuraReports:dateFromB', `${now.getFullYear() - 1}-01-01`);
    const [dateToB, setDateToB]     = usePersistedState<string>('opuraReports:dateToB', `${now.getFullYear() - 1}-12-31`);
    const [compareRows, setCompareRows] = React.useState<OpuraCompareRow[]>([]);

    // Drill-down (extrato da linha clicada) — troca a tela inteira, in-flow.
    // `filters` fica guardado para o "Carregar mais" pedir a página seguinte do
    // MESMO recorte com que o extrato foi aberto.
    const [drill, setDrill] = React.useState<{ key: string | null; label: string; filters: OpuraEntryFilters } | null>(null);
    const [entries, setEntries] = React.useState<OpuraEntry[]>([]);
    const [entriesLoading, setEntriesLoading] = React.useState(false);
    const [entriesLoadingMore, setEntriesLoadingMore] = React.useState(false);
    // Resposta de um extrato já fechado (voltar e abrir outro antes de chegar) é descartada.
    const drillReq = React.useRef(0);
    const drillTop = React.useRef<HTMLDivElement>(null);

    const baseFilters = React.useMemo<OpuraFilters>(() => ({
        dateField,
        dateFrom,
        dateTo,
        direction: direction || undefined,
        status: status || undefined,
    }), [dateField, dateFrom, dateTo, direction, status]);

    const load = React.useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            if (compareMode) {
                const filtersB: OpuraFilters = {
                    dateField, dateFrom: dateFromB, dateTo: dateToB,
                    direction: direction || undefined, status: status || undefined,
                };
                const cmp = await opuraAnalyticsService.compare(organizationId, dimension, baseFilters, filtersB);
                setCompareRows(cmp);
            } else {
                const data = await opuraAnalyticsService.pivot(organizationId, dimension, baseFilters);
                setPivotRows(data);
            }
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            setPivotRows([]); setCompareRows([]);
            setError(msg);
            showToast(`Erro ao carregar relatório: ${msg}`, 'error');
            console.error('[OpuraReports]', e);
        } finally {
            setLoading(false);
        }
    }, [organizationId, dimension, baseFilters, compareMode, dateFromB, dateToB, dateField, direction, status, showToast]);

    React.useEffect(() => { load(); }, [load]);

    const dimLabel = DIMENSIONS.find(d => d.value === dimension)?.label ?? 'Dimensão';
    const isCc = dimension === 'cost_center';

    // Centro de Custo: o grupo de cada centro vem da hierarquia de Organização ›
    // Centro de Custo (cost_centers_v2.parent_id). O catálogo vem da mesma fonte
    // daquela tela; REGRA #5 — organizationId vazio ("Todas") lista todas as orgs do usuário.
    const [costCenters, setCostCenters] = React.useState<CostCenterV2[]>([]);
    React.useEffect(() => {
        if (!isCc) return;
        let alive = true;
        costCenterService.list(organizationId || null)
            .then(list => { if (alive) setCostCenters(list); })
            .catch(e => {
                console.error('[OpuraReports/cost_centers]', e);
                showToast(`Erro ao carregar centros de custo: ${e instanceof Error ? e.message : String(e)}`, 'error');
            });
        return () => { alive = false; };
    }, [isCc, organizationId, showToast]);

    const flatRows = React.useMemo(() => flatRowsToReport(pivotRows), [pivotRows]);

    const ccRows = React.useMemo<ReportRow[]>(() => {
        if (!isCc) return [];
        return buildCostCenterRows(flatRows.map(r => ({
            dimension_key: r.key, dimension_label: r.label,
            qtd: r.qtd, realizado: r.realizado, previsto: r.previsto, vencido: r.vencido,
        })), costCenters).map((n, i) => {
            const groupLabel = rotuloDoGrupo(n);
            return {
                rowId: `${n.key ?? 'sem'}-${i}`,
                key: n.key,
                label: n.name,
                code: n.code,
                synthetic: n.synthetic,
                groupLabel,
                searchText: [groupLabel, n.code, n.name].filter(Boolean).join(' '),
                qtd: n.qtd,
                qtdTitulos: n.qtd,
                realizado: n.realizado,
                previsto: n.previsto,
                vencido: n.vencido,
            };
        });
    }, [isCc, flatRows, costCenters]);

    const rows = isCc ? ccRows : flatRows;

    const openDrill = React.useCallback(async (key: string | null, label: string) => {
        const patch = opuraAnalyticsService.drillFilter(dimension, key);
        if (!patch) return; // dimensão sem detalhamento (não ocorre nas dimensões atuais)
        const f: OpuraEntryFilters = { ...baseFilters, ...patch };
        const req = ++drillReq.current;
        setDrill({ key, label, filters: f });
        setEntries([]);
        setEntriesLoading(true);
        try {
            const data = await opuraAnalyticsService.entries(organizationId, f, ENTRIES_PAGE, 0);
            if (req === drillReq.current) setEntries(data);
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            showToast(`Erro ao carregar extrato: ${msg}`, 'error');
            console.error('[OpuraReports/drill]', e);
        } finally {
            if (req === drillReq.current) setEntriesLoading(false);
        }
    }, [dimension, baseFilters, organizationId, showToast]);

    const loadMoreEntries = React.useCallback(async () => {
        if (!drill) return;
        const req = drillReq.current;
        setEntriesLoadingMore(true);
        try {
            const data = await opuraAnalyticsService.entries(organizationId, drill.filters, ENTRIES_PAGE, entries.length);
            if (req === drillReq.current) setEntries(prev => [...prev, ...data]);
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            showToast(`Erro ao carregar extrato: ${msg}`, 'error');
            console.error('[OpuraReports/drill:more]', e);
        } finally {
            if (req === drillReq.current) setEntriesLoadingMore(false);
        }
    }, [drill, entries.length, organizationId, showToast]);

    const closeDrill = React.useCallback(() => {
        drillReq.current++;
        setDrill(null);
        setEntries([]);
        setEntriesLoading(false);
        setEntriesLoadingMore(false);
    }, []);

    // A lista pode estar rolada lá embaixo: a tela nova começa do topo.
    const drillOpen = drill !== null;
    React.useEffect(() => {
        if (drillOpen) drillTop.current?.scrollIntoView?.({ block: 'start' });
    }, [drillOpen]);

    const entryTotals = React.useMemo(() => entries.reduce((a, e) => {
        if (e.direction === 'DEBIT') a.saidas += e.amount; else a.entradas += e.amount;
        return a;
    }, { entradas: 0, saidas: 0 }), [entries]);

    // §9.1 — a linha inteira é a ação: abre o extrato. O cabeçalho do grupo
    // (Agrupar) recolhe/expande — é o `LinhaDeGrupo` do StandardTable.
    const onRowClick = React.useCallback((r: ReportRow) => {
        openDrill(r.key, r.synthetic ? `${r.groupLabel ?? ''} ${r.label}`.trim() : r.label);
    }, [openDrill]);

    // Totais sempre da lista da RPC (uma linha por chave).
    const totals = React.useMemo(() => flatRows.reduce((acc, r) => ({
        qtd:       acc.qtd + r.qtdTitulos,
        realizado: acc.realizado + r.realizado,
        previsto:  acc.previsto + r.previsto,
        vencido:   acc.vencido + r.vencido,
    }), { qtd: 0, realizado: 0, previsto: 0, vencido: 0 }), [flatRows]);

    const maxAbs = React.useMemo(
        () => Math.max(1, ...flatRows.map(r => Math.abs(r.realizado))),
        [flatRows],
    );

    // Presets de comparação (mês×anterior, ano×anterior)
    const applyComparePreset = React.useCallback((preset: 'mes' | 'ano') => {
        const d = new Date();
        const ym0 = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}-01`;
        const ymEnd = (y: number, m: number) => {
            const last = new Date(y, m + 1, 0);
            return `${y}-${String(m + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
        };
        if (preset === 'mes') {
            const y = d.getFullYear(), m = d.getMonth();
            setDateFrom(ym0(y, m)); setDateTo(ymEnd(y, m));
            const py = m === 0 ? y - 1 : y, pm = m === 0 ? 11 : m - 1;
            setDateFromB(ym0(py, pm)); setDateToB(ymEnd(py, pm));
        } else {
            const y = d.getFullYear();
            setDateFrom(`${y}-01-01`); setDateTo(`${y}-12-31`);
            setDateFromB(`${y - 1}-01-01`); setDateToB(`${y - 1}-12-31`);
        }
    }, [setDateFrom, setDateTo, setDateFromB, setDateToB]);

    const compareTotals = React.useMemo(() => compareRows.reduce((a, r) => ({
        valorA: a.valorA + r.valorA, valorB: a.valorB + r.valorB,
    }), { valorA: 0, valorB: 0 }), [compareRows]);
    const compareTotalVar = compareTotals.valorB === 0 ? null
        : (compareTotals.valorA - compareTotals.valorB) / Math.abs(compareTotals.valorB) * 100;

    const exportCsv = () => {
        const q = (t: string | null) => `"${(t ?? '').replace(/"/g, '""')}"`;
        // Centro de Custo sai com Grupo e Centro em colunas separadas, como na tela.
        const header = isCc
            ? ['Grupo de centro de custo', 'Centro de custo', 'Qtd', 'Realizado', 'Previsto', 'Vencido']
            : [dimLabel, 'Qtd', 'Realizado', 'Previsto', 'Vencido'];
        const lines = (isCc ? ccRows : flatRows).map(r => [
            ...(isCc ? [q(r.groupLabel), q([r.code, r.label].filter(Boolean).join(' '))] : [q(r.label)]),
            r.qtd,
            r.realizado.toFixed(2),
            r.previsto.toFixed(2),
            r.vencido.toFixed(2),
        ].join(','));
        const csv = [header.join(','), ...lines].join('\n');
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `opura_${dimension}_${dateFrom}_${dateTo}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const pivotCols = React.useMemo(() => pivotColumns(dimLabel, isCc), [dimLabel, isCc]);
    const compareCols = React.useMemo(() => compareColumns(dimLabel), [dimLabel]);

    const renderPivotCell = (key: string, r: ReportRow): React.ReactNode => {
        switch (key) {
            case 'label':
                return <span className="block truncate text-sm font-normal text-gray-700" title={r.label}>{r.label}</span>;
            case 'grupo':
                return r.groupLabel
                    ? <span className="block truncate text-sm font-normal text-gray-700" title={r.groupLabel}>{r.groupLabel}</span>
                    : <span className="text-sm font-normal text-gray-300">—</span>;
            case 'centro':
                return (
                    <div className="flex items-center gap-3 min-w-0">
                        {r.code && <span className="text-sm font-normal text-gray-400 tabular-nums flex-shrink-0">{r.code}</span>}
                        <span
                            className={`block truncate text-sm font-normal ${r.synthetic ? 'text-gray-500 italic' : 'text-gray-700'}`}
                            title={r.synthetic ? 'Lançamento gravado direto no grupo (anterior à trava de 09/11/2026)' : r.label}
                        >
                            {r.label}
                        </span>
                    </div>
                );
            case 'qtd':
                return <span className="text-sm font-normal text-gray-600 tabular-nums">{r.qtd}</span>;
            case 'realizado':
                return <span className={`text-sm font-medium tabular-nums ${r.realizado < 0 ? 'text-red-600' : 'text-gray-800'}`}>{fBRL(r.realizado)}</span>;
            case 'previsto':
                return <span className="text-sm font-normal text-gray-600 tabular-nums">{fBRL(r.previsto)}</span>;
            case 'vencido':
                return <span className={`text-sm font-medium tabular-nums ${r.vencido > 0 ? 'text-amber-600' : 'text-gray-300'}`}>{r.vencido > 0 ? fBRL(r.vencido) : '—'}</span>;
            case 'progresso':
                // §29 — barra segmentada: |realizado| ÷ maior realizado da lista
                return <SegmentedProgress percent={Math.abs(r.realizado) / maxAbs * 100} title="Realizado desta linha em relação ao maior da lista" />;
            default:
                return null;
        }
    };

    const renderCompareCell = (key: string, r: OpuraCompareRow): React.ReactNode => {
        switch (key) {
            case 'label':
                return <span className="block truncate text-sm font-normal text-gray-700" title={r.dimension_label}>{r.dimension_label}</span>;
            case 'valorA':
                return <span className="text-sm font-medium text-gray-800 tabular-nums">{fBRL(r.valorA)}</span>;
            case 'valorB':
                return <span className="text-sm font-normal text-gray-600 tabular-nums">{fBRL(r.valorB)}</span>;
            case 'delta':
                return (
                    <span className={`text-sm font-medium tabular-nums ${r.delta < 0 ? 'text-red-600' : r.delta > 0 ? 'text-emerald-600' : 'text-gray-300'}`}>
                        {r.delta > 0 ? '+' : ''}{fBRL(r.delta)}
                    </span>
                );
            case 'variacao':
                return r.variacao === null ? (
                    <span className="text-sm font-normal text-indigo-500">novo</span>
                ) : (
                    <span className={`text-sm font-medium tabular-nums inline-flex items-center gap-0.5 ${r.variacao >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {r.variacao >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {Math.abs(r.variacao).toFixed(0)}%
                    </span>
                );
            default:
                return null;
        }
    };

    const renderEntryCell = (key: string, e: OpuraEntry): React.ReactNode => {
        switch (key) {
            case 'transaction_date':
            case 'due_date':
            case 'payment_date':
                return <span className="text-sm font-normal text-gray-600 tabular-nums">{fDate(e[key])}</span>;
            case 'description':
                return <span className="block truncate text-sm font-normal text-gray-700" title={e.description ?? undefined}>{e.description || '—'}</span>;
            case 'category_name':
            case 'project_name':
            case 'account_name':
                return <span className="block truncate text-sm font-normal text-gray-600" title={e[key] ?? undefined}>{e[key] || '—'}</span>;
            case 'party': {
                const party = e.supplier_name || e.client_name;
                return <span className="block truncate text-sm font-normal text-gray-600" title={party ?? undefined}>{party || '—'}</span>;
            }
            case 'status':
                return e.status === 'PENDING'
                    ? <span className="text-sm font-normal text-amber-600">Previsto</span>
                    : <span className="text-sm font-normal text-emerald-600">Realizado</span>;
            case 'amount':
                return (
                    <span className={`text-sm font-medium tabular-nums ${e.direction === 'DEBIT' ? 'text-red-600' : 'text-green-600'}`}>
                        {e.direction === 'DEBIT' ? '−' : '+'}{fBRL(e.amount)}
                    </span>
                );
            default:
                return null;
        }
    };

    // Toast de Notificação — padrão guia seção 13 (nas duas telas)
    const toast = localToast && (
        <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
            localToast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {localToast.message}
        </div>
    );

    // ── Tela do extrato (drill-down) — in-flow, substitui a lista ─────────────
    // Mesmo padrão de ContractDetailView: seta voltar + h1 2xl, sem overlay.
    if (drill) {
        const totalCount = entries[0]?.total_count ?? entries.length;
        const hasMore = entries.length < totalCount;
        const dateFieldLabel = DATE_FIELDS.find(f => f.value === drill.filters.dateField)?.label ?? 'Lançamento';
        const periodo = `${dateFieldLabel} de ${fDate(drill.filters.dateFrom)} a ${fDate(drill.filters.dateTo)}`;
        const saldo = entryTotals.entradas - entryTotals.saidas;
        return (
            <div ref={drillTop} className="space-y-6 animate-in fade-in duration-300 pb-4 scroll-mt-6">
                <div className="flex items-center gap-4">
                    <button
                        type="button"
                        onClick={closeDrill}
                        title="Voltar ao relatório"
                        aria-label="Voltar ao relatório"
                        className="p-2.5 bg-white border border-gray-200 rounded-[6px] text-gray-500 hover:text-blue-600 hover:border-blue-200 transition-all shadow-sm active:scale-95 group"
                    >
                        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                    </button>
                    <div className="min-w-0">
                        <h1 className="text-2xl font-black text-gray-900 tracking-tight leading-tight truncate" title={drill.label}>{drill.label}</h1>
                        <p className="text-gray-400 text-sm mt-1.5 font-medium">
                            {dimLabel} · {periodo} · {entriesLoading ? 'carregando…' : `${totalCount} ${totalCount === 1 ? 'lançamento' : 'lançamentos'}`}
                        </p>
                    </div>
                </div>

                <StandardTable<OpuraEntry>
                    storageKey="opuraReports:entries"
                    searchScope={`${dimension}:${drill.key ?? 'sem'}`}
                    columns={ENTRY_COLUMNS}
                    rows={entries}
                    rowKey={e => e.id}
                    searchText={e => [e.description, e.category_name, e.supplier_name, e.client_name, e.project_name, e.account_name].filter(Boolean).join(' ')}
                    searchPlaceholder="Buscar por descrição, categoria, contraparte ou obra..."
                    sortValue={(key, e) => key === 'party' ? (e.supplier_name || e.client_name || '')
                        : key === 'amount' ? (e.direction === 'DEBIT' ? -e.amount : e.amount)
                        : (e as unknown as Record<string, string | number | null>)[key]}
                    renderCell={renderEntryCell}
                    loading={entriesLoading}
                    empty={{ icon: <BarChart3 className="w-12 h-12 text-gray-300 mx-auto mb-4" />, title: 'Sem lançamentos', subtitle: 'Nada nesta linha para o período.' }}
                    footer={entries.length > 0 && !entriesLoading ? (
                        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3 border-t border-gray-100 text-sm text-gray-500">
                            <div className="flex flex-wrap items-center gap-3">
                                <span>{hasMore ? `Exibindo ${entries.length} de ${totalCount}` : `${entries.length} ${entries.length === 1 ? 'lançamento' : 'lançamentos'}`}</span>
                                {hasMore && (
                                    <Button variant="secondary" onClick={loadMoreEntries} disabled={entriesLoadingMore}>
                                        <RefreshCw className={`w-[15px] h-[15px] ${entriesLoadingMore ? 'animate-spin' : ''}`} />
                                        {entriesLoadingMore ? 'Carregando…' : `Carregar mais ${Math.min(ENTRIES_PAGE, totalCount - entries.length)}`}
                                    </Button>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 tabular-nums">
                                {hasMore && <span className="text-xs text-gray-400">Somas dos exibidos</span>}
                                <span>Entradas <span className="font-medium text-green-600">{fBRL(entryTotals.entradas)}</span></span>
                                <span>Saídas <span className="font-medium text-red-600">{fBRL(entryTotals.saidas)}</span></span>
                                <span>Saldo <span className={`font-medium ${saldo < 0 ? 'text-red-600' : 'text-gray-800'}`}>{fBRL(saldo)}</span></span>
                            </div>
                        </div>
                    ) : null}
                />

                {toast}
            </div>
        );
    }

    const scopeControl = 'h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400';

    return (
        <div className="space-y-6">
            {/* 1. Título (§20) — o subtítulo acompanha a aba ativa */}
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight flex items-center gap-2">
                    <BarChart3 className="w-7 h-7 text-blue-600" /> ÒPURA · Relatórios
                </h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">
                    Lançamentos agrupados por {dimLabel.toLowerCase()} — analise por qualquer dimensão sem trocar de tela.
                </p>
            </div>

            {/* 2. Abas (§19.1) — uma por dimensão do pivot */}
            <TabsBar<OpuraDimension>
                tabs={DIMENSIONS.map(d => ({ id: d.value, label: d.label }))}
                value={dimension}
                onChange={setDimension}
            />

            {/* 4. Toolbar de botões (§5.3) — escopo à esquerda, ações à direita */}
            <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div className="flex flex-wrap items-center gap-2">
                    <select value={dateField} onChange={e => setDateField(e.target.value as OpuraDateField)}
                        title="Período por" aria-label="Período por" className={`${scopeControl} pr-8 cursor-pointer`}>
                        {DATE_FIELDS.map(f => <option key={f.value} value={f.value}>Período por {f.label.toLowerCase()}</option>)}
                    </select>
                    <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} aria-label="De" className={scopeControl} />
                    <span className="text-sm text-gray-400">até</span>
                    <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} aria-label="Até" className={scopeControl} />
                    <FilterPopover<Direction> label="Direção" value={direction} onChange={setDirection} options={DIRECTION_OPTIONS} icon={<ArrowDownUp className="w-4 h-4" />} />
                    <FilterPopover<Status> label="Status" value={status} onChange={setStatus} options={STATUS_OPTIONS} icon={<Activity className="w-4 h-4" />} />
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button variant="secondary" onClick={() => setCompareMode(m => !m)} aria-pressed={compareMode}
                        className={compareMode ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-50' : ''}>
                        <ArrowLeftRight className="w-[15px] h-[15px]" /> Comparar
                    </Button>
                    <Button variant="secondary" onClick={exportCsv} disabled={loading || flatRows.length === 0 || compareMode}>
                        <Download className="w-[15px] h-[15px]" /> CSV
                    </Button>
                    <Button onClick={load} disabled={loading}>
                        <RefreshCw className={`w-[15px] h-[15px] ${loading ? 'animate-spin' : ''}`} /> Atualizar
                    </Button>
                </div>
            </div>

            {/* Comparativo: período B (base) + presets — segunda barra de escopo, só no modo comparar */}
            {compareMode && (
                <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500 px-1">Comparar com (período B)</span>
                        <input type="date" value={dateFromB} onChange={e => setDateFromB(e.target.value)} aria-label="De (B)" className={scopeControl} />
                        <span className="text-sm text-gray-400">até</span>
                        <input type="date" value={dateToB} onChange={e => setDateToB(e.target.value)} aria-label="Até (B)" className={scopeControl} />
                        <Button variant="secondary" onClick={() => applyComparePreset('mes')}>Mês × anterior</Button>
                        <Button variant="secondary" onClick={() => applyComparePreset('ano')}>Ano × anterior</Button>
                    </div>
                    <p className="text-xs text-gray-400 px-1">Período A = barra acima · Variação = (A − B) ÷ |B|.</p>
                </div>
            )}

            {/* Banner de erro fora do card acoplado (§5.2) */}
            {error && !loading && (
                <div className="bg-white rounded-[10px] border border-red-100 shadow-sm p-8 flex flex-col items-center text-center gap-3">
                    <div className="w-12 h-12 rounded-[10px] bg-red-50 text-red-500 flex items-center justify-center">
                        <AlertTriangle className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-gray-800">Não foi possível carregar o relatório</p>
                    <p className="text-xs text-gray-500 max-w-md break-words">{error}</p>
                    <Button onClick={load} className="mt-2">
                        <RefreshCw className="w-[15px] h-[15px]" /> Tentar novamente
                    </Button>
                </div>
            )}

            {/* 5. Tabela com toolbar acoplada (§5.2/§6.10).
                `key` = storageKey: as duas tabelas ocupam a mesma posição na árvore e,
                sem a key, o React reaproveita a instância ao trocar de modo — o estado
                de colunas do pivot (qtd/realizado…) vazava para a tabela de comparação. */}
            {!error && (compareMode ? (
                <StandardTable<OpuraCompareRow>
                    key="opuraReports:compare"
                    storageKey="opuraReports:compare"
                    columns={compareCols}
                    rows={compareRows}
                    rowKey={(r) => r.dimension_key ?? `c-${r.dimension_label}`}
                    searchText={r => r.dimension_label}
                    searchPlaceholder={`Buscar por ${dimLabel.toLowerCase()}...`}
                    sortValue={(key, r) => key === 'label' ? r.dimension_label : key === 'variacao' ? r.variacao : (r as unknown as Record<string, number>)[key]}
                    renderCell={renderCompareCell}
                    loading={loading}
                    empty={{ icon: <BarChart3 className="w-12 h-12 text-gray-300 mx-auto mb-4" />, title: 'Sem dados para os períodos selecionados', subtitle: 'Ajuste os períodos A e B.' }}
                    footer={compareRows.length > 0 && !loading ? (
                        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-6 py-3 border-t border-gray-100 text-sm text-gray-500">
                            <span>Total · {compareRows.length} {compareRows.length === 1 ? 'linha' : 'linhas'}</span>
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 tabular-nums">
                                <span>A <span className="font-medium text-gray-800">{fBRL(compareTotals.valorA)}</span></span>
                                <span>B <span className="font-medium text-gray-800">{fBRL(compareTotals.valorB)}</span></span>
                                <span>Δ <span className={`font-medium ${compareTotals.valorA - compareTotals.valorB < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                                    {compareTotals.valorA - compareTotals.valorB > 0 ? '+' : ''}{fBRL(compareTotals.valorA - compareTotals.valorB)}
                                </span></span>
                                <span>Var. <span className={`font-medium ${compareTotalVar === null ? 'text-gray-400' : compareTotalVar >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                    {compareTotalVar === null ? '—' : `${compareTotalVar >= 0 ? '+' : ''}${compareTotalVar.toFixed(0)}%`}
                                </span></span>
                            </div>
                        </div>
                    ) : null}
                />
            ) : (
                <StandardTable<ReportRow>
                    // Chave nova em 13/11/2026 (era 'opuraReports:pivotTree', de uma coluna só):
                    // colunas/larguras guardadas da árvore não servem às duas colunas novas.
                    key={isCc ? 'opuraReports:pivotCc' : 'opuraReports:pivot'}
                    storageKey={isCc ? 'opuraReports:pivotCc' : 'opuraReports:pivot'}
                    columns={pivotCols}
                    rows={rows}
                    rowKey={r => r.rowId}
                    searchText={r => r.searchText}
                    searchPlaceholder={isCc ? 'Buscar por grupo ou centro de custo...' : `Buscar por ${dimLabel.toLowerCase()}...`}
                    sortValue={(key, r) => key === 'label' ? r.label
                        : key === 'grupo' ? r.groupLabel
                        : key === 'centro' ? [r.code, r.label].filter(Boolean).join(' ')
                        : key === 'progresso' ? Math.abs(r.realizado)
                        : (r as unknown as Record<string, number>)[key]}
                    renderCell={renderPivotCell}
                    onRowClick={onRowClick}
                    agrupamento={isCc ? {
                        opcoes: CC_AGRUPAR_OPCOES,
                        padrao: 'grupo',
                        chave: (_campo, r) => chavePorNome(r.groupLabel),
                        semRotulo: () => SEM_GRUPO_LABEL,
                        ordem: () => 'rotulo',
                        valor: r => r.realizado,
                        title: 'Agrupar os centros de custo',
                        tituloTotal: 'Soma do realizado do grupo',
                    } : undefined}
                    loading={loading}
                    empty={{ icon: <BarChart3 className="w-12 h-12 text-gray-300 mx-auto mb-4" />, title: 'Nenhum lançamento encontrado', subtitle: 'Ajuste os filtros ou o período selecionado.' }}
                    footer={flatRows.length > 0 && !loading ? (
                        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-6 py-3 border-t border-gray-100 text-sm text-gray-500">
                            <span>Total · {flatRows.length} {flatRows.length === 1 ? 'linha' : 'linhas'} · {totals.qtd} lançamentos</span>
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 tabular-nums">
                                <span>Realizado <span className={`font-medium ${totals.realizado < 0 ? 'text-red-600' : 'text-gray-800'}`}>{fBRL(totals.realizado)}</span></span>
                                <span>Previsto <span className="font-medium text-gray-800">{fBRL(totals.previsto)}</span></span>
                                <span>Vencido <span className={`font-medium ${totals.vencido > 0 ? 'text-amber-600' : 'text-gray-400'}`}>{totals.vencido > 0 ? fBRL(totals.vencido) : '—'}</span></span>
                            </div>
                        </div>
                    ) : null}
                />
            ))}

            {toast}
        </div>
    );
};

export default OpuraReports;
