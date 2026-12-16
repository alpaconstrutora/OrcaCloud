import { useApagarAviso } from '../hooks/useApagarAviso';
import React from 'react';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import { projectService, ProjectData } from '../services/projectService';
import { empreendimentoService } from '../services/empreendimentoService';
import { FolderOpen, Calendar, Trash2, Search, Loader2, Plus, Copy, FileSpreadsheet, LayoutDashboard, Table2, Lock, Unlock, Link2, RefreshCw, Clock, CheckCircle2, MoveHorizontal, AlertCircle, AlertTriangle, CalendarOff, CalendarX2, Hourglass } from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { TipoObra, OBRA_STATUSES } from '../types/project';

const TIPO_OBRA_LABELS: Record<TipoObra, string> = {
    residencial_multifamiliar: 'Residencial',
    casa: 'Casa',
    loja: 'Loja',
    sala: 'Sala/Escritório',
    galpao: 'Galpão',
    reforma: 'Reforma',
    outro: 'Outro',
};
const TIPO_OBRA_COLORS: Record<TipoObra, string> = {
    residencial_multifamiliar: 'bg-blue-100 text-blue-700 border-blue-200',
    casa: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    loja: 'bg-orange-100 text-orange-700 border-orange-200',
    sala: 'bg-purple-100 text-purple-700 border-purple-200',
    galpao: 'bg-amber-100 text-amber-700 border-amber-200',
    reforma: 'bg-rose-100 text-rose-700 border-rose-200',
    outro: 'bg-gray-100 text-gray-600 border-gray-200',
};
// Célula de tabela: texto colorido simples, sem pílula (ui_ux_guia_unificado.md §7/§8).
// TIPO_OBRA_COLORS (pílula) segue em uso na visão em blocos (grid), linguagem visual à parte.
const TIPO_OBRA_TEXT_COLORS: Record<TipoObra, string> = {
    residencial_multifamiliar: 'text-blue-600',
    casa: 'text-emerald-600',
    loja: 'text-orange-600',
    sala: 'text-purple-600',
    galpao: 'text-amber-600',
    reforma: 'text-rose-600',
    outro: 'text-gray-600',
};
import { HugeiconsIcon } from '@hugeicons/react';
import { FileDownloadIcon } from '@hugeicons/core-free-icons';
import { InlineDisclosureMenu } from './ui/inline-disclosure-menu';

import ExcelImportModal from './ExcelImportModal';
import ImportarCronogramaSheet, { type OrigemDoPlanejamento } from './ImportarCronogramaSheet';
import { useStore } from '../store/useStore';
import { onlyOrcamentos, onlyPlanejamentos } from '../utils/projectClassification';
import { BudgetEntry } from '../types';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { FilterFieldConfig, useAdvancedFilters, AdvancedFilterPanel, applyFilterRules, distinctOptions } from './ui/FilterUtils';
import { useConfirm } from './ui/confirm';
import { KpiCard } from './ui/KpiCard';
import { SegmentedProgress } from './ui/SegmentedProgress';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';
import { entradasDaPagina, type EntradaDaTela } from '../utils/agruparLinhas';
import { agruparOrcamentos, OPCOES_AGRUPAR_ORCAMENTO, type CampoAgruparOrcamento } from '../utils/orcamentoGrupos';
import { diasEntre, hojeLocalISO, type IndicadoresDePrazo } from '../utils/planejamentoIndicadores';
import { useIndicadoresDosPlanejamentos } from '../hooks/useIndicadoresDosPlanejamentos';
import { useOrcamentosDaLista } from '../hooks/useOrcamentosDaLista';
import { usePlantasDosOrcamentos } from '../hooks/usePlantasDosOrcamentos';
import { ROTULO_DA_LIGACAO_SEM_VINCULO, ajudaDaLigacao } from '../services/plantaDoOrcamento';
import { precoFinalDoOrcamento } from '../utils/totaisDoOrcamento';
import { COLUNAS_DO_ORCAMENTO, COLUNAS_NUMERICAS_DO_ORCAMENTO, ehColunaDoOrcamento, valorDaColunaDoOrcamento, compararValores } from '../utils/colunasDoOrcamento';
import { situacaoDePrazo, ordemDoPrazo, diasPorExtenso, agruparPlanejamentos, OPCOES_AGRUPAR_PLANEJAMENTO, type CampoAgruparPlanejamento, type ChaveSituacaoPrazo } from '../utils/planejamentoGrupos';

interface ProjectSettings {
    classification?: 'OBRA' | 'ORCAMENTO' | 'PLANEJAMENTO' | 'DIARIO' | string;
    linkedProjectId?: string;
    linkedProjectName?: string;
    client?: string;
    obraPropria?: boolean;
    code?: string;
    status?: string;
    obraStatus?: string;
    diaryStatus?: string;
    diaryEntries?: any[]; // using any[] to quickly fix the weatherMorning missing property
    startDate?: string;
    endDate?: string;
    schedule?: {
        startDate?: string;
        endDate?: string;
        duration?: number;
    };
    [key: string]: any;
}

interface ProjectSummary {
    id: string;
    name: string;
    updated_at?: string;
    created_at?: string;
    settings?: ProjectSettings;
    code?: string;
}

interface ProjectListProps {
    onLoadProject: (id: string, targetView?: string) => void;
    onEditProject: (id: string) => void;
    onNewProject: (classification?: 'OBRA' | 'ORCAMENTO' | 'PLANEJAMENTO' | 'DIARIO') => void;
    onDuplicateProject: (id: string) => void;
    onImportProject: (data: { name: string, budget: BudgetEntry[] }) => void;
    onExportProject: (id: string) => void;
    onRowClick?: (id: string) => void;
    clientId?: string;
    hideHeader?: boolean;
    projects?: ProjectSummary[];
    classificationFilter?: 'OBRA' | 'ORCAMENTO' | 'PLANEJAMENTO' | 'DIARIO';
    organizationId?: string;
    organizations?: { id: string; name: string }[];
    isDiaryView?: boolean;
    isExternalLoading?: boolean; // sinaliza que o pai ainda está carregando os projetos
}

const COLUMNS: ColumnConfig[] = [
    { key: 'code',          label: 'Código',      sortable: true },
    { key: 'name',          label: 'Nome',        sortable: true },
    // Só no contexto Orçamento (utils/colunasDoOrcamento.ts; fora dele ficam em columnsWithoutData).
    // Logo depois do nome: é o número que se procura, e no fim só aparecia rolando a tabela.
    { key: 'valor-total',   label: 'Valor total', sortable: true },
    { key: 'tipo-obra',     label: 'Tipo de Obra', sortable: true },
    { key: 'organization',  label: 'Organização', sortable: true },
    // Empreendimento (Incorporação) ao qual a obra está vinculada — via
    // empreendimentos.project_id ou empreendimento_towers.project_id.
    { key: 'empreendimento', label: 'Empreendimento', sortable: true },
    // Vinculado = obra/orçamento/planejamento ligado (ou sugestão) — sem valor único
    // comparável entre os contextos (Obra/Orçamento/Planejamento/Diário), ver §6.3.
    { key: 'linked',        label: 'Vinculado',   sortable: false },
    // Só no contexto Orçamento: a planta da Planta Inteligente que manda linhas a ele (16/12/2026) — vinculada, ou
    // achada pelas linhas ou pelo Empreendimento da obra (a célula diz que não é vínculo).
    { key: 'planta',        label: 'Planta',      sortable: true },
    { key: 'client',        label: 'Cliente',     sortable: true },
    { key: 'created',       label: 'Data de Criação', sortable: true },
    { key: 'updated',       label: 'Atualização', sortable: true },
    { key: 'status-budget', label: 'Status',      sortable: true },
    { key: 'status-obra',   label: 'Status Obra', sortable: true },
    { key: 'lock',          label: 'Pedidos',     sortable: true },
    // Cadastro do orçamento, também só no contexto Orçamento: entra escondido e se liga no
    // "Colunas visíveis" (Valor total, acima, entra visível).
    { key: 'base-preco',      label: 'Base de preço',  sortable: true, defaultHidden: true },
    { key: 'bdi',              label: 'BDI',            sortable: true, defaultHidden: true },
    { key: 'area',             label: 'Área',           sortable: true, defaultHidden: true },
    { key: 'padrao',           label: 'Padrão',         sortable: true, defaultHidden: true },
    { key: 'local',            label: 'Local',          sortable: true, defaultHidden: true },
    { key: 'previsto-inicio',  label: 'Início previsto', sortable: true, defaultHidden: true },
    { key: 'previsto-termino', label: 'Término previsto', sortable: true, defaultHidden: true },
    { key: 'actions',       label: 'Ações',       sortable: false }
];

// Larguras padrão de coluna — redimensionável via useResizableColumns (§6.1).
// obra-vinculada/planejamento-vinculada não entram em COLUMNS (não são
// configuráveis via ColumnConfigButton — só existem no contexto Diário), mas
// precisam de largura própria por serem colunas reais da tabela.
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    code: 118, name: 240, 'tipo-obra': 140, organization: 180, empreendimento: 184, linked: 200,
    'obra-vinculada': 180, 'planejamento-vinculada': 180,
    client: 160, created: 140, updated: 172, 'status-budget': 130, 'status-obra': 149, lock: 128, actions: 200,
};
// Orçamentos não têm "Ver Detalhes" (a linha já abre o Analítico — §9.1): a coluna Ações
// leva só lápis + duplicar + ⋮ (3 × ~30px, gap-1.5, px-6). Só o PADRÃO muda; largura que o
// usuário arrastou continua valendo (useResizableColumns grava só as redimensionadas).
// Status: "Em andamento" + px-6 não cabia em 130px e quebrava em duas linhas (crítica 2026-11-14).
const DEFAULT_COL_WIDTHS_ORCAMENTO: Record<string, number> = {
    ...DEFAULT_COL_WIDTHS, actions: 152, 'status-budget': 150,
    'valor-total': 170, planta: 220, 'base-preco': 160, bdi: 100, area: 120, padrao: 120, local: 160, 'previsto-inicio': 150, 'previsto-termino': 160,
};

/** Colunas de Planejamento (crítica 2026-11-14, item 3 de docs/planos/2026-11-14-planejamento-
 *  lista-critica.md): forma de CRONOGRAMA, não de orçamento. Saem Status (budgetStatus), Status
 *  Obra, Pedidos e Tipo de Obra — perguntas de orçamento/obra que nada diziam ao planejador e
 *  contradiziam a linha ("Em andamento" + "Não Iniciado" num cronograma em curso). Entram
 *  Avanço (real × previsto), Prazo, Término e Início, da conta única de utils/planejamentoIndicadores.ts.
 *  Chave de armazenamento própria ('projectListColumns:planejamento'): quem já abriu a tela tinha
 *  a ordem/visibilidade das colunas de orçamento gravadas na chave comum. */
const COLUMNS_PLANEJAMENTO: ColumnConfig[] = [
    { key: 'code',     label: 'Código',         sortable: true },
    { key: 'name',     label: 'Planejamento',   sortable: true },
    { key: 'avanco',   label: 'Avanço',         sortable: true },
    { key: 'prazo',    label: 'Prazo',          sortable: true },
    { key: 'termino',  label: 'Término',        sortable: true },
    { key: 'inicio',   label: 'Início',         sortable: true },
    { key: 'linked',   label: 'Obra Vinculada', sortable: false },
    { key: 'client',   label: 'Cliente',        sortable: true },
    { key: 'updated',  label: 'Atualização',    sortable: true },
    { key: 'created',  label: 'Data de Criação', sortable: true, defaultHidden: true },
    { key: 'actions',  label: 'Ações',          sortable: false },
];
const DEFAULT_COL_WIDTHS_PLANEJAMENTO: Record<string, number> = {
    ...DEFAULT_COL_WIDTHS, actions: 152, avanco: 210, prazo: 210, termino: 160, inicio: 120,
};
const dataCurta = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const pct0 = (v: number) => `${Math.round(v)}%`;

/** Recortes dos cards de Orçamentos (crítica 2026-11-14, passo 4): números que pedem ação e
 *  viram filtro ao clicar (Princípio 5 do PRODUCT.md), no lugar de Total/Em Andamento/
 *  Concluídos/Recentes — genéricos e com conta errada ("Em Andamento" contava orçamento sem
 *  status e misturava status da obra com o do orçamento). */
type RecorteOrcamento = 'sem-obra' | 'parados' | 'com-pedidos';
const TRINTA_DIAS_MS = 30 * 24 * 60 * 60 * 1000;
const RECORTES_ORCAMENTO: { key: RecorteOrcamento; label: string; dica: string; cor: 'amber' | 'orange' | 'blue'; icone: 'link' | 'relogio' | 'cadeado' }[] = [
    { key: 'sem-obra', label: 'Sem obra vinculada', dica: 'Mostrar só os orçamentos que ainda não estão ligados a uma obra', cor: 'amber', icone: 'link' },
    { key: 'parados', label: 'Parados há mais de 30 dias', dica: 'Mostrar só os orçamentos sem atualização há mais de 30 dias', cor: 'orange', icone: 'relogio' },
    { key: 'com-pedidos', label: 'Com pedidos', dica: 'Mostrar só os orçamentos que já têm pedido de compra vinculado', cor: 'blue', icone: 'cadeado' },
];

/** Recortes dos cards de Planejamento. 1ª crítica (2026-11-14): substituíram o PlanningDashboard
 *  ("Progresso Médio 5.4%" fixo). 2ª crítica (2026-11-15, docs/planos/2026-11-15-planejamento-
 *  lista-critica-2.md, item 5): os antigos quase não separavam nada — "com tarefa crítica em aberto"
 *  vale para todo planejamento em curso e "com tarefa atrasada" marcava o planejamento inteiro por
 *  uma tarefa (2/2, 1/2, 2/2, 0/2). Agora medem o TAMANHO do problema. Mesma conta da Central de
 *  Comando (utils/planejamentoIndicadores.ts); clicar filtra a lista. */
