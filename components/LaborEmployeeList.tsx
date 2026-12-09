import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useState, useMemo } from 'react';
import { Search, UserMinus, UserCheck, Building2, Briefcase, AlertCircle, Users, Wallet, Share2, MoveHorizontal } from 'lucide-react';
import { Employee, ContractType, EmployeeStatus, laborService } from '../services/laborService';
import LaborEmployeeSharing from './LaborEmployeeSharing';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { FilterFieldConfig, useAdvancedFilters, AdvancedFilterPanel, applyFilterRules } from './ui/FilterUtils';
import { formatMoney } from './ui/Format';
import { KpiCard } from './ui/KpiCard';
import ActionIconButton from './ui/ActionIconButton';
import { useConfirm } from './ui/confirm';
import { agruparLinhas, chavePorNome, chavePorRotulo, entradasDaPagina, type ChaveDeGrupo, type EntradaDaTela } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { casaBuscaColaborador } from '../utils/buscaColaborador';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';
import { useWritableOrganizations } from '../hooks/useOrgContext';

const LABOR_EMPLOYEE_COLUMNS: ColumnConfig[] = [
    { key: 'name', label: 'Colaborador', sortable: true },
    { key: 'document', label: 'Documento', sortable: true },
    { key: 'role', label: 'Função', sortable: true },
    { key: 'organization', label: 'Organização', sortable: true },
    { key: 'contract', label: 'Vínculo', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
    { key: 'salary', label: 'Salário Base', sortable: true },
    { key: 'cost', label: 'Custo/Dia', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

const DEFAULT_COL_WIDTHS: Record<string, number> = {
    name: 260, document: 150, role: 170, organization: 200, contract: 120, status: 112, salary: 160, cost: 160, actions: 190,
};

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX.
const LABOR_EMPLOYEE_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    name: { label: 'Colaborador', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    document: { label: 'Documento', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    role: { label: 'Função', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    organization: { label: 'Organização', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    contract: { label: 'Vínculo', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    salary: { label: 'Salário base', className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
    cost: { label: 'Custo/dia', className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
};

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de
// repetir um bloco condicional fixo por coluna.
function renderEmployeeCell(key: string, emp: Employee, ctx: { orgName: (id: string) => string }): React.ReactNode {
    switch (key) {
        case 'name':
            return (
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-400 to-indigo-600 flex items-center justify-center text-white font-semibold text-xs shrink-0">
                        {emp.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                            <p className="text-sm font-normal text-gray-700 truncate">{emp.name}</p>
                            {(emp.shared_orgs?.length ?? 0) > 0 && (
                                <span
                                    title={`Disponível em ${emp.shared_orgs!.length} organização${emp.shared_orgs!.length > 1 ? 'ões' : ''} adicional${emp.shared_orgs!.length > 1 ? 'is' : ''}`}
                                    className="flex items-center gap-0.5 text-violet-600 text-xs shrink-0"
                                >
                                    <Share2 className="w-3 h-3" />
                                    {emp.shared_orgs!.length}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            );
        case 'document':
            return <span className="text-sm font-normal text-gray-600">{emp.cpf || <span className="text-gray-300">—</span>}</span>;
        case 'role':
            return <span className="text-sm font-normal text-gray-600">{emp.role}</span>;
        case 'organization':
            return (
                <div className="flex items-center gap-1.5 min-w-[120px] text-sm font-normal text-gray-600">
                    <Building2 className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span className="truncate" title={ctx.orgName(emp.org_id)}>{ctx.orgName(emp.org_id)}</span>
                </div>
            );
        case 'contract':
            return (
                <span className={`text-sm font-normal ${CONTRACT_COLORS[emp.contract_type]}`}>
                    {CONTRACT_LABELS[emp.contract_type]}
                </span>
            );
        case 'status':
            return (
                <span className={`text-sm font-normal ${STATUS_COLORS[emp.status]}`}>
                    {STATUS_LABELS[emp.status]}
                </span>
            );
        case 'salary':
            return emp.base_salary > 0 ? (
                <span className="text-sm font-medium text-gray-800">{formatMoney(emp.base_salary)}</span>
            ) : (
                <span className="text-sm font-normal text-gray-400">—</span>
            );
        case 'cost':
            return (
                <span className="text-sm font-medium text-gray-800">
                    {(emp.daily_cost || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    {emp.hourly_cost > 0 && (
                        <span className="text-gray-400 font-normal"> / {(emp.hourly_cost || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/h</span>
                    )}
                </span>
            );
        default:
            return null;
    }
}

interface LaborEmployeeListProps {
    employees: Employee[];
    projects: any[];
    organizations?: any[];
    currentUserEmail?: string;
    onEdit: (emp: Employee) => void;
    onNew: () => void;
    onRefresh: () => void;
    isAllOrgsMode: boolean;
}

const CONTRACT_LABELS: Record<ContractType, string> = {
    CLT: 'CLT', PJ: 'PJ', DIARISTA: 'Diarista', EMPREITEIRO: 'Empreiteiro', ESTAGIARIO: 'Estágio'
};
// Texto simples colorido — sem pílula/fundo/uppercase (guia §8).
const CONTRACT_COLORS: Record<ContractType, string> = {
    CLT: 'text-blue-700',
    PJ: 'text-purple-700',
    DIARISTA: 'text-amber-700',
    EMPREITEIRO: 'text-orange-700',
    ESTAGIARIO: 'text-teal-700',
};
const STATUS_LABELS: Record<EmployeeStatus, string> = {
    ATIVO: 'Ativo', INATIVO: 'Inativo', AFASTADO: 'Afastado', DESLIGADO: 'Desligado',
};
const STATUS_COLORS: Record<EmployeeStatus, string> = {
    ATIVO: 'text-emerald-700',
    INATIVO: 'text-slate-500',
    AFASTADO: 'text-amber-700',
    DESLIGADO: 'text-red-600',
};

// F6.3 (rollout do Filtro Avançado — ver PLANO_MODULO_TABELAS.md). Complementa
// busca/status/vínculo já existentes, não os substitui.
const ADVANCED_FILTER_FIELDS: FilterFieldConfig[] = [
    { key: 'name', label: 'Colaborador', type: 'text' },
    { key: 'role', label: 'Função', type: 'text' },
    { key: 'contract', label: 'Vínculo', type: 'select', options: Object.entries(CONTRACT_LABELS).map(([value, label]) => ({ value, label })) },
    // Derivadas de STATUS_LABELS, como o Vínculo acima (§5.5) — sem cópia à mão.
    { key: 'status', label: 'Status', type: 'select', options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })) },
    { key: 'salary', label: 'Salário Base', type: 'number' },
    { key: 'cost', label: 'Custo/Dia', type: 'number' },
];

// "Agrupar" — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
type CampoAgrupar = 'funcao' | 'organizacao' | 'vinculo' | 'status';
const OPCOES_AGRUPAR: { value: CampoAgrupar; label: string }[] = [
    { value: 'funcao', label: 'Função' },
    { value: 'organizacao', label: 'Organização' },
    { value: 'vinculo', label: 'Vínculo' },
    { value: 'status', label: 'Status' },
];
// A célula de Organização mostra "Desconhecida" quando a org não está na lista —
// o grupo das linhas sem organização usa o mesmo texto.
const SEM_GRUPO: Record<CampoAgrupar, string> = { funcao: 'Sem função', organizacao: 'Desconhecida', vinculo: 'Sem vínculo', status: 'Sem status' };
function chaveDoGrupo(campo: CampoAgrupar, e: Employee, orgNome: (id: string) => string | undefined): ChaveDeGrupo {
    switch (campo) {
        case 'funcao': return chavePorNome(e.role);
        case 'organizacao': return chavePorNome(orgNome(e.org_id));
        case 'vinculo': return chavePorRotulo(e.contract_type, CONTRACT_LABELS);
        case 'status': return chavePorRotulo(e.status, STATUS_LABELS);
    }
}

function getAdvancedFilterValue(e: Employee, key: string): unknown {
    switch (key) {
        case 'name': return e.name ?? '';
        case 'role': return e.role ?? '';
        case 'contract': return e.contract_type;
        case 'status': return e.status;
        case 'salary': return e.base_salary ?? null;
        case 'cost': return e.daily_cost ?? null;
        default: return null;
    }
}

const LaborEmployeeList: React.FC<LaborEmployeeListProps> = ({ employees, organizations = [], currentUserEmail, onEdit, onNew, onRefresh, isAllOrgsMode }) => {
    // F2: filtros sobrevivem a navegação/reload.
    const [search, setSearch] = usePersistedState('laborEmployeeListFilters:search', '');
    const [filterStatus, setFilterStatus] = usePersistedState<EmployeeStatus | 'ALL'>('laborEmployeeListFilters:status', 'ATIVO');
    const [filterContract, setFilterContract] = usePersistedState<ContractType | 'ALL'>('laborEmployeeListFilters:contract', 'ALL');
    const [sortBy, setSortBy] = usePersistedState<'name' | 'cost'>('laborEmployeeListFilters:sortBy', 'name');
    const [sortDir, setSortDir] = usePersistedState<'asc' | 'desc'>('laborEmployeeListFilters:sortDir', 'asc');
    const [sharingEmployee, setSharingEmployee] = useState<Employee | null>(null);
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const tableColumns = useTableColumns(LABOR_EMPLOYEE_COLUMNS, 'laborEmployeeListColumns');
    const advancedFilters = useAdvancedFilters(ADVANCED_FILTER_FIELDS, 'laborEmployeeListFilters:advanced');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'laborEmployeeListColWidths');
    const agrupamento = useAgrupamento<CampoAgrupar>('laborEmployeeListFilters:groupBy');
    const confirm = useConfirm();

    // Largura total = soma exata das colunas visíveis (nunca w-full — ver §6.1 do guia de UI).
    const tableTotalWidth =
        (tableColumns.visibleColumns.includes('name') ? cols.getWidth('name') : 0) +
        (tableColumns.visibleColumns.includes('document') ? cols.getWidth('document') : 0) +
        (tableColumns.visibleColumns.includes('role') ? cols.getWidth('role') : 0) +
        (organizations.length > 1 && tableColumns.visibleColumns.includes('organization') ? cols.getWidth('organization') : 0) +
        (tableColumns.visibleColumns.includes('contract') ? cols.getWidth('contract') : 0) +
        (tableColumns.visibleColumns.includes('status') ? cols.getWidth('status') : 0) +
        (tableColumns.visibleColumns.includes('salary') ? cols.getWidth('salary') : 0) +
        (tableColumns.visibleColumns.includes('cost') ? cols.getWidth('cost') : 0) +
        cols.getWidth('actions');

    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    const orgName = (id: string) => organizations.find(o => o.id === id)?.name || 'Desconhecida';

    // Colaborador disponibilizado por outra organização (employee_org_shares) aparece aqui, mas
    // só membro da org DONA o altera — a RLS de employees recusa o resto (0 linhas, sem erro).
    const orgsGravaveis = useWritableOrganizations();
    const idsGravaveis = useMemo(() => new Set(orgsGravaveis.map(o => o.id)), [orgsGravaveis]);
    const motivoSoLeitura = (emp: Employee): string | null => idsGravaveis.has(emp.org_id)
        ? null
        : `Disponibilizado por ${orgName(emp.org_id)}: só quem é membro de ${orgName(emp.org_id)} altera este colaborador`;

    const filtered = useMemo(() => applyFilterRules(
        employees
            .filter(e => filterStatus === 'ALL' || e.status === filterStatus)
            .filter(e => filterContract === 'ALL' || e.contract_type === filterContract)
            .filter(e => casaBuscaColaborador(e, search)),
        advancedFilters.rules, ADVANCED_FILTER_FIELDS, getAdvancedFilterValue,
    )
        .sort((a, b) => {
            // tableColumns sort takes priority over legacy sort dropdowns
            if (tableColumns.sortColumn) {
                const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
                switch (tableColumns.sortColumn) {
                    case 'name': return dir * a.name.localeCompare(b.name);
                    case 'document': return dir * (a.cpf || '').localeCompare(b.cpf || '');
                    case 'role': return dir * a.role.localeCompare(b.role);
                    case 'organization': return dir * orgName(a.org_id).localeCompare(orgName(b.org_id));
                    case 'contract': return dir * a.contract_type.localeCompare(b.contract_type);
                    case 'status': return dir * a.status.localeCompare(b.status);
                    case 'salary': return dir * ((a.base_salary || 0) - (b.base_salary || 0));
                    case 'cost': return dir * ((a.daily_cost || 0) - (b.daily_cost || 0));
                    default: return 0;
                }
            }
            let cmp = 0;
            if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
            else cmp = (a.daily_cost || 0) - (b.daily_cost || 0);
            return sortDir === 'asc' ? cmp : -cmp;
        }), [employees, organizations, filterStatus, filterContract, search, advancedFilters.rules, sortBy, sortDir, tableColumns.sortColumn, tableColumns.sortDirection]);

    // "Agrupar" (§6.12). Organização só é opção quando a coluna aparece (mais de uma org).
    const opcoesAgrupar = organizations.length > 1 ? OPCOES_AGRUPAR : OPCOES_AGRUPAR.filter(o => o.value !== 'organizacao');
    const groupBy = agrupamento.campo === 'organizacao' && organizations.length <= 1 ? 'none' : agrupamento.campo;
    const agrupando = groupBy !== 'none';
    const grupos = useMemo(() => (groupBy === 'none' ? [] : agruparLinhas(filtered, {
        chave: e => chaveDoGrupo(groupBy, e, id => organizations.find(o => o.id === id)?.name),
        semRotulo: SEM_GRUPO[groupBy],
        valor: e => e.base_salary,
        ordem: groupBy === 'status' ? Object.keys(STATUS_LABELS) : 'aparicao',
        direcao: agrupamento.direcao,
    })), [filtered, groupBy, organizations, agrupamento.direcao]);
    const entradas: EntradaDaTela<Employee>[] = useMemo(
        () => (agrupando ? entradasDaPagina(grupos, agrupamento.recolhidos) : filtered.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupando, grupos, agrupamento.recolhidos, filtered],
    );
    // Todas as células de uma linha: colunas de dado + espaçador (§6.1.1) + Ações.
    const totalColunas = tableColumns.orderedVisibleColumns
        .filter(key => key !== 'actions' && (key !== 'organization' || organizations.length > 1)).length
        + 1 + (tableColumns.visibleColumns.includes('actions') ? 1 : 0);

    const handleToggleStatus = async (emp: Employee) => {
        try {
            const newStatus: EmployeeStatus = emp.status === 'ATIVO' ? 'INATIVO' : 'ATIVO';
            await laborService.updateEmployee(emp.id, { status: newStatus });
            onRefresh();
            notify(newStatus === 'ATIVO' ? 'Colaborador reativado.' : 'Colaborador inativado.');
        } catch (err) {
            notify('Erro ao alterar status do colaborador.', 'error');
        }
    };

    const handleDeleteEmployee = async (emp: Employee) => {
        const ok = await confirm({
            title: 'Excluir colaborador?',
            message: `Deseja realmente excluir permanentemente "${emp.name}"? Esta ação não pode ser desfeita e pode falhar se houver registros vinculados.`,
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        try {
            await laborService.removeEmployee(emp.id);
            onRefresh();
            notify('Colaborador excluído.');
        } catch (err: any) {
            console.error('Erro ao excluir colaborador:', err);
            if (err.code === '23503') {
                notify('Não é possível excluir: existem registros vinculados (pontos, alocações, etc). Considere inativar.', 'error');
            } else {
                notify('Erro ao excluir colaborador: ' + (err.message || 'Tente novamente'), 'error');
            }
        }
    };

    const activeCount = employees.filter(e => e.status === 'ATIVO').length;
    const totalDailyCost = employees.filter(e => e.status === 'ATIVO').reduce((s, e) => s + (e.daily_cost || 0), 0);
    const contractCounts = employees.reduce((acc, e) => { acc[e.contract_type] = (acc[e.contract_type] || 0) + 1; return acc; }, {} as Record<string, number>);
    const topContract = Object.entries(contractCounts).sort((a, b) => b[1] - a[1])[0];

    return (
        <div className="space-y-6">
            {/* 1. Título */}
            <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Colaboradores</h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">Cadastro, vínculos e custos da equipe própria.</p>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                <KpiCard label="Colaboradores" value={`${employees.length}`} sub={`${activeCount} ativos`} icon={<Users className="w-5 h-5" />} color="indigo" />
                <KpiCard label="Ativos" value={`${activeCount}`} icon={<UserCheck className="w-5 h-5" />} color="emerald" />
                <KpiCard label="Custo Diário (Ativos)" value={formatMoney(totalDailyCost)} icon={<Wallet className="w-5 h-5" />} color="rose" />
                <KpiCard label="Vínculo Predominante" value={topContract ? CONTRACT_LABELS[topContract[0] as ContractType] : '—'} sub={topContract ? `${topContract[1]} colaboradores` : undefined} icon={<Briefcase className="w-5 h-5" />} color="blue" />
            </div>

            {/* Toolbar acoplada à tabela (§5.2) */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-2 border-b border-gray-100 bg-white">
                    <div className="flex flex-col md:flex-row gap-2.5 items-center md:flex-nowrap">
                        <div className="relative flex-1 w-full">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                placeholder="Buscar colaborador..."
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <select
                                value={filterStatus}
                                onChange={e => setFilterStatus(e.target.value as any)}
                                className="h-9 px-3 rounded-[6px] text-sm font-medium bg-white text-gray-600 outline-none border border-gray-300 enabled:hover:border-gray-400"
                            >
                                <option value="ATIVO">Ativo</option>
                                <option value="INATIVO">Inativo</option>
                                <option value="AFASTADO">Afastado</option>
                                <option value="ALL">Todos</option>
                            </select>
                            <select
                                value={filterContract}
                                onChange={e => setFilterContract(e.target.value as any)}
                                className="h-9 px-3 rounded-[6px] text-sm font-medium bg-white text-gray-600 outline-none border border-gray-300 enabled:hover:border-gray-400"
                            >
                                <option value="ALL">Todos os vínculos</option>
                                {Object.entries(CONTRACT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                        </div>

                        <div className="flex items-center h-9 shrink-0">
                            <AdvancedFilterPanel fields={ADVANCED_FILTER_FIELDS} state={advancedFilters} />
                        </div>

                        {/* Agrupar — guia de UI §6.12 */}
                        <AgruparControles
                            opcoes={opcoesAgrupar}
                            campo={groupBy}
                            onCampo={agrupamento.setCampo}
                            direcao={agrupamento.direcao}
                            onDirecao={agrupamento.setDirecao}
                            chavesDosGrupos={grupos.map(g => g.key)}
                            algumRecolhido={agrupamento.recolhidos.size > 0}
                            onAlternarTodos={agrupamento.alternarTodos}
                            title="Agrupar os colaboradores"
                        />

                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={LABOR_EMPLOYEE_COLUMNS.filter(c => c.key !== 'organization' || organizations.length > 1)}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                            />
                            {/* Autofit sob comando explícito — nunca automático (§6.1.2 do guia de UI) */}
                            <button
                                onClick={() => cols.autoFit()}
                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                        </div>

                        <button
                            onClick={() => {
                                if (isAllOrgsMode) {
                                    alert('Para cadastrar um novo colaborador, selecione uma organização específica no filtro acima.');
                                    return;
                                }
                                onNew();
                            }}
                            className={`flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] transition-all active:scale-95 shrink-0
                                ${isAllOrgsMode ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}
                            title={isAllOrgsMode ? 'Selecione uma organização para cadastrar' : ''}
                        >
                            <Users className="w-[15px] h-[15px]" />
                            Novo colaborador
                        </button>
                    </div>
                </div>

                {/* Tabela */}
                <div className="overflow-auto max-h-[70vh]">
                    <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                        <colgroup>
                            {tableColumns.orderedVisibleColumns
                                .filter(key => key !== 'actions' && (key !== 'organization' || organizations.length > 1))
                                .map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                            {/* espaçador — absorve a folga ANTES de "Ações" (§6.1.1 do guia de UI) */}
                            <col />
                            <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                        </colgroup>
                        <thead>
                            <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                {tableColumns.orderedVisibleColumns
                                    .filter(key => key !== 'organization' || organizations.length > 1)
                                    .map(key => {
                                        const def = LABOR_EMPLOYEE_COLUMN_HEADERS[key];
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
                                    <th className="px-6 py-2 text-right text-sm font-semibold text-gray-500 relative overflow-hidden">
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                            {filtered.length === 0 && (
                                <tr>
                                    <td colSpan={tableColumns.visibleColumns.length + 1} className="px-6 py-16 text-center text-gray-400">
                                        <div className="flex flex-col items-center gap-2">
                                            <Briefcase className="w-12 h-12 text-gray-300 mb-2" />
                                            <h3 className="text-lg font-bold text-gray-900">Nenhum colaborador encontrado</h3>
                                            <p className="text-sm text-gray-500">Cadastre o primeiro colaborador usando o botão "Novo Colaborador".</p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                            {entradas.map(e => {
                                if (e.tipo === 'grupo') return (
                                    <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                        colSpan={totalColunas} onAlternar={agrupamento.alternar} tituloTotal="Soma do salário base dos colaboradores do grupo" />
                                );
                                const emp = e.item;
                                return (
                                <tr key={emp.id} className="hover:bg-blue-50/50 transition-colors group">
                                    {tableColumns.orderedVisibleColumns
                                        .filter(key => key !== 'actions' && (key !== 'organization' || organizations.length > 1))
                                        .map(key => (
                                            <td key={key} className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 ${key === 'salary' || key === 'cost' ? 'text-right' : ''}`}>
                                                {renderEmployeeCell(key, emp, { orgName })}
                                            </td>
                                        ))}
                                    {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                                    {tableColumns.visibleColumns.includes('actions') && (() => {
                                        // Botão desligado não recebe o mouse: o motivo vai no invólucro.
                                        const motivo = motivoSoLeitura(emp) ?? undefined;
                                        return (
                                        <td className="px-6 py-2.5 text-right">
                                            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                <span className="inline-flex" title={motivo}>
                                                    <ActionIconButton kind="edit" disabled={!!motivo} onClick={() => onEdit(emp)} />
                                                </span>
                                                {organizations.length > 1 && (
                                                    <span className="inline-flex" title={motivo}>
                                                        <ActionIconButton
                                                            kind="share"
                                                            title="Disponibilizar para outras organizações"
                                                            tone={(emp.shared_orgs?.length ?? 0) > 0 ? 'attention' : 'neutral'}
                                                            disabled={!!motivo}
                                                            onClick={() => setSharingEmployee(emp)}
                                                        />
                                                    </span>
                                                )}
                                                <span className="inline-flex" title={motivo}>
                                                    <ActionIconButton
                                                        kind={emp.status === 'ATIVO' ? 'delete' : 'view'}
                                                        icon={emp.status === 'ATIVO' ? <UserMinus className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                                                        title={emp.status === 'ATIVO' ? 'Inativar' : 'Reativar'}
                                                        tone={emp.status === 'ATIVO' ? 'danger' : 'neutral'}
                                                        disabled={!!motivo}
                                                        onClick={() => handleToggleStatus(emp)}
                                                    />
                                                </span>
                                                <span className="inline-flex" title={motivo}>
                                                    <ActionIconButton kind="delete" title="Excluir permanentemente" disabled={!!motivo} onClick={() => handleDeleteEmployee(emp)} />
                                                </span>
                                            </div>
                                        </td>
                                        );
                                    })()}
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {filtered.length > 0 && (
                    <div className="px-6 py-2.5 bg-gray-50 border-t border-gray-100 text-xs text-gray-400 font-medium flex items-center justify-between">
                        <span>{filtered.length} colaborador{filtered.length !== 1 ? 'es' : ''}</span>
                        <span className="flex items-center gap-1">
                            <Building2 className="w-3 h-3" />
                            {activeCount} ativos
                        </span>
                    </div>
                )}
            </div>

            {sharingEmployee && (
                <LaborEmployeeSharing
                    employee={sharingEmployee}
                    organizations={organizations}
                    currentUserEmail={currentUserEmail}
                    onClose={() => setSharingEmployee(null)}
                    onSaved={() => { setSharingEmployee(null); onRefresh(); }}
                />
            )}

            {/* Toast */}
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

export default LaborEmployeeList;
