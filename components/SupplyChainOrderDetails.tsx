import { useApagarAviso } from '../hooks/useApagarAviso';
import React from 'react';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import { Package, Truck, Printer, ArrowLeft, Building2, HandCoins, Search, ChevronRight, FileText, Download, CheckCircle2, X, ExternalLink, Gavel, Clock, Plus, Loader2, MessageCircle, Zap, AlertCircle, AlertTriangle, RefreshCw, MoveHorizontal, ClipboardCheck, Scale, Paperclip } from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { TabsBar, type TabsBarItem } from './ui/TabsBar';
import AvisoPedidoFast from './suprimentos/AvisoPedidoFast';
import { useConfirm } from './ui/confirm';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedScopedSearch, useResizableColumns } from './ui/TableUtils';
import { PurchaseOrder, PurchaseOrderComprador, PurchaseOrderItem, PedidoFinanceiro } from '../types';
import { orderService } from '../services/orderService';
import { getOrderNumberLockReason, regenerateOrderNumber } from '../services/orderNumberRegenService';
import { receiptService, PurchaseReceipt, anterioresDosRecibos } from '../services/receiptService';
import { whatsappService } from '../services/whatsappService';
import { whatsappOpenwaService, ErroWhatsappOpenwa, type SituacaoOpenwa } from '../services/whatsappOpenwaService';
import {
    escolherCanalDoPedido, conexaoAceitaEnvio, rotuloDoLogWhatsapp, comandoParaTentativa, comandoAposErro,
    type ComandoGuardado,
} from '../utils/canalWhatsappDoPedido';
import { podeUsarWhatsappEmpresa } from '../utils/permissaoWhatsappEmpresa';
import { normalizarTelefoneWhatsapp } from '../utils/whatsappPedido';
import { vinculosDoUsuario } from '../utils/modulosPermitidos';
import { temAcessoTotal } from '../lib/acessoTotal';
import { useStore } from '../store/useStore';
import { avisoDeTokenLegado } from '../lib/whatsappLegado';
import { discrepancyService, PurchaseDiscrepancy, DiscrepancyStatus } from '../services/discrepancyService';
import { notificationLogService, NotificationLogEntry } from '../services/notificationLogService';
import { supplierService } from '../services/supplierService';
import { projectService } from '../services/projectService';
import { ThreeWayMatchPanel } from './ThreeWayMatchPanel';
import OrderLifeline, { OrderStatus } from './OrderLifeline';
import OrderChat from './OrderChat';
import OrderReceiptModal from './OrderReceiptModal';
import { aguardandoDecisaoDoRetido, podeReceber, rotuloDoProblema, saldoPorItem } from '../lib/recebimento';
import BotaoReceberPedido from './suprimentos/BotaoReceberPedido';
import { criarFonteRecebimento, fraseDoFinanceiro } from '../services/recebimentoFonte';
import { ehFob, rotuloStatusLogistico, situacaoDaRetirada } from '../utils/formaEntrega';
import { hojeLocal } from '../utils/baixaRecebivel';
import { retiradaPedidoService, type ColaboradorRetirada, type RetiradaDoPedido } from '../services/retiradaPedidoService';
import AutorizadosRetiradaFornecedor from './supplier/AutorizadosRetiradaFornecedor';
import { formatarCpf, itensParaAutorizar, itensRetiradoPor, motivoRetiradaDesligada } from '../utils/retiradaPedido';
import HierarchicalSelect from './HierarchicalSelect';
import { storageService } from '../services/storageService';
import { profileService } from '../services/profileService';
import NegotiationHub from './NegotiationHub';
import SupplyChainOrderForm from './SupplyChainOrderForm';
import { supplierPortalTokenService } from '../services/supplierPortalTokenService';
import { pedidoCompradorService } from '../services/pedidoCompradorService';
import { pedidoFinanceiroService } from '../services/pedidoFinanceiroService';
import PedidoParcelasComprador from './PedidoParcelasComprador';
import PedidoDocumentos from './suprimentos/PedidoDocumentos';
import { pedidoDocumentoService } from '../services/pedidoDocumentoService';
import type { DocumentoPedido } from '../lib/pedidoDocumentos';
import { PAYABLE_STATUS } from './supplier/portal/status';
import { fmtDate } from './portal/PortalKit';
import { reciboPagamentoPortalService, rotuloRecibo } from '../services/reciboPagamentoPortalService';
import { ehCompradorDoPedido } from '../utils/pedidoPerfil';
import { round2 } from '../utils/financialMath';
import { fornecedorPodeCotar, temCotacao, totalEfetivoDoPedido, totalReferenciaDoPedido, valorEfetivoDoItem } from '../utils/pedidoItemValor';
import MoneyCentsInput from './ui/MoneyCentsInput';
import { useMateriaisControlados } from '../hooks/useMateriaisControlados';
import MaterialControladoCampo, { SeloControlado, nomeDoMaterial } from './suprimentos/MaterialControladoCampo';
import { comMarca, marcaAoSalvar, sugerirMaterial } from '../utils/qualidadeSiac';

interface SupplyChainOrderDetailsProps {
    orderId: string;
    onBack: () => void;
    initialView?: 'details' | 'logistics';
    currentUser?: { email: string; name: string };
    /**
     * Acesso via link público (sem login) — mesmo padrão do Portal do Parceiro.
     * Nesse modo, ações administrativas (excluir/duplicar pedido, editar item,
     * automação, WhatsApp, chat interno, três vias) ficam indisponíveis — só o
     * que é fluxo do próprio fornecedor (ver pedido, confirmar/negociar,
     * anexar NFe) passa pelo token.
     */
    portalToken?: string;
    /**
     * QUEM está lendo o pedido — e é isto, não a presença de `portalToken`, que
     * decide o que a tela mostra.
     *
     * A distinção não é purismo. O fornecedor tem DUAS portas de entrada: o link
     * público (com token) e a sessão normal no app (`ProfileGroup.SUPPLIER`, via
     * `AppRouter` → `SupplierDashboard`). Na segunda ele não tem token — e
     * enquanto os cortes desta tela eram escritos `!portalToken`, ele caía no
     * ramo do COMPRADOR e recebia o formulário de edição do pedido, o 3-Way
     * Match e as dimensões contábeis (conta de pagamento, centro de custo, plano
     * de contas). O gate por ausência de token cobria só metade dos
     * fornecedores, e a metade que escapava não dava erro nenhum: entregava dado
     * demais, calada.
     *
     * `portalToken` continua existindo, mas só responde "por onde os dados
     * entram" (RPC de token × service com sessão), nunca "o que aparece".
     */
    perfil?: 'comprador' | 'fornecedor';
    /**
     * Cor de acento. `indigo` é o padrão do app; `portal` é o coral do
     * vocabulário dos portais externos (§24), usado na visão do fornecedor.
     * Cores SEMÂNTICAS (emerald de sucesso, red de erro, cor do status do
     * pedido) NÃO entram aqui — valem igual nos dois contextos.
     */
    accent?: 'indigo' | 'portal';
}

// Cada variante escrita por extenso — o JIT do Tailwind não enxerga classe
// montada em runtime.
const ACCENTS = {
    indigo: {
        text: 'text-indigo-600',
        icon: 'text-indigo-500',
        softHoverOnGray: 'hover:text-indigo-600 hover:bg-indigo-50',
        panel: 'bg-indigo-50/50 border-indigo-100/50',
        chip: 'bg-indigo-50',
        chipAlt: 'bg-blue-50',
        chipAltIcon: 'text-blue-500',
        chipAltPill: 'bg-blue-100 text-blue-600',
        barSoft: 'bg-indigo-100',
        solid: 'bg-indigo-600 shadow-indigo-100',
        // Botão primário §17 (compacto) desta tela — sem sombra/glow.
        solidBtn: 'bg-indigo-600 hover:bg-indigo-700',
        onSolid: 'text-indigo-600',
        ring: 'focus:ring-indigo-500',
        borderHover: 'hover:border-indigo-500',
        spinner: 'border-blue-600',
        negotiateBtn: 'bg-amber-50 text-amber-600 hover:bg-amber-100 border-amber-100',
        onSolidSecondary: 'bg-amber-500 text-white hover:bg-amber-600 border border-amber-400',
    },
    portal: {
        text: 'text-[#C24428]',
        icon: 'text-[#E1553C]',
        softHoverOnGray: 'hover:text-[#C24428] hover:bg-[#FDEDE8]',
        panel: 'bg-[#FDF8F6] border-[#F3D9D1]',
        chip: 'bg-[#FDEDE8]',
        chipAlt: 'bg-[#FDEDE8]',
        chipAltIcon: 'text-[#E1553C]',
        chipAltPill: 'bg-[#FDEDE8] text-[#C24428]',
        barSoft: 'bg-[#FDEDE8]',
        solid: 'bg-[#E1553C] shadow-[#F3D9D1]',
        // Coral do §24 — mesmo par do `drillPrimaryBtn` de SupplierDashboard.
        solidBtn: 'bg-[#E1553C] hover:bg-[#C8452E]',
        onSolid: 'text-[#C24428]',
        ring: 'focus:ring-[#E1553C]',
        borderHover: 'hover:border-[#E1553C]',
        spinner: 'border-[#E1553C]',
        negotiateBtn: 'bg-[#FDEDE8] text-[#C24428] hover:bg-[#FBE0D8] border-[#F3D9D1]',
        // Dentro do card sólido coral, âmbar brigaria — usa a mesma superfície
        // translúcida do botão "Negociar Condições".
        onSolidSecondary: 'bg-white/10 text-white hover:bg-white/20 border border-white/20',
    },
} as const;

