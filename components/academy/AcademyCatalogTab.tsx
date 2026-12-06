import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Layers, Plus, Search, Shield, MoveHorizontal } from 'lucide-react';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import { useOrgWriteTarget } from '../../hooks/useOrgContext';
import {
    ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns,
} from '../ui/TableUtils';
import AcademyCourseSheet, { CAT_CONFIG } from './AcademyCourseSheet';
import { academyService } from '../../services/academyService';
import { trainingsService } from '../../services/trainingsService';
import type { TrainingCourse } from '../../types/academy';
import { agruparLinhas, chavePorNome, chavePorRotulo, entradasDaPagina, type ChaveDeGrupo, type EntradaDaTela } from '../../utils/agruparLinhas';
import { useAgrupamento } from '../../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from '../ui/Agrupamento';

/**
 * Catálogo de treinamentos — a mesma tabela de sempre, agora com Modalidade,
 * a versão vigente do conteúdo e a ação "Montar conteúdo".
 */

const COLUMNS: ColumnConfig[] = [
    { key: 'nome',        label: 'Treinamento', sortable: true },
    { key: 'categoria',   label: 'Categoria',   sortable: true },
    { key: 'modalidade',  label: 'Modalidade',  sortable: true },
    { key: 'nr',          label: 'NR',          sortable: true },
    { key: 'carga',       label: 'Carga',       sortable: true },
    { key: 'validade',    label: 'Validade',    sortable: true },
    { key: 'conteudo',    label: 'Conteúdo',    sortable: true },
    { key: 'obrigatorio', label: 'Obrigatório', sortable: true },
    { key: 'actions',     label: 'Ações',       sortable: false },
];

const MODALIDADE_LABEL: Record<string, string> = {
    PRESENCIAL: 'Presencial', EAD: 'EAD', HIBRIDO: 'Híbrido',
};

// "Agrupar" dos cursos (guia de UI §6.12) — só contagem. Chave = o MESMO texto que a célula mostra.
type CampoAgruparCurso = 'categoria' | 'modalidade' | 'nr' | 'obrigatorio';
const OPCOES_AGRUPAR_CURSO: { value: CampoAgruparCurso; label: string }[] = [
    { value: 'categoria', label: 'Categoria' },
    { value: 'modalidade', label: 'Modalidade' },
    { value: 'nr', label: 'NR' },
    { value: 'obrigatorio', label: 'Obrigatório' },
];
const SEM_GRUPO_CURSO: Record<CampoAgruparCurso, string> = {
    categoria: 'Sem categoria', modalidade: 'Sem modalidade', nr: 'Sem NR', obrigatorio: 'Sem definição',
};
const CATEGORIA_LABEL: Record<string, string> = Object.fromEntries(Object.entries(CAT_CONFIG).map(([k, v]) => [k, v.label]));
function chaveDoCurso(campo: CampoAgruparCurso, c: TrainingCourse): ChaveDeGrupo {
    switch (campo) {
        case 'categoria': return chavePorRotulo(c.categoria, CATEGORIA_LABEL);
        // A célula mostra "Presencial" quando a modalidade não veio.
        case 'modalidade': return chavePorRotulo(c.modalidade || 'PRESENCIAL', MODALIDADE_LABEL);
        case 'nr': return chavePorNome(c.nr_referencia);
        case 'obrigatorio': return chavePorNome(c.is_obrigatorio ? 'Sim' : 'Não');
    }
}

const CATALOG_TH_CLASS = 'px-6 py-2 border-r border-gray-100';
const CATALOG_TD_CLASS = 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal';

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `colunas.orderedVisibleColumns` (ordem que o usuário arrasta), em vez da
// sequência fixa derivada de `COLUMNS.filter(...)` no JSX original.
const CATALOG_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    nome: { label: 'Treinamento', className: CATALOG_TH_CLASS },
    categoria: { label: 'Categoria', className: CATALOG_TH_CLASS },
    modalidade: { label: 'Modalidade', className: CATALOG_TH_CLASS },
    nr: { label: 'NR', className: CATALOG_TH_CLASS },
    carga: { label: 'Carga', className: CATALOG_TH_CLASS },
    validade: { label: 'Validade', className: CATALOG_TH_CLASS },
    conteudo: { label: 'Conteúdo', className: CATALOG_TH_CLASS },
    obrigatorio: { label: 'Obrigatório', className: CATALOG_TH_CLASS },
};

interface RenderCatalogCellCtx {
    versoes: Record<string, string>;
}

