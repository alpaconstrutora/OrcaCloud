import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useMemo, useState, useCallback, useEffect } from 'react';
import {
    Search, Plus, ChevronRight, ChevronDown, ChevronsDownUp, ChevronsUpDown,
    Download, Upload, FileDown, Layers, AlertCircle, MoveHorizontal,
} from 'lucide-react';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import ActionIconButton from './ui/ActionIconButton';
import { useConfirm } from './ui/confirm';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from './ui/sheet';
import CostCenterV2ImportModal from './CostCenterV2ImportModal';
import { useOrgContext, useOrgWriteTarget, forEachTargetOrg, type WriteTarget } from '../hooks/useOrgContext';
import { useStore } from '../store/useStore';
import { costCenterService } from '../services/costCenterService';
import { financialRegistryService } from '../services/financialRegistryService';
import { exportService } from '../services/exportService';
import { projectService } from '../services/projectService';
import { empreendimentoService } from '../services/empreendimentoService';
import { empreendimentoLinksService } from '../services/empreendimentoLinksService';
import { empreendimentoAuditService } from '../services/empreendimentoAuditService';
import { onlyObras } from '../utils/projectClassification';
import { EmpreendimentoCell, type EmpreendimentoCellValue } from './empreendimento/EmpreendimentoCell';
import { CostCenterV2, PaymentAccount } from '../types/financial';
import { agruparLinhas, chavePorNome, entradasDaPagina, type ChaveDeGrupo, type EntradaDaTela } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

const COLUMNS: ColumnConfig[] = [
    { key: 'code',           label: 'Código',                 sortable: true },
    // Em "Todas as organizações" a tabela junta os centros de custo de todas
    // as organizações do usuário, e grupos de mesmo nome ("Obras") se repetem —
    // a coluna é o que os distingue. Com uma organização no topo ela é
    // redundante e pode ser ocultada pelo botão de colunas.
    { key: 'organization',   label: 'Organização',            sortable: true },
    { key: 'group',          label: 'Centro de custo (grupo)', sortable: true },
    { key: 'name',           label: 'Centro de custo',        sortable: true },
    { key: 'empreendimento', label: 'Empreendimento',         sortable: true },
    { key: 'obra',           label: 'Obra',                   sortable: true },
    // Conta vinculada (09/11/2026): o lançamento neste centro de custo vem com ela.
    { key: 'conta',          label: 'Conta bancária',         sortable: true },
    { key: 'description',    label: 'Descrição',              sortable: true },
    { key: 'actions',        label: 'Ações',                  sortable: false },
];

// Larguras padrão de coluna — redimensionável via useResizableColumns (§6.1).
// São chutes de partida: o botão "Ajustar largura ao conteúdo" (§6.1.2) mede o
// dado real e substitui estes valores por tela.
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    code: 100, organization: 170, group: 210, name: 190, empreendimento: 170, obra: 150, conta: 180, description: 220, actions: 150,
};

// "Agrupar" — guia de UI §6.12. A tela é uma árvore (grupo → centro de custo); agrupar
// ACHATA a lista nos centros de custo e os divide por UM destes campos. Chave = o MESMO
// texto que a coluna mostra. Grupo (pai) sem filho não aparece agrupado — não tem o que
// agrupar; a árvore normal (sem "Agrupar") continua mostrando todos.
type CampoAgrupar = 'grupo' | 'organizacao' | 'empreendimento' | 'obra';
const OPCOES_AGRUPAR: { value: CampoAgrupar; label: string }[] = [
    { value: 'grupo',          label: 'Centro de custo (grupo)' },
    { value: 'organizacao',    label: 'Organização' },
    { value: 'empreendimento', label: 'Empreendimento' },
    { value: 'obra',           label: 'Obra' },
];
const SEM_GRUPO: Record<CampoAgrupar, string> = {
    grupo: 'Sem grupo', organizacao: 'Sem organização', empreendimento: 'Sem empreendimento', obra: 'Sem obra',
};

