import React from 'react';
import { FileText, FileSpreadsheet, Image as ImageIcon, Briefcase, Lock } from 'lucide-react';
import { SortableHeader, useTableColumns, useResizableColumns } from '../ui/TableUtils';
import { OpuraDocument } from '../../types';
import { NORMA_SITUACOES } from '../../utils/gedNormas';
import { entradasDaPagina, type EntradaDaTela, type Grupo } from '../../utils/agruparLinhas';
import { LinhaDeGrupo } from '../ui/Agrupamento';

/** Subconjunto do retorno de `useTableColumns` que a tabela precisa — cada tela
 * cria seu próprio hook (chave de persistência própria) e repassa aqui.
 * `orderedVisibleColumns`/`moveColumn` habilitam o drag-and-drop de colunas (estilo
 * ClickUp, ver GUIA_TABLE_UTILS.md) — todo chamador já os tem, pois passa o retorno
 * inteiro de `useTableColumns(...)`, então isto é aditivo (não quebra ninguém). */
type TableColumnsState = Pick<
  ReturnType<typeof useTableColumns>,
  'visibleColumns' | 'sortColumn' | 'sortDirection' | 'handleColumnSort' | 'orderedVisibleColumns' | 'moveColumn'
>;

/** Resize/autofit (§6.1) — opcional: quem não passar `cols` mantém o comportamento
 * anterior (sem redimensionamento), sem quebrar as telas que ainda não migraram. */
type ResizableColumnsState = ReturnType<typeof useResizableColumns>;

/** Extensão do arquivo em maiúsculas (ex: "PDF", "DWG") a partir do nome/caminho
 * armazenado — não é uma coluna persistida, é sempre derivada do arquivo ativo. */
export const getDocumentExtension = (name?: string): string => {
  if (!name) return '-';
  const ext = name.split('.').pop();
  return ext ? ext.toUpperCase() : '-';
};

/**
 * Ícone por tipo de arquivo (extraído de `OpuraDocsModule.tsx` — GED). Compartilhado
 * para que a coluna "Documento" fique idêntica em qualquer tela que use `<DocumentsTable>`.
 */
export const renderFileIcon = (mime: string, name?: string, iconByExtension?: Record<string, string>) => {
  if (!name) return <FileText className="w-8 h-8 text-gray-400" />;
  const ext = name.split('.').pop()?.toLowerCase();
  // Ícone cadastrado pela organização (aba "Extensões" dos Ajustes do GED) vence
  // o mapa fixo abaixo, que segue valendo como fallback.
  const custom = ext ? iconByExtension?.[ext] : undefined;
  if (custom) return <img src={custom} alt={ext} className="w-8 h-8 object-contain" />;
  if (ext === 'pdf') return <FileText className="w-8 h-8 text-rose-500" />;
  if (ext === 'xlsx' || ext === 'xls') return <FileSpreadsheet className="w-8 h-8 text-emerald-600" />;
  if (ext === 'docx' || ext === 'doc') return <FileText className="w-8 h-8 text-blue-600" />;
  if (ext === 'dwg') return <Briefcase className="w-8 h-8 text-amber-600" />;
  if (['png', 'jpg', 'jpeg'].includes(ext || '')) return <ImageIcon className="w-8 h-8 text-violet-500" />;
  return <FileText className="w-8 h-8 text-gray-400" />;
};

/** Cor/rótulo do status de um documento (mesma regra do GED). */
export const getDocumentStatusPresentation = (status: OpuraDocument['status']) => {
  const statusColor = status === 'vencido' ? 'text-red-600' : status === 'alerta' ? 'text-amber-600' : 'text-green-600';
  const statusLabel = status === 'vencido' ? 'Vencido' : status === 'alerta' ? 'Em Alerta' : 'Ativo';
  return { statusColor, statusLabel };
};

/**
 * Ordena documentos pela coluna do cabeçalho. A `DocumentsTable` é só apresentação
 * e deixa a ordem com quem chama — e até 03/10/2026 ninguém ordenava: clicar no
 * cabeçalho mudava a seta e as linhas ficavam no lugar (Portal do Parceiro e GED).
 *
 * Compara o MESMO valor que a célula mostra (extensão do arquivo, nome da obra
 * resolvido, rótulo do status), para a ordem bater com o que se lê. Texto em
 * pt-BR com números em ordem natural ("R2" antes de "R10"); datas pelo instante.
 * Vazio ("-", nulo) vai sempre para o fim, nos dois sentidos. Sem coluna de
 * ordenação, devolve a lista na ordem recebida. Não altera o array de entrada.
 */