// Conteúdo de cada <td> por coluna — extraído para função pura para que o <tbody>
// possa mapear `colunas.orderedVisibleColumns` (ordem arrastável) em vez de repetir
// um bloco condicional fixo por coluna.
function renderCatalogCell(key: string, c: TrainingCourse, ctx: RenderCatalogCellCtx): React.ReactNode {
    const cat = CAT_CONFIG[c.categoria];
    const ead = c.modalidade && c.modalidade !== 'PRESENCIAL';
    switch (key) {
        case 'nome':
            return (
                <>
                    <p className="text-gray-900">{c.nome}</p>
                    {c.instrutor && <p className="text-xs text-gray-400">{c.instrutor}</p>}
                </>
            );
        case 'categoria':
            return <span className={cat?.color ?? 'text-gray-600'}>{cat?.label ?? c.categoria}</span>;
        case 'modalidade':
            return <span className="text-gray-600">{MODALIDADE_LABEL[c.modalidade || 'PRESENCIAL']}</span>;
        case 'nr':
            return <span className="text-rose-600">{c.nr_referencia || '—'}</span>;
        case 'carga':
            return <span className="text-gray-600">{c.carga_horaria}h</span>;
        case 'validade':
            return <span className="text-gray-500">{c.validade_meses ? `${c.validade_meses} meses` : 'Sem validade'}</span>;
        case 'conteudo':
            // Explica em vez de omitir: "—" não dizia se faltava conteúdo ou se
            // o treinamento nem aceita conteúdo.
            return !ead ? <span className="text-gray-400">Presencial — sem conteúdo</span>
                : ctx.versoes[c.id] === 'rascunho'
                    ? <span className="text-amber-700">Rascunho — não publicado</span>
                    : ctx.versoes[c.id]
                        ? <span className="text-emerald-700">{ctx.versoes[c.id]}</span>
                        : <span className="text-gray-400">Sem conteúdo</span>;
        case 'obrigatorio':
            return c.is_obrigatorio ? (
                <span className="flex items-center gap-1 text-rose-700">
                    <Shield className="w-3.5 h-3.5" /> Sim
                </span>
            ) : <span className="text-gray-400">Não</span>;
        default:
            return null;
    }
}

interface Props {
    orgId?: string | null;
    courses: TrainingCourse[];
    carregando: boolean;
    podeEditar: boolean;
    onCoursesChange: (fn: (prev: TrainingCourse[]) => TrainingCourse[]) => void;
    onMontarConteudo: (course: TrainingCourse) => void;
    notify: (msg: string, tipo?: 'success' | 'error') => void;
}

