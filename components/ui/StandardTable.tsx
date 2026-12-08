import React, { useEffect, useMemo, useState } from 'react';
import { Search, MoveHorizontal, Inbox } from 'lucide-react';
import {
    ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader,
    usePersistedState, usePersistedScopedSearch, useResizableColumns,
} from './TableUtils';
import { agruparLinhas, contarLinhasDaTela, entradasDaPagina, linhasDaTela, type ChaveDeGrupo, type EntradaDaTela, type OpcoesAgrupar } from '../../utils/agruparLinhas';
import { useAgrupamento } from '../../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './Agrupamento';

/**
 * Tabela padrão — §5.2 (toolbar acoplada) + §6.1 (redimensionar/autofit) de
 * `docs/ui_ux_guia_unificado.md`, em componente. Ver §6.10 do guia.
 *
 * O que ele embute, para a tela não copiar à mão (e divergir na cópia):
 *  - busca persistida (§3) — `usePersistedState`, ou escopada por registro
 *    (`searchScope`) quando a tabela vive dentro de um pedido/contrato;
 *  - engrenagem de colunas visíveis + botão de autofit `MoveHorizontal` (§6.1.2),
 *    autofit só sob comando — nunca automático;
 *  - `<table>` com largura = SOMA exata das colunas (nunca `w-full` com
 *    `table-layout: fixed`), `<colgroup>` e `<col />` espaçador ANTES de "Ações"
 *    nas três listas (§6.1.1);
 *  - `SortableHeader` sentence case (§6.2) com `ResizeHandle` e arrastar coluna;
 *  - `px-6 py-2.5 border-r border-gray-100` em toda célula (§6.6/§7.2), ou `px-3`
 *    com `dense` quando a tabela está dentro de `Sheet`/modal (§6.9);
 *  - cabeçalho fixo (§6.5), loading (§11) e empty state (§12) sem moldura própria;
 *  - paginação §6.7 OPT-IN (`pagination`): o corte acontece DEPOIS da busca e da
 *    ordenação, que vivem aqui dentro — fatiar `rows` do lado de fora faria a
 *    busca enxergar só a página. Sem a prop, nada muda: rolagem com cabeçalho
 *    fixo, como as tabelas de RH sempre foram;
 *  - "Agrupar" §6.12 OPT-IN (`agrupamento`): agrupa DEPOIS da busca e da ordenação;
 *    com paginação, a página conta linhas de dado e o cabeçalho do grupo repete
 *    ("continua") quando o grupo vem da página anterior.
 *
 * A tela declara só: colunas (com largura inicial), `renderCell`, `sortValue`,
 * `searchText` e, se houver, `actions`. Tipografia das células continua sendo
 * responsabilidade de quem renderiza (§7): `text-sm font-normal text-gray-700`,
 * `font-medium` só em valor financeiro.
 */
/** Borda direita da célula fixa: com a tabela em `border-separate`, por sombra (§6.13.1). */
const BORDA_FIXA = 'inset -1px 0 0 #f3f4f6';
/** Última coluna fixa: a borda + sombra curta dizendo que há conteúdo rolando por baixo. */
const BORDA_FIXA_ULTIMA = `${BORDA_FIXA}, 6px 0 8px -6px rgba(15, 23, 42, 0.14)`;
/** Anel de foco da linha clicável, desenhado nas células (o Chrome não desenha anel no `<tr>`);
 *  compõe com `--borda-fixa` da célula fixa — box-shadow inline venceria a classe e apagaria o foco. */
const SOMBRA_FIXA = '[box-shadow:var(--borda-fixa,0_0_#0000)]';
const FOCO_MEIO = 'group-focus-visible:bg-blue-50 group-focus-visible:[box-shadow:inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6,var(--borda-fixa,0_0_#0000)] group-focus-visible:[--sombra-fixa:inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6,var(--borda-fixa,0_0_#0000)]';
const FOCO_PRIMEIRA = 'group-focus-visible:bg-blue-50 group-focus-visible:[box-shadow:inset_2px_0_0_#3b82f6,inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6,var(--borda-fixa,0_0_#0000)] group-focus-visible:[--sombra-fixa:inset_2px_0_0_#3b82f6,inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6,var(--borda-fixa,0_0_#0000)]';
const FOCO_ULTIMA = 'group-focus-visible:bg-blue-50 group-focus-visible:[box-shadow:inset_-2px_0_0_#3b82f6,inset_0_2px_0_#3b82f6,inset_0_-2px_0_#3b82f6]';

export interface StandardTableColumn extends ColumnConfig {
    /** Largura inicial em px — o autofit e o arraste ajustam a partir daqui. */
    width: number;
    align?: 'left' | 'right' | 'center';
}