export function sortDocumentsForTable(
  documents: OpuraDocument[],
  sortColumn: string | null | undefined,
  sortDirection: 'asc' | 'desc',
  ctx: {
    resolveProjectName?: (doc: OpuraDocument) => string;
    resolveDisciplineLabel?: (doc: OpuraDocument) => string;
    resolveStatus?: (doc: OpuraDocument) => { label: string; className: string };
  } = {},
): OpuraDocument[] {
  if (!sortColumn || sortColumn === 'actions') return documents;

  const texto = (v: string | null | undefined): string | null => {
    const t = (v ?? '').trim();
    return t === '' || t === '-' ? null : t;
  };
  const instante = (v: string | null | undefined): number | null => {
    if (!v) return null;
    const ms = new Date(v).getTime();
    return Number.isNaN(ms) ? null : ms;
  };
  const valor = (doc: OpuraDocument): string | number | null => {
    switch (sortColumn) {
      case 'nome': return texto(doc.nome);
      case 'extensao': return texto(getDocumentExtension(doc.active_version?.storage_path));
      case 'descricao': return texto(doc.descricao);
      case 'autor': return texto(doc.autor);
      case 'numero_documento_fornecedor': return texto(doc.numero_documento_fornecedor);
      case 'tipo_documento': return texto(doc.tipo_documento);
      case 'disciplina': return texto(ctx.resolveDisciplineLabel ? ctx.resolveDisciplineLabel(doc) : doc.discipline_code);
      case 'revisao': return texto(doc.revisao);
      case 'project_id': return texto(ctx.resolveProjectName ? ctx.resolveProjectName(doc) : null);
      case 'data_emissao': return instante(doc.data_emissao);
      case 'data_validade': return instante(doc.data_validade);
      case 'status': return texto(ctx.resolveStatus ? ctx.resolveStatus(doc).label : getDocumentStatusPresentation(doc.status).statusLabel);
      case 'norma_orgao': return texto(doc.norma_orgao);
      case 'norma_codigo': return texto(doc.norma_codigo);
      case 'norma_edicao': return texto(doc.norma_edicao);
      case 'norma_situacao': return texto(doc.norma_situacao ? NORMA_SITUACOES[doc.norma_situacao]?.label : null);
      case 'norma_substituida_por': return texto(doc.norma_substituida_por);
      default: {
        const v = (doc as unknown as Record<string, unknown>)[sortColumn];
        return v == null ? null : texto(String(v));
      }
    }
  };

  const dir = sortDirection === 'desc' ? -1 : 1;
  return documents
    .map((doc, i) => ({ doc, i, v: valor(doc) }))
    .sort((a, b) => {
      if (a.v === null && b.v === null) return a.i - b.i;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      const c = typeof a.v === 'number' && typeof b.v === 'number'
        ? a.v - b.v
        : String(a.v).localeCompare(String(b.v), 'pt-BR', { numeric: true, sensitivity: 'base' });
      return c !== 0 ? c * dir : a.i - b.i;
    })
    .map(x => x.doc);
}

