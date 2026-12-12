import { moverEntreAbas } from './ui/abasPeloTeclado';
import MoneyCentsInput from './ui/MoneyCentsInput';
import React from 'react';
import { abrirDocumentoDoPortal } from '../lib/storageAssinado';
import ActionIconButton from './ui/ActionIconButton';
import {
    LayoutDashboard,
    Building2,
    Calendar,
    BookOpen,
    FileText,
    Sun,
    Cloud,
    CloudRain,
    TrendingUp,
    HardHat,
    DollarSign,
    MapPin,
    Clock,
    CheckCircle2,
    AlertCircle,
    Download,
    Info,
    CloudSun,
    ChevronRight,
    Pencil,
    Plus,
    X,
    Camera,
    Video,
    Table2,
    ShieldCheck,
    Sparkles,
    Palette,
    FileDown,
    Settings2,
    Eye,
    EyeOff,
    UserCircle,
    User,
    Phone,
    Mail,
    Hash,
    Home,
    Save,
    Smartphone,
    Bell,
    ArrowRight,
    Wallet,
    Wrench,
    ClipboardList,
    MoreHorizontal,
    ChevronDown,
    HelpCircle,
    ArrowLeft,
    Link2,
    LogOut,
    KeyRound,
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, AreaChart, Area, XAxis, YAxis, CartesianGrid, Line, ComposedChart, Bar, LabelList, Legend } from 'recharts';
import { buildPlanningView, type PlanningView, type PlanningScale } from '../utils/portalPlanningUtils';
import type { PortalPlanning, PortalCondominio, PortalUnidades, PortalAssembleia } from '../services/clientPortalService';
import type { OpcaoVoto } from '../services/condominioAssembleiaService';
import { aplicarVotoLocal } from './client/AssembleiasCondominio';
import { CONDOMINIO_VAZIO, UNIDADES_VAZIO } from '../services/clientPortalService';
import CondominioTab, { ABAS_CONDOMINIO, type AbaCondominio } from './client/CondominioTab';
import UnidadeTab from './client/UnidadeTab';
import ClientPortalMyData from './client/portal/ClientPortalMyData';
import ClientPortalLinkModal from './client/ClientPortalLinkModal';
import { useStore } from '../store/useStore';
// Fonte única do que a categoria do cliente significa. Comparação literal
// (`=== 'Locação'`) quebrava caladamente a cada categoria nova — foi o que
// aconteceu em 01/09 com "Locação e Condominio" e "Síndico".
import { ehLocacao, ehServicos, presetDeAbas, rotuloDaCategoria, grupoDoNegocio } from '../utils/clientCategory';
import { fmtBRL } from '../utils/format';
import { ProjectSettings, BudgetEntry, DiaryEntry, UserProfile, Client, PaymentInstallment, Contract } from '../types';
import { temAcessoTotal } from '../lib/acessoTotal';
import { calculateProjectProgress, calculateUpcomingPhases, getPhaseSchedule, calculateRealizedFinancialProgress, calculatePlannedFinancialProgress } from '../utils/projectUtils';
import ProjectGallery from './ProjectGallery';
import { ClientAIInsight } from '../services/clientAiService';
import AIInsightCard from './AIInsightCard';
import FinishSelection from './FinishSelection';
import ClientList from './ClientList';
import { clientService } from '../services/clientService';
import { clientRequestsService, ClientRequest } from '../services/clientRequestsService';
import { clientMessagesService, ClientPortalMessage } from '../services/clientMessagesService';
import { exportService } from '../services/exportService';
import { financialReceiptService } from '../services/financialReceiptService';
import { numeroRecibo } from '../utils/reciboRecebimento';
import { commercialFinanceService } from '../services/commercialFinanceService';
import { contractService } from '../services/contractService';
import { clientPortalService, PortalGedDocument } from '../services/clientPortalService';
import { documentService } from '../services/documentService';
import { projectService } from '../services/projectService';
import { orderService } from '../services/orderService';
import { PurchaseOrder } from '../types';
import MobilePreviewFrame from './MobilePreviewFrame';
import { useConfirm } from './ui/confirm';
import { useToast } from '../hooks/useToast';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from './ui/sheet';
import { usePersistedState } from './ui/TableUtils';
import { KpiCard } from './ui/KpiCard';
import { isObra } from '../utils/projectClassification';
import { useDiaryMediaUrls } from '../hooks/useDiaryMediaUrls';
import { PortalHelp } from './portal/PortalHelp';
import { DocumentosParaAssinar } from './assinatura/DocumentosParaAssinar';
import { signatarioDaUrl } from '../services/assinaturaInternaService';
import { avisarAcaoDoPortal } from '../utils/portalEventos';
import { useInstalarPortal } from '../lib/instalarPortal';
import { acessoLembrado, lembrarAcesso, esquecerAcesso } from '../lib/acessoLembradoPortalCliente';
import { CLIENT_PORTAL_TAB_IDS, type ClientPortalTabId, secoesLiberadas, secaoAtual, destinoDaSecao, abaVisivelDoPortal, abasDoCelularCliente, ROTULO_CURTO_CLIENTE, GRUPO_NEGOCIO, type ItemDoCelularCliente } from '../utils/clientPortalTabs';
import { PortalTabs } from './portal/PortalKit';

/** As abas do portal. Era uma união literal repetida em dois lugares (prop e
 *  `useState`) — aba nova exigia editar as duas, e esquecer uma só aparece como
 *  erro de tipo no `setActiveTab`, longe da causa. Os ids moram em
 *  utils/clientPortalTabs.ts (a ajuda do portal usa a mesma lista); 'clientes'
 *  é id legado, sem aba. */
export type ClientAreaTabId = ClientPortalTabId | 'clientes';

interface ClientAreaProps {
    settings: ProjectSettings;
    budget: BudgetEntry[];
    profile?: { group: string; role: string; email?: string };
    clientProfile?: Client | null;
    clients?: Client[]; // For admin selection
    organizationId?: string | null; // Fallback quando settings não traz organizationId (ex.: portal sem projeto aberto)
    activeTab?: ClientAreaTabId;
    portalToken?: string;
    onUpdateSettings?: (settings: ProjectSettings) => void;
    onClientSelect?: (client: Client) => void;
    /** Renderiza a área como o cliente a vê (sem chrome de admin), usado na prévia mobile. */
    isPreview?: boolean;
    /** Prévia do gestor (Configurações › Ajuda dos Portais): abre este tour ao montar. */
    forcarTour?: string | null;
    /** Login por e-mail (16/10/2026): "Sair" no menu de conta. Pelo link não há sessão. */
    onLogout?: () => void;
}

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#6366F1', '#14B8A6'];

// Selo de status de contrato no dashboard do portal (minuta = "Em elaboração").
// `cls` (pílula) segue em uso só no mobile (fora do escopo desta aplicação do guia);
// `textCls` é a versão §8 (texto colorido simples, sem pílula) usada no desktop.
const contractDashBadge = (status?: string): { label: string; cls: string; textCls: string } =>
    status === 'Assinado' ? { label: 'Assinado', cls: 'bg-emerald-100 text-emerald-700', textCls: 'text-emerald-700' }
    : status === 'Minuta' ? { label: 'Em elaboração', cls: 'bg-amber-100 text-amber-700', textCls: 'text-amber-600' }
    : { label: status || 'Ativo', cls: 'bg-blue-100 text-blue-700', textCls: 'text-blue-700' };

// §8 — Status Badge de chamados (Últimos Chamados) em texto simples, sem pílula.
const STATUS_TEXT_COLOR: Record<string, string> = { Aberto: 'text-amber-700', 'Em Andamento': 'text-blue-700', Aguardando: 'text-purple-700', Resolvido: 'text-emerald-700', Cancelado: 'text-gray-400' };