const AcademyCatalogTab: React.FC<Props> = ({
    orgId, courses, carregando, podeEditar, onCoursesChange, onMontarConteudo, notify,
}) => {
    const confirm = useConfirm();
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    const [sheetOrgId, setSheetOrgId] = useState<string | null | undefined>(orgId);
    const [search, setSearch] = usePersistedState('academyCatalog:search', '');
    const colunas = useTableColumns(COLUMNS, 'academyCatalogColumns');
    const agrupamento = useAgrupamento<CampoAgruparCurso>('academyCatalog:groupBy');
    // §6.1 — larguras iniciais; arrastar a borda e o autofit ajustam a partir daqui.
    const cols = useResizableColumns({ nome: 260, categoria: 150, modalidade: 120, nr: 90, carga: 100, validade: 110, conteudo: 140, obrigatorio: 110, actions: 260 }, 'academyCatalogColWidths');
    // Largura = SOMA exata das colunas visíveis (§6.1) — nunca w-full com table-layout: fixed.
    const tableTotalWidth = colunas.orderedVisibleColumns
        .filter(key => key !== 'actions')
        .reduce((sum, key) => sum + cols.getWidth(key), 0)
        + (colunas.visibleColumns.includes('actions') ? cols.getWidth('actions') : 0);
    const [sheet, setSheet] = useState<{ course: TrainingCourse | null } | null>(null);

    const handleNewCourse = async () => {
        const target = await resolveWriteOrg('single');
        if (!target || target.kind !== 'org') return;
        const orgIdResolved = target.orgId;
        setSheetOrgId(orgIdResolved);
        setSheet({ course: null });
    };
    const [cargos, setCargos] = useState<Array<{ id: string; nome: string }>>([]);
    // course_id → "v3 vigente" | "rascunho" | undefined
    const [versoes, setVersoes] = useState<Record<string, string>>({});

    useEffect(() => {
        academyService.listCargoFuncaoOptions(orgId)
            .then(r => setCargos(r.cargos))
            .catch(() => setCargos([]));
    }, [orgId]);

    // Estado do conteúdo por curso — só para os que têm modalidade EAD/híbrida.
    useEffect(() => {
        const comConteudo = courses.filter(c => c.modalidade && c.modalidade !== 'PRESENCIAL');
        if (!comConteudo.length) { setVersoes({}); return; }

        let cancelado = false;
        (async () => {
            const entradas = await Promise.all(comConteudo.map(async c => {
                try {
                    const lista = await academyService.listVersions(c.id);
                    const pub = lista.find(v => v.status === 'PUBLICADA');
                    const rasc = lista.find(v => v.status === 'RASCUNHO');
                    return [c.id, pub ? `v${pub.versao} vigente` : rasc ? 'rascunho' : ''] as const;
                } catch {
                    return [c.id, ''] as const;
                }
            }));
            if (!cancelado) setVersoes(Object.fromEntries(entradas));
        })();
        return () => { cancelado = true; };
    }, [courses]);

    /**
     * Abre o construtor de conteúdo.
     *
     * Treinamento nasce PRESENCIAL, e o construtor só faz sentido em EAD/Híbrido.
     * Em vez de esconder o botão (o que deixava o caminho do vídeo indescobrível),
     * pergunta e habilita na hora.
     */
    const abrirConteudo = async (c: TrainingCourse) => {
        const ehEad = c.modalidade && c.modalidade !== 'PRESENCIAL';
        if (ehEad) { onMontarConteudo(c); return; }

        const ok = await confirm({
            title: 'Habilitar conteúdo a distância?',
            message: `"${c.nome}" está marcado como Presencial, então hoje só aceita registro de participação. Para montar aulas, vídeos e avaliação, ele passa a ser Híbrido — o registro presencial continua funcionando igual.`,
            variant: 'default',
            confirmLabel: 'Habilitar e montar conteúdo',
        });
        if (!ok) return;

        try {
            const atualizado = await trainingsService.updateTrainingCourse(c.id, { modalidade: 'HIBRIDO' });
            onCoursesChange(prev => prev.map(x => x.id === c.id ? atualizado : x));   // §22
            onMontarConteudo(atualizado);
        } catch (e: any) {
            notify('Não foi possível habilitar o conteúdo: ' + (e?.message || ''), 'error');
        }
    };

    const inativar = async (c: TrainingCourse) => {
        const ok = await confirm({
            title: 'Inativar treinamento?',
            message: 'Ele deixa de aparecer como opção para novos registros e atribuições. As evidências já registradas permanecem.',
            variant: 'warning',
            confirmLabel: 'Inativar',
        });
        if (!ok) return;
        await trainingsService.deleteTrainingCourse(c.id);
        onCoursesChange(prev => prev.map(x => x.id === c.id ? { ...x, status: 'INATIVO' } : x));   // §22
        notify('Treinamento inativado.');
    };

    const filtrados = useMemo(() => {
        const termo = search.trim().toLowerCase();
        const base = !termo ? courses : courses.filter(c =>
            c.nome.toLowerCase().includes(termo) ||
            (c.nr_referencia || '').toLowerCase().includes(termo));

        if (!colunas.sortColumn) return base;
        const dir = colunas.sortDirection === 'asc' ? 1 : -1;
        return [...base].sort((a, b) => {
            switch (colunas.sortColumn) {
                case 'nome':        return dir * a.nome.localeCompare(b.nome);
                case 'categoria':   return dir * a.categoria.localeCompare(b.categoria);
                case 'modalidade':  return dir * (a.modalidade || '').localeCompare(b.modalidade || '');
                case 'nr':          return dir * (a.nr_referencia || '').localeCompare(b.nr_referencia || '');
                case 'carga':       return dir * (a.carga_horaria - b.carga_horaria);
                case 'validade':    return dir * ((a.validade_meses ?? -1) - (b.validade_meses ?? -1));
                case 'conteudo':    return dir * (versoes[a.id] || '').localeCompare(versoes[b.id] || '');
                case 'obrigatorio': return dir * (Number(a.is_obrigatorio) - Number(b.is_obrigatorio));
                default: return 0;
            }
        });
    }, [courses, search, colunas.sortColumn, colunas.sortDirection, versoes]);

    const groupBy = agrupamento.campo;
    const grupos = useMemo(() => (groupBy === 'none' ? [] : agruparLinhas(filtrados, {
        chave: c => chaveDoCurso(groupBy, c),
        semRotulo: SEM_GRUPO_CURSO[groupBy],
        direcao: agrupamento.direcao,
    })), [filtrados, groupBy, agrupamento.direcao]);
    const entradas: EntradaDaTela<TrainingCourse>[] = useMemo(
        () => (agrupamento.agrupando
            ? entradasDaPagina(grupos, agrupamento.recolhidos)
            : filtrados.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupamento.agrupando, grupos, agrupamento.recolhidos, filtrados],
    );
    // dados + espaçador + Ações (sem checkbox).
    const colunasDaLinha = colunas.orderedVisibleColumns.filter(key => key !== 'actions').length + 1
        + (colunas.visibleColumns.includes('actions') ? 1 : 0);

    return (
        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-2 border-b border-gray-100 bg-white">
                <div className="flex flex-wrap gap-2.5 items-center">
                    <div className="relative flex-[1_1_16rem] min-w-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Buscar treinamento ou NR..."
                            className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                        />
                    </div>
                    {/* Agrupar — guia de UI §6.12 */}
                    <AgruparControles
                        opcoes={OPCOES_AGRUPAR_CURSO}
                        campo={groupBy}
                        onCampo={agrupamento.setCampo}
                        direcao={agrupamento.direcao}
                        onDirecao={agrupamento.setDirecao}
                        chavesDosGrupos={grupos.map(g => g.key)}
                        algumRecolhido={agrupamento.recolhidos.size > 0}
                        onAlternarTodos={agrupamento.alternarTodos}
                        title="Agrupar os cursos"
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
                        onClick={handleNewCourse}
                        disabled={!podeEditar}
                        title={!podeEditar ? 'Você não tem permissão para editar o catálogo' : undefined}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95 shrink-0 disabled:opacity-50"
                    >
                        <Plus className="w-[15px] h-[15px]" /> Novo treinamento
                    </button>
                </div>
            </div>

            {carregando ? (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto" />
                    <p className="mt-2 text-gray-500">Carregando...</p>
                </div>
            ) : filtrados.length === 0 ? (
                <div className="text-center py-12">
                    <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum treinamento cadastrado</h3>
                    <p className="text-sm text-gray-500">
                        Cadastre um treinamento para registrar participação ou montar conteúdo EAD.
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
                                    const def = CATALOG_COLUMN_HEADERS[key];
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
                                const c = e.item;
                                return (
                                    <tr key={c.id} className="hover:bg-blue-50/50 transition-colors">
                                        {colunas.orderedVisibleColumns.filter(key => key !== 'actions').map(key => (
                                            <td key={key} className={CATALOG_TD_CLASS}>
                                                {renderCatalogCell(key, c, { versoes })}
                                            </td>
                                        ))}
                                        {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                        <td aria-hidden="true" className="border-r border-gray-100"></td>
                                        {colunas.visibleColumns.includes('actions') && (
                                            <td className="px-6 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {/* Sempre visível, inclusive em treinamento presencial: antes o
                                                        botão simplesmente não existia, e não havia como descobrir
                                                        que o caminho do conteúdo passava por trocar a modalidade. */}
                                                    <button
                                                        onClick={() => abrirConteudo(c)}
                                                        disabled={!podeEditar}
                                                        title={!podeEditar ? 'Você não tem permissão para editar o catálogo' : undefined}
                                                        className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all disabled:opacity-40 disabled:hover:bg-transparent"
                                                    >
                                                        <Layers className="w-4 h-4" /> Montar conteúdo
                                                    </button>
                                                    <ActionIconButton
                                                        kind="edit"
                                                        onClick={() => { setSheetOrgId(c.org_id); setSheet({ course: c }); }}
                                                        disabled={!podeEditar}
                                                    />
                                                    <ActionIconButton
                                                        kind="delete"
                                                        title="Inativar"
                                                        onClick={() => inativar(c)}
                                                        disabled={!podeEditar || c.status === 'INATIVO'}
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

            {sheet && sheetOrgId && (
                <AcademyCourseSheet
                    open
                    onClose={() => setSheet(null)}
                    orgId={sheetOrgId}
                    course={sheet.course}
                    cargos={cargos}
                    onSaved={(salvo, criado) => {
                        onCoursesChange(prev => criado
                            ? [...prev, salvo]
                            : prev.map(x => x.id === salvo.id ? salvo : x));   // §22
                        notify(criado ? 'Treinamento criado.' : 'Treinamento atualizado.');
                    }}
                    notify={notify}
                />
            )}

            {orgTargetModal}
        </div>
    );
};

export default AcademyCatalogTab;