interface StandardTableProps<T> {
    /** Colunas de DADO — "Ações" entra por `actions`, não aqui. */
    columns: StandardTableColumn[];
    /** Chave única da tabela no localStorage (colunas, larguras e busca derivam dela). */
    storageKey: string;
    rows: T[];
    rowKey: (row: T) => string;
    renderCell: (key: string, row: T) => React.ReactNode;
    /** Valor comparável por coluna para ordenar. Sem ele, ordena por `row[key]`. */
    sortValue?: (key: string, row: T) => string | number | boolean | null | undefined;
    /** Texto em que a busca procura. Sem ele, a toolbar não tem campo de busca
     *  (só aceitável quando a tela já filtra por fora e diz por quê). */
    searchText?: (row: T) => string;
    searchPlaceholder?: string;
    /** Busca controlada pela tela (quando o mesmo termo filtra outra visão — ex.: cards/lista).
     *  Sem estes dois, a tabela guarda a própria busca persistida.
     *  Controlada e SEM `searchText`: o campo aparece, mas nada é filtrado aqui —
     *  é o caso da busca no servidor (`DatabaseExplorer`: o modo "Palavras" casa
     *  palavras em qualquer ordem, coisa que um `includes()` local desfaria). */
    search?: string;
    onSearchChange?: (value: string) => void;
    /** Tabela dentro de um registro (pedido, contrato): a busca é guardada por
     *  {escopo, termo} e some ao trocar de registro — ver `usePersistedScopedSearch`. */
    searchScope?: string;
    /** Coluna "Ações" — sempre a última, sempre visível, nunca ordenável (§9). */
    actions?: { render: (row: T) => React.ReactNode; width?: number; label?: string };
    /** Ação da linha. Também abre pelo teclado: a linha entra no Tab e Enter/Espaço disparam. */
    onRowClick?: (row: T) => void;
    /** Nome acessível da linha clicável ("Cliente X: R$ … vencido. Ver só este cliente"). */
    rowLabel?: (row: T) => string;
    rowClassName?: (row: T) => string;
    loading?: boolean;
    /** Estado vazio (§12). `acao`: o caminho para resolver, quando há um (vazio que orienta).
     *  `desligadoPor`: o botão aparece desligado e o motivo vira o `title` dele (botão desligado diz por quê). */
    empty?: { icon?: React.ReactNode; title: string; subtitle?: string; acao?: { rotulo: string; onClick: () => void; desligadoPor?: string } };
    /** §6.9 — dentro de `Sheet`/modal a largura é escassa: `px-3` em vez de `px-6`. */
    dense?: boolean;
    /** Controles extras da toolbar (selects de filtro, `AdvancedFilterPanel`). */
    filters?: React.ReactNode;
    /** Slot no fim da toolbar (ex.: ação primária §17 quando não há barra §5.3). */
    toolbarRight?: React.ReactNode;
    /** Painel de filtros abaixo da linha da toolbar, dentro do mesmo card (§5.2 "painel de filtros
     *  avançados"): fica no fluxo da página, então o card `overflow-hidden` não o corta. A tela
     *  controla quando mostrar (ex.: botão "Filtros" em `filters`). */
    filtersPanel?: React.ReactNode;
    /** Linha(s) acima da toolbar dentro do mesmo card — ex.: sub-abas (§19.1 acoplada). */
    toolbarTop?: React.ReactNode;
    /** Rodapé dentro do card (totais, avisos). Vem DEPOIS do rodapé de paginação, se houver. */
    footer?: React.ReactNode;
    /** Paginação §6.7 (opt-in). Tamanho da página persiste por `storageKey`;
     *  a página atual NÃO — volta para a 1 a cada mudança de busca/recorte/ordenação.
     *  "Selecionar todos" (§10) passa a marcar só a página visível.
     *  ⚠️ O recorte é detectado pela IDENTIDADE de `rows`: a tela deve passar um
     *  array estável (`useMemo`), não um `.filter()` inline — senão a página zera
     *  a cada render. */
    pagination?: { pageSizes?: number[]; defaultPageSize?: number };
    /** Linha extra no fim do `<tbody>` (totais). Recebe o número de colunas visíveis. */
    renderTotals?: (visibleCount: number) => React.ReactNode;
    /** Linha de totais ALINHADA às colunas (uma célula por coluna visível, na ordem da tela).
     *  Recebe a chave e as linhas que passaram pela busca — o total acompanha o que se vê.
     *  Devolva `null` para célula vazia. */
    totaisPorColuna?: (key: string, linhas: T[]) => React.ReactNode;
    /** Linha de detalhe logo abaixo da linha — só renderiza quando devolve algo. */
    renderExpanded?: (row: T, visibleCount: number) => React.ReactNode;
    maxHeight?: string;
    /** Ordenação de quem nunca escolheu uma — use quando as linhas chegam
     *  pré-ordenadas, para o cabeçalho anunciar a ordem real (aria-sort + ícone). */
    defaultSort?: { column: string; direction: 'asc' | 'desc' };
    /** Sem moldura própria — quando a tabela já vive dentro de um card do pai. */
    bare?: boolean;
    /** Seleção em lote (§10): coluna de checkbox à esquerda, só nas linhas que
     *  `canSelect` aceita. "Selecionar todos" marca só as linhas visíveis. */
    selection?: {
        selected: Set<string>;
        onChange: (next: Set<string>) => void;
        canSelect?: (row: T) => boolean;
        /** Nome acessível da caixa da linha ("Selecionar Hall (Térreo)"). Sem ele, usa `rowLabel`. */
        label?: (row: T) => string;
    };
    /** Cabeçalho em DOIS níveis (15/11/2026, Quadros da NBR 12721): um rótulo sobre um conjunto de
     *  colunas, como os grupos da norma ("Área privativa", "Área comum proporcional"…). O rótulo
     *  cobre as colunas do grupo que estão visíveis e LADO A LADO na ordem da tela — se o usuário
     *  separar as colunas de um grupo, o rótulo aparece sobre cada trecho. */
    gruposDeColunas?: { rotulo: string; colunas: string[] }[];
    /** 1ª coluna de dado fixa à esquerda ao rolar na horizontal (§6.13.1) — junto com a caixa
     *  de seleção, se houver. Troca `border-collapse` por `border-separate` (a costura entre
     *  células fixas vaza texto no Chrome com collapse). Sem a prop: AUTOMÁTICA — liga quando a
     *  tabela é mais larga que a área (tablet, coluna alargada), desliga quando cabe.
     *  `true` fixa sempre; `false` nunca. */
    colunaFixa?: boolean;
    /** "Agrupar" §6.12 (opt-in). O campo escolhido persiste em `${storageKey}:groupBy`. */
    agrupamento?: {
        opcoes: { value: string; label: string }[];
        /** Chave da linha no campo escolhido — o MESMO texto que a célula mostra. */
        chave: (campo: string, row: T) => ChaveDeGrupo;
        /** Rótulo do grupo sem valor ("Sem obra"). */
        semRotulo: (campo: string) => string;
        /** Ordem dos grupos por campo (padrão: 1ª aparição). */
        ordem?: (campo: string) => OpcoesAgrupar<T>['ordem'];
        /** Valor somado no total do grupo. Sem ele, o cabeçalho mostra só a contagem. */
        valor?: (row: T) => number | null | undefined;
        /** `title` do seletor — "Agrupar os títulos". */
        title?: string;
        /** `title` do total do grupo — diz o que foi somado. */
        tituloTotal?: string;
        /** Total que não é dinheiro — área (Planta · Ambientes). Padrão: `formatMoney`. */
        formatarTotal?: (n: number) => string;
        /** Texto da contagem do grupo ("3 ambientes"). Padrão: só o número. */
        /** Um 2º número depois do total, que não sai da soma das linhas (Planta · Ambientes: a área da unidade com
         *  paredes e soleiras, 07/12/2026). `null`: nada. */
        totalExtra?: (campo: string, chaveDoGrupo: string) => { texto: string; titulo: string } | null;
        rotuloDaContagem?: (n: number) => string;
        /** Campo com que a tabela abre na 1ª vez (padrão: sem agrupamento). */
        padrao?: string;
    };
}