export const ClientArea: React.FC<ClientAreaProps> = ({ settings, budget, profile, clientProfile, organizationId, activeTab: initialTab, portalToken, onUpdateSettings, onClientSelect, isPreview = false, forcarTour = null, onLogout }) => {
    const confirm = useConfirm();
    const { showToast } = useToast();
    // Lido na montagem: o cartão de assinaturas limpa o ?assinar da URL logo depois.
    const [chegouParaAssinar] = React.useState(() => !!signatarioDaUrl());
    const [activeTab, setActiveTab] = React.useState<ClientAreaTabId>(initialTab || 'dashboard');
    const [orders, setOrders] = React.useState<PurchaseOrder[]>([]);
    const [aiInsight] = React.useState<ClientAIInsight | null>(null);
    // §3 — viewMode persistido (sobrevive a navegação/reload). A tela não tem busca
    // nem filtro para persistir: o único controle de recorte é este toggle.
    const [viewMode, setViewMode] = usePersistedState<'grid' | 'list'>('clientArea:viewMode', 'list');
    const [selectedEntry, setSelectedEntry] = React.useState<DiaryEntry | null>(null);
    const [showGenerator, setShowGenerator] = React.useState(false);
    const [genConfig, setGenConfig] = React.useState({
        type: 'PARCELADO' as 'VISTA' | 'PARCELADO',
        sinal: 0,
        chaves: 0,
        numMensais: 12,
        numSeme: 0,
        valSeme: 0,
        numAnual: 0,
        valAnual: 0,
        startDate: new Date().toISOString().split('T')[0]
    });
    // Na prévia mobile, renderiza exatamente o que o cliente vê (sem permissões de admin).
    // Prévia do gestor = isPreview SEM token. O link real (App.tsx) também passa
    // isPreview, só para esconder o cromo de admin — e o cliente ali é de verdade.
    const previaDoGestor = isPreview && !portalToken;
    const isAdmin = !isPreview && (profile?.role === UserProfile.ADMIN || temAcessoTotal(profile?.email));

    const [showTabConfig, setShowTabConfig] = React.useState(false);
    const [showMobilePreview, setShowMobilePreview] = React.useState(false);
    // Link de Acesso (link público do cliente) — mesmo modal da lista de clientes
    const [showLinkModal, setShowLinkModal] = React.useState(false);
    const [showMeusDados, setShowMeusDados] = React.useState(false);
    const [meusDadosForm, setMeusDadosForm] = React.useState<Partial<Client>>({});
    const [savingDados, setSavingDados] = React.useState(false);
    const [globalClientInstallments, setGlobalClientInstallments] = React.useState<PaymentInstallment[]>([]);
    const [clientContracts, setClientContracts] = React.useState<Contract[]>([]);
    const [viewingContract, setViewingContract] = React.useState<Contract | null>(null);
    const [planningView, setPlanningView] = React.useState<PlanningView | null>(null);
    const [planningRaw, setPlanningRaw] = React.useState<PortalPlanning | null>(null);
    const [planningScale, setPlanningScale] = React.useState<PlanningScale>('month');
    const [planningLoadedKey, setPlanningLoadedKey] = React.useState<string | null>(null);
    const [clientRequests, setClientRequests] = React.useState<ClientRequest[]>([]);
    const [requestsLoading, setRequestsLoading] = React.useState(false);
    const [showNewRequestForm, setShowNewRequestForm] = React.useState(false);
    const [newRequestForm, setNewRequestForm] = React.useState({ title: '', description: '', category: 'Geral', priority: 'Média', unitId: '' });
    const [portalMessages, setPortalMessages] = React.useState<ClientPortalMessage[]>([]);
    const [unreadCount, setUnreadCount] = React.useState(0);
    const [showNotifications, setShowNotifications] = React.useState(false);
    const [showMoreSheet, setShowMoreSheet] = React.useState(false);
    const [mobileFinTab, setMobileFinTab] = React.useState<'detalhe' | 'historico'>('detalhe');

    // Aba Documentos — GED (opura_documents) é a fonte única (ver migration 20270821000008/9);
    // substitui o antigo array JSON `clientDocuments`. Formato normalizado entre o caminho
    // anon (token, via RPC) e o preview autenticado do admin (via RLS direta).
    interface PortalGedDocView { id: string; shareId?: string; nome: string; descricao?: string; categoria: string; storage_path?: string; mime_type?: string; data_validade?: string }
    const [gedDocuments, setGedDocuments] = React.useState<PortalGedDocView[]>([]);
    const [gedDocsLoading, setGedDocsLoading] = React.useState(false);
    const [condominio, setCondominio] = React.useState<PortalCondominio>(CONDOMINIO_VAZIO);
    const [condominioLoading, setCondominioLoading] = React.useState(false);
    // Assembleias do condomínio (Task A8): RPC própria, na MESMA precedência do
    // condomínio — token manda; sem ele, o cliente logado (ou o admin espiando).
    // O voto não depende disso: ele passa pela SESSÃO (quem abriu o link e também
    // está logado com o e-mail do cadastro vota; o admin espiando, não).
    const [assembleias, setAssembleias] = React.useState<PortalAssembleia[]>([]);
    const [assembleiasLoading, setAssembleiasLoading] = React.useState(false);
    // Resposta velha não sobrescreve a nova: entrar de novo na aba, ou a releitura
    // depois de um voto recusado, dispara outra chamada; só a última vale.
    const pedidoDeAssembleias = React.useRef(0);
    const carregarAssembleias = React.useCallback(() => {
        const pedido = ++pedidoDeAssembleias.current;
        const vivo = () => pedido === pedidoDeAssembleias.current;
        setAssembleiasLoading(true);
        const load = portalToken
            ? clientPortalService.getAssembleiasByToken(portalToken)
            : (clientProfile
                ? clientPortalService.getAssembleiasForClient(clientProfile.id)
                : Promise.resolve([] as PortalAssembleia[]));
        return load
            .then(lista => { if (vivo()) setAssembleias(lista); })
            .catch(console.error)
            .finally(() => { if (vivo()) setAssembleiasLoading(false); });
    }, [portalToken, clientProfile?.id]);
    const votarAssembleia = React.useCallback(async (itemId: string, unitId: string, opcao: OpcaoVoto) => {
        try {
            const voto = await clientPortalService.votarAssembleia(itemId, unitId, opcao);
            // §22 — estado local, sem recarregar a lista inteira.
            setAssembleias(prev => aplicarVotoLocal(prev, itemId, unitId, voto));
        } catch (e) {
            // Recusado: o estado do banco mudou (encerrou, cota venceu) — a tela
            // relê para a cédula mostrar o motivo certo. O erro (já traduzido)
            // sobe para a cédula exibir.
            carregarAssembleias();
            throw e;
        }
    }, [carregarAssembleias]);
    // A seção do Condomínio sobe para cá porque, no link público, quem a escolhe
    // é o MENU LATERAL (subitens do grupo "Condomínio"), não a barra de abas
    // dentro da tela. Mesma chave que o `CondominioTab` usa sozinho na prévia do
    // síndico — a pessoa volta na seção em que estava.
    const [abaCondominio, setAbaCondominio] = usePersistedState<AbaCondominio>('clientArea:condominioSubtab', 'dados');
    const [condominioAberto, setCondominioAberto] = React.useState(false);
    // Grupo aberto sempre que a tela é do Condomínio — inclusive quando se chega
    // nela sem clicar no menu (deep-link de Ocupações, botão de outra tela).
    React.useEffect(() => { if (activeTab === 'condominio') setCondominioAberto(true); }, [activeTab]);
    // Grupo "Minha compra"/"Minha locação" (plano 2026-11-29-portal-cliente-grupo-minha-compra):
    // mesmo comportamento do grupo Condomínio — só abre e fecha; abre sozinho quando
    // a aba ativa é dele (efeito logo depois de `grupoNegocio`, mais abaixo).
    const [negocioAberto, setNegocioAberto] = React.useState(false);
    // No celular o grupo é UM item da barra: tocar nele volta à última aba do grupo
    // vista (plano 2026-12-02-portal-cliente-minha-compra-celular).
    const [ultimaDoNegocio, setUltimaDoNegocio] = React.useState<string | null>(null);
    // Aba "Dados da Unidade" — o imóvel COMPRADO/ALUGADO (vem de commercial_deals).
    // Não confundir com `condominio.unidades`, que é onde a pessoa OCUPA hoje
    // (unit_occupancies): um cliente pode ter as duas, e elas não coincidem.
    const [unidades, setUnidades] = React.useState<PortalUnidades>(UNIDADES_VAZIO);
    const [unidadesLoading, setUnidadesLoading] = React.useState(false);

    /**
     * Deep-link vindo de Comercial › Condomínios › Ocupações
     * ("Ver no Portal do Cliente"): abre AQUELE cliente na aba Condomínio.
     *
     * ⚠️ O consumo mora AQUI, e não no `ClientList`, porque aquela lista só
     * renderiza para admin (`isAdmin && !clientProfile`). Com o consumidor lá,
     * um colaborador não-admin clicava e caía na "Área do Cliente" genérica —
     * navegava e não fazia nada, que é o pior tipo de botão. Aqui basta ter
     * permissão de LER o cliente; a RLS decide o resto.
     *
     * Dois passos: carrega o cliente, e no render seguinte (já com
     * `clientProfile`) troca a aba e limpa o foco, para não reabrir sempre.
     */
    const viewFocus = useStore(s => s.viewFocus);
    const setViewFocus = useStore(s => s.setViewFocus);
    React.useEffect(() => {
        if (viewFocus?.source !== 'CLIENTE_CONDOMINIO' || !viewFocus.ref) return;
        if (clientProfile?.id === viewFocus.ref) {
            setActiveTab('condominio');
            setViewFocus(null);
            return;
        }
        let vivo = true;
        clientService.getById(viewFocus.ref)
            .then(c => { if (vivo && c) onClientSelect?.(c); })
            .catch(() => { /* sem permissão de ler: o foco expira sozinho abaixo */ });
        return () => { vivo = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [viewFocus, clientProfile?.id]);

    // Configuração de abas do portal precisa ser lida/gravada no projeto OBRA
    // vinculado ao cliente (settings.clientId), não no projeto que porventura
    // esteja aberto no workspace do admin — senão o toggle "Configurar Abas"
    // salva/mostra o estado do projeto errado (bug: aba marcada não aparecia
    // para o cliente, ou aba desmarcada continuava aparecendo).
    const [linkedClientProject, setLinkedClientProject] = React.useState<{ id: string; name: string; settings: ProjectSettings; budget: BudgetEntry[] } | null>(null);
    // Fonte canônica da visibilidade de abas: o próprio cliente (clients.portal_tabs).
    // Não depende de existir projeto OBRA vinculado por settings.clientId — a "ponte"
    // que faltava e fazia a config não persistir/refletir. `undefined` = ainda não
    // configurado (usa preset/legado do projeto).
    const [clientPortalTabs, setClientPortalTabs] = React.useState<string[] | undefined>(clientProfile?.portalTabs);
    const [isAccountMenuOpen, setIsAccountMenuOpen] = React.useState(false);
    // Folha de conta do CELULAR (avatar do cabeçalho): Meus dados, Ajuda e Sair.
    const [showContaCelular, setShowContaCelular] = React.useState(false);
    // "Instalar no celular" (plano 2026-11-30-portal-cliente-link-whatsapp-qr-instalar, parte 3).
    // Só o cliente de verdade (link ou login) instala — nunca a prévia do gestor.
    const { jeito: jeitoDeInstalar, pedirInstalacao } = useInstalarPortal();
    const [showPassosApple, setShowPassosApple] = React.useState(false);
    const linkLembradoAqui = !!portalToken && !onLogout && acessoLembrado() === portalToken;
    const instalarNoCelular = async () => {
        setShowContaCelular(false);
        if (jeitoDeInstalar === 'passos-apple') { setShowPassosApple(true); return; }
        // Android: o app instalado abre em /portal-cliente sem o token — lembra
        // o link ANTES do pedido (quem entrou por senha já tem a sessão).
        if (portalToken && !onLogout) lembrarAcesso(portalToken);
        const aceitou = await pedirInstalacao();
        if (!aceitou && portalToken && !onLogout) esquecerAcesso();
    };
    const esquecerEsteAparelho = () => {
        esquecerAcesso();
        window.location.replace('/portal-cliente');
    };
    // Minuta e contrato assinado moram no bucket `documents` (privado). Com token
    // (link ou login do cliente) quem assina é a Edge Function
    // portal-documentos-download, que confere o contrato na mesma RPC do portal;
    // na pré-visualização do gestor, a sessão dele. URL do ZapSign abre como está.
    const abrirDocumentoDoContrato = (contratoId: string, referencia?: string | null) => {
        abrirDocumentoDoPortal({ portal: 'cliente', token: portalToken, contratoId, referencia })
            .catch(err => console.error('[ClientArea] abrir documento do contrato:', err));
    };
    const accountMenuRef = React.useRef<HTMLDivElement>(null);
    // Central de ajuda + tour + "Primeiros passos" (components/portal/PortalHelp),
    // as mesmas peças dos portais do Parceiro, Fornecedor e Corretor.
    const [isHelpOpen, setIsHelpOpen] = React.useState(false);
    const [slotChecklist, setSlotChecklist] = React.useState<HTMLDivElement | null>(null);
    React.useEffect(() => {
        if (!isAccountMenuOpen) return;
        const onDocClick = (e: MouseEvent) => {
            if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) setIsAccountMenuOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [isAccountMenuOpen]);
    React.useEffect(() => { setClientPortalTabs(clientProfile?.portalTabs); }, [clientProfile?.id, clientProfile?.portalTabs]);
    React.useEffect(() => {
        if (!isAdmin || !clientProfile?.id) {
            setLinkedClientProject(null);
            return;
        }
        let cancelled = false;
        // 'ALL' de propósito: o fallback abaixo é `find(isObra) || projects[0]` —
        // cliente cujo único projeto seja orçamento ficaria sem área nenhuma.
        projectService.listProjects({ clientId: clientProfile.id, classifications: 'ALL' }).then(async (projects) => {
            const match = (projects || []).find(isObra) || (projects || [])[0];
            if (!match) {
                if (!cancelled) setLinkedClientProject(null);
                return;
            }
            const full = await projectService.loadProject(match.id);
            if (!cancelled && full) {
                setLinkedClientProject({ id: full.id, name: full.name, settings: full.settings as ProjectSettings, budget: (full.budget as BudgetEntry[]) || [] });
            }
        }).catch(console.error);
        return () => { cancelled = true; };
    }, [isAdmin, clientProfile?.id]);

    React.useEffect(() => {
        if (!showNotifications) return;
        const close = () => setShowNotifications(false);
        document.addEventListener('click', close);
        return () => document.removeEventListener('click', close);
    }, [showNotifications]);

    React.useEffect(() => {
        const orgId = settings.organizationId || (settings as any).organization_id || organizationId;
        if (clientProfile && (activeTab === 'financeiro' || activeTab === 'contratos')) {
            // Duas fontes, unidas por id. A consulta direta (`listAllClient-
            // Installments`) só funciona para quem é membro da organização — é o
            // admin olhando o portal por dentro, e é ela que ainda responde
            // pelas parcelas do cofre legado (`projects.settings`). A RPC
            // responde por quem entra pelo portal de verdade: `internal_-
            // transactions` tem policy só de membro, então por link (anon) ou
            // como cliente logado a tabela devolvia `[]` sem erro — 135
            // recebíveis e R$ 894.400 invisíveis nas 4 pessoas com link vivo,
            // medido em 23/09/2026. A cota condominial cairia no mesmo buraco.
            const fontes: Promise<PaymentInstallment[]>[] = [
                portalToken
                    ? clientPortalService.getReceivablesByToken(portalToken, clientProfile.id)
                    : clientPortalService.getReceivablesForClient(clientProfile.id),
            ];
            if (orgId && !portalToken) {
                fontes.push(commercialFinanceService.listAllClientInstallments(clientProfile.id, orgId));
            }
            Promise.all(fontes).then(listas => {
                const porId = new Map<string, PaymentInstallment>();
                for (const parcela of listas.flat()) porId.set(parcela.id, parcela);
                setGlobalClientInstallments([...porId.values()]);
            }).catch(console.error);
            const loadContracts = portalToken
                ? clientPortalService.getContractsByToken(portalToken)
                : contractService.listContractsByClientId(clientProfile.id, orgId || undefined, clientProfile.category);
            loadContracts.then(contracts => {
                setClientContracts(contracts as any);
            }).catch(console.error);
        }
        if (activeTab === 'manutencao' || (activeTab === 'dashboard' && ehLocacao(clientCategory))) {
            setRequestsLoading(true);
            // ⚠️ AS DUAS PONTAS SÃO RPC, pela mesma razão das abas Condomínio e
            // Unidade abaixo: `client_requests` só tem policy de membro da
            // organização, e o cliente logado não é membro — `listRequests`
            // devolvia zero linhas SEM ERRO, e a aba dizia "nenhum chamado" a
            // quem tinha. As duas RPCs também trazem os chamados das UNIDADES
            // que a pessoa ocupa, não só os que ela abriu: o chamado é do
            // imóvel, e o portal legado do condômino já fazia assim.
            const load = portalToken
                ? clientRequestsService.getRequestsByToken(portalToken)
                : (clientProfile ? clientRequestsService.getRequestsForClient(clientProfile.id) : Promise.resolve([]));
            load.then(setClientRequests).catch(console.error).finally(() => setRequestsLoading(false));
        }
        // Aba Condomínio: unidades, avisos e documentos do prédio.
        // ⚠️ AS DUAS PONTAS SÃO RPC, e isso não é excesso. `unit_occupancies` tem
        // RLS `is_org_member`, e o cliente logado NÃO é membro da organização
        // (0 de 29, conferido no banco): pela via normal ele receberia zero
        // linhas SEM ERRO, e a aba diria "nenhuma unidade" a um condômino de
        // verdade — erro engolido virando número plausível.
        // Carrega também em Manutenção: é de lá que sai o seletor de unidade do
        // chamado. Uma RPC a mais é mais barato que um segundo endpoint só
        // para listar as mesmas unidades.
        if (activeTab === 'condominio' || activeTab === 'manutencao') {
            setCondominioLoading(true);
            const loadCond = portalToken
                ? clientPortalService.getCondominioByToken(portalToken)
                : (clientProfile
                    ? clientPortalService.getCondominioForClient(clientProfile.id)
                    : Promise.resolve(CONDOMINIO_VAZIO));
            loadCond.then(setCondominio).catch(console.error).finally(() => setCondominioLoading(false));
        }
        if (activeTab === 'condominio') carregarAssembleias();
        // Aba "Dados da Unidade": a ficha do imóvel comprado/alugado.
        // ⚠️ AS DUAS PONTAS SÃO RPC, pela mesma razão do Condomínio acima —
        // `commercial_deals`/`commercial_properties` têm RLS `is_org_member` e o
        // cliente logado não é membro: a via normal devolve zero linhas SEM ERRO.
        if (activeTab === 'unidade') {
            setUnidadesLoading(true);
            const loadUnidades = portalToken
                ? clientPortalService.getUnidadesByToken(portalToken)
                : (clientProfile
                    ? clientPortalService.getUnidadesForClient(clientProfile.id)
                    : Promise.resolve(UNIDADES_VAZIO));
            loadUnidades.then(setUnidades).catch(console.error).finally(() => setUnidadesLoading(false));
        }
        // Aba Documentos: GED (opura_documents) compartilhados com este cliente.
        if (activeTab === 'documentos') {
            setGedDocsLoading(true);
            const loadGedDocs = portalToken
                ? clientPortalService.getGedDocumentsByToken(portalToken).then((docs: PortalGedDocument[]) => docs.map((d) => ({
                    id: d.id, nome: d.nome, descricao: d.descricao, categoria: d.categoria,
                    storage_path: d.storage_path, mime_type: d.mime_type, data_validade: d.data_validade,
                })))
                : (clientProfile
                    ? documentService.listSharedWithClient(clientProfile.id).then((rows) => rows.map((r) => ({
                        id: r.document.id, shareId: r.shareId, nome: r.document.nome, descricao: r.document.descricao, categoria: r.document.categoria,
                        storage_path: r.document.active_version?.storage_path, mime_type: r.document.active_version?.mime_type, data_validade: r.document.data_validade,
                    })))
                    : Promise.resolve([]));
            loadGedDocs.then(setGedDocuments).catch(console.error).finally(() => setGedDocsLoading(false));
        }
        // Dashboard de Locação/Serviços precisa dos contratos
        if (activeTab === 'dashboard' && (ehLocacao(clientCategory) || ehServicos(clientCategory)) && clientProfile) {
            (portalToken
                ? clientPortalService.getContractsByToken(portalToken)
                : contractService.listContractsByClientId(clientProfile.id, orgId || undefined, clientProfile.category))
                .then(c => setClientContracts(c as any)).catch(console.error);
            // ⚠️ SEGUNDO ponto de chamada das parcelas, e o que escapou da
            // correção de 23/09 (85ac9a8): com token, `listAllClientInstallments`
            // lê tabela direto — 401 em `commercial_deal_buyers`, vazio em
            // `internal_transactions` — e ainda SOBRESCREVIA, por `.then(set...)`,
            // a lista que a RPC tinha acabado de trazer. Quem é de locação via o
            // dashboard zerar a cada visita. Mesma bifurcação do outro ponto.
            (portalToken
                ? clientPortalService.getReceivablesByToken(portalToken, clientProfile.id)
                : (orgId
                    ? commercialFinanceService.listAllClientInstallments(clientProfile.id, orgId)
                    : Promise.resolve([])))
                .then(setGlobalClientInstallments).catch(console.error);
        }
        // Mensagens do portal (carrega na montagem quando há token)
        if (portalToken) {
            clientMessagesService.getMessagesByToken(portalToken)
                .then(({ messages, unread }) => { setPortalMessages(messages); setUnreadCount(unread); })
                .catch(console.error);
        }
        // Planejamento/Obra: carrega quando a aba é aberta (1x por cliente/token).
        // Portal (anon) → via token; prévia do admin (autenticado) → via client_id.
        const planningKey = portalToken || clientProfile?.id || '';
        if ((activeTab === 'obra' || activeTab === 'cronograma-ff') && planningKey && planningLoadedKey !== planningKey) {
            setPlanningLoadedKey(planningKey);
            setPlanningView(null);
            setPlanningRaw(null);
            const loadPlanning = portalToken
                ? clientPortalService.getPlanningByToken(portalToken)
                : clientPortalService.getPlanningForClient(clientProfile!.id);
            loadPlanning
                .then(p => {
                    setPlanningRaw(p || null);
                    setPlanningView(p ? buildPlanningView(p, planningScale) : null);
                })
                .catch(console.error);
        }
    }, [clientProfile, activeTab, settings, organizationId]);

    // Recalcula as curvas (client-side, sem novo fetch) quando o usuário troca Dia/Sem/Mês.
    React.useEffect(() => {
        if (planningRaw) setPlanningView(buildPlanningView(planningRaw, planningScale));
    }, [planningScale, planningRaw]);

    React.useEffect(() => {
        const fetchOrders = async () => {
            if (!settings.id && !settings.linkedProjectId) return;
            try {
                // No portal por token (anon) purchase_orders tem RLS: lemos via RPC
                // DEFINER (só status+items, que é o que o progresso financeiro usa).
                // No modo autenticado, seguimos com listOrders (dados completos).
                const fetchForProject = (projectId: string) =>
                    portalToken
                        ? clientPortalService.getOrdersByToken(portalToken, projectId)
                        : orderService.listOrders(projectId);
                const results = await Promise.all([
                    settings.id ? fetchForProject(settings.id) : Promise.resolve([]),
                    settings.linkedProjectId ? fetchForProject(settings.linkedProjectId) : Promise.resolve([])
                ]);
                setOrders(results.flat() as PurchaseOrder[]);
            } catch (error) {
                console.error("Error fetching orders for progress:", error);
            }
        };
        fetchOrders();
    }, [settings.id, settings.linkedProjectId]);

    React.useEffect(() => {
        if (initialTab) {
            setActiveTab(initialTab);
        }
    }, [initialTab]);

    const currentFinancialInfo = clientProfile?.financialInfo || settings.financialInfo;
    const currentDiaryEntries = clientProfile?.diaryEntries || settings.diaryEntries || [];
    // Mídia do diário mora em bucket privado (`diario-midia`): assina-se na leitura.
    // No link público (token) a assinatura passa pela edge function
    // `client-portal-diary-download`; data URL de registro antigo passa direto.
    const diaryMediaUrls = useDiaryMediaUrls(
        React.useMemo(() => currentDiaryEntries.flatMap(e => [...(e.images || []), ...(e.videos || []), ...(e.documents || []).map(d => d.url)]), [currentDiaryEntries]),
        portalToken,
    );

    const updateClientData = async (updates: Partial<Client>) => {
        if (!clientProfile || !onClientSelect) return false;
        try {
            await clientService.saveClient({ id: clientProfile.id, ...updates });
            onClientSelect({ ...clientProfile, ...updates });
            return true;
        } catch (error) {
            console.error("Error updating client:", error);
            return false;
        }
    };

    // Calculate some dashboard metrics
    const totalBudget = budget.reduce((acc, item) => acc + (item.quantity * (item.sinapiItem?.price || 0) * (1 + (item.bdi ?? settings.bdi) / 100)), 0);

    // Choose progress calculation method (now preferring Financial Planning/Orders)
    const calculatedProgress = React.useMemo(() => {
        const financialProgress = calculateRealizedFinancialProgress(budget, orders);
        // If it's 0 but we have diary entries, we could fall back, but user asked for "fed by planning"
        return financialProgress || calculateProjectProgress(budget, settings.diaryEntries);
    }, [budget, orders, settings.diaryEntries]);

    const plannedProgress = React.useMemo(() => {
        if (!settings.schedule) return 0;
        return calculatePlannedFinancialProgress(settings.schedule, budget);
    }, [settings.schedule, budget]);

    // Group costs by phase for the donut chart
    const costDistribution = (settings.wbs ?? []).flatMap(group =>
        group.phases.map(phase => {
            const phaseTotal = budget
                .filter(item => item.group === group.name && item.phase === phase.name)
                .reduce((acc, item) => acc + (item.quantity * (item.sinapiItem?.price || 0) * (1 + (item.bdi ?? settings.bdi) / 100)), 0);

            return {
                name: phase.name.replace(/^[\d\.]+\s+/, ''),
                value: phaseTotal
            };
        })
    ).filter(d => d.value > 0);

    const finalDistribution = costDistribution;

    // Ações do topo do portal (sino + Meus dados + ações de admin). Extraído do
    // cabeçalho branco porque no dashboard de Locação/Serviços aquele cabeçalho é
    // fundido dentro da faixa de boas-vindas colorida — eram dois cards com a
    // mesma saudação/dados do cliente, um logo abaixo do outro.
    // Sino das notificações — um só, reusado pela linha de título (app/prévia) e
    // pelo cabeçalho do celular (link). Antes os heros do celular tinham sinos
    // próprios que só trocavam `showNotifications`: a lista nunca aparecia no link.
    // `noCabecalho`: no cabeçalho do celular o painel se ancora no próprio cabeçalho
    // (largura da tela menos o gutter) — preso ao sino, os 320 px passariam da borda.
    const renderSino = (escuro: boolean, noCabecalho = false) => (
                    <div className={noCabecalho ? undefined : 'relative'}>
                        <button
                            type="button"
                            // stopPropagation: o fechamento por clique fora escuta o `document`, e o
                            // React 18 liga esse ouvinte ainda durante ESTE clique — sem isto o painel
                            // abria e fechava no mesmo toque (medido em 29/11/2026, link a 390 px).
                            onClick={e => { e.stopPropagation(); setShowNotifications(n => !n); }}
                            aria-expanded={showNotifications}
                            className={escuro
                                ? 'relative p-2.5 bg-white/15 border border-white/25 rounded-[10px] text-white hover:bg-white/25 transition-all'
                                : 'relative p-2.5 bg-white border border-gray-100 rounded-[10px] text-gray-400 hover:text-orange-500 hover:border-orange-200 hover:bg-orange-50 transition-all shadow-sm'}
                            title="Notificações"
                        >
                            <Bell className="w-4 h-4" />
                            {unreadCount > 0 && (
                                <span className="absolute -top-1 -right-1 w-4 h-4 bg-orange-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                                    {unreadCount > 9 ? '9+' : unreadCount}
                                </span>
                            )}
                        </button>
                        {/* Notification dropdown */}
                        {showNotifications && (
                            <div className={`absolute top-full mt-2 bg-white rounded-[10px] border border-gray-100 z-50 overflow-hidden ${noCabecalho ? 'inset-x-4 shadow-lg' : 'right-0 w-80 shadow-sm'}`} onClick={e => e.stopPropagation()}>
                                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                                    <span className="text-sm font-bold text-gray-900 tracking-tight">Notificações</span>
                                    {unreadCount > 0 && portalToken && (
                                        <button
                                            onClick={async () => {
                                                await clientMessagesService.markAllReadByToken(portalToken).catch(console.error);
                                                setPortalMessages(prev => prev.map(m => ({ ...m, is_read: true })));
                                                setUnreadCount(0);
                                            }}
                                            className="text-xs font-bold text-orange-500 hover:underline"
                                        >
                                            Marcar todas lidas
                                        </button>
                                    )}
                                </div>
                                <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
                                    {portalMessages.length === 0 ? (
                                        <div className="py-10 text-center">
                                            <Bell className="w-8 h-8 text-gray-200 mx-auto mb-2" />
                                            <p className="text-xs text-gray-400">Nenhuma notificação</p>
                                        </div>
                                    ) : portalMessages.map(msg => (
                                        <button
                                            key={msg.id}
                                            onClick={async () => {
                                                if (!msg.is_read && portalToken) {
                                                    await clientMessagesService.markReadByToken(portalToken, msg.id).catch(console.error);
                                                    setPortalMessages(prev => prev.map(m => m.id === msg.id ? { ...m, is_read: true } : m));
                                                    setUnreadCount(n => Math.max(0, n - 1));
                                                }
                                            }}
                                            className={`w-full text-left px-5 py-4 transition-colors hover:bg-gray-50 ${!msg.is_read ? 'bg-orange-50/40' : ''}`}
                                        >
                                            <div className="flex items-start gap-3">
                                                <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${!msg.is_read ? 'bg-orange-400' : 'bg-gray-200'}`} />
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold text-gray-900 leading-tight truncate">{msg.title}</p>
                                                    {msg.body && <p className="text-xs text-gray-500 mt-0.5 leading-snug line-clamp-2">{msg.body}</p>}
                                                    <p className="text-xs font-bold text-gray-300 mt-1">{new Date(msg.created_at).toLocaleDateString('pt-BR')} · {msg.sender_name}</p>
                                                </div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
    );

    const renderPortalActions = (variant: 'light' | 'dark' = 'light') => {
        const escuro = variant === 'dark';
        return (
            <div className="flex items-center gap-2 shrink-0">
                {/* Notification bell — portal real only */}
                {portalToken && renderSino(escuro)}
                {/* Ajuda — cliente logado (no link ela mora no header da casca). O
                    gestor espiando não ganha o botão: igual ao Fornecedor. */}
                {clientProfile && !isAdmin && !isStandalone && (
                    <button
                        type="button"
                        onClick={() => setIsHelpOpen(true)}
                        title="Ajuda"
                        aria-label="Abrir a ajuda do portal"
                        data-tour="ajuda"
                        className={escuro
                            ? 'p-2.5 bg-white/15 border border-white/25 rounded-[10px] text-white hover:bg-white/25 transition-all'
                            : 'p-2.5 bg-white border border-gray-100 rounded-[10px] text-gray-400 hover:text-gray-900 hover:bg-gray-50 transition-all shadow-sm'}
                    >
                        <HelpCircle className="w-4 h-4" />
                    </button>
                )}
                {/* Gestor não tem "Meus dados" aqui (edita o cadastro em Meus Clientes) —
                    igual ao Portal do Fornecedor, onde o topo do gestor tem só prévia + abas. */}
                {clientProfile && !isAdmin && !isStandalone && (
                    <button
                        onClick={() => { setMeusDadosForm({ ...clientProfile }); setShowMeusDados(true); }}
                        className={escuro
                            ? 'flex items-center gap-1.5 h-9 px-3.5 bg-white/15 border border-white/25 hover:bg-white/25 text-white rounded-[6px] text-[13px] font-medium transition-all active:scale-95'
                            : 'flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-[6px] text-[13px] font-medium transition-all active:scale-95'}
                    >
                        <UserCircle className="w-[15px] h-[15px]" />
                        <span className="hidden sm:inline">Meus dados</span>
                    </button>
                )}
                {/* Mesmos botões (classes idênticas) do canto do SupplierDashboard */}
                {isAdmin && clientProfile && (
                    <button
                        onClick={() => setShowMobilePreview(true)}
                        title="Visualizar como o cliente vê no celular"
                        className="hidden md:block p-2.5 bg-white border border-gray-100 rounded-xl text-gray-400 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50 transition-all shadow-sm"
                    >
                        <Smartphone className="w-4 h-4" />
                    </button>
                )}
                {isAdmin && onUpdateSettings && (
                    <button
                        onClick={() => setShowTabConfig(true)}
                        title="Configurar abas visíveis do cliente"
                        className="p-2.5 bg-white border border-gray-100 rounded-xl text-gray-400 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50 transition-all shadow-sm"
                    >
                        <Settings2 className="w-4 h-4" />
                    </button>
                )}
            </div>
        );
    };

    // ─── Dashboard: Locação ────────────────────────────────────────────────────
    const renderDashboardLocacao = () => {
        const allInsts = Array.from(new Map(
            [...(currentFinancialInfo?.installments || []), ...globalClientInstallments]
                .filter(i => i.id).map(i => [i.id, i])
        ).values());
        const nextDue = allInsts.filter(i => i.status !== 'PAID').sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
        const totalPaid = allInsts.filter(i => i.status === 'PAID').reduce((s, i) => s + i.value, 0);
        const totalValue = allInsts.reduce((s, i) => s + i.value, 0) || currentFinancialInfo?.totalValue || 0;
        const paidPct = totalValue > 0 ? Math.round((totalPaid / totalValue) * 100) : 0;

        const activeContracts = clientContracts.filter(c => c.status === 'Ativo' || c.status === 'Assinado');
        // Mostra também minutas no dashboard (selo "Em elaboração"), sem contar como ativo.
        const shownContracts = clientContracts.filter(c => ['Ativo', 'Assinado', 'Minuta'].includes(c.status));
        const openRequests = clientRequests.filter(r => r.status !== 'Resolvido' && r.status !== 'Cancelado');
        const recentRequests = [...clientRequests].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3);

        // Contrato com reajuste próximo (≤ 30 dias)
        const reajusteAlert = activeContracts.find(c => {
            if (!c.reajuste_proximo) return false;
            return (new Date(c.reajuste_proximo + 'T12:00:00').getTime() - Date.now()) / 86400000 <= 30;
        });

        const quickTabs = tabs.filter(t => t.id !== 'dashboard').slice(0, 4);

        return (
            <div className="animate-in fade-in duration-300">
                {/* ══ MOBILE ══ */}
                <div className="md:hidden -mx-4 space-y-0">
                    {/* Hero */}
                    <div data-tour="dashboard-resumo" className="mx-4 bg-white rounded-[10px] border border-gray-100 p-4">
                        {/* Ações rápidas (topo) */}
                        {quickTabs.length > 0 && (
                            <div className="mt-5 grid grid-cols-4 gap-2">
                                {quickTabs.map(tab => (
                                    <button key={tab.id} onClick={() => setActiveTab(tab.id as typeof activeTab)} className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform">
                                        <span className="w-12 h-12 bg-gray-50 rounded-[10px] flex items-center justify-center text-gray-900">{tab.icon}</span>
                                        <span className="text-xs font-bold text-gray-600 text-center leading-tight">{ROTULO_CURTO_CLIENTE[tab.id]}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="mt-4 bg-gray-50 rounded-[10px] p-4 border border-gray-100">
                            <div className="grid grid-cols-2 gap-3 mb-3">
                                <div>
                                    <p className="text-xs font-semibold text-gray-500 mb-1">Próximo Vencimento</p>
                                    {nextDue ? (<><p className="text-lg font-semibold text-gray-900">R$ {nextDue.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</p><p className="text-xs text-gray-500 font-bold mt-0.5">{new Date(nextDue.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}</p></>) : <p className="text-sm font-semibold text-gray-900">Em dia</p>}
                                </div>
                                <div className="border-l border-gray-100 pl-3">
                                    <p className="text-xs font-semibold text-gray-500 mb-1">Total Pago</p>
                                    <p className="text-lg font-semibold text-gray-900">{paidPct}%</p>
                                    <p className="text-xs text-gray-500 font-bold mt-0.5">R$ {totalPaid.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</p>
                                </div>
                            </div>
                            {enabledTabIds.includes('financeiro') && <button onClick={() => setActiveTab('financeiro')} className="w-full py-2.5 bg-[#FDEDE8] text-[#C24428] rounded-xl text-xs font-semibold flex items-center justify-center gap-2"><Wallet className="w-3.5 h-3.5" /> Ver Financeiro <ArrowRight className="w-3 h-3" /></button>}
                        </div>
                    </div>
                    {/* KPIs flutuantes */}
                    <div className="px-4 mt-4 grid grid-cols-3 gap-3">
                        {[
                            { label: 'Contratos', value: activeContracts.length, icon: <FileText className="w-4 h-4" />, color: 'blue', tab: 'contratos' as const },
                            { label: 'Chamados', value: openRequests.length, icon: <Wrench className="w-4 h-4" />, color: openRequests.length > 0 ? 'amber' : 'emerald', tab: 'manutencao' as const },
                            { label: 'Pago', value: `${paidPct}%`, icon: <CheckCircle2 className="w-4 h-4" />, color: 'emerald', tab: 'financeiro' as const },
                        ].map(card => (
                            <button key={card.label} onClick={() => enabledTabIds.includes(card.tab) && setActiveTab(card.tab)} className="bg-white rounded-[10px] p-4 shadow-lg shadow-gray-900/5 border border-gray-100 flex flex-col items-center text-center gap-1.5 active:scale-95 transition-transform">
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center bg-${card.color}-50 text-${card.color}-500`}>{card.icon}</div>
                                <p className="text-xl font-semibold text-gray-900">{card.value}</p>
                                <p className="text-xs font-semibold text-gray-400 leading-tight">{card.label}</p>
                            </button>
                        ))}
                    </div>
                    {/* Alerta reajuste */}
                    {reajusteAlert && <div className="mx-4 mt-3 flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-[10px]"><AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" /><div><p className="text-sm font-semibold text-amber-800">Reajuste em {new Date(reajusteAlert.reajuste_proximo! + 'T12:00:00').toLocaleDateString('pt-BR')}</p><p className="text-xs text-amber-600 mt-0.5">{reajusteAlert.title} — índice {reajusteAlert.reajuste_index || '—'}</p></div></div>}
                    {/* Chamados recentes */}
                    {recentRequests.length > 0 && <div className="px-4 mt-4 pb-6 space-y-2">
                        <div className="flex items-center justify-between mb-2"><p className="text-xs font-semibold text-gray-400">Últimos Chamados</p>{enabledTabIds.includes('manutencao') && <button onClick={() => setActiveTab('manutencao')} className="text-xs font-semibold text-blue-500">Ver todos</button>}</div>
                        {recentRequests.map(req => (<div key={req.id} className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold text-gray-900 truncate">{req.title}</p><p className="text-xs text-gray-400 mt-0.5">{req.category}</p></div><span className={`shrink-0 text-sm font-normal ${STATUS_TEXT_COLOR[req.status] ?? 'text-gray-500'}`}>{req.status}</span></div>))}
                    </div>}
                    {/* Empty state + atalhos */}
                    {recentRequests.length === 0 && (
                        <div className="px-4 mt-6 pb-6">
                            <div className="flex flex-col items-center text-center py-4">
                                <div className="w-16 h-16 rounded-[10px] bg-blue-50 flex items-center justify-center text-blue-400 mb-3"><Wrench className="w-7 h-7" /></div>
                                <p className="text-sm font-semibold text-gray-700">Tudo em dia por aqui</p>
                                <p className="text-xs text-gray-400 font-medium mt-1 max-w-[240px]">Seus chamados e atualizações do imóvel aparecerão aqui.</p>
                            </div>
                        </div>
                    )}
                    {/* Contratos — mesmo bloco do computador (3 últimos, selo, periodicidade/término, valor) */}
                    <div className="px-4 pb-6 space-y-2">
                        <div className="flex items-center justify-between mb-2"><p className="text-xs font-semibold text-gray-400">Contratos</p>{enabledTabIds.includes('contratos') && <button onClick={() => setActiveTab('contratos')} className="text-xs font-semibold text-blue-500">Ver todos</button>}</div>
                        {shownContracts.length === 0 ? (
                            <div className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 text-sm text-gray-400 font-medium text-center">Nenhum contrato</div>
                        ) : shownContracts.slice(0, 3).map(c => {
                            const badge = contractDashBadge(c.status);
                            return (
                                <div key={c.id} className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        {/* Quebra, nunca corta (§4): no toque não há `title` para ver o resto */}
                                        <div className="flex flex-wrap items-baseline gap-x-2"><p className="text-sm font-semibold text-gray-900 break-words min-w-0">{c.title}</p><span className={`shrink-0 text-sm font-normal ${badge.textCls}`}>{badge.label}</span></div>
                                        <p className="text-xs text-gray-400 mt-0.5 break-words">{c.billing_cycle ?? c.contract_type}{c.end_date ? ` · até ${new Date(c.end_date + 'T12:00:00').toLocaleDateString('pt-BR')}` : ''}</p>
                                    </div>
                                    <span className="text-sm font-semibold text-gray-900 tabular-nums shrink-0">R$ {(c.current_value || c.original_value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* ══ DESKTOP ══ */}
                <div className="hidden md:block space-y-6">
                    {/* KPIs §4 (KpiCard canônico) — a faixa colorida de boas-vindas saiu no
                        desktop: o título §20 (h1 "Olá, Nome" + categoria) já cumpre o papel,
                        igual ao Portal do Fornecedor. A faixa continua no mobile. */}
                    <div data-tour="dashboard-resumo" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
                        <KpiCard
                            label="Próximo Vencimento"
                            value={nextDue ? `R$ ${nextDue.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}` : 'Em dia'}
                            sub={nextDue ? new Date(nextDue.dueDate + 'T12:00:00').toLocaleDateString('pt-BR') : undefined}
                            icon={<Wallet className="w-4 h-4" />}
                            color={nextDue ? 'amber' : 'emerald'}
                        />
                        <KpiCard label="Contratos Ativos" value={activeContracts.length} icon={<FileText className="w-4 h-4" />} color="indigo" />
                        <KpiCard label="Chamados Abertos" value={openRequests.length} icon={<Wrench className="w-4 h-4" />} color={openRequests.length > 0 ? 'amber' : 'emerald'} />
                        <KpiCard label="Cobranças Pagas" value={`${paidPct}%`} icon={<CheckCircle2 className="w-4 h-4" />} color="emerald" />
                    </div>
                    {/* §19.3 — abas depois dos KPIs desta aba */}
                    {desktopTabsBar}
                    {/* Alerta reajuste */}
                    {reajusteAlert && <div className="flex items-start gap-3 p-5 bg-amber-50 border border-amber-200 rounded-[10px]"><AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" /><div><p className="text-sm font-bold text-amber-800 tracking-tight">Reajuste contratual próximo</p><p className="text-xs text-amber-600 mt-0.5">{reajusteAlert.title} — índice {reajusteAlert.reajuste_index || '—'} em {new Date(reajusteAlert.reajuste_proximo! + 'T12:00:00').toLocaleDateString('pt-BR')}</p></div></div>}
                    {/* Duas colunas: chamados + contratos */}
                    <div className="grid grid-cols-2 gap-6">
                        <div className="bg-white rounded-[10px] p-6 shadow-sm border border-gray-100">
                            <div className="flex items-center justify-between mb-4"><h3 className="text-sm font-medium text-gray-900 tracking-tight">Últimos Chamados</h3>{enabledTabIds.includes('manutencao') && <button onClick={() => setActiveTab('manutencao')} className="text-xs font-medium text-blue-500 hover:underline">Ver todos</button>}</div>
                            {recentRequests.length === 0 ? <p className="text-sm text-gray-400 font-medium text-center py-4">Nenhum chamado</p> : <div className="space-y-3">{recentRequests.map(req => (<div key={req.id} className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 last:border-0"><div className="min-w-0"><p className="text-sm font-bold text-gray-900 truncate">{req.title}</p><p className="text-xs text-gray-400">{req.category}</p></div><span className={`text-sm font-normal shrink-0 ${STATUS_TEXT_COLOR[req.status] ?? 'text-gray-400'}`}>{req.status}</span></div>))}</div>}
                        </div>
                        <div className="bg-white rounded-[10px] p-6 shadow-sm border border-gray-100">
                            <div className="flex items-center justify-between mb-4"><h3 className="text-sm font-medium text-gray-900 tracking-tight">Contratos</h3>{enabledTabIds.includes('contratos') && <button onClick={() => setActiveTab('contratos')} className="text-xs font-medium text-blue-500 hover:underline">Ver todos</button>}</div>
                            {shownContracts.length === 0 ? <p className="text-sm text-gray-400 font-medium text-center py-4">Nenhum contrato</p> : <div className="space-y-3">{shownContracts.slice(0, 3).map(c => { const badge = contractDashBadge(c.status); return (<div key={c.id} className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 last:border-0"><div className="min-w-0"><div className="flex items-center gap-2"><p className="text-sm font-bold text-gray-900 truncate">{c.title}</p><span className={`shrink-0 text-sm font-normal ${badge.textCls}`}>{badge.label}</span></div><p className="text-xs text-gray-400">{c.billing_cycle ?? c.contract_type}{c.end_date ? ` · até ${new Date(c.end_date + 'T12:00:00').toLocaleDateString('pt-BR')}` : ''}</p></div><span className="text-sm font-bold text-gray-900 tabular-nums shrink-0">R$ {(c.current_value || c.original_value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span></div>); })}</div>}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    // ─── Dashboard: Serviços ───────────────────────────────────────────────────
    const renderDashboardServicos = () => {
        const activeContracts = clientContracts.filter(c => c.status === 'Ativo' || c.status === 'Assinado');
        // Mostra também minutas no dashboard (selo "Em elaboração"), sem contar como ativo.
        const shownContracts = clientContracts.filter(c => ['Ativo', 'Assinado', 'Minuta'].includes(c.status));
        const totalContratado = activeContracts.reduce((s, c) => s + (c.current_value || c.original_value || 0), 0);
        const quickTabs = tabs.filter(t => t.id !== 'dashboard').slice(0, 4);

        return (
            <div className="animate-in fade-in duration-300">
                {/* ══ MOBILE ══ */}
                <div className="md:hidden -mx-4 space-y-0">
                    {/* Hero */}
                    <div data-tour="dashboard-resumo" className="mx-4 bg-white rounded-[10px] border border-gray-100 p-4">
                        {quickTabs.length > 0 && (
                            <div className="mt-5 grid grid-cols-4 gap-2">
                                {quickTabs.map(tab => (
                                    <button key={tab.id} onClick={() => setActiveTab(tab.id as typeof activeTab)} className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform">
                                        <span className="w-12 h-12 bg-gray-50 rounded-[10px] flex items-center justify-center text-gray-900">{tab.icon}</span>
                                        <span className="text-xs font-bold text-gray-600 text-center leading-tight">{ROTULO_CURTO_CLIENTE[tab.id]}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="mt-4 bg-gray-50 rounded-[10px] p-4 border border-gray-100">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <p className="text-xs font-semibold text-gray-500 mb-1">Contratos Ativos</p>
                                    <p className="text-lg font-semibold text-gray-900">{activeContracts.length}</p>
                                </div>
                                <div className="border-l border-gray-100 pl-3">
                                    <p className="text-xs font-semibold text-gray-500 mb-1">Total Contratado</p>
                                    <p className="text-lg font-semibold text-gray-900">R$ {totalContratado.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                    {/* Contratos recentes */}
                    {shownContracts.length > 0 ? (
                        <div className="px-4 mt-4 pb-6 space-y-2">
                            <div className="flex items-center justify-between mb-2">
                                <p className="text-xs font-semibold text-gray-400">Contratos</p>
                                {enabledTabIds.includes('contratos') && <button onClick={() => setActiveTab('contratos')} className="text-xs font-semibold text-blue-500">Ver todos</button>}
                            </div>
                            {shownContracts.slice(0, 3).map(c => {
                                const badge = contractDashBadge(c.status);
                                return (
                                <div key={c.id} className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{c.title}</p>
                                        <div className="flex items-center gap-2 mt-0.5">
                                            <span className="text-xs font-bold text-gray-400">{c.contract_type}</span>
                                            <span className={`text-sm font-normal ${badge.textCls}`}>{badge.label}</span>
                                        </div>
                                    </div>
                                    <span className="text-sm font-semibold text-gray-900 tabular-nums shrink-0">R$ {(c.current_value || c.original_value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span>
                                </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="px-4 mt-6 pb-6">
                            <div className="flex flex-col items-center text-center py-4">
                                <div className="w-16 h-16 rounded-[10px] bg-blue-50 flex items-center justify-center text-blue-400 mb-3"><FileText className="w-7 h-7" /></div>
                                <p className="text-sm font-semibold text-gray-700">Nenhum contrato</p>
                                <p className="text-xs text-gray-400 font-medium mt-1 max-w-[240px]">Seus contratos aparecerão aqui.</p>
                            </div>
                        </div>
                    )}
                </div>

                {/* ══ DESKTOP ══ */}
                <div className="hidden md:block space-y-6">
                    {/* KPIs §4 — ver nota no dashboard de Locação */}
                    <div data-tour="dashboard-resumo" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
                        <KpiCard
                            label="Total Contratado"
                            value={`R$ ${totalContratado.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`}
                            sub={`${activeContracts.length} contrato${activeContracts.length !== 1 ? 's' : ''} ativo${activeContracts.length !== 1 ? 's' : ''}`}
                            icon={<DollarSign className="w-4 h-4" />}
                            color="indigo"
                        />
                        <KpiCard label="Contratos Ativos" value={activeContracts.length} icon={<FileText className="w-4 h-4" />} color="blue" />
                    </div>
                    {/* §19.3 — abas depois dos KPIs desta aba */}
                    {desktopTabsBar}
                    {/* Contratos */}
                    <div className="bg-white rounded-[10px] p-6 shadow-sm border border-gray-100">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-sm font-bold text-gray-900 tracking-tight">Contratos</h3>
                            {enabledTabIds.includes('contratos') && <button onClick={() => setActiveTab('contratos')} className="text-xs font-medium text-indigo-500 hover:underline">Ver todos</button>}
                        </div>
                        {shownContracts.length === 0 ? (
                            <p className="text-sm text-gray-400 font-medium text-center py-4">Nenhum contrato</p>
                        ) : (
                            <div className="space-y-3">
                                {shownContracts.slice(0, 5).map(c => {
                                    const badge = contractDashBadge(c.status);
                                    return (
                                    <div key={c.id} className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 last:border-0">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <p className="text-sm font-bold text-gray-900 truncate">{c.title}</p>
                                                <span className={`shrink-0 text-sm font-normal ${badge.textCls}`}>{badge.label}</span>
                                            </div>
                                            <p className="text-xs text-gray-400">{c.contract_type}{c.sla_days != null ? ` · SLA ${c.sla_days}d` : ''}</p>
                                        </div>
                                        <span className="text-sm font-bold text-gray-900 tabular-nums shrink-0">R$ {(c.current_value || c.original_value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span>
                                    </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    // Blocos do Início de compra/obra usados pelo computador E pelo celular (uma fonte só:
    // o celular imita o app). Plano 2026-12-02-portal-cliente-minha-compra-celular, rodada 2.
    const renderDistribuicaoCustos = () => (
        <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
            <h3 className="text-gray-900 font-bold flex items-center gap-2 mb-6">
                <DollarSign className="w-5 h-5 text-emerald-500" />
                Distribuição de Custos
            </h3>

            <div className="flex flex-col items-center gap-6">
                <div className="w-full h-48">
                    {finalDistribution.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={finalDistribution}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={50}
                                    outerRadius={70}
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    {finalDistribution.map((_, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <RechartsTooltip
                                    formatter={(value: unknown) => `R$ ${(Number(value) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)' }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    ) : (
                        <div className="flex flex-col items-center justify-center w-full h-full text-gray-400 bg-gray-50/50 rounded-[10px] border border-dashed border-gray-200">
                            <DollarSign className="w-8 h-8 mb-2 opacity-20" />
                            <span className="text-xs font-bold text-center">Nenhum custo registrado</span>
                        </div>
                    )}
                </div>

                {finalDistribution.length > 0 && (
                    <div className="w-full space-y-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                        {finalDistribution.map((item, index) => (
                            <div key={`legend-${index}`} className="flex justify-between items-center text-xs group">
                                <div className="flex items-center gap-2 truncate">
                                    <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                                    <span className="font-medium text-gray-600 truncate group-hover:text-gray-900 transition-colors">{item.name}</span>
                                </div>
                                <span className="font-bold text-gray-900 shrink-0 tabular-nums">R$ {item.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );

    const renderProximosEventos = () => {
        const eventos = calculateUpcomingPhases(settings, budget);
        return (
            <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                <h3 className="text-gray-900 font-bold flex items-center gap-2 mb-6">
                    <Calendar className="w-5 h-5 text-blue-500" />
                    Próximos Eventos
                </h3>

                <div className="space-y-4">
                    {eventos.length > 0 ? (
                        eventos.map((event) => (
                            <div key={event.name} className="flex gap-4 p-4 rounded-[10px] border border-gray-50 hover:border-blue-100 hover:bg-blue-50/30 transition-all group">
                                <div className="flex flex-col items-center justify-center w-16 h-16 bg-blue-100 rounded-[10px] shrink-0">
                                    <span className="text-xl font-bold text-blue-700 leading-none">
                                        {event.date.getDate().toString().padStart(2, '0')}
                                    </span>
                                    <span className="text-xs font-bold text-blue-500 mt-1">
                                        {event.date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '').toUpperCase()}
                                    </span>
                                </div>

                                <div className="flex-1 flex flex-col justify-center min-w-0">
                                    <h4 className="font-bold text-gray-900 tracking-tight text-sm truncate mb-1">{event.name}</h4>
                                    <span className="text-sm font-normal text-gray-400">
                                        Início
                                    </span>
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="flex flex-col items-center justify-center py-10 px-6 bg-gray-50 rounded-[10px] border border-dashed border-gray-200">
                            <Calendar className="w-10 h-10 text-gray-300 mb-3" />
                            <p className="text-xs text-gray-400 text-center">Nenhum evento programado</p>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderDashboard = () => {
        if (!settings.id || budget.length === 0) {
            // Estado vazio §12 dentro do card §16
            return (
                <div data-tour="dashboard-resumo" className="bg-white rounded-[10px] border border-gray-100 shadow-sm text-center py-12 px-6 animate-in fade-in duration-300">
                    <TrendingUp className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Acompanhamento de Obra</h3>
                    <p className="text-sm text-gray-500 max-w-xl mx-auto">
                        Sua área exclusiva está pronta para acompanhamento. Assim que os dados da sua obra forem processados, você poderá visualizar o progresso real, fotos e o fluxo financeiro aqui.
                    </p>
                </div>
            );
        }

        return (
            <div data-tour="dashboard-resumo" className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
                {/* Main Metrics (2/3) */}
                <div className="lg:col-span-2 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Status da Obra */}
                        <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 flex flex-col justify-between">
                            <div className="flex justify-between items-start mb-4">
                                <h3 className="text-gray-900 font-bold flex items-center gap-2">
                                    <TrendingUp className="w-5 h-5 text-indigo-500" />
                                    Status da Obra
                                </h3>
                                <button className="text-gray-400 hover:text-gray-600 transition-colors">
                                    <Info className="w-5 h-5" />
                                </button>
                            </div>

                            <div className="text-center py-8">
                                <div className="flex items-center justify-center gap-2 mb-2 group/edit relative">
                                    <div className="text-5xl font-extrabold text-indigo-600 tracking-tight">
                                        {calculatedProgress}%
                                    </div>
                                </div>

                                <div className="w-full bg-gray-100 h-3 rounded-full overflow-hidden mb-6 relative">
                                    <div
                                        className="bg-gradient-to-r from-indigo-500 to-blue-500 h-full rounded-full shadow-sm transition-all duration-1000"
                                        style={{ width: `${calculatedProgress}%` }}
                                    />
                                </div>

                                <div className="flex justify-between text-xs font-medium text-gray-500 px-1">
                                    <div className="text-left">
                                        <div className="mb-0.5 flex items-center gap-1">
                                            Etapa Atual
                                            {isAdmin && (
                                                <button
                                                    onClick={() => {
                                                        const val = prompt('Etapa Atual', settings.obraPhase || '');
                                                        if (val !== null && onUpdateSettings) {
                                                            onUpdateSettings({ ...settings, obraPhase: val });
                                                        }
                                                    }}
                                                    className="text-gray-300 hover:text-indigo-600 transition-colors"
                                                >
                                                    <Pencil className="w-2.5 h-2.5" />
                                                </button>
                                            )}
                                        </div>
                                        <div className="text-gray-900 font-bold">{settings.obraPhase || 'Não informada'}</div>
                                    </div>
                                    <div className="text-right">
                                        <div className="mb-0.5">Total Orçado</div>
                                        <div className="text-gray-900 font-bold">R$ {totalBudget.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>
                                    </div>
                                </div>
                            </div>

                            <div className="border-t border-gray-50 pt-4 mt-4 grid grid-cols-2 gap-4 text-center">
                                <div>
                                    <div className="text-xs text-gray-400 font-bold mb-1">Avanço Planejado</div>
                                    <div className="text-lg font-bold text-gray-400">{plannedProgress}%</div>
                                </div>
                                <div className="border-l border-gray-100">
                                    <div className="text-xs text-indigo-500 font-bold mb-1">Desvio de Prazo</div>
                                    <div className="text-lg font-bold text-gray-900">0 dia(s)</div>
                                </div>
                            </div>
                        </div>

                        {renderDistribuicaoCustos()}
                    </div>
                </div>

                {/* Secondary Content (1/3) */}
                <div className="space-y-6">
                    {renderProximosEventos()}

                </div>
            </div>
        );
    };

    const renderContratos = () => {
        const isLocacao  = ehLocacao(clientCategory);
        const isServicos = ehServicos(clientCategory);

        return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
            {/* §19.3 — esta aba não tem faixa de KPI: as abas abrem o conteúdo */}
            {desktopTabsBar}

            {/* ══ MOBILE ══ */}
            <div className="md:hidden -mx-4">
                {/* Sem hero (F2, 29/11/2026): o título está no cabeçalho do celular. */}
                <div className="px-4 pb-6 space-y-2">
                    {clientContracts.length > 0 && (
                        <p className="text-sm text-gray-500">{clientContracts.length} contrato{clientContracts.length !== 1 ? 's' : ''} disponíve{clientContracts.length !== 1 ? 'is' : 'l'}</p>
                    )}
                    {clientContracts.length === 0 ? (
                        <div className="flex flex-col items-center text-center py-10">
                            <div className="w-16 h-16 rounded-[10px] bg-blue-50 flex items-center justify-center text-blue-400 mb-3"><FileText className="w-7 h-7" /></div>
                            <p className="text-sm font-semibold text-gray-700">Nenhum contrato ainda</p>
                            <p className="text-xs text-gray-400 font-medium mt-1">Seus contratos aparecerão aqui quando disponíveis.</p>
                        </div>
                    ) : (
                        clientContracts.map(contract => {
                            const isSigned = contract.signature_status === 'SIGNED' || contract.status === 'Assinado';
                            const reajusteAlerta = contract.reajuste_proximo
                                ? (new Date(contract.reajuste_proximo + 'T12:00:00').getTime() - Date.now()) / 86400000 <= 30
                                : false;
                            return (
                                <div key={contract.id} onClick={() => setViewingContract(contract)}
                                    className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center gap-3 active:scale-[0.98] transition-transform cursor-pointer">
                                    <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center text-blue-500 shrink-0">
                                        <FileText className="w-5 h-5" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{contract.title}</p>
                                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                            <span className="text-xs font-bold text-gray-400 tabular-nums">R$ {(contract.current_value || contract.original_value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span>
                                            {/* §8: texto colorido, sem pílula — como na lista do computador. */}
                                            {reajusteAlerta && <span className="text-xs font-semibold text-amber-600">Reajuste próximo</span>}
                                        </div>
                                        {/* Os dados da lista do computador, numa linha (plano
                                            2026-12-02-portal-cliente-minha-compra-celular, item 5). */}
                                        {(() => {
                                            const dia = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR');
                                            const vigencia = contract.start_date && contract.end_date ? `${dia(contract.start_date)} a ${dia(contract.end_date)}`
                                                : contract.end_date ? `até ${dia(contract.end_date)}`
                                                : contract.start_date ? `desde ${dia(contract.start_date)}` : null;
                                            const dados = [
                                                contract.number ? `Nº ${contract.number}` : null,
                                                contract.contract_type || null,
                                                vigencia,
                                                isLocacao && contract.billing_cycle ? `${contract.billing_cycle}${contract.due_day ? ` · dia ${contract.due_day}` : ''}` : null,
                                                isLocacao && contract.reajuste_index ? contract.reajuste_index : null,
                                                isServicos && contract.sla_days != null ? `SLA ${contract.sla_days}d` : null,
                                                isServicos && contract.warranty_months != null ? `Garantia ${contract.warranty_months}m` : null,
                                            ].filter(Boolean);
                                            return dados.length > 0 && <p className="text-xs text-gray-500 mt-1">{dados.join(' · ')}</p>;
                                        })()}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <span className={`text-sm font-normal ${isSigned ? 'text-emerald-700' : contract.status === 'Ativo' ? 'text-blue-700' : contract.status === 'Minuta' ? 'text-purple-700' : 'text-amber-600'}`}>
                                            {isSigned ? 'Assinado' : contract.status === 'Minuta' ? 'Minuta' : (contract.status || 'Ativo')}
                                        </span>
                                        <ChevronRight className="w-4 h-4 text-gray-300" />
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* ══ DESKTOP ══ */}
            {clientContracts.length === 0 ? (
                <div className="hidden md:block bg-white rounded-[10px] shadow-sm border border-gray-100 text-center py-12">
                    <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum contrato disponível</h3>
                    <p className="text-sm text-gray-500">Os contratos aparecem aqui assim que forem emitidos.</p>
                </div>
            ) : (
                <div className="hidden md:block bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                    <h3 className="text-sm font-bold text-gray-900 tracking-tight flex items-center gap-3 mb-6">
                        <FileText className="w-5 h-5 text-indigo-500" />
                        Meus Contratos
                    </h3>
                    <div className="space-y-3">
                        {clientContracts.map(contract => {
                            const isSigned = contract.signature_status === 'SIGNED' || contract.status === 'Assinado';
                            // Locação: alerta se reajuste em ≤ 30 dias
                            const reajusteProximo = contract.reajuste_proximo ? new Date(contract.reajuste_proximo + 'T12:00:00') : null;
                            const reajusteAlerta  = reajusteProximo && (reajusteProximo.getTime() - Date.now()) / 86400000 <= 30;
                            return (
                                <div
                                    key={contract.id}
                                    onClick={() => setViewingContract(contract)}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-[10px] border border-gray-100 hover:border-indigo-200 hover:bg-indigo-50/30 transition-all group cursor-pointer"
                                >
                                    <div className="flex flex-col gap-1.5 min-w-0">
                                        <span className="text-sm font-bold text-gray-900 truncate group-hover:text-indigo-700 transition-colors">{contract.title}</span>
                                        <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-gray-400">
                                            {contract.number && <span>Nº {contract.number}</span>}
                                            {contract.contract_type && <span>· {contract.contract_type}</span>}
                                            {contract.start_date && (
                                                <span>· Início: {new Date(contract.start_date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                            )}
                                            {contract.end_date && (
                                                <span>· Término: {new Date(contract.end_date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                            )}
                                        </div>
                                        {/* Chips extras por categoria — §8: texto colorido simples, sem pílula */}
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5 text-xs font-bold">
                                            {isLocacao && contract.billing_cycle && (
                                                <span className="text-blue-600">
                                                    {contract.billing_cycle}{contract.due_day ? ` · dia ${contract.due_day}` : ''}
                                                </span>
                                            )}
                                            {isLocacao && contract.reajuste_index && (
                                                <span className={reajusteAlerta ? 'text-amber-600' : 'text-gray-500'}>
                                                    {contract.reajuste_index}{reajusteAlerta ? ' · Reajuste próximo!' : ''}
                                                </span>
                                            )}
                                            {isServicos && contract.sla_days != null && (
                                                <span className="text-indigo-600">
                                                    SLA {contract.sla_days}d
                                                </span>
                                            )}
                                            {isServicos && contract.warranty_months != null && (
                                                <span className="text-emerald-600">
                                                    Garantia {contract.warranty_months}m
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0">
                                        <span className="text-base font-bold text-gray-900 tabular-nums">
                                            R$ {(contract.current_value || contract.original_value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </span>
                                        <span className={`text-sm font-normal ${
                                            isSigned ? 'text-emerald-700' :
                                            contract.status === 'Ativo' ? 'text-indigo-700' :
                                            contract.status === 'Minuta' ? 'text-purple-700' :
                                            'text-amber-700'
                                        }`}>
                                            {isSigned ? 'Assinado' : contract.status === 'Minuta' ? 'Minuta' : (contract.status || 'Em andamento')}
                                        </span>
                                        <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-indigo-400 transition-colors" />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Modal de visualização do contrato */}
            {viewingContract && (() => {
                const c = viewingContract;
                const isSigned = c.signature_status === 'SIGNED' || c.status === 'Assinado';
                const docUrl = c.signature_url || c.signed_contract_url;
                const isMinuta = c.status === 'Minuta';
                const reajusteProximo = c.reajuste_proximo ? new Date(c.reajuste_proximo + 'T12:00:00') : null;
                const diasParaReajuste = reajusteProximo ? Math.ceil((reajusteProximo.getTime() - Date.now()) / 86400000) : null;
                return (
                    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" onClick={() => setViewingContract(null)}>
                        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
                        <div
                            className="relative bg-white rounded-[10px] shadow-sm w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in zoom-in-95 fade-in duration-200"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="flex items-start justify-between p-6 border-b border-gray-100">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 bg-indigo-50 rounded-[10px] flex items-center justify-center">
                                        <FileText className="w-6 h-6 text-indigo-600" />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-bold text-gray-900 tracking-tight">{c.title}</h2>
                                        <p className="text-xs text-gray-400 mt-0.5">Nº {c.number} · {c.contract_type}</p>
                                    </div>
                                </div>
                                <button onClick={() => setViewingContract(null)} className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-[6px] transition-all">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <div className="p-6 space-y-6">
                                {isMinuta && (
                                    <div className="flex items-start gap-4 p-5 bg-purple-50 border border-purple-100 rounded-[10px]">
                                        <AlertCircle className="w-5 h-5 text-purple-500 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-sm font-bold text-purple-800 tracking-tight">Minuta — Aguardando suas considerações</p>
                                            <p className="text-xs text-purple-600 mt-1">Este é um rascunho do contrato enviado para sua análise. Entre em contato conosco com suas observações antes da assinatura.</p>
                                        </div>
                                    </div>
                                )}

                                {/* Alerta de reajuste próximo — Locação */}
                                {isLocacao && diasParaReajuste !== null && diasParaReajuste <= 30 && (
                                    <div className="flex items-start gap-4 p-5 bg-amber-50 border border-amber-200 rounded-[10px]">
                                        <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-sm font-bold text-amber-800 tracking-tight">Reajuste em {diasParaReajuste} dia{diasParaReajuste !== 1 ? 's' : ''}</p>
                                            <p className="text-xs text-amber-600 mt-1">O contrato será reajustado pelo índice {c.reajuste_index || '—'} em {reajusteProximo!.toLocaleDateString('pt-BR')}.</p>
                                        </div>
                                    </div>
                                )}

                                {/* Dados base */}
                                <div className="grid grid-cols-2 gap-4">
                                    {[
                                        { label: 'Valor do Contrato', value: `R$ ${(c.current_value || c.original_value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` },
                                        { label: 'Status', value: isSigned ? 'Assinado' : (c.status || '—') },
                                        { label: 'Data de Início', value: c.start_date ? new Date(c.start_date + 'T12:00:00').toLocaleDateString('pt-BR') : '—' },
                                        { label: 'Data de Término', value: c.end_date ? new Date(c.end_date + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indeterminado' },
                                    ].map(item => (
                                        <div key={item.label} className="p-4 bg-gray-50 rounded-[10px]">
                                            <p className="text-xs text-gray-400 mb-1">{item.label}</p>
                                            <p className="text-sm font-bold text-gray-900">{item.value}</p>
                                        </div>
                                    ))}
                                </div>

                                {/* Seção extra: Reajuste e Vigência — Locação */}
                                {isLocacao && (c.reajuste_index || c.billing_cycle || c.due_day != null) && (
                                    <div className="space-y-3">
                                        <p className="text-xs font-bold text-blue-500 flex items-center gap-2">
                                            <TrendingUp className="w-3.5 h-3.5" /> Reajuste e Vigência
                                        </p>
                                        <div className="grid grid-cols-2 gap-3">
                                            {c.billing_cycle && (
                                                <div className="p-4 bg-blue-50 rounded-[10px]">
                                                    <p className="text-xs font-bold text-blue-400 mb-1">Periodicidade</p>
                                                    <p className="text-sm font-bold text-blue-800">{c.billing_cycle}{c.due_day != null ? ` · Dia ${c.due_day}` : ''}</p>
                                                </div>
                                            )}
                                            {c.reajuste_index && (
                                                <div className="p-4 bg-blue-50 rounded-[10px]">
                                                    <p className="text-xs font-bold text-blue-400 mb-1">Índice de Reajuste</p>
                                                    <p className="text-sm font-bold text-blue-800">{c.reajuste_index}</p>
                                                </div>
                                            )}
                                            {c.reajuste_data_base && (
                                                <div className="p-4 bg-blue-50 rounded-[10px]">
                                                    <p className="text-xs font-bold text-blue-400 mb-1">Data-Base</p>
                                                    <p className="text-sm font-bold text-blue-800">{new Date(c.reajuste_data_base + 'T12:00:00').toLocaleDateString('pt-BR')}</p>
                                                </div>
                                            )}
                                            {c.reajuste_proximo && (
                                                <div className={`p-4 rounded-[10px] ${diasParaReajuste !== null && diasParaReajuste <= 30 ? 'bg-amber-50' : 'bg-blue-50'}`}>
                                                    <p className={`text-xs font-bold mb-1 ${diasParaReajuste !== null && diasParaReajuste <= 30 ? 'text-amber-400' : 'text-blue-400'}`}>Próximo Reajuste</p>
                                                    <p className={`text-sm font-bold ${diasParaReajuste !== null && diasParaReajuste <= 30 ? 'text-amber-700' : 'text-blue-800'}`}>
                                                        {new Date(c.reajuste_proximo + 'T12:00:00').toLocaleDateString('pt-BR')}
                                                        {diasParaReajuste !== null && <span className="text-xs ml-1">({diasParaReajuste}d)</span>}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Seção extra: Condições de Serviço — Serviços */}
                                {isServicos && (c.sla_days != null || c.warranty_months != null || c.services_included || c.services_excluded) && (
                                    <div className="space-y-3">
                                        <p className="text-xs font-bold text-indigo-500 flex items-center gap-2">
                                            <ClipboardList className="w-3.5 h-3.5" /> Condições de Serviço
                                        </p>
                                        <div className="grid grid-cols-2 gap-3">
                                            {c.sla_days != null && (
                                                <div className="p-4 bg-indigo-50 rounded-[10px]">
                                                    <p className="text-xs font-bold text-indigo-400 mb-1">SLA de Atendimento</p>
                                                    <p className="text-sm font-bold text-indigo-800">{c.sla_days} dia{c.sla_days !== 1 ? 's' : ''}</p>
                                                </div>
                                            )}
                                            {c.warranty_months != null && (
                                                <div className="p-4 bg-emerald-50 rounded-[10px]">
                                                    <p className="text-xs font-bold text-emerald-400 mb-1">Garantia</p>
                                                    <p className="text-sm font-bold text-emerald-800">{c.warranty_months} mês{c.warranty_months !== 1 ? 'es' : ''}</p>
                                                </div>
                                            )}
                                        </div>
                                        {c.services_included && (
                                            <div className="p-4 bg-emerald-50 rounded-[10px]">
                                                <p className="text-xs font-bold text-emerald-500 mb-2">Serviços Incluídos</p>
                                                <p className="text-sm text-emerald-800 font-medium whitespace-pre-line">{c.services_included}</p>
                                            </div>
                                        )}
                                        {c.services_excluded && (
                                            <div className="p-4 bg-red-50 rounded-[10px]">
                                                <p className="text-xs font-bold text-red-400 mb-2">Serviços Excluídos</p>
                                                <p className="text-sm text-red-700 font-medium whitespace-pre-line">{c.services_excluded}</p>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {isMinuta && c.minuta_versions && c.minuta_versions.some(v => v.emitted !== false) && (
                                    <div className="space-y-3">
                                        <p className="text-xs font-bold text-purple-500">Versões da Minuta</p>
                                        <div className="space-y-2">
                                            {(() => {
                                                const emitted = c.minuta_versions!.filter(v => v.emitted !== false);
                                                const latestV = Math.max(...emitted.map(x => x.v));
                                                return [...emitted].sort((a, b) => b.v - a.v).map(ver => (
                                                <button
                                                    type="button"
                                                    key={ver.v}
                                                    onClick={() => abrirDocumentoDoContrato(c.id, ver.url)}
                                                    className="w-full text-left flex items-center gap-4 p-4 bg-purple-50 border border-purple-100 rounded-[10px] hover:bg-purple-100 transition-all group"
                                                >
                                                    <div className="w-9 h-9 bg-purple-600 rounded-[10px] flex items-center justify-center shrink-0 text-white font-bold text-xs">
                                                        v{ver.v}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-bold text-purple-800">
                                                            {ver.name?.trim() || `Versão ${ver.v}`}
                                                            {ver.v === latestV && (
                                                                <span className="ml-2 text-xs font-normal text-purple-700">· Atual</span>
                                                            )}
                                                        </p>
                                                        <p className="text-xs text-purple-400 mt-0.5">
                                                            {new Date(ver.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                            {ver.notes && ` · ${ver.notes}`}
                                                        </p>
                                                    </div>
                                                    <Download className="w-4 h-4 text-purple-400 group-hover:text-purple-700 transition-colors" />
                                                </button>
                                                ));
                                            })()}
                                        </div>
                                    </div>
                                )}
                                {!isMinuta && (docUrl ? (
                                    <div className="space-y-3">
                                        <p className="text-xs text-gray-400">Documento do Contrato</p>
                                        <button
                                            type="button"
                                            onClick={() => abrirDocumentoDoContrato(c.id, docUrl)}
                                            className="w-full text-left flex items-center gap-4 p-5 bg-indigo-50 border border-indigo-100 rounded-[10px] hover:bg-indigo-100 transition-all group"
                                        >
                                            <div className="w-10 h-10 bg-indigo-600 rounded-[10px] flex items-center justify-center shrink-0">
                                                <Download className="w-5 h-5 text-white" />
                                            </div>
                                            <div>
                                                <p className="text-sm font-bold text-indigo-700">Visualizar / Baixar Contrato</p>
                                                <p className="text-xs text-indigo-400 mt-0.5">Clique para abrir o documento</p>
                                            </div>
                                            <ChevronRight className="w-4 h-4 text-indigo-400 ml-auto group-hover:translate-x-1 transition-transform" />
                                        </button>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-3 p-5 bg-gray-50 border border-dashed border-gray-200 rounded-[10px]">
                                        <FileText className="w-5 h-5 text-gray-300" />
                                        <p className="text-xs text-gray-400">Documento ainda não disponível</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
        );
    };

    /**
     * Recibo de uma parcela paga. Três caminhos, do mais forte ao legado:
     *  - equipe (isAdmin) e parcela de `internal_transactions`: emite ou
     *    reimprime o recibo NUMERADO (mesmo fluxo de Contas a Receber);
     *  - cliente e recibo já emitido: baixa o PDF guardado pela Edge Function
     *    `client-portal-recibo-download` (link público ou cliente logado);
     *  - parcela do JSON legado, ou ainda sem recibo emitido: o PDF montado na
     *    hora, como sempre foi.
     */
    const emitenteRef = React.useRef<{ name: string; cnpj?: string } | null>(null);
    const baixarRecibo = async (inst: PaymentInstallment) => {
        try {
            if (isAdmin && inst.transactionId) {
                const { recibo } = await financialReceiptService.baixarPdf(inst.transactionId);
                showToast(`Recibo Nº ${numeroRecibo(recibo.receipt_number)} baixado.`);
                return;
            }
            if (inst.transactionId && inst.receiptNumber) {
                const { url } = await clientPortalService.baixarReciboDoPortal({
                    token: portalToken || undefined,
                    clientId: portalToken ? undefined : clientProfile?.id,
                    transactionId: inst.transactionId,
                });
                const a = document.createElement('a');
                a.href = url;
                a.rel = 'noopener';
                document.body.appendChild(a);
                a.click();
                a.remove();
                return;
            }
            // Emitente = a organização dona do cadastro do cliente. Até 27/09/2026
            // ia `{ name: clientProfile.name }`: o recibo saía assinado pelo
            // próprio pagador, sem CNPJ. Sem emitente, não emite — recibo com a
            // assinatura errada é pior do que nenhum.
            if (!emitenteRef.current) {
                emitenteRef.current = await clientPortalService.getEmitente({
                    token: portalToken || undefined,
                    clientId: portalToken ? undefined : clientProfile?.id,
                });
            }
            // Pagador = o cliente do portal (a parcela vinda da RPC não traz nome;
            // o recibo dizia "Recebemos de Cliente").
            exportService.generateReceiptPDF({ ...inst, clientName: inst.clientName || clientProfile?.name }, settings, emitenteRef.current);
        } catch (e) {
            showToast('Erro ao baixar o recibo: ' + (e instanceof Error ? e.message : 'tente novamente.'), 'error');
        }
    };

    /** Rótulo do botão de recibo: diz o número quando o recibo já existe. */
    const tituloRecibo = (inst: PaymentInstallment) =>
        inst.receiptNumber ? `Baixar recibo Nº ${numeroRecibo(inst.receiptNumber)}` : (isAdmin ? 'Gerar recibo PDF' : 'Baixar recibo PDF');

    const renderFinanceiro = () => {
        let baseFinInfo = currentFinancialInfo || {
            totalValue: 0,
            paymentMethod: 'Não Definido',
            installments: [],
            transactions: []
        };

        // Consolidar parcelas de múltiplas fontes:
        // 1. Obra Atual (settings.financialInfo)
        // 2. Global (Busca por clientId em todos os projetos de Gestão Comercial)
        let consolidatedInsts = [...(baseFinInfo.installments || [])];

        // Se for um perfil de cliente, garantimos que ele veja apenas as suas parcelas da obra atual
        if (clientProfile) {
            consolidatedInsts = consolidatedInsts.filter((i) => i.clientId === clientProfile.id);
        }

        // Adicionar parcelas globais (carregadas no useEffect via listAllClientInstallments)
        if (clientProfile && globalClientInstallments.length > 0) {
            consolidatedInsts = [...consolidatedInsts, ...globalClientInstallments];
        }

        // Remover duplicatas caso a mesma parcela esteja em ambos os lugares (ex: sync duplicado)
        const uniqueInstsMap = new Map();
        consolidatedInsts.forEach(i => {
            if (i.id) uniqueInstsMap.set(i.id, i);
        });
        
        baseFinInfo = { ...baseFinInfo, installments: Array.from(uniqueInstsMap.values()) };

        const financialInfo = baseFinInfo;

        const totalPaid = (financialInfo.installments || [])
            .filter(i => i.status === 'PAID')
            .reduce((acc, i) => acc + i.value, 0);

        const calculatedTotalValue = financialInfo.installments.reduce((sum, i) => sum + i.value, 0);
        const displayTotalValue = calculatedTotalValue > 0 ? calculatedTotalValue : financialInfo.totalValue;

        const balanceRemaining = displayTotalValue - totalPaid;
        const paidPercentage = displayTotalValue > 0 ? (totalPaid / displayTotalValue) * 100 : 0;

        const handleUpdateFinancial = async (newInsts: PaymentInstallment[]) => {
            if (onUpdateSettings) {
                const newFinInfo = { ...financialInfo, installments: newInsts, transactions: financialInfo.transactions || [] };
                onUpdateSettings({ ...settings, financialInfo: newFinInfo });
            }
        };

        return (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
                {/* §4 — KpiCard canônico; §20.1 mb-3 (KPIs e cromo são um bloco só) */}
                <div data-tour="financeiro-resumo" className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-3">
                    <div className="relative">
                        <KpiCard
                            label="Valor total do contrato"
                            value={fmtBRL(displayTotalValue)}
                            sub={String(financialInfo.paymentMethod ?? 'Não Definido')}
                            icon={<DollarSign className="w-5 h-5" />}
                            color="indigo"
                        />
                        {isAdmin && (
                            <div className="absolute top-2 right-2">
                                <ActionIconButton
                                    kind="edit"
                                    title="Editar valor total e forma de pagamento"
                                    onClick={() => {
                                        const newVal = prompt('Novo Valor Total:', financialInfo.totalValue.toString());
                                        const newMethod = prompt('Nova Forma de Pagamento:', financialInfo.paymentMethod);
                                        const newFinInfo = {
                                            ...financialInfo,
                                            totalValue: newVal ? parseFloat(newVal) : financialInfo.totalValue,
                                            paymentMethod: newMethod || financialInfo.paymentMethod,
                                            transactions: financialInfo.transactions || []
                                        };
                                        if (clientProfile) {
                                            updateClientData({ financialInfo: newFinInfo });
                                        } else if (onUpdateSettings) {
                                            onUpdateSettings({ ...settings, financialInfo: newFinInfo });
                                        }
                                    }}
                                />
                            </div>
                        )}
                    </div>
                    <KpiCard
                        label="Total pago até o momento"
                        value={fmtBRL(totalPaid)}
                        sub={`${paidPercentage.toFixed(1)}% concluído`}
                        icon={<CheckCircle2 className="w-5 h-5" />}
                        color="emerald"
                    />
                    <KpiCard
                        label="Saldo remanescente"
                        value={fmtBRL(balanceRemaining)}
                        sub="Incluindo parcelas futuras"
                        icon={<Clock className="w-5 h-5" />}
                        color="amber"
                    />
                </div>

                {/* §19.3 — abas depois dos KPIs desta aba */}
                {desktopTabsBar}

                <div>
                    {/* §5.2 — toolbar acoplada: cabeçalho + controles e conteúdo num único card */}
                    <div className="bg-white rounded-[10px] shadow-sm border border-gray-100 overflow-hidden">
                        <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5">
                                <div>
                                    <h3 className="text-sm font-semibold text-gray-900">Planejamento de pagamentos</h3>
                                    <p className="text-xs text-gray-400 font-medium mt-0.5">Gestão de parcelas e fluxo de caixa</p>
                                </div>
                                <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                    <button
                                        onClick={() => setViewMode('grid')}
                                        className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'grid'
                                            ? 'bg-blue-600 text-white'
                                            : 'text-gray-400 hover:text-gray-600'
                                            }`}
                                        title="Visualização em Grade"
                                    >
                                        <LayoutDashboard className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => setViewMode('list')}
                                        className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'list'
                                            ? 'bg-blue-600 text-white'
                                            : 'text-gray-400 hover:text-gray-600'
                                            }`}
                                        title="Visualização em Lista"
                                    >
                                        <Table2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                            {isAdmin && (
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => setShowGenerator(!showGenerator)}
                                        className={`flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] text-[13px] font-medium transition-all active:scale-95 border
                                                        ${showGenerator ? 'bg-amber-50 text-amber-600 border-amber-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}
                                                    `}
                                    >
                                        <TrendingUp className="w-[15px] h-[15px]" />
                                        {showGenerator ? 'Cancelar geração' : 'Gerar automático'}
                                    </button>
                                    {/* §17 — ação primária compacta */}
                                    <button
                                        className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                                        onClick={() => {
                                            const desc = prompt('Descrição da parcela:');
                                            const val = prompt('Valor (R$):');
                                            const date = prompt('Data de vencimento (AAAA-MM-DD):');
                                            if (desc && val && date) {
                                                const newInst = {
                                                    id: Math.random().toString(36).substr(2, 9),
                                                    description: desc,
                                                    value: parseFloat(val),
                                                    dueDate: date,
                                                    status: 'PENDING' as const
                                                };
                                                const newFinInfo = { ...financialInfo, installments: [...(financialInfo.installments || []), newInst], transactions: financialInfo.transactions || [] };
                                                if (clientProfile) {
                                                    updateClientData({ financialInfo: newFinInfo });
                                                } else if (onUpdateSettings) {
                                                    onUpdateSettings({ ...settings, financialInfo: newFinInfo });
                                                }
                                            }
                                        }}
                                    >
                                        <Plus className="w-[15px] h-[15px]" />
                                        Nova parcela
                                    </button>
                                </div>
                            )}
                        </div>
                        {showGenerator && (
                            <div className="p-4 border-b border-gray-100 bg-gray-50 animate-in fade-in duration-200">
                                <div className="flex gap-2.5 mb-4">
                                    {['VISTA', 'PARCELADO'].map((t) => (
                                        <button
                                            key={t}
                                            onClick={() => setGenConfig({ ...genConfig, type: t as 'VISTA' | 'PARCELADO' })}
                                            className={`flex-1 h-9 rounded-[6px] text-[13px] font-medium transition-all
                                                ${genConfig.type === t ? 'bg-blue-600 text-white' : 'bg-white text-gray-500 border border-gray-200 hover:bg-gray-50'}
                                            `}
                                        >
                                            {t === 'VISTA' ? 'À vista' : 'Parcelado'}
                                        </button>
                                    ))}
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    {genConfig.type === 'VISTA' ? (
                                        <div className="col-span-2">
                                            <label className="block text-xs font-semibold text-slate-500 mb-2">Data do Pagamento</label>
                                            <input
                                                type="date"
                                                value={genConfig.startDate}
                                                onChange={(e) => setGenConfig({ ...genConfig, startDate: e.target.value })}
                                                className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                        </div>
                                    ) : (
                                        <>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-2">Sinal (Entrada)</label>
                                                <MoneyCentsInput
                                                    value={genConfig.sinal}
                                                    onChange={(v) => setGenConfig({ ...genConfig, sinal: v === '' ? 0 : Number(v) })}
                                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-2">Entrega (Chaves)</label>
                                                <MoneyCentsInput
                                                    value={genConfig.chaves}
                                                    onChange={(v) => setGenConfig({ ...genConfig, chaves: v === '' ? 0 : Number(v) })}
                                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-2">Parcelas Mensais</label>
                                                <input
                                                    type="number"
                                                    value={genConfig.numMensais}
                                                    onChange={(e) => setGenConfig({ ...genConfig, numMensais: parseInt(e.target.value) || 0 })}
                                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-2">Data da 1ª Parcela</label>
                                                <input
                                                    type="date"
                                                    value={genConfig.startDate}
                                                    onChange={(e) => setGenConfig({ ...genConfig, startDate: e.target.value })}
                                                    className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-2">Balão Semestral (Qtd • Valor)</label>
                                                <div className="flex gap-2">
                                                    <input
                                                        type="number"
                                                        placeholder="Qtd"
                                                        value={genConfig.numSeme}
                                                        onChange={(e) => setGenConfig({ ...genConfig, numSeme: parseInt(e.target.value) || 0 })}
                                                        className="w-16 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                    />
                                                    <MoneyCentsInput
                                                        placeholder="Valor"
                                                        value={genConfig.valSeme}
                                                        onChange={(v) => setGenConfig({ ...genConfig, valSeme: v === '' ? 0 : Number(v) })}
                                                        className="flex-1 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                    />
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-2">Balão Anual (Qtd • Valor)</label>
                                                <div className="flex gap-2">
                                                    <input
                                                        type="number"
                                                        placeholder="Qtd"
                                                        value={genConfig.numAnual}
                                                        onChange={(e) => setGenConfig({ ...genConfig, numAnual: parseInt(e.target.value) || 0 })}
                                                        className="w-16 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                    />
                                                    <MoneyCentsInput
                                                        placeholder="Valor"
                                                        value={genConfig.valAnual}
                                                        onChange={(v) => setGenConfig({ ...genConfig, valAnual: v === '' ? 0 : Number(v) })}
                                                        className="flex-1 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                    />
                                                </div>
                                            </div>
                                        </>
                                    )}
                                </div>

                                {genConfig.type === 'PARCELADO' && genConfig.numMensais > 0 && (
                                    <div className="mt-4 p-3 bg-white rounded-[6px] border border-gray-200">
                                        <div className="flex justify-between items-center text-sm font-medium text-gray-600">
                                            <span>Mensalidade estimada:</span>
                                            <span className="text-sm font-medium text-gray-800">
                                                R$ {((financialInfo.totalValue - genConfig.sinal - genConfig.chaves - (genConfig.numSeme * genConfig.valSeme) - (genConfig.numAnual * genConfig.valAnual)) / genConfig.numMensais).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                            </span>
                                        </div>
                                    </div>
                                )}

                                <button
                                    onClick={() => {
                                        const total = financialInfo.totalValue;
                                        if (genConfig.type === 'VISTA') {
                                            const newInst = [{
                                                id: 'u' + Math.random().toString(36).substr(2, 5),
                                                description: 'PAGAMENTO ÚNICO À VISTA',
                                                value: total,
                                                dueDate: genConfig.startDate,
                                                status: 'PENDING' as const
                                            }];
                                            const newFinInfo = { ...financialInfo, paymentMethod: 'À VISTA', installments: newInst, transactions: financialInfo.transactions || [] };
                                            if (clientProfile) {
                                                updateClientData({ financialInfo: newFinInfo });
                                            } else {
                                                onUpdateSettings?.({ ...settings, financialInfo: newFinInfo });
                                            }
                                        } else {
                                            const { sinal, chaves, numMensais, numSeme, valSeme, numAnual, valAnual, startDate } = genConfig;
                                            const totalBalloons = (numSeme * valSeme) + (numAnual * valAnual);
                                            const remaining = total - sinal - chaves - totalBalloons;
                                            const monthlyVal = numMensais > 0 ? remaining / numMensais : 0;

                                            const newInsts: PaymentInstallment[] = [];
                                            const baseDate = new Date(startDate + 'T12:00:00');

                                            if (sinal > 0) newInsts.push({ id: 's' + Math.random().toString(36).substr(2, 5), description: 'SINAL / ENTRADA', value: sinal, dueDate: new Date().toISOString().split('T')[0], status: 'PENDING' as const });

                                            for (let i = 0; i < numMensais; i++) {
                                                const d = new Date(baseDate);
                                                d.setMonth(d.getMonth() + i);
                                                newInsts.push({
                                                    id: 'm' + i + Math.random().toString(36).substr(2, 5),
                                                    description: `PARCELA MENSAL ${i + 1}/${numMensais}`,
                                                    value: monthlyVal,
                                                    dueDate: d.toISOString().split('T')[0],
                                                    status: 'PENDING' as const
                                                });
                                            }

                                            for (let i = 0; i < numSeme; i++) {
                                                const d = new Date(baseDate);
                                                d.setMonth(d.getMonth() + ((i + 1) * 6));
                                                newInsts.push({
                                                    id: 'bs' + i + Math.random().toString(36).substr(2, 5),
                                                    description: `BALÃO SEMESTRAL ${i + 1}/${numSeme}`,
                                                    value: valSeme,
                                                    dueDate: d.toISOString().split('T')[0],
                                                    status: 'PENDING' as const
                                                });
                                            }

                                            for (let i = 0; i < numAnual; i++) {
                                                const d = new Date(baseDate);
                                                d.setFullYear(d.getFullYear() + (i + 1));
                                                newInsts.push({
                                                    id: 'ba' + i + Math.random().toString(36).substr(2, 5),
                                                    description: `BALÃO ANUAL ${i + 1}/${numAnual}`,
                                                    value: valAnual,
                                                    dueDate: d.toISOString().split('T')[0],
                                                    status: 'PENDING' as const
                                                });
                                            }

                                            if (chaves > 0) {
                                                const lastDate = new Date(baseDate);
                                                lastDate.setMonth(lastDate.getMonth() + Math.max(numMensais, numSeme * 6, numAnual * 12));
                                                newInsts.push({ id: 'c' + Math.random().toString(36).substr(2, 5), description: 'ENTREGA DAS CHAVES', value: chaves, dueDate: lastDate.toISOString().split('T')[0], status: 'PENDING' as const });
                                            }

                                            const newFinInfo = { ...financialInfo, paymentMethod: 'PARCELADO', installments: newInsts, transactions: financialInfo.transactions || [] };
                                            if (clientProfile) {
                                                updateClientData({ financialInfo: newFinInfo });
                                            } else {
                                                onUpdateSettings?.({ ...settings, financialInfo: newFinInfo });
                                            }
                                        }
                                        setShowGenerator(false);
                                    }}
                                    className="mt-4 flex items-center justify-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95"
                                >
                                    Confirmar e gerar parcelas
                                </button>
                            </div>
                        )}
                        <div>
                            {(!financialInfo.installments || financialInfo.installments.length === 0) ? (
                                /* §12 — empty state sem moldura própria (o card acoplado §5.2 já supre) */
                                <div className="text-center py-12">
                                    <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum plano cadastrado</h3>
                                    <p className="text-sm text-gray-500">As parcelas aparecem aqui depois de geradas.</p>
                                </div>
                            ) : viewMode === 'grid' ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
                                {financialInfo.installments.map((inst, idx) => (
                                    <div key={inst.id} className="group bg-white p-4 rounded-[10px] border border-gray-100 shadow-sm hover:shadow-sm hover:border-blue-100 transition-all relative">
                                        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-3">
                                            <div className="flex flex-col gap-1">
                                                <h4 className="text-sm font-semibold text-gray-900">{String(inst.description ?? '')}</h4>
                                                <div className="flex items-center gap-1.5 text-xs text-gray-400 font-medium">
                                                    <Calendar className="w-3.5 h-3.5 text-gray-400" />
                                                    Vencimento: {inst.dueDate ? new Date(String(inst.dueDate) + 'T12:00:00').toLocaleDateString('pt-BR') : '-'}
                                                </div>
                                            </div>

                                            <div className="flex flex-col md:items-end gap-1.5">
                                                <div className="text-lg font-bold text-gray-900">
                                                    R$ {(Number(inst.value) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </div>
                                                <button
                                                    disabled={!isAdmin}
                                                    onClick={() => {
                                                        if (isAdmin) {
                                                            const newStatus = inst.status === 'PAID' ? 'PENDING' : 'PAID';
                                                            const newInsts = financialInfo.installments.map(i =>
                                                                i.id === inst.id ? { ...i, status: newStatus as 'PAID' | 'PENDING' } : i
                                                            );
                                                            handleUpdateFinancial(newInsts);
                                                        }
                                                    }}
                                                    className={`text-sm font-normal w-fit transition-all
                                                                ${inst.status === 'PAID' ? 'text-blue-600' : 'text-amber-600'}
                                                                ${isAdmin ? 'hover:underline cursor-pointer' : 'cursor-default'}
                                                            `}>
                                                    {inst.status === 'PAID' ? 'Liquidado' : 'Aguardando'}
                                                </button>
                                            </div>
                                        </div>

                                        {/* §9/§9.2 — ações sempre visíveis, via ActionIconButton */}
                                        {isAdmin && (
                                            <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-end gap-1.5">
                                                {inst.receiptUrl ? (
                                                    <ActionIconButton
                                                        kind="view"
                                                        title="Ver comprovante anexado"
                                                        icon={<FileText className="w-4 h-4" />}
                                                        onClick={() => window.open(inst.receiptUrl, '_blank')}
                                                    />
                                                ) : (
                                                    <ActionIconButton
                                                        kind="edit"
                                                        title="Vincular comprovante externo"
                                                        icon={<Plus className="w-4 h-4" />}
                                                        onClick={() => {
                                                            const url = prompt('URL do Comprovante Externo (Opcional):', inst.receiptUrl || '');
                                                            if (url !== null) {
                                                                const newInsts = financialInfo.installments.map(i =>
                                                                    i.id === inst.id ? { ...i, receiptUrl: url } : i
                                                                );
                                                                handleUpdateFinancial(newInsts);
                                                            }
                                                        }}
                                                    />
                                                )}
                                                {inst.status === 'PAID' && (
                                                    <ActionIconButton
                                                        kind="download"
                                                        title={tituloRecibo(inst)}
                                                        icon={<FileDown className="w-4 h-4" />}
                                                        onClick={(e) => {
                                                            e?.stopPropagation();
                                                            void baixarRecibo(inst);
                                                        }}
                                                    />
                                                )}
                                                <ActionIconButton
                                                    kind="edit"
                                                    onClick={() => {
                                                        const desc = prompt('Nova descrição:', inst.description);
                                                        const val = prompt('Novo valor:', inst.value.toString());
                                                        const newInsts = financialInfo.installments.map(i =>
                                                            i.id === inst.id ? { ...i, description: desc || i.description, value: val ? parseFloat(val) : i.value } : i
                                                        );
                                                        handleUpdateFinancial(newInsts);
                                                    }}
                                                />
                                                <ActionIconButton
                                                    kind="delete"
                                                    onClick={async () => {
                                                        if (await confirm({ title: 'Remover esta parcela?', variant: 'danger', confirmLabel: 'Remover' })) {
                                                            const newInsts = financialInfo.installments.filter(i => i.id !== inst.id);
                                                            handleUpdateFinancial(newInsts);
                                                        }
                                                    }}
                                                />
                                            </div>
                                        )}
                                    </div>
                                ))}
                                </div>
                            ) : (
                                // §6.5 — cabeçalho fixo; §5.2 — sem moldura própria dentro do card acoplado
                                <div className="overflow-auto max-h-[70vh]">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                <th className="px-6 py-2 border-r border-gray-100">Descrição</th>
                                                <th className="px-6 py-2 border-r border-gray-100">Vencimento</th>
                                                <th className="px-6 py-2 border-r border-gray-100">Valor</th>
                                                <th className="px-6 py-2 border-r border-gray-100 text-center">Status</th>
                                                <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-200">
                                            {financialInfo.installments.map((inst, idx) => (
                                                <tr key={inst.id} className="hover:bg-blue-50/50 transition-colors group">
                                                    <td className="px-6 py-2.5 border-r border-gray-100">
                                                        <span className="text-sm font-normal text-gray-700">{String(inst.description ?? '')}</span>
                                                    </td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100">
                                                        <div className="flex items-center gap-2 text-sm font-normal text-gray-600 tabular-nums">
                                                            <Calendar className="w-3.5 h-3.5 text-gray-400" />
                                                            {inst.dueDate ? new Date(String(inst.dueDate) + 'T12:00:00').toLocaleDateString('pt-BR') : '-'}
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100">
                                                        <span className="text-sm font-medium text-gray-800 tabular-nums">
                                                            R$ {(Number(inst.value) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100 text-center">
                                                        <button
                                                            disabled={!isAdmin}
                                                            onClick={() => {
                                                                if (isAdmin) {
                                                                    const newStatus = inst.status === 'PAID' ? 'PENDING' : 'PAID';
                                                                    const newInsts = financialInfo.installments.map(i =>
                                                                        i.id === inst.id ? { ...i, status: newStatus as 'PAID' | 'PENDING' } : i
                                                                    );
                                                                    handleUpdateFinancial(newInsts);
                                                                }
                                                            }}
                                                            className={`text-sm font-normal transition-all
                                                                        ${inst.status === 'PAID' ? 'text-blue-600' : 'text-amber-600'} ${isAdmin ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                                                        >
                                                            {inst.status === 'PAID' ? 'Liquidado' : 'Aguardando'}
                                                        </button>
                                                    </td>
                                                    <td className="px-6 py-2.5 text-right">
                                                        <div className="flex justify-end gap-1.5">
                                                            {inst.receiptUrl && (
                                                                <ActionIconButton
                                                                    kind="view"
                                                                    title="Acessar comprovante anexado"
                                                                    icon={<FileText className="w-4 h-4" />}
                                                                    onClick={() => window.open(inst.receiptUrl, '_blank')}
                                                                />
                                                            )}
                                                            {inst.status === 'PAID' && (
                                                                <ActionIconButton
                                                                    kind="download"
                                                                    title={tituloRecibo(inst)}
                                                                    icon={<FileDown className="w-4 h-4" />}
                                                                    onClick={(e) => {
                                                                        e?.stopPropagation();
                                                                        void baixarRecibo(inst);
                                                                    }}
                                                                />
                                                            )}
                                                            {isAdmin && (
                                                                <>
                                                                    <ActionIconButton
                                                                        kind="edit"
                                                                        onClick={() => {
                                                                            const desc = prompt('Nova descrição:', inst.description);
                                                                            const val = prompt('Novo valor:', inst.value.toString());
                                                                            const newInsts = financialInfo.installments.map(i =>
                                                                                i.id === inst.id ? { ...i, description: desc || i.description, value: val ? parseFloat(val) : i.value } : i
                                                                            );
                                                                            handleUpdateFinancial(newInsts);
                                                                        }}
                                                                    />
                                                                    <ActionIconButton
                                                                        kind="delete"
                                                                        onClick={async () => {
                                                                            if (await confirm({ title: 'Remover esta parcela?', variant: 'danger', confirmLabel: 'Remover' })) {
                                                                                const newInsts = financialInfo.installments.filter(i => i.id !== inst.id);
                                                                                handleUpdateFinancial(newInsts);
                                                                            }
                                                                        }}
                                                                    />
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    // ─── Financeiro: Locação ───────────────────────────────────────────────────
    const renderFinanceiroLocacao = () => {
        const finInfo = currentFinancialInfo || { totalValue: 0, paymentMethod: 'Não Definido', installments: [], transactions: [] };
        const installments = [...(finInfo.installments || []), ...(clientProfile ? globalClientInstallments : [])];
        const uniqueMap = new Map<string, PaymentInstallment>();
        installments.forEach(i => { if (i.id) uniqueMap.set(i.id, i); });
        const charges = Array.from(uniqueMap.values()).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

        const totalPaid    = charges.filter(i => i.status === 'PAID').reduce((s, i) => s + i.value, 0);
        const totalPending = charges.filter(i => i.status !== 'PAID').reduce((s, i) => s + i.value, 0);
        const nextDue      = charges.find(i => i.status !== 'PAID');

        const handleUpdateCharges = async (next: PaymentInstallment[]) => {
            const newFinInfo = { ...finInfo, installments: next, transactions: finInfo.transactions || [] };
            if (clientProfile) updateClientData({ financialInfo: newFinInfo });
            else onUpdateSettings?.({ ...settings, financialInfo: newFinInfo });
        };

        return (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">

                {/* ══ MOBILE ══ */}
                <div className="md:hidden -mx-4">
                    <div data-tour="financeiro-resumo" className="px-4 pb-2 grid grid-cols-3 gap-2 mb-2">
                        {[
                            { label: 'Vencimento', value: nextDue ? `R$ ${nextDue.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}` : 'Em dia', color: 'text-amber-600',
                              sub: nextDue ? new Date(nextDue.dueDate + 'T12:00:00').toLocaleDateString('pt-BR') : undefined },
                            { label: 'Pago', value: `R$ ${totalPaid.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`, color: 'text-emerald-600' },
                            { label: 'Pendente', value: `R$ ${totalPending.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`, color: 'text-gray-900' },
                        ].map((k, i) => (
                            <div key={i} className="bg-white rounded-[10px] p-3 shadow-sm border border-gray-100 text-center">
                                <p className="text-xs font-semibold text-gray-400 mb-1">{k.label}</p>
                                <p className={`text-table-body font-semibold ${k.color} tabular-nums`}>{k.value}</p>
                                {k.sub && <p className="text-xs text-gray-500 tabular-nums mt-0.5">{k.sub}</p>}
                            </div>
                        ))}
                    </div>
                    <div className="px-4 pb-6 space-y-2">
                        {charges.length === 0 ? (
                            <div className="flex flex-col items-center text-center py-8">
                                <div className="w-14 h-14 rounded-[10px] bg-blue-50 flex items-center justify-center text-blue-400 mb-3"><DollarSign className="w-6 h-6" /></div>
                                <p className="text-sm font-semibold text-gray-700">Nenhuma cobrança</p>
                            </div>
                        ) : (
                            charges.map(charge => {
                                const overdue = charge.status !== 'PAID' && new Date(charge.dueDate + 'T12:00:00') < new Date();
                                return (
                                    <div key={charge.id} className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center gap-3">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${charge.status === 'PAID' ? 'bg-emerald-50 text-emerald-500' : overdue ? 'bg-red-50 text-red-500' : 'bg-amber-50 text-amber-500'}`}>
                                            <DollarSign className="w-5 h-5" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm font-semibold text-gray-900 truncate">{charge.description}</p>
                                            <p className="text-xs text-gray-400 mt-0.5">{new Date(charge.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}</p>
                                        </div>
                                        <div className="flex flex-col items-end shrink-0 gap-1">
                                            <span className="text-sm font-semibold text-gray-900 tabular-nums">R$ {charge.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span>
                                            <span className={`text-xs font-semibold ${charge.status === 'PAID' ? 'text-emerald-700' : overdue ? 'text-red-600' : 'text-amber-700'}`}>
                                                {charge.status === 'PAID' ? 'Pago' : overdue ? 'Vencido' : 'Pendente'}
                                            </span>
                                        </div>
                                        {/* Recibo para o inquilino, como na tabela do computador. */}
                                        {charge.status === 'PAID' && (
                                            <ActionIconButton kind="download" className="shrink-0" title={tituloRecibo(charge)}
                                                icon={<FileDown className="w-4 h-4" />} onClick={() => void baixarRecibo(charge)} />
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* ══ DESKTOP ══ */}
                <div className="hidden md:block space-y-6">
                <div data-tour="financeiro-resumo" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {[
                        { label: 'Próximo Vencimento', value: nextDue ? `R$ ${nextDue.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '—', sub: nextDue ? new Date(nextDue.dueDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Em dia', color: 'text-amber-600', icon: <Bell className="w-5 h-5 text-amber-500" /> },
                        { label: 'Total Pago', value: `R$ ${totalPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, sub: `${charges.filter(i => i.status === 'PAID').length} cobranças`, color: 'text-emerald-600', icon: <CheckCircle2 className="w-5 h-5 text-emerald-500" /> },
                        { label: 'Pendente', value: `R$ ${totalPending.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, sub: `${charges.filter(i => i.status !== 'PAID').length} cobranças`, color: 'text-gray-900', icon: <Clock className="w-5 h-5 text-indigo-500" /> },
                    ].map((card, i) => (
                        <div key={i} className="bg-white p-7 rounded-[10px] border border-gray-100 shadow-sm flex items-center gap-4">
                            <div className="p-3 bg-gray-50 rounded-[10px] shrink-0">{card.icon}</div>
                            <div>
                                <p className="text-xs text-gray-400 mb-1">{card.label}</p>
                                <p className={`text-2xl font-bold ${card.color} tracking-tight`}>{card.value}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{card.sub}</p>
                            </div>
                        </div>
                    ))}
                </div>

                {/* §19.3 — abas depois dos KPIs desta aba */}
                {desktopTabsBar}

                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="flex items-center justify-between px-6 py-6 border-b border-gray-50">
                        <div>
                            <h3 className="text-sm font-bold text-gray-900 tracking-tight">Cobranças do Imóvel</h3>
                            <p className="text-xs text-gray-400 mt-0.5">Aluguel, condomínio, IPTU e demais encargos</p>
                        </div>
                        {isAdmin && (
                            <button
                                onClick={() => {
                                    const desc = prompt('Descrição (ex: Aluguel Jan/2026):');
                                    const val = prompt('Valor (R$):');
                                    const date = prompt('Vencimento (AAAA-MM-DD):');
                                    if (desc && val && date) {
                                        const newCharge: PaymentInstallment = { id: Math.random().toString(36).substr(2, 9), description: desc, value: parseFloat(val), dueDate: date, status: 'PENDING' };
                                        handleUpdateCharges([...charges, newCharge]);
                                    }
                                }}
                                className="p-3 bg-blue-600 text-white rounded-[10px] hover:bg-blue-700 transition-all shadow-sm active:scale-95"
                            >
                                <Plus className="w-5 h-5" />
                            </button>
                        )}
                    </div>
                    {charges.length === 0 ? (
                        <div className="flex flex-col items-center py-12 text-center">
                            <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma cobrança cadastrada</h3>
                        </div>
                    ) : (
                        <table className="w-full text-left">
                            <thead className="bg-white border-b border-gray-100">
                                <tr className="text-xs font-bold text-gray-400">
                                    <th className="px-6 py-2.5">Descrição</th>
                                    <th className="px-6 py-2.5">Vencimento</th>
                                    <th className="px-6 py-2.5">Valor</th>
                                    <th className="px-6 py-2.5 text-center">Status</th>
                                    <th className="px-6 py-2.5 text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {charges.map(charge => {
                                    const overdue = charge.status !== 'PAID' && new Date(charge.dueDate + 'T12:00:00') < new Date();
                                    return (
                                        <tr key={charge.id} className="hover:bg-blue-50/30 transition-colors group">
                                            <td className="px-6 py-2.5">
                                                <span className="text-sm font-normal text-gray-700">{charge.description}</span>
                                            </td>
                                            <td className="px-6 py-2.5">
                                                <div className={`flex items-center gap-2 text-sm font-normal tabular-nums ${overdue ? 'text-red-500' : 'text-gray-600'}`}>
                                                    <Calendar className="w-3.5 h-3.5" />
                                                    {new Date(charge.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                                                    {overdue && <span className="text-sm font-normal text-red-500">· Vencido</span>}
                                                </div>
                                            </td>
                                            <td className="px-6 py-2.5">
                                                <span className="text-sm font-medium text-gray-800 tabular-nums">R$ {charge.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                            </td>
                                            <td className="px-6 py-2.5 text-center">
                                                <button
                                                    disabled={!isAdmin}
                                                    onClick={() => {
                                                        if (!isAdmin) return;
                                                        const next = charges.map(c => c.id === charge.id ? { ...c, status: (c.status === 'PAID' ? 'PENDING' : 'PAID') as 'PAID' | 'PENDING' } : c);
                                                        handleUpdateCharges(next);
                                                    }}
                                                    className={`text-sm font-normal transition-all ${charge.status === 'PAID' ? 'text-emerald-600' : overdue ? 'text-red-600' : 'text-amber-600'} ${isAdmin ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                                                >
                                                    {charge.status === 'PAID' ? 'Pago' : overdue ? 'Vencido' : 'Pendente'}
                                                </button>
                                            </td>
                                            {/* Recibo para TODOS (o inquilino também baixa o dele);
                                                editar/remover só a equipe. Sempre visível (§9). */}
                                            <td className="px-6 py-2.5 text-right">
                                                <div className="flex justify-end gap-1.5">
                                                    {charge.status === 'PAID' && (
                                                        <ActionIconButton kind="download" title={tituloRecibo(charge)} icon={<FileDown className="w-4 h-4" />} onClick={() => void baixarRecibo(charge)} />
                                                    )}
                                                    {isAdmin && (
                                                        <>
                                                            <ActionIconButton kind="edit" onClick={() => { const d = prompt('Descrição:', charge.description); const v = prompt('Valor:', charge.value.toString()); if (d !== null || v !== null) handleUpdateCharges(charges.map(c => c.id === charge.id ? { ...c, description: d ?? c.description, value: v ? parseFloat(v) : c.value } : c)); }} />
                                                            <ActionIconButton kind="delete" title="Remover cobrança" onClick={async () => { if (await confirm({ title: 'Remover cobrança?', variant: 'danger', confirmLabel: 'Remover' })) handleUpdateCharges(charges.filter(c => c.id !== charge.id)); }} />
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
                </div>{/* end hidden md:block */}
            </div>
        );
    };

    // ─── Financeiro: Serviços ──────────────────────────────────────────────────
    const renderFinanceiroServicos = () => {
        const finInfo = currentFinancialInfo || { totalValue: 0, paymentMethod: 'Não Definido', installments: [], transactions: [] };
        const installments = [...(finInfo.installments || []), ...(clientProfile ? globalClientInstallments : [])];
        const uniqueMap = new Map<string, PaymentInstallment>();
        installments.forEach(i => { if (i.id) uniqueMap.set(i.id, i); });
        const medicoes = Array.from(uniqueMap.values()).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

        const totalContrato  = medicoes.reduce((s, m) => s + m.value, 0);
        const totalMedido    = medicoes.filter(m => m.status === 'PAID').reduce((s, m) => s + m.value, 0);
        const pctMedido      = totalContrato > 0 ? (totalMedido / totalContrato) * 100 : 0;
        const totalAMedir    = totalContrato - totalMedido;

        const handleUpdateMedicoes = async (next: PaymentInstallment[]) => {
            const newFinInfo = { ...finInfo, installments: next, transactions: finInfo.transactions || [] };
            if (clientProfile) updateClientData({ financialInfo: newFinInfo });
            else onUpdateSettings?.({ ...settings, financialInfo: newFinInfo });
        };

        return (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">

                {/* ══ MOBILE ══ */}
                <div className="md:hidden -mx-4">
                    <div data-tour="financeiro-resumo" className="px-4 pb-2 grid grid-cols-3 gap-2 mb-2">
                        {[
                            { label: 'Contratado', value: `R$ ${totalContrato.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`, color: 'text-gray-900' },
                            { label: 'Medido', value: `R$ ${totalMedido.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`, color: 'text-emerald-600' },
                            { label: 'A Medir', value: `R$ ${totalAMedir.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`, color: 'text-amber-600' },
                        ].map((k, i) => (
                            <div key={i} className="bg-white rounded-[10px] p-3 shadow-sm border border-gray-100 text-center">
                                <p className="text-xs font-semibold text-gray-400 mb-1">{k.label}</p>
                                <p className={`text-table-body font-semibold ${k.color} tabular-nums`}>{k.value}</p>
                            </div>
                        ))}
                    </div>
                    {pctMedido > 0 && (
                        <div className="px-4 mb-3">
                            <div className="bg-white rounded-[10px] p-3 shadow-sm border border-gray-100">
                                <div className="flex justify-between text-xs font-semibold text-gray-400 mb-1.5">
                                    <span>Progresso medido</span><span>{pctMedido.toFixed(1)}%</span>
                                </div>
                                <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                                    <div className="bg-emerald-500 h-full transition-all duration-1000" style={{ width: `${pctMedido}%` }} />
                                </div>
                            </div>
                        </div>
                    )}
                    <div className="px-4 pb-6 space-y-2">
                        {medicoes.length === 0 ? (
                            <div className="flex flex-col items-center text-center py-8">
                                <div className="w-14 h-14 rounded-[10px] bg-blue-50 flex items-center justify-center text-blue-400 mb-3"><ClipboardList className="w-6 h-6" /></div>
                                <p className="text-sm font-semibold text-gray-700">Nenhuma medição</p>
                            </div>
                        ) : (
                            medicoes.map((med, idx) => (
                                <div key={med.id} className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center gap-3">
                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${med.status === 'PAID' ? 'bg-emerald-50 text-emerald-500' : 'bg-amber-50 text-amber-500'}`}>
                                        <span className="text-xs font-semibold">{idx + 1}</span>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{med.description}</p>
                                        <p className="text-xs text-gray-400 mt-0.5">{new Date(med.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}</p>
                                    </div>
                                    <div className="flex flex-col items-end shrink-0 gap-1">
                                        <span className="text-sm font-semibold text-gray-900 tabular-nums">R$ {med.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}</span>
                                        <span className={`text-xs font-semibold ${med.status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'}`}>
                                            {med.status === 'PAID' ? 'Aprovada' : 'Pendente'}
                                        </span>
                                    </div>
                                    {/* Recibo da medição paga, como na tabela do computador. */}
                                    {med.status === 'PAID' && (
                                        <ActionIconButton kind="download" className="shrink-0" title={tituloRecibo(med)}
                                            icon={<FileDown className="w-4 h-4" />} onClick={() => void baixarRecibo(med)} />
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {/* ══ DESKTOP ══ */}
                <div className="hidden md:block space-y-6">
                <div data-tour="financeiro-resumo" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {[
                        { label: 'Total Contratado', value: totalContrato, sub: finInfo.paymentMethod || '—', color: 'text-gray-900', icon: <DollarSign className="w-5 h-5 text-indigo-500" /> },
                        { label: 'Medido / Faturado', value: totalMedido, sub: `${pctMedido.toFixed(1)}% do contrato`, color: 'text-emerald-600', icon: <CheckCircle2 className="w-5 h-5 text-emerald-500" />, progress: pctMedido },
                        { label: 'A Medir', value: totalAMedir, sub: `${medicoes.filter(m => m.status !== 'PAID').length} medições pendentes`, color: 'text-amber-600', icon: <Clock className="w-5 h-5 text-amber-500" /> },
                    ].map((card, i) => (
                        <div key={i} className="bg-white p-7 rounded-[10px] border border-gray-100 shadow-sm flex items-center gap-4">
                            <div className="p-3 bg-gray-50 rounded-[10px] shrink-0">{card.icon}</div>
                            <div className="flex-1">
                                <p className="text-xs text-gray-400 mb-1">{card.label}</p>
                                <p className={`text-2xl font-bold ${card.color} tracking-tight`}>R$ {card.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{card.sub}</p>
                                {'progress' in card && (
                                    <div className="mt-2 w-full bg-gray-100 h-1.5 rounded-full overflow-hidden">
                                        <div className="bg-emerald-500 h-full transition-all duration-1000" style={{ width: `${card.progress}%` }} />
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>

                {/* §19.3 — abas depois dos KPIs desta aba */}
                {desktopTabsBar}

                <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                    <div className="flex items-center justify-between px-6 py-6 border-b border-gray-50">
                        <div>
                            <h3 className="text-sm font-bold text-gray-900 tracking-tight">Medições e Faturas</h3>
                            <p className="text-xs text-gray-400 mt-0.5">Etapas medidas, aprovadas e faturadas</p>
                        </div>
                        {isAdmin && (
                            <button
                                onClick={() => {
                                    const desc = prompt('Etapa / descrição da medição:');
                                    const val = prompt('Valor (R$):');
                                    const date = prompt('Data da medição (AAAA-MM-DD):');
                                    if (desc && val && date) {
                                        const newMed: PaymentInstallment = { id: Math.random().toString(36).substr(2, 9), description: desc, value: parseFloat(val), dueDate: date, status: 'PENDING' };
                                        handleUpdateMedicoes([...medicoes, newMed]);
                                    }
                                }}
                                className="p-3 bg-indigo-600 text-white rounded-[10px] hover:bg-indigo-700 transition-all shadow-sm active:scale-95"
                            >
                                <Plus className="w-5 h-5" />
                            </button>
                        )}
                    </div>
                    {medicoes.length === 0 ? (
                        <div className="flex flex-col items-center py-12 text-center">
                            <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma medição cadastrada</h3>
                        </div>
                    ) : (
                        <table className="w-full text-left">
                            <thead className="bg-white border-b border-gray-100">
                                <tr className="text-xs font-bold text-gray-400">
                                    <th className="px-6 py-2.5">Etapa / Medição</th>
                                    <th className="px-6 py-2.5">Data</th>
                                    <th className="px-6 py-2.5">Valor</th>
                                    <th className="px-6 py-2.5 text-center">Status</th>
                                    <th className="px-6 py-2.5 text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {medicoes.map((med, idx) => (
                                    <tr key={med.id} className="hover:bg-indigo-50/30 transition-colors group">
                                        <td className="px-6 py-2.5">
                                            <div className="flex items-center gap-3">
                                                <span className="w-6 h-6 flex items-center justify-center bg-indigo-50 text-indigo-600 rounded-lg text-xs font-semibold shrink-0">{idx + 1}</span>
                                                <span className="text-sm font-normal text-gray-700">{med.description}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-2.5">
                                            <div className="flex items-center gap-2 text-sm font-normal text-gray-600 tabular-nums">
                                                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                                                {new Date(med.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                                            </div>
                                        </td>
                                        <td className="px-6 py-2.5">
                                            <span className="text-sm font-medium text-gray-800 tabular-nums">R$ {med.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                        </td>
                                        <td className="px-6 py-2.5 text-center">
                                            <button
                                                disabled={!isAdmin}
                                                onClick={() => {
                                                    if (!isAdmin) return;
                                                    const next = medicoes.map(m => m.id === med.id ? { ...m, status: (m.status === 'PAID' ? 'PENDING' : 'PAID') as 'PAID' | 'PENDING' } : m);
                                                    handleUpdateMedicoes(next);
                                                }}
                                                className={`text-sm font-normal transition-all ${med.status === 'PAID' ? 'text-emerald-600' : 'text-amber-600'} ${isAdmin ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                                            >
                                                {med.status === 'PAID' ? 'Aprovada' : 'Pendente'}
                                            </button>
                                        </td>
                                        {/* Recibo para TODOS; editar/remover só a equipe. Sempre visível (§9). */}
                                        <td className="px-6 py-2.5 text-right">
                                            <div className="flex justify-end gap-1.5">
                                                {med.status === 'PAID' && (
                                                    <ActionIconButton kind="download" title={tituloRecibo(med)} icon={<FileDown className="w-4 h-4" />} onClick={() => void baixarRecibo(med)} />
                                                )}
                                                {isAdmin && (
                                                    <>
                                                        <ActionIconButton kind="edit" onClick={() => { const d = prompt('Descrição:', med.description); const v = prompt('Valor:', med.value.toString()); if (d !== null || v !== null) handleUpdateMedicoes(medicoes.map(m => m.id === med.id ? { ...m, description: d ?? m.description, value: v ? parseFloat(v) : m.value } : m)); }} />
                                                        <ActionIconButton kind="delete" title="Remover medição" onClick={async () => { if (await confirm({ title: 'Remover medição?', variant: 'danger', confirmLabel: 'Remover' })) handleUpdateMedicoes(medicoes.filter(m => m.id !== med.id)); }} />
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
                </div>{/* end hidden md:block */}
            </div>
        );
    };

    // Mesmo seletor Dia/Sem/Mês do Planejamento interno (ScheduleHeader.tsx), aplicado
    // à granularidade das curvas do Portal (Curva de Avanço + Curva de Desembolso).
    const renderPlanningScaleSelector = () => (
        <div className="flex bg-gray-100/80 p-0.5 rounded-lg border border-gray-200/60 shrink-0">
            {(['day', 'week', 'month'] as const).map((scale) => (
                <button
                    key={scale}
                    onClick={() => setPlanningScale(scale)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-all ${planningScale === scale ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                    {{ day: 'Dia', week: 'Sem', month: 'Mês' }[scale]}
                </button>
            ))}
        </div>
    );

    const renderObra = () => {
        const pv = planningView;
        const fmt = (d: Date | null) => d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
        const statusMap: Record<string, { label: string; textCls: string; dot: string }> = {
            concluida: { label: 'Concluída', textCls: 'text-emerald-700', dot: 'bg-emerald-500' },
            andamento: { label: 'Em andamento', textCls: 'text-indigo-700', dot: 'bg-indigo-500' },
            futura: { label: 'A iniciar', textCls: 'text-gray-500', dot: 'bg-gray-300' },
        };

        if (planningLoadedKey && !pv) {
            return (
                <>
                {desktopTabsBar}
                <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 flex flex-col items-center justify-center py-12 animate-in fade-in duration-300">
                    <HardHat className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2 text-center">Cronograma ainda não disponível</h3>
                    <p className="text-sm text-gray-500 text-center">O acompanhamento da obra aparecerá aqui assim que o planejamento for publicado.</p>
                </div>
                </>
            );
        }
        if (!pv) {
            return (
                <>
                {desktopTabsBar}
                <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 flex items-center justify-center py-12">
                    <div className="w-8 h-8 border border-indigo-600 border-t-transparent rounded-full animate-spin" />
                </div>
                </>
            );
        }

        const atraso = pv.daysRemaining !== null && pv.daysRemaining < 0;
        const onTrack = pv.onSchedule !== false;

        return (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
                {/* Cabeçalho + progresso geral */}
                <div data-tour="obra-progresso" className="bg-[#E1553C] rounded-[10px] p-6 text-white">
                    <div className="flex items-start justify-between flex-wrap gap-4">
                        <div>
                            <h3 className="text-sm font-bold tracking-tight">Acompanhe sua Obra</h3>
                            <p className="text-white/80 text-sm font-medium mt-1">Avanço físico e cronograma em tempo real.</p>
                        </div>
                        <div className={`flex items-center gap-2 text-sm font-normal ${onTrack ? 'text-emerald-200' : 'text-amber-100'}`}>
                            <div className={`w-2 h-2 rounded-full ${onTrack ? 'bg-emerald-400' : 'bg-amber-400'} animate-pulse`} />
                            {onTrack ? 'No prazo' : 'Atenção ao ritmo'}
                        </div>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8">
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">Avanço Geral</p>
                            <p className="text-2xl font-bold">{pv.progress}%</p>
                        </div>
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">Previsto p/ hoje</p>
                            <p className="text-2xl font-bold">{pv.plannedToday}%</p>
                        </div>
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">Início</p>
                            <p className="text-sm font-bold mt-1.5">{fmt(pv.start)}</p>
                        </div>
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">{atraso ? 'Atraso' : 'Entrega prevista'}</p>
                            <p className="text-sm font-bold mt-1.5">{atraso ? `${Math.abs(pv.daysRemaining!)} dias` : fmt(pv.end)}</p>
                        </div>
                    </div>
                    {/* Barra de progresso geral */}
                    <div className="mt-6">
                        <div className="h-3 bg-white/15 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-400 rounded-full transition-all duration-700" style={{ width: `${pv.progress}%` }} />
                        </div>
                    </div>
                </div>

                {/* §19.3 — abas depois dos KPIs desta aba */}
                {desktopTabsBar}

                {/* Curva S */}
                {pv.sCurve.length > 0 && (
                    <div className="bg-white rounded-[10px] p-6 md:p-6 shadow-sm border border-gray-100">
                        <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
                            <div className="flex items-center gap-3">
                                <div className="w-1.5 h-6 bg-indigo-600 rounded-full" />
                                <h3 className="text-sm font-bold text-gray-900 tracking-tight">Curva de Avanço</h3>
                            </div>
                            {renderPlanningScaleSelector()}
                        </div>
                        <ResponsiveContainer width="100%" height={260}>
                            <ComposedChart data={pv.sCurve} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} unit="%" />
                                <RechartsTooltip formatter={(v, n) => [`${v ?? 0}%`, n as string]} />
                                <Area type="monotone" dataKey="planned" name="Planejado" stroke="#6366f1" strokeWidth={2} fill="#eef2ff" />
                                <Line type="monotone" dataKey="realized" name="Realizado" stroke="#10b981" strokeWidth={3} dot={{ r: 5, fill: '#10b981' }} connectNulls={false} />
                            </ComposedChart>
                        </ResponsiveContainer>
                        <div className="flex items-center justify-center gap-6 mt-2">
                            <span className="flex items-center gap-2 text-xs font-bold text-gray-400"><span className="w-3 h-3 rounded-sm bg-indigo-200 border border-indigo-400" /> Planejado</span>
                            <span className="flex items-center gap-2 text-xs font-bold text-gray-400"><span className="w-3 h-3 rounded-full bg-emerald-500" /> Realizado (hoje)</span>
                        </div>
                    </div>
                )}

                {/* Timeline de fases */}
                <div className="bg-white rounded-[10px] p-6 md:p-6 shadow-sm border border-gray-100">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="w-1.5 h-6 bg-indigo-600 rounded-full" />
                        <h3 className="text-sm font-bold text-gray-900 tracking-tight">Etapas da Obra</h3>
                    </div>
                    {pv.phases.length === 0 ? (
                        <p className="text-sm text-gray-400 font-medium text-center py-8">As etapas aparecerão aqui quando o cronograma for detalhado.</p>
                    ) : (
                        <div className="space-y-3">
                            {pv.phases.map(ph => {
                                const st = statusMap[ph.status];
                                return (
                                    <div key={ph.id} className="p-4 rounded-[10px] border border-gray-100 hover:border-indigo-200 transition-all">
                                        <div className="flex items-center justify-between gap-3 mb-2">
                                            <div className="min-w-0">
                                                <span className="text-xs font-bold text-indigo-400">{ph.groupName}</span>
                                                <p className="text-sm font-bold text-gray-900 truncate">{ph.name}</p>
                                            </div>
                                            <span className={`shrink-0 text-sm font-normal ${st.textCls}`}>{st.label}</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                                                <div className={`h-full rounded-full ${st.dot}`} style={{ width: `${ph.progress}%` }} />
                                            </div>
                                            <span className="text-xs font-bold text-gray-400 tabular-nums w-9 text-right">{ph.progress}%</span>
                                        </div>
                                        <div className="flex items-center gap-2 text-xs font-bold text-gray-400 mt-2">
                                            <Calendar className="w-3 h-3" />
                                            {fmt(ph.start)} <span className="text-gray-300">→</span> {fmt(ph.end)}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderCronogramaFinanceiro = () => {
        const pv = planningView;

        if (planningLoadedKey && !pv?.financial) {
            return (
                <>
                {desktopTabsBar}
                <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 flex flex-col items-center justify-center py-12 animate-in fade-in duration-300">
                    <TrendingUp className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-gray-900 mb-2 text-center">Cronograma físico-financeiro ainda não disponível</h3>
                    <p className="text-sm text-gray-500 text-center">Ele aparecerá aqui assim que o planejamento com valores for publicado.</p>
                </div>
                </>
            );
        }
        if (!pv?.financial) {
            return (
                <>
                {desktopTabsBar}
                <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 flex items-center justify-center py-12">
                    <div className="w-8 h-8 border border-indigo-600 border-t-transparent rounded-full animate-spin" />
                </div>
                </>
            );
        }

        const fv = pv.financial;
        const pctRealized = fv.totalPlanned > 0 ? Math.round((fv.totalRealized / fv.totalPlanned) * 100) : 0;
        const pctToday = fv.totalPlanned > 0 ? Math.round((fv.plannedTodayValue / fv.totalPlanned) * 100) : 0;

        return (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
                <div className="bg-[#E1553C] rounded-[10px] p-6 text-white">
                    <div>
                        <h3 className="text-sm font-bold tracking-tight">Cronograma Físico-Financeiro</h3>
                        <p className="text-white/80 text-sm font-medium mt-1">Desembolso previsto × realizado ao longo do serviço.</p>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8">
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">Total Previsto</p>
                            <p className="text-xl font-bold">{fmtBRL(fv.totalPlanned)}</p>
                        </div>
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">Previsto p/ hoje</p>
                            <p className="text-xl font-bold">{fmtBRL(fv.plannedTodayValue)}</p>
                        </div>
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">Desembolsado</p>
                            <p className="text-xl font-bold">{fmtBRL(fv.totalRealized)}</p>
                        </div>
                        <div className="bg-white/10 rounded-[10px] p-4">
                            <p className="text-xs font-bold text-white/80 mb-1">% Financeiro</p>
                            <p className="text-xl font-bold">{pctRealized}%</p>
                        </div>
                    </div>
                    <div className="mt-6">
                        <div className="h-3 bg-white/15 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(pctRealized, 100)}%` }} />
                        </div>
                    </div>
                </div>

                {/* §19.3 — abas depois dos KPIs desta aba */}
                {desktopTabsBar}

                {fv.curve.length > 0 && (
                    <div className="bg-white rounded-[10px] p-6 md:p-6 shadow-sm border border-gray-100">
                        <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
                            <div className="flex items-center gap-3">
                                <div className="w-1.5 h-6 bg-indigo-600 rounded-full" />
                                <h3 className="text-sm font-bold text-gray-900 tracking-tight">Curva de Desembolso</h3>
                            </div>
                            {renderPlanningScaleSelector()}
                        </div>
                        <ResponsiveContainer width="100%" height={260}>
                            <ComposedChart data={fv.curve} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} tickFormatter={(v) => fmtBRL(v)} width={80} />
                                <RechartsTooltip formatter={(v) => fmtBRL(Number(v) || 0)} />
                                <Area type="monotone" dataKey="plannedValue" name="Planejado" stroke="#6366f1" strokeWidth={2} fill="#eef2ff" />
                                <Line type="monotone" dataKey="realizedValue" name="Realizado" stroke="#10b981" strokeWidth={3} dot={{ r: 5, fill: '#10b981' }} connectNulls={false} />
                            </ComposedChart>
                        </ResponsiveContainer>
                        <div className="flex items-center justify-center gap-6 mt-2">
                            <span className="flex items-center gap-2 text-xs font-bold text-gray-400"><span className="w-3 h-3 rounded-sm bg-indigo-200 border border-indigo-400" /> Planejado</span>
                            <span className="flex items-center gap-2 text-xs font-bold text-gray-400"><span className="w-3 h-3 rounded-full bg-emerald-500" /> Realizado (hoje)</span>
                        </div>
                    </div>
                )}

                {fv.curve.length > 0 && (
                    <div className="bg-white rounded-[10px] p-6 md:p-6 shadow-sm border border-gray-100">
                        <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
                            <div className="flex items-center gap-3">
                                <div className="w-1.5 h-6 bg-indigo-600 rounded-full" />
                                <h3 className="text-sm font-bold text-gray-900 tracking-tight">Desembolso por Período</h3>
                            </div>
                            {renderPlanningScaleSelector()}
                        </div>
                        <ResponsiveContainer width="100%" height={300}>
                            <ComposedChart data={fv.curve} margin={{ top: 24, right: 12, left: 8, bottom: 0 }} barGap={4}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
                                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} tickFormatter={(v) => fmtBRL(v)} width={80} />
                                <RechartsTooltip formatter={(v) => fmtBRL(Number(v) || 0)} />
                                <Legend wrapperStyle={{ fontSize: 11, fontWeight: 900, textTransform: '' }} />
                                <Bar dataKey="plannedPeriod" name="Planejado" fill="#818cf8" radius={[4, 4, 0, 0]}>
                                    <LabelList dataKey="plannedPeriod" position="top" formatter={(v: any) => Number(v) > 0 ? fmtBRL(Number(v)) : ''} style={{ fontSize: 9, fontWeight: 700, fill: '#6366f1' }} />
                                </Bar>
                                <Bar dataKey="realizedPeriod" name="Realizado" fill="#10b981" radius={[4, 4, 0, 0]}>
                                    <LabelList dataKey="realizedPeriod" position="top" formatter={(v: any) => Number(v) > 0 ? fmtBRL(Number(v)) : ''} style={{ fontSize: 9, fontWeight: 700, fill: '#059669' }} />
                                </Bar>
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                )}

                <div className="bg-white rounded-[10px] p-6 md:p-6 shadow-sm border border-gray-100">
                    <div className="flex items-center justify-between text-sm font-bold text-gray-500">
                        <span>Previsto acumulado p/ hoje</span>
                        <span className="text-gray-900">{pctToday}%</span>
                    </div>
                </div>
            </div>
        );
    };

    const renderJornada = () => {
        const schedule = getPhaseSchedule(settings, budget);

        return (
            <>
            {/* §19.3 — esta aba não tem faixa de KPI: as abas abrem o conteúdo */}
            {desktopTabsBar}
            <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 animate-in fade-in slide-in-from-bottom-4 duration-300">
                <div className="flex justify-between items-center mb-6">
                    <div className="flex flex-col gap-2">
                        <h3 className="text-sm font-bold text-gray-900 tracking-tight">Sua Casa, Sua História</h3>
                        <p className="text-sm text-gray-400">Cada marco é um passo mais próximo da sua nova vida.</p>
                    </div>
                    <div className="flex items-center gap-2 text-sm font-normal text-emerald-600">
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        No Prazo
                    </div>
                </div>

                <div className="relative pl-12 space-y-6 before:absolute before:left-[11px] before:top-4 before:bottom-4 before:w-0.5 before:bg-gray-100 before:rounded-full">
                    {schedule.length > 0 ? (
                        schedule.map((event, idx) => {
                            const isPast = event.endDate < new Date();
                            const isCurrent = event.startDate <= new Date() && event.endDate >= new Date();

                            return (
                                <div key={event.id} className="relative group">
                                    {/* Timeline Node */}
                                    <div className={`
                                        absolute -left-[3.05rem] top-6 w-6 h-6 rounded-full border border-white shadow-sm z-10 
                                        transition-all duration-500 group-hover:scale-125
                                        ${isCurrent ? 'bg-indigo-600 ring-4 ring-indigo-50' : isPast ? 'bg-emerald-500' : 'bg-blue-400'}
                                    `} />

                                    <div className={`
                                        p-6 rounded-[10px] border transition-all duration-500 w-full
                                        ${isCurrent
                                            ? 'bg-indigo-50/40 border-indigo-100 shadow-sm'
                                            : 'bg-white border-gray-100 hover:border-blue-200 hover:shadow-sm hover:'}
                                    `}>
                                        <div className="flex flex-col gap-1 mb-4">
                                            <span className="text-xs font-bold text-indigo-500 mb-1">{event.groupName}</span>
                                            <h4 className="text-sm font-bold text-gray-900 tracking-tight leading-tight group-hover:text-indigo-600 transition-colors">
                                                {event.name}
                                            </h4>
                                        </div>

                                        <div className="flex items-center gap-2 text-gray-500 mb-6 bg-gray-50 w-fit px-4 py-2 rounded-[10px] border border-gray-100">
                                            <Calendar className="w-4 h-4 text-gray-400" />
                                            <span className="text-sm font-bold tracking-tight">
                                                {event.startDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                                                <span className="mx-2 text-gray-300"> - </span>
                                                {event.endDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                                            </span>
                                        </div>

                                        {/* Lifestyle Insight for the phase */}
                                        <div className="mb-6 p-4 bg-indigo-50/30 rounded-[10px] border border-indigo-100/30">
                                            <div className="flex items-start gap-3">
                                                <div className="mt-1 p-1 bg-white rounded-lg text-indigo-500 shadow-sm">
                                                    <Sparkles className="w-3.5 h-3.5" />
                                                </div>
                                                <p className="text-xs font-bold text-indigo-700 leading-relaxed italic">
                                                    {event.groupName.includes('Estrutura') ? "Nesta fase, a solidez do seu futuro lar está sendo esculpida. É o corpo ganhando força!" :
                                                        event.groupName.includes('Acabamento') ? "O toque final! É hora de imaginar as cores, texturas e a sensação de cada ambiente." :
                                                            "Um marco importante para garantir que tudo saia exatamente como você sonhou."}
                                                </p>
                                            </div>
                                        </div>

                                        {(event.subPhases.length > 0 || (budget.filter(i => i.group === event.groupName && i.phase === event.name).length > 0)) && (
                                            <div className="space-y-3 pt-6 border-t border-gray-100">
                                                {budget
                                                    .filter(item => item.group === event.groupName && item.phase.includes(event.name))
                                                    .slice(0, 5) // Limit to 5 items to keep card tidy
                                                    .map((item) => (
                                                        <div key={item.id} className="flex items-center gap-3 text-xs font-bold text-gray-500 group/item">
                                                            <div className="w-2 h-2 rounded-full bg-blue-400/30 group-hover/item:bg-blue-500 transition-colors" />
                                                            <span className="tracking-tight">{item.sinapiItem.description}</span>
                                                        </div>
                                                    ))}
                                                {budget.filter(i => i.group === event.groupName && i.phase.includes(event.name)).length > 5 && (
                                                    <div className="text-xs font-bold text-gray-300 pl-5">
                                                        + {budget.filter(i => i.group === event.groupName && i.phase.includes(event.name)).length - 5} itens adicionais
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    ) : (
                        <div className="flex flex-col items-center justify-center py-12 px-6 bg-gray-50 rounded-[10px] border border-dashed border-gray-200">
                            <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2 text-center">Nenhum planejamento carregado</h3>
                            <p className="text-sm text-gray-500">Defina o cronograma na área de gestão</p>
                        </div>
                    )}
                </div>
            </div >
            </>
        );
    };

    const renderDiario = () => {
        const entries = currentDiaryEntries;
        const WeatherIcon = ({ type }: { type: string }) => {
            switch (type) {
                case 'Ensolarado': return <Sun className="w-4 h-4 text-amber-500" />;
                case 'Nublado': return <CloudSun className="w-4 h-4 text-gray-400" />;
                case 'Chuvoso': return <CloudRain className="w-4 h-4 text-blue-500" />;
                default: return <Cloud className="w-4 h-4 text-gray-400" />;
            }
        };

        const contagem = (n: number, um: string, varios: string) => n > 0 ? `${n} ${n === 1 ? um : varios}` : null;
        const resumoDoRegistro = (item: typeof entries[number]) => [
            item.temperature || null,
            contagem(item.images?.length ?? 0, 'foto', 'fotos'),
            contagem(item.videos?.length ?? 0, 'vídeo', 'vídeos'),
            contagem(item.documents?.length ?? 0, 'anexo', 'anexos'),
        ].filter(Boolean).join(' · ');

        return (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">

                {/* ══ MOBILE ══ */}
                <div className="md:hidden -mx-4">
                    {/* Sem hero (F2): o título está no cabeçalho do celular. */}
                    <div className="px-4 pb-6 space-y-2">
                        {entries.length > 0 && (
                            <p className="text-sm text-gray-500">{entries.length} registro{entries.length !== 1 ? 's' : ''} do gestor</p>
                        )}
                        {entries.length === 0 ? (
                            <div className="flex flex-col items-center text-center py-10">
                                <div className="w-16 h-16 rounded-[10px] bg-blue-50 flex items-center justify-center text-blue-400 mb-3"><BookOpen className="w-7 h-7" /></div>
                                <p className="text-sm font-semibold text-gray-700">Nenhum registro ainda</p>
                                <p className="text-xs text-gray-400 font-medium mt-1">As atualizações da obra aparecerão aqui.</p>
                            </div>
                        ) : (
                            entries.map(item => (
                                <div key={item.id} onClick={() => setSelectedEntry(item)}
                                    className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center gap-3 active:scale-[0.98] transition-transform cursor-pointer">
                                    <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center text-blue-500 shrink-0">
                                        <WeatherIcon type={item.weather} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <p className="text-sm font-semibold text-gray-900">{new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                                            {item.impediments && <span className="shrink-0 text-sm font-normal text-red-600">Impedimento</span>}
                                        </div>
                                        <p className="text-xs text-gray-400 font-medium truncate mt-0.5">{item.description}</p>
                                        {/* Mesmos dados do cartão do computador: temperatura, fotos, vídeos e anexos */}
                                        {resumoDoRegistro(item) && <p className="text-xs text-gray-500 mt-0.5 break-words">{resumoDoRegistro(item)}</p>}
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {/* §19.3 — esta aba não tem faixa de KPI: as abas abrem o conteúdo */}
                {desktopTabsBar}

                {/* ══ DESKTOP ══ */}
                <div className="hidden md:block">
                {/* Toolbar de botões §5.3 — toggle grade/lista (§5.1) à esquerda, ação primária §17 à direita.
                    O título "Histórico do Diário de Obra" saiu: o h1 da aba já diz isso. */}
                <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                        <button
                            onClick={() => setViewMode('grid')}
                            className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`}
                            title="Visualização em Grade"
                        >
                            <LayoutDashboard className="w-4 h-4" />
                        </button>
                        <button
                            onClick={() => setViewMode('list')}
                            className={`p-1.5 pointer-coarse:p-2 rounded-[6px] transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`}
                            title="Visualização em Lista"
                        >
                            <Table2 className="w-4 h-4" />
                        </button>
                    </div>
                    {isAdmin && (
                        <button className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0">
                            <Plus className="w-[15px] h-[15px]" />
                            Nova Entrada
                        </button>
                    )}
                </div>

                {entries.length === 0 ? (
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm text-center py-12">
                        <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum registro no diário</h3>
                        <p className="text-sm text-gray-500">O gestor da obra ainda não realizou postagens.</p>
                    </div>
                ) : viewMode === 'grid' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {entries.map((item) => (
                            <div
                                key={item.id}
                                onClick={() => setSelectedEntry(item)}
                                className="group relative bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 hover:border-indigo-200 transition-all hover:shadow-sm hover: cursor-pointer overflow-hidden"
                            >
                                {/* Status Indicator Bar */}
                                <div className={`absolute top-0 left-0 bottom-0 w-1.5 ${item.impediments ? 'bg-red-500' : 'bg-indigo-600'}`} />

                                <div className="flex justify-between items-start mb-4">
                                    <div className="flex flex-col">
                                        <span className="text-lg font-bold text-gray-900 tracking-tight">
                                            {new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR')}
                                        </span>
                                        <div className="flex items-center gap-1.5 mt-1">
                                            <WeatherIcon type={item.weather} />
                                            <span className="text-xs font-bold text-gray-400">{item.temperature || 'N/A'}</span>
                                        </div>
                                    </div>
                                    {item.impediments && (
                                        <span className="flex items-center gap-1 px-2 py-0.5 bg-red-50 text-red-600 rounded-lg text-[9px] font-bold border border-red-100">
                                            <AlertCircle className="w-2.5 h-2.5" />
                                            Impedimento
                                        </span>
                                    )}
                                </div>

                                <p className="text-xs text-gray-600 leading-relaxed mb-6 font-medium line-clamp-3">"{item.description}"</p>

                                <div className="space-y-3">
                                    <div className="flex flex-wrap gap-2">
                                        {(item.images || []).map((img, idx) => (
                                            <div key={idx} className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 overflow-hidden border border-gray-50">
                                                {diaryMediaUrls[img] && <img src={diaryMediaUrls[img]} alt="Obra" className="w-full h-full object-cover" />}
                                            </div>
                                        ))}
                                        {(item.videos || []).map((vid, idx) => (
                                            <div key={idx} className="w-12 h-12 rounded-lg bg-indigo-600 flex items-center justify-center text-white cursor-pointer hover:bg-indigo-700 transition-colors">
                                                <Video className="w-5 h-5" />
                                            </div>
                                        ))}
                                    </div>

                                    {(item.documents || []).length > 0 && (
                                        <div className="flex flex-wrap gap-2">
                                            {item.documents!.slice(0, 2).map((doc, idx) => (
                                                <div
                                                    key={idx}
                                                    className="flex items-center gap-2 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold border border-emerald-100"
                                                >
                                                    <Download className="w-3 h-3" />
                                                    {doc.name.split('.').pop()}
                                                </div>
                                            ))}
                                            {item.documents!.length > 2 && (
                                                <span className="text-[9px] font-bold text-gray-400">+{item.documents!.length - 2}</span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center justify-between text-xs font-bold text-indigo-600 pt-4 border-t border-gray-50 mt-4">
                                    <span>Ver detalhes completos</span>
                                    <ChevronRight className="w-3 h-3" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                        <table className="w-full text-left">
                            <thead className="bg-white border-b border-gray-100">
                                <tr className="text-xs font-bold text-gray-400">
                                    <th className="px-6 py-5">Data</th>
                                    <th className="px-6 py-5">Clima</th>
                                    <th className="px-6 py-5">Descrição</th>
                                    <th className="px-6 py-5 text-center">Mídia</th>
                                    <th className="px-6 py-5 text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {entries.map((item) => (
                                    <tr key={item.id} className="hover:bg-indigo-50/30 transition-colors group cursor-pointer" onClick={() => setSelectedEntry(item)}>
                                        <td className="px-6 py-2.5 whitespace-nowrap">
                                            <span className="text-sm font-normal text-gray-700">{new Date(item.date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                        </td>
                                        <td className="px-6 py-2.5 whitespace-nowrap">
                                            <div className="flex items-center gap-2">
                                                <WeatherIcon type={item.weather} />
                                                <span className="text-xs font-medium text-gray-500">{item.weather}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-2.5">
                                            <p className="text-xs text-gray-600 font-medium line-clamp-1 max-w-md">{item.description}</p>
                                        </td>
                                        <td className="px-6 py-2.5 text-center">
                                            <div className="flex justify-center -space-x-2">
                                                {(item.images || []).slice(0, 3).map((img, idx) => (
                                                    <div key={idx} className="w-8 h-8 rounded-full border-2 border-white bg-gray-100 overflow-hidden">
                                                        {diaryMediaUrls[img] && <img src={diaryMediaUrls[img]} alt="" className="w-full h-full object-cover" />}
                                                    </div>
                                                ))}
                                                {(item.images || []).length > 3 && (
                                                    <div className="w-8 h-8 rounded-full border-2 border-white bg-gray-200 flex items-center justify-center text-[8px] font-semibold text-gray-500">
                                                        +{(item.images || []).length - 3}
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-2.5 text-right">
                                            <button className="p-2 transition-transform group-hover:translate-x-1 text-indigo-600">
                                                <ChevronRight className="w-5 h-5" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                </div>{/* end hidden md:block */}

                {/* Entry Details Modal */}
                {selectedEntry && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm animate-in fade-in duration-300">
                        <div className="bg-white w-full max-w-4xl h-full max-h-[90vh] rounded-[10px] shadow-sm overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-gray-200">
                            {/* Modal Header */}
                            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                <div className="flex flex-col">
                                    <h2 className="text-2xl font-bold text-gray-900">Diário de Obra</h2>
                                    <div className="flex items-center gap-3 mt-1 text-sm font-bold text-gray-500">
                                        <Calendar className="w-4 h-4 text-indigo-500" />
                                        {new Date(selectedEntry.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                                        <span className="w-1 h-1 rounded-full bg-gray-300" />
                                        <WeatherIcon type={selectedEntry.weather} />
                                        <span>{selectedEntry.temperature || 'N/A'}</span>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setSelectedEntry(null)}
                                    className="p-2 bg-white text-gray-400 hover:text-gray-900 rounded-[10px] border border-gray-100 shadow-sm transition-all hover:rotate-90"
                                >
                                    <X className="w-6 h-6" />
                                </button>
                            </div>

                            {/* Modal Content */}
                            <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {/* Left Column: Description & Info */}
                                    <div className="space-y-6">
                                        <section>
                                            <h4 className="text-xs font-bold text-indigo-600 mb-3">Relato do Dia</h4>
                                            <div className="p-6 bg-indigo-50/30 border border-indigo-100 rounded-[10px]">
                                                <p className="text-gray-700 leading-relaxed whitespace-pre-wrap font-medium">
                                                    {selectedEntry.description}
                                                </p>
                                            </div>
                                        </section>

                                        {selectedEntry.impediments && (
                                            <section className="p-4 bg-red-50 border border-red-100 rounded-[10px] flex items-start gap-4">
                                                <div className="p-2 bg-red-100 text-red-600 rounded-lg">
                                                    <AlertCircle className="w-5 h-5" />
                                                </div>
                                                <div>
                                                    <h5 className="font-bold text-red-800 text-sm mb-1 tracking-tight">Impedimento Detectado</h5>
                                                    <p className="text-xs text-red-600/80 font-medium">Existem fatores impedindo o curso normal das atividades programadas para este dia.</p>
                                                </div>
                                            </section>
                                        )}

                                        <div className="grid grid-cols-1 gap-4">
                                            <div className="p-4 bg-gray-50 rounded-[10px] border border-gray-100">
                                                <div className="text-xs font-bold text-gray-400 mb-2">Mão de Obra</div>
                                                <div className="text-lg font-bold text-gray-900">
                                                    {selectedEntry.labor?.reduce((acc, l) => acc + l.quantity, 0) || 0}
                                                    <span className="text-xs font-bold text-gray-400 ml-1">Trabalhadores</span>
                                                </div>
                                            </div>
                                        </div>

                                        {selectedEntry.activities && selectedEntry.activities.length > 0 && (
                                            <section>
                                                <h4 className="text-xs font-bold text-gray-400 mb-3">Atividades Realizadas</h4>
                                                <div className="space-y-2">
                                                    {selectedEntry.activities.map((act, idx) => (
                                                        <div key={idx} className="flex items-center justify-between p-3 bg-white border border-gray-100 rounded-[10px]">
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                                                                <span className="text-xs font-bold text-gray-700">{act.description}</span>
                                                            </div>
                                                            <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">{act.evolution}%</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </section>
                                        )}
                                    </div>

                                    {/* Right Column: Media & Documents */}
                                    <div className="space-y-6">
                                        <section>
                                            <h4 className="text-xs font-bold text-gray-400 mb-4">Galeria de Mídia</h4>
                                            <div className="grid grid-cols-2 gap-3">
                                                {(selectedEntry.images || []).map((img, idx) => (
                                                    <div key={idx} className="aspect-square rounded-[10px] overflow-hidden border border-gray-100 group/img relative cursor-zoom-in">
                                                        {diaryMediaUrls[img] && <img src={diaryMediaUrls[img]} alt="Obra" className="w-full h-full object-cover transition-transform duration-500 group-hover/img:scale-110" />}
                                                        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
                                                            <Camera className="w-6 h-6 text-white" />
                                                        </div>
                                                    </div>
                                                ))}
                                                {(selectedEntry.videos || []).map((vid, idx) => (
                                                    <div key={idx} onClick={() => { const u = diaryMediaUrls[vid]; if (u) window.open(u, '_blank', 'noopener'); }} className="aspect-square rounded-[10px] bg-indigo-600 flex flex-col items-center justify-center gap-2 text-white cursor-pointer hover:bg-slate-900 transition-all group/vid">
                                                        <div className="p-3 bg-white/20 rounded-full group-hover/vid:scale-110 transition-transform">
                                                            <Video className="w-6 h-6" />
                                                        </div>
                                                        <span className="text-[9px] font-bold">VER VÍDEO</span>
                                                    </div>
                                                ))}
                                            </div>
                                            {(selectedEntry.images?.length === 0 && selectedEntry.videos?.length === 0) && (
                                                <div className="p-6 border border-dashed border-gray-50 rounded-[10px] flex flex-col items-center text-center">
                                                    <CameraIcon className="w-8 h-8 text-gray-100 mb-2" />
                                                    <span className="text-xs font-bold text-gray-300">NENHUMA MÍDIA ANEXADA</span>
                                                </div>
                                            )}
                                        </section>

                                        {selectedEntry.documents && selectedEntry.documents.length > 0 && (
                                            <section>
                                                <h4 className="text-xs font-bold text-gray-400 mb-4">Documentos Anexos</h4>
                                                <div className="space-y-3">
                                                    {selectedEntry.documents.map((doc, idx) => (
                                                        <a
                                                            key={idx}
                                                            href={diaryMediaUrls[doc.url] || '#'}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            download={doc.name}
                                                            className="flex items-center justify-between p-4 bg-gray-50 border border-gray-100 rounded-[10px] hover:bg-white hover:border-indigo-200 transition-all group/doc"
                                                        >
                                                            <div className="flex items-center gap-4">
                                                                <div className="p-2 bg-white text-indigo-600 rounded-[10px] shadow-sm group-hover/doc:bg-indigo-600 group-hover/doc:text-white transition-colors">
                                                                    <FileText className="w-5 h-5" />
                                                                </div>
                                                                <div className="flex flex-col">
                                                                    <span className="text-xs font-bold text-gray-800">{doc.name}</span>
                                                                    <span className="text-xs text-gray-400 font-extrabold">Documento • {doc.name.split('.').pop()?.toUpperCase()}</span>
                                                                </div>
                                                            </div>
                                                            <Download className="w-4 h-4 text-gray-300 group-hover/doc:text-indigo-600 transition-colors" />
                                                        </a>
                                                    ))}
                                                </div>
                                            </section>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-center">
                                <p className="text-xs font-bold text-gray-300">Visualização do Cliente • Opura Platinum</p>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    const renderDocumentos = () => {
        const displayDocs = gedDocuments;

        // Fonte do link muda conforme o acesso: portal anon (token) precisa da Edge
        // Function (bucket privado); preview autenticado do admin usa signed URL direta.
        const handleDownload = async (doc: PortalGedDocView) => {
            if (!doc.storage_path) {
                alert('Arquivo físico não encontrado no servidor.');
                return;
            }
            try {
                const url = portalToken
                    ? await clientPortalService.getGedDownloadUrl(portalToken, doc.storage_path)
                    : await documentService.generateDownloadUrl(doc.storage_path);
                window.open(url, '_blank');
                avisarAcaoDoPortal('baixou-documento');
            } catch (err: any) {
                console.error('[ClientArea] Erro ao gerar link de download:', err);
                alert(err.message || 'Erro ao baixar o documento.');
            }
        };

        // Remove o documento SÓ deste portal (unshare) — o documento em si continua
        // no GED. Só disponível no preview autenticado do admin (tem shareId).
        const handleRemoveFromPortal = async (doc: PortalGedDocView) => {
            if (!doc.shareId) return;
            if (!(await confirm({ title: 'Remover este documento do portal?', message: 'O documento continua no GED — só deixa de aparecer para o cliente.', variant: 'danger', confirmLabel: 'Remover' }))) return;
            try {
                await documentService.unsharePortalDocument(doc.shareId);
                setGedDocuments((docs) => docs.filter((d) => d.shareId !== doc.shareId));
            } catch (err: any) {
                alert(err.message || 'Erro ao remover documento do portal.');
            }
        };

        return (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">
                {/* ══ MOBILE ══ */}
                <div className="md:hidden -mx-4">
                    {/* Sem hero (F2): o título está no cabeçalho do celular. */}
                    <div data-tour="documentos-lista" className="px-4 pb-6 space-y-2">
                        {gedDocsLoading ? (
                            <div className="text-center py-10">
                                <p className="text-sm text-gray-400">Carregando...</p>
                            </div>
                        ) : displayDocs.length === 0 ? (
                            <div className="flex flex-col items-center text-center py-10">
                                <div className="w-16 h-16 rounded-[10px] bg-blue-50 flex items-center justify-center text-blue-400 mb-3"><FileText className="w-7 h-7" /></div>
                                <p className="text-sm font-semibold text-gray-700">Nenhum documento ainda</p>
                                <p className="text-xs text-gray-400 font-medium mt-1">Os arquivos compartilhados pelo gestor aparecerão aqui.</p>
                            </div>
                        ) : (
                            displayDocs.map((doc) => (
                                <div key={doc.id} className="bg-white rounded-[10px] p-4 shadow-sm border border-gray-100 flex items-center gap-3">
                                    <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center text-blue-500 shrink-0">
                                        <FileText className="w-5 h-5" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{doc.nome}</p>
                                        <span className="text-xs font-normal text-blue-600">{doc.categoria || 'Documento'}</span>
                                    </div>
                                    <ActionIconButton kind="download" className="shrink-0" onClick={() => handleDownload(doc)} />
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {/* §19.3 — esta aba não tem faixa de KPI: as abas abrem o conteúdo */}
                {desktopTabsBar}

                {/* ══ DESKTOP ══ */}
                <div data-tour="documentos-lista" className="hidden md:block bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-6">
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center gap-4">
                                <h3 className="text-sm font-bold text-gray-900 tracking-tight">Documentos do Projeto</h3>
                                <div className="flex bg-gray-100 p-1 rounded-lg">
                                    <button
                                        onClick={() => setViewMode('grid')}
                                        className={`p-1.5 pointer-coarse:p-2 rounded-md transition-all ${viewMode === 'grid'
                                            ? 'bg-white text-indigo-600 shadow-sm'
                                            : 'text-gray-400 hover:text-gray-600'
                                            }`}
                                        title="Visualização em Grade"
                                    >
                                        <LayoutDashboard className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => setViewMode('list')}
                                        className={`p-1.5 pointer-coarse:p-2 rounded-md transition-all ${viewMode === 'list'
                                            ? 'bg-white text-indigo-600 shadow-sm'
                                            : 'text-gray-400 hover:text-gray-600'
                                            }`}
                                        title="Visualização em Lista"
                                    >
                                        <Table2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                            <p className="text-sm text-gray-400">
                                Abaixo estão os documentos compartilhados pelo gestor. {isAdmin && 'Para adicionar ou editar, use Gestão de Documentos → Compartilhar.'}
                            </p>
                        </div>
                    </div>

                    {viewMode === 'grid' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                            {displayDocs.length > 0 ? (
                                displayDocs.map((doc) => (
                                    <div key={doc.id}
                                        onClick={() => handleDownload(doc)}
                                        className="group flex flex-col items-center p-6 rounded-[10px] border border-gray-50 bg-gray-50/30 hover:bg-white hover:border-indigo-100 hover:shadow-sm hover: transition-all cursor-pointer relative"
                                    >
                                        {isAdmin && doc.shareId && (
                                            <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 sem-mouse:opacity-100 transition-all z-20">
                                                <ActionIconButton
                                                    kind="delete"
                                                    icon={<X className="w-3.5 h-3.5" />}
                                                    title="Remover do portal"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleRemoveFromPortal(doc);
                                                    }}
                                                />
                                            </div>
                                        )}

                                        {/* File Icon Block */}
                                        <div className="w-24 h-24 bg-blue-50/50 rounded-[10px] flex items-center justify-center relative mb-6 group-hover:scale-110 transition-transform duration-500">
                                            <div className="p-5 bg-white rounded-[10px] shadow-sm text-blue-500">
                                                <FileText className="w-10 h-10" />
                                            </div>
                                            <div className="absolute -bottom-2 -right-2 bg-indigo-600 p-2.5 rounded-[10px] shadow-sm border border-white text-white group-hover:rotate-12 transition-transform">
                                                <Download className="w-3.5 h-3.5" />
                                            </div>
                                        </div>

                                        <div className="text-center w-full px-2">
                                            <div className="text-sm font-bold text-gray-900 tracking-tight mb-1 truncate">{doc.nome}</div>
                                            <div className="text-xs font-normal mb-2 text-gray-400 group-hover:text-blue-500 transition-colors">
                                                {doc.categoria || 'Documento'}
                                            </div>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="col-span-full flex flex-col items-center justify-center py-12 bg-gray-50 rounded-[10px] border border-dashed border-gray-100">
                                    <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                    <h3 className="text-lg font-bold text-gray-900 mb-2 text-center">
                                        {gedDocsLoading ? 'Carregando...' : 'Nenhum documento compartilhado'}
                                    </h3>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                            <table className="w-full text-left">
                                <thead className="bg-white border-b border-gray-100">
                                    <tr className="text-xs font-bold text-gray-400">
                                        <th className="px-6 py-5">Nome do Arquivo</th>
                                        <th className="px-6 py-5">Categoria</th>
                                        <th className="px-6 py-5 text-right">Ações</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {displayDocs.length > 0 ? (
                                        displayDocs.map((doc) => (
                                            <tr key={doc.id} className="hover:bg-indigo-50/30 transition-colors group">
                                                <td className="px-6 py-2.5">
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-10 h-10 bg-indigo-50 rounded-[10px] flex items-center justify-center text-indigo-600">
                                                            <FileText className="w-5 h-5" />
                                                        </div>
                                                        <span className="text-sm font-normal text-gray-900">{doc.nome}</span>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-2.5">
                                                    <span className="text-sm font-normal text-indigo-600">
                                                        {doc.categoria || 'Documento'}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-2.5 text-right">
                                                    <div className="flex justify-end gap-1.5">
                                                        <ActionIconButton kind="download" onClick={() => handleDownload(doc)} />
                                                        {isAdmin && doc.shareId && (
                                                            <ActionIconButton
                                                                kind="delete"
                                                                icon={<X className="w-4 h-4" />}
                                                                title="Remover do portal"
                                                                onClick={() => handleRemoveFromPortal(doc)}
                                                            />
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td colSpan={3} className="py-10 text-center">
                                                <p className="text-xs text-gray-400">
                                                    {gedDocsLoading ? 'Carregando...' : 'Nenhum documento compartilhado'}
                                                </p>
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    // ─── Mobile Home (Tela 1) ────────────────────────────────────────────────────
    const renderMobileHome = () => {
        const finInfo = currentFinancialInfo;
        const allInsts = [
            ...(finInfo?.installments || []),
            ...globalClientInstallments,
        ];
        const uniqueInsts = Array.from(new Map(allInsts.filter(i => i.id).map(i => [i.id, i])).values());
        const totalPaid = uniqueInsts.filter(i => i.status === 'PAID').reduce((s, i) => s + i.value, 0);
        const totalValue = uniqueInsts.reduce((s, i) => s + i.value, 0) || finInfo?.totalValue || 0;
        const balanceRemaining = Math.max(0, totalValue - totalPaid);
        const paidPct = totalValue > 0 ? Math.round((totalPaid / totalValue) * 100) : 0;

        const daysLeft = settings.schedule?.endDate
            ? Math.max(0, Math.ceil((new Date(settings.schedule.endDate).getTime() - Date.now()) / 86400000))
            : null;
        const totalDays = settings.schedule?.startDate && settings.schedule?.endDate
            ? Math.max(1, Math.ceil((new Date(settings.schedule.endDate).getTime() - new Date(settings.schedule.startDate).getTime()) / 86400000))
            : null;
        const daysPct = (daysLeft !== null && totalDays !== null)
            ? Math.round(((totalDays - daysLeft) / totalDays) * 100)
            : null;

        const recentInsts = [...uniqueInsts]
            .sort((a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime())
            .slice(0, 4);

        // quick action tabs — usa `tabs` (já filtrado por enabledTabIds) excluindo dashboard
        const quickTabs = tabs.filter(t => t.id !== 'dashboard').slice(0, 4);

        // Mesma condição do Início do computador (renderDashboard): sem orçamento, sem estes blocos.
        const temOrcamento = !!settings.id && budget.length > 0;

        return (
            <div className="space-y-0 -mx-4">
                {/* ── Gradient Hero ── */}
                <div data-tour="dashboard-resumo" className="mx-4 bg-white rounded-[10px] border border-gray-100 p-4">

                    {/* Balance card flutuante */}
                    <div className="mt-5 bg-gray-50 rounded-[10px] p-4 border border-gray-100">
                        <div className="grid grid-cols-2 gap-3 mb-3">
                            <div>
                                <p className="text-xs font-semibold text-gray-500 mb-1">Total Pago</p>
                                <p className="text-lg font-semibold text-gray-900">
                                    R$ {totalPaid.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
                                </p>
                            </div>
                            <div className="border-l border-gray-100 pl-3">
                                <p className="text-xs font-semibold text-gray-500 mb-1">Saldo Restante</p>
                                <p className="text-lg font-semibold text-gray-900">
                                    R$ {balanceRemaining.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
                                </p>
                            </div>
                        </div>
                        {enabledTabIds.includes('financeiro') && (
                        <button
                            onClick={() => setActiveTab('financeiro')}
                            className="w-full py-2.5 bg-[#FDEDE8] text-[#C24428] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 active:scale-95 transition-all"
                        >
                            <Wallet className="w-3.5 h-3.5" />
                            Ver Financeiro
                            <ArrowRight className="w-3 h-3" />
                        </button>
                        )}
                    </div>
                </div>

                {/* ── Cards sobrepostos ao gradiente ── */}
                <div className="px-4 mt-4 space-y-4">
                    {/* Card de progresso da obra */}
                    <div className="bg-white rounded-[10px] p-5 shadow-lg border border-gray-100">
                        <div className="flex items-start justify-between mb-4">
                            <div>
                                <p className="text-xs font-semibold text-gray-400">Progresso da Obra</p>
                                <p className="text-sm font-semibold text-gray-900 mt-0.5 max-w-[160px] truncate">
                                    {settings.obraPhase || 'Em andamento'}
                                </p>
                            </div>
                            {daysLeft !== null && (
                                <div className="text-right bg-indigo-50 rounded-xl px-3 py-1.5 border border-indigo-100">
                                    <p className="text-base font-semibold text-indigo-600">{daysLeft}</p>
                                    <p className="text-xs font-semibold text-indigo-400">dias</p>
                                </div>
                            )}
                        </div>

                        <div className="flex items-center gap-4">
                            {/* Donut */}
                            <div className="relative shrink-0" style={{ width: 110, height: 110 }}>
                                <ResponsiveContainer width={110} height={110}>
                                    <PieChart>
                                        <Pie
                                            data={[
                                                { value: calculatedProgress },
                                                { value: Math.max(0, 100 - calculatedProgress) },
                                            ]}
                                            cx={50} cy={50}
                                            innerRadius={35} outerRadius={50}
                                            startAngle={90} endAngle={-270}
                                            dataKey="value"
                                            strokeWidth={0}
                                        >
                                            <Cell fill="#6366f1" />
                                            <Cell fill="#e0e7ff" />
                                        </Pie>
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                    <span className="text-xl font-semibold text-indigo-600 leading-none">{calculatedProgress}%</span>
                                    <span className="text-xs font-semibold text-gray-400 mt-0.5">obra</span>
                                </div>
                            </div>

                            {/* Barras de sub-métricas */}
                            <div className="flex-1 space-y-3">
                                {daysPct !== null && (
                                    <div>
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="text-xs font-semibold text-gray-400">Prazo</span>
                                            <span className="text-xs font-semibold text-indigo-500">{daysPct}%</span>
                                        </div>
                                        <div className="w-full bg-indigo-50 rounded-full h-1.5">
                                            <div className="bg-indigo-400 h-1.5 rounded-full" style={{ width: `${daysPct}%` }} />
                                        </div>
                                    </div>
                                )}
                                <div>
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-xs font-semibold text-gray-400">Financeiro</span>
                                        <span className="text-xs font-semibold text-emerald-500">{paidPct}%</span>
                                    </div>
                                    <div className="w-full bg-emerald-50 rounded-full h-1.5">
                                        <div className="bg-emerald-400 h-1.5 rounded-full" style={{ width: `${paidPct}%` }} />
                                    </div>
                                </div>
                                {plannedProgress > 0 && (
                                    <div>
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="text-xs font-semibold text-gray-400">Planejado</span>
                                            <span className="text-xs font-semibold text-blue-400">{plannedProgress}%</span>
                                        </div>
                                        <div className="w-full bg-blue-50 rounded-full h-1.5">
                                            <div className="bg-blue-300 h-1.5 rounded-full" style={{ width: `${plannedProgress}%` }} />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                        {temOrcamento && (
                            <div className="border-t border-gray-50 mt-4 pt-3 flex items-center justify-between gap-3">
                                <span className="text-xs font-semibold text-gray-400">Total orçado</span>
                                <span className="text-sm font-semibold text-gray-900 tabular-nums">R$ {totalBudget.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                            </div>
                        )}
                    </div>

                    {/* ── Quick Actions ── */}
                    <div className="grid grid-cols-4 gap-2">
                        {quickTabs.map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                                className="flex flex-col items-center gap-2 py-3 px-2 bg-white rounded-[10px] shadow-sm border border-gray-100 active:scale-95 transition-all"
                            >
                                <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600">
                                    {tab.icon}
                                </div>
                                <span className="text-xs font-semibold text-gray-500 text-center leading-tight line-clamp-1">
                                    {ROTULO_CURTO_CLIENTE[tab.id]}
                                </span>
                            </button>
                        ))}
                    </div>

                    {/* Mesmos blocos do Início do computador (mesma condição: só com orçamento) */}
                    {temOrcamento && renderDistribuicaoCustos()}
                    {temOrcamento && renderProximosEventos()}

                    {/* ── Atividade Recente ── */}
                    {recentInsts.length > 0 && (
                        <div className="bg-white rounded-[10px] shadow-sm border border-gray-100 overflow-hidden mb-4">
                            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-50">
                                <p className="text-sm font-semibold text-gray-900">Atividade Recente</p>
                                <button
                                    onClick={() => setActiveTab('financeiro')}
                                    className="flex items-center gap-1 text-xs font-semibold text-indigo-500"
                                >
                                    Ver tudo <ArrowRight className="w-3 h-3" />
                                </button>
                            </div>
                            <div className="divide-y divide-gray-50">
                                {recentInsts.map(inst => {
                                    const isPaid = inst.status === 'PAID';
                                    const isOverdue = !isPaid && new Date(inst.dueDate + 'T12:00:00') < new Date();
                                    return (
                                        <div key={inst.id} className="flex items-center gap-3 px-5 py-3.5">
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isPaid ? 'bg-emerald-50' : isOverdue ? 'bg-red-50' : 'bg-amber-50'}`}>
                                                <DollarSign className={`w-4 h-4 ${isPaid ? 'text-emerald-500' : isOverdue ? 'text-red-400' : 'text-amber-400'}`} />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-semibold text-gray-900 truncate">{inst.description}</p>
                                                <p className="text-xs text-gray-400 font-bold mt-0.5">
                                                    {new Date(inst.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                                                </p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-sm font-semibold text-gray-900">
                                                    R$ {inst.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
                                                </p>
                                                <span className={`text-sm font-normal ${isPaid ? 'text-emerald-600' : isOverdue ? 'text-red-500' : 'text-amber-600'}`}>
                                                    {isPaid ? 'Pago' : isOverdue ? 'Vencido' : 'Pendente'}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    // ─── Mobile Financeiro (Tela 2 + 3) ─────────────────────────────────────────
    const renderMobileFinanceiro = () => {
        const finInfo = currentFinancialInfo;
        const allInsts = Array.from(
            new Map([...(finInfo?.installments || []), ...globalClientInstallments]
                .filter(i => i.id).map(i => [i.id, i])).values()
        );
        const totalPaid = allInsts.filter(i => i.status === 'PAID').reduce((s, i) => s + i.value, 0);
        const totalValue = allInsts.reduce((s, i) => s + i.value, 0) || finInfo?.totalValue || 0;
        const paidPct = totalValue > 0 ? Math.round((totalPaid / totalValue) * 100) : 0;
        const pendingInsts = allInsts.filter(i => i.status !== 'PAID');
        const paidInsts = allInsts.filter(i => i.status === 'PAID');

        // Monta série mensal para o gráfico de área
        const monthlyMap: Record<string, { mes: string; pago: number; total: number }> = {};
        allInsts.forEach(inst => {
            const d = new Date(inst.dueDate + 'T12:00:00');
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const label = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '').toUpperCase();
            if (!monthlyMap[key]) monthlyMap[key] = { mes: label, pago: 0, total: 0 };
            monthlyMap[key].total += inst.value;
            if (inst.status === 'PAID') monthlyMap[key].pago += inst.value;
        });
        const chartData = Object.entries(monthlyMap)
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-6)
            .map(([, v]) => v);

        return (
            <div className="-mx-4 space-y-0">
                {/* ── Header com donut grande ── */}
                <div data-tour="financeiro-resumo" className="mx-4 bg-white rounded-[10px] border border-gray-100 p-4">

                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-gray-500">Valor Total</p>
                            <p className="text-3xl font-semibold text-gray-900 mt-1">
                                R$ {totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
                            </p>
                            {finInfo?.paymentMethod && (
                                <p className="text-xs text-gray-500 font-bold mt-1">{finInfo.paymentMethod}</p>
                            )}
                        </div>
                        {/* Donut grande */}
                        <div className="relative" style={{ width: 110, height: 110 }}>
                            <ResponsiveContainer width={110} height={110}>
                                <PieChart>
                                    <Pie
                                        data={[
                                            { value: paidPct },
                                            { value: Math.max(0, 100 - paidPct) },
                                        ]}
                                        cx={50} cy={50}
                                        innerRadius={36} outerRadius={52}
                                        startAngle={90} endAngle={-270}
                                        dataKey="value"
                                        strokeWidth={0}
                                    >
                                        <Cell fill="#E1553C" />
                                        <Cell fill="#FDEDE8" />
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                                <span className="text-2xl font-semibold text-gray-900 leading-none">{paidPct}%</span>
                                <span className="text-xs font-semibold text-gray-500 mt-0.5">pago</span>
                            </div>
                        </div>
                    </div>

                    {/* Sub-métricas */}
                    <div className="grid grid-cols-2 gap-3 mt-5">
                        <div className="bg-gray-50 rounded-[10px] p-3 border border-gray-100">
                            <div className="flex items-center gap-2 mb-2">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                                <p className="text-xs font-semibold text-gray-500">Parcelas Pagas</p>
                            </div>
                            <p className="text-lg font-semibold text-gray-900">{paidInsts.length}</p>
                            <div className="mt-2 w-full bg-gray-50 rounded-full h-1.5">
                                <div className="bg-emerald-300 h-1.5 rounded-full" style={{ width: `${allInsts.length > 0 ? (paidInsts.length / allInsts.length) * 100 : 0}%` }} />
                            </div>
                            <p className="text-xs text-gray-500 font-bold mt-1">{paidInsts.length}/{allInsts.length} total</p>
                        </div>
                        <div className="bg-gray-50 rounded-[10px] p-3 border border-gray-100">
                            <div className="flex items-center gap-2 mb-2">
                                <Clock className="w-3.5 h-3.5 text-amber-300" />
                                <p className="text-xs font-semibold text-gray-500">Pendentes</p>
                            </div>
                            <p className="text-lg font-semibold text-gray-900">{pendingInsts.length}</p>
                            <div className="mt-2 w-full bg-gray-50 rounded-full h-1.5">
                                <div className="bg-amber-300 h-1.5 rounded-full" style={{ width: `${allInsts.length > 0 ? (pendingInsts.length / allInsts.length) * 100 : 0}%` }} />
                            </div>
                            <p className="text-xs text-gray-500 font-bold mt-1">
                                R$ {(totalValue - totalPaid).toLocaleString('pt-BR', { minimumFractionDigits: 0 })} restante
                            </p>
                        </div>
                    </div>
                </div>

                {/* ── Tabs Detalhe / Histórico ── */}
                <div className="mt-4 mx-4">
                    <div className="bg-white rounded-[10px] shadow-lg border border-gray-100 overflow-hidden">
                        <div className="flex border-b border-gray-100">
                            {(['detalhe', 'historico'] as const).map(t => (
                                <button
                                    key={t}
                                    onClick={() => setMobileFinTab(t)}
                                    className={`flex-1 py-3.5 text-xs font-semibold transition-all ${mobileFinTab === t ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-400'}`}
                                >
                                    {t === 'detalhe' ? 'Parcelas' : 'Histórico'}
                                </button>
                            ))}
                        </div>

                        {mobileFinTab === 'detalhe' && (
                            <div className="divide-y divide-gray-50 max-h-[55vh] overflow-y-auto">
                                {allInsts.length === 0 ? (
                                    <div className="flex flex-col items-center py-12 text-gray-300">
                                        <DollarSign className="w-10 h-10 mb-3" />
                                        <p className="text-xs font-semibold">Nenhuma parcela</p>
                                    </div>
                                ) : [...allInsts].sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()).map(inst => {
                                    const isPaid = inst.status === 'PAID';
                                    const isOverdue = !isPaid && new Date(inst.dueDate + 'T12:00:00') < new Date();
                                    return (
                                        <div key={inst.id} className="flex items-center gap-3 px-5 py-4">
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isPaid ? 'bg-emerald-50' : isOverdue ? 'bg-red-50' : 'bg-amber-50'}`}>
                                                <DollarSign className={`w-4 h-4 ${isPaid ? 'text-emerald-500' : isOverdue ? 'text-red-400' : 'text-amber-400'}`} />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs font-semibold text-gray-900 truncate">{inst.description}</p>
                                                <p className="text-xs text-gray-400 font-bold mt-0.5">
                                                    Venc. {new Date(inst.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                                                </p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-sm font-semibold text-gray-900">
                                                    R$ {inst.value.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}
                                                </p>
                                                <span className={`inline-block mt-0.5 text-sm font-normal ${isPaid ? 'text-emerald-600' : isOverdue ? 'text-red-500' : 'text-amber-600'}`}>
                                                    {isPaid ? 'Pago' : isOverdue ? 'Vencido' : 'Pendente'}
                                                </span>
                                            </div>
                                            {/* Os mesmos botões da lista do computador: comprovante
                                                anexado e recibo da parcela paga (§9.2). */}
                                            {(inst.receiptUrl || isPaid) && (
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {inst.receiptUrl && (
                                                        <ActionIconButton kind="view" title="Ver comprovante anexado"
                                                            icon={<FileText className="w-4 h-4" />}
                                                            onClick={() => window.open(inst.receiptUrl, '_blank')} />
                                                    )}
                                                    {isPaid && (
                                                        <ActionIconButton kind="download" title={tituloRecibo(inst)}
                                                            icon={<FileDown className="w-4 h-4" />}
                                                            onClick={() => void baixarRecibo(inst)} />
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {mobileFinTab === 'historico' && (
                            <div className="p-5">
                                {chartData.length < 2 ? (
                                    <div className="flex flex-col items-center py-12 text-gray-300">
                                        <TrendingUp className="w-10 h-10 mb-3" />
                                        <p className="text-xs font-semibold">Histórico insuficiente</p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-center justify-between mb-4">
                                            <p className="text-xs font-semibold text-gray-900">Pagamentos por Mês</p>
                                            <span className="text-xs font-semibold text-gray-400">Últimos 6 meses</span>
                                        </div>
                                        <ResponsiveContainer width="100%" height={160}>
                                            <AreaChart data={chartData} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
                                                <defs>
                                                    <linearGradient id="gradPago" x1="0" y1="0" x2="0" y2="1">
                                                        <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                                                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                                                    </linearGradient>
                                                </defs>
                                                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                                <XAxis dataKey="mes" tick={{ fontSize: 9, fontWeight: 700, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                                                <YAxis hide />
                                                <RechartsTooltip
                                                    formatter={(v: unknown) => [`R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`, 'Pago']}
                                                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)', fontSize: '11px', fontWeight: 700 }}
                                                />
                                                <Area type="monotone" dataKey="pago" stroke="#6366f1" strokeWidth={2} fill="url(#gradPago)" dot={{ fill: '#6366f1', strokeWidth: 0, r: 3 }} activeDot={{ r: 5 }} />
                                            </AreaChart>
                                        </ResponsiveContainer>

                                        {/* Legenda / sumário */}
                                        <div className="grid grid-cols-3 gap-3 mt-5">
                                            {[
                                                { label: 'Total Pago', value: `R$ ${totalPaid.toLocaleString('pt-BR', { minimumFractionDigits: 0 })}`, color: 'text-indigo-600' },
                                                { label: 'Pagas', value: `${paidInsts.length} parcelas`, color: 'text-emerald-600' },
                                                { label: 'Pendentes', value: `${pendingInsts.length} parcelas`, color: 'text-amber-500' },
                                            ].map(item => (
                                                <div key={item.label} className="bg-gray-50 rounded-xl p-3 text-center">
                                                    <p className={`text-sm font-semibold ${item.color}`}>{item.value}</p>
                                                    <p className="text-xs font-semibold text-gray-400 mt-1">{item.label}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    // Ids e ordem: CLIENT_PORTAL_TAB_IDS (fonte única, a ajuda do portal usa a
    // mesma lista). O `Record` obriga a aba nova a ter rótulo e ícone aqui.
    const TAB_UI: Record<ClientPortalTabId, { label: string; icon: React.ReactNode }> = {
        dashboard: { label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
        jornada: { label: 'Minha Jornada', icon: <Calendar className="w-4 h-4" /> },
        // A ficha do imóvel comprado/alugado. Nos presets de Vendas e Locação
        // (`utils/clientCategory.ts`): todo cliente dessas categorias tem, por
        // definição, um imóvel negociado — ao contrário de "Condomínio" abaixo.
        unidade: { label: 'Dados da Unidade', icon: <Home className="w-4 h-4" /> },
        obra: { label: ehServicos(clientProfile?.category) ? 'Andamento do Serviço' : 'Obra', icon: <HardHat className="w-4 h-4" /> },
        'cronograma-ff': { label: 'Cronograma Físico-Financeiro', icon: <TrendingUp className="w-4 h-4" /> },
        visual: { label: 'Visual', icon: <Camera className="w-4 h-4" /> },
        personalizacao: { label: 'Personalização', icon: <Palette className="w-4 h-4" /> },
        diario: { label: 'Diário de Obra', icon: <BookOpen className="w-4 h-4" /> },
        documentos: { label: 'Documentos', icon: <FileText className="w-4 h-4" /> },
        contratos: { label: 'Contratos', icon: <FileText className="w-4 h-4" /> },
        financeiro: { label: 'Financeiro', icon: <DollarSign className="w-4 h-4" /> },
        suporte: { label: 'Suporte', icon: <ShieldCheck className="w-4 h-4" /> },
        manutencao: { label: 'Manutenção', icon: <Wrench className="w-4 h-4" /> },
        // Fora de CATEGORY_TAB_PRESETS de propósito: a decisão (01/09) foi
        // habilitar à mão, cliente a cliente. Pôr no preset de Locação seria
        // torná-la automática pela porta dos fundos.
        condominio: { label: 'Condomínio', icon: <Building2 className="w-4 h-4" /> },
    };
    const ALL_TABS = CLIENT_PORTAL_TAB_IDS.map(id => ({ id, ...TAB_UI[id] }));

    const clientCategory = clientProfile?.category ?? '';
    // Locação e Serviços têm faixa de boas-vindas própria no dashboard, que já
    // carrega avatar/nome/categoria e as ações do topo — o cabeçalho branco seria
    // um segundo card com a mesma informação, logo abaixo.
    // Desde 22/09/2026 a faixa colorida só existe no MOBILE desses dashboards; no
    // desktop o título §20 vale para todas as abas (mesmo desenho do Portal do
    // Fornecedor). Mantido como constante (false) para o comentário e as
    // condições abaixo continuarem legíveis.
    const heroSubstituiCabecalho = false;
    // No mobile a faixa colorida desses dashboards ainda traz a saudação — o
    // título §20 fica só no desktop para não repetir "Olá, Nome" duas vezes.
    const tituloSoDesktop = activeTab === 'dashboard' && (ehLocacao(clientCategory) || ehServicos(clientCategory));
    // Título único por aba (guia §19.1/§20) — o mesmo desenho do Portal do
    // Fornecedor (`SupplierDashboard.TAB_META`): h1 + subtítulo trocam com a aba,
    // e o conteúdo da aba não repete o título.
    const primeiroNome = clientProfile?.nickname?.trim() || clientProfile?.name?.split(' ')[0];
    // `Partial` porque o tipo ainda carrega 'clientes' (id legado, sem aba em ALL_TABS).
    const TAB_META: Partial<Record<ClientAreaTabId, { title: string; subtitle: string }>> = {
        dashboard: {
            title: primeiroNome ? `Olá, ${primeiroNome}` : 'Área do Cliente',
            subtitle: rotuloDaCategoria(clientCategory) ?? 'Bem-vindo à sua área exclusiva',
        },
        jornada: { title: 'Minha Jornada', subtitle: 'As etapas da sua compra, do contrato à entrega das chaves.' },
        unidade: { title: 'Dados da Unidade', subtitle: 'A ficha do imóvel negociado.' },
        obra: ehServicos(clientCategory)
            ? { title: 'Andamento do Serviço', subtitle: 'Acompanhe a execução do serviço contratado.' }
            : { title: 'Obra', subtitle: 'Acompanhe o avanço físico da obra.' },
        'cronograma-ff': { title: 'Cronograma Físico-Financeiro', subtitle: 'Avanço físico e desembolso previsto por período.' },
        visual: { title: 'Visual', subtitle: 'Fotos em alta resolução e câmeras ao vivo do canteiro.' },
        personalizacao: { title: 'Personalização', subtitle: 'Escolha os acabamentos da sua unidade.' },
        diario: { title: 'Diário de Obra', subtitle: 'Os registros diários do canteiro.' },
        documentos: { title: 'Documentos', subtitle: 'Arquivos compartilhados pela incorporadora.' },
        contratos: { title: 'Contratos', subtitle: 'Seus contratos e o status de assinatura.' },
        financeiro: { title: 'Financeiro', subtitle: 'Parcelas, pagamentos e recibos.' },
        suporte: { title: 'Suporte', subtitle: 'Fale com a incorporadora.' },
        manutencao: { title: 'Manutenção', subtitle: 'Chamados de assistência técnica.' },
        condominio: { title: 'Condomínio', subtitle: 'Unidades, avisos, assembleias, documentos, rateio, manutenção e equipamentos do prédio.' },
    };
    const tabMeta = TAB_META[activeTab] ?? TAB_META.dashboard!;
    // `utils/clientCategory.ts` — o mapa literal que vivia aqui ignorava
    // qualquer categoria nova, e o cliente caía em ALL_TABS: Diário de Obra e
    // Personalização num portal de locatário.
    const categoryPreset = presetDeAbas(clientCategory);

    // Fonte de verdade da visibilidade das abas, em ordem de precedência:
    //   1. clients.portal_tabs (canônico — via link do cliente vem em clientProfile.portalTabs)
    //   2. legado: clientPortalTabs no projeto OBRA vinculado / settings do link
    //   3. preset por categoria / todas as abas
    // (1) elimina a dependência de existir projeto OBRA com settings.clientId.
    const legacyTabSettings = (isAdmin && linkedClientProject) ? linkedClientProject.settings : settings;
    const legacyTabs = legacyTabSettings.clientPortalTabs && legacyTabSettings.clientPortalTabs.length > 0
        ? legacyTabSettings.clientPortalTabs
        : undefined;

    const enabledTabIds = (clientPortalTabs && clientPortalTabs.length > 0)
        ? clientPortalTabs
        : (legacyTabs ?? categoryPreset ?? ALL_TABS.map((t): string => t.id));

    // Ajuda/tour: as subseções do Condomínio são seções próprias.
    const chaveAbas = enabledTabIds.join(',');
    // Compra/locação agrupadas quando o cliente também é condômino: senão Financeiro e
    // Manutenção aparecem duas vezes (as do negócio soltas, as do prédio no Condomínio).
    const grupoNegocio = React.useMemo(() => grupoDoNegocio(clientProfile?.category, enabledTabIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
        [clientProfile?.category, chaveAbas]);
    const abaNoGrupoNegocio = (id: string) => !!grupoNegocio && (grupoNegocio.abas as string[]).includes(id);
    React.useEffect(() => { if (abaNoGrupoNegocio(activeTab)) { setNegocioAberto(true); setUltimaDoNegocio(activeTab); } },
    // eslint-disable-next-line react-hooks/exhaustive-deps
        [activeTab, grupoNegocio]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const secoesDaAjuda = React.useMemo(() => secoesLiberadas(enabledTabIds), [chaveAbas]);

    // Aba fora das liberadas (a inicial é `dashboard`, ou um link pediu outra): vai
    // para a primeira liberada — ver `abaVisivelDoPortal`.
    React.useEffect(() => {
        const visivel = abaVisivelDoPortal(activeTab, enabledTabIds, isAdmin);
        if (visivel !== activeTab) setActiveTab(visivel as ClientAreaTabId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, chaveAbas, isAdmin]);

    // tabs visíveis para o cliente (mobile + client desktop)
    const tabs = ALL_TABS.filter(t => enabledTabIds.includes(t.id));
    // admin vê todas no desktop para poder configurar; cliente vê só as habilitadas
    const desktopNavTabs = isAdmin ? ALL_TABS : tabs;
    // Itens do CELULAR (barra + "Mais"): as abas, com o grupo do negócio como UM
    // item — o mesmo desenho do menu lateral do computador.
    const itensDoCelular = abasDoCelularCliente(tabs.map(t => t.id), grupoNegocio?.abas ?? []);
    const itemAtivo = (id: ItemDoCelularCliente) =>
        id === GRUPO_NEGOCIO ? abaNoGrupoNegocio(activeTab) : activeTab === id;
    const abrirItem = (id: ItemDoCelularCliente) => setActiveTab((id !== GRUPO_NEGOCIO ? id
        : ultimaDoNegocio && abaNoGrupoNegocio(ultimaDoNegocio) ? ultimaDoNegocio
        : grupoNegocio!.abas[0]) as ClientAreaTabId);
    const iconeDoItem = (id: ItemDoCelularCliente) =>
        id === GRUPO_NEGOCIO ? <KeyRound className="w-4 h-4" /> : TAB_UI[id].icon;
    const rotuloDoItem = (id: ItemDoCelularCliente, curto: boolean) =>
        id === GRUPO_NEGOCIO ? grupoNegocio!.rotulo : curto ? ROTULO_CURTO_CLIENTE[id] : TAB_UI[id].label;
    // Modo link público (portalToken) — só nele renderizamos a casca própria do
    // portal (banner + header + sidebar), espelhando o Portal do Corretor (isStandalone).
    // No app autenticado a navegação já vem do Layout global — não duplicar.
    const isStandalone = !!portalToken;
    // Casca de app no CELULAR (cabeçalho + barra inferior sem a Ajuda no "Mais"):
    // o link do cliente e a prévia do gestor, que precisa mostrar exatamente o que o
    // cliente vê (plano 2026-11-29-portal-cliente-celular, F1.2/F3.1). O gestor
    // dentro do app já tem a barra superior do Layout.
    const cascaCelular = isStandalone || previaDoGestor;
    const clientDisplayName = clientProfile?.name || settings.name || 'Cliente';
    /** Apelido cadastrado em Meus Clientes; vazio, o primeiro nome. É a saudação
     *  do portal — pedido do usuário em 23/09/2026, porque "Área do Cliente" ao
     *  lado do badge "PORTAL DO CLIENTE" dizia a mesma coisa duas vezes. */
    const apelidoCliente = clientProfile?.nickname?.trim() || clientProfile?.name?.split(' ')[0] || '';

    // §19.3/§19.4 — `chromeSlot`: a barra de abas é montada UMA vez aqui e
    // renderizada DENTRO de cada aba, na posição que a anatomia pede
    // (título → KPIs → abas). Antes ela era desenhada no topo do portal, o que
    // colocava as abas antes dos KPIs de toda aba que tem KPI próprio.
    // Abas sem faixa de KPI recebem o slot no início do próprio conteúdo.
    // Só desktop: no mobile a navegação é a barra inferior fixa.
    const desktopTabsBar = (
        <div className={`${isStandalone ? 'hidden' : 'hidden md:flex'} flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3`}>
            {/* `menu` do tour no app logado (sem a casca do link, o menu do
                portal é esta barra) */}
            <div role="tablist" onKeyDown={moverEntreAbas} data-tour="menu" className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                {desktopNavTabs.map(tab => {
                    const isVisible = enabledTabIds.includes(tab.id);
                    return (
                        <button type="button" role="tab" aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1}
                            key={tab.id}
                            data-tour={`aba-${tab.id}`}
                            onClick={() => setActiveTab(tab.id as typeof activeTab)}
                            title={isAdmin && !isVisible ? 'Oculta para o cliente' : undefined}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 
                                flex items-center gap-1.5 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all
                                ${activeTab === tab.id
                                    ? 'bg-white text-blue-600 shadow-sm'
                                    : isAdmin && !isVisible
                                        ? 'text-gray-300 border border-dashed border-gray-200'
                                        : 'text-gray-700 hover:text-gray-900'
                                }
                            `}
                        >
                            {tab.icon}
                            {tab.label}
                            {isAdmin && !isVisible && <EyeOff className="w-3 h-3 ml-0.5 opacity-60" />}
                        </button>
                    );
                })}
            </div>
        </div>
    );

    // O selo de Avisos mora no MENU (lateral no desktop, barra inferior no
    // celular), visível de qualquer tela do portal — por isso os dados do
    // Condomínio carregam na abertura do link, e não só ao entrar na aba (o
    // efeito de cima continua recarregando ao entrar). Só no link público: é o
    // modo do condômino; o gestor espiando vê o selo depois de abrir a aba.
    const condominioNoMenu = isStandalone && enabledTabIds.includes('condominio');
    React.useEffect(() => {
        if (!condominioNoMenu || !portalToken) return;
        clientPortalService.getCondominioByToken(portalToken).then(setCondominio).catch(console.error);
    }, [condominioNoMenu, portalToken]);
    const avisosNaoLidos = condominio.avisos.filter(a => !a.lido).length;
    /** O MESMO selo em todos os lugares onde "Condomínio" aparece — grupo e
     *  subitem do menu lateral, barra inferior, botão "Mais" e a folha "Mais".
     *  Pendência que some num deles é pendência que a pessoa não vê. */
    const seloAvisos = (extra = '') => avisosNaoLidos > 0 ? (
        <span className={`min-w-[18px] h-[18px] px-1 rounded-full bg-[#E1553C] text-white text-[11px] font-semibold flex items-center justify-center ${extra}`}>{avisosNaoLidos}</span>
    ) : null;

    const toggleTabVisibility = async (tabId: string) => {
        const current = enabledTabIds;
        const next = current.includes(tabId)
            ? current.filter(id => id !== tabId)
            : [...current, tabId];

        // Persistência canônica: grava no próprio cliente (clients.portal_tabs).
        // Não depende de existir projeto OBRA vinculado — resolve o bug de
        // "não persiste" / "não reflete no link".
        if (isAdmin && clientProfile?.id) {
            const previous = clientPortalTabs;
            setClientPortalTabs(next);
            try {
                await clientService.saveClient({ id: clientProfile.id, portalTabs: next });
            } catch (err) {
                console.error('Erro ao salvar visibilidade de aba:', err);
                setClientPortalTabs(previous);
            }
            return;
        }

        if (!onUpdateSettings) return;
        onUpdateSettings({ ...settings, clientPortalTabs: next });
    };

    if (isAdmin && !clientProfile) {
        // Sempre dentro do <Layout> nesta branch (é a lista do staff escolhendo um
        // cliente — o cliente propriamente dito vê a branch de baixo, que trata
        // isStandalone). Gutter §20.2 já vem do <main>; era `lg:p-6` (32px, valor
        // antigo, breakpoint errado — o resto do sistema usa `md:`) duplicando.
        return (
            <div className="min-h-screen bg-gray-50/30">
                <ClientList onSelectClient={onClientSelect} organizationId={organizationId ?? undefined} portalContext />
            </div>
        );
    }

    return (
        <div data-modo={previaDoGestor ? 'previa' : isStandalone ? 'aparelho' : undefined}
            className={isStandalone
            ? 'portal-mobile-font min-h-screen supports-[height:100dvh]:min-h-dvh bg-gray-50/30 pb-24 md:pb-0 space-y-4 md:space-y-0 md:h-screen md:flex md:flex-col md:overflow-hidden'
            : 'portal-mobile-font min-h-screen bg-gray-50/30 pb-24 md:pb-0 space-y-4 md:space-y-6'}>

            {/* ══ Casca do portal público — banner + header + sidebar (espelha o Portal do Corretor) ══ */}
            {/* Só no acesso pelo LINK. Quem entrou por e-mail e senha (`onLogout`
                presente, 16/10/2026) não está num link público. */}
            {isStandalone && !onLogout && (
                <div className="hidden md:flex h-9 bg-[#FDEDE8] border-b border-[#F3D9D1] items-center justify-center gap-3 shrink-0 text-xs font-bold text-[#C24428] uppercase tracking-wider">
                    <span>Acesso via link público</span>
                </div>
            )}
            {isStandalone && (
                <header className="hidden md:flex h-16 border-b border-gray-100 bg-white items-center justify-between px-6 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="px-2.5 py-1 bg-[#E1553C] text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                            <Home className="w-3.5 h-3.5" /> Portal do Cliente
                        </div>
                        <h1 className="text-md font-bold text-gray-900 tracking-tight">{apelidoCliente ? `Olá, ${apelidoCliente}` : 'Bem-vindo'}</h1>
                    </div>
                    {/* Menu de conta — CÓPIA do Portal do Fornecedor (SupplierDashboard, casca
                        standalone): mesmas classes, mesma cor, mesmos 4 itens e mesmas ações.
                        Pedido de 22/09/2026: "quero igual, mesmo UI e UX ... para o Menu de conta".
                        Só a entidade muda (cliente em vez de fornecedor). */}
                    <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setIsHelpOpen(true)}
                        title="Ajuda"
                        aria-label="Abrir a ajuda do portal"
                        data-tour="ajuda"
                        className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                    >
                        <HelpCircle className="w-5 h-5" />
                    </button>
                    <div className="relative" ref={accountMenuRef}>
                        <button
                            type="button"
                            onClick={() => setIsAccountMenuOpen(o => !o)}
                            className="flex items-center gap-2 text-xs bg-gray-50 hover:bg-gray-100 px-3 py-1.5 rounded-full border border-gray-200 transition-colors"
                            data-tour="conta"
                            aria-haspopup="menu"
                            aria-expanded={isAccountMenuOpen}
                        >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E1553C] text-[11px] font-bold text-white">
                                {clientDisplayName.charAt(0).toUpperCase()}
                            </span>
                            <span className="font-semibold text-gray-600">{clientDisplayName} (CLIENTE)</span>
                            <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${isAccountMenuOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {isAccountMenuOpen && (
                            <div className="absolute right-0 top-full z-[1000] mt-2 w-[280px] overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl" role="menu">
                                <div className="border-b border-gray-100 px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E1553C] text-sm font-bold text-white">
                                            {clientDisplayName.charAt(0).toUpperCase()}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-bold text-gray-900">{clientDisplayName}</div>
                                            <div className="truncate text-xs text-gray-500">{clientProfile?.email}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="p-2">
                                    <button
                                        type="button"
                                        onClick={() => { setIsAccountMenuOpen(false); setShowMeusDados(true); }}
                                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                                        role="menuitem"
                                    >
                                        <User className="h-4 w-4 text-gray-400" />
                                        <span className="flex-1">Meus dados</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setIsAccountMenuOpen(false); showToast('Personalização de tema estará disponível em breve.'); }}
                                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                                        role="menuitem"
                                    >
                                        <Settings2 className="h-4 w-4 text-gray-400" />
                                        <span className="flex-1">Preferências</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setIsAccountMenuOpen(false); showToast('Central de notificações do cliente estará disponível em breve.'); }}
                                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                                        role="menuitem"
                                    >
                                        <Bell className="h-4 w-4 text-gray-400" />
                                        <span className="flex-1">Notificações</span>
                                    </button>
                                </div>
                                <div className="border-t border-gray-100 p-2">
                                    <button
                                        type="button"
                                        onClick={() => { setIsAccountMenuOpen(false); setIsHelpOpen(true); }}
                                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                                        role="menuitem"
                                    >
                                        <HelpCircle className="h-4 w-4 text-gray-400" />
                                        <span className="flex-1">Ajuda</span>
                                    </button>
                                    {onLogout && (
                                        <button
                                            type="button"
                                            onClick={() => { setIsAccountMenuOpen(false); onLogout(); }}
                                            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                                            role="menuitem"
                                        >
                                            <LogOut className="h-4 w-4" />
                                            <span className="flex-1">Sair</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                    </div>
                </header>
            )}

            {/* ══ Cabeçalho do CELULAR — saudação + título da aba, sino, ajuda e conta ══
                Nos moldes do Portal do Corretor (`BrokerPortalMobile`). Sticky: o
                documento é quem rola. O hero colorido de cada aba continua abaixo
                (decisão da F2 do plano). */}
            {cascaCelular && (
                <header className={`md:hidden sticky top-0 z-40 bg-white border-b border-gray-100 ${
                    // Na prévia, a moldura desenha o entalhe por cima do topo: reserva a faixa
                    // da barra de status, como o aparelho faz pelo safe-area.
                    previaDoGestor ? 'pt-7' : 'pt-[env(safe-area-inset-top)]'}`}>
                    <div className="h-14 px-4 flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                            {apelidoCliente && (
                                <p className="text-xs text-gray-500 truncate leading-tight">Olá, {apelidoCliente}</p>
                            )}
                            <h1 className="text-base font-semibold text-gray-900 truncate leading-tight">
                                {activeTab === 'dashboard' ? 'Início'
                                    // A seção do grupo aparece nas sub-abas logo abaixo.
                                    : abaNoGrupoNegocio(activeTab) ? grupoNegocio!.rotulo
                                    : tabMeta.title}
                            </h1>
                        </div>
                        {portalToken && renderSino(false, true)}
                        <button
                            type="button"
                            onClick={() => setIsHelpOpen(true)}
                            title="Ajuda"
                            aria-label="Abrir a ajuda do portal"
                            data-tour="ajuda"
                            className="w-11 h-11 flex items-center justify-center rounded-[10px] text-gray-500 active:bg-gray-100 touch-manipulation"
                        >
                            <HelpCircle className="w-5 h-5" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowContaCelular(true)}
                            aria-label="Minha conta"
                            data-tour="conta"
                            className="w-11 h-11 flex items-center justify-center touch-manipulation"
                        >
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E1553C] text-sm font-semibold text-white">
                                {clientDisplayName.charAt(0).toUpperCase()}
                            </span>
                        </button>
                    </div>
                </header>
            )}

            {/* Folha de conta do celular — os itens que funcionam (sem "em breve"). */}
            {cascaCelular && showContaCelular && (
                <div className="md:hidden fixed inset-0 z-[200]" onClick={() => setShowContaCelular(false)}>
                    <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" />
                    <div
                        role="dialog"
                        aria-label="Minha conta"
                        className="absolute bottom-0 inset-x-0 bg-white rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-4 duration-200"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="w-10 h-1.5 bg-gray-200 rounded-full mx-auto mb-4" />
                        <div className="flex items-center gap-3 px-1 pb-4 border-b border-gray-100">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E1553C] text-sm font-semibold text-white">
                                {clientDisplayName.charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-gray-900">{clientDisplayName}</p>
                                {clientProfile?.email && <p className="truncate text-xs text-gray-500">{clientProfile.email}</p>}
                            </div>
                        </div>
                        <div className="pt-2 space-y-1">
                            <button type="button" onClick={() => { setShowContaCelular(false); setShowMeusDados(true); }}
                                className="w-full flex items-center gap-3 min-h-11 px-3 rounded-[10px] text-sm text-gray-700 active:bg-gray-50">
                                <User className="w-4 h-4 text-gray-400" /> Meus dados
                            </button>
                            <button type="button" onClick={() => { setShowContaCelular(false); setIsHelpOpen(true); }}
                                className="w-full flex items-center gap-3 min-h-11 px-3 rounded-[10px] text-sm text-gray-700 active:bg-gray-50">
                                <HelpCircle className="w-4 h-4 text-gray-400" /> Ajuda
                            </button>
                            {isStandalone && jeitoDeInstalar !== 'nenhum' && (
                                <button type="button" onClick={instalarNoCelular}
                                    className="w-full flex items-center gap-3 min-h-11 px-3 rounded-[10px] text-sm text-gray-700 active:bg-gray-50">
                                    <Smartphone className="w-4 h-4 text-gray-400" /> Instalar no celular
                                </button>
                            )}
                            {linkLembradoAqui && (
                                <button type="button" onClick={esquecerEsteAparelho}
                                    className="w-full flex items-center gap-3 min-h-11 px-3 rounded-[10px] text-sm text-red-600 active:bg-red-50">
                                    <LogOut className="w-4 h-4" /> Esquecer este aparelho
                                </button>
                            )}
                            {onLogout && (
                                <button type="button" onClick={() => { setShowContaCelular(false); onLogout(); }}
                                    className="w-full flex items-center gap-3 min-h-11 px-3 rounded-[10px] text-sm text-red-600 active:bg-red-50">
                                    <LogOut className="w-4 h-4" /> Sair
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* iPhone/iPad: não há pedido de instalação — o cliente usa o menu do Safari.
                Sem manifest na página (ClientPortalTokenGate), o ícone guarda o endereço
                com o link, e o portal instalado abre direto nele. */}
            {isStandalone && showPassosApple && (
                <div className="md:hidden fixed inset-0 z-[200]" onClick={() => setShowPassosApple(false)}>
                    <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" />
                    <div
                        role="dialog"
                        aria-label="Instalar no celular"
                        className="absolute bottom-0 inset-x-0 bg-white rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-4 duration-200"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="w-10 h-1.5 bg-gray-200 rounded-full mx-auto mb-4" />
                        <p className="text-base font-semibold text-gray-900 px-1">Instalar no celular</p>
                        <ol className="mt-3 space-y-3 px-1 text-sm text-gray-700 list-decimal list-inside">
                            <li>Toque em <strong>Compartilhar</strong>, o quadrado com a seta para cima, na barra do Safari.</li>
                            <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
                            <li>Toque em <strong>Adicionar</strong>. O portal passa a abrir pelo ícone, direto na sua conta.</li>
                        </ol>
                        <button type="button" onClick={() => setShowPassosApple(false)}
                            className="mt-4 w-full h-11 rounded-[10px] bg-gray-900 text-white text-sm font-medium active:scale-[0.99]">
                            Entendi
                        </button>
                    </div>
                </div>
            )}

            <div className={isStandalone ? 'md:flex md:flex-1 md:overflow-hidden md:min-h-0' : ''}>
                {isStandalone && (
                    <aside className="w-64 border-r border-gray-100 bg-gray-50 p-4 flex-col gap-1 shrink-0 overflow-y-auto hidden md:flex" data-tour="menu">
                        {desktopNavTabs.map(tab => abaNoGrupoNegocio(tab.id) ? (
                            /* "Minha compra"/"Minha locação" — GRUPO no mesmo desenho do
                               Condomínio, no lugar da primeira aba dele; as demais não
                               aparecem soltas. Os filhos mantêm `aba-<id>` (âncoras do tour). */
                            tab.id !== grupoNegocio!.abas[0] ? null : (
                            <div key="grupo-negocio" className="flex flex-col gap-0.5">
                                <button
                                    type="button"
                                    data-tour="grupo-negocio"
                                    onClick={() => setNegocioAberto(v => !v)}
                                    aria-expanded={negocioAberto}
                                    className={`flex items-center gap-3 w-full px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                                        abaNoGrupoNegocio(activeTab)
                                            ? 'text-[#C24428] font-semibold'
                                            : 'text-gray-500 hover:text-gray-900 hover:bg-white'
                                    }`}
                                >
                                    <KeyRound className="w-4 h-4" />
                                    <span className="flex-1 text-left">{grupoNegocio!.rotulo}</span>
                                    <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${negocioAberto ? 'rotate-90' : ''}`} />
                                </button>
                                {negocioAberto && (
                                    <div data-tour="grupo-negocio-secoes" className="ml-6 pl-3 border-l border-gray-200 flex flex-col gap-0.5 mb-1">
                                        {desktopNavTabs.filter(t => abaNoGrupoNegocio(t.id)).map(sub => {
                                            const ativo = activeTab === sub.id;
                                            return (
                                                <button
                                                    key={sub.id}
                                                    type="button"
                                                    data-tour={`aba-${sub.id}`}
                                                    onClick={() => setActiveTab(sub.id as typeof activeTab)}
                                                    aria-current={ativo ? 'page' : undefined}
                                                    className={`flex items-center gap-2 w-full px-3 py-2 rounded-xl text-sm text-left transition-all duration-150 ${
                                                        ativo
                                                            ? 'bg-[#FDEDE8] border border-[#F3D9D1] text-[#C24428] font-semibold'
                                                            : 'text-gray-500 font-medium hover:text-gray-900 hover:bg-white'
                                                    }`}
                                                >
                                                    <span className="flex-1">{sub.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                            )
                        ) : tab.id === 'condominio' ? (
                            /* Condomínio é GRUPO: avisos, rateio, manutenção e
                               equipamentos são assuntos diferentes, e cada um é
                               subitem — não aba dentro da tela (guia §19/§19.2,
                               13/10/2026). O nó de grupo só abre e fecha; nunca
                               navega sozinho, e nunca ganha o fundo de "ativo" —
                               só o texto, quando um filho está ativo. */
                            <div key={tab.id} className="flex flex-col gap-0.5">
                                <button
                                    type="button"
                                    data-tour={`aba-${tab.id}`}
                                    onClick={() => setCondominioAberto(v => !v)}
                                    aria-expanded={condominioAberto}
                                    className={`flex items-center gap-3 w-full px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                                        activeTab === 'condominio'
                                            ? 'text-[#C24428] font-semibold'
                                            : 'text-gray-500 hover:text-gray-900 hover:bg-white'
                                    }`}
                                >
                                    {tab.icon}
                                    <span className="flex-1 text-left">{tab.label}</span>
                                    {/* Fechado, o selo de Avisos sobe para o grupo —
                                        senão a pendência some junto com o subitem. */}
                                    {!condominioAberto && seloAvisos()}
                                    <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${condominioAberto ? 'rotate-90' : ''}`} />
                                </button>
                                {condominioAberto && (
                                    <div data-tour="condominio-secoes" className="ml-6 pl-3 border-l border-gray-200 flex flex-col gap-0.5 mb-1">
                                        {ABAS_CONDOMINIO.map(sub => {
                                            const ativo = activeTab === 'condominio' && abaCondominio === sub.id;
                                            return (
                                                <button
                                                    key={sub.id}
                                                    type="button"
                                                    data-tour={`aba-condominio.${sub.id}`}
                                                    onClick={() => { setActiveTab('condominio'); setAbaCondominio(sub.id); }}
                                                    aria-current={ativo ? 'page' : undefined}
                                                    className={`flex items-center gap-2 w-full px-3 py-2 rounded-xl text-sm text-left transition-all duration-150 ${
                                                        ativo
                                                            ? 'bg-[#FDEDE8] border border-[#F3D9D1] text-[#C24428] font-semibold'
                                                            : 'text-gray-500 font-medium hover:text-gray-900 hover:bg-white'
                                                    }`}
                                                >
                                                    <span className="flex-1">{sub.curto}</span>
                                                    {sub.id === 'avisos' && seloAvisos()}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <button
                                key={tab.id}
                                data-tour={`aba-${tab.id}`}
                                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                                className={`flex items-center gap-3 w-full px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                                    activeTab === tab.id
                                        ? 'bg-[#FDEDE8] border border-[#F3D9D1] text-[#C24428] font-semibold'
                                        : 'text-gray-500 hover:text-gray-900 hover:bg-white'
                                }`}
                            >
                                {tab.icon}
                                <span>{tab.label}</span>
                            </button>
                        ))}
                    </aside>
                )}
                <div className={isStandalone ? 'md:flex-1 md:overflow-y-auto md:p-6 space-y-4 md:space-y-6' : 'space-y-6'}>
            {/* Prévia Mobile — renderiza o portal como o cliente vê, dentro de um iframe estreito */}
            {showMobilePreview && !isPreview && (
                <MobilePreviewFrame onClose={() => setShowMobilePreview(false)} title="Prévia — Portal do Cliente">
                    <ClientArea
                        settings={settings}
                        budget={budget}
                        profile={profile}
                        clientProfile={clientProfile}
                        organizationId={organizationId}
                        onClientSelect={onClientSelect}
                        isPreview
                    />
                </MobilePreviewFrame>
            )}

            {/* ── Cabeçalho da visão do gestor — espelha o Portal do Fornecedor
                (`SupplierPortalManager` + `SupplierDashboard`): linha "Voltar" +
                "Link de Acesso", depois o título §20 (h1 + subtítulo por aba) com as
                ações à direita. Sem card, avatar ou "hero": título é conteúdo de
                página. Pedido de 22/09/2026. ── */}
            {isAdmin && clientProfile && !isStandalone && (
                <div className="flex items-center justify-between gap-4">
                    <button
                        onClick={() => onClientSelect?.(null!)}
                        className="flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-900 transition-all w-fit"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Voltar para Clientes
                    </button>
                    <button
                        onClick={() => setShowLinkModal(true)}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-purple-50 text-purple-600 border border-purple-200 rounded-[6px] hover:bg-purple-100 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                    >
                        <Link2 className="w-[15px] h-[15px]" />
                        Link de Acesso
                    </button>
                </div>
            )}

            {/* Título §20 — NÃO renderizado quando o dashboard tem hero próprio
                (Locação/Serviços): lá o nome/categoria e estas ações vão DENTRO
                da faixa colorida, para não repetir a saudação duas vezes na tela.
                Precisa sair do DOM (e não só `hidden`) para não montar dois sinos de
                notificação compartilhando o mesmo estado de dropdown.
                No acesso por link público (`isStandalone`) a identidade já vem da
                casca (badge + menu de conta + sidebar), então lá continua o card
                de boas-vindas de antes. */}
            {!heroSubstituiCabecalho && !isStandalone && (
                <div className={`${tituloSoDesktop ? 'hidden md:flex' : 'flex'} flex-col md:flex-row md:items-center justify-between gap-4`}>
                    <div>
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">{tabMeta.title}</h1>
                        <p className="text-gray-400 text-sm mt-1.5 font-medium">{tabMeta.subtitle}</p>
                    </div>
                    {/* Action buttons — mesmas ações reusadas dentro da faixa colorida
                        do dashboard de Locação/Serviços (variante 'dark') */}
                    {renderPortalActions()}
                </div>
            )}
            {/* No link público NÃO há card de saudação ("Olá, Nome"): a identidade já
                vem da casca (badge + menu de conta + sidebar), como no Portal do
                Fornecedor. Removido a pedido do usuário em 22/09/2026. */}

            {/* Link de Acesso — modal compartilhado com a lista de clientes */}
            {showLinkModal && clientProfile && (
                <ClientPortalLinkModal client={clientProfile} organizationId={organizationId} onClose={() => setShowLinkModal(false)} />
            )}

            {/* "Meus dados" — IGUAL ao showMyAccount do SupplierDashboard: Sheet 2xl,
                só leitura, no vocabulário dos portais externos (PortalKit). No link
                público é a única forma de abrir; no app e na prévia idem. */}
            <Sheet open={showMeusDados} onClose={() => setShowMeusDados(false)} size="2xl">
                <SheetHeader onClose={() => setShowMeusDados(false)}>
                    <SheetTitle>Meus dados</SheetTitle>
                    <SheetDescription>O cadastro que a construtora tem de {clientDisplayName}.</SheetDescription>
                </SheetHeader>
                <SheetPanel className="px-4 py-4 md:px-5">
                    <ClientPortalMyData client={clientProfile ?? null} />
                </SheetPanel>
            </Sheet>

            {/* ══ Barra inferior do CELULAR ══
                A régua é a dos portais (`utils/barraDoCelular.ts`): até 5 abas
                cabem todas; acima disso 4 + "Mais", na ordem do celular
                (`ORDEM_DO_CELULAR_CLIENTE`). Com o cabeçalho do celular a Ajuda
                mora nele — antes o "Mais" era permanente só para levar à Ajuda, e
                um condômino com 3 abas via um "Mais" com nada dentro além dela.
                Fora da casca (cliente/gestor dentro do app) o "Mais" segue
                levando à Ajuda. Plano 2026-11-29-portal-cliente-celular, F1.3.
                O grupo "Minha compra"/"Minha locação" é UM item (plano
                2026-12-02-portal-cliente-minha-compra-celular). */}
            {(() => {
                const { barra, mais } = itensDoCelular;
                const ajudaNoMais = !cascaCelular;
                const temMais = mais.length > 0 || ajudaNoMais;
                const maisAtivo = mais.some(itemAtivo);
                const botao = 'relative flex flex-col items-center justify-center gap-1 flex-1 min-w-0 min-h-14 px-1 touch-manipulation [-webkit-tap-highlight-color:transparent] transition-colors';
                return (
                    <nav aria-label="Seções do portal" data-tour="menu"
                        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white border-t border-gray-100 pb-[env(safe-area-inset-bottom)]">
                        <div className="flex">
                            {barra.map(id => {
                                const ativa = itemAtivo(id);
                                return (
                                    <button key={id} type="button" data-tour={id === GRUPO_NEGOCIO ? 'grupo-negocio' : `aba-${id}`}
                                        aria-current={ativa ? 'page' : undefined}
                                        onClick={() => abrirItem(id)}
                                        className={`${botao} ${ativa ? 'text-[#C24428]' : 'text-gray-500'}`}>
                                        {ativa && <span aria-hidden className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-[#E1553C] rounded-full" />}
                                        {iconeDoItem(id)}
                                        <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                                            {/* "Minha compra" mede ~75 px: cabe em 4 botões (~98 px cada),
                                                não em 5 (~78 px). Barra cheia → só "Compra"/"Locação";
                                                o nome inteiro segue no cabeçalho. */}
                                            {id === GRUPO_NEGOCIO && barra.length + (temMais ? 1 : 0) >= 5
                                                ? grupoNegocio!.rotulo === 'Minha locação' ? 'Locação' : 'Compra'
                                                : rotuloDoItem(id, true)}
                                        </span>
                                        {id === 'condominio' && seloAvisos('absolute top-1.5 left-1/2 ml-1')}
                                    </button>
                                );
                            })}
                            {temMais && (
                                <button type="button" data-tour="mobile-mais" aria-haspopup="dialog"
                                    aria-current={maisAtivo ? 'page' : undefined}
                                    onClick={() => setShowMoreSheet(true)}
                                    className={`${botao} ${maisAtivo ? 'text-[#C24428]' : 'text-gray-500'}`}>
                                    {maisAtivo && <span aria-hidden className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-[#E1553C] rounded-full" />}
                                    <MoreHorizontal className="w-4 h-4" />
                                    <span className="text-[11px] font-medium leading-none">Mais</span>
                                    {/* Condomínio escondido no "Mais" leva o selo junto. */}
                                    {(mais as string[]).includes('condominio') && seloAvisos('absolute top-1.5 left-1/2 ml-1')}
                                </button>
                            )}
                        </div>
                    </nav>
                );
            })()}

            {/* Folha "Mais" — as abas que não couberam na barra (só celular) */}
            {showMoreSheet && (() => {
                // O grupo "Minha compra"/"Minha locação" é um item só, como na barra;
                // as abas dele aparecem como sub-abas no topo da tela.
                const { mais } = itensDoCelular;
                const item = (id: typeof mais[number]) => {
                    const ativa = itemAtivo(id);
                    return (
                        <button key={id} type="button"
                            aria-current={ativa ? 'page' : undefined}
                            onClick={() => { abrirItem(id); setShowMoreSheet(false); }}
                            className={`w-full flex items-center gap-3 min-h-12 px-3 rounded-[10px] text-sm font-medium touch-manipulation ${
                                ativa ? 'bg-[#FDEDE8] text-[#C24428]' : 'text-gray-700 active:bg-gray-50'
                            }`}
                        >
                            <span className={ativa ? 'text-[#C24428]' : 'text-gray-400'}>{iconeDoItem(id)}</span>
                            <span className="flex-1 text-left">{rotuloDoItem(id, false)}</span>
                            {id === 'condominio' && seloAvisos('ml-auto')}
                        </button>
                    );
                };
                return (
                    <div className="md:hidden fixed inset-0 z-[200]" onClick={() => setShowMoreSheet(false)}>
                        <div className="absolute inset-0 bg-black/40 animate-in fade-in duration-200" />
                        <div role="dialog" aria-label="Mais seções"
                            className="absolute bottom-0 inset-x-0 bg-white rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-4 duration-200"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="w-10 h-1.5 bg-gray-200 rounded-full mx-auto mb-3" />
                            <p className="text-sm font-semibold text-gray-900 mb-3 px-1">Mais seções</p>
                            <div className="space-y-1">
                                {mais.map(item)}
                                {!cascaCelular && (
                                    <button type="button"
                                        onClick={() => { setShowMoreSheet(false); setIsHelpOpen(true); }}
                                        className="w-full flex items-center gap-3 min-h-12 px-3 rounded-[10px] text-sm font-medium text-gray-700 active:bg-gray-50 touch-manipulation"
                                    >
                                        <HelpCircle className="w-4 h-4 text-gray-400" />
                                        <span className="flex-1 text-left">Ajuda</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* Tab Visibility Config Modal */}
            {/* Configurar abas — painel lateral, não modal central.
                REGRA OBRIGATÓRIA #4 / UI_PATTERNS.md: modal central é para
                interrupção crítica; isto é gerenciar configuração, e o admin
                precisa VER a barra de abas atrás enquanto liga e desliga cada
                uma. Cada clique já grava (`toggleTabVisibility` persiste em
                `clients.portal_tabs`), então não há estado sujo — daí não passar
                `dirty` ao Sheet nem existir botão "Salvar".
                O Sheet fica sempre montado: é ele quem anima a entrada e a
                saída pelo `open`; renderizar sob `&&` mataria a transição. */}
            <Sheet open={showTabConfig} onClose={() => setShowTabConfig(false)} size="md">
                <SheetHeader onClose={() => setShowTabConfig(false)}>
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-indigo-50 rounded-[10px] flex items-center justify-center shrink-0">
                            <Settings2 className="w-4 h-4 text-indigo-600" />
                        </div>
                        <div className="min-w-0">
                            <SheetTitle>Abas do Portal do Cliente</SheetTitle>
                            <SheetDescription>
                                {clientProfile?.name
                                    ? `O que ${clientProfile.name} vê ao abrir o portal`
                                    : 'O que o cliente vê ao abrir o portal'}
                            </SheetDescription>
                        </div>
                    </div>
                </SheetHeader>

                <SheetPanel className="p-4 space-y-2">
                    {ALL_TABS.map(tab => {
                        const isVisible = enabledTabIds.includes(tab.id);
                        return (
                            <button
                                key={tab.id}
                                onClick={() => toggleTabVisibility(tab.id)}
                                aria-pressed={isVisible}
                                className={`w-full flex items-center justify-between gap-4 p-3 rounded-[10px] border transition-all ${
                                    isVisible
                                        ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                        : 'bg-gray-50 border-gray-100 text-gray-500'
                                }`}
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <span className={isVisible ? 'text-indigo-500' : 'text-gray-300'}>{tab.icon}</span>
                                    {/* §7/§8: texto normal, sem uppercase — o rótulo aqui é o
                                        MESMO da aba lá em cima; caixa alta faria os dois
                                        parecerem coisas diferentes. */}
                                    <span className="text-sm font-medium truncate">{tab.label}</span>
                                </div>
                                <span className={`flex items-center gap-1.5 text-sm font-normal shrink-0 ${isVisible ? 'text-indigo-600' : 'text-gray-400'}`}>
                                    {isVisible ? <><Eye className="w-3.5 h-3.5" /> Visível</> : <><EyeOff className="w-3.5 h-3.5" /> Oculta</>}
                                </span>
                            </button>
                        );
                    })}
                </SheetPanel>

                <SheetFooter className="justify-between">
                    <p className="text-sm text-gray-500">
                        Cada clique salva na hora.
                    </p>
                    <button
                        onClick={() => setShowTabConfig(false)}
                        className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-[6px] text-[13px] font-medium transition-all active:scale-95"
                    >
                        Concluir
                    </button>
                </SheetFooter>
            </Sheet>

            {/* Tab Content */}
            <div className="min-h-[500px] px-4 md:px-0">
                {/* Sub-abas do grupo "Minha compra"/"Minha locação" no CELULAR — o
                    mesmo `PortalTabs` das seções do Condomínio. No computador quem
                    faz esse papel é o menu lateral (plano
                    2026-12-02-portal-cliente-minha-compra-celular, item 2). */}
                {grupoNegocio && abaNoGrupoNegocio(activeTab) && grupoNegocio.abas.length > 1 && (
                    <div data-tour="grupo-negocio-secoes" className="md:hidden -mx-4 mb-4">
                        <PortalTabs
                            tabs={grupoNegocio.abas.map(id => ({ id, label: TAB_UI[id].label }))}
                            active={activeTab}
                            onChange={id => setActiveTab(id as ClientAreaTabId)}
                            dataTourPrefix="aba-"
                        />
                    </div>
                )}
                {/* Encaixe do cartão "Primeiros passos" (PortalHelp desenha dentro):
                    topo da primeira aba liberada; o gestor espiando não vê. */}
                {!isAdmin && activeTab === tabs[0]?.id && <div ref={setSlotChecklist} className="empty:hidden mb-6" />}
                {/* Assinatura interna (sem certificado): pendências em qualquer aba; os já
                    assinados só em Contratos. Plano 2026-11-21-assinatura-eletronica-interna. */}
                {portalToken && (
                    <DocumentosParaAssinar portal="cliente" token={portalToken} somenteLeitura={previaDoGestor}
                        mostrarAssinados={activeTab === 'contratos'} className="mb-6" />
                )}
                {activeTab === 'dashboard' && ehLocacao(clientCategory) && renderDashboardLocacao()}
                {activeTab === 'dashboard' && ehServicos(clientCategory) && renderDashboardServicos()}
                {activeTab === 'dashboard' && !ehLocacao(clientCategory) && !ehServicos(clientCategory) && (
                    <>
                        {/* Mobile: nova home estilo telecom */}
                        <div className="md:hidden">
                            {renderMobileHome()}
                        </div>
                        {/* Desktop: dashboard original */}
                        <div className="hidden md:block">
                            {/* §19.3 — o dashboard não tem faixa de KPI própria: as abas abrem o conteúdo */}
                            {desktopTabsBar}
                            {/* A coluna do "Concierge Digital" só existe quando há insight; sem ele o
                                dashboard ocupa a largura inteira (antes sobrava 1/4 vazio à direita). */}
                            {!aiInsight ? renderDashboard() : (
                            <div className="space-y-6">
                                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                                    <div className="lg:col-span-3">{renderDashboard()}</div>
                                    <div className="lg:col-span-1">
                                        {aiInsight && (
                                            <div className="sticky top-8 space-y-6">
                                                <div className="flex items-center gap-2 mb-4 px-2">
                                                    <Sparkles className="w-4 h-4 text-indigo-500" />
                                                    <span className="text-xs font-bold text-gray-400">Concierge Digital</span>
                                                </div>
                                                <AIInsightCard
                                                    title={aiInsight.title}
                                                    content={aiInsight.message}
                                                    type={aiInsight.type === 'alert' ? 'warning' : aiInsight.type === 'emotional' ? 'success' : 'info'}
                                                    onAction={() => setActiveTab(aiInsight.actionable?.target as typeof activeTab)}
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                            )}
                        </div>
                    </>
                )}
                {activeTab === 'jornada' && renderJornada()}
                {activeTab === 'obra' && renderObra()}
                {activeTab === 'cronograma-ff' && renderCronogramaFinanceiro()}
                {activeTab === 'personalizacao' && (
                    <>
                        {/* §19.3 — conteúdo vem de FinishSelection (componente externo): as abas abrem a aba */}
                        {desktopTabsBar}
                        <FinishSelection />
                    </>
                )}
                {activeTab === 'visual' && (
                    <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">
                        {/* §19.3 — esta aba não tem faixa de KPI: as abas abrem o conteúdo */}
                        {desktopTabsBar}
                        <ProjectGallery
                            images={clientProfile?.visualGallery || []}
                            isAdmin={isAdmin}
                            onPhotosUpdate={async (newPhotos) => {
                                return await updateClientData({ visualGallery: newPhotos });
                            }}
                        />

                        {/* Render vs Reality Comparison */}
                        <div className="mt-6 space-y-6">
                            <div className="flex items-center gap-3">
                                <div className="w-1.5 h-6 bg-indigo-600 rounded-full" />
                                <h3 className="text-sm font-bold text-gray-900 tracking-tight">O Sonho vs A Realidade</h3>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="relative group overflow-hidden rounded-[10px] border border-gray-100 shadow-sm bg-white">
                                    <div className="absolute top-6 left-6 z-20 px-4 py-2 bg-black/60 backdrop-blur-md rounded-[10px] text-xs font-bold text-white">Projeto 3D</div>
                                    <img src="https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&q=80&w=800" alt="Render" className="w-full aspect-video object-cover grayscale-[20%] group-hover:grayscale-0 transition-all duration-700" />
                                </div>
                                <div className="relative group overflow-hidden rounded-[10px] border border-gray-100 shadow-sm bg-white border-dashed">
                                    <div className="absolute top-6 left-6 z-20 px-4 py-2 bg-indigo-600 rounded-[10px] text-xs font-bold text-white">Obra Real</div>
                                    <img src="https://images.unsplash.com/photo-1541888946425-d81bb19480c5?auto=format&fit=crop&q=80&w=800" alt="Real" className="w-full aspect-video object-cover" />
                                    <div className="absolute inset-0 bg-white/10" />
                                </div>
                            </div>
                        </div>
                    </div>
                )}
                {activeTab === 'diario' && renderDiario()}
                {activeTab === 'condominio' && (
                    <CondominioTab
                        dados={condominio}
                        loading={condominioLoading}
                        desktopTabsBar={desktopTabsBar}
                        aba={abaCondominio}
                        onAbaChange={setAbaCondominio}
                        abasNoMenuLateral={isStandalone}
                        assembleias={assembleias}
                        assembleiasLoading={assembleiasLoading}
                        // Gestor espiando (prévia sem token) não vota: a cédula diz
                        // que é prévia, e o banco recusaria de qualquer jeito.
                        onVotar={previaDoGestor ? undefined : votarAssembleia}
                        // Só pelo token: marcar lido é ato do morador. O admin
                        // espiando o portal não pode confirmar leitura em nome
                        // dele — era o número que o síndico usa para saber se a
                        // comunicação chegou.
                        onMarcarLido={portalToken ? (avisoId) => {
                            setCondominio(prev => ({
                                ...prev,
                                avisos: prev.avisos.map(a => a.id === avisoId ? { ...a, lido: true } : a),
                            }));
                            clientPortalService.marcarAvisoLido(portalToken, avisoId).catch(() => {});
                        } : undefined}
                        // As DUAS identidades do portal, na mesma precedência do
                        // resto da tela (linha 300): link público manda; sem ele,
                        // o cliente logado (ou o admin espiando por dentro).
                        onResolverDocumento={(documentoId) =>
                            clientPortalService.abrirDocumentoCondominio(
                                portalToken
                                    ? { token: portalToken, documentoId }
                                    : { clientId: clientProfile?.id, documentoId })}
                        onResolverComprovantes={(rateioId) =>
                            clientPortalService.comprovantesDoRateio(
                                portalToken
                                    ? { token: portalToken, rateioId }
                                    : { clientId: clientProfile?.id, rateioId })}
                    />
                )}
                {activeTab === 'unidade' && (
                    <UnidadeTab
                        dados={unidades}
                        loading={unidadesLoading}
                        desktopTabsBar={desktopTabsBar}
                    />
                )}
                {activeTab === 'documentos' && renderDocumentos()}
                {activeTab === 'contratos' && renderContratos()}
                {activeTab === 'financeiro' && (
                    <>
                        {ehLocacao(clientCategory) && renderFinanceiroLocacao()}
                        {ehServicos(clientCategory) && renderFinanceiroServicos()}
                        {!ehLocacao(clientCategory) && !ehServicos(clientCategory) && (
                            <>
                                <div className="md:hidden">{renderMobileFinanceiro()}</div>
                                <div className="hidden md:block">{renderFinanceiro()}</div>
                            </>
                        )}
                    </>
                )}
                {activeTab === 'suporte' && (
                    <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">
                        {/* §19.3 — esta aba não tem faixa de KPI: as abas abrem o conteúdo */}
                        {desktopTabsBar}
                        {/* ══ MOBILE ══ */}
                        <div className="md:hidden -mx-4">
                            {/* Sem hero (F2): o título está no cabeçalho do celular. */}
                            <div className="px-4 pb-6">
                                <div className="bg-white rounded-[10px] p-6 shadow-sm border border-gray-100 flex flex-col items-center text-center">
                                    <div className="w-14 h-14 bg-blue-50 rounded-[10px] flex items-center justify-center text-blue-500 mb-4">
                                        <ShieldCheck className="w-7 h-7" />
                                    </div>
                                    <p className="text-sm font-semibold text-gray-700 mb-2">Assistência e Pós-Obra</p>
                                    <p className="text-xs text-gray-400 font-medium max-w-[260px]">Disponível após a entrega das chaves para abertura de chamados técnicos e garantia.</p>
                                    <span className="mt-4 px-4 py-2 bg-gray-100 text-gray-400 rounded-xl text-xs font-semibold">Em breve</span>
                                </div>
                            </div>
                        </div>
                        {/* ══ DESKTOP ══ */}
                        <div className="hidden md:block bg-white rounded-[10px] border border-gray-100 shadow-sm text-center py-12 px-6">
                            <ShieldCheck className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                            <h3 className="text-lg font-bold text-gray-900 mb-2">Assistência e Pós-Obra</h3>
                            <p className="text-sm text-gray-500 max-w-md mx-auto">Este módulo estará disponível após a entrega das chaves para abertura de chamados técnicos e garantia.</p>
                        </div>
                    </div>
                )}
                {activeTab === 'manutencao' && (() => {
                    const abertos    = clientRequests.filter(r => r.status === 'Aberto').length;
                    const emAndamento = clientRequests.filter(r => r.status === 'Em Andamento').length;
                    const resolvidos  = clientRequests.filter(r => r.status === 'Resolvido').length;
                    const PRIORITY_TEXT_COLOR: Record<string, string> = { Urgente: 'text-red-600', Alta: 'text-orange-600', Média: 'text-amber-700', Baixa: 'text-gray-500' };
                    const REQUEST_STATUS_TEXT_COLOR: Record<string, string> = { Aberto: 'text-amber-700', 'Em Andamento': 'text-blue-700', Aguardando: 'text-purple-700', Resolvido: 'text-emerald-700', Cancelado: 'text-gray-400' };
                    return (
                        <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 space-y-6">
                            {/* KPIs §4 (KpiCard canônico) → abas → toolbar de botões §5.3 → lista */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                                <KpiCard label="Abertos" value={abertos} icon={<Wrench className="w-4 h-4" />} color="amber" />
                                <KpiCard label="Em Andamento" value={emAndamento} icon={<Clock className="w-4 h-4" />} color="blue" />
                                <KpiCard label="Resolvidos" value={resolvidos} icon={<CheckCircle2 className="w-4 h-4" />} color="emerald" />
                            </div>

                            {/* §19.3 — abas depois dos KPIs desta aba */}
                            {desktopTabsBar}

                            <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                                <span className="text-xs text-gray-400 px-2">Chamados de assistência técnica deste cliente.</span>
                                <button
                                    data-tour="manutencao-abrir"
                                    onClick={() => setShowNewRequestForm(true)}
                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0"
                                >
                                    <Plus className="w-[15px] h-[15px]" /> Abrir Chamado
                                </button>
                            </div>

                            {requestsLoading ? (
                                <div className="flex justify-center py-12"><div className="w-6 h-6 border border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
                            ) : clientRequests.length === 0 ? (
                                <div data-tour="manutencao-lista" className="bg-white border border-gray-100 rounded-[10px] shadow-sm text-center py-12">
                                    <Wrench className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum chamado aberto</h3>
                                    <p className="text-sm text-gray-500">Clique em "Abrir Chamado" para solicitar manutenção.</p>
                                </div>
                            ) : (
                                <div data-tour="manutencao-lista" className="space-y-3">
                                    {clientRequests.map(req => (
                                        <div key={req.id} className="bg-white border border-gray-100 rounded-[10px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm hover:border-amber-200 transition-all">
                                            <div className="flex flex-col gap-1.5 min-w-0">
                                                <span className="text-sm font-bold text-gray-900 tracking-tight">{req.title}</span>
                                                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-gray-400">
                                                    <span>{req.category}</span>
                                                    <span>·</span>
                                                    <span>{new Date(req.opened_at + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                                    {/* De qual sala é. Sem isto, quem tem 3 unidades vê
                                                        três chamados iguais e não sabe qual é qual. */}
                                                    {req.unit_name && <><span>·</span><span>{[req.tower_name, req.unit_name].filter(Boolean).join(' · ')}</span></>}
                                                    {req.assigned_to && <><span>·</span><span>{req.assigned_to}</span></>}
                                                </div>
                                                {req.description && <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{req.description}</p>}
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className={`text-sm font-normal ${PRIORITY_TEXT_COLOR[req.priority] ?? 'text-gray-500'}`}>{req.priority}</span>
                                                <span className={`text-sm font-normal ${REQUEST_STATUS_TEXT_COLOR[req.status] ?? 'text-gray-400'}`}>{req.status}</span>
                                                {isAdmin && (
                                                    <select
                                                        value={req.status}
                                                        onChange={async e => {
                                                            const newStatus = e.target.value as ClientRequest['status'];
                                                            await clientRequestsService.updateRequest(req.id, { status: newStatus, resolved_at: newStatus === 'Resolvido' ? new Date().toISOString().split('T')[0] : undefined });
                                                            setClientRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: newStatus } : r));
                                                        }}
                                                        className="text-sm font-normal bg-white border border-gray-300 rounded-[6px] px-2 py-1 cursor-pointer enabled:hover:border-gray-400"
                                                        onClick={e => e.stopPropagation()}
                                                    >
                                                        {['Aberto','Em Andamento','Aguardando','Resolvido','Cancelado'].map(s => <option key={s} value={s}>{s}</option>)}
                                                    </select>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Modal: novo chamado */}
                            {showNewRequestForm && (
                                <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" onClick={() => setShowNewRequestForm(false)}>
                                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
                                    <div className="relative bg-white rounded-[10px] shadow-sm w-full max-w-lg animate-in zoom-in-95 fade-in duration-200" onClick={e => e.stopPropagation()}>
                                        <div className="flex items-center justify-between p-7 border-b border-gray-100">
                                            <h2 className="text-lg font-bold text-gray-900">Novo Chamado de Manutenção</h2>
                                            <button onClick={() => setShowNewRequestForm(false)} className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-[6px] transition-all"><X className="w-5 h-5" /></button>
                                        </div>
                                        <div className="p-7 space-y-4">
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-1.5">Título *</label>
                                                <input type="text" value={newRequestForm.title} onChange={e => setNewRequestForm(f => ({ ...f, title: e.target.value }))} placeholder="Ex: Torneira com vazamento" className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-base md:text-sm font-medium text-gray-900 focus:outline-none focus:border-amber-400 enabled:hover:border-gray-400" />
                                            </div>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">Categoria</label>
                                                    <select value={newRequestForm.category} onChange={e => setNewRequestForm(f => ({ ...f, category: e.target.value }))} className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-base md:text-sm font-medium text-gray-900 focus:outline-none focus:border-amber-400 enabled:hover:border-gray-400">
                                                        {['Elétrica','Hidráulica','Estrutural','Pintura','Serralheria','Geral','Outro'].map(c => <option key={c}>{c}</option>)}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">Prioridade</label>
                                                    <select value={newRequestForm.priority} onChange={e => setNewRequestForm(f => ({ ...f, priority: e.target.value }))} className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-base md:text-sm font-medium text-gray-900 focus:outline-none focus:border-amber-400 enabled:hover:border-gray-400">
                                                        {['Baixa','Média','Alta','Urgente'].map(p => <option key={p}>{p}</option>)}
                                                    </select>
                                                </div>
                                            </div>
                                            {/* Só aparece para quem TEM unidade — cliente de obra não
                                                escolhe sala. A RPC revalida o vínculo, então isto é
                                                conveniência, não a trava. */}
                                            {condominio.unidades.length > 0 && (
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-500 mb-1.5">Unidade</label>
                                                    <select
                                                        value={newRequestForm.unitId}
                                                        onChange={e => setNewRequestForm(f => ({ ...f, unitId: e.target.value }))}
                                                        className="w-full h-9 px-3 bg-white border border-gray-300 rounded-[10px] text-base md:text-sm font-medium text-gray-900 focus:outline-none focus:border-amber-400 enabled:hover:border-gray-400"
                                                    >
                                                        <option value="">Não é de uma unidade específica</option>
                                                        {condominio.unidades.map(u => (
                                                            <option key={u.unitId} value={u.unitId}>
                                                                {[u.condominioNome, u.torre, u.unidade].filter(Boolean).join(' · ')}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-500 mb-1.5">Descrição</label>
                                                <textarea value={newRequestForm.description} onChange={e => setNewRequestForm(f => ({ ...f, description: e.target.value }))} placeholder="Descreva o problema com detalhes..." rows={3} className="w-full p-3.5 bg-white border border-gray-300 rounded-[6px] text-base md:text-sm font-medium text-gray-900 focus:outline-none focus:border-amber-400 resize-none enabled:hover:border-gray-400" />
                                            </div>
                                            <button
                                                disabled={!newRequestForm.title.trim()}
                                                onClick={async () => {
                                                    if (!newRequestForm.title.trim()) return;
                                                    const orgId = settings.organizationId || (settings as any).organization_id || organizationId || '';
                                                    if (portalToken) {
                                                        await clientRequestsService.createRequestByToken(portalToken, { title: newRequestForm.title, description: newRequestForm.description, category: newRequestForm.category, priority: newRequestForm.priority, unitId: newRequestForm.unitId || null });
                                                        const updated = await clientRequestsService.getRequestsByToken(portalToken);
                                                        setClientRequests(updated);
                                                    } else if (clientProfile && orgId) {
                                                        const created = await clientRequestsService.createRequest(orgId, clientProfile.id, { title: newRequestForm.title, description: newRequestForm.description, category: newRequestForm.category, priority: newRequestForm.priority as ClientRequest['priority'], status: 'Aberto', opened_at: new Date().toISOString().split('T')[0], unit_id: newRequestForm.unitId || null });
                                                        setClientRequests(prev => [created, ...prev]);
                                                    }
                                                    if (portalToken || (clientProfile && orgId)) avisarAcaoDoPortal('abriu-chamado');
                                                    setShowNewRequestForm(false);
                                                    setNewRequestForm({ title: '', description: '', category: 'Geral', priority: 'Média', unitId: '' });
                                                }}
                                                className="w-full py-4 bg-amber-500 hover:bg-amber-600 disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-[10px] font-bold transition-all active:scale-95"
                                            >
                                                Enviar Chamado
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })()}
            </div>

            {/* Rodapé decorativo — só no acesso por link, como no Portal do Fornecedor */}
            {isStandalone && (
            <div className="hidden md:block text-center pt-10 pb-6 opacity-30 select-none pointer-events-none">
                <p className="text-xs text-gray-400">Poderoso e intuitivo • Opura Platinum © 2026</p>
            </div>
            )}

            <PortalHelp
                open={isHelpOpen}
                onClose={() => setIsHelpOpen(false)}
                portal="cliente"
                token={portalToken}
                orgId={settings.organizationId || organizationId || null}
                // Seções da ajuda = abas + as subseções do Condomínio
                // (`condominio.avisos`…), cada uma com artigos e tour próprios.
                visibleSections={secoesDaAjuda}
                currentSection={secaoAtual(activeTab, abaCondominio)}
                onNavigate={(s) => {
                    setViewingContract(null);
                    setSelectedEntry(null);
                    setShowNewRequestForm(false);
                    setShowMoreSheet(false);
                    const { aba, sub } = destinoDaSecao(s);
                    if (sub) setAbaCondominio(sub);
                    setActiveTab(aba as ClientAreaTabId);
                }}
                modoPrevia={previaDoGestor}
                forcarTour={forcarTour}
                checklistSlot={isAdmin ? null : slotChecklist}
                accent="coral"
                tourKey={portalToken || clientProfile?.email || null}
                // link público e cliente logado; nunca a prévia nem o gestor espiando.
                // Quem chegou pelo e-mail de assinatura (?assinar=) vê o tour na próxima
                // visita — senão ele abre por cima do painel de assinar.
                autoTour={!chegouParaAssinar && (isStandalone || (!isPreview && !isAdmin))}
            />
                </div>{/* /content column */}
            </div>{/* /body wrapper */}
        </div>
    );
};

// Helper components that don't need dedicated files for the prototype
const CameraIcon = ({ className }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
        <circle cx="12" cy="13" r="3" />
    </svg>
);
