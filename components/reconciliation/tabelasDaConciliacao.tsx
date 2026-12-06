import React from 'react';
import {
    ArrowRightLeft, Briefcase, Calendar, Check, CheckCircle2, DollarSign, ExternalLink,
    FileText, Pencil, Plus, Trash2, UserPlus, X,
} from 'lucide-react';
import ActionIconButton from '../ui/ActionIconButton';
import { formatMoney, formatDateBR } from '../ui/Format';
import { LazySelect, type LazyOption } from './LazySelect';
import ClientSelect, { type ClientOption } from '../ClientSelect';
import SupplierSelect, { type SupplierOption } from '../SupplierSelect';
import CostCenterSelect, { type CostCenterOption } from '../CostCenterSelect';
import PlanoContasSelect, { type PlanoContasOption } from '../PlanoContasSelect';
import type { ColumnConfig } from '../ui/TableUtils';
import { distinctOptions, type FilterFieldConfig } from '../ui/FilterUtils';
import type { BankTransaction, InternalTransaction, BankTransactionStatus } from '../../types';
import { valorParaConciliar } from '../../utils/reconciliationRules';
import type { PosicaoNaSerie } from '../../utils/sequenciaParcelas';
import { CelulaSequencia } from './CelulaSequencia';

/**
 * Configuração e desenho das três tabelas da Conciliação Bancária: o Extrato, e os dois
 * lados de Pendentes (banco e interno).
 *
 * Isto saiu de `BankReconciliation.tsx` (item 3.4 do plano) por um motivo diferente das
 * abas: aqui **não há estado nenhum para passar**. Eram declarações de módulo — listas de
 * coluna, rótulos, classes de célula e três funções `render*Cell` que recebem tudo por um
 * objeto `ctx`. Mover 550 linhas assim custa zero prop e não tem como mudar comportamento.
 *
 * ⚠️ Por que o ramo de Pendentes/Extrato NÃO virou componente junto: ele lê mais de 40
 * estados do pai (buscas, filtros, ordenação, seleção, paginação, larguras de coluna, sete
 * dropdowns). Um componente com 40 props é o mesmo acoplamento com mais cerimônia, e cada
 * prop é uma chance de errar a ligação. As abas que valiam a pena (Regras, Categorias,
 * Conciliados) já saíram; o resto do ganho estava aqui.
 */

// Cliente/Credor nas células abrem os drawers padrão do app (ClientSelect /
// SupplierSelect) em vez de <select> nativo — pedido de 2026-09-15 ("por que ao
// clicar em cliente e fornecedor não estão abrindo drawer como já padronizado?").
// O extrato guarda o NOME da contraparte (bank_transactions.counterparty_name),
// então o drawer resolve nome → id para destacar o selecionado e id → nome ao
// escolher. Nome fora do cadastro continua aparecendo (fallbackLabel) — e o botão
// de "cadastrar" ao lado continua sendo o caminho para regularizar.
// No dedo a caixa cresce para 33 px sem mexer na linha (py/-my, guia §15.1).
const CELULA_CONTRAPARTE_CLS = 'w-full text-sm font-normal border-b border-dashed bg-transparent focus:outline-none cursor-pointer min-w-0 pointer-coarse:py-1.5 pointer-coarse:-my-1.5';
const idPorNome = (registros: { id: string; name: string }[], nome?: string | null): string => {
    const alvo = (nome ?? '').trim().toLowerCase();
    if (!alvo) return '';
    return registros.find(r => r.name.trim().toLowerCase() === alvo)?.id ?? '';
};
const nomePorId = (registros: { id: string; name: string }[], id: string): string =>
    registros.find(r => r.id === id)?.name ?? '';

function CelulaCliente({ tx, registros, onChange }: { tx: BankTransaction; registros: ClientOption[]; onChange: (nome: string) => void }) {
    return (
        <ClientSelect
            clients={registros}
            value={idPorNome(registros, tx.counterparty_name)}
            onChange={id => onChange(nomePorId(registros, id))}
            placeholder="— selecionar"
            icon={null}
            compact
            fallbackLabel={tx.counterparty_name || undefined}
            triggerClassName={`${CELULA_CONTRAPARTE_CLS} ${tx.counterparty_name ? 'text-gray-700 border-gray-300' : 'text-gray-400 border-gray-200'}`}
        />
    );
}

function CelulaCredor({ tx, registros, onChange }: { tx: BankTransaction; registros: SupplierOption[]; onChange: (nome: string) => void }) {
    return (
        <SupplierSelect
            suppliers={registros}
            value={idPorNome(registros, tx.counterparty_name)}
            onChange={id => onChange(nomePorId(registros, id))}
            placeholder="— selecionar"
            title="Selecionar Credor"
            compact
            fallbackLabel={tx.counterparty_name || undefined}
            triggerClassName={`${CELULA_CONTRAPARTE_CLS} ${tx.counterparty_name ? 'text-gray-700 border-gray-300' : 'text-gray-400 border-gray-200'}`}
        />
    );
}

// Centro de Custo e Plano de Contas nas células abrem os mesmos drawers da edição
// em lote (CostCenterSelect / PlanoContasSelect — accordion por grupo/org). O gatilho
// mantém o desenho da célula: caixa com fundo quando preenchido, tracejada quando vazio.
const celulaDimensaoCls = (preenchido: boolean, corPreenchido: string) =>
    `text-sm font-normal px-2 py-1 pointer-coarse:py-1.5 rounded border transition-all cursor-pointer min-w-0 ${preenchido ? `text-gray-900 ${corPreenchido}` : 'text-gray-400 bg-white border-dashed border-gray-200'}`;

