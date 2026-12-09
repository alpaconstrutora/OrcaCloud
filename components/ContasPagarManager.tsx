import { useApagarAviso } from '../hooks/useApagarAviso';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertCircle, CalendarClock, Check,
    Clock, ExternalLink, FileDown, FileText, Loader2, RefreshCw,
    Search, X, DollarSign, AlertTriangle, MoveHorizontal, Layers, Plus,
} from 'lucide-react';
import PagamentoAvulsoSheet from './financeiro/PagamentoAvulsoSheet';
import { invoiceService } from '../services/invoiceService';
import { payableService, payableParty } from '../services/payableService';
import { darfService } from '../services/darfService';
import { colapsarDarfs, linhaContemId, soOsDeContasAPagar } from '../utils/darf';
import { exportService } from '../services/exportService';
import { Invoice, Payable, type Darf } from '../types/financial';
import type { Organization } from '../types';
import ContasPagarParcelas, { origemLabel as payableOrigemLabel, STATUS_PT as PAYABLE_STATUS_PT } from './ContasPagarParcelas';
import { situacaoDoTitulo } from '../utils/situacaoAprovacaoTitulo';
import { hojeLocal } from '../utils/baixaRecebivel';

/** Rótulo da exportação = o MESMO da coluna Status (Aguardando aprovação / Liberado para pagamento / Bloqueado…). */
const rotuloDaSituacao = (p: Payable): string => {
    const chave = situacaoDoTitulo(p, hojeLocal()).chave;
    return PAYABLE_STATUS_PT[chave] ?? chave;
};
import FechamentoCentroCusto, { type LinhaFechamento } from './financeiro/FechamentoCentroCusto';
import type { CostCenterClosing } from '../services/costCenterClosingService';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { FilterFieldConfig, useAdvancedFilters, AdvancedFilterPanel, applyFilterRules, distinctOptions } from './ui/FilterUtils';
import { Money, formatMoney, formatDateBR } from './ui/Format';
import { KpiCard } from './ui/KpiCard';
import ActionIconButton from './ui/ActionIconButton';
import { useOrgContext, useOrgWriteTarget } from '../hooks/useOrgContext';
import { useStore } from '../store/useStore';
import { agruparLinhas, chavePorMes, chavePorNome, entradasDaPagina, linhasDaTela, type ChaveDeGrupo, type EntradaDaTela, MESES } from '../utils/agruparLinhas';
import { useAgrupamento } from '../hooks/useAgrupamento';
import { AgruparControles, LinhaDeGrupo } from './ui/Agrupamento';

type InvoiceRow = Invoice & { supplierName?: string; supplierOrganizationId?: string; organizationId?: string };

type StatusFilter = 'all' | 'pending' | 'approved' | 'paid' | 'rejected' | 'overdue';

const STATUS_PT: Record<string, string> = {
    pending: 'Pendente',
    approved: 'Aprovado',
    rejected: 'Rejeitado',
    paid: 'Pago',
};

