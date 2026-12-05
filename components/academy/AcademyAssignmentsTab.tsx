import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Plus, RefreshCw, Search, Target, MoveHorizontal } from 'lucide-react';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import {
    ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns,
} from '../ui/TableUtils';
import AcademyAssignmentSheet, { type AlvoOpcao } from './AcademyAssignmentSheet';
import { academyService } from '../../services/academyService';
import { laborService } from '../../services/laborService';
import { useOrgWriteTarget } from '../../hooks/useOrgContext';
import type {
    AcademyAssignment, AcademyAssignmentAlvo, TrainingCourse,
} from '../../types/academy';
import type { Employee } from '../../services/laborService';
import { agruparLinhas, chavePorNome, chavePorRotulo, entradasDaPagina, type ChaveDeGrupo, type EntradaDaTela } from '../../utils/agruparLinhas';
import { useAgrupamento } from '../../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from '../ui/Agrupamento';

/**
 * Atribuições — quem deve fazer o quê, com que prazo.
 *
 * A materialização em matrícula é do cron (`generate_academy_alerts`), não da
 * tela: é assim que quem entra na empresa depois também é alcançado. O botão
 * "Processar agora" existe para não esperar até o dia seguinte.
 */

const COLUMNS: ColumnConfig[] = [
    { key: 'curso',      label: 'Treinamento', sortable: true },
    { key: 'alvo',       label: 'Atribuído a', sortable: true },
    { key: 'prazo',      label: 'Prazo',       sortable: true },
    { key: 'obrigatorio',label: 'Obrigatório', sortable: true },
    { key: 'reciclagem', label: 'Reciclagem',  sortable: true },
    { key: 'matriculas', label: 'Matrículas',  sortable: true },
    { key: 'status',     label: 'Status',      sortable: true },
    { key: 'actions',    label: 'Ações',       sortable: false },
];

const ALVO_LABEL: Record<AcademyAssignmentAlvo, string> = {
    COLABORADOR: 'Colaborador', CARGO: 'Cargo', FUNCAO: 'Função',
    EQUIPE: 'Equipe', OBRA: 'Obra', TODOS: 'Toda a organização',
};

// "Agrupar" das atribuições (guia de UI §6.12) — só contagem. Chave = o MESMO texto
// que a célula mostra (tipo de alvo = a 2ª linha de "Atribuído a").
type CampoAgruparAtribuicao = 'curso' | 'alvo_tipo' | 'status' | 'obrigatorio';
const OPCOES_AGRUPAR_ATRIBUICAO: { value: CampoAgruparAtribuicao; label: string }[] = [
    { value: 'curso', label: 'Treinamento' },
    { value: 'alvo_tipo', label: 'Tipo de alvo' },
    { value: 'status', label: 'Status' },
    { value: 'obrigatorio', label: 'Obrigatório' },
];
const SEM_GRUPO_ATRIBUICAO: Record<CampoAgruparAtribuicao, string> = {
    curso: 'Sem treinamento', alvo_tipo: 'Sem tipo de alvo', status: 'Sem status', obrigatorio: 'Sem definição',
};
const STATUS_ATRIBUICAO_LABEL: Record<string, string> = { ATIVA: 'Ativa', INATIVA: 'Inativa' };
function chaveDaAtribuicao(campo: CampoAgruparAtribuicao, a: AcademyAssignment): ChaveDeGrupo {
    switch (campo) {
        case 'curso': return chavePorNome(a.course_nome);
        case 'alvo_tipo': return chavePorRotulo(a.alvo_tipo, ALVO_LABEL);
        // A célula mostra "Inativa" para tudo que não é ATIVA.
        case 'status': return chavePorRotulo(a.status === 'ATIVA' ? 'ATIVA' : 'INATIVA', STATUS_ATRIBUICAO_LABEL);
        case 'obrigatorio': return chavePorNome(a.obrigatorio ? 'Sim' : 'Não');
    }
}

