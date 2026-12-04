import React from 'react';
import { createPortal } from 'react-dom';
import { Modal, ModalHeader, ModalBody, ModalFooter } from './modal';
import { Settings, ChevronUp, ChevronDown, ChevronsUpDown, Loader2 } from 'lucide-react';

// Imagem 1x1 transparente usada como "ghost" do drag-and-drop de colunas (ver
// SortableHeader) — substitui o snapshot padrão do navegador, que é o que
// causa o atraso visível do elemento arrastado seguindo o mouse. Criada uma
// única vez (não a cada drag) e só no browser (SSR/teste sem `window.Image`
// cai no fallback undefined, e setDragImage não é chamado nesse caso).
const DRAG_GHOST_IMG = typeof window !== 'undefined' ? (() => {
  const img = new window.Image(1, 1);
  img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBTAA7';
  return img;
})() : (undefined as unknown as HTMLImageElement);

export type ColumnConfig = {
  key: string;
  label: string;
  sortable?: boolean;
  /** Coluna existe, mas nasce oculta — o usuário liga na engrenagem quando quiser.
   *  Para tabelas largas, em que só um subconjunto interessa na visão inicial. */
  defaultHidden?: boolean;
};

interface PersistedTableState {
  visibleColumns: string[];
  sortColumn: string | null;
  sortDirection: 'asc' | 'desc';
  /** Todas as chaves de coluna que este usuário já "conheceu" (visíveis ou ocultas),
   *  usado só para detectar colunas novas introduzidas depois do último salvamento. */
  knownColumns: string[];
  /** Ordem de TODAS as colunas (não só as visíveis) — estilo ClickUp: arrastar o
   *  cabeçalho troca a posição. Coluna nova (fora daqui) é adicionada no fim. */
  columnOrder: string[];
}

/**
 * Lê o estado persistido. Aceita o formato legado (array puro de
 * visibleColumns) além do formato novo (objeto com sort), para não quebrar
 * preferências já salvas no localStorage dos usuários.
 *
 * Também mescla automaticamente colunas novas: se uma tela ganha uma coluna
 * depois que o usuário já salvou preferências, essa coluna nova aparece
 * visível por padrão (em vez de ficar escondida até o usuário abrir o menu de
 * colunas manualmente). Colunas que o usuário já tinha e escondeu de propósito
 * continuam escondidas — só chaves nunca vistas antes (fora de `knownColumns`)
 * são adicionadas.
 */
/**
 * Encaixa na ordem salva pelo usuário as colunas que a tela passou a definir
 * depois do último salvamento. Cada coluna nova entra logo DEPOIS da coluna que
 * a antecede na ordem default (a mais próxima que já esteja na ordem salva);
 * sem nenhuma antecessora, entra no começo.
 *
 * Até 26/09/2026 entravam no fim. Numa tabela mais larga que a tela, "o fim" é
 * fora da área visível: a coluna Recibo de Contas a Receber, desenhada para ficar
 * ao lado de Status, nasceria escondida para todo usuário que já tinha colunas
 * salvas. A ordem que o usuário arrastou é preservada — só as novas se encaixam.
 */
export function mesclarOrdemDeColunas(ordemSalva: string[], ordemDefault: string[]): string[] {
  const out = [...ordemSalva];
  for (let i = 0; i < ordemDefault.length; i++) {
    const k = ordemDefault[i];
    if (out.includes(k)) continue;
    let pos = 0;
    for (let j = i - 1; j >= 0; j--) {
      const idx = out.indexOf(ordemDefault[j]);
      if (idx !== -1) { pos = idx + 1; break; }
    }
    out.splice(pos, 0, k);
  }
  return out;
}

/** De que lado da coluna-alvo o mouse soltou — metade esquerda ou direita do cabeçalho. */
export type LadoDeSoltar = 'antes' | 'depois';

/**
 * Nova ordem depois de soltar `dragKey` sobre `dropKey`.
 *
 * Com `lado` (o SortableHeader passa desde 09/11/2026), a coluna vai exatamente
 * para onde a linha azul mostrou: antes ou depois da coluna-alvo. Sem `lado`
 * (quem chama sem saber o lado), o comportamento antigo: ocupa o índice do alvo —
 * o que, arrastando para a DIREITA, soltava DEPOIS do alvo com a linha azul
 * desenhada ANTES dele. Era o "a posição das colunas não mantém" de Meus Fornecedores.
 */
export function moverColuna(ordem: string[], dragKey: string, dropKey: string, lado?: LadoDeSoltar): string[] {
  if (dragKey === dropKey) return ordem;
  const from = ordem.indexOf(dragKey);
  const to = ordem.indexOf(dropKey);
  if (from === -1 || to === -1) return ordem;
  const next = [...ordem];
  next.splice(from, 1);
  if (!lado) {
    next.splice(to, 0, dragKey);
    return next;
  }
  const alvo = next.indexOf(dropKey);
  next.splice(lado === 'antes' ? alvo : alvo + 1, 0, dragKey);
  return next;
}

/** Forma gravada da preferência — no localStorage e, por usuário, no banco. */
export interface PreferenciaDeColunasGravada {
  visibleColumns?: string[];
  sortColumn?: string | null;
  sortDirection?: 'asc' | 'desc';
  knownColumns?: string[];
  columnOrder?: string[];
}

