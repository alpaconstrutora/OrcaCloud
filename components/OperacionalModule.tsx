import React, { useState, useEffect } from 'react'
import { moverEntreAbas } from './ui/abasPeloTeclado';
import { isObra } from '../utils/projectClassification'
import {
  ClipboardList, LayoutDashboard, BookOpen,
  ChevronRight, ChevronLeft, Building2, Loader2,
  Kanban, Library, FolderCog, Search, MoveHorizontal,
} from 'lucide-react'
import { ColumnConfig, useTableColumns, useResizableColumns, ColumnConfigButton, SortableHeader, usePersistedState } from './ui/TableUtils'
import { KpiCard } from './ui/KpiCard'
import OperacionalList from './OperacionalList'
import OperacionalDetail, { type AbaDaOE } from './OperacionalDetail'
import OperacionalForm from './OperacionalForm'
import OperacionalDashboard from './OperacionalDashboard'
import OperacionalDiary from './OperacionalDiary'
import OperacionalKanban from './OperacionalKanban'
import OperacionalTemplateManager from './OperacionalTemplateManager'
import ProjectList from './ProjectList'
import { supabase } from '../lib/supabase'
import { workOrderService } from '../services/workOrderService'
import { useStore } from '../store/useStore'
import { BudgetEntry, ProjectSettings } from '../types'

type OpsView = 'list' | 'detail' | 'form' | 'dashboard' | 'diary' | 'kanban' | 'templates'
// Tela pré-seleção de obra: escolher uma obra p/ operar, ou gerenciar (CRUD) as obras.
type PreOpsView = 'select' | 'manage'

interface Props {
  activeOrganizationId?: string
  projectId?: string | null
  // Objetos reais de projeto (AppRouter passa `typedProjects`) — o seletor de obra
  // lê código/cliente/local/status de `settings`, por isso o tipo não é só {id,name}.
  projects?: ObraRow[]
  activeSection?: string
  onChangeView?: (view: string) => void
  // ── Gestão de Projetos (CRUD de Obras) — mesmo contrato usado por ProjectList/AppRouter ──
  organizations?: { id: string; name: string }[]
  isProjectsLoading?: boolean
  onLoadProject?: (id: string, targetView?: string | null) => Promise<void> | void
  onEditProject?: (id: string) => Promise<void> | void
  onNewProject?: (classification?: 'OBRA' | 'ORCAMENTO' | 'PLANEJAMENTO' | 'DIARIO') => void
  onDuplicateProject?: (id: string) => Promise<void> | void
  onImportProject?: (data: { name: string; budget: BudgetEntry[]; settings?: Partial<ProjectSettings> }) => Promise<void> | void
  onExportProject?: (id: string) => Promise<void> | void
}

// ── Tab bar ──────────────────────────────────────────────────────────────────
// Aba canônica do ui_ux_guia_unificado.md §19.1: h-7 sobre trilho bg-gray-50,
// ativa = bg-white text-blue-600 shadow-sm (não o azul sólido do §17, que é ação),
// inativa = text-gray-700 (text-gray-400 reprova contraste AA em rótulo de texto).
const TabBtn: React.FC<{
  active: boolean
  icon: React.ElementType
  label: string
  onClick: () => void
}> = ({ active, icon: Icon, label, onClick }) => (
  <button
    type="button"
    role="tab"
    aria-selected={active}
    tabIndex={active ? 0 : -1}
    onClick={onClick}
    className={`flex items-center gap-1.5 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-2 focus-visible:ring-blue-500
      ${active
        ? 'bg-white text-blue-600 shadow-sm'
        : 'text-gray-700 hover:text-gray-900'}`}
  >
    <Icon className="w-3.5 h-3.5" />
    {label}
  </button>
)