const CONTAS_COLUMNS: ColumnConfig[] = [
    { key: 'supplier', label: 'Fornecedor / Documento', sortable: true },
    { key: 'origem', label: 'Origem', sortable: true },
    { key: 'valor', label: 'Valor', sortable: true },
    { key: 'vencimento', label: 'Vencimento', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
];

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX (mesmo padrão de ClientList.tsx).
const CONTAS_COLUMN_HEADERS: Record<string, { label: string; sortable?: boolean; className: string }> = {
    supplier: { label: 'Fornecedor / Documento', className: 'text-left px-6 py-2 border-r border-gray-100 overflow-hidden' },
    origem: { label: 'Origem', className: 'text-left px-6 py-2 border-r border-gray-100 overflow-hidden' },
    valor: { label: 'Valor', className: 'text-right px-6 py-2 border-r border-gray-100 overflow-hidden' },
    vencimento: { label: 'Vencimento', className: 'text-center px-6 py-2 border-r border-gray-100 overflow-hidden' },
    status: { label: 'Status', className: 'text-center px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// Larguras padrão de coluna — redimensionável via useResizableColumns (§6.1).
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    supplier: 260, origem: 120, valor: 140, vencimento: 150, status: 140, actions: 220,
};

// F6.2 (piloto do Filtro Avançado — ver PLANO_MODULO_TABELAS.md). Complementa os
// chips rápidos/campos de período já existentes, não os substitui.
// Guia §5.5: Fornecedor é lista com busca (valores distintos das linhas BASE —
// `invoices`, antes de chips/busca); Status compara o status EFETIVO que o
// StatusBadge mostra — pendente/aprovado vencido aparece "Atrasado", então
// "É Pendente" não pode trazê-lo. Options derivadas do STATUS_PT + Atrasado.
function buildAdvancedFilterFields(invoices: InvoiceRow[]): FilterFieldConfig[] {
    return [
        { key: 'supplier', label: 'Fornecedor', type: 'text', options: distinctOptions(invoices, inv => getAdvancedFilterValue(inv, 'supplier')) },
        { key: 'origem', label: 'Origem', type: 'select', options: [{ value: 'Boleto', label: 'Boleto' }, { value: 'Manual', label: 'Manual' }] },
        { key: 'status', label: 'Status', type: 'select', options: [
            ...Object.entries(STATUS_PT).map(([value, label]) => ({ value, label })),
            { value: 'overdue', label: 'Atrasado' },
        ] },
        { key: 'valor', label: 'Valor', type: 'number' },
        { key: 'vencimento', label: 'Vencimento', type: 'date' },
    ];
}

function getAdvancedFilterValue(inv: InvoiceRow, key: string): unknown {
    switch (key) {
        case 'supplier': return inv.supplierName ?? '';
        case 'origem': return (inv.notes ?? '').includes('[boleto:') ? 'Boleto' : 'Manual';
        // Mesmo critério do StatusBadge: vencido (e não pago/rejeitado) = 'overdue'.
        case 'status': return isOverdue(inv) ? 'overdue' : inv.status;
        case 'valor': return inv.amount ?? null;
        case 'vencimento': return inv.dueDate ?? null;
        default: return null;
    }
}

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

function isOverdue(inv: InvoiceRow) {
    if (!inv.dueDate) return false;
    if (['paid', 'rejected'].includes(inv.status)) return false;
    return new Date(inv.dueDate + 'T00:00:00') < today();
}

// "Agrupar" da visão Notas — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra
// (status efetivo: vencido e não pago aparece "Atrasado", como no StatusBadge).
type CampoAgruparNotas = 'fornecedor' | 'origem' | 'vencimento' | 'status';
const OPCOES_AGRUPAR_NOTAS: { value: CampoAgruparNotas; label: string }[] = [
    { value: 'fornecedor', label: 'Fornecedor' },
    { value: 'origem', label: 'Origem' },
    { value: 'vencimento', label: 'Vencimento (mês)' },
    { value: 'status', label: 'Status' },
];
const SEM_GRUPO_NOTAS: Record<CampoAgruparNotas, string> = { fornecedor: 'Sem fornecedor', origem: 'Sem origem', vencimento: 'Sem vencimento', status: 'Sem status' };
const ORDEM_STATUS_NOTAS = ['pending', 'approved', 'overdue', 'paid', 'rejected'];
function chaveDoGrupoNotas(campo: CampoAgruparNotas, inv: InvoiceRow): ChaveDeGrupo {
    switch (campo) {
        case 'fornecedor': return chavePorNome(inv.supplierName);
        case 'origem': return chavePorNome((inv.notes ?? '').includes('[boleto:') ? 'Boleto' : 'Manual');
        case 'vencimento': return chavePorMes(inv.dueDate);
        case 'status': return isOverdue(inv) ? { key: 'overdue', label: 'Atrasado' } : { key: inv.status, label: STATUS_PT[inv.status] ?? inv.status };
    }
}

// Padrão guia seção 8 — texto simples, sem pílula
function StatusBadge({ inv }: { inv: InvoiceRow }) {
    if (isOverdue(inv)) {
        return <span className="text-sm font-normal text-red-600">Atrasado</span>;
    }
    const colors: Record<string, string> = {
        paid: 'text-green-700',
        approved: 'text-blue-700',
        pending: 'text-yellow-700',
        rejected: 'text-gray-500',
    };
    return (
        <span className={`text-sm font-normal ${colors[inv.status] ?? 'text-gray-500'}`}>
            {STATUS_PT[inv.status] ?? inv.status}
        </span>
    );
}

// Conteúdo de cada célula por coluna — extraído para função pura para que o corpo
// da tabela possa mapear `tableColumns.orderedVisibleColumns` (ordem arrastável)
// em vez de repetir um bloco condicional fixo por coluna. Alinhamento/cor que
// antes viviam na classe da célula (text-right/text-center, cor condicional de
// vencimento) foram movidos para dentro do conteúdo — a célula usa classe base comum.
//
// ⚠️ Este comentário evita escrever a tag de célula literal de propósito: dentro
// de comentário ela deixa o parser do check-ui-standard.sh aberto, e ele passa a
// acusar falso positivo de §7 em todo `font-bold` abaixo (o <h1> do §20 e o <h3>
// do empty state, §12) — era o que acontecia aqui até 15/08/2026.
function renderContaCell(key: string, inv: InvoiceRow, fromBoleto: boolean, overdue: boolean, dueDate: Date | null): React.ReactNode {
    switch (key) {
        case 'supplier':
            return (
                <>
                    <p className="text-sm font-normal text-gray-700 truncate max-w-xs">{inv.supplierName ?? '—'}</p>
                    <p className="text-xs text-gray-400 truncate max-w-xs">{inv.fileName}</p>
                </>
            );
        case 'origem':
            return (
                <span className={`text-sm font-normal ${fromBoleto ? 'text-indigo-700' : 'text-gray-500'}`}>
                    {fromBoleto ? 'Boleto' : 'Manual'}
                </span>
            );
        case 'valor':
            return (
                <div className="text-right text-sm font-medium text-gray-800">
                    <Money value={inv.amount} />
                </div>
            );
        case 'vencimento':
            return (
                <div className={`text-center text-sm font-normal ${overdue ? 'text-red-600' : 'text-gray-600'}`}>
                    {formatDateBR(inv.dueDate)}
                    {overdue && dueDate && (
                        <div className="text-xs text-red-500">
                            {Math.floor((today().getTime() - dueDate.getTime()) / 86400000)}d atraso
                        </div>
                    )}
                </div>
            );
        case 'status':
            return (
                <div className="text-center">
                    <StatusBadge inv={inv} />
                </div>
            );
        default:
            return null;
    }
}

interface Props {
    /** Só para resolver o nome da org no cabeçalho do PDF — não há seletor nesta tela. */
    organizations?: Organization[];
    /* `tabsSlot` removido em 2026-08-15: só o ProjectFinancialManager o passava,
       quando esta tela era aba dele. Agora é rota própria (AppRouter
       'contas-a-pagar'), simétrica a Contas a Receber. A navegação interna
       (Parcelas / Notas fiscais / Fechamento por CC) é o controle segmentado
       desta própria tela. */
}

/**
 * A tela olha dois conjuntos de dados diferentes, não dois filtros do mesmo:
 * - `parcelas`: títulos a pagar (vw_payables) — parcelas de Pedidos de Compra e
 *   de Contratos de Suprimentos. É a visão principal do Contas a Pagar.
 * - `notas`: notas fiscais anexadas ao pedido (tabela `invoices`), que é tudo
 *   que esta tela mostrava antes de 2026-07-29. Conferência de NF, não título.
 * - `fechamento`: os MESMOS títulos de `parcelas`, consolidados por Centro de
 *   Custo dentro de uma competência, com a ação de fechar/travar o mês. Não
 *   carrega nada a mais — reaproveita `payables`.
 * Por serem escopos (§5.3), o seletor mora na barra de botões, não na busca.
 */
type Visao = 'parcelas' | 'notas' | 'fechamento';

const VISAO_HEADERS: Record<Visao, { titulo: string; subtitulo: string }> = {
    parcelas: {
        titulo: 'Contas a Pagar',
        subtitulo: 'Parcelas de pedidos de compra e contratos de suprimentos.',
    },
    notas: {
        titulo: 'Notas Fiscais',
        subtitulo: 'Notas e boletos anexados aos pedidos, aprovados para pagamento.',
    },
    fechamento: {
        titulo: 'Fechamento por Centro de Custo',
        subtitulo: 'Consolidado da competência por centro de custo, com fechamento e trava do mês.',
    },
};

const VISAO_LABELS: Record<Visao, string> = {
    parcelas: 'Parcelas',
    notas: 'Notas fiscais',
    fechamento: 'Fechamento por CC',
};

export default function ContasPagarManager({ organizations }: Props) {
    const [visao, setVisao] = usePersistedState<Visao>('contasPagarManager:visao', 'parcelas');
    // Âncora do Shift+clique da visão Notas (§10.1) — aqui em cima porque o
    // "Agrupar" a zera quando as linhas mudam de lugar.
    const [lastCheckedIndex, setLastCheckedIndex] = useState<number | null>(null);
    const zerarAncora = useCallback(() => setLastCheckedIndex(null), []);
    const agrupamento = useAgrupamento<CampoAgruparNotas>('contasPagarManager:notas:groupBy', zerarAncora);
    const [payables, setPayables] = useState<Payable[]>([]);
    // DARFs (Tributos a Pagar › DARFs): os tributos de um DARF viram UMA linha
    // na tabela de parcelas (`colapsarDarfs`). `payables` continua cru, porque o
    // Fechamento por CC é contábil e lê os tributos um a um.
    // Tributo só entra nas parcelas com o DARF fechado — enviado para aprovação
    // (pedido de 09/11/2026); FGTS segue avulso. `soOsDeContasAPagar` corta o resto.
    const [darfs, setDarfs] = useState<Darf[]>([]);
    /** Recorte vindo da gaveta "Sem classificação" da Controladoria (ver o efeito do viewFocus). */
    const [recorte, setRecorte] = useState<string[] | null>(null);
    const todasAsLinhas = useMemo(() => colapsarDarfs(soOsDeContasAPagar(payables, darfs), darfs), [payables, darfs]);
    const linhas = useMemo(
        () => (recorte ? todasAsLinhas.filter(l => recorte.some(id => linhaContemId(l, id))) : todasAsLinhas),
        [todasAsLinhas, recorte],
    );
    // Conta TÍTULOS, não linhas: os tributos de um DARF aparecem numa linha só.
    const achadosNoRecorte = useMemo(
        () => (recorte ? recorte.filter(id => todasAsLinhas.some(l => linhaContemId(l, id))).length : 0),
        [todasAsLinhas, recorte],
    );
    // Recorte de PARCELAS após busca/status/período — reportado pelo filho, para
    // o export (abaixo) sair igual ao que a tabela mostra, não a lista inteira.
    const [payablesVisible, setPayablesVisible] = useState<Payable[]>([]);
    // Consolidado e fechamento vigente reportados pela visão de Fechamento —
    // o pai precisa deles para os KPIs (que vêm ANTES da tabela, §1) e para o
    // export sair igual ao que a tela mostra.
    const [consolidado, setConsolidado] = useState<LinhaFechamento[]>([]);
    const [fechamento, setFechamento] = useState<CostCenterClosing | null>(null);
    const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [marcandoPago, setMarcandoPago] = useState<string | null>(null);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [bulkLoading, setBulkLoading] = useState(false);

    // F2: filtros sobrevivem a navegação/reload (mesmo padrão de useTableColumns).
    const [search, setSearch] = usePersistedState('contasPagarManagerFilters:search', '');
    const [statusFilter, setStatusFilter] = usePersistedState<StatusFilter>('contasPagarManagerFilters:status', 'all');
    const [vencDe, setVencDe] = usePersistedState('contasPagarManagerFilters:vencDe', '');
    const [vencAte, setVencAte] = usePersistedState('contasPagarManagerFilters:vencAte', '');
    // Ano e Mês do vencimento — independentes ENTRE SI (15/10/2026, mesmo recurso de
    // Boletos a Pagar): só o ano = o ano inteiro; só o mês = aquele mês em todos os anos;
    // os dois = aquele mês daquele ano. Somam-se ao período (não substituem).
    const [vencAno, setVencAno] = usePersistedState('contasPagarManagerFilters:vencAno', '');
    const [vencMes, setVencMes] = usePersistedState('contasPagarManagerFilters:vencMes', '');
    // Ocultar o que vence depois de hoje (09/11/2026). Soma-se ao período e ao
    // Ano/Mês; o que não tem vencimento continua aparecendo.
    const [ocultarFuturos, setOcultarFuturos] = usePersistedState('contasPagarManagerFilters:ocultarFuturos', false);
    // Competência ('YYYY-MM') do Fechamento por CC = Ano + Mês escolhidos. Não há mais
    // seletor de competência próprio: Ano/Mês já dizem qual mês é (18/10/2026).
    const competencia = vencAno && vencMes ? `${vencAno}-${vencMes}` : '';
    const tableColumns = useTableColumns(CONTAS_COLUMNS, 'contasPagarManagerColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'contasPagarManagerColWidths');
    // Largura total = soma exata das colunas visíveis + checkbox fixo de 40px. NUNCA
    // w-full/100% junto com table-layout:fixed (§6.1).
    const tableTotalWidth = 40
        + (['supplier', 'origem', 'valor', 'vencimento', 'status'] as const)
            .reduce((sum, key) => sum + (tableColumns.visibleColumns.includes(key) ? cols.getWidth(key) : 0), 0)
        + cols.getWidth('actions');
    const advancedFields = useMemo(() => buildAdvancedFilterFields(invoices), [invoices]);
    const advancedFilters = useAdvancedFilters(advancedFields, 'contasPagarManagerFilters:advanced');

    // Toast de Notificação — Seção 13 do guia
    const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    // Org vem do useOrgContext, NÃO de prop (REGRA #5: prop é o que se deforma no
    // caminho). AppRouter/App.tsx repassavam o `activeOrganizationId` CRU do store,
    // que fica `null` com uma EMPRESA selecionada no topo (o label do topo mostra o
    // nome da empresa, mas `activeOrganizationId` só é setado ao escolher
    // organização diretamente) — isso travava "Fechar competência" pedindo
    // organização mesmo com o seletor do topo mostrando algo escolhido.
    // `null` = "Todas as organizações": não bloqueia leitura — o service não filtra
    // e a RLS recorta.
    const { orgId: contextOrgId } = useOrgContext();
    const effectiveOrgId = contextOrgId ?? undefined;

    /* Pagamento avulso (plano 2026-10-17-contas-a-pagar-pagamento-avulso).
       Criar: a organização é a do topo; em "Todas", o modal pergunta (REGRA #5,
       modo 'single' — título é de UMA organização). Editar: a do próprio título. */
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();
    const [avulso, setAvulso] = useState<{ orgId: string; editId: string | null } | null>(null);

    async function novoPagamentoAvulso() {
        const target = await resolveWriteOrg('single');
        if (!target || target.kind !== 'org') return;
        setAvulso({ orgId: target.orgId, editId: null });
    }

    async function handleAvulsoSalvo(r: { ids: string[]; mensagem: string; aviso: string | null }) {
        setAvulso(null);
        notify(r.aviso ? `${r.mensagem} ${r.aviso}` : r.mensagem, r.aviso ? 'error' : 'success');
        // Recarrega (o título nasce/muda com colunas derivadas na view — obra,
        // status efetivo) e leva a tabela até ele pelo mesmo deep-link de sempre.
        await carregar(effectiveOrgId);
        if (r.ids[0]) setViewFocus({ ref: r.ids[0], source: 'CONTA_PAGAR' });
    }

    /**
     * Deep-link vindo de outro módulo (hoje: aba Financeiro do Portal do
     * Parceiro, "Ver em Contas a Pagar"). Mesmo padrão de `BoletoManager.tsx`.
     * A visão é `usePersistedState` e pode estar em Notas/Fechamento — sem
     * forçar `parcelas`, o alvo do link nem chega a ser renderizado.
     */
    const viewFocus = useStore(s => s.viewFocus);
    const setViewFocus = useStore(s => s.setViewFocus);
    const focusPayableId = viewFocus?.source === 'CONTA_PAGAR' ? viewFocus.ref : undefined;
    useEffect(() => {
        if (focusPayableId && visao !== 'parcelas') setVisao('parcelas');
    }, [focusPayableId, visao, setVisao]);

    // "Abrir os N títulos em Contas a Pagar" da gaveta "Sem classificação" da
    // Controladoria: chega como viewFocus RECORTE_SEM_CLASSIFICACAO com os ids
    // separados por vírgula. Recorte NÃO salvo (é a resposta àquele clique, mesmo
    // contrato do VENCIDOS_DO_CLIENTE de Contas a Receber); período e filtros salvos
    // saem do caminho, senão a lista chegaria vazia sem explicação.
    const recortePedido = viewFocus?.source === 'RECORTE_SEM_CLASSIFICACAO' ? viewFocus.ref : undefined;
    useEffect(() => {
        if (!recortePedido) return;
        setRecorte(recortePedido.split(',').filter(Boolean));
        handleClearPeriod();
        setVisao('parcelas');
        setViewFocus(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [recortePedido]);

    const handleFocusConsumed = React.useCallback((achou: boolean, limpouFiltros: boolean) => {
        setViewFocus(null);
        if (!achou) {
            notify('Título não encontrado no recorte carregado — confira a organização selecionada no topo.', 'error');
        } else if (limpouFiltros) {
            notify('Filtros de Contas a Pagar limpos para exibir o título.');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [setViewFocus]);

    const handleClearPeriod = React.useCallback(() => {
        setVencDe('');
        setVencAte('');
        // Ano/Mês também escondem parcelas: sem limpá-los o foco num título ficaria preso.
        setVencAno('');
        setVencMes('');
        // Título com vencimento futuro também fica escondido por este.
        setOcultarFuturos(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function carregar(orgId?: string) {
        setLoading(true);
        setError(null);
        try {
            // Fechamento lê a MESMA lista de parcelas (consolida no cliente),
            // então cai no mesmo ramo — não há consulta própria para ela.
            if (visao === 'parcelas' || visao === 'fechamento') {
                // orgId undefined = "Todas as Organizações": o service não filtra e a
                // RLS recorta o que o usuário pode ver (REGRA #5 — leitura não bloqueia).
                // Período NÃO vai como filtro de servidor: `due_date >= x` exclui
                // NULL por definição em SQL, e 489 dos ~1367 lançamentos DEBIT não
                // têm vencimento — eles desapareceriam sem aviso. A visão de notas
                // sempre filtrou data no cliente tolerando nulo
                // (`if (vencDe && inv.dueDate && ...)`); a de parcelas faz igual,
                // em ContasPagarParcelas.
                // DARF que não carregou só deixa os tributos soltos — não derruba a tela.
                const [data, ds] = await Promise.all([
                    payableService.list(orgId),
                    darfService.list(orgId ?? null).catch(err => { console.error('[ContasPagar] DARFs não carregados:', err); return [] as Darf[]; }),
                ]);
                setPayables(data);
                setDarfs(ds);
            } else {
                const data = await invoiceService.listAll(orgId);
                setInvoices(data);
            }
            setSelectedIds(new Set());
        } catch (e: any) {
            setError(e.message ?? 'Erro ao carregar contas a pagar');
        } finally {
            setLoading(false);
        }
    }

    // Sem vencDe/vencAte nas deps: o período é recorte de cliente nas três visões,
    // recarregar do servidor a cada mudança de data seria consulta jogada fora.
    // A dep é a FONTE de dados, não a visão: Parcelas e Fechamento leem a mesma
    // lista, e alternar entre elas não pode disparar consulta nova.
    const fonteDeDados = visao === 'notas' ? 'notas' : 'parcelas';
    useEffect(() => { carregar(effectiveOrgId); }, [effectiveOrgId, fonteDeDados]);

    /** Fechamento por CC pede um mês ('YYYY-MM', ou '' para limpar): grava em Ano/Mês. */
    function handleCompetenciaChange(value: string) {
        const [ano = '', mes = ''] = value.split('-');
        setVencAno(ano);
        setVencMes(mes);
    }
    function handleVencDeChange(value: string) { setVencDe(value); }
    function handleVencAteChange(value: string) { setVencAte(value); }
    function clearVencRange() { setVencDe(''); setVencAte(''); }
    // Anos com vencimento na FONTE da visão ativa (notas → invoices; parcelas e
    // fechamento → payables), mais recente primeiro. Antes só olhava `invoices`,
    // que nem é carregado fora da aba Notas: o seletor ficava vazio em Parcelas.
    // O ano já escolhido (persistido) entra na lista mesmo sem linha na fonte,
    // para o <select> nunca exibir um valor que não existe nas opções.
    const anosVencimento = useMemo(() => {
        const datas = visao === 'notas'
            ? invoices.map(i => i.dueDate)
            : payables.map(p => p.due_date);
        const anos = new Set(datas.map(d => (d ?? '').slice(0, 4)).filter(a => /^\d{4}$/.test(a)));
        if (vencAno) anos.add(vencAno);
        return [...anos].sort().reverse();
    }, [visao, invoices, payables, vencAno]);

    async function handleMarcarPago(inv: InvoiceRow) {
        setMarcandoPago(inv.id);
        try {
            await invoiceService.marcarPago(inv.id);
            setInvoices(prev => prev.map(i => i.id === inv.id ? { ...i, status: 'paid' } : i));
            notify('Conta marcada como paga.');
        } catch (e: any) {
            notify('Erro: ' + (e.message ?? 'Falha ao marcar como pago'), 'error');
        } finally {
            setMarcandoPago(null);
        }
    }

    const filtered = useMemo(() => {
        let result = invoices.filter(inv => {
            if (statusFilter === 'overdue') { if (!isOverdue(inv)) return false; }
            else if (statusFilter !== 'all') { if (inv.status !== statusFilter) return false; }
            if (vencDe && inv.dueDate && inv.dueDate < vencDe) return false;
            if (vencAte && inv.dueDate && inv.dueDate > vencAte) return false;
            if (vencAno && (inv.dueDate ?? '').slice(0, 4) !== vencAno) return false;
            if (vencMes && (inv.dueDate ?? '').slice(5, 7) !== vencMes) return false;
            if (ocultarFuturos && inv.dueDate && inv.dueDate.slice(0, 10) > hojeLocal()) return false;
            if (search) {
                const q = search.toLowerCase();
                const hit = (inv.supplierName ?? '').toLowerCase().includes(q)
                    || (inv.fileName ?? '').toLowerCase().includes(q)
                    || (inv.notes ?? '').toLowerCase().includes(q);
                if (!hit) return false;
            }
            return true;
        });

        result = applyFilterRules(result, advancedFilters.rules, advancedFields, getAdvancedFilterValue);

        // Ordenação
        if (tableColumns.sortColumn) {
            result.sort((a, b) => {
                let va: any, vb: any;
                switch (tableColumns.sortColumn) {
                    case 'supplier':
                        va = (a.supplierName ?? '').toLowerCase();
                        vb = (b.supplierName ?? '').toLowerCase();
                        break;
                    case 'origem':
                        va = ((a.notes ?? '').includes('[boleto:') ? 'Boleto' : 'Manual');
                        vb = ((b.notes ?? '').includes('[boleto:') ? 'Boleto' : 'Manual');
                        break;
                    case 'valor':
                        va = a.amount ?? 0;
                        vb = b.amount ?? 0;
                        break;
                    case 'vencimento':
                        va = a.dueDate ?? '';
                        vb = b.dueDate ?? '';
                        break;
                    case 'status':
                        va = a.status;
                        vb = b.status;
                        break;
                    default:
                        return 0;
                }
                if (va < vb) return tableColumns.sortDirection === 'asc' ? -1 : 1;
                if (va > vb) return tableColumns.sortDirection === 'asc' ? 1 : -1;
                return 0;
            });
        }
        return result;
    }, [invoices, statusFilter, vencDe, vencAte, vencAno, vencMes, ocultarFuturos, search, advancedFilters.rules, advancedFields, tableColumns.sortColumn, tableColumns.sortDirection]);

    const { campo: groupBy, agrupando, recolhidos } = agrupamento;
    const grupos = useMemo(() => (groupBy === 'none' ? [] : agruparLinhas(filtered, {
        chave: inv => chaveDoGrupoNotas(groupBy, inv),
        semRotulo: SEM_GRUPO_NOTAS[groupBy],
        valor: inv => inv.amount,
        ordem: groupBy === 'status' ? ORDEM_STATUS_NOTAS : groupBy === 'vencimento' ? 'chave' : 'aparicao',
        direcao: agrupamento.direcao,
    })), [filtered, groupBy, agrupamento.direcao]);
    /** Linhas na ordem da tela, sem os grupos recolhidos — base do "selecionar todos" e do Shift+clique. */
    const linhasNaTela = useMemo(() => (agrupando ? linhasDaTela(grupos, recolhidos) : filtered), [agrupando, grupos, recolhidos, filtered]);
    const entradas: EntradaDaTela<InvoiceRow>[] = useMemo(
        () => (agrupando ? entradasDaPagina(grupos, recolhidos) : filtered.map((item, indice) => ({ tipo: 'linha' as const, item, indice }))),
        [agrupando, grupos, recolhidos, filtered],
    );
    /** Células de uma linha: checkbox + colunas de dado + espaçador + Ações (fixa nesta tabela). */
    const colunasDaLinha = 1 + tableColumns.orderedVisibleColumns.length + 1 + 1;

    /** Só linhas ainda pagáveis (não pagas/rejeitadas) podem entrar em ação em massa. */
    const isSelectable = (inv: InvoiceRow) => !['paid', 'rejected'].includes(inv.status);
    /** Pagáveis NA TELA (sem os grupos recolhidos) — base do "selecionar todos". */
    const selectableVisible = useMemo(() => linhasNaTela.filter(isSelectable), [linhasNaTela]);
    // Interseção da seleção com o recorte+pagável (poda filtros que mudaram). Inclui
    // grupo recolhido depois de marcado — é a base do lote.
    const selectedVisible = useMemo(
        () => filtered.filter(inv => isSelectable(inv) && selectedIds.has(inv.id)),
        [filtered, selectedIds],
    );
    const allVisibleSelected = selectableVisible.length > 0 && selectableVisible.every(inv => selectedIds.has(inv.id));
    const selectedTotal = selectedVisible.reduce((s, i) => s + (i.amount ?? 0), 0);

    function toggleRow(id: string) {
        setSelectedIds(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    }
    // Seleção de intervalo com Shift+clique (ui_ux_guia_unificado.md §10.1)
    function handleRowCheck(id: string, index: number, shiftKey: boolean) {
        if (shiftKey && lastCheckedIndex !== null) {
            const [start, end] = lastCheckedIndex < index ? [lastCheckedIndex, index] : [index, lastCheckedIndex];
            const rangeIds = linhasNaTela.slice(start, end + 1).filter(isSelectable).map(inv => inv.id);
            setSelectedIds(prev => new Set([...prev, ...rangeIds]));
        } else {
            toggleRow(id);
            setLastCheckedIndex(index);
        }
    }
    function toggleAllVisible() {
        setSelectedIds(prev => {
            if (allVisibleSelected) {
                const next = new Set(prev);
                selectableVisible.forEach(inv => next.delete(inv.id));
                return next;
            }
            const next = new Set(prev);
            selectableVisible.forEach(inv => next.add(inv.id));
            return next;
        });
    }
    const clearSelection = () => setSelectedIds(new Set());

    async function handleBulkPago() {
        const alvos = selectedVisible;
        if (alvos.length === 0) return;
        setBulkLoading(true);
        const okIds: string[] = [];
        const falhas: string[] = [];
        for (const inv of alvos) {
            try {
                await invoiceService.marcarPago(inv.id);
                okIds.push(inv.id);
            } catch {
                falhas.push(inv.supplierName ?? inv.id);
            }
        }
        if (okIds.length) {
            const okSet = new Set(okIds);
            setInvoices(prev => prev.map(i => okSet.has(i.id) ? { ...i, status: 'paid' } : i));
        }
        setSelectedIds(prev => {
            const next = new Set(prev);
            okIds.forEach(id => next.delete(id));
            return next;
        });
        setBulkLoading(false);
        if (falhas.length) {
            notify(`${okIds.length} marcada(s) como paga(s). Falha em ${falhas.length}: ${falhas.join(', ')}`, 'error');
        } else if (okIds.length) {
            notify(`${okIds.length} conta${okIds.length !== 1 ? 's' : ''} marcada${okIds.length !== 1 ? 's' : ''} como paga${okIds.length !== 1 ? 's' : ''}.`);
        }
    }

    /**
     * KPIs da visão de parcelas. Vencido vem de `effective_status` (a view já
     * computa comparando due_date com CURRENT_DATE) em vez de recalcular no
     * cliente, para o card não divergir do que a coluna Status mostra.
     */
    const summaryParcelas = useMemo(() => {
        const now = today();
        const inicioMes = new Date(now.getFullYear(), now.getMonth(), 1);
        const fimMes = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        const em7 = new Date(now); em7.setDate(em7.getDate() + 7);

        let aPagar = 0, venc7 = 0, atrasado = 0, pagoMes = 0;
        let qtdAPagar = 0, qtdVenc7 = 0, qtdAtrasado = 0, qtdPagoMes = 0;
        // Sobre as LINHAS da tabela: o DARF conta como 1 título; o valor é o mesmo.
        linhas.forEach(p => {
            const valor = p.amount ?? 0;
            const due = p.due_date ? new Date(p.due_date + 'T00:00:00') : null;
            if (p.effective_status === 'PAGO') {
                const ref = due ?? new Date(p.transaction_date + 'T00:00:00');
                if (ref >= inicioMes && ref <= fimMes) { pagoMes += valor; qtdPagoMes++; }
                return;
            }
            // Retido: tributo que o cliente recolhe — não sai da nossa conta.
            if (p.effective_status === 'CANCELADO' || p.effective_status === 'RETIDO') return;
            aPagar += valor;
            qtdAPagar++;
            if (p.effective_status === 'VENCIDO') { atrasado += valor; qtdAtrasado++; }
            else if (due && due <= em7) { venc7 += valor; qtdVenc7++; }
        });
        return { aPagar, venc7, atrasado, pagoMes, qtdAPagar, qtdVenc7, qtdAtrasado, qtdPagoMes };
    }, [linhas]);

    const summaryNotas = useMemo(() => {
        const now = today();
        const inicioMes = new Date(now.getFullYear(), now.getMonth(), 1);
        const fimMes = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        const em7 = new Date(now); em7.setDate(em7.getDate() + 7);

        let aPagar = 0, venc7 = 0, atrasado = 0, pagoMes = 0;
        let qtdAPagar = 0, qtdVenc7 = 0, qtdAtrasado = 0, qtdPagoMes = 0;
        invoices.forEach(inv => {
            const due = inv.dueDate ? new Date(inv.dueDate + 'T00:00:00') : null;
            if (inv.status === 'paid') {
                const criado = new Date(inv.createdAt);
                if (criado >= inicioMes && criado <= fimMes) { pagoMes += inv.amount ?? 0; qtdPagoMes++; }
            } else if (inv.status !== 'rejected') {
                aPagar += inv.amount ?? 0;
                qtdAPagar++;
                if (due) {
                    if (due < now) { atrasado += inv.amount ?? 0; qtdAtrasado++; }
                    else if (due <= em7) { venc7 += inv.amount ?? 0; qtdVenc7++; }
                }
            }
        });
        return { aPagar, venc7, atrasado, pagoMes, qtdAPagar, qtdVenc7, qtdAtrasado, qtdPagoMes };
    }, [invoices]);

    /**
     * KPIs da visão de Fechamento. São OUTRA pergunta, não os mesmos números com
     * outro rótulo: aqui o recorte é a competência inteira (não "em aberto hoje")
     * e o que importa é quanto do mês já foi pago e quantos centros de custo o
     * mês tocou. Reaproveitar `summaryParcelas` faria o card contradizer a tabela.
     */
    const summaryFechamento = useMemo(() => {
        const previsto = consolidado.reduce((s, l) => s + l.previsto, 0);
        const pago = consolidado.reduce((s, l) => s + l.pago, 0);
        const aberto = consolidado.reduce((s, l) => s + l.aberto, 0);
        const titulos = consolidado.reduce((s, l) => s + l.titulos, 0);
        // Sem centro de custo: o número que diz quanto do mês ninguém classificou.
        const semCC = consolidado.find(l => l.costCenterId === null)?.previsto ?? 0;
        return { previsto, pago, aberto, titulos, semCC, centros: consolidado.length };
    }, [consolidado]);

    const summary = visao === 'parcelas' ? summaryParcelas : summaryNotas;
    const header = VISAO_HEADERS[visao];

    // Organização do cabeçalho do PDF: a ativa no seletor global, ou nenhuma em "Todas".
    const orgAtual = organizations?.find(o => o.id === effectiveOrgId);

    /**
     * Exporta exatamente o que a tabela mostra na visão ativa — não a lista
     * inteira nem o Extrato/Fluxo do projeto (era o que os botões faziam antes
     * de virem para cá: exportavam dados de outra tela, sem relação com
     * Contas a Pagar). `payablesVisible`/`filtered` já refletem busca, status e
     * período.
     */
    /** Competência por extenso ('agosto de 2026') — cabeçalho do export. */
    const competenciaExtenso = competencia
        ? new Date(`${competencia}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
        : 'Todas as competências';

    /** Linhas do consolidado prontas para o export — mesma ordem da tela. */
    const linhasFechamentoExport = () => consolidado.map(l => ({
        centroCusto: l.nome,
        previsto: l.previsto,
        pago: l.pago,
        emAberto: l.aberto,
        titulos: l.titulos,
    }));

    function exportarPDF() {
        if (visao === 'fechamento') {
            exportService.generateClosingPDF(linhasFechamentoExport(), {
                organization: orgAtual,
                fileName: `Fechamento_CentroCusto_${competencia || 'todos'}`,
                title: 'Fechamento por Centro de Custo',
                competencia: competenciaExtenso,
                // Situação vai no cabeçalho, não numa coluna: é atributo do mês
                // inteiro. Sem ela, o PDF de antes e o de depois de fechar
                // ficariam indistinguíveis.
                situacao: fechamento?.status === 'FECHADO' ? 'Fechada' : 'Aberta',
            });
        } else if (visao === 'parcelas') {
            exportService.generatePayablesPDF(
                payablesVisible.map(p => ({
                    credor: p.credor_display || payableParty(p),
                    descricao: p.description ?? '',
                    origem: payableOrigemLabel(p.source_system),
                    // A obra resolvida, igual à coluna da tela. `project_name` cru
                    // levaria o nome do ORÇAMENTO para uma coluna "Obra" do PDF/Excel
                    // — e no papel não há hover para desfazer o mal-entendido.
                    obra: p.obra_name ?? '',
                    vencimento: p.due_date,
                    valor: p.amount ?? 0,
                    status: rotuloDaSituacao(p),
                })),
                { organization: orgAtual, fileName: 'ContasAPagar_Parcelas', title: 'Contas a Pagar — Parcelas' },
            );
        } else {
            exportService.generateInvoicesPDF(
                filtered.map(inv => ({
                    fornecedor: inv.supplierName ?? '—',
                    arquivo: inv.fileName,
                    origem: (inv.notes ?? '').includes('[boleto:') ? 'Boleto' : 'Manual',
                    vencimento: inv.dueDate,
                    valor: inv.amount ?? 0,
                    status: isOverdue(inv) ? 'Atrasado' : (STATUS_PT[inv.status] ?? inv.status),
                })),
                { organization: orgAtual, fileName: 'ContasAPagar_NotasFiscais', title: 'Contas a Pagar — Notas Fiscais' },
            );
        }
    }

    function exportarExcel() {
        if (visao === 'fechamento') {
            exportService.generateClosingExcel(linhasFechamentoExport(), {
                fileName: `Fechamento_CentroCusto_${competencia || 'todos'}`,
            });
        } else if (visao === 'parcelas') {
            exportService.generatePayablesExcel(
                payablesVisible.map(p => ({
                    credor: p.credor_display || payableParty(p),
                    descricao: p.description ?? '',
                    origem: payableOrigemLabel(p.source_system),
                    // A obra resolvida, igual à coluna da tela. `project_name` cru
                    // levaria o nome do ORÇAMENTO para uma coluna "Obra" do PDF/Excel
                    // — e no papel não há hover para desfazer o mal-entendido.
                    obra: p.obra_name ?? '',
                    vencimento: p.due_date,
                    valor: p.amount ?? 0,
                    status: rotuloDaSituacao(p),
                })),
                { fileName: 'ContasAPagar_Parcelas' },
            );
        } else {
            exportService.generateInvoicesExcel(
                filtered.map(inv => ({
                    fornecedor: inv.supplierName ?? '—',
                    arquivo: inv.fileName,
                    origem: (inv.notes ?? '').includes('[boleto:') ? 'Boleto' : 'Manual',
                    vencimento: inv.dueDate,
                    valor: inv.amount ?? 0,
                    status: isOverdue(inv) ? 'Atrasado' : (STATUS_PT[inv.status] ?? inv.status),
                })),
                { fileName: 'ContasAPagar_NotasFiscais' },
            );
        }
    }

    /* Export — toolbar de botões (§5.3), h-9 + rounded-[6px] + font-medium
       sentence case (§17), mesmo estilo do que ProjectFinancialManager usava
       antes de o export vir para cá amarrado aos dados reais desta tela. */
    const exportButtons = (
        <div className="flex items-center gap-2 shrink-0">
            <button
                onClick={exportarPDF}
                className="flex items-center gap-1.5 h-9 px-3.5 bg-white text-gray-700 rounded-[6px] font-medium text-[13px] border border-gray-200 hover:bg-gray-50 transition-all active:scale-95"
            >
                <FileText className="w-[15px] h-[15px] text-red-500" />
                PDF
            </button>
            <button
                onClick={exportarExcel}
                className="flex items-center gap-1.5 h-9 px-3.5 bg-emerald-600 text-white rounded-[6px] font-medium text-[13px] hover:bg-emerald-700 transition-all active:scale-95"
            >
                <FileDown className="w-[15px] h-[15px]" />
                Excel
            </button>
        </div>
    );

    return (
        <div className="space-y-6">
            {/* Cabeçalho de tela — ui_ux_guia_unificado.md §20. Export (PDF/Excel) e a
                ação primária (§17) moram na linha do título, à direita — mesmo
                `flex … justify-between` do AppRouter (Gestão de Planejamento). */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="min-w-0 flex-[1_1_20rem]">
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">{header.titulo}</h1>
                    <p className="text-gray-400 text-sm mt-1.5 font-medium">{header.subtitulo}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                    {exportButtons}
                    {/* Só na visão de títulos: nota fiscal e fechamento não se criam à mão. */}
                    {visao === 'parcelas' && (
                        <button
                            onClick={novoPagamentoAvulso}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                        >
                            <Plus className="w-[15px] h-[15px]" />
                            Novo pagamento avulso
                        </button>
                    )}
                </div>
            </div>

            {/* KPI Cards — mb-3 (ritmo §20.1): próximo bloco é a toolbar acoplada (§5.2).
                A visão de Fechamento tem grade PRÓPRIA: os quatro cards de sempre
                respondem "o que devo hoje?", e essa é outra pergunta do que "como
                fechou o mês?" — reaproveitá-los aqui faria o card contradizer a
                tabela logo abaixo. */}
            {visao === 'fechamento' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                    <KpiCard
                        label="Previsto na Competência"
                        value={formatMoney(summaryFechamento.previsto)}
                        sub={`${summaryFechamento.titulos} título${summaryFechamento.titulos !== 1 ? 's' : ''} no mês`}
                        icon={<DollarSign className="w-5 h-5" />}
                        color="blue"
                    />
                    <KpiCard
                        label="Pago"
                        value={formatMoney(summaryFechamento.pago)}
                        sub={summaryFechamento.previsto > 0
                            ? `${Math.round((summaryFechamento.pago / summaryFechamento.previsto) * 100)}% da competência`
                            : 'Nada pago ainda'}
                        icon={<Check className="w-5 h-5" />}
                        color="emerald"
                    />
                    <KpiCard
                        label="Em Aberto"
                        value={formatMoney(summaryFechamento.aberto)}
                        sub="A liquidar neste mês"
                        icon={<Clock className="w-5 h-5" />}
                        color="amber"
                    />
                    <KpiCard
                        label="Centros de Custo"
                        value={summaryFechamento.centros}
                        sub={summaryFechamento.semCC > 0
                            ? `${formatMoney(summaryFechamento.semCC)} sem centro de custo`
                            : 'Tudo classificado'}
                        icon={<Layers className="w-5 h-5" />}
                        color={summaryFechamento.semCC > 0 ? 'red' : 'violet'}
                    />
                </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                        <KpiCard
                            label="A Pagar"
                            value={formatMoney(summary.aPagar)}
                            sub={`${summary.qtdAPagar} conta${summary.qtdAPagar !== 1 ? 's' : ''} em aberto`}
                            icon={<DollarSign className="w-5 h-5" />}
                            color="blue"
                            onClick={() => setStatusFilter('all')}
                        />
                        <KpiCard
                            label="Vence em 7 dias"
                            value={formatMoney(summary.venc7)}
                            sub={`${summary.qtdVenc7} conta${summary.qtdVenc7 !== 1 ? 's' : ''} próximas`}
                            icon={<Clock className="w-5 h-5" />}
                            color="amber"
                            onClick={() => { setStatusFilter('all'); setOcultarFuturos(false); const d = new Date(); d.setDate(d.getDate() + 7); setVencAte(d.toISOString().slice(0, 10)); setVencDe(new Date().toISOString().slice(0, 10)); }}
                        />
                        <KpiCard
                            label="Em Atraso"
                            value={formatMoney(summary.atrasado)}
                            sub={`${summary.qtdAtrasado} conta${summary.qtdAtrasado !== 1 ? 's' : ''} vencidas`}
                            icon={<AlertTriangle className="w-5 h-5" />}
                            color="red"
                            onClick={() => setStatusFilter('overdue')}
                        />
                        <KpiCard
                            label="Pago no Mês"
                            value={formatMoney(summary.pagoMes)}
                            sub={`${summary.qtdPagoMes} conta${summary.qtdPagoMes !== 1 ? 's' : ''} quitadas`}
                            icon={<Check className="w-5 h-5" />}
                            color="emerald"
                            onClick={() => setStatusFilter('paid')}
                        />
                    </div>
            )}

                    {/* Toolbar de botões (§5.3) — controles de ESCOPO: sobre qual recorte de
                        dados a tela está olhando (visão, organização, período de vencimento).
                        Barra própria acima da busca, porque muda o escopo, não o filtro — a
                        §5.3 é explícita em não fundir escopo com busca ("qual organização/mês?"
                        é pergunta diferente de "qual linha?"). Export e "Novo pagamento
                        avulso" ficam na linha do título (cabeçalho §20), não aqui. */}
                    <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                        <div className="flex flex-wrap items-center gap-2">
                            {/* Seletor de conjunto de dados — escopo, não filtro (§5.3):
                                troca a pergunta de "quais títulos devo?" para "quais notas
                                chegaram?". Controle segmentado, mesmo vocabulário do §19.1. */}
                            <div className="flex items-center h-9 bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                {(['parcelas', 'notas', 'fechamento'] as Visao[]).map(v => (
                                    <button type="button" aria-pressed={visao === v}
                                        key={v}
                                        onClick={() => setVisao(v)}
                                        className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                                            visao === v ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                                        }`}
                                    >
                                        {VISAO_LABELS[v]}
                                    </button>
                                ))}
                            </div>

                            {/* Sem seletor de organização aqui: vem do seletor global do topo. */}

                            <span className="text-sm font-medium text-gray-400">Vencimento</span>
                            <input
                                type="date"
                                value={vencDe}
                                onChange={e => handleVencDeChange(e.target.value)}
                                className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                            />
                            <span className="text-sm font-medium text-gray-400">até</span>
                            <input
                                type="date"
                                value={vencAte}
                                onChange={e => handleVencAteChange(e.target.value)}
                                className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                            />
                            {(vencDe || vencAte) && (
                                <button
                                    onClick={clearVencRange}
                                    className="h-9 w-9 flex items-center justify-center text-gray-400 hover:text-gray-600 rounded-[6px] hover:bg-gray-50 transition-all"
                                    title="Limpar período"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}

                            <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                            {/* Ano/Mês do vencimento — independentes entre si e dos filtros acima (somam-se a eles). */}
                            <select
                                value={vencAno}
                                onChange={e => setVencAno(e.target.value)}
                                title="Ano do vencimento"
                                className="h-9 pl-3 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition-all enabled:hover:border-gray-400"
                            >
                                <option value="">Ano</option>
                                {anosVencimento.map(a => <option key={a} value={a}>{a}</option>)}
                            </select>
                            <select
                                value={vencMes}
                                onChange={e => setVencMes(e.target.value)}
                                title="Mês do vencimento"
                                className="h-9 pl-3 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer transition-all enabled:hover:border-gray-400"
                            >
                                <option value="">Mês</option>
                                {MESES.map((nome, i) => (
                                    <option key={nome} value={String(i + 1).padStart(2, '0')}>{nome}</option>
                                ))}
                            </select>
                            {(vencAno || vencMes) && (
                                <button
                                    onClick={() => { setVencAno(''); setVencMes(''); }}
                                    className="h-9 w-9 flex items-center justify-center text-gray-400 hover:text-gray-600 rounded-[6px] hover:bg-gray-50 transition-all"
                                    title="Limpar ano/mês"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}

                            {/* Vencimentos futuros — liga/desliga. Fora do Fechamento, que
                                olha uma competência fechada, não "até hoje". Ativo = recorte
                                ligado, mesmo vocabulário azul do FilterPopover (§5.4). */}
                            {visao !== 'fechamento' && (
                                <>
                                    <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>
                                    <button
                                        onClick={() => setOcultarFuturos(!ocultarFuturos)}
                                        aria-pressed={ocultarFuturos}
                                        title={ocultarFuturos
                                            ? 'Mostrando só o que vence até hoje. Clique para mostrar também os vencimentos futuros.'
                                            : 'Esconder o que vence depois de hoje (o que não tem vencimento continua aparecendo).'}
                                        className={`flex items-center gap-1.5 h-9 px-3 rounded-[6px] border text-sm font-medium whitespace-nowrap transition-all ${
                                            ocultarFuturos
                                                ? 'border-blue-300 bg-blue-50 text-blue-700'
                                                : 'border-gray-200 bg-gray-50 text-gray-700 hover:text-gray-900'
                                        }`}
                                    >
                                        <CalendarClock className="w-3.5 h-3.5" />
                                        Ocultar futuros
                                    </button>
                                </>
                            )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                            <span className="text-sm font-normal text-gray-400">
                                {visao === 'parcelas'
                                    ? `${linhas.length} parcela${linhas.length !== 1 ? 's' : ''}`
                                    : visao === 'fechamento'
                                        ? `${consolidado.length} centro${consolidado.length !== 1 ? 's' : ''} de custo`
                                        : `${filtered.length} de ${invoices.length} nota${invoices.length !== 1 ? 's' : ''}`}
                            </span>
                        </div>
                    </div>

                    {visao === 'fechamento' ? (
                        <FechamentoCentroCusto
                            rows={payables}
                            organizationId={effectiveOrgId}
                            competencia={competencia}
                            onCompetenciaChange={handleCompetenciaChange}
                            loading={loading}
                            error={error}
                            onReload={() => carregar(effectiveOrgId)}
                            notify={notify}
                            onConsolidadoChange={setConsolidado}
                            onFechamentoChange={setFechamento}
                        />
                    ) : visao === 'parcelas' ? (
                        <>
                        {recorte && (
                            <div role="status" className="flex flex-wrap items-center gap-3 bg-blue-50 border border-blue-200 rounded-[10px] px-4 py-2.5 mb-3 text-sm text-blue-900">
                                <span>
                                    Mostrando só os <span className="font-semibold">{achadosNoRecorte}</span> títulos
                                    sem classificação na DRE, vindos da Controladoria (a busca, os filtros e o período anteriores foram limpos).
                                    {achadosNoRecorte > linhas.length && ' Os tributos de um mesmo DARF ficam numa linha só.'}
                                    {achadosNoRecorte < recorte.length && ` ${recorte.length - achadosNoRecorte} não estão na lista carregada de Contas a Pagar (confira a organização selecionada no topo).`}
                                </span>
                                <button type="button" onClick={() => setRecorte(null)}
                                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm">
                                    <X className="w-3.5 h-3.5" aria-hidden="true" /> Mostrar todos os títulos
                                </button>
                            </div>
                        )}
                        <ContasPagarParcelas
                            rows={linhas}
                            organizationId={effectiveOrgId}
                            vencDe={vencDe}
                            vencAte={vencAte}
                            vencAno={vencAno}
                            vencMes={vencMes}
                            ocultarFuturos={ocultarFuturos}
                            loading={loading}
                            error={error}
                            onReload={() => carregar(effectiveOrgId)}
                            onRowChanged={row => setPayables(prev => prev.map(p => p.id === row.id ? row : p))}
                            onRowRemoved={id => setPayables(prev => prev.filter(p => p.id !== id))}
                            onVisibleRowsChange={setPayablesVisible}
                            onComponentesChanged={(ids, patch) => {
                                const alvo = new Set(ids);
                                setPayables(prev => prev.map(p => (alvo.has(p.id) ? { ...p, ...patch } : p)));
                            }}
                            notify={notify}
                            focusId={focusPayableId}
                            onFocusConsumed={handleFocusConsumed}
                            onClearPeriod={handleClearPeriod}
                            // Sem a organização na lista, `undefined` faz o serviço
                            // buscar a logo da organização dona do recibo.
                            logoDaOrg={orgId => organizations?.find(o => o.id === orgId)?.logoUrl}
                            onEditarAvulso={row => setAvulso({ orgId: row.organization_id, editId: row.id })}
                            onNovoAvulso={novoPagamentoAvulso}
                            recorteAtivo={recorte !== null}
                        />
                        </>
                    ) : (
                    /* Toolbar acoplada à tabela (§5.2, padrão OpuraDocsModule/GED) — toolbar e
                       conteúdo dividem um único card (border/rounded/shadow só no container
                       pai); a costura visível entre os dois é o border-b da toolbar. */
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="p-2 border-b border-gray-100 bg-white space-y-3">
                        <div className="flex flex-wrap gap-2.5 items-center">
                            <div className="relative flex-[1_1_16rem] min-w-0">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder="Buscar fornecedor, arquivo, observação..."
                                    className="w-full h-9 pl-9 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                />
                                {search && (
                                    <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            {/* Status pills — filtro rápido em controle segmentado, não ordenação (§6.4).
                                Padrão "Tudo/Receitas/Despesas" de ui_ux_guia_unificado.md §5.2. */}
                            <div className="flex items-center h-9 bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                {(['all', 'pending', 'approved', 'overdue', 'paid'] as StatusFilter[]).map(s => {
                                    const activeColor = s === 'overdue' ? 'text-red-600' : s === 'paid' ? 'text-emerald-600' : s === 'pending' ? 'text-amber-600' : s === 'approved' ? 'text-blue-600' : 'text-gray-900';
                                    return (
                                        <button type="button" aria-pressed={statusFilter === s}
                                            key={s}
                                            onClick={() => setStatusFilter(s)}
                                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${statusFilter === s ? `bg-white shadow-sm ${activeColor}` : 'text-gray-700 hover:text-gray-900'}`}
                                        >
                                            {s === 'all' ? 'Todos' : s === 'overdue' ? 'Atrasado' : STATUS_PT[s]}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Escopo (organização, período) mora na barra da §4, acima —
                                aqui ficam só os controles de FILTRO da linha. */}
                            <div className="flex items-center h-9">
                                <AdvancedFilterPanel fields={advancedFields} state={advancedFilters} />
                            </div>

                            {/* Agrupar — guia de UI §6.12 */}
                            <AgruparControles
                                opcoes={OPCOES_AGRUPAR_NOTAS}
                                campo={groupBy}
                                onCampo={agrupamento.setCampo}
                                direcao={agrupamento.direcao}
                                onDirecao={agrupamento.setDirecao}
                                chavesDosGrupos={grupos.map(g => g.key)}
                                algumRecolhido={recolhidos.size > 0}
                                onAlternarTodos={agrupamento.alternarTodos}
                                title="Agrupar as notas"
                            />

                            <button
                                onClick={() => carregar(effectiveOrgId)}
                                className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95 shrink-0"
                                title="Recarregar"
                            >
                                <RefreshCw className="w-4 h-4" />
                            </button>

                            {/* Separador entre grupo "filtrar" e grupo "visualizar" (§5.1) */}
                            <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                            {/* Sem toggle grid/lista nesta tela — só ColumnConfigButton (ver §5, nota) */}
                            <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                <ColumnConfigButton
                                    columns={CONTAS_COLUMNS}
                                    visibleColumns={tableColumns.visibleColumns}
                                    showColumnConfig={tableColumns.showColumnConfig}
                                    onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                    onToggleColumn={tableColumns.toggleColumn}
                                    onReset={tableColumns.resetColumns}
                                />
                                {/* Autofit sob comando explícito — nunca automático (§6.1.2).
                                    Duplo clique no divisor segue "restaurar padrão". */}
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

                    {/* Tabela — sem bg/border/rounded/overflow-hidden próprios: já está
                        dentro do card acoplado toolbar+conteúdo (§5.2, ver abertura acima).
                        Redimensionamento de colunas (§6.1) aplicado — decisão revertida em
                        2026-07-27 a pedido do usuário; a nota antiga ("só 5 colunas, a mais
                        variável já usa truncate") documentava a justificativa da época. */}
                    <div>
                        {loading ? (
                            <div className="text-center py-12">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                                <p className="mt-2 text-gray-500 text-sm">Carregando...</p>
                            </div>
                        ) : error ? (
                            <div className="flex items-center justify-center py-12 gap-2 text-red-500">
                                <AlertCircle className="w-5 h-5" />
                                <span className="text-sm">{error}</span>
                            </div>
                        ) : filtered.length === 0 ? (
                            <div className="text-center py-12 text-gray-400">
                                <FileText className="w-12 h-12 mx-auto mb-4 opacity-30" />
                                <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma conta encontrada</h3>
                                <p className="text-sm text-gray-500">Aprove um boleto para ele aparecer aqui.</p>
                            </div>
                        ) : (
                            /* §6.5 — lista pode crescer (todas as contas em aberto, multi-org):
                               container rola em altura própria e o thead fica fixo no topo. */
                            <div className="overflow-auto max-h-[70vh]">
                            <table ref={cols.tableRef} data-fixas={2} className={`text-sm text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                                <colgroup>
                                    {/* checkbox */}
                                    <col style={{ width: '40px' }} />
                                    {tableColumns.orderedVisibleColumns.map(key => (
                                        <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                    ))}
                                    {/* espaçador ANTES de "Ações" (§6.1.1): absorve a folga no meio, para a
                                        borda de "Ações" não andar a cada redimensionamento. */}
                                    <col />
                                    <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                                </colgroup>
                                {/* thead em sentence case (§6.2) — uppercase={false} porque SortableHeader
                                    força uppercase internamente por padrão. */}
                                <thead>
                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
                                            <input
                                                type="checkbox"
                                                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                                                checked={allVisibleSelected}
                                                disabled={selectableVisible.length === 0}
                                                onChange={toggleAllVisible}
                                                title="Selecionar todos (pagáveis)"
                                            />
                                        </th>
                                        {tableColumns.orderedVisibleColumns.map(key => {
                                            const def = CONTAS_COLUMN_HEADERS[key];
                                            if (!def) return null;
                                            return (
                                                <SortableHeader
                                                    key={key}
                                                    colKey={key}
                                                    label={def.label}
                                                    sortable={def.sortable !== false}
                                                    uppercase={false}
                                                    sortColumn={tableColumns.sortColumn}
                                                    sortDirection={tableColumns.sortDirection}
                                                    onSort={tableColumns.handleColumnSort}
                                                    onMoveColumn={tableColumns.moveColumn}
                                                    className={def.className}
                                                >
                                                    <cols.ResizeHandle colKey={key} />
                                                </SortableHeader>
                                            );
                                        })}
                                        {/* espaçador — casa com o <col /> sem largura, na mesma ordem */}
                                        <th aria-hidden="true" className="border-r border-gray-100" />
                                        <th className="text-right px-6 py-2 relative overflow-hidden text-sm font-semibold text-gray-500">
                                            Ações
                                            <cols.ResizeHandle colKey="actions" />
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {entradas.map(e => {
                                        if (e.tipo === 'grupo') return (
                                            <LinhaDeGrupo key={`grupo:${e.grupo.key}`} grupo={e.grupo} recolhido={e.recolhido} continua={e.continua}
                                                colSpan={colunasDaLinha} onAlternar={agrupamento.alternar} tituloTotal="Soma do valor das notas do grupo" />
                                        );
                                        const inv = e.item;
                                        const idx = e.indice;
                                        const dueDate = inv.dueDate ? new Date(inv.dueDate + 'T00:00:00') : null;
                                        const overdue = isOverdue(inv);
                                        const fromBoleto = (inv.notes ?? '').includes('[boleto:');

                                        return (
                                            <tr key={inv.id} className={`hover:bg-blue-50/50 transition-colors ${selectedIds.has(inv.id) ? 'bg-blue-50/60' : overdue ? 'bg-red-50/30' : ''}`}>
                                                <td className="w-10 px-4 py-2.5 border-r border-gray-100 text-center">
                                                    {isSelectable(inv) ? (
                                                        <input
                                                            type="checkbox"
                                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                            checked={selectedIds.has(inv.id)}
                                                            title="Dica: segure Shift e clique para selecionar um intervalo"
                                                            onChange={(e) => handleRowCheck(inv.id, idx, (e.nativeEvent as MouseEvent).shiftKey)}
                                                        />
                                                    ) : null}
                                                </td>
                                                {tableColumns.orderedVisibleColumns.map(key => (
                                                    <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                        {renderContaCell(key, inv, fromBoleto, overdue, dueDate)}
                                                    </td>
                                                ))}
                                                {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                                <td aria-hidden="true" className="border-r border-gray-100"></td>
                                                <td className="px-6 py-2.5">
                                                    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                        {/* Ver documento — botão-ícone padrão §9.2 (<ActionIconButton>) */}
                                                        {inv.filePath && (
                                                            <ActionIconButton
                                                                kind="view"
                                                                title="Ver documento"
                                                                icon={<ExternalLink className="w-4 h-4" />}
                                                                onClick={() => invoiceService.openInvoice(inv.filePath)}
                                                            />
                                                        )}

                                                        {/* Marcar como pago — ação primária/frequente da linha (§8) */}
                                                        {!['paid', 'rejected'].includes(inv.status) && (
                                                            <button
                                                                onClick={() => handleMarcarPago(inv)}
                                                                disabled={marcandoPago === inv.id}
                                                                className="text-green-700 hover:text-green-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-green-50 rounded-[6px] transition-all disabled:opacity-50 flex items-center gap-1"
                                                                title="Marcar como pago"
                                                            >
                                                                {marcandoPago === inv.id ? (
                                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                                ) : (
                                                                    <Check className="w-3.5 h-3.5" />
                                                                )}
                                                                {/* "Dar baixa", não "Pago", e sem "Quitado" na nota paga:
                                                                    status mora só na coluna Status (20/10/2026). */}
                                                                Dar baixa
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr className="bg-gray-50 border-t border-gray-200">
                                        <td colSpan={3} className="px-6 py-2 text-sm text-gray-500">
                                            {filtered.length} registro{filtered.length !== 1 ? 's' : ''}
                                        </td>
                                        <td className="px-6 py-2 text-right text-sm font-medium text-gray-900">
                                            {formatMoney(filtered.filter(i => !['paid', 'rejected'].includes(i.status)).reduce((s, i) => s + (i.amount ?? 0), 0))}
                                        </td>
                                        {/* colSpan 4: vencimento + status + espaçador + ações */}
                                        <td colSpan={4} className="px-6 py-2 text-sm text-gray-400 text-right">total a pagar (filtrado)</td>
                                    </tr>
                                </tfoot>
                            </table>
                            </div>
                        )}
                    </div>
                    </div>
                    )}

            {/* Barra de ações em lote — fixa no rodapé, paleta azul (ui_ux_guia_unificado.md §10) */}
            {visao === 'notas' && selectedVisible.length > 0 && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-[10px] shadow-lg shadow-blue-900/20">
                    <span className="flex-1 text-sm font-bold whitespace-nowrap">
                        {selectedVisible.length} selecionada{selectedVisible.length !== 1 ? 's' : ''}
                        <span className="ml-2 font-normal opacity-75">· {formatMoney(selectedTotal)}</span>
                    </span>
                    <button
                        onClick={handleBulkPago}
                        disabled={bulkLoading}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-white text-blue-700 rounded-[6px] text-[13px] font-medium hover:bg-blue-50 disabled:opacity-60 transition-all active:scale-95"
                    >
                        {bulkLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Marcar como pago
                    </button>
                    <button
                        onClick={clearSelection}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-500 rounded-[6px] text-[13px] font-medium hover:bg-blue-400 transition-all active:scale-95"
                    >
                        <X className="w-3.5 h-3.5" />
                        Desmarcar
                    </button>
                </div>
            )}

            {avulso && (
                <PagamentoAvulsoSheet
                    open
                    organizationId={avulso.orgId}
                    editId={avulso.editId}
                    onClose={() => setAvulso(null)}
                    onSaved={handleAvulsoSalvo}
                />
            )}
            {orgTargetModal}

            {/* Toast de Notificação — padrão guia seção 13 */}
            {notification && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-[10px] shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {notification.message}
                </div>
            )}
        </div>
    );
}
