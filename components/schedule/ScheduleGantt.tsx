import { terminoParaExibir, calendarioDoCronograma, fimDoMotorParaTrabalharAte } from '../../utils/planejamentoIndicadores';
import React, { useLayoutEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { ChevronDown, ChevronRight, Camera, ArrowRightToLine } from 'lucide-react';

import { HierarchyNode, ProjectSchedule, BudgetEntry, ResourceAllocation, SinapiType } from '../../types';
import CampoDataDaGrade from './CampoDataDaGrade';
import { OutlineRowMenu, OutlineActions } from './OutlineRowMenu';
import { TASK_NATURE_META } from '../../utils/taskNature';
import { TaskDetailModal } from './TaskDetailModal';
import { rotaDaDependencia, TipoDependencia, COMPRIMENTO_SETA_PX, ALTURA_SETA_PX } from '../../utils/ganttDependencias';

/**
 * Formata uma data 'YYYY-MM-DD' (ou ISO) para pt-BR SEM deslocamento de fuso.
 * `new Date('2026-08-01')` é interpretado como UTC meia-noite → no Brasil (UTC-3)
 * vira 31/07 21h e toLocaleDateString exibe o dia errado. Aqui construímos a data
 * com componentes locais explícitos, evitando o shift.
 */
const fmtLocalDate = (
    s?: string,
    opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: '2-digit' }
): string => {
    if (!s) return '-';
    const [y, m, d] = s.split('T')[0].split('-').map(Number);
    if (!y || !m || !d) return '-';
    return new Date(y, m - 1, d).toLocaleDateString('pt-BR', opts);
};

// Remove o prefixo numérico WBS do nome quando ele já é exibido na coluna ITEM
// (ex.: "01.02. Etapa X" → "Etapa X"). Só age quando o nome literalmente começa
// pelo wbsCode do próprio nó — evita cortar números que fazem parte do texto.
function stripWbsPrefix(name: string, wbsCode?: string): string {
    if (!wbsCode || !name || name === wbsCode || !name.startsWith(wbsCode)) return name || '';
    const rest = name.slice(wbsCode.length).replace(/^[.\s]+/, '');
    return rest || name;
}

/**
 * DESENHO DAS BARRAS (21/11/2026 — *"Para visualizacao gantt implemente o mesmo formato
 * de barras e cores do print"*). Cada grupo raiz tem a sua cor (`finalizeHierarchy`,
 * FinancialSchedule.tsx: azul, verde, roxo, laranja…) e tudo abaixo dele a herda — barra de
 * resumo, barra de tarefa e marco. A parte FEITA é a cor sólida; o que falta é um tom
 * claro da mesma cor (`tomClaro`), com borda na cor sólida. O nome e a duração ficam FORA
 * da barra, à direita ("Fundação (8 d)"), para não serem cortados em barra curta.
 */
function tomClaro(cor: string, branco = 0.55): string {
    const m = /^#?([0-9a-f]{6})$/i.exec(cor);
    if (!m) return cor;
    const n = parseInt(m[1], 16);
    const mistura = (c: number) => Math.round(c + (255 - c) * branco);
    return `rgb(${mistura((n >> 16) & 255)}, ${mistura((n >> 8) & 255)}, ${mistura(n & 255)})`;
}
const COR_SEM_FASE = '#3b82f6';
const COR_CRITICA = '#dc2626';

/** Cor da linha de dependência — e da SETA, que acompanha a linha. */
const COR_DEPENDENCIA = '#94a3b8';
const COR_DEPENDENCIA_CRITICA = '#ef4444';

interface ScheduleGanttProps {
    hierarchy: HierarchyNode[];
    schedule: ProjectSchedule;
    timelineColumns: any[];
    timeScale?: 'day' | 'week' | 'month' | 'year';
    showFloat?: boolean;
    /** Origem da timeline = data da 1ª coluna. Barras, grade e "hoje" medem a partir dela. */
    minDate: Date;
    /** Onde o Gantt abre (colada na borda esquerda): o início do projeto, ou a tarefa
        que começa antes dele. O que fica antes é alcançável rolando para a esquerda. */
    anchorDate?: Date;
    /** O Gantt fica montado com `display: none` fora da aba; só dá para posicionar a
        rolagem quando ele está visível. */
    isVisible?: boolean;
    /** Chamado quando a rolagem chega à borda esquerda — o pai recua a timeline.
        `undefined` = já está no recuo máximo. */
    onReachTimelineStart?: () => void;
    totalWidth: number;
    pxPerDay: number;
    sidebarWidth: number;
    expandedNodes: Record<string, boolean>;
    toggleNode: (id: string) => void;
    getGanttSidebarTotal: () => number;
    getGanttColStyle: (col: string) => React.CSSProperties;
    idToUid: Record<string, string>;
    handleUpdatePredecessorField: (itemId: string, field: 'uid' | 'type' | 'lag', value: any) => void;
    handleUpdateCrewField: (id: string, field: string, value: any) => void;
    handleUpdateItemSchedule: (itemId: string, field: 'duration' | 'startDate' | 'endDate', value: string | number) => void;
    onToggleSplit?: (itemId: string, split: boolean, gapDays?: number) => void;
    handleGanttBarMouseDown: (e: React.MouseEvent, id: string, date: string) => void;
    dragGhostOffset: number;
    crewPopoverItem: string | null;
    crewPopoverPos: { top: number; left: number } | null;
    setCrewPopoverItem: (id: string | null) => void;
    setCrewPopoverPos: (pos: { top: number; left: number } | null) => void;
    getPhotosForItem: (id: string) => string[];
    setViewingTaskPhotos: (data: { id: string; name: string; photos: string[] } | null) => void;
    isSimulationMode: boolean;
    isDraggingTask: string | null;
    budget: BudgetEntry[];
    SchedulingEngine: any; // Passed from parent or utils
    taskInsights?: Record<string, { missingItems: number; missingCost: number; hasAlert: boolean; message: string }>;
    /** Níveis/naturezas visíveis e colunas ocultas — o CONTROLE mora no ribbon
        (`ScheduleHeader`, 21/09/2026); aqui só se lê. */
    visibleSummaryLevels: Set<string>;
    visibleNatures?: Set<string>;
    collapsedCols: Set<string>;
    onSidebarResizeStart: (e: React.MouseEvent) => void;
    handleUpdateRealPct: (itemId: string, value: string) => void;
    setPredecessorModalTask: (id: string | null) => void;
    GanttResizeHandle?: React.ComponentType<{ colKey: string }>;
    outlineActions?: OutlineActions;
    // Fase 4 — medições de empreitada por item de orçamento (para o TaskDetailModal).
    measurementRollup?: Record<string, { measured: number; approved: number; paid: number }>;
}