function CelulaCentroCusto({ tx, registros, nome, onChange }: { tx: BankTransaction; registros: CostCenterOption[]; nome: string | null; onChange: (id: string) => void }) {
    return (
        <CostCenterSelect
            costCenters={registros}
            value={tx.cost_center_id || ''}
            onChange={onChange}
            placeholder="Centro de Custo"
            hoverCls="hover:bg-blue-50"
            compact
            fallbackLabel={tx.cost_center_id && !nome ? ROTULO_OUTRA_ORG : undefined}
            triggerClassName={celulaDimensaoCls(!!tx.cost_center_id, 'bg-violet-50 border-violet-100')}
        />
    );
}

function CelulaPlanoContas({ tx, registros, nome, onChange }: { tx: BankTransaction; registros: PlanoContasOption[]; nome: string | null; onChange: (id: string) => void }) {
    return (
        <PlanoContasSelect
            planoContas={registros}
            value={tx.plano_de_contas_id || ''}
            onChange={onChange}
            placeholder="Plano de Contas"
            hoverCls="hover:bg-blue-50"
            compact
            fallbackLabel={tx.plano_de_contas_id && !nome ? ROTULO_OUTRA_ORG : undefined}
            triggerClassName={celulaDimensaoCls(!!tx.plano_de_contas_id, 'bg-amber-50 border-amber-100')}
        />
    );
}

// Id gravado que não está em nenhuma lista carregada = dimensão de uma organização que
// esta conta NÃO atende (ver "Atende também" na conta de pagamento). Antes aparecia o
// UUID cru no select — reportado em 2026-09-15 (CC "Coronel Lambert 316" da Alpa num
// movimento da conta Itaú da org Altair).
export const ROTULO_OUTRA_ORG = '— outra organização —';

/** Lançamento gerado por contrato (Recorrente, Parcelado, À Vista, Medição). */
export const ehLancamentoDeContrato = (tx: Pick<InternalTransaction, 'source_system'>): boolean =>
    !!tx.source_system?.startsWith('CONTRACT_');

/**
 * Descrição do lançamento para EXIBIR na Conciliação (Pendentes e Conciliados). Contrato:
 * "Contrato CTL-006-…" / "Aluguel CTL-006-…" → começa pelo nº do contrato (pedido de
 * 26/11/2026: a palavra antes do número só alonga o texto). "Contrato: Água — À Vista"
 * (título, sem nº) fica igual. O texto gravado e a busca pelo texto cru não mudam.
 */
export function descricaoDoLancamento(tx: Pick<InternalTransaction, 'source_system' | 'description'>): string {
    const d = tx.description ?? '';
    return ehLancamentoDeContrato(tx) ? d.replace(/^(?:Contrato|Aluguel)\s+(?=[A-Z]{2,4}-\d)/, '') : d;
}

export const STATEMENT_COLUMNS: ColumnConfig[] = [
    { key: 'description',  label: 'Descrição',          sortable: true },
    { key: 'client',       label: 'Cliente',            sortable: true },
    { key: 'creditor',     label: 'Credor',             sortable: true },
    { key: 'category',     label: 'Categoria',          sortable: true },
    { key: 'project',      label: 'Obra',               sortable: true },
    { key: 'costCenter',   label: 'Centro de Custo',    sortable: true },
    { key: 'planoContas',  label: 'Plano de Contas',    sortable: true },
    { key: 'organization', label: 'Organização',        sortable: true },
    { key: 'date',         label: 'Data',               sortable: true },
    { key: 'amount',       label: 'Valor',              sortable: true },
    // Status mistura dado (situação da conciliação) com ação inline (Aceitar/Rejeitar
    // quando RULE_APPLIED) — não é um valor único comparável, guia §6.3.
    { key: 'status',       label: 'Status',             sortable: false },
    { key: 'actions',      label: 'Ações',              sortable: false },
];

