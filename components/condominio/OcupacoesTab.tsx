// components/empreendimento/OcupacoesTab.tsx
// Ocupações da unidade — ÒPURA Pós-Entrega, F0.
// Plano: docs/planos/2026-08-13-opura-condominios-avaliacao.md
//
// Esta aba responde três perguntas que o Espelho de Vendas NÃO responde: quem é
// DONO, quem MORA e quem PAGA. São relações distintas, e cada papel é um
// registro próprio no banco. A TABELA, porém, mostra uma linha por pessoa ×
// unidade (13/10/2026): quem é proprietário e responsável financeiro aparecia
// duas vezes, idêntico. Os papéis vão juntos na coluna Papel, e encerrar/excluir
// continuam agindo sobre os registros — ver `agruparPapeisPorPessoa`.
//
// UI: ui_ux_guia_unificado.md — §5.2 toolbar acoplada, §6.6 px-6 + border-r,
// §7 tipografia, §8 status como texto, §9 ações, §14 useConfirm, §22 estado local.
import { useApagarAviso } from '../../hooks/useApagarAviso';
import React from 'react';
import { Users, UserCheck, Home, Wallet, Search, RefreshCw, Plus, DoorOpen, Download, AlertCircle, LinkIcon, ExternalLink, MoveHorizontal } from 'lucide-react';
import {
    ColumnConfig,
    useTableColumns,
    useResizableColumns,
    ColumnConfigButton,
    SortableHeader,
    usePersistedState,
} from '../ui/TableUtils';
import TableSwitch from '../ui/TableSwitch';
import { KpiCard } from '../ui/KpiCard';
import ClientSelect from '../ClientSelect';
import ActionIconButton from '../ui/ActionIconButton';
import { InlineDisclosureMenu } from '../ui/inline-disclosure-menu';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';
import type { AcaoDoTitulo } from './CondominioDetail';
// O módulo passou a conhecer DOIS caminhos de acesso ao condomínio: o link de
// condômino (legado) e a aba Condomínio do Portal do Cliente. A regra de qual
// vale mora num lugar só.
import { estadoDeAcesso, agruparPapeisPorPessoa, type AcessoClienteLite, type EstadoDeAcesso } from '../../utils/acessoAoCondominio';
import { condominioAcessoService } from '../../services/condominioAcessoService';
import { clientPortalService } from '../../services/clientPortalService';
import { useStore } from '../../store/useStore';
import { unitOccupancyService } from '../../services/unitOccupancyService';
import {
    occupancyImportService,
    chaveDaCandidata,
    type ImportPreview,
    type ImportOccupancy,
} from '../../services/occupancyImportService';
import StandardTable, { type StandardTableColumn } from '../ui/StandardTable';
import { empreendimentoService } from '../../services/empreendimentoService';
import { clientService } from '../../services/clientService';
import { orgDoCondominio } from '../../utils/orgDoCondominio';
import type {
    Empreendimento,
    OccupancyRole,
    UnitOccupancyRow,
} from '../../types/empreendimento';

// Só colunas de DADO. "Ações" é estrutural (§2/§6.1): não entra no menu de
// colunas, não se arrasta e tem a própria <col> no fim do colgroup.
const COLUMNS: ColumnConfig[] = [
    { key: 'unidade', label: 'Unidade', sortable: true },
    { key: 'torre', label: 'Torre', sortable: true },
    { key: 'pessoa', label: 'Pessoa', sortable: true },
    { key: 'documento', label: 'CPF/CNPJ', sortable: true },
    { key: 'papel', label: 'Papel', sortable: true },
    { key: 'entrada', label: 'Entrada', sortable: true },
    { key: 'saida', label: 'Saída', sortable: true },
    { key: 'fracao', label: 'Fração ideal', sortable: true },
    // O acesso ao Portal do Condômino é dado que só existia no banco: a tela
    // gerava link e não tinha como dizer quem já tinha um. Sem esta coluna, o
    // botão de compartilhar é idêntico com ou sem acesso, e renovar (que
    // invalida o link anterior) vira ato às cegas.
    { key: 'portal', label: 'Portal', sortable: true },
];

// §6.1 — larguras iniciais, redimensionáveis e persistidas por tela. Soma: 1250
// de dado + 140 de Ações = 1390px (era 1350 até 13/10), ESCOLHIDO para caber no container (medido:
// 1390px úteis em viewport 1700 com a sidebar). A primeira versão somava 1460 e
// a tabela nascia com rolagem horizontal, com o espaçador do §6.1.1 em 0 e
// "Ações" fora da borda do card. A folga que sobra vai inteira para o <col />
// espaçador, nunca redistribuída entre as colunas de dado.
// Larguras medidas contra o dado real (condomínio 007 - Bella Vista): "Torre
// Única" cabe inteira, e "Fração ideal" tem espaço para o rótulo MAIS o ícone de
// ordenação — com 110px o `overflow-hidden` do ResizeHandle comia o chevron e a
// coluna parecia não ordenável (§6.8).
// 13/10/2026: papel 135 → 190, pago por unidade 105 → 100 e torre 130 → 120
// (mais os 40 de folga medidos acima). Com os papéis empilhados, o mais largo é
// "Responsável financeiro": 141px de texto + 48 do px-6 = 189. Com 135 ele já
// era cortado mesmo antes de juntar os papéis. "Torre Única" tem 69px de texto
// e cabe nos 72 que sobram. Portal NÃO cede: com 185 cortava "Portal do
// Cliente · 69 dias", justamente a linha de quem tem acesso.
const DEFAULT_COL_WIDTHS: Record<string, number> = {
    unidade: 100, torre: 120, pessoa: 165, documento: 125, papel: 190,
    entrada: 110, saida: 105, fracao: 135, portal: 200, actions: 140,
};