type RecortePlanejamento = 'vencidos' | 'atraso-15' | 'terminam-30' | 'sem-baseline';
const DIAS_DE_ATRASO_DO_CARD = 15;
const RECORTES_PLANEJAMENTO: { key: RecortePlanejamento; label: string; dica: string; cor: 'red' | 'amber' | 'orange' | 'gray'; icone: 'vencido' | 'atraso' | 'relogio' | 'calendario' }[] = [
    { key: 'vencidos', label: 'Término vencido', dica: 'Mostrar só os planejamentos cujo término previsto já passou sem chegar a 100%', cor: 'red', icone: 'vencido' },
    { key: 'atraso-15', label: `Mais de ${DIAS_DE_ATRASO_DO_CARD} dias de atraso`, dica: `Mostrar só os planejamentos cujo avanço real está mais de ${DIAS_DE_ATRASO_DO_CARD} dias atrás do previsto`, cor: 'orange', icone: 'atraso' },
    { key: 'terminam-30', label: 'Terminam em 30 dias', dica: 'Mostrar só os planejamentos com término previsto nos próximos 30 dias e ainda não concluídos', cor: 'amber', icone: 'relogio' },
    { key: 'sem-baseline', label: 'Sem linha de base', dica: 'Mostrar só os planejamentos sem datas ou sem linha de base ativa — neles o desvio do término não pode ser medido', cor: 'gray', icone: 'calendario' },
];
const passaNoRecortePlanejamento = (ind: IndicadoresDePrazo | undefined, r: RecortePlanejamento, hoje: string): boolean => {
    if (!ind) return false;
    if (r === 'sem-baseline') return !ind.temDatas || !ind.fimBaseline;
    if (r === 'vencidos') return ind.terminoVencidoDias !== null;
    if (r === 'atraso-15') return ind.avancoFisicoPct < 100 && (ind.atrasoDias ?? 0) > DIAS_DE_ATRASO_DO_CARD;
    if (!ind.fimPrevisto || ind.avancoFisicoPct >= 100) return false;
    const dias = diasEntre(hoje, ind.fimPrevisto);
    return dias >= 0 && dias <= 30;
};
/** Ícone da situação de prazo — na grade, no lugar da pasta igual em todos os cards. */
const ICONE_DA_SITUACAO: Record<ChaveSituacaoPrazo, { Icone: typeof AlertTriangle; bolha: string }> = {
    vencido: { Icone: CalendarX2, bolha: 'bg-red-100 text-red-700' },
    atrasado: { Icone: AlertTriangle, bolha: 'bg-red-100 text-red-700' },
    'no-prazo': { Icone: CheckCircle2, bolha: 'bg-emerald-100 text-emerald-700' },
    'nao-comecou': { Icone: Hourglass, bolha: 'bg-gray-100 text-gray-600' },
    'sem-datas': { Icone: CalendarOff, bolha: 'bg-gray-100 text-gray-600' },
    concluido: { Icone: CheckCircle2, bolha: 'bg-emerald-100 text-emerald-700' },
};
/** Desvio do término × linha de base, como aparece ao lado da data: "+3d" / "−2d". */
const desvioCurto = (d: number) => `${d > 0 ? '+' : '−'}${Math.abs(d)}d`;
const desvioPorExtenso = (d: number, fimBaseline: string) =>
    `${diasPorExtenso(Math.abs(d))} ${d > 0 ? 'depois' : 'antes'} da linha de base (${dataCurta(fimBaseline)})`;

/** Foco da linha pelo teclado. O contorno do <tr> não é desenhado pelo Chrome (medido
 *  14/11/2026), então o anel vai nas células: fundo blue-50 + linhas azuis de 2px em cima e
 *  embaixo, à esquerda na 1ª célula e à direita na última. `--borda-fixa` é a borda da
 *  célula fixa (vazia nas outras), somada ao anel. */
const SOMBRA_BASE = '[box-shadow:var(--borda-fixa,0_0_#0000)]';
const FOCO_MEIO = 'group-focus-visible:bg-blue-50 group-focus-visible:[box-shadow:inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6,var(--borda-fixa,0_0_#0000)]';
const FOCO_PRIMEIRA = 'group-focus-visible:bg-blue-50 group-focus-visible:[box-shadow:inset_2px_0_0_#3b82f6,inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6,var(--borda-fixa,0_0_#0000)]';
const FOCO_ULTIMA = 'group-focus-visible:bg-blue-50 group-focus-visible:[box-shadow:inset_-2px_0_0_#3b82f6,inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6]';

/** Texto para comparar na busca: sem acento e sem caixa ("orcamento" acha "Orçamento"). */
const normalizarBusca = (t: string | null | undefined) =>
    (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Linha/card abrem com Enter ou Espaço — só quando o foco está NELES, não num botão de dentro
 *  (lápis, duplicar, ⋮ já têm o próprio teclado). Espaço não rola a página. */
const abrirPeloTeclado = (abrir: () => void) => (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); }
};

/** Borda direita da célula fixa: com border-collapse a `border-r` não acompanha o sticky. */
const BORDA_FIXA = 'inset -1px 0 0 #f3f4f6';
/** Última coluna fixa: a borda + uma sombra curta indicando que há conteúdo rolando por baixo. */
const BORDA_FIXA_ULTIMA = `${BORDA_FIXA}, 6px 0 8px -6px rgba(15, 23, 42, 0.14)`;

// Obra a que o projeto está vinculado (por id; legado: por nome entre as obras).
function findLinkedProject(project: ProjectSummary, projects: ProjectSummary[]): ProjectSummary | null | undefined {
    if (project.settings?.linkedProjectId) {
        return projects.find(p => p.id === project.settings?.linkedProjectId);
    }
    if (project.settings?.linkedProjectName) {
        return projects.find(p => p.name === project.settings?.linkedProjectName && p.settings?.classification === 'OBRA');
    }
    return null;
}

// O que a coluna Cliente MOSTRA — usado pela célula e pelo filtro avançado (§5.5:
// o filtro compara o que se vê). "Obra Própria" vence; fora da aba Obras, o cliente
// da obra vinculada vem antes do cliente do próprio orçamento/planejamento.
function getClientCellValue(project: ProjectSummary, projects: ProjectSummary[], activeTab: 'budgets' | 'templates'): string {
    if (project.settings?.obraPropria) return 'Obra Própria';
    return (activeTab === 'templates'
        ? project.settings?.client
        : (findLinkedProject(project, projects)?.settings?.client || project.settings?.client)) || '';
}

// F6.3 (rollout do Filtro Avançado — ver PLANO_MODULO_TABELAS.md). Complementa a
// busca/ordenação/tipo já existentes, não os substitui.
// §5.5: Cliente vira lista com busca (valores distintos das linhas da aba, como a
// célula mostra); Status Obra lê OBRA_STATUSES — a cópia à mão não tinha 'Paralisada'.
// No contexto Diário a coluna 'status-obra' mostra "Total Registros" (dias de diário),
// então o filtro troca junto: número, com chave própria — uma regra "Status Obra" salva
// nas Obras (mesma chave de storage) fica órfã aqui em vez de comparar status com dias.
function buildAdvancedFilterFields(clientOptions: FilterFieldConfig['options'], isDiaryContext: boolean): FilterFieldConfig[] {
    return [
        { key: 'code', label: 'Código', type: 'text' },
        { key: 'name', label: 'Nome', type: 'text' },
        { key: 'client', label: 'Cliente', type: 'text', options: clientOptions },
        isDiaryContext
            ? { key: 'diary-count', label: 'Total Registros', type: 'number' }
            : { key: 'status-obra', label: 'Status Obra', type: 'select', options: OBRA_STATUSES.map(s => ({ value: s, label: s })) },
        { key: 'updated', label: 'Atualização', type: 'date' },
    ];
}

function getAdvancedFilterValue(project: ProjectSummary, key: string, projects: ProjectSummary[], activeTab: 'budgets' | 'templates'): unknown {
    switch (key) {
        case 'code': return project.code || project.settings?.code || '';
        case 'name': return project.name;
        case 'client': return getClientCellValue(project, projects, activeTab);
        case 'status-obra': return project.settings?.obraStatus ?? '';
        case 'diary-count': return project.settings?.diaryEntries?.length || 0;
        case 'updated': {
            const raw = project.updated_at || project.created_at;
            return raw ? String(raw).slice(0, 10) : null;
        }
        default: return null;
    }
}

const capitalizeStatus = (status: string): string => {
    if (!status) return status;
    return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
};

const StatusBadge = ({ status }: { status: string }) => {
    const colors: Record<string, string> = {
        'Em andamento': 'text-blue-600',
        'Em Andamento': 'text-blue-600',
        'Concluída':    'text-green-600',
        'Fechado':      'text-green-600',
        'Não Iniciado': 'text-gray-600',
        'Atualizado':   'text-green-600',
        'Sem Registros': 'text-gray-600',
    };
    return (
        <span className={`text-sm font-normal whitespace-nowrap ${colors[status] || 'text-gray-600'}`}>
            {status}
        </span>
    );
};