/**
 * Preferência gravada + colunas que a tela define HOJE → estado da tabela.
 * Coluna nova (fora de `knownColumns`) entra visível, salvo `defaultHidden`, e se
 * encaixa na ordem ao lado da vizinha (mesclarOrdemDeColunas). Usada pela leitura
 * do localStorage e pela do banco (usePreferenciaDeColunasDoUsuario), para as duas
 * darem o mesmo resultado.
 */
export function mesclarPreferenciaDeColunas(
  gravada: PreferenciaDeColunasGravada,
  defaultVisibleColumns: string[],
  allColumns: string[],
): PersistedTableState {
  const storedVisible = gravada.visibleColumns ?? defaultVisibleColumns;
  // Sem knownColumns salvo (preferência de antes dessa mudança): assume que
  // o que estava visível é tudo que o usuário conhecia até então.
  const knownColumns = gravada.knownColumns ?? gravada.visibleColumns ?? defaultVisibleColumns;
  // Sem columnOrder salvo (preferência de antes do drag-and-drop existir):
  // usa a ordem default da tela.
  const columnOrder = gravada.columnOrder ?? allColumns;

  const newColumns = allColumns.filter(k => !knownColumns.includes(k));
  // Coluna nova entra visível — a menos que a tela a tenha marcado defaultHidden.
  const newVisibleColumns = newColumns.filter(k => defaultVisibleColumns.includes(k));
  const missingFromOrder = allColumns.filter(k => !columnOrder.includes(k));
  return {
    visibleColumns: newVisibleColumns.length ? [...storedVisible, ...newVisibleColumns] : storedVisible,
    sortColumn: gravada.sortColumn ?? null,
    sortDirection: gravada.sortDirection ?? 'asc',
    knownColumns: newColumns.length ? [...knownColumns, ...newColumns] : knownColumns,
    columnOrder: missingFromOrder.length ? mesclarOrdemDeColunas(columnOrder, allColumns) : columnOrder,
  };
}

function loadPersistedTableState(
  storageKey: string,
  defaultVisibleColumns: string[],
  /** Todas as chaves da tela, incluindo as `defaultHidden`. Sem preferência salva,
   *  `knownColumns`/`columnOrder` têm que cobrir TODAS as colunas — senão a coluna
   *  oculta por padrão seria tratada como "coluna nova" no próximo carregamento e
   *  voltaria visível sozinha. */
  allColumns: string[] = defaultVisibleColumns,
): PersistedTableState {
  const fallback: PersistedTableState = { visibleColumns: defaultVisibleColumns, sortColumn: null, sortDirection: 'asc', knownColumns: allColumns, columnOrder: allColumns };
  if (typeof window === 'undefined') return fallback;
  try {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return fallback;
    const parsed = JSON.parse(stored);
    // Formato legado: array puro = só as colunas visíveis (eram também a ordem).
    const gravada: PreferenciaDeColunasGravada = Array.isArray(parsed)
      ? { visibleColumns: parsed, knownColumns: parsed, columnOrder: parsed }
      : parsed;
    return mesclarPreferenciaDeColunas(gravada, defaultVisibleColumns, allColumns);
  } catch (e) {
    console.warn(`Failed to load table preferences from localStorage (${storageKey}):`, e);
    return fallback;
  }
}