// Metadados de cabeçalho por coluna — o <thead> é montado a partir de
// `orderedVisibleColumns` (a ordem que o usuário arrasta), não de uma sequência
// fixa de JSX. `overflow-hidden` é exigência do ResizeHandle (§6.1).
const COLUMN_HEADERS: Record<string, { label: string; className: string }> = {
    unidade: { label: 'Unidade', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    torre: { label: 'Torre', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    pessoa: { label: 'Pessoa', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
    documento: { label: 'CPF/CNPJ', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    papel: { label: 'Papel', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    entrada: { label: 'Entrada', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    saida: { label: 'Saída', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    fracao: { label: 'Fração ideal', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
    portal: { label: 'Portal', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
};

const ROLE_LABELS: Record<OccupancyRole, string> = {
    PROPRIETARIO: 'Proprietário',
    INQUILINO: 'Inquilino',
    MORADOR: 'Morador',
    RESPONSAVEL_FINANCEIRO: 'Responsável financeiro',
};

/** Uma linha do drawer "Importar do Comercial".
 *  `candidata` nula = unidade sem nada a importar: aparece para dizer onde
 *  falta cadastro, e não pode ser marcada. */
interface LinhaImport {
    chave: string;
    unidade: string;
    pessoa: string;
    papel: string;
    origem: string;
    desde: string;
    situacao: string;
    /** Cor do §8 da situação — do verde "será criada" ao âmbar "não entra". */
    tom: string;
    motivo: string;
    candidata: ImportOccupancy | null;
}

// Soma das visíveis = 610px, dentro dos 624 úteis de um Sheet `2xl` com `p-6`
// (§6.9: em painel lateral a largura é o recurso escasso).
const COLUNAS_IMPORT: StandardTableColumn[] = [
    { key: 'unidade', label: 'Unidade', sortable: true, width: 160 },
    { key: 'pessoa', label: 'Pessoa', sortable: true, width: 165 },
    { key: 'papel', label: 'Papel', sortable: true, width: 105 },
    { key: 'situacao', label: 'Situação', sortable: true, width: 185 },
    // Nascem ocultas: justificam a linha, mas não competem por largura. A frase
    // inteira do motivo numa coluna de 165px quebrava em CINCO linhas — texto
    // empilhado de novo, só que por quebra em vez de por `<div>`.
    { key: 'motivo', label: 'Motivo', sortable: false, width: 300, defaultHidden: true },
    { key: 'origem', label: 'Origem', sortable: true, width: 170, defaultHidden: true },
    { key: 'desde', label: 'Desde', sortable: true, width: 110, defaultHidden: true },
];

/** Rótulo CURTO de situação + o tom do §8. A frase completa fica na coluna
 *  Motivo — coluna de status é rótulo, não parágrafo. */
function situacaoDaLinha(motivo: string | undefined): { rotulo: string; tom: string } {
    const m = motivo || '';
    if (m.includes('Já importada')) return { rotulo: 'Já importada', tom: 'text-gray-600' };
    if (m.includes('Negociação em andamento')) return { rotulo: 'Negociação em andamento', tom: 'text-amber-600' };
    if (m.includes('Nenhum proprietário ou locatário')) return { rotulo: 'Não está no Comercial', tom: 'text-amber-600' };
    return { rotulo: 'Nada a importar', tom: 'text-amber-600' };
}

// Texto colorido, sem pílula/fundo/uppercase (§8).
const ROLE_TEXT_COLOR: Record<OccupancyRole, string> = {
    PROPRIETARIO: 'text-blue-600',
    INQUILINO: 'text-indigo-600',
    MORADOR: 'text-gray-600',
    RESPONSAVEL_FINANCEIRO: 'text-emerald-600',
};

// A cópia local de `estadoDoPortal` saiu daqui: ela existia igual em
// `PortalCondominoAdmin.tsx` e conhecia só o link de condômino. Ver
// `utils/acessoAoCondominio.ts`.


const ROLE_HINTS: Record<OccupancyRole, string> = {
    PROPRIETARIO: 'É dono da unidade. Pode não morar nela.',
    INQUILINO: 'Ocupa por contrato de locação.',
    MORADOR: 'Mora sem ser dono nem locatário (dependente, familiar).',
    RESPONSAVEL_FINANCEIRO: 'Recebe a cobrança do condomínio. Só um por unidade.',
};

/** Data vem do banco como 'YYYY-MM-DD'. Nunca `new Date(iso)` — o fuso come um dia. */
function formatarData(iso?: string | null): string {
    if (!iso) return '—';
    const [ano, mes, dia] = iso.slice(0, 10).split('-');
    return dia && mes && ano ? `${dia}/${mes}/${ano}` : '—';
}

function hojeISO(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Props {
    empreendimento: Empreendimento;
    /** Publica "Nova ocupação" na linha do título da tela (§17). Ausente = a tela
     *  não tem onde pendurar a ação, e ela volta para a régua de controles. */
    registrarAcaoDoTitulo?: (acao: AcaoDoTitulo | null) => void;
}

/**
 * Uma linha da tabela. `ocupacao: null` é uma unidade SEM ninguém — ela existe
 * na lista de propósito: o espelho do condomínio tem de mostrar todas as
 * unidades, senão a lacuna de cadastro fica invisível.
 */
interface LinhaExibida {
    key: string;
    unitId: string;
    unitName: string;
    towerName: string;
    fracao: number | null;
    /** A primeira do grupo — nome, documento e portal são da pessoa, iguais em
     *  todas. `null` = unidade sem ocupante. */
    ocupacao: UnitOccupancyRow | null;
    /** Todas as ocupações desta pessoa nesta unidade (vigentes), em ordem de
     *  papel. Encerrada vem sozinha. Vazio quando `ocupacao` é null. */
    ocupacoes: UnitOccupancyRow[];
}

/** "Proprietário · Responsável financeiro" — busca e ordenação leem isto. */
const papeisDaLinha = (l: LinhaExibida): string =>
    l.ocupacoes.map(o => ROLE_LABELS[o.role]).join(' · ');

/** Entrada única quando os papéis começaram no mesmo dia; senão, uma data por
 *  papel, na mesma ordem da coluna Papel. Escolher uma só esconderia que o
 *  responsável financeiro entrou depois do proprietário. */
const entradasDaLinha = (l: LinhaExibida): string => {
    const datas = [...new Set(l.ocupacoes.map(o => formatarData(o.started_at)))];
    return datas.length ? datas.join(' · ') : '—';
};

interface ClienteOpcao { id: string; name: string; document?: string | null; email?: string | null; city?: string | null; state?: string | null }

/**
 * Conteúdo de cada `<td>` por coluna. Extraída (e CHAMADA — função de célula que
 * ninguém chama é código morto que envelhece sem ninguém notar) para o corpo da
 * tabela poder mapear `orderedVisibleColumns` em vez de repetir um bloco
 * condicional fixo por coluna, que é o que impedia arrastar coluna aqui.
 */
function renderOcupacaoCell(
    key: string,
    l: LinhaExibida,
    /** Estado do acesso ao condomínio desta linha. `null` = unidade sem ocupante. */
    estado: EstadoDeAcesso | null,
    onTogglePortal: (o: UnitOccupancyRow, estado: EstadoDeAcesso) => void,
    alternandoPortal: boolean,
): React.ReactNode {
    const o = l.ocupacao;
    switch (key) {
        case 'unidade':
            return <span className="block truncate text-sm font-normal text-gray-700" title={l.unitName}>{l.unitName}</span>;
        case 'torre':
            return <span className="block truncate text-sm font-normal text-gray-600" title={l.towerName}>{l.towerName}</span>;
        case 'pessoa':
            /* Unidade sem ocupante aparece rotulada, não em branco: vazio sem
               rótulo lê como dado faltando por descuido. */
            return o
                ? <span className="block truncate text-sm font-normal text-gray-700" title={o._client_name}>{o._client_name}</span>
                : <span className="text-sm font-normal text-gray-400">Sem ocupante</span>;
        case 'documento':
            return <span className="text-sm font-normal text-gray-600">{o?._client_document || '—'}</span>;
        case 'papel':
            /* A mesma pessoa com dois papéis é UMA linha desde 13/10/2026, e os
               papéis vão EMPILHADOS, um por linha, cada um na sua cor (§8). Em
               linha corrida "Proprietário · Responsável financeiro" mede 225px
               de texto (273 com o px-6) e seria cortado; empilhado, o mais
               largo é "Responsável financeiro" (141px), que cabe na coluna. */
            return o
                ? <div className="flex flex-col text-sm font-normal" title={papeisDaLinha(l)}>
                    {l.ocupacoes.map(oc => (
                        <span key={oc.id} className={`truncate ${ROLE_TEXT_COLOR[oc.role]}`}>{ROLE_LABELS[oc.role]}</span>
                    ))}
                </div>
                : <span className="text-sm font-normal text-gray-400">—</span>;
        case 'entrada': {
            /* Mesma data → uma só. Datas diferentes → uma por papel, na mesma
               ordem e altura da coluna Papel, para cada data ficar ao lado do
               seu papel. */
            if (!o) return <span className="text-sm font-normal text-gray-600">—</span>;
            const datas = l.ocupacoes.map(oc => formatarData(oc.started_at));
            const todasIguais = new Set(datas).size === 1;
            return todasIguais
                ? <span className="text-sm font-normal text-gray-600">{datas[0]}</span>
                : <div className="flex flex-col text-sm font-normal text-gray-600" title={entradasDaLinha(l)}>
                    {datas.map((d, i) => <span key={l.ocupacoes[i].id}>{d}</span>)}
                </div>;
        }
        case 'saida':
            return <span className="text-sm font-normal text-gray-600">{!o ? '—' : o.ended_at ? formatarData(o.ended_at) : 'Vigente'}</span>;
        case 'fracao':
            /* No piloto (retrofit) esta coluna é vazia em 100% das unidades: a fração de
               prédio entregue vem da CONVENÇÃO, não do motor de áreas. Por isso o vazio é
               rotulado, não deixado em branco como se fosse dado faltando por descuido. */
            return l.fracao != null
                ? <span className="text-sm font-normal text-gray-600">{`${(l.fracao * 100).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}%`}</span>
                : <span className="text-sm font-normal text-gray-400">Não informada</span>;
        case 'portal':
            /* Interruptor + o texto do estado ao lado. O switch responde "vê o
               condomínio?" (o único booleano real da coluna); o rótulo continua
               dizendo POR QUAL caminho e por quanto tempo — `via` tem seis
               valores, e reduzi-los a ligado/desligado perderia justamente o
               `AGUARDA_ABA` (link vivo, prédio invisível), que é a razão de
               `utils/acessoAoCondominio.ts` existir.
               Ocupação encerrada não liga nada: o interruptor fica inerte. */
            if (!o || !estado) return <span className="text-sm font-normal text-gray-400">—</span>;
            return (
                <div className="flex items-center gap-2 min-w-0">
                    <TableSwitch
                        checked={estado.ve}
                        onChange={() => onTogglePortal(o, estado)}
                        onColor="peer-checked:bg-emerald-600"
                        disabled={!!o.ended_at || alternandoPortal}
                        title={o.ended_at
                            ? 'Ocupação encerrada — o acesso não se altera por aqui'
                            : estado.ve
                                ? 'Desligar a aba Condomínio do portal desta pessoa'
                                : 'Dar acesso ao condomínio pelo Portal do Cliente'}
                    />
                    {/* O rótulo fica FORA do TableSwitch (que pinta o texto de
                        cinza por estado) para manter a cor semântica do §8 — o
                        âmbar de "aba desligada" é o aviso da coluna. */}
                    {/* `truncate`: sem folga no espaçador o texto longo ("Portal do
                        Cliente · 69 dias") passava por cima dos ícones de Ações. */}
                    <span className={`min-w-0 truncate text-sm font-normal whitespace-nowrap ${estado.cor}`} title={estado.texto}>{estado.texto}</span>
                </div>
            );
        default:
            return null;
    }
}

const OcupacoesTab: React.FC<Props> = ({ empreendimento, registrarAcaoDoTitulo }) => {
    const confirm = useConfirm();

    const [searchTerm, setSearchTerm] = usePersistedState<string>('ocupacoes:search', '');
    const [incluirEncerradas, setIncluirEncerradas] = usePersistedState<boolean>('ocupacoes:encerradas', false);
    const tableColumns = useTableColumns(COLUMNS, 'ocupacoesColumns');
    const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'ocupacoesColWidths');
    /** Colunas de dado na ordem escolhida pelo usuário. O filtro de `actions` é
     *  defesa contra preferência antiga: até hoje "Ações" era uma ColumnConfig, e
     *  quem já usou a tela tem a chave salva em `visibleColumns`/`columnOrder` —
     *  sem o corte ela viraria um `<td>` vazio sem `<col>`, desalinhando a tabela
     *  toda a partir dali. */
    const colunasVisiveis = React.useMemo(
        () => tableColumns.orderedVisibleColumns.filter(k => k !== 'actions'),
        [tableColumns.orderedVisibleColumns],
    );
    // §6.1 — largura da tabela é a SOMA exata das colunas visíveis; nunca w-full.
    const tableTotalWidth = COLUMNS.reduce(
        (soma, c) => soma + (tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0),
        0,
    ) + cols.getWidth('actions');

    const [linhas, setLinhas] = React.useState<UnitOccupancyRow[]>([]);
    /** Lado do Portal do Cliente, por `client_id` (não por ocupação: o link é
     *  da PESSOA, e quem tem 3 salas tem um link só). */
    const [acessoCliente, setAcessoCliente] = React.useState<Record<string, AcessoClienteLite>>({});
    const navigateToFocus = useStore(s => s.navigateToFocus);

    /** O estado que a coluna mostra. Desde a aposentadoria do portal legado
     *  (23/09/2026) há um caminho só: o Portal do Cliente. */
    const acessoDa = React.useCallback(
        (o: { client_id: string }): EstadoDeAcesso => estadoDeAcesso(acessoCliente[o.client_id]),
        [acessoCliente],
    );
    /**
     * TODAS as unidades do empreendimento, sempre — ocupadas ou não. A tabela é
     * ancorada nelas, não nas ocupações: unidade vazia precisa APARECER, senão
     * "nenhuma ocupação cadastrada" e "nenhuma unidade cadastrada" viram a mesma
     * tela em branco, e a lacuna fica invisível.
     */
    const [unidades, setUnidades] = React.useState<
        { id: string; label: string; unitName: string; towerName: string; fracao: number | null }[]
    >([]);
    const [clientes, setClientes] = React.useState<ClienteOpcao[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [erro, setErro] = React.useState<string | null>(null);
    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);

    /** Ocupações com o interruptor de Portal em voo — evita duplo clique
     *  disparando duas escritas no mesmo cliente. */
    const [alternandoPortal, setAlternandoPortal] = React.useState<Set<string>>(new Set());

    const [sheetAberto, setSheetAberto] = React.useState(false);
    const [salvando, setSalvando] = React.useState(false);

    // Importação de Locações — prévia antes de gravar: ninguém desfaz 40
    // ocupações à mão, então a escrita direta seria irreversível na prática.
    const [importOpen, setImportOpen] = React.useState(false);
    const [preview, setPreview] = React.useState<ImportPreview | null>(null);
    const [carregandoPreview, setCarregandoPreview] = React.useState(false);
    const [importando, setImportando] = React.useState(false);
    // Quais ocupações serão criadas. A escolha é por OCUPAÇÃO, não por unidade:
    // uma unidade gera até três (proprietário, inquilino e responsável
    // financeiro) e antes não dava para recusar só uma — o responsável
    // financeiro em especial era criado em silêncio.
    const [selecionadas, setSelecionadas] = React.useState<Set<string>>(new Set());

    // Uma linha por OCUPAÇÃO a criar, mais uma por unidade que não tem nenhuma.
    const linhasImport = React.useMemo<LinhaImport[]>(() => {
        if (!preview) return [];
        const porUnidade = new Map<string, ImportOccupancy[]>();
        for (const c of preview.candidatas) {
            if (!porUnidade.has(c.unitId)) porUnidade.set(c.unitId, []);
            porUnidade.get(c.unitId)!.push(c);
        }
        const linhas: LinhaImport[] = [];
        for (const r of preview.rows) {
            const cands = porUnidade.get(r.unitId) || [];
            if (cands.length === 0) {
                const { rotulo, tom } = situacaoDaLinha(r.motivo);
                linhas.push({
                    chave: `${r.unitId}|nada`,
                    unidade: r.unitLabel,
                    pessoa: '', papel: '', origem: '', desde: '',
                    situacao: rotulo, tom, motivo: r.motivo || '',
                    candidata: null,
                });
                continue;
            }
            for (const c of cands) {
                linhas.push({
                    chave: chaveDaCandidata(c),
                    unidade: r.unitLabel,
                    pessoa: c.clientName,
                    papel: ROLE_LABELS[c.role],
                    origem: c.origem,
                    desde: formatarData(c.startedAt),
                    situacao: 'Será criada',
                    tom: 'text-emerald-600',
                    motivo: r.motivo || '',
                    candidata: c,
                });
            }
        }
        return linhas;
    }, [preview]);
    const [form, setForm] = React.useState<{
        unit_id: string; client_id: string; role: OccupancyRole; started_at: string; notes: string;
    }>({ unit_id: '', client_id: '', role: 'PROPRIETARIO', started_at: hojeISO(), notes: '' });

    const notify = (message: string, type: 'success' | 'error' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    // A org sai da entidade aberta, não do seletor do topo — "Todas as
    // organizações" não pode esconder esta tela (CLAUDE.md regra #5).
    // A org da OPERAÇÃO do condomínio (pode ser própria — 21/10/2026).
    const orgId = orgDoCondominio(empreendimento);

    const carregar = React.useCallback(async () => {
        setLoading(true);
        setErro(null);
        try {
            const units = await empreendimentoService.listAllUnitsForEmpreendimento(empreendimento.id);
            const labels = Object.fromEntries(units.map(u => [u.id, {
                unitName: u.name,
                towerName: u._tower_name,
                fracao: u.fracao_ideal_decimal ?? null,
            }]));
            setUnidades(units.map(u => ({
                id: u.id,
                label: `${u._tower_name} · ${u.name}`,
                unitName: u.name,
                towerName: u._tower_name,
                fracao: u.fracao_ideal_decimal ?? null,
            })));

            const dados = await unitOccupancyService.listByEmpreendimento(
                units.map(u => u.id),
                labels,
                { incluirEncerradas },
            );
            setLinhas(dados);

            // Falha aqui não pode derrubar a aba: o acesso ao portal é uma
            // coluna a mais, não a razão da tela existir.
            try {
                const mapa = await condominioAcessoService.mapearPorCliente(
                    [...new Set(dados.map(d => d.client_id))]);
                setAcessoCliente(Object.fromEntries(mapa));
            } catch {
                setAcessoCliente({});
            }
        } catch (e: any) {
            setErro(e?.message || 'Erro ao carregar as ocupações.');
        } finally {
            setLoading(false);
        }
    }, [empreendimento.id, incluirEncerradas]);

    React.useEffect(() => { carregar(); }, [carregar]);

    React.useEffect(() => {
        clientService.listClients(orgId)
            .then(cs => setClientes((cs || []).map((c: any) => ({ id: c.id, name: c.name, document: c.document, email: c.email, city: c.city, state: c.state }))))
            .catch(() => setClientes([]));
    }, [orgId]);

    const filtradas = React.useMemo(() => {
        // A tabela parte das UNIDADES. Cada pessoa da unidade vira uma linha
        // (com todos os papéis dela); unidade sem ninguém vira uma linha
        // própria, com `ocupacao: null`. Assim o espelho do condomínio está
        // sempre completo, e a lacuna é visível.
        const porUnidade = new Map<string, UnitOccupancyRow[]>();
        for (const l of linhas) {
            if (!porUnidade.has(l.unit_id)) porUnidade.set(l.unit_id, []);
            porUnidade.get(l.unit_id)!.push(l);
        }

        const todas: LinhaExibida[] = [];
        for (const u of unidades) {
            const ocupacoes = porUnidade.get(u.id) || [];
            if (ocupacoes.length === 0) {
                todas.push({
                    key: `vazia:${u.id}`, unitId: u.id, unitName: u.unitName,
                    towerName: u.towerName, fracao: u.fracao, ocupacao: null, ocupacoes: [],
                });
            } else {
                for (const g of agruparPapeisPorPessoa(ocupacoes)) {
                    todas.push({
                        key: g.key, unitId: u.id, unitName: u.unitName,
                        towerName: u.towerName, fracao: u.fracao ?? g.ocupacao._fracao_ideal ?? null,
                        ocupacao: g.ocupacao, ocupacoes: g.ocupacoes,
                    });
                }
            }
            porUnidade.delete(u.id);
        }
        // Ocupação cujo unidade não veio na lista (excluída, ou fora do recorte):
        // aparece mesmo assim, senão some sem explicação.
        for (const restantes of porUnidade.values()) {
            for (const g of agruparPapeisPorPessoa(restantes)) {
                const o = g.ocupacao;
                todas.push({
                    key: g.key, unitId: o.unit_id, unitName: o._unit_name,
                    towerName: o._tower_name, fracao: o._fracao_ideal ?? null,
                    ocupacao: o, ocupacoes: g.ocupacoes,
                });
            }
        }

        const termo = searchTerm.trim().toLowerCase();
        const base = termo
            ? todas.filter(l =>
                (l.ocupacao?._client_name || '').toLowerCase().includes(termo)
                || l.unitName.toLowerCase().includes(termo)
                || l.towerName.toLowerCase().includes(termo)
                || (l.ocupacao?._client_document || '').toLowerCase().includes(termo)
                || papeisDaLinha(l).toLowerCase().includes(termo))
            : todas;

        const valor = (l: LinhaExibida, col: string): string | number => {
            switch (col) {
                case 'unidade': return l.unitName;
                case 'torre': return l.towerName;
                case 'pessoa': return l.ocupacao?._client_name || '';
                case 'documento': return l.ocupacao?._client_document || '';
                case 'papel': return papeisDaLinha(l);
                // A entrada mais antiga do grupo: é quando a pessoa chegou.
                case 'entrada': return l.ocupacoes.map(o => o.started_at || '').sort()[0] || '';
                case 'saida': return l.ocupacao?.ended_at || '';
                case 'fracao': return l.fracao ?? -1;
                // Ordena pelo RÓTULO: agrupa 'Ativo', 'Expirado', 'Revogado' e
                // 'Sem acesso' — que é a pergunta real ("quem está sem?").
                case 'portal': return l.ocupacao
                    ? acessoDa(l.ocupacao).texto
                    : '';
                default: return '';
            }
        };

        return [...base].sort((a, b) => {
            if (tableColumns.sortColumn) {
                const va = valor(a, tableColumns.sortColumn);
                const vb = valor(b, tableColumns.sortColumn);
                const cmp = typeof va === 'number' && typeof vb === 'number'
                    ? va - vb
                    : String(va).localeCompare(String(vb), 'pt-BR');
                return tableColumns.sortDirection === 'desc' ? -cmp : cmp;
            }
            // Sem coluna escolhida: agrupa por unidade, que é como se lê um espelho.
            return a.unitName.localeCompare(b.unitName, 'pt-BR', { numeric: true });
        });
        // `acessoDa` no lugar de `acessos`: a ordenação por Portal lê os DOIS
        // caminhos, e com só `acessos` na lista a ordem não se refazia quando o
        // interruptor mudava o lado do Portal do Cliente.
    }, [linhas, unidades, acessoDa, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection]);

    const kpis = React.useMemo(() => {
        const vigentes = linhas.filter(l => !l.ended_at);
        const unidadesComOcupacao = new Set(vigentes.map(l => l.unit_id));
        return {
            // Pessoa × unidade, não registro: é o que a tabela lista desde
            // 13/10/2026, e o KPI tem de bater com as linhas vigentes.
            total: new Set(vigentes.map(l => `${l.unit_id}:${l.client_id}`)).size,
            proprietarios: vigentes.filter(l => l.role === 'PROPRIETARIO').length,
            ocupadas: unidadesComOcupacao.size,
            semResponsavel: unidades.length - new Set(
                vigentes.filter(l => l.role === 'RESPONSAVEL_FINANCEIRO').map(l => l.unit_id),
            ).size,
        };
    }, [linhas, unidades.length]);

    // Uma prévia só: a âncora é a unidade, e ela resolve locatário e
    // proprietário na mesma passagem. Não há mais eixo a escolher.
    const abrirImportacao = async () => {
        setImportOpen(true);
        setCarregandoPreview(true);
        setPreview(null);
        try {
            const pv = await occupancyImportService.previewImport(empreendimento.id, orgId);
            setPreview(pv);
            // Nasce tudo marcado: o caminho comum é importar o que foi
            // encontrado, e desmarcar é a exceção.
            setSelecionadas(new Set(pv.candidatas.map(chaveDaCandidata)));
        } catch (e: any) {
            notify(e?.message || 'Erro ao montar a prévia da importação.', 'error');
            setImportOpen(false);
        } finally {
            setCarregandoPreview(false);
        }
    };

    const aplicarImportacao = async () => {
        if (!preview) return;
        setImportando(true);
        try {
            const escolhidas = preview.candidatas.filter(c => selecionadas.has(chaveDaCandidata(c)));
            const r = await occupancyImportService.applyImport(escolhidas);
            // §22 — costura no array local em vez de recarregar a aba inteira.
            if (r.novas.length > 0) {
                const porUnidade = Object.fromEntries(unidades.map(u => [u.id, u.label]));
                setLinhas(prev => [
                    ...r.novas.map(o => {
                        const [torre, nome] = (porUnidade[o.unit_id] || ' · ').split(' · ');
                        const cand = preview.candidatas.find(
                            c => c.unitId === o.unit_id && c.clientId === o.client_id && c.role === o.role);
                        return {
                            ...o,
                            _client_name: cand?.clientName || '—',
                            _client_document: null,
                            _client_email: null,
                            _unit_name: nome || '—',
                            _tower_name: torre || '—',
                            _fracao_ideal: null,
                        };
                    }),
                    ...prev,
                ]);
            }
            setImportOpen(false);
            const resumo = [
                `${r.criadas} criada${r.criadas === 1 ? '' : 's'}`,
                r.puladas > 0 ? `${r.puladas} pulada${r.puladas === 1 ? '' : 's'}` : null,
            ].filter(Boolean).join(' · ');
            notify(r.erros.length > 0 ? `${resumo}. ${r.erros[0]}` : resumo, r.erros.length > 0 ? 'error' : 'success');
        } catch (e: any) {
            notify(e?.message || 'Erro ao importar.', 'error');
        } finally {
            setImportando(false);
        }
    };

    // useCallback porque o efeito de registro abaixo depende da identidade dela:
    // handler novo a cada render reescreveria o estado do pai em loop.
    const abrirNova = React.useCallback(() => {
        setForm({ unit_id: '', client_id: '', role: 'PROPRIETARIO', started_at: hojeISO(), notes: '' });
        setSheetAberto(true);
    }, []);

    // A ação primária mora na linha do título (§17), que é do pai — ver
    // `AcaoDoTitulo` em CondominioDetail.
    React.useEffect(() => {
        if (!registrarAcaoDoTitulo) return;
        registrarAcaoDoTitulo({ label: 'Nova ocupação', onClick: abrirNova });
        return () => registrarAcaoDoTitulo(null);
    }, [registrarAcaoDoTitulo, abrirNova]);

    const salvar = async () => {
        if (!form.unit_id || !form.client_id) {
            notify('Escolha a unidade e a pessoa antes de salvar.', 'error');
            return;
        }
        setSalvando(true);
        try {
            const criada = await unitOccupancyService.create({
                unit_id: form.unit_id,
                client_id: form.client_id,
                role: form.role,
                started_at: form.started_at,
                notes: form.notes || null,
                ended_at: null,
            });
            // §22 — atualiza o array local em vez de recarregar a aba inteira.
            const unidade = unidades.find(u => u.id === criada.unit_id);
            const [torre, nome] = (unidade?.label || ' · ').split(' · ');
            const cliente = clientes.find(c => c.id === criada.client_id);
            setLinhas(prev => [{
                ...criada,
                _client_name: cliente?.name || '—',
                _client_document: cliente?.document ?? null,
                _client_email: null,
                _unit_name: nome || '—',
                _tower_name: torre || '—',
                _fracao_ideal: null,
            }, ...prev]);
            setSheetAberto(false);
            notify('Ocupação registrada.');
        } catch (e: any) {
            notify(e?.message || 'Erro ao salvar a ocupação.', 'error');
        } finally {
            setSalvando(false);
        }
    };

    /** "proprietário e responsável financeiro" — para as mensagens de confirmação. */
    const listarPapeis = (ocs: UnitOccupancyRow[]) => {
        const nomes = ocs.map(o => ROLE_LABELS[o.role].toLowerCase());
        return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0] || '';
    };

    /** Encerra um ou mais papéis da MESMA pessoa na mesma unidade. A linha junta
     *  os papéis, mas cada um segue sendo um registro: o ícone da porta encerra
     *  todos, e o menu ⋮ oferece encerrar um só. */
    const encerrar = async (ocs: UnitOccupancyRow[]) => {
        if (ocs.length === 0) return;
        const primeira = ocs[0];
        const ok = await confirm({
            title: 'Encerrar ocupação?',
            message: `${primeira._client_name} deixa de constar como ${listarPapeis(ocs)} da unidade ${primeira._unit_name}. O registro é mantido no histórico — não é exclusão.`,
            variant: 'warning',
            confirmLabel: 'Encerrar ocupação',
        });
        if (!ok) return;
        // Um por vez, aplicando cada sucesso no estado local (§22): se o segundo
        // falhar, o primeiro já encerrado não volta a aparecer como vigente.
        let feitas = 0;
        try {
            for (const oc of ocs) {
                const atualizada = await unitOccupancyService.encerrar(oc.id, hojeISO());
                setLinhas(prev => incluirEncerradas
                    ? prev.map(l => (l.id === oc.id ? { ...l, ...atualizada } : l))
                    : prev.filter(l => l.id !== oc.id));
                feitas++;
            }
            notify(ocs.length > 1
                ? 'Ocupações encerradas. O histórico foi preservado.'
                : 'Ocupação encerrada. O histórico foi preservado.');
        } catch (e: any) {
            const parcial = feitas > 0 ? ` (${feitas} de ${ocs.length} já encerrada${feitas === 1 ? '' : 's'})` : '';
            notify((e?.message || 'Erro ao encerrar a ocupação.') + parcial, 'error');
        }
    };

    /**
     * Concede o acesso ao condomínio pelo PORTAL DO CLIENTE, num gesto só:
     * garante o link e liga a aba Condomínio.
     *
     * Substituiu o "gerar link do Portal do Condômino" como ação primária
     * (decisão de 01/09). O portal antigo continua no ar, mas deixou de ser o
     * que se emite — e o link do cliente é um por PESSOA, não por ocupação:
     * quem tem 3 salas passa a ter 1 link que mostra as 3.
     *
     * ⚠️ Quem JÁ tem link vivo não ganha outro. Regenerar derrubaria o acesso
     * que a pessoa usa para contratos e cobranças, coisas que nada têm a ver
     * com condomínio.
     */
    const concederAcesso = async (linha: UnitOccupancyRow) => {
        const atual = acessoCliente[linha.client_id];
        const soFaltaAba = !!atual?.ativo && !atual.abaLigada;
        const ok = await confirm({
            title: soFaltaAba ? 'Mostrar o condomínio para este cliente?' : 'Conceder acesso ao portal?',
            message: soFaltaAba
                ? `${linha._client_name} já entra no Portal do Cliente. Falta ligar a aba Condomínio — o link atual continua o MESMO.`
                : `${linha._client_name} recebe o link do Portal do Cliente, com a aba Condomínio ligada. Um link por pessoa: mostra todas as unidades dela.`,
            confirmLabel: soFaltaAba ? 'Ligar a aba' : 'Conceder acesso',
        });
        if (!ok) return;
        try {
            const { url, tokenNovo } = await condominioAcessoService.conceder(linha.client_id, orgId);
            // §22 — costura no estado local; recarregar a aba jogaria fora
            // ordenação, busca e rolagem por causa de um link.
            setAcessoCliente(prev => ({
                ...prev,
                [linha.client_id]: {
                    ativo: true,
                    expiraEm: prev[linha.client_id]?.expiraEm ?? null,
                    abaLigada: true,
                },
            }));
            try {
                await navigator.clipboard.writeText(url);
                notify(tokenNovo
                    ? 'Acesso concedido e link copiado. Vale por 90 dias.'
                    : 'Aba ligada. O link que o cliente já tem passa a mostrar o condomínio.');
            } catch {
                // Clipboard bloqueado (http, permissão): o link não pode se
                // perder por causa disso.
                notify(`Acesso concedido: ${url}`);
            }
        } catch (e: any) {
            notify(e?.message || 'Erro ao conceder o acesso.', 'error');
        }
    };

    /** Copia o link de quem já tem acesso, sem tocar em nada. */
    const copiarLinkDoCliente = async (linha: UnitOccupancyRow) => {
        try {
            const tok = await clientPortalService.getTokenForClient(linha.client_id);
            if (!tok?.token) { notify('Este cliente não tem link ativo.', 'error'); return; }
            const url = clientPortalService.buildPortalUrl(tok.token);
            try { await navigator.clipboard.writeText(url); notify('Link copiado.'); }
            catch { notify(`Link: ${url}`); }
        } catch (e: any) {
            notify(e?.message || 'Erro ao buscar o link.', 'error');
        }
    };

    /**
     * O interruptor da coluna Portal. Ligado = a pessoa VÊ o condomínio agora.
     *
     * Desligar tira a aba Condomínio do portal. O token NÃO é revogado: o link
     * é um por pessoa e carrega contratos, cobranças e documentos.
     * Ligar é sempre `concederAcesso` (que já sabe distinguir "falta a aba" de
     * "falta o link") — inclusive no estado `AGUARDA_ABA`.
     */
    const alternarPortal = async (linha: UnitOccupancyRow, estado: EstadoDeAcesso) => {
        if (alternandoPortal.has(linha.id)) return;
        const marcar = (ligado: boolean) => setAlternandoPortal(prev => {
            const proximo = new Set(prev);
            if (ligado) proximo.add(linha.id); else proximo.delete(linha.id);
            return proximo;
        });

        marcar(true);
        try {
            if (!estado.ve) {
                await concederAcesso(linha);
                return;
            }
            const ok = await confirm({
                title: 'Esconder o condomínio deste cliente?',
                message: `A aba Condomínio sai do Portal do Cliente de ${linha._client_name}. O link dele continua valendo para contratos, cobranças e documentos — só o prédio deixa de aparecer.`,
                variant: 'warning',
                confirmLabel: 'Desligar a aba',
            });
            if (!ok) return;
            const desligou = await condominioAcessoService.desligarAba(linha.client_id);
            if (!desligou) {
                notify('Este cliente não tem abas configuradas e a categoria dele não define um conjunto padrão. Ajuste as abas no cadastro do cliente.', 'error');
                return;
            }
            // §22 — costura no estado local; recarregar a aba jogaria fora
            // ordenação, busca e rolagem por causa de um interruptor.
            setAcessoCliente(prev => ({
                ...prev,
                [linha.client_id]: {
                    ativo: prev[linha.client_id]?.ativo ?? true,
                    expiraEm: prev[linha.client_id]?.expiraEm ?? null,
                    abaLigada: false,
                },
            }));
            notify('Aba Condomínio desligada. O link do cliente continua valendo.');
        } catch (e: any) {
            notify(e?.message || 'Erro ao alterar o acesso ao condomínio.', 'error');
        } finally {
            marcar(false);
        }
    };

    const excluir = async (ocs: UnitOccupancyRow[]) => {
        if (ocs.length === 0) return;
        const varios = ocs.length > 1;
        const ok = await confirm({
            title: varios ? `Excluir os ${ocs.length} registros?` : 'Excluir o registro?',
            message: varios
                // A linha junta papéis e a exclusão apaga todos — dito antes,
                // porque quem errou um papel só deve encerrar aquele.
                ? `Isso apaga de vez as ocupações de ${ocs[0]._client_name} como ${listarPapeis(ocs)}, sem deixar histórico. Use só para corrigir um cadastro errado — para tirar um papel só, use "Encerrar só como…" no menu.`
                : 'Isso apaga a ocupação de vez, sem deixar histórico. Use só para corrigir um cadastro errado — para registrar a saída de alguém, encerre a ocupação.',
            variant: 'danger',
            confirmLabel: 'Excluir',
        });
        if (!ok) return;
        let feitas = 0;
        try {
            for (const oc of ocs) {
                await unitOccupancyService.remove(oc.id);
                setLinhas(prev => prev.filter(l => l.id !== oc.id));
                feitas++;
            }
            notify(varios ? 'Registros excluídos.' : 'Registro excluído.');
        } catch (e: any) {
            const parcial = feitas > 0 ? ` (${feitas} de ${ocs.length} já excluído${feitas === 1 ? '' : 's'})` : '';
            notify((e?.message || 'Erro ao excluir o registro.') + parcial, 'error');
        }
    };

    return (
        <div className="space-y-6">
            {/* KPIs — §4, cor semântica por indicador */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">
                <KpiCard label="PESSOAS VINCULADAS" value={kpis.total} icon={<Users className="w-5 h-5" />} color="blue" />
                <KpiCard label="PROPRIETÁRIOS" value={kpis.proprietarios} icon={<UserCheck className="w-5 h-5" />} color="indigo" />
                <KpiCard
                    label="UNIDADES OCUPADAS"
                    value={`${kpis.ocupadas} / ${unidades.length}`}
                    icon={<Home className="w-5 h-5" />}
                    color="emerald"
                />
                <KpiCard
                    label="SEM RESPONSÁVEL"
                    value={kpis.semResponsavel}
                    sub={kpis.semResponsavel > 0 ? 'Unidades sem quem receba a cobrança' : undefined}
                    icon={<Wallet className="w-5 h-5" />}
                    color={kpis.semResponsavel > 0 ? 'amber' : 'gray'}
                />
            </div>

            {/* Banner de erro fica FORA do card acoplado (§5.2) */}
            {erro && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-[10px] px-4 py-3 text-sm">
                    {erro}
                </div>
            )}

            {/* Card acoplado: toolbar + tabela lendo como um bloco só (§5.2) */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="p-2 border-b border-gray-100 bg-white">
                    <div className="flex flex-wrap gap-2.5 items-center">
                        <div className="relative flex-[1_1_16rem] min-w-0">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por pessoa, unidade, torre, documento ou papel..."
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                            />
                        </div>

                        <button
                            onClick={() => setIncluirEncerradas(v => !v)}
                            className={`flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] text-sm font-medium transition-all active:scale-95 whitespace-nowrap ${
                                incluirEncerradas ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white'
                            }`}
                            title="Ocupação encerrada é histórico: some da lista por padrão, mas nunca é apagada"
                        >
                            <DoorOpen className="w-4 h-4" />
                            Incluir encerradas
                        </button>

                        <button
                            onClick={carregar}
                            className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                            title="Recarregar"
                        >
                            <RefreshCw className="w-4 h-4" />
                        </button>

                        <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

                        <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                            <ColumnConfigButton
                                columns={COLUMNS}
                                visibleColumns={tableColumns.visibleColumns}
                                showColumnConfig={tableColumns.showColumnConfig}
                                onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                onToggleColumn={tableColumns.toggleColumn}
                                onReset={tableColumns.resetColumns}
                            />
                            {/* §6.1.2 — ajusta a largura ao conteúdo sob comando, nunca
                                automático: recalcular a cada tecla da busca faria as
                                colunas dançarem. Fica junto do menu de colunas porque os
                                dois são "configurar as colunas". */}
                            <button
                                onClick={() => cols.autoFit()}
                                className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                title="Ajustar largura das colunas ao conteúdo"
                            >
                                <MoveHorizontal className="w-4 h-4" />
                            </button>
                        </div>

                        <button
                            onClick={abrirImportacao}
                            className="flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] text-sm font-medium text-gray-600 hover:bg-gray-100 transition-all active:scale-95 shrink-0 whitespace-nowrap"
                            title="Traz quem já está declarado nos contratos de locação e de venda"
                        >
                            <Download className="w-4 h-4" />
                            Importar do Comercial
                        </button>

                        {/* A ação primária mora na linha do título (§17). O botão só
                            reaparece aqui se a tela não tiver onde pendurá-la. */}
                        {!registrarAcaoDoTitulo && (
                            <button
                                onClick={abrirNova}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                            >
                                <Plus className="w-[15px] h-[15px]" />
                                Nova ocupação
                            </button>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div className="text-center py-12">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                        <p className="mt-2 text-gray-500">Carregando...</p>
                    </div>
                ) : filtradas.length === 0 ? (
                    <div className="text-center py-12">
                        <Users className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                        {/* A tabela agora parte das UNIDADES, então vazia só quando o
                            empreendimento não tem nenhuma — "sem ocupação" deixou de
                            ser tela em branco e virou linha rotulada. */}
                        <h3 className="text-lg font-bold text-gray-900 mb-2">
                            {unidades.length === 0 ? 'Nenhuma unidade cadastrada' : 'Nenhum resultado'}
                        </h3>
                        <p className="text-sm text-gray-500 max-w-md mx-auto">
                            {unidades.length === 0
                                ? 'As unidades vêm do Empreendimento, na aba Torres e Unidades. Sem elas não há o que ocupar.'
                                : 'Tente ajustar a busca.'}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-auto max-h-[70vh]">
                        {/* §6.1 — table-layout fixed + largura = soma das colunas (nunca
                            w-full, que fazia o navegador redistribuir a folga e arrastar
                            uma borda mexer na coluna vizinha). O `minWidth: 100%` estica
                            até o container e a folga vai toda para o <col /> espaçador. */}
                        <table ref={cols.tableRef} data-fixas={1} className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
                            <colgroup>
                                {colunasVisiveis.map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${cols.getWidth(key)}px` }} />
                                ))}
                                {/* §6.1.1 — espaçador ANTES de "Ações": absorve a folga no
                                    meio, senão ela fica à direita de "Ações", que passa a
                                    andar a cada arraste e desalinha da toolbar acima. */}
                                <col />
                                <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
                            </colgroup>
                            {/* Ordem vem de `colunasVisiveis`: arrastar um cabeçalho
                                (onMoveColumn) reordena e persiste, estilo ClickUp. */}
                            <thead>
                                <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {colunasVisiveis.map(key => {
                                        const def = COLUMN_HEADERS[key];
                                        if (!def) return null;
                                        return (
                                            <SortableHeader key={key} colKey={key} label={def.label} uppercase={false}
                                                sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection}
                                                onSort={tableColumns.handleColumnSort}
                                                onMoveColumn={tableColumns.moveColumn}
                                                className={def.className}>
                                                <cols.ResizeHandle colKey={key} />
                                            </SortableHeader>
                                        );
                                    })}
                                    {/* espaçador — casa com o <col /> sem largura, na mesma ordem */}
                                    <th aria-hidden="true" className="border-r border-gray-100" />
                                    <th className="px-6 py-2 text-right relative overflow-hidden text-table-header font-semibold text-gray-500">
                                        Ações
                                        <cols.ResizeHandle colKey="actions" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {filtradas.map(l => {
                                    const o = l.ocupacao;
                                    const e = o ? acessoDa(o) : null;
                                    return (
                                    <tr key={l.key} className={`hover:bg-blue-50/50 transition-colors group ${o?.ended_at ? 'opacity-60' : ''}`}>
                                        {colunasVisiveis.map(key => (
                                            <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                {renderOcupacaoCell(key, l, e, alternarPortal, o ? alternandoPortal.has(o.id) : false)}
                                            </td>
                                        ))}
                                        {/* espaçador — casa com o <col /> sem largura, antes de "Ações" */}
                                        <td aria-hidden="true" className="border-r border-gray-100"></td>
                                        <td className="px-6 py-2.5 text-right">
                                            <div className="flex items-center justify-end gap-1.5" onClick={ev => ev.stopPropagation()}>
                                                {/* "Conceder acesso"/"Ligar a aba" saiu daqui: virou o
                                                    interruptor da coluna Portal, e o mesmo ato em dois
                                                    lugares da linha é o §18. Sobra o que o interruptor
                                                    não faz: entregar o link a quem já tem acesso. */}
                                                {o && !o.ended_at && e?.ve && (
                                                    <ActionIconButton
                                                        kind="share"
                                                        title="Copiar o link do portal"
                                                        icon={<LinkIcon className="w-4 h-4" />}
                                                        onClick={() => copiarLinkDoCliente(o)}
                                                    />
                                                )}
                                                {o && !o.ended_at && (
                                                    <ActionIconButton
                                                        kind="edit"
                                                        title={l.ocupacoes.length > 1
                                                            ? `Encerrar ocupação (${papeisDaLinha(l)})`
                                                            : 'Encerrar ocupação'}
                                                        icon={<DoorOpen className="w-4 h-4" />}
                                                        onClick={() => encerrar(l.ocupacoes)}
                                                    />
                                                )}
                                                {o && (
                                                    /* Só a ponte para o portal e a exclusão do registro. O
                                                       "Revogar link de condômino" saiu em 23/09/2026 com o
                                                       portal legado: não há mais link de condômino a revogar. */
                                                    <InlineDisclosureMenu
                                                        menuItems={[
                                                            // Ida para o outro lado da ponte: o portal onde
                                                            // esta pessoa de fato vê o condomínio.
                                                            ...(acessoCliente[o.client_id]?.ativo ? [{
                                                                icon: <ExternalLink className="w-[18px] h-[18px]" />,
                                                                label: 'Ver no Portal do Cliente',
                                                                onClick: () => navigateToFocus('client-properties', o.client_id, 'CLIENTE_CONDOMINIO'),
                                                            }] : []),
                                                            // Linha com mais de um papel: encerrar UM sem
                                                            // perder os outros (ex.: deixou de ser o
                                                            // responsável financeiro, segue proprietário).
                                                            ...(l.ocupacoes.length > 1 && !o.ended_at
                                                                ? l.ocupacoes.map(oc => ({
                                                                    icon: <DoorOpen className="w-[18px] h-[18px]" />,
                                                                    label: `Encerrar só como ${ROLE_LABELS[oc.role]}`,
                                                                    onClick: () => encerrar([oc]),
                                                                }))
                                                                : []),
                                                        ]}
                                                        showDelete
                                                        onDelete={() => excluir(l.ocupacoes)}
                                                    />
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Criar ocupação — painel lateral, o padrão para item de lista (UI_PATTERNS §3) */}
            <Sheet open={sheetAberto} onClose={() => setSheetAberto(false)} size="lg">
                <SheetHeader onClose={() => setSheetAberto(false)}>
                    <SheetTitle>Nova ocupação</SheetTitle>
                    <SheetDescription>{empreendimento.name}</SheetDescription>
                </SheetHeader>
                <SheetPanel className="p-6">
                    <div className="space-y-4">
                        <div>
                            <label className="text-xs font-semibold text-slate-500">Unidade</label>
                            <select
                                value={form.unit_id}
                                onChange={e => setForm(f => ({ ...f, unit_id: e.target.value }))}
                                className="mt-1 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none enabled:hover:border-gray-400"
                            >
                                <option value="">Selecione a unidade</option>
                                {unidades.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}
                            </select>
                        </div>

                        <div>
                            <label className="text-xs font-semibold text-slate-500">Pessoa</label>
                            <div className="mt-1">
                                <ClientSelect
                                    clients={clientes}
                                    value={form.client_id}
                                    onChange={v => setForm(f => ({ ...f, client_id: v }))}
                                    icon={null}
                                    title="Selecionar Pessoa"
                                    placeholder="Selecione a pessoa"
                                    triggerClassName="w-full h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-normal focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none enabled:hover:border-gray-400"
                                />
                            </div>
                            <p className="text-xs text-gray-400 mt-1">
                                Morador e inquilino também são cadastrados em Clientes — é lá que mora a dedup por CPF/CNPJ.
                            </p>
                        </div>

                        <div>
                            <label className="text-xs font-semibold text-slate-500">Papel</label>
                            <select
                                value={form.role}
                                onChange={e => setForm(f => ({ ...f, role: e.target.value as OccupancyRole }))}
                                className="mt-1 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none enabled:hover:border-gray-400"
                            >
                                {(Object.keys(ROLE_LABELS) as OccupancyRole[]).map(r => (
                                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                                ))}
                            </select>
                            <p className="text-xs text-gray-400 mt-1">{ROLE_HINTS[form.role]}</p>
                        </div>

                        <div>
                            <label className="text-xs font-semibold text-slate-500">Entrada</label>
                            <input
                                type="date"
                                value={form.started_at}
                                onChange={e => setForm(f => ({ ...f, started_at: e.target.value }))}
                                className="mt-1 w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none enabled:hover:border-gray-400"
                            />
                        </div>

                        <div>
                            <label className="text-xs font-semibold text-slate-500">Observações</label>
                            <textarea
                                value={form.notes}
                                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                rows={3}
                                className="mt-1 w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm font-normal focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none enabled:hover:border-gray-400"
                            />
                        </div>
                    </div>
                </SheetPanel>
                <SheetFooter>
                    <button
                        onClick={() => setSheetAberto(false)}
                        className="h-9 px-3.5 rounded-[6px] text-sm font-medium text-gray-600 hover:bg-gray-100 transition-all"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={salvar}
                        disabled={salvando}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50"
                    >
                        {salvando ? 'Salvando...' : 'Salvar ocupação'}
                    </button>
                </SheetFooter>
            </Sheet>

            {/* Prévia da importação — mostra o que SERIA criado antes de gravar */}
            <Sheet open={importOpen} onClose={() => setImportOpen(false)} size="2xl">
                <SheetHeader onClose={() => setImportOpen(false)}>
                    <SheetTitle>Importar do Comercial</SheetTitle>
                    <SheetDescription>
                        Quem já está nos contratos vira ocupação. Nada é gravado até você confirmar.
                    </SheetDescription>
                </SheetHeader>
                <SheetPanel className="p-6">
                    {/* A ÂNCORA É A UNIDADE DO EMPREENDIMENTO. Uma linha por
                        unidade — inclusive as sem ninguém encontrado. Unidade que
                        some da lista vira defeito invisível: foi assim que a
                        importação de vendas pareceu quebrada em 14/08/2026.
                        A linha sem candidata NÃO tem checkbox: ela está aqui para
                        dizer onde falta cadastro, não para ser importada. */}
                    {carregandoPreview ? (
                        <div className="text-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                            <p className="mt-2 text-gray-500">Lendo o Comercial...</p>
                        </div>
                    ) : !preview || preview.rows.length === 0 ? (
                        <div className="text-center py-12">
                            <Download className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma unidade</h3>
                            <p className="text-sm text-gray-500 max-w-md mx-auto">
                                Este condomínio não tem unidades cadastradas. Elas vêm do
                                Empreendimento, na aba Torres e Unidades.
                            </p>
                        </div>
                    ) : (
                        <StandardTable<LinhaImport>
                            storageKey="condominio:ocupacoes:importar"
                            columns={COLUNAS_IMPORT}
                            rows={linhasImport}
                            rowKey={l => l.chave}
                            dense
                            maxHeight="58vh"
                            searchText={l => `${l.unidade} ${l.pessoa} ${l.papel} ${l.origem} ${l.situacao} ${l.motivo}`}
                            searchPlaceholder="Buscar por unidade, pessoa ou papel..."
                            selection={{
                                selected: selecionadas,
                                onChange: setSelecionadas,
                                canSelect: l => l.candidata !== null,
                            }}
                            renderCell={(key, l) => {
                                if (key === 'unidade') {
                                    // Identificador curto: uma linha. Quem quebra é
                                    // nome de pessoa (texto livre), não "Torre A · 11".
                                    return <span className="text-sm font-normal text-gray-700 whitespace-nowrap">{l.unidade}</span>;
                                }
                                if (key === 'pessoa') {
                                    // Nome é texto livre: QUEBRA linha, não trunca —
                                    // nome cortado é lido como coluna cortada.
                                    return l.pessoa
                                        ? <span className="text-sm font-normal text-gray-700 break-words">{l.pessoa}</span>
                                        : <span className="text-sm font-normal text-gray-400">—</span>;
                                }
                                if (key === 'papel') {
                                    // §8 — texto colorido, sem pílula.
                                    return l.candidata
                                        ? <span className={`text-sm font-normal ${ROLE_TEXT_COLOR[l.candidata.role]}`}>{l.papel}</span>
                                        : <span className="text-sm font-normal text-gray-400">—</span>;
                                }
                                if (key === 'origem') {
                                    return <span className="text-sm font-normal text-gray-600 break-words">{l.origem || '—'}</span>;
                                }
                                if (key === 'desde') {
                                    return <span className="text-sm font-normal text-gray-600">{l.desde || '—'}</span>;
                                }
                                if (key === 'motivo') {
                                    return l.motivo
                                        ? <span className="text-sm font-normal text-gray-600 break-words">{l.motivo}</span>
                                        : <span className="text-sm font-normal text-gray-400">—</span>;
                                }
                                // Situação: §8, texto colorido sem pílula. O âmbar
                                // não é erro — é "não vai entrar nesta importação".
                                return <span className={`text-sm font-normal ${l.tom}`}>{l.situacao}</span>;
                            }}
                            footer={
                                <div className="px-3 py-2.5 border-t border-gray-200 bg-gray-50 text-sm font-normal text-gray-600">
                                    {preview.unidadesComPessoa} de {preview.unidadesTotal} unidades com pessoa encontrada
                                    {preview.unidadesEmNegociacao > 0 && ` · ${preview.unidadesEmNegociacao} em negociação`}
                                    {` · ${preview.candidatas.length} ocupaç${preview.candidatas.length === 1 ? 'ão' : 'ões'} a criar`}
                                </div>
                            }
                        />
                    )}
                </SheetPanel>
                <SheetFooter>
                    <button
                        onClick={() => setImportOpen(false)}
                        className="h-9 px-3.5 rounded-[6px] text-sm font-medium text-gray-600 hover:bg-gray-100 transition-all"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={aplicarImportacao}
                        disabled={importando || selecionadas.size === 0}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:opacity-50"
                    >
                        {importando
                            ? 'Importando...'
                            /* Conta OCUPAÇÕES, que é o que foi marcado linha a linha —
                               dizer "N unidades" com 3 marcadas na mesma unidade
                               contaria outra coisa. */
                            : `Importar ${selecionadas.size} ocupaç${selecionadas.size === 1 ? 'ão' : 'ões'}`}
                    </button>
                </SheetFooter>
            </Sheet>

            {notification && (
                <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                    notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {notification.message}
                </div>
            )}
        </div>
    );
};

export default OcupacoesTab;