const ProjectList: React.FC<ProjectListProps> = ({
    onLoadProject,
    onEditProject,
    onNewProject,
    onDuplicateProject,
    onImportProject,
    onExportProject,
    onRowClick,
    clientId,
    hideHeader,
    projects: projectsProp,
    classificationFilter,
    organizationId,
    organizations = [],
    isDiaryView,
    isExternalLoading = false,
}) => {
    const [projects, setProjects] = React.useState<ProjectSummary[]>([]);
    const [orderCounts, setOrderCounts] = React.useState<Record<string, number>>({});
    // Obra → empreendimento (Incorporação). Carregado à parte da lista de projetos porque
    // o vínculo mora no módulo de Empreendimentos, não em `projects.settings`.
    const [empreendimentoByProject, setEmpreendimentoByProject] = React.useState<Record<string, { id: string; name: string; towerName?: string }>>({});
    const [isLoading, setIsLoading] = React.useState(true);
    // §13 — toast em vez de alert() nativo.
    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };
    // F2: filtros sobrevivem a navegação/reload.
    const [searchTerm, setSearchTerm] = usePersistedState('projectListFilters:search', '');
    const [isImportModalOpen, setIsImportModalOpen] = React.useState(false);
    // Importar cronograma (MS Project XML / modelo Excel) — só em Planejamento (fase 2c do plano
    // docs/planos/2026-11-14-planejamento-lista-critica.md).
    // "Novo planejamento" = painel único com 3 origens (2ª crítica, publicação 2): o modal central
    // deixou de criar planejamento. `copiarDe` vem do "Duplicar" da linha.
    const [novoPlanejamento, setNovoPlanejamento] = React.useState<{ origem: OrigemDoPlanejamento; copiarDe?: string } | null>(null);
    const organizacoesDoStore = useStore(s => s.organizations);
    const nomeDaOrganizacao = (p: ProjectSummary) => {
        const id = (p as { organization_id?: string | null }).organization_id || p.settings?.organizationId;
        return organizacoesDoStore.find(o => o.id === id)?.name ?? null;
    };
    /** Coluna Organização: o store (todas as orgs do usuário) e, de reserva, a prop `organizations`. */
    const organizacaoDaLinha = (p: ProjectSummary) =>
        nomeDaOrganizacao(p) ?? organizations.find(o => o.id === p.settings?.organizationId)?.name ?? null;
    const recarregarProjetosDoStore = useStore(s => s.fetchProjects);
    const [viewMode, setViewMode] = usePersistedState<'list' | 'grid'>('projectListFilters:viewMode', 'list');
    const [activeTab, setActiveTab] = React.useState<'budgets' | 'templates'>(
        classificationFilter === 'OBRA' ? 'templates' : 'budgets'
    );
    const isObraContext = classificationFilter === 'OBRA' || (!classificationFilter && activeTab === 'templates');
    const isPlanejamentoContext = classificationFilter === 'PLANEJAMENTO';
    const isDiarioContext = classificationFilter === 'DIARIO' || isDiaryView;
    const isDiaryContext = isDiarioContext;
    const isOrcamentoContext = !isObraContext && !isPlanejamentoContext && !isDiarioContext;
    // Textos que mudam com o contexto, num lugar só (crítica 2026-11-14): o subtítulo era
    // "Gerencie suas orçamentos com infraestrutura de alta performance" — concordância errada e
    // frase de marketing; o vazio mandava cadastrar "Novo Orçamento" com o botão "Novo orçamento".
    // O subtítulo diz o que a linha faz, já que não há mais botão de texto na coluna Ações.
    const textos = isDiarioContext
        ? { nenhum: 'Nenhum diário encontrado', novo: 'Novo diário', primeiro: 'o primeiro diário', subtitulo: 'Registros do dia a dia de cada obra.' }
        : isPlanejamentoContext
            ? { nenhum: 'Nenhum planejamento encontrado', novo: 'Novo planejamento', primeiro: 'o primeiro planejamento', subtitulo: 'Clique em um planejamento para abrir o cronograma; o lápis edita os dados cadastrais.' }
            : isObraContext
                ? { nenhum: 'Nenhuma obra encontrada', novo: 'Nova obra', primeiro: 'a primeira obra', subtitulo: 'Clique em uma obra para abri-la; o lápis edita os dados cadastrais.' }
                : { nenhum: 'Nenhum orçamento encontrado', novo: 'Novo orçamento', primeiro: 'o primeiro orçamento', subtitulo: 'Clique em um orçamento para abri-lo; o lápis edita os dados cadastrais.' };

    // Colunas ocultas por padrão conforme o contexto — evita tabela larga com colunas
    // sempre vazias (ui_ux_guia_unificado.md, avaliação 2026-08-12):
    // - organization: nenhum chamador de ProjectList passa `organizations` hoje —
    //   coluna estruturalmente morta em todo contexto.
    // - empreendimento: o mapa (empreendimentoService.mapObrasToEmpreendimentos) é
    //   indexado pelo project_id da OBRA — nunca bate com o id de um Orçamento/
    //   Planejamento (id de outro registro). Em Diário permanece visível: linhas
    //   nesse contexto podem ser o próprio projeto OBRA (settings.classification
    //   'OBRA' + diaryEntries).
    // Colunas SEM fonte de dado neste contexto. É filtro estrutural, não preferência:
    // `defaultHidden` não serviria, porque ele só vale no primeiro carregamento — quem já
    // abriu a tela tem a coluna salva em `visibleColumns`/`knownColumns` no localStorage e
    // continuaria vendo a coluna vazia para sempre (TableUtils.tsx, loadPersistedTableState).
    // - organization: depende da prop `organizations`, que nenhum chamador passa hoje.
    //   Condicionada ao dado (não ao contexto): se algum dia a prop for passada, a coluna
    //   volta sozinha, sem precisar mexer aqui.
    // - empreendimento: o mapa de empreendimentoService é indexado pelo project_id da OBRA,
    //   nunca bate com o id de um Orçamento/Planejamento.
    // - organization: no Orçamento o nome vem do store (organizacaoDaLinha); nos outros
    //   contextos segue dependendo da prop, como antes.
    // - colunas do Orçamento (Valor total, Base de preço, BDI…): só existem lá.
    const columnsWithoutData = React.useMemo(() => {
        const hidden = new Set<string>();
        if (organizations.length === 0 && !isOrcamentoContext) hidden.add('organization');
        if (!isObraContext && !isDiarioContext) hidden.add('empreendimento');
        if (!isOrcamentoContext) for (const k of COLUNAS_DO_ORCAMENTO) hidden.add(k);
        if (!isOrcamentoContext) hidden.add('planta');
        return hidden;
    }, [organizations.length, isObraContext, isDiarioContext, isOrcamentoContext]);

    const colunasDoContexto = isPlanejamentoContext ? COLUMNS_PLANEJAMENTO : COLUMNS;
    const contextColumns = colunasDoContexto.filter(c => !columnsWithoutData.has(c.key));

    // Planejamento abre pelo Prazo, pior primeiro (2ª crítica): a pergunta da tela é "qual atrasa".
    const tableColumns = useTableColumns(colunasDoContexto, isPlanejamentoContext ? 'projectListColumns:planejamento' : 'projectListColumns',
        isPlanejamentoContext ? { column: 'prazo', direction: 'asc' } : undefined);
    // Linhas da aba/contexto atual (Obras, Orçamentos, Planejamentos, Diários), antes
    // da busca, do tipo e do filtro avançado — base da lista de clientes do filtro.
    const tabProjects = React.useMemo(() => projects.filter(p => {
        const isOrcamento = p.settings?.classification === 'ORCAMENTO' || !p.settings?.classification;
        const isTemplate = p.settings?.classification === 'OBRA';
        const isPlanejamento = p.settings?.classification === 'PLANEJAMENTO';

        const effectiveTab = classificationFilter
            ? (classificationFilter === 'OBRA' ? 'templates' : (classificationFilter === 'PLANEJAMENTO' ? 'budgets' : (classificationFilter === 'DIARIO' ? 'budgets' : 'budgets')))
            : activeTab;

        return effectiveTab === 'templates'
            ? isTemplate
            : (classificationFilter === 'PLANEJAMENTO'
                ? isPlanejamento
                : (classificationFilter === 'DIARIO'
                    ? (p.settings?.classification === 'DIARIO' || (p.settings?.classification === 'OBRA' && (p.settings?.diaryEntries?.length || 0) > 0))
                    : isOrcamento));
    }), [projects, activeTab, classificationFilter]);
    // Indicadores de prazo de cada planejamento (cards, colunas e ordenação de Planejamento) —
    // busca leve do orçamento + conta da Central de Comando. Inativo nos outros contextos.
    const indicadoresPlan = useIndicadoresDosPlanejamentos(tabProjects, isPlanejamentoContext);
    // Valor total dos orçamentos: mesma conta do KPI "Preço Final" do Analítico. Busca os itens
    // só com a coluna visível (a lista não traz `projects.budget`).
    const valorTotalAtivo = isOrcamentoContext && tableColumns.visibleColumns.includes('valor-total');
    const idsDaAba = React.useMemo(() => tabProjects.map(p => p.id), [tabProjects]);
    // Coluna Planta: o caminho "pelas linhas" lê os itens — a mesma busca do Valor total.
    const plantaAtiva = isOrcamentoContext && tableColumns.visibleColumns.includes('planta');
    const itensDosOrcamentos = useOrcamentosDaLista(idsDaAba, valorTotalAtivo || plantaAtiva);
    const orcamentosDaAba = React.useMemo(() => tabProjects.map(p => ({ id: p.id, linkedProjectId: p.settings?.linkedProjectId ?? null })), [tabProjects]);
    const plantasDosOrcamentos = usePlantasDosOrcamentos(orcamentosDaAba, itensDosOrcamentos, plantaAtiva);
    const valorTotalPorProjeto = React.useMemo(() => {
        const mapa: Record<string, number> = {};
        if (itensDosOrcamentos.estado !== 'pronto') return mapa;
        for (const p of tabProjects) {
            const itens = itensDosOrcamentos.orcamentos[p.id];
            if (itens) mapa[p.id] = precoFinalDoOrcamento(itens as Parameters<typeof precoFinalDoOrcamento>[0], p.settings?.bdi);
        }
        return mapa;
    }, [tabProjects, itensDosOrcamentos.orcamentos, itensDosOrcamentos.estado]);
    // Opções do Cliente dependem das linhas carregadas → campos em useMemo (§5.5).
    const advancedFields = React.useMemo(
        () => buildAdvancedFilterFields(distinctOptions(tabProjects, p => getClientCellValue(p, projects, activeTab)), !!isDiaryContext),
        [tabProjects, projects, activeTab, isDiaryContext],
    );
    const advancedFilters = useAdvancedFilters(advancedFields, 'projectListFilters:advanced');
    const confirm = useConfirm();
    const {
        visibleColumns,
        sortColumn,
        sortDirection,
        showColumnConfig,
        setShowColumnConfig,
        handleColumnSort,
        toggleColumn,
        resetColumns,
    } = tableColumns;

    const cols = useResizableColumns(
        isOrcamentoContext ? DEFAULT_COL_WIDTHS_ORCAMENTO : isPlanejamentoContext ? DEFAULT_COL_WIDTHS_PLANEJAMENTO : DEFAULT_COL_WIDTHS,
        'projectListColWidths',
    );
    // Colunas visíveis, na ordem escolhida pelo usuário (arraste no header) — usada para
    // colgroup/thead/tbody. As 2 colunas extras do contexto Diário (obra-vinculada,
    // planejamento-vinculada) não fazem parte de COLUMNS (não são configuráveis/arrastáveis)
    // — entram sempre logo após 'linked', igual à posição fixa que já tinham antes.
    // Só colunas que ESTA tela define: a preferência gravada pode trazer chave de outra (até
    // 21/11/2026 as do Planejamento vazavam para a chave dos Orçamentos) — coluna que o
    // "Colunas visíveis" não lista não pode aparecer, senão não há como desligá-la.
    const chavesDaTela = new Set(colunasDoContexto.map(c => c.key));
    const orderedVisible = tableColumns.orderedVisibleColumns.filter(key => key !== 'actions' && chavesDaTela.has(key) && !columnsWithoutData.has(key));
    const displayColumns = isDiaryContext
        ? (() => {
            const idx = orderedVisible.indexOf('linked');
            const insertAt = idx === -1 ? orderedVisible.length : idx + 1;
            return [...orderedVisible.slice(0, insertAt), 'obra-vinculada', 'planejamento-vinculada', ...orderedVisible.slice(insertAt)];
        })()
        : orderedVisible;
    // Largura total = soma exata das colunas visíveis. NUNCA w-full/100% junto com
    // table-layout:fixed (§6.1).
    const tableTotalWidth = displayColumns.reduce((sum, key) => sum + cols.getWidth(key), 0) + cols.getWidth('actions');

    // Colunas fixas à esquerda (Orçamentos e Planejamento; críticas de 2026-11-14): da 1ª coluna até o nome,
    // se ela estiver entre as duas primeiras (a ordem é arrastável). A tabela é mais larga que a
    // tela; sem isso, quem rolava até Status/Bloqueio/Ações perdia o nome da linha.
    const colunasFixas: Record<string, { left: number; ultima: boolean }> = {};
    if (isOrcamentoContext || isPlanejamentoContext) {
        const iNome = displayColumns.indexOf('name');
        if (iNome >= 0 && iNome <= 1) {
            let left = 0;
            displayColumns.slice(0, iNome + 1).forEach((k, i) => {
                colunasFixas[k] = { left, ultima: i === iNome };
                left += cols.getWidth(k);
            });
        }
    }
    // Com coluna fixa a tabela troca border-collapse por border-separate: no modelo collapse o
    // Chrome deixa vazar texto das colunas roladas na costura entre as duas células fixas
    // (medido 14/11/2026). No separate a borda do <tr> não é desenhada, então a divisória entre
    // linhas passa para a célula (border-b), e some na última linha (o card já fecha embaixo).
    const temColunasFixas = Object.keys(colunasFixas).length > 0;
    const bordaLinhaTh = temColunasFixas ? ' border-b border-gray-200' : '';
    const bordaLinhaTd = temColunasFixas ? ' border-b border-gray-200 group-last:border-b-0' : '';
    const estiloFixo = (key: string, cabecalho: boolean): React.CSSProperties | undefined => {
        const f = colunasFixas[key];
        if (!f) return undefined;
        return {
            position: 'sticky',
            left: f.left,
            // 30 no cabeçalho: a alça de redimensionar (ResizeHandle) das colunas que rolam por
            // baixo é z-20 e, vindo depois no DOM, cortava o rótulo da coluna fixa.
            zIndex: cabecalho ? 30 : 1,
            background: cabecalho ? '#fff' : undefined,
            // Cabeçalho: sombra direto. Corpo: por variável, que a classe FOCO_* compõe com as
            // linhas azuis do foco — box-shadow inline venceria a classe e apagaria o foco.
            ...(cabecalho
                ? { boxShadow: f.ultima ? BORDA_FIXA_ULTIMA : BORDA_FIXA }
                : ({ '--borda-fixa': f.ultima ? BORDA_FIXA_ULTIMA : BORDA_FIXA } as React.CSSProperties)),
        };
    };

    // Metadados de header por coluna — usados para renderizar o <thead> a partir de
    // `displayColumns` (ordem que o usuário arrasta + as 2 colunas fixas do Diário), em vez
    // de uma sequência fixa de JSX. Alguns labels dependem do contexto (Obra/Planejamento/
    // Orçamento/Diário), por isso o mapa é montado a cada render (mesmo padrão do resto do
    // arquivo, que já recalcula coisas simples a cada render).
    const PROJECT_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
        code: { label: 'Código', className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
        name: { label: isDiaryContext ? 'Diário' : (isObraContext ? 'Obra' : (isPlanejamentoContext ? 'Planejamento' : 'Orçamento')), className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
        'tipo-obra': { label: 'Tipo de Obra', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        organization: { label: 'Organização', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        empreendimento: { label: 'Empreendimento', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        // Vinculado = obra/orçamento/planejamento ligado — sem valor único pra ordenar (§6.3).
        linked: { label: isDiaryContext ? 'Último Diário' : (isObraContext ? 'Orçamentos Vinculados' : 'Obra Vinculada'), sortable: false, className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        planta: { label: 'Planta', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        'obra-vinculada': { label: 'Obra Vinculada', sortable: false, className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        'planejamento-vinculada': { label: 'Planejamento Vinculado', sortable: false, className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        client: { label: 'Cliente', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
        created: { label: 'Data de Criação', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        updated: { label: isDiaryContext ? 'Clima' : 'Atualização', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        'status-budget': { label: isDiaryContext ? 'Status Diário' : 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
        'status-obra': { label: isDiaryContext ? 'Total Registros' : 'Status Obra', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
        lock: { label: 'Pedidos', className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
        avanco: { label: 'Avanço', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        prazo: { label: 'Prazo', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        termino: { label: 'Término', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        inicio: { label: 'Início', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
        ...Object.fromEntries(COLUNAS_DO_ORCAMENTO.map(k => [k, {
            label: COLUMNS.find(c => c.key === k)?.label ?? k,
            className: `px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden${COLUNAS_NUMERICAS_DO_ORCAMENTO.has(k) ? ' text-right [&>button]:justify-end' : ''}`,
        }])),
    };

    // Conteúdo de cada <td> por coluna — extraído para função pura (fecha sobre helpers e
    // estado do componente) para que o <tbody> possa mapear `displayColumns` (ordem
    // arrastável) em vez de repetir um bloco condicional fixo por coluna.
    const renderProjectCell = (key: string, project: ProjectSummary): React.ReactNode => {
        if (ehColunaDoOrcamento(key)) {
            const alinhamento = COLUNAS_NUMERICAS_DO_ORCAMENTO.has(key) ? 'text-right tabular-nums' : '';
            if (key === 'valor-total' && valorTotalPorProjeto[project.id] === undefined) {
                // Enquanto os itens carregam, ou se a busca falhou, a célula diz isso — nunca um R$ 0 inventado (§28.5).
                const falhou = itensDosOrcamentos.estado === 'erro';
                return (
                    <span className={`block text-sm font-normal text-gray-500 ${alinhamento}`}
                        title={falhou ? 'Não foi possível carregar os itens deste orçamento' : 'Calculando pelos itens do orçamento'}>
                        {falhou ? '—' : '…'}
                    </span>
                );
            }
            const { texto } = valorDaColunaDoOrcamento(key, project.settings, valorTotalPorProjeto[project.id]);
            return texto === null
                ? <span className={`block text-sm font-normal text-gray-500 ${alinhamento}`}>—</span>
                : <span className={`block truncate whitespace-nowrap text-sm font-normal text-gray-700 ${alinhamento}`} title={texto}>{texto}</span>;
        }
        switch (key) {
            case 'code':
                return <div className="text-center text-sm font-normal text-gray-700">{project.code || project.settings?.code || '—'}</div>;
            case 'name':
                return (
                    <div className="flex items-center">
                        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 mr-3 shrink-0">
                            <FolderOpen className="w-4 h-4" />
                        </div>
                        <div className="text-sm font-normal text-gray-900 line-clamp-2" title={project.name}>
                            {project.name}
                        </div>
                    </div>
                );
            case 'tipo-obra':
                return project.settings?.tipoObra ? (
                    <span className={`text-sm font-normal ${TIPO_OBRA_TEXT_COLORS[project.settings.tipoObra as TipoObra] || 'text-gray-600'}`}>
                        {TIPO_OBRA_LABELS[project.settings.tipoObra as TipoObra] || project.settings.tipoObra}
                    </span>
                ) : (
                    <span className="text-sm text-gray-500 font-normal italic">-</span>
                );
            case 'organization': {
                const nomeDaOrg = organizacaoDaLinha(project);
                return nomeDaOrg
                    ? <span className="block truncate text-sm font-normal text-gray-700" title={nomeDaOrg}>{nomeDaOrg}</span>
                    : <span className="text-sm font-normal text-gray-500 italic">—</span>;
            }
            case 'planta': {
                const planta = plantasDosOrcamentos.plantas.get(project.id);
                if (!planta) {
                    const { estado } = plantasDosOrcamentos;
                    return (
                        <span className="block text-sm font-normal text-gray-500"
                            title={estado === 'carregando' ? 'Procurando a planta deste orçamento' : estado === 'erro' ? 'Não foi possível procurar a planta deste orçamento' : 'Nenhuma planta da Planta Inteligente ligada a este orçamento'}>
                            {estado === 'carregando' ? '…' : '—'}
                        </span>
                    );
                }
                const versao = planta.ultimaRevisao > 0 ? `versão ${planta.ultimaRevisao}` : 'sem versão publicada';
                const semVinculo = ROTULO_DA_LIGACAO_SEM_VINCULO[planta.ligacao];
                return (
                    <div className="flex flex-col min-w-0" title={`${ajudaDaLigacao(planta)} Última versão: ${versao}.`} data-testid="planta-do-orcamento">
                        <span className="truncate text-sm font-normal text-gray-700">{planta.study.name} · {versao}</span>
                        {semVinculo && <span className="truncate text-xs font-normal text-amber-700">{semVinculo}</span>}
                    </div>
                );
            }
            case 'empreendimento': {
                const emp = empreendimentoByProject[project.id];
                return (
                    <span className="text-sm font-normal text-gray-700">
                        {emp ? (
                            <div className="flex flex-col">
                                <span className="truncate max-w-[180px]">{emp.name}</span>
                                {/* Multi-torre: a obra é de uma torre específica, não do empreendimento inteiro. */}
                                {emp.towerName && (
                                    <span className="text-xs text-gray-400">{emp.towerName}</span>
                                )}
                            </div>
                        ) : (
                            <span className="text-gray-500 italic">—</span>
                        )}
                    </span>
                );
            }
            case 'linked':
                return isDiaryContext ? (
                    <div className="flex flex-col">
                        <div className="text-sm font-normal text-gray-900 truncate max-w-[150px]">
                            {(project.settings?.diaryEntries && project.settings.diaryEntries.length > 0)
                                ? new Date(project.settings.diaryEntries[project.settings.diaryEntries.length - 1].date).toLocaleDateString('pt-BR')
                                : '-'}
                        </div>
                        <span className="text-xs text-gray-400 font-normal lowercase italic">Visto por último</span>
                    </div>
                ) : (
                    isObraContext ? (() => {
                        const linked = getLinkedBudgets(project.id);
                        const suggested = linked.length === 0 ? getSuggestedBudgetsForObra(project) : [];
                        if (linked.length > 0) return (
                            <div className="flex flex-col gap-1">
                                {linked.map(budget => (
                                    <span key={budget.id} className="text-sm font-normal text-blue-600 truncate max-w-[200px]">
                                        {budget.name}
                                    </span>
                                ))}
                            </div>
                        );
                        if (suggested.length > 0) return (
                            <div className="flex flex-col gap-1">
                                {suggested.map(s => (
                                    <div key={s.id} className="flex items-center gap-1.5 text-sm font-normal text-amber-600" title={`Orçamento "${s.name}" tem o mesmo cliente e pode ser vinculado a esta Obra`}>
                                        <Link2 className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate max-w-[160px]">{s.name}</span>
                                        <span className="text-xs text-amber-500">(sugerido)</span>
                                    </div>
                                ))}
                            </div>
                        );
                        return <span className="text-sm font-normal text-gray-400">-</span>;
                    })() : (() => {
                        const linked = getLinkedProjectData(project);
                        if (linked) return (
                            <div className="flex items-center gap-1.5 text-sm font-normal text-blue-600">
                                <div className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0"></div>
                                <span className="truncate max-w-[180px]">{linked.name}</span>
                            </div>
                        );
                        if (project.settings?.linkedProjectName) return (
                            <div className="flex items-center gap-1.5 text-sm font-normal text-gray-400">
                                <div className="w-1.5 h-1.5 rounded-full bg-yellow-500 opacity-50 shrink-0"></div>
                                <span className="truncate max-w-[180px]">{project.settings.linkedProjectName}</span>
                            </div>
                        );
                        const suggested = getSuggestedObraForOrcamento(project);
                        if (suggested) return (
                            <div className="flex items-center gap-1.5 text-sm font-normal text-amber-600" title={`Obra "${suggested.name}" tem o mesmo cliente e pode ser vinculada a este Orçamento`}>
                                <Link2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate max-w-[160px]">{suggested.name}</span>
                                <span className="text-xs text-amber-500">(sugerido)</span>
                            </div>
                        );
                        return <span className="text-sm font-normal text-gray-400">-</span>;
                    })()
                );
            case 'obra-vinculada':
                return getLinkedProjectData(project) ? (
                    <div className="flex items-center gap-1.5 text-sm font-normal text-blue-600">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0"></div>
                        <span className="truncate max-w-[180px]">{getLinkedProjectData(project)?.name}</span>
                    </div>
                ) : <span className="text-sm font-normal text-gray-400">-</span>;
            case 'planejamento-vinculada': {
                const linked = getLinkedPlanning(project);
                if (!linked) return <span className="text-sm font-normal text-gray-400">-</span>;
                return (
                    <div className={`flex items-center gap-1.5 text-sm font-normal ${linked.type === 'manual' ? 'text-emerald-600' : 'text-blue-600'}`}>
                        <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${linked.type === 'manual' ? 'bg-emerald-500' : 'bg-blue-500'}`}></div>
                        <span className="truncate max-w-[180px]">{linked.project.name}</span>
                    </div>
                );
            }
            case 'client': {
                // Mesma função do filtro avançado — o que se filtra é o que aparece aqui.
                const clientLabel = getClientCellValue(project, projects, activeTab);
                return (
                    <>
                        {project.settings?.obraPropria ? (
                            <span className="text-sm font-normal text-indigo-700">Obra Própria</span>
                        ) : clientLabel ? (
                            // Uma linha só: nome longo ("Arquidiocese de … / Paróquia …") quebrava em
                            // 5 linhas e inchava a linha da tabela; o texto inteiro fica no title.
                            <span className="block truncate text-sm font-normal text-gray-600" title={clientLabel}>
                                {clientLabel}
                            </span>
                        ) : (
                            <span className="text-sm font-normal text-gray-500 italic">-</span>
                        )}
                    </>
                );
            }
            case 'created':
                return <span className="text-sm font-normal text-gray-600">{new Date(project.created_at || 0).toLocaleDateString('pt-BR')}</span>;
            case 'updated':
                return isDiaryContext ? (
                    <div className="flex items-center gap-2 text-sm font-normal text-gray-600">
                        {(project.settings?.diaryEntries && project.settings.diaryEntries.length > 0) ? (
                            <>
                                {project.settings.diaryEntries[project.settings.diaryEntries.length - 1].weatherMorning === 'sunny' ? (
                                    <>☀ Sol</>
                                ) : project.settings.diaryEntries[project.settings.diaryEntries.length - 1].weatherMorning === 'cloudy' ? (
                                    <>☁ Nublado</>
                                ) : (
                                    <>🌧 Chuva</>
                                )}
                            </>
                        ) : '-'}
                    </div>
                ) : (
                    <div className="flex items-center gap-1.5 text-sm font-normal text-gray-600 whitespace-nowrap">
                        <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                        <span>{new Date(project.updated_at || project.created_at || 0).toLocaleDateString('pt-BR')}</span>
                        <span className="text-xs text-gray-500">{new Date(project.updated_at || project.created_at || 0).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                );
            case 'status-budget':
                return isDiaryContext ? (
                    (project.settings?.diaryEntries && project.settings.diaryEntries.length > 0) ? (
                        <StatusBadge status="Atualizado" />
                    ) : (
                        <StatusBadge status="Sem Registros" />
                    )
                ) : (
                    project.settings?.budgetStatus ? (
                        <StatusBadge status={capitalizeStatus(project.settings.budgetStatus)} />
                    ) : (
                        <span className="text-sm text-gray-500 font-normal italic">-</span>
                    )
                );
            case 'status-obra':
                return isDiaryContext ? (
                    <div className="flex items-center gap-1.5 text-sm font-normal text-gray-900">
                        <span>{project.settings?.diaryEntries?.length || 0}</span>
                        <span className="text-xs text-gray-400">dias</span>
                    </div>
                ) : (
                    project.settings?.obraStatus ? (
                        <StatusBadge status={project.settings.obraStatus === 'Em andamento' ? 'Em andamento' : project.settings.obraStatus} />
                    ) : (
                        <span className="text-sm text-gray-500 font-normal italic">-</span>
                    )
                );
            case 'lock':
                return (
                    <div className="flex justify-center">
                        {getEffectiveOrderCount(project.id) > 0 ? (
                            // "Bloqueado/Livre" não dizia o quê (crítica 2026-11-14): o fato é ter pedido
                            // vinculado; não poder excluir é a consequência, dita no title. "Sem pedidos"
                            // em cinza, não verde — não é "tudo certo", é só a ausência do dado.
                            <div className="flex items-center gap-1.5 whitespace-nowrap text-amber-700" title={`${getEffectiveOrderCount(project.id)} pedido(s) vinculado(s) — por isso não pode ser excluído`}>
                                <Lock className="w-4 h-4" />
                                <span className="text-sm font-normal">Com pedidos</span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-1.5 whitespace-nowrap text-gray-600" title="Nenhum pedido vinculado — pode ser excluído">
                                <Unlock className="w-4 h-4 text-gray-400" />
                                <span className="text-sm font-normal">Sem pedidos</span>
                            </div>
                        )}
                    </div>
                );
            case 'avanco':
            case 'prazo':
            case 'termino':
            case 'inicio': {
                // Planejamento: conta da Central de Comando. Enquanto o orçamento carrega, ou se a
                // busca falhou, a célula diz isso — nunca um 0% inventado (§28.5).
                const ind = indicadoresPlan.porProjeto[project.id];
                if (!ind) {
                    const falhou = indicadoresPlan.estado === 'erro';
                    return (
                        <span className="text-sm font-normal text-gray-500" title={falhou ? 'Não foi possível carregar o orçamento deste planejamento' : 'Calculando pelo orçamento'}>
                            {falhou ? '—' : '…'}
                        </span>
                    );
                }
                if (key === 'avanco') {
                    if (!ind.temDatas) return <span className="text-sm font-normal text-gray-500">—</span>;
                    // A marca pinta o trecho entre o real e o previsto: o atraso à vista (2ª crítica).
                    return (
                        <SegmentedProgress
                            percent={Math.round(ind.avancoFisicoPct)}
                            marca={ind.previstoPct}
                            tone="blue"
                            hint={`previsto ${pct0(ind.previstoPct)}`}
                            title={`Avanço físico real ${pct0(ind.avancoFisicoPct)} · previsto até hoje ${pct0(ind.previstoPct)} (ponderado pelo valor orçado, como na Central de Comando)`}
                        />
                    );
                }
                if (key === 'prazo') {
                    // Quanto atrasa, em dias, na própria célula (antes só no title: "SPI 0,85").
                    const s = situacaoDePrazo(ind);
                    const partes: string[] = [];
                    if (s.chave === 'vencido') partes.push(`Término previsto ${dataCurta(ind.fimPrevisto)}, ainda em ${pct0(ind.avancoFisicoPct)}`);
                    if (ind.atrasoDias && ind.avancoEquivaleA) partes.push(`o avanço real de hoje é o que estava previsto para ${dataCurta(ind.avancoEquivaleA)} (${diasPorExtenso(ind.atrasoDias)} atrás)`);
                    if (ind.spi !== null) partes.push(`SPI ${ind.spi.toFixed(2).replace('.', ',')}`);
                    if (ind.atrasadas > 0) partes.push(`${ind.atrasadas} tarefa(s) passaram do último dia sem chegar a 100%`);
                    return <span className={`text-sm font-normal ${s.cor}`} title={partes.join(' · ') || undefined}>{s.texto}</span>;
                }
                const data = key === 'termino' ? ind.fimPrevisto : ind.inicioPrevisto;
                if (!data) return <span className="text-sm font-normal text-gray-500">—</span>;
                if (key === 'inicio') return <span className="text-sm font-normal text-gray-700 tabular-nums">{dataCurta(data)}</span>;
                // Término: vermelho quando venceu sem 100%; ao lado, o desvio da linha de base.
                const vencido = ind.terminoVencidoDias !== null;
                const temDesvio = ind.desvioDias !== null && ind.desvioDias !== 0;
                return (
                    <span className="inline-flex items-baseline gap-1.5 text-sm font-normal tabular-nums whitespace-nowrap"
                        title={[vencido ? `Venceu há ${diasPorExtenso(ind.terminoVencidoDias!)} sem chegar a 100%` : '', temDesvio ? desvioPorExtenso(ind.desvioDias!, ind.fimBaseline) : ''].filter(Boolean).join(' · ') || undefined}>
                        <span className={vencido ? 'text-red-700' : 'text-gray-700'}>{dataCurta(data)}</span>
                        {temDesvio && (
                            <span className={`text-xs ${ind.desvioDias! > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                                {desvioCurto(ind.desvioDias!)}<span className="sr-only"> em relação à linha de base</span>
                            </span>
                        )}
                    </span>
                );
            }
            default:
                return null;
        }
    };

    const loadProjects = async () => {
        setIsLoading(true);
        try {
            // Lista de projetos do sistema: mostra os quatro tipos por definição.
            const data = await projectService.listProjects({ clientId, organizationId, includeOrphans: true, classifications: 'ALL' });
            const loadedProjects = (data as ProjectSummary[]) || [];
            setProjects(loadedProjects);

            if (loadedProjects.length > 0) {
                const counts = await projectService.getOrderCounts(loadedProjects.map((p: ProjectSummary) => p.id));
                setOrderCounts(counts);
            }
        } catch (error) {
            console.error("Erro ao listar orçamentos:", error);
        } finally {
            setIsLoading(false);
        }
    };

    React.useEffect(() => {
        const updateProjects = async () => {
            if (projectsProp) {
                setProjects(projectsProp);
                setIsLoading(true);
                try {
                    if (projectsProp.length > 0) {
                        const counts = await projectService.getOrderCounts(projectsProp.map(p => p.id));
                        setOrderCounts(counts);
                    }
                } catch (error) {
                    console.error("Erro ao carregar contagem de pedidos:", error);
                } finally {
                    setIsLoading(false);
                }
            } else {
                loadProjects();
            }
        };
        updateProjects();
    }, [projectsProp, clientId, organizationId]);

    // Sem organização ativa ("Todas as organizações") o mapa não é bloqueado — o service
    // simplesmente não filtra e a RLS recorta (CLAUDE.md regra #5).
    React.useEffect(() => {
        let cancelled = false;
        empreendimentoService.mapObrasToEmpreendimentos(organizationId)
            .then(map => { if (!cancelled) setEmpreendimentoByProject(map); })
            .catch(() => { if (!cancelled) setEmpreendimentoByProject({}); });
        return () => { cancelled = true; };
    }, [organizationId]);

    const handleDelete = async (id: string, name: string) => {
        const effectiveOrders = getEffectiveOrderCount(id);
        if (effectiveOrders > 0) {
            notify(`Não é possível excluir "${name}" pois existem ${effectiveOrders} pedido(s) vinculados a esta obra ou orçamentos relacionados.`, 'error');
            return;
        }

        const itemLabel = isObraContext ? 'obra' : (isPlanejamentoContext ? 'planejamento' : 'orçamento');
        const ok = await confirm({
            title: `Excluir ${itemLabel}?`,
            message: `Tem certeza que deseja excluir o ${itemLabel} "${name}"? Essa ação não pode ser desfeita.`,
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;

        try {
            await projectService.deleteProject(id);
            setProjects(projects.filter(p => p.id !== id));
        } catch (error: unknown) {
            console.error("Erro ao excluir orçamento:", error);
            const err = error as Error;
            notify(err.message || "Erro ao excluir o orçamento.", 'error');
        }
    };

    const handleEdit = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        onEditProject(id);
    };

    const handleDuplicate = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        duplicar(id);
    };
    // Planejamento duplica pelo painel (nome e confirmação; a cópia ganha código próprio — o
    // "Duplicar" direto copiava o código e deixava dois "001"). Os outros tipos seguem como eram.
    const duplicar = (id: string) => {
        if (isPlanejamentoContext) setNovoPlanejamento({ origem: 'duplicar', copiarDe: id });
        else onDuplicateProject(id);
    };

    const handleExport = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        onExportProject(id);
    };

    const [tipoFilter, setTipoFilter] = React.useState<TipoObra | ''>('');

    const filteredProjects = React.useMemo(() => {
        let result = tabProjects
            .filter(p => {
                // Projeto de sistema já sai no store — utils/systemProjects.ts
                // Busca no que a linha MOSTRA (crítica 2026-11-14): o código lido na 1ª coluna ("004")
                // não achava nada, nem a obra vinculada. Cliente = texto da célula (pode vir da obra).
                const termo = normalizarBusca(searchTerm);
                const matchesSearch = !termo || [
                    p.code || p.settings?.code,
                    p.name,
                    getClientCellValue(p, projects, activeTab),
                    findLinkedProject(p, projects)?.name || p.settings?.linkedProjectName,
                ].some(v => normalizarBusca(v).includes(termo));

                const matchesTipo = !tipoFilter || p.settings?.tipoObra === tipoFilter;

                return matchesSearch && matchesTipo;
            });

        result = applyFilterRules(result, advancedFilters.rules, advancedFields, (p, key) => getAdvancedFilterValue(p, key, projects, activeTab));

        return result.sort((a, b) => {
                if (sortColumn) {
                    let valA: string | number | undefined, valB: string | number | undefined;

                    switch (sortColumn) {
                        case 'code':
                            valA = parseInt((a.code || a.settings?.code || ''), 10);
                            valB = parseInt((b.code || b.settings?.code || ''), 10);
                            if (!isNaN(valA as number) && !isNaN(valB as number)) {
                                return sortDirection === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
                            }
                            break;
                        case 'name':
                            return sortDirection === 'asc'
                                ? a.name.localeCompare(b.name)
                                : b.name.localeCompare(a.name);
                        case 'updated':
                            valA = new Date(a.updated_at || a.created_at || 0).getTime();
                            valB = new Date(b.updated_at || b.created_at || 0).getTime();
                            return sortDirection === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
                        case 'created':
                            valA = new Date(a.created_at || 0).getTime();
                            valB = new Date(b.created_at || 0).getTime();
                            return sortDirection === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
                        case 'client':
                            // Ordena pelo que a célula mostra (Obra Própria, cliente da vinculada).
                            valA = getClientCellValue(a, projects, activeTab);
                            valB = getClientCellValue(b, projects, activeTab);
                            return sortDirection === 'asc'
                                ? (valA as string).localeCompare(valB as string)
                                : (valB as string).localeCompare(valA as string);
                        case 'status-obra':
                            // No Diário a coluna é "Total Registros" (dias), não o status da obra.
                            if (isDiaryContext) {
                                valA = a.settings?.diaryEntries?.length || 0;
                                valB = b.settings?.diaryEntries?.length || 0;
                                return sortDirection === 'asc' ? valA - valB : valB - valA;
                            }
                            valA = a.settings?.obraStatus || '';
                            valB = b.settings?.obraStatus || '';
                            return sortDirection === 'asc'
                                ? (valA as string).localeCompare(valB as string)
                                : (valB as string).localeCompare(valA as string);
                        case 'status-budget':
                            valA = a.settings?.budgetStatus || '';
                            valB = b.settings?.budgetStatus || '';
                            return sortDirection === 'asc'
                                ? (valA as string).localeCompare(valB as string)
                                : (valB as string).localeCompare(valA as string);
                        case 'tipo-obra': {
                            const tipoA = a.settings?.tipoObra ? (TIPO_OBRA_LABELS[a.settings.tipoObra as TipoObra] || a.settings.tipoObra) : '';
                            const tipoB = b.settings?.tipoObra ? (TIPO_OBRA_LABELS[b.settings.tipoObra as TipoObra] || b.settings.tipoObra) : '';
                            return sortDirection === 'asc' ? tipoA.localeCompare(tipoB) : tipoB.localeCompare(tipoA);
                        }
                        case 'organization': {
                            const orgA = organizacaoDaLinha(a) || '';
                            const orgB = organizacaoDaLinha(b) || '';
                            return sortDirection === 'asc' ? orgA.localeCompare(orgB) : orgB.localeCompare(orgA);
                        }
                        case 'valor-total':
                        case 'base-preco':
                        case 'bdi':
                        case 'area':
                        case 'padrao':
                        case 'local':
                        case 'previsto-inicio':
                        case 'previsto-termino':
                            // Pelo mesmo valor que a célula mostra; sem dado vai para o fim.
                            return compararValores(
                                valorDaColunaDoOrcamento(sortColumn, a.settings, valorTotalPorProjeto[a.id]).ordem,
                                valorDaColunaDoOrcamento(sortColumn, b.settings, valorTotalPorProjeto[b.id]).ordem,
                                sortDirection,
                            );
                        case 'planta':
                            // Pelo nome da planta, como a célula mostra; sem planta vai para o fim.
                            return compararValores(
                                plantasDosOrcamentos.plantas.get(a.id)?.study.name ?? null,
                                plantasDosOrcamentos.plantas.get(b.id)?.study.name ?? null,
                                sortDirection,
                            );
                        case 'empreendimento': {
                            const empA = empreendimentoByProject[a.id]?.name || '';
                            const empB = empreendimentoByProject[b.id]?.name || '';
                            return sortDirection === 'asc' ? empA.localeCompare(empB) : empB.localeCompare(empA);
                        }
                        case 'avanco':
                        case 'prazo':
                        case 'termino':
                        case 'inicio': {
                            // Planejamento: pelos mesmos indicadores das células. Sem indicador
                            // (calculando/sem datas) vai sempre para o fim, nos dois sentidos.
                            const ia = indicadoresPlan.porProjeto[a.id];
                            const ib = indicadoresPlan.porProjeto[b.id];
                            const chave = (ind: IndicadoresDePrazo | undefined): number | string | null => {
                                if (!ind) return null;
                                if (sortColumn === 'avanco') return ind.temDatas ? ind.avancoFisicoPct : null;
                                if (sortColumn === 'prazo') return ordemDoPrazo(ind);
                                const d = sortColumn === 'termino' ? ind.fimPrevisto : ind.inicioPrevisto;
                                return d || null;
                            };
                            const ka = chave(ia), kb = chave(ib);
                            if (ka === null && kb === null) return 0;
                            if (ka === null) return 1;
                            if (kb === null) return -1;
                            const cmp = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb));
                            return sortDirection === 'asc' ? cmp : -cmp;
                        }
                        case 'lock': {
                            // Aproximação direta (orderCounts), não a contagem em cascata de
                            // getEffectiveOrderCount — suficiente para ordenar bloqueado/livre.
                            const lockA = (orderCounts[a.id] || 0) > 0 ? 1 : 0;
                            const lockB = (orderCounts[b.id] || 0) > 0 ? 1 : 0;
                            return sortDirection === 'asc' ? lockA - lockB : lockB - lockA;
                        }
                    }
                }

                // Sem coluna selecionada: Obras ordenam por código (padrão do módulo);
                // as demais telas ordenam pela mais recentemente atualizada (§6.4).
                if (isObraContext) {
                    const codeA = parseInt((a.code || a.settings?.code || ''), 10);
                    const codeB = parseInt((b.code || b.settings?.code || ''), 10);
                    const hasA = !isNaN(codeA);
                    const hasB = !isNaN(codeB);
                    if (hasA && hasB) return codeA - codeB;
                    if (hasA) return -1;
                    if (hasB) return 1;
                    return a.name.localeCompare(b.name);
                }
                return new Date(b.updated_at || b.created_at || 0).getTime() - new Date(a.updated_at || a.created_at || 0).getTime();
            });
    }, [tabProjects, projects, searchTerm, tipoFilter, activeTab, classificationFilter, sortColumn, sortDirection, advancedFilters.rules, advancedFields, isDiaryContext, organizations, organizacoesDoStore, orderCounts, empreendimentoByProject, indicadoresPlan.porProjeto, valorTotalPorProjeto, plantasDosOrcamentos.plantas]);

    const stats = React.useMemo(() => {
        const total = filteredProjects.length;
        const inProgress = filteredProjects.filter(p => 
            p.settings?.obraStatus === 'Em andamento' || 
            p.settings?.budgetStatus === 'Em Andamento' || 
            !p.settings?.budgetStatus // assume em andamento if not set yet
        ).length;
        const concluded = filteredProjects.filter(p => 
            p.settings?.obraStatus === 'Concluída' || 
            p.settings?.budgetStatus === 'Fechado'
        ).length;
        const recent = filteredProjects.filter(p => {
            if (!p.created_at) return false;
            const diff = new Date().getTime() - new Date(p.created_at).getTime();
            return diff < 30 * 24 * 60 * 60 * 1000;
        }).length;
        return { total, inProgress, concluded, recent };
    }, [filteredProjects]);

    const getLinkedProjectData = (project: ProjectSummary) => findLinkedProject(project, projects);

    const getLinkedPlanning = (project: ProjectSummary) => {
        // 1. Helper: recursive discovery of the root Obra ID
        const findObraId = (p: ProjectSummary): string | null => {
            if (p.settings?.classification === 'OBRA') return p.id;
            if (p.settings?.linkedProjectId) {
                const linked = projects.find(op => op.id === p.settings?.linkedProjectId);
                if (linked) return findObraId(linked);
            }
            if (p.settings?.linkedProjectName) {
                const linkedByName = projects.find(op => op.name === p.settings?.linkedProjectName && op.settings?.classification === 'OBRA');
                if (linkedByName) return linkedByName.id;
            }
            return null;
        };

        // 2. Direct manual link to a Planning
        if (project.settings?.linkedProjectId) {
            const target = projects.find(p => p.id === project.settings?.linkedProjectId);
            if (target && target.settings?.classification === 'PLANEJAMENTO') {
                return { project: target, type: 'manual' as const };
            }
        }

        // 3. Recursive Discovery via Obra Root
        const obraId = findObraId(project);
        if (obraId) {
            const rootObra = projects.find(p => p.id === obraId);
            // Collect all sibling IDs under this Obra (the Obra itself + all budgets/diaries linked to it)
            const siblingIds = new Set<string>();
            siblingIds.add(obraId);
            if (rootObra) {
                projects.forEach(p => {
                    if (p.settings?.linkedProjectId === obraId || p.settings?.linkedProjectName === rootObra.name) {
                        siblingIds.add(p.id);
                    }
                });
            }
            // Find any Planning that links to ANY sibling (Obra, Orçamento, etc.)
            const planning = projects.find(p =>
                p.settings?.classification === 'PLANEJAMENTO' &&
                (siblingIds.has(p.settings?.linkedProjectId || '') || (rootObra && p.settings?.linkedProjectName === rootObra.name))
            );
            if (planning) return { project: planning, type: 'auto' as const };
        }

        return null;
    };

    const getLinkedBudgets = (obraId: string) => {
        const obra = projects.find(op => op.id === obraId);
        return projects.filter(p =>
            (p.settings?.linkedProjectId === obraId || p.settings?.linkedProjectName === obra?.name) &&
            (p.settings?.classification === 'ORCAMENTO' || !p.settings?.classification) &&
            !p.code && !p.settings?.code
        );
    };

    // Retorna uma Obra com o mesmo cliente que poderia ser vinculada a este Orçamento (sem link atual)
    const getSuggestedObraForOrcamento = (project: ProjectSummary): ProjectSummary | null => {
        if (project.settings?.classification === 'OBRA') return null;
        if (project.settings?.linkedProjectId || project.settings?.linkedProjectName) return null;
        const client = project.settings?.client?.trim();
        if (!client) return null;
        return projects.find(p =>
            p.settings?.classification === 'OBRA' &&
            p.settings?.client?.trim() === client &&
            p.id !== project.id
        ) || null;
    };

    // Retorna Orçamentos com o mesmo cliente que poderiam ser vinculados a esta Obra (sem link atual)
    const getSuggestedBudgetsForObra = (project: ProjectSummary): ProjectSummary[] => {
        const client = project.settings?.client?.trim();
        if (!client) return [];
        return projects.filter(p =>
            (p.settings?.classification === 'ORCAMENTO' || !p.settings?.classification) &&
            p.settings?.client?.trim() === client &&
            !p.settings?.linkedProjectId &&
            !p.settings?.linkedProjectName &&
            p.id !== project.id
        );
    };

    const getEffectiveOrderCount = (projectId: string) => {
        const project = projects.find(p => p.id === projectId);
        if (!project) return 0;

        // 1. Pedidos diretos
        let total = orderCounts[projectId] || 0;

        // 2. Se for uma OBRA, somar pedidos de todos os ORÇAMENTOS vinculados
        if (project.settings?.classification === 'OBRA') {
            const linkedBudgets = getLinkedBudgets(projectId);
            linkedBudgets.forEach(b => {
                total += orderCounts[b.id] || 0;
            });
        }

        // 3. Se for um ORÇAMENTO, somar pedidos da OBRA mestre
        if (project.settings?.classification !== 'OBRA') {
            const masterObraId = project.settings?.linkedProjectId || projects.find(p => p.name === project.settings?.linkedProjectName && p.settings?.classification === 'OBRA')?.id;
            if (masterObraId) {
                total += orderCounts[masterObraId] || 0;
            }
        }

        return total;
    };

    // "Agrupar" (guia de UI §6.12) — listas de Orçamentos (pedido de 2026-11-14) e de
    // Planejamento (item 4 da crítica de 2026-11-14): campo, ordem dos grupos e recolher/
    // expandir todos. Obras e Diário não ganharam o controle. Os grupos saem da
    // lista já filtrada e ordenada; é recorte de exibição, não reconsulta (§6.12).
    // O rótulo do grupo é o MESMO texto da célula (status capitalizado, tipo traduzido,
    // bloqueio em cascata com a obra mestre).
    // Recorte pelos cards (só Orçamentos). Estado da sessão, não persistido: voltar à tela com a
    // lista recortada por um card esquecido parece dado sumido. Aplicado DEPOIS de busca/filtro,
    // com as mesmas regras das células (obra vinculada; pedidos em cascata com a obra mestre).
    const [recorte, setRecorte] = React.useState<RecorteOrcamento | null>(null);
    const recorteAtivo = isOrcamentoContext ? recorte : null;
    const agoraMs = Date.now();
    const passaNoRecorte = (p: ProjectSummary, r: RecorteOrcamento): boolean => {
        if (r === 'sem-obra') return !getLinkedProjectData(p) && !p.settings?.linkedProjectName;
        if (r === 'parados') return agoraMs - new Date(p.updated_at || p.created_at || 0).getTime() > TRINTA_DIAS_MS;
        return getEffectiveOrderCount(p.id) > 0;
    };
    const contagemRecorte: Record<RecorteOrcamento, number> = { 'sem-obra': 0, parados: 0, 'com-pedidos': 0 };
    if (isOrcamentoContext) {
        for (const r of RECORTES_ORCAMENTO) contagemRecorte[r.key] = filteredProjects.filter(p => passaNoRecorte(p, r.key)).length;
    }
    // Recorte pelos cards de Planejamento — mesmas regras de sessão do de Orçamentos. A conta
    // precisa do orçamento de cada planejamento (busca leve no hook); enquanto carrega ou se
    // falhar, o card diz isso e nada é recortado.
    const [recortePlan, setRecortePlan] = React.useState<RecortePlanejamento | null>(null);
    const hojePlan = hojeLocalISO();
    const recortePlanAtivo = isPlanejamentoContext && indicadoresPlan.estado === 'pronto' ? recortePlan : null;
    const contagemRecortePlan: Record<RecortePlanejamento, number> = { vencidos: 0, 'atraso-15': 0, 'terminam-30': 0, 'sem-baseline': 0 };
    // "Tentar de novo" some quando a busca recomeça: sem isto o foco caía no <body> (2ª crítica).
    const focarCardsAposTentar = React.useRef(false);
    const gradeDeCardsPlan = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        if (!focarCardsAposTentar.current || indicadoresPlan.estado === 'erro') return;
        const primeiro = gradeDeCardsPlan.current?.querySelector<HTMLElement>('button');
        if (!primeiro) return;
        focarCardsAposTentar.current = false;
        primeiro.focus();
    }, [indicadoresPlan.estado]);
    if (isPlanejamentoContext && indicadoresPlan.estado === 'pronto') {
        for (const r of RECORTES_PLANEJAMENTO) contagemRecortePlan[r.key] = filteredProjects.filter(p => passaNoRecortePlanejamento(indicadoresPlan.porProjeto[p.id], r.key, hojePlan)).length;
    }

    const projetosNaTela = recorteAtivo
        ? filteredProjects.filter(p => passaNoRecorte(p, recorteAtivo))
        : recortePlanAtivo
            ? filteredProjects.filter(p => passaNoRecortePlanejamento(indicadoresPlan.porProjeto[p.id], recortePlanAtivo, hojePlan))
            : filteredProjects;

    // Planejamento ganhou o mesmo Agrupar (item 4 do plano de 2026-11-14), com os campos da
    // própria tabela (Prazo, mês de término, obra, cliente) e chave própria no navegador.
    const temAgrupar = (isOrcamentoContext || isPlanejamentoContext) && viewMode === 'list';
    const agrupamento = useAgrupamento<CampoAgruparOrcamento | CampoAgruparPlanejamento>(
        isPlanejamentoContext ? 'projectListGroupBy:planejamento' : 'projectListGroupBy:orcamentos');
    const opcoesAgrupar: { value: CampoAgruparOrcamento | CampoAgruparPlanejamento; label: string }[] =
        isPlanejamentoContext ? OPCOES_AGRUPAR_PLANEJAMENTO : OPCOES_AGRUPAR_ORCAMENTO;
    const campoAgrupar: CampoAgruparOrcamento | CampoAgruparPlanejamento | 'none' =
        temAgrupar && opcoesAgrupar.some(o => o.value === agrupamento.campo)
            ? agrupamento.campo
            : 'none';
    const gruposDaLista = campoAgrupar === 'none' ? []
        : isPlanejamentoContext
            ? agruparPlanejamentos(projetosNaTela, campoAgrupar as CampoAgruparPlanejamento, agrupamento.direcao, {
                indicadores: p => indicadoresPlan.porProjeto[p.id],
                semIndicadores: indicadoresPlan.estado === 'erro' ? 'Sem dados' : 'Calculando',
                obra: p => findLinkedProject(p, projects)?.name || p.settings?.linkedProjectName,
                cliente: p => getClientCellValue(p, projects, activeTab),
            })
            : agruparOrcamentos(projetosNaTela, campoAgrupar as CampoAgruparOrcamento, agrupamento.direcao, {
                status: p => (p.settings?.budgetStatus ? capitalizeStatus(p.settings.budgetStatus) : ''),
                statusObra: p => p.settings?.obraStatus,
                bloqueado: p => getEffectiveOrderCount(p.id) > 0,
                tipoObra: p => (p.settings?.tipoObra ? (TIPO_OBRA_LABELS[p.settings.tipoObra as TipoObra] || p.settings.tipoObra) : ''),
            });
    const linhasDoCorpo: EntradaDaTela<ProjectSummary>[] = campoAgrupar === 'none'
        ? projetosNaTela.map((item, indice) => ({ tipo: 'linha', item, indice }))
        : entradasDaPagina(gruposDaLista, agrupamento.recolhidos);

    // Abrir um registro troca de tela; ao voltar, o foco vai para a linha de onde a pessoa saiu
    // (crítica de Planejamento 2026-11-14, item 5: o foco caía no <body> e quem usa teclado
    // recomeçava do topo). sessionStorage: vale só para esta aba e esta volta.
    const chaveUltimaAberta = `projectList:ultimaAberta:${classificationFilter ?? activeTab}`;
    const abrirRegistro = (id: string) => {
        try { sessionStorage.setItem(chaveUltimaAberta, id); } catch { /* sem storage: só não devolve o foco */ }
        if (onRowClick) onRowClick(id); else onEditProject(id);
    };
    const carregandoLista = isLoading || !!isExternalLoading;
    React.useEffect(() => {
        if (carregandoLista || projetosNaTela.length === 0) return;
        let id: string | null = null;
        try { id = sessionStorage.getItem(chaveUltimaAberta); } catch { return; }
        if (!id) return;
        const idSeguro = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/"/g, '\\"');
        const alvo = document.querySelector<HTMLElement>(`[data-project-id="${idSeguro}"]`);
        if (!alvo) return;
        try { sessionStorage.removeItem(chaveUltimaAberta); } catch { /* idem */ }
        alvo.focus({ preventScroll: true });
        alvo.scrollIntoView?.({ block: 'nearest' });
    }, [carregandoLista, projetosNaTela.length, chaveUltimaAberta]);

    return (
        <div className="space-y-6">
            {!hideHeader && (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    <div className="min-w-0 flex-[1_1_20rem]">
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">
                            {isObraContext ? 'Obras' : (isPlanejamentoContext ? 'Planejamentos' : (isDiarioContext ? 'Gestão de Diário de Obras' : 'Orçamentos'))}
                        </h1>
                        <p className="text-gray-500 text-sm mt-1.5 font-medium">{textos.subtitulo}</p>
                    </div>
                    {/* Variante compacta do CTA primário (ui_ux_guia_unificado.md §17) */}
                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                        {/* Planejamento sem "Importar Excel" (o modal lê a ficha de um ORÇAMENTO — PR #449)
                            e sem "Importar cronograma" separado: importar é uma das origens do
                            "Novo planejamento" (2ª crítica, publicação 2). */}
                        {!isPlanejamentoContext && (
                            <button
                                onClick={() => setIsImportModalOpen(true)}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-[6px] hover:bg-emerald-600 hover:text-white font-medium text-[13px] transition-all active:scale-95"
                            >
                                <FileSpreadsheet className="w-4 h-4" />
                                Importar Excel
                            </button>
                        )}
                        <button
                            data-abre-novo-projeto
                            onClick={() => (isPlanejamentoContext
                                ? setNovoPlanejamento({ origem: 'branco' })
                                : onNewProject(classificationFilter || (activeTab === 'templates' ? 'OBRA' : 'ORCAMENTO')))}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
                        >
                            <Plus className="w-[15px] h-[15px]" />
                            {textos.novo}
                        </button>
                    </div>
                </div>
            )}

            {!classificationFilter && (
                <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                    <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                        <button type="button" role="tab" aria-selected={activeTab === 'budgets'} tabIndex={activeTab === 'budgets' ? 0 : -1}
                            onClick={() => setActiveTab('budgets')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center px-3 h-7 text-sm font-medium rounded-[6px] whitespace-nowrap transition-all ${activeTab === 'budgets'
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-gray-700 hover:text-gray-900'
                                }`}
                        >
                            <FolderOpen className="w-4 h-4 mr-2" />
                            Orçamentos
                        </button>
                        <button type="button" role="tab" aria-selected={activeTab === 'templates'} tabIndex={activeTab === 'templates' ? 0 : -1}
                            onClick={() => setActiveTab('templates')}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center px-3 h-7 text-sm font-medium rounded-[6px] whitespace-nowrap transition-all ${activeTab === 'templates'
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-gray-700 hover:text-gray-900'
                                }`}
                        >
                            <Copy className="w-4 h-4 mr-2" />
                            Obras / Modelos
                        </button>
                    </div>
                </div>
            )}

            {/* KPIs genéricos desta tabela — só quando o pai não já mostra seus próprios KPIs
                (Diário usa DiaryDashboard, com hideHeader=true; mostrar os dois juntos duplicava a
                informação). Planejamento tem os seus recortes logo abaixo. */}
            {!hideHeader && isOrcamentoContext && (
                // Cada card é um botão (teclado e leitor de tela: aria-pressed diz se está filtrando).
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                    {RECORTES_ORCAMENTO.map(r => {
                        const ativo = recorteAtivo === r.key;
                        const icone = r.icone === 'link' ? <Link2 className="w-4 h-4" /> : r.icone === 'relogio' ? <Clock className="w-4 h-4" /> : <Lock className="w-4 h-4" />;
                        return (
                            <button
                                key={r.key}
                                type="button"
                                aria-pressed={ativo}
                                onClick={() => setRecorte(ativo ? null : r.key)}
                                title={ativo ? 'Mostrar todos os orçamentos' : r.dica}
                                className={`text-left rounded-xl transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${ativo ? 'ring-2 ring-blue-500' : 'hover:shadow-sm'}`}
                            >
                                <KpiCard
                                    label={r.label}
                                    value={contagemRecorte[r.key]}
                                    sub={ativo ? 'Filtrando a lista · clique para ver todos' : `de ${filteredProjects.length} · clique para filtrar`}
                                    icon={icone}
                                    color={r.cor}
                                    className="h-full"
                                />
                            </button>
                        );
                    })}
                </div>
            )}
            {isPlanejamentoContext && indicadoresPlan.estado === 'erro' && (
                // Falha da busca do orçamento: UMA mensagem com "Tentar de novo" (guia §4.5.1),
                // não quatro cards repetindo "Falhou" (passada final da crítica de 2026-11-14).
                <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-white rounded-[10px] border border-gray-200 px-4 py-3 mb-3 text-sm text-gray-700">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                    <span>Não foi possível carregar o orçamento dos planejamentos para calcular os prazos.</span>
                    <button type="button" onClick={() => { focarCardsAposTentar.current = true; indicadoresPlan.tentarDeNovo(); }} className="font-medium text-blue-600 hover:text-blue-800 hover:underline">
                        Tentar de novo
                    </button>
                </div>
            )}
            {isPlanejamentoContext && indicadoresPlan.estado !== 'erro' && (
                // Planejamento: os cards moram aqui porque filtram ESTA lista. Sem `disabled`
                // enquanto calcula — botão desabilitado esconde o title que diz o motivo.
                // 2×2 no celular: 4 cards empilhados ocupavam a tela de 390 px inteira (item 7).
                <div ref={gradeDeCardsPlan} className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3" aria-busy={indicadoresPlan.estado === 'carregando'}>
                    {RECORTES_PLANEJAMENTO.map(r => {
                        const pronto = indicadoresPlan.estado === 'pronto';
                        const ativo = recortePlanAtivo === r.key;
                        const icone = r.icone === 'vencido' ? <CalendarX2 className="w-4 h-4" />
                            : r.icone === 'atraso' ? <AlertTriangle className="w-4 h-4" />
                            : r.icone === 'relogio' ? <Clock className="w-4 h-4" />
                            : <CalendarOff className="w-4 h-4" />;
                        const valor = pronto ? contagemRecortePlan[r.key] : '—';
                        // Legendas curtas (4 lado a lado e 2×2 no celular); a explicação longa vai no title.
                        const sub = !pronto ? 'Calculando…'
                            : ativo ? 'Filtrando · ver todos'
                            : `de ${filteredProjects.length} · filtrar`;
                        return (
                            <button
                                key={r.key}
                                type="button"
                                aria-pressed={pronto ? ativo : undefined}
                                aria-disabled={!pronto ? true : undefined}
                                onClick={() => { if (pronto) setRecortePlan(ativo ? null : r.key); }}
                                title={!pronto ? 'Calculando — aguarde um instante' : ativo ? 'Mostrar todos os planejamentos' : r.dica}
                                className={`text-left rounded-xl transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${ativo ? 'ring-2 ring-blue-500' : pronto ? 'hover:shadow-sm' : 'cursor-wait'}`}
                            >
                                {/* Número um degrau maior (size lg, §4) e zero em cinza: zero não é alarme. */}
                                <KpiCard
                                    label={r.label}
                                    value={valor}
                                    sub={sub}
                                    icon={icone}
                                    color={pronto && valor !== 0 ? r.cor : 'gray'}
                                    size="lg"
                                    className="h-full"
                                />
                            </button>
                        );
                    })}
                </div>
            )}
            {!hideHeader && !isOrcamentoContext && !isPlanejamentoContext && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                    <KpiCard label="Total" value={stats.total} sub="Registros visíveis" icon={<FolderOpen className="w-5 h-5" />} color="blue" />
                    <KpiCard label="Em Andamento" value={stats.inProgress} sub="Ativos no momento" icon={<Clock className="w-5 h-5" />} color="amber" />
                    <KpiCard label="Concluídos" value={stats.concluded} sub="Finalizados / fechados" icon={<CheckCircle2 className="w-5 h-5" />} color="emerald" />
                    <KpiCard label="Recentes" value={stats.recent} sub="Criados nos últimos 30 dias" icon={<Calendar className="w-5 h-5" />} color="violet" />
                </div>
            )}

            {/* Toolbar acoplada dentro do card da tabela (mesmo padrão do ÒPURA Docs/GED):
                régua de controles §5.1 (escala compacta §16) separada da tabela por border-b. */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden flex flex-col">
              <div className="p-2 border-b border-gray-100">
                {/* Celular: busca na 1ª linha e os controles quebrando em linhas alinhadas à
                    esquerda — antes cada controle ia sozinho numa linha, centralizado (item 7). */}
                <div className="flex flex-wrap md:flex-nowrap gap-2.5 items-center">
                <div className="relative w-full md:w-auto md:flex-1 min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Buscar por código, nome, cliente ou obra…"
                        aria-label="Buscar por código, nome, cliente ou obra"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        // placeholder:text-gray-500 — sem ele o navegador usava o cinza padrão (3,0:1, abaixo do AA).
                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                    />
                </div>

                {isObraContext && (
                    <select
                        value={tipoFilter}
                        onChange={(e) => setTipoFilter(e.target.value as TipoObra | '')}
                        className="h-9 text-sm font-normal text-gray-700 bg-white border border-gray-300 rounded-[6px] px-3 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                    >
                        <option value="">Todos os tipos</option>
                        {(Object.keys(TIPO_OBRA_LABELS) as TipoObra[]).map(k => (
                            <option key={k} value={k}>{TIPO_OBRA_LABELS[k]}</option>
                        ))}
                    </select>
                )}

                {/* Dropdown "Ordenar" removido: toda coluna ordenável já ordena pelo próprio
                    cabeçalho (ui_ux_guia_unificado.md §6.4); default sem coluna selecionada
                    ficou dentro do .sort() (mais recente primeiro / código para Obras). */}
                <div className="flex items-center h-9">
                    <AdvancedFilterPanel fields={advancedFields} state={advancedFilters} />
                </div>

                {/* Agrupar (§6.12): logo depois do Filtro avançado. Só no modo lista — no modo
                    blocos não há linha para agrupar (mesma regra do autofit, mais abaixo). */}
                {temAgrupar && (
                    <AgruparControles
                        opcoes={opcoesAgrupar}
                        campo={campoAgrupar}
                        onCampo={agrupamento.setCampo}
                        direcao={agrupamento.direcao}
                        onDirecao={agrupamento.setDirecao}
                        chavesDosGrupos={gruposDaLista.map(g => g.key)}
                        algumRecolhido={agrupamento.recolhidos.size > 0}
                        onAlternarTodos={agrupamento.alternarTodos}
                        title={isPlanejamentoContext ? 'Agrupar os planejamentos' : 'Agrupar os orçamentos'}
                    />
                )}

                <button
                    onClick={loadProjects}
                    className="h-9 w-9 shrink-0 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                    title="Atualizar dados"
                    aria-label="Atualizar dados"
                >
                    <RefreshCw className="w-4 h-4" />
                </button>

                <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                    <ColumnConfigButton
                        // Mesmo rótulo do cabeçalho da tabela (que muda por contexto): a janela dizia
                        // "Nome"/"Vinculado" e a tabela "Orçamento"/"Obra Vinculada" (crítica 2026-11-14).
                        columns={contextColumns.filter(c => c.key !== 'actions').map(c => ({ ...c, label: PROJECT_COLUMN_HEADERS[c.key]?.label ?? c.label }))}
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
                            className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-500 hover:text-gray-700 transition-all"
                            title="Ajustar largura das colunas ao conteúdo"
                            aria-label="Ajustar largura das colunas ao conteúdo"
                        >
                            <MoveHorizontal className="w-4 h-4" />
                        </button>
                    )}
                    <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
                    <button
                        onClick={() => setViewMode('grid')}
                        aria-pressed={viewMode === 'grid'}
                        aria-label="Visualização em grade"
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
                        aria-pressed={viewMode === 'list'}
                        aria-label="Visualização em lista"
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
              </div>

            {(isLoading || isExternalLoading) ? (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-2 text-gray-500">Carregando...</p>
                </div>
            ) : projetosNaTela.length === 0 ? (
                <div className="text-center py-12">
                    <FolderOpen className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    {/* h2, não h3: logo abaixo do h1 da tela (salto de nível, crítica 2026-11-14). */}
                    <h2 className="text-lg font-bold text-gray-900 mb-2">{textos.nenhum}</h2>
                    {/* Há registros na aba, mas a busca/o tipo/o filtro avançado esconderam todos: o
                        caminho é limpar, não cadastrar. Antes, com filtro avançado e sem busca, a
                        tela mandava "cadastrar o primeiro". */}
                    {tabProjects.length > 0 ? (
                        <>
                            <p className="text-sm text-gray-500">Nenhum resultado para a busca e os filtros aplicados.</p>
                            <button
                                type="button"
                                onClick={() => { setSearchTerm(''); setTipoFilter(''); advancedFilters.clearRules(); setRecorte(null); setRecortePlan(null); }}
                                className="mt-3 text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline"
                            >
                                Limpar busca e filtros
                            </button>
                        </>
                    ) : (
                        <p className="text-sm text-gray-500">Cadastre {textos.primeiro} no botão "{textos.novo}".</p>
                    )}
                </div>
            ) : (
                viewMode === 'list' ? (
                        <div className="overflow-auto max-h-[70vh]">
                        <table ref={cols.tableRef} className={`text-left ${temColunasFixas ? 'border-separate border-spacing-0' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                {displayColumns.map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio, para a
                                    borda de "Ações" não andar a cada redimensionamento. */}
                                <col />
                                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                            </colgroup>
                            {/* thead em sentence case (§6.2) — uppercase={false} porque SortableHeader
                                força uppercase internamente por padrão. Sticky (§6.5) — bg opaco senão
                                as linhas aparecem "por trás" ao rolar. */}
                            <thead>
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {displayColumns.map(key => {
                                        const def = PROJECT_COLUMN_HEADERS[key];
                                        if (!def) return null;
                                        // As 2 colunas fixas do Diário (não fazem parte de COLUMNS/columnOrder) ficam
                                        // fora do drag — sempre logo após "linked", nunca reordenáveis.
                                        const isFixedDiaryCol = key === 'obra-vinculada' || key === 'planejamento-vinculada';
                                        return (
                                            <SortableHeader key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                                sortColumn={sortColumn} sortDirection={sortDirection}
                                                onSort={handleColumnSort}
                                                onMoveColumn={isFixedDiaryCol ? undefined : tableColumns.moveColumn}
                                                style={estiloFixo(key, true)}
                                                className={def.className + bordaLinhaTh}>
                                                <cols.ResizeHandle colKey={key} />
                                            </SortableHeader>
                                        );
                                    })}
                                    {/* espaçador — casa com o <col /> sem largura, na mesma ordem */}
                                    <th aria-hidden="true" className={`border-r border-gray-100${bordaLinhaTh}`} />
                                    <th className={`px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-700${bordaLinhaTh}`}>
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody className={temColunasFixas ? '' : 'divide-y divide-gray-200'}>
                                {linhasDoCorpo.map(e => {
                                    if (e.tipo === 'grupo') {
                                        return (
                                            <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                                colSpan={displayColumns.length + 2} onAlternar={agrupamento.alternar} semTotal />
                                        );
                                    }
                                    const project = e.item;
                                    return (
                                    <tr
                                        key={project.id}
                                        // Teclado (PRODUCT.md: AA com teclado completo, inclusive linha clicável):
                                        // até 2026-11-14 a linha só abria com o mouse — pelo Tab o foco pulava
                                        // direto para os botões de Ações.
                                        tabIndex={0}
                                        data-project-id={project.id}
                                        onClick={() => abrirRegistro(project.id)}
                                        onKeyDown={abrirPeloTeclado(() => abrirRegistro(project.id))}
                                        className="hover:bg-blue-50/30 transition-colors group cursor-pointer outline-none"
                                    >
                                        {displayColumns.map((key, iCol) => (
                                            <td
                                                key={key}
                                                style={estiloFixo(key, false)}
                                                // Célula fixa precisa de fundo opaco (o resto da linha rola por baixo);
                                                // #fafcff = o blue-50/30 do hover da linha já composto sobre o branco.
                                                className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0${bordaLinhaTd} ${SOMBRA_BASE} ${iCol === 0 ? FOCO_PRIMEIRA : FOCO_MEIO} ${colunasFixas[key] ? 'bg-white group-hover:bg-[#fafcff]' : ''}`}
                                            >
                                                {renderProjectCell(key, project)}
                                            </td>
                                        ))}
                                        {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                        <td aria-hidden="true" className={`border-r border-gray-100${bordaLinhaTd} ${FOCO_MEIO}`}></td>
                                        <td className={`px-6 py-2.5 text-right${bordaLinhaTd} ${FOCO_ULTIMA}`}>
                                            <div onClick={(e) => e.stopPropagation()} className="flex items-center justify-end gap-1.5">
                                                {/* "Ver Detalhes" só em Obras. Em Planejamento/Diário/Orçamentos o clique
                                                    na linha já abre a ação dominante (Cronograma, Diário, Orçamento
                                                    Analítico) — §9.1. Em Orçamentos ele ainda abria o formulário de dados,
                                                    o mesmo do lápis: dois botões, um rótulo enganoso (crítica de
                                                    2026-11-14). */}
                                                {isObraContext && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); onEditProject(project.id); }}
                                                        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all"
                                                    >
                                                        Ver Detalhes
                                                    </button>
                                                )}
                                                <ActionIconButton kind="edit" title={isOrcamentoContext ? 'Editar dados do orçamento' : undefined} onClick={(e) => { e.stopPropagation(); onEditProject(project.id); }} />
                                                <ActionIconButton
                                                    kind="duplicate"
                                                    title={isObraContext ? 'Duplicar Obra' : isPlanejamentoContext ? 'Duplicar Planejamento' : isDiaryContext ? 'Duplicar Diário' : 'Duplicar Orçamento'}
                                                    onClick={(e) => { e.stopPropagation(); duplicar(project.id); }}
                                                />
                                                <InlineDisclosureMenu
                                                    menuItems={[
                                                        {
                                                            icon: <HugeiconsIcon icon={FileDownloadIcon} size={18} />,
                                                            label: 'Exportar Excel',
                                                            onClick: () => onExportProject(project.id),
                                                        },
                                                    ]}
                                                    showDelete
                                                    onDelete={() => handleDelete(project.id, project.name)}
                                                    deleteDisabled={getEffectiveOrderCount(project.id) > 0}
                                                    deleteDisabledTitle={getEffectiveOrderCount(project.id) > 0 ? 'Não pode ser excluído: tem pedidos vinculados' : undefined}
                                                />
                                            </div>
                                        </td>
                                    </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-4">
                        {projetosNaTela.map(project => (
                            <div
                                key={project.id}
                                tabIndex={0}
                                data-project-id={project.id}
                                onClick={() => abrirRegistro(project.id)}
                                onKeyDown={abrirPeloTeclado(() => abrirRegistro(project.id))}
                                className="bg-white rounded-[10px] border border-gray-200 shadow-sm hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group flex flex-col outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                            >
                                <div className="p-5 flex-1">
                                    <div className="flex items-start justify-between mb-4">
                                        {isPlanejamentoContext ? (() => {
                                            // A situação no lugar da pasta (igual em todos os cards): o card diz de
                                            // relance o que pede atenção (2ª crítica). O texto ao lado já a nomeia.
                                            const ind = indicadoresPlan.porProjeto[project.id];
                                            const { Icone, bolha } = ind ? ICONE_DA_SITUACAO[situacaoDePrazo(ind).chave] : { Icone: Clock, bolha: 'bg-gray-100 text-gray-500' };
                                            return (
                                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${bolha}`} aria-hidden="true">
                                                    <Icone className="w-6 h-6" />
                                                </div>
                                            );
                                        })() : (
                                        <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors duration-300">
                                            <FolderOpen className="w-6 h-6" />
                                        </div>
                                        )}
                                        {/* Badges de status — texto simples colorido, sem pílula/fundo/uppercase (§8).
                                            Planejamento: a situação de prazo (mesma da coluna Prazo), não os status de
                                            orçamento/obra/pedidos — a grade repetia a contradição que o item 3 tirou
                                            da tabela (crítica 2026-11-14, item 7). */}
                                        {isPlanejamentoContext ? (
                                            <div className="flex flex-col items-end gap-1">
                                                {(() => {
                                                    const ind = indicadoresPlan.porProjeto[project.id];
                                                    if (!ind) return <span className="text-sm font-normal text-gray-500">{indicadoresPlan.estado === 'erro' ? '—' : 'Calculando…'}</span>;
                                                    const sit = situacaoDePrazo(ind);
                                                    return <span className={`text-sm font-normal ${sit.cor}`}>{sit.texto}</span>;
                                                })()}
                                            </div>
                                        ) : (
                                        <div className="flex flex-col items-end gap-1">
                                            {!isObraContext && project.settings?.budgetStatus && (
                                                <span className={`text-sm font-normal ${project.settings.budgetStatus === 'Fechado' ? 'text-emerald-700' : 'text-blue-700'}`}>
                                                    {capitalizeStatus(project.settings.budgetStatus)}
                                                </span>
                                            )}
                                            {project.settings?.obraStatus && (
                                                <span className={`text-sm font-normal ${project.settings.obraStatus === 'Concluída' ? 'text-indigo-700' :
                                                        project.settings.obraStatus === 'Não Iniciado' ? 'text-gray-600' :
                                                            'text-sky-700'}`}>
                                                    {project.settings.obraStatus}
                                                </span>
                                            )}
                                            {getEffectiveOrderCount(project.id) > 0 ? (
                                                <span className="flex items-center gap-1 text-sm font-normal text-amber-600" title={`${getEffectiveOrderCount(project.id)} pedido(s) vinculado(s) — por isso não pode ser excluído`}>
                                                    <Lock className="w-3.5 h-3.5" />
                                                    Com pedidos
                                                </span>
                                            ) : (
                                                <span className="flex items-center gap-1 text-sm font-normal text-gray-600" title="Nenhum pedido vinculado — pode ser excluído">
                                                    <Unlock className="w-3.5 h-3.5 text-gray-400" />
                                                    Sem pedidos
                                                </span>
                                            )}
                                        </div>
                                        )}
                                    </div>
                                    {!isPlanejamentoContext && project.settings?.tipoObra && (
                                        <div className="mb-3">
                                            <span className={`px-2 py-0.5 rounded border text-xs font-semibold ${TIPO_OBRA_COLORS[project.settings.tipoObra as TipoObra] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                                                {TIPO_OBRA_LABELS[project.settings.tipoObra as TipoObra] || project.settings.tipoObra}
                                            </span>
                                        </div>
                                    )}
                                    <div className="flex items-start gap-2">
                                        {(project.code || project.settings?.code) && (
                                            <span className="text-xs font-normal text-blue-700 shrink-0 mt-1">
                                                {project.code || project.settings?.code}
                                            </span>
                                        )}
                                        <h3 className="text-lg font-bold text-gray-900 group-hover:text-blue-600 transition-colors line-clamp-2 flex-1">
                                            {project.name}
                                        </h3>
                                    </div>
                                    {!isObraContext && (
                                        <p className="text-sm font-normal text-gray-500 mt-1 mb-4 flex items-center gap-1.5">
                                            {/* Mesmo cliente da coluna da tabela (getClientCellValue): o da obra vinculada vem antes. */}
                                            {project.settings?.obraPropria ? (
                                                <span className="text-indigo-700">Obra Própria</span>
                                            ) : (getClientCellValue(project, projects, activeTab) || 'Cliente não definido')}
                                        </p>
                                    )}

                                    <div className="space-y-2 pt-4 border-t border-gray-50">
                                        {isPlanejamentoContext ? (() => {
                                            const ind = indicadoresPlan.porProjeto[project.id];
                                            return (
                                                <>
                                                    {ind?.temDatas && (
                                                        <SegmentedProgress
                                                            percent={Math.round(ind.avancoFisicoPct)}
                                                            marca={ind.previstoPct}
                                                            tone="blue"
                                                            hint={`previsto ${pct0(ind.previstoPct)}`}
                                                            title={`Avanço físico real ${pct0(ind.avancoFisicoPct)} · previsto até hoje ${pct0(ind.previstoPct)}`}
                                                        />
                                                    )}
                                                    <div className="flex items-center justify-between text-xs">
                                                        <span className="text-gray-500">Término:</span>
                                                        <span className="inline-flex items-baseline gap-1.5 font-medium tabular-nums">
                                                            <span className={ind?.terminoVencidoDias != null ? 'text-red-700' : 'text-gray-700'}>{ind?.fimPrevisto ? dataCurta(ind.fimPrevisto) : '—'}</span>
                                                            {ind && ind.desvioDias !== null && ind.desvioDias !== 0 && (
                                                                <span className={ind.desvioDias > 0 ? 'text-red-700' : 'text-emerald-700'} title={desvioPorExtenso(ind.desvioDias, ind.fimBaseline)}>
                                                                    {desvioCurto(ind.desvioDias)}<span className="sr-only"> em relação à linha de base</span>
                                                                </span>
                                                            )}
                                                        </span>
                                                    </div>
                                                </>
                                            );
                                        })() : (
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-gray-500">Criado em:</span>
                                            <span className="text-gray-600 font-medium">{new Date(project.created_at || 0).toLocaleDateString('pt-BR')}</span>
                                        </div>
                                        )}
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-gray-500">Atualizado em:</span>
                                            <div className="text-right">
                                                <div className="text-gray-600 font-medium">{new Date(project.updated_at || project.created_at || 0).toLocaleDateString('pt-BR')}</div>
                                                <div className="text-xs text-gray-500">{new Date(project.updated_at || project.created_at || 0).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* O clique no card já abre a ação dominante (Orçamento Analítico, Cronograma,
                                    Diário, visão da Obra) — sem botão repetindo (§9.1). Até 2026-11-14 havia
                                    aqui um ícone "Orçamento Analítico" que fazia o mesmo que o card. */}
                                <div className="p-4 bg-gray-50 rounded-b-[10px] border-t border-gray-100 flex items-center justify-end">
                                    <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5">
                                        <ActionIconButton kind="edit" title={isOrcamentoContext ? 'Editar dados do orçamento' : 'Editar Dados'} onClick={() => onEditProject(project.id)} />
                                        <ActionIconButton
                                            kind="duplicate"
                                            title={isObraContext ? 'Duplicar Obra' : isPlanejamentoContext ? 'Duplicar Planejamento' : isDiaryContext ? 'Duplicar Diário' : 'Duplicar Orçamento'}
                                            onClick={() => duplicar(project.id)}
                                        />
                                        <InlineDisclosureMenu
                                            menuItems={[
                                                {
                                                    icon: <HugeiconsIcon icon={FileDownloadIcon} size={18} />,
                                                    label: 'Exportar Excel',
                                                    onClick: () => onExportProject(project.id),
                                                },
                                            ]}
                                            showDelete
                                            onDelete={() => handleDelete(project.id, project.name)}
                                            deleteDisabled={getEffectiveOrderCount(project.id) > 0}
                                            deleteDisabledTitle={getEffectiveOrderCount(project.id) > 0 ? 'Não pode ser excluído: tem pedidos vinculados' : undefined}
                                        />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )
            )}
            </div>
            {isPlanejamentoContext && (
                <ImportarCronogramaSheet
                    modo="criar"
                    open={!!novoPlanejamento}
                    origemInicial={novoPlanejamento?.origem}
                    copiarDe={novoPlanejamento?.copiarDe}
                    onClose={() => setNovoPlanejamento(null)}
                    orcamentos={onlyOrcamentos(projects).map(o => ({
                        id: o.id,
                        name: o.name,
                        code: o.code || o.settings?.code,
                        // Obra só quando acrescenta algo (orçamento com o nome da obra repetia "X — X").
                        obra: (n => (n && n !== o.name ? n : null))(findLinkedProject(o, projects)?.name),
                        organizacao: nomeDaOrganizacao(o),
                    }))}
                    planejamentos={onlyPlanejamentos(projects).map(pl => ({
                        id: pl.id,
                        name: pl.name,
                        code: pl.code || pl.settings?.code,
                        organizacao: nomeDaOrganizacao(pl),
                    }))}
                    onCriado={(id, nome, origem) => {
                        setNovoPlanejamento(null);
                        notify(origem === 'arquivo' ? `Planejamento "${nome}" criado com o cronograma importado.`
                            : origem === 'duplicar' ? `Planejamento "${nome}" criado como cópia.`
                            : `Planejamento "${nome}" criado — monte as datas no cronograma.`);
                        void recarregarProjetosDoStore();
                        // Abre o planejamento novo (o mesmo caminho do clique na linha).
                        if (onRowClick) onRowClick(id);
                    }}
                />
            )}
            <ExcelImportModal
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onImport={(data) => {
                    onImportProject(data);
                    setIsImportModalOpen(false);
                }}
            />
            {notification && (
                // role/aria-live: o leitor de tela anuncia o resultado (sucesso ou erro) sem tirar o foco.
                <div role={notification.type === 'error' ? 'alert' : 'status'} aria-live={notification.type === 'error' ? 'assertive' : 'polite'} className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {notification.message}
                </div>
            )}
        </div>
    );
};

export default ProjectList;