export const useTableColumns = (
  defaultColumns: ColumnConfig[],
  storageKey: string = 'tableColumns',
  /** Ordenação de quem nunca escolheu uma (nada guardado). Sem ela, uma tabela
   *  que chega pré-ordenada (ex.: "quem mais deve primeiro") anunciava
   *  aria-sort="none" e nenhum ícone de ordem — crítica da Central, 28/10/2026. */
  defaultSort?: { column: string; direction: 'asc' | 'desc' },
) => {
  const allColumns = defaultColumns.map(col => col.key);
  const defaultVisibleColumns = defaultColumns.filter(col => !col.defaultHidden).map(col => col.key);

  const [initial] = React.useState(() => loadPersistedTableState(storageKey, defaultVisibleColumns, allColumns));
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>(initial.visibleColumns);
  const usaPadrao = initial.sortColumn == null && !!defaultSort;
  const [sortColumn, setSortColumn] = React.useState<string | null>(usaPadrao ? defaultSort!.column : initial.sortColumn);
  const [sortDirection, setSortDirection] = React.useState<'asc' | 'desc'>(usaPadrao ? defaultSort!.direction : initial.sortDirection);
  const [knownColumns, setKnownColumns] = React.useState<string[]>(initial.knownColumns);
  const [columnOrder, setColumnOrder] = React.useState<string[]>(initial.columnOrder);
  const [showColumnConfig, setShowColumnConfig] = React.useState(false);

  // A MESMA instância pode trocar de tela (Engenharia › Orçamentos e › Planejamento são a mesma
  // ProjectList; o AppRouter troca só as props). Chave nova = preferência da tela nova, recarregada
  // NO MESMO render — num efeito, o efeito de gravar abaixo já teria escrito as colunas da tela
  // anterior na chave nova (as colunas do Planejamento apareciam nos Orçamentos, fora do
  // "Colunas visíveis"; docs/planos/2026-11-21-orcamentos-colunas.md).
  const [chaveCarregada, setChaveCarregada] = React.useState(storageKey);
  if (chaveCarregada !== storageKey) {
    const p = loadPersistedTableState(storageKey, defaultVisibleColumns, allColumns);
    const padrao = p.sortColumn == null && !!defaultSort;
    setChaveCarregada(storageKey);
    setVisibleColumns(p.visibleColumns);
    setSortColumn(padrao ? defaultSort!.column : p.sortColumn);
    setSortDirection(padrao ? defaultSort!.direction : p.sortDirection);
    setKnownColumns(p.knownColumns);
    setColumnOrder(p.columnOrder);
    setShowColumnConfig(false);
  }

  // Persistir colunas + ordenação + conhecidas + ordem juntas (F2: sobrevive a navegação/reload).
  React.useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ visibleColumns, sortColumn, sortDirection, knownColumns, columnOrder }));
    } catch (e) {
      console.warn(`Failed to save table preferences to localStorage (${storageKey}):`, e);
    }
  }, [visibleColumns, sortColumn, sortDirection, knownColumns, columnOrder, storageKey]);

  // Colunas visíveis, na ordem escolhida pelo usuário (arraste no header) — é isso
  // que a tela deve mapear para renderizar coluna/cabeçalho/célula, em vez da
  // sequência fixa do JSX. Chave visível mas ausente de columnOrder (não deveria acontecer
  // após o merge de loadPersistedTableState, mas é defesa barata) vai pro fim.
  //
  // Só entram chaves que a tela define AGORA. Preferência gravada pode citar coluna que
  // saiu (ou que a tela só mostra em outro modo, ex.: "Org" em "Todas as organizações"):
  // o <tbody> desenhava uma célula para ela e o <thead>, sem título, a pulava — tudo à
  // direita ficava uma coluna fora do cabeçalho (Conciliação › Pendentes › Lançamentos,
  // 26/11/2026: 'sequencia', criada no #707 e tirada no #712, empurrava o Valor). A
  // preferência gravada fica intacta: a coluna condicional volta como o usuário a deixou.
  const chavesDaTela = allColumns.join('\u0000');
  const orderedVisibleColumns = React.useMemo(() => {
    const daTela = new Set(chavesDaTela.split('\u0000'));
    const visiveis = visibleColumns.filter(k => daTela.has(k));
    const inOrder = columnOrder.filter(k => visiveis.includes(k));
    const missing = visiveis.filter(k => !columnOrder.includes(k));
    return missing.length ? [...inOrder, ...missing] : inOrder;
  }, [columnOrder, visibleColumns, chavesDaTela]);

  // Estilo ClickUp: arrastar o cabeçalho de `dragKey` e soltar sobre `dropKey`
  // move a coluna na ordem geral (não só entre visíveis) — ver moverColuna.
  const moveColumn = React.useCallback((dragKey: string, dropKey: string, lado?: LadoDeSoltar) => {
    setColumnOrder(prev => moverColuna(prev, dragKey, dropKey, lado));
  }, []);

  const handleColumnSort = (colKey: string) => {
    if (sortColumn === colKey) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(colKey);
      setSortDirection('asc');
    }
  };

  const toggleColumn = (colKey: string) => {
    setVisibleColumns(prev =>
      prev.includes(colKey)
        ? prev.filter(c => c !== colKey)
        : [...prev, colKey]
    );
  };

  // Preferência vinda de fora do localStorage (o banco, por usuário) — passa pela
  // mesma mescla de colunas novas que a leitura local. Aditivo.
  const aplicarPreferencia = React.useCallback((gravada: PreferenciaDeColunasGravada) => {
    const p = mesclarPreferenciaDeColunas(gravada, defaultVisibleColumns, allColumns);
    setVisibleColumns(p.visibleColumns);
    setSortColumn(p.sortColumn);
    setSortDirection(p.sortDirection);
    setKnownColumns(p.knownColumns);
    setColumnOrder(p.columnOrder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allColumns.join('|'), defaultVisibleColumns.join('|')]);

  const resetColumns = () => {
    setVisibleColumns(defaultVisibleColumns);
    setSortColumn(null);
    setSortDirection('asc');
    // known/order cobrem TODAS as colunas, inclusive as defaultHidden — do
    // contrário elas seriam redescobertas como "novas" e voltariam visíveis.
    setKnownColumns(allColumns);
    setColumnOrder(allColumns);
    setShowColumnConfig(false);
  };

  return {
    visibleColumns,
    sortColumn,
    sortDirection,
    showColumnConfig,
    setShowColumnConfig,
    handleColumnSort,
    toggleColumn,
    resetColumns,
    // Setters "crus" — aditivo: existiam só internamente. Permitem a uma tela aplicar
    // de uma vez uma preferência carregada de fora (ex: banco), sem precisar de um
    // toggle por coluna. Não muda nada para quem já usa só o resto da API.
    setVisibleColumns,
    setSortColumn,
    setSortDirection,
    // Drag-and-drop de colunas (estilo ClickUp) — aditivo, telas que não usarem
    // não mudam em nada.
    columnOrder,
    orderedVisibleColumns,
    moveColumn,
    setColumnOrder,
    // Preferência por usuário no banco (usePreferenciaDeColunasDoUsuario) — aditivo.
    knownColumns,
    aplicarPreferencia,
  };
};

/**
 * Busca persistida (§3) para tabela que vive DENTRO de um registro — os itens de
 * um pedido, as parcelas de um contrato — e não numa tela de listagem.
 *
 * Numa listagem, o filtro é o recorte de trabalho do usuário e persistir o texto
 * puro é o certo. Aqui não: deixar "cimento" ligado no pedido A e abrir o pedido
 * B mostraria "0 de 2 itens" — tela vazia por um filtro que ninguém lembra de ter
 * deixado ligado. Guardar o par {escopo, termo} resolve sem depender de observar
 * transição nenhuma, então também vale para quem recarregou a página já no outro
 * registro (o caso que um `useEffect` comparando o id anterior NÃO pega).
 *
 * Descoberto em 2026-09-04, na tabela de itens do pedido, por teste de navegador.
 */