const TH_CLASS = 'px-6 py-2 border-r border-gray-100';
const TD_CLASS = 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal';

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `colunas.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de uma
// sequência fixa de JSX. NB: 'matriculas' não tem entrada de propósito — no
// JSX original essa coluna já não tinha cabeçalho próprio (só célula), então
// aqui ela cai no `if (!def) return null` e mantém o mesmo resultado visual.
const ASSIGNMENT_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    curso: { label: 'Treinamento', className: TH_CLASS },
    alvo: { label: 'Atribuído a', className: TH_CLASS },
    prazo: { label: 'Prazo', className: TH_CLASS },
    obrigatorio: { label: 'Obrigatório', className: TH_CLASS },
    reciclagem: { label: 'Reciclagem', className: TH_CLASS },
    status: { label: 'Status', className: TH_CLASS },
};

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `colunas.orderedVisibleColumns` (ordem arrastável) em vez de repetir
// um bloco condicional fixo por coluna.
function renderAssignmentCell(key: string, a: AcademyAssignment, nomeDoAlvo: (a: AcademyAssignment) => string): React.ReactNode {
    switch (key) {
        case 'curso':
            return <span className="text-gray-900">{a.course_nome || '—'}</span>;
        case 'alvo':
            return (
                <>
                    <p className="text-gray-800">{nomeDoAlvo(a)}</p>
                    <p className="text-xs text-gray-400">{ALVO_LABEL[a.alvo_tipo]}</p>
                </>
            );
        case 'prazo':
            return <span className="text-gray-600">{a.prazo_dias ? `${a.prazo_dias} dias` : '—'}</span>;
        case 'obrigatorio':
            return (
                <span className={a.obrigatorio ? 'text-rose-700' : 'text-gray-400'}>
                    {a.obrigatorio ? 'Sim' : 'Não'}
                </span>
            );
        case 'reciclagem':
            return (
                <span className={a.reciclagem_automatica ? 'text-emerald-700' : 'text-gray-400'}>
                    {a.reciclagem_automatica ? 'Automática' : 'Manual'}
                </span>
            );
        case 'matriculas':
            return a.sem_conteudo_publicado ? (
                <span className="text-amber-700">Sem conteúdo publicado</span>
            ) : (
                <span className={a.matriculas ? 'text-gray-700' : 'text-gray-400'}>
                    {a.matriculas ?? 0}
                </span>
            );
        case 'status':
            return (
                <span className={a.status === 'ATIVA' ? 'text-emerald-700' : 'text-gray-500'}>
                    {a.status === 'ATIVA' ? 'Ativa' : 'Inativa'}
                </span>
            );
        default:
            return null;
    }
}

interface Props {
    orgId?: string | null;
    courses: TrainingCourse[];
    employees: Employee[];
    /** `orgId` da obra recorta as obras do painel pela organização da atribuição. */
    projects: Array<{ id: string; name: string; orgId?: string | null }>;
    podeEditar: boolean;
    notify: (msg: string, tipo?: 'success' | 'error') => void;
}

const AcademyAssignmentsTab: React.FC<Props> = ({
    orgId, courses, employees, projects, podeEditar, notify,
}) => {
    const confirm = useConfirm();
    const [search, setSearch] = usePersistedState('academyAssignments:search', '');
    const colunas = useTableColumns(COLUMNS, 'academyAssignmentsColumns');
    const agrupamento = useAgrupamento<CampoAgruparAtribuicao>('academyAssignments:groupBy');
    // §6.1 — larguras iniciais; arrastar a borda e o autofit ajustam a partir daqui.
    const cols = useResizableColumns({ curso: 240, alvo: 200, prazo: 110, obrigatorio: 110, reciclagem: 120, matriculas: 110, status: 120, actions: 110 }, 'academyAssignmentsColWidths');
    // Largura = SOMA exata das colunas visíveis (§6.1) — nunca w-full com table-layout: fixed.
    const tableTotalWidth = colunas.orderedVisibleColumns
        .filter(key => key !== 'actions')
        .reduce((sum, key) => sum + cols.getWidth(key), 0)
        + (colunas.visibleColumns.includes('actions') ? cols.getWidth('actions') : 0);

    const [assignments, setAssignments] = useState<AcademyAssignment[]>([]);
    const [carregando, setCarregando] = useState(true);
    const [processando, setProcessando] = useState(false);
    // O painel abre SEMPRE com a organização da atribuição: a do registro (editar)
    // ou a escolhida (criar). Até 16/10/2026 o painel exigia a org do topo e, em
    // "Todas as organizações", o clique em "Nova atribuição" não fazia nada —
    // sem aviso (docs/planos/2026-10-16-treinamentos-em-portais-e-nova-atribuicao.md).
    const [sheet, setSheet] = useState<{
        assignment: AcademyAssignment | null;
        orgId: string;
        opcoes: Record<Exclude<AcademyAssignmentAlvo, 'TODOS'>, AlvoOpcao[]>;
    } | null>(null);
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    const [opcoes, setOpcoes] = useState<Record<Exclude<AcademyAssignmentAlvo, 'TODOS'>, AlvoOpcao[]>>({
        COLABORADOR: [], CARGO: [], FUNCAO: [], EQUIPE: [], OBRA: [],
    });

    const carregar = useCallback(async () => {
        setCarregando(true);
        try {
            setAssignments(await academyService.listAssignments(orgId));
        } catch (e: any) {
            notify('Erro ao carregar atribuições: ' + (e?.message || ''), 'error');
        } finally {
            setCarregando(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgId]);

    useEffect(() => { void carregar(); }, [carregar]);

    // Opções de alvo. Obras vêm do container (useStore().projects — já sem
    // projeto de sistema e só OBRA, REGRA #2/#3).
    // `org` null = "Todas" (lista); com org, recorta pela organização do painel.
    const carregarOpcoes = useCallback(async (org: string | null) => {
        const [{ cargos, funcoes }, teams] = await Promise.all([
            academyService.listCargoFuncaoOptions(org),
            org ? laborService.listTeams(org) : Promise.resolve([]),
        ]);
        return {
            COLABORADOR: employees
                .filter(e => e.status === 'ATIVO' && (!org || e.org_id === org))
                .map(e => ({ id: e.id, nome: e.name })),
            CARGO: cargos.map(c => ({ id: c.id, nome: c.nome })),
            FUNCAO: funcoes.map(f => ({ id: f.id, nome: f.nome })),
            EQUIPE: (teams as Array<{ id: string; name: string }>).map(t => ({ id: t.id, nome: t.name })),
            // Obra sem organização conhecida fica (melhor sobrar que sumir).
            OBRA: projects.filter(p => !org || !p.orgId || p.orgId === org).map(p => ({ id: p.id, nome: p.name })),
        };
    }, [employees, projects]);

    useEffect(() => {
        (async () => {
            try {
                setOpcoes(await carregarOpcoes(orgId ?? null));
            } catch {
                // Opções incompletas não impedem ver a lista.
            }
        })();
    }, [orgId, carregarOpcoes]);

    const abrirPainel = async (assignment: AcademyAssignment | null) => {
        // Editar: a org é a do registro. Criar: o topo manda; em "Todas", pergunta
        // (REGRA #5 — atribuição pertence a UMA organização, modo 'single').
        let org: string | null = assignment?.org_id ?? null;
        if (!org) {
            const alvo = await resolveWriteOrg('single');
            if (!alvo || alvo.kind !== 'org') return;   // cancelou
            org = alvo.orgId;
        }
        try {
            const opcoesDoPainel = org === orgId ? opcoes : await carregarOpcoes(org);
            setSheet({ assignment, orgId: org, opcoes: opcoesDoPainel });
        } catch (e: any) {
            notify('Não foi possível carregar as opções da atribuição: ' + (e?.message || ''), 'error');
        }
    };

    const nomeDoAlvo = useCallback((a: AcademyAssignment) => {
        if (a.alvo_tipo === 'TODOS') return 'Toda a organização';
        const lista = opcoes[a.alvo_tipo] ?? [];
        return lista.find(o => o.id === a.alvo_id)?.nome ?? '—';
    }, [opcoes]);

    const processarAgora = async () => {
        setProcessando(true);
        try {
            const r = await academyService.runAlerts(7, orgId);
            await carregar();

            // "0 criadas" sem explicação faz o RH clicar de novo achando que
            // travou. Quando não há nada a criar, dizer o motivo mais provável.
            if (r.novas === 0 && r.reciclagens === 0) {
                const temBloqueada = assignments.some(a => a.status === 'ATIVA' && a.sem_conteudo_publicado);
                notify(
                    temBloqueada
                        ? 'Nenhuma matrícula criada — há treinamento sem versão publicada. Publique o conteúdo primeiro.'
                        : 'Nenhuma matrícula nova: todos os alcançados já estão matriculados.',
                    temBloqueada ? 'error' : 'success',
                );
                return;
            }
            notify(`${r.novas} matrícula(s) criada(s), ${r.reciclagens} reciclagem(ns), ${r.expiradas} expirada(s).`);
        } catch (e: any) {
            notify('Erro ao processar: ' + (e?.message || ''), 'error');
        } finally {
            setProcessando(false);
        }
    };

    const inativar = async (a: AcademyAssignment) => {
        const ok = await confirm({
            title: 'Inativar atribuição?',
            message: 'Novas matrículas deixam de ser criadas. As já existentes continuam valendo.',
            variant: 'warning',
            confirmLabel: 'Inativar',
        });
        if (!ok) return;
        await academyService.deleteAssignment(a.id);
        setAssignments(prev => prev.map(x => x.id === a.id ? { ...x, status: 'INATIVA' } : x));   // §22
    };

    const filtradas = useMemo(() => {
        const termo = search.trim().toLowerCase();
        const base = !termo ? assignments : assignments.filter(a =>
            (a.course_nome || '').toLowerCase().includes(termo) ||
            nomeDoAlvo(a).toLowerCase().includes(termo));

        if (!colunas.sortColumn) return base;
        const dir = colunas.sortDirection === 'asc' ? 1 : -1;
        return [...base].sort((a, b) => {
            switch (colunas.sortColumn) {
                case 'curso':       return dir * (a.course_nome || '').localeCompare(b.course_nome || '');
                case 'alvo':        return dir * nomeDoAlvo(a).localeCompare(nomeDoAlvo(b));
                case 'prazo':       return dir * ((a.prazo_dias ?? 0) - (b.prazo_dias ?? 0));
                case 'obrigatorio': return dir * (Number(a.obrigatorio) - Number(b.obrigatorio));
                case 'reciclagem':  return dir * (Number(a.reciclagem_automatica) - Number(b.reciclagem_automatica));
                case 'matriculas':  return dir * ((a.matriculas ?? 0) - (b.matriculas ?? 0));
                case 'status':      return dir * a.status.localeCompare(b.status);
                default: return 0;
            }
        });
    }, [assignments, search, colunas.sortColumn, colunas.sortDirection, nomeDoAlvo]);

    const groupBy = agrupamento.campo;
    const grupos = useMemo(() => (groupBy === 'none' ? [] : agruparLinhas(filtradas, {
        chave: a => chaveDaAtribuicao(groupBy, a),
        semRotulo: SEM_GRUPO_ATRIBUICAO[groupBy],
        // Status Ativa → Inativa; o resto A→Z.
        ordem: groupBy === 'status' ? Object.keys(STATUS_ATRIBUICAO_LABEL) : undefined,
        direcao: agrupamento.direcao,
    })), [filtradas, groupBy, agrupamento.direcao]);
    const entradas: EntradaDaTela<AcademyAssignment>[] = useMemo(
        () => (agrupamento.agrupando
            ? entradasDaPagina(grupos, agrupamento.recolhidos)
            : filtradas.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupamento.agrupando, grupos, agrupamento.recolhidos, filtradas],
    );
    // dados + espaçador + Ações (sem checkbox).
    const colunasDaLinha = colunas.orderedVisibleColumns.filter(key => key !== 'actions').length + 1
        + (colunas.visibleColumns.includes('actions') ? 1 : 0);

    // A atribuição sem conteúdo publicado é criada normalmente e nunca gera
    // matrícula — o RH atribui, acha que resolveu, e ninguém recebe nada.
    const bloqueadas = assignments.filter(a => a.status === 'ATIVA' && a.sem_conteudo_publicado);

    return (
        <>
        {bloqueadas.length > 0 && (
            <div className="p-4 mb-3 bg-amber-50 border border-amber-200 rounded-[10px] flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                    <p className="text-xs font-semibold text-amber-900">
                        {bloqueadas.length} atribuição(ões) não vão gerar matrícula
                    </p>
                    <p className="text-xs text-amber-700 mt-1">
                        {[...new Set(bloqueadas.map(a => a.course_nome).filter(Boolean))].join(' · ')}
                        {' '}— o treinamento ainda não tem versão <span className="font-medium">publicada</span>.
                        Abra o Catálogo, clique em “Montar conteúdo” e publique a versão; até lá o colaborador
                        não vê nada, mesmo com a atribuição ativa.
                    </p>
                </div>
            </div>
        )}

        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-2 border-b border-gray-100 bg-white">
                <div className="flex flex-wrap gap-2.5 items-center">
                    <div className="relative flex-[1_1_16rem] min-w-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Buscar treinamento ou alvo..."
                            className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                        />
                    </div>
                    {/* Agrupar — guia de UI §6.12 */}
                    <AgruparControles
                        opcoes={OPCOES_AGRUPAR_ATRIBUICAO}
                        campo={groupBy}
                        onCampo={agrupamento.setCampo}
                        direcao={agrupamento.direcao}
                        onDirecao={agrupamento.setDirecao}
                        chavesDosGrupos={grupos.map(g => g.key)}
                        algumRecolhido={agrupamento.recolhidos.size > 0}
                        onAlternarTodos={agrupamento.alternarTodos}
                        title="Agrupar as atribuições"
                    />

                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                        <ColumnConfigButton
                            columns={COLUMNS.filter(c => c.key !== 'actions')}
                            visibleColumns={colunas.visibleColumns}
                            showColumnConfig={colunas.showColumnConfig}
                            onToggleShow={() => colunas.setShowColumnConfig(!colunas.showColumnConfig)}
                            onToggleColumn={colunas.toggleColumn}
                            onReset={colunas.resetColumns}
                        />
                        {/* Autofit sob comando explícito, nunca automático (§6.1.2) */}
                        <button
                            onClick={() => cols.autoFit()}
                            className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                            title="Ajustar largura das colunas ao conteúdo"
                        >
                            <MoveHorizontal className="w-4 h-4" />
                        </button>
                    </div>

                    <button
                        onClick={processarAgora}
                        disabled={processando || !podeEditar}
                        title={!podeEditar ? 'Você não tem permissão para processar atribuições' : 'Cria as matrículas pendentes sem esperar o processamento diário'}
                        className="flex items-center gap-1.5 h-9 px-3 rounded-[6px] border border-gray-200 bg-white text-sm font-medium text-gray-600 hover:bg-gray-50 transition-all shrink-0 disabled:opacity-50"
                    >
                        {processando
                            ? <Loader2 className="w-[15px] h-[15px] animate-spin" />
                            : <RefreshCw className="w-[15px] h-[15px]" />}
                        Processar agora
                    </button>

                    <button
                        onClick={() => { void abrirPainel(null); }}
                        disabled={!podeEditar || courses.length === 0}
                        title={!podeEditar ? 'Você não tem permissão para atribuir treinamentos'
                             : courses.length === 0 ? 'Cadastre um treinamento primeiro' : undefined}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95 shrink-0 disabled:opacity-50"
                    >
                        <Plus className="w-[15px] h-[15px]" /> Nova atribuição
                    </button>
                </div>
            </div>

            {carregando ? (
                <div className="text-center py-12">
                    <Loader2 className="w-8 h-8 text-blue-600 mx-auto animate-spin" />
                    <p className="mt-2 text-gray-500">Carregando atribuições...</p>
                </div>
            ) : filtradas.length === 0 ? (
                <div className="text-center py-12">
                    <Target className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma atribuição cadastrada</h3>
                    <p className="text-sm text-gray-500">
                        Atribua um treinamento por cargo, função, equipe ou obra — quem entrar depois também é alcançado.
                    </p>
                </div>
            ) : (
                <div className="overflow-auto max-h-[70vh]">
                    <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                        <colgroup>
                            {colunas.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                            ))}
                            {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio */}
                            <col />
                            {colunas.visibleColumns.includes('actions') && <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />}
                        </colgroup>
                        <thead>
            <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                {colunas.orderedVisibleColumns.filter(key => key !== 'actions').map(key => {
                                    const def = ASSIGNMENT_COLUMN_HEADERS[key];
                                    if (!def) return null;
                                    return (
                                        <SortableHeader key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
                                            sortColumn={colunas.sortColumn} sortDirection={colunas.sortDirection}
                                            onSort={colunas.handleColumnSort}
                                            onMoveColumn={colunas.moveColumn}
                                            className={`${def.className} overflow-hidden`}>
                                            <cols.ResizeHandle colKey={key} />
                                        </SortableHeader>
                                    );
                                })}
                                {/* espaçador — casa com o <col /> sem largura, na mesma ordem */}
                                <th aria-hidden="true" className="border-r border-gray-100" />
                                {colunas.visibleColumns.includes('actions') && (
                                    <th className="px-6 py-2 text-right text-sm font-semibold text-gray-500 relative overflow-hidden">
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                            {entradas.map(e => {
                                if (e.tipo === 'grupo') return (
                                    <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                        colSpan={colunasDaLinha} onAlternar={agrupamento.alternar} semTotal />
                                );
                                const a = e.item;
                                return (
                                <tr key={a.id} className="hover:bg-blue-50/50 transition-colors">
                                    {colunas.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                        <td key={key} className={TD_CLASS}>
                                            {renderAssignmentCell(key, a, nomeDoAlvo)}
                                        </td>
                                    ))}
                                    {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                                    {colunas.visibleColumns.includes('actions') && (
                                        <td className="px-6 py-2.5 text-right">
                                            <div className="flex items-center justify-end gap-1.5">
                                                <ActionIconButton
                                                    kind="edit"
                                                    onClick={() => { void abrirPainel(a); }}
                                                    disabled={!podeEditar}
                                                />
                                                <ActionIconButton
                                                    kind="delete"
                                                    title="Inativar"
                                                    onClick={() => inativar(a)}
                                                    disabled={!podeEditar || a.status === 'INATIVA'}
                                                />
                                            </div>
                                        </td>
                                    )}
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {orgTargetModal}

            {sheet && (
                <AcademyAssignmentSheet
                    open
                    onClose={() => setSheet(null)}
                    orgId={sheet.orgId}
                    // Só os treinamentos da organização da atribuição.
                    courses={courses.filter(c => c.org_id === sheet.orgId)}
                    assignment={sheet.assignment}
                    opcoes={sheet.opcoes}
                    onSaved={() => { void carregar(); notify(sheet.assignment ? 'Atribuição atualizada.' : 'Atribuição criada.'); }}
                    notify={notify}
                />
            )}
        </div>
        </>
    );
};

export default AcademyAssignmentsTab;
