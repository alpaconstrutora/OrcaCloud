import { useApagarAviso } from '../hooks/useApagarAviso';
import React from 'react';
import { Search, Plus, Trash2, Truck, Mail, Phone, Tag, LayoutDashboard, Table2, Loader2, AlertCircle, Building2, Users, Pencil, X, RefreshCw, MoveHorizontal } from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { Supplier } from '../types';
import { supplierService, SupplierNameMode } from '../services/supplierService';
import { appSettingsService } from '../services/appSettingsService';
import SupplierForm from './SupplierForm';
import { ColumnConfigButton, SortableHeader, usePersistedState, ColumnConfig, useTableColumns, useResizableColumns } from './ui/TableUtils';
import { FilterFieldConfig, useAdvancedFilters, AdvancedFilterPanel, applyFilterRules, distinctOptions } from './ui/FilterUtils';
import { useConfirm } from './ui/confirm';
import { useOferecerPropagacao } from '../hooks/useOferecerPropagacao';
import { supplierPropagacaoService } from '../services/supplierPropagacaoService';
import { InlineDisclosureMenu } from './ui/inline-disclosure-menu';
import { KpiCard } from './ui/KpiCard';
import Button from './ui/Button';
import { agruparLinhas, chavePorNome, entradasDaPagina, linhasDaTela, type ChaveDeGrupo, type EntradaDaTela } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { usePreferenciaDeColunasDoUsuario } from '../hooks/usePreferenciaDeColunasDoUsuario';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

// Erros do Supabase/Postgrest não são instâncias de Error — são objetos
// planos ({code, message, details, hint}). String(error) nesses casos vira
// "[object Object]"; extrai .message explicitamente para qualquer formato.
function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string') {
        return (error as { message: string }).message;
    }
    return String(error);
}

const SUPPLIER_COLUMNS: ColumnConfig[] = [
    { key: 'code', label: 'Código', sortable: true },
    { key: 'name', label: 'Fornecedor', sortable: true },
    { key: 'nickname', label: 'Apelido', sortable: true },
    { key: 'type', label: 'Tipo', sortable: true },
    { key: 'category', label: 'Categoria', sortable: true },
    { key: 'organization', label: 'Organização', sortable: true },
    { key: 'portal', label: 'Portais', sortable: true },
    // Contato = e-mail + telefone combinados numa célula — sem valor único óbvio
    // pra ordenar, exceção documentada em ui_ux_guia_unificado.md §6.3.
    { key: 'contact', label: 'Contato', sortable: false },
    { key: 'document', label: 'Documento', sortable: true },
];

const DEFAULT_COL_WIDTHS: Record<string, number> = {
    code: 118, name: 260, nickname: 140, type: 130, category: 160, organization: 200, portal: 170, contact: 220, document: 160, actions: 110,
};