export function usePersistedScopedSearch(
  key: string,
  scope: string,
): [string, (termo: string) => void] {
  const [saved, setSaved] = usePersistedState<{ scope: string; termo: string }>(key, { scope: '', termo: '' });
  const termo = saved.scope === scope ? saved.termo : '';
  const setTermo = React.useCallback((novo: string) => setSaved({ scope, termo: novo }), [scope, setSaved]);
  return [termo, setTermo];
}

/**
 * Estado (filtros, página, o que for) persistido em localStorage por `key`.
 * F2: complementa useTableColumns (colunas+ordenação) para telas que também
 * querem lembrar filtros aplicados. Uso: mesma forma de useState, só que
 * sobrevive a navegação/reload.
 */
export function usePersistedState<T>(key: string, defaultValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = React.useState<T>(() => {
    if (typeof window === 'undefined') return defaultValue;
    try {
      const stored = localStorage.getItem(key);
      if (stored) return JSON.parse(stored) as T;
    } catch (e) {
      console.warn(`Failed to load persisted state (${key}):`, e);
    }
    return defaultValue;
  });

  React.useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn(`Failed to save persisted state (${key}):`, e);
    }
  }, [key, value]);

  return [value, setValue];
}

interface ColumnConfigButtonProps {
  columns: ColumnConfig[];
  visibleColumns: string[];
  showColumnConfig: boolean;
  onToggleShow: () => void;
  onToggleColumn: (colKey: string) => void;
  onReset: () => void;
  /** Opcional — quando presente, mostra "Salvar como padrão" (preferência persistida
   * por usuário, não só no localStorage deste navegador). Omitir mantém a tela idêntica. */
  onSaveDefault?: () => void | Promise<void>;
  savingDefault?: boolean;
  /** A tela grava a escolha no usuário sozinha (usePreferenciaDeColunasDoUsuario) —
   *  o modal avisa. Omitir mantém o texto de antes. */
  salvaNoUsuario?: boolean;
}