// Campo de bankSortField que cada coluna ordena (state próprio da toolbar, não o
// sortColumn genérico de useTableColumns — ver bankSortField/bankSortOrder no
// componente). Ausente = não ordenável (ex: status mistura dado com ação inline).
export type BankSortField = 'date' | 'amount' | 'description' | 'category' | 'counterparty' | 'project' | 'costCenter' | 'planoContas' | 'organization' | 'sequencia';
export type InternalSortField = 'date' | 'amount' | 'description' | 'category' | 'entity';

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica fora (coluna estrutural fixa no fim,
// nunca arrastável — ver renderização da tabela).
export const STATEMENT_COLUMN_HEADERS: Record<string, { label: string; className: string; sortField?: BankSortField }> = {
    description: { label: 'Descrição',       sortField: 'description',  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    client:      { label: 'Cliente',         sortField: 'counterparty', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    creditor:    { label: 'Credor',          sortField: 'counterparty', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    category:    { label: 'Categoria',       sortField: 'category',     className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    project:     { label: 'Obra',            sortField: 'project',      className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    costCenter:  { label: 'Centro de Custo', sortField: 'costCenter',   className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    planoContas: { label: 'Plano de Contas', sortField: 'planoContas',  className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    organization: { label: 'Organização',    sortField: 'organization', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    date:        { label: 'Data',            sortField: 'date',         className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
    amount:      { label: 'Valor',           sortField: 'amount',       className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
    status:      { label: 'Status',                                     className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
};

// Classes específicas por coluna do <td> (além da base comum, aplicada na renderização
// da linha) — extraídas 1:1 das classes que já estavam hardcoded em cada <td>. Cor
// dinâmica de 'amount' (verde/vermelho por direção) fica dentro da célula (span), não aqui.
export const STATEMENT_TD_CLASS: Record<string, string> = {
    description: 'text-sm font-normal text-gray-700 overflow-hidden',
    client:      'text-sm font-normal text-gray-700 overflow-hidden',
    creditor:    'text-sm font-normal text-gray-700 overflow-hidden',
    category:    'text-sm font-normal text-gray-700 overflow-hidden',
    project:     'text-sm font-normal text-gray-700 overflow-hidden',
    costCenter:  'text-sm font-normal text-gray-700 overflow-hidden',
    planoContas: 'text-sm font-normal text-gray-700 overflow-hidden',
    organization: 'text-sm font-normal text-gray-700 overflow-hidden',
    date:        'text-sm font-normal text-gray-600 text-center whitespace-nowrap',
    amount:      'text-sm font-medium text-right whitespace-nowrap',
    status:      'text-center',
};

// Status simples colorido (guia UI/UX seção 8) — sem pílula/fundo/uppercase.
export const STATEMENT_STATUS_LABELS: Partial<Record<BankTransactionStatus, string>> = {
    IMPORTED: 'Importado',
    NORMALIZED: 'Normalizado',
    // `RULE_APPLIED` é gravado sempre que o movimento ganha categoria — à mão, em lote,
    // pela memória ou por regra. Em 30/09/2026, 5.554 dos 5.878 não casavam regra
    // nenhuma: "Regra aplicada" atribuía às regras o trabalho feito à mão.
    RULE_APPLIED: 'Classificado',
    CONFIRMED: 'Confirmado',
    MATCHED: 'Conciliado',
    LOCKED: 'Período fechado',
    IGNORED: 'Ignorado',
    TRANSFER: 'Transferência entre contas',
};
export const STATEMENT_STATUS_COLORS: Partial<Record<BankTransactionStatus, string>> = {
    IMPORTED: 'text-gray-500',
    NORMALIZED: 'text-gray-600',
    CONFIRMED: 'text-blue-700',
    MATCHED: 'text-emerald-700',
    LOCKED: 'text-gray-500',
    IGNORED: 'text-gray-400',
    TRANSFER: 'text-indigo-700',
};

// Filtro avançado do Extrato (guia §5.1 / paridade com SupplierList.tsx). Cobre
// TODAS as colunas da tabela (pedido de 2026-09-14: "incluir no filtro avançado
// todas as colunas disponíveis") — as chaves são as mesmas de STATEMENT_COLUMNS,
// mais 'direction' (o sinal do valor), que não é coluna mas é o recorte mais pedido.
//
// Cliente, Credor, Categoria, Obra, Centro de Custo e Plano de Contas são LISTA COM BUSCA
// (guia §5.5): o app já carrega esses cadastros, o usuário escolhe em vez de digitar.
// Por isso deixou de ser constante de módulo — as options dependem do que a tela carregou.
// Cliente/Credor/Categoria somam aos cadastros os valores das linhas do extrato: o
// counterparty_name vem do banco e muitas vezes ainda não está cadastrado (a célula mostra
// o nome cru como fallbackLabel) — sem isso, esse nome não seria escolhível.
export interface StatementFilterLists {
    /** Linhas BASE do extrato (antes de busca/filtros) — completam Cliente/Credor/Categoria. */
    linhas: BankTransaction[];
    clientes: string[];
    /** Fornecedores + colaboradores (o Credor da célula é SupplierSelect com os dois). */
    credores: string[];
    categorias: string[];
    obras: string[];
    centrosCusto: string[];
    /** Já no rótulo da célula ("código · nome"), igual ao resolvedor planoContasName. */
    planoContas: string[];
    /** Nomes das organizações do usuário — a coluna Organização guarda só o id na linha. */
    organizacoes: string[];
}

// Cliente/Credor/Categoria não passam pelos resolvedores — só existe para reusar o getValue.
const SEM_RESOLVEDORES: BankTxFilterResolvers = { projectName: () => null, costCenterName: () => null, planoContasName: () => null, organizationName: () => null };

const opcoesDe = (valores: string[]) => distinctOptions(valores, v => v);
const comLinhas = (cadastro: string[], linhas: BankTransaction[], key: string) =>
    opcoesDe([...cadastro, ...linhas.map(tx => String(getBankTxFilterValue(tx, key, SEM_RESOLVEDORES) ?? ''))]);

export function buildStatementFilterFields(l: StatementFilterLists): FilterFieldConfig[] {
    return [
        { key: 'description',  label: 'Descrição',          type: 'text'   },
        { key: 'client',       label: 'Cliente',            type: 'text', options: comLinhas(l.clientes, l.linhas, 'client') },
        { key: 'creditor',     label: 'Credor',             type: 'text', options: comLinhas(l.credores, l.linhas, 'creditor') },
        { key: 'category',     label: 'Categoria',          type: 'text', options: comLinhas(l.categorias, l.linhas, 'category') },
        { key: 'project',      label: 'Obra',               type: 'text', options: opcoesDe(l.obras) },
        { key: 'costCenter',   label: 'Centro de Custo',    type: 'text', options: opcoesDe(l.centrosCusto) },
        { key: 'planoContas',  label: 'Plano de Contas',    type: 'text', options: opcoesDe(l.planoContas) },
        { key: 'organization', label: 'Organização',        type: 'text', options: opcoesDe(l.organizacoes) },
        { key: 'date',         label: 'Data',               type: 'date'   },
        { key: 'amount',       label: 'Valor',              type: 'number' },
        { key: 'status',       label: 'Status', type: 'select', options:
            (Object.entries(STATEMENT_STATUS_LABELS) as [BankTransactionStatus, string][]).map(([value, label]) => ({ value, label })),
        },
        { key: 'direction',    label: 'Tipo', type: 'select', options: [
            { value: 'CREDIT', label: 'Entrada (crédito)' }, { value: 'DEBIT', label: 'Saída (débito)' },
        ] },
    ];
}

// Com o filtro Receitas/Despesas ativo, a coluna do lado que não se aplica
// (Credor em Receitas, Cliente em Despesas) só mostraria "—" em toda linha —
// por isso soma-se ao filtro de colunas do usuário (tableColumns.visibleColumns),
// em vez de deixá-la visível e vazia.
export function isStatementColumnVisibleForFlow(key: string, flowFilter: 'ALL' | 'INCOME' | 'EXPENSE'): boolean {
    if (key === 'creditor' && flowFilter === 'INCOME') return false;
    if (key === 'client' && flowFilter === 'EXPENSE') return false;
    return true;
}

// Resolvedores de id → nome. Obra, Centro de Custo e Plano de Contas guardam UUID na
// linha; o filtro de texto tem de comparar com o que o usuário lê na célula, não com o id.
export interface BankTxFilterResolvers {
    projectName: (id?: string | null) => string | null;
    costCenterName: (id?: string | null) => string | null;
    planoContasName: (id?: string | null) => string | null;
    organizationName: (id?: string | null) => string | null;
}

export function getBankTxFilterValue(tx: BankTransaction, key: string, r: BankTxFilterResolvers): unknown {
    switch (key) {
        case 'description':  return tx.description_normalized || tx.description_raw || '';
        case 'client':       return tx.direction === 'CREDIT' ? (tx.counterparty_name ?? '') : '';
        case 'creditor':     return tx.direction === 'DEBIT' ? (tx.counterparty_name ?? '') : '';
        case 'category':     return tx.category ?? '';
        case 'project':      return r.projectName(tx.project_id) ?? '';
        case 'costCenter':   return r.costCenterName(tx.cost_center_id) ?? '';
        case 'planoContas':  return r.planoContasName(tx.plano_de_contas_id) ?? '';
        case 'organization': return r.organizationName(tx.organization_id) ?? '';
        // transaction_date é 'YYYY-MM-DD' — compara como string com o <input type="date"> (FilterUtils).
        case 'date':         return tx.transaction_date ?? '';
        case 'amount':       return tx.amount ?? 0;
        case 'status':       return tx.status ?? '';
        case 'direction':    return tx.direction ?? '';
        default: return null;
    }
}

// Colunas da tabela de Extrato Bancário na aba Pendentes (visualização em linha).
// sortable:true só nas colunas que o campo de ordenação da toolbar (bankSortField) suporta.
export const PENDING_BANK_COLUMNS: ColumnConfig[] = [
    { key: 'counterparty', label: 'Contraparte',     sortable: true  },
    { key: 'category',     label: 'Categoria',       sortable: true  },
    { key: 'project',      label: 'Obra',            sortable: false },
    { key: 'costCenter',   label: 'Centro de Custo', sortable: false },
    { key: 'date',         label: 'Data',            sortable: true  },
    // Parcela de contrato que o movimento provavelmente paga ("Parcela 25 de 30 · 01 em
    // aberto"): a da sugestão-topo do motor — mesma célula da Central (CelulaSequencia.tsx).
    { key: 'sequencia',    label: 'Sequência sugerida', sortable: true },
    { key: 'amount',       label: 'Valor',           sortable: true  },
    { key: 'actions',      label: 'Ações',           sortable: false },
];

// Larguras padrão — arraste a borda direita do cabeçalho para ajustar; duplo clique restaura.
export const DEFAULT_PENDING_BANK_COL_WIDTHS: Record<string, number> = {
    counterparty: 160,
    category: 140,
    project: 140,
    costCenter: 159,
    date: 100,
    sequencia: 175,
    amount: 130,
    actions: 160,
};

// Header por coluna (ver STATEMENT_COLUMN_HEADERS acima) — 'actions' fica fora, é
// coluna estrutural fixa no fim. sortField ausente = sortable={false} (project/costCenter
// não têm campo de ordenação próprio nesta tabela, igual ao original).
export const PENDING_BANK_COLUMN_HEADERS: Record<string, { label: string; className: string; sortField?: BankSortField }> = {
    counterparty: { label: 'Contraparte',     sortField: 'counterparty', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    category:     { label: 'Categoria',       sortField: 'category',     className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    project:      { label: 'Obra',                                       className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    costCenter:   { label: 'Centro de Custo',                            className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    date:         { label: 'Data',            sortField: 'date',         className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
    sequencia:    { label: 'Sequência sugerida', sortField: 'sequencia', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    amount:       { label: 'Valor',           sortField: 'amount',       className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
};

// Classes específicas por coluna do <td> (a parte comum "px-6 {cellPad} border-r
// border-gray-100" é montada na renderização da linha, junto com o onClick de
// stopPropagation que só as colunas com <LazySelect> têm). Cor dinâmica de 'amount'
// fica dentro da célula (span), não aqui.
export const PENDING_BANK_TD_META: Record<string, { className: string; stopPropagation?: boolean }> = {
    counterparty: { className: '',                                                         stopPropagation: true },
    category:     { className: '',                                                         stopPropagation: true },
    project:      { className: '',                                                         stopPropagation: true },
    costCenter:   { className: '',                                                         stopPropagation: true },
    date:         { className: 'text-center text-sm font-normal text-gray-500 whitespace-nowrap' },
    // stopPropagation: o "usar a NN" não pode selecionar a linha junto.
    sequencia:    { className: 'whitespace-nowrap overflow-hidden', stopPropagation: true },
    amount:       { className: 'text-right text-sm font-medium whitespace-nowrap' },
};

// Colunas da tabela de Lançamentos Internos na aba Pendentes (visualização em linha).
// sortable:true só nas colunas que o campo de ordenação da toolbar (internalSortField) suporta.
export const PENDING_INTERNAL_COLUMNS: ColumnConfig[] = [
    { key: 'description',  label: 'Descrição',            sortable: true  },
    { key: 'client',       label: 'Cliente',              sortable: true  },
    { key: 'creditor',     label: 'Credor',               sortable: true  },
    { key: 'category',     label: 'Categoria',            sortable: true  },
    { key: 'project',      label: 'Obra',                 sortable: false },
    { key: 'costCenter',   label: 'Centro de Custo',      sortable: false },
    { key: 'date',         label: 'Data',                 sortable: true  },
    { key: 'amount',       label: 'Valor',                sortable: true  },
    { key: 'actions',      label: 'Ações',                sortable: false },
];

export const DEFAULT_PENDING_INTERNAL_COL_WIDTHS: Record<string, number> = {
    description: 220,
    client: 130,
    creditor: 130,
    category: 140,
    project: 120,
    costCenter: 159,
    date: 100,
    amount: 130,
    actions: 160,
};

// Header por coluna — 'client'/'creditor' não levam sortField aqui porque a coluna
// ordena por um campo composto ('entity' → 'party', ver internalSortField no
// componente) tratado à parte na renderização do <thead>, não pelo mapeamento
// genérico das demais colunas.
export const PENDING_INTERNAL_COLUMN_HEADERS: Record<string, { label: string; className: string; sortField?: InternalSortField }> = {
    description: { label: 'Descrição',       sortField: 'description', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    client:      { label: 'Cliente',                                    className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    creditor:    { label: 'Credor',                                     className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    category:    { label: 'Categoria',       sortField: 'category',     className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    project:     { label: 'Obra',                                       className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    costCenter:  { label: 'Centro de Custo',                            className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    date:        { label: 'Data',            sortField: 'date',         className: 'px-6 py-2 border-r border-gray-100 text-center overflow-hidden' },
    amount:      { label: 'Valor',           sortField: 'amount',       className: 'px-6 py-2 border-r border-gray-100 text-right overflow-hidden' },
};

// Classes específicas por coluna do <td> — base comum "px-6 {cellPad} border-r
// border-gray-100" é montada na renderização da linha.
export const PENDING_INTERNAL_TD_CLASS: Record<string, string> = {
    description: '',
    client:      'text-sm font-normal text-gray-700 truncate max-w-[160px]',
    creditor:    'text-sm font-normal text-gray-700 truncate max-w-[160px]',
    category:    '',
    project:     'text-sm font-normal text-sky-700 truncate max-w-[110px]',
    costCenter:  'text-sm font-normal text-violet-700 truncate max-w-[130px]',
    date:        'text-center text-sm font-normal text-gray-500 whitespace-nowrap',
    amount:      'text-right text-sm font-medium text-gray-900 whitespace-nowrap',
};

// Larguras de coluna da tabela de Extrato — ajustáveis pelo usuário (arraste a borda
// direita do cabeçalho); persistidas em localStorage. Duplo clique restaura o padrão.
export const DEFAULT_STATEMENT_COL_WIDTHS: Record<string, number> = {
    description: 260,
    client: 160,
    creditor: 160,
    category: 160,
    project: 160,
    costCenter: 179,
    planoContas: 179,
    organization: 160,
    date: 110,
    amount: 130,
    status: 150,
    actions: 90,
};

// Conteúdo de cada <td> da tabela de Extrato (aba "Extrato Bancário"), por coluna —
// extraído para função pura para que o <tbody> possa mapear
// `tableColumns.orderedVisibleColumns` (ordem arrastável) em vez de repetir um
// bloco condicional fixo por coluna. `ctx` reúne o que a célula precisa e que só
// existe dentro do componente (opções de <select>, handlers, resolução de nome).
export interface StatementRowCtx {
    cpRegistered: boolean;
    /** Cadastros com id/documento — alimentam os drawers de Cliente e Credor. */
    clienteRegistros: ClientOption[];
    credorRegistros: SupplierOption[];
    /** Cadastros com código/grupo/org — alimentam os drawers de Centro de Custo e Plano de Contas. */
    costCenterRegistros: CostCenterOption[];
    planoContasRegistros: PlanoContasOption[];
    categoryOptions: LazyOption[];
    projectOptions: LazyOption[];
    projectName: (id?: string | null) => string | null;
    costCenterName: (id?: string | null) => string | null;
    planoContasName: (id?: string | null) => string | null;
    organizationName: (id?: string | null) => string | null;
    /** Organizações para onde o lançamento pode ir (as que a conta atende e o usuário grava). */
    organizationOptions: LazyOption[];
    /** Por que a organização desta linha não pode mudar; `null` = pode. */
    motivoOrganizacaoTravada: (tx: BankTransaction) => string | null;
    onUpdateOrganization: (id: string, orgId: string) => void;
    onUpdateCounterparty: (id: string, v: string) => void;
    onUpdateCategory: (id: string, v: string) => void;
    onUpdateProject: (id: string, v: string) => void;
    onUpdateCostCenter: (id: string, v: string) => void;
    onUpdatePlanoContas: (id: string, v: string) => void;
    onRegisterEntity: (tx: BankTransaction) => void;
    onRejectRule: (id: string) => void;
    onConfirmMatch: (bankTxId: string, internalTxId?: string) => void;
}

export function renderStatementCell(key: string, tx: BankTransaction, ctx: StatementRowCtx): React.ReactNode {
    switch (key) {
        case 'description':
            return (
                <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${tx.direction === 'DEBIT' ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-600'}`}>
                        {tx.direction === 'DEBIT' ? <ArrowRightLeft className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </div>
                    <p className="truncate" title={tx.description_normalized || tx.description_raw}>{tx.description_normalized || tx.description_raw}</p>
                </div>
            );
        case 'client':
            return tx.direction === 'CREDIT' ? (
                <div className="flex items-center gap-1.5 min-w-0">
                    <div className="flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                        <CelulaCliente tx={tx} registros={ctx.clienteRegistros} onChange={v => ctx.onUpdateCounterparty(tx.id, v)} />
                    </div>
                    {!ctx.cpRegistered && (
                        <button
                            onClick={() => ctx.onRegisterEntity(tx)}
                            className="p-1 pointer-coarse:p-[9px] text-blue-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all shrink-0"
                            title="Cadastrar cliente a partir do extrato"
                        >
                            <UserPlus className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>
            ) : (
                <span className="text-gray-300">—</span>
            );
        case 'creditor':
            return tx.direction === 'DEBIT' ? (
                <div className="flex items-center gap-1.5 min-w-0">
                    <div className="flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                        <CelulaCredor tx={tx} registros={ctx.credorRegistros} onChange={v => ctx.onUpdateCounterparty(tx.id, v)} />
                    </div>
                    {!ctx.cpRegistered && (
                        <button
                            onClick={() => ctx.onRegisterEntity(tx)}
                            className="p-1 pointer-coarse:p-[9px] text-blue-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all shrink-0"
                            title="Cadastrar credor a partir do extrato"
                        >
                            <UserPlus className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>
            ) : (
                <span className="text-gray-300">—</span>
            );
        case 'category':
            return (
                <LazySelect
                    value={tx.category || ''}
                    currentLabel={tx.category || ''}
                    onChange={(v) => ctx.onUpdateCategory(tx.id, v)}
                    options={ctx.categoryOptions}
                    placeholder="Categoria"
                    className={`text-sm font-normal px-2 py-1 rounded border transition-all appearance-none cursor-pointer ${tx.category ? 'text-gray-900 bg-gray-50 border-gray-100' : 'text-gray-400 bg-white border-dashed border-gray-200'}`}
                />
            );
        case 'project':
            return (
                <LazySelect
                    value={tx.project_id || ''}
                    currentLabel={ctx.projectName(tx.project_id) || (tx.project_id ? ROTULO_OUTRA_ORG : '')}
                    title={tx.project_id && !ctx.projectName(tx.project_id) ? `Obra de outra organização (${tx.project_id})` : undefined}
                    onChange={(v) => ctx.onUpdateProject(tx.id, v)}
                    options={ctx.projectOptions}
                    placeholder="Obra"
                    className={`text-sm font-normal px-2 py-1 rounded border transition-all appearance-none cursor-pointer ${tx.project_id ? 'text-gray-900 bg-blue-50 border-blue-100' : 'text-gray-400 bg-white border-dashed border-gray-200'}`}
                />
            );
        case 'costCenter':
            return (
                <div className="min-w-0" onClick={e => e.stopPropagation()}>
                    <CelulaCentroCusto tx={tx} registros={ctx.costCenterRegistros} nome={ctx.costCenterName(tx.cost_center_id)} onChange={v => ctx.onUpdateCostCenter(tx.id, v)} />
                </div>
            );
        case 'planoContas':
            return (
                <div className="min-w-0" onClick={e => e.stopPropagation()}>
                    <CelulaPlanoContas tx={tx} registros={ctx.planoContasRegistros} nome={ctx.planoContasName(tx.plano_de_contas_id)} onChange={v => ctx.onUpdatePlanoContas(tx.id, v)} />
                </div>
            );
        case 'organization': {
            const nome = ctx.organizationName(tx.organization_id);
            const motivo = ctx.motivoOrganizacaoTravada(tx);
            // Travada: o valor continua legível (nunca cinza-claro) e o `title` diz o porquê.
            if (motivo) return <span className="block truncate text-gray-700" title={`${nome ?? ''}${nome ? ' — ' : ''}${motivo}`}>{nome ?? '—'}</span>;
            return (
                <LazySelect
                    value={tx.organization_id || ''}
                    currentLabel={nome || ''}
                    onChange={(v) => { if (v && v !== tx.organization_id) ctx.onUpdateOrganization(tx.id, v); }}
                    options={ctx.organizationOptions}
                    placeholder="Organização"
                    className="text-sm font-normal px-2 py-1 rounded border transition-all appearance-none cursor-pointer text-gray-900 bg-blue-50 border-blue-100"
                />
            );
        }
        case 'date':
            return formatDateBR(tx.transaction_date);
        case 'amount':
            return (
                <span className={tx.direction === 'DEBIT' ? 'text-red-600' : 'text-emerald-600'}>
                    {tx.direction === 'DEBIT' ? '-' : '+'} {formatMoney(tx.amount)}
                </span>
            );
        case 'status':
            return tx.status === 'RULE_APPLIED' ? (
                <div className="flex items-center justify-center gap-1.5">
                    <button
                        onClick={() => ctx.onRejectRule(tx.id)}
                        className="text-xs font-semibold text-gray-500 bg-gray-50 border border-gray-100 hover:bg-red-50 hover:text-red-600 hover:border-red-100 px-2 py-1 rounded-lg transition-all"
                        title="Rejeitar Automático"
                    >
                        <X className="w-3 h-3" />
                    </button>
                    <button
                        onClick={() => ctx.onConfirmMatch(tx.id)}
                        className="text-xs font-semibold text-white bg-purple-600 px-3 py-1 rounded-lg hover:bg-purple-700 transition-all"
                    >
                        Aceitar
                    </button>
                </div>
            ) : (
                <span className={`text-sm font-normal ${STATEMENT_STATUS_COLORS[tx.status] || 'text-gray-600'}`}>
                    {STATEMENT_STATUS_LABELS[tx.status] || tx.status}
                </span>
            );
        default:
            return null;
    }
}

// Conteúdo de cada <td> da tabela de Pendentes › Extrato Bancário, por coluna —
// mesmo motivo de renderStatementCell acima.
export interface PendingBankRowCtx {
    clienteRegistros: ClientOption[];
    credorRegistros: SupplierOption[];
    costCenterRegistros: CostCenterOption[];
    categoryOptions: LazyOption[];
    projectOptions: LazyOption[];
    projectName: (id?: string | null) => string | null;
    costCenterName: (id?: string | null) => string | null;
    onUpdateCounterparty: (id: string, v: string) => void;
    onUpdateCategory: (id: string, v: string) => void;
    onUpdateProject: (id: string, v: string) => void;
    onUpdateCostCenter: (id: string, v: string) => void;
    /** Posição, na série do contrato, da parcela que a sugestão-topo aponta; undefined = sem sugestão de parcela. */
    posicaoNaSerie: (tx: BankTransaction) => PosicaoNaSerie | undefined;
    /** "usar a NN": conciliar com a parcela aberta mais antiga (mesmo valor), após confirmar. */
    onUsarMaisAntiga: (tx: BankTransaction, antiga: NonNullable<PosicaoNaSerie['maisAntigaAberta']>) => void;
}

export function renderPendingBankCell(key: string, tx: BankTransaction, ctx: PendingBankRowCtx): React.ReactNode {
    switch (key) {
        case 'counterparty':
            return (
                <div className="min-w-0" onClick={e => e.stopPropagation()}>
                    {tx.direction === 'DEBIT'
                        ? <CelulaCredor tx={tx} registros={ctx.credorRegistros} onChange={v => ctx.onUpdateCounterparty(tx.id, v)} />
                        : <CelulaCliente tx={tx} registros={ctx.clienteRegistros} onChange={v => ctx.onUpdateCounterparty(tx.id, v)} />}
                </div>
            );
        case 'category':
            return (
                <LazySelect
                    value={tx.category || ''}
                    currentLabel={tx.category || ''}
                    onChange={(v) => ctx.onUpdateCategory(tx.id, v)}
                    options={ctx.categoryOptions}
                    placeholder="—"
                    className={`text-sm font-normal bg-transparent focus:outline-none cursor-pointer w-full ${tx.category ? 'text-gray-700' : 'text-gray-400'}`}
                />
            );
        case 'project':
            return (
                <LazySelect
                    value={tx.project_id || ''}
                    currentLabel={ctx.projectName(tx.project_id) || (tx.project_id ? ROTULO_OUTRA_ORG : '')}
                    title={tx.project_id && !ctx.projectName(tx.project_id) ? `Obra de outra organização (${tx.project_id})` : undefined}
                    onChange={(v) => ctx.onUpdateProject(tx.id, v)}
                    options={ctx.projectOptions}
                    placeholder="—"
                    className={`text-sm font-normal bg-transparent focus:outline-none cursor-pointer w-full ${tx.project_id ? 'text-gray-700' : 'text-gray-400'}`}
                />
            );
        case 'costCenter':
            return (
                <div className="min-w-0" onClick={e => e.stopPropagation()}>
                    <CostCenterSelect
                        costCenters={ctx.costCenterRegistros}
                        value={tx.cost_center_id || ''}
                        onChange={v => ctx.onUpdateCostCenter(tx.id, v)}
                        placeholder="—"
                        hoverCls="hover:bg-blue-50"
                        compact
                        fallbackLabel={tx.cost_center_id && !ctx.costCenterName(tx.cost_center_id) ? ROTULO_OUTRA_ORG : undefined}
                        triggerClassName={`text-sm font-normal bg-transparent cursor-pointer min-w-0 ${tx.cost_center_id ? 'text-gray-700' : 'text-gray-400'}`}
                    />
                </div>
            );
        case 'sequencia':
            return <CelulaSequencia p={ctx.posicaoNaSerie(tx)} onUsar={a => ctx.onUsarMaisAntiga(tx, a)} dica="(veja a Sugestão abaixo da linha)" vazio="Sem sugestão de parcela de contrato para este movimento" />;
        case 'date':
            return formatDateBR(tx.transaction_date);
        case 'amount':
            return (
                <span className={tx.direction === 'DEBIT' ? 'text-red-600' : 'text-emerald-600'}>
                    {tx.direction === 'DEBIT' ? '-' : '+'} {formatMoney(tx.amount)}
                </span>
            );
        default:
            return null;
    }
}

// Conteúdo de cada <td> da tabela de Pendentes › Lançamentos Internos, por coluna —
// mesmo motivo de renderStatementCell acima.
export interface PendingInternalRowCtx {
    getSourceMeta: (ss?: string) => { label: string; color: string } | null;
    getOriginLink: (tx: InternalTransaction) => { view: string; ref: string } | null;
    goToOrigin: (tx: InternalTransaction) => void;
    txCode: (tx: InternalTransaction) => string | null;
    displayTitle: (tx: InternalTransaction) => string;
    displayPartyName: (tx: InternalTransaction) => string | null;
    displayDate: (tx: InternalTransaction) => string;
    projectName: (id?: string | null) => string | null;
    costCenterName: (id?: string | null) => string | null;
    categoryOptions: LazyOption[];
    onUpdateCategory: (id: string, v: string) => void;
}

/**
 * Valor de um lançamento na conciliação: o que o banco deve creditar
 * (`valor_esperado` — líquido quando o cliente retém tributo). Quando difere do
 * bruto, o bruto aparece embaixo, atenuado, para não parecer erro de valor.
 */
export function ValorParaConciliar({ tx }: { tx: Pick<InternalTransaction, 'amount' | 'valor_esperado'> }) {
    const esperado = valorParaConciliar(tx);
    if (Math.abs(esperado - tx.amount) < 0.005) return <>{formatMoney(tx.amount)}</>;
    return (
        <span className="inline-flex flex-col items-end leading-tight" title="Líquido: o cliente retém tributos na fonte">
            <span>{formatMoney(esperado)}</span>
            <span className="text-xs font-normal text-gray-400">bruto {formatMoney(tx.amount)}</span>
        </span>
    );
}

export function renderPendingInternalCell(key: string, tx: InternalTransaction, ctx: PendingInternalRowCtx): React.ReactNode {
    switch (key) {
        case 'description': {
            const originMeta = ctx.getSourceMeta(tx.source_system);
            const originLink = ctx.getOriginLink(tx);
            const originTextColor = originMeta?.color.split(' ').find(c => c.startsWith('text-')) ?? 'text-gray-600';
            // Contrato: a descrição já começa pelo nº do contrato, então o rótulo ("Contrato
            // Recorrente" etc.) não acrescenta nada e só alonga a linha (pedido de 26/11/2026).
            // Fica só o ícone que abre o contrato; o nome da origem vai no title.
            const soIcone = !!originLink && ehLancamentoDeContrato(tx);
            return (
                <div className="flex items-center gap-2 min-w-0">
                    <p className="text-sm font-normal text-gray-900 truncate" title={ctx.displayTitle(tx)}>
                        {ctx.displayTitle(tx)}
                    </p>
                    {ctx.txCode(tx) && (
                        <span title="Código de origem" className="shrink-0 text-xs font-normal text-gray-400">
                            Nº {ctx.txCode(tx)}
                        </span>
                    )}
                    {originMeta && (
                        originLink ? (
                            <button
                                onClick={() => ctx.goToOrigin(tx)}
                                title={`Abrir em ${originMeta.label}`}
                                aria-label={`Abrir em ${originMeta.label}`}
                                className={`shrink-0 flex items-center gap-1 text-xs font-normal hover:underline cursor-pointer ${originTextColor}`}
                            >
                                {!soIcone && originMeta.label}
                                <ExternalLink className="w-3 h-3" />
                            </button>
                        ) : (
                            <span className={`shrink-0 text-xs font-normal ${originTextColor}`}>{originMeta.label}</span>
                        )
                    )}
                </div>
            );
        }
        case 'client':
            return tx.party_type === 'CLIENT' || tx.direction === 'CREDIT'
                ? (ctx.displayPartyName(tx) || ctx.getSourceMeta(tx.source_system)?.label || <span className="text-gray-300">—</span>)
                : <span className="text-gray-300">—</span>;
        case 'creditor':
            return !(tx.party_type === 'CLIENT' || tx.direction === 'CREDIT')
                ? (ctx.displayPartyName(tx) || ctx.getSourceMeta(tx.source_system)?.label || <span className="text-gray-300">—</span>)
                : <span className="text-gray-300">—</span>;
        case 'category':
            return (
                <LazySelect
                    value={tx.category || ''}
                    currentLabel={tx.category || ''}
                    onChange={(v) => ctx.onUpdateCategory(tx.id, v)}
                    options={ctx.categoryOptions}
                    placeholder="—"
                    className={`text-sm font-normal bg-transparent focus:outline-none cursor-pointer w-full ${tx.category ? 'text-gray-700' : 'text-gray-400'}`}
                />
            );
        case 'project':
            return ctx.projectName(tx.project_id) || <span className="text-gray-300">—</span>;
        case 'costCenter':
            return ctx.costCenterName(tx.cost_center_id) || <span className="text-gray-300">—</span>;
        case 'date':
            return formatDateBR(ctx.displayDate(tx));
        case 'amount':
            return <ValorParaConciliar tx={tx} />;
        default:
            return null;
    }
}