export const ScheduleGantt: React.FC<ScheduleGanttProps> = ({
    hierarchy,
    schedule,
    timelineColumns,
    timeScale,
    showFloat = true,
    minDate,
    anchorDate,
    isVisible = true,
    onReachTimelineStart,

    totalWidth,
    pxPerDay,
    sidebarWidth,
    expandedNodes,
    toggleNode,
    getGanttSidebarTotal,
    getGanttColStyle,
    idToUid,
    handleUpdatePredecessorField,
    handleUpdateCrewField,
    handleUpdateItemSchedule,
    onToggleSplit,
    handleGanttBarMouseDown,
    dragGhostOffset,
    crewPopoverItem,
    crewPopoverPos,
    setCrewPopoverItem,
    setCrewPopoverPos,
    getPhotosForItem,
    setViewingTaskPhotos,
    isSimulationMode,
    isDraggingTask,
    budget,
    SchedulingEngine,
    taskInsights,
    visibleSummaryLevels,
    visibleNatures,
    collapsedCols,
    onSidebarResizeStart,
    handleUpdateRealPct,
    setPredecessorModalTask,
    GanttResizeHandle,
    outlineActions,
    measurementRollup,
}) => {
    // Término mostrado = ÚLTIMO DIA TRABALHADO (o motor guarda o dia útil seguinte) — 2ª crítica, 16/11/2026.
    const cal = calendarioDoCronograma(schedule);

    const formatDateDisplay = (dateString?: string) => {
        if (!dateString) return '-';
        const [year, month, day] = dateString.split('-').map(Number);
        if (isNaN(year) || isNaN(month) || isNaN(day)) return dateString;
        return `${day.toString().padStart(2, '0')}/${month.toString().padStart(2, '0')}/${year.toString().slice(-2)}`;
    };

    const headerRef = useRef<HTMLDivElement>(null);
    const macroHeaderRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    // ALTURA LIMITADA À JANELA (11/10/2026; plano
    // docs/planos/2026-10-11-barras-de-rolagem-e-altura-do-gantt.md). O pai é
    // `flex flex-col` sem altura, então o contêiner crescia até a última linha: a
    // rolagem vertical era a da página, o cabeçalho de datas (sticky top-0) rolava junto
    // e a barra horizontal ficava DEPOIS da última tarefa (11.958px de altura com 300
    // tarefas — docs/spikes/gantt-rolagem/layout.mjs). Agora ele ocupa a altura que sobra
    // na janela abaixo do seu topo (mínimo 400px, 24px de respiro = gutter do Layout) e
    // rola sozinho. O topo é medido "como se a página estivesse no topo" (somando o
    // scrollTop dos ancestrais), para a altura não mudar enquanto a página rola.
    const [alturaMaxima, setAlturaMaxima] = useState<number | null>(null);
    const medirAlturaMaxima = React.useCallback(() => {
        const el = containerRef.current;
        if (!el || !isVisible || el.offsetParent === null) return;
        let topo = el.getBoundingClientRect().top + window.scrollY;
        for (let a = el.parentElement; a; a = a.parentElement) topo += a.scrollTop;
        const altura = Math.max(400, Math.floor(window.innerHeight - topo - 24));
        setAlturaMaxima(prev => (prev !== null && Math.abs(prev - altura) < 2 ? prev : altura));
    }, [isVisible]);
    // Sem dependências de propósito: o topo muda quando o que está acima muda (ribbon
    // recolhido, barra de opções, tela cheia) — e todos esses re-renderizam o Gantt.
    useLayoutEffect(() => { medirAlturaMaxima(); });
    React.useEffect(() => {
        window.addEventListener('resize', medirAlturaMaxima);
        return () => window.removeEventListener('resize', medirAlturaMaxima);
    }, [medirAlturaMaxima]);
    const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

    // GEOMETRIA DAS BARRAS para o traço das dependências — a MESMA conta que desenha cada
    // barra (tarefa, marco e resumo). Antes o traço usava início + duração da agenda, que não
    // batia com a barra desenhada (split, duração zero, marco, resumo por earlyStart/Finish).
    const nosPorId = React.useMemo(() => {
        const m = new Map<string, HierarchyNode>();
        const walk = (ns: HierarchyNode[]) => ns.forEach(n => { m.set(n.id, n); if (n.children) walk(n.children); });
        walk(hierarchy);
        return m;
    }, [hierarchy]);
    const agendaPorId = React.useMemo(
        () => new Map((schedule.itemSchedules || []).map(s => [s.id, s])),
        [schedule.itemSchedules]
    );
    const bordasDesenhadas = (id: string): { left: number; right: number } | null => {
        const DIA_MS = 1000 * 60 * 60 * 24;
        const node = nosPorId.get(id);
        if (!node) return null;
        const x0 = getGanttSidebarTotal();
        const t0 = minDate.getTime();
        if (node.type === 'item') {
            const s = agendaPorId.get(id);
            if (!s?.startDate || s.duration === undefined) return null;
            const ini = new Date(s.startDate).getTime();
            const left = Math.max(0, (ini - t0) / DIA_MS) * pxPerDay + x0;
            // Marco: losango de 14px centrado no início (translateX(-50%)).
            if (node.isMilestone) return { left: left - 7, right: left + 7 };
            const isSplit = !!(s.segments && s.segments.length > 0);
            const span = isSplit && s.endDate ? Math.max(1, (new Date(s.endDate).getTime() - ini) / DIA_MS) : (s.duration || 0);
            return { left, right: left + Math.max(pxPerDay / 2, span * pxPerDay) };
        }
        // Resumo (grupo/etapa): earlyStart → earlyFinish, só se o nível está visível.
        if (!visibleSummaryLevels.has(node.type) || !node.earlyStart || !node.earlyFinish) return null;
        const ini = new Date(node.earlyStart).getTime();
        const fim = new Date(node.earlyFinish).getTime();
        const left = Math.max(0, (ini - t0) / DIA_MS) * pxPerDay + x0;
        return { left, right: left + Math.max(1, (fim - ini) / DIA_MS + 1) * pxPerDay };
    };

    // Flat list of all items for predecessor name lookup
    const allItems = React.useMemo(() => {
        const result: { id: string; name: string }[] = [];
        const walk = (nodes: HierarchyNode[]) => {
            nodes.forEach(n => {
                if (n.type === 'item' && n.data) {
                    result.push({ id: n.data.id, name: n.data.sinapiItem.description });
                }
                if (n.children) walk(n.children);
            });
        };
        walk(hierarchy);
        return result;
    }, [hierarchy]);

    // ESC fecha o detalhe da tarefa
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setSelectedTaskId(null);
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);



    // Navegação antes do início (10/10/2026). O Gantt abre com a âncora colada na
    // borda esquerda — o mesmo enquadramento de antes —, e o período anterior fica à
    // esquerda. Quando a origem muda (o pai prepende colunas, ou o início do projeto
    // muda), a rolagem é compensada pela diferença para a data na borda não pular.
    const originTime = minDate.getTime();
    const scrollStateRef = useRef<{ origin: number; pxPerDay: number } | null>(null);
    // Origem para a qual já se pediu recuo: um pedido por origem, senão cada evento de
    // scroll na borda (antes do re-render) somaria mais um passo.
    const requestedForOriginRef = useRef<number | null>(null);
    const lastScrollLeftRef = useRef(0);

    useLayoutEffect(() => {
        const el = containerRef.current;
        if (!el || !isVisible || el.clientWidth === 0) return;
        const dayMs = 1000 * 60 * 60 * 24;
        const prev = scrollStateRef.current;
        if (!prev || prev.pxPerDay !== pxPerDay) {
            const anchorTime = (anchorDate ?? minDate).getTime();
            el.scrollLeft = Math.max(0, (anchorTime - originTime) / dayMs * pxPerDay);
        } else if (originTime !== prev.origin) {
            el.scrollLeft += (prev.origin - originTime) / dayMs * pxPerDay;
        }
        scrollStateRef.current = { origin: originTime, pxPerDay };
        requestedForOriginRef.current = null;
        lastScrollLeftRef.current = el.scrollLeft;
    }, [originTime, pxPerDay, isVisible]);

    const requestEarlierPeriods = () => {
        if (!onReachTimelineStart || !scrollStateRef.current) return;
        if (requestedForOriginRef.current === originTime) return;
        requestedForOriginRef.current = originTime;
        onReachTimelineStart();
    };
    const requestEarlierPeriodsRef = useRef(requestEarlierPeriods);
    requestEarlierPeriodsRef.current = requestEarlierPeriods;

    // ARRASTO DA BARRA (11/10/2026, "a barra de rolagem esta travando"): recuar a
    // timeline com o polegar SEGURO fazia o polegar pular para a direita debaixo do
    // cursor — o conteúdo cresce à esquerda, a rolagem é compensada, e o navegador
    // reposiciona o polegar no meio do arrasto (medido: 27 → 910 px, 4 pulos num arrasto
    // só, docs/spikes/gantt-rolagem/arrastar-barra.mjs). Enquanto a barra está sendo
    // arrastada, não recua; ao soltar parado na borda, recua uma vez.
    const arrastandoBarraRef = useRef(false);
    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        if (e.target !== el) return; // clique no conteúdo, não na barra
        const r = el.getBoundingClientRect();
        const naBarra = e.clientY - r.top > el.clientTop + el.clientHeight || e.clientX - r.left > el.clientLeft + el.clientWidth;
        if (naBarra) arrastandoBarraRef.current = true;
    };
    React.useEffect(() => {
        const soltar = () => {
            if (!arrastandoBarraRef.current) return;
            arrastandoBarraRef.current = false;
            if ((containerRef.current?.scrollLeft ?? 1) <= 0) requestEarlierPeriodsRef.current();
        };
        window.addEventListener('pointerup', soltar);
        return () => window.removeEventListener('pointerup', soltar);
    }, []);

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const scrollLeft = (e.currentTarget as HTMLDivElement).scrollLeft;
        if (headerRef.current) headerRef.current.scrollLeft = scrollLeft;
        if (macroHeaderRef.current) macroHeaderRef.current.scrollLeft = scrollLeft;
        // Só CHEGAR à borda pede recuo: rolagem vertical com scrollLeft já em 0 (timeline
        // cabendo na tela) não é gesto para a esquerda. Com a barra segura, espera soltar.
        if (scrollLeft <= 0 && lastScrollLeftRef.current > 0 && !arrastandoBarraRef.current) requestEarlierPeriods();
        lastScrollLeftRef.current = scrollLeft;
    };

    // Já parado na borda — ou com a timeline inteira cabendo na tela (escala ano), sem
    // barra de rolagem —, a roda não gera evento de scroll: o pedido vem por aqui.
    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        if (e.currentTarget.scrollLeft > 0) return;
        const towardsLeft = e.deltaX < 0 || (e.shiftKey && e.deltaY < 0);
        if (towardsLeft) requestEarlierPeriods();
    };

    // Cabeçalho de dois níveis (estilo MS Project): agrupa as colunas em períodos
    // maiores (mês para escala dia/semana, ano para escala mês). Escala "year" já
    // é o nível macro, então não recebe agrupamento adicional.
    const timelineMacroColumns = React.useMemo(() => {
        if (!timelineColumns.length || timeScale === 'year') return [];
        const groupByYear = timeScale === 'month';
        const monthLabel = (d: Date) => {
            const name = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(d);
            return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${d.getFullYear()}`;
        };
        const groups: { key: string; label: string; width: number }[] = [];
        timelineColumns.forEach((col: any) => {
            const d: Date = col.date;
            const key = groupByYear ? `${d.getFullYear()}` : `${d.getFullYear()}-${d.getMonth()}`;
            const label = groupByYear ? `${d.getFullYear()}` : monthLabel(d);
            const last = groups[groups.length - 1];
            if (last && last.key === key) {
                last.width += col.width;
            } else {
                groups.push({ key, label, width: col.width });
            }
        });
        return groups;
    }, [timelineColumns, timeScale]);

    // GRADE DA TIMELINE — uma camada só, atrás de todas as linhas (11/10/2026: *"a barra
    // de rolagem esta travando na visualizacao gantt"*). Antes cada linha desenhava a sua
    // grade: um <div> por coluna POR LINHA. Na escala Dia, 300 tarefas × 366 colunas eram
    // ~120 mil <div>s só de fundo (138 mil nós no Gantt, medido em
    // docs/spikes/gantt-rolagem/) e a rolagem perdia quadro. As linhas agora são
    // transparentes na timeline; o fundo branco é do container. Memorizada: só muda
    // quando a timeline muda, não a cada render das linhas.
    const sidebarTotal = getGanttSidebarTotal();
    const gradeDaTimeline = React.useMemo(() => (
        <div
            aria-hidden
            className="pointer-events-none absolute top-0 bottom-0"
            style={{ left: `${sidebarTotal}px`, width: `${totalWidth}px` }}
        >
            {timelineColumns.map((column, index) => {
                const dow = column.date.getDay();
                const isWeekend = timeScale === 'day' && (dow === 0 || dow === 6);
                return (
                    <div
                        key={column.id}
                        className={`absolute top-0 bottom-0 border-l border-gray-300 ${isWeekend ? 'bg-gray-300/40' : timeScale !== 'day' && index % 2 === 0 ? 'bg-gray-100/50' : ''}`}
                        style={{
                            left: `${(Math.max(minDate.getTime(), column.date.getTime()) - minDate.getTime()) / (1000 * 60 * 60 * 24) * pxPerDay}px`,
                            width: `${column.width}px`
                        }}
                    />
                );
            })}
        </div>
    ), [timelineColumns, timeScale, minDate.getTime(), pxPerDay, totalWidth, sidebarTotal]);

    const renderGanttRow = (node: HierarchyNode, isParentVisible = true): React.ReactNode => {
        const isVisible = visibleSummaryLevels.has(node.type);
        const isExpanded = expandedNodes[node.id];
        const isItem = node.type === 'item';

        // If this node is not visible but its parent is, we skip it but still render its children.
        // We pass false for isParentVisible so children know their direct parent was hidden,
        // which helps in deciding whether to render them or not.
        if (!isVisible && isParentVisible) {
            return (
                <React.Fragment key={node.id}>
                    {node.children && node.children.map(child => renderGanttRow(child, false))}
                </React.Fragment>
            );
        }

        // If this level is hidden AND its parent was hidden, we just continue down the tree.
        if (!isVisible && !isParentVisible) {
            return (
                <React.Fragment key={node.id}>
                    {node.children && node.children.map(child => renderGanttRow(child, false))}
                </React.Fragment>
            );
        }

        // Nature filter — leaves only (itens/atividades). '__none__' = sem natureza.
        if (isItem && visibleNatures && !visibleNatures.has(node.nature ?? '__none__')) {
            return null;
        }

        if (isItem) {

            // Atividades sem custo (node.data ausente) usam o mesmo item-row do Gantt.
            // Stand-in mínimo de BudgetEntry (a linha só lê item.id e sinapiItem.description).
            const item: BudgetEntry = node.data ?? {
                id: node.id,
                quantity: 0,
                group: '',
                phase: '',
                sinapiItem: { code: '', description: node.name, unit: '', price: 0, type: SinapiType.INPUT, category: '' },
            };
            const itemSchedule = schedule.itemSchedules?.find(s => s.id === item.id);

            return (
                <div
                    key={item.id}
                    className={`group flex border-b border-gray-100 hover:bg-blue-50/30 transition-colors h-9 relative cursor-pointer ${node.inactive ? 'opacity-50' : ''}`}
                    onClick={() => setSelectedTaskId(item.id)}
                >
                    <div
                        className="shrink-0 flex bg-white sticky left-0 z-[35] shadow-[4px_0_10px_-4px_rgba(0,0,0,0.05)] border-r border-gray-100"
                        style={{ width: `${getGanttSidebarTotal()}px` }}
                    >
                        <div data-gantt-col="gId" className={`shrink-0 border-r border-gray-100 flex items-center justify-center text-xs font-medium ${itemSchedule?.isCritical ? 'text-red-500 bg-red-50' : 'text-gray-400 bg-white'}`} style={getGanttColStyle('gId')}>
                            {node.uid}
                        </div>

                        <div data-gantt-col="gWbs" className="shrink-0 border-r border-gray-100 flex items-center justify-center text-xs font-medium text-gray-500" style={getGanttColStyle('gWbs')}>
                            {node.wbsCode || ''}
                        </div>

                        <div
                            className="shrink-0 truncate px-4 py-2 text-xs font-normal text-gray-600 border-r border-gray-100 flex items-center gap-1.5"
                            title={item.sinapiItem.description}
                            data-gantt-sidebar
                            style={{ paddingLeft: `${(node.level * 20) + 16}px`, width: `${sidebarWidth}px` }}
                        >
                            <span className="truncate flex-1">{stripWbsPrefix(item.sinapiItem.description, node.wbsCode)}</span>
                            {node.nature && (
                                <span className="shrink-0 inline-flex items-center" title={`Natureza: ${TASK_NATURE_META[node.nature].label}`}>
                                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: TASK_NATURE_META[node.nature].color }} />
                                </span>
                            )}
                            {taskInsights?.[item.id]?.hasAlert && (
                                <div className="shrink-0 flex items-center justify-center text-red-500 cursor-help relative group/insight">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
                                    <div className="absolute left-1/2 bottom-full mb-1 -translate-x-1/2 hidden group-hover/insight:block w-48 p-2 bg-gray-900 border border-gray-800 text-white text-xs font-medium leading-tight rounded shadow-xl z-[100] text-center whitespace-normal">
                                        {taskInsights[item.id].message}
                                    </div>
                                </div>
                            )}
                            {outlineActions && (
                                <div className="shrink-0 opacity-0 group-hover:opacity-100 sem-mouse:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                                    <OutlineRowMenu node={node} actions={outlineActions} />
                                </div>
                            )}
                        </div>

                        <div data-gantt-col="gPred" className="shrink-0 border-r border-gray-100 flex items-center gap-0.5 px-0.5 relative group/pred" style={getGanttColStyle('gPred')}>
                            <input
                                type="text"
                                className="w-full bg-transparent border-none rounded text-center text-xs p-0.5 focus:ring-1 focus:ring-blue-300 font-medium text-blue-600"
                                value={itemSchedule?.predecessors?.[0] ? idToUid[itemSchedule.predecessors[0].id] || '' : ''}
                                onChange={(e) => handleUpdatePredecessorField(item.id, 'uid', e.target.value)}
                                placeholder="-"
                            />
                        </div>

                        <div data-gantt-col="gDur" className="shrink-0 border-r border-gray-100 flex items-center justify-center p-0.5 relative group/gdur" style={getGanttColStyle('gDur')}>
                            {itemSchedule?.autoDuration ? (
                                <div className="flex items-center gap-0.5">
                                    <span className="text-xs font-medium text-green-600">{node.isMilestone ? '0d' : `${itemSchedule?.duration || 1}d`}</span>
                                    <button
                                        onClick={() => handleUpdateCrewField(item.id, 'autoDuration', false)}
                                        className="text-green-500 hover:text-green-700"
                                        title="Desativar auto"
                                    >
                                        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /></svg>
                                    </button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-0.5">
                                    {node.isMilestone ? (
                                        <span className="text-xs font-medium text-gray-600">0d</span>
                                    ) : (
                                        <input
                                            type="number"
                                            min="0"
                                            disabled={isSimulationMode}
                                            title={isSimulationMode ? 'Arraste a barra no Gantt para alterar a duração' : 'Duração em dias'}
                                            className={`w-14 bg-white border border-gray-300 rounded text-center text-xs p-0.5 font-medium text-gray-700 ${isSimulationMode ? 'opacity-50 cursor-not-allowed' : ''} disabled:bg-gray-50`}
                                            value={itemSchedule?.duration ?? ''}
                                            onChange={(e) => handleUpdateItemSchedule(item.id, 'duration', parseInt(e.target.value, 10) || 0)}
                                        />
                                    )}
                                    <button
                                        onClick={(e) => {
                                            handleUpdateCrewField(item.id, 'autoDuration', true);
                                            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                            setCrewPopoverPos({ top: rect.bottom + 4, left: rect.left - 180 });
                                            setCrewPopoverItem(item.id);
                                        }}
                                        className="opacity-0 group-hover/gdur:opacity-100 sem-mouse:opacity-100 flex items-center justify-center w-4 h-4 rounded bg-blue-50 border border-blue-200 text-blue-500 hover:bg-blue-100 transition-all"
                                        title="Calcular pela equipe"
                                    >
                                        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0" /></svg>
                                    </button>
                                </div>
                            )}
                            {itemSchedule?.autoDuration && (
                                <button
                                    onClick={(e) => {
                                        if (crewPopoverItem === item.id) {
                                            setCrewPopoverItem(null);
                                            setCrewPopoverPos(null);
                                        } else {
                                            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                            setCrewPopoverPos({ top: rect.bottom + 4, left: rect.left });
                                            setCrewPopoverItem(item.id);
                                        }
                                    }}
                                    className={`absolute -bottom-0.5 left-1/2 -translate-x-1/2 text-xs px-1 py-0 rounded-b border border-t-0 border-gray-200 z-20 transition-colors ${crewPopoverItem === item.id ? 'bg-blue-50 text-blue-600' : 'bg-gray-50 text-gray-400 hover:bg-blue-50 hover:text-blue-500'}`}
                                >
                                    ▾
                                </button>
                            )}
                            {crewPopoverItem === item.id && crewPopoverPos && ReactDOM.createPortal(
                                <div
                                    className="bg-white border border-gray-200 rounded-xl shadow-2xl p-3 w-52"
                                    style={{ position: 'fixed', top: crewPopoverPos.top, left: crewPopoverPos.left, zIndex: 9999 }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div className="text-xs font-medium text-gray-700 mb-2 flex items-center justify-between">
                                        <span>⚙ Equipe</span>
                                        <button onClick={() => { setCrewPopoverItem(null); setCrewPopoverPos(null); }} className="text-gray-400 hover:text-gray-600 text-sm leading-none">×</button>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="bg-gray-50 p-1.5 rounded-lg border border-gray-100 mb-2">
                                            <div className="text-xs font-medium text-gray-400 uppercase mb-1 px-1">Modelo de Cálculo</div>
                                            <div className="flex gap-1">
                                                <button
                                                    onClick={() => handleUpdateCrewField(item.id, 'mainWorkerProd', (itemSchedule?.mainWorkerProd || 0) > 0 ? 0 : 10)}
                                                    className={`flex-1 text-button py-1 rounded border transition-all ${(itemSchedule?.mainWorkerProd || 0) > 0 ? 'bg-blue-600 border-blue-700 text-white shadow-sm' : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'}`}
                                                >
                                                    Produtividade
                                                </button>
                                                <button
                                                    onClick={() => handleUpdateCrewField(item.id, 'mainWorkerProd', 0)}
                                                    className={`flex-1 text-button py-1 rounded border transition-all ${(itemSchedule?.mainWorkerProd || 0) <= 0 ? 'bg-blue-600 border-blue-700 text-white shadow-sm' : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'}`}
                                                >
                                                    HH/unid
                                                </button>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-slate-500">Oficiais</label>
                                            <input type="number" min="0" step="1" className="w-16 border border-gray-300 rounded text-center text-form-input p-0.5 bg-white enabled:hover:border-gray-400" value={itemSchedule?.crewMainWorkers ?? ''} onChange={(e) => handleUpdateCrewField(item.id, 'crewMainWorkers', parseInt(e.target.value, 10) || 0)} placeholder="0" />
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-slate-500">Serventes</label>
                                            <input type="number" min="0" step="1" className="w-16 border border-gray-300 rounded text-center text-form-input p-0.5 bg-white enabled:hover:border-gray-400" value={itemSchedule?.crewHelpers ?? ''} onChange={(e) => handleUpdateCrewField(item.id, 'crewHelpers', parseInt(e.target.value, 10) || 0)} placeholder="0" />
                                        </div>

                                        {(itemSchedule?.mainWorkerProd || 0) > 0 ? (
                                            <>
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-blue-600">Prod. Oficial</label>
                                                    <input type="number" min="0.1" step="0.1" className="w-16 border border-blue-200 bg-blue-50/30 rounded text-center text-form-input p-0.5" value={itemSchedule?.mainWorkerProd ?? ''} onChange={(e) => handleUpdateCrewField(item.id, 'mainWorkerProd', parseFloat(e.target.value) || 0)} placeholder="un/dia" />
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-blue-600">Prod. Servente</label>
                                                    <input type="number" min="0" step="0.1" className="w-16 border border-blue-200 bg-blue-50/30 rounded text-center text-form-input p-0.5" value={itemSchedule?.helperProd ?? ''} onChange={(e) => handleUpdateCrewField(item.id, 'helperProd', parseFloat(e.target.value) || 0)} placeholder="un/dia" />
                                                </div>
                                            </>
                                        ) : (
                                            <>
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-slate-500">HH/unid</label>
                                                    <input type="number" min="0" step="0.1" className="w-16 border border-gray-300 rounded text-center text-form-input p-0.5 bg-white enabled:hover:border-gray-400" value={itemSchedule?.effortCoefficient ?? ''} onChange={(e) => handleUpdateCrewField(item.id, 'effortCoefficient', parseFloat(e.target.value) || 0)} placeholder="0" />
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-slate-500">Fator Ajudante</label>
                                                    <input type="number" min="0" max="1" step="0.1" className="w-16 border border-gray-300 rounded text-center text-form-input p-0.5 bg-white enabled:hover:border-gray-400" value={itemSchedule?.helperFactor ?? 0.5} onChange={(e) => handleUpdateCrewField(item.id, 'helperFactor', parseFloat(e.target.value) || 0.5)} />
                                                </div>
                                            </>
                                        )}

                                        <div className="flex gap-1 mt-1">
                                            <button
                                                onClick={() => {
                                                    const budgetItem = budget.find(b => b.id === item.id);
                                                    if (budgetItem?.sinapiItem?.composition) {
                                                        const laborSum = SchedulingEngine.deriveEffortFromComposition(budgetItem.sinapiItem.composition);
                                                        if (laborSum > 0) handleUpdateCrewField(item.id, 'effortCoefficient', laborSum);
                                                    }
                                                }}
                                                className="flex-1 text-button py-1 rounded border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 font-medium uppercase transition-all shadow-sm"
                                            >
                                                Resetar SINAPI (HH)
                                            </button>
                                        </div>

                                        <hr className="border-gray-100" />

                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-amber-600">Eficiência</label>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="range" min="0.5" max="1.5" step="0.1"
                                                    className="w-16 h-1 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                                                    value={itemSchedule?.efficiencyFactor ?? 1.0}
                                                    onChange={(e) => handleUpdateCrewField(item.id, 'efficiencyFactor', parseFloat(e.target.value) || 1.0)}
                                                />
                                                <span className="text-xs font-medium text-amber-700 w-6">{(itemSchedule?.efficiencyFactor ?? 1.0).toFixed(1)}</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-slate-500">Horas/dia</label>
                                            <input type="number" min="1" max="24" step="1" className="w-16 border border-gray-300 rounded text-center text-form-input p-0.5 bg-white enabled:hover:border-gray-400" value={itemSchedule?.hoursPerDay ?? 8} onChange={(e) => handleUpdateCrewField(item.id, 'hoursPerDay', parseFloat(e.target.value) || 8)} />
                                        </div>

                                        <div className="mt-2 pt-2 border-t border-gray-100 text-xs text-gray-500 bg-gray-50/50 p-1.5 rounded-lg">
                                            <div className="flex justify-between mb-0.5">
                                                <span>Capacidade/dia:</span>
                                                <span className="font-medium text-gray-700">
                                                    {(() => {
                                                        const mainWorkers = itemSchedule?.crewMainWorkers || 0;
                                                        const helpers = itemSchedule?.crewHelpers || 0;
                                                        let cap = 0;
                                                        if ((itemSchedule?.mainWorkerProd || 0) > 0) {
                                                            cap = (mainWorkers * (itemSchedule?.mainWorkerProd || 0)) + (helpers * (itemSchedule?.helperProd || 0));
                                                        } else {
                                                            const effCrew = mainWorkers + (helpers * (itemSchedule?.helperFactor || 0.5));
                                                            const coef = itemSchedule?.effortCoefficient || 0;
                                                            const hpd = itemSchedule?.hoursPerDay || 8;
                                                            if (coef > 0) cap = (effCrew * hpd) / coef;
                                                        }
                                                        return (cap * (itemSchedule?.efficiencyFactor ?? 1.0)).toFixed(2);
                                                    })()} un
                                                </span>
                                            </div>
                                            <div className="flex justify-between text-xs">
                                                <span className="font-medium">Duração Final:</span>
                                                <span className="font-medium text-blue-600">{itemSchedule?.duration} dias</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>,
                                document.body
                            )}
                        </div>

                        <div data-gantt-col="gStart" className="shrink-0 border-r border-gray-100 flex items-center justify-center text-xs font-medium text-gray-500" style={getGanttColStyle('gStart')}>
                            {itemSchedule?.startDate ? fmtLocalDate(itemSchedule.startDate) : '-'}
                        </div>

                        <div data-gantt-col="gEnd" className="shrink-0 border-r border-gray-100 flex items-center justify-center text-xs font-medium text-gray-500" style={getGanttColStyle('gEnd')}>
                            {itemSchedule?.endDate ? fmtLocalDate(terminoParaExibir(itemSchedule.startDate, itemSchedule.endDate, cal)) : '-'}
                        </div>

                        <div data-gantt-col="gEsEf" className="shrink-0 border-r border-gray-100 flex flex-col items-center justify-center bg-blue-50/20 text-xs font-medium text-blue-600 leading-tight" style={getGanttColStyle('gEsEf')}>
                            <span>{itemSchedule?.earlyStart ? fmtLocalDate(itemSchedule.earlyStart, { day: '2-digit', month: '2-digit' }) : '-'}</span>
                            <span>{itemSchedule?.earlyFinish ? fmtLocalDate(terminoParaExibir(itemSchedule.earlyStart, itemSchedule.earlyFinish, cal), { day: '2-digit', month: '2-digit' }) : '-'}</span>
                        </div>

                        <div data-gantt-col="gLsLf" className="shrink-0 border-r border-gray-100 flex flex-col items-center justify-center bg-orange-50/20 text-xs font-medium text-orange-600 leading-tight" style={getGanttColStyle('gLsLf')}>
                            <span>{formatDateDisplay(itemSchedule?.lateStart)?.split('/')?.slice(0, 2)?.join('/') || '-'}</span>
                            <span>{formatDateDisplay(terminoParaExibir(itemSchedule?.lateStart, itemSchedule?.lateFinish, cal) || undefined)?.split('/')?.slice(0, 2)?.join('/') || '-'}</span>
                        </div>

                        <div data-gantt-col="gFloat" className="shrink-0 border-r border-gray-100 flex items-center justify-center text-xs font-medium text-indigo-600 bg-white" style={getGanttColStyle('gFloat')}>
                            {itemSchedule?.totalFloat !== undefined ? `${itemSchedule.totalFloat}d` : '-'}
                        </div>

                        <div data-gantt-col="gBudgeted" className="shrink-0 border-r border-gray-100 flex items-center justify-end px-2 text-xs font-medium text-gray-400" style={getGanttColStyle('gBudgeted')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.budgetedTotal)}
                        </div>
                        <div data-gantt-col="gBudgetedWithBdi" className="shrink-0 border-r border-gray-100 flex items-center justify-end px-2 text-xs font-medium text-gray-700" style={getGanttColStyle('gBudgetedWithBdi')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.budgetedWithBdiTotal)}
                        </div>

                        <div data-gantt-col="gPlanned" className="shrink-0 flex items-center justify-end px-2 text-xs font-medium text-blue-600 border-r border-gray-100" style={getGanttColStyle('gPlanned')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.plannedTotal)}
                        </div>

                        <div data-gantt-col="gRealized" className="shrink-0 flex items-center justify-end px-2 text-xs font-medium text-emerald-500 border-r border-gray-100" style={getGanttColStyle('gRealized')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.realizedTotal || 0)}
                        </div>

                        <div data-gantt-col="gVariation" className={`shrink-0 flex items-center justify-end px-2 text-xs font-medium border-r border-gray-100 ${(node.variation ?? 0) > 0 ? 'text-red-500' : (node.variation ?? 0) < 0 ? 'text-emerald-500' : 'text-gray-400'}`} style={getGanttColStyle('gVariation')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.variation || 0)}
                        </div>

                        <div data-gantt-col="gResources" className="shrink-0 flex items-center px-2 border-r border-gray-100" style={getGanttColStyle('gResources')}>
                            <div className="flex -space-x-2 overflow-hidden py-1">
                                {(() => {
                                    const allocations = itemSchedule?.allocations || [];
                                    if (allocations.length === 0) return <span className="text-xs text-gray-300 italic">Nenhum</span>;
                                    return allocations.map((alloc: ResourceAllocation, idx: number) => (
                                        <div key={idx} className="w-7 h-7 rounded-full bg-white border border-gray-200 flex items-center justify-center text-xs font-medium text-indigo-600 shadow-sm ring-2 ring-white" title={(alloc as any).roleName || (alloc as any).workerName || (alloc as any).teamName}>
                                            {((alloc as any).roleName || (alloc as any).workerName || (alloc as any).teamName || '?').substring(0, 1).toUpperCase()}
                                        </div>
                                    ));
                                })()}
                            </div>
                        </div>

                        <div data-gantt-col="gRealPct" className="shrink-0 flex items-center justify-center" style={getGanttColStyle('gRealPct')}>
                            <div className="flex items-center text-xs text-blue-600 font-medium">
                                <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    className={`w-8 bg-transparent border-none p-0 text-xs font-medium text-right focus:ring-0 ${itemSchedule?.manualRealPct !== undefined ? 'text-orange-500' : 'text-blue-600'}`}
                                    value={itemSchedule?.manualRealPct !== undefined ? itemSchedule.manualRealPct : (node.total > 0 ? (node.realizedPhysicalTotal / node.total * 100) : 0).toFixed(0)}
                                    onChange={(e) => handleUpdateRealPct(item.id, e.target.value)}
                                />
                                <span>%</span>
                            </div>
                        </div>
                        <div data-gantt-col="gFinPct" className="shrink-0 flex items-center justify-center" style={getGanttColStyle('gFinPct')}>
                            <span className="text-xs text-amber-600 font-medium">
                                {(node.total > 0 ? (node.realizedFinancialTotal / node.total * 100) : 0).toFixed(0)}%
                            </span>
                        </div>
                    </div>
                    {/* Sem fundo e sem grade própria: a grade da timeline é UMA camada atrás
                        de todas as linhas (`gradeDaTimeline`, mais abaixo). */}
                    <div className="relative flex-1 h-full" style={{ width: `${totalWidth}px` }}>

                        {itemSchedule?.startDate && (itemSchedule?.duration !== undefined) ? (() => {
                            const itemStart = new Date(itemSchedule.startDate).getTime();
                            const startOffset = Math.max(0, (itemStart - minDate.getTime()) / (1000 * 60 * 60 * 24));
                            // Tarefa dividida (split): a barra ocupa a janela real início→fim (com as pausas);
                            // caso contrário, mantém a largura = duração (trabalho), como sempre.
                            const isSplit = !!(itemSchedule.segments && itemSchedule.segments.length > 0);
                            const spanDays = isSplit && itemSchedule.endDate
                                ? Math.max(1, (new Date(itemSchedule.endDate).getTime() - itemStart) / (1000 * 60 * 60 * 24))
                                : (itemSchedule.duration || 0);
                            const width = Math.max(pxPerDay / 2, spanDays * pxPerDay);
                            const left = startOffset * pxPerDay;
                            const baseColor = node.color || COR_SEM_FASE;
                            // Gaps (pausas) a sobrepor na barra dividida, em px relativos ao início da barra.
                            const splitGaps: Array<{ leftPx: number; widthPx: number }> = [];
                            if (isSplit) {
                                const segDates = SchedulingEngine.resolveSegmentDates(
                                    itemSchedule,
                                    schedule.useWorkingDays ?? true,
                                    schedule.workSchedule?.workDays ?? [1, 2, 3, 4, 5],
                                    schedule.holidays ?? []
                                ) as Array<{ start: string; end: string }>;
                                for (let i = 0; i < segDates.length - 1; i++) {
                                    const gapStart = new Date(segDates[i].end).getTime();
                                    const gapEnd = new Date(segDates[i + 1].start).getTime();
                                    if (gapEnd > gapStart) {
                                        splitGaps.push({
                                            leftPx: (gapStart - itemStart) / (1000 * 60 * 60 * 24) * pxPerDay,
                                            widthPx: (gapEnd - gapStart) / (1000 * 60 * 60 * 24) * pxPerDay,
                                        });
                                    }
                                }
                            }
                            const progress = itemSchedule?.manualRealPct !== undefined
                                ? itemSchedule.manualRealPct
                                : (node.total > 0 ? (node.realizedPhysicalTotal / node.total * 100) : 0);

                            if (node.isMilestone) {
                                return (
                                    <div
                                        className="absolute top-1.5 flex items-center justify-center z-10 cursor-pointer"
                                        style={{ left: `${left}px`, width: `${pxPerDay}px`, height: '24px', transform: 'translateX(-50%)' }}
                                    >
                                        {/* Losango na cor da fase: cheio quando concluído, claro com borda
                                            enquanto não (como no print de referência). Crítico = vermelho. */}
                                        <div
                                            className="w-3.5 h-3.5 rotate-45 border-[1.5px] shadow-sm"
                                            style={{
                                                borderColor: itemSchedule.isCritical ? COR_CRITICA : baseColor,
                                                backgroundColor: itemSchedule.isCritical
                                                    ? COR_CRITICA
                                                    : progress >= 100 ? baseColor : tomClaro(baseColor),
                                            }}
                                        />
                                        <div className="opacity-0 hover:opacity-100 absolute -top-8 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap z-50 pointer-events-none">
                                            Marco: {fmtLocalDate(itemSchedule.startDate)} {itemSchedule.isCritical ? '(CRÍTICO)' : ''}
                                        </div>
                                        {/* Nome do marco fora, à direita — o mesmo rótulo das barras. */}
                                        <div className="absolute left-[calc(100%+6px)] whitespace-nowrap text-xs text-gray-600 pointer-events-none">
                                            {stripWbsPrefix(node.name, node.wbsCode)}
                                        </div>
                                    </div>
                                );
                            }

                            const projectEndDate = schedule.endDate || '';
                            const pctFeito = Math.min(100, Math.max(0, progress));
                            const larguraFeita = width * pctFeito / 100;
                            const larguraDaFolga = showFloat && (itemSchedule.totalFloat ?? 0) > 0 ? (itemSchedule.totalFloat ?? 0) * pxPerDay : 0;
                            return (
                                <div
                                    className="group/task-container absolute top-2 flex items-center overflow-visible"
                                    style={{
                                        left: `${left}px`,
                                        width: `${width}px`,
                                        transform: isDraggingTask === item.id ? `translateX(${dragGhostOffset}px)` : undefined,
                                        transition: isDraggingTask === item.id ? 'none' : undefined,
                                        pointerEvents: isDraggingTask && isDraggingTask !== item.id ? 'none' : undefined,
                                        zIndex: isDraggingTask === item.id ? 30 : undefined,
                                    }}
                                >
                                    {/* `(… ?? 0) > 0`, não `totalFloat && …`: com folga ZERO (toda tarefa
                                        crítica) a expressão valia 0 e o React escrevia "0" ao lado da barra. */}
                                    {showFloat && (itemSchedule.totalFloat ?? 0) > 0 && (
                                        <div
                                            className="absolute top-0 h-5 bg-amber-100/60 border border-dashed border-amber-300 rounded-r z-[1]"
                                            style={{ left: `${width}px`, width: `${larguraDaFolga}px` }}
                                            title={`Folga total: ${itemSchedule.totalFloat} dia(s)`}
                                        />
                                    )}

                                    <div className="absolute inset-y-0 left-[-20px] w-[20px] flex items-center justify-center opacity-0 group-hover/task-container:opacity-100 sem-mouse:opacity-100 transition-opacity">
                                        {getPhotosForItem(item.id).length > 0 && (
                                            <Camera
                                                className="w-3 h-3 text-indigo-500 cursor-pointer hover:scale-110 transition-transform"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setViewingTaskPhotos({
                                                        id: item.id,
                                                        name: item.sinapiItem.description,
                                                        photos: getPhotosForItem(item.id)
                                                    });
                                                }}
                                            />
                                        )}
                                    </div>

                                    <div
                                        className={`relative shrink-0 h-5 rounded-[5px] border group/bar transition-all z-[2] flex overflow-hidden cursor-grab active:cursor-grabbing hover:ring-2 hover:ring-blue-400 hover:z-[10] ${isSimulationMode ? 'hover:ring-purple-400' : ''} ${isDraggingTask === item.id ? 'opacity-80 scale-105 z-[20] shadow-xl ring-2 ring-blue-600 ring-offset-1' : ''}`}
                                        // Tom claro = o que falta; borda na cor sólida (vermelha se crítica).
                                        style={{ width: `${width}px`, backgroundColor: tomClaro(baseColor), borderColor: itemSchedule?.isCritical ? COR_CRITICA : baseColor }}
                                        onMouseDown={(e) => handleGanttBarMouseDown(e, item.id, itemSchedule.startDate as string)}
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        {/* Parte feita: a cor sólida da fase. */}
                                        <div
                                            className="h-full transition-all duration-500"
                                            style={{ width: `${pctFeito}%`, backgroundColor: baseColor }}
                                        />

                                        {/* Split gaps (pausas) — recortes brancos hachurados sobre a janela da tarefa dividida */}
                                        {splitGaps.map((gap, gi) => (
                                            <div
                                                key={`gap-${gi}`}
                                                className="absolute inset-y-0 bg-white z-[6] border-x border-dashed border-gray-300"
                                                style={{ left: `${gap.leftPx}px`, width: `${gap.widthPx}px`, backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 3px, #e5e7eb 3px, #e5e7eb 4px)' }}
                                                title="Pausa (tarefa dividida)"
                                            />
                                        ))}

                                        {/* % dentro da parte feita, centrado — só quando cabe. */}
                                        {larguraFeita >= 30 && (
                                            <div
                                                className="absolute inset-y-0 left-0 flex items-center justify-center text-[11px] font-medium text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)] pointer-events-none z-10"
                                                style={{ width: `${larguraFeita}px` }}
                                            >
                                                {`${pctFeito.toFixed(0)}%`}
                                            </div>
                                        )}

                                        <div className="opacity-0 group-hover/bar:opacity-100 absolute -top-8 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap z-50 pointer-events-none">
                                            {fmtLocalDate(itemSchedule.startDate)} - {itemSchedule.endDate ? fmtLocalDate(terminoParaExibir(itemSchedule.startDate, itemSchedule.endDate, cal)) : ''} ({itemSchedule.duration}d{isSplit ? ' de trabalho, dividida' : ''})
                                            {itemSchedule.totalFloat ? ` | Folga: ${itemSchedule.totalFloat}d` : ''}
                                        </div>
                                    </div>

                                    {/* Rótulo FORA da barra, à direita (depois da folga, se houver):
                                        "Nome (N d)". O "estender até o fim" vem logo depois dele. */}
                                    <div
                                        className="absolute top-1/2 -translate-y-1/2 flex items-center gap-1 whitespace-nowrap pointer-events-none"
                                        style={{ left: `${width + larguraDaFolga + 6}px` }}
                                    >
                                        <span className="text-xs text-gray-600">
                                            {stripWbsPrefix(node.name, node.wbsCode)} ({itemSchedule.duration} d)
                                        </span>
                                    {projectEndDate && itemSchedule.endDate && terminoParaExibir(itemSchedule.startDate, itemSchedule.endDate, cal) < projectEndDate.slice(0, 10) && (
                                        <button
                                            title={`Estender até o fim do planejamento (${new Date(projectEndDate).toLocaleDateString('pt-BR')})`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                // O término do planejamento é o ÚLTIMO dia trabalhado; o motor guarda o dia
                                                // útil seguinte — gravar o término direto deixava a tarefa um dia antes.
                                                handleUpdateItemSchedule(item.id, 'endDate', fimDoMotorParaTrabalharAte(projectEndDate.slice(0, 10), cal));
                                            }}
                                            // Fica no rótulo (absolute), FORA do flex de largura fixa da barra:
                                            // dentro dele ocupava 32px e a BARRA encolhia para caber — toda barra
                                            // saía 32px mais curta que a duração e o traço da dependência ficava
                                            // solto dela (medido em produção, 11/10/2026).
                                            className="pointer-events-auto opacity-0 group-hover/task-container:opacity-100 sem-mouse:opacity-100 transition-opacity flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-xs font-bold text-blue-400 hover:text-blue-600 hover:bg-blue-50 border border-transparent hover:border-blue-200 shrink-0"
                                        >
                                            <ArrowRightToLine className="w-3 h-3" />
                                        </button>
                                    )}
                                    </div>
                                </div>
                            );
                        })() : null}
                    </div>
                </div>
            );
        }

        return (
            <div key={node.id}>
                <div
                    className="flex border-b border-gray-200 cursor-pointer group/row h-9"
                    onClick={() => toggleNode(node.id)}
                >
                    <div
                        className="shrink-0 flex sticky left-0 z-[35] shadow-[4px_0_10px_-4px_rgba(0,0,0,0.05)] border-r border-gray-200 bg-white"
                        style={{ width: `${getGanttSidebarTotal()}px` }}
                    >
                        <div data-gantt-col="gId" className="shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-medium text-gray-400" style={getGanttColStyle('gId')}>{node.uid}</div>
                        <div data-gantt-col="gWbs" className="shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-medium text-gray-500" style={getGanttColStyle('gWbs')}>{node.wbsCode || ''}</div>
                        <div
                            className={`shrink-0 text-xs font-medium ${node.type === 'subphase' ? 'text-gray-700' : 'text-gray-800'} py-1.5 px-4 border-r border-gray-200 flex items-center gap-2`}
                            data-gantt-sidebar
                            style={{ paddingLeft: `${(node.level * 20) + 16}px`, width: `${sidebarWidth}px` }}
                        >
                            {node.children && node.children.length > 0 && (
                                isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-gray-400" /> : <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
                            )}
                            {/* Grupo raiz: quadradinho na cor da fase, que liga o nome às barras. */}
                            {node.level === 0 && node.color && (
                                <span aria-hidden className="w-2.5 h-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: node.color }} />
                            )}
                            <span className="truncate">{stripWbsPrefix(node.name, node.wbsCode)}</span>
                            {taskInsights?.[node.id]?.hasAlert && (
                                <div className="shrink-0 flex items-center justify-center text-red-500 cursor-help relative group/insight ml-auto mr-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
                                    <div className="absolute left-1/2 bottom-full mb-1 -translate-x-1/2 hidden group-hover/insight:block w-48 p-2 bg-gray-900 border border-gray-800 text-white text-xs font-medium leading-tight rounded shadow-xl z-[100] text-center whitespace-normal">
                                        {taskInsights[node.id].message}
                                    </div>
                                </div>
                            )}
                            {outlineActions && (
                                <div className={`shrink-0 ${taskInsights?.[node.id]?.hasAlert ? '' : 'ml-auto'}`} onClick={(e) => e.stopPropagation()}>
                                    <OutlineRowMenu node={node} actions={outlineActions} />
                                </div>
                            )}
                        </div>
                        <div data-gantt-col="gPred" className="shrink-0 border-r border-gray-200 flex items-center px-0.5" style={getGanttColStyle('gPred')}>
                            {(() => {
                                const ns = schedule.itemSchedules?.find(s => s.id === node.id);
                                return (
                                    <input
                                        type="text"
                                        className="w-full bg-transparent border-none rounded text-center text-xs p-0.5 focus:ring-1 focus:ring-blue-300 font-medium text-blue-600"
                                        value={ns?.predecessors?.map(p => idToUid[p.id] || '').filter(Boolean).join(', ') || ''}
                                        onChange={(e) => handleUpdatePredecessorField(node.id, 'uid', e.target.value)}
                                        onClick={(e) => e.stopPropagation()}
                                        placeholder="-"
                                    />
                                );
                            })()}
                        </div>
                        <div data-gantt-col="gDur" className="shrink-0 border-r border-gray-200" style={getGanttColStyle('gDur')}></div>
                        <div data-gantt-col="gStart" className="shrink-0 border-r border-gray-200 flex items-center justify-center" style={getGanttColStyle('gStart')} onClick={(e) => e.stopPropagation()}>
                            {(() => {
                                if (schedule.autoRollupParentDates) {
                                    return node.earlyStart
                                        ? <span className="text-xs font-medium text-gray-600">{fmtLocalDate(node.earlyStart)}</span>
                                        : null;
                                }
                                // INÍCIO do pai = rollup (mín. dos filhos), igual ao FIM (máx. dos filhos).
                                // Não usar a startDate armazenada do grupo, que pode ficar "presa" e
                                // divergir dos filhos. A edição manual ainda funciona: o onChange cascateia
                                // o deslocamento para os filhos e o novo rollup passa a ser o valor editado.
                                const effectiveDate = node.earlyStart || '';
                                // Texto no tamanho/formato das outras datas da grade; o calendário abre no clique.
                                return (
                                    <CampoDataDaGrade
                                        className="px-0.5"
                                        value={effectiveDate}
                                        texto={effectiveDate ? fmtLocalDate(effectiveDate) : ''}
                                        onChange={(v) => handleUpdateItemSchedule(node.id, 'startDate', v)}
                                    />
                                );
                            })()}
                        </div>
                        <div data-gantt-col="gEnd" className="shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-medium text-gray-500" style={getGanttColStyle('gEnd')}>
                            {(() => {
                                // FIM do nó-pai é sempre derivado (read-only): mostra o rollup (máx dos filhos),
                                // nunca um endDate antigo armazenado que poderia ficar "preso".
                                const effectiveDate = terminoParaExibir(node.earlyStart, node.earlyFinish, cal);
                                return effectiveDate ? fmtLocalDate(effectiveDate) : '';
                            })()}
                        </div>
                        <div data-gantt-col="gEsEf" className="shrink-0 border-r border-gray-200 flex flex-col items-center justify-center text-xs font-medium text-blue-600 leading-tight" style={getGanttColStyle('gEsEf')}>
                            {node.earlyStart ? <span>{fmtLocalDate(node.earlyStart, { day: '2-digit', month: '2-digit' })}</span> : null}
                            {node.earlyFinish ? <span>{fmtLocalDate(terminoParaExibir(node.earlyStart, node.earlyFinish, cal), { day: '2-digit', month: '2-digit' })}</span> : null}
                        </div>
                        <div data-gantt-col="gLsLf" className="shrink-0 border-r border-gray-200" style={getGanttColStyle('gLsLf')}></div>
                        <div data-gantt-col="gFloat" className="shrink-0 border-r border-gray-200" style={getGanttColStyle('gFloat')}></div>
                        <div data-gantt-col="gBudgeted" className="shrink-0 border-r border-gray-200 flex items-center justify-end px-2 text-xs font-medium text-gray-500" style={getGanttColStyle('gBudgeted')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.budgetedTotal)}
                        </div>
                        <div data-gantt-col="gBudgetedWithBdi" className="shrink-0 border-r border-gray-100 flex items-center justify-end px-2 text-xs font-medium text-gray-700" style={getGanttColStyle('gBudgetedWithBdi')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.budgetedWithBdiTotal)}
                        </div>
                        <div data-gantt-col="gPlanned" className="shrink-0 flex items-center justify-end px-2 text-xs font-medium text-blue-700 border-r border-gray-100" style={getGanttColStyle('gPlanned')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.plannedTotal)}
                        </div>
                        <div data-gantt-col="gRealized" className="shrink-0 flex items-center justify-end px-2 text-xs font-medium text-emerald-600 border-r border-gray-100" style={getGanttColStyle('gRealized')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.realizedTotal || 0)}
                        </div>
                        <div data-gantt-col="gVariation" className={`shrink-0 flex items-center justify-end px-2 text-xs font-medium border-r border-gray-100 ${(node.variation ?? 0) > 0 ? 'text-red-500' : (node.variation ?? 0) < 0 ? 'text-emerald-500' : 'text-gray-400'}`} style={getGanttColStyle('gVariation')}>
                            {new Intl.NumberFormat('pt-BR', { style: 'decimal', minimumFractionDigits: 2 }).format(node.variation || 0)}
                        </div>
                        <div data-gantt-col="gResources" className="shrink-0 flex items-center px-2 border-r border-gray-200 overflow-hidden" style={getGanttColStyle('gResources')}>
                            <div className="flex -space-x-1.5 overflow-hidden py-1">
                                {(() => {
                                    const allocations = node.schedule?.allocations || [];
                                    if (allocations.length === 0) return <span className="text-xs text-gray-300 italic">Nenhum</span>;
                                    return allocations.map((alloc: ResourceAllocation, idx: number) => (
                                        <div key={idx} className="w-7 h-7 rounded-full bg-white border border-gray-200 flex items-center justify-center text-xs font-medium text-indigo-600 shadow-sm ring-1 ring-white" title={(alloc as any).roleName || (alloc as any).workerName || (alloc as any).teamName}>
                                            {((alloc as any).roleName || (alloc as any).workerName || (alloc as any).teamName || '?').substring(0, 1).toUpperCase()}
                                        </div>
                                    ));
                                })()}
                            </div>
                        </div>
                        <div data-gantt-col="gRealPct" className="shrink-0 flex items-center justify-center" style={getGanttColStyle('gRealPct')}>
                            <div className="text-xs text-blue-600 font-medium">
                                {(node.total > 0 ? (node.realizedPhysicalTotal / node.total * 100) : 0).toFixed(0)}%
                            </div>
                        </div>
                        <div data-gantt-col="gFinPct" className="shrink-0 flex items-center justify-center" style={getGanttColStyle('gFinPct')}>
                            <div className="text-xs text-amber-600 font-medium">
                                {(node.total > 0 ? (node.realizedFinancialTotal / node.total * 100) : 0).toFixed(0)}%
                            </div>
                        </div>
                    </div>
                    {/* Linha de grupo: um tom leve sobre a grade única — antes a faixa alternada
                        do grupo era mais escura (`bg-gray-200/40`), desenhada por linha. */}
                    <div className="flex-1 bg-gray-500/[0.04] group-hover/row:bg-blue-50/10 transition-colors relative h-full overflow-hidden" style={{ width: `${totalWidth}px` }}>

                        {(visibleSummaryLevels.has(node.type)) && node.earlyStart && node.earlyFinish ? (() => {
                            const start = new Date(node.earlyStart).getTime();
                            const finish = new Date(node.earlyFinish).getTime();
                            const startOffset = Math.max(0, (start - minDate.getTime()) / (1000 * 60 * 60 * 24));
                            const durationDays = Math.max(1, (finish - start) / (1000 * 60 * 60 * 24) + 1);
                            const width = durationDays * pxPerDay;
                            const left = startOffset * pxPerDay;
                            // Barra de resumo na COR DA FASE (21/11/2026, print de referência) — até
                            // então era sempre cinza. Fina, com os ganchos descendo nas pontas.
                            const baseColor = node.color || COR_SEM_FASE;

                            const progress = node.total > 0 ? (node.realizedTotal / node.total) * 100 : 0;
                            // Fundo = tom claro da cor; o progresso pinta por cima a cor sólida.
                            const fundoDaBarra = tomClaro(baseColor);
                            // Cada gancho tem a cor da PONTA da barra ao lado (12/10/2026: "as cores devem
                            // ser as mesmas" — eram o cinza sólido sob uma barra clara). A esquerda fica
                            // sólida quando o progresso já começou; a direita, só ao chegar a 100%.
                            const corGanchoEsquerdo = progress > 0 ? baseColor : fundoDaBarra;
                            const corGanchoDireito = progress >= 100 ? baseColor : fundoDaBarra;

                            return (
                                <div
                                    className="absolute top-[11px] h-2.5 z-20 overflow-visible flex items-center group/summary-bar"
                                    style={{ left: `${left}px`, width: `${width}px` }}
                                >
                                    {/* Barra do grupo: faixa fina na cor da fase; o % fica no title. */}
                                    <div
                                        className="absolute inset-0 overflow-hidden flex items-center"
                                        style={{ backgroundColor: fundoDaBarra }}
                                    >
                                        <div
                                            className="h-full transition-all duration-500"
                                            style={{ width: `${Math.min(100, progress)}%`, backgroundColor: baseColor }}
                                        />
                                    </div>

                                    {/* Ganchos (end caps) das pontas, estilo MS Project: triângulos que descem
                                        nas extremidades da barra de resumo. Ficam FORA da div que recorta o
                                        progresso (aquela tem overflow-hidden), senão seriam cortados. */}
                                    <div
                                        className="absolute left-0 top-full w-0 h-0 pointer-events-none"
                                        style={{ borderTop: `6px solid ${corGanchoEsquerdo}`, borderRight: '6px solid transparent' }}
                                    />
                                    <div
                                        className="absolute right-0 top-full w-0 h-0 pointer-events-none"
                                        style={{ borderTop: `6px solid ${corGanchoDireito}`, borderLeft: '6px solid transparent' }}
                                    />

                                    {/* Rótulo fora, à direita: "Fundação (16 d)". */}
                                    <div className="absolute left-[calc(100%+6px)] top-1/2 -translate-y-1/2 whitespace-nowrap text-xs text-gray-600 pointer-events-none">
                                        {stripWbsPrefix(node.name, node.wbsCode)} ({durationDays.toFixed(0)} d)
                                    </div>

                                    <div className="opacity-0 group-hover/summary-bar:opacity-100 absolute -top-8 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap z-50 pointer-events-none font-medium">
                                        {node.name}: {fmtLocalDate(node.earlyStart)} - {fmtLocalDate(terminoParaExibir(node.earlyStart, node.earlyFinish, cal))} ({durationDays.toFixed(0)}d) · {progress.toFixed(0)}% realizado
                                    </div>
                                </div>
                            );
                        })() : null}
                    </div>
                </div>
                {(isExpanded || !isVisible) && node.children.map(child => renderGanttRow(child, isVisible))}
            </div>
        );
    };


    try {
        const flattened: Record<string, number> = {};
        let rowIdx = 0;
        const flatten = (nodes: HierarchyNode[], isParentExpanded = true) => {
            nodes.forEach(node => {
                const isVisible = visibleSummaryLevels.has(node.type);
                const isExpanded = expandedNodes[node.id];

                if (isParentExpanded && isVisible) {
                    flattened[node.id] = rowIdx++;
                }

                if (node.children) {
                    // Filtering via visibleSummaryLevels should NOT stop children from being flattened
                    // Only the expansion state (toggle) should prevent descendants from having a row index
                    flatten(node.children, isParentExpanded && isExpanded);
                }
            });
        };
        flatten(hierarchy);


        // Resolve selected task for detail modal
        let selectedNode: { node: HierarchyNode; item: BudgetEntry } | null = null;
        if (selectedTaskId) {
            const walkForModal = (nodes: HierarchyNode[]) => {
                nodes.forEach(n => {
                    if (n.type === 'item' && n.data && n.data.id === selectedTaskId) selectedNode = { node: n, item: n.data };
                    if (n.children) walkForModal(n.children);
                });
            };
            walkForModal(hierarchy);
        }

        return (
            <>
            {selectedNode && (() => {
                const sn = selectedNode as { node: HierarchyNode; item: BudgetEntry };
                return (
                    <TaskDetailModal
                        node={sn.node}
                        item={sn.item}
                        itemSchedule={schedule.itemSchedules?.find(s => s.id === selectedTaskId) ?? undefined}
                        idToUid={idToUid}
                        allItems={allItems}
                        onClose={() => setSelectedTaskId(null)}
                        handleUpdateItemSchedule={handleUpdateItemSchedule}
                        handleUpdateRealPct={handleUpdateRealPct}
                        handleUpdateCrewField={handleUpdateCrewField}
                        onEditPredecessors={() => { setSelectedTaskId(null); setPredecessorModalTask(sn.item.id); }}
                        onToggleSplit={onToggleSplit}
                        measurement={measurementRollup?.[sn.item.id]}
                    />
                );
            })()}
            <div
                ref={containerRef}
                style={alturaMaxima ? { maxHeight: `${alturaMaxima}px` } : undefined}
                onScroll={handleScroll}
                onWheel={handleWheel}
                onPointerDown={handlePointerDown}
                // Sem `scrollbar-thin`/`scrollbar-thumb-*`/`scrollbar-track-*`: o Tailwind v4 os
                // traduz em scrollbar-width/scrollbar-color, que no Chrome 121+ DESLIGAM a barra
                // do app (index.css) neste elemento — o Gantt ficava com a barra nativa, que não
                // alarga (11/10/2026). Travado em __tests__/barraDeRolagemPadrao.test.ts.
                // SEM moldura própria (12/10/2026: "parece haver duas bornas arredondadas na vista gannt"): o card
                // da vista (FinancialSchedule: `rounded-2xl border shadow-sm overflow-hidden`, compartilhado com
                // a Tabela) já é a moldura — o Gantt tinha outra, `rounded-3xl border shadow-sm`, dentro dela.
                // `data-gantt-rolador` é o gancho dos testes de navegador (antes: o `rounded-3xl`).
                data-gantt-rolador
                className="flex-1 overflow-auto bg-white relative"
            >
                <div className="inline-block min-w-full">
                    {/* Gantt Header */}
                    <div className="flex flex-col sticky top-0 z-50 bg-white border-b border-gray-200 shadow-sm">
                        {/* Linha macro (mês/ano) — estilo MS Project: agrupa as colunas de dia/semana/mês */}
                        {timelineMacroColumns.length > 0 && (
                            <div className="flex border-b border-gray-200">
                                <div
                                    className="shrink-0 sticky left-0 z-60 bg-white"
                                    style={{ width: `${getGanttSidebarTotal()}px` }}
                                />
                                <div
                                    ref={macroHeaderRef}
                                    className="flex-1 flex overflow-hidden bg-white"
                                    style={{ width: `${totalWidth}px` }}
                                >
                                    {timelineMacroColumns.map((group, index) => (
                                        <div
                                            key={index}
                                            className="shrink-0 border-l border-gray-200 flex items-center justify-center px-1 py-1"
                                            style={{ width: `${group.width}px` }}
                                        >
                                            <span className="text-xs font-semibold text-gray-700 truncate">{group.label}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div className="flex">
                        <div
                            className="shrink-0 flex sticky left-0 z-60 bg-white shadow-[4px_0_10px_-4px_rgba(0,0,0,0.05)] border-r border-gray-200"
                            style={{ width: `${getGanttSidebarTotal()}px` }}
                        >
                            <div data-gantt-col="gId" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-700" style={getGanttColStyle('gId')}>ID{GanttResizeHandle && <GanttResizeHandle colKey="gId" />}</div>
                            <div data-gantt-col="gWbs" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-700" style={getGanttColStyle('gWbs')}>Item{GanttResizeHandle && <GanttResizeHandle colKey="gWbs" />}</div>
                            <div className="relative shrink-0 px-4 py-3 text-xs font-semibold text-gray-700 border-r border-gray-200 bg-white/80 backdrop-blur-sm flex items-center justify-between group/h-task" data-gantt-sidebar style={{ width: `${sidebarWidth}px` }}>
                                {/* Sidebar resize handle */}
                                <div
                                    className="absolute right-0 top-0 bottom-0 w-[5px] cursor-col-resize z-30 group/sresize hover:bg-blue-400/40 active:bg-blue-500/60 transition-colors"
                                    onMouseDown={onSidebarResizeStart}
                                    title="Arrastar para redimensionar"
                                >
                                    <div className="absolute right-0 top-1/4 bottom-1/4 w-px bg-gray-300 group-hover/sresize:bg-blue-400" />
                                </div>
                                <span>Tarefa / Atividade</span>
                            </div>

                            <div data-gantt-col="gPred" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-700" style={getGanttColStyle('gPred')}>Préd.{GanttResizeHandle && <GanttResizeHandle colKey="gPred" />}</div>
                            <div data-gantt-col="gDur" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-700" style={getGanttColStyle('gDur')}>Dur.{GanttResizeHandle && <GanttResizeHandle colKey="gDur" />}</div>
                            <div data-gantt-col="gStart" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-700" style={getGanttColStyle('gStart')}>Início{GanttResizeHandle && <GanttResizeHandle colKey="gStart" />}</div>
                            <div data-gantt-col="gEnd" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-700" style={getGanttColStyle('gEnd')}>Fim{GanttResizeHandle && <GanttResizeHandle colKey="gEnd" />}</div>
                            <div data-gantt-col="gEsEf" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-blue-400 bg-blue-50/30" style={getGanttColStyle('gEsEf')}>P.I/P.T{GanttResizeHandle && <GanttResizeHandle colKey="gEsEf" />}</div>
                            <div data-gantt-col="gLsLf" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-orange-400 bg-orange-50/30" style={getGanttColStyle('gLsLf')}>M.I/M.T{GanttResizeHandle && <GanttResizeHandle colKey="gLsLf" />}</div>
                            <div data-gantt-col="gFloat" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-indigo-400" style={getGanttColStyle('gFloat')}>F.L{GanttResizeHandle && <GanttResizeHandle colKey="gFloat" />}</div>
                            <div data-gantt-col="gBudgeted" className="relative shrink-0 border-r border-gray-200 flex items-center justify-end px-2 text-xs font-semibold text-gray-700" style={getGanttColStyle('gBudgeted')}>Orçado{GanttResizeHandle && <GanttResizeHandle colKey="gBudgeted" />}</div>
                            <div data-gantt-col="gBudgetedWithBdi" className="relative shrink-0 border-r border-gray-200 flex items-center justify-end px-2 text-xs font-semibold text-gray-700" style={getGanttColStyle('gBudgetedWithBdi')}>Orçado c/ BDI{GanttResizeHandle && <GanttResizeHandle colKey="gBudgetedWithBdi" />}</div>
                            <div data-gantt-col="gPlanned" className="relative shrink-0 border-r border-gray-200 flex items-center justify-end px-2 text-xs font-semibold text-blue-500" style={getGanttColStyle('gPlanned')}>Planej.{GanttResizeHandle && <GanttResizeHandle colKey="gPlanned" />}</div>
                            <div data-gantt-col="gRealized" className="relative shrink-0 border-r border-gray-200 flex items-center justify-end px-2 text-xs font-semibold text-emerald-500" style={getGanttColStyle('gRealized')}>Realizado{GanttResizeHandle && <GanttResizeHandle colKey="gRealized" />}</div>
                            <div data-gantt-col="gVariation" className="relative shrink-0 border-r border-gray-200 flex items-center justify-end px-2 text-xs font-semibold text-gray-700" style={getGanttColStyle('gVariation')}>Variação{GanttResizeHandle && <GanttResizeHandle colKey="gVariation" />}</div>
                            <div data-gantt-col="gResources" className="relative shrink-0 border-r border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-700" style={getGanttColStyle('gResources')}>Recursos{GanttResizeHandle && <GanttResizeHandle colKey="gResources" />}</div>
                            <div data-gantt-col="gRealPct" className="relative shrink-0 flex items-center justify-center text-xs font-semibold text-blue-600" style={getGanttColStyle('gRealPct')}>% Físico{GanttResizeHandle && <GanttResizeHandle colKey="gRealPct" />}</div>
                            <div data-gantt-col="gFinPct" className="relative shrink-0 flex items-center justify-center text-xs font-semibold text-amber-600" style={getGanttColStyle('gFinPct')}>% Financ.{GanttResizeHandle && <GanttResizeHandle colKey="gFinPct" />}</div>
                        </div>
                        <div
                            ref={headerRef}
                            className="flex-1 flex overflow-hidden bg-white"
                            style={{ width: `${totalWidth}px` }}
                        >
                            {timelineColumns.map((column, index) => {
                                const dow = column.date.getDay();
                                const isWeekend = timeScale === 'day' && (dow === 0 || dow === 6);
                                return (
                                    <div
                                        key={index}
                                        className={`shrink-0 border-l border-gray-200 flex flex-col items-center justify-center px-1 py-1.5 ${column.isToday ? 'bg-red-50/50' : isWeekend ? 'bg-white' : ''}`}
                                        style={{ width: `${column.width}px` }}
                                    >
                                        <span className="text-xs font-medium text-gray-700 leading-none">{column.label}</span>
                                        <span className={`text-xs font-medium leading-none mt-1 ${column.isToday ? 'text-red-600' : 'text-gray-500'}`}>{column.subLabel}</span>
                                    </div>
                                );
                            })}
                        </div>
                        </div>
                    </div>

                    <div className="relative bg-white">
                        {gradeDaTimeline}
                        {hierarchy.map(node => renderGanttRow(node, true))}

                        {/* EAP vazia: o comando mora no ribbon (Estrutura › Novo grupo). */}
                        {hierarchy.length === 0 && (
                            <div className="flex border-b border-gray-100 h-9">
                                <div
                                    className="shrink-0 flex items-center sticky left-0 z-[35] bg-white border-r border-gray-200 px-4 text-sm text-gray-400"
                                    style={{ width: `${getGanttSidebarTotal()}px` }}
                                >
                                    Nenhum grupo ainda — Estrutura › Novo grupo
                                </div>
                            </div>
                        )}

                        {/* Global Today Line */}
                        {(() => {
                            const today = new Date();
                            const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
                            const minDateTime = minDate.getTime();
                            if (todayStart >= minDateTime) {
                                const offsetDays = (todayStart - minDateTime) / (1000 * 60 * 60 * 24);
                                const left = offsetDays * pxPerDay + getGanttSidebarTotal();
                                return (
                                    <div
                                        className="absolute top-0 bottom-0 border-l-2 border-dashed border-gray-500 z-[40] pointer-events-none"
                                        style={{ left: `${left}px` }}
                                        title="Hoje"
                                    >
                                        {/* Marcador do dia atual: círculo vermelho no topo da linha pontilhada */}
                                        <div className="absolute top-0 left-[1px] -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-red-500 bg-white shadow-sm" />
                                    </div>
                                );
                            }
                            return null;
                        })()}

                        <svg className="absolute top-0 left-0 w-full h-full pointer-events-none z-[25]" style={{ minHeight: `${rowIdx * 36}px`, width: `${totalWidth + getGanttSidebarTotal()}px` }}>
                            <defs>
                                {/* Setas das dependências (11/10/2026: *"dobrar o tamanho da seta. Esta
                                    muito pequena. a cor da seta deve ser a mesma cor da linha de
                                    conexão"*). Era UM marcador cinza 6×4 — a linha crítica, vermelha,
                                    terminava em seta cinza. Agora um por cor, 12×8 em px de tela
                                    (userSpaceOnUse: não escala com a espessura da linha, então crítica e
                                    normal têm o mesmo tamanho). `orient` — o atributo estava escrito
                                    `orientation`, que não existe: a seta apontava sempre para a
                                    direita, mesmo com a linha chegando pela direita. */}
                                {([['normal', COR_DEPENDENCIA], ['critica', COR_DEPENDENCIA_CRITICA]] as const).map(([tipo, cor]) => (
                                    <marker
                                        key={tipo}
                                        id={`gantt-seta-${tipo}`}
                                        markerUnits="userSpaceOnUse"
                                        markerWidth={COMPRIMENTO_SETA_PX}
                                        markerHeight={ALTURA_SETA_PX}
                                        refX={COMPRIMENTO_SETA_PX - 1}
                                        refY={ALTURA_SETA_PX / 2}
                                        orient="auto"
                                    >
                                        <path d={`M0,0 L${COMPRIMENTO_SETA_PX},${ALTURA_SETA_PX / 2} L0,${ALTURA_SETA_PX} Z`} fill={cor} />
                                    </marker>
                                ))}
                            </defs>
                            {(() => {
                                const tasks = schedule.itemSchedules || [];
                                return tasks.map(task => {
                                    if (!task.startDate || !task.predecessors?.length) return null;
                                    const taskIdx = flattened[task.id];
                                    if (taskIdx === undefined) return null;

                                    const destino = bordasDesenhadas(task.id);
                                    if (!destino) return null;
                                    const taskY = taskIdx * 36 + 18;

                                    return task.predecessors.map((pred, pIdx) => {
                                        const predTask = tasks.find(t => t.id === pred.id);
                                        const fromIdx = flattened[pred.id];
                                        if (!predTask?.startDate || fromIdx === undefined) return null;
                                        const origem = bordasDesenhadas(pred.id);
                                        if (!origem) return null;
                                        const predY = fromIdx * 36 + 18;

                                        const tipo: TipoDependencia = (['FS', 'SS', 'FF', 'SF'] as const).includes(pred.type as TipoDependencia) ? pred.type as TipoDependencia : 'FS';
                                        const isCritical = task.isCritical && predTask.isCritical;
                                        const color = isCritical ? COR_DEPENDENCIA_CRITICA : COR_DEPENDENCIA;
                                        const d = rotaDaDependencia({ ...origem, y: predY }, { ...destino, y: taskY }, tipo);

                                        return (
                                            <path
                                                key={`${task.id}-${pred.id}-${pIdx}`}
                                                d={d}
                                                fill="none"
                                                stroke={color}
                                                strokeWidth={isCritical ? 1.5 : 1}
                                                markerEnd={`url(#gantt-seta-${isCritical ? 'critica' : 'normal'})`}
                                                className="transition-all duration-300"
                                            />
                                        );
                                    });
                                });
                            })()}
                        </svg>
                    </div>
                </div>
            </div>
            </>
        );
    } catch (err) {
        console.error('Error rendering Gantt:', err);
        return <div className="p-4 text-red-500">Erro ao renderizar gráfico Gantt. Verifique o console.</div>;
    }
};