export const ColumnConfigButton: React.FC<ColumnConfigButtonProps> = ({
  columns,
  visibleColumns,
  showColumnConfig,
  onToggleShow,
  onToggleColumn,
  onReset,
  onSaveDefault,
  savingDefault = false,
  salvaNoUsuario = false,
}) => {
  const visiveis = columns.filter(c => visibleColumns.includes(c.key)).length;

  return (
    <>
      <button
        type="button"
        onClick={onToggleShow}
        className="p-2.5 rounded-xl transition-all text-gray-500 hover:text-gray-700 relative"
        title="Configurar Colunas"
        aria-label="Configurar colunas"
        aria-expanded={showColumnConfig}
      >
        <Settings className="w-5 h-5" />
      </button>
      {/* Modal, não popover (10/09/2026). O painel era um `fixed` ancorado logo
          abaixo do botão, com a lista em `max-h-[60vh]` — um teto que não sabia
          em que altura o botão estava. Com a toolbar a meio caminho da tela e
          poucas linhas na tabela (página sem rolagem), o painel saía pelo pé da
          janela e os últimos itens ficavam inalcançáveis: nem rolagem havia
          para chegar neles. Um modal centralizado nunca depende de onde o botão
          está, e o `Modal` já rola o corpo dentro de 90vh.
          UI_PATTERNS §2: pouco conteúdo + decisão pontual → modal central.

          Portal em `document.body` de propósito: várias toolbars vivem dentro
          de card `overflow-hidden` (§5.2) e algumas cascas usam `transform`,
          que viram o containing block de um `fixed` e o recortam. E a camada
          fica ACIMA da pré-visualização do parceiro (`z-[10000]`), que também
          tem tabelas com este botão. */}
      {showColumnConfig && createPortal(
        <Modal open onClose={onToggleShow} size="sm" zIndex={10001}>
          <ModalHeader
            title="Colunas visíveis"
            description={salvaNoUsuario
              ? `${visiveis} de ${columns.length} na tabela. A escolha e a ordem das colunas ficam salvas no seu usuário, em qualquer computador.`
              : `${visiveis} de ${columns.length} na tabela. A mudança vale na hora.`}
            onClose={onToggleShow}
          />
          <ModalBody className="p-3">
            <div className="space-y-0.5">
              {columns.map(col => (
                <label key={col.key} className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 px-3 py-2 rounded-[6px]">
                  <input
                    type="checkbox"
                    checked={visibleColumns.includes(col.key)}
                    onChange={() => onToggleColumn(col.key)}
                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-sm text-gray-700">{col.label}</span>
                </label>
              ))}
            </div>
          </ModalBody>
          <ModalFooter>
            {/* `mr-auto`, não `justify-between`: o ModalFooter já traz `justify-end`
                e, com as duas classes na string, quem vence é a que sai por último
                no CSS gerado — não a que se escreveu por último. Mesmo rodapé do §25. */}
            <button
              type="button"
              onClick={onReset}
              className="mr-auto h-9 px-3 text-sm font-medium text-blue-600 hover:bg-blue-50 rounded-[6px] transition-colors"
            >
              Restaurar padrão
            </button>
            <div className="flex items-center gap-2">
              {onSaveDefault && (
                <button
                  type="button"
                  onClick={onSaveDefault}
                  disabled={savingDefault}
                  className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 font-medium text-[13px] transition-all disabled:opacity-50"
                >
                  {savingDefault && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Salvar como padrão
                </button>
              )}
              <button
                type="button"
                onClick={onToggleShow}
                className="h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
              >
                Fechar
              </button>
            </div>
          </ModalFooter>
        </Modal>,
        document.body
      )}
    </>
  );
};

interface SortableHeaderProps {
  label: string;
  colKey: string;
  sortable?: boolean;
  sortColumn?: string | null;
  sortDirection?: 'asc' | 'desc';
  onSort?: (colKey: string) => void;
  className?: string;
  /** Conteúdo extra dentro do <th> (ex.: alça de redimensionar coluna). Opcional — quem não passar não muda em nada. */
  children?: React.ReactNode;
  /** Default true (padrão histórico). false = sentence case, sem tracking-wider — ver ui_ux_guia_unificado.md §6.2. */
  uppercase?: boolean;
  /** Estilo ClickUp: presente = header vira arrastável, trocando de posição com a
   *  coluna onde for solto (via `moveColumn` de useTableColumns). Aditivo — quem
   *  não passar não ganha (nem perde) nada. */
  onMoveColumn?: (dragKey: string, dropKey: string, lado?: LadoDeSoltar) => void;
  /** Dica da coluna (o que o número quer dizer), no `title` do <th>. Aditivo. */
  title?: string;
  /** Estilo inline do <th> — ex.: coluna fixa à esquerda (`position: sticky; left`), que
   *  não dá para pôr por classe porque o <th> já leva `relative`. Aditivo. */
  style?: React.CSSProperties;
}

/** Metade do cabeçalho em que o mouse está: a esquerda solta antes, a direita depois. */
function ladoNoCabecalho(e: React.DragEvent): LadoDeSoltar {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return e.clientX < r.left + r.width / 2 ? 'antes' : 'depois';
}

export const SortableHeader: React.FC<SortableHeaderProps> = ({
  label,
  colKey,
  sortable = true,
  sortColumn,
  sortDirection,
  onSort,
  // §6 do guia: cabeçalho é `px-6 py-2` — todos os snippets canônicos usam py-2.
  // O default estava em py-4 e valia para toda tela que não passa className,
  // deixando o cabeçalho mais alto que o padrão sem ninguém ter escolhido isso.
  className = 'px-6 py-2',
  children,
  uppercase = true,
  onMoveColumn,
  title,
  style,
}) => {
  const caseClasses = uppercase
    ? 'text-gray-700 uppercase tracking-wider'
    : 'text-gray-700';
  const [dragOver, setDragOver] = React.useState<LadoDeSoltar | null>(null);
  const [dragging, setDragging] = React.useState(false);

  const dragProps = onMoveColumn ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', colKey);
      // Esconde a "foto" fantasma padrão do navegador (setDragImage com imagem
      // 1x1 transparente) — é ela que causa o atraso visível seguindo o mouse,
      // porque o navegador redesenha um snapshot do <th> a cada frame. Sem
      // ghost, o cursor já mostra o ícone de "mover" e o indicador de destino
      // (borda azul, abaixo) já sinaliza onde vai soltar — mesma solução usada
      // por listas estilo Trello.
      // try/catch: ambiente de teste (jsdom) e navegadores antigos podem não
      // implementar setDragImage — degrada para o ghost padrão, não quebra o drag.
      try { e.dataTransfer.setDragImage(DRAG_GHOST_IMG, 0, 0); } catch { /* ignore */ }
      setDragging(true);
    },
    onDragEnd: () => setDragging(false),
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const lado = ladoNoCabecalho(e);
      if (dragOver !== lado) setDragOver(lado);
    },
    onDragLeave: () => setDragOver(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(null);
      const dragKey = e.dataTransfer.getData('text/plain');
      if (dragKey) onMoveColumn(dragKey, colKey, ladoNoCabecalho(e));
    },
  } : {};
  // Feedback visual estilo ClickUp — uma borda azul indica "solte aqui", do lado
  // da coluna sobrevoada em que o mouse está, e é ali que a coluna cai (o lado vai
  // junto no onMoveColumn; até 09/11/2026 a borda ficava sempre à esquerda e a
  // coluna arrastada para a direita caía do outro lado). `dragging`
  // esmaece a própria coluna de origem enquanto arrasta — sem isso, escondido o
  // ghost nativo (ver setDragImage acima), não sobraria nenhum indício visual
  // de qual coluna está sendo movida.
  const dragOverClasses = dragOver
    ? `before:absolute ${dragOver === 'antes' ? 'before:left-0' : 'before:right-0'} before:top-0 before:bottom-0 before:w-0.5 before:bg-blue-500`
    : '';
  const draggingClasses = dragging ? 'opacity-40' : '';

  if (!sortable) {
    return (
      <th title={title} style={style} className={`${className} relative text-table-header font-semibold ${caseClasses} ${onMoveColumn ? `cursor-grab ${dragOverClasses} ${draggingClasses}` : ''}`} {...dragProps}>
        {label}
        {children}
      </th>
    );
  }

  const ativa = sortColumn === colKey;
  return (
    <th
      onClick={() => onSort?.(colKey)}
      title={title}
      style={style}
      aria-sort={ativa ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`${className} relative text-table-header font-semibold ${caseClasses} cursor-pointer hover:text-gray-900 transition-colors select-none group ${dragOverClasses} ${draggingClasses}`}
      {...dragProps}
    >
      {/* Botão sem onClick próprio: o clique (ou Enter/Espaço) sobe até o <th>.
          Até 26/10/2026 era <div>: ordenar só funcionava com mouse, e o leitor
          de tela não sabia que a coluna era ordenável nem em que sentido. */}
      <button
        type="button"
        className="flex items-center gap-1.5 w-full text-left [text-transform:inherit] rounded-[4px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        aria-label={`Ordenar por ${label}`}
      >
        {label}
        {/* Ícone de ordenação sempre visível, não só na coluna ativa — sinaliza que TODA
            coluna aqui é clicável para ordenar (ui_ux_guia_unificado.md §6.8). Cinza
            escuro e neutro (dois sentidos) quando inativa — gray-400 ainda sumia contra
            o bg-gray-50 do <thead> (reportado 2026-08-08, 2ª rodada); azul + direção
            quando é a ativa. */}
        <span className={`inline-flex items-center ${sortColumn === colKey ? 'text-blue-600 group-hover:text-blue-700' : 'text-gray-500 group-hover:text-gray-700'}`}>
          {sortColumn === colKey
            ? (sortDirection === 'asc' ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />)
            : <ChevronsUpDown className="w-3.5 h-3.5" />}
        </span>
      </button>
      {children}
    </th>
  );
};