// F6.3 (rollout do Filtro Avançado — ver PLANO_MODULO_TABELAS.md). Complementa a
// busca/ordenação já existentes, não os substitui.
// §5.5: Categoria e Organização viram lista com busca — categorias distintas que a
// tela já calcula e as organizações das linhas carregadas (o que a célula mostra).
// Por depender dos fornecedores carregados, é builder + useMemo no componente.
function buildAdvancedFilterFields(suppliers: Supplier[], categories: string[]): FilterFieldConfig[] {
    return [
        { key: 'name', label: 'Fornecedor', type: 'text' },
        { key: 'nickname', label: 'Apelido', type: 'text' },
        { key: 'category', label: 'Categoria', type: 'text', options: categories.map(c => ({ value: c, label: c })) },
        { key: 'organization', label: 'Organização', type: 'text', options: distinctOptions(suppliers, s => getAdvancedFilterValue(s, 'organization')) },
        { key: 'document', label: 'Documento', type: 'text' },
        { key: 'type', label: 'Tipo', type: 'select', options: [
            { value: 'PJ', label: 'Pessoa jurídica' }, { value: 'PF', label: 'Pessoa física' },
        ] },
        { key: 'portal', label: 'Portais', type: 'select', options: [
            { value: 'Nenhum', label: 'Nenhum' },
            { value: 'Portal do Corretor', label: 'Portal do Corretor' },
            { value: 'Portal do Fornecedor', label: 'Portal do Fornecedor' },
            { value: 'Portal do Parceiro', label: 'Portal do Parceiro' },
        ] },
    ];
}

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'contact' não tem valor único pra ordenar (§6.3).
const SUPPLIER_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    code: { label: 'Código', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    name: { label: 'Fornecedor', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    nickname: { label: 'Apelido', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    type: { label: 'Tipo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    category: { label: 'Categoria', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    organization: { label: 'Organização', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    portal: { label: 'Portais', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    contact: { label: 'Contato', sortable: false, className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    document: { label: 'Documento', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// "Agrupar" — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
type CampoAgrupar = 'tipo' | 'categoria' | 'organizacao' | 'portal';
const OPCOES_AGRUPAR: { value: CampoAgrupar; label: string }[] = [
    { value: 'tipo', label: 'Tipo' },
    { value: 'categoria', label: 'Categoria' },
    { value: 'organizacao', label: 'Organização' },
    { value: 'portal', label: 'Portais' },
];
const SEM_GRUPO: Record<CampoAgrupar, string> = { tipo: 'Sem tipo', categoria: 'Sem categoria', organizacao: 'Sem organização', portal: 'Nenhum' };
function chaveDoGrupo(campo: CampoAgrupar, s: Supplier): ChaveDeGrupo {
    switch (campo) {
        case 'tipo': return s.type ? chavePorNome(s.type === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física') : null;
        case 'categoria': return chavePorNome(s.category);
        case 'organizacao': return chavePorNome(s.organization_name);
        // A célula mostra "Nenhum" para portal vazio — mesmo grupo.
        case 'portal': return chavePorNome(s.portal && s.portal !== 'Nenhum' ? s.portal : null);
    }
}

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna.
function renderSupplierCell(key: string, supplier: Supplier): React.ReactNode {
    switch (key) {
        case 'code':
            return <span className="text-sm font-normal text-gray-600 whitespace-nowrap">{supplier.code || '-'}</span>;
        case 'name':
            // Sempre razão social aqui — a coluna "Apelido" ao lado já cobre a exibição curta; o toggle abaixo só controla a preferência nas outras telas.
            return <p className="text-sm font-normal text-gray-700 group-hover:text-blue-700 transition-colors truncate">{supplier.name}</p>;
        case 'nickname':
            return <span className="text-sm font-normal text-gray-700 truncate block">{supplier.nickname || '-'}</span>;
        case 'type':
            return <span className="text-sm font-normal text-gray-700">{supplier.type === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'}</span>;
        case 'category':
            return <span className="text-sm font-normal text-gray-700">{supplier.category}</span>;
        case 'organization':
            return <span className="text-sm font-normal text-gray-700">{supplier.organization_name}</span>;
        case 'portal':
            return (
                <span className={`text-sm font-normal ${supplier.portal && supplier.portal !== 'Nenhum' ? 'text-gray-700' : 'text-gray-400'}`}>
                    {supplier.portal || 'Nenhum'}
                </span>
            );
        case 'contact':
            return (
                <div className="space-y-1.5">
                    {supplier.email && (
                        <div className="flex items-center gap-2 text-xs text-gray-500 font-medium">
                            <Mail className="w-3.5 h-3.5 text-gray-400" />
                            {supplier.email}
                        </div>
                    )}
                    {supplier.phone && (
                        <div className="flex items-center gap-2 text-xs text-gray-500 font-medium">
                            <Phone className="w-3.5 h-3.5 text-gray-400" />
                            {supplier.phone}
                        </div>
                    )}
                </div>
            );
        case 'document':
            return <span className="text-sm font-normal text-gray-600">{supplier.document || '---'}</span>;
        default:
            return null;
    }
}

function getAdvancedFilterValue(supplier: Supplier, key: string): unknown {
    switch (key) {
        case 'name': return supplier.name;
        case 'nickname': return supplier.nickname ?? '';
        case 'category': return supplier.category ?? '';
        case 'organization': return supplier.organization_name ?? '';
        case 'document': return supplier.document ?? '';
        // Mesma regra da célula: só 'PJ' é jurídica, qualquer outro (inclusive vazio) aparece como física.
        case 'type': return supplier.type === 'PJ' ? 'PJ' : 'PF';
        case 'portal': return supplier.portal ?? 'Nenhum';
        default: return null;
    }
}

interface SupplierListProps {
    organizationId?: string;
}

export const SupplierList: React.FC<SupplierListProps> = ({ organizationId }) => {
    const [suppliers, setSuppliers] = React.useState<Supplier[]>([]);
    const [isLoading, setIsLoading] = React.useState(true);
    // F2: filtros sobrevivem a navegação/reload.
    const [searchTerm, setSearchTerm] = usePersistedState('supplierListFilters:search', '');
    const [isIdInitialized, setIsIdInitialized] = React.useState(false);
    // O cadastro é TELA (SupplierForm), não drawer: `formState` troca o conteúdo
    // in-flow, do mesmo jeito que ClientList faz com ClientForm.
    const [formState, setFormState] = React.useState<{ mode: 'create' } | { mode: 'edit'; supplier: Supplier } | null>(null);
    const savedScrollTopRef = React.useRef(0);
    const [viewMode, setViewMode] = usePersistedState<'list' | 'grid'>('supplierListFilters:viewMode', 'list');
    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    // Preferência global (localStorage via appSettingsService) — razão social ou apelido curto na exibição.
    const [nameMode, setNameMode] = React.useState<SupplierNameMode>(() => appSettingsService.get().supplierNameDisplay);
    const handleNameModeChange = (mode: SupplierNameMode) => {
        setNameMode(mode);
        appSettingsService.save({ supplierNameDisplay: mode });
    };
    const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
    const [isBulkEditOpen, setIsBulkEditOpen] = React.useState(false);
    const confirm = useConfirm();

    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    // Depois de salvar uma EDIÇÃO: pergunta se propaga nome/e-mail para as cópias
    // de texto no Financeiro (pedido de 14/11/2026). Fluxo em
    // hooks/useOferecerPropagacao.ts; destinos em services/supplierPropagacaoService.ts.
    const oferecerPropagacao = useOferecerPropagacao({
        sujeito: 'fornecedor',
        planejar: supplierPropagacaoService.planejar,
        foraDoEscopo: 'Boletos e notas fiscais recebidos, recibos emitidos e os dados bancários de pagamentos já feitos não mudam.',
        avisar: notify,
    });
    // Último nome/e-mail GRAVADO de cada fornecedor nesta tela. Editar não fecha
    // (§25), e o `formState.supplier` continua com o valor de quando a tela
    // abriu. Sem isto, o segundo salvamento compararia com o valor de antes do
    // primeiro e ofereceria propagar de novo.
    const ultimoGravadoRef = React.useRef(new Map<string, { name?: string | null; email?: string | null }>());

    const clearSelection = () => setSelectedIds(new Set());
    const [lastCheckedIndex, setLastCheckedIndex] = React.useState<number | null>(null);
    const zerarAncora = React.useCallback(() => setLastCheckedIndex(null), []);
    const agrupamento = useAgrupamento<CampoAgrupar>('supplierListFilters:groupBy', zerarAncora);

    const toggleSelected = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    // Seleção em lote com Shift: seleciona do último item clicado (âncora) até o
    // item atual, marcando todos os intermediários — não previsto no guia, mas é o
    // padrão universal de seleção de intervalo (Explorer/Gmail/Planilhas).
    const handleRowCheck = (id: string, index: number, shiftKey: boolean, visibleRows: Supplier[]) => {
        if (shiftKey && lastCheckedIndex !== null) {
            const [start, end] = lastCheckedIndex < index ? [lastCheckedIndex, index] : [index, lastCheckedIndex];
            const rangeIds = visibleRows.slice(start, end + 1).map(s => s.id);
            setSelectedIds(prev => new Set([...prev, ...rangeIds]));
        } else {
            toggleSelected(id);
            setLastCheckedIndex(index);
        }
    };

    const loadSuppliers = async () => {
        setIsLoading(true);
        try {
            const data = await supplierService.listSuppliers(organizationId);
            setSuppliers(data);
        } catch (error) {
            console.error("Erro ao listar fornecedores:", error);
        } finally {
            setIsLoading(false);
        }
    };

    React.useEffect(() => {
        loadSuppliers();
    }, [organizationId]);

    // Abre o cadastro como tela (in-flow). Guarda o scroll antes da troca (§22).
    const handleOpenForm = (supplier?: Supplier) => {
        savedScrollTopRef.current = document.querySelector('main')?.scrollTop ?? 0;
        setFormState(supplier ? { mode: 'edit', supplier } : { mode: 'create' });
    };

    const handleCloseForm = () => {
        setFormState(null);
        requestAnimationFrame(() => {
            const main = document.querySelector('main');
            if (main) main.scrollTop = savedScrollTopRef.current;
        });
    };

    const sanitize = (data: Partial<Supplier>) => Object.fromEntries(
        Object.entries(data).map(([key, value]) => [key, value === '' ? null : value])
    );

    const handleAdd = async (data: Omit<Supplier, 'id' | 'created_at'>): Promise<boolean> => {
        try {
            await supplierService.addSupplier(sanitize(data) as Omit<Supplier, 'id' | 'created_at'>);
            // §25: quem fecha é o formulário (só na criação) — aqui só se
            // recarrega a lista para a qual ele vai voltar.
            loadSuppliers();
            notify('Fornecedor cadastrado com sucesso.');
            return true;
        } catch (error) {
            console.error("Erro ao adicionar fornecedor:", error);
            notify(`Erro ao adicionar o fornecedor: ${getErrorMessage(error)}`, 'error');
            return false;
        }
    };

    const handleEdit = async (id: string, data: Omit<Supplier, 'id' | 'created_at'>): Promise<boolean> => {
        // Valores ANTES deste salvamento, para saber o que mudou (propagação).
        const anterior = ultimoGravadoRef.current.get(id)
            ?? suppliers.find(s => s.id === id)
            ?? (formState?.mode === 'edit' ? formState.supplier : undefined);
        try {
            await supplierService.updateSupplier(id, sanitize(data));
            // §25 do guia — editar não fecha a tela (só a criação, em
            // handleAdd): o usuário pode ter mais uma alteração a fazer sem
            // reabrir o fornecedor. Ver docs/planos/2026-08-27-salvar-sem-fechar-formularios-multiaba.md.
            loadSuppliers();
            notify('Fornecedor atualizado com sucesso.');
            ultimoGravadoRef.current.set(id, { name: data.name, email: data.email });
            if (anterior) void oferecerPropagacao(id, anterior, data);
            return true;
        } catch (error) {
            console.error("Erro ao editar fornecedor:", error);
            notify(`Erro ao editar o fornecedor: ${getErrorMessage(error)}`, 'error');
            return false;
        }
    };

    const performDelete = async (id: string) => {
        try {
            await supplierService.deleteSupplier(id);
            setSuppliers(prev => prev.filter(s => s.id !== id));
            notify('Fornecedor excluído com sucesso.');
        } catch (error) {
            console.error("Erro ao excluir fornecedor:", error);
            notify('Erro ao excluir o fornecedor.', 'error');
        }
    };

    // Excluir fora da tabela (grid view): pede confirmação via useConfirm.
    // Dentro da tabela, o InlineDisclosureMenu já tem confirmação embutida (performDelete direto).
    const handleDelete = async (id: string, name: string) => {
        const ok = await confirm({
            title: 'Excluir fornecedor?',
            message: `Tem certeza que deseja excluir o fornecedor "${name}"? Essa ação não pode ser desfeita.`,
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        await performDelete(id);
    };

    const handleBulkDelete = async () => {
        const ids = [...selectedIds];
        const ok = await confirm({
            title: `Excluir ${ids.length} fornecedor${ids.length !== 1 ? 'es' : ''}?`,
            message: 'Essa ação não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        for (const id of ids) {
            await supplierService.deleteSupplier(id).catch(err => console.error('Erro ao excluir fornecedor em lote:', err));
        }
        setSuppliers(prev => prev.filter(s => !selectedIds.has(s.id)));
        clearSelection();
        notify(`${ids.length} fornecedor${ids.length !== 1 ? 'es excluídos' : ' excluído'} com sucesso.`);
    };

    const handleBulkCategoryChange = async (category: string) => {
        const ids = [...selectedIds];
        for (const id of ids) {
            await supplierService.updateSupplier(id, { category }).catch(err => console.error('Erro ao editar fornecedor em lote:', err));
        }
        setIsBulkEditOpen(false);
        clearSelection();
        await loadSuppliers();
        notify(`Categoria atualizada em ${ids.length} fornecedor${ids.length !== 1 ? 'es' : ''}.`);
    };

    const tableColumns = useTableColumns(SUPPLIER_COLUMNS, 'supplierListColumns');
    // Colunas visíveis + ordem arrastada + ordenação: escolha do usuário, no banco (09/11/2026).
    usePreferenciaDeColunasDoUsuario(tableColumns, 'supplierListColumns');
    // Declarada antes do filtro avançado: alimenta as opções do campo Categoria.
    const distinctCategories = React.useMemo(
        () => [...new Set(suppliers.map(s => s.category).filter((c): c is string => !!c))].sort(),
        [suppliers]
    );

    const advancedFields = React.useMemo(() => buildAdvancedFilterFields(suppliers, distinctCategories), [suppliers, distinctCategories]);
    const advancedFilters = useAdvancedFilters(advancedFields, 'supplierListFilters:advanced');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'supplierListColWidths');
    // table-layout:fixed + largura 100% faz o navegador REDISTRIBUIR o espaço
    // sobrando entre as colunas com <col> de largura fixa (mesmo com px
    // explícito) — arrastar uma borda "puxava" as vizinhas junto. Fixando a
    // largura total da tabela na soma exata das colunas (em vez de w-full)
    // elimina esse espaço sobrando: cada coluna passa a respeitar só o próprio
    // <col>, e a div com overflow-auto assume a rolagem horizontal se precisar.
    const tableTotalWidth = 40
        + (tableColumns.visibleColumns.includes('code') ? cols.getWidth('code') : 0)
        + (tableColumns.visibleColumns.includes('name') ? cols.getWidth('name') : 0)
        + (tableColumns.visibleColumns.includes('nickname') ? cols.getWidth('nickname') : 0)
        + (tableColumns.visibleColumns.includes('type') ? cols.getWidth('type') : 0)
        + (tableColumns.visibleColumns.includes('category') ? cols.getWidth('category') : 0)
        + (tableColumns.visibleColumns.includes('organization') ? cols.getWidth('organization') : 0)
        + (tableColumns.visibleColumns.includes('portal') ? cols.getWidth('portal') : 0)
        + (tableColumns.visibleColumns.includes('contact') ? cols.getWidth('contact') : 0)
        + (tableColumns.visibleColumns.includes('document') ? cols.getWidth('document') : 0)
        + cols.getWidth('actions');

    const filteredSuppliers = React.useMemo(() => {
        let result = suppliers
            .filter(s =>
                s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                s.nickname?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                s.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                s.document?.includes(searchTerm) ||
                s.category?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                s.portal?.toLowerCase().includes(searchTerm.toLowerCase())
            );

        result = applyFilterRules(result, advancedFilters.rules, advancedFields, getAdvancedFilterValue);

        return result.sort((a, b) => {
                // Sem coluna clicada, ordenação default é nome A-Z (não há mais dropdown "Ordenar" — toda coluna ordenável já ordena pelo próprio cabeçalho).
                if (tableColumns.sortColumn) {
                    const col = tableColumns.sortColumn;
                    const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
                    if (col === 'code') return (a.code || '').localeCompare(b.code || '', 'pt-BR', { numeric: true }) * dir;
                    if (col === 'name') return a.name.localeCompare(b.name) * dir;
                    if (col === 'nickname') return (a.nickname || '').localeCompare(b.nickname || '') * dir;
                    if (col === 'type') return (a.type || '').localeCompare(b.type || '') * dir;
                    if (col === 'category') return (a.category || '').localeCompare(b.category || '') * dir;
                    if (col === 'organization') return (a.organization_name || '').localeCompare(b.organization_name || '') * dir;
                    if (col === 'portal') return (a.portal || 'Nenhum').localeCompare(b.portal || 'Nenhum') * dir;
                    if (col === 'document') return (a.document || '').localeCompare(b.document || '') * dir;
                }
                return a.name.localeCompare(b.name);
            });
    }, [suppliers, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection, advancedFilters.rules, advancedFields]);

    // Agrupamento só no modo lista (a grade não tem linha de grupo).
    const groupBy = agrupamento.campo;
    const agrupando = viewMode === 'list' && groupBy !== 'none';
    const grupos = React.useMemo(() => (groupBy === 'none' ? [] : agruparLinhas(filteredSuppliers, {
        chave: s => chaveDoGrupo(groupBy, s),
        semRotulo: SEM_GRUPO[groupBy],
        direcao: agrupamento.direcao,
    })), [filteredSuppliers, groupBy, agrupamento.direcao]);
    /** Linhas na ordem da tela, sem os grupos recolhidos — base do "selecionar todos" e do Shift+clique. */
    const linhasNaTela = React.useMemo(
        () => (agrupando ? linhasDaTela(grupos, agrupamento.recolhidos) : filteredSuppliers),
        [agrupando, grupos, agrupamento.recolhidos, filteredSuppliers],
    );
    const entradas: EntradaDaTela<Supplier>[] = React.useMemo(
        () => (agrupando ? entradasDaPagina(grupos, agrupamento.recolhidos) : filteredSuppliers.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupando, grupos, agrupamento.recolhidos, filteredSuppliers],
    );

    const kpis = React.useMemo(() => ({
        total: suppliers.length,
        pj: suppliers.filter(s => s.type === 'PJ').length,
        pf: suppliers.filter(s => s.type === 'PF').length,
        categorias: distinctCategories.length,
    }), [suppliers, distinctCategories]);

    const visibleIds = linhasNaTela.map(s => s.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.has(id));
    const toggleAllVisible = () => {
        setSelectedIds(prev => {
            if (allVisibleSelected) {
                const next = new Set(prev);
                visibleIds.forEach(id => next.delete(id));
                return next;
            }
            return new Set([...prev, ...visibleIds]);
        });
    };

    // Aviso de gravação — precisa existir nas duas telas (lista e cadastro),
    // porque salvar em edição não volta para a lista (§25).
    const notificationBanner = notification && (
        <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
            notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
            <AlertCircle className="w-4 h-4 shrink-0" />
            {notification.message}
        </div>
    );

    // O cadastro é TELA: substitui o conteúdo in-flow (sidebar, abas do módulo e
    // shell do app continuam visíveis), nunca um overlay. Fica antes do return
    // principal porque a lista inteira sai de cena enquanto ele está aberto.
    if (formState) {
        return (
            <>
                <SupplierForm
                    initialData={formState.mode === 'edit' ? formState.supplier : undefined}
                    onSubmit={formState.mode === 'edit'
                        ? (data) => handleEdit(formState.supplier.id, data)
                        : handleAdd}
                    onClose={handleCloseForm}
                />
                {notificationBanner}
            </>
        );
    }

    return (
        <div>
            <div className="mb-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div>
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">Meus Fornecedores</h1>
                    <p className="text-gray-400 text-sm mt-1.5 font-medium">Gerencie sua rede de parceiros e fornecedores.</p>
                </div>

                {/* Ações da tela na linha do título, alinhadas à direita: escopo de exibição
                    (Razão Social/Apelido) + ação primária. Não existe mais toolbar de botões
                    separada acima da busca. */}
                <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0" title="Escolha se as listas mostram a Razão Social ou o Apelido do fornecedor">
                        <button
                            onClick={() => handleNameModeChange('razao')}
                            className={`px-2.5 h-7 pointer-coarse:h-8 rounded-[6px] text-xs font-semibold transition-all ${nameMode === 'razao'
                                ? 'bg-blue-600 text-white'
                                : 'text-gray-700 hover:text-gray-900'
                                }`}
                        >
                            Razão Social
                        </button>
                        <button
                            onClick={() => handleNameModeChange('apelido')}
                            className={`px-2.5 h-7 pointer-coarse:h-8 rounded-[6px] text-xs font-semibold transition-all ${nameMode === 'apelido'
                                ? 'bg-blue-600 text-white'
                                : 'text-gray-700 hover:text-gray-900'
                                }`}
                        >
                            Apelido
                        </button>
                    </div>

                    <button
                        onClick={() => handleOpenForm()}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                    >
                        <Plus className="w-[15px] h-[15px]" />
                        Novo fornecedor
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-3">
                {/* "Total" em destaque (2 colunas, valor maior); os demais são a decomposição dele */}
                <KpiCard shadow={false} size="lg" className="col-span-2" label="Total de Fornecedores" value={kpis.total} icon={<Truck className="w-4 h-4" />} color="blue" />
                <KpiCard shadow={false} size="sm" label="Pessoa Jurídica" value={kpis.pj} icon={<Building2 className="w-4 h-4" />} color="indigo" />
                <KpiCard shadow={false} size="sm" label="Pessoa Física" value={kpis.pf} icon={<Users className="w-4 h-4" />} color="purple" />
                <KpiCard shadow={false} size="sm" label="Categorias" value={kpis.categorias} icon={<Tag className="w-4 h-4" />} color="amber" />
            </div>

            {/* Toolbar §5 (variante acoplada à tabela) — toolbar e conteúdo dividem um único
                card; a única linha visível entre os dois é o border-b abaixo, sem duas bordas
                concêntricas. */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-2 border-b border-gray-100 bg-white">
            <div className="flex flex-wrap gap-2.5 items-center">
                <div className="relative flex-[1_1_16rem] min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar por nome, categoria, e-mail ou documento..."
                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                    />
                </div>
                {/* Dropdown "Ordenar" removido: toda coluna ordenável já ordena pelo próprio cabeçalho (ver ui_ux_guia_unificado.md §6.4) */}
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
                        title="Agrupar os fornecedores"
                    />
                )}

                <button
                    onClick={loadSuppliers}
                    className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                    title="Atualizar"
                >
                    <RefreshCw className="w-4 h-4" />
                </button>

                {/* Separador entre grupo "filtrar" (busca/ordenar/filtros/refresh) e grupo "visualizar" (colunas/grid/lista) */}
                <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                    {viewMode === 'list' && (
                        <>
                            <ColumnConfigButton
                                columns={SUPPLIER_COLUMNS}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                                salvaNoUsuario
                            />
                            {/* Autofit sob comando explícito — nunca automático (ver doc de autoFit
                                em TableUtils). Duplo clique no divisor segue "restaurar padrão". */}
                            <button
                                onClick={() => cols.autoFit()}
                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                            <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
                        </>
                    )}
                    <button
                        onClick={() => setViewMode('grid')}
                        className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'grid'
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-400 hover:text-gray-600'
                            }`}
                        title="Visualização em Blocos"
                    >
                        <LayoutDashboard className="w-4 h-4" />
                    </button>
                    <button
                        onClick={() => setViewMode('list')}
                        className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'list'
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-400 hover:text-gray-600'
                            }`}
                        title="Visualização em Linhas"
                    >
                        <Table2 className="w-4 h-4" />
                    </button>
                </div>
            </div>
            </div>

            {isLoading ? (
                <div className="flex justify-center items-center py-20">
                    <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                </div>
            ) : viewMode === 'list' ? (
                    <div className="overflow-auto max-h-[70vh]">
                        <table ref={cols.tableRef} data-fixas={2} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                <col style={{ width: '40px' }} />
                                {tableColumns.orderedVisibleColumns.map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* coluna "espaçadora" sem largura fixa — absorve o espaço sobrando quando
                                    a tabela é mais estreita que o container, em vez do navegador redistribuir
                                    esse espaço entre as colunas de dado (ver §6.1 do guia de UI).
                                    Fica ANTES de "Ações" de propósito: com ela depois, toda a sobra ia para
                                    a direita de "Ações" e a borda dela "andava" a cada redimensionamento,
                                    desalinhando da toolbar acoplada acima. */}
                                <col />
                                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                            </colgroup>
                            <thead>
                                {/* sticky: cabeçalho fixo em tabelas longas (ui_ux_guia_unificado.md §6.5) */}
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
                                        <input
                                            type="checkbox"
                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                                            checked={allVisibleSelected}
                                            disabled={visibleIds.length === 0}
                                            onChange={toggleAllVisible}
                                        />
                                    </th>
                                    {tableColumns.orderedVisibleColumns.map(key => {
                                        const def = SUPPLIER_COLUMN_HEADERS[key];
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
                                    <th className="px-6 py-2 text-center relative overflow-hidden text-table-header font-semibold text-gray-500">
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {filteredSuppliers.length > 0 ? (
                                    entradas.map(e => {
                                        if (e.tipo === 'grupo') return (
                                            <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                                colSpan={tableColumns.orderedVisibleColumns.length + 3} onAlternar={agrupamento.alternar} semTotal />
                                        );
                                        const supplier = e.item;
                                        const rowIndex = e.indice;
                                        return (
                                        <tr
                                            key={supplier.id}
                                            onClick={() => handleOpenForm(supplier)}
                                            className={`hover:bg-blue-50/50 transition-colors cursor-pointer group ${selectedIds.has(supplier.id) ? 'bg-blue-50/60' : ''}`}
                                        >
                                            <td className="px-4 py-2.5 border-r border-gray-100 text-center" onClick={(e) => e.stopPropagation()}>
                                                <input
                                                    type="checkbox"
                                                    title="Dica: segure Shift e clique para selecionar um intervalo"
                                                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                    checked={selectedIds.has(supplier.id)}
                                                    onChange={(ev) => handleRowCheck(supplier.id, rowIndex, (ev.nativeEvent as MouseEvent).shiftKey, linhasNaTela)}
                                                />
                                            </td>
                                            {tableColumns.orderedVisibleColumns.map(key => (
                                                <td key={key} className="px-6 py-2.5 border-r border-gray-100">
                                                    {renderSupplierCell(key, supplier)}
                                                </td>
                                            ))}
                                            {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                            <td aria-hidden="true" className="border-r border-gray-100"></td>
                                            <td className="px-6 py-2.5 text-right">
                                                {/* Editar = clique na linha (ação dominante); kebab só tem Excluir, isolado de propósito */}
                                                <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
                                                    <InlineDisclosureMenu
                                                        showDelete
                                                        onDelete={() => performDelete(supplier.id)}
                                                    />
                                                </div>
                                            </td>
                                        </tr>
                                        );
                                    })
                                ) : (
                                    <tr>
                                        <td colSpan={tableColumns.visibleColumns.length + 3} className="px-6 py-20 text-center">
                                            <div className="flex flex-col items-center justify-center space-y-4 max-w-xs mx-auto">
                                                <div className="w-20 h-20 bg-blue-50 rounded-3xl flex items-center justify-center animate-pulse">
                                                    <Truck className="w-10 h-10 text-blue-200" />
                                                </div>
                                                <div className="space-y-1">
                                                    <h4 className="text-lg font-semibold text-gray-900">Nenhum Fornecedor</h4>
                                                    <p className="text-sm text-gray-500">Comece sua base de parceiros cadastrando o primeiro fornecedor.</p>
                                                </div>
                                                <button
                                                    onClick={() => handleOpenForm()}
                                                    className="mt-2 px-6 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-all shadow-lg shadow-blue-200 font-semibold text-sm"
                                                >
                                                    Cadastrar Agora
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-4">
                    {filteredSuppliers.length > 0 ? (
                        filteredSuppliers.map(supplier => (
                            <div
                                key={supplier.id}
                                onClick={() => handleOpenForm(supplier)}
                                className="bg-white rounded-[10px] border border-gray-100 hover:border-blue-300 hover:shadow-md transition-all group flex flex-col overflow-hidden cursor-pointer"
                            >
                                <div className="p-6 flex-1">
                                    <div className="flex items-start justify-between mb-4">
                                        <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-all duration-300">
                                            <Truck className="w-6 h-6" />
                                        </div>
                                        <span className="text-sm font-normal text-gray-600">{supplier.category}</span>
                                    </div>
                                    <h3 className="text-lg font-bold text-gray-900 group-hover:text-blue-700 transition-colors mb-1 line-clamp-1">
                                        {supplier.name}
                                    </h3>
                                    <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-6">
                                        {supplier.type === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}
                                    </p>

                                    <div className="space-y-3 pt-4 border-t border-gray-50">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-gray-400 font-bold uppercase tracking-widest">Organização</span>
                                            <span className="text-gray-900 font-semibold">{supplier.organization_name}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-gray-400 font-bold uppercase tracking-widest">Portais</span>
                                            <span className={supplier.portal && supplier.portal !== 'Nenhum' ? 'text-gray-900 font-semibold' : 'text-gray-400 font-medium'}>
                                                {supplier.portal || 'Nenhum'}
                                            </span>
                                        </div>
                                        {supplier.email && (
                                            <div className="flex items-center gap-2.5 text-sm text-gray-600 underline-offset-4 hover:underline cursor-pointer">
                                                <Mail className="w-4 h-4 text-blue-400" />
                                                <span className="truncate">{supplier.email}</span>
                                            </div>
                                        )}
                                        {supplier.phone && (
                                            <div className="flex items-center gap-2.5 text-sm text-gray-600">
                                                <Phone className="w-4 h-4 text-gray-400" />
                                                <span>{supplier.phone}</span>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-between text-xs pt-2">
                                            <span className="text-gray-400 font-bold uppercase tracking-widest">Documento</span>
                                            <span className="text-sm font-normal text-gray-700">
                                                {supplier.document || '---'}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="px-6 py-4 bg-gray-50/50 rounded-b-2xl border-t border-gray-100 flex justify-end gap-1.5">
                                    <ActionIconButton kind="edit" onClick={(e) => { e.stopPropagation(); handleOpenForm(supplier); }} />
                                    <ActionIconButton kind="delete" onClick={(e) => { e.stopPropagation(); handleDelete(supplier.id, supplier.name); }} />
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="col-span-full py-20 text-center">
                            <div className="flex flex-col items-center justify-center space-y-4 max-w-xs mx-auto">
                                <div className="w-20 h-20 bg-blue-50 rounded-3xl flex items-center justify-center">
                                    <Truck className="w-10 h-10 text-blue-200" />
                                </div>
                                <div className="space-y-1">
                                    <h4 className="text-lg font-bold text-gray-900">Nenhum Fornecedor</h4>
                                    <p className="text-sm text-gray-500">Comece sua base de parceiros cadastrando o primeiro fornecedor.</p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
            </div>

            {selectedIds.size > 0 && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-900/20">
                    <span className="flex-1 text-sm font-bold whitespace-nowrap">
                        {selectedIds.size} selecionado{selectedIds.size !== 1 ? 's' : ''}
                    </span>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setIsBulkEditOpen(true)}
                        className="text-blue-700 border-none hover:bg-blue-50"
                    >
                        <Pencil className="w-3.5 h-3.5" />
                        Editar Categoria em Lote
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleBulkDelete}
                        className="text-red-600 border-none hover:bg-red-50"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir
                    </Button>
                    <button
                        onClick={clearSelection}
                        className="flex items-center gap-2 px-3 py-2 bg-blue-500 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-blue-400 transition-colors"
                    >
                        <X className="w-3.5 h-3.5" />
                        Desmarcar
                    </button>
                </div>
            )}

            {isBulkEditOpen && (
                <SupplierBulkCategoryModal
                    count={selectedIds.size}
                    categories={distinctCategories}
                    onClose={() => setIsBulkEditOpen(false)}
                    onSave={handleBulkCategoryChange}
                />
            )}

            {notificationBanner}
        </div>
    );
};

interface SupplierBulkCategoryModalProps {
    count: number;
    categories: string[];
    onClose: () => void;
    onSave: (category: string) => Promise<void>;
}

// Modal dedicado de edição em lote — categoria dos fornecedores selecionados.
// Ver docs/ui_ux_guia_unificado.md § 10: edição em lote deve abrir modal, não
// empilhar selects inline na barra fixa.
const SupplierBulkCategoryModal: React.FC<SupplierBulkCategoryModalProps> = ({ count, categories, onClose, onSave }) => {
    const [category, setCategory] = React.useState('');
    const [saving, setSaving] = React.useState(false);

    const handleSave = async () => {
        if (!category.trim()) return;
        setSaving(true);
        try {
            await onSave(category.trim());
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md flex flex-col">
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
                    <div>
                        <h2 className="text-lg font-black text-gray-900">Editar Categoria em Lote</h2>
                        <p className="text-xs text-gray-400 mt-0.5">
                            {count} fornecedor{count !== 1 ? 'es' : ''} selecionado{count !== 1 ? 's' : ''}
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        disabled={saving}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 transition-colors disabled:opacity-50"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="px-6 py-5 space-y-3">
                    <label className="block text-xs font-semibold text-slate-500">Nova categoria</label>
                    <input
                        type="text"
                        list="supplier-bulk-categories"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        disabled={saving}
                        placeholder="Digite ou selecione uma categoria"
                        className="w-full px-4 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-700 outline-none focus:border-blue-400 disabled:opacity-50 enabled:hover:border-gray-400 disabled:bg-gray-50"
                    />
                    <datalist id="supplier-bulk-categories">
                        {categories.map(c => <option key={c} value={c} />)}
                    </datalist>
                    <p className="text-xs text-gray-400">Todos os fornecedores selecionados passarão a ter essa categoria.</p>
                </div>

                <div className="px-6 pb-6 pt-2 flex items-center gap-3">
                    <button
                        onClick={onClose}
                        disabled={saving}
                        className="flex-1 px-4 py-3 rounded-2xl bg-gray-100 text-gray-700 font-bold text-sm uppercase tracking-widest hover:bg-gray-200 transition-colors disabled:opacity-50"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving || !category.trim()}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-blue-600 text-white font-bold text-sm uppercase tracking-widest hover:bg-blue-700 transition-colors disabled:opacity-40 shadow-lg shadow-blue-900/20"
                    >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        Aplicar
                    </button>
                </div>
            </div>
        </div>
    );
};
