import { useApagarAviso } from '../hooks/useApagarAviso';
import React from 'react';
import {
    Search, Plus,
    FileText, Calendar, Building2, DollarSign,
    ArrowRight, Clock, Shield, LayoutDashboard,
    Table2, RefreshCw, Copy,
    AlertCircle, MoveHorizontal, Landmark
} from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { contractService } from '../services/contractService';
import { supplierService, getSupplierDisplayName } from '../services/supplierService';
import { appSettingsService } from '../services/appSettingsService';
import { clientService } from '../services/clientService';
import { projectService } from '../services/projectService';
import { onlyObras } from '../utils/projectClassification';
import { empreendimentoService } from '../services/empreendimentoService';
import { financialRegistryService } from '../services/financialRegistryService';
import EmpreendimentoCell from './empreendimento/EmpreendimentoCell';
import { Contract } from '../types';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { KpiCard } from './ui/KpiCard';
import { useConfirm } from './ui/confirm';
import { InlineDisclosureMenu } from './ui/inline-disclosure-menu';
import { agruparLinhas, chavePorMes, chavePorNome, entradasDaPagina, type ChaveDeGrupo, type EntradaDaTela } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

// Larguras padrão de coluna — redimensionável via useResizableColumns (§6.1).
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    number: 123, title: 260, project: 180, empreendimento: 184, supplier: 230, date: 170, status: 130, value: 150,
    costCenter: 170, planoContas: 170, actions: 120,
};