export interface DocumentsTableProps {
  documents: OpuraDocument[];
  /** Estado de colunas/ordenação — cada tela chama seu próprio `useTableColumns(COLUMNS, 'chave')`. */
  tableColumns: TableColumnsState;
  /** GED oculta "Validade" na aba Engenharia; o Portal do Parceiro pode sempre exibir. */
  showValidade?: boolean;
  /** Colunas que esta visão não mostra, mesmo marcadas no seletor de colunas — o GED
   * esconde as colunas de norma fora da aba Normas, e Validade/Revisão dentro dela. */
  hiddenColumns?: string[];
  /** Resolve o texto da coluna "Obra Vinculada". Sem obras (ex: portal do parceiro) → retorna '-'. */
  resolveProjectName?: (doc: OpuraDocument) => string;
  /** Resolve o texto da coluna "Disciplina". O GED traduz `discipline_code` pelo
   * catálogo dos Ajustes (e cai no nome do arquivo para o acervo legado); quem não
   * passar mostra o próprio código gravado no documento. */
  resolveDisciplineLabel?: (doc: OpuraDocument) => string;
  /** Ícone customizado por extensão (`{ dwg: 'https://…/dwg.png' }`), vindo do
   * catálogo `opura_dms_file_extensions`. Omitir mantém os ícones lucide fixos —
   * é o que o Portal do Parceiro faz. */
  extensionIcons?: Record<string, string>;
  /** Colunas extras derivadas de naming_mask de pasta (só o GED usa). */
  dynamicColumns?: string[];
  getDynamicColumnLabel?: (col: string) => string;
  getDynamicCellValue?: (doc: OpuraDocument, col: string) => string;
  /** Clique na linha (GED abre o painel de versões). Omitir desativa o clique/cursor-pointer. */
  onRowClick?: (doc: OpuraDocument) => void;
  /** Render prop da coluna Ações — cada consumidor decide o que pode ser feito com o documento. */
  renderActions: (doc: OpuraDocument) => React.ReactNode;
  /** Status com rótulo/cor próprios. Omitir mantém a regra do GED (Ativo / Em Alerta /
   * Vencido). O Portal do Parceiro usa para os envios do parceiro, que têm status de
   * revisão ("Aguardando revisão" / "Incluído no GED"), não de validade. */
  resolveStatus?: (doc: OpuraDocument) => { label: string; className: string };
  /** Linha secundária sob o nome na coluna Documento (ex.: a observação do envio).
   * Omitir = só o nome, como no GED. */
  renderNameDetail?: (doc: OpuraDocument) => React.ReactNode;
  /** Estado vazio quando não há documento algum (antes de aplicar filtros). */
  emptyState?: React.ReactNode;

  // ─── Seleção em lote (opt-in — omitir mantém o comportamento atual, ex: Portal
  // do Parceiro não usa nenhuma destas props e continua sem coluna de checkbox) ───
  /** Ativa a coluna de checkbox (cabeçalho + linhas). */
  selectable?: boolean;
  selectedIds?: Set<string>;
  /** Documentos integrados de outro módulo ou travados por outra pessoa não entram na seleção. */
  isRowSelectable?: (doc: OpuraDocument) => boolean;
  /** `index` é a posição na lista renderizada — usada para o intervalo de Shift+clique (§10.1). */
  onToggleRow?: (doc: OpuraDocument, index: number, shiftKey: boolean) => void;
  allSelectableSelected?: boolean;
  onToggleAll?: () => void;

  /** §6.1/§6.1.2 — instância de `useResizableColumns` do chamador. Omitir mantém a
   * tabela sem redimensionamento/autofit (comportamento anterior, ainda usado por
   * quem não migrou). */
  cols?: ResizableColumnsState;

  // ─── "Agrupar" (guia de UI §6.12, opt-in — omitir mantém a lista plana; o
  // Portal do Parceiro e os lotes não passam nada) ───
  /** Grupos já calculados pela tela sobre `documents` (`utils/agruparLinhas`). */
  grupos?: Grupo<OpuraDocument>[];
  gruposRecolhidos?: Set<string>;
  onAlternarGrupo?: (key: string) => void;
}

const DEFAULT_EMPTY_STATE = (
  <div className="text-sm text-slate-400 font-medium">Nenhum documento encontrado.</div>
);

/** Metadados de header por coluna "fixa" (declarada no `ColumnConfig` de cada tela) —
 * usados para renderizar o `<thead>`/`<colgroup>` a partir de `orderedVisibleColumns`
 * (ordem que o usuário arrasta) em vez de uma sequência fixa de JSX. As colunas
 * dinâmicas (máscara de pasta, só o GED usa) não entram aqui — ver `dynamicColumns`. */