// §2 — colunas da tabela "Itens do Pedido", definidas FORA do componente.
// Todas ordenáveis (§6.3): cada uma é um valor único comparável. "Ações" é
// estrutural, nunca ordenável, e fica fora da engrenagem de colunas.
//
// §6.1 — decisão sobre redimensionamento REVISTA em 2026-09-09, a pedido do
// usuário ("incluir botão de ajuste de largura de colunas nas 3 tabelas da aba
// itens do pedido").
//
// A decisão anterior era não redimensionar: 6 colunas curtas num card que já
// rolava horizontalmente. O que ela não pesava é a coluna Descrição, que
// recebe texto SINAPI de 4 linhas ("ESTACA HÉLICE CONTÍNUA, DIÂMETRO DE 30 CM,
// INCLUSO CONCRETO FCK=30MPA E ARMADURA MÍNIMA...") e empurra as colunas de
// valor para fora da vista. Aí a largura vira problema real, e o §6.1.2 diz
// que a saída é o auto-ajuste sob comando — não largura fixa chutada.
//
// Adotado, o §6.1 exige o pacote inteiro: colgroup, largura = soma exata (nunca
// w-full), espaçador ANTES de "Ações" (§6.1.1) e alça em toda coluna de dado.
// Resize parcial é inconsistência visível.
const ITEM_COLUMNS: ColumnConfig[] = [
    { key: 'code', label: 'Código', sortable: true },
    { key: 'description', label: 'Descrição', sortable: true },
    { key: 'quantity', label: 'Qtd', sortable: true },
    { key: 'unit', label: 'Un', sortable: true },
    { key: 'unitPrice', label: 'Unitário', sortable: true },
    { key: 'total', label: 'Total', sortable: true },
    // Par COTADO (utils/pedidoItemValor): importado da cotação quando o pedido
    // nasce dela; senão vazio, para o fornecedor preencher no portal.
    { key: 'quotedUnitPrice', label: 'Unit. cotação', sortable: true },
    { key: 'quotedTotal', label: 'Total cotação', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Larguras padrão (§6.1). São o ponto de partida; o botão de auto-ajuste
// (§6.1.2) mede o conteúdo real, que é o que resolve a Descrição longa.
// Nove colunas somam 1.065px — cabe no card do detalhe e no portal (1440 de
// viewport) sem rolagem lateral; com as larguras antigas as duas colunas de
// cotação ficavam escondidas atrás da borda do card.
const DEFAULT_ITEM_COL_WIDTHS: Record<string, number> = {
    code: 100, description: 260, quantity: 70, unit: 70,
    unitPrice: 115, total: 115, quotedUnitPrice: 115, quotedTotal: 120, actions: 100,
};

// Metadados por coluna, para o <thead> e os <td> saírem de
// `orderedVisibleColumns` (a ordem que o usuário arrasta) em vez de uma
// sequência fixa de JSX — mesmo desenho de SupplyChainOrderList.
const ITEM_COLUMN_HEADERS: Record<string, { label: string; className: string }> = {
    code: { label: 'Código', className: 'px-6 py-2 border-r border-gray-100' },
    description: { label: 'Descrição', className: 'px-6 py-2 border-r border-gray-100' },
    quantity: { label: 'Qtd', className: 'px-6 py-2 border-r border-gray-100 text-right' },
    unit: { label: 'Un', className: 'px-6 py-2 border-r border-gray-100 text-right' },
    unitPrice: { label: 'Unitário', className: 'px-6 py-2 border-r border-gray-100 text-right' },
    total: { label: 'Total', className: 'px-6 py-2 border-r border-gray-100 text-right' },
    quotedUnitPrice: { label: 'Unit. cotação', className: 'px-6 py-2 border-r border-gray-100 text-right' },
    quotedTotal: { label: 'Total cotação', className: 'px-6 py-2 border-r border-gray-100 text-right' },
};

const ITEM_CELL_ALIGN: Record<string, string> = {
    code: '', description: '', quantity: 'text-right', unit: 'text-right', unitPrice: 'text-right', total: 'text-right',
    quotedUnitPrice: 'text-right', quotedTotal: 'text-right',
};

const formatBRL = (valor: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);

// Valor comparável de cada coluna, para a ordenação do §6.3. Número ordena como
// número (não como texto — "10" antes de "9" é o erro clássico).
const valorDeOrdenacao = (item: PurchaseOrderItem, key: string): string | number => {
    switch (key) {
        case 'code': return item.code ?? '';
        case 'description': return item.description ?? '';
        case 'quantity': return item.quantity ?? 0;
        case 'unit': return item.unit ?? '';
        case 'unitPrice': return item.unitPrice ?? 0;
        case 'total': return item.total ?? 0;
        case 'quotedUnitPrice': return item.quotedUnitPrice ?? 0;
        case 'quotedTotal': return item.quotedTotal ?? 0;
        default: return '';
    }
};

// §8: texto colorido simples — sem pílula, fundo ou uppercase.
const getStatusStyles = (status: string) => {
    switch (status) {
        case 'Rascunho': return 'text-gray-600';
        case 'Enviado': return 'text-blue-600';
        case 'Confirmado': return 'text-emerald-600';
        case 'Separação': return 'text-amber-600';
        case 'Em Trânsito': return 'text-indigo-600';
        case 'Entregue':
        case 'Recebido': return 'text-green-600';
        case 'Divergência': return 'text-red-600';
        case 'Cancelado': return 'text-gray-400';
        default: return 'text-gray-600';
    }
};

// Sub-abas da aba Recebimento (pedido do usuário em 2026-10-19: a aba ficava
// longa mesmo com poucos itens — rastreamento, 3-way match, conferências e
// divergências empilhados). Divergências moram em Conferência: nascem dela e o
// fornecedor responde ali. 3-way match é só do comprador. Documentos (anexos
// do pedido: NF, recibo, comprovante, boleto) entrou em 2026-11-09, a pedido do
// usuário ("pode ficar dentro de recebimento").
type SubAbaRecebimento = 'rastreamento' | 'conferencia' | 'match' | 'documentos';

const SupplyChainOrderDetails: React.FC<SupplyChainOrderDetailsProps> = ({ orderId, onBack, initialView = 'details', currentUser: propUser, portalToken, perfil, accent = 'indigo' }) => {
    const A = ACCENTS[accent];
    // A regra e o porquê dela vivem em `utils/pedidoPerfil.ts` — função pura
    // justamente para poder ter teste próprio.
    const ehComprador = ehCompradorDoPedido({ portalToken, perfil });
    // O fornecedor edita SÓ o par cotado do item, e só enquanto o pedido está
    // em jogo (`fornecedorPodeCotar`). Calculado mais abaixo, quando `order`
    // existe — ver `fornecedorPodeEditarCotacao`.
    const [showReceiptModal, setShowReceiptModal] = React.useState(false);
    // Recebimento e retirada gravam pela Edge `pedido-recebimento` (uma regra com o celular e o link).
    const fonteRecebimento = React.useMemo(() => criarFonteRecebimento({}), []);
    // FOB: o comprador registra a retirada no Rastreamento logístico (o
    // fornecedor não tem ação na logística do FOB — utils/formaEntrega).
    const [dataRetirada, setDataRetirada] = React.useState(() => hojeLocal());
    const [registrandoRetirada, setRegistrandoRetirada] = React.useState(false);
    // Quem pode retirar (vários, de RH › Colaboradores) e quem retirou.
    // Comprador: lista completa + seletor. Fornecedor: `AutorizadosRetiradaFornecedor`.
    const [retirada, setRetirada] = React.useState<RetiradaDoPedido | null>(null);
    const [colaboradoresRetirada, setColaboradoresRetirada] = React.useState<ColaboradorRetirada[]>([]);
    const [retiradoPorId, setRetiradoPorId] = React.useState('');
    const [salvandoAutorizado, setSalvandoAutorizado] = React.useState(false);
    // Abas do pedido (§19.1). O pedido deixou de ter tela de edição separada: o
    // formulário vive DENTRO destas abas, abaixo dos cartões de leitura.
    //  · Dados Gerais  — formulário do pedido (as observações ficam na coluna
    //                     da direita, abaixo do cartão de status)
    //  · Itens do Pedido — tabela do pedido + itens avulsos e materiais da obra
    //  · Financeiro    — condição de pagamento, notas e alocação do gasto
    //  · Recebimento   — rastreamento, 3-way match, comprovantes e divergências
    //  · Comunicação   — chat do pedido com o time de compras
    // Cabeçalho, cartão de status, notificações e chat ficam FORA das abas.
    //
    // `initialView='logistics'` (lista de pedidos e portal do fornecedor pedem
    // "ver a logística deste pedido") não abre mais uma tela própria: abre esta
    // tela já na aba Recebimento, que é onde o rastreamento passou a morar.
    // Ponto do cabeçalho onde o formulário embutido desenha o "Salvar alterações",
    // ao lado de "Negociar" (pedido de 10/11/2026) — ver SupplyChainOrderForm `barraDeAcoes`.
    const [barraSalvar, setBarraSalvar] = React.useState<HTMLDivElement | null>(null);
    // Idem para o "+ Item avulso", na régua de "Itens do pedido" — a tabela
    // "Itens avulsos" do formulário repetia estas linhas (pedido de 10/11/2026).
    const [barraItens, setBarraItens] = React.useState<HTMLDivElement | null>(null);
    // "+ Item do orçamento" abre uma tela do formulário no lugar desta tabela.
    const [telaOrcamentoAberta, setTelaOrcamentoAberta] = React.useState(false);
    const [abaDetalhe, setAbaDetalhe] = React.useState<'dados' | 'itens' | 'financeiro' | 'recebimento' | 'comunicacao'>(
        initialView === 'logistics' ? 'recebimento' : 'dados'
    );
    // `null` = ainda não decidido: na 1ª carga do pedido vira a sub-aba do
    // momento (ver efeito abaixo). Não persiste entre pedidos de propósito — um
    // pedido recém-enviado abriria numa conferência vazia só porque o anterior
    // estava lá. O atalho de logística (`initialView`) já abre no rastreamento.
    const [subAbaRecebimentoEscolhida, setSubAbaRecebimento] = React.useState<SubAbaRecebimento | null>(
        initialView === 'logistics' ? 'rastreamento' : null
    );
    // §3 — colunas visíveis, ordem e ordenação da tabela de itens, persistidas.
    const tableColumns = useTableColumns(ITEM_COLUMNS, 'pedidoItensColumns');
    // §6.1 — larguras arrastáveis, persistidas por tela.
    const colsItens = useResizableColumns(DEFAULT_ITEM_COL_WIDTHS, 'pedidoItensColWidths');
    // §3 — busca persistida, recortada pelo pedido. O porquê do recorte está no
    // cabeçalho de `usePersistedScopedSearch`, em ui/TableUtils.
    const [buscaItens, setBuscaItens] = usePersistedScopedSearch('pedidoItens:busca', orderId);
    const [order, setOrder] = React.useState<PurchaseOrder | null>(null);
    const [supplierName, setSupplierName] = React.useState('');
    const [supplierEmail, setSupplierEmail] = React.useState('');
    // Telefone do fornecedor: só decide o botão do WhatsApp do ÒPURA (quem
    // escolhe o destinatário de verdade é o servidor, pelo pedido gravado).
    const [supplierPhone, setSupplierPhone] = React.useState('');
    const [projectName, setProjectName] = React.useState('');
    // A empresa compradora, para o FORNECEDOR: é contra ela que ele emite a
    // nota. Só a visão do fornecedor lê isto (o comprador é a própria empresa).
    const [comprador, setComprador] = React.useState<PurchaseOrderComprador | undefined>(undefined);
    // Parcelas reais do pedido (Contas a Pagar), para a aba Financeiro do
    // FORNECEDOR — a mesma fonte da aba Financeiro do portal. Só ele lê isto:
    // o comprador tem o formulário e o Contas a Pagar.
    const [financeiroDoPedido, setFinanceiroDoPedido] = React.useState<PedidoFinanceiro | undefined>(undefined);
    const [loading, setLoading] = React.useState(true);
    const [showNegotiation, setShowNegotiation] = React.useState(false);
    const [currentUser, setCurrentUser] = React.useState<{ email: string; name: string } | null>(propUser || null);
    /**
     * Os pedidos que QUEM LÊ pode ver. O comprador lê a tabela; o fornecedor
     * logado não tem mais SELECT nela (aplicar_20270921000027) e lê pela RPC
     * estreita — que é o que `listOrders` faz quando recebe o e-mail do
     * fornecedor. Sem este corte, `listOrders()` sem argumentos devolvia
     * vazio ao fornecedor puro e o detalhe ficava em branco.
     */
    const listarPedidosDoLeitor = () =>
        ehComprador
            ? orderService.listOrders()
            : orderService.listOrders(undefined, undefined, propUser?.email || currentUser?.email || undefined);

    // Há de quem assinar uma mensagem? Sessão dá o remetente; pelo link público
    // quem dá é a própria RPC, a partir do token. Sem nenhum dos dois, não há
    // chat. (Precisa vir DEPOIS do state de `currentUser` — antes seria TDZ.)
    const temRemetente = !!currentUser || !!portalToken;
    const [editingIndex, setEditingIndex] = React.useState<number | null>(null);
    const [editQty, setEditQty] = React.useState<number>(0);
    const [editPrice, setEditPrice] = React.useState<number>(0);
    const [editDescription, setEditDescription] = React.useState<string>('');
    const [editUnit, setEditUnit] = React.useState<string>('');
    // `null` = sem cotação (campo esvaziado).
    const [editQuotedPrice, setEditQuotedPrice] = React.useState<number | null>(null);
    // Material controlado do item em edição (Qualidade SiAC fase 3a): `undefined` = nunca decidido
    // (o campo mostra a sugestão, que só vale ao salvar o item); `null` = desmarcado de propósito.
    const [editMarca, setEditMarca] = React.useState<string | null | undefined>(undefined);
    const [receipts, setReceipts] = React.useState<PurchaseReceipt[]>([]);
    // Bucket 'receipts' é privado: photo_path guarda o PATH; resolvemos signed URL
    // (15min) por path para exibir a foto do comprovante. (Fase 1 privatização storage.)
    const [receiptPhotoUrls, setReceiptPhotoUrls] = React.useState<Record<string, string>>({});
    const [discrepancies, setDiscrepancies] = React.useState<PurchaseDiscrepancy[]>([]);
    const [notifLogs, setNotifLogs] = React.useState<NotificationLogEntry[]>([]);
    const [documentosPedido, setDocumentosPedido] = React.useState<DocumentoPedido[]>([]);
    const [resolutionInputs, setResolutionInputs] = React.useState<Record<string, string>>({});
    // Rascunho da resposta do fornecedor, por divergência (o comprador usa
    // `resolutionInputs`; são campos diferentes porque são papéis diferentes).
    const [respostasFornecedor, setRespostasFornecedor] = React.useState<Record<string, string>>({});
    const [resolvingId, setResolvingId] = React.useState<string | null>(null);
    const [isSendingWhatsApp, setIsSendingWhatsApp] = React.useState(false);
    // comando_id do envio manual pelo WhatsApp do ÒPURA, guardado até dar certo: tentar de
    // novo o MESMO pedido depois de um erro reaproveita a chave (o servidor não duplica).
    const comandoEnvioWhatsapp = React.useRef<ComandoGuardado | null>(null);
    // WhatsApp pela API oficial: o token é da ORGANIZAÇÃO do pedido, no servidor
    // (achado F75, 18/11/2026). Só o comprador consulta — o botão é só dele.
    const [waApiAtiva, setWaApiAtiva] = React.useState(false);
    React.useEffect(() => {
        if (!ehComprador || !orderId) { setWaApiAtiva(false); return; }
        let vivo = true;
        whatsappService.apiAtivaNoPedido(orderId).then(sim => { if (vivo) setWaApiAtiva(sim); });
        return () => { vivo = false; };
    }, [orderId, ehComprador]);
    // WhatsApp do ÒPURA (OpenWA, piloto 23/11/2026): a situação e a permissão que
    // contam são as da organização DO PEDIDO — não a do seletor do topo (REGRA #5:
    // o pedido já tem dono). Só o comprador consulta: o botão e a caixa do chat são dele.
    const [situacaoOpenwa, setSituacaoOpenwa] = React.useState<SituacaoOpenwa | null>(null);
    const orgDoPedido = order?.organizationId ?? null;
    // Materiais controlados do SGQ da organização DO PEDIDO (REGRA #5: o pedido já tem dono). Só o
    // comprador marca — o fornecedor não lê a lista nem vê o campo.
    const materiaisControlados = useMateriaisControlados(ehComprador ? orgDoPedido : null);
    /** Sugestão para o item em edição: só enquanto a marca não foi decidida. */
    const sugestaoDaEdicao = (item: PurchaseOrderItem | undefined, descricao: string) =>
        item && editMarca === undefined
            ? sugerirMaterial({ code: item.code, description: descricao }, materiaisControlados.materiais, materiaisControlados.anteriores)
            : null;
    React.useEffect(() => {
        if (!ehComprador || !orgDoPedido) { setSituacaoOpenwa(null); return; }
        let vivo = true;
        whatsappOpenwaService.situacao()
            .then(lista => { if (vivo) setSituacaoOpenwa(lista.find(s => s.organizationId === orgDoPedido) ?? null); })
            // Sem a situação, o botão fica no caminho de hoje (API oficial / plano B).
            .catch(() => { if (vivo) setSituacaoOpenwa(null); });
        return () => { vivo = false; };
    }, [orgDoPedido, ehComprador]);
    const organizations = useStore(s => s.organizations);
    const emailDaSessao = useStore(s => s.session?.user?.email) ?? currentUser?.email ?? null;
    const podeUsarWaEmpresa = React.useMemo(() => {
        const vinculo = vinculosDoUsuario(organizations, emailDaSessao).find(v => v.org.id === orgDoPedido);
        return podeUsarWhatsappEmpresa({
            permissoes: vinculo?.member.permissions as unknown as Record<string, unknown> | undefined,
            acessoTotal: temAcessoTotal(emailDaSessao),
        });
    }, [organizations, emailDaSessao, orgDoPedido]);
    const canalWhatsapp = escolherCanalDoPedido({
        orgUsaOpenwa: !!situacaoOpenwa?.usaNaOrg,
        conexaoConectadaOuFora: conexaoAceitaEnvio(situacaoOpenwa, Date.now()),
        podeUsar: podeUsarWaEmpresa,
        apiOficialAtiva: waApiAtiva,
        fornecedorTemTelefone: normalizarTelefoneWhatsapp(supplierPhone) !== '',
    });
    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const apagarAvisoEm = useApagarAviso(setNotification);
    // "Regerar número" — Configurações do Sistema › Nomenclatura aplicada a um
    // pedido já existente. Trava: qualquer status ≠ 'Rascunho'.
    const [numberLockReason, setNumberLockReason] = React.useState<string | null>(null);
    const [isRegeneratingNumber, setIsRegeneratingNumber] = React.useState(false);

    const notify = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
        setNotification({ message, type });
        apagarAvisoEm(4500);
    };

    // §14 — a confirmação destrutiva sai de `useConfirm()`, não de um modal
    // escrito à mão. Esta tela tinha o seu próprio (`pendingConfirm` + um <div>
    // fixed com dois botões): não era `window.confirm()`, então o
    // check-ui-standard.sh não acusava, mas divergia do modal do sistema em
    // tipografia, botões e comportamento de teclado.
    //
    // O adaptador mantém a assinatura antiga (mensagem + callback) para os quatro
    // pontos de chamada não precisarem virar `async` — o que mudaria o fluxo de
    // cada um sem necessidade.
    const confirmar = useConfirm();
    const askConfirm = React.useCallback((
        message: string,
        onConfirm: () => void,
        opcoes?: { titulo?: string; variante?: 'danger' | 'warning' | 'default'; rotulo?: string },
    ) => {
        void (async () => {
            const ok = await confirmar({
                title: opcoes?.titulo ?? 'Confirmar ação',
                message,
                variant: opcoes?.variante ?? 'danger',
                confirmLabel: opcoes?.rotulo ?? 'Confirmar',
            });
            if (ok) onConfirm();
        })();
    }, [confirmar]);

    React.useEffect(() => {
        if (!order?.id) { setNumberLockReason(null); return; }
        // "Regerar número" é botão do comprador — e a RPC da trava só é
        // concedida a `authenticated`. Consultá-la na visão do fornecedor
        // devolvia 401 a cada pedido aberto pelo link público: erro vermelho no
        // console de uma tela que estava funcionando, e uma ida ao servidor
        // para decidir sobre um botão que nem é renderizado ali.
        if (!ehComprador) { setNumberLockReason(null); return; }
        let cancelled = false;
        getOrderNumberLockReason(order.id)
            .then(r => { if (!cancelled) setNumberLockReason(r); })
            // Falha ao consultar a trava não pode liberar o botão: na dúvida, bloqueia.
            .catch(() => { if (!cancelled) setNumberLockReason('Não foi possível verificar se o número pode ser alterado.'); });
        return () => { cancelled = true; };
    }, [order?.id, ehComprador]);

    const handleRegenerateOrderNumber = async () => {
        if (!order) return;
        askConfirm(
            `O número atual (${order.number ?? '—'}) será substituído por um novo, gerado pela máscara vigente em Configurações do Sistema › Nomenclatura. O anterior fica registrado no histórico. A troca é gravada na hora.`,
            () => {
                (async () => {
                    setIsRegeneratingNumber(true);
                    try {
                        const project = order.projectId ? await projectService.loadProject(order.projectId) : null;
                        const organizationId = (project as { organization_id?: string } | null)?.organization_id;
                        if (!organizationId) throw new Error('Não foi possível identificar a organização deste pedido.');

                        const novo = await regenerateOrderNumber(order.id, organizationId, {
                            projectId: order.projectId || undefined,
                            supplierId: order.supplierId || undefined,
                            costCenterId: order.costCenterId || undefined,
                        });
                        setOrder(prev => (prev ? { ...prev, number: novo } : prev));
                        notify(`Número regerado: ${novo}`);
                    } catch (err: unknown) {
                        const error = err instanceof Error ? err : new Error(String(err));
                        notify(`Erro ao regerar o número: ${error.message}`, 'error');
                    } finally {
                        setIsRegeneratingNumber(false);
                    }
                })();
            },
            { titulo: 'Regerar número do pedido', variante: 'warning', rotulo: 'Regerar' },
        );
    };

    const handleUpdateStatus = async (newStatus: PurchaseOrder['status']) => {
        try {
            setLoading(true);
            if (portalToken) {
                await supplierPortalTokenService.updateOrderLogistics(portalToken, orderId, { status: newStatus });
            } else if (!ehComprador) {
                // Fornecedor logado não tem mais UPDATE direto na tabela
                // (aplicar_20270921000027): vai pela RPC, como no token.
                await orderService.updateAsSupplier(orderId, { status: newStatus }, order?.version);
            } else {
                const salvo = await orderService.updateOrder(orderId, { status: newStatus }, order?.version);
                // WhatsApp do ÒPURA com envio automático: o orderService diz se o
                // pedido entrou na fila ou por que não (sem telefone…).
                if (salvo.avisoWhatsapp) {
                    notify(salvo.avisoWhatsapp.mensagem, salvo.avisoWhatsapp.tipo);
                // O WhatsApp automático saía daqui com o token deste navegador. Ele foi
                // apagado (F75) e a organização ainda não cadastrou o dela no servidor:
                // sem este aviso, o fornecedor deixaria de receber em silêncio.
                } else if (newStatus === 'Enviado' && !waApiAtiva && avisoDeTokenLegado()) {
                    notify('Pedido marcado como Enviado, mas o WhatsApp automático não saiu: o token agora fica no servidor, por organização, e esta organização ainda não o cadastrou. Um proprietário ou administrador cadastra em Configurações › WhatsApp & Integrações.', 'info');
                }
            }
            await loadOrderData();
        } catch (err: unknown) {
            const error = err instanceof Error ? err : new Error(String(err));
            console.error("Error updating order status:", error);
            if (error.message?.startsWith('CONFLICT')) {
                notify("Pedido foi modificado por outro usuário. Recarregue a página.", "error");
            } else {
                notify("Erro ao atualizar o status do pedido.", "error");
            }
            await loadOrderData();
        } finally {
            setLoading(false);
        }
    };

    // FOB — "Retirado" é o status 'Entregue' com a data da retirada como data
    // de entrega efetiva: é o que libera o botão Receber e serve de base para o
    // vencimento das parcelas. Grava pela Edge `pedido-recebimento` (núcleo
    // `_pedido_retirada_core`), a mesma do Recebimento no celular e no link.
    const handleRegistrarRetirada = () => {
        if (!order || !dataRetirada || !retiradoPorId) return;
        const dataBr = new Date(dataRetirada + 'T12:00:00').toLocaleDateString('pt-BR');
        const quem = colaboradoresRetirada.find(c => c.id === retiradoPorId)?.nome
            ?? retirada?.autorizados.find(a => a.id === retiradoPorId)?.nome
            ?? 'o colaborador escolhido';
        askConfirm(
            `O pedido passa para "Retirado", retirado por ${quem} em ${dataBr}. Depois disso, use Receber para conferir os itens.`,
            () => {
                (async () => {
                    setRegistrandoRetirada(true);
                    try {
                        const r = await fonteRecebimento.registrarRetirada({ orderId, versao: order.version ?? 0, data: dataRetirada, employeeId: retiradoPorId });
                        await loadOrderData();
                        setRetirada(await retiradaPedidoService.get(orderId));
                        const fin = fraseDoFinanceiro(r.financeiro);
                        notify(fin ? `Retirada registrada. ${fin}` : 'Retirada registrada.');
                    } catch (err: unknown) {
                        const error = err instanceof Error ? err : new Error(String(err));
                        notify(`Erro ao registrar a retirada: ${error.message}`, 'error');
                        await loadOrderData();
                    } finally {
                        setRegistrandoRetirada(false);
                    }
                })();
            },
            { titulo: 'Registrar retirada', variante: 'warning', rotulo: 'Registrar' },
        );
    };

    // Pedido já retirado: informa/corrige SÓ quem retirou (sem status, data,
    // aviso ou financeiro). `updateOrder` sem status não dispara nada disso.
    const handleInformarRetiradoPor = async (employeeId: string) => {
        if (!order || !employeeId || employeeId === retirada?.retiradoPor?.id) return;
        setRegistrandoRetirada(true);
        try {
            await orderService.updateOrder(orderId, { retiradoPorEmployeeId: employeeId }, order.version);
            await loadOrderData();
            setRetirada(await retiradaPedidoService.get(orderId));
            notify('Quem retirou foi registrado.');
        } catch (err: unknown) {
            const error = err instanceof Error ? err : new Error(String(err));
            notify(error.message?.startsWith('CONFLICT')
                ? 'Pedido foi modificado por outro usuário. Recarregue a página.'
                : `Erro ao registrar quem retirou: ${error.message}`, 'error');
        } finally {
            setRegistrandoRetirada(false);
        }
    };

    const handleAdicionarAutorizado = async (employeeId: string) => {
        if (!employeeId) return;   // linha de "limpar" do seletor
        setSalvandoAutorizado(true);
        try {
            await retiradaPedidoService.adicionarAutorizado(orderId, employeeId);
            const r = await retiradaPedidoService.get(orderId);
            setRetirada(r);
            setRetiradoPorId(prev => prev || (r.autorizados.length === 1 ? r.autorizados[0].id : ''));
        } catch (err: unknown) {
            const error = err instanceof Error ? err : new Error(String(err));
            notify(`Erro ao autorizar o colaborador: ${error.message}`, 'error');
        } finally {
            setSalvandoAutorizado(false);
        }
    };

    const handleRemoverAutorizado = (c: ColaboradorRetirada) => {
        askConfirm(
            `${c.nome} deixa de estar autorizado a retirar este pedido. O fornecedor deixa de ver o nome e o CPF.`,
            () => {
                (async () => {
                    setSalvandoAutorizado(true);
                    try {
                        await retiradaPedidoService.removerAutorizado(orderId, c.id);
                        setRetirada(await retiradaPedidoService.get(orderId));
                        setRetiradoPorId(prev => (prev === c.id ? '' : prev));
                    } catch (err: unknown) {
                        const error = err instanceof Error ? err : new Error(String(err));
                        notify(`Erro ao remover o autorizado: ${error.message}`, 'error');
                    } finally {
                        setSalvandoAutorizado(false);
                    }
                })();
            },
            { titulo: 'Remover autorizado', variante: 'warning', rotulo: 'Remover' },
        );
    };

    const handleStartEdit = (idx: number, item: PurchaseOrderItem) => {
        setEditingIndex(idx);
        setEditQty(item.quantity);
        setEditPrice(item.unitPrice);
        setEditDescription(item.description || '');
        setEditUnit(item.unit || '');
        setEditQuotedPrice(item.quotedUnitPrice ?? null);
        setEditMarca(item.controlledItemId);
    };

    // §22 — depois de editar ou excluir UM item, atualizar o array local em vez de
    // recarregar a tela inteira. `loadOrderData()` refaz a lista de pedidos, o
    // fornecedor, a obra, os recibos, as divergências e os logs de notificação —
    // seis idas ao servidor para mexer numa linha, e a tabela pisca inteira.
    // `updateOrder` já devolve a linha gravada, então dá para costurar daqui.
    const aplicarItensSalvos = (linha: { items?: unknown; version?: number | null }) => {
        setOrder(prev => prev ? {
            ...prev,
            items: (linha.items as PurchaseOrderItem[]) ?? prev.items,
            version: linha.version ?? prev.version,
        } : prev);
    };

    const handleSaveItemEdit = async (idx: number) => {
        if (!order) return;
        try {
            setLoading(true);
            // ── Fornecedor: só o par cotado, pela porta certa ─────────────
            // Por token vai pela RPC do token; logado vai pela RPC do logado
            // (`purchase_order_update_as_supplier`) — desde
            // aplicar_20270921000027 ele não tem UPDATE direto na tabela. Nos
            // dois casos o item atual é lido do servidor e só
            // `quotedUnitPrice`/`quotedTotal` mudam — descrição, quantidade e
            // referência ficam como estão.
            if (!ehComprador) {
                const item = order.items[idx];
                const quotedTotal = editQuotedPrice == null ? null : round2(item.quantity * editQuotedPrice);
                const cotados = [{ index: idx, code: item.code, quotedUnitPrice: editQuotedPrice, quotedTotal }];
                let salvo: { items?: unknown; version?: number | null } | null;
                if (portalToken) {
                    salvo = await supplierPortalTokenService.updateItemQuotes(portalToken, orderId, cotados, order.version);
                } else {
                    salvo = await orderService.updateAsSupplier(orderId, { quotes: cotados }, order.version);
                }
                if (!salvo) { notify("Não foi possível salvar o valor cotado.", "error"); return; }
                setEditingIndex(null);
                aplicarItensSalvos(salvo);
                notify("Valor cotado atualizado.");
                return;
            }

            const freshOrder = await orderService.getOrderById(orderId);
            if (!freshOrder) { notify("Erro ao carregar pedido.", "error"); return; }
            const newItems = [...freshOrder.items];
            // A marca vai junto com o resto do item: decidida no campo, ou a sugestão que o campo
            // mostrava; sem as duas, o item fica como estava (a chave nem entra).
            // O campo mora na célula Descrição: com a coluna escondida pelo configurador ninguém viu a
            // sugestão, então ela não vira marca (a já decidida continua).
            const marca = marcaAoSalvar(
                editMarca,
                sugestaoDaEdicao(order.items[idx], editDescription),
                tableColumns.visibleColumns.includes('description'),
            );
            newItems[idx] = comMarca({
                ...newItems[idx],
                description: editDescription,
                unit: editUnit,
                quantity: editQty,
                unitPrice: editPrice,
                // Dinheiro em duas casas — `round2` é o arredondamento canônico
                // do projeto. Sem ele, editar um item aqui gravava o produto
                // cru (ex.: 4404.003465) no campo de valor.
                total: round2(editQty * editPrice),
                // Par cotado: quantidade nova × unitário cotado; vazio = sem cotação.
                quotedUnitPrice: editQuotedPrice,
                quotedTotal: editQuotedPrice == null ? null : round2(editQty * editQuotedPrice),
            }, marca);
            const salvo = await orderService.updateOrder(orderId, { items: newItems }, freshOrder.version);
            setEditingIndex(null);
            aplicarItensSalvos(salvo);
            notify("Item atualizado.");
        } catch (err: unknown) {
            const error = err instanceof Error ? err : new Error(String(err));
            console.error("Error saving item edit:", error);
            notify(error.message.startsWith('CONFLICT') ? error.message.replace(/^CONFLICT:\s*/, '') : "Erro ao salvar alteração do item.", "error");
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteItem = async (idx: number) => {
        if (!order) return;
        askConfirm("Deseja realmente excluir este item do pedido?", async () => {
            try {
                setLoading(true);
                const freshOrder = await orderService.getOrderById(orderId);
                if (!freshOrder) { notify("Erro ao carregar pedido.", "error"); return; }
                const newItems = freshOrder.items.filter((_, i) => i !== idx);
                const salvo = await orderService.updateOrder(orderId, { items: newItems }, freshOrder.version);
                aplicarItensSalvos(salvo);
                notify("Item excluído do pedido.");
            } catch (err: unknown) {
                const error = err instanceof Error ? err : new Error(String(err));
                console.error("Error deleting item:", error);
                notify("Erro ao excluir item do pedido.", "error");
            } finally {
                setLoading(false);
            }
        }, { titulo: 'Excluir item do pedido', rotulo: 'Excluir' });
    };

    // Sub-aba inicial de Recebimento pelo status, decidida UMA vez (na 1ª carga):
    // até a entrega/retirada, Rastreamento; depois, Conferência. Mudança de
    // status com a tela aberta (ex.: registrar a retirada) não troca a sub-aba
    // debaixo do usuário.
    React.useEffect(() => {
        if (!order || subAbaRecebimentoEscolhida) return;
        setSubAbaRecebimento(['Entregue', 'Recebido', 'Divergência'].includes(order.status) ? 'conferencia' : 'rastreamento');
    }, [order, subAbaRecebimentoEscolhida]);

    // FOB — retirada, visão do comprador. Só carrega para pedido FOB; erro vira
    // aviso, nunca lista vazia calada (vazia aqui diria "ninguém autorizado").
    const pedidoFobCarregado = ehFob(order?.deliveryMethod);
    React.useEffect(() => {
        if (!order?.id || !pedidoFobCarregado || !ehComprador) return;
        let cancelado = false;
        (async () => {
            try {
                const r = await retiradaPedidoService.get(order.id);
                if (cancelado) return;
                setRetirada(r);
                // Padrão de "Retirado por": quem já retirou; senão, o único autorizado.
                setRetiradoPorId(prev => prev || r.retiradoPor?.id || (r.autorizados.length === 1 ? r.autorizados[0].id : ''));
                const cols = await retiradaPedidoService.listarColaboradores(r.organizationId);
                if (!cancelado) setColaboradoresRetirada(cols);
            } catch (err: unknown) {
                console.error('[RETIRADA] Falha ao carregar:', err);
                if (!cancelado) notify('Não foi possível carregar os autorizados a retirar.', 'error');
            }
        })();
        return () => { cancelado = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [order?.id, pedidoFobCarregado, ehComprador]);

    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                setLoading(true);

                if (portalToken) {
                    const res = await supplierPortalTokenService.getOrderDetail(portalToken, orderId);
                    if (cancelled) return;
                    if (res.valid && res.order) {
                        setOrder(res.order);
                        setSupplierName(propUser?.name || 'Fornecedor');
                        setSupplierEmail(propUser?.email || '');
                        // O nome da obra vem no próprio pedido (a RPC devolve
                        // `project_name`). Antes não vinha, e o cabeçalho do
                        // pedido ficava com o campo da obra em branco.
                        setProjectName(res.order.projectName || '');
                        // A empresa compradora também vem no pedido (a RPC
                        // devolve `comprador`).
                        setComprador(res.order.comprador);
                        setFinanceiroDoPedido(res.order.financeiro);
                    }
                    // Este `return` ficava AQUI, e era a causa das três abas
                    // vazias no link público: comprovante, divergência e log
                    // nunca chegavam a ser pedidos ao banco, então a aba
                    // Recebimento dizia "Nada recebido ainda" mesmo com
                    // comprovante gravado. Agora as RPCs de token os buscam.
                    const anexosToken = await carregarAnexosDoPedido();
                    if (cancelled) return;
                    aplicarAnexos(anexosToken);
                    return;
                }

                const allOrders = await listarPedidosDoLeitor();
                if (cancelled) return;
                const foundOrder = allOrders.find(o => o.id === orderId);

                if (foundOrder) {
                    setOrder(foundOrder);

                    if (foundOrder.supplierId) {
                        const supplier = await supplierService.getById(foundOrder.supplierId);
                        if (cancelled) return;
                        setSupplierName(supplier?.name || 'Fornecedor Desconhecido');
                        setSupplierEmail(supplier?.email || '');
                        setSupplierPhone(supplier?.phone || '');
                    }

                    // O nome da obra sai do PRÓPRIO pedido, que `listOrders` já
                    // resolveu (com a RPC estreita quando quem lê é o
                    // fornecedor). Aqui havia um `projectService.loadProject`
                    // próprio: para o comprador ele repetia uma consulta que
                    // acabara de ser feita, e para o fornecedor logado batia na
                    // RLS de `projects` e escrevia "Obra Desconhecida" — que não
                    // é verdade, é falta de permissão para aquela leitura.
                    setProjectName(foundOrder.projectName || '');

                    // Mesma história para a empresa compradora: o fornecedor
                    // logado não passa na RLS de `companies`, e o dado vem pela
                    // RPC estreita. Só a visão do fornecedor mostra o bloco —
                    // para o comprador seria consulta a mais sem leitor.
                    if (!ehComprador) {
                        const [compradorDoPedido, financeiro] = await Promise.all([
                            pedidoCompradorService.get(orderId).catch(() => undefined),
                            pedidoFinanceiroService.get(orderId).catch(() => undefined),
                        ]);
                        if (cancelled) return;
                        setComprador(compradorDoPedido);
                        setFinanceiroDoPedido(financeiro);
                    }

                    const anexos = await carregarAnexosDoPedido();
                    if (cancelled) return;
                    aplicarAnexos(anexos);
                }

                if (!propUser) {
                    const user = await profileService.getCurrentUser();
                    if (cancelled) return;
                    if (user) setCurrentUser(user);
                }
            } catch (error) {
                console.error("Error loading order details:", error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [orderId, portalToken]);

    /**
     * Comprovantes, divergências e log de notificações. Uma função só porque as
     * três fontes mudam JUNTAS conforme a porta de entrada (RPC de token × service
     * com sessão) e o perfil — deixar cada aba resolver a sua foi o que permitiu
     * que o modo token ficasse sem nenhuma.
     */
    const carregarAnexosDoPedido = async () => {
        // Documentos (sub-aba de Recebimento) falham sozinhos: um erro aqui não
        // pode derrubar comprovante, divergência e log, que vêm no mesmo lote.
        const documentos = pedidoDocumentoService.listar(orderId, portalToken).catch(e => {
            console.error('[SupplyChainOrderDetails] documentos do pedido:', e);
            return [] as DocumentoPedido[];
        });
        if (portalToken) {
            const [recebimento, logs, docs] = await Promise.all([
                supplierPortalTokenService.getOrderReceipts(portalToken, orderId),
                supplierPortalTokenService.getOrderNotifications(portalToken, orderId),
                documentos,
            ]);
            return { receipts: recebimento.receipts, discrepancies: recebimento.discrepancies, notifLogs: logs, documentos: docs };
        }
        const [orderReceipts, orderDiscrepancies, orderNotifLogs, docs] = await Promise.all([
            receiptService.listByOrder(orderId),
            discrepancyService.listByOrder(orderId),
            // O fornecedor logado lê o mesmo histórico sem os campos técnicos
            // (erro de SMTP, payload de webhook) — mesmo recorte da RPC de token.
            ehComprador
                ? notificationLogService.listByOrder(orderId)
                : notificationLogService.listByOrderForSupplier(orderId),
            documentos,
        ]);
        return { receipts: orderReceipts, discrepancies: orderDiscrepancies, notifLogs: orderNotifLogs, documentos: docs };
    };

    const aplicarAnexos = (anexos: {
        receipts: PurchaseReceipt[];
        discrepancies: PurchaseDiscrepancy[];
        notifLogs: NotificationLogEntry[];
        documentos: DocumentoPedido[];
    }) => {
        setReceipts(anexos.receipts);
        resolveReceiptPhotos(anexos.receipts);
        setDiscrepancies(anexos.discrepancies);
        setNotifLogs(anexos.notifLogs);
        setDocumentosPedido(anexos.documentos);
    };

    // Resolve signed URLs (15min) para as fotos dos comprovantes (bucket privado).
    // Pelo link público não há sessão para assinar: vai pela Edge Function, que
    // valida o token com service role antes de assinar.
    const resolveReceiptPhotos = async (list: PurchaseReceipt[]) => {
        const paths = Array.from(new Set(list.map(r => r.photoPath).filter((p): p is string => !!p)));
        if (paths.length === 0) return;
        const entries = await Promise.all(
            paths.map(async (path) => {
                try {
                    const url = portalToken
                        ? await supplierPortalTokenService.getReceiptPhotoUrl(portalToken, path)
                        : await storageService.createSignedUrl('receipts', path, 60 * 15);
                    return [path, url] as const;
                } catch {
                    return [path, ''] as const;
                }
            })
        );
        setReceiptPhotoUrls(prev => ({ ...prev, ...Object.fromEntries(entries) }));
    };

    const loadOrderData = async (): Promise<PurchaseOrder | null> => {
        try {
            if (portalToken) {
                const [res, anexos] = await Promise.all([
                    supplierPortalTokenService.getOrderDetail(portalToken, orderId),
                    carregarAnexosDoPedido(),
                ]);
                aplicarAnexos(anexos);
                if (!res.valid || !res.order) return null;
                setOrder(res.order);
                return res.order;
            }

            const [allOrders, anexos] = await Promise.all([
                listarPedidosDoLeitor(),
                carregarAnexosDoPedido(),
            ]);
            const foundOrder = allOrders.find(o => o.id === orderId) || null;
            if (foundOrder) setOrder(foundOrder);
            aplicarAnexos(anexos);
            return foundOrder;
        } catch (error) {
            console.error("Error reloading order:", error);
            return null;
        }
    };

    const handleDeleteOrder = () => {
        if (!order) return;
        askConfirm(`Deseja realmente excluir o pedido ${order.number}? Esta ação não pode ser desfeita.`, () => {
            (async () => {
                try {
                    setLoading(true);
                    await orderService.deleteOrder(order.id);
                    onBack();
                } catch (err: unknown) {
                    const error = err instanceof Error ? err : new Error(String(err));
                    console.error("Error deleting order:", error);
                    notify(`Erro ao excluir o pedido: ${error.message || 'Erro desconhecido'}`, "error");
                } finally {
                    setLoading(false);
                }
            })();
        }, { titulo: 'Excluir pedido', rotulo: 'Excluir' });
    };

    const handleResolveDiscrepancy = async (id: string, status: DiscrepancyStatus) => {
        try {
            setResolvingId(id);
            const notes = resolutionInputs[id] || undefined;
            const updated = await discrepancyService.updateStatus(id, status, notes);
            setDiscrepancies(prev => prev.map(d => d.id === id ? updated : d));
            setResolutionInputs(prev => { const n = { ...prev }; delete n[id]; return n; });
        } catch (error) {
            console.error("Error resolving discrepancy:", error);
            notify("Erro ao atualizar divergência.", "error");
        } finally {
            setResolvingId(null);
        }
    };

    /**
     * Resposta do fornecedor a uma divergência pendente.
     *
     * Note que ela NÃO mexe no `status`: quem resolve (Resolvida/Aceita/
     * Devolvida) continua sendo o comprador. Por isso passa por RPC nos dois
     * caminhos — a RLS não sabe restringir coluna, então liberar UPDATE na
     * tabela deixaria o fornecedor fechar a própria divergência.
     */
    const handleResponderDivergencia = async (id: string) => {
        const texto = (respostasFornecedor[id] || '').trim();
        if (!texto) return;
        try {
            setResolvingId(id);
            const updated = portalToken
                ? await supplierPortalTokenService.respondDiscrepancy(portalToken, id, texto)
                : await discrepancyService.respondAsSupplier(id, texto);
            setDiscrepancies(prev => prev.map(d => d.id === id ? updated : d));
            setRespostasFornecedor(prev => { const n = { ...prev }; delete n[id]; return n; });
            notify('Resposta enviada ao comprador.');
        } catch (error) {
            const msg = error instanceof Error ? error.message : 'Erro ao enviar a resposta.';
            console.error('Error responding discrepancy:', error);
            notify(msg, 'error');
        } finally {
            setResolvingId(null);
        }
    };

    const handleWhatsAppShare = async () => {
        if (!order) return;

        // Fornecedor sem telefone (org no WhatsApp do ÒPURA): o botão leva ao cadastro.
        if (canalWhatsapp.tipo === 'sem_telefone') {
            askConfirm(
                'O fornecedor deste pedido não tem telefone cadastrado, e o WhatsApp do ÒPURA precisa dele. Abrir Minha organização › Fornecedores para adicionar o telefone?',
                () => {
                    useStore.getState().setManagementTab('suppliers');
                    window.location.hash = '#/organization';
                },
                { titulo: 'Fornecedor sem telefone', variante: 'default', rotulo: 'Abrir fornecedores' },
            );
            return;
        }

        // WhatsApp do ÒPURA (OpenWA) — o servidor monta o texto e escolhe o telefone
        // a partir do pedido gravado; a resposta é "na fila" na hora (quem envia é o
        // worker da máquina). A entrega aparece no Histórico de Notificações.
        if (canalWhatsapp.tipo === 'openwa') {
            try {
                setIsSendingWhatsApp(true);
                const comando = comandoParaTentativa(comandoEnvioWhatsapp.current, order.id, () => crypto.randomUUID());
                comandoEnvioWhatsapp.current = comando;
                await whatsappOpenwaService.enviarPedido(order.id, { comandoId: comando.comandoId });
                comandoEnvioWhatsapp.current = null; // deu certo: o próximo clique é um envio novo
                await loadOrderData();
                notify('Pedido na fila do WhatsApp do ÒPURA. Acompanhe a entrega na aba Comunicação.', 'info');
            } catch (err: unknown) {
                comandoEnvioWhatsapp.current = comandoAposErro(
                    comandoEnvioWhatsapp.current, err instanceof ErroWhatsappOpenwa ? err.codigo : null,
                );
                const error = err instanceof Error ? err : new Error(String(err));
                notify(`O WhatsApp não entrou na fila: ${error.message}`, 'error');
            } finally {
                setIsSendingWhatsApp(false);
            }
            return;
        }

        // WhatsApp Cloud API (oficial) — o servidor envia o template com link público
        // do pedido, com o token da organização (achado F75: nada de token no navegador).
        if (canalWhatsapp.tipo === 'api_oficial') {
            try {
                setIsSendingWhatsApp(true);
                await whatsappService.enviarPedido(order.id);
                await loadOrderData();
                notify('WhatsApp enviado com sucesso!');
                return;
            } catch (err: unknown) {
                const error = err instanceof Error ? err : new Error(String(err));
                notify(`Erro ao enviar WhatsApp: ${error.message}`, 'error');
                return;
            } finally {
                setIsSendingWhatsApp(false);
            }
        }

        // Fallback: share nativo via wa.me (somente quando API não configurada)
        let text = `*Pedido de Compra #${order.number}* - Opura\n`;
        text += `Obra: ${projectName}\n`;
        text += `Status: ${order.status}\n\n`;
        const total = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
            totalEfetivoDoPedido(order.items)
        );
        text += `*Valor Total:* ${total}\n\n*Itens do Pedido:*\n`;
        order.items.slice(0, 5).forEach(item => {
            text += `- ${item.quantity}${item.unit} ${item.description}\n`;
        });
        if (order.items.length > 5) text += `... (e mais ${order.items.length - 5} itens)\n`;
        text += `\nAcesse o portal para mais detalhes e confirmação.\n`;
        window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className={`animate-spin rounded-full h-8 w-8 border-b-2 ${A.spinner}`}></div>
            </div>
        );
    }

    if (!order) {
        return (
            <div className="text-center py-12">
                <p className="text-gray-500">Pedido não encontrado.</p>
                <button onClick={onBack} className={`mt-4 hover:underline ${A.text}`}>Voltar</button>
            </div>
        );
    }

    // Frete FOB muda como o rastreamento e o status se leem (utils/formaEntrega).
    const pedidoFob = ehFob(order.deliveryMethod);
    // Sem saldo e só retido sem decisão: o "Receber" não teria o que conferir — fica desligado com
    // o motivo, pela MESMA regra do celular (lib/recebimento.ts). Os recibos (com os lotes) já vêm
    // de `carregarAnexosDoPedido`; nenhuma leitura nova.
    const recebidosAntes = anterioresDosRecibos(receipts);
    const aguardaRetido = aguardandoDecisaoDoRetido(saldoPorItem(order.items, recebidosAntes), recebidosAntes);
    // 3-way match é só do comprador: se a escolha for ela e quem vê é o
    // fornecedor, cai na Conferência.
    const subAbaRecebimento: SubAbaRecebimento =
        subAbaRecebimentoEscolhida === 'match' && !ehComprador ? 'conferencia' : (subAbaRecebimentoEscolhida ?? 'rastreamento');

    const canDeleteOrder = (status: string) =>
        !['Entregue', 'Recebido', 'Divergência'].includes(status);

    // Cotado quando houver, senão referência (utils/pedidoItemValor). A
    // referência aparece como segunda linha do rodapé quando difere.
    const totalValue = totalEfetivoDoPedido(order.items);
    const totalReferencia = totalReferenciaDoPedido(order.items);
    const algumItemCotado = order.items.some(temCotacao);
    const fornecedorPodeEditarCotacao = !ehComprador && fornecedorPodeCotar(order.status);

    // Linhas da tabela de itens, na ordem escolhida no cabeçalho (§6.3).
    //
    // ⚠️ O índice ORIGINAL viaja junto. Editar e excluir item endereçam a posição
    // dentro de `order.items` (`items.filter((_, i) => i !== idx)`), então usar o
    // índice da lista ORDENADA apagaria a linha errada assim que alguém clicasse
    // num cabeçalho. Sem hook de propósito: isto vem depois de returns
    // condicionais, onde `useMemo` quebraria a ordem dos hooks — e ordenar meia
    // dúzia de itens por render não custa nada.
    const termoBusca = buscaItens.trim().toLowerCase();
    const linhasDeItens = order.items
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => !termoBusca
            || (item.code || '').toLowerCase().includes(termoBusca)
            || (item.description || '').toLowerCase().includes(termoBusca));
    if (tableColumns.sortColumn) {
        const coluna = tableColumns.sortColumn;
        const sentido = tableColumns.sortDirection === 'desc' ? -1 : 1;
        linhasDeItens.sort((a, b) => {
            const va = valorDeOrdenacao(a.item, coluna);
            const vb = valorDeOrdenacao(b.item, coluna);
            if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sentido;
            return String(va).localeCompare(String(vb), 'pt-BR') * sentido;
        });
    }

    // O rodapé do total precisa atravessar todas as colunas de dado visíveis; com
    // colunas configuráveis, o colSpan deixou de ser um número fixo.
    const colunasDeDado = tableColumns.orderedVisibleColumns.filter(k => k !== 'actions');
    // +1 pela coluna espaçadora do §6.1.1 — sem contá-la, o rodapé do total
    // deixaria de atravessar a tabela inteira e o valor sairia do lugar.
    const colSpanTotal = colunasDeDado.length + 1 + (tableColumns.visibleColumns.includes('actions') ? 1 : 0);

    // §6.1 — largura é a SOMA EXATA das colunas visíveis, nunca w-full: com
    // `table-layout: fixed` e tabela em 100%, o navegador redistribui a sobra e
    // arrastar uma borda redimensiona a coluna vizinha errada.
    const larguraTotalItens = colunasDeDado.reduce((soma, key) => soma + colsItens.getWidth(key), 0)
        + (tableColumns.visibleColumns.includes('actions') ? colsItens.getWidth('actions') : 0);

    // Conteúdo de cada célula, por chave de coluna — o <tbody> mapeia
    // `colunasDeDado` em vez de repetir um bloco fixo por coluna, que é o que
    // permite esconder e reordenar coluna sem tocar no JSX.
    // §7: `font-medium` só em valor financeiro; o resto é `font-normal`.
    const inputDaCelula = 'border border-gray-300 rounded-[6px] px-2 py-1 text-sm outline-none focus:ring-2 bg-white enabled:hover:border-gray-400';
    const renderCelulaDoItem = (key: string, item: PurchaseOrderItem, idx: number): React.ReactNode => {
        // O fornecedor entra em edição também, mas só as células do par cotado
        // viram <input> para ele; as demais continuam texto.
        const editando = editingIndex === idx && ehComprador;
        const editandoCotacao = editingIndex === idx;
        const qtdEmEdicao = editando ? editQty : item.quantity;
        switch (key) {
            case 'code':
                return <span className="text-sm font-normal text-gray-600">{item.code}</span>;
            case 'description': {
                if (editando) {
                    // O campo "Material controlado" mora na edição do item que já existe — a
                    // descrição é a célula que identifica o item. Some sem materiais no SGQ.
                    const sugestao = sugestaoDaEdicao(item, editDescription);
                    return (
                        <div className="space-y-1.5">
                            <input type="text" value={editDescription} onChange={(e) => setEditDescription(e.target.value)}
                                aria-label="Descrição" className={`w-full ${inputDaCelula} ${A.ring}`} />
                            <MaterialControladoCampo
                                lista={materiaisControlados}
                                valor={editMarca !== undefined ? editMarca : (sugestao?.id ?? null)}
                                sugerido={editMarca === undefined && sugestao !== null}
                                onChange={setEditMarca}
                                // Mesma altura do input de descrição ao lado (célula, não formulário).
                                inputClassName={`w-full pr-8 text-gray-900 disabled:bg-gray-50 disabled:cursor-not-allowed ${inputDaCelula} ${A.ring}`}
                            />
                        </div>
                    );
                }
                return (
                    <span className="text-sm font-normal text-gray-700">
                        {item.description}
                        {ehComprador && item.controlledItemId && <SeloControlado nome={nomeDoMaterial(materiaisControlados, item.controlledItemId)} />}
                    </span>
                );
            }
            case 'quantity':
                return editando ? (
                    <input type="number" value={editQty} onChange={(e) => setEditQty(parseFloat(e.target.value) || 0)}
                        className={`w-20 text-right ${inputDaCelula} ${A.ring}`} />
                ) : (
                    <span className="text-sm font-normal text-gray-600">{item.quantity}</span>
                );
            case 'unit':
                return editando ? (
                    <input type="text" value={editUnit} onChange={(e) => setEditUnit(e.target.value)}
                        className={`w-16 text-center ${inputDaCelula} ${A.ring}`} />
                ) : (
                    <span className="text-sm font-normal text-gray-600">{item.unit}</span>
                );
            case 'unitPrice':
                return editando ? (
                    <MoneyCentsInput value={editPrice} onChange={(v) => setEditPrice(v === '' ? 0 : Number(v))}
                        className={`w-24 text-right ${inputDaCelula} ${A.ring}`} />
                ) : (
                    <span className="text-sm font-medium text-gray-800">{formatBRL(item.unitPrice)}</span>
                );
            case 'total':
                return (
                    <span className="text-sm font-medium text-gray-800">
                        {formatBRL(editando ? editQty * editPrice : item.total)}
                    </span>
                );
            // §7.1 — input com a tipografia da célula; vazio = sem cotação.
            case 'quotedUnitPrice':
                return editandoCotacao ? (
                    <input type="number" min={0} step="any" placeholder="—"
                        value={editQuotedPrice ?? ''}
                        onChange={(e) => setEditQuotedPrice(e.target.value === '' ? null : (parseFloat(e.target.value) || 0))}
                        className={`w-24 text-right ${inputDaCelula} ${A.ring}`} />
                ) : item.quotedUnitPrice == null ? (
                    <span className="text-sm font-normal text-gray-300">—</span>
                ) : (
                    <span className="text-sm font-medium text-gray-800">{formatBRL(item.quotedUnitPrice)}</span>
                );
            case 'quotedTotal': {
                const unit = editandoCotacao ? editQuotedPrice : (item.quotedUnitPrice ?? null);
                return unit == null ? (
                    <span className="text-sm font-normal text-gray-300">—</span>
                ) : (
                    <span className="text-sm font-medium text-gray-800">
                        {formatBRL(editandoCotacao ? round2(qtdEmEdicao * unit) : (item.quotedTotal ?? round2(qtdEmEdicao * unit)))}
                    </span>
                );
            }
            default:
                return null;
        }
    };

    return (
        <>
        <div className="space-y-6 animate-in fade-in duration-300 pb-12">
            {/* Cabeçalho §20 — h1 solto + subtitulo mt-1.5, NUNCA dentro de card
                ou hero. Mesmo desenho de Comercial > Locacao (Gestao de Unidades):
                titulo, subtitulo e, logo abaixo, a toolbar de abas. */}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                    <button
                        onClick={onBack}
                        className="mt-1 p-2.5 bg-white border border-gray-200 rounded-[6px] text-gray-500 hover:text-blue-600 hover:border-blue-200 transition-all shadow-sm active:scale-95 group"
                        title="Voltar"
                    >
                        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                    </button>
                    <div>
                        <div className="flex items-center gap-4 flex-wrap">
                            <h1 className="text-3xl font-black text-gray-900 tracking-tight">Pedido <span className={A.text}>#{order.number}</span></h1>
                            {ehComprador && (
                                <ActionIconButton
                                    kind="settings"
                                    icon={isRegeneratingNumber ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                    title={numberLockReason ?? 'Regerar número pela máscara atual'}
                                    disabled={!!numberLockReason || isRegeneratingNumber}
                                    onClick={handleRegenerateOrderNumber}
                                />
                            )}
                            <span className={`text-sm font-normal ${getStatusStyles(order.status)} animate-in fade-in duration-300`}>
                                {rotuloStatusLogistico(order.status, pedidoFob)}
                            </span>
                        </div>
                        <p className="text-gray-400 text-sm mt-1.5 font-medium flex items-center gap-2 flex-wrap">
                            <span className="flex items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5" />
                                {projectName}
                            </span>
                            <span className="w-1 h-1 bg-gray-300 rounded-full" />
                            <span className="flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5" />
                                {order.created_at ? new Date(order.created_at).toLocaleDateString('pt-BR') : '---'}
                            </span>
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap md:justify-end">
                    {/* O botão "Rastreio" abria a tela "Rastreamento Logístico". Essa
                        tela deixou de existir: o conteúdo dela (linha do tempo +
                        previsão/fornecedor/status) passou para a aba Recebimento, que
                        fica logo abaixo — botão e aba levariam ao mesmo lugar.
                        Removido a pedido do usuário em 2026-09-04. */}

                    {/* O botão "Editar" abria uma tela separada com os mesmos campos.
                        A edição passou para dentro das abas desta tela (o formulário
                        vem abaixo dos cartões), então o botão não tem mais destino. */}

                    {/* Mesma regra do celular (lib/recebimento.ts): CIF já "Em Trânsito"; FOB depois da retirada. */}
                    {ehComprador && podeReceber(order.status, ehFob(order.deliveryMethod)) && currentUser?.email !== supplierEmail && (
                        <BotaoReceberPedido aguardaRetido={aguardaRetido} onReceber={() => setShowReceiptModal(true)} />
                    )}

                    {/* "Salvar alterações" do formulário embutido, por portal — só nas
                        abas que editam o pedido (nas outras o formulário fica escondido). */}
                    {ehComprador && (abaDetalhe === 'dados' || abaDetalhe === 'itens' || abaDetalhe === 'financeiro') && (
                        <div ref={setBarraSalvar} className="contents" />
                    )}

                    <button
                        onClick={() => setShowNegotiation(true)}
                        className={`flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] text-[13px] font-medium transition-all border active:scale-95 ${A.negotiateBtn}`}
                    >
                        <Gavel className="w-[15px] h-[15px]" />
                        Negociar
                    </button>

                    {/* Excluir e WhatsApp são ferramentas administrativas do
                        time de compras — indisponíveis no link público (§ mesma razão de excluir/
                        duplicar já combinada: ação destrutiva/administrativa não pertence a um link
                        copiável por qualquer um). Duplicar fica na coluna Ações
                        da tabela de Pedidos de Compra. */}
                    <button
                        onClick={() => window.print()}
                        className="h-9 w-9 flex items-center justify-center bg-white border border-gray-200 text-gray-500 hover:text-blue-600 hover:border-blue-200 rounded-[6px] transition-all shadow-sm active:scale-95"
                        title="Imprimir Pedido"
                    >
                        <Printer className="w-4 h-4" />
                    </button>

                    {ehComprador && (
                        <>
                            <ActionIconButton
                                kind="delete"
                                disabled={!canDeleteOrder(order.status)}
                                title={canDeleteOrder(order.status) ? 'Excluir Pedido' : `Pedido "${order.status}" não pode ser excluído`}
                                onClick={handleDeleteOrder}
                            />

                            <button
                                onClick={handleWhatsAppShare}
                                disabled={isSendingWhatsApp}
                                className={`h-9 w-9 flex items-center justify-center rounded-[6px] transition-all shadow-sm active:scale-95 disabled:opacity-50 ${canalWhatsapp.tipo === 'sem_telefone'
                                    ? 'bg-amber-50 text-amber-600 hover:bg-amber-100'
                                    : 'bg-[#25D366]/10 text-[#25D366] hover:bg-[#25D366]/20'}`}
                                title={isSendingWhatsApp
                                    ? 'Enviando o WhatsApp…'
                                    : canalWhatsapp.tipo === 'openwa'
                                        ? 'Enviar pelo WhatsApp do ÒPURA'
                                        : canalWhatsapp.tipo === 'sem_telefone'
                                            ? 'Fornecedor sem telefone cadastrado: clique para abrir Minha organização › Fornecedores e adicionar o telefone'
                                            : canalWhatsapp.tipo === 'api_oficial'
                                                ? 'Enviar WhatsApp (API Oficial)'
                                                : canalWhatsapp.dica
                                                    ? `Compartilhar via WhatsApp. ${canalWhatsapp.dica}`
                                                    : 'Compartilhar via WhatsApp'}
                            >
                                {isSendingWhatsApp
                                    ? <Loader2 className="w-4 h-4 animate-spin" />
                                    : <MessageCircle className="w-4 h-4 fill-current" />
                                }
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Pedido Fast (docs/planos/2026-11-14-pedido-fast.md): quem comprou e o que
                conferir. Só o comprador — o fornecedor não recebe `leitura_ia`. */}
            {ehComprador && order.origem === 'FAST' && (
                <AvisoPedidoFast order={order} onVerFotos={() => { setAbaDetalhe('recebimento'); setSubAbaRecebimento('documentos'); }} />
            )}

            {/* Abas — §19.1: trilho cinza dentro de card branco, abas h-7, ativa =
                bg-white + cor do acento (estado de navegação, não ação). O acento
                sai do mapa ACCENTS, então o portal externo (§24) mantém o coral. */}
            <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                    {([
                        { id: 'dados', label: 'Dados Gerais', icon: FileText },
                        { id: 'itens', label: 'Itens do Pedido', icon: Package },
                        { id: 'financeiro', label: 'Financeiro', icon: HandCoins },
                        { id: 'recebimento', label: 'Recebimento', icon: Truck },
                        { id: 'comunicacao', label: 'Comunicação', icon: MessageCircle },
                    ] as const).map(aba => (
                        <button role="tab" aria-selected={abaDetalhe === aba.id} tabIndex={abaDetalhe === aba.id ? 0 : -1}
                            key={aba.id}
                            type="button"
                            onClick={() => setAbaDetalhe(aba.id)}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${abaDetalhe === aba.id
                                ? `bg-white ${A.text} shadow-sm`
                                : 'text-gray-700 hover:text-gray-900'
                                }`}
                        >
                            <aba.icon className="w-4 h-4" />
                            {aba.label}
                            {aba.id === 'itens' && (order.items?.length ?? 0) > 0 && (
                                <span className="text-gray-400">{order.items.length}</span>
                            )}
                            {aba.id === 'recebimento' && discrepancies.length > 0 && (
                                <span className="text-amber-600">{discrepancies.length}</span>
                            )}
                        </button>
                    ))}
                </div>

                {/* O ajuste de colunas morou aqui por um momento. Saiu: o §5.2 põe a
                    régua de controles ACOPLADA à tabela que ela governa, dentro do
                    mesmo card — na barra de abas ele ficava a uma tela de distância
                    do que configura, e aparecia/sumia conforme a aba. */}
            </div>

            {/* Duas colunas SÓ na aba Dados Gerais: lá a coluna da direita
                (Status interno) é o resumo do que a aba mostra.
                Nas outras quatro ela repetia o mesmo cartão ao lado de conteúdo
                que não tem relação com ele, roubando um terço da largura de
                tabelas que já rolavam na horizontal. Removida a pedido do
                usuário em 2026-09-04 — e, sem ela, a coluna da esquerda ocupa
                as três frações, não duas. */}
            <div className={`grid grid-cols-1 gap-6 items-start ${abaDetalhe === 'dados' ? 'lg:grid-cols-3' : ''}`}>
                <div className={`space-y-6 ${abaDetalhe === 'dados' ? 'lg:col-span-2' : ''}`}>
                {/* Os cartões de leitura Fornecedor / Logística / Pagamento moravam
                    aqui, acima do formulário. Eram os MESMOS campos que o
                    formulário logo abaixo já mostra (e deixa editar) — leitura e
                    edição do mesmo dado, uma em cima da outra. Removidos a pedido
                    do usuário em 2026-09-04; a aba começa direto no formulário. */}

                {/* O "Fluxo de Atendimento" (OrderLifeline) morava aqui e era
                    exatamente a mesma linha do tempo da tela de Logística do
                    pedido — dois lugares mostrando o mesmo dado. Ficou só na
                    tela dedicada, alcançável pelo botão "Rastreio" do
                    cabeçalho (e pelo botão "Logística do pedido" da lista).
                    Removido a pedido do usuário em 2026-08-20. */}

                {/* ── Aba "Itens do Pedido": tabela do pedido (leitura) ── */}
                {abaDetalhe === 'itens' && !telaOrcamentoAberta && (
                <div className="bg-white rounded-[10px] shadow-sm border border-gray-100 overflow-hidden">
                    {/* §5.2 — toolbar ACOPLADA: a régua de controles e a tabela
                        dividem um card só. Moldura, borda e sombra ficam no pai; a
                        única linha entre os dois blocos é este `border-b`, e a
                        toolbar não tem moldura própria (senão viram duas). */}
                    <div className="p-2 border-b border-gray-100 bg-white">
                        <div className="flex flex-col md:flex-row gap-2.5 md:items-center">
                            <div className="flex items-center gap-2 px-2 shrink-0">
                                <Package className={`w-4 h-4 shrink-0 ${A.chipAltIcon}`} />
                                <h3 className="text-xs font-semibold text-gray-500">Itens do pedido</h3>
                                {/* Com filtro ligado, a contagem diz "N de M" — é o que
                                    impede a tabela de parecer curta sem explicação. */}
                                <span className="text-sm font-normal text-gray-400 whitespace-nowrap">
                                    {termoBusca
                                        ? `${linhasDeItens.length} de ${order.items.length}`
                                        : `${order.items.length} ${order.items.length === 1 ? 'item' : 'itens'}`}
                                </span>
                            </div>

                            {/* §5.1 — busca com h-9 e rounded-[6px]. Dentro do card
                                acoplado (§5.2) a régua não tem moldura própria, então a
                                borda do input não empilha com nenhuma outra. */}
                            <div className="flex-1 relative w-full">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Buscar por código ou descrição..."
                                    className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                    value={buscaItens}
                                    onChange={e => setBuscaItens(e.target.value)}
                                />
                            </div>

                            {/* §5.1 — agrupador de "configurar as colunas", h-9 e
                                rounded-[10px]. Sem os toggles de grade/lista: esta
                                tabela não tem modo grade, e o guia manda omitir em
                                vez de desenhar botão morto. */}
                            <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0 self-end md:self-auto">
                                <ColumnConfigButton
                                    columns={ITEM_COLUMNS.filter(c => c.key !== 'actions')}
                                    visibleColumns={tableColumns.visibleColumns}
                                    showColumnConfig={tableColumns.showColumnConfig}
                                    onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                                    onToggleColumn={tableColumns.toggleColumn}
                                    onReset={tableColumns.resetColumns}
                                />
                                {/* §6.1.2 — auto-ajuste SOB COMANDO, nunca automático:
                                    recalcular a cada busca faria as colunas dançarem
                                    enquanto o usuário digita. O duplo clique no divisor
                                    continua sendo "restaurar largura padrão"; este é
                                    botão próprio, neutro (não é toggle, não fica azul). */}
                                <button
                                    type="button"
                                    onClick={() => colsItens.autoFit()}
                                    className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                    title="Ajustar largura das colunas ao conteúdo"
                                >
                                    <MoveHorizontal className="w-4 h-4" />
                                </button>
                            </div>
                            {/* "+ Item avulso" do formulário embutido entra aqui, por portal. */}
                            {ehComprador && <div ref={setBarraItens} className="contents" />}
                        </div>
                    </div>
                    {/* §12 — busca sem resultado não pode virar tabela só com
                        cabeçalho. Dentro do card acoplado o estado vazio vai sem
                        bg/border/rounded próprios, e nomeia o termo: o usuário
                        precisa ver O QUE está filtrando para saber o que limpar. */}
                    {linhasDeItens.length === 0 ? (
                        <div className="text-center py-12">
                            <Search className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h4 className="text-base font-bold text-gray-900 mb-2">Nenhum item encontrado</h4>
                            <p className="text-sm text-gray-500">
                                Nada neste pedido corresponde a <span className="font-semibold text-gray-700">“{buscaItens.trim()}”</span>.
                            </p>
                            <button
                                type="button"
                                onClick={() => setBuscaItens('')}
                                className="mt-4 text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-[6px] transition-all"
                            >
                                Limpar busca
                            </button>
                        </div>
                    ) : (
                    <div className="overflow-x-auto">
                        {/* §6.1 — largura é a soma exata (`larguraTotalItens`), NUNCA
                            w-full: com table-layout fixed em 100%, o navegador
                            redistribui a sobra e arrastar uma borda mexe na coluna
                            vizinha errada. `minWidth: 100%` mantém o card preenchido
                            quando a soma é menor que o container. */}
                        <table
                            ref={colsItens.tableRef}
                            data-fixas={1}
                            className={`text-left ${colsItens.transborda ? 'tabela-fixa' : 'border-collapse'}`}
                            style={{ tableLayout: 'fixed', width: larguraTotalItens, minWidth: '100%' }}
                        >
                            <colgroup>
                                {colunasDeDado.map(key => (
                                    <col key={key} data-col-key={key} style={{ width: `${colsItens.getWidth(key)}px` }} />
                                ))}
                                {/* §6.1.1 — espaçador ANTES de "Ações": com ele depois,
                                    toda a sobra ia para a direita de "Ações", que então
                                    andava a cada arraste e desalinhava da toolbar acima. */}
                                <col />
                                {tableColumns.visibleColumns.includes('actions') && (
                                    <col data-col-key="actions" style={{ width: `${colsItens.getWidth('actions')}px` }} />
                                )}
                            </colgroup>
                            {/* §6.2 sentence case: `uppercase={false}`, porque o
                                SortableHeader força CAIXA ALTA por padrão. */}
                            <thead>
                                <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    {colunasDeDado.map(key => {
                                        const def = ITEM_COLUMN_HEADERS[key];
                                        if (!def) return null;
                                        return (
                                            <SortableHeader
                                                key={key}
                                                colKey={key}
                                                label={def.label}
                                                uppercase={false}
                                                sortColumn={tableColumns.sortColumn}
                                                sortDirection={tableColumns.sortDirection}
                                                onSort={tableColumns.handleColumnSort}
                                                onMoveColumn={tableColumns.moveColumn}
                                                // overflow-hidden é obrigatório em
                                                // SortableHeader com ResizeHandle (§6.1).
                                                className={`${def.className} overflow-hidden`}
                                            >
                                                <colsItens.ResizeHandle colKey={key} />
                                            </SortableHeader>
                                        );
                                    })}
                                    {/* §6.1.1 — o espaçador entra nas TRÊS listas
                                        (colgroup, thead e tbody), na mesma posição.
                                        Faltar numa desalinha tudo daí para frente. */}
                                    <th aria-hidden="true" className="border-r border-gray-100" />
                                    {/* "Ações" é <th> cru: repete `text-table-header
                                        font-semibold` à mão, senão herda o text-xs do
                                        <tr> e fica 2px menor que as outras (§6). */}
                                    {tableColumns.visibleColumns.includes('actions') && (
                                        <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {linhasDeItens.map(({ item, idx }) => (
                                    <tr key={idx} className="hover:bg-blue-50/50 transition-colors">
                                        {colunasDeDado.map(key => (
                                            <td
                                                key={key}
                                                className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 ${ITEM_CELL_ALIGN[key] ?? ''}`}
                                            >
                                                {renderCelulaDoItem(key, item, idx)}
                                            </td>
                                        ))}
                                        {/* §6.1.1 — fechar com </td>: a tag
                                            self-closing quebra o parser do
                                            check-ui-standard.sh. */}
                                        <td aria-hidden="true" className="border-r border-gray-100"></td>
                                        {tableColumns.visibleColumns.includes('actions') && (
                                            <td className="px-6 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {editingIndex === idx ? (
                                                        <>
                                                            <ActionIconButton
                                                                kind="edit"
                                                                size="sm"
                                                                title="Salvar"
                                                                icon={<CheckCircle2 className="w-4 h-4" />}
                                                                onClick={() => handleSaveItemEdit(idx)}
                                                            />
                                                            <ActionIconButton
                                                                kind="edit"
                                                                size="sm"
                                                                tone="danger"
                                                                title="Cancelar"
                                                                icon={<X className="w-4 h-4" />}
                                                                onClick={() => setEditingIndex(null)}
                                                            />
                                                        </>
                                                    ) : ehComprador ? (
                                                        <>
                                                            {/* §9: ação sempre visível — nunca opacity-0 + group-hover */}
                                                            <ActionIconButton kind="edit" size="sm" onClick={() => handleStartEdit(idx, item)} />
                                                            <ActionIconButton kind="delete" size="sm" onClick={() => handleDeleteItem(idx)} />
                                                        </>
                                                    ) : fornecedorPodeEditarCotacao ? (
                                                        /* Fornecedor: só informa o valor cotado (a edição abre
                                                           apenas as duas células do par cotado). */
                                                        <ActionIconButton kind="edit" size="sm" title="Informar valor cotado" onClick={() => handleStartEdit(idx, item)} />
                                                    ) : null}
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                            {/* Rodapé do total. Uma célula só, atravessando o que
                                estiver visível: com colunas configuráveis, um colSpan
                                fixo desalinharia assim que alguém escondesse uma. */}
                            <tfoot className="bg-gray-900 text-white">
                                <tr>
                                    <td colSpan={colSpanTotal} className="px-6 py-2.5">
                                        <div className="flex items-center justify-end gap-4">
                                            <span className="text-sm font-normal opacity-60">Valor total do pedido</span>
                                            <span className="text-base font-semibold">{formatBRL(totalValue)}</span>
                                        </div>
                                        {algumItemCotado && (
                                            <div className="flex items-center justify-end gap-4 opacity-60">
                                                <span className="text-xs font-normal">Referência</span>
                                                <span className="text-xs font-normal">{formatBRL(totalReferencia)}</span>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                    )}
                </div>
                )}

                {/* "Notas / Observações" vive no painel Dados Gerais do formulário
                    embutido (pedido de 2026-09-17), com o checkbox "Visível para o
                    fornecedor". */}

                {/* Formulário do pedido, embutido: é o conteúdo que morava na tela
                    "Editar pedido". UMA instância só, com a aba mandando em qual
                    grupo de painéis aparece — montar/desmontar por aba perderia o
                    que o usuário digitou ao trocar de aba. Escondido (não
                    desmontado) nas abas que nao editam (Recebimento, Comunicacao) pelo
                    mesmo motivo.
                    Quem edita o pedido é o comprador. */}
                {ehComprador && (
                    <div className={abaDetalhe === 'dados' || abaDetalhe === 'itens' || abaDetalhe === 'financeiro' ? '' : 'hidden'}>
                        <SupplyChainOrderForm
                            embedded
                            painel={abaDetalhe === 'itens' || abaDetalhe === 'financeiro' ? abaDetalhe : 'dados'}
                            editingOrderId={order.id}
                            onBack={() => { /* sem "voltar": a tela é o detalhe */ }}
                            onSave={() => { loadOrderData(); }}
                            barraDeAcoes={barraSalvar}
                            barraItens={barraItens}
                            itensGravados={order.items}
                            versaoGravada={order.version}
                            onTelaOrcamento={setTelaOrcamentoAberta}
                            materiaisDoDetalhe={materiaisControlados}
                        />
                    </div>
                )}

                {/* Aba Financeiro, comprador: as parcelas que o pedido gerou no
                    Contas a Pagar, abaixo das condições (pedido do usuário em
                    2026-10-19). Montado só com a aba aberta — recarrega a cada
                    visita. Mesma fonte da tabela do fornecedor, logo abaixo. */}
                {ehComprador && abaDetalhe === 'financeiro' && <PedidoParcelasComprador pedido={order} />}

                {/* ── Aba "Dados Gerais", visão do fornecedor ──
                    Os MESMOS campos que o comprador vê no painel "Dados Gerais"
                    do formulário (Suprimentos › Pedidos), na mesma ordem e com
                    os mesmos rótulos — é a definição do que esta aba mostra.

                    ⚠️ Sem este bloco a aba entregava 172 caracteres para o
                    fornecedor: só o cartão de status e as observações, com a
                    coluna da esquerda VAZIA. Todo o conteúdo dela é o formulário
                    do comprador, atrás do gate, e quando os cartões de leitura
                    (Fornecedor / Logística / Pagamento) foram removidos em
                    2026-09-04 — porque repetiam o formulário — nada ficou no
                    lugar para quem não tem formulário.

                    Por que NÃO reusar o formulário em modo leitura: ao montar,
                    ele carrega `listSuppliers`, `listProjects`, contas de
                    pagamento, centros de custo e plano de contas — catálogos da
                    organização que a RLS nega ao fornecedor. Seriam consultas
                    barradas a cada abertura, para preencher selects que ele não
                    pode usar.

                    Em leitura, e não editável, porque o fornecedor não tem
                    caminho de escrita para estes campos: o único UPDATE que o
                    token permite é o de logística (status e datas), via
                    `supplier_portal_update_order_logistics`. Campo editável aqui
                    gravaria nada e falharia calado. */}
                {!ehComprador && abaDetalhe === 'dados' && (
                    <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                        <h3 className="text-xs font-semibold text-gray-500 mb-4 flex items-center gap-2">
                            <FileText className={`w-4 h-4 ${A.icon}`} />
                            Dados gerais
                        </h3>

                        <div className="space-y-5">
                            <div>
                                <p className="text-xs font-semibold text-gray-500">Número do pedido</p>
                                <p className="text-sm font-normal text-gray-800 mt-1">{order.number || '—'}</p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div>
                                    <p className="text-xs font-semibold text-gray-500">Fornecedor</p>
                                    <p className="text-sm font-normal text-gray-800 mt-1">{supplierName || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-gray-500">Empreendimento</p>
                                    {/* Vem da RPC (`empreendimento_name`): a RLS de `empreendimentos`
                                        barra o fornecedor. "—" = obra sem empreendimento vinculado. */}
                                    <p className="text-sm font-normal text-gray-800 mt-1">{order.empreendimentoName || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-gray-500">Obra</p>
                                    <p className="text-sm font-normal text-gray-800 mt-1">{projectName || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-gray-500">Data de entrega</p>
                                    <p className="text-sm font-normal text-gray-800 mt-1">
                                        {/* Âncora de meio-dia: 'YYYY-MM-DD' cru vira UTC e volta um
                                            dia em fuso negativo. */}
                                        {order.deliveryDate
                                            ? new Date(order.deliveryDate + 'T12:00:00').toLocaleDateString('pt-BR')
                                            : '—'}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-gray-500">Forma de entrega</p>
                                    <p className="text-sm font-normal text-gray-800 mt-1">{order.deliveryMethod || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-gray-500">Local de entrega</p>
                                    <p className="text-sm font-normal text-gray-800 mt-1">{order.deliveryLocation || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-gray-500">Forma de pagamento</p>
                                    <p className="text-sm font-normal text-gray-800 mt-1">{order.paymentMethod || '—'}</p>
                                </div>
                            </div>

                            {/* Só quando o comprador marcou "Visível para o fornecedor" nas
                                Notas / Observações. Por token a RPC já devolve `notes` nulo;
                                logado, a linha vem inteira da tabela e o corte é este. */}
                            {order.notesVisibleToSupplier !== false && (
                                <div className="pt-5 border-t border-gray-100">
                                    <p className="text-xs font-semibold text-gray-500">Observações do comprador</p>
                                    <p className="text-sm font-normal text-gray-700 mt-1 leading-relaxed">
                                        {order.notes || 'Nenhuma observação registrada pelo comprador.'}
                                    </p>
                                </div>
                            )}

                            {/* ── Comprador ──
                                O que o fornecedor precisa para emitir a nota
                                contra a empresa certa (pedido do usuário em
                                2026-09-17): razão social, CNPJ, inscrições e
                                endereço. Vem da RPC (a RLS de `companies` barra
                                o fornecedor), e "—" aqui significa que o campo
                                está em branco no cadastro da empresa — não que
                                falhou. O bloco existe mesmo sem empresa
                                resolvida, para o fornecedor ver que o dado
                                deveria estar ali e cobrar o comprador. */}
                            <div className="pt-5 border-t border-gray-100">
                                <h4 className="text-xs font-semibold text-gray-500 mb-4 flex items-center gap-2">
                                    <Building2 className={`w-4 h-4 ${A.icon}`} />
                                    Comprador
                                </h4>
                                {/* CNPJ · IE · IM lado a lado: são os três
                                    números que o fornecedor copia para a nota,
                                    e em duas colunas o terceiro sobrava sozinho
                                    numa linha. */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                                    <div className="md:col-span-3">
                                        <p className="text-xs font-semibold text-gray-500">Empresa</p>
                                        <p className="text-sm font-normal text-gray-800 mt-1">
                                            {comprador?.razaoSocial || '—'}
                                            {comprador?.nomeFantasia && comprador.nomeFantasia !== comprador.razaoSocial && (
                                                <span className="text-gray-500"> ({comprador.nomeFantasia})</span>
                                            )}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold text-gray-500">CNPJ</p>
                                        <p className="text-sm font-normal text-gray-800 mt-1">{comprador?.cnpj || '—'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold text-gray-500">Inscrição estadual</p>
                                        <p className="text-sm font-normal text-gray-800 mt-1">{comprador?.inscricaoEstadual || '—'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold text-gray-500">Inscrição municipal</p>
                                        <p className="text-sm font-normal text-gray-800 mt-1">{comprador?.inscricaoMunicipal || '—'}</p>
                                    </div>
                                    <div className="md:col-span-3">
                                        <p className="text-xs font-semibold text-gray-500">Endereço</p>
                                        <p className="text-sm font-normal text-gray-800 mt-1">{comprador?.endereco || '—'}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── Aba "Financeiro", visão do fornecedor ──
                    O formulário acima é o editor do COMPRADOR e traz, junto das
                    condições comerciais, as dimensões contábeis do comprador
                    (conta de pagamento, centro de custo, plano de contas). Nada
                    disso é assunto do fornecedor — mas as condições de pagamento
                    são, e é o que ele mais precisa consultar. Daí um bloco de
                    leitura próprio em vez de um "modo fornecedor" no formulário:
                    o editor continua sendo só do comprador.

                    Antes disso a aba ficava LITERALMENTE em branco para o
                    fornecedor: todo o conteúdo dela era o formulário, e o
                    formulário estava atrás do gate. */}
                {!ehComprador && abaDetalhe === 'financeiro' && (
                    <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                        <h3 className="text-xs font-semibold text-gray-500 mb-4 flex items-center gap-2">
                            <HandCoins className={`w-4 h-4 ${A.icon}`} />
                            Condições de pagamento
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                            <div>
                                <p className="text-xs font-semibold text-gray-500">Forma de pagamento</p>
                                <p className="text-sm font-normal text-gray-800 mt-1">{order.paymentMethod || 'A combinar'}</p>
                            </div>
                            <div>
                                <p className="text-xs font-semibold text-gray-500">Condição</p>
                                <p className="text-sm font-normal text-gray-800 mt-1">{order.paymentTermType || 'Vista'}</p>
                            </div>
                            <div>
                                <p className="text-xs font-semibold text-gray-500">
                                    {order.paymentTermType === 'Parcelado' ? 'Parcelas' : 'Prazo'}
                                </p>
                                <p className="text-sm font-normal text-gray-800 mt-1">
                                    {order.paymentTermType === 'Parcelado'
                                        ? `${order.paymentInstallments || 1}x`
                                        : `${order.paymentDays || 0} dias`}
                                </p>
                            </div>
                        </div>

                        {/* "Observações do comprador" passou para o bloco Dados gerais
                            (espelho do formulário do comprador, 2026-09-17). */}

                        {/* ── Parcelas ──
                            As parcelas reais do Contas a Pagar deste pedido
                            (pedido do usuário em 2026-09-17: "conectar com
                            Suprimentos › Pedidos › aba Financeiro"). Mesma
                            fonte da aba Financeiro do portal
                            (`purchase_order_financeiro_json`), então os dois
                            lugares nunca discordam. Status como texto colorido
                            (§8); cor semântica, fora do `accent`. */}
                        <div className="mt-5 pt-5 border-t border-gray-100">
                            <p className="text-xs font-semibold text-gray-500 mb-2">Parcelas</p>
                            {!financeiroDoPedido || financeiroDoPedido.parcelas.length === 0 ? (
                                <p className="text-sm font-normal text-gray-500 leading-relaxed">
                                    Parcelas ainda não geradas — são geradas na entrega, com nota fiscal vinculada.
                                </p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[480px] text-left border-collapse">
                                        <thead>
                                            <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                <th className="px-3 py-2 text-table-header font-semibold text-gray-500">Parcela</th>
                                                <th className="px-3 py-2 text-table-header font-semibold text-gray-500">Vencimento</th>
                                                <th className="px-3 py-2 text-table-header font-semibold text-gray-500 text-right">Valor</th>
                                                <th className="px-3 py-2 text-table-header font-semibold text-gray-500">Recibo</th>
                                                <th className="px-3 py-2 text-table-header font-semibold text-gray-500">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {financeiroDoPedido.parcelas.map(p => (
                                                <tr key={p.id}>
                                                    <td className="px-3 py-2 text-sm font-normal text-gray-700 whitespace-nowrap">{p.numero}/{p.totalParcelas}</td>
                                                    <td className="px-3 py-2 text-sm font-normal text-gray-700 whitespace-nowrap">{fmtDate(p.dueDate)}</td>
                                                    <td className="px-3 py-2 text-sm font-medium text-gray-800 text-right tabular-nums whitespace-nowrap">{formatBRL(p.amount)}</td>
                                                    <td className="px-3 py-2 whitespace-nowrap">
                                                        {p.status === 'PAGO' && p.reciboNumero != null ? (
                                                            <button
                                                                type="button"
                                                                title="Baixar o recibo deste pagamento"
                                                                onClick={() => {
                                                                    reciboPagamentoPortalService
                                                                        .baixarDoFornecedor({ token: portalToken, orderId: portalToken ? undefined : orderId, transactionId: p.id })
                                                                        .catch(e => notify((e as Error).message || 'Não foi possível baixar o recibo.', 'error'));
                                                                }}
                                                                className={`text-sm font-normal ${A.text} hover:underline`}
                                                            >
                                                                {rotuloRecibo(p.reciboNumero)}
                                                            </button>
                                                        ) : (
                                                            <span className="text-sm font-normal text-gray-400">—</span>
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <span className={`text-sm font-normal ${
                                                            p.status === 'PAGO' ? 'text-emerald-600'
                                                            : p.status === 'VENCIDO' ? 'text-red-600'
                                                            : p.status === 'CANCELADO' ? 'text-gray-500'
                                                            : 'text-amber-600'}`}>
                                                            {PAYABLE_STATUS[p.status].label}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* ── Aba "Recebimento" ── */}

                {/* Sub-abas (§19.1, `TabsBar` com o acento desta tela — índigo no
                    app, coral no link do fornecedor). Conferência conta os
                    recebimentos; com divergência pendente, conta ELAS, em vermelho. */}
                {abaDetalhe === 'recebimento' && (() => {
                    const pendentes = discrepancies.filter(d => d.status === 'Pendente').length;
                    const tabs: TabsBarItem<SubAbaRecebimento>[] = [
                        { id: 'rastreamento', label: 'Rastreamento logístico', icon: <Truck className="w-4 h-4" /> },
                        {
                            id: 'conferencia',
                            label: 'Conferência de entrega',
                            icon: <ClipboardCheck className="w-4 h-4" />,
                            badge: pendentes > 0 ? pendentes : receipts.length,
                            badgeTom: pendentes > 0 ? 'alerta' : undefined,
                            badgeTitulo: pendentes > 0
                                ? `${pendentes} divergência${pendentes > 1 ? 's' : ''} pendente${pendentes > 1 ? 's' : ''}`
                                : `${receipts.length} recebimento${receipts.length === 1 ? '' : 's'} registrado${receipts.length === 1 ? '' : 's'}`,
                        },
                    ];
                    if (ehComprador) tabs.push({ id: 'match', label: '3-way match', icon: <Scale className="w-4 h-4" /> });
                    tabs.push({
                        id: 'documentos',
                        label: 'Documentos',
                        icon: <Paperclip className="w-4 h-4" />,
                        badge: documentosPedido.length,
                        badgeTitulo: `${documentosPedido.length} documento${documentosPedido.length === 1 ? '' : 's'} anexado${documentosPedido.length === 1 ? '' : 's'}`,
                    });
                    return <TabsBar<SubAbaRecebimento> nivel={2} tabs={tabs} value={subAbaRecebimento} onChange={setSubAbaRecebimento} accent={accent} />;
                })()}

                {/* Rastreamento logístico. Era uma TELA à parte ("Rastreamento
                    Logístico"), alcançada pelo botão Rastreio e pelos atalhos de
                    logística da lista e do portal do fornecedor. Virou o topo desta
                    aba a pedido do usuário em 2026-09-04, e sub-aba própria em
                    2026-10-19. Escala compacta do §16, como o resto do cromo. */}
                {abaDetalhe === 'recebimento' && subAbaRecebimento === 'rastreamento' && (
                    <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                        <h3 className="text-xs font-semibold text-gray-500 mb-2 flex items-center gap-2">
                            <Truck className={`w-4 h-4 ${A.icon}`} />
                            Rastreamento logístico
                        </h3>

                        {/* FOB: o comprador retira no fornecedor e registra a
                            retirada aqui — o fornecedor não tem ação na logística
                            (utils/formaEntrega). Pedidos do usuário em 2026-10-19. */}
                        {pedidoFob && (
                            <p className="text-sm font-normal text-gray-500">
                                Frete FOB — a retirada é por conta do comprador, e é ele quem registra a retirada aqui. O fornecedor não tem ação nesta etapa.
                            </p>
                        )}

                        <div className="py-8">
                            <OrderLifeline
                                accent={accent}
                                fob={pedidoFob}
                                status={(() => {
                                    switch (order.status) {
                                        case 'Confirmado': return 'CONFIRMED';
                                        case 'Separação': return 'PREPARING';
                                        case 'Em Trânsito': return 'SHIPPED';
                                        case 'Entregue': return 'DELIVERED';
                                        case 'Recebido': return 'RECEIVED';
                                        case 'Divergência': return 'DIVERTED';
                                        default: return 'BIDDING';
                                    }
                                })()}
                                estimatedDelivery={order.deliveryDate ? new Date(order.deliveryDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'A definir'}
                                separationDate={order.separationDate}
                                shippedDate={order.shippedDate}
                                deliveredDate={order.actualDeliveryDate}
                            />
                        </div>

                        <div className={`p-5 rounded-[10px] border grid grid-cols-1 md:grid-cols-3 gap-6 ${A.panel}`}>
                            <div>
                                <p className={`text-xs font-semibold uppercase tracking-wider mb-1 ${A.text}`}>{pedidoFob ? 'Previsão de retirada' : 'Previsão de entrega'}</p>
                                <p className="text-sm font-medium text-gray-900">{order.deliveryDate ? new Date(order.deliveryDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Não informada'}</p>
                            </div>
                            <div>
                                <p className={`text-xs font-semibold uppercase tracking-wider mb-1 ${A.text}`}>{pedidoFob ? 'Retirar em' : 'Fornecedor'}</p>
                                <p className="text-sm font-medium text-gray-900">{supplierName}</p>
                            </div>
                            <div>
                                <p className={`text-xs font-semibold uppercase tracking-wider mb-1 ${A.text}`}>Status atual</p>
                                <p className="text-sm font-medium text-gray-900">{rotuloStatusLogistico(order.status, pedidoFob)}</p>
                            </div>
                        </div>

                        {/* FOB — retirada. Pedidos do usuário em 2026-10-19: o
                            comprador registra a retirada (vira "Retirado" = status
                            'Entregue', que libera Receber) e informa quem, de RH ›
                            Colaboradores, pode retirar (vários) e quem retirou. O
                            fornecedor vê só nome e CPF dos autorizados, para
                            conferir no balcão. Botão desligado sempre diz por quê. */}
                        {ehComprador && pedidoFob && (() => {
                            const situacao = situacaoDaRetirada(order.status);
                            const jaRetirado = ['Entregue', 'Recebido', 'Divergência'].includes(order.status);
                            const podeEditarAutorizados = order.status !== 'Cancelado' && !jaRetirado;
                            const autorizados = retirada?.autorizados ?? [];
                            const motivoDesligado = motivoRetiradaDesligada({ status: order.status, dataRetirada, retiradoPorId });
                            return (
                                <div className="mt-6 pt-6 border-t border-gray-100 space-y-6">
                                    <div className="space-y-1.5">
                                        <p className="text-xs font-semibold text-gray-500">Autorizados a retirar</p>
                                        {autorizados.length === 0 ? (
                                            <p className="text-sm font-normal text-gray-500">
                                                {jaRetirado
                                                    ? 'Nenhum colaborador foi autorizado. Depois da retirada a lista de autorizados não muda mais.'
                                                    : 'Nenhum colaborador autorizado ainda. O fornecedor vê o nome e o CPF de quem estiver nesta lista.'}
                                            </p>
                                        ) : (
                                            <ul className="divide-y divide-gray-100 rounded-[6px] border border-gray-100">
                                                {autorizados.map(a => (
                                                    <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                                                        <span className="text-sm font-normal text-gray-900">
                                                            {a.nome}
                                                            {a.cpf && <span className="text-gray-500"> · CPF {formatarCpf(a.cpf)}</span>}
                                                            {a.cargo && <span className="text-gray-500"> · {a.cargo}</span>}
                                                        </span>
                                                        {podeEditarAutorizados && (
                                                            <ActionIconButton
                                                                kind="delete"
                                                                title={`Remover ${a.nome} dos autorizados`}
                                                                disabled={salvandoAutorizado}
                                                                onClick={() => handleRemoverAutorizado(a)}
                                                            />
                                                        )}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        {jaRetirado && autorizados.length > 0 && (
                                            <p className="text-sm font-normal text-gray-500">Pedido já retirado — a lista de autorizados não muda mais.</p>
                                        )}
                                        {podeEditarAutorizados && (
                                            <div className="pt-1 sm:w-96">
                                                <HierarchicalSelect
                                                    items={itensParaAutorizar(autorizados, colaboradoresRetirada)}
                                                    value=""
                                                    onChange={handleAdicionarAutorizado}
                                                    placeholder="Adicionar colaborador autorizado..."
                                                    panelVariant="drawer"
                                                    drawerTitle="Autorizar a retirar"
                                                    drawerDescription="Colaboradores ativos de RH › Colaboradores. Busque pelo nome ou CPF."
                                                    searchPlaceholder="Buscar por nome ou CPF..."
                                                    size="sm"
                                                    disabled={salvandoAutorizado}
                                                />
                                            </div>
                                        )}
                                    </div>

                                    {jaRetirado ? (
                                        // Já retirado: "Retirado por" continua editável — pedido
                                        // retirado antes deste campo existir (ou registrado sem ele)
                                        // precisa poder dizer quem foi, e erro de digitação se
                                        // corrige. Grava SÓ a coluna: sem status, sem data, sem
                                        // aviso ao fornecedor, sem financeiro (pedido do usuário em
                                        // 2026-10-19, PCO-011-017-0002 já Recebido).
                                        <div className="space-y-1.5">
                                            <p className="text-xs font-semibold text-gray-500">Retirado por</p>
                                            <div className="flex flex-col lg:flex-row lg:items-center gap-x-6 gap-y-2">
                                                <div className="lg:w-96">
                                                    <HierarchicalSelect
                                                        items={itensRetiradoPor(autorizados, colaboradoresRetirada)}
                                                        value={retirada?.retiradoPor?.id ?? ''}
                                                        onChange={handleInformarRetiradoPor}
                                                        placeholder="Informar quem retirou..."
                                                        panelVariant="drawer"
                                                        drawerTitle="Quem retirou"
                                                        drawerDescription="Os autorizados aparecem primeiro. Busque pelo nome ou CPF."
                                                        searchPlaceholder="Buscar por nome ou CPF..."
                                                        size="sm"
                                                        disabled={registrandoRetirada}
                                                        fallbackLabel={retirada?.retiradoPor?.nome}
                                                    />
                                                </div>
                                                <p className="text-sm font-normal text-gray-500">
                                                    {order.actualDeliveryDate
                                                        ? `Retirado em ${new Date(order.actualDeliveryDate.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR')}. `
                                                        : ''}
                                                    {registrandoRetirada
                                                        ? 'Gravando…'
                                                        : retirada?.retiradoPor ? 'Pode corrigir: grava na hora.' : 'Ainda não informado: escolha para gravar.'}
                                                </p>
                                            </div>
                                        </div>
                                    ) : (situacao.pode || situacao.motivo) && (
                                        <div className="flex flex-col lg:flex-row lg:items-end gap-x-6 gap-y-4">
                                            <div className="space-y-1.5 lg:w-96">
                                                <p className="text-xs font-semibold text-gray-500">Retirado por</p>
                                                <HierarchicalSelect
                                                    items={itensRetiradoPor(autorizados, colaboradoresRetirada)}
                                                    value={retiradoPorId}
                                                    onChange={setRetiradoPorId}
                                                    placeholder="Quem retirou..."
                                                    panelVariant="drawer"
                                                    drawerTitle="Quem retirou"
                                                    drawerDescription="Os autorizados aparecem primeiro. Busque pelo nome ou CPF."
                                                    searchPlaceholder="Buscar por nome ou CPF..."
                                                    size="sm"
                                                    disabled={!situacao.pode || registrandoRetirada}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="data-retirada" className="block text-xs font-semibold text-slate-500">Data da retirada</label>
                                                <input
                                                    id="data-retirada"
                                                    type="date"
                                                    value={dataRetirada}
                                                    max={hojeLocal()}
                                                    disabled={!situacao.pode || registrandoRetirada}
                                                    onChange={e => setDataRetirada(e.target.value)}
                                                    className={`h-9 w-full lg:w-48 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-normal text-gray-900 outline-none focus:ring-2 disabled:bg-gray-50 ${A.ring} enabled:hover:border-gray-400`}
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleRegistrarRetirada}
                                                disabled={!!motivoDesligado || registrandoRetirada}
                                                title={motivoDesligado || 'Marcar o pedido como retirado'}
                                                className={`flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-[6px] text-[13px] font-medium text-white transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${A.solidBtn}`}
                                            >
                                                {registrandoRetirada ? <Loader2 className="w-[15px] h-[15px] animate-spin" /> : <Truck className="w-[15px] h-[15px]" />}
                                                Registrar retirada
                                            </button>
                                            {motivoDesligado && (
                                                <p className="text-sm font-normal text-gray-500 lg:pb-2">{motivoDesligado}</p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Fornecedor (FOB): quem o comprador autorizou — nome e CPF,
                            para conferir no balcão. Sem ação: a retirada é do comprador. */}
                        {!ehComprador && pedidoFob && (
                            <div className="mt-6 pt-6 border-t border-gray-100">
                                <AutorizadosRetiradaFornecedor orderId={order.id} portalToken={portalToken} />
                            </div>
                        )}
                    </div>
                )}

                {/* 3-Way Match — ferramenta interna de conferência (compra × NFe × recebimento),
                    fora do escopo do link público */}
                {abaDetalhe === 'recebimento' && subAbaRecebimento === 'match' && ehComprador && <ThreeWayMatchPanel orderId={order.id} />}

                {/* Documentos — anexos do pedido (comprador e fornecedor) e, só
                    para leitura, as notas fiscais já ligadas a ele. */}
                {abaDetalhe === 'recebimento' && subAbaRecebimento === 'documentos' && (
                    <PedidoDocumentos
                        orderId={order.id}
                        portalToken={portalToken}
                        ehComprador={ehComprador}
                        accent={accent}
                        documentos={documentosPedido}
                        onDocumentosChange={setDocumentosPedido}
                        notify={notify}
                    />
                )}

                {/* Receipts from purchase_receipts table */}
                {abaDetalhe === 'recebimento' && subAbaRecebimento === 'conferencia' && receipts.length > 0 && (
                    <div className="space-y-4">
                        {receipts.map((receipt, rIdx) => (
                            <div key={receipt.id} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                                        {receipt.status === 'Recebido' ? (
                                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                                        ) : receipt.status === 'Divergência' ? (
                                            <AlertTriangle className="w-4 h-4 text-amber-500" />
                                        ) : (
                                            <Package className={`w-4 h-4 ${A.chipAltIcon}`} />
                                        )}
                                        {receipt.status === 'Parcial' ? 'Recebimento Parcial' : `Conferência de Entrega`}
                                        {receipts.length > 1 && (
                                            <span className="text-xs font-black text-gray-400 bg-gray-100 px-2 py-0.5 rounded-lg">#{receipts.length - rIdx}</span>
                                        )}
                                    </h3>
                                    <span className="text-xs font-black text-gray-400 uppercase tracking-widest">
                                        {new Date(receipt.receivedAt).toLocaleString('pt-BR')}
                                    </span>
                                </div>

                                {receipt.items.length > 0 && (
                                    <div className="overflow-x-auto rounded-xl border border-gray-100">
                                        <table className="w-full">
                                            <thead className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                <tr>
                                                    <th className="px-6 py-2 text-left border-r border-gray-100">Item</th>
                                                    <th className="px-6 py-2 text-right border-r border-gray-100">Pedido</th>
                                                    <th className="px-6 py-2 text-right">Recebido</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-50">
                                                {receipt.items.map((item, iIdx) => {
                                                    const isShort = item.quantityReceived < item.quantityOrdered;
                                                    return (
                                                        <tr key={`${item.orderItemCode}-${iIdx}`} className={isShort ? 'bg-amber-50/50' : ''}>
                                                            <td className="px-6 py-2.5 border-r border-gray-100">
                                                                <p className="text-sm font-normal text-gray-700">{item.description}</p>
                                                                {item.issue && (
                                                                    <p className="text-xs text-amber-600 mt-0.5">{item.issue}</p>
                                                                )}
                                                            </td>
                                                            <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-normal text-gray-600">
                                                                {item.quantityOrdered} {item.unit}
                                                            </td>
                                                            <td className={`px-6 py-2.5 text-right text-sm font-normal ${isShort ? 'text-amber-600' : 'text-emerald-600'}`}>
                                                                {item.quantityReceived} {item.unit}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {receipt.notes && (
                                    <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                                        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">Observações</p>
                                        <p className="text-sm text-gray-700 italic">"{receipt.notes}"</p>
                                    </div>
                                )}

                                {receipt.photoPath && receiptPhotoUrls[receipt.photoPath] && (
                                    <a
                                        href={receiptPhotoUrls[receipt.photoPath]}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`block relative group overflow-hidden rounded-xl border-2 border-gray-100 transition-all aspect-video bg-gray-50 ${A.borderHover}`}
                                    >
                                        <img
                                            src={receiptPhotoUrls[receipt.photoPath]}
                                            alt="Comprovante"
                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                        />
                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                            <div className="bg-white/90 p-2 rounded-lg flex items-center gap-2 text-xs font-bold text-gray-900">
                                                <ExternalLink className="w-4 h-4" />
                                                Ver em tamanho real
                                            </div>
                                        </div>
                                    </a>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {/* §12 — o fornecedor não vê o 3-way match (conferência interna do
                    comprador), então sem comprovante nem divergência a aba ficaria
                    em branco abaixo do rastreamento.
                    ⚠️ Este empty state aparecia SEMPRE no link público, mesmo com
                    comprovante gravado, porque as duas listas nunca eram
                    carregadas — o que fazia a tela mentir em vez de informar. */}
                {/* Com sub-abas, o estado vazio vale para os DOIS perfis: a
                    Conferência sozinha, sem nada, ficaria em branco. */}
                {abaDetalhe === 'recebimento' && subAbaRecebimento === 'conferencia' && receipts.length === 0 && discrepancies.length === 0 && (
                    <div className="bg-white rounded-[10px] shadow-sm border border-gray-100 text-center py-12">
                        <ClipboardCheck className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-gray-900 mb-2">Nada recebido ainda</h3>
                        <p className="text-sm text-gray-500">
                            {ehComprador
                                ? 'A conferência aparece aqui quando você usar Receber, depois da entrega (no FOB, depois da retirada).'
                                : 'Os comprovantes de entrega e as divergências aparecem aqui assim que o recebimento for registrado.'}
                        </p>
                    </div>
                )}

                {/* Discrepancy Workflow — divergência é sempre sobre item recebido */}
                {abaDetalhe === 'recebimento' && subAbaRecebimento === 'conferencia' && discrepancies.length > 0 && (
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
                        <div className="flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-500" />
                            <h3 className="text-xs font-black text-gray-900">
                                Divergências
                            </h3>
                            <span className="ml-auto px-2 py-0.5 rounded-lg text-xs font-black bg-amber-100 text-amber-700">
                                {discrepancies.filter(d => d.status === 'Pendente').length} pendente(s)
                            </span>
                        </div>

                        <div className="space-y-3">
                            {discrepancies.map(d => {
                                const statusColors: Record<string, string> = {
                                    Pendente:  'bg-amber-100 text-amber-700 border-amber-200',
                                    Resolvida: 'bg-emerald-100 text-emerald-700 border-emerald-200',
                                    Aceita:    'bg-blue-100 text-blue-700 border-blue-200',
                                    Devolvida: 'bg-gray-100 text-gray-600 border-gray-200',
                                };
                                return (
                                    <div key={d.id} className={`p-4 rounded-2xl border space-y-3 ${d.status === 'Pendente' ? 'border-amber-200 bg-amber-50/50' : 'border-gray-100 bg-gray-50/50'}`}>
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-bold text-gray-900 leading-snug">{d.description}</p>
                                                <p className="text-xs text-gray-500 mt-0.5">
                                                    {d.quantity} {d.unit} —{' '}
                                                    <span className="font-medium text-amber-600">{rotuloDoProblema(d.issue)}</span>
                                                </p>
                                            </div>
                                            <span className={`shrink-0 px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-widest border ${statusColors[d.status]}`}>
                                                {d.status}
                                            </span>
                                        </div>

                                        {d.resolutionNotes && (
                                            <p className="text-xs text-gray-500 italic border-l-2 border-gray-200 pl-2">
                                                {d.resolutionNotes}
                                            </p>
                                        )}

                                        {/* Resposta do fornecedor — visível para os DOIS lados: é a
                                            razão de ela existir (o comprador precisa lê-la antes de
                                            decidir como resolver). */}
                                        {d.supplierResponse && (
                                            <div className="border-l-2 border-blue-200 pl-2">
                                                <p className="text-xs font-semibold text-gray-500">Resposta do fornecedor</p>
                                                <p className="text-xs text-gray-700 mt-0.5">{d.supplierResponse}</p>
                                            </div>
                                        )}

                                        {/* O fornecedor responde; ele NÃO resolve. */}
                                        {!ehComprador && d.status === 'Pendente' && !d.supplierResponse && (
                                            <div className="flex flex-col sm:flex-row gap-2">
                                                <input
                                                    type="text"
                                                    placeholder="Responder ao comprador..."
                                                    value={respostasFornecedor[d.id] || ''}
                                                    onChange={e => setRespostasFornecedor(prev => ({ ...prev, [d.id]: e.target.value }))}
                                                    onKeyDown={e => { if (e.key === 'Enter') handleResponderDivergencia(d.id); }}
                                                    className={`flex-1 h-9 text-sm rounded-[6px] border border-gray-300 px-3 outline-none focus:ring-2 bg-white ${A.ring} enabled:hover:border-gray-400`}
                                                />
                                                <button
                                                    onClick={() => handleResponderDivergencia(d.id)}
                                                    disabled={resolvingId === d.id || !(respostasFornecedor[d.id] || '').trim()}
                                                    className={`h-9 px-3.5 rounded-[6px] text-[13px] font-medium text-white transition-all active:scale-95 disabled:opacity-50 shrink-0 ${A.solidBtn}`}
                                                >
                                                    {resolvingId === d.id ? 'Enviando...' : 'Responder'}
                                                </button>
                                            </div>
                                        )}

                                        {ehComprador && d.status === 'Pendente' && (
                                            <div className="space-y-2">
                                                <input
                                                    type="text"
                                                    placeholder="Observação da resolução (opcional)"
                                                    value={resolutionInputs[d.id] || ''}
                                                    onChange={e => setResolutionInputs(prev => ({ ...prev, [d.id]: e.target.value }))}
                                                    className="w-full text-form-input rounded-[6px] border border-gray-300 px-3 h-9 outline-none focus:ring-2 focus:ring-amber-300 bg-white enabled:hover:border-gray-400"
                                                />
                                                <div className="flex gap-2">
                                                    {(['Resolvida', 'Aceita', 'Devolvida'] as DiscrepancyStatus[]).map(s => (
                                                        <button
                                                            key={s}
                                                            onClick={() => handleResolveDiscrepancy(d.id, s)}
                                                            disabled={resolvingId === d.id}
                                                            className={`flex-1 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all disabled:opacity-50 ${
                                                                s === 'Resolvida' ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' :
                                                                s === 'Aceita'    ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' :
                                                                                    'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                                            }`}
                                                        >
                                                            {resolvingId === d.id ? '...' : s}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}


                {/* "Documentos Fiscais" (upload + lista de NFe) morava aqui e
                    duplicava telas já dedicadas a nota fiscal: a aba Nota Fiscal
                    do fornecedor (InvoiceManager/PortalInvoices) e, do lado do
                    comprador, Financeiro › Contas a Pagar › aba Notas. Mesmo
                    dado, dois lugares — removido a pedido do usuário em
                    2026-08-21 (mesmo raciocínio da remoção do Fluxo de
                    Atendimento em 2026-08-20).
                    Em 2026-11-09 o usuário pediu de volta um lugar para enviar
                    NF/recibo no pedido: virou Recebimento › Documentos, que NÃO
                    repete aquele problema — o anexo só guarda o arquivo (não cria
                    nota nem título), e as notas dos outros módulos aparecem lá só
                    para leitura. */}

                {/* Notification Log — e-mail, WhatsApp e webhook disparados para o
                    fornecedor são comunicação do pedido: vivem na aba Comunicação,
                    junto do chat. Fora das abas, apareciam repetidos nas quatro. */}
                {abaDetalhe === 'comunicacao' && notifLogs.length > 0 && (
                    <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                        <h3 className="text-xs font-black text-gray-900 mb-4 flex items-center gap-3">
                            <div className={`p-2 rounded-[6px] ${A.chipAlt}`}>
                                <Zap className={`w-4 h-4 ${A.chipAltIcon}`} />
                            </div>
                            Histórico de Notificações
                            <span className="ml-auto text-sm font-normal text-gray-500">{notifLogs.length}</span>
                        </h3>
                        <div className="space-y-2">
                            {notifLogs.map(log => {
                                const channelIcon = log.channel === 'email' ? '✉' : log.channel === 'whatsapp' ? '💬' : '⚡';
                                const channelLabel = log.channel === 'email' ? 'E-mail' : log.channel === 'whatsapp' ? 'WhatsApp' : 'Webhook';
                                // WhatsApp: Na fila / Enviada / Entregue / Lida / Falhou /
                                // Confirmação pendente, lido do log (utils/canalWhatsappDoPedido).
                                const rotuloStatus = log.channel === 'whatsapp'
                                    ? rotuloDoLogWhatsapp(log)
                                    : log.status === 'sent' ? 'Enviado' : log.status === 'failed' ? 'Falhou' : 'Pendente';
                                // §8 — status é texto colorido, sem pílula nem caixa alta.
                                const corStatus = log.status === 'failed'
                                    ? 'text-red-600'
                                    : log.status === 'pending'
                                        ? 'text-amber-700'
                                        : rotuloStatus === 'Entregue' || rotuloStatus === 'Lida' || log.channel !== 'whatsapp'
                                            ? 'text-emerald-700'
                                            : 'text-blue-600';
                                return (
                                    <div key={log.id} className="flex items-start gap-3 p-3 rounded-[6px] bg-gray-50/50 border border-gray-100">
                                        <span className="text-base leading-none mt-0.5">{channelIcon}</span>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="text-xs font-semibold text-gray-500">{channelLabel}</span>
                                                <span className={`text-sm font-normal ${corStatus}`}>{rotuloStatus}</span>
                                            </div>
                                            {log.recipient && (
                                                <p className="text-xs text-gray-500 font-medium truncate mt-0.5">{log.recipient}</p>
                                            )}
                                            {log.subject && (
                                                <p className="text-xs text-gray-700 font-bold truncate">{log.subject}</p>
                                            )}
                                            {log.error && (
                                                <p className="text-xs text-red-500 mt-0.5 truncate" title={log.error}>{log.error}</p>
                                            )}
                                        </div>
                                        <span className="text-xs text-gray-400 shrink-0">
                                            {new Date(log.createdAt).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' })}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* ── Aba "Comunicação" ── */}
                {/* O chat era canal INTERNO de compras: o fornecedor via um cartão
                    "Conversa indisponível aqui" nas duas visões. Virou canal entre
                    as duas partes a pedido do usuário em 2026-09-07 — o fornecedor
                    lê e escreve, pelo token (RPC) ou com sessão.
                    ⚠️ Do lado do comprador ele também não funcionava: `order_chats`
                    tinha RLS ligada e ZERO policies, então todo INSERT era negado e
                    a tabela estava com 0 linhas. Corrigido na migration desta frente. */}
                {abaDetalhe === 'comunicacao' && temRemetente && (
                    <OrderChat
                        orderId={orderId}
                        currentUser={currentUser}
                        perfil={ehComprador ? 'comprador' : 'fornecedor'}
                        portalToken={portalToken}
                        accent={accent}
                        whatsappDoOpenwa={ehComprador && canalWhatsapp.tipo === 'openwa'}
                    />
                )}

                {/* §12 — sem sessão E sem token não há de quem assinar a mensagem.
                    Isto NÃO é corte por perfil (por isso `temRemetente`, e não
                    mais uma negação de token solta no meio do JSX). */}
                {abaDetalhe === 'comunicacao' && !temRemetente && (
                    <div className="bg-white rounded-[10px] shadow-sm border border-gray-100 text-center py-12">
                        <MessageCircle className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-gray-900 mb-2">Conversa indisponível aqui</h3>
                        <p className="text-sm text-gray-500">Entre no sistema para acompanhar e responder as mensagens deste pedido.</p>
                    </div>
                )}
                </div>

                {/* O sticky vive no CONTAINER, não no cartão de status: com o
                    cartão de Observações abaixo dele, sticky no cartão faria o de
                    baixo rolar por trás do que ficou preso. */}
                {abaDetalhe === 'dados' && (
                <div className="space-y-6 lg:sticky lg:top-6">
                    <div className={`p-5 rounded-[10px] shadow-sm flex flex-col gap-4 text-white relative overflow-hidden ${A.solid}`}>
                        <div className="absolute -top-10 -right-10 w-24 h-24 bg-white/10 rounded-full blur-2xl" />

                        <div>
                            <h3 className="text-xs font-semibold text-white/60 mb-1">Status interno</h3>
                            <p className="text-sm font-medium leading-snug">
                                Este pedido encontra-se no estágio de <span className="bg-white/20 px-2 py-0.5 rounded-md text-white">{rotuloStatusLogistico(order.status, pedidoFob)}</span>.
                            </p>
                        </div>

                        <div className="flex flex-col gap-2 pt-4 border-t border-white/10">
                            {order.status === 'Rascunho' && (
                                <button
                                    onClick={() => handleUpdateStatus('Enviado')}
                                    className={`w-full h-9 bg-white rounded-[6px] text-[13px] font-medium hover:bg-gray-50 transition-all active:scale-95 ${A.onSolid}`}
                                >
                                    Enviar para fornecedor
                                </button>
                            )}

                            {order.status === 'Enviado' && (() => {
                                const isSupplier = currentUser && supplierEmail &&
                                    currentUser.email.toLowerCase() === supplierEmail.toLowerCase();

                                return isSupplier ? (
                                    <div className="space-y-2">
                                        <button
                                            onClick={() => handleUpdateStatus('Confirmado')}
                                            className="w-full h-9 bg-emerald-500 text-white rounded-[6px] text-[13px] font-medium hover:bg-emerald-600 transition-all active:scale-95 border border-emerald-400"
                                        >
                                            Confirmar pedido
                                        </button>
                                        <button
                                            onClick={() => setShowNegotiation(true)}
                                            className="w-full h-9 bg-white/10 text-white rounded-[6px] text-[13px] font-medium hover:bg-white/20 transition-all border border-white/20 active:scale-95"
                                        >
                                            Negociar condições
                                        </button>
                                    </div>
                                ) : (
                                    <div className="p-3 bg-white/10 rounded-[6px] border border-white/10 backdrop-blur-sm">
                                        <p className="text-xs text-white/80 font-medium">
                                            {pedidoFob
                                                ? 'Aguardando aceite do fornecedor… No frete FOB você já pode registrar a retirada na aba Recebimento.'
                                                : 'Aguardando aceite do fornecedor…'}
                                        </p>
                                    </div>
                                );
                            })()}

                            {order.status === 'Em Negociação' && (
                                <button
                                    onClick={() => setShowNegotiation(true)}
                                    className={`w-full h-9 rounded-[6px] text-[13px] font-medium transition-all active:scale-95 ${A.onSolidSecondary}`}
                                >
                                    Entrar na sala de negociação
                                </button>
                            )}

                            {(order.status === 'Rascunho' || order.status === 'Enviado') && (
                                <button
                                    onClick={() => handleUpdateStatus('Cancelado')}
                                    className="w-full h-9 border border-white/20 text-white/70 rounded-[6px] text-[13px] font-medium hover:bg-white/10 transition-all active:scale-95"
                                >
                                    Cancelar pedido
                                </button>
                            )}

                            {order.status === 'Confirmado' && (
                                <div className="p-3 bg-white/10 rounded-[6px] border border-white/10">
                                    <p className="text-xs text-white font-semibold mb-1.5 flex items-center gap-2">
                                        <CheckCircle2 className="w-3 h-3" />
                                        Confirmado
                                    </p>
                                    <p className="text-xs text-white/70 leading-relaxed font-medium">
                                        {pedidoFob
                                            ? 'O fornecedor aceitou o pedido. Frete FOB: registre a retirada na aba Recebimento.'
                                            : 'O fornecedor aceitou o pedido. Aguarde a atualização das etapas de logística.'}
                                    </p>
                                </div>
                            )}

                            {['Entregue', 'Recebido', 'Divergência'].includes(order.status) && (
                                <button
                                    onClick={() => handleUpdateStatus('Cancelado')}
                                    className="w-full h-9 border border-white/20 text-white/70 rounded-[6px] text-[13px] font-medium hover:bg-white/10 transition-all active:scale-95"
                                >
                                    Cancelar pedido
                                </button>
                            )}
                        </div>
                    </div>

                    {/* O cartão "Observações" saiu daqui em 2026-09-17: o comprador
                        edita as notas em Dados Gerais (com a opção "Visível para o
                        fornecedor") e o fornecedor as lê no bloco Dados gerais dele —
                        aqui seria a mesma coisa pela terceira vez. */}
                </div>
                )}
            </div>

            {/* Receipt Modal */}
            {showReceiptModal && order && (
                <OrderReceiptModal
                    order={order}
                    onClose={() => setShowReceiptModal(false)}
                    onSave={r => {
                        void loadOrderData();
                        if (!r) return;
                        const base = r.status === 'Recebido' ? 'Recebimento confirmado.'
                            : r.status === 'Parcial' ? 'Recebimento parcial registrado — o resto fica a receber.'
                            : 'Recebimento registrado com divergência.';
                        const fin = fraseDoFinanceiro(r.financeiro);
                        notify(fin ? `${base} ${fin}` : base);
                    }}
                />
            )}
            {/* Negotiation Modal */}
            {showNegotiation && order && currentUser && (
                <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
                    <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-full max-h-[90vh] flex flex-col overflow-hidden border border-gray-200">
                        <NegotiationHub
                            accent={accent}
                            order={order}
                            currentUserEmail={currentUser.email}
                            currentUserRole={
                                currentUser.email.toLowerCase() === supplierEmail.toLowerCase()
                                    ? 'supplier' : 'buyer'
                            }
                            onClose={() => setShowNegotiation(false)}
                            onUpdate={() => loadOrderData()}
                            portalToken={portalToken}
                        />
                    </div>
                </div>
            )}
        </div>
        {/* §13 — toast fixo em bottom-6 right-6 (estava em bottom-8 right-8). */}
        {notification && (
            <div className={`fixed bottom-6 right-6 z-[200] px-6 py-4 rounded-[10px] shadow-2xl flex items-center gap-3 text-white text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
                notification.type === 'error' ? 'bg-red-500' : notification.type === 'info' ? 'bg-blue-500' : 'bg-emerald-500'
            }`}>
                {notification.type === 'error' ? <AlertCircle className="w-5 h-5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 shrink-0" />}
                {notification.message}
            </div>
        )}
        {/* O modal de confirmação escrito à mão morava aqui. §14: quem desenha é o
            `useConfirm()` do sistema — ver o adaptador `askConfirm` no topo. */}
        </>
    );
};

export default SupplyChainOrderDetails;