export function StandardTable<T>({
    columns, storageKey, rows, rowKey, renderCell, sortValue, searchText, searchPlaceholder = 'Buscar...',
    search: controlledSearch, onSearchChange, searchScope, actions, onRowClick, rowLabel, rowClassName, loading, empty, dense, filters, toolbarRight, filtersPanel, toolbarTop,
    footer, renderTotals, totaisPorColuna, renderExpanded, maxHeight = '70vh', defaultSort, bare, selection, pagination, agrupamento: agrupar,
    gruposDeColunas, colunaFixa: fixarPedido,
}: StandardTableProps<T>) {
    const allColumns: ColumnConfig[] = useMemo(
        () => (actions ? [...columns, { key: 'actions', label: actions.label ?? 'Ações', sortable: false }] : columns),
        [columns, actions],
    );
    const defaultWidths = useMemo(() => {
        const w: Record<string, number> = {};
        columns.forEach(c => { w[c.key] = c.width; });
        if (actions) w.actions = actions.width ?? 120;
        return w;
    }, [columns, actions]);

    const tableColumns = useTableColumns(allColumns, `${storageKey}:columns`, defaultSort);
    const cols = useResizableColumns(defaultWidths, `${storageKey}:widths`);
    // Coluna fixa automática (§6.13.1, tablet 04/12/2026): liga só quando a tabela transborda a
    // área (medido pelo useResizableColumns) — no computador, onde cabe, nada muda.
    // `colunaFixa` true/false força um dos dois.
    const colunaFixa = fixarPedido ?? cols.transborda;

    // Busca persistida (§3). Escopada quando a tabela vive dentro de um registro.
    const [plainSearch, setPlainSearch] = usePersistedState<string>(`${storageKey}:search`, '');
    // Chave própria: os dois hooks sempre rodam (regra dos hooks) e gravam formatos diferentes.
    const [scopedSearch, setScopedSearch] = usePersistedScopedSearch(`${storageKey}:searchScoped`, searchScope ?? '');
    const search = controlledSearch !== undefined ? controlledSearch : searchScope !== undefined ? scopedSearch : plainSearch;
    const setSearch = onSearchChange ?? (searchScope !== undefined ? setScopedSearch : setPlainSearch);

    const byKey = useMemo(() => Object.fromEntries(columns.map(c => [c.key, c])), [columns]);
    const getSort = sortValue ?? ((key: string, row: T) => (row as Record<string, unknown>)[key] as string | number | null);

    const filtered = useMemo(() => {
        const term = search.trim().toLowerCase();
        const base = term && searchText ? rows.filter(r => searchText(r).toLowerCase().includes(term)) : rows;
        const col = tableColumns.sortColumn;
        if (!col || col === 'actions') return base;
        const dir = tableColumns.sortDirection === 'asc' ? 1 : -1;
        return [...base].sort((a, b) => {
            const va = getSort(col, a);
            const vb = getSort(col, b);
            if (va == null && vb == null) return 0;
            if (va == null) return 1;
            if (vb == null) return -1;
            if (typeof va === 'number' && typeof vb === 'number') return dir * (va - vb);
            if (typeof va === 'boolean' && typeof vb === 'boolean') return dir * (Number(va) - Number(vb));
            return dir * String(va).localeCompare(String(vb), 'pt-BR', { numeric: true });
        });
    }, [rows, search, searchText, tableColumns.sortColumn, tableColumns.sortDirection, getSort]);

    // "Agrupar" §6.12 — o hook roda sempre (regra dos hooks); sem a prop, nada agrupa.
    const grupoEstado = useAgrupamento<string>(`${storageKey}:groupBy`, undefined, agrupar?.padrao ?? 'none');
    // Campo guardado que não está mais entre as opções (ex.: "Organização" só existe em "Todas")
    // vale como 'none' — senão a tabela seguiria agrupada com o seletor mostrando "Agrupar".
    const campoAgrupar = agrupar && agrupar.opcoes.some(o => o.value === grupoEstado.campo) ? grupoEstado.campo : 'none';
    const agrupando = campoAgrupar !== 'none';
    const grupos = useMemo(() => (!agrupar || campoAgrupar === 'none' ? [] : agruparLinhas(filtered, {
        chave: r => agrupar.chave(campoAgrupar, r),
        semRotulo: agrupar.semRotulo(campoAgrupar),
        valor: agrupar.valor,
        ordem: agrupar.ordem?.(campoAgrupar),
        direcao: grupoEstado.direcao,
    })), [agrupar, campoAgrupar, grupoEstado.direcao, filtered]);
    /** Linhas na ordem da tela, sem os grupos recolhidos. */
    const linhas = useMemo(() => (agrupando ? linhasDaTela(grupos, grupoEstado.recolhidos) : filtered), [agrupando, grupos, grupoEstado.recolhidos, filtered]);
    const totalLinhas = agrupando ? contarLinhasDaTela(grupos, grupoEstado.recolhidos) : filtered.length;

    // Paginação §6.7 — só quando a tela pede. Tamanho persiste, página atual não.
    const pageSizes = pagination?.pageSizes ?? [50, 100, 200, 500];
    const [pageSize, setPageSize] = usePersistedState<number>(`${storageKey}:pageSize`, pagination?.defaultPageSize ?? pageSizes[0]);
    const [page, setPage] = useState(1);
    // Qualquer mudança de recorte (linhas, busca, ordenação, tamanho, agrupamento) volta para a 1.
    useEffect(() => { setPage(1); }, [rows, search, tableColumns.sortColumn, tableColumns.sortDirection, pageSize, campoAgrupar]);
    const totalPages = pagination ? Math.max(1, Math.ceil(totalLinhas / pageSize)) : 1;
    const currentPage = Math.min(page, totalPages);
    const pageStart = pagination ? (currentPage - 1) * pageSize : 0;
    const visibleRows = useMemo(
        () => (pagination ? linhas.slice(pageStart, pageStart + pageSize) : linhas),
        [pagination, linhas, pageStart, pageSize],
    );
    /** O que vai no <tbody>: cabeçalhos de grupo intercalados com as linhas da página. */
    const entradas: EntradaDaTela<T>[] = useMemo(
        () => (agrupando
            ? entradasDaPagina(grupos, grupoEstado.recolhidos, pageStart, pagination ? pageStart + pageSize : undefined)
            : visibleRows.map((item, i) => ({ tipo: 'linha' as const, item, indice: pageStart + i }))),
        [agrupando, grupos, grupoEstado.recolhidos, pageStart, pagination, pageSize, visibleRows],
    );

    const dataKeys = tableColumns.orderedVisibleColumns.filter(k => k !== 'actions' && byKey[k]);
    const showActions = !!actions && tableColumns.visibleColumns.includes('actions');

    // Largura = SOMA exata das colunas visíveis (§6.1) — nunca w-full com table-layout: fixed.
    const tableTotalWidth = dataKeys.reduce((sum, k) => sum + cols.getWidth(k), 0) + (showActions ? cols.getWidth('actions') : 0);

    const px = dense ? 'px-3' : 'px-6';
    const alignClass = (key: string) => {
        const a = byKey[key]?.align;
        return a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : '';
    };
    const visibleCount = dataKeys.length + 1 + (showActions ? 1 : 0) + (selection ? 1 : 0);

    // Seleção em lote (§10) — só sobre as linhas visíveis e selecionáveis.
    const selectableVisible = selection ? visibleRows.filter(r => selection.canSelect?.(r) ?? true) : [];
    const allVisibleSelected = selectableVisible.length > 0 && selectableVisible.every(r => selection!.selected.has(rowKey(r)));
    const toggleAllVisible = () => {
        if (!selection) return;
        const next = new Set(selection.selected);
        if (allVisibleSelected) selectableVisible.forEach(r => next.delete(rowKey(r)));
        else selectableVisible.forEach(r => next.add(rowKey(r)));
        selection.onChange(next);
    };
    const toggleOne = (id: string) => {
        if (!selection) return;
        const next = new Set(selection.selected);
        if (next.has(id)) next.delete(id); else next.add(id);
        selection.onChange(next);
    };
    // Shift+clique (§10.1): marca o intervalo entre a última caixa clicada SEM Shift (a âncora) e
    // esta — sobre as linhas na ordem da tela, sem os grupos recolhidos (§6.12), todas as páginas
    // (§6.7). A âncora zera quando a ordem muda (busca, ordenação, agrupamento).
    const ancora = React.useRef<number | null>(null);
    useEffect(() => { ancora.current = null; }, [search, tableColumns.sortColumn, tableColumns.sortDirection, campoAgrupar]);
    const clicarCaixa = (id: string, shift: boolean) => {
        if (!selection) return;
        const i = linhas.findIndex(r => rowKey(r) === id);
        if (shift && ancora.current !== null && i >= 0) {
            const [de, ate] = ancora.current < i ? [ancora.current, i] : [i, ancora.current];
            const next = new Set(selection.selected);
            linhas.slice(de, ate + 1).forEach(r => { if (selection.canSelect?.(r) ?? true) next.add(rowKey(r)); });
            selection.onChange(next);
            return;
        }
        toggleOne(id);
        ancora.current = i >= 0 ? i : null;
    };
    const nomeDaCaixa = (row: T) => selection?.label?.(row) ?? (rowLabel ? `Selecionar: ${rowLabel(row)}` : 'Selecionar a linha');

    // Coluna fixa (§6.13.1): a caixa de seleção (se houver) e a 1ª coluna de dado.
    const chaveFixa = colunaFixa ? dataKeys[0] : undefined;
    const estiloFixo = (qual: 'caixa' | 'dado', cabecalho: boolean): React.CSSProperties | undefined => {
        if (!colunaFixa) return undefined;
        const ultima = qual === 'dado';
        return {
            position: 'sticky',
            left: qual === 'caixa' ? 0 : selection ? 40 : 0,
            // 30 no cabeçalho: a alça de redimensionar das colunas que rolam por baixo é z-20.
            zIndex: cabecalho ? 30 : 1,
            ...(cabecalho
                ? { background: '#fff', boxShadow: ultima ? BORDA_FIXA_ULTIMA : BORDA_FIXA }
                : ({ '--borda-fixa': ultima ? BORDA_FIXA_ULTIMA : BORDA_FIXA } as React.CSSProperties)),
        };
    };
    // Com border-separate a borda do <tr> não é desenhada: a divisória entre linhas vai para a célula.
    const bordaTh = colunaFixa ? ' border-b border-gray-200' : '';
    const bordaTd = colunaFixa ? ' border-b border-gray-200 group-last:border-b-0' : '';
    // Fundo da célula fixa do corpo: branco opaco por baixo + o tom da linha por cima (rowClassName,
    // hover, foco) — camadas da classe `celula-fixa` (index.css). O que rola não vaza.
    const fundoFixo = 'celula-fixa bg-inherit';
    // Foco da linha clicável nas CÉLULAS (§6.13.1, item 4): o Chrome não desenha anel no <tr>.
    const foco = (pos: 'primeira' | 'meio' | 'ultima') => (!onRowClick ? '' : pos === 'primeira' ? FOCO_PRIMEIRA : pos === 'ultima' ? FOCO_ULTIMA : FOCO_MEIO);

    // Cabeçalho em dois níveis: trechos de colunas VISÍVEIS e vizinhas do mesmo grupo.
    const grupoDaColuna = new Map<string, string>();
    gruposDeColunas?.forEach(g => g.colunas.forEach(k => grupoDaColuna.set(k, g.rotulo)));
    const trechos: { chave: string; rotulo: string | null; n: number }[] = [];
    if (gruposDeColunas) {
        dataKeys.forEach((k, i) => {
            const rotulo = grupoDaColuna.get(k) ?? null;
            const ult = trechos[trechos.length - 1];
            // A coluna fixa fica num trecho só dela (a célula do grupo tem de ser fixa também).
            if (ult && rotulo !== null && ult.rotulo === rotulo && !(chaveFixa && i === 1)) ult.n += 1;
            else trechos.push({ chave: k, rotulo, n: 1 });
        });
    }

    return (
        <div className={bare ? '' : 'bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden'}>
            {/* Toolbar acoplada (§5.2) — sem moldura própria; a única linha é o border-b */}
            <div className="p-2 border-b border-gray-100 bg-white space-y-3">
                {toolbarTop}
                <div className="flex flex-wrap gap-2.5 items-center">
                    {(searchText || controlledSearch !== undefined) && (
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder={searchPlaceholder}
                                // O placeholder some ao digitar e não é nome: sem isto o
                                // leitor de tela anunciava só "caixa de texto".
                                aria-label={searchPlaceholder.replace(/\.{3}|…$/, '').trim()}
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>
                    )}
                    {filters && <div className="flex flex-wrap items-center gap-2 shrink-0">{filters}</div>}
                    {agrupar && (
                        <div className="flex items-center gap-2 shrink-0">
                            <AgruparControles
                                opcoes={agrupar.opcoes}
                                campo={campoAgrupar}
                                onCampo={grupoEstado.setCampo}
                                direcao={grupoEstado.direcao}
                                onDirecao={grupoEstado.setDirecao}
                                chavesDosGrupos={grupos.map(g => g.key)}
                                algumRecolhido={grupoEstado.recolhidos.size > 0}
                                onAlternarTodos={grupoEstado.alternarTodos}
                                title={agrupar.title ?? 'Agrupar as linhas'}
                            />
                        </div>
                    )}
                    {!searchText && controlledSearch === undefined && !filters && !agrupar && <div className="flex-1" />}
                    <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                        <ColumnConfigButton
                            columns={columns}
                            visibleColumns={tableColumns.visibleColumns}
                            showColumnConfig={tableColumns.showColumnConfig}
                            onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                            onToggleColumn={tableColumns.toggleColumn}
                            onReset={tableColumns.resetColumns}
                        />
                        {/* Autofit sob comando explícito, nunca automático (§6.1.2) */}
                        <button
                            type="button"
                            onClick={() => cols.autoFit()}
                            className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                            title="Ajustar largura das colunas ao conteúdo"
                        >
                            <MoveHorizontal className="w-4 h-4" />
                        </button>
                    </div>
                    {toolbarRight}
                </div>
                {filtersPanel}
            </div>

            {loading ? (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-2 text-gray-500">Carregando...</p>
                </div>
            ) : filtered.length === 0 ? (
                <div className="text-center py-12">
                    {empty?.icon ?? <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" />}
                    <h3 className="text-lg font-bold text-gray-900 mb-2">{empty?.title ?? 'Nenhum registro encontrado'}</h3>
                    <p className="text-sm text-gray-500">{empty?.subtitle ?? (search ? 'Tente ajustar a busca.' : '')}</p>
                    {empty?.acao && (
                        <button type="button" onClick={empty.acao.onClick} disabled={!!empty.acao.desligadoPor} title={empty.acao.desligadoPor}
                            className="mt-4 inline-flex h-9 items-center rounded-[6px] border border-gray-200 bg-white px-3.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white">
                            {empty.acao.rotulo}
                        </button>
                    )}
                </div>
            ) : (
                <div className="overflow-auto" style={{ maxHeight }}>
                    <table ref={cols.tableRef} className={`text-left ${colunaFixa ? 'border-separate border-spacing-0' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth + (selection ? 40 : 0), minWidth: '100%' }}>
                        <colgroup>
                            {selection && <col style={{ width: '40px' }} />}
                            {dataKeys.map(key => (
                                <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                            ))}
                            {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio */}
                            <col />
                            {showActions && <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />}
                        </colgroup>
                        {/* Com dois níveis, o <thead> inteiro fica fixo (as duas linhas juntas). */}
                        <thead className={gruposDeColunas ? 'sticky top-0 z-10 bg-white' : undefined}>
                            {gruposDeColunas && (
                                <tr className="bg-white text-gray-700 font-semibold text-xs">
                                    {selection && <th aria-hidden="true" style={estiloFixo('caixa', true)} className="border-r border-b border-gray-100" />}
                                    {trechos.map(t => (
                                        <th
                                            key={t.chave}
                                            colSpan={t.n}
                                            scope={t.rotulo ? 'colgroup' : undefined}
                                            style={t.chave === chaveFixa ? estiloFixo('dado', true) : undefined}
                                            className={`${px} py-1.5 text-center text-xs font-semibold text-gray-700 border-r border-gray-100 ${t.rotulo ? 'border-b border-gray-200' : 'border-b border-gray-100'}`}
                                        >
                                            {t.rotulo}
                                        </th>
                                    ))}
                                    <th aria-hidden="true" className="border-b border-gray-100" />
                                    {showActions && <th aria-hidden="true" className="border-b border-gray-100" />}
                                </tr>
                            )}
                            <tr className={`${gruposDeColunas ? '' : 'sticky top-0 z-10 '}bg-white text-gray-700 font-semibold text-xs border-b border-gray-200`}>
                                {selection && (
                                    <th style={estiloFixo('caixa', true)} className={`w-10 px-4 py-2 border-r border-gray-100 text-center${bordaTh}`}>
                                        <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                                            aria-label="Selecionar todas as linhas visíveis"
                                            checked={allVisibleSelected} disabled={selectableVisible.length === 0} onChange={toggleAllVisible} />
                                    </th>
                                )}
                                {dataKeys.map(key => (
                                    <SortableHeader key={key} colKey={key} label={byKey[key].label} sortable={byKey[key].sortable !== false} uppercase={false}
                                        sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection}
                                        onSort={tableColumns.handleColumnSort}
                                        onMoveColumn={tableColumns.moveColumn}
                                        style={key === chaveFixa ? estiloFixo('dado', true) : undefined}
                                        className={`${px} py-2 border-r border-gray-100 overflow-hidden ${alignClass(key)}${bordaTh}`}>
                                        <cols.ResizeHandle colKey={key} />
                                    </SortableHeader>
                                ))}
                                {/* espaçador — casa com o <col /> sem largura, na mesma ordem. SEM border-r:
                                    com a linha a folga parecia uma coluna vazia antes de "Ações" (Composições, 21/11). */}
                                <th aria-hidden="true" className={bordaTh.trim() || undefined} />
                                {showActions && (
                                    <th className={`${px} py-2 text-right relative overflow-hidden text-sm font-semibold text-gray-700${bordaTh}`}>
                                        {actions!.label ?? 'Ações'}
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                            {entradas.map(e => {
                                if (e.tipo === 'grupo') return (
                                    <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                        colSpan={visibleCount} onAlternar={grupoEstado.alternar} tituloTotal={agrupar?.tituloTotal} semTotal={!agrupar?.valor}
                                        formatarTotal={agrupar?.formatarTotal} rotuloDaContagem={agrupar?.rotuloDaContagem}
                                        extra={agrupar?.totalExtra?.(campoAgrupar, e.grupo.key) ?? null} />
                                );
                                const row = e.item;
                                return (
                                <React.Fragment key={rowKey(row)}>
                                <tr
                                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                                    // Linha clicável só por mouse deixava o teclado sem a ação
                                    // dominante (§9.1) — crítica da Central de Clientes, 27/10/2026.
                                    // Só a própria linha: Enter num campo/botão da célula é dele.
                                    tabIndex={onRowClick ? 0 : undefined}
                                    aria-label={onRowClick ? rowLabel?.(row) : undefined}
                                    onKeyDown={onRowClick ? e => {
                                        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
                                        e.preventDefault();
                                        onRowClick(row);
                                    } : undefined}
                                    // `group`: a célula fixa acompanha o hover e o foco da linha (§6.13.1).
                                    className={`group hover:bg-blue-50/50 transition-colors ${onRowClick ? 'cursor-pointer outline-none' : ''} ${rowClassName?.(row) ?? ''}`}
                                >
                                    {selection && (
                                        <td style={estiloFixo('caixa', false)} className={`px-4 py-2.5 border-r border-gray-100 text-center${bordaTd} ${colunaFixa ? fundoFixo : ''} ${foco('primeira')}`} onClick={e => e.stopPropagation()}>
                                            {(selection.canSelect?.(row) ?? true) && (
                                                <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                    aria-label={nomeDaCaixa(row)}
                                                    title="Segure Shift e clique para marcar um intervalo"
                                                    checked={selection.selected.has(rowKey(row))}
                                                    onChange={e => clicarCaixa(rowKey(row), (e.nativeEvent as MouseEvent).shiftKey === true)} />
                                            )}
                                        </td>
                                    )}
                                    {dataKeys.map((key, iCol) => (
                                        <td key={key} style={key === chaveFixa ? estiloFixo('dado', false) : undefined}
                                            className={`${px} py-2.5 border-r border-gray-100 ${alignClass(key)}${bordaTd} ${key === chaveFixa ? fundoFixo : ''} ${foco(iCol === 0 && !selection ? 'primeira' : 'meio')}`}>
                                            {renderCell(key, row)}
                                        </td>
                                    ))}
                                    {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                    <td aria-hidden="true" className={`${bordaTd.trim()} ${foco(showActions ? 'meio' : 'ultima')}`}></td>
                                    {showActions && (
                                        <td className={`${px} py-2.5 text-right${bordaTd} ${foco('ultima')}`} onClick={e => e.stopPropagation()}>
                                            <div className="flex items-center justify-end gap-1.5">{actions!.render(row)}</div>
                                        </td>
                                    )}
                                </tr>
                                {renderExpanded?.(row, visibleCount)}
                                </React.Fragment>
                                );
                            })}
                            {renderTotals?.(visibleCount)}
                            {totaisPorColuna && filtered.length > 0 && (
                                <tr className="bg-gray-50 border-t-2 border-gray-200">
                                    {selection && <td style={estiloFixo('caixa', false)} className={`border-r border-gray-100 ${colunaFixa ? `${SOMBRA_FIXA} bg-gray-50 border-t-2 border-t-gray-200` : ''}`}></td>}
                                    {dataKeys.map(key => (
                                        <td key={key} style={key === chaveFixa ? estiloFixo('dado', false) : undefined}
                                            className={`${px} py-2.5 border-r border-gray-100 ${alignClass(key)} ${colunaFixa ? `bg-gray-50 border-t-2 border-t-gray-200 ${key === chaveFixa ? SOMBRA_FIXA : ''}` : ''}`}>
                                            {totaisPorColuna(key, filtered)}
                                        </td>
                                    ))}
                                    <td aria-hidden="true" className={`${colunaFixa ? 'border-t-2 border-t-gray-200' : ''}`}></td>
                                    {showActions && <td className={colunaFixa ? 'border-t-2 border-t-gray-200' : undefined}></td>}
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}
            {/* Rodapé de paginação §6.7 — mesmo desenho do Extrato (BankReconciliation) */}
            {pagination && !loading && filtered.length > 0 && (
                <div className="flex items-center justify-between gap-4 px-6 py-3 border-t border-gray-100 text-sm text-gray-500">
                    <div className="flex items-center gap-2">
                        <span>{totalLinhas === 0 ? '0 de 0' : `${pageStart + 1}–${Math.min(pageStart + pageSize, totalLinhas)} de ${totalLinhas.toLocaleString('pt-BR')}`}</span>
                        <select
                            value={pageSize}
                            onChange={e => setPageSize(Number(e.target.value))}
                            className="h-8 px-2 rounded-[6px] border border-gray-300 bg-white text-sm text-gray-600 enabled:hover:border-gray-400"
                            title="Linhas por página"
                        >
                            {pageSizes.map(n => <option key={n} value={n}>{n} por página</option>)}
                        </select>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setPage(p => Math.max(1, Math.min(p, totalPages) - 1))}
                            disabled={currentPage <= 1}
                            className="h-8 px-3 rounded-[6px] border border-gray-200 bg-white text-sm text-gray-600 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                        >
                            Anterior
                        </button>
                        <span>Página {currentPage} de {totalPages}</span>
                        <button
                            type="button"
                            onClick={() => setPage(p => Math.min(totalPages, Math.min(p, totalPages) + 1))}
                            disabled={currentPage >= totalPages}
                            className="h-8 px-3 rounded-[6px] border border-gray-200 bg-white text-sm text-gray-600 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                        >
                            Próxima
                        </button>
                    </div>
                </div>
            )}
            {footer}
        </div>
    );
}

export default StandardTable;