const COLUMNS: ColumnConfig[] = [
    { key: 'number', label: 'Número', sortable: true },
    { key: 'title', label: 'Contrato', sortable: true },
    { key: 'project', label: 'Obra', sortable: true },
    { key: 'empreendimento', label: 'Empreendimento', sortable: true },
    { key: 'supplier', label: 'Contratada/Contratante', sortable: true },
    { key: 'date', label: 'Vigência', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
    { key: 'value', label: 'Valor Atual', sortable: true },
    { key: 'costCenter', label: 'Centro de Custo', sortable: true },
    { key: 'planoContas', label: 'Plano de Contas', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica de fora: é renderizada fixa fora do
// drag. Label de 'supplier' é sobrescrito no render conforme `direction`
// (Cliente/Fornecedor) — aqui fica só o default.
const CONTRACT_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    number: { label: 'Código', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    title: { label: 'Contrato', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    project: { label: 'Obra', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    empreendimento: { label: 'Empreendimento', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    supplier: { label: 'Fornecedor', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    date: { label: 'Vigência', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    value: { label: 'Valor Atual', className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
    costCenter: { label: 'Centro de Custo', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    planoContas: { label: 'Plano de Contas', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
};

// "Agrupar" — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
type CampoAgrupar = 'obra' | 'empreendimento' | 'parte' | 'status' | 'inicio' | 'centro_custo' | 'plano_contas';
const SEM_GRUPO: Record<CampoAgrupar, string> = {
    obra: 'Sem obra', empreendimento: 'Sem empreendimento', parte: 'Sem contratada/contratante', status: 'Sem status',
    inicio: 'Sem data de início', centro_custo: 'Sem centro de custo', plano_contas: 'Sem plano de contas',
};
const ORDEM_STATUS_CONTRATO = ['Rascunho', 'Minuta', 'Ativo', 'Suspenso', 'Encerrado', 'Cancelado'];

// Explicação do "—" quando o contrato TEM project_id mas ele não é uma obra
// visível nesta organização. Ver o comentário do case 'project'.
const VINCULO_OBRA_INVALIDO =
    'Vínculo inválido: o projeto deste contrato não é uma obra (é orçamento/planejamento, ou é de outra organização). Ajuste em "Ajustar Contrato".';

// Badge de status — sem estado próprio, movida para escopo de módulo para poder
// ser usada dentro de renderContractCell (função pura, fora do componente).
const ContractStatusBadge = ({ status }: { status: string }) => {
    const colors: Record<string, string> = {
        'Ativo': 'text-green-600',
        'Rascunho': 'text-gray-600',
        'Minuta': 'text-purple-600',
        'Suspenso': 'text-amber-600',
        'Encerrado': 'text-blue-600',
        'Cancelado': 'text-red-600',
    };
    return (
        <span className={`text-sm font-normal ${colors[status] || 'text-gray-600'}`}>
            {status}
        </span>
    );
};

// Conteúdo de cada célula por coluna — extraído para função pura para que o corpo
// da tabela possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável)
// em vez de repetir um bloco condicional fixo por coluna.
// (Sem a tag literal de célula neste comentário de propósito: o awk do
// check-ui-standard.sh lê comentário como código e abriria a §7 aqui.)
function renderContractCell(
    key: string,
    contract: Contract,
    ctx: {
        direction: 'INCOMING' | 'OUTGOING';
        projectMap: Record<string, string>;
        supplierMap: Record<string, string>;
        clientMap: Record<string, string>;
        empreendimentoByProject: Record<string, { id: string; name: string; towerName?: string }>;
        empreendimentoById: Record<string, { id: string; name: string }>;
        costCenterMap: Record<string, string>;
        planoContasMap: Record<string, string>;
    },
): React.ReactNode {
    switch (key) {
        case 'number':
            return <span className="text-sm font-normal text-gray-600 whitespace-nowrap">{contract.number || '—'}</span>;
        case 'title':
            // §7 texto padrão = text-gray-700 (era gray-900); §6.1.2 recorte + title.
            return <span className="block truncate text-sm font-normal text-gray-700 group-hover:text-blue-600 transition-colors" title={contract.title}>{contract.title}</span>;
        case 'project': {
            // `projectMap` só tem OBRA (regra #3 na leitura). Um `project_id` que
            // não cai nele é vínculo inválido — planejamento/orçamento gravado
            // como obra por contrato antigo, ou projeto de outra organização.
            // Mostra "—" e diz por quê no title, em vez de imprimir o nome do
            // planejamento como se fosse a obra.
            const nome = contract.project_id ? ctx.projectMap[contract.project_id] : undefined;
            // §6.1.2: coluna de largura fixa (useResizableColumns) → recorte com
            // `block truncate` + `title`, para o nome longo não sumir sem aviso.
            if (nome) return <span className="block truncate text-sm font-normal text-gray-700" title={nome}>{nome}</span>;
            return (
                <span
                    className="block truncate text-sm font-normal text-gray-400 italic"
                    title={contract.project_id ? VINCULO_OBRA_INVALIDO : undefined}
                >
                    —
                </span>
            );
        }
        case 'empreendimento': {
            // Vínculo DIRETO (contract.empreendimento_id) tem prioridade — existe
            // justamente para contrato sem obra. Só cai para o derivado pela obra
            // quando não há vínculo direto (contratos antigos, criados antes dele existir).
            const direto = contract.empreendimento_id ? ctx.empreendimentoById[contract.empreendimento_id] : undefined;
            const porObra = contract.project_id ? ctx.empreendimentoByProject[contract.project_id] : undefined;
            return <EmpreendimentoCell value={direto ?? porObra} />;
        }
        case 'supplier': {
            // §6.1.2: credor/cliente é o caso citado explicitamente no guia.
            const parte = ctx.direction === 'OUTGOING'
                ? (contract.client_id ? (ctx.clientMap[contract.client_id] ?? '—') : '—')
                : (contract.supplier_id ? (ctx.supplierMap[contract.supplier_id] ?? '—') : '—');
            return <span className="block truncate text-sm font-normal text-gray-700" title={parte}>{parte}</span>;
        }
        case 'date':
            return (
                <span className="text-sm font-normal text-gray-600">
                    {new Date(contract.start_date + 'T12:00:00').toLocaleDateString('pt-BR')} a {contract.end_date ? new Date(contract.end_date + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indeterminado'}
                </span>
            );
        case 'status':
            return <ContractStatusBadge status={contract.status} />;
        case 'value':
            return (
                <span className="text-sm font-medium text-gray-800 text-right block">
                    R$ {contract.current_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
            );
        case 'costCenter': {
            const cc = contract.cost_center_id ? (ctx.costCenterMap[contract.cost_center_id] ?? '—') : '—';
            return <span className="block truncate text-sm font-normal text-gray-700" title={cc}>{cc}</span>;
        }
        case 'planoContas': {
            const pc = contract.plano_de_contas_id ? (ctx.planoContasMap[contract.plano_de_contas_id] ?? '—') : '—';
            return <span className="block truncate text-sm font-normal text-gray-700" title={pc}>{pc}</span>;
        }
        default:
            return null;
    }
}

interface SupplyChainContractListProps {
    projectId: string;
    onCreateNew: () => void;
    onViewDetails: (contractId: string) => void;
    onDelete?: () => void;
    organizationId?: string;
    version?: number;
    direction?: 'INCOMING' | 'OUTGOING';
    domain?: 'SUPRIMENTOS' | 'SERVICOS' | 'LOCACAO' | 'VENDAS';
    title?: string;
    subtitle?: string;
    extraActions?: React.ReactNode;
    hideHeader?: boolean;
    /** Abas do pai (§19.3 `tabsSlot`) — entre o título e os KPIs. Contratos de
     *  Serviço passa "Contratos | Análise"; ausente = lista sem abas. */
    tabsSlot?: React.ReactNode;
}

const SupplyChainContractList: React.FC<SupplyChainContractListProps> = ({
    projectId,
    onCreateNew,
    onViewDetails,
    onDelete,
    organizationId,
    version,
    direction = 'INCOMING',
    domain,
    title = 'Gestão de Contratos',
    subtitle = 'Controle de empreitadas, aditivos e medições físico-financeiras.',
    extraActions,
    hideHeader = false,
    tabsSlot,
}) => {
    const [contracts, setContracts] = React.useState<Contract[]>([]);
    const [supplierMap, setSupplierMap] = React.useState<Record<string, string>>({});
    // Preferência global razão social/apelido (definida em Meus Fornecedores) — só a exibição na
    // lista respeita; contratos/documentos oficiais continuam com a razão social à parte.
    const nameMode = React.useMemo(() => appSettingsService.get().supplierNameDisplay, []);
    const [clientMap, setClientMap] = React.useState<Record<string, string>>({});
    const [projectMap, setProjectMap] = React.useState<Record<string, string>>({});
    // Obra → empreendimento (empreendimentos.project_id / empreendimento_towers.project_id)
    // — usado quando o contrato não tem vínculo direto. Desde 20270905000028,
    // contracts.empreendimento_id também existe (contrato sem obra também pode ter
    // empreendimento); esse mapa por id vem de empreendimentoById logo abaixo.
    const [empreendimentoByProject, setEmpreendimentoByProject] = React.useState<Record<string, { id: string; name: string; towerName?: string }>>({});
    const [empreendimentoById, setEmpreendimentoById] = React.useState<Record<string, { id: string; name: string }>>({});
    const [costCenterMap, setCostCenterMap] = React.useState<Record<string, string>>({});
    const [planoContasMap, setPlanoContasMap] = React.useState<Record<string, string>>({});
    const [loading, setLoading] = React.useState(true);
    const [searchTerm, setSearchTerm] = usePersistedState('supplyChainContractFilters:search', '');
    const [statusFilter, setStatusFilter] = usePersistedState('supplyChainContractFilters:status', 'all');
    const [viewMode, setViewMode] = usePersistedState<'grid' | 'list'>('supplyChainContractFilters:viewMode', 'list');
    // O mesmo componente serve Suprimentos, Serviços, Locação e Vendas: cada domínio guarda o seu agrupamento.
    const agrupamento = useAgrupamento<CampoAgrupar>(`supplyChainContractFilters:groupBy:${domain ?? 'SUPRIMENTOS'}:${direction}`);
    const [localShowAll, setLocalShowAll] = React.useState(true);
    const tableColumns = useTableColumns(COLUMNS, 'supplyChainContractColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'supplyChainContractColWidths');
    // Largura total = soma exata das colunas visíveis. NUNCA w-full/100% junto com
    // table-layout:fixed: o navegador redistribuiria a sobra entre as colunas e
    // arrastar uma borda moveria a vizinha errada (§6.1).
    const tableTotalWidth = COLUMNS.filter(c => c.key !== 'actions')
        .reduce((sum, c) => sum + (tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0), 0)
        + cols.getWidth('actions');

    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const confirm = useConfirm();

    const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    React.useEffect(() => {
        loadContracts();
    }, [projectId, organizationId, localShowAll, version, domain]);

    const loadContracts = async () => {
        try {
            setLoading(true);
            const targetProjectId = localShowAll ? undefined : (projectId || undefined);
            const [data, suppliers, clients, projects, empMap, empreendimentos, costCenters, planoContas] = await Promise.all([
                contractService.listContracts(targetProjectId, organizationId, undefined, direction, domain),
                supplierService.listSuppliers(organizationId).catch(() => []),
                clientService.listClients(organizationId).catch(() => []),
                projectService.listProjects({ organizationId }).catch(() => []),
                // Sem organização ("Todas") o mapa não é bloqueado — o service não filtra
                // e a RLS recorta (CLAUDE.md regra #5).
                empreendimentoService.mapObrasToEmpreendimentos(organizationId).catch(() => ({})),
                empreendimentoService.list(organizationId).catch(() => []),
                financialRegistryService.listCostCenters(organizationId).catch(() => []),
                financialRegistryService.listPlanoContas(organizationId).catch(() => []),
            ]);
            setContracts(data);
            setSupplierMap(Object.fromEntries(suppliers.map(s => [s.id, getSupplierDisplayName(s, nameMode)])));
            setClientMap(Object.fromEntries(clients.map((c: { id: string; name: string }) => [c.id, c.name])));
            // `listProjects` devolve os quatro tipos que moram em `projects`
            // (OBRA/ORCAMENTO/PLANEJAMENTO/DIARIO) — o service só tira projeto de
            // sistema. Sem `onlyObras` aqui, a coluna "Obra" imprimia o nome de um
            // planejamento sempre que o contrato tinha o id dele gravado
            // (contratos criados antes de 4f30632, quando o seletor global vazava
            // para o campo "Obra Relacionada"). CLAUDE.md regra #3, camada de leitura.
            setProjectMap(Object.fromEntries(onlyObras(projects).map((p: { id: string; name: string }) => [p.id, p.name])));
            setEmpreendimentoByProject(empMap);
            setEmpreendimentoById(Object.fromEntries(empreendimentos.map(e => [e.id, { id: e.id, name: e.name }])));
            setCostCenterMap(Object.fromEntries(costCenters.map(c => [c.id, c.name])));
            setPlanoContasMap(Object.fromEntries(planoContas.map(c => [c.id, c.name])));
        } catch (error) {
            console.error("ERRO CRÍTICO AO CARREGAR CONTRATOS:", error);
            notify("Erro ao carregar contratos. Verifique a conexão com o banco de dados.", "error");
        } finally {
            setLoading(false);
        }
    };

    // Excluir direto (sem diálogo) — usado pelo InlineDisclosureMenu, que já tem
    // confirmação de 2 passos embutida (ui_ux_guia_unificado.md §9).
    const performDelete = async (id: string) => {
        try {
            await contractService.deleteContract(id);
            // §22: atualiza o array local em vez de recarregar contratos + fornecedores
            // + clientes + obras (4 consultas) por causa de um único item excluído.
            setContracts(prev => prev.filter(c => c.id !== id));
            onDelete?.();
            notify("Contrato excluído com sucesso.", "success");
        } catch (error) {
            console.error("Erro ao excluir contrato:", error);
            notify("Erro ao excluir contrato.", "error");
        }
    };

    // Excluir fora do kebab (grid view): pede confirmação via useConfirm (§14).
    const handleDelete = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        const ok = await confirm({
            title: 'Excluir contrato?',
            message: 'Esta ação é irreversível e removerá todos os dados associados ao contrato.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        await performDelete(id);
    };

    const performDuplicate = async (id: string) => {
        try {
            const dupe = await contractService.duplicateContract(id);
            // §22: insere a cópia devolvida pelo backend no array local, sem refetch.
            setContracts(prev => [dupe, ...prev]);
            notify(`Contrato duplicado com sucesso! Nova cópia: ${dupe.title}`, "success");
        } catch (error) {
            console.error("Erro ao duplicar contrato:", error);
            notify("Erro ao duplicar contrato.", "error");
        }
    };

    const handleDuplicate = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        performDuplicate(id);
    };

    const filteredContracts = React.useMemo(() => {
        const field = tableColumns.sortColumn || 'number';
        const dir = tableColumns.sortDirection || 'asc';
        return (contracts || [])
            .filter(contract => statusFilter === 'all' || contract.status === statusFilter)
            .filter(contract =>
                contract.number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                contract.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                contract.contract_type?.toLowerCase().includes(searchTerm.toLowerCase())
            )
            .sort((a, b) => {
                let cmp = 0;
                if (field === 'number')   cmp = (a.number || '').localeCompare(b.number || '', undefined, { numeric: true });
                if (field === 'title')    cmp = (a.title || '').localeCompare(b.title || '');
                if (field === 'project')  cmp = (projectMap[a.project_id || ''] || '').localeCompare(projectMap[b.project_id || ''] || '');
                if (field === 'empreendimento') {
                    const nomeA = empreendimentoById[a.empreendimento_id || '']?.name || empreendimentoByProject[a.project_id || '']?.name || '';
                    const nomeB = empreendimentoById[b.empreendimento_id || '']?.name || empreendimentoByProject[b.project_id || '']?.name || '';
                    cmp = nomeA.localeCompare(nomeB);
                }
                if (field === 'supplier') cmp = (supplierMap[a.supplier_id || ''] || '').localeCompare(supplierMap[b.supplier_id || ''] || '');
                if (field === 'date')     cmp = new Date(a.start_date || '').getTime() - new Date(b.start_date || '').getTime();
                if (field === 'status')   cmp = (a.status || '').localeCompare(b.status || '');
                if (field === 'value')    cmp = a.current_value - b.current_value;
                if (field === 'costCenter') cmp = (costCenterMap[a.cost_center_id || ''] || '').localeCompare(costCenterMap[b.cost_center_id || ''] || '');
                if (field === 'planoContas') cmp = (planoContasMap[a.plano_de_contas_id || ''] || '').localeCompare(planoContasMap[b.plano_de_contas_id || ''] || '');
                return dir === 'asc' ? cmp : -cmp;
            });
    }, [contracts, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection, statusFilter, supplierMap, projectMap, empreendimentoByProject, empreendimentoById, costCenterMap, planoContasMap]);

    // "Agrupar" só no modo lista (a grade não tem linha de grupo).
    const groupBy = agrupamento.campo;
    const agrupando = viewMode === 'list' && groupBy !== 'none';
    const opcoesAgrupar: { value: CampoAgrupar; label: string }[] = [
        { value: 'status', label: 'Status' },
        { value: 'parte', label: direction === 'OUTGOING' ? 'Cliente' : 'Fornecedor' },
        { value: 'obra', label: 'Obra' },
        { value: 'empreendimento', label: 'Empreendimento' },
        { value: 'inicio', label: 'Início da vigência (mês)' },
        { value: 'centro_custo', label: 'Centro de Custo' },
        { value: 'plano_contas', label: 'Plano de Contas' },
    ];
    const grupos = React.useMemo(() => {
        if (groupBy === 'none') return [];
        const chave = (c: Contract): ChaveDeGrupo => {
            switch (groupBy) {
                case 'obra': return chavePorNome(c.project_id ? projectMap[c.project_id] : null);
                case 'empreendimento': return chavePorNome((c.empreendimento_id ? empreendimentoById[c.empreendimento_id]?.name : undefined) ?? (c.project_id ? empreendimentoByProject[c.project_id]?.name : undefined));
                case 'parte': return chavePorNome(direction === 'OUTGOING' ? (c.client_id ? clientMap[c.client_id] : null) : (c.supplier_id ? supplierMap[c.supplier_id] : null));
                case 'status': return chavePorNome(c.status);
                case 'inicio': return chavePorMes(c.start_date);
                case 'centro_custo': return chavePorNome(c.cost_center_id ? costCenterMap[c.cost_center_id] : null);
                case 'plano_contas': return chavePorNome(c.plano_de_contas_id ? planoContasMap[c.plano_de_contas_id] : null);
            }
        };
        return agruparLinhas(filteredContracts, {
            chave,
            semRotulo: SEM_GRUPO[groupBy],
            valor: c => c.current_value,
            ordem: groupBy === 'status' ? ORDEM_STATUS_CONTRATO.map(s => s.toLowerCase()) : groupBy === 'inicio' ? 'chave' : 'aparicao',
            direcao: agrupamento.direcao,
        });
    }, [groupBy, agrupamento.direcao, filteredContracts, direction, projectMap, empreendimentoById, empreendimentoByProject, clientMap, supplierMap, costCenterMap, planoContasMap]);
    const entradas: EntradaDaTela<Contract>[] = React.useMemo(
        () => (agrupando ? entradasDaPagina(grupos, agrupamento.recolhidos) : filteredContracts.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupando, grupos, agrupamento.recolhidos, filteredContracts],
    );

    // Dashboard data
    const stats = {
        total: contracts.length,
        active: contracts.filter(c => c.status === 'Ativo').length,
        totalValue: contracts.reduce((sum, c) => sum + (c.current_value || 0), 0),
        pendingMeasurements: 0, // Placeholder
    };

    return (
        <div className="space-y-6">
            {/* Notification toast */}
            {notification && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    notification.type === 'error' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'
                }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {notification.message}
                </div>
            )}

            {/* Header — título à esquerda e, na mesma linha, na borda direita, as ações:
                extras do pai (Templates) + ação primária (§17, "ação frequente → alinhada
                ao título", tamanho compacto). Posição confirmada por print do usuário
                (2026-09-13). */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                {!hideHeader && (
                    <div>
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">{title}</h1>
                        <p className="text-gray-400 text-sm mt-1.5 font-medium">{subtitle}</p>
                    </div>
                )}
                <div className="flex items-center gap-2">
                    {extraActions}
                    <button
                        onClick={onCreateNew}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                    >
                        <Plus className="w-[15px] h-[15px]" />
                        Novo contrato
                    </button>
                </div>
            </div>

            {/* Abas do pai (§19.3): título → abas → KPIs. O TabsBar já traz o mb-3. */}
            {tabsSlot}

            {/* Stats Dashboard — grade simétrica do §4 (os 4 KPIs têm o mesmo peso) */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                <KpiCard shadow={false} size="sm" label="Total de Contratos" value={stats.total} icon={<FileText className="w-4 h-4" />} color="blue" />
                <KpiCard shadow={false} size="sm" label="Contratos Ativos" value={stats.active} icon={<Shield className="w-4 h-4" />} color="emerald" />
                <KpiCard shadow={false} size="sm" label="Valor Total Contratado" value={`R$ ${stats.totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} icon={<DollarSign className="w-4 h-4" />} color="indigo" />
                <KpiCard shadow={false} size="sm" label="Pendentes de Medição" value={stats.pendingMeasurements} icon={<Clock className="w-4 h-4" />} color="amber" />
            </div>

            {/* Toolbar acoplada à tabela (§5.2, padrão OpuraDocsModule/GED) — toolbar e
                conteúdo dividem um único card (border/rounded/shadow só no container pai);
                a costura visível entre os dois é o border-b da toolbar. Componente
                compartilhado (Suprimentos/Locação/Serviços/Vendas via prop domain/direction).
                A toolbar de botões (§5.3) foi removida a pedido do usuário (2026-09-13):
                a ação primária e as extras foram para a linha do título; o toggle de
                escopo "esta obra × todos" ficou junto dos filtros. */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="flex flex-wrap gap-2.5 items-center p-2 border-b border-gray-100 bg-white">
                <div className="relative flex-[1_1_16rem] min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar por número, título ou tipo..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                    />
                </div>

                {projectId && (
                    <button
                        onClick={() => setLocalShowAll(!localShowAll)}
                        title={!localShowAll ? 'Mostrando apenas contratos desta obra — clique para ver todos' : 'Filtrar contratos por esta obra'}
                        className={`flex items-center gap-1.5 h-9 px-3 rounded-[6px] transition-all active:scale-95 text-sm font-medium whitespace-nowrap shrink-0 ${!localShowAll
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-gray-50 text-gray-500 hover:bg-gray-100'
                            }`}
                    >
                        <Building2 className="w-4 h-4" />
                        {localShowAll ? 'Filtrar por Obra' : 'Ver Todos Projetos'}
                    </button>
                )}

                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-9 text-sm font-normal text-gray-700 bg-white border border-gray-300 rounded-[6px] px-3 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                >
                    <option value="all">Todos os Status</option>
                    <option value="Rascunho">Rascunho</option>
                    <option value="Minuta">Minuta</option>
                    <option value="Ativo">Ativo</option>
                    <option value="Suspenso">Suspenso</option>
                    <option value="Encerrado">Encerrado</option>
                    <option value="Cancelado">Cancelado</option>
                </select>

                {/* Agrupar — guia de UI §6.12. Só no modo lista. */}
                {viewMode === 'list' && (
                    <AgruparControles
                        opcoes={opcoesAgrupar}
                        campo={groupBy}
                        onCampo={agrupamento.setCampo}
                        direcao={agrupamento.direcao}
                        onDirecao={agrupamento.setDirecao}
                        chavesDosGrupos={grupos.map(g => g.key)}
                        algumRecolhido={agrupamento.recolhidos.size > 0}
                        onAlternarTodos={agrupamento.alternarTodos}
                        title="Agrupar os contratos"
                    />
                )}

                <button
                    onClick={loadContracts}
                    className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                    title="Atualizar"
                >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>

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

            {/* Content List — sem bg/border/rounded próprios: já está dentro do card
                acoplado toolbar+conteúdo (ver abertura acima) */}
            {loading ? (
                /* §11 — dentro do card acoplado: título, KPIs e toolbar continuam
                   visíveis durante o carregamento (antes, um early return apagava
                   a tela inteira). */
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-2 text-gray-500">Carregando...</p>
                </div>
            ) : filteredContracts.length === 0 ? (
                <div className="text-center py-12">
                    <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum contrato encontrado</h3>
                    <p className="text-sm text-gray-500 mb-6">Tente ajustar seus filtros de busca ou cadastre o primeiro contrato.</p>
                    <button onClick={onCreateNew} className="text-blue-600 font-bold hover:underline">
                        Começar Cadastro
                    </button>
                </div>
            ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
                    {filteredContracts.map((contract) => (
                        <div
                            key={contract.id}
                            className="bg-white rounded-[10px] border border-gray-100 shadow-sm hover:shadow-lg hover:border-blue-100 transition-all group overflow-hidden flex flex-col p-5 cursor-pointer"
                            onClick={() => onViewDetails(contract.id)}
                        >
                            <div className="flex justify-between items-start mb-4">
                                <div className="flex gap-2">
                                    <div className="p-3 bg-blue-50 rounded-[6px] text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-all duration-500">
                                        <FileText className="w-5 h-5" />
                                    </div>
                                    <div className="flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
                                        {/* Ajustar = a página do contrato (abas Resumo/Financeiro/Emissão).
                                            O drawer recebia o contrato da LISTA, sem payment_schedule, e o
                                            salvar regravava as parcelas (10/11/2026). Drawer só cria. */}
                                        <ActionIconButton kind="edit" size="sm" title="Ajustar Contrato" onClick={(e) => { e.stopPropagation(); onViewDetails(contract.id); }} />
                                        <ActionIconButton kind="duplicate" size="sm" title="Duplicar Contrato" onClick={(e) => handleDuplicate(e, contract.id)} />
                                        <ActionIconButton kind="delete" size="sm" title="Excluir Contrato" onClick={(e) => handleDelete(e, contract.id)} />
                                    </div>
                                </div>
                                <ContractStatusBadge status={contract.status} />
                            </div>

                            {/* §16/§6.2: sentence case — o `uppercase tracking-widest`
                                é o vocabulário "gritado" já removido de thead/badge/botão. */}
                            <div className="space-y-1 mb-4">
                                <p className="text-xs font-medium text-blue-600">{contract.number}</p>
                                <h3 className="text-base font-medium text-gray-900 tracking-tight leading-tight group-hover:text-blue-600 transition-colors">{contract.title}</h3>
                            </div>

                            <div className="space-y-3 mb-5 flex-1">
                                <div className="flex items-center gap-3 text-gray-500">
                                    <Building2 className="w-4 h-4 text-gray-400" />
                                    <span
                                        className="text-xs font-medium truncate"
                                        title={contract.project_id && !projectMap[contract.project_id] ? VINCULO_OBRA_INVALIDO : undefined}
                                    >
                                        {(contract.project_id && projectMap[contract.project_id]) || '—'}
                                    </span>
                                </div>
                                {(() => {
                                    const emp = (contract.empreendimento_id && empreendimentoById[contract.empreendimento_id])
                                        || (contract.project_id ? empreendimentoByProject[contract.project_id] : undefined);
                                    return emp && (
                                        <div className="flex items-center gap-3 text-gray-500">
                                            <Landmark className="w-4 h-4 text-gray-400" />
                                            <span className="text-xs font-medium truncate">{emp.name}</span>
                                        </div>
                                    );
                                })()}
                                <div className="flex items-center gap-3 text-gray-500">
                                    <Calendar className="w-4 h-4 text-gray-400" />
                                    <span className="text-xs font-medium">Vigência: {new Date(contract.start_date + 'T12:00:00').toLocaleDateString('pt-BR')} a {contract.end_date ? new Date(contract.end_date + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indeterminado'}</span>
                                </div>
                            </div>

                            <div className="pt-4 border-t border-gray-100 mt-auto">
                                <div className="flex justify-between items-end">
                                    <div>
                                        <p className="text-xs font-medium text-gray-400 mb-1">Valor atualizado</p>
                                        <p className="text-lg font-medium text-gray-900 tracking-tight">
                                            R$ {contract.current_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </p>
                                    </div>
                                    <div className="p-2.5 bg-gray-50 rounded-[6px] group-hover:bg-blue-600 group-hover:text-white transition-all duration-500">
                                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                /* §6.5 — rolagem própria + thead sticky: a lista de contratos cresce
                   sem teto. §6.1: nada de width/minWidth 100% no <table> junto com
                   table-layout:fixed (o navegador redistribuiria a sobra e arrastar
                   uma borda moveria a coluna vizinha errada). */
                <div className="overflow-auto max-h-[70vh]">
                        <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio, para a
                                    borda de "Ações" não andar a cada redimensionamento. */}
                                <col />
                                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                            </colgroup>
                            {/* thead em sentence case (§6.2) — escala compacta; uppercase={false} porque
                                SortableHeader força uppercase internamente por padrão. */}
                            <thead>
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                        const def = CONTRACT_COLUMN_HEADERS[key];
                                        if (!def) return null;
                                        const label = key === 'supplier' ? (direction === 'OUTGOING' ? 'Cliente' : 'Fornecedor') : def.label;
                                        return (
                                            <SortableHeader key={key} colKey={key} label={label} sortable={def.sortable !== false} uppercase={false}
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
                                    <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {entradas.map(e => {
                                    if (e.tipo === 'grupo') return (
                                        <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                            colSpan={tableColumns.orderedVisibleColumns.filter(k => k !== 'actions').length + 2}
                                            onAlternar={agrupamento.alternar} tituloTotal="Soma do valor atual dos contratos do grupo" />
                                    );
                                    const contract = e.item;
                                    return (
                                    <tr
                                        key={contract.id}
                                        className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                                        onClick={() => onViewDetails(contract.id)}
                                    >
                                        {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                            <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                {renderContractCell(key, contract, { direction, projectMap, supplierMap, clientMap, empreendimentoByProject, empreendimentoById, costCenterMap, planoContasMap })}
                                            </td>
                                        ))}
                                        {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                        <td aria-hidden="true" className="border-r border-gray-100"></td>
                                        <td className="px-6 py-2.5 text-right">
                                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                {/* Sem "Ver Detalhes" ao lado: abria a mesma página que o lápis (10/11/2026).
                                                    Ver o comentário da grade. */}
                                                <ActionIconButton kind="edit" title="Ajustar Contrato" onClick={(e) => { e.stopPropagation(); onViewDetails(contract.id); }} />
                                                <InlineDisclosureMenu
                                                    menuItems={[
                                                        { icon: <Copy className="w-[18px] h-[18px]" />, label: 'Duplicar Contrato', onClick: () => performDuplicate(contract.id) },
                                                    ]}
                                                    showDelete
                                                    onDelete={() => performDelete(contract.id)}
                                                />
                                            </div>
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
    );
};

export default SupplyChainContractList;