/**
 * Redimensionamento de colunas por arraste (arrastar a borda direita do
 * cabeçalho; duplo clique restaura a largura padrão). Larguras persistidas em
 * localStorage por `storageKey`. Extraído do mecanismo original de
 * `BankReconciliation.tsx` (tabela de Extrato) para virar padrão reutilizável.
 *
 * Uso:
 *   const cols = useResizableColumns(DEFAULT_WIDTHS, 'minhaTelaColWidths');
 *   <table ref={cols.tableRef} style={{ tableLayout: 'fixed' }}>
 *     <colgroup>
 *       <col data-col-key="nome" style={{ width: `${cols.getWidth('nome')}px` }} />
 *     </colgroup>
 *     <thead><tr>
 *       <SortableHeader colKey="nome" label="Nome" ...>
 *         <cols.ResizeHandle colKey="nome" />
 *       </SortableHeader>
 *     </tr></thead>
 *
 * `transborda` (04/12/2026, tablet): a tabela é mais larga que a área que a rola? A tabela escrita
 * à mão usa para fixar a 1ª coluna (§6.13.1, §15.1):
 *   <table ref={cols.tableRef} data-fixas={1} className={`… ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`}>
 */
export function useResizableColumns(
  defaultWidths: Record<string, number>,
  storageKey: string,
  opts?: { min?: number; max?: number },
) {
  const min = opts?.min ?? 80;
  const max = opts?.max ?? 500;

  const [widths, setWidths] = React.useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const resizeRef = React.useRef<{ colKey: string; startX: number; startW: number } | null>(null);
  const tableRef = React.useRef<HTMLTableElement>(null);
  const transborda = useTabelaTransborda(tableRef);

  const getWidth = React.useCallback(
    (key: string) => widths[key] ?? defaultWidths[key] ?? 150,
    [widths, defaultWidths],
  );

  const handleResizeStart = React.useCallback((colKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = { colKey, startX: e.clientX, startW: getWidth(colKey) };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [getWidth]);

  const handleDblClick = React.useCallback((colKey: string) => {
    setWidths(prev => {
      const next = { ...prev };
      delete next[colKey];
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [storageKey]);

  React.useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const ref = resizeRef.current;
      if (!ref) return;
      const delta = e.clientX - ref.startX;
      const newW = Math.max(min, Math.min(max, ref.startW + delta));
      const col = tableRef.current?.querySelector(`col[data-col-key="${ref.colKey}"]`) as HTMLElement | null;
      if (col) col.style.width = `${newW}px`;
    };
    const onMouseUp = () => {
      const ref = resizeRef.current;
      if (!ref) return;
      let finalW = ref.startW;
      const col = tableRef.current?.querySelector(`col[data-col-key="${ref.colKey}"]`) as HTMLElement | null;
      if (col) finalW = parseInt(col.style.width, 10) || ref.startW;
      resizeRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setWidths(prev => {
        const next = { ...prev, [ref.colKey]: finalW };
        try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [min, max, storageKey]);

  const ResizeHandle = React.useCallback(({ colKey }: { colKey: string }) => (
    <div
      onMouseDown={(e) => handleResizeStart(colKey, e)}
      onDoubleClick={() => handleDblClick(colKey)}
      onClick={(e) => e.stopPropagation()}
      className="absolute right-0 top-0 bottom-0 w-[7px] cursor-col-resize z-20 group/resize hover:bg-blue-400/40 active:bg-blue-500/60 transition-colors"
      title="Arraste para redimensionar (duplo clique para restaurar o padrão)"
    >
      <div className="absolute right-0 top-1/4 bottom-1/4 w-px bg-gray-200 group-hover/resize:bg-blue-400" />
    </div>
  ), [handleResizeStart, handleDblClick]);

  /**
   * Ajusta a largura de todas as colunas ao conteúdo real e, se ainda sobrar
   * espaço, distribui a folga para a tabela preencher o container.
   *
   * **É sob comando explícito, nunca automático.** Recalcular a cada mudança de
   * dado faria as colunas "dançarem" enquanto o usuário digita na busca — pior
   * que a largura errada, porque tira a referência visual de onde cada coluna
   * está. Mesma razão pela qual Excel/Sheets fazem autofit só no duplo clique.
   *
   * Medição: clona a tabela fora da tela com `table-layout: auto` e deixa o
   * **navegador** calcular a largura natural de cada coluna. Isso pega de graça
   * o que uma medição de texto erraria — avatar, ícones, células de duas linhas,
   * padding real — sem a tela precisar declarar nada por coluna. Custa um
   * reflow no clone (não no layout visível), por isso a amostra é limitada:
   * nenhuma destas tabelas usa virtualização, então clonar 5.000 linhas
   * travaria a aba, e as primeiras ~150 já definem a largura na prática.
   */
  const autoFit = React.useCallback((opts?: { sampleRows?: number; fill?: boolean }) => {
    const table = tableRef.current;
    if (!table) return;
    const sampleRows = opts?.sampleRows ?? 150;
    const fill = opts?.fill ?? true;

    const keys = Array.from(table.querySelectorAll('col[data-col-key]'))
      .map(c => (c as HTMLElement).dataset.colKey)
      .filter((k): k is string => !!k);
    if (keys.length === 0) return;

    const clone = table.cloneNode(true) as HTMLTableElement;
    // Larguras fixas do <colgroup> impediriam o cálculo natural — zerar todas.
    clone.querySelectorAll('col').forEach(c => { (c as HTMLElement).style.width = 'auto'; });
    // nowrap + overflow visible: queremos a largura SEM quebra de linha; o clamp
    // em `max` logo abaixo é o que impede uma coluna de tomar a tela inteira.
    clone.querySelectorAll('th, td').forEach(cell => {
      const el = cell as HTMLElement;
      el.style.whiteSpace = 'nowrap';
      el.style.overflow = 'visible';
      el.style.width = 'auto';
      el.style.maxWidth = 'none';
    });
    // O mesmo para o que está DENTRO da célula. O texto de coluna longa vive num
    // `<span class="block max-w-[160px] truncate">` (§6.1.2), e o `max-w` do span
    // continuava valendo no clone: a coluna media no máximo 160 px por mais longo
    // que fosse o conteúdo — Cliente/Parte, Descrição e Empreendimento de Contas
    // a Receber "não ajustavam", enquanto Vencimento/Valor/Status (sem `max-w`)
    // ajustavam. Reportado 14/09/2026; reproduzido em 208 px → 446 px.
    clone.querySelectorAll('th *, td *').forEach(node => {
      const el = node as HTMLElement;
      el.style.maxWidth = 'none';
      el.style.overflow = 'visible';
      el.style.whiteSpace = 'nowrap';
    });

    // Campo editável dentro da célula (input/select de edição inline, §7.1) vira
    // TEXTO no clone, para a coluna medir o CONTEÚDO.
    //
    // Sem isto, "ajustar ao conteúdo" ignorava justamente as colunas editáveis:
    // esses controles usam `w-full` (largura 100%), e largura percentual não
    // contribui nada para a largura intrínseca numa tabela `table-layout: auto`
    // — a coluna media só o rótulo do cabeçalho e encolhia por cima do valor.
    // Medido em 2026-09-04 na aba Parcelas de Gerenciar Negociação.
    // ⚠️ O valor tem de vir do controle ORIGINAL, não do clone: `cloneNode` copia
    // atributos, e React grava o valor como PROPRIEDADE. No clone todo `<select>`
    // volta para a primeira opção (o placeholder "Tipo Pagto.") e o input perde o
    // texto — foi por isso que a coluna Tipo continuava estreita mesmo depois de
    // o autoFit passar a medir os campos. Os dois `querySelectorAll` percorrem a
    // mesma árvore na mesma ordem, então o índice casa.
    const controlesOriginais = Array.from(table.querySelectorAll('input, select, textarea'));
    Array.from(clone.querySelectorAll('input, select, textarea')).forEach((node, idx) => {
      const el = node as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
      const orig = (controlesOriginais[idx] ?? el) as HTMLInputElement | HTMLSelectElement;
      // Checkbox/radio têm tamanho próprio e não representam conteúdo de coluna.
      if (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes((el as HTMLInputElement).type)) return;
      const texto = el.tagName === 'SELECT'
        ? ((orig as HTMLSelectElement).selectedOptions?.[0]?.text ?? '')
        : (orig.value || (orig as HTMLInputElement).placeholder || '');
      const span = clone.ownerDocument.createElement('span');
      span.textContent = texto;
      // Herda as CLASSES do próprio controle (menos as de largura) em vez de
      // adivinhar tipografia: assim o span mede com a mesma fonte, padding e
      // borda do campo. Medir com a fonte herdada da célula dava um texto ~30%
      // mais estreito, e "Parcela nas chaves" continuava cortado mesmo depois do
      // ajuste automático. As classes de largura precisam sair — `w-full` é
      // justamente o que zera a largura intrínseca.
      span.className = el.className
        .split(/\s+/)
        .filter(c => !/^(w-|min-w-|max-w-)/.test(c))
        .join(' ');
      span.style.display = 'inline-block';
      span.style.width = 'auto';
      span.style.whiteSpace = 'nowrap';
      // O que sobra é a moldura que o navegador desenha por conta própria e não
      // vem nas classes: a seta do select, o ícone de calendário e as setinhas
      // do number (que ficam POR CIMA do texto). Margem, não padding, para somar
      // ao padding que já veio das classes.
      const tipoInput = el.tagName === 'INPUT' ? (el as HTMLInputElement).type : '';
      const moldura = el.tagName === 'SELECT' ? 26
        : tipoInput === 'date' ? 26
          : tipoInput === 'number' ? 26
            : 4;
      span.style.marginRight = `${moldura}px`;
      el.replaceWith(span);
    });
    const body = clone.querySelector('tbody');
    if (body) {
      Array.from(body.rows).slice(sampleRows).forEach(r => r.remove());
    }
    clone.style.tableLayout = 'auto';
    clone.style.width = 'auto';
    clone.style.minWidth = '0';
    clone.style.position = 'absolute';
    clone.style.left = '-99999px';
    clone.style.top = '0';
    clone.style.visibility = 'hidden';
    clone.style.pointerEvents = 'none';

    // Inserido ao lado da tabela real (não no <body>) para herdar o mesmo
    // contexto de fonte/estilo — no body as medidas sairiam de outra tipografia.
    const host = table.parentElement ?? document.body;
    host.appendChild(clone);

    const measured: Record<string, number> = {};
    try {
      // ÚLTIMA linha do <thead>: é a que tem uma célula por coluna. Com cabeçalho em dois
      // níveis (StandardTable `gruposDeColunas`, Conciliação › Conciliados) a primeira é a
      // dos grupos, com colSpan — casar <col> e célula pelo índice nela media a coluna
      // errada e o botão de ajuste "parava de funcionar" (26/11/2026).
      const headRows = clone.querySelectorAll('thead tr');
      const headRow = headRows[headRows.length - 1];
      const cells = headRow ? Array.from(headRow.children) : [];
      const cloneCols = Array.from(clone.querySelectorAll('col'));
      cloneCols.forEach((c, i) => {
        const key = (c as HTMLElement).dataset.colKey;
        const cell = cells[i] as HTMLElement | undefined;
        if (!key || !cell) return;
        measured[key] = Math.ceil(cell.getBoundingClientRect().width);
      });
    } finally {
      host.removeChild(clone);
    }

    // Degradação segura: sem layout disponível (tabela oculta, aba em background,
    // jsdom) todas as medidas voltam 0 e o clamp jogaria TODA coluna para `min`,
    // destruindo as larguras salvas. Nesse caso não mexe em nada.
    const anyMeasured = Object.values(measured).some(v => v > 0);
    if (!anyMeasured) return;

    const next: Record<string, number> = {};
    keys.forEach(k => {
      const m = measured[k];
      // Coluna sem medida válida mantém a largura atual em vez de virar `min`.
      if (m == null || m <= 0) return;
      next[k] = Math.max(min, Math.min(max, m));
    });

    if (fill) {
      const container = (table.parentElement as HTMLElement | null)?.clientWidth ?? 0;
      // Colunas estruturais sem `data-col-key` e com largura fixa (ex: o checkbox
      // de 40px de SupplierList) ocupam espaço real mas não são redimensionáveis.
      // Ignorá-las faria a soma final estourar o container e criar scroll lateral.
      // O <col> espaçador nao tem width e soma 0 aqui — que é justamente o papel dele.
      const fixedExtras = Array.from(table.querySelectorAll('col'))
        .filter(c => !(c as HTMLElement).dataset.colKey)
        .reduce((s, c) => s + (parseInt((c as HTMLElement).style.width, 10) || 0), 0);
      const total = keys.reduce((s, k) => s + (next[k] ?? getWidth(k)), 0);
      const slack = container - total - fixedExtras;
      if (slack > 0 && total > 0) {
        // Distribui proporcionalmente e joga o arredondamento na última coluna,
        // para a soma bater exata com o container (senão sobra 1-2px de folga).
        let used = 0;
        keys.forEach((k, i) => {
          const base = next[k] ?? getWidth(k);
          if (i === keys.length - 1) {
            next[k] = Math.min(max, base + (slack - used));
          } else {
            const add = Math.floor((base / total) * slack);
            next[k] = Math.min(max, base + add);
            used += add;
          }
        });
      }
    }

    setWidths(prev => {
      const merged = { ...prev, ...next };
      try { localStorage.setItem(storageKey, JSON.stringify(merged)); } catch { /* ignore */ }
      return merged;
    });
  }, [min, max, storageKey, getWidth]);

  return { tableRef, getWidth, ResizeHandle, autoFit, transborda };
}

/** A área que rola a tabela (o ancestral mais próximo com `overflow-x` auto/scroll; sem estilo
 *  calculado — jsdom —, o pai) é mais estreita que a tabela? Observa área e tabela: girar o
 *  tablet e arrastar coluna também contam. A tabela costuma aparecer depois do carregamento, então
 *  o efeito confere a cada render se o elemento mudou (barato: compara uma referência). */
export function useTabelaTransborda(tableRef: React.RefObject<HTMLTableElement | null>): boolean {
  const [sim, setSim] = React.useState(false);
  const observado = React.useRef<{ tabela: HTMLTableElement; ro: ResizeObserver } | null>(null);
  React.useEffect(() => {
    const tabela = tableRef.current;
    if (observado.current?.tabela === tabela) return;
    observado.current?.ro.disconnect();
    observado.current = null;
    if (!tabela || typeof ResizeObserver === 'undefined') { setSim(false); return; }
    let area: HTMLElement | null = tabela.parentElement;
    for (let p = area; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === 'auto' || ox === 'scroll') { area = p; break; }
    }
    if (!area) { setSim(false); return; }
    const alvo = area;
    const medir = () => setSim(alvo.scrollWidth > alvo.clientWidth + 1);
    const ro = new ResizeObserver(medir);
    ro.observe(alvo);
    ro.observe(tabela);
    observado.current = { tabela, ro };
    medir();
  });
  React.useEffect(() => () => observado.current?.ro.disconnect(), []);
  return sim;
}
