import React from 'react';
import { Plus, Loader2, CheckCircle2, Clock, Archive, Percent, TrendingUp, AlertTriangle, Info, Search, Image as ImageIcon, Upload, X, MoveHorizontal } from 'lucide-react';
import {
    commercialPriceTableService,
    CommercialPriceTable,
    CommercialPriceTableItem,
} from '../services/commercialPriceTableService';
import { rentalPriceTableService } from '../services/rentalPriceTableService';
import {
    rentalPricingRuleService,
    computeAdjustmentBreakdown,
    type AdjustmentBreakdown,
} from '../services/rentalPricingRuleService';
import { pricingRuleApplicationService } from '../services/pricingRuleApplicationService';
import { describeRuleCell } from '../utils/pricingRuleCell';
import { empreendimentoService } from '../services/empreendimentoService';
import type { EstruturaDoTipo } from '../utils/empreendimentoTipos';
import { colunasForaDaTabelaDePrecos } from '../utils/tabelaDePrecosColunas';
import { IndexName } from '../services/contractIndexService';
import type { PricingRuleApplication, Property, RentalPricingRule } from '../types';
import { useConfirm } from './ui/confirm';
import { formatMoney } from './ui/Format';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import TableSwitch from './ui/TableSwitch';
import { KpiCard } from './ui/KpiCard';
import Button from './ui/Button';

type PriceMode = 'sale' | 'rental';

interface Props {
    organizationId: string;
    buildingId: string;
    buildingName: string;
    /** 'sale' (Venda de Ativos, padrão) grava price/table_price; 'rental'
     *  (Locações) usa o service espelho e grava rental_price. */
    mode?: PriceMode;
    /** Unidades do Comercial já em memória no módulo pai (o mesmo array que a
     *  aba Inteligência recebe). A coluna "Regras da Inteligência" avalia as
     *  regras do prédio contra os atributos destas unidades; sem a prop a coluna
     *  degrada para "—", nunca quebra. */
    properties?: Property[];
}

// Labels que mudam entre Venda e Locação. As duas telas compartilham a mesma
// mecânica (versões, reajuste, KPIs) — só o vocabulário de "preço" vs "aluguel"
// difere. Colunas de atributos da unidade e moeda (R$) são idênticas.
const MODE_CONFIG: Record<PriceMode, {
    service: typeof commercialPriceTableService;
    title: string;
    currentLabel: string;
    versionLabel: string;
    totalCurrentLabel: string;
    totalVersionLabel: string;
}> = {
    sale: {
        service: commercialPriceTableService,
        title: 'Tabela de Preços',
        currentLabel: 'Preço vigente',
        versionLabel: 'Preço nesta versão',
        totalCurrentLabel: 'Total Vigente',
        totalVersionLabel: 'Total Nesta Versão',
    },
    rental: {
        service: rentalPriceTableService as any,
        title: 'Tabela de Aluguéis',
        currentLabel: 'Aluguel vigente',
        versionLabel: 'Aluguel nesta versão',
        totalCurrentLabel: 'Aluguel Total Vigente',
        totalVersionLabel: 'Aluguel Total Nesta Versão',
    },
};

const STATUS_LABEL: Record<string, string> = { draft: 'Rascunho', active: 'Ativa', superseded: 'Substituída' };
// §8 Status Badge — texto simples colorido, sem pílula/fundo/uppercase
const STATUS_COLOR: Record<string, string> = {
    draft: 'text-amber-600',
    active: 'text-emerald-600',
    superseded: 'text-gray-500',
};
const INDEX_NAMES: IndexName[] = ['INCC-M', 'INCC', 'IPCA', 'IGP-M', 'CUB', 'OUTROS'];

// Status da unidade (commercial_properties.status) — labels/cores alinhadas a PropertyUnitMap.tsx
const UNIT_STATUS_LABEL: Record<string, string> = {
    AVAILABLE: 'Disponível',
    RESERVED: 'Reservado',
    SOLD: 'Vendido',
    RENTED: 'Alugado',
    WAITING_PAYMENT: 'Aguardando pagamento',
    BLOCKED: 'Bloqueado',
    EXCHANGED: 'Permutado',
};
const UNIT_STATUS_COLOR: Record<string, string> = {
    AVAILABLE: 'text-emerald-700',
    RESERVED: 'text-amber-700',
    SOLD: 'text-red-600',
    RENTED: 'text-blue-700',
    WAITING_PAYMENT: 'text-amber-700',
    BLOCKED: 'text-gray-600',
    EXCHANGED: 'text-violet-700',
};

// §8 Status Badge — texto simples colorido, sem pílula/fundo/uppercase
const UnitStatusBadge: React.FC<{ status?: string }> = ({ status }) => {
    if (!status) return <span className="text-sm font-normal text-gray-400">—</span>;
    return (
        <span className={`text-sm font-normal ${UNIT_STATUS_COLOR[status] || 'text-gray-600'}`}>
            {UNIT_STATUS_LABEL[status] || status}
        </span>
    );
};

// §7.1 campo editável inline — mesma tipografia do TD (text-sm font-normal), com máscara R$
const parsePrice = (s: string): number => {
    const cleaned = s.replace(/[^\d.,-]/g, '').trim();
    if (!cleaned) return 0;
    const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : 0;
};

const PriceInput: React.FC<{ value: number; onCommit: (v: number) => void }> = ({ value, onCommit }) => {
    const [focused, setFocused] = React.useState(false);
    const [draft, setDraft] = React.useState('');
    return (
        <input
            type="text"
            inputMode="decimal"
            value={focused ? draft : formatMoney(value)}
            onFocus={() => { setFocused(true); setDraft(value ? String(value) : ''); }}
            onChange={e => setDraft(e.target.value)}
            onBlur={() => { setFocused(false); onCommit(parsePrice(draft)); }}
            className="w-36 text-right text-sm font-normal px-2 py-1 rounded border border-gray-300 bg-white outline-none focus:border-blue-400 transition-all enabled:hover:border-gray-400"
        />
    );
};

