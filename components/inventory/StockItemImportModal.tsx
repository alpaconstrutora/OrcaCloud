// components/inventory/StockItemImportModal.tsx — importar itens para o catálogo do Almoxarifado
//
// Quatro origens (pedido do usuário): base de dados (SINAPI/Base Própria),
// obra/orçamento existente ("itens importados de obras antigas"), planilha
// Excel (obras que nunca entraram no sistema) e Gestão de Ativos (ativos
// patrimoniais — código patrimonial vira input_code, 1 UN cada). Todas
// convergem numa única pré-visualização e num único almoxarifado de destino
// (seletor no rodapé; vazio = só catálogo) antes de confirmar. Ver
// docs/planos/2026-08-21-almoxarifado-cadastro-de-itens.md e
// docs/planos/2026-09-19-almoxarifado-importar-itens-gestao-de-ativos.md.
import React from 'react';
import ExcelJS from 'exceljs';
import {
    X, Search, FileSpreadsheet, Upload, Loader2, Package, Trash2,
    CheckCircle2, AlertCircle, Database, FolderOpen, Wrench,
} from 'lucide-react';
import { inventoryService } from '../../services/inventoryService';
import { projectService } from '../../services/projectService';
import { assetService } from '../../services/assetService';
import { useStore } from '../../store/useStore';
import { onlyClassifications } from '../../utils/projectClassification';
import { assetToStockItemRow, ASSET_CATEGORY_LABELS } from '../../utils/assetToStockItemRow';
import DatabasePickerModal from '../DatabasePickerModal';
import BudgetPickerModal from '../BudgetPickerModal';
import { SinapiItem, SinapiType, BudgetEntry } from '../../types';
import type { AssetCategory, AssetStatus, OpuraAsset } from '../../types/assets';
import type { StockItem, StockItemImportRow, Warehouse } from '../../types/inventory';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    organizationId: string;
    existingItems: StockItem[];
    warehouses: Warehouse[];
    /** `stockLaunched` = houve movimento de saldo inicial → quem chama recarrega saldos, não só o catálogo. */
    onImported: (info: { stockLaunched: boolean }) => void;
}

type SourceTab = 'catalogo' | 'orcamento' | 'planilha' | 'ativos';

const rowKey = (r: StockItemImportRow) => (r.inputCode ? `code:${r.inputCode}` : `desc:${r.inputDescription.toLowerCase()}|${r.inputUnit.toLowerCase()}`);

// Status de ativo como texto colorido (§8) — mesmo vocabulário de OpuraAssetsModule.
const ASSET_STATUS: Record<AssetStatus, { label: string; className: string }> = {
    disponivel: { label: 'Disponível', className: 'text-green-700' },
    em_uso: { label: 'Em Uso', className: 'text-blue-700' },
    manutencao: { label: 'Manutenção', className: 'text-amber-700' },
    ocioso: { label: 'Ocioso', className: 'text-gray-600' },
    baixado: { label: 'Baixado', className: 'text-red-600' },
};

const formatBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const StockItemImportModal: React.FC<Props> = ({ isOpen, onClose, organizationId, existingItems, warehouses, onImported }) => {
    const { allProjects } = useStore();
    const projectOptions = React.useMemo(
        () => onlyClassifications(allProjects, 'OBRA', 'ORCAMENTO').sort((a, b) => a.name.localeCompare(b.name)),
        [allProjects]
    );

    const [source, setSource] = React.useState<SourceTab>('catalogo');
    const [pendingRows, setPendingRows] = React.useState<StockItemImportRow[]>([]);

    // (a) base de dados
    const [dbPickerOpen, setDbPickerOpen] = React.useState(false);

    // (b) obra/orçamento
    const [selectedProjectId, setSelectedProjectId] = React.useState('');
    const [projectBudget, setProjectBudget] = React.useState<BudgetEntry[] | null>(null);
    const [loadingProject, setLoadingProject] = React.useState(false);
    const [budgetPickerOpen, setBudgetPickerOpen] = React.useState(false);
    const [skippedNonInsumo, setSkippedNonInsumo] = React.useState(0);

    // (c) planilha
    const [file, setFile] = React.useState<File | null>(null);
    const [isDragging, setIsDragging] = React.useState(false);
    const [parseError, setParseError] = React.useState('');
    // Almoxarifado de destino do lote ('' = só cadastrar no catálogo). Vale para
    // toda origem: com destino escolhido, cada linha que traz quantidade
    // (planilha: coluna 6; Gestão de Ativos: 1 UN por ativo) entra lá como
    // movimento de entrada. Pedido do usuário em 2026-09-20.
    const [destinationWarehouseId, setDestinationWarehouseId] = React.useState('');

    // (d) Gestão de Ativos — lista carregada só ao entrar na aba (null = ainda não pedida).
    // Busca/filtro são transitórios (§3.1 do guia: seletor dentro de modal, zera ao fechar).
    const [assets, setAssets] = React.useState<OpuraAsset[] | null>(null);
    const [loadingAssets, setLoadingAssets] = React.useState(false);
    const [assetsError, setAssetsError] = React.useState('');
    const [assetSearch, setAssetSearch] = React.useState('');
    const [assetCategory, setAssetCategory] = React.useState<AssetCategory | ''>('');
    const [selectedAssetIds, setSelectedAssetIds] = React.useState<Set<string>>(new Set());

    // importação
    const [importing, setImporting] = React.useState(false);
    const [importError, setImportError] = React.useState('');
    const [importSummary, setImportSummary] = React.useState<{ created: number; updated: number; skipped: number } | null>(null);

    React.useEffect(() => {
        if (!isOpen) {
            setSource('catalogo');
            setPendingRows([]);
            setSelectedProjectId('');
            setProjectBudget(null);
            setFile(null);
            setParseError('');
            setDestinationWarehouseId('');
            setImportError('');
            setImportSummary(null);
            setSkippedNonInsumo(0);
            setAssets(null);
            setLoadingAssets(false);
            setAssetsError('');
            setAssetSearch('');
            setAssetCategory('');
            setSelectedAssetIds(new Set());
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const existingCodes = new Set(existingItems.map(i => i.inputCode));

    const addRows = (rows: StockItemImportRow[]) => {
        setPendingRows(prev => {
            const seen = new Set(prev.map(rowKey));
            const next = [...prev];
            for (const r of rows) {
                const k = rowKey(r);
                if (!seen.has(k)) { seen.add(k); next.push(r); }
            }
            return next;
        });
    };

    const removeRow = (idx: number) => setPendingRows(prev => prev.filter((_, i) => i !== idx));

    // ── (d) Gestão de Ativos ─────────────────────────────────────────────────
    // Carrega na primeira entrada na aba (e no "Tentar novamente"). Baixados
    // ficam fora (decisão do usuário, 2026-09-19): não existem mais fisicamente.
    const loadAssets = async () => {
        setLoadingAssets(true);
        setAssetsError('');
        try {
            const list = await assetService.list(organizationId);
            setAssets(list.filter(a => a.status !== 'baixado'));
        } catch (e: unknown) {
            setAssets([]);
            setAssetsError((e as Error).message);
        } finally {
            setLoadingAssets(false);
        }
    };

    const openTab = (tab: SourceTab) => {
        setSource(tab);
        if (tab === 'ativos' && assets === null && !loadingAssets) void loadAssets();
    };

    const visibleAssets = (assets ?? []).filter(a => {
        if (assetCategory && a.category !== assetCategory) return false;
        const q = assetSearch.trim().toLowerCase();
        if (!q) return true;
        return [a.name, a.code, a.brand, a.model].some(s => s && s.toLowerCase().includes(q));
    });
    const allVisibleSelected = visibleAssets.length > 0 && visibleAssets.every(a => selectedAssetIds.has(a.id));

    const toggleAsset = (id: string) => setSelectedAssetIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    // "Selecionar todos" marca só o que está visível (busca/categoria aplicados) — §6.7.
    const toggleAllVisible = () => setSelectedAssetIds(prev => {
        const next = new Set(prev);
        if (allVisibleSelected) visibleAssets.forEach(a => next.delete(a.id));
        else visibleAssets.forEach(a => next.add(a.id));
        return next;
    });

    const handleAddAssets = () => {
        const chosen = (assets ?? []).filter(a => selectedAssetIds.has(a.id));
        if (chosen.length === 0) return;
        addRows(chosen.map(assetToStockItemRow));
        setSelectedAssetIds(new Set());
    };

    // ── (a) base de dados ────────────────────────────────────────────────────
    const handleDbSelectMany = (items: SinapiItem[]) => {
        addRows(items.map(item => ({
            inputCode: item.code,
            inputDescription: item.description,
            inputUnit: item.unit,
            category: item.category,
            unitCostHint: item.price || undefined,
            source: 'catalogo' as const,
        })));
    };

    // ── (b) obra / orçamento ─────────────────────────────────────────────────
    const loadProjectBudget = async (projectId: string) => {
        setSelectedProjectId(projectId);
        setProjectBudget(null);
        if (!projectId) return;
        setLoadingProject(true);
        try {
            let data = await projectService.loadProject(projectId);
            if ((!data?.budget || data.budget.length === 0) && data?.settings?.linkedProjectId) {
                const linked = await projectService.loadProject(data.settings.linkedProjectId);
                if (linked?.budget?.length > 0) data = { ...data, budget: linked.budget };
            }
            setProjectBudget(data?.budget ?? []);
        } catch {
            setProjectBudget([]);
        } finally {
            setLoadingProject(false);
        }
    };

    const handleBudgetSelect = (entries: BudgetEntry[]) => {
        // Almoxarifado guarda insumo, não serviço/composição. BudgetPickerModal já
        // explode composição escolhida individualmente (MaterialSelectionModal
        // interno) — o filtro aqui só protege a seleção em lote de grupo/etapa,
        // que pode trazer tipos mistos sem passar pela explosão.
        const insumos = entries.filter(e => e.sinapiItem?.type === SinapiType.INPUT);
        setSkippedNonInsumo(s => s + (entries.length - insumos.length));
        addRows(insumos.map(e => ({
            inputCode: e.sinapiItem.code,
            inputDescription: e.sinapiItem.description,
            inputUnit: e.sinapiItem.unit,
            category: typeof e.sinapiItem.category === 'string' ? e.sinapiItem.category : undefined,
            unitCostHint: e.sinapiItem.price || undefined,
            source: 'orcamento' as const,
            originProjectId: selectedProjectId,
        })));
        setBudgetPickerOpen(false);
    };

    // ── (c) planilha ─────────────────────────────────────────────────────────
    const parseSheet = async (f: File) => {
        setParseError('');
        try {
            const buf = await f.arrayBuffer();
            const wb = new ExcelJS.Workbook();
            await wb.xlsx.load(buf);
            const ws = wb.worksheets[0];
            const rows: StockItemImportRow[] = [];
            ws.eachRow((row, rowNumber) => {
                if (rowNumber === 1) return; // cabeçalho
                const code = row.getCell(1).text?.trim();
                const description = row.getCell(2).text?.trim();
                const unit = row.getCell(3).text?.trim();
                const category = row.getCell(4).text?.trim();
                const costText = (row.getCell(5).text ?? '').trim().replace(/^R\$\s?/, '').replace(/\./g, '').replace(',', '.');
                const cost = costText ? parseFloat(costText) : NaN;
                const qtyText = (row.getCell(6).text ?? '').trim().replace(',', '.');
                const qty = qtyText ? parseFloat(qtyText) : NaN;

                if (!description || !unit) return; // mínimo obrigatório
                rows.push({
                    inputCode: code || undefined,
                    inputDescription: description,
                    inputUnit: unit,
                    category: category || undefined,
                    unitCostHint: !isNaN(cost) ? cost : undefined,
                    initialQuantity: !isNaN(qty) && qty > 0 ? qty : undefined,
                    source: 'planilha' as const,
                });
            });
            if (rows.length === 0) { setParseError('Nenhuma linha válida encontrada. Confira se a planilha tem Descrição e Unidade.'); return; }
            addRows(rows);
        } catch {
            setParseError('Erro ao ler o arquivo. Verifique se é um .xlsx válido.');
        }
    };

    const validateAndSetFile = (f: File) => {
        if (!f.name.endsWith('.xlsx')) { setParseError('Selecione um arquivo Excel (.xlsx).'); return; }
        setFile(f);
        parseSheet(f);
    };

    // Só almoxarifados da organização em que o lote vai ser gravado. A lista que
    // chega do módulo é a do contexto do topo — em "Todas as organizações" traz
    // as de todas — enquanto `organizationId` é a escolhida no modal de
    // organização; oferecer as outras acabava em "Almoxarifado não pertence à
    // organização" no createMovement (reportado em 2026-09-20).
    const orgWarehouses = warehouses.filter(w => w.organizationId === organizationId);
    const destinationWarehouse = orgWarehouses.find(w => w.id === destinationWarehouseId);
    const warehouseName = (id?: string | null) => (id ? warehouses.find(w => w.id === id)?.name : undefined);

    // Linha que veio da aba Gestão de Ativos: o ativo É o item (mesmo código). Ele
    // não leva "saldo inicial" — é vinculado, e o banco mantém 1 UN no almoxarifado
    // enquanto o bem não estiver numa obra (aplicar_20271013160000).
    const assetByCode = new Map((assets ?? []).map(a => [a.code, a] as const));
    const assetOfRow = (r: StockItemImportRow) => (r.source === 'ativos' && r.inputCode ? assetByCode.get(r.inputCode) : undefined);

    // Por que a linha entra (ou não) com saldo no almoxarifado de destino.
    // Saldo inicial só para item NOVO: reimportar um item que já existe atualiza
    // o cadastro e não lança a quantidade de novo (antes lançava: 2, 3 UN de um
    // bem unitário — pedido de 13/10/2026).
    const saldoDaLinha = (r: StockItemImportRow): { entra: boolean; motivo?: string } => {
        if (!destinationWarehouse) return { entra: false };
        const asset = assetOfRow(r);
        if (asset) {
            if (asset.current_project_id) return { entra: false, motivo: 'O ativo está numa obra: entra no almoxarifado quando for devolvido' };
            if (asset.stock_item_id && asset.warehouse_id === destinationWarehouse.id) return { entra: false, motivo: `Já está em ${destinationWarehouse.name}` };
            return {
                entra: true,
                motivo: asset.warehouse_id
                    ? `Sai de ${warehouseName(asset.warehouse_id) ?? 'outro almoxarifado'} e passa para ${destinationWarehouse.name}`
                    : `Entra em ${destinationWarehouse.name}`,
            };
        }
        if (!r.initialQuantity || r.initialQuantity <= 0) return { entra: false };
        if (r.inputCode && existingCodes.has(r.inputCode)) return { entra: false, motivo: 'Já existe no catálogo: reimportar não lança saldo de novo' };
        return { entra: true, motivo: `Entra em ${destinationWarehouse.name}` };
    };
    const rowsWithQuantity = pendingRows.filter(r => saldoDaLinha(r).entra).length;

    // ── confirmação ───────────────────────────────────────────────────────────
    const handleImport = async () => {
        if (pendingRows.length === 0) return;
        setImporting(true);
        setImportError('');
        try {
            const result = await inventoryService.importStockItems(organizationId, pendingRows);
            let stockLaunched = false;
            for (const r of result.results) {
                if (r.status === 'error' || !r.item) continue;
                const asset = assetOfRow(r.row);
                if (asset) {
                    // Ativo: vincula o item e diz onde o bem mora. O saldo é do banco
                    // (idempotente) — importar de novo não soma nada.
                    await assetService.update(asset.id, {
                        stock_item_id: r.item.id,
                        warehouse_id: destinationWarehouse?.id ?? asset.warehouse_id ?? null,
                    });
                    if (destinationWarehouse) stockLaunched = true;
                    continue;
                }
                if (destinationWarehouse) {
                    const qty = r.row.initialQuantity;
                    // Saldo inicial só para item recém-criado.
                    if (r.status === 'created' && qty && qty > 0) {
                        await inventoryService.createMovement(organizationId, {
                            warehouseId: destinationWarehouse.id,
                            inputCode: r.item.inputCode,
                            inputDescription: r.item.inputDescription,
                            inputUnit: r.item.inputUnit,
                            type: 'in',
                            quantity: qty,
                            unitCost: r.row.unitCostHint,
                            notes: 'Saldo inicial importado',
                        });
                        stockLaunched = true;
                    }
                }
            }
            setImportSummary({ created: result.created, updated: result.updated, skipped: result.skipped });
            onImported({ stockLaunched });
        } catch (e: unknown) {
            setImportError((e as Error).message);
        } finally {
            setImporting(false);
        }
    };

    const TABS: Array<{ key: SourceTab; label: string; icon: React.ReactNode }> = [
        { key: 'catalogo', label: 'Base de dados', icon: <Database className="w-4 h-4" /> },
        { key: 'orcamento', label: 'Obra / Orçamento', icon: <FolderOpen className="w-4 h-4" /> },
        { key: 'planilha', label: 'Planilha', icon: <FileSpreadsheet className="w-4 h-4" /> },
        { key: 'ativos', label: 'Gestão de Ativos', icon: <Wrench className="w-4 h-4" /> },
    ];

    return (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={onClose}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-full max-h-[88vh] flex flex-col overflow-hidden border border-gray-200" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/50 shrink-0">
                    <div>
                        <h3 className="text-lg font-bold text-gray-900">Importar Itens</h3>
                        <p className="text-xs text-gray-500 mt-0.5">Cadastre vários itens de uma vez no catálogo do almoxarifado.</p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl transition-all text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
                </div>

                {importSummary ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-4 p-10">
                        <CheckCircle2 className="w-12 h-12 text-emerald-500" />
                        <div className="text-center">
                            <p className="text-lg font-bold text-gray-900">Importação concluída</p>
                            <p className="text-sm text-gray-500 mt-1">
                                {importSummary.created} {importSummary.created === 1 ? 'item criado' : 'itens criados'}
                                {importSummary.updated > 0 && `, ${importSummary.updated} atualizado${importSummary.updated === 1 ? '' : 's'}`}
                                {importSummary.skipped > 0 && `, ${importSummary.skipped} ignorado${importSummary.skipped === 1 ? '' : 's'}`}.
                            </p>
                        </div>
                        <button
                            onClick={onClose}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95"
                        >
                            Fechar
                        </button>
                    </div>
                ) : (
                <>
                <div className="flex items-center gap-1 px-6 pt-3 border-b border-gray-100 bg-white shrink-0">
                    {TABS.map(t => (
                        <button
                            key={t.key}
                            onClick={() => openTab(t.key)}
                            className={`flex items-center gap-2 px-3 h-9 rounded-t-[6px] text-sm font-medium transition-all border-b-2 ${
                                source === t.key ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                            }`}
                        >
                            {t.icon}
                            {t.label}
                        </button>
                    ))}
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                    {source === 'catalogo' && (
                        <div className="space-y-3">
                            <p className="text-sm text-gray-500">Busque na base SINAPI ou na Base Própria e selecione um ou mais itens.</p>
                            <button
                                onClick={() => setDbPickerOpen(true)}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 transition-all font-medium text-[13px]"
                            >
                                <Search className="w-[15px] h-[15px]" />
                                Buscar itens
                            </button>
                        </div>
                    )}

                    {source === 'orcamento' && (
                        <div className="space-y-3">
                            <p className="text-sm text-gray-500">Escolha uma obra ou orçamento já cadastrado e selecione os insumos a trazer para o almoxarifado.</p>
                            <select
                                value={selectedProjectId}
                                onChange={e => loadProjectBudget(e.target.value)}
                                className="w-full max-w-md h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            >
                                <option value="">Selecione uma obra ou orçamento...</option>
                                {projectOptions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>

                            {loadingProject && <p className="text-sm text-gray-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando orçamento...</p>}

                            {projectBudget && !loadingProject && (
                                projectBudget.length === 0 ? (
                                    <p className="text-sm text-gray-400">Este projeto não tem itens de orçamento.</p>
                                ) : (
                                    <button
                                        onClick={() => setBudgetPickerOpen(true)}
                                        className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 transition-all font-medium text-[13px]"
                                    >
                                        <Search className="w-[15px] h-[15px]" />
                                        Selecionar itens do orçamento ({projectBudget.length})
                                    </button>
                                )
                            )}
                            {skippedNonInsumo > 0 && (
                                <p className="text-xs text-amber-600">{skippedNonInsumo} item(ns) de composição/serviço foram ignorados — almoxarifado guarda só insumos.</p>
                            )}
                        </div>
                    )}

                    {source === 'planilha' && (
                        <div className="space-y-3">
                            <p className="text-sm text-gray-500">Colunas: <strong>1 Código (opcional)</strong> · <strong>2 Descrição</strong> · <strong>3 Unidade</strong> · <strong>4 Categoria</strong> · <strong>5 Custo unitário (opcional)</strong> · <strong>6 Qtd. saldo inicial (opcional)</strong>.</p>
                            <div
                                onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={e => { e.preventDefault(); setIsDragging(false); if (e.dataTransfer.files[0]) validateAndSetFile(e.dataTransfer.files[0]); }}
                                className={`flex flex-col items-center justify-center gap-2 p-8 border-2 border-dashed rounded-[10px] transition-all ${isDragging ? 'border-blue-400 bg-blue-50' : 'border-gray-200'}`}
                            >
                                <FileSpreadsheet className="w-8 h-8 text-gray-300" />
                                <p className="text-sm text-gray-500">{file ? file.name : 'Arraste um .xlsx ou clique para escolher'}</p>
                                <label className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 transition-all font-medium text-[13px] cursor-pointer">
                                    <Upload className="w-[15px] h-[15px]" />
                                    Escolher arquivo
                                    <input type="file" accept=".xlsx" className="hidden" onChange={e => e.target.files?.[0] && validateAndSetFile(e.target.files[0])} />
                                </label>
                            </div>
                            {parseError && <p className="text-sm text-red-500 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> {parseError}</p>}
                        </div>
                    )}

                    {source === 'ativos' && (
                        <div className="space-y-3">
                            <p className="text-sm text-gray-500">Selecione ativos patrimoniais para cadastrar no almoxarifado. O código patrimonial vira o código do item e cada ativo conta como 1 UN.</p>

                            {loadingAssets ? (
                                <div className="text-center py-12">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                                    <p className="mt-2 text-gray-500">Carregando ativos...</p>
                                </div>
                            ) : assetsError ? (
                                <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-100 rounded-[10px] px-4 py-3">
                                    <p className="text-sm text-red-600 flex items-center gap-1.5"><AlertCircle className="w-4 h-4 shrink-0" /> {assetsError}</p>
                                    <button onClick={() => void loadAssets()} className="h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 transition-all font-medium text-[13px] shrink-0">Tentar novamente</button>
                                </div>
                            ) : (assets ?? []).length === 0 ? (
                                <div className="text-center py-12">
                                    <Wrench className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum ativo cadastrado</h3>
                                    <p className="text-sm text-gray-500">Cadastre ativos em Corporativo › Gestão de Ativos para importá-los aqui.</p>
                                </div>
                            ) : (
                                <div className="border border-gray-100 rounded-[10px] overflow-hidden">
                                    {/* Toolbar acoplada (§5.2) — busca e categoria são transitórias (§3.1) */}
                                    <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row gap-2.5 items-center">
                                        <div className="flex-1 relative w-full">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                            <input
                                                type="text"
                                                placeholder="Buscar por nome, código, marca ou modelo..."
                                                value={assetSearch}
                                                onChange={e => setAssetSearch(e.target.value)}
                                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                            />
                                        </div>
                                        <select
                                            value={assetCategory}
                                            onChange={e => setAssetCategory(e.target.value as AssetCategory | '')}
                                            className="h-9 pl-3 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer shrink-0 enabled:hover:border-gray-400"
                                        >
                                            <option value="">Todas as categorias</option>
                                            {(Object.keys(ASSET_CATEGORY_LABELS) as AssetCategory[]).map(c => <option key={c} value={c}>{ASSET_CATEGORY_LABELS[c]}</option>)}
                                        </select>
                                    </div>

                                    {visibleAssets.length === 0 ? (
                                        <div className="text-center py-12">
                                            <Search className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum ativo encontrado</h3>
                                            <p className="text-sm text-gray-500">Tente ajustar a busca ou a categoria.</p>
                                        </div>
                                    ) : (
                                        <div className="overflow-auto max-h-[40vh]">
                                            <table className="w-full text-sm text-left border-collapse">
                                                <thead>
                                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                        <th className="w-10 px-3 py-2 border-r border-gray-100 text-center">
                                                            <input
                                                                type="checkbox"
                                                                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                                checked={allVisibleSelected}
                                                                onChange={toggleAllVisible}
                                                                title="Selecionar todos os ativos visíveis"
                                                            />
                                                        </th>
                                                        <th className="px-4 py-2 border-r border-gray-100">Código</th>
                                                        <th className="px-4 py-2 border-r border-gray-100">Ativo</th>
                                                        <th className="px-4 py-2 border-r border-gray-100">Categoria</th>
                                                        <th className="px-4 py-2 border-r border-gray-100">Status</th>
                                                        <th className="px-4 py-2 border-r border-gray-100">Almoxarifado</th>
                                                        <th className="px-4 py-2 text-right">Valor de aquisição</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100">
                                                    {visibleAssets.map(a => {
                                                        const checked = selectedAssetIds.has(a.id);
                                                        const status = ASSET_STATUS[a.status] ?? { label: a.status, className: 'text-gray-600' };
                                                        const marcaModelo = [a.brand, a.model].filter(Boolean).join(' ');
                                                        return (
                                                            <tr key={a.id} onClick={() => toggleAsset(a.id)} className={`cursor-pointer transition-colors ${checked ? 'bg-blue-50/60' : 'hover:bg-blue-50/50'}`}>
                                                                <td className="px-3 py-2.5 border-r border-gray-100 text-center" onClick={e => e.stopPropagation()}>
                                                                    <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer" checked={checked} onChange={() => toggleAsset(a.id)} />
                                                                </td>
                                                                <td className="px-4 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">{a.code}</td>
                                                                <td className="px-4 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">
                                                                    <span className="block truncate" title={a.name}>{a.name}</span>
                                                                    {marcaModelo && <span className="block truncate text-xs text-gray-400" title={marcaModelo}>{marcaModelo}</span>}
                                                                </td>
                                                                <td className="px-4 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">{ASSET_CATEGORY_LABELS[a.category] ?? a.category}</td>
                                                                <td className="px-4 py-2.5 border-r border-gray-100"><span className={`text-sm font-normal ${status.className}`}>{status.label}</span></td>
                                                                <td className="px-4 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">
                                                                    {a.warehouse_id
                                                                        ? <span className="block truncate" title="Já guardado: importar de novo não lança saldo">{warehouseName(a.warehouse_id) ?? 'Outro almoxarifado'}</span>
                                                                        : '—'}
                                                                </td>
                                                                <td className="px-4 py-2.5 text-right text-sm font-medium text-gray-800">{a.purchase_value > 0 ? formatBRL(a.purchase_value) : '—'}</td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}

                                    <div className="px-4 py-3 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
                                        <span className="text-sm text-gray-500">{selectedAssetIds.size} {selectedAssetIds.size === 1 ? 'ativo selecionado' : 'ativos selecionados'}</span>
                                        <button
                                            onClick={handleAddAssets}
                                            disabled={selectedAssetIds.size === 0}
                                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95 disabled:opacity-50"
                                        >
                                            Adicionar {selectedAssetIds.size > 0 ? selectedAssetIds.size : ''}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Pré-visualização — comum às quatro origens */}
                    <div className="border-t border-gray-100 pt-4">
                        <p className="text-xs font-semibold text-gray-500">Pré-visualização ({pendingRows.length} {pendingRows.length === 1 ? 'item' : 'itens'})</p>
                        <p className="text-xs text-gray-400 mb-2">
                            {orgWarehouses.length === 0
                                ? 'Nenhum almoxarifado ativo nesta organização — os itens entram só no catálogo. Cadastre um na aba Almoxarifados para dar entrada em saldo.'
                                : destinationWarehouse
                                    ? `Itens novos com quantidade entram em "${destinationWarehouse.name}" como saldo inicial (planilha: coluna 6)${pendingRows.length > 0 ? ` — ${rowsWithQuantity} de ${pendingRows.length}` : ''}. Item que já existe no catálogo não ganha saldo de novo. Ativo patrimonial fica vinculado: 1 UN enquanto não estiver numa obra.`
                                    : 'Sem almoxarifado de destino (rodapé), os itens entram só no catálogo; escolha um para dar entrada nas quantidades.'}
                        </p>
                        {pendingRows.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 text-gray-400 bg-gray-50/50 rounded-[10px]">
                                <Package className="w-8 h-8 mb-2 text-gray-300" />
                                <p className="text-sm">Nenhum item selecionado ainda.</p>
                            </div>
                        ) : (
                            <div className="border border-gray-100 rounded-[10px] overflow-hidden">
                                <table className="w-full text-sm text-left border-collapse">
                                    <thead>
                                        <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                            <th className="px-4 py-2 border-r border-gray-100">Código</th>
                                            <th className="px-4 py-2 border-r border-gray-100">Descrição</th>
                                            <th className="px-4 py-2 border-r border-gray-100">Unidade</th>
                                            <th className="px-4 py-2 border-r border-gray-100 text-right">Qtd. inicial</th>
                                            <th className="px-4 py-2 border-r border-gray-100">Status</th>
                                            <th className="px-4 py-2 text-right">Ações</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {pendingRows.map((r, idx) => {
                                            const exists = r.inputCode ? existingCodes.has(r.inputCode) : false;
                                            const saldo = saldoDaLinha(r);
                                            const qtd = assetOfRow(r) ? 1 : r.initialQuantity;
                                            return (
                                                <tr key={idx} className="hover:bg-gray-50/50">
                                                    <td className="px-4 py-2 border-r border-gray-100 text-gray-600">{r.inputCode || '—'}</td>
                                                    <td className="px-4 py-2 border-r border-gray-100 text-gray-700">{r.inputDescription}</td>
                                                    <td className="px-4 py-2 border-r border-gray-100 text-gray-600">{r.inputUnit}</td>
                                                    <td className="px-4 py-2 border-r border-gray-100 text-right text-gray-600" title={saldo.motivo}>
                                                        {saldo.entra && qtd ? qtd.toLocaleString('pt-BR') : '—'}
                                                    </td>
                                                    <td className="px-4 py-2 border-r border-gray-100">
                                                        <span className={exists ? 'text-amber-700' : 'text-green-700'}>{exists ? 'Já existe' : 'Novo'}</span>
                                                    </td>
                                                    <td className="px-4 py-2 text-right">
                                                        <button onClick={() => removeRow(idx)} className="p-1.5 pointer-coarse:p-2 text-gray-400 hover:text-red-500 transition-colors" title="Remover">
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
                    {/* Almoxarifado de destino do lote — no rodapé para ficar visível
                        com qualquer rolagem do conteúdo (pedido de 2026-09-20). */}
                    <div className="flex items-center gap-2 min-w-0">
                        <label htmlFor="stock-import-destination" className="text-xs font-semibold text-slate-500 shrink-0">Almoxarifado de destino</label>
                        <select
                            id="stock-import-destination"
                            value={destinationWarehouseId}
                            onChange={e => setDestinationWarehouseId(e.target.value)}
                            disabled={orgWarehouses.length === 0}
                            title={orgWarehouses.length === 0 ? 'Nenhum almoxarifado ativo nesta organização' : 'Onde as quantidades importadas dão entrada'}
                            className="h-9 w-full md:w-64 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:opacity-50 enabled:hover:border-gray-400 disabled:bg-gray-50"
                        >
                            <option value="">Só cadastrar no catálogo (sem saldo)</option>
                            {orgWarehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                        </select>
                    </div>
                    {importError && <p className="text-red-500 text-sm font-medium md:ml-auto">{importError}</p>}
                    <div className="flex items-center gap-2 shrink-0">
                        <button onClick={onClose} className="h-9 px-3.5 text-gray-600 text-sm font-medium hover:bg-gray-100 rounded-[6px] transition-all">Cancelar</button>
                        <button
                            onClick={handleImport}
                            disabled={pendingRows.length === 0 || importing}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95 disabled:opacity-50"
                        >
                            {importing && <Loader2 className="w-[15px] h-[15px] animate-spin" />}
                            {importing ? 'Importando...' : `Importar ${pendingRows.length > 0 ? pendingRows.length : ''}`}
                        </button>
                    </div>
                </div>
                </>
                )}
            </div>

            <DatabasePickerModal
                isOpen={dbPickerOpen}
                onClose={() => setDbPickerOpen(false)}
                onSelect={() => {}}
                multiple
                onSelectMany={handleDbSelectMany}
                title="Buscar itens para o almoxarifado"
                subtitle="Selecione um ou mais itens da base de dados."
                zIndex={120}
            />

            {projectBudget && (
                <BudgetPickerModal
                    isOpen={budgetPickerOpen}
                    onClose={() => setBudgetPickerOpen(false)}
                    onSelect={handleBudgetSelect}
                    budget={projectBudget}
                />
            )}
        </div>
    );
};

export default StockItemImportModal;