/** Linha da tabela: grupo/centro de custo da árvore, ou um centro de custo dentro de um grupo do "Agrupar". */
interface VisibleRow { item: CostCenterV2; hasChildren: boolean; isGroup: boolean; }
type EntradaCC = EntradaDaTela<CostCenterV2>;

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta). 'actions' é
// estrutural (fixo, fora do drag) e não entra aqui. `overflow-hidden` é exigido
// pelo `ResizeHandle` filho (§6.1); a largura vem do <colgroup>, não de `w-*`.
const COST_CENTER_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    code:           { label: 'Código',                  className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    organization:   { label: 'Organização',             className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    group:          { label: 'Centro de custo (grupo)',  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    name:           { label: 'Centro de custo',          className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    empreendimento: { label: 'Empreendimento',           className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    obra:           { label: 'Obra',                     className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    conta:          { label: 'Conta bancária',           className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    description:    { label: 'Descrição',                className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// Sem props de organização: o módulo lê do `useOrgContext` (CLAUDE.md REGRA #5).
// Até 11/09/2026 recebia `organizationId` de `OrganizationList`, que em "Todas
// as organizações" caía em `organizations[0]` — a tela listava UMA organização,
// escolhida pela ordem alfabética, e o usuário via só parte dos centros de custo
// enquanto o topo dizia "Todas".
type CostCenterModuleProps = Record<string, never>;

interface FormState {
    /** 'group' = grupo (parent_id null); 'item' = centro de custo dentro de um grupo. */
    recordType: 'group' | 'item';
    /** Só na EDIÇÃO: organização dona do registro — trocar move o centro de custo
     *  (e os filhos, se for grupo) via `costCenterService.moveToOrganization`.
     *  Na criação fica vazio: o destino vem do seletor do topo (`createTarget`). */
    organization_id: string;
    parent_id: string;
    /** Obra vinculada — só se aplica a 'item' (grupo é corporativo, sem obra). */
    project_id: string;
    /** Empreendimento ancorado DIRETAMENTE (`cost_centers_v2.empreendimento_id`;
     *  N:1 desde 20270919000030 — um empreendimento pode ter vários). Só para
     *  'item': grupo é família de despesa, não recebe lançamento — vincular não
     *  segregaria caixa nenhum. Mesmo vínculo que a aba Vinculações grava. */
    empreendimento_id: string;
    /** Conta bancária vinculada (opcional) — só para 'item': grupo não recebe
     *  lançamento. O lançamento neste centro de custo vem com ela preenchida. */
    payment_account_id: string;
    name: string;
    description: string;
}

const EMPTY_FORM: FormState = { recordType: 'group', organization_id: '', parent_id: '', project_id: '', empreendimento_id: '', payment_account_id: '', name: '', description: '' };

/** Opção do select de Empreendimento — vem de TODAS as organizações do usuário. */
interface EmpreendimentoOpcao { id: string; name: string; organizationId: string }
function mensagemDeErroAoSalvar(error: unknown): string {
    const msg = error instanceof Error ? error.message : String((error as { message?: string } | null)?.message ?? '');
    if (msg.includes('uq_cost_centers_v2_org_code')) return 'Já existe um centro de custo com este código nesta organização.';
    return 'Erro ao salvar o registro.';
}

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` em vez de uma sequência fixa.
function renderCostCenterCell(
    key: string,
    ctx: {
        item: CostCenterV2;
        isGroup: boolean;
        hasChildren: boolean;
        expanded: boolean;
        toggleExpand: (id: string) => void;
        groupNameFor: (item: CostCenterV2) => string;
        /** Vínculo direto primeiro; sem ele, o derivado da obra. */
        empreendimentoOf: (item: CostCenterV2) => EmpreendimentoCellValue | undefined;
        obraNameById: Record<string, string>;
        orgNameById: Map<string, string>;
        contaNameById: Map<string, string>;
    },
): React.ReactNode {
    const { item, isGroup, hasChildren, expanded, toggleExpand, groupNameFor, empreendimentoOf, obraNameById, orgNameById, contaNameById } = ctx;
    switch (key) {
        case 'code':
            return <span className="text-xs font-normal text-gray-500 whitespace-nowrap">{item.code}</span>;
        case 'organization':
            return <span className="block truncate text-sm font-normal text-gray-700" title={orgNameById.get(item.organization_id)}>{orgNameById.get(item.organization_id) || '—'}</span>;
        case 'group':
            return (
                <div className="flex items-center gap-2 min-w-0">
                    {isGroup && hasChildren ? (
                        <button type="button" onClick={() => toggleExpand(item.id)} className="w-5 h-5 flex items-center justify-center text-gray-400 hover:text-gray-700 shrink-0 rounded transition-colors">
                            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                    ) : (
                        <span className="w-5 h-5 shrink-0" />
                    )}
                    <span className={`truncate text-sm font-normal ${isGroup ? 'text-gray-900' : 'text-gray-500'}`} title={isGroup ? item.name : groupNameFor(item)}>
                        {isGroup ? item.name : groupNameFor(item)}
                    </span>
                </div>
            );
        case 'name':
            return isGroup ? (
                <span className="text-sm font-normal text-gray-300">—</span>
            ) : (
                <span className="block truncate text-sm font-normal text-gray-900" title={item.name}>{item.name}</span>
            );
        case 'empreendimento':
            return <EmpreendimentoCell value={empreendimentoOf(item)} />;
        case 'obra':
            return (
                <span className="block truncate text-sm font-normal text-gray-700" title={item.project_id ? obraNameById[item.project_id] : undefined}>
                    {item.project_id ? (obraNameById[item.project_id] || '—') : <span className="text-gray-400 italic">—</span>}
                </span>
            );
        case 'conta': {
            const nome = item.payment_account_id ? contaNameById.get(item.payment_account_id) : undefined;
            return (
                <span className="block truncate text-sm font-normal text-gray-700" title={nome}>
                    {item.payment_account_id ? (nome || '—') : <span className="text-gray-400 italic">—</span>}
                </span>
            );
        }
        case 'description':
            return <span className="block truncate text-sm font-normal text-gray-500" title={item.description || undefined}>{item.description || '-'}</span>;
        default:
            return null;
    }
}

const CostCenterModule: React.FC<CostCenterModuleProps> = () => {
    // null = "Todas as organizações": lista sem filtro e a RLS recorta pelas
    // organizações de que o usuário é membro. Nunca bloqueia a leitura.
    const { orgId: organizationId } = useOrgContext();
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    // Nome das organizações do usuário — coluna Organização e rótulo dos
    // <optgroup> do select de Empreendimento, que cruza organizações.
    const organizations = useStore(s => s.organizations);
    const orgNameById = useMemo(() => new Map(organizations.map(o => [o.id, o.name])), [organizations]);

    const [items, setItems] = useState<CostCenterV2[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchTerm, setSearchTerm] = usePersistedState('costCenterModule:search', '');
    const tableColumns = useTableColumns(COLUMNS, 'costCenterModuleColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'costCenterModuleColWidths');
    const agrupamento = useAgrupamento<CampoAgrupar>('costCenterModule:groupBy');
    // table-layout:fixed + largura 100% faz o navegador redistribuir o espaço
    // sobrando entre as colunas de <col> fixo (arrastar uma borda "puxava" as
    // vizinhas). Fixar a largura total na soma exata das colunas elimina esse
    // espaço sobrando — mesma correção de SupplierList.tsx / ClientList.tsx.
    const tableTotalWidth = COLUMNS
        .filter(c => c.key !== 'actions')
        .reduce((sum, c) => sum + (tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0), 0)
        + cols.getWidth('actions');
    const [expandedIds, setExpandedIds] = usePersistedState<Record<string, boolean>>('costCenterModule:expanded', {});
    const [sheetOpen, setSheetOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<CostCenterV2 | null>(null);
    const [formData, setFormData] = useState<FormState>(EMPTY_FORM);
    const [createTarget, setCreateTarget] = useState<WriteTarget | null>(null);
    const [importTarget, setImportTarget] = useState<WriteTarget | null>(null);
    const [saving, setSaving] = useState(false);
    const [showImportModal, setShowImportModal] = useState(false);
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const [obraNameById, setObraNameById] = useState<Record<string, string>>({});
    const [empreendimentoByProject, setEmpreendimentoByProject] = useState<Record<string, EmpreendimentoCellValue>>({});
    const [empreendimentoById, setEmpreendimentoById] = useState<Record<string, EmpreendimentoCellValue>>({});
    const [sheetObras, setSheetObras] = useState<{ id: string; name: string }[]>([]);
    const [sheetObrasLoading, setSheetObrasLoading] = useState(false);
    const [sheetEmpreendimentos, setSheetEmpreendimentos] = useState<EmpreendimentoOpcao[]>([]);
    const [sheetEmpreendimentosLoading, setSheetEmpreendimentosLoading] = useState(false);
    // Contas de todas as organizações do usuário (a RLS recorta): nome na coluna
    // "Conta bancária" e opções do formulário, filtradas pela org do registro.
    const [contas, setContas] = useState<PaymentAccount[]>([]);
    const confirm = useConfirm();

    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const data = await costCenterService.list(organizationId);
            setItems(data);
        } catch (error) {
            console.error('Erro ao carregar centros de custo:', error);
            notify('Erro ao carregar os centros de custo.', 'error');
        } finally {
            setLoading(false);
        }
    }, [organizationId]);

    React.useEffect(() => { load(); }, [load]);

    useEffect(() => {
        let cancelled = false;
        financialRegistryService.listPaymentAccounts(undefined, undefined, { incluirInativas: true })
            .then(rows => { if (!cancelled) setContas(rows); })
            .catch(() => { if (!cancelled) setContas([]); });
        return () => { cancelled = true; };
    }, []);
    const contaNameById = useMemo(() => new Map(contas.map(c => [c.id, c.bank ? `${c.name} · ${c.bank}` : c.name])), [contas]);

    // Resolve nome da obra e empreendimento para cada organização presente na
    // listagem atual. O empreendimento chega por dois caminhos: o vínculo DIRETO
    // (`empreendimento_id`, gravado neste formulário e na aba Vinculações) e o
    // derivado da obra (mesmo padrão de SupplyChainOrderList/EmpreendimentoCell).
    useEffect(() => {
        const orgIds = Array.from(new Set(items.filter(i => i.project_id || i.empreendimento_id).map(i => i.organization_id)));
        if (orgIds.length === 0) {
            setObraNameById({});
            setEmpreendimentoByProject({});
            setEmpreendimentoById({});
            return;
        }
        let cancelled = false;
        (async () => {
            const nameMap: Record<string, string> = {};
            const empMap: Record<string, EmpreendimentoCellValue> = {};
            const empByIdMap: Record<string, EmpreendimentoCellValue> = {};
            // O vínculo direto cruza organizações (o empreendimento costuma viver
            // na SPE própria, o centro de custo na org do grupo) — então o nome
            // vem de todas as orgs do usuário, sem filtro; a RLS recorta.
            const [, emps] = await Promise.all([
                Promise.all(orgIds.map(async orgId => {
                    const [projects, emp] = await Promise.all([
                        projectService.listProjects({ organizationId: orgId }),
                        empreendimentoService.mapObrasToEmpreendimentos(orgId),
                    ]);
                    onlyObras(projects).forEach(p => { nameMap[p.id] = p.name; });
                    Object.assign(empMap, emp);
                })),
                empreendimentoService.list().catch(() => []),
            ]);
            emps.forEach(e => { empByIdMap[e.id] = { id: e.id, name: e.name }; });
            if (!cancelled) {
                setObraNameById(nameMap);
                setEmpreendimentoByProject(empMap);
                setEmpreendimentoById(empByIdMap);
            }
        })();
        return () => { cancelled = true; };
    }, [items]);

    /** Vínculo direto tem precedência: é o que o usuário escolheu à mão. Sem ele,
     *  cai no empreendimento a que a obra vinculada pertence. */
    const empreendimentoOf = useCallback((item: CostCenterV2): EmpreendimentoCellValue | undefined => {
        if (item.empreendimento_id) return empreendimentoById[item.empreendimento_id];
        return item.project_id ? empreendimentoByProject[item.project_id] : undefined;
    }, [empreendimentoById, empreendimentoByProject]);

    const itemsById = useMemo(() => new Map(items.map(i => [i.id, i])), [items]);
    const childrenByParent = useMemo(() => {
        const map = new Map<string, CostCenterV2[]>();
        for (const item of items) {
            if (!item.parent_id) continue;
            const arr = map.get(item.parent_id);
            if (arr) arr.push(item); else map.set(item.parent_id, [item]);
        }
        return map;
    }, [items]);

    const groupNameFor = useCallback(
        (item: CostCenterV2) => (item.parent_id ? (itemsById.get(item.parent_id)?.name ?? '') : item.name),
        [itemsById],
    );

    const groups = useMemo(() => items.filter(i => !i.parent_id), [items]);
    // Agrupado, grupo sem filho não aparece (não tem o que agrupar) — e some sem rastro: em
    // 13/11/2026 o "001 Condomínio" vazio parecia excluído aqui e seguia no drawer do Extrato.
    // O aviso abaixo da tabela diz quantos ficaram de fora e como vê-los.
    const gruposVazios = useMemo(() => groups.filter(g => !childrenByParent.has(g.id)), [groups, childrenByParent]);

    const compareItems = useCallback((a: CostCenterV2, b: CostCenterV2) => {
        const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
        switch (tableColumns.sortColumn) {
            case 'code': return a.code.localeCompare(b.code, 'pt-BR', { numeric: true }) * dir;
            case 'organization': return (orgNameById.get(a.organization_id) || '').localeCompare(orgNameById.get(b.organization_id) || '', 'pt-BR') * dir;
            case 'group': return groupNameFor(a).localeCompare(groupNameFor(b), 'pt-BR') * dir;
            case 'name': return (a.parent_id ? a.name : '').localeCompare(b.parent_id ? b.name : '', 'pt-BR') * dir;
            case 'obra': return (a.project_id ? obraNameById[a.project_id] || '' : '').localeCompare(b.project_id ? obraNameById[b.project_id] || '' : '', 'pt-BR') * dir;
            case 'empreendimento': return (empreendimentoOf(a)?.name || '').localeCompare(empreendimentoOf(b)?.name || '', 'pt-BR') * dir;
            case 'conta': return (a.payment_account_id ? contaNameById.get(a.payment_account_id) || '' : '').localeCompare(b.payment_account_id ? contaNameById.get(b.payment_account_id) || '' : '', 'pt-BR') * dir;
            case 'description': return (a.description || '').localeCompare(b.description || '', 'pt-BR') * dir;
            default: return a.code.localeCompare(b.code, 'pt-BR', { numeric: true });
        }
    }, [tableColumns.sortColumn, tableColumns.sortDirection, groupNameFor, obraNameById, empreendimentoOf, orgNameById, contaNameById]);

    const matchesSearch = useCallback((item: CostCenterV2) => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return true;
        const obraName = item.project_id ? (obraNameById[item.project_id] || '') : '';
        const empreendimentoName = empreendimentoOf(item)?.name || '';
        return (
            item.code.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q) ||
            (orgNameById.get(item.organization_id) || '').toLowerCase().includes(q) ||
            (item.description || '').toLowerCase().includes(q) ||
            groupNameFor(item).toLowerCase().includes(q) ||
            obraName.toLowerCase().includes(q) ||
            empreendimentoName.toLowerCase().includes(q) ||
            (item.payment_account_id ? contaNameById.get(item.payment_account_id) || '' : '').toLowerCase().includes(q)
        );
    }, [searchTerm, groupNameFor, obraNameById, empreendimentoOf, orgNameById, contaNameById]);

    const isFiltering = searchTerm.trim() !== '';

    const visibleRows = useMemo<VisibleRow[]>(() => {
        if (isFiltering) {
            return items.filter(matchesSearch).sort(compareItems).map(item => ({
                item, hasChildren: false, isGroup: !item.parent_id,
            }));
        }
        const rows: VisibleRow[] = [];
        [...groups].sort(compareItems).forEach(group => {
            const children = childrenByParent.get(group.id) || [];
            rows.push({ item: group, hasChildren: children.length > 0, isGroup: true });
            if (children.length > 0 && expandedIds[group.id]) {
                [...children].sort(compareItems).forEach(child => rows.push({ item: child, hasChildren: false, isGroup: false }));
            }
        });
        return rows;
    }, [isFiltering, items, matchesSearch, compareItems, groups, childrenByParent, expandedIds]);

    // "Organização" só existe como opção em "Todas as organizações" (com uma org no topo seria
    // um grupo só). Campo guardado que deixou de ser opção vale como sem agrupamento.
    const opcoesAgrupar = useMemo(
        () => OPCOES_AGRUPAR.filter(o => o.value !== 'organizacao' || !organizationId),
        [organizationId],
    );
    const campoAgrupar: CampoAgrupar | 'none' = opcoesAgrupar.some(o => o.value === agrupamento.campo) ? agrupamento.campo : 'none';
    const agrupando = campoAgrupar !== 'none';

    const chaveDoGrupo = useCallback((item: CostCenterV2): ChaveDeGrupo => {
        switch (campoAgrupar) {
            case 'grupo': return chavePorNome(groupNameFor(item));
            case 'organizacao': {
                const nome = orgNameById.get(item.organization_id);
                return nome ? { key: item.organization_id, label: nome } : null;
            }
            case 'empreendimento': {
                const emp = empreendimentoOf(item);
                return emp ? { key: emp.id, label: emp.name } : null;
            }
            case 'obra': {
                const nome = item.project_id ? obraNameById[item.project_id] : undefined;
                return item.project_id && nome ? { key: item.project_id, label: nome } : null;
            }
            default: return null;
        }
    }, [campoAgrupar, groupNameFor, orgNameById, empreendimentoOf, obraNameById]);

    // Lista já filtrada (busca) e ordenada (cabeçalho): as linhas DENTRO do grupo seguem a coluna ordenada.
    const centrosDeCusto = useMemo(
        () => (agrupando ? items.filter(i => i.parent_id && matchesSearch(i)).sort(compareItems) : []),
        [agrupando, items, matchesSearch, compareItems],
    );
    const gruposAgrupados = useMemo(
        () => (agrupando
            ? agruparLinhas(centrosDeCusto, { chave: chaveDoGrupo, semRotulo: SEM_GRUPO[campoAgrupar], direcao: agrupamento.direcao })
            : []),
        [agrupando, centrosDeCusto, chaveDoGrupo, campoAgrupar, agrupamento.direcao],
    );
    const entradas = useMemo<EntradaCC[]>(
        () => (agrupando
            ? entradasDaPagina(gruposAgrupados, agrupamento.recolhidos)
            : visibleRows.map((row, indice) => ({ tipo: 'linha' as const, item: row.item, indice }))),
        [agrupando, gruposAgrupados, agrupamento.recolhidos, visibleRows],
    );
    const rowInfo = useMemo(() => new Map(visibleRows.map(r => [r.item.id, r])), [visibleRows]);
    const totalLinhas = agrupando ? centrosDeCusto.length : visibleRows.length;

    const parentIds = useMemo(() => groups.filter(g => (childrenByParent.get(g.id)?.length ?? 0) > 0).map(g => g.id), [groups, childrenByParent]);
    const allExpanded = parentIds.length > 0 && parentIds.every(id => expandedIds[id]);
    const toggleExpand = (id: string) => setExpandedIds(prev => ({ ...prev, [id]: !prev[id] }));
    const toggleExpandAll = () => setExpandedIds(allExpanded ? {} : Object.fromEntries(parentIds.map(id => [id, true])));

    const openCreate = async (recordType: 'group' | 'item') => {
        const target = await resolveWriteOrg('all-allowed');
        if (!target) return;
        setCreateTarget(target);
        setEditingItem(null);
        setFormData({
            recordType,
            organization_id: '',
            parent_id: '',
            project_id: '',
            empreendimento_id: '',
            payment_account_id: '',
            name: '',
            description: '',
        });
        setSheetOpen(true);
    };

    const openEdit = (item: CostCenterV2) => {
        setEditingItem(item);
        setFormData({
            recordType: item.parent_id ? 'item' : 'group',
            organization_id: item.organization_id,
            parent_id: item.parent_id || '',
            project_id: item.project_id || '',
            empreendimento_id: item.empreendimento_id || '',
            payment_account_id: item.payment_account_id || '',
            name: item.name,
            description: item.description || '',
        });
        setSheetOpen(true);
    };

    const closeSheet = () => {
        setSheetOpen(false);
        setEditingItem(null);
        setFormData(EMPTY_FORM);
        setCreateTarget(null);
    };

    const editingHasChildren = editingItem ? (childrenByParent.get(editingItem.id)?.length ?? 0) > 0 : false;

    // Opções do select de Grupo. Um filho só pode ter pai da MESMA organização —
    // em "Todas as organizações" a lista `groups` mistura as orgs, e oferecer
    // tudo deixaria um centro de custo pendurado num grupo de outra org.
    //   • destino único (edição, ou criação numa org escolhida): grupos daquela org, por id;
    //   • criação replicada em todas as orgs: NOMES distintos de grupo — na
    //     gravação o nome é resolvido em cada org (criando o grupo se faltar),
    //     igual à importação por planilha (`costCenterService.importRows`).
    const criandoEmTodas = !editingItem && createTarget?.kind === 'all';
    const grupoOptions = useMemo(() => {
        if (criandoEmTodas) {
            const nomes = new Map<string, string>();
            for (const g of groups) nomes.set(g.name.trim().toLowerCase(), g.name.trim());
            return [...nomes.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(n => ({ value: `nome:${n}`, label: n }));
        }
        // Na edição, a org alvo é a do select de Organização (pode ter sido
        // trocada): grupo e filho têm de ser da mesma organização.
        const orgAlvo = editingItem ? (formData.organization_id || editingItem.organization_id) : (createTarget?.kind === 'org' ? createTarget.orgId : null);
        return groups
            .filter(g => g.id !== editingItem?.id && (!orgAlvo || g.organization_id === orgAlvo))
            .map(g => ({ value: g.id, label: g.name }));
    }, [criandoEmTodas, groups, editingItem, createTarget, formData.organization_id]);

    // Vínculo com Obra é por organização (a obra pertence a uma só) — só faz
    // sentido oferecer o select quando o destino da escrita é uma organização
    // única (edição, ou criação com organização específica escolhida).
    const linkOrgId = editingItem ? (formData.organization_id || editingItem.organization_id) : (createTarget?.kind === 'org' ? createTarget.orgId : null);
    const mudouOrganizacao = !!editingItem && !!formData.organization_id && formData.organization_id !== editingItem.organization_id;
    const organizacoesOrdenadas = useMemo(
        () => [...organizations].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        [organizations],
    );

    useEffect(() => {
        if (!sheetOpen || !linkOrgId) { setSheetObras([]); return; }
        let cancelled = false;
        setSheetObrasLoading(true);
        projectService.listProjects({ organizationId: linkOrgId })
            .then(rows => { if (!cancelled) setSheetObras(onlyObras(rows).map(p => ({ id: p.id, name: p.name }))); })
            .catch(() => { if (!cancelled) setSheetObras([]); })
            .finally(() => { if (!cancelled) setSheetObrasLoading(false); });
        return () => { cancelled = true; };
    }, [sheetOpen, linkOrgId]);

    // Empreendimentos de TODAS as organizações do usuário — ao contrário da Obra,
    // o vínculo cruza organizações: cada empreendimento vira uma SPE/org própria
    // (memória de 2026-07-21) enquanto os centros de custo ficam na org do grupo.
    // Filtrar pela org do centro de custo escondia os das SPEs (reportado em
    // 11/09/2026 com o topo em "Todas as organizações"). Sem `.eq('organization_id')`,
    // a RLS recorta (CLAUDE.md REGRA #5).
    // Um empreendimento pode ter VÁRIOS centros de custo (desde 2026-09-19) —
    // por isso nenhuma opção vem desabilitada por "já vinculado".
    // O select continua exigindo destino único (`linkOrgId`): em criação
    // replicada em todas as orgs, cada cópia apontaria para o mesmo
    // empreendimento a partir de organizações diferentes — decisão que é do
    // usuário, org a org, não da replicação.
    useEffect(() => {
        if (!sheetOpen || !linkOrgId) { setSheetEmpreendimentos([]); return; }
        let cancelled = false;
        setSheetEmpreendimentosLoading(true);
        empreendimentoService.list()
            .then(emps => {
                if (cancelled) return;
                setSheetEmpreendimentos(
                    emps
                        .map(e => ({ id: e.id, name: e.name, organizationId: e.organization_id }))
                        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })),
                );
            })
            .catch(() => { if (!cancelled) setSheetEmpreendimentos([]); })
            .finally(() => { if (!cancelled) setSheetEmpreendimentosLoading(false); });
        return () => { cancelled = true; };
    }, [sheetOpen, linkOrgId]);

    /** Opções agrupadas por organização — a do destino da escrita primeiro. */
    const sheetEmpreendimentosPorOrg = useMemo(() => {
        const grupos = new Map<string, EmpreendimentoOpcao[]>();
        for (const emp of sheetEmpreendimentos) {
            const arr = grupos.get(emp.organizationId);
            if (arr) arr.push(emp); else grupos.set(emp.organizationId, [emp]);
        }
        return [...grupos.entries()]
            .map(([orgId, emps]) => ({ orgId, orgName: orgNameById.get(orgId) || 'Outra organização', emps }))
            .sort((a, b) => (a.orgId === linkOrgId ? -1 : b.orgId === linkOrgId ? 1 : a.orgName.localeCompare(b.orgName, 'pt-BR')));
    }, [sheetEmpreendimentos, orgNameById, linkOrgId]);

    // Contas oferecidas no formulário: as ativas da organização do registro + as que
    // a atendem (regra de 15/09/2026). A já gravada fica na lista mesmo inativa.
    const contasDoFormulario = useMemo(() => {
        if (!linkOrgId) return [];
        return contas.filter(a =>
            (a.is_active !== false || a.id === editingItem?.payment_account_id)
            && (a.organization_id === linkOrgId || a.serves_all_organizations || (a.served_organization_ids ?? []).includes(linkOrgId)));
    }, [contas, linkOrgId, editingItem]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name.trim() || (!editingItem && !createTarget)) return;
        if (formData.recordType === 'item' && !editingHasChildren && !formData.parent_id) return;
        if (editingItem && mudouOrganizacao) {
            const filhos = childrenByParent.get(editingItem.id)?.length ?? 0;
            const destino = orgNameById.get(formData.organization_id) || 'outra organização';
            const ok = await confirm({
                title: 'Mover para outra organização?',
                message: `"${editingItem.name}"${filhos > 0 ? ` e seus ${filhos} centro${filhos > 1 ? 's' : ''} de custo passam` : ' passa'} para ${destino}. `
                    + 'Lançamentos, pedidos e contratos já apontados para este centro de custo continuam apontando para ele. '
                    + 'Se o código já existir no destino, um novo código é gerado.',
                variant: 'warning',
                confirmLabel: 'Mover',
            });
            if (!ok) return;
        }
        setSaving(true);
        try {
            const parentId = formData.recordType === 'group' ? null : (formData.parent_id || null);
            const projectId = formData.recordType === 'group' ? null : (formData.project_id || null);
            const empreendimentoId = formData.recordType === 'group' ? null : (formData.empreendimento_id || null);
            const paymentAccountId = formData.recordType === 'group' ? null : (formData.payment_account_id || null);
            if (editingItem) {
                const campos = {
                    name: formData.name.trim(),
                    description: formData.description.trim() || null,
                    parent_id: editingHasChildren ? editingItem.parent_id : parentId,
                    project_id: projectId,
                    payment_account_id: paymentAccountId,
                };
                if (mudouOrganizacao) {
                    // Um único PATCH para o próprio registro (campos + org + código
                    // livre no destino); filhos de grupo vão em seguida.
                    await costCenterService.moveToOrganization(editingItem.id, formData.organization_id, campos);
                } else {
                    await costCenterService.update(editingItem.id, campos);
                }
                // O vínculo com empreendimento passa pelo links service, não pelo
                // update acima: é ele que grava o evento na aba Histórico do
                // Empreendimento (link/unlink) e traduz o erro do índice 1:1.
                // Sem `organizationId` no contexto: o serviço de auditoria resolve
                // a org do PRÓPRIO empreendimento, que pode não ser a do centro de
                // custo — o evento tem de cair no Histórico daquele empreendimento.
                const antes = editingItem.empreendimento_id || null;
                if (antes !== empreendimentoId) {
                    if (antes) await empreendimentoLinksService.unlinkCostCenter(editingItem.id, { empreendimentoId: antes });
                    if (empreendimentoId) await empreendimentoLinksService.linkCostCenter(editingItem.id, { empreendimentoId });
                }
            } else {
                // Em "Todas as organizações" o centro de custo é criado em cada uma.
                // (Empreendimento só chega preenchido com organização única — o
                // select não é oferecido em "Todas".)
                const { ok, failed } = await forEachTargetOrg(createTarget!, async orgId => {
                    // Replicação: o grupo veio por NOME (`nome:Obras`) e é
                    // resolvido nesta org — criado se ela ainda não o tem.
                    let parentNaOrg = parentId;
                    if (parentNaOrg?.startsWith('nome:')) {
                        const nome = parentNaOrg.slice('nome:'.length);
                        const existente = groups.find(g => g.organization_id === orgId && g.name.trim().toLowerCase() === nome.toLowerCase());
                        parentNaOrg = existente
                            ? existente.id
                            : (await costCenterService.create({ organization_id: orgId, name: nome })).id;
                    }
                    const criado = await costCenterService.create({
                        organization_id: orgId,
                        parent_id: parentNaOrg,
                        project_id: projectId,
                        empreendimento_id: empreendimentoId,
                        // Conta só chega preenchida com organização única (como o empreendimento).
                        payment_account_id: paymentAccountId,
                        name: formData.name.trim(),
                        description: formData.description.trim() || undefined,
                    });
                    if (empreendimentoId) {
                        // Sem `organizationId`: o serviço resolve a org do próprio
                        // empreendimento (pode ser outra que a do centro de custo).
                        await empreendimentoAuditService.record({
                            empreendimentoId,
                            entityType: 'cost_center',
                            entityId: criado.id,
                            entityLabel: `${criado.code} · ${criado.name}`,
                            action: 'create',
                        });
                    }
                    return criado;
                });
                if (ok === 0) throw failed[0]?.error ?? new Error('Falha ao criar');
            }
            closeSheet();
            await load();
            notify('Registro salvo com sucesso.');
        } catch (error) {
            console.error('Erro ao salvar centro de custo:', error);
            notify(mensagemDeErroAoSalvar(error), 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDuplicate = async (item: CostCenterV2) => {
        try {
            await costCenterService.duplicate(item);
            await load();
            notify('Registro duplicado com sucesso.');
        } catch (error) {
            console.error('Erro ao duplicar centro de custo:', error);
            notify('Erro ao duplicar o registro.', 'error');
        }
    };

    const handleDelete = async (item: CostCenterV2) => {
        const childCount = childrenByParent.get(item.id)?.length ?? 0;
        const ok = await confirm({
            title: 'Excluir registro?',
            message: childCount > 0
                ? `Este grupo tem ${childCount} centro${childCount !== 1 ? 's' : ''} de custo vinculado${childCount !== 1 ? 's' : ''} — todos serão excluídos junto. Essa ação não pode ser desfeita.`
                : 'Essa ação não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await costCenterService.delete(item.id);
            await load();
            notify('Registro excluído com sucesso.');
        } catch (error) {
            console.error('Erro ao excluir centro de custo:', error);
            notify('Erro ao excluir o registro.', 'error');
        }
    };

    const handleExport = () => {
        exportService.exportCostCentersV2(
            items.map(i => ({ code: i.code, name: i.name, description: i.description, groupName: i.parent_id ? groupNameFor(i) : undefined })),
        );
    };

    return (
        <div className="space-y-6">
            {/* Cabeçalho §20 — space-y-6, h1 + p mt-1.5 direto, sem card */}
            <div className="flex items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight flex items-center gap-2.5">
                        <Layers className="w-6 h-6 text-blue-600" />
                        Centro de custo
                    </h1>
                    <p className="text-gray-400 text-sm mt-1.5 font-medium">Estruture os grupos e centros de custo usados em Suprimentos, Comercial e Financeiro.</p>
                </div>
            </div>

            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                {/* Toolbar §5.2 — acoplada à tabela, mesmo padrão do ÒPURA Docs / FinancialRegistryManager */}
                <div className="flex flex-wrap gap-2.5 items-center p-2 border-b border-gray-100 bg-white">
                    {/* Sem seletor de organização aqui: a organização vem do seletor global do topo. */}
                    <div className="relative flex-[1_1_16rem] min-w-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Pesquisar por código, grupo, centro de custo ou descrição..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                        />
                    </div>

                    {/* Agrupar — guia de UI §6.12 */}
                    <AgruparControles
                        opcoes={opcoesAgrupar}
                        campo={campoAgrupar}
                        onCampo={agrupamento.setCampo}
                        direcao={agrupamento.direcao}
                        onDirecao={agrupamento.setDirecao}
                        chavesDosGrupos={gruposAgrupados.map(g => g.key)}
                        algumRecolhido={agrupamento.recolhidos.size > 0}
                        onAlternarTodos={agrupamento.alternarTodos}
                        title="Agrupar os centros de custo"
                    />

                    <div className="flex items-center gap-1.5">
                        <button
                            onClick={() => exportService.downloadCostCenterV2Template()}
                            title="Baixar modelo para importação"
                            className="h-9 w-9 flex items-center justify-center text-gray-500 bg-white border border-gray-200 rounded-[6px] hover:bg-gray-50 transition-all active:scale-95"
                        >
                            <FileDown className="w-4 h-4" />
                        </button>
                        <button
                            onClick={async () => {
                                const target = await resolveWriteOrg('all-allowed');
                                if (!target) return;
                                setImportTarget(target);
                                setShowImportModal(true);
                            }}
                            title="Importar"
                            className="h-9 w-9 flex items-center justify-center text-gray-500 bg-white border border-gray-200 rounded-[6px] hover:bg-gray-50 transition-all active:scale-95"
                        >
                            <Upload className="w-4 h-4" />
                        </button>
                        {items.length > 0 && (
                            <button
                                onClick={handleExport}
                                title="Exportar"
                                className="h-9 w-9 flex items-center justify-center text-gray-500 bg-white border border-gray-200 rounded-[6px] hover:bg-gray-50 transition-all active:scale-95"
                            >
                                <Download className="w-4 h-4" />
                            </button>
                        )}
                    </div>

                    {parentIds.length > 0 && !isFiltering && !agrupando && (
                        <button
                            onClick={toggleExpandAll}
                            title={allExpanded ? 'Recolher tudo' : 'Expandir tudo'}
                            className="h-9 w-9 flex items-center justify-center text-gray-500 bg-white border border-gray-200 rounded-[6px] hover:bg-gray-50 transition-all active:scale-95 shrink-0"
                        >
                            {allExpanded ? <ChevronsDownUp className="w-4 h-4" /> : <ChevronsUpDown className="w-4 h-4" />}
                        </button>
                    )}

                    <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                    <ColumnConfigButton
                        columns={COLUMNS.filter(c => c.key !== 'actions')}
                        visibleColumns={tableColumns.visibleColumns}
                        showColumnConfig={tableColumns.showColumnConfig}
                        onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                        onToggleColumn={tableColumns.toggleColumn}
                        onReset={tableColumns.resetColumns}
                    />
                    {/* Autofit sob comando explícito — nunca automático (§6.1.2): recalcular a
                        cada busca faria as colunas dançarem enquanto o usuário digita. Duplo
                        clique no divisor segue sendo "restaurar padrão". */}
                    <button
                        onClick={() => cols.autoFit()}
                        className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                        title="Ajustar largura das colunas ao conteúdo"
                    >
                        <MoveHorizontal className="w-4 h-4" />
                    </button>

                    <button
                        onClick={() => openCreate('group')}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-white text-blue-600 border border-blue-200 rounded-[6px] hover:bg-blue-50 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                    >
                        <Plus className="w-[15px] h-[15px]" />
                        Novo grupo
                    </button>

                    <button
                        onClick={() => openCreate('item')}
                        disabled={groups.length === 0}
                        title={groups.length === 0 ? 'Crie um grupo antes de cadastrar um centro de custo' : undefined}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0 disabled:opacity-50 disabled:pointer-events-none"
                    >
                        <Plus className="w-[15px] h-[15px]" />
                        Novo centro de custo
                    </button>
                </div>

                {loading ? (
                    <div className="text-center py-12">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                        <p className="mt-2 text-gray-500">Carregando...</p>
                    </div>
                ) : totalLinhas === 0 ? (
                    <div className="text-center py-12">
                        <AlertCircle className="w-12 h-12 text-gray-200 mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum registro encontrado</h3>
                        <p className="text-sm text-gray-500">
                            {isFiltering ? 'Tente ajustar sua busca.' : agrupando ? 'Cadastre um centro de custo para poder agrupar.' : 'Cadastre o primeiro grupo de centro de custo.'}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* espaçador sem largura — absorve a folga quando a tabela é mais estreita
                                    que o container. ANTES de "Ações" (§6.1.1): depois dela, a sobra ia toda
                                    para a direita e a borda de "Ações" andava a cada arraste. */}
                                <col />
                                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                            </colgroup>
                            <thead>
                                <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                        const def = COST_CENTER_COLUMN_HEADERS[key];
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
                                    {/* espaçador — casa com o <col /> sem largura do colgroup, na mesma ordem */}
                                    <th aria-hidden="true" className="border-r border-gray-100" />
                                    <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200 bg-white">
                                {entradas.map(e => {
                                    if (e.tipo === 'grupo') return (
                                        <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                            colSpan={tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').length + 2}
                                            onAlternar={agrupamento.alternar} semTotal />
                                    );
                                    const item = e.item;
                                    // Agrupado: só centros de custo (nunca grupo-pai, sem expandir); na árvore, o que a tela montou.
                                    const { hasChildren, isGroup } = agrupando ? { hasChildren: false, isGroup: false } : (rowInfo.get(item.id) ?? { hasChildren: false, isGroup: !item.parent_id });
                                    const expanded = !!expandedIds[item.id];
                                    return (
                                        <tr key={item.id} className={`group hover:bg-blue-50/50 transition-colors ${isGroup ? 'bg-gray-50/60' : ''}`}>
                                            {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                                <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                    {renderCostCenterCell(key, { item, isGroup, hasChildren, expanded, toggleExpand, groupNameFor, obraNameById, empreendimentoOf, orgNameById, contaNameById })}
                                                </td>
                                            ))}
                                            {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                            <td aria-hidden="true" className="border-r border-gray-100"></td>
                                            <td className="px-6 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <ActionIconButton kind="edit" onClick={() => openEdit(item)} />
                                                    <ActionIconButton kind="duplicate" onClick={() => handleDuplicate(item)} />
                                                    <ActionIconButton kind="delete" onClick={() => handleDelete(item)} />
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
                {!loading && agrupando && gruposVazios.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-6 py-2.5 border-t border-gray-100 text-[13px] text-gray-600">
                        <AlertCircle className="w-4 h-4 text-gray-400 shrink-0" />
                        <span>
                            {gruposVazios.length === 1 ? '1 grupo sem centro de custo fica fora do agrupamento' : `${gruposVazios.length} grupos sem centro de custo ficam fora do agrupamento`}
                            {': '}
                            <span className="font-medium text-gray-800">
                                {gruposVazios.slice(0, 3).map(g => `${g.code} ${g.name}`).join(', ')}{gruposVazios.length > 3 ? ` e mais ${gruposVazios.length - 3}` : ''}
                            </span>.
                        </span>
                        <button type="button" onClick={() => agrupamento.setCampo('none')} className="font-medium text-blue-600 hover:text-blue-700 hover:underline">
                            Ver sem agrupar
                        </button>
                    </div>
                )}
            </div>

            {/* Sheet — criar/editar (UI_PATTERNS.md: painel lateral é o padrão para cadastro simples) */}
            <Sheet open={sheetOpen} onClose={closeSheet} size="md">
                <SheetHeader onClose={closeSheet}>
                    <SheetTitle>
                        {editingItem
                            ? (formData.recordType === 'group' ? 'Editar grupo' : 'Editar centro de custo')
                            : (formData.recordType === 'group' ? 'Novo grupo' : 'Novo centro de custo')}
                    </SheetTitle>
                    <SheetDescription>
                        {editingItem ? `Código ${editingItem.code}` : 'O código é gerado automaticamente ao salvar.'}
                    </SheetDescription>
                </SheetHeader>
                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
                    <SheetPanel className="p-6 space-y-5">
                        {editingItem && (
                            <div>
                                <label className="text-xs font-semibold text-slate-500">Organização</label>
                                <select
                                    value={formData.organization_id}
                                    onChange={(e) => {
                                        const organization_id = e.target.value;
                                        // Grupo e obra são por organização: trocar a org zera os dois;
                                        // voltar para a original devolve o que o registro tinha.
                                        const voltou = organization_id === editingItem.organization_id;
                                        setFormData({
                                            ...formData,
                                            organization_id,
                                            parent_id: voltou ? (editingItem.parent_id || '') : '',
                                            project_id: voltou ? (editingItem.project_id || '') : '',
                                            payment_account_id: voltou ? (editingItem.payment_account_id || '') : '',
                                        });
                                    }}
                                    className="mt-1.5 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                >
                                    {organizacoesOrdenadas.map(o => (
                                        <option key={o.id} value={o.id}>{o.name}</option>
                                    ))}
                                </select>
                                {mudouOrganizacao && (
                                    <p className="mt-1.5 text-xs text-amber-600">
                                        {editingHasChildren
                                            ? 'O grupo e todos os seus centros de custo serão movidos. A obra vinculada de cada um é desfeita — obra pertence à organização.'
                                            : 'Grupo, obra e conta bancária são por organização — escolha de novo abaixo. O vínculo com empreendimento é mantido.'}
                                    </p>
                                )}
                            </div>
                        )}

                        {editingItem && !editingHasChildren && (
                            <div>
                                <label className="text-xs font-semibold text-slate-500">Tipo de registro</label>
                                <div className="mt-1.5 grid grid-cols-2 gap-2">
                                    {/* Centro de custo não vira grupo: pode já ter lançamentos, e grupo
                                        não recebe lançamento (09/11/2026 — o banco recusa o novo).
                                        Grupo sem filho ainda pode virar centro de custo. */}
                                    <button
                                        type="button"
                                        disabled={!!editingItem.parent_id}
                                        title={editingItem.parent_id ? 'Centro de custo não vira grupo: ele pode ter lançamentos, e grupo não recebe lançamento.' : undefined}
                                        onClick={() => setFormData({ ...formData, recordType: 'group', parent_id: '', project_id: '', empreendimento_id: '', payment_account_id: '' })}
                                        className={`h-9 rounded-[6px] text-sm font-medium border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${formData.recordType === 'group' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                                    >
                                        Grupo
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, recordType: 'item' })}
                                        className={`h-9 rounded-[6px] text-sm font-medium border transition-all ${formData.recordType === 'item' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                                    >
                                        Centro de custo
                                    </button>
                                </div>
                            </div>
                        )}

                        {formData.recordType === 'item' && (
                            <div>
                                <label className="text-xs font-semibold text-slate-500">Grupo</label>
                                <select
                                    required
                                    value={formData.parent_id}
                                    onChange={(e) => setFormData({ ...formData, parent_id: e.target.value })}
                                    className="mt-1.5 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                >
                                    <option value="" disabled>Selecione um grupo...</option>
                                    {grupoOptions.map(g => (
                                        <option key={g.value} value={g.value}>{g.label}</option>
                                    ))}
                                </select>
                                {criandoEmTodas && (
                                    <p className="mt-1.5 text-xs text-gray-400">Em "Todas as organizações" o grupo é procurado pelo nome em cada organização, e criado onde ainda não existir.</p>
                                )}
                            </div>
                        )}

                        <div>
                            <label className="text-xs font-semibold text-slate-500">Nome</label>
                            <input
                                type="text"
                                required
                                autoFocus
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                placeholder={formData.recordType === 'item' ? 'Ex: Recursos Humanos' : 'Ex: Condomínios'}
                                className="mt-1.5 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>

                        {formData.recordType === 'item' && (
                            <div>
                                <label className="text-xs font-semibold text-slate-500">Obra <span className="text-gray-400 font-normal">(opcional)</span></label>
                                {linkOrgId ? (
                                    <select
                                        value={formData.project_id}
                                        onChange={(e) => setFormData({ ...formData, project_id: e.target.value })}
                                        disabled={sheetObrasLoading}
                                        className="mt-1.5 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all disabled:opacity-50 disabled:bg-gray-50 enabled:hover:border-gray-400"
                                    >
                                        <option value="">— Sem obra vinculada —</option>
                                        {sheetObras.map(o => (
                                            <option key={o.id} value={o.id}>{o.name}</option>
                                        ))}
                                    </select>
                                ) : (
                                    <p className="mt-1.5 text-xs text-gray-400">Disponível só ao gravar numa organização específica — não em "Todas as organizações".</p>
                                )}
                            </div>
                        )}

                        {formData.recordType === 'item' && (
                            <div>
                                <label className="text-xs font-semibold text-slate-500">Empreendimento <span className="text-gray-400 font-normal">(opcional)</span></label>
                                {linkOrgId ? (
                                    <>
                                        <select
                                            value={formData.empreendimento_id}
                                            onChange={(e) => setFormData({ ...formData, empreendimento_id: e.target.value })}
                                            disabled={sheetEmpreendimentosLoading}
                                            className="mt-1.5 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all disabled:opacity-50 disabled:bg-gray-50 enabled:hover:border-gray-400"
                                        >
                                            <option value="">— Sem empreendimento vinculado —</option>
                                            {sheetEmpreendimentosPorOrg.map(grupo => (
                                                // Um <optgroup> por organização: o vínculo cruza orgs de propósito
                                                // (empreendimento na SPE, centro de custo na org do grupo).
                                                <optgroup key={grupo.orgId} label={grupo.orgName}>
                                                    {grupo.emps.map(emp => (
                                                        <option key={emp.id} value={emp.id}>{emp.name}</option>
                                                    ))}
                                                </optgroup>
                                            ))}
                                        </select>
                                        <p className="mt-1.5 text-xs text-gray-400">Vínculo direto, de todas as suas organizações: um empreendimento pode ter vários centros de custo. Sem ele, a coluna Empreendimento mostra o da obra vinculada.</p>
                                    </>
                                ) : (
                                    <p className="mt-1.5 text-xs text-gray-400">Ao criar em "Todas as organizações" o centro de custo é replicado em cada uma — escolha uma organização para vincular a um empreendimento.</p>
                                )}
                            </div>
                        )}

                        {formData.recordType === 'item' && (
                            <div>
                                <label className="text-xs font-semibold text-slate-500">Conta bancária <span className="text-gray-400 font-normal">(opcional)</span></label>
                                {linkOrgId ? (
                                    <>
                                        <select
                                            value={formData.payment_account_id}
                                            onChange={(e) => setFormData({ ...formData, payment_account_id: e.target.value })}
                                            className="mt-1.5 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                        >
                                            <option value="">— Sem conta vinculada —</option>
                                            {contasDoFormulario.map(a => (
                                                <option key={a.id} value={a.id}>{a.name}{a.bank ? ` · ${a.bank}` : ''}{a.is_active === false ? ' (inativa)' : ''}</option>
                                            ))}
                                        </select>
                                        <p className="mt-1.5 text-xs text-gray-400">Ao escolher este centro de custo num lançamento, a conta vem preenchida — dá para trocar no próprio lançamento.</p>
                                    </>
                                ) : (
                                    <p className="mt-1.5 text-xs text-gray-400">Disponível só ao gravar numa organização específica — não em "Todas as organizações".</p>
                                )}
                            </div>
                        )}

                        <div>
                            <label className="text-xs font-semibold text-slate-500">Descrição</label>
                            <textarea
                                value={formData.description}
                                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                placeholder="Opcional..."
                                rows={3}
                                className="mt-1.5 w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all resize-none enabled:hover:border-gray-400"
                            />
                        </div>
                    </SheetPanel>
                    <SheetFooter>
                        <button type="button" onClick={closeSheet} className="h-9 px-3.5 text-gray-500 hover:text-gray-700 font-medium text-[13px] transition-all">
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={saving || !formData.name.trim()}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50"
                        >
                            {saving ? 'Salvando...' : 'Salvar'}
                        </button>
                    </SheetFooter>
                </form>
            </Sheet>

            {showImportModal && importTarget && (
                <CostCenterV2ImportModal
                    target={importTarget}
                    onClose={() => { setShowImportModal(false); setImportTarget(null); }}
                    onSuccess={load}
                />
            )}

            {orgTargetModal}

            {notification && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {notification.message}
                </div>
            )}
        </div>
    );
};

export default CostCenterModule;