// §7.1 campo editável inline — thumbnail 40x40, clique abre o seletor de arquivo.
const PhotoCell: React.FC<{ url: string | null | undefined; uploading: boolean; onSelect: (file: File) => void }> = ({ url, uploading, onSelect }) => {
    const inputRef = React.useRef<HTMLInputElement>(null);
    return (
        <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="w-10 h-10 rounded-lg border border-gray-200 bg-gray-50 overflow-hidden flex items-center justify-center shrink-0 hover:border-blue-400 transition-all disabled:opacity-50"
            title="Alterar foto da unidade"
        >
            {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
            ) : url ? (
                <img src={url} alt="" className="w-full h-full object-cover" />
            ) : (
                <ImageIcon className="w-4 h-4 text-gray-300" />
            )}
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) onSelect(f); e.target.value = ''; }}
            />
        </button>
    );
};

// position_type (commercial_properties) — labels alinhadas a PropertyModal.tsx
const POSITION_LABEL: Record<string, string> = { FRONT: 'Frente', LATERAL: 'Lateral', BACK: 'Fundos' };

const num = (v: number | null | undefined) => (v != null ? String(v) : '—');
const areaFmt = (v: number | null | undefined) => (v != null ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²` : '—');

const COLUMNS: ColumnConfig[] = [
    { key: 'photo',    label: 'Foto',               sortable: false },
    { key: 'unit',     label: 'Unidade',            sortable: true },
    { key: 'status',   label: 'Status',             sortable: true },
    // Só no empreendimento do tipo LOTE — e lá Dormitórios/Vagas/Banheiros/Pavimento/Posição
    // saem (colunasForaDaTabelaDePrecos). Vêm de empreendimento_units.quadra/lote.
    { key: 'quadra',   label: 'Quadra',             sortable: true },
    { key: 'lote',     label: 'Nº do lote',         sortable: true },
    { key: 'privArea', label: 'Área privativa',     sortable: true },
    { key: 'bedrooms', label: 'Dormitórios',        sortable: true },
    { key: 'parking',  label: 'Vagas',              sortable: true },
    { key: 'bathrooms',label: 'Banheiros',          sortable: true },
    { key: 'floor',    label: 'Pavimento',          sortable: true },
    { key: 'position', label: 'Posição',            sortable: true },
    { key: 'current',  label: 'Preço vigente',      sortable: true },
    { key: 'price',    label: 'Preço nesta versão', sortable: true },
    // Variação = "nesta versão" sobre "vigente". Na versão ATIVA é 0% em toda
    // linha por construção (ativar grava o vigente a partir dela) — só diverge em
    // rascunho/substituída.
    { key: 'delta',    label: 'Variação',           sortable: true },
    // Regras da aba Inteligência que casam com a unidade (nome, % e R$ de cada,
    // total). Ordena pelo total em %.
    { key: 'rules',    label: 'Regras da Inteligência', sortable: true },
    { key: 'visibleToBroker', label: 'Visível p/ Corretor', sortable: true },
    { key: 'showPrice',       label: 'Exibir Preço',        sortable: true },
];

// Larguras padrão do redimensionamento de colunas (§6.1).
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    photo: 80, unit: 170, status: 120, quadra: 120, lote: 140, privArea: 163, bedrooms: 148, parking: 111,
    bathrooms: 137, floor: 140, position: 123, current: 162, price: 199, delta: 110,
    rules: 320, visibleToBroker: 192, showPrice: 150,
};

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. currentLabel/versionLabel dependem do modo (venda x
// locação) — resolvidos em runtime, na hora de montar o thead (ver `cfg`).
const PRICE_TABLE_COLUMN_HEADERS: Record<string, { label: string; className: string }> = {
    photo: { label: 'Foto', className: 'px-6 py-2 border-r border-gray-100 relative overflow-hidden' },
    unit: { label: 'Unidade', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    quadra: { label: 'Quadra', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    lote: { label: 'Nº do lote', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    privArea: { label: 'Área privativa', className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    bedrooms: { label: 'Dormitórios', className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    parking: { label: 'Vagas', className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    bathrooms: { label: 'Banheiros', className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    floor: { label: 'Pavimento', className: 'px-6 py-2 border-r border-gray-100 text-right whitespace-nowrap overflow-hidden' },
    position: { label: 'Posição', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    current: { label: 'Preço vigente', className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
    price: { label: 'Preço nesta versão', className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
    delta: { label: 'Variação', className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
    rules: { label: 'Regras da Inteligência', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    visibleToBroker: { label: 'Visível p/ Corretor', className: 'px-6 py-2 border-r border-gray-100 text-center whitespace-nowrap overflow-hidden' },
    showPrice: { label: 'Exibir Preço', className: 'px-6 py-2 text-center whitespace-nowrap overflow-hidden' },
};

const fmtBRL = formatMoney;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Mesmo vocabulário da aba Inteligência (RentalIntelligenceTab.tsx): nome da
// regra cai no rótulo da característica quando a regra é anterior à coluna
// `name`; percentual com sinal, verde/vermelho/cinza.
const ruleDisplayName = (rule: RentalPricingRule) => (rule.name ?? '').trim() || rule.attribute_label;
const fmtPct = (pct: number) => `${pct > 0 ? '+' : ''}${pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const pctColor = (pct: number) => (pct > 0 ? 'text-emerald-600' : pct < 0 ? 'text-rose-600' : 'text-gray-400');

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna.
function renderPriceTableCell(
    key: string,
    item: CommercialPriceTableItem,
    ctx: {
        isDraft: boolean;
        uploadingPhotoId: string | null;
        onSelectPhoto: (item: CommercialPriceTableItem, file: File) => void;
        onCommitPrice: (itemId: string, v: number) => void;
        onToggleVisibility: (item: CommercialPriceTableItem) => void;
        onToggleShowPrice: (item: CommercialPriceTableItem) => void;
        /** property_id → regras que casaram HOJE. `null` = prédio sem regra ativa,
         *  sem unidades em memória, ou regras indisponíveis. */
        ruleBreakdown: Record<string, AdjustmentBreakdown> | null;
        /** property_id → registro do que o Aplicar gravou (fonte preferida). */
        ruleApplications: Record<string, PricingRuleApplication> | null;
        /** property_id → quadra/lote da unidade do empreendimento (só no LOTE). */
        quadraLote: Record<string, { quadra: string | null; lote: string | null }>;
    },
): React.ReactNode {
    switch (key) {
        case 'photo':
            return (
                <PhotoCell
                    url={item.photo_url}
                    uploading={ctx.uploadingPhotoId === item.id}
                    onSelect={file => ctx.onSelectPhoto(item, file)}
                />
            );
        case 'unit':
            return <span className="text-sm font-normal text-gray-700">{item.property_name || '—'}</span>;
        case 'status':
            return <UnitStatusBadge status={item.property_status} />;
        case 'quadra':
            return <span className="text-sm font-normal text-gray-600 whitespace-nowrap">{ctx.quadraLote[item.property_id]?.quadra || '—'}</span>;
        case 'lote':
            return <span className="text-sm font-normal text-gray-600 whitespace-nowrap">{ctx.quadraLote[item.property_id]?.lote || '—'}</span>;
        case 'privArea':
            return <span className="text-right text-sm font-normal text-gray-600 whitespace-nowrap block">{areaFmt(item.private_area)}</span>;
        case 'bedrooms':
            return <span className="text-right text-sm font-normal text-gray-600 block">{num(item.bedrooms)}</span>;
        case 'parking':
            return <span className="text-right text-sm font-normal text-gray-600 block">{num(item.parking_spaces)}</span>;
        case 'bathrooms':
            return <span className="text-right text-sm font-normal text-gray-600 block">{num(item.bathrooms)}</span>;
        case 'floor':
            return <span className="text-right text-sm font-normal text-gray-600 block">{num(item.floor)}</span>;
        case 'position':
            return <span className="text-sm font-normal text-gray-600 whitespace-nowrap">{item.position_type ? (POSITION_LABEL[item.position_type] || item.position_type) : '—'}</span>;
        case 'current': {
            const cur = item.current_price ?? item.price;
            return <span className="text-right text-sm font-medium text-gray-800 block">{formatMoney(cur)}</span>;
        }
        case 'price':
            return ctx.isDraft ? (
                <div className="text-right"><PriceInput value={item.price} onCommit={v => ctx.onCommitPrice(item.id, v)} /></div>
            ) : (
                <span className="text-right text-sm font-medium text-gray-800 block">{formatMoney(item.price)}</span>
            );
        case 'delta': {
            // Sem vigente (unidade nunca precificada) não há base de comparação.
            // Com vigente e sem diferença, mostra 0,0% — "—" lia como "sem dado"
            // e a versão ativa inteira parecia uma coluna quebrada.
            const cur = item.current_price;
            if (cur == null || cur <= 0) {
                return <span className="text-right text-sm font-normal text-gray-300 block" title="Sem valor vigente para comparar">—</span>;
            }
            const diff = ((item.price - cur) / cur) * 100;
            return (
                <span
                    className={`text-right text-sm font-normal block ${pctColor(diff)}`}
                    title={`Vigente ${formatMoney(cur)} → nesta versão ${formatMoney(item.price)}`}
                >
                    {`${diff > 0 ? '+' : ''}${diff.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}
                </span>
            );
        }
        case 'rules': {
            const linhas = describeRuleCell({ propertyId: item.property_id, price: item.price }, ctx.ruleApplications, ctx.ruleBreakdown);
            if (!linhas) {
                return <span className="text-sm font-normal text-gray-300" title="Nenhuma regra ativa na aba Inteligência para este prédio, e nenhum registro de aplicação para esta unidade">—</span>;
            }
            const { entradas, totalPct, totalAmount, aviso, titulo } = linhas;
            return (
                <div className="text-sm font-normal text-gray-600 space-y-0.5" title={titulo}>
                    {entradas.length === 0 ? (
                        <div className="text-gray-400">Sem regra</div>
                    ) : entradas.map((e, i) => (
                        <div key={`${e.id}-${i}`} className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 truncate" title={e.nome}>{e.nome}</span>
                            <span className="shrink-0 whitespace-nowrap">
                                <span className={pctColor(e.pct)}>{fmtPct(e.pct)}</span>
                                <span className="text-gray-400"> · </span>{formatMoney(e.valor)}
                            </span>
                        </div>
                    ))}
                    <div className="flex items-baseline justify-between gap-3 border-t border-gray-100 pt-0.5 font-medium text-gray-800">
                        <span className="flex items-center gap-1">
                            Total
                            {/* Triângulo âmbar = o que está na tela não explica mais o
                                preço. Info cinza = leitura estimada, sem registro do
                                Aplicar. Os dois repetem o motivo no `title` porque o
                                ícone sozinho não diz qual dos dois casos é. */}
                            {aviso && (
                                <span title={aviso.texto} className="inline-flex shrink-0">
                                    {aviso.tom === 'alerta'
                                        ? <AlertTriangle className="w-3.5 h-3.5 text-amber-500" aria-label={aviso.texto} />
                                        : <Info className="w-3.5 h-3.5 text-gray-400" aria-label={aviso.texto} />}
                                </span>
                            )}
                        </span>
                        <span className="shrink-0 whitespace-nowrap">
                            <span className={pctColor(totalPct)}>{fmtPct(totalPct)}</span>
                            <span className="text-gray-400 font-normal"> · </span>{formatMoney(totalAmount)}
                        </span>
                    </div>
                </div>
            );
        }
        // Escala do switch de tabela: ui/TableSwitch (36×20). Estes dois estavam
        // em 44×24 — desenho anterior ao ajuste de escala, que ficava maior que
        // o texto da linha ao lado (apontado pelo usuário em 2026-09-23, tendo
        // a coluna "Portal do Cliente" de Clientes como referência).
        case 'visibleToBroker':
            return (
                <TableSwitch
                    checked={item.visible_to_broker ?? true}
                    onChange={() => ctx.onToggleVisibility(item)}
                />
            );
        case 'showPrice':
            return (
                <TableSwitch
                    checked={item.show_price_to_broker ?? true}
                    onChange={() => ctx.onToggleShowPrice(item)}
                    title="Ligado: o corretor vê o preço desta unidade. Desligado: a unidade continua listada, sem o valor."
                />
            );
        default:
            return null;
    }
}

export const PriceTableManager: React.FC<Props> = ({ organizationId, buildingId, buildingName, mode = 'sale', properties }) => {
    const cfg = MODE_CONFIG[mode];
    const svc = cfg.service;
    // Colunas com labels do modo (o dropdown de configurar colunas mostra estes).
    // Estrutura do tipo do empreendimento do prédio: no LOTE a tabela troca
    // Dormitórios/Vagas/Banheiros/Pavimento/Posição por Quadra/Nº do lote. Só leitura,
    // best-effort — sem vínculo ou com erro, fica a tabela de sempre (TORRES).
    const [estrutura, setEstrutura] = React.useState<EstruturaDoTipo>('TORRES');
    const [quadraLote, setQuadraLote] = React.useState<Record<string, { quadra: string | null; lote: string | null }>>({});
    React.useEffect(() => {
        let cancelled = false;
        empreendimentoService.loteDoPredio(buildingId, mode === 'rental' ? 'RENTAL' : 'SALE')
            .then(r => { if (!cancelled) { setEstrutura(r.estrutura); setQuadraLote(r.quadraLote); } })
            .catch(err => {
                console.warn('[PriceTableManager] tipo do empreendimento do prédio indisponível:', err);
                if (!cancelled) { setEstrutura('TORRES'); setQuadraLote({}); }
            });
        return () => { cancelled = true; };
    }, [buildingId, mode]);
    const colunasFora = React.useMemo(() => colunasForaDaTabelaDePrecos(estrutura), [estrutura]);
    const columnsForConfig = React.useMemo<ColumnConfig[]>(() => COLUMNS
        .filter(c => !colunasFora.has(c.key))
        .map(c =>
            c.key === 'current' ? { ...c, label: cfg.currentLabel }
            : c.key === 'price' ? { ...c, label: cfg.versionLabel }
            : c
        ), [cfg.currentLabel, cfg.versionLabel, colunasFora]);
    const confirm = useConfirm();
    const [tables, setTables] = React.useState<CommercialPriceTable[]>([]);
    const [selectedTableId, setSelectedTableId] = React.useState<string | null>(null);
    const [items, setItems] = React.useState<CommercialPriceTableItem[]>([]);
    const [buildingUnits, setBuildingUnits] = React.useState<{ id: string; name: string | null }[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [loadingItems, setLoadingItems] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [creating, setCreating] = React.useState(false);
    const [activating, setActivating] = React.useState(false);
    const [applyingAdjustment, setApplyingAdjustment] = React.useState(false);
    const [uploadingPhotoId, setUploadingPhotoId] = React.useState<string | null>(null);
    // Seleção em lote (§10) — marca as unidades iguais e manda uma foto para todas.
    const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
    const [applyingBatchPhoto, setApplyingBatchPhoto] = React.useState(false);
    const batchPhotoInputRef = React.useRef<HTMLInputElement>(null);
    const lastSelectedIndexRef = React.useRef<number | null>(null);

    const [searchTerm, setSearchTerm] = usePersistedState<string>(`priceTable:${mode}:search`, '');
    const tableColumns = useTableColumns(COLUMNS, `priceTableColumns:${mode}`);
    // O que o usuário escolheu ver, menos o que não existe no tipo do prédio.
    const colunasNaTela = tableColumns.orderedVisibleColumns.filter(k => !colunasFora.has(k));
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, `priceTableColWidths:${mode}`);
    // Largura = soma exata das colunas visíveis + checkbox fixo de seleção (§6.1).
    const tableTotalWidth = COLUMNS
        .filter(c => colunasNaTela.includes(c.key))
        .reduce((sum, c) => sum + cols.getWidth(c.key), 0)
        + 40;

    // Reajuste em massa
    const [adjustMode, setAdjustMode] = React.useState<'percent' | 'index'>('percent');
    const [percent, setPercent] = React.useState('');
    const [indexName, setIndexName] = React.useState<IndexName>('INCC-M');
    const [baseMonth, setBaseMonth] = React.useState(thisMonth());
    const [targetMonth, setTargetMonth] = React.useState(thisMonth());

    const loadTables = React.useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const rows = await svc.listTables(buildingId);
            setTables(rows);
            setSelectedTableId(prev => rows.some(t => t.id === prev) ? prev : (rows[0]?.id ?? null));
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [buildingId]);

    React.useEffect(() => { loadTables(); }, [loadTables]);

    React.useEffect(() => {
        svc.listBuildingUnits(buildingId)
            .then(setBuildingUnits)
            .catch(err => console.error('[PriceTableManager] erro ao listar unidades do edifício:', err));
    }, [buildingId]);

    const loadItems = React.useCallback(async (tableId: string) => {
        setLoadingItems(true);
        try {
            const rows = await svc.getTableItems(tableId);
            setItems(rows);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoadingItems(false);
        }
    }, []);

    React.useEffect(() => {
        if (selectedTableId) loadItems(selectedTableId);
        else setItems([]);
    }, [selectedTableId, loadItems]);

    const selectedTable = tables.find(t => t.id === selectedTableId) ?? null;
    const isDraft = selectedTable?.status === 'draft';

    // Regras da aba Inteligência × unidades deste prédio — o MESMO par
    // (list + resolveUnitAttributes) que handleApplyRentalPricing/handleApplyPricing
    // usam ao aplicar a Hedônica, para a coluna explicar exatamente o que o motor
    // somou. Best-effort: sem regra ativa, sem unidade em memória ou com a ponte
    // do empreendimento fora, a coluna mostra "—" e o resto da tela segue.
    const unitsInMemory = React.useMemo(
        () => (properties ?? []).filter(p => p.parent_id === buildingId),
        [properties, buildingId],
    );
    const [ruleBreakdown, setRuleBreakdown] = React.useState<Record<string, AdjustmentBreakdown> | null>(null);
    // Registro do que o Aplicar gravou (pricing_rule_applications) — fonte
    // preferida da coluna. Carregado à parte do breakdown ao vivo porque não
    // depende das unidades em memória: existe registro mesmo sem `properties`.
    const [ruleApplications, setRuleApplications] = React.useState<Record<string, PricingRuleApplication> | null>(null);
    React.useEffect(() => {
        let cancelled = false;
        pricingRuleApplicationService.listByBuilding(buildingId, mode === 'rental' ? 'RENTAL' : 'SALE')
            .then(rows => { if (!cancelled) setRuleApplications(Object.keys(rows).length > 0 ? rows : null); })
            .catch(err => {
                console.warn('[PriceTableManager] registro de aplicação das regras indisponível:', err);
                if (!cancelled) setRuleApplications(null);
            });
        return () => { cancelled = true; };
    }, [buildingId, mode]);
    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                if (unitsInMemory.length === 0) { setRuleBreakdown(null); return; }
                const rules = await rentalPricingRuleService.list(buildingId);
                if (!rules.some(r => r.active)) { if (!cancelled) setRuleBreakdown(null); return; }
                const attrs = await rentalPricingRuleService.resolveUnitAttributes(
                    unitsInMemory, organizationId, mode === 'rental' ? 'RENTAL' : 'SALE',
                );
                if (!cancelled) setRuleBreakdown(computeAdjustmentBreakdown(attrs, rules));
            } catch (err) {
                console.warn('[PriceTableManager] regras da Inteligência indisponíveis:', err);
                if (!cancelled) setRuleBreakdown(null);
            }
        })();
        return () => { cancelled = true; };
    }, [buildingId, unitsInMemory, organizationId, mode]);

    const handleCreateDraft = async () => {
        const nextVersion = (tables.reduce((max, t) => {
            const m = t.version_label.match(/v(\d+)/i);
            return m ? Math.max(max, Number(m[1])) : max;
        }, 0)) + 1;
        setCreating(true);
        setError(null);
        try {
            const table = await svc.createDraftFromActive(organizationId, buildingId, `v${nextVersion}`);
            await loadTables();
            setSelectedTableId(table.id);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setCreating(false);
        }
    };

    const handleUpdateItemPrice = async (itemId: string, price: number) => {
        setItems(prev => prev.map(i => i.id === itemId ? { ...i, price } : i));
        try {
            await svc.updateItemPrice(itemId, price);
        } catch (err: any) {
            setError(err.message);
        }
    };

    const handleToggleVisibility = async (item: CommercialPriceTableItem) => {
        const next = !(item.visible_to_broker ?? true);
        setItems(prev => prev.map(i => i.id === item.id ? { ...i, visible_to_broker: next } : i));
        try {
            await svc.updateItemVisibility(item.property_id, next);
        } catch (err: any) {
            setError(err.message);
            setItems(prev => prev.map(i => i.id === item.id ? { ...i, visible_to_broker: !next } : i));
        }
    };

    /** "Exibir Preço": independente de "Visível p/ Corretor" — a unidade continua
     *  listada no portal, mas sem o valor. */
    const handleToggleShowPrice = async (item: CommercialPriceTableItem) => {
        const next = !(item.show_price_to_broker ?? true);
        setItems(prev => prev.map(i => i.id === item.id ? { ...i, show_price_to_broker: next } : i));
        try {
            await svc.updateItemShowPrice(item.property_id, next);
        } catch (err: any) {
            setError(err.message);
            setItems(prev => prev.map(i => i.id === item.id ? { ...i, show_price_to_broker: !next } : i));
        }
    };

    const handleUpdateItemPhoto = async (item: CommercialPriceTableItem, file: File) => {
        setUploadingPhotoId(item.id);
        setError(null);
        try {
            const url = await svc.uploadItemPhoto(organizationId, item.property_id, file);
            await svc.updateItemPhoto(item.property_id, url);
            setItems(prev => prev.map(i => i.id === item.id ? { ...i, photo_url: url } : i));
        } catch (err: any) {
            setError(err.message);
        } finally {
            setUploadingPhotoId(null);
        }
    };

    const clearSelection = () => { setSelectedIds(new Set()); lastSelectedIndexRef.current = null; };

    /** §10.1 — Shift+clique seleciona o intervalo desde a última âncora. */
    const handleRowCheck = (itemId: string, index: number, shiftKey: boolean) => {
        if (shiftKey && lastSelectedIndexRef.current !== null) {
            const [start, end] = lastSelectedIndexRef.current < index
                ? [lastSelectedIndexRef.current, index]
                : [index, lastSelectedIndexRef.current];
            const rangeIds = visibleItems.slice(start, end + 1).map(i => i.id);
            setSelectedIds(prev => new Set([...prev, ...rangeIds]));
            return; // âncora só muda em clique sem Shift
        }
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(itemId)) next.delete(itemId); else next.add(itemId);
            return next;
        });
        lastSelectedIndexRef.current = index;
    };

    /** Envia UMA foto e grava em todas as unidades selecionadas (unidades do
     *  mesmo tipo compartilham a imagem). */
    const handleBatchPhoto = async (file: File) => {
        const selected = items.filter(i => selectedIds.has(i.id));
        if (selected.length === 0) return;
        setApplyingBatchPhoto(true);
        setError(null);
        try {
            const url = await svc.uploadBatchPhoto(organizationId, buildingId, file);
            await svc.applyPhotoToUnits(selected.map(i => i.property_id), url);
            const ids = new Set(selected.map(i => i.id));
            setItems(prev => prev.map(i => ids.has(i.id) ? { ...i, photo_url: url } : i));
            clearSelection();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setApplyingBatchPhoto(false);
        }
    };

    const handleApplyAdjustment = async () => {
        if (!selectedTableId) return;
        setApplyingAdjustment(true);
        setError(null);
        try {
            if (adjustMode === 'percent') {
                const pct = Number(percent);
                if (!pct) { setError('Informe um percentual diferente de zero.'); return; }
                await svc.applyBulkAdjustment(selectedTableId, { percent: pct });
            } else {
                await svc.applyBulkAdjustment(selectedTableId, {
                    indexName, baseMonth: `${baseMonth}-01`, targetMonth: `${targetMonth}-01`, organizationId,
                });
            }
            await loadItems(selectedTableId);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setApplyingAdjustment(false);
        }
    };

    const handleActivate = async () => {
        if (!selectedTableId || !selectedTable) return;
        const ok = await confirm({
            title: `Ativar "${selectedTable.version_label}"?`,
            message: `${items.length} unidade${items.length > 1 ? 's' : ''} ${items.length > 1 ? 'terão' : 'terá'} o preço atualizado imediatamente no Comercial. A tabela vigente atual (se houver) será marcada como substituída.`,
            confirmLabel: 'Ativar',
            variant: 'warning',
        });
        if (!ok) return;
        setActivating(true);
        setError(null);
        try {
            await svc.activateTable(selectedTableId);
            await loadTables();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setActivating(false);
        }
    };

    const totalDraft = items.reduce((s, i) => s + i.price, 0);
    const totalCurrent = items.reduce((s, i) => s + (i.current_price ?? i.price), 0);
    const deltaPct = totalCurrent > 0 ? ((totalDraft - totalCurrent) / totalCurrent) * 100 : 0;

    // Venda: o que sobra para vender. Mesma base do "Total Nesta Versão" (price),
    // descontando pelo status da unidade no Comercial (commercial_properties.status).
    const permutadas = items.filter(i => i.property_status === 'EXCHANGED');
    const vendidas = items.filter(i => i.property_status === 'SOLD');
    const somaPreco = (l: CommercialPriceTableItem[]) => l.reduce((s, i) => s + i.price, 0);
    const totalSemPermutadas = totalDraft - somaPreco(permutadas);
    const totalSemPermutadasEVendidas = totalSemPermutadas - somaPreco(vendidas);
    const qtdUnidades = (n: number, adjetivo: string) => `${n} ${n === 1 ? `unidade ${adjetivo}` : `unidades ${adjetivo}s`}`;

    // Unidades publicadas no Comercial que ainda não estão nesta versão (a lista de
    // itens de uma versão é congelada na criação do rascunho — ver createDraftFromActive).
    const missingUnits = React.useMemo(() => {
        const inVersion = new Set(items.map(i => i.property_id));
        return buildingUnits.filter(u => !inVersion.has(u.id));
    }, [buildingUnits, items]);

    // Mesma base da célula: sem vigente não há variação (ordena como -∞).
    const itemDelta = (i: CommercialPriceTableItem) => {
        const cur = i.current_price;
        return cur != null && cur > 0 ? ((i.price - cur) / cur) * 100 : -Infinity;
    };
    // Mesma precedência da célula: o registro da aplicação manda; sem ele, a
    // avaliação ao vivo. Sem nenhum dos dois a linha ordena por último.
    const itemRulesPct = (i: CommercialPriceTableItem) =>
        ruleApplications?.[i.property_id]?.total_pct
        ?? ruleBreakdown?.[i.property_id]?.totalPct
        ?? -Infinity;

    const visibleItems = React.useMemo(() => {
        const term = searchTerm.trim().toLowerCase();
        const filtered = term
            ? items.filter(i => (i.property_name || '').toLowerCase().includes(term)
                || (UNIT_STATUS_LABEL[i.property_status || ''] || '').toLowerCase().includes(term))
            : items;
        const { sortColumn, sortDirection } = tableColumns;
        const dir = sortDirection === 'asc' ? 1 : -1;
        const sorted = [...filtered].sort((a, b) => {
            if (!sortColumn) return (a.property_name || '').localeCompare(b.property_name || '', 'pt-BR', { numeric: true });
            const n = (v: number | null | undefined) => v ?? -Infinity;
            switch (sortColumn) {
                case 'unit':      return (a.property_name || '').localeCompare(b.property_name || '', 'pt-BR', { numeric: true }) * dir;
                case 'status':    return (UNIT_STATUS_LABEL[a.property_status || ''] || '').localeCompare(UNIT_STATUS_LABEL[b.property_status || ''] || '', 'pt-BR') * dir;
                case 'quadra':    return (quadraLote[a.property_id]?.quadra || '').localeCompare(quadraLote[b.property_id]?.quadra || '', 'pt-BR', { numeric: true }) * dir;
                case 'lote':      return (quadraLote[a.property_id]?.lote || '').localeCompare(quadraLote[b.property_id]?.lote || '', 'pt-BR', { numeric: true }) * dir;
                case 'privArea':  return (n(a.private_area) - n(b.private_area)) * dir;
                case 'bedrooms':  return (n(a.bedrooms) - n(b.bedrooms)) * dir;
                case 'parking':   return (n(a.parking_spaces) - n(b.parking_spaces)) * dir;
                case 'bathrooms': return (n(a.bathrooms) - n(b.bathrooms)) * dir;
                case 'floor':     return (n(a.floor) - n(b.floor)) * dir;
                case 'position':  return (POSITION_LABEL[a.position_type || ''] || '').localeCompare(POSITION_LABEL[b.position_type || ''] || '', 'pt-BR') * dir;
                case 'current':   return ((a.current_price ?? a.price) - (b.current_price ?? b.price)) * dir;
                case 'price':     return (a.price - b.price) * dir;
                // Comparação explícita: -∞ − -∞ dá NaN e desordena o sort.
                case 'delta':     { const x = itemDelta(a), y = itemDelta(b); return (x === y ? 0 : x < y ? -1 : 1) * dir; }
                case 'rules':     { const x = itemRulesPct(a), y = itemRulesPct(b); return (x === y ? 0 : x < y ? -1 : 1) * dir; }
                case 'visibleToBroker': return (Number(a.visible_to_broker ?? true) - Number(b.visible_to_broker ?? true)) * dir;
                case 'showPrice': return (Number(a.show_price_to_broker ?? true) - Number(b.show_price_to_broker ?? true)) * dir;
                default:          return 0;
            }
        });
        return sorted;
    }, [items, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection, ruleBreakdown, ruleApplications, quadraLote]);

    if (loading) return <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div>;

    return (
        <div className="space-y-6">
            {error && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 text-xs text-rose-700 font-medium flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {error}
                </div>
            )}

            {/* Versões */}
            <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h3 className="font-black text-gray-900 text-sm">{cfg.title} — {buildingName}</h3>
                        <p className="text-xs text-gray-400 font-medium mt-0.5">Versões com histórico; ativar grava o preço em todas as unidades de uma vez.</p>
                    </div>
                    <button
                        onClick={handleCreateDraft}
                        disabled={creating}
                        className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-black text-xs uppercase tracking-wider"
                    >
                        {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Nova Versão
                    </button>
                </div>

                {tables.length === 0 ? (
                    <p className="text-xs text-gray-400 font-medium py-6 text-center">Nenhuma versão criada ainda. A primeira versão clona os preços atuais das unidades.</p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {tables.map(t => (
                            <button
                                key={t.id}
                                onClick={() => setSelectedTableId(t.id)}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                                    selectedTableId === t.id ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-500 hover:border-gray-300'
                                }`}
                            >
                                {t.status === 'active' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                    : t.status === 'draft' ? <Clock className="w-3.5 h-3.5 text-amber-500" />
                                    : <Archive className="w-3.5 h-3.5 text-gray-400" />}
                                {t.version_label}
                                <span className={`text-xs font-normal ${STATUS_COLOR[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                                <span className="text-gray-400 font-medium">{fmtDate(t.created_at)}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Detalhe da versão selecionada */}
            {selectedTable && (
                <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm space-y-5">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                            <span className={`text-sm font-normal ${STATUS_COLOR[selectedTable.status]}`}>
                                {STATUS_LABEL[selectedTable.status]}
                            </span>
                            <span className="text-sm font-black text-gray-800">{selectedTable.version_label}</span>
                        </div>
                        {isDraft && (
                            <button
                                onClick={handleActivate}
                                disabled={activating || items.length === 0}
                                className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-black text-xs uppercase tracking-wider"
                            >
                                {activating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Ativar esta versão
                            </button>
                        )}
                    </div>

                    {/* Aviso: unidades publicadas no Comercial fora desta versão (lista congelada na criação) */}
                    {!loadingItems && missingUnits.length > 0 && (
                        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-start gap-3">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-amber-800">
                                    {missingUnits.length} unidade{missingUnits.length > 1 ? 's' : ''} publicada{missingUnits.length > 1 ? 's' : ''} no Comercial {missingUnits.length > 1 ? 'não estão' : 'não está'} nesta versão.
                                </p>
                                <p className="text-xs text-amber-700/80 mt-0.5">
                                    A lista de unidades é fixada quando a versão é criada. Crie uma nova versão para incluir {missingUnits.length > 1 ? 'as unidades novas' : 'a unidade nova'}: {missingUnits.map(u => u.name || '—').join(', ')}
                                </p>
                            </div>
                            <button
                                onClick={handleCreateDraft}
                                disabled={creating}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-[6px] font-medium text-[13px] transition-all active:scale-95 shrink-0"
                            >
                                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-[15px] h-[15px]" />} Nova versão
                            </button>
                        </div>
                    )}

                    {/* Reajuste em massa — só em rascunho */}
                    {isDraft && (
                        <div className="bg-gray-50/60 border border-gray-100 rounded-2xl p-4 space-y-3">
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setAdjustMode('percent')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider ${adjustMode === 'percent' ? 'bg-blue-600 text-white' : 'bg-white text-gray-500 border border-gray-200'}`}
                                >
                                    <Percent className="w-3.5 h-3.5 inline mr-1" /> Percentual
                                </button>
                                <button
                                    onClick={() => setAdjustMode('index')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider ${adjustMode === 'index' ? 'bg-blue-600 text-white' : 'bg-white text-gray-500 border border-gray-200'}`}
                                >
                                    <TrendingUp className="w-3.5 h-3.5 inline mr-1" /> Índice (INCC/IPCA...)
                                </button>
                            </div>

                            {adjustMode === 'percent' ? (
                                <div className="flex items-center gap-2">
                                    <input
                                        type="number" step="0.01" placeholder="Ex: 5 ou -3"
                                        value={percent} onChange={e => setPercent(e.target.value)}
                                        className="px-3 h-9 border border-gray-300 rounded-[6px] text-sm font-bold outline-none focus:border-blue-400 w-40 bg-white enabled:hover:border-gray-400"
                                    />
                                    <span className="text-xs text-gray-400 font-medium">% sobre o preço de cada unidade nesta versão</span>
                                </div>
                            ) : (
                                <div className="flex flex-wrap items-center gap-2">
                                    <select value={indexName} onChange={e => setIndexName(e.target.value as IndexName)}
                                        className="px-3 h-9 border border-gray-300 rounded-[6px] text-sm font-bold outline-none focus:border-blue-400 bg-white enabled:hover:border-gray-400">
                                        {INDEX_NAMES.map(n => <option key={n} value={n}>{n}</option>)}
                                    </select>
                                    <input type="month" value={baseMonth} onChange={e => setBaseMonth(e.target.value)}
                                        className="px-3 h-9 border border-gray-300 rounded-[6px] text-sm font-bold outline-none focus:border-blue-400 bg-white enabled:hover:border-gray-400" />
                                    <span className="text-xs text-gray-400 font-medium">até</span>
                                    <input type="month" value={targetMonth} onChange={e => setTargetMonth(e.target.value)}
                                        className="px-3 h-9 border border-gray-300 rounded-[6px] text-sm font-bold outline-none focus:border-blue-400 bg-white enabled:hover:border-gray-400" />
                                </div>
                            )}

                            <button
                                onClick={handleApplyAdjustment}
                                disabled={applyingAdjustment}
                                className="px-4 py-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2"
                            >
                                {applyingAdjustment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                                Aplicar reajuste em massa
                            </button>
                        </div>
                    )}

                    {/* Impacto total */}
                    {items.length > 0 && (
                        <div className={mode === 'sale' ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3' : 'grid grid-cols-3 gap-3'}>
                            <KpiCard shadow={false} size="sm" label={cfg.totalCurrentLabel} value={fmtBRL(totalCurrent)} color="gray" />
                            <KpiCard shadow={false} size="sm" label={cfg.totalVersionLabel} value={fmtBRL(totalDraft)} color="blue" />
                            <KpiCard shadow={false} size="sm" label="Variação" value={`${deltaPct > 0 ? '+' : ''}${deltaPct.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`} color={deltaPct >= 0 ? 'emerald' : 'rose'} />
                            {mode === 'sale' && (
                                <>
                                    <KpiCard shadow={false} size="sm" label="Total sem permutadas" value={fmtBRL(totalSemPermutadas)}
                                        sub={`− ${qtdUnidades(permutadas.length, 'permutada')}`} color="violet" />
                                    <KpiCard shadow={false} size="sm" label="Total sem permutadas e vendidas" value={fmtBRL(totalSemPermutadasEVendidas)}
                                        sub={`− ${qtdUnidades(permutadas.length, 'permutada')}, ${qtdUnidades(vendidas.length, 'vendida')}`} color="indigo" />
                                </>
                            )}
                        </div>
                    )}

                    {/* Toolbar — busca por unidade/status + configurar colunas (§5.1 desaninhada, sem grid/lista) */}
                    <div className="flex flex-col md:flex-row gap-2.5 items-center">
                        <div className="flex-1 relative w-full">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por unidade ou status..."
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>
                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={columnsForConfig}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                            />
                            {/* Ajustar largura ao conteúdo (§6.1.2) — sob comando explícito, nunca automático. */}
                            <button
                                onClick={() => cols.autoFit()}
                                className="p-1.5 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* Itens */}
                    {loadingItems ? (
                        <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-blue-600" /></div>
                    ) : visibleItems.length === 0 ? (
                        <div className="text-center py-12 text-sm text-gray-400 font-medium">
                            {items.length === 0 ? 'Nenhuma unidade nesta versão.' : 'Nenhuma unidade encontrada para a busca.'}
                        </div>
                    ) : (
                        <div className="bg-white rounded-[10px] border border-gray-100 overflow-hidden">
                            <div className="overflow-x-auto">
                                <table ref={cols.tableRef} className="text-left border-collapse" style={{ tableLayout: 'fixed', width: tableTotalWidth }}>
                                    <colgroup>
                                        {/* checkbox de seleção — largura fixa, sem data-col-key (não é redimensionável). */}
                                        <col style={{ width: '40px' }} />
                                        {colunasNaTela.map(key => (
                                            <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                        ))}
                                    </colgroup>
                                    <thead>
                                        <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                            <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
                                                <input
                                                    type="checkbox"
                                                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                    checked={visibleItems.length > 0 && visibleItems.every(i => selectedIds.has(i.id))}
                                                    onChange={() => visibleItems.every(i => selectedIds.has(i.id))
                                                        ? clearSelection()
                                                        : setSelectedIds(new Set(visibleItems.map(i => i.id)))}
                                                />
                                            </th>
                                            {colunasNaTela.map(key => {
                                                const def = PRICE_TABLE_COLUMN_HEADERS[key];
                                                if (!def) return null;
                                                const label = key === 'current' ? cfg.currentLabel : key === 'price' ? cfg.versionLabel : def.label;
                                                return (
                                                    <SortableHeader key={key} colKey={key} label={label} sortable={key !== 'photo'} uppercase={false}
                                                        sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection}
                                                        onSort={tableColumns.handleColumnSort}
                                                        onMoveColumn={tableColumns.moveColumn}
                                                        className={def.className}>
                                                        <cols.ResizeHandle colKey={key} />
                                                    </SortableHeader>
                                                );
                                            })}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {visibleItems.map((item, rowIndex) => {
                                            return (
                                                <tr key={item.id} className={`hover:bg-blue-50/50 transition-colors ${selectedIds.has(item.id) ? 'bg-blue-50/60' : ''}`}>
                                                    <td className="w-10 px-4 py-2.5 border-r border-gray-100 text-center">
                                                        <input
                                                            type="checkbox"
                                                            title="Dica: segure Shift e clique para selecionar um intervalo"
                                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                            checked={selectedIds.has(item.id)}
                                                            onChange={e => handleRowCheck(item.id, rowIndex, (e.nativeEvent as MouseEvent).shiftKey)}
                                                        />
                                                    </td>
                                                    {colunasNaTela.map(key => (
                                                        <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                            {renderPriceTableCell(key, item, {
                                                                isDraft,
                                                                uploadingPhotoId,
                                                                onSelectPhoto: handleUpdateItemPhoto,
                                                                onCommitPrice: handleUpdateItemPrice,
                                                                onToggleVisibility: handleToggleVisibility,
                                                                onToggleShowPrice: handleToggleShowPrice,
                                                                ruleBreakdown,
                                                                ruleApplications,
                                                                quadraLote,
                                                            })}
                                                        </td>
                                                    ))}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* §10 Barra de ações em lote — fixa no rodapé, fora do fluxo da lista */}
            {selectedIds.size > 0 && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-[10px] shadow-lg shadow-blue-900/20">
                    <span className="flex-1 text-sm font-bold whitespace-nowrap">
                        {selectedIds.size} unidade{selectedIds.size !== 1 ? 's' : ''} selecionada{selectedIds.size !== 1 ? 's' : ''}
                    </span>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => batchPhotoInputRef.current?.click()}
                        disabled={applyingBatchPhoto}
                        className="text-blue-700 border-none hover:bg-blue-50"
                    >
                        {applyingBatchPhoto
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            : <Upload className="w-3.5 h-3.5" />}
                        Enviar Imagem em Lote
                    </Button>
                    <button
                        onClick={clearSelection}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-500 rounded-[6px] text-[13px] font-medium hover:bg-blue-400 transition-all active:scale-95"
                    >
                        <X className="w-3.5 h-3.5" />
                        Desmarcar
                    </button>
                </div>
            )}

            <input
                ref={batchPhotoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleBatchPhoto(f); e.target.value = ''; }}
            />
        </div>
    );
};

export default PriceTableManager;