// §19.1/§20 — a aba ativa troca o conteúdo inteiro, então título e subtítulo
// mudam junto com ela (senão o <h1> mente sobre o que está na tela).
const VIEW_HEADERS: Record<OpsView, { title: string; subtitle: string }> = {
  list:      { title: 'Ordens de Execução', subtitle: 'Ordens da obra, com prazo, avanço e custo realizado' },
  detail:    { title: 'Ordem de Execução',  subtitle: 'Apontamentos, checklists, evidências e não conformidades' },
  form:      { title: 'Ordem de Execução',  subtitle: 'Dados da ordem, equipe, prazos e vínculo com o orçamento' },
  kanban:    { title: 'Kanban de Execução', subtitle: 'Ordens por status, arrastando entre as etapas do fluxo' },
  dashboard: { title: 'Dashboard Operacional', subtitle: 'Indicadores de prazo, avanço e desvio de custo da obra' },
  diary:     { title: 'Diário de Obra',     subtitle: 'Registro diário de clima, efetivo e ocorrências' },
  templates: { title: 'Templates',          subtitle: 'Modelos de ordem e de checklist reutilizáveis' },
}

// ── Project selector ─────────────────────────────────────────────────────────
type ObraRow = {
  id: string
  name: string
  settings?: {
    organizationId?: string
    code?: string
    client?: string
    obraPropria?: boolean
    location?: string
    city?: string
    state?: string
    obraStatus?: string
  }
}