const DOCUMENTS_TABLE_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
  nome: { label: 'Documento', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  extensao: { label: 'Extensão', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  descricao: { label: 'Descrição', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  autor: { label: 'Autor', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  numero_documento_fornecedor: { label: 'Nº Doc. Fornecedor', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  tipo_documento: { label: 'Tipo / Categoria', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  disciplina: { label: 'Disciplina', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  revisao: { label: 'Revisão', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  project_id: { label: 'Obra Vinculada', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  data_emissao: { label: 'Emissão', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  data_validade: { label: 'Validade', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  // Aba Normas do GED — nas demais abas a tela as passa em `hiddenColumns`.
  norma_orgao: { label: 'Órgão', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  norma_codigo: { label: 'Código', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  norma_edicao: { label: 'Edição / ano', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  norma_situacao: { label: 'Situação', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  norma_substituida_por: { label: 'Substituída por', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
};

/** className completo do `<td>` por coluna fixa — mantém as variações originais
 * (min-w/max-w/truncate/whitespace) que afetam o layout da célula, não só a cor do texto. */
const DOCUMENTS_TABLE_CELL_CLASS: Record<string, string> = {
  nome: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700 min-w-[200px]',
  extensao: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap',
  descricao: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 max-w-[260px] truncate',
  autor: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600',
  numero_documento_fornecedor: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap',
  tipo_documento: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600',
  disciplina: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap truncate',
  revisao: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap',
  project_id: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600',
  data_emissao: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap',
  data_validade: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap',
  status: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal',
  norma_orgao: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap',
  norma_codigo: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700 whitespace-nowrap',
  norma_edicao: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap',
  norma_situacao: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal',
  norma_substituida_por: 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600 whitespace-nowrap truncate',
};

/** Conteúdo de cada <td> de coluna fixa — extraído para função pura para que o
 * <tbody> possa mapear a ordem escolhida pelo usuário em vez de repetir um bloco
 * condicional fixo por coluna. */
function renderDocumentCell(
  key: string,
  doc: OpuraDocument,
  ctx: {
    resolveProjectName?: (doc: OpuraDocument) => string;
    resolveDisciplineLabel?: (doc: OpuraDocument) => string;
    extensionIcons?: Record<string, string>;
    resolveStatus?: (doc: OpuraDocument) => { label: string; className: string };
    renderNameDetail?: (doc: OpuraDocument) => React.ReactNode;
  },
): React.ReactNode {
  switch (key) {
    case 'nome':
      return (
        <div className="flex items-center gap-3">
          <div className="flex-shrink-0">
            {doc.active_version ? renderFileIcon(doc.active_version.mime_type, doc.active_version.storage_path, ctx.extensionIcons) : <FileText className="w-5 h-5 text-gray-400" />}
          </div>
          <div className="min-w-0">
            <span className="font-medium text-gray-900 block truncate">{doc.nome}</span>
            {ctx.renderNameDetail?.(doc)}
            {doc.locked_by && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-600 mt-0.5">
                <Lock className="w-3 h-3" />
                Em edição por {doc.locked_by_name || doc.locked_by} — V{doc.locked_version}
              </span>
            )}
          </div>
        </div>
      );
    case 'extensao':
      return getDocumentExtension(doc.active_version?.storage_path);
    case 'descricao':
      return doc.descricao || '-';
    case 'autor':
      return doc.autor || '-';
    case 'numero_documento_fornecedor':
      return doc.numero_documento_fornecedor || '-';
    case 'tipo_documento':
      return doc.tipo_documento;
    case 'disciplina':
      return ctx.resolveDisciplineLabel ? ctx.resolveDisciplineLabel(doc) : (doc.discipline_code || '-');
    case 'revisao':
      return doc.revisao || '-';
    case 'project_id':
      return ctx.resolveProjectName ? ctx.resolveProjectName(doc) : '-';
    case 'data_emissao':
      return doc.data_emissao ? new Date(doc.data_emissao).toLocaleDateString() : '-';
    case 'data_validade':
      return doc.data_validade ? new Date(doc.data_validade).toLocaleDateString() : '-';
    case 'status': {
      if (ctx.resolveStatus) {
        const { label, className } = ctx.resolveStatus(doc);
        return <span className={className}>{label}</span>;
      }
      const { statusColor, statusLabel } = getDocumentStatusPresentation(doc.status);
      return <span className={statusColor}>{statusLabel}</span>;
    }
    case 'norma_orgao':
      return doc.norma_orgao || '-';
    case 'norma_codigo':
      return doc.norma_codigo || '-';
    case 'norma_edicao':
      return doc.norma_edicao || '-';
    case 'norma_situacao': {
      const situacao = doc.norma_situacao ? NORMA_SITUACOES[doc.norma_situacao] : undefined;
      return situacao ? <span className={situacao.className}>{situacao.label}</span> : '-';
    }
    case 'norma_substituida_por':
      return doc.norma_substituida_por || '-';
    default:
      return null;
  }
}

/**
 * Tabela de documentos compartilhada entre a Gestão de Documentos (GED / ÒPURA Docs) e o
 * Portal do Parceiro — fonte única de layout: qualquer ajuste aqui reflete nos dois lugares.
 * Puramente apresentacional (sem fetch, sem estado de filtro) — extraída de
 * `OpuraDocsModule.tsx` (thead/tbody originais).
 */
export const DocumentsTable: React.FC<DocumentsTableProps> = ({
  documents,
  tableColumns,
  showValidade = true,
  hiddenColumns,
  resolveProjectName,
  resolveDisciplineLabel,
  extensionIcons,
  dynamicColumns = [],
  getDynamicColumnLabel,
  getDynamicCellValue,
  onRowClick,
  renderActions,
  resolveStatus,
  renderNameDetail,
  emptyState,
  selectable = false,
  selectedIds,
  isRowSelectable,
  onToggleRow,
  allSelectableSelected = false,
  onToggleAll,
  cols,
  grupos,
  gruposRecolhidos,
  onAlternarGrupo,
}) => {
  const { visibleColumns, sortColumn, sortDirection, handleColumnSort, orderedVisibleColumns, moveColumn } = tableColumns;

  // Colunas "fixas" (declaradas no ColumnConfig de cada tela) na ordem escolhida pelo
  // usuário (drag-and-drop) — exclui 'actions' (sempre fixa ao final) e 'data_validade'
  // quando a tela pediu para escondê-la (GED oculta na aba Engenharia).
  const coreOrderedKeys = orderedVisibleColumns.filter(k => k !== 'actions' && (k !== 'data_validade' || showValidade) && !hiddenColumns?.includes(k));
  // As colunas dinâmicas (máscara de pasta) não fazem parte de `columnOrder` — mudam por
  // pasta, não são um ColumnConfig fixo, então não podem ser arrastadas. Ficam ancoradas
  // logo após 'nome'/'descricao', na mesma posição visual que já tinham antes do drag.
  const anchorIdx = Math.max(coreOrderedKeys.lastIndexOf('nome'), coreOrderedKeys.lastIndexOf('descricao'));
  const beforeDynamicKeys = anchorIdx === -1 ? [] : coreOrderedKeys.slice(0, anchorIdx + 1);
  const afterDynamicKeys = anchorIdx === -1 ? coreOrderedKeys : coreOrderedKeys.slice(anchorIdx + 1);

  // §6.1 — só entra na conta quando `cols` foi passado (opt-in).
  const dataColKeys = [...beforeDynamicKeys, ...dynamicColumns, ...afterDynamicKeys];
  const tableWidth = cols
    ? (selectable ? 40 : 0) + dataColKeys.reduce((s, k) => s + cols.getWidth(k), 0) + (visibleColumns.includes('actions') ? cols.getWidth('actions') : 0)
    : undefined;

  const renderCoreHeader = (key: string) => {
    const def = DOCUMENTS_TABLE_COLUMN_HEADERS[key];
    if (!def) return null;
    return (
      <SortableHeader key={key} colKey={key} label={def.label} sortable={def.sortable !== false} uppercase={false}
        sortColumn={sortColumn} sortDirection={sortDirection} onSort={handleColumnSort}
        onMoveColumn={moveColumn}
        className={def.className}>
        {cols && <cols.ResizeHandle colKey={key} />}
      </SortableHeader>
    );
  };

  return (
    <div className="bg-white overflow-hidden">
      <div className="overflow-x-auto">
        {/* Tablet (§6.13.1/§15.1): transbordando, a caixa (se houver) + a 1ª coluna ficam presas. */}
        <table
          ref={cols?.tableRef}
          data-fixas={selectable ? 2 : 1}
          className={cols ? `text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}` : 'w-full text-left border-collapse'}
          style={cols ? { tableLayout: 'fixed', width: tableWidth, minWidth: '100%' } : undefined}
        >
          {cols && (
            <colgroup>
              {selectable && <col style={{ width: '40px' }} />}
              {beforeDynamicKeys.map(k => <col key={k} data-col-key={k} style={{ width: `${cols.getWidth(k)}px` }} />)}
              {dynamicColumns.map(k => <col key={k} data-col-key={k} style={{ width: `${cols.getWidth(k)}px` }} />)}
              {afterDynamicKeys.map(k => <col key={k} data-col-key={k} style={{ width: `${cols.getWidth(k)}px` }} />)}
              <col />
              {visibleColumns.includes('actions') && <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />}
            </colgroup>
          )}
          <thead className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
            <tr>
              {selectable && (
                <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    checked={allSelectableSelected}
                    onChange={onToggleAll}
                  />
                </th>
              )}
              {beforeDynamicKeys.map(renderCoreHeader)}

              {dynamicColumns.map((col, idx) => (
                <th key={`dyn-head-${idx}`} className="px-6 py-2 border-r border-gray-100 text-left text-table-header font-semibold text-gray-500 whitespace-nowrap relative overflow-hidden">
                  {getDynamicColumnLabel ? getDynamicColumnLabel(col) : col}
                  {cols && <cols.ResizeHandle colKey={col} />}
                </th>
              ))}

              {afterDynamicKeys.map(renderCoreHeader)}
              {cols && <th aria-hidden="true" className="border-r border-gray-100" />}
              {visibleColumns.includes('actions') && (
                <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500 whitespace-nowrap">Ações</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {documents.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.length + dynamicColumns.length + (selectable ? 1 : 0) + (cols ? 1 : 0)} className="px-6 py-20 text-center">
                  {emptyState ?? DEFAULT_EMPTY_STATE}
                </td>
              </tr>
            ) : (
              (grupos
                ? entradasDaPagina(grupos, gruposRecolhidos ?? new Set<string>())
                : documents.map((item, indice): EntradaDaTela<OpuraDocument> => ({ tipo: 'linha', item, indice }))
              ).map(e => {
                if (e.tipo === 'grupo') return (
                  <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                    colSpan={dataColKeys.length + (selectable ? 1 : 0) + (cols ? 1 : 0) + (visibleColumns.includes('actions') ? 1 : 0)}
                    onAlternar={k => onAlternarGrupo?.(k)} semTotal />
                );
                const doc = e.item;
                // Posição na lista da TELA (sem grupos recolhidos) — o intervalo do Shift+clique.
                const rowIndex = e.indice;
                const rowSelectable = !selectable || !isRowSelectable || isRowSelectable(doc);
                const renderCoreTd = (key: string) => (
                  <td key={key} className={DOCUMENTS_TABLE_CELL_CLASS[key] ?? 'px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600'}
                    title={key === 'descricao' ? (doc.descricao || undefined) : key === 'norma_substituida_por' ? (doc.norma_substituida_por || undefined) : undefined}>
                    {renderDocumentCell(key, doc, { resolveProjectName, resolveDisciplineLabel, extensionIcons, resolveStatus, renderNameDetail })}
                  </td>
                );
                return (
                  <tr
                    key={doc.id}
                    className={`hover:bg-blue-50/50 transition-colors group ${onRowClick ? 'cursor-pointer' : ''} ${selectedIds?.has(doc.id) ? 'bg-blue-50/60' : ''}`}
                    onClick={onRowClick ? () => onRowClick(doc) : undefined}
                  >
                    {selectable && (
                      <td className="w-10 px-4 py-2.5 border-r border-gray-100 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title={rowSelectable ? undefined : 'Este documento não pode ser incluído na edição em lote (integrado de outro módulo ou bloqueado por outra pessoa).'}
                          checked={selectedIds?.has(doc.id) ?? false}
                          disabled={!rowSelectable}
                          onChange={(e) => onToggleRow?.(doc, rowIndex, (e.nativeEvent as MouseEvent).shiftKey)}
                        />
                      </td>
                    )}
                    {beforeDynamicKeys.map(renderCoreTd)}

                    {dynamicColumns.map((col, idx) => (
                      <td key={`dyn-body-${doc.id}-${idx}`} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700 whitespace-nowrap bg-slate-50/30">
                        {getDynamicCellValue ? getDynamicCellValue(doc, col) : '-'}
                      </td>
                    ))}

                    {afterDynamicKeys.map(renderCoreTd)}
                    {cols && <td aria-hidden="true"></td>}
                    {visibleColumns.includes('actions') && (
                      <td className="px-6 py-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                          {renderActions(doc)}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default DocumentsTable;