const OBRA_COLUMNS: ColumnConfig[] = [
  { key: 'code', label: 'Código', sortable: true },
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'client', label: 'Cliente', sortable: true },
  { key: 'location', label: 'Local', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
]
// Soma das colunas de dado (1020) + Ações (90) ≈ o container útil do app
// (~1130px em 1440), então a tabela nasce preenchendo a largura em vez de
// terminar no meio da tela. O espaçador da §6.1.1 absorve o resto.
const OBRA_COL_WIDTHS: Record<string, number> = {
  code: 110, name: 320, client: 220, location: 220, status: 150, actions: 90,
}

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta). 'actions' é
// estrutural (fixo, fora do drag) e não entra aqui.
const OBRA_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
  code:     { label: 'Código',  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  name:     { label: 'Nome',    className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  client:   { label: 'Cliente', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  location: { label: 'Local',   className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  status:   { label: 'Status',  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
}

// Cor por status de obra — §8: cor de texto, sem pílula/fundo/uppercase.
const OBRA_STATUS_COLOR: Record<string, string> = {
  'Não Iniciado': 'text-slate-500',
  'Em andamento': 'text-blue-600',
  'Paralisada':   'text-amber-600',
  'Concluída':    'text-emerald-600',
}

function obraLocal(p: ObraRow): string {
  const s = p.settings
  const cidadeUf = [s?.city, s?.state].filter(Boolean).join(' / ')
  return cidadeUf || s?.location || ''
}

function obraCliente(p: ObraRow): string {
  if (p.settings?.obraPropria) return 'Obra própria'
  return p.settings?.client ?? ''
}

// Valor único por coluna — usado tanto pela ordenação quanto pela célula, para
// que ordenar por "Local" ordene exatamente pelo texto que a tela mostra.
function obraValue(key: string, p: ObraRow): string {
  switch (key) {
    case 'code': return p.settings?.code ?? ''
    case 'name': return p.name
    case 'client': return obraCliente(p)
    case 'location': return obraLocal(p)
    case 'status': return p.settings?.obraStatus ?? ''
    default: return ''
  }
}

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `tableColumns.orderedVisibleColumns` em vez de uma sequência fixa.
function renderObraCell(key: string, p: ObraRow): React.ReactNode {
  const valor = obraValue(key, p)
  switch (key) {
    case 'name':
      return (
        <div className="flex items-center gap-2.5 min-w-0">
          <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
          {/* §6.1.2 — truncate só recorta em elemento block; title devolve o texto inteiro */}
          <span className="block truncate" title={p.name}>{p.name}</span>
        </div>
      )
    case 'status':
      return valor
        ? <span className={`text-sm font-normal ${OBRA_STATUS_COLOR[valor] ?? 'text-gray-600'}`}>{valor}</span>
        : <span className="text-gray-300">—</span>
    default:
      return valor
        ? <span className="block truncate" title={valor}>{valor}</span>
        : <span className="text-gray-300">—</span>
  }
}

const ProjectSelector: React.FC<{
  projects: ObraRow[]
  selectedId: string | null
  orgId?: string
  onSelect: (id: string) => void
}> = ({ projects, selectedId, orgId, onSelect }) => {
  const [search, setSearch] = usePersistedState<string>('operacional:obraSelectorSearch', '')
  const tableColumns = useTableColumns(OBRA_COLUMNS, 'operacionalObraSelectorColumns')
  // Chave v2: o conjunto de colunas mudou (era só Nome/Ações), então largura
  // persistida da versão antiga não descreve mais esta tabela.
  const cols = useResizableColumns(OBRA_COL_WIDTHS, 'operacionalObraSelectorColWidths:v2')

  const filtered = orgId
    ? projects.filter(p => p.settings?.organizationId === orgId)
    : projects

  const obras = filtered.filter(p => {
    const s = (p as { settings?: { classification?: string; isSystemProject?: boolean; standard?: string; location?: string } }).settings
    // Projeto de sistema já sai no store — utils/systemProjects.ts
    return isObra({ settings: s })
      && s?.standard !== 'Vendas'
      && s?.location !== 'Sistema'
  })

  if (!obras.length) {
    return (
      <div className="text-center py-12 bg-white rounded-[10px] shadow-sm border border-gray-100">
        <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma obra encontrada</h3>
        <p className="text-sm text-gray-500">Crie uma obra em Engenharia → Obras.</p>
      </div>
    )
  }

  const term = search.trim().toLowerCase()
  const searchedObras = !term
    ? obras
    : obras.filter(p => OBRA_COLUMNS.some(c => c.key !== 'actions' && obraValue(c.key, p).toLowerCase().includes(term)))
  const sortCol = tableColumns.sortColumn
  const sortedObras = sortCol && sortCol !== 'actions'
    ? [...searchedObras].sort((a, b) =>
        obraValue(sortCol, a).localeCompare(obraValue(sortCol, b)) * (tableColumns.sortDirection === 'asc' ? 1 : -1))
    : searchedObras

  const tableWidth = tableColumns.orderedVisibleColumns.reduce((s, key) => s + cols.getWidth(key), 0)

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-3">
        <KpiCard label="Obras disponíveis" value={obras.length} icon={<Building2 className="w-5 h-5" />} color="blue" />
      </div>

      {/* §5.2 — toolbar e tabela dividem UM card: moldura só no pai, e a única
          linha entre eles é o border-b da toolbar. */}
      <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-2 border-b border-gray-100 bg-white">
          <div className="flex flex-wrap gap-2.5 items-center">
            <div className="relative flex-[1_1_16rem] min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, código, cliente ou local..."
                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
              />
            </div>
            <div className="flex items-center h-9 px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
              <ColumnConfigButton
                columns={OBRA_COLUMNS.filter(c => c.key !== 'actions')}
                visibleColumns={tableColumns.visibleColumns}
                showColumnConfig={tableColumns.showColumnConfig}
                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                onToggleColumn={tableColumns.toggleColumn}
                onReset={tableColumns.resetColumns}
              />
              {/* §6.1.2 — auto-ajuste sob comando explícito */}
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

        {sortedObras.length === 0 ? (
          /* dentro do card acoplado o empty state não repete moldura (§12) */
          <div className="text-center py-12">
            <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma obra encontrada</h3>
            <p className="text-sm text-gray-500">Tente ajustar sua busca.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableWidth, minWidth: '100%' }}>
              <colgroup>
                {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                  <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                ))}
                <col />
                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
              </colgroup>
              <thead>
                <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                  {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                    const def = OBRA_COLUMN_HEADERS[key]
                    if (!def) return null
                    return (
                      <SortableHeader key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                        sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection}
                        onSort={tableColumns.handleColumnSort}
                        onMoveColumn={tableColumns.moveColumn}
                        className={def.className}>
                        <cols.ResizeHandle colKey={key} />
                      </SortableHeader>
                    )
                  })}
                  <th aria-hidden="true" className="border-r border-gray-100" />
                  {tableColumns.visibleColumns.includes('actions') && (
                    <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
                      Ações
                      <cols.ResizeHandle colKey="actions" />
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sortedObras.map(p => (
                  <tr key={p.id} onClick={() => onSelect(p.id)} className={`hover:bg-blue-50/50 transition-colors cursor-pointer ${selectedId === p.id ? 'bg-blue-50/60' : ''}`}>
                    {tableColumns.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                      <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">
                        {renderObraCell(key, p)}
                      </td>
                    ))}
                    {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                    {tableColumns.visibleColumns.includes('actions') && (
                      // §9.1 — a linha já seleciona a obra (ação dominante); a coluna
                      // guarda só o indicador de "abre aqui", sem duplicar como botão.
                      <td className="px-6 py-2.5 text-right">
                        <ChevronRight className="w-4 h-4 text-blue-400 ml-auto" />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Main module ──────────────────────────────────────────────────────────────
// Helper: verifica se um projeto é uma Obra operacional
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isObraProject(proj: any): boolean {
  const s = proj?.settings
  return (
    isObra(proj) &&
    !s?.isSystemProject &&
    s?.standard !== 'Vendas' &&
    s?.location !== 'Sistema'
  )
}

const OperacionalModule: React.FC<Props> = ({
  activeOrganizationId,
  projectId: propProjectId,
  projects = [],
  activeSection,
  onChangeView,
  organizations = [],
  isProjectsLoading = false,
  onLoadProject,
  onEditProject,
  onNewProject,
  onDuplicateProject,
  onImportProject,
  onExportProject,
}) => {
  const [view, setView] = useState<OpsView>('list')
  const [preView, setPreView] = useState<PreOpsView>('select')

  // Só usar propProjectId se o projeto for uma OBRA — evita mostrar lista
  // vazia quando o usuário chega aqui com um projeto ORÇAMENTO/PLANEJAMENTO ativo.
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    if (!propProjectId) return null
    const proj = projects.find(p => p.id === propProjectId)
    return isObraProject(proj) ? propProjectId : null
  })

  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null)
  /** Aba em que a tela da OE abre (o Kanban abre em "inspecao" ao soltar em Aprovada/Reprovada). */
  const [abaDaOE, setAbaDaOE] = useState<AbaDaOE | undefined>(undefined)
  const [editingWorkOrderId, setEditingWorkOrderId] = useState<string | null>(null)
  const [orgId, setOrgId] = useState<string | null>(activeOrganizationId ?? null)

  /**
   * Deep-link da Qualidade (aba "Não conformidades", fase 3a): a NC de OE só se trata na OE. O foco
   * `QUALIDADE_NC` traz o id da OE; abre a obra dela e a OE na aba "ncs" — e limpa o foco (uma vez).
   * A obra vem da própria OE (a RLS dela decide se o usuário a vê), não do seletor de obra.
   */
  const viewFocus = useStore(s => s.viewFocus)
  const setViewFocus = useStore(s => s.setViewFocus)
  // Montado: limpar o foco re-renderiza (e re-roda o efeito) antes da OE chegar — a resposta não
  // pode ser descartada por isso, só pela saída da tela.
  const montado = React.useRef(true)
  useEffect(() => { montado.current = true; return () => { montado.current = false } }, [])
  useEffect(() => {
    if (viewFocus?.source !== 'QUALIDADE_NC' || !viewFocus.ref) return
    const oe = viewFocus.ref
    setViewFocus(null)
    workOrderService.getById(oe)
      .then(wo => {
        if (!montado.current || !wo?.project_id) return
        setSelectedProjectId(wo.project_id)
        setSelectedWorkOrderId(oe)
        setAbaDaOE('ncs')
        setView('detail')
      })
      .catch(e => console.error('[Controle Operacional] OE da não conformidade não abriu:', e))
  }, [viewFocus, setViewFocus])

  // Sincronizar seção ativa com a view
  useEffect(() => {
    if (activeSection === 'operacional-dashboard') setView('dashboard')
    else if (activeSection === 'operacional-diary') setView('diary')
    else setView('list')
  }, [activeSection])

  // Resolver orgId a partir do projeto selecionado (sempre via settings.organizationId)
  useEffect(() => {
    if (selectedProjectId) {
      const proj = projects.find(p => p.id === selectedProjectId)
      const projOrgId = proj?.settings?.organizationId
      // Preferir o orgId do projeto; cair para activeOrganizationId como fallback
      setOrgId(projOrgId ?? activeOrganizationId ?? null)
    } else {
      setOrgId(activeOrganizationId ?? null)
    }
  }, [selectedProjectId, activeOrganizationId, projects])

  // ── Sem projeto selecionado: mostrar seletor OU gestão de projetos ────────
  if (!selectedProjectId) {
    const canManageProjects = !!(onNewProject && onEditProject && onDuplicateProject && onImportProject && onExportProject)
    const headerCopy = preView === 'manage'
      ? { title: 'Gestão de Projetos', subtitle: 'Cadastre, edite e organize as obras do Controle Operacional' }
      : { title: 'Controle Operacional', subtitle: 'Selecione a obra para acessar ordens de execução, apontamentos e diário' }

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tight">{headerCopy.title}</h1>
            <p className="text-slate-400 text-sm mt-1 font-medium">{headerCopy.subtitle}</p>
          </div>
        </div>

        {/* Toolbar de abas — anatomia canônica ui_ux_guia_unificado.md §19.1 */}
        {canManageProjects && (
          <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
            <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
              <button type="button" role="tab" aria-selected={preView === 'select'} tabIndex={preView === 'select' ? 0 : -1}
                onClick={() => setPreView('select')}
                className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                  preView === 'select' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Selecionar Obra
              </button>
              <button type="button" role="tab" aria-selected={preView === 'manage'} tabIndex={preView === 'manage' ? 0 : -1}
                onClick={() => setPreView('manage')}
                className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                  preView === 'manage' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                }`}
              >
                <FolderCog className="w-3.5 h-3.5" />
                Gestão de Projetos
              </button>
            </div>
          </div>
        )}

        {preView === 'manage' && canManageProjects ? (
          <ProjectList
            projects={projects}
            organizationId={activeOrganizationId}
            organizations={organizations}
            classificationFilter="OBRA"
            isExternalLoading={isProjectsLoading}
            onLoadProject={onLoadProject!}
            onEditProject={onEditProject!}
            onNewProject={onNewProject!}
            onDuplicateProject={onDuplicateProject!}
            onImportProject={onImportProject!}
            onExportProject={onExportProject!}
          />
        ) : (
          <ProjectSelector
            projects={projects}
            selectedId={selectedProjectId}
            orgId={activeOrganizationId}
            onSelect={setSelectedProjectId}
          />
        )}
      </div>
    )
  }

  const projectName = projects.find(p => p.id === selectedProjectId)?.name ?? 'Obra'

  // ── Header ────────────────────────────────────────────────────────────────
  const viewHeader = VIEW_HEADERS[view]
  const header = (
    <>
      {/* §20 — <h1> solto (sem card/hero), subtítulo mt-1.5; §23 — um único salto
          de volta é botão "Voltar", não trilha de migalhas. */}
      <div>
        <button
          onClick={() => setSelectedProjectId(null)}
          className="flex items-center gap-1 text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors mb-1.5"
        >
          <ChevronLeft className="w-4 h-4" />
          Obras
        </button>
        <h1 className="text-3xl font-black text-gray-900 tracking-tight">{viewHeader.title}</h1>
        <p className="text-gray-400 text-sm mt-1.5 font-medium">{projectName} · {viewHeader.subtitle}</p>
      </div>

      {/* Toolbar de abas — anatomia canônica §19.1; mb-3 pelo ritmo do §20.1 */}
      <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
        <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
        <TabBtn
          active={view === 'list' || view === 'detail' || view === 'form'}
          icon={ClipboardList}
          label="OEs"
          onClick={() => { setView('list'); setSelectedWorkOrderId(null) }}
        />
        <TabBtn
          active={view === 'kanban'}
          icon={Kanban}
          label="Kanban"
          onClick={() => { setView('kanban'); setSelectedWorkOrderId(null) }}
        />
        <TabBtn
          active={view === 'dashboard'}
          icon={LayoutDashboard}
          label="Dashboard"
          onClick={() => setView('dashboard')}
        />
        <TabBtn
          active={view === 'diary'}
          icon={BookOpen}
          label="Diário"
          onClick={() => setView('diary')}
        />
        <TabBtn
          active={view === 'templates'}
          icon={Library}
          label="Templates"
          onClick={() => setView('templates')}
        />
        </div>
      </div>
    </>
  )

  // ── Roteamento interno ────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {header}

      {(view === 'list') && (
        <OperacionalList
          projectId={selectedProjectId}
          orgId={orgId ?? ''}
          onViewDetail={(id) => { setSelectedWorkOrderId(id); setAbaDaOE(undefined); setView('detail') }}
          onCreateNew={() => { setEditingWorkOrderId(null); setView('form') }}
          onEdit={(id) => { setEditingWorkOrderId(id); setView('form') }}
        />
      )}

      {view === 'kanban' && (
        <OperacionalKanban
          projectId={selectedProjectId}
          orgId={orgId ?? ''}
          onViewDetail={(id, aba) => { setSelectedWorkOrderId(id); setAbaDaOE(aba); setView('detail') }}
          onCreateNew={() => { setEditingWorkOrderId(null); setView('form') }}
        />
      )}

      {view === 'detail' && selectedWorkOrderId && (
        <OperacionalDetail
          workOrderId={selectedWorkOrderId}
          orgId={orgId ?? ''}
          onBack={() => { setSelectedWorkOrderId(null); setView('list') }}
          onEdit={(id) => { setEditingWorkOrderId(id); setView('form') }}
          onViewOther={(id) => setSelectedWorkOrderId(id)}
          abaInicial={abaDaOE}
        />
      )}

      {view === 'form' && (
        <OperacionalForm
          workOrderId={editingWorkOrderId ?? undefined}
          projectId={selectedProjectId}
          orgId={orgId ?? ''}
          onSave={(id) => { setSelectedWorkOrderId(id); setAbaDaOE(undefined); setView('detail') }}
          onCancel={() => setView(selectedWorkOrderId ? 'detail' : 'list')}
        />
      )}

      {view === 'dashboard' && (
        <OperacionalDashboard
          projectId={selectedProjectId}
          orgId={orgId ?? ''}
          tipoObra={(projects.find(p => p.id === selectedProjectId) as any)?.settings?.tipoObra}
        />
      )}

      {view === 'diary' && (
        <OperacionalDiary
          projectId={selectedProjectId}
          orgId={orgId ?? ''}
        />
      )}

      {view === 'templates' && (
        <OperacionalTemplateManager
          orgId={orgId ?? ''}
        />
      )}
    </div>
  )
}

export default OperacionalModule
