import { useApagarAviso } from '../../hooks/useApagarAviso';
import React, { useState, useEffect, useMemo, Suspense } from 'react';
import ActionIconButton from '../ui/ActionIconButton';
import {
  Building2,
  Users,
  FolderOpen,
  ClipboardList,
  Plus,
  Check,
  X,
  ExternalLink,
  PlusCircle,
  Share2,
  UserPlus,
  CheckCircle,
  AlertCircle,
  Eye,
  Link2,
  MessageSquare,
  Send,
  FileText,
  Search,
  RefreshCw,
  ArrowLeft,
  MoveHorizontal,
  DollarSign,
  Landmark,
  Undo2,
  Settings2,
  EyeOff,
  LayoutDashboard,
  TrendingUp,
  Package,
  Ruler,
  AlertTriangle
} from 'lucide-react';
import Button from '../ui/Button';
import { urlDoPdfDoContrato } from '../../utils/contractFileUrl';
import { abrirArquivoAssinado, BUCKET_DOCUMENTOS } from '../../lib/storageAssinado';

// Visão do gestor (membro da org): bucket `documents` privado — assina com a
// própria sessão, aba aberta no clique.
const abrirDocumento = (valor?: string | null) => {
  abrirArquivoAssinado(BUCKET_DOCUMENTOS, valor).catch(err => console.error('[PartnerWorkspaceManager] abrir documento:', err));
};
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import { supabase } from '../../lib/supabase';
import { partnerService } from '../../services/partnerService';
import { situacaoDaParcela } from '../../utils/situacaoParcelaParceiro';
import { partnerPortalTokenService, PartnerPortalToken } from '../../services/partnerPortalTokenService';
import { situacaoDoLinkDoPortal } from '../../utils/linkDoPortal';
import { supplierService, getSupplierDisplayName } from '../../services/supplierService';
import {
  contatoDoFornecedor, situacaoDoContato, preencherComContato, marcarEditado, formIgualAoContato,
  type ContatoDoFornecedor, type ConviteCampo, type SituacaoDoContato,
} from '../../utils/partnerConviteContato';
import { appSettingsService } from '../../services/appSettingsService';
import { organizationService } from '../../services/organizationService';
import { ColumnConfig, useTableColumns, useResizableColumns, ColumnConfigButton, SortableHeader, usePersistedState } from '../ui/TableUtils';
import { DocumentsTable } from '../documents/DocumentsTable';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import {
  enabledPartnerPortalTabs, togglePartnerPortalTab, PARTNER_PORTAL_TAB_IDS, PARTNER_PORTAL_TAB_LABELS, PARTNER_PORTAL_TABS_KEY, type PartnerPortalTabId,
  enabledPartnerContractTabs, togglePartnerContractTab, PARTNER_CONTRACT_TAB_IDS, PARTNER_CONTRACT_TAB_LABELS, PARTNER_CONTRACT_TABS_KEY, type PartnerContractTabId,
} from '../../utils/partnerPortalTabs';
import { KpiCard } from '../ui/KpiCard';
import { contractService } from '../../services/contractService';
import ContractRetentionReleaseModal from '../ContractRetentionReleaseModal';
// Vocabulário de origem/status de título: importado de Contas a Pagar, não
// recopiado. Portal e app têm de dizer a MESMA palavra para o mesmo dado.
import { origemLabel as payableOrigemLabel, STATUS_PT as PAYABLE_STATUS_PT } from '../ContasPagarParcelas';
import { formatMoney, formatDateBR } from '../ui/Format';
import { useStore } from '../../store/useStore';

const PartnerPortalPreview = React.lazy(() => import('./PartnerPortal').then(m => ({ default: m.PartnerPortal })));
// O detalhe do contrato é o MESMO de Suprimentos › Contratos (11 abas, com
// edição), embutido aqui — como ServiceContractsModule e SalesModule já fazem.
// Reescrever as abas nesta tela seria a gêmea que ninguém abre todo dia.
const ContractDetailView = React.lazy(() => import('../ContractDetailView'));
import {
  PartnerWorkspace,
  PartnerUser,
  PartnerRequest,
  PartnerSharedDocument,
  PartnerSharedFolder,
  PartnerConversation,
  PartnerMessage,
  PartnerRole,
  Contract,
  ContractRetentionLedger,
  OpuraDocument
} from '../../types';

/** Forma do payload de `partner_ws_financials` (via a casca do app). */
type WsFinancials = Awaited<ReturnType<typeof partnerService.listFinancials>>;
const EMPTY_FINANCIALS: WsFinancials = {
  contracts: [], installments: [], measurements: [],
  retention: { retained: 0, released: 0, balance: 0 },
};

interface PartnerWorkspaceManagerProps {
  organizationId: string;
  currentUserEmail?: string;
}

// ui_ux_guia_unificado.md — COLUMNS fora do componente (§2)
const PARTNER_COLUMNS: ColumnConfig[] = [
  { key: 'supplier', label: 'Parceiro', sortable: true },
  { key: 'organization', label: 'Organização', sortable: true },
  { key: 'users', label: 'Usuários', sortable: true },
  { key: 'documents', label: 'Documentos', sortable: true },
  { key: 'requests', label: 'Solicitações', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
];

// Mesmas colunas do GED (OpuraDocsModule) e do Portal do Parceiro — as tres telas
// usam a mesma <DocumentsTable>, entao as colunas tem que bater.
const WS_DOC_COLUMNS: ColumnConfig[] = [
  { key: 'nome', label: 'Documento', sortable: true },
  { key: 'extensao', label: 'Extensão', sortable: true },
  { key: 'autor', label: 'Autor', sortable: true },
  { key: 'numero_documento_fornecedor', label: 'Nº Doc. Fornecedor', sortable: true },
  { key: 'tipo_documento', label: 'Tipo / Categoria', sortable: true },
  { key: 'revisao', label: 'Revisão', sortable: true },
  { key: 'project_id', label: 'Obra Vinculada', sortable: true },
  { key: 'data_emissao', label: 'Emissão', sortable: true },
  { key: 'data_validade', label: 'Validade', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
];
const WS_DOC_COL_WIDTHS: Record<string, number> = {
  nome: 260, extensao: 100, autor: 150, numero_documento_fornecedor: 160, tipo_documento: 160,
  revisao: 110, project_id: 160, data_emissao: 120, data_validade: 120, status: 110, actions: 140,
};
const PARTNER_COL_WIDTHS: Record<string, number> = {
  supplier: 220, organization: 180, users: 110, documents: 120, requests: 130, status: 120,
};
const WS_USER_COLUMNS: ColumnConfig[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'phone', label: 'Telefone', sortable: true },
  { key: 'role', label: 'Papel/Função', sortable: true },
  { key: 'invited_at', label: 'Convite', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
];
const WS_USER_COL_WIDTHS: Record<string, number> = { name: 180, email: 220, phone: 130, role: 140, invited_at: 160, status: 100, actions: 110 };

// Metadados de header por coluna — usados para renderizar o <thead> a partir de
// `tableColumns.orderedVisibleColumns` (ordem que o usuário arrasta), em vez de
// uma sequência fixa de JSX. 'actions' fica fora (estrutural, fixa à direita).
const PARTNER_COLUMN_HEADERS: Record<string, { label: string; className: string }> = {
  supplier: { label: 'Parceiro', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  organization: { label: 'Organização', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  users: { label: 'Usuários', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  documents: { label: 'Documentos', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  requests: { label: 'Solicitações', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
  status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 whitespace-nowrap overflow-hidden' },
};

const WS_USER_COLUMN_HEADERS: Record<string, { label: string; className: string }> = {
  name: { label: 'Nome', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  email: { label: 'E-mail', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  phone: { label: 'Telefone', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  role: { label: 'Papel/Função', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  invited_at: { label: 'Convite', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
  status: { label: 'Status', className: 'px-6 py-2 border-r border-gray-100 overflow-hidden' },
};

// Conteúdo de cada <td> por coluna da tabela de parceiros (lista principal) —
// função pura para o <tbody> mapear `tableColumns.orderedVisibleColumns`.
function renderPartnerCell(
  key: string,
  ws: PartnerWorkspace,
  ctx: { stats: { users: number; documents: number; requestsOpen: number }; orgNames: Record<string, string> },
): React.ReactNode {
  switch (key) {
    case 'supplier':
      return (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center text-orange-600 shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="text-sm font-normal text-gray-900">{ws.supplier_name}</span>
        </div>
      );
    case 'organization':
      return <span className="text-sm font-normal text-gray-700">{ws.organization_id ? (ctx.orgNames[ws.organization_id] || '-') : 'Todas as Organizações'}</span>;
    case 'users':
      return <span className="text-sm font-normal text-gray-600">{ctx.stats.users}</span>;
    case 'documents':
      return <span className="text-sm font-normal text-gray-600">{ctx.stats.documents}</span>;
    case 'requests':
      return <span className="text-sm font-normal text-gray-600">{ctx.stats.requestsOpen}</span>;
    case 'status':
      // StatusBadge — texto simples colorido, sem pílula/fundo/uppercase (§8)
      return <span className={`text-sm font-normal ${ws.is_active ? 'text-emerald-700' : 'text-gray-500'}`}>{ws.is_active ? 'Ativo' : 'Suspenso'}</span>;
    default:
      return null;
  }
}

// Conteúdo de cada <td> por coluna da tabela de usuários do parceiro (dentro do
// workspace selecionado).
function renderWsUserCell(key: string, user: PartnerUser, ctx: { onToggleActive: (user: PartnerUser) => void }): React.ReactNode {
  switch (key) {
    case 'name':
      return <span className="text-sm font-normal text-gray-900">{user.name}</span>;
    case 'email':
      return <span className="text-sm font-normal text-gray-500">{user.email}</span>;
    case 'phone':
      return <span className="text-sm font-normal text-gray-500">{user.phone || '-'}</span>;
    case 'role':
      return <span className="text-sm font-normal text-gray-600">{user.role}</span>;
    case 'invited_at':
      return user.invited_at
        ? <span className="text-sm font-normal text-gray-600">Enviado em {formatDateBR(user.invited_at)}</span>
        : <span className="text-sm font-normal text-gray-400">Não enviado</span>;
    case 'status':
      return (
        <button
          onClick={() => ctx.onToggleActive(user)}
          className={`text-sm font-normal ${user.is_active ? 'text-emerald-700' : 'text-gray-500'}`}
        >
          {user.is_active ? 'Ativo' : 'Inativo'}
        </button>
      );
    default:
      return null;
  }
}

// ── Aba Financeiro (visão do CREDOR) ────────────────────────────────────────
// Duas tabelas curtas, recortadas por UM fornecedor: sem toolbar de busca (§5) e
// sem redimensionamento (§6.1) de propósito — o recorte já é o workspace aberto,
// e as colunas são todas de largura previsível (número, data, valor, status).
// Cabeçalho fixo (§6.5) porque contrato recorrente antigo passa de uma tela.
const WS_MEASUREMENT_COLUMNS: ColumnConfig[] = [
  { key: 'contrato', label: 'Contrato', sortable: true },
  { key: 'numero', label: 'Nº', sortable: true },
  // Período = início + fim na mesma célula: composta, sem valor único (§6.3).
  { key: 'periodo', label: 'Período', sortable: false },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'bruto', label: 'Bruto', sortable: true },
  { key: 'retencao', label: 'Retenção', sortable: true },
  { key: 'liquido', label: 'Líquido', sortable: true },
  { key: 'nf', label: 'Nota fiscal', sortable: false },
  { key: 'actions', label: 'Ações', sortable: false },
];

const WS_INSTALLMENT_COLUMNS: ColumnConfig[] = [
  { key: 'vencimento', label: 'Vencimento', sortable: true },
  { key: 'descricao', label: 'Descrição', sortable: true },
  { key: 'origem', label: 'Origem', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'valor', label: 'Valor', sortable: true },
  { key: 'actions', label: 'Ações', sortable: false },
];

/** StatusBadge de medição — §8: texto colorido, sem pílula/fundo/uppercase. */
const MEASUREMENT_STATUS_COLORS: Record<string, string> = {
  'Pendente': 'text-gray-600',
  'Em Análise': 'text-amber-700',
  'Processada': 'text-blue-700',
  'Paga': 'text-emerald-700',
  'Cancelada': 'text-red-600',
};

const CATEGORIA_LABELS: Record<string, string> = {
  engenharia: 'Projetos',
  juridico: 'Contratos',
  compliance: 'Licenças & Alvarás',
  financeiro: 'Financeiro',
  comercial: 'Comercial',
  normas: 'Normas',
};
const CATEGORIA_ORDER = ['engenharia', 'juridico', 'compliance', 'financeiro', 'comercial', 'normas'];

// "AbortError: signal is aborted without reason" é o timeout de 20 s de
// lib/supabase.ts estourando — quer dizer "nada respondeu a tempo", não "a
// operação falhou". Em 29/09/2026 o primeiro clique em "Gerar link" morreu
// assim e a segunda tentativa funcionou; a RPC em si roda em < 1 s. O
// supabase-js entrega esse caso como objeto { message: 'AbortError: ...',
// code: '' }, não como Error com name — por isso o teste é pela mensagem.
const isRequestTimeout = (err: unknown): boolean => {
  const e = err as { name?: string; message?: string } | null;
  return !!e && (e.name === 'AbortError' || /abort|failed to fetch|networkerror/i.test(String(e.message ?? '')));
};

const PORTAL_TAB_ICONS: Record<PartnerPortalTabId, React.ElementType> = {
  dashboard: LayoutDashboard,
  conversas: MessageSquare,
  documentos: FolderOpen,
  contratos: FileText,
  financeiro: DollarSign,
  solicitacoes: ClipboardList,
};

// Mesmos ícones das sub-abas do detalhe do contrato no PartnerPortal.
const CONTRACT_TAB_ICONS: Record<PartnerContractTabId, React.ElementType> = {
  overview: TrendingUp,
  items: Package,
  execucao: ClipboardList,
  addendums: FileText,
  measurements: Ruler,
  retention: DollarSign,
  penalties: AlertTriangle,
  documentos: FolderOpen,
};

/**
 * Modal de abas visíveis — o mesmo painel serve à configuração geral (6 abas do
 * portal) e à do detalhe do contrato (7 sub-abas). Espelha o do Portal do
 * Fornecedor (SupplierDashboard), em sentence case (guia §21).
 */
function ConfigAbasModal<Id extends string>({
  tituloId, titulo, subtitulo, aviso, ids, rotulos, icones, habilitadas, onToggle, onClose,
}: {
  tituloId: string;
  titulo: string;
  subtitulo: string;
  aviso?: string;
  ids: readonly Id[];
  rotulos: Record<Id, string>;
  icones: Record<Id, React.ElementType>;
  habilitadas: readonly Id[];
  onToggle: (id: Id) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        className="relative bg-white rounded-[2rem] shadow-2xl w-full max-w-md animate-in zoom-in-95 fade-in duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-8 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center">
              <Settings2 className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 id={tituloId} className="text-lg font-black text-gray-900">{titulo}</h2>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">{subtitulo}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {aviso && (
          <div className="mx-8 mt-6 flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
            <EyeOff className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>{aviso}</span>
          </div>
        )}
        <div className="p-8 space-y-3">
          {ids.map(id => {
            const Icon: React.ElementType = icones[id];
            const isVisible = habilitadas.includes(id);
            return (
              <button
                key={id}
                onClick={() => onToggle(id)}
                aria-pressed={isVisible}
                className={`w-full flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all ${
                  isVisible
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-gray-50 border-gray-100 text-gray-400'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isVisible ? 'text-blue-500' : 'text-gray-300'}`} />
                  <span className="text-sm font-semibold">{rotulos[id]}</span>
                </div>
                <div className={`flex items-center gap-2 text-xs font-semibold ${isVisible ? 'text-blue-500' : 'text-gray-400'}`}>
                  {isVisible ? <><Eye className="w-3.5 h-3.5" /> Visível</> : <><EyeOff className="w-3.5 h-3.5" /> Oculta</>}
                </div>
              </button>
            );
          })}
        </div>
        <div className="px-8 pb-8">
          <p className="text-xs text-gray-500 text-center">
            Clique em cada aba para alternar a visibilidade no portal do parceiro.
          </p>
        </div>
      </div>
    </div>
  );
}

export const PartnerWorkspaceManager: React.FC<PartnerWorkspaceManagerProps> = ({ organizationId, currentUserEmail }) => {
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [workspaces, setWorkspaces] = useState<PartnerWorkspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState<PartnerWorkspace | null>(null);

  // Detalhes do Workspace Selecionado
  const [partnerUsers, setPartnerUsers] = useState<PartnerUser[]>([]);
  const [sharedDocs, setSharedDocs] = useState<PartnerSharedDocument[]>([]);
  // Pastas compartilhadas: vínculo com a pasta (não com os arquivos que estavam nela),
  // então a subárvore inteira vai para o portal e arquivo novo entra sozinho.
  const [sharedFolders, setSharedFolders] = useState<PartnerSharedFolder[]>([]);
  // Quais dos documentos listados vêm de vínculo avulso (os demais chegam por pasta).
  const [avulsoDocIds, setAvulsoDocIds] = useState<Set<string>>(new Set());
  const [requests, setRequests] = useState<PartnerRequest[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [showTabConfig, setShowTabConfig] = useState(false);
  const [showContractTabConfig, setShowContractTabConfig] = useState(false);
  const [portalToken, setPortalToken] = useState<PartnerPortalToken | null>(null);
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [tokenCopied, setTokenCopied] = useState(false);
  // Parceiro global + "Todas as organizações" no topo = nenhuma das duas fontes de
  // organização existe; em vez de bloquear a ação, deixamos escolher aqui (mesmo
  // ajuste feito no Portal do Fornecedor — "criar do zero sem entidade-pai" pede
  // seletor, não beco sem saída).
  const [tokenOrgOverride, setTokenOrgOverride] = useState('');

  // Conversas (contrapartida interna do chat que o parceiro vê no próprio portal)
  const [conversations, setConversations] = useState<PartnerConversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<PartnerConversation | null>(null);
  const [messages, setMessages] = useState<PartnerMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const chatEndRef = React.useRef<HTMLDivElement>(null);

  // Contratos (contrapartida interna da aba Contratos que o parceiro vê no próprio portal)
  const [workspaceContracts, setWorkspaceContracts] = useState<Contract[]>([]);
  // Contrato aberto no detalhe embutido (null = lista). Limpa ao trocar de workspace.
  const [openContractId, setOpenContractId] = useState<string | null>(null);

  // Financeiro — a MESMA fonte que o parceiro lê (partner_ws_financials, via a
  // casca do app), agora do lado de quem PAGA. Aqui a leitura vem acompanhada
  // das ações internas que o portal do parceiro não tem: aprovar/devolver
  // medição, liberar retenção e abrir o título em Contas a Pagar.
  const [financials, setFinancials] = useState<WsFinancials>(EMPTY_FINANCIALS);
  const [financialsLoading, setFinancialsLoading] = useState(false);
  /**
   * Retenção POR CONTRATO vem de `fn_contract_retention_ledger`, não do
   * `retention` agregado do payload do parceiro. São dois cálculos diferentes:
   * o ledger exclui medição `Cancelada`, o payload não. O ledger é o que o
   * `releaseRetention` valida contra, então é ele que manda na tela que libera.
   */
  const [retentionLedgers, setRetentionLedgers] = useState<Record<string, ContractRetentionLedger>>({});
  const [measurementBusy, setMeasurementBusy] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ id: string; numero: number } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [releaseContract, setReleaseContract] = useState<Contract | null>(null);
  const measurementColumns = useTableColumns(WS_MEASUREMENT_COLUMNS, 'partnerWsMeasurementColumns');
  const installmentColumns = useTableColumns(WS_INSTALLMENT_COLUMNS, 'partnerWsInstallmentColumns');

  // Toast — §13. O manager não tinha nenhum: até aqui toda ação era silenciosa
  // ou usava console.error. As ações desta aba mudam dinheiro, então precisam
  // dizer o que fizeram.
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const apagarAvisoEm = useApagarAviso(setNotification);
  const notify = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    apagarAvisoEm(4500);
  };

  const navigateToFocus = useStore((s) => s.navigateToFocus);

  // Listas auxiliares da Construtora
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);

  // Carregamento e Mensagens
  const [loading, setLoading] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'usuarios' | 'conversas' | 'documentos' | 'contratos' | 'financeiro' | 'solicitacoes'>('usuarios');

  // Tela de listagem (KPI + tabela, ui_ux_guia_unificado.md) — filtros sobrevivem a navegação (§3)
  const [searchTerm, setSearchTerm] = usePersistedState('partnerWorkspaceList:search', '');
  const tableColumns = useTableColumns(PARTNER_COLUMNS, 'partnerWorkspaceListColumns');
  const partnerCols = useResizableColumns(PARTNER_COL_WIDTHS, 'partnerWorkspaceListColWidths');
  const wsDocColumns = useTableColumns(WS_DOC_COLUMNS, 'partnerWsDocsColumns');
  const wsDocCols = useResizableColumns(WS_DOC_COL_WIDTHS, 'partnerWsDocsColWidths');
  const wsUserColumns = useTableColumns(WS_USER_COLUMNS, 'partnerWsUsersColumns');
  const wsUserCols = useResizableColumns(WS_USER_COL_WIDTHS, 'partnerWsUsersColWidths');
  // <DocumentsTable> recebe OpuraDocument, não o vínculo — mesma derivação do portal.
  const sharedDocuments = useMemo(
    () => sharedDocs.map((sd) => sd.document).filter((d): d is OpuraDocument => !!d),
    [sharedDocs]
  );
  const [workspaceStats, setWorkspaceStats] = useState<Record<string, { users: number; documents: number; requestsOpen: number }>>({});
  const [orgNames, setOrgNames] = useState<Record<string, string>>({});

  // Modais
  const [isNewWorkspaceModalOpen, setIsNewWorkspaceModalOpen] = useState(false);
  const [newWorkspaceSupplierId, setNewWorkspaceSupplierId] = useState('');
  
  const [isInviteUserModalOpen, setIsInviteUserModalOpen] = useState(false);
  const [inviteUser, setInviteUser] = useState({
    email: '',
    name: '',
    phone: '',
    role: 'GESTOR' as PartnerRole
  });
  // Integrante em edição no painel; null = convite novo. Mesmo painel para os
  // dois (UI_PATTERNS: criar e editar registro = Sheet lateral).
  const [editingPartnerUser, setEditingPartnerUser] = useState<PartnerUser | null>(null);
  const [savingPartnerUser, setSavingPartnerUser] = useState(false);

  // Contato do fornecedor do workspace — o painel de convite se preenche com ele
  // (pedido de 16/10/2026; docs/planos/2026-10-16-parceiro-convite-contato-do-fornecedor.md).
  // O cadastro é Minha organização › Meus Fornecedores (nome do contato em Dados
  // gerais; e-mail e telefone em Endereços e contatos). `conviteAuto` = campos que
  // o preenchimento escreveu; editar à mão tira o campo dali (nunca sobrescrever).
  const [contatoConvite, setContatoConvite] = useState<ContatoDoFornecedor | null>(null);
  const [situacaoContato, setSituacaoContato] = useState<SituacaoDoContato | 'carregando'>('carregando');
  const [conviteAuto, setConviteAuto] = useState<Set<ConviteCampo>>(new Set());
  // O que está no formulário AGORA (para preencher depois do `await` sem passar
  // por cima do que a pessoa já digitou) e qual abertura do painel é a vigente
  // (resposta de uma abertura anterior não pode preencher a atual).
  const inviteUserRef = React.useRef(inviteUser);
  inviteUserRef.current = inviteUser;
  const aberturaConviteRef = React.useRef(0);

  const abrirConvite = async () => {
    const formVazio = { email: '', name: '', phone: '', role: 'GESTOR' as PartnerRole };
    const abertura = ++aberturaConviteRef.current;
    setEditingPartnerUser(null);
    setInviteUser(formVazio);
    inviteUserRef.current = formVazio;
    setConviteAuto(new Set());
    setContatoConvite(null);
    setSituacaoContato('carregando');
    setIsInviteUserModalOpen(true);
    if (!selectedWorkspace) { setSituacaoContato('sem-cadastro'); return; }

    // A lista carregada cobre a org do topo; workspace compartilhado de outra org
    // pode ter o fornecedor fora dela — aí busca o cadastro pelo id.
    const supplierId = selectedWorkspace.supplier_id;
    const daLista = suppliers.find(s => s.id === supplierId) ?? null;
    let fornecedor = daLista;
    if (!fornecedor) {
      // Falhar a leitura não pode travar o convite: vira "sem cadastro" e o
      // usuário preenche à mão, como antes.
      try { fornecedor = await supplierService.getById(supplierId); } catch { fornecedor = null; }
    }
    if (abertura !== aberturaConviteRef.current) return;

    const contato = contatoDoFornecedor(fornecedor);
    const situacao = situacaoDoContato(contato, partnerUsers.map(u => u.email));
    setContatoConvite(contato);
    setSituacaoContato(situacao);
    // Sem e-mail ainda preenche nome e telefone (o e-mail a pessoa digita); só o
    // contato que JÁ é integrante não preenche — seria convidar a mesma pessoa.
    if ((situacao === 'disponivel' || situacao === 'sem-email') && contato) {
      // Preenche só o que ainda está vazio: o que já foi digitado fica.
      const r = preencherComContato(inviteUserRef.current, new Set(), contato);
      setInviteUser(r.form);
      setConviteAuto(r.auto);
    }
  };

  /** "Usar este contato" — o usuário pediu o contato: repõe mesmo o que foi editado. */
  const usarContatoNoConvite = () => {
    if (!contatoConvite) return;
    const r = preencherComContato(inviteUser, conviteAuto, contatoConvite, true);
    setInviteUser(r.form);
    setConviteAuto(r.auto);
  };

  const editarCampoDoConvite = (campo: ConviteCampo, valor: string) => {
    setInviteUser(prev => ({ ...prev, [campo]: valor }));
    if (!editingPartnerUser) setConviteAuto(prev => marcarEditado(prev, campo));
  };

  const abrirEdicao = (user: PartnerUser) => {
    setEditingPartnerUser(user);
    setInviteUser({ email: user.email, name: user.name, phone: user.phone || '', role: user.role });
    setConviteAuto(new Set());
    setIsInviteUserModalOpen(true);
  };
  const fecharPainelIntegrante = () => {
    aberturaConviteRef.current += 1;   // descarta preenchimento ainda a caminho
    setIsInviteUserModalOpen(false);
    setEditingPartnerUser(null);
  };

  const [isShareDocModalOpen, setIsShareDocModalOpen] = useState(false);
  const [docToShareId, setDocToShareId] = useState('');

  // Promover anexo de solicitação a documento formal do GED (Onda 5)
  const [promotingAttachmentPath, setPromotingAttachmentPath] = useState<string | null>(null);
  const [promoteDocName, setPromoteDocName] = useState('');
  const [promoteDocCategoria, setPromoteDocCategoria] = useState('engenharia');
  const [promoting, setPromoting] = useState(false);

  // Relevância do seletor de documentos (Onda 2): projetos onde o fornecedor do workspace tem contrato ativo
  const [relevantProjectIds, setRelevantProjectIds] = useState<string[]>([]);

  // Recarregar só a lista de parceiros (botão de atualizar da toolbar)
  const refreshWorkspaces = async () => {
    setLoading(true);
    try {
      const wss = await partnerService.listWorkspaces(organizationId);
      setWorkspaces(wss);
    } catch (err) {
      console.error('Erro ao atualizar parceiros:', err);
    } finally {
      setLoading(false);
    }
  };

  // 1. Carregar workspaces e fornecedores iniciais
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        setLoading(true);
        const wss = await partnerService.listWorkspaces(organizationId);
        setWorkspaces(wss);

        // Carrega fornecedores ativos da org usando o serviço correto (que inclui globais/locais)
        const sups = await supplierService.listSuppliers(organizationId);
        setSuppliers(sups || []);

        // Nomes de organização, para a coluna "Organização" da tabela (workspace pode ser
        // de qualquer organização quando "Todas as organizações" está selecionado)
        try {
          const orgs = await organizationService.listOrganizations();
          setOrgNames(Object.fromEntries(orgs.map((o: any) => [o.id, o.name])));
        } catch (err) {
          console.error('Erro ao carregar nomes de organizações:', err);
        }

        // Carrega documentos ativos da org (sem filtro quando "Todas as organizações" está selecionado)
        let docsQuery = supabase
          .from('opura_documents')
          .select('id, nome, categoria, supplier_id, project_id');
        if (organizationId) {
          docsQuery = docsQuery.eq('organization_id', organizationId);
        }
        const { data: docs } = await docsQuery;
        setDocuments(docs || []);
      } catch (err) {
        console.error('Erro ao carregar workspaces:', err);
      } finally {
        setLoading(false);
      }
    };
    loadInitialData();
  }, [organizationId]);

  // 1.1 Contagens por workspace (usuários / documentos / solicitações abertas) para a tabela e os KPIs
  useEffect(() => {
    if (workspaces.length === 0) {
      setWorkspaceStats({});
      return;
    }
    const ids = workspaces.map((w) => w.id);
    (async () => {
      try {
        const [{ data: users }, { data: docs }, { data: reqs }] = await Promise.all([
          supabase.from('partner_users').select('partner_workspace_id').in('partner_workspace_id', ids),
          supabase.from('partner_shared_documents').select('partner_workspace_id').in('partner_workspace_id', ids),
          supabase.from('partner_requests').select('partner_workspace_id, status').in('partner_workspace_id', ids),
        ]);
        const stats: Record<string, { users: number; documents: number; requestsOpen: number }> = {};
        ids.forEach((id) => { stats[id] = { users: 0, documents: 0, requestsOpen: 0 }; });
        (users || []).forEach((u: any) => { if (stats[u.partner_workspace_id]) stats[u.partner_workspace_id].users++; });
        (docs || []).forEach((d: any) => { if (stats[d.partner_workspace_id]) stats[d.partner_workspace_id].documents++; });
        (reqs || []).forEach((r: any) => {
          if (stats[r.partner_workspace_id] && (r.status === 'ABERTO' || r.status === 'EM_ANALISE')) {
            stats[r.partner_workspace_id].requestsOpen++;
          }
        });
        setWorkspaceStats(stats);
      } catch (err) {
        console.error('Erro ao carregar contagens dos parceiros:', err);
      }
    })();
  }, [workspaces]);

  // 2. Recarregar dados ao selecionar outro workspace
  useEffect(() => {
    setTokenOrgOverride('');
    setOpenContractId(null);
    if (!selectedWorkspace) return;

    const loadWorkspaceDetails = async () => {
      try {
        const users = await partnerService.listPartnerUsers(selectedWorkspace.id);
        setPartnerUsers(users);
        // A lista tem que mostrar o que o PARCEIRO recebe — não só os vínculos avulsos.
        // listSharedDocuments enxerga apenas partner_shared_documents, então um workspace
        // que recebe tudo por PASTA aparecia com a lista vazia, sem o admin ter como ver
        // quais arquivos o fornecedor está enxergando. A árvore é a mesma fonte do portal.
        const [tree, avulsos] = await Promise.all([
          partnerService.listSharedDocumentTree(selectedWorkspace.id),
          partnerService.listSharedDocuments(selectedWorkspace.id),
        ]);
        setSharedDocs(tree.documents);
        // Só o vínculo avulso pode ser revogado individualmente; o que vem por pasta
        // só sai removendo a pasta (senão o botão mentiria: apagaria linha nenhuma).
        setAvulsoDocIds(new Set(avulsos.map((sd) => sd.document_id)));
        setSharedFolders(await partnerService.listSharedFolders(selectedWorkspace.id));
        const reqs = await partnerService.listRequests(selectedWorkspace.id);
        setRequests(reqs);

        // Obras onde este fornecedor tem contrato ativo, para priorizar documentos relevantes no seletor
        const { data: cts } = await supabase
          .from('contracts')
          .select('project_id')
          .eq('supplier_id', selectedWorkspace.supplier_id);
        setRelevantProjectIds((cts || []).map((c: any) => c.project_id).filter(Boolean));

        const tok = await partnerPortalTokenService.getTokenForWorkspace(selectedWorkspace.id);
        setPortalToken(tok);

        const convs = await partnerService.listConversations(selectedWorkspace.id);
        setConversations(convs);
        setSelectedConversation(convs.length > 0 ? convs[0] : null);

        // Mesma consulta que o parceiro enxerga (no app e pelo link) — se o lado
        // interno listar por outro caminho, os dois voltam a divergir.
        setWorkspaceContracts(await partnerService.listContracts(selectedWorkspace.id) as Contract[]);
      } catch (err) {
        console.error('Erro ao carregar detalhes do workspace:', err);
      }
    };

    loadWorkspaceDetails();
  }, [selectedWorkspace]);

  // 2b. Financeiro do workspace — carregado só quando a aba abre (é a única que
  // faz duas rodadas de consulta: o payload + um ledger de retenção por contrato).
  const carregarFinanceiro = React.useCallback(async (workspaceId: string, contratos: Contract[]) => {
    setFinancialsLoading(true);
    try {
      const [payload, ledgers] = await Promise.all([
        partnerService.listFinancials(workspaceId),
        // allSettled: contrato cujo ledger falhe (RLS, id órfão) não pode derrubar
        // a aba inteira — ele aparece sem os números de retenção, os outros seguem.
        Promise.allSettled(contratos.map((c) => contractService.getRetentionLedger(c.id))),
      ]);
      setFinancials(payload);
      const porContrato: Record<string, ContractRetentionLedger> = {};
      ledgers.forEach((res, i) => {
        if (res.status === 'fulfilled') porContrato[contratos[i].id] = res.value;
        else console.error('[PARTNER FINANCEIRO] ledger de retenção falhou para', contratos[i].id, res.reason);
      });
      setRetentionLedgers(porContrato);
    } catch (err) {
      console.error('Erro ao carregar financeiro do parceiro:', err);
      notify('Não foi possível carregar o financeiro deste parceiro.', 'error');
    } finally {
      setFinancialsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeSubTab !== 'financeiro' || !selectedWorkspace) return;
    carregarFinanceiro(selectedWorkspace.id, workspaceContracts);
  }, [activeSubTab, selectedWorkspace, workspaceContracts, carregarFinanceiro]);

  /**
   * Aprovar medição. Recarrega o bloco inteiro em vez de atualizar o array local
   * (§22) porque `approveMeasurement` dispara `syncMeasurementToFinance`: nasce
   * uma PARCELA no servidor que o cliente não tem como construir. É a exceção
   * que a própria §22 prevê ("operação afeta itens de forma não previsível").
   */
  const handleApproveMeasurement = async (m: WsFinancials['measurements'][number]) => {
    const ok = await confirm({
      title: `Aprovar medição nº ${m.number}?`,
      message: `Líquido de ${formatMoney(m.net_value)}. A aprovação lança o valor em Contas a Pagar, dividido conforme o parcelamento do contrato.`,
      variant: 'default',
      confirmLabel: 'Aprovar',
    });
    if (!ok) return;
    setMeasurementBusy(m.id);
    try {
      await contractService.approveMeasurement(m.id, currentUserEmail || 'Equipe Construtora');
      // NÃO dizer "o título aparece abaixo". Medido em 09/09/2026 aprovando uma
      // medição de R$ 1,00 em produção: `syncMeasurementToFinance` gerou 24
      // lançamentos com `source_system='PROJECT'` e `reference_id` próprio —
      // e `partner_ws_financials` só reconhece 'CONTRACT_*' (por
      // `reference_id LIKE contract_id||'%'`) ou 'CONTRACT_MEASUREMENT' (por id
      // de medição). Nenhum dos dois ramos pega o que a aprovação de fato cria,
      // então a lista abaixo NÃO muda. O lançamento existe e está em Contas a
      // Pagar; a lista é que é cega para ele.
      notify('Medição aprovada. O lançamento foi para Contas a Pagar — a lista abaixo não muda, porque só mostra parcelas do próprio contrato.');
      if (selectedWorkspace) await carregarFinanceiro(selectedWorkspace.id, workspaceContracts);
    } catch (e) {
      notify(`Erro ao aprovar: ${e instanceof Error ? e.message : 'tente novamente.'}`, 'error');
    } finally {
      setMeasurementBusy(null);
    }
  };

  const handleRejectMeasurement = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    setMeasurementBusy(rejectTarget.id);
    try {
      const atualizada = await contractService.rejectMeasurement(rejectTarget.id, rejectReason.trim());
      // Devolver não mexe em título nenhum — aqui o estado local basta (§22).
      setFinancials((prev) => ({
        ...prev,
        measurements: prev.measurements.map((m) => (m.id === atualizada.id ? { ...m, status: atualizada.status } : m)),
      }));
      notify('Medição devolvida ao parceiro para correção.');
      setRejectTarget(null);
      setRejectReason('');
    } catch (e) {
      notify(`Erro ao devolver: ${e instanceof Error ? e.message : 'tente novamente.'}`, 'error');
    } finally {
      setMeasurementBusy(null);
    }
  };

  /** Rótulo curto do contrato para as células — o payload traz só o `contract_id`. */
  const contractLabelById = useMemo(() => {
    const m = new Map<string, string>();
    financials.contracts.forEach((c) => m.set(c.id, c.title ? `Nº ${c.number} · ${c.title}` : `Nº ${c.number}`));
    return m;
  }, [financials.contracts]);

  /**
   * Título quitado. MESMO predicado que o parceiro vê no próprio portal
   * (PartnerPortal.tsx, aba Financeiro) — o payload não traz o `effective_status`
   * de `vw_payables`, e inventar um segundo critério aqui faria a mesma parcela
   * aparecer "Pendente" de um lado e "Paga" do outro.
   */
  const parcelaQuitada = (t: WsFinancials['installments'][number]) => situacaoDaParcela(t) === 'PAGA';
  const parcelaCancelada = (t: WsFinancials['installments'][number]) => situacaoDaParcela(t) === 'CANCELADA';

  const financeiroKpis = useMemo(() => {
    // Cancelada não é aberta nem paga (até 28/09/2026 caía em "pago").
    const emAberto = financials.installments.filter((t) => situacaoDaParcela(t) === 'ABERTA');
    const quitadas = financials.installments.filter(parcelaQuitada);
    const aguardando = financials.measurements.filter((m) => m.status === 'Em Análise');
    // Soma dos LEDGERS, não do `retention` agregado do payload (ver comentário
    // do estado `retentionLedgers`).
    const saldoRetido = Object.values(retentionLedgers).reduce((s, l) => s + Number(l.balance ?? 0), 0);
    return {
      emAbertoValor: emAberto.reduce((s, t) => s + Number(t.amount ?? 0), 0),
      emAbertoQtd: emAberto.length,
      pagoValor: quitadas.reduce((s, t) => s + Number(t.amount ?? 0), 0),
      aguardandoQtd: aguardando.length,
      aguardandoValor: aguardando.reduce((s, m) => s + Number(m.net_value ?? 0), 0),
      saldoRetido,
    };
  }, [financials.installments, financials.measurements, retentionLedgers]);

  const medicoesAguardando = useMemo(
    () => financials.measurements.filter((m) => m.status === 'Em Análise').length,
    [financials.measurements],
  );

  // Sem coluna clicada, a ordem é a que o núcleo já devolve (medição por número
  // DESC, parcela por vencimento DESC) — não se reordena de graça.
  const medicoesOrdenadas = useMemo(() => {
    const col = measurementColumns.sortColumn;
    if (!col) return financials.measurements;
    const dir = measurementColumns.sortDirection === 'asc' ? 1 : -1;
    const valor = (m: WsFinancials['measurements'][number]): string | number => {
      switch (col) {
        case 'contrato': return (contractLabelById.get(m.contract_id) ?? '').toLowerCase();
        case 'numero': return m.number;
        case 'status': return m.status;
        case 'bruto': return Number(m.total_value ?? 0);
        case 'retencao': return Number(m.retention_value ?? 0);
        case 'liquido': return Number(m.net_value ?? 0);
        default: return '';
      }
    };
    return [...financials.measurements].sort((a, b) => {
      const va = valor(a), vb = valor(b);
      return va < vb ? -dir : va > vb ? dir : 0;
    });
  }, [financials.measurements, measurementColumns.sortColumn, measurementColumns.sortDirection, contractLabelById]);

  const parcelasOrdenadas = useMemo(() => {
    const col = installmentColumns.sortColumn;
    if (!col) return financials.installments;
    const dir = installmentColumns.sortDirection === 'asc' ? 1 : -1;
    const valor = (t: WsFinancials['installments'][number]): string | number => {
      switch (col) {
        case 'vencimento': return t.transaction_date ?? '';
        case 'descricao': return (t.description ?? '').toLowerCase();
        case 'origem': return payableOrigemLabel(t.source_system).toLowerCase();
        case 'status': return parcelaQuitada(t) ? 'PAGO' : parcelaCancelada(t) ? 'CANCELADO' : (t.business_status ?? 'PREVISTO');
        case 'valor': return Number(t.amount ?? 0);
        default: return '';
      }
    };
    return [...financials.installments].sort((a, b) => {
      const va = valor(a), vb = valor(b);
      return va < vb ? -dir : va > vb ? dir : 0;
    });
  }, [financials.installments, installmentColumns.sortColumn, installmentColumns.sortDirection]);

  // 3. Mensagens do canal selecionado + Realtime
  useEffect(() => {
    if (!selectedConversation || !selectedWorkspace) return;

    const loadMessages = async () => {
      const msgs = await partnerService.listMessages(selectedWorkspace.id, selectedConversation.id);
      setMessages(msgs);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    };

    loadMessages();

    const channel = supabase
      .channel(`partner-admin-chat-${selectedConversation.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'partner_messages',
          filter: `conversation_id=eq.${selectedConversation.id}`
        },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as PartnerMessage]);
          setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedConversation, selectedWorkspace]);

  // Responder no canal do parceiro (lado interno)
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedConversation) return;

    try {
      await partnerService.sendMessage({
        conversation_id: selectedConversation.id,
        sender_email: currentUserEmail || 'equipe@construtora',
        sender_name: 'Equipe Construtora',
        sender_type: 'INTERNAL',
        message: newMessage,
        attachments: []
      });
      setNewMessage('');
    } catch (err) {
      console.error('Erro ao enviar mensagem:', err);
    }
  };

  // "Ver PDF": uma regra só para as duas visões — utils/contractFileUrl.ts.
  const getContractFileUrl = urlDoPdfDoContrato;

  // Fonte da organização que vai administrar o link: seletor do topo → organização
  // do próprio workspace → organização que já gerou o token (regenerar) → escolha
  // manual no modal (só quando nenhuma das anteriores existe).
  const derivedTokenOrgId = organizationId || selectedWorkspace?.organization_id || portalToken?.org_id || '';
  const effectiveTokenOrgId = derivedTokenOrgId || tokenOrgOverride;

  // Abas visíveis do portal para ESTE parceiro — mesmo desenho do Portal do
  // Fornecedor (SupplierDashboard, `suppliers.settings.supplierPortalTabs`),
  // gravado em `partner_workspaces.settings.partnerPortalTabs`.
  const enabledPortalTabs = useMemo(
    () => enabledPartnerPortalTabs(selectedWorkspace?.settings),
    [selectedWorkspace?.settings],
  );
  const ocultaParaParceiro = (id: PartnerPortalTabId) => !enabledPortalTabs.includes(id);

  // Sub-abas do detalhe do contrato liberadas — uma lista por workspace, vale
  // para TODOS os contratos do parceiro (decisão do usuário em 03/10/2026),
  // gravada em `partner_workspaces.settings.partnerContractTabs`.
  const enabledContractTabs = useMemo(
    () => enabledPartnerContractTabs(selectedWorkspace?.settings),
    [selectedWorkspace?.settings],
  );

  // Grava UMA lista de abas preservando o resto de `settings` (a outra lista
  // inclusive) — as duas engrenagens passam por aqui.
  const salvarAbas = async (chave: string, next: readonly string[]) => {
    if (!selectedWorkspace) return;
    try {
      const updated = await partnerService.updateWorkspaceSettings(selectedWorkspace.id, {
        ...(selectedWorkspace.settings || {}),
        [chave]: next,
      });
      setSelectedWorkspace(prev => (prev && prev.id === updated.id ? { ...prev, settings: updated.settings } : prev));
      setWorkspaces(prev => prev.map(w => (w.id === updated.id ? { ...w, settings: updated.settings } : w)));
    } catch (err) {
      console.error('Erro ao salvar abas do parceiro:', err);
      const msg = (err as { message?: string } | null)?.message;
      showToast(msg ? `Erro ao salvar configuração de abas: ${msg}` : 'Erro ao salvar configuração de abas.', 'error');
    }
  };

  const togglePortalTabVisibility = (id: PartnerPortalTabId) =>
    salvarAbas(PARTNER_PORTAL_TABS_KEY, togglePartnerPortalTab(enabledPortalTabs, id));

  const toggleContractTabVisibility = (id: PartnerContractTabId) =>
    salvarAbas(PARTNER_CONTRACT_TABS_KEY, togglePartnerContractTab(enabledContractTabs, id));

  // Gerar/regenerar o link de acesso público do workspace selecionado
  const handleGenerateToken = async () => {
    if (!selectedWorkspace || !effectiveTokenOrgId) return;
    setTokenLoading(true);
    try {
      await partnerPortalTokenService.generateToken(selectedWorkspace.id, effectiveTokenOrgId);
      const tok = await partnerPortalTokenService.getTokenForWorkspace(selectedWorkspace.id);
      setPortalToken(tok);
    } catch (err) {
      console.error('Erro ao gerar link do portal:', err);
      if (isRequestTimeout(err)) {
        // O navegador desistiu, mas o upsert pode ter completado no servidor.
        // Antes de acusar erro, reconsulta: token diferente do que havia = gerou.
        const anterior = portalToken?.token ?? null;
        const tok = await partnerPortalTokenService.getTokenForWorkspace(selectedWorkspace.id).catch(() => null);
        if (tok && tok.token !== anterior) {
          setPortalToken(tok);
          showToast('O servidor demorou a responder, mas o link foi gerado.', 'success');
        } else {
          showToast('O servidor não respondeu em 20 segundos. Tente gerar o link novamente.', 'error');
        }
      } else {
        const msg = (err as { message?: string } | null)?.message;
        showToast(msg ? `Erro ao gerar o link de acesso: ${msg}` : 'Erro ao gerar o link de acesso.', 'error');
      }
    } finally {
      setTokenLoading(false);
    }
  };

  const handleCopyPortalLink = async () => {
    if (!portalToken) return;
    const url = partnerPortalTokenService.buildPortalUrl(portalToken.token);
    await navigator.clipboard.writeText(url);
    setTokenCopied(true);
    setTimeout(() => setTokenCopied(false), 2000);
  };

  const handleRevokeToken = async () => {
    if (!selectedWorkspace || !portalToken) return;
    const ok = await confirm({
      title: 'Revogar acesso ao portal?',
      message: 'O parceiro perderá o acesso via link imediatamente.',
      variant: 'warning',
      confirmLabel: 'Revogar',
    });
    if (!ok) return;
    setTokenLoading(true);
    try {
      // Usa o org_id já gravado no próprio token (quem gerou), em vez do filtro de
      // organização atual da tela — evita falhar quando se está em "Todas as organizações".
      await partnerPortalTokenService.revokeToken(selectedWorkspace.id, portalToken.org_id);
      setPortalToken(null);
    } catch (err) {
      console.error('Erro ao revogar link:', err);
      if (isRequestTimeout(err)) {
        // Mesmo caso do gerar: o navegador desistiu, o servidor pode ter revogado.
        const tok = await partnerPortalTokenService.getTokenForWorkspace(selectedWorkspace.id).catch(() => portalToken);
        if (!tok) {
          setPortalToken(null);
          showToast('O servidor demorou a responder, mas o link foi revogado.', 'success');
        } else {
          showToast('O servidor não respondeu em 20 segundos. Tente revogar o link novamente.', 'error');
        }
      } else {
        const msg = (err as { message?: string } | null)?.message;
        showToast(msg ? `Erro ao revogar o link: ${msg}` : 'Erro ao revogar o link.', 'error');
      }
    } finally {
      setTokenLoading(false);
    }
  };

  // Ativar Workspace
  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkspaceSupplierId) return;

    // Com "Todas as organizações" selecionado (organizationId vazio), cruza com o
    // cadastro do próprio fornecedor: se ele já pertence a uma organização específica,
    // usa essa organização automaticamente. Se o fornecedor também for global
    // ("Todas as Organizações"), o workspace nasce global também (organization_id
    // NULL) — mesmo conceito já usado em suppliers.organization_id, sem perguntar nada.
    const selectedSupplier = suppliers.find((s) => s.id === newWorkspaceSupplierId);
    const targetOrgId: string | null = organizationId || selectedSupplier?.organization_id || null;

    try {
      const created = await partnerService.saveWorkspace({
        organization_id: targetOrgId,
        supplier_id: newWorkspaceSupplierId,
        is_active: true,
        settings: {}
      });

      // Recarrega lista
      const wss = await partnerService.listWorkspaces(organizationId);
      setWorkspaces(wss);
      const matched = wss.find(w => w.id === created.id);
      if (matched) setSelectedWorkspace(matched);
      setIsNewWorkspaceModalOpen(false);
      setNewWorkspaceSupplierId('');
    } catch (err) {
      console.error('Erro ao ativar workspace:', err);
    }
  };

  // Envia (ou reenvia) o convite por e-mail de um integrante — link para criar a
  // senha e o endereço /portal-parceiro. Plano 2026-10-03-portal-parceiro-acesso-por-email.
  const [sendingInviteId, setSendingInviteId] = useState<string | null>(null);
  const handleSendInvite = async (user: PartnerUser) => {
    setSendingInviteId(user.id);
    try {
      const { kind } = await partnerService.invitePartnerUser(user.id);
      const agora = new Date().toISOString();
      setPartnerUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, invited_at: agora } : u)));
      showToast(
        kind === 'invite'
          ? `Convite enviado para ${user.email}.`
          : `Convite enviado para ${user.email}. O e-mail já tinha cadastro: o link é para redefinir a senha.`,
        'success',
      );
    } catch (err) {
      console.error('Erro ao enviar convite do parceiro:', err);
      const msg = (err as { message?: string } | null)?.message;
      showToast(`Integrante salvo, mas o convite não foi enviado${msg ? `: ${msg}` : '.'}`, 'error');
    } finally {
      setSendingInviteId(null);
    }
  };

  // Convidar Usuário Parceiro
  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkspace) return;

    // Edição: nome, telefone e perfil. O e-mail é o login do integrante — trocar
    // exige novo convite, então não muda aqui.
    if (editingPartnerUser) {
      setSavingPartnerUser(true);
      try {
        const updated = await partnerService.savePartnerUser({
          id: editingPartnerUser.id,
          name: inviteUser.name.trim(),
          phone: inviteUser.phone,
          role: inviteUser.role,
        });
        setPartnerUsers((prev) => prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        fecharPainelIntegrante();
        showToast('Integrante atualizado.', 'success');
      } catch (err) {
        console.error('Erro ao editar integrante do parceiro:', err);
        const msg = (err as { message?: string } | null)?.message;
        showToast(msg ? `Erro ao salvar integrante: ${msg}` : 'Erro ao salvar integrante.', 'error');
      } finally {
        setSavingPartnerUser(false);
      }
      return;
    }

    try {
      const created = await partnerService.savePartnerUser({
        partner_workspace_id: selectedWorkspace.id,
        email: inviteUser.email,
        name: inviteUser.name,
        phone: inviteUser.phone,
        role: inviteUser.role,
        is_active: true
      });
      setPartnerUsers((prev) => [...prev, created]);
      fecharPainelIntegrante();
      setInviteUser({ email: '', name: '', phone: '', role: 'GESTOR' });
      // O integrante já está gravado; o e-mail vai em seguida. Falha no envio
      // não desfaz o cadastro — dá para reenviar pela linha.
      await handleSendInvite(created);
    } catch (err) {
      console.error('Erro ao convidar usuário do parceiro:', err);
      const msg = (err as { message?: string } | null)?.message;
      showToast(msg ? `Erro ao convidar integrante: ${msg}` : 'Erro ao convidar integrante.', 'error');
    }
  };

  // Desativar Usuário Parceiro
  const handleToggleUserActive = async (user: PartnerUser) => {
    try {
      const updated = await partnerService.savePartnerUser({
        ...user,
        is_active: !user.is_active
      });
      setPartnerUsers((prev) => prev.map(u => u.id === user.id ? updated : u));
    } catch (err) {
      console.error('Erro ao alterar status do usuário:', err);
    }
  };

  // Excluir Usuário Parceiro
  const handleDeleteUser = async (id: string) => {
    try {
      await partnerService.deletePartnerUser(id);
      setPartnerUsers((prev) => prev.filter(u => u.id !== id));
    } catch (err) {
      console.error('Erro ao excluir usuário:', err);
    }
  };

  // Documentos recomendados (fornecedor do workspace direto no doc, ou obra com contrato ativo com ele)
  // vs. os demais agrupados por categoria — evita um <select> plano com todos os documentos da org (Onda 2)
  const { recommendedDocs, docsByCategoria } = useMemo(() => {
    if (!selectedWorkspace) {
      return { recommendedDocs: [] as any[], docsByCategoria: {} as Record<string, any[]> };
    }
    const isRelevant = (d: any) =>
      d.supplier_id === selectedWorkspace.supplier_id ||
      (d.project_id && relevantProjectIds.includes(d.project_id));

    const recommended = documents.filter(isRelevant);
    const rest = documents.filter((d) => !isRelevant(d));
    const byCategoria: Record<string, any[]> = {};
    rest.forEach((d) => {
      const key = d.categoria || 'outros';
      if (!byCategoria[key]) byCategoria[key] = [];
      byCategoria[key].push(d);
    });
    return { recommendedDocs: recommended, docsByCategoria: byCategoria };
  }, [documents, selectedWorkspace, relevantProjectIds]);

  // Compartilhar Documento
  const handleShareDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkspace || !docToShareId) return;

    try {
      await partnerService.shareDocument(selectedWorkspace.id, docToShareId, 'Membro Construtora');
      // Recarrega pela MESMA fonte da carga inicial (a árvore). Recarregar por
      // listSharedDocuments — o select cru — devolvia só os vínculos avulsos:
      // compartilhar um arquivo fazia sumir da lista tudo que chega por PASTA, e
      // o payload cru não traz `project_name`, então a coluna "Obra Vinculada"
      // esvaziava junto. Some ao trocar de workspace, o que esconde o defeito.
      const [tree, avulsos] = await Promise.all([
        partnerService.listSharedDocumentTree(selectedWorkspace.id),
        partnerService.listSharedDocuments(selectedWorkspace.id),
      ]);
      setSharedDocs(tree.documents);
      setAvulsoDocIds(new Set(avulsos.map((sd) => sd.document_id)));
      setIsShareDocModalOpen(false);
      setDocToShareId('');
    } catch (err) {
      console.error('Erro ao compartilhar documento:', err);
    }
  };

  // Remover Compartilhamento de Documento
  const handleUnshareDoc = async (docId: string) => {
    if (!selectedWorkspace) return;
    try {
      await partnerService.unshareDocument(selectedWorkspace.id, docId);
      setSharedDocs((prev) => prev.filter(sd => sd.document_id !== docId));
    } catch (err) {
      console.error('Erro ao remover compartilhamento:', err);
    }
  };

  // Remover Compartilhamento de Pasta — o parceiro perde a pasta inteira de uma vez.
  const handleUnshareFolder = async (folderId: string, folderName: string) => {
    if (!selectedWorkspace) return;
    const ok = await confirm({
      title: 'Remover compartilhamento da pasta?',
      message: `O parceiro deixará de ver a pasta "${folderName}", suas subpastas e todo o conteúdo delas.`,
      variant: 'danger',
      confirmLabel: 'Remover',
    });
    if (!ok) return;
    try {
      await partnerService.unshareFolder(selectedWorkspace.id, folderId);
      setSharedFolders((prev) => prev.filter((sf) => sf.folder_id !== folderId));
    } catch (err) {
      console.error('Erro ao remover compartilhamento de pasta:', err);
    }
  };

  // Responder/Atualizar status de solicitação
  const handleUpdateRequestStatus = async (req: PartnerRequest, status: PartnerRequest['status']) => {
    try {
      const updated = await partnerService.saveRequest({
        ...req,
        status: status
      });
      setRequests((prev) => prev.map(r => r.id === req.id ? updated : r));
    } catch (err) {
      console.error('Erro ao atualizar status da solicitação:', err);
    }
  };

  // Baixar um anexo enviado pelo parceiro numa solicitação
  const handleDownloadAttachment = async (path: string) => {
    try {
      const url = await partnerService.getAttachmentDownloadUrl(path);
      window.open(url, '_blank', 'noreferrer');
    } catch (err) {
      console.error('Erro ao baixar anexo:', err);
    }
  };

  // Abrir um documento GED compartilhado (bucket privado, precisa de link assinado)
  const handleViewSharedDocument = async (storagePath: string) => {
    try {
      const url = await partnerService.getDocumentDownloadUrl(storagePath);
      window.open(url, '_blank', 'noreferrer');
    } catch (err) {
      console.error('Erro ao abrir documento:', err);
      alert('Erro ao gerar link de acesso ao documento.');
    }
  };

  // Abrir modal de promoção do anexo a documento formal do GED
  const openPromoteModal = (path: string) => {
    const rawName = path.split('/').pop()?.replace(/^\d+_/, '') || 'Documento do Parceiro';
    setPromotingAttachmentPath(path);
    setPromoteDocName(rawName);
    setPromoteDocCategoria('engenharia');
  };

  // Confirmar promoção do anexo a documento formal do GED (decisão manual do time interno).
  // opura_documents é sempre de uma organização específica, então precisa de uma resolvida
  // mesmo quando o workspace do parceiro é global.
  const handleConfirmPromote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkspace || !promotingAttachmentPath || !promoteDocName.trim()) return;

    const promoteOrgId = organizationId || selectedWorkspace.organization_id;
    if (!promoteOrgId) {
      alert('Selecione uma organização específica no topo do sistema para promover este anexo ao GED de um parceiro global.');
      return;
    }

    setPromoting(true);
    try {
      await partnerService.promoteAttachmentToDocument(
        selectedWorkspace.id,
        promotingAttachmentPath,
        promoteDocName.trim(),
        promoteDocCategoria as any,
        'Membro Construtora',
        promoteOrgId
      );
      setPromotingAttachmentPath(null);
      alert('Documento promovido ao GED com sucesso.');
    } catch (err: any) {
      console.error('Erro ao promover anexo:', err);
      alert(err.message || 'Erro ao promover anexo a documento do GED.');
    } finally {
      setPromoting(false);
    }
  };

  // KPIs da tela de listagem (§4.2 — "Total" em destaque + decomposição)
  const kpis = useMemo(() => ({
    total: workspaces.length,
    ativos: workspaces.filter((w) => w.is_active).length,
    comUsuarios: workspaces.filter((w) => (workspaceStats[w.id]?.users || 0) > 0).length,
    globais: workspaces.filter((w) => !w.organization_id).length,
  }), [workspaces, workspaceStats]);

  const filteredWorkspaces = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let result = workspaces.filter((w) =>
      !q || (w.supplier_name || '').toLowerCase().includes(q)
    );

    return result.sort((a, b) => {
      if (tableColumns.sortColumn) {
        let cmp = 0;
        switch (tableColumns.sortColumn) {
          case 'supplier':
            cmp = (a.supplier_name || '').localeCompare(b.supplier_name || '');
            break;
          case 'organization': {
            const orgA = a.organization_id ? (orgNames[a.organization_id] || '') : 'Todas as Organizações';
            const orgB = b.organization_id ? (orgNames[b.organization_id] || '') : 'Todas as Organizações';
            cmp = orgA.localeCompare(orgB);
            break;
          }
          case 'users':
            cmp = (workspaceStats[a.id]?.users || 0) - (workspaceStats[b.id]?.users || 0);
            break;
          case 'documents':
            cmp = (workspaceStats[a.id]?.documents || 0) - (workspaceStats[b.id]?.documents || 0);
            break;
          case 'requests':
            cmp = (workspaceStats[a.id]?.requestsOpen || 0) - (workspaceStats[b.id]?.requestsOpen || 0);
            break;
          case 'status':
            cmp = Number(a.is_active) - Number(b.is_active);
            break;
        }
        return tableColumns.sortDirection === 'asc' ? cmp : -cmp;
      }
      return (a.supplier_name || '').localeCompare(b.supplier_name || '');
    });
  }, [workspaces, searchTerm, tableColumns.sortColumn, tableColumns.sortDirection, workspaceStats, orgNames]);

  // Ativar/desativar direto da tabela, sem precisar abrir o detalhe
  // "Remover" (não "excluir"): o que sai é o ACESSO do fornecedor ao portal — o
  // cadastro dele em Suprimentos continua intacto. Diferente de desativar, porém,
  // leva junto tudo que pende do workspace (cascata no banco), então a confirmação
  // enumera o que será perdido em vez de perguntar só "tem certeza?".
  const handleDeleteWorkspace = async (ws: PartnerWorkspace) => {
    let impacto: Awaited<ReturnType<typeof partnerService.getWorkspaceDeletionImpact>> | null = null;
    try {
      impacto = await partnerService.getWorkspaceDeletionImpact(ws.id);
    } catch (err) {
      console.error('Erro ao levantar o impacto da exclusão:', err);
    }

    const perdas = impacto
      ? [
          impacto.users > 0 && `${impacto.users} usuário(s) do parceiro`,
          impacto.conversations > 0 && `${impacto.conversations} conversa(s) e todas as mensagens`,
          impacto.requests > 0 && `${impacto.requests} solicitação(ões)`,
          impacto.sharedDocuments > 0 && `${impacto.sharedDocuments} documento(s) compartilhado(s)`,
          impacto.sharedFolders > 0 && `${impacto.sharedFolders} pasta(s) compartilhada(s)`,
          impacto.hasToken && 'o link de acesso (deixa de funcionar na hora)',
        ].filter(Boolean)
      : [];

    const ok = await confirm({
      title: `Remover o parceiro ${ws.supplier_name}?`,
      message: perdas.length > 0
        ? `Isto remove junto, sem desfazer: ${perdas.join('; ')}. Para tirar o acesso sem perder nada disso, use Suspender.`
        : 'Este workspace não tem nada pendurado. O fornecedor continua cadastrado em Suprimentos — some apenas o acesso dele ao Portal do Parceiro.',
      variant: 'danger',
      confirmLabel: 'Remover',
    });
    if (!ok) return;

    try {
      await partnerService.deleteWorkspace(ws.id);
      setWorkspaces((prev) => prev.filter((w) => w.id !== ws.id));
      if (selectedWorkspace?.id === ws.id) setSelectedWorkspace(null);
    } catch (err) {
      console.error('Erro ao excluir workspace do parceiro:', err);
    }
  };

  const handleToggleActiveInline = async (ws: PartnerWorkspace, e: React.MouseEvent) => {
    e.stopPropagation();
    const toggled = await partnerService.saveWorkspace({ ...ws, is_active: !ws.is_active });
    setWorkspaces((prev) => prev.map((w) => (w.id === ws.id ? { ...w, is_active: toggled.is_active } : w)));
    if (selectedWorkspace?.id === ws.id) {
      setSelectedWorkspace((prev) => (prev ? { ...prev, is_active: toggled.is_active } : null));
    }
  };

  // Mesma correção de SupplierPortalManager.tsx (rota 'partner-workspaces-admin',
  // sempre dentro do <Layout>): `h-[calc(100vh-4rem)]` transbordava por baixo do
  // espaço real (836px de caixa contra 640px disponíveis, medido com Playwright,
  // 2026-08-08) e o `<main className="p-6">` duplicava o gutter do Layout.
  // `absolute inset-0` usa o `<main>` do Layout (já `relative`) como referência
  // exata; `p-4 md:p-6` interno vira a única fonte de padding.
  return (
    <div className="absolute inset-0 overflow-y-auto bg-white text-gray-800 font-sans">
      <main className="p-4 md:p-6 flex flex-col gap-6">
        {selectedWorkspace ? (
          <>
            <button
              onClick={() => setSelectedWorkspace(null)}
              className="flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-900 transition-all w-fit"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Parceiros
            </button>
            {/* Header info */}
            <div className="flex items-center justify-between border-b border-gray-100 pb-5">
              <div>
                <span className="text-xs uppercase font-bold text-orange-500 tracking-wider">Workspace Selecionado</span>
                <h1 className="text-xl font-bold text-gray-900 mt-1">{selectedWorkspace.supplier_name}</h1>
              </div>
              <div className="flex gap-2">
                {/* Configurar abas — espelha o botão do Portal do Fornecedor (visão do app) */}
                <button
                  onClick={() => setShowTabConfig(true)}
                  title="Configurar abas visíveis do parceiro"
                  aria-label="Configurar abas visíveis do parceiro"
                  className="p-2.5 bg-white border border-gray-100 rounded-xl text-gray-400 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50 transition-all shadow-sm"
                >
                  <Settings2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setTokenModalOpen(true)}
                  className="flex items-center gap-1.5 px-4 py-2 border rounded-xl text-button font-semibold active:scale-95 transition-all bg-purple-50 text-purple-600 border-purple-200 hover:bg-purple-100"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Link de Acesso
                </button>
                <button
                  onClick={() => setPreviewOpen(true)}
                  className="flex items-center gap-1.5 px-4 py-2 border rounded-xl text-button font-semibold active:scale-95 transition-all bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Visualizar como Parceiro
                </button>
                <button
                  onClick={async () => {
                    const toggled = await partnerService.saveWorkspace({
                      ...selectedWorkspace,
                      is_active: !selectedWorkspace.is_active
                    });
                    setWorkspaces(prev => prev.map(w => w.id === selectedWorkspace.id ? { ...w, is_active: toggled.is_active } : w));
                    setSelectedWorkspace(prev => prev ? { ...prev, is_active: toggled.is_active } : null);
                  }}
                  className={`px-4 py-2 border rounded-xl text-button font-semibold active:scale-95 transition-all
                    ${selectedWorkspace.is_active
                      ? 'bg-green-50 text-green-600 border-green-200 hover:bg-green-100'
                      : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'}`}
                >
                  {selectedWorkspace.is_active ? 'Workspace Ativo' : 'Workspace Suspenso'}
                </button>
              </div>
            </div>

            {/* Navigation Tabs inside Selected Workspace */}
            <div className="flex border-b border-gray-100 shrink-0 gap-2">
              <button 
                onClick={() => setActiveSubTab('usuarios')}
                className={`px-4 py-2.5 text-button font-bold border-b-2 transition-all flex items-center gap-2
                  ${activeSubTab === 'usuarios' ? 'border-orange-500 text-orange-500' : 'border-transparent text-gray-500 hover:text-gray-900'}`}
              >
                <Users className="w-4 h-4" />
                Usuários ({partnerUsers.length})
              </button>
              <button
                onClick={() => setActiveSubTab('conversas')}
                title={ocultaParaParceiro('conversas') ? 'Oculta para o parceiro' : undefined}
                className={`px-4 py-2.5 text-button font-bold border-b-2 transition-all flex items-center gap-2
                  ${activeSubTab === 'conversas' ? 'border-orange-500 text-orange-500' : ocultaParaParceiro('conversas') ? 'border-transparent text-gray-300 hover:text-gray-500' : 'border-transparent text-gray-500 hover:text-gray-900'}`}
              >
                <MessageSquare className="w-4 h-4" />
                Conversas
                {ocultaParaParceiro('conversas') && <EyeOff className="w-3 h-3 opacity-60" />}
              </button>
              <button
                onClick={() => setActiveSubTab('documentos')}
                title={ocultaParaParceiro('documentos') ? 'Oculta para o parceiro' : undefined}
                className={`px-4 py-2.5 text-button font-bold border-b-2 transition-all flex items-center gap-2
                  ${activeSubTab === 'documentos' ? 'border-orange-500 text-orange-500' : ocultaParaParceiro('documentos') ? 'border-transparent text-gray-300 hover:text-gray-500' : 'border-transparent text-gray-500 hover:text-gray-900'}`}
              >
                <FolderOpen className="w-4 h-4" />
                Documentos GED ({sharedFolders.length > 0 ? `${sharedFolders.length} pasta(s) · ${sharedDocs.length} arquivo(s)` : sharedDocs.length})
                {ocultaParaParceiro('documentos') && <EyeOff className="w-3 h-3 opacity-60" />}
              </button>
              <button
                onClick={() => setActiveSubTab('contratos')}
                title={ocultaParaParceiro('contratos') ? 'Oculta para o parceiro' : undefined}
                className={`px-4 py-2.5 text-button font-bold border-b-2 transition-all flex items-center gap-2
                  ${activeSubTab === 'contratos' ? 'border-orange-500 text-orange-500' : ocultaParaParceiro('contratos') ? 'border-transparent text-gray-300 hover:text-gray-500' : 'border-transparent text-gray-500 hover:text-gray-900'}`}
              >
                <FileText className="w-4 h-4" />
                Contratos ({workspaceContracts.length})
                {ocultaParaParceiro('contratos') && <EyeOff className="w-3 h-3 opacity-60" />}
              </button>
              <button
                onClick={() => setActiveSubTab('financeiro')}
                title={ocultaParaParceiro('financeiro') ? 'Oculta para o parceiro' : undefined}
                className={`px-4 py-2.5 text-button font-bold border-b-2 transition-all flex items-center gap-2
                  ${activeSubTab === 'financeiro' ? 'border-orange-500 text-orange-500' : ocultaParaParceiro('financeiro') ? 'border-transparent text-gray-300 hover:text-gray-500' : 'border-transparent text-gray-500 hover:text-gray-900'}`}
              >
                <DollarSign className="w-4 h-4" />
                Financeiro{medicoesAguardando > 0 ? ` (${medicoesAguardando} a aprovar)` : ''}
                {ocultaParaParceiro('financeiro') && <EyeOff className="w-3 h-3 opacity-60" />}
              </button>
              <button
                onClick={() => setActiveSubTab('solicitacoes')}
                title={ocultaParaParceiro('solicitacoes') ? 'Oculta para o parceiro' : undefined}
                className={`px-4 py-2.5 text-button font-bold border-b-2 transition-all flex items-center gap-2
                  ${activeSubTab === 'solicitacoes' ? 'border-orange-500 text-orange-500' : ocultaParaParceiro('solicitacoes') ? 'border-transparent text-gray-300 hover:text-gray-500' : 'border-transparent text-gray-500 hover:text-gray-900'}`}
              >
                <ClipboardList className="w-4 h-4" />
                Solicitações ({requests.length})
                {ocultaParaParceiro('solicitacoes') && <EyeOff className="w-3 h-3 opacity-60" />}
              </button>
            </div>

            {/* SUBTAB: CONVERSAS */}
            {activeSubTab === 'conversas' && (
              <div className="flex h-[32rem] bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                {/* Canais */}
                <div className="w-56 border-r border-gray-100 bg-gray-50 flex flex-col">
                  <div className="p-4 border-b border-gray-100 text-xs font-bold text-gray-400 uppercase tracking-wider">Canais</div>
                  <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
                    {conversations.map((conv) => (
                      <button
                        key={conv.id}
                        onClick={() => setSelectedConversation(conv)}
                        className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-left font-medium text-sm transition-all
                          ${selectedConversation?.id === conv.id ? 'bg-orange-500 text-white font-bold' : 'text-gray-500 hover:text-gray-900 hover:bg-white'}`}
                      >
                        <span className="text-lg leading-none">#</span>
                        <span className="truncate">{conv.name}</span>
                      </button>
                    ))}
                    {conversations.length === 0 && (
                      <div className="text-center py-6 text-xs text-gray-400">Nenhum canal ainda.</div>
                    )}
                  </div>
                </div>

                {/* Chat */}
                <div className="flex-1 flex flex-col bg-white">
                  {selectedConversation ? (
                    <>
                      <div className="h-12 border-b border-gray-100 bg-gray-50 px-4 flex items-center text-xs font-bold text-gray-800 shrink-0">
                        <span># {selectedConversation.name}</span>
                      </div>
                      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
                        {messages.map((msg) => {
                          const isMe = msg.sender_type === 'INTERNAL';
                          return (
                            <div key={msg.id} className={`flex flex-col max-w-[70%] ${isMe ? 'ml-auto items-end' : 'mr-auto items-start'}`}>
                              <span className="text-xs text-gray-400 mb-0.5 font-medium">{msg.sender_name}</span>
                              <div className={`px-4 py-2.5 rounded-2xl text-xs leading-relaxed
                                ${isMe ? 'bg-orange-500 text-white rounded-tr-none' : 'bg-gray-100 text-gray-800 rounded-tl-none border border-gray-100'}`}>
                                {msg.message}
                              </div>
                              <span className="text-[9px] text-gray-400 mt-1">{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                          );
                        })}
                        {messages.length === 0 && (
                          <div className="text-center py-6 text-xs text-gray-400">Nenhuma mensagem ainda. Envie a primeira abaixo.</div>
                        )}
                        <div ref={chatEndRef}></div>
                      </div>
                      <form onSubmit={handleSendMessage} className="p-3 border-t border-gray-100 bg-gray-50 flex gap-2 shrink-0">
                        <input
                          value={newMessage}
                          onChange={(e) => setNewMessage(e.target.value)}
                          placeholder={`Responder em #${selectedConversation.name}...`}
                          className="flex-1 bg-white border border-gray-300 rounded-[6px] px-4 h-9 text-form-input text-gray-900 focus:outline-none focus:border-orange-500 enabled:hover:border-gray-400"
                        />
                        <Button type="submit" size="icon" className="bg-orange-500 hover:bg-orange-600 text-white">
                          <Send className="w-4 h-4" />
                        </Button>
                      </form>
                    </>
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-xs text-gray-400">Selecione um canal para conversar.</div>
                  )}
                </div>
              </div>
            )}

            {/* SUBTAB: USUÁRIOS */}
            {activeSubTab === 'usuarios' && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-800">Equipe Externa do Parceiro</h3>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                      <ColumnConfigButton
                        columns={WS_USER_COLUMNS.filter((c) => c.key !== 'actions')}
                        visibleColumns={wsUserColumns.visibleColumns}
                        showColumnConfig={wsUserColumns.showColumnConfig}
                        onToggleShow={() => wsUserColumns.setShowColumnConfig(!wsUserColumns.showColumnConfig)}
                        onToggleColumn={wsUserColumns.toggleColumn}
                        onReset={wsUserColumns.resetColumns}
                      />
                      <button
                        onClick={() => wsUserCols.autoFit()}
                        className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                        title="Ajustar largura das colunas ao conteúdo"
                      >
                        <MoveHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                    <Button onClick={abrirConvite} className="bg-orange-500 hover:bg-orange-600 text-white shadow-md shadow-orange-500/10">
                      <UserPlus className="w-4 h-4" />
                      Convidar Integrante
                    </Button>
                  </div>
                </div>

                {(() => {
                  const key = wsUserColumns.sortColumn;
                  const dir = wsUserColumns.sortDirection === 'asc' ? 1 : -1;
                  const sortedUsers = !key ? partnerUsers : [...partnerUsers].sort((a, b) => {
                    if (key === 'status') return (Number(a.is_active) - Number(b.is_active)) * dir;
                    const av = (a as unknown as Record<string, unknown>)[key];
                    const bv = (b as unknown as Record<string, unknown>)[key];
                    return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
                  });
                  const orderedVisible = wsUserColumns.orderedVisibleColumns.filter(k => k !== 'actions');
                  const tableWidth = orderedVisible.reduce((s, k) => s + wsUserCols.getWidth(k), 0) + wsUserCols.getWidth('actions');
                  return (
                    <div className="border border-gray-200 rounded-[10px] overflow-hidden shadow-sm bg-white">
                      <div className="overflow-x-auto">
                        <table ref={wsUserCols.tableRef} data-fixas={1} className={`text-left ${wsUserCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{ tableLayout: 'fixed', width: tableWidth, minWidth: '100%' }}>
                          <colgroup>
                            {orderedVisible.map(key => <col key={key} data-col-key={key} style={{ width: `${wsUserCols.getWidth(key)}px` }} />)}
                            <col />
                            <col data-col-key="actions" style={{ width: `${wsUserCols.getWidth('actions')}px` }} />
                          </colgroup>
                          <thead>
                            <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                              {orderedVisible.map(key => {
                                const def = WS_USER_COLUMN_HEADERS[key];
                                if (!def) return null;
                                return (
                                  <SortableHeader key={key} colKey={key} label={def.label} uppercase={false}
                                    sortColumn={wsUserColumns.sortColumn} sortDirection={wsUserColumns.sortDirection} onSort={wsUserColumns.handleColumnSort}
                                    onMoveColumn={wsUserColumns.moveColumn}
                                    className={def.className}>
                                    <wsUserCols.ResizeHandle colKey={key} />
                                  </SortableHeader>
                                );
                              })}
                              <th aria-hidden="true" className="border-r border-gray-100" />
                              {wsUserColumns.visibleColumns.includes('actions') && (
                                <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {sortedUsers.map((user) => (
                              <tr key={user.id} className="hover:bg-blue-50/50 transition-colors">
                                {orderedVisible.map(key => (
                                  <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                    {renderWsUserCell(key, user, { onToggleActive: handleToggleUserActive })}
                                  </td>
                                ))}
                                <td aria-hidden="true"></td>
                                {wsUserColumns.visibleColumns.includes('actions') && (
                                  <td className="px-6 py-2.5 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <ActionIconButton kind="edit" title="Editar integrante" onClick={() => abrirEdicao(user)} />
                                      {/* O <span> carrega o motivo: botão desabilitado tem
                                          pointer-events-none e não mostraria o title. */}
                                      <span
                                        className="inline-flex"
                                        title={
                                          !user.is_active
                                            ? 'Integrante inativo — ative para enviar o convite'
                                            : sendingInviteId === user.id
                                              ? 'Enviando convite...'
                                              : user.invited_at ? 'Reenviar convite por e-mail' : 'Enviar convite por e-mail'
                                        }
                                      >
                                        <ActionIconButton
                                          kind="mail"
                                          title={user.invited_at ? 'Reenviar convite por e-mail' : 'Enviar convite por e-mail'}
                                          disabled={!user.is_active || sendingInviteId === user.id}
                                          onClick={() => handleSendInvite(user)}
                                        />
                                      </span>
                                      <ActionIconButton kind="delete" title="Excluir Usuário" onClick={() => handleDeleteUser(user.id)} />
                                    </div>
                                  </td>
                                )}
                              </tr>
                            ))}
                            {sortedUsers.length === 0 && (
                              <tr>
                                <td colSpan={orderedVisible.length + 2} className="text-center py-10 text-sm text-gray-400 bg-white">
                                  Nenhum usuário convidado para este parceiro.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* SUBTAB: DOCUMENTOS */}
            {activeSubTab === 'documentos' && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-800">Documentos GED Compartilhados</h3>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                      <ColumnConfigButton
                        columns={WS_DOC_COLUMNS.filter((c) => c.key !== 'actions')}
                        visibleColumns={wsDocColumns.visibleColumns}
                        showColumnConfig={wsDocColumns.showColumnConfig}
                        onToggleShow={() => wsDocColumns.setShowColumnConfig(!wsDocColumns.showColumnConfig)}
                        onToggleColumn={wsDocColumns.toggleColumn}
                        onReset={wsDocColumns.resetColumns}
                      />
                      <button
                        onClick={() => wsDocCols.autoFit()}
                        className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                        title="Ajustar largura das colunas ao conteúdo"
                      >
                        <MoveHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  <Button onClick={() => setIsShareDocModalOpen(true)} className="bg-orange-500 hover:bg-orange-600 text-white shadow-md shadow-orange-500/10">
                    <Share2 className="w-4 h-4" />
                    Compartilhar Arquivo
                  </Button>
                  </div>
                </div>

                {sharedFolders.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <h4 className="text-xs font-semibold text-gray-500">Pastas compartilhadas</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {sharedFolders.map((sf) => (
                        <div key={sf.id} className="bg-orange-50/40 border border-orange-100 p-3 rounded-2xl flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="p-1.5 bg-white text-orange-500 rounded-xl shrink-0"><FolderOpen className="w-4 h-4" /></div>
                            <div className="min-w-0">
                              <h4 className="text-xs font-bold text-gray-900 truncate">{sf.folder?.name || 'Pasta removida'}</h4>
                              <p className="text-xs text-gray-500">
                                {sf.include_subfolders ? 'Inclui subpastas' : 'Só esta pasta'} · {new Date(sf.shared_at).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleUnshareFolder(sf.folder_id, sf.folder?.name || 'sem nome')}
                            title="Remover Compartilhamento"
                            className="shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-gray-400">
                      O parceiro vê a pasta inteira, com subpastas, e o que for adicionado a ela depois.
                      A lista abaixo mostra os arquivos que ele enxerga hoje — pelas pastas e por vínculo avulso.
                    </p>
                  </div>
                )}

                {/* Mesma <DocumentsTable> do GED e do Portal do Parceiro — fonte única de
                    layout. A grade de cards que existia aqui só aguentava os poucos
                    vínculos avulsos; com a pasta inteira compartilhada vira uma parede
                    de 65 cards, e ainda por cima num padrão que o GED não usa. */}
                <DocumentsTable
                  documents={sharedDocuments}
                  tableColumns={wsDocColumns}
                  cols={wsDocCols}
                  resolveProjectName={(doc) =>
                    doc.project_name || (doc.project_id ? 'Vínculo Externo' : '-')
                  }
                  renderActions={(doc) => (
                    <>
                      {doc.active_version?.storage_path && (
                        <ActionIconButton
                          kind="view"
                          title="Abrir documento"
                          onClick={() => handleViewSharedDocument(doc.active_version!.storage_path)}
                        />
                      )}
                      {/* Só o vínculo avulso é revogável aqui; o que chega por pasta sai
                          removendo a pasta (senão o botão apagaria linha nenhuma). */}
                      {avulsoDocIds.has(doc.id) && (
                        <ActionIconButton
                          kind="delete"
                          title="Remover Compartilhamento"
                          onClick={() => handleUnshareDoc(doc.id)}
                        />
                      )}
                    </>
                  )}
                  emptyState={
                    <div className="text-sm text-slate-400 font-medium">
                      {sharedFolders.length > 0
                        ? 'As pastas acima ainda não têm nenhum arquivo dentro.'
                        : 'Nenhum documento compartilhado com este parceiro.'}
                    </div>
                  }
                />
              </div>
            )}

            {/* SUBTAB: CONTRATOS — detalhe embutido */}
            {activeSubTab === 'contratos' && openContractId && (
              <div className="flex flex-col gap-3">
                {/* Sem "Voltar" próprio: o ContractDetailView já traz a seta de
                    voltar (onBack), e um segundo controle para o mesmo salto é
                    o que o §23 manda evitar. */}
                <Suspense fallback={<div className="text-center py-12 text-xs text-gray-400">Carregando contrato...</div>}>
                  <ContractDetailView
                    contractId={openContractId}
                    onBack={() => setOpenContractId(null)}
                    budget={[]}
                    organizationId={selectedWorkspace.organization_id || organizationId || undefined}
                  />
                </Suspense>
              </div>
            )}

            {/* SUBTAB: CONTRATOS — lista */}
            {activeSubTab === 'contratos' && !openContractId && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-gray-800">Contratos deste Fornecedor</h3>
                  {/* Abas do detalhe do contrato — configuração própria, além da geral */}
                  <button
                    onClick={() => setShowContractTabConfig(true)}
                    title="Configurar abas do contrato visíveis ao parceiro"
                    aria-label="Configurar abas do contrato visíveis ao parceiro"
                    className="p-2.5 bg-white border border-gray-100 rounded-xl text-gray-400 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50 transition-all shadow-sm"
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  {workspaceContracts.map((contract) => (
                    <div key={contract.id} className="bg-white border border-gray-200 p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="px-2 py-0.5 bg-blue-50 text-blue-600 border border-blue-200 text-xs font-bold rounded-md uppercase">
                            {contract.nature || 'Contrato'}
                          </span>
                          <span className="text-xs text-gray-400 font-bold">Nº {contract.number}</span>
                        </div>
                        <h4 className="text-xs font-bold text-gray-900 truncate">{contract.title || 'Contrato Prestação de Serviços'}</h4>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-gray-400">
                          <span>Vigência: {contract.start_date ? new Date(contract.start_date).toLocaleDateString() : '-'} até {contract.end_date ? new Date(contract.end_date).toLocaleDateString() : '-'}</span>
                          <span>Status: {contract.status}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-6 shrink-0 border-t md:border-t-0 border-gray-100 pt-3 md:pt-0">
                        <div className="text-left md:text-right">
                          <span className="text-xs text-gray-400 uppercase block font-semibold">Valor Atual</span>
                          <h4 className="text-sm font-black text-gray-900 mt-0.5">R$ {Number(contract.current_value).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOpenContractId(contract.id)}
                          className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all"
                        >
                          Abrir contrato
                        </button>
                        {getContractFileUrl(contract) && (
                          <button
                            type="button"
                            onClick={() => abrirDocumento(getContractFileUrl(contract))}
                            className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 px-3.5 py-2 rounded-xl text-xs text-gray-700 hover:bg-gray-100 active:scale-95 transition-all font-semibold"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-orange-500" />
                            Ver PDF
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {workspaceContracts.length === 0 && (
                    <div className="text-center py-12 bg-gray-50 border border-dashed border-gray-200 rounded-2xl text-xs text-gray-400">
                      Nenhum contrato vinculado a este fornecedor.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SUBTAB: FINANCEIRO — visão do CREDOR */}
            {activeSubTab === 'financeiro' && (
              <div className="flex flex-col gap-4">
                {financialsLoading ? (
                  /* §11 */
                  <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-2 text-gray-500">Carregando...</p>
                  </div>
                ) : (
                  <>
                    {/* KPIs — §4, KpiCard, cor semântica por métrica */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      <KpiCard
                        label="A pagar em aberto"
                        value={formatMoney(financeiroKpis.emAbertoValor)}
                        sub={`${financeiroKpis.emAbertoQtd} parcela${financeiroKpis.emAbertoQtd !== 1 ? 's' : ''}`}
                        icon={<DollarSign className="w-5 h-5" />}
                        color="amber"
                      />
                      <KpiCard
                        label="Já pago"
                        value={formatMoney(financeiroKpis.pagoValor)}
                        icon={<CheckCircle className="w-5 h-5" />}
                        color="emerald"
                      />
                      <KpiCard
                        label="Medições a aprovar"
                        value={financeiroKpis.aguardandoQtd}
                        sub={financeiroKpis.aguardandoQtd > 0 ? formatMoney(financeiroKpis.aguardandoValor) : undefined}
                        icon={<ClipboardList className="w-5 h-5" />}
                        color="orange"
                        pulse={financeiroKpis.aguardandoQtd > 0}
                      />
                      <KpiCard
                        label="Saldo retido"
                        value={formatMoney(financeiroKpis.saldoRetido)}
                        icon={<Landmark className="w-5 h-5" />}
                        color="violet"
                      />
                    </div>

                    {/* ── Medições ─────────────────────────────────────────── */}
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-gray-800">Medições do Fornecedor</h3>
                      <ColumnConfigButton
                        columns={WS_MEASUREMENT_COLUMNS.filter((c) => c.key !== 'actions')}
                        visibleColumns={measurementColumns.visibleColumns}
                        showColumnConfig={measurementColumns.showColumnConfig}
                        onToggleShow={() => measurementColumns.setShowColumnConfig(!measurementColumns.showColumnConfig)}
                        onToggleColumn={measurementColumns.toggleColumn}
                        onReset={measurementColumns.resetColumns}
                      />
                    </div>
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                      <div className="overflow-auto max-h-[26rem]">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                              {WS_MEASUREMENT_COLUMNS.filter((c) => c.key !== 'actions').map((c) => (
                                measurementColumns.visibleColumns.includes(c.key) && (
                                  <SortableHeader
                                    key={c.key}
                                    colKey={c.key}
                                    label={c.label}
                                    uppercase={false}
                                    sortable={c.sortable}
                                    sortColumn={measurementColumns.sortColumn}
                                    sortDirection={measurementColumns.sortDirection}
                                    onSort={measurementColumns.handleColumnSort}
                                    className="px-6 py-2 border-r border-gray-100"
                                  />
                                )
                              ))}
                              <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-200">
                            {medicoesOrdenadas.map((m) => (
                              <tr key={m.id} className="hover:bg-blue-50/50 transition-colors">
                                {measurementColumns.visibleColumns.includes('contrato') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">
                                    <span className="block truncate" title={contractLabelById.get(m.contract_id) ?? ''}>
                                      {contractLabelById.get(m.contract_id) ?? '—'}
                                    </span>
                                  </td>
                                )}
                                {measurementColumns.visibleColumns.includes('numero') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">{m.number}</td>
                                )}
                                {measurementColumns.visibleColumns.includes('periodo') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600 whitespace-nowrap">
                                    {formatDateBR(m.period_start) || '—'} a {formatDateBR(m.period_end) || '—'}
                                  </td>
                                )}
                                {measurementColumns.visibleColumns.includes('status') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100">
                                    {/* §8 — texto colorido, sem pílula */}
                                    <span className={`text-sm font-normal ${MEASUREMENT_STATUS_COLORS[m.status] ?? 'text-gray-600'}`}>{m.status}</span>
                                  </td>
                                )}
                                {measurementColumns.visibleColumns.includes('bruto') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-medium text-gray-800">{formatMoney(m.total_value)}</td>
                                )}
                                {measurementColumns.visibleColumns.includes('retencao') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-medium text-gray-800">{formatMoney(m.retention_value)}</td>
                                )}
                                {measurementColumns.visibleColumns.includes('liquido') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-medium text-gray-800">{formatMoney(m.net_value)}</td>
                                )}
                                {measurementColumns.visibleColumns.includes('nf') && (
                                  <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal">
                                    {m.invoice_url ? (
                                      <button type="button" onClick={() => abrirDocumento(m.invoice_url)} className="text-blue-600 hover:text-blue-800">Ver nota</button>
                                    ) : (
                                      <span className="text-gray-400">Não anexada</span>
                                    )}
                                  </td>
                                )}
                                <td className="px-6 py-2.5 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {m.status === 'Em Análise' ? (
                                      <>
                                        <button
                                          onClick={() => handleApproveMeasurement(m)}
                                          disabled={measurementBusy === m.id}
                                          className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all disabled:text-gray-300"
                                        >
                                          {measurementBusy === m.id ? 'Aprovando...' : 'Aprovar'}
                                        </button>
                                        <ActionIconButton
                                          kind="edit"
                                          tone="danger"
                                          title="Devolver ao parceiro"
                                          icon={<Undo2 className="w-4 h-4" />}
                                          onClick={() => { setRejectTarget({ id: m.id, numero: m.number }); setRejectReason(''); }}
                                        />
                                      </>
                                    ) : (
                                      <span className="text-sm font-normal text-gray-400">—</span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {medicoesOrdenadas.length === 0 && (
                              <tr>
                                <td colSpan={WS_MEASUREMENT_COLUMNS.length} className="text-center py-12">
                                  {/* §12 — dentro do card, sem moldura própria */}
                                  <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                  <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma medição registrada</h3>
                                  <p className="text-sm text-gray-500">Medições aparecem aqui assim que forem lançadas no contrato.</p>
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* ── Retenção por contrato ────────────────────────────── */}
                    <h3 className="text-sm font-bold text-gray-800">Retenção Contratual</h3>
                    <div className="flex flex-col gap-3">
                      {workspaceContracts.map((c) => {
                        const ledger = retentionLedgers[c.id];
                        return (
                          <div key={c.id} className="bg-white border border-gray-200 rounded-[10px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
                            <div className="min-w-0">
                              <h4 className="text-sm font-bold text-gray-900 truncate" title={c.title || ''}>
                                Nº {c.number}{c.title ? ` · ${c.title}` : ''}
                              </h4>
                              <p className="text-xs text-gray-400 mt-0.5">Taxa de retenção: {Number(c.retention_rate ?? 0)}%</p>
                            </div>
                            <div className="flex items-center gap-6 shrink-0">
                              <div className="text-left md:text-right">
                                <span className="text-xs text-gray-400 block">Retido</span>
                                <span className="text-sm font-medium text-gray-800">{ledger ? formatMoney(ledger.total_retained) : '—'}</span>
                              </div>
                              <div className="text-left md:text-right">
                                <span className="text-xs text-gray-400 block">Liberado</span>
                                <span className="text-sm font-medium text-gray-800">{ledger ? formatMoney(ledger.total_released) : '—'}</span>
                              </div>
                              <div className="text-left md:text-right">
                                <span className="text-xs text-gray-400 block">Saldo</span>
                                <span className="text-sm font-medium text-gray-800">{ledger ? formatMoney(ledger.balance) : '—'}</span>
                              </div>
                              <button
                                onClick={() => setReleaseContract(c)}
                                disabled={!ledger || Number(ledger.balance ?? 0) <= 0}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 disabled:bg-gray-200 disabled:text-gray-400"
                                title={!ledger ? 'Retenção indisponível para este contrato' : Number(ledger.balance ?? 0) <= 0 ? 'Sem saldo retido a liberar' : undefined}
                              >
                                <Landmark className="w-[15px] h-[15px]" />
                                Liberar retenção
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {workspaceContracts.length === 0 && (
                        <div className="text-center py-12 bg-white rounded-[10px] shadow-sm border border-gray-100">
                          <Landmark className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                          <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum contrato vinculado</h3>
                          <p className="text-sm text-gray-500">Sem contrato não há retenção a controlar.</p>
                        </div>
                      )}
                    </div>

                    {/* ── Parcelas (títulos a pagar) ───────────────────────── */}
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-gray-800">Títulos a Pagar deste Fornecedor</h3>
                      <ColumnConfigButton
                        columns={WS_INSTALLMENT_COLUMNS.filter((c) => c.key !== 'actions')}
                        visibleColumns={installmentColumns.visibleColumns}
                        showColumnConfig={installmentColumns.showColumnConfig}
                        onToggleShow={() => installmentColumns.setShowColumnConfig(!installmentColumns.showColumnConfig)}
                        onToggleColumn={installmentColumns.toggleColumn}
                        onReset={installmentColumns.resetColumns}
                      />
                    </div>
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                      <div className="overflow-auto max-h-[26rem]">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                              {WS_INSTALLMENT_COLUMNS.filter((c) => c.key !== 'actions').map((c) => (
                                installmentColumns.visibleColumns.includes(c.key) && (
                                  <SortableHeader
                                    key={c.key}
                                    colKey={c.key}
                                    label={c.label}
                                    uppercase={false}
                                    sortColumn={installmentColumns.sortColumn}
                                    sortDirection={installmentColumns.sortDirection}
                                    onSort={installmentColumns.handleColumnSort}
                                    className="px-6 py-2 border-r border-gray-100"
                                  />
                                )
                              ))}
                              <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-200">
                            {parcelasOrdenadas.map((t) => {
                              const quitada = parcelaQuitada(t);
                              const cancelada = parcelaCancelada(t);
                              return (
                                <tr key={t.id} className="hover:bg-blue-50/50 transition-colors">
                                  {installmentColumns.visibleColumns.includes('vencimento') && (
                                    <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600 whitespace-nowrap">{formatDateBR(t.transaction_date) || '—'}</td>
                                  )}
                                  {installmentColumns.visibleColumns.includes('descricao') && (
                                    <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">
                                      <span className="block truncate" title={t.description ?? ''}>{t.description || 'Parcela do contrato'}</span>
                                    </td>
                                  )}
                                  {installmentColumns.visibleColumns.includes('origem') && (
                                    <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">{payableOrigemLabel(t.source_system)}</td>
                                  )}
                                  {installmentColumns.visibleColumns.includes('status') && (
                                    <td className="px-6 py-2.5 border-r border-gray-100">
                                      <span className={`text-sm font-normal ${quitada ? 'text-emerald-700' : cancelada ? 'text-gray-500' : 'text-amber-700'}`}>
                                        {quitada ? 'Pago' : cancelada ? 'Cancelado' : (PAYABLE_STATUS_PT[t.business_status ?? ''] ?? 'Previsto')}
                                      </span>
                                    </td>
                                  )}
                                  {installmentColumns.visibleColumns.includes('valor') && (
                                    <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-medium text-gray-800">{formatMoney(t.amount)}</td>
                                  )}
                                  <td className="px-6 py-2.5 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      {/* `vw_payables.id` É o id de internal_transactions, então o id
                                          do payload serve como âncora do deep-link sem tradução. */}
                                      <button
                                        onClick={() => navigateToFocus('contas-a-pagar', t.id, 'CONTA_PAGAR')}
                                        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 pointer-coarse:p-2 hover:bg-blue-50 rounded-lg transition-all"
                                      >
                                        Ver em Contas a Pagar
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                            {parcelasOrdenadas.length === 0 && (
                              <tr>
                                <td colSpan={WS_INSTALLMENT_COLUMNS.length} className="text-center py-12">
                                  <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                  <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum título gerado</h3>
                                  <p className="text-sm text-gray-500">Títulos aparecem aqui quando o contrato é parcelado ou uma medição é aprovada.</p>
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* SUBTAB: SOLICITAÇÕES */}
            {activeSubTab === 'solicitacoes' && (
              <div className="flex flex-col gap-4">
                <h3 className="text-sm font-bold text-gray-800">Solicitações de Atendimento do Parceiro</h3>
                
                <div className="flex flex-col gap-3">
                  {requests.map((req) => (
                    <div key={req.id} className="bg-white border border-gray-200 p-4.5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className={`px-2 py-0.5 text-[9px] font-black rounded-md border
                            ${req.priority === 'ALTA' ? 'bg-red-50 text-red-500 border-red-100' : 'bg-gray-50 text-gray-400 border-gray-200'}`}>
                            {req.priority}
                          </span>
                          <span className="text-xs text-gray-500 font-bold uppercase">{req.type}</span>
                        </div>
                        <h4 className="text-xs font-bold text-gray-900 truncate">{req.title}</h4>
                        <p className="text-xs text-gray-500 mt-1 leading-relaxed">{req.description}</p>
                        {req.attachment_paths && req.attachment_paths.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-2">
                            {req.attachment_paths.map((path, idx) => (
                              <div key={idx} className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-lg pl-2 pr-1 py-1">
                                <button
                                  type="button"
                                  onClick={() => handleDownloadAttachment(path)}
                                  className="text-xs text-orange-600 hover:text-orange-700 font-semibold truncate max-w-[9rem]"
                                  title="Baixar anexo"
                                >
                                  {path.split('/').pop()?.replace(/^\d+_/, '')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openPromoteModal(path)}
                                  className="text-[10px] uppercase font-bold text-blue-600 hover:text-blue-700 border-l border-gray-200 pl-1.5"
                                  title="Promover a documento formal do GED"
                                >
                                  GED
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-4 shrink-0 border-t md:border-t-0 border-gray-100 pt-3 md:pt-0">
                        <div className="flex flex-col text-left md:text-right">
                          <span className="text-xs text-gray-400 uppercase font-semibold">Status Atual</span>
                          <span className={`text-xs font-bold mt-1 px-2.5 py-0.5 rounded-full inline-block
                            ${req.status === 'CONCLUIDO' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                            {req.status}
                          </span>
                        </div>

                        {/* Ações de Workflow */}
                        <div className="flex gap-1.5">
                          {req.status === 'ABERTO' && (
                            <Button variant="secondary" size="sm" onClick={() => handleUpdateRequestStatus(req, 'EM_ANALISE')} className="bg-yellow-50 text-yellow-600 hover:bg-yellow-100 border border-yellow-200">
                              Analisar
                            </Button>
                          )}
                          {(req.status === 'ABERTO' || req.status === 'EM_ANALISE') && (
                            <Button variant="secondary" size="sm" onClick={() => handleUpdateRequestStatus(req, 'CONCLUIDO')} className="bg-green-50 text-green-600 hover:bg-green-100 border border-green-200">
                              Concluir
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {requests.length === 0 && (
                    <div className="text-center py-12 bg-gray-50 border border-dashed border-gray-200 rounded-2xl text-xs text-gray-400">
                      Nenhuma solicitação aberta por este parceiro.
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-6">
            <div>
              <h1 className="text-3xl font-black text-gray-900 tracking-tight">Portal de Parceiros</h1>
              <p className="text-gray-400 text-sm mt-1.5 font-medium">Gerencie os fornecedores habilitados a acessar o Portal do Parceiro.</p>
            </div>

            {/* "Total" em destaque (2 colunas); os demais são a decomposição (§4.2) */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <KpiCard shadow={false} size="lg" className="col-span-2" label="Total de Parceiros" value={kpis.total} icon={<Building2 className="w-4 h-4" />} color="orange" />
              <KpiCard shadow={false} size="sm" label="Ativos" value={kpis.ativos} icon={<CheckCircle className="w-4 h-4" />} color="emerald" />
              <KpiCard shadow={false} size="sm" label="Com usuários" value={kpis.comUsuarios} icon={<Users className="w-4 h-4" />} color="indigo" />
              <KpiCard shadow={false} size="sm" label="Globais" value={kpis.globais} icon={<Link2 className="w-4 h-4" />} color="violet" />
            </div>

            {/* Toolbar §5.1 (variante desaninhada, escala compacta §16) — já há KPI cards acima dando contexto */}
            <div className="flex flex-wrap gap-2.5 items-center">
              <div className="relative flex-[1_1_16rem] min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar por fornecedor..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                />
              </div>

              <button
                onClick={refreshWorkspaces}
                className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95"
                title="Atualizar"
              >
                <RefreshCw className="w-4 h-4" />
              </button>

              <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

              <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                <ColumnConfigButton
                  columns={PARTNER_COLUMNS}
                  visibleColumns={tableColumns.visibleColumns}
                  showColumnConfig={tableColumns.showColumnConfig}
                  onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
                  onToggleColumn={tableColumns.toggleColumn}
                  onReset={tableColumns.resetColumns}
                />
                <button
                  onClick={() => partnerCols.autoFit()}
                  className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                  title="Ajustar largura das colunas ao conteúdo"
                >
                  <MoveHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Variante compacta do CTA primário (§17) — ativar parceiro não é o fluxo mais frequente da tela */}
              <button
                onClick={() => setIsNewWorkspaceModalOpen(true)}
                className="flex items-center gap-1.5 h-9 px-3.5 bg-orange-500 text-white rounded-[6px] hover:bg-orange-600 font-medium text-[13px] transition-all active:scale-95 shrink-0"
              >
                <Plus className="w-[15px] h-[15px]" />
                Novo parceiro
              </button>
            </div>

            {loading ? (
              <div className="text-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500 mx-auto"></div>
                <p className="mt-2 text-gray-500 text-sm">Carregando...</p>
              </div>
            ) : filteredWorkspaces.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-[10px] border border-gray-100">
                <Building2 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum parceiro encontrado</h3>
                <p className="text-sm text-gray-500">
                  {searchTerm ? 'Tente ajustar sua busca.' : 'Clique em "Novo parceiro" para habilitar o primeiro.'}
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-[10px] border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                  <table ref={partnerCols.tableRef} data-fixas={1} className={`text-left ${partnerCols.transborda ? 'tabela-fixa' : 'border-collapse'}`} style={{
                    tableLayout: 'fixed',
                    width: tableColumns.orderedVisibleColumns.reduce((s, k) => s + partnerCols.getWidth(k), 0) + partnerCols.getWidth('actions'),
                    minWidth: '100%',
                  }}>
                    <colgroup>
                      {tableColumns.orderedVisibleColumns.map(key => (
                        <col key={key} data-col-key={key} style={{ width: `${partnerCols.getWidth(key)}px` }} />
                      ))}
                      <col />
                      <col data-col-key="actions" style={{ width: `${partnerCols.getWidth('actions')}px` }} />
                    </colgroup>
                    <thead>
                      <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                        {tableColumns.orderedVisibleColumns.map(key => {
                          const def = PARTNER_COLUMN_HEADERS[key];
                          if (!def) return null;
                          return (
                            <SortableHeader key={key} colKey={key} label={def.label} uppercase={false}
                              sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection}
                              onSort={tableColumns.handleColumnSort}
                              onMoveColumn={tableColumns.moveColumn}
                              className={def.className}>
                              <partnerCols.ResizeHandle colKey={key} />
                            </SortableHeader>
                          );
                        })}
                        <th aria-hidden="true" className="border-r border-gray-100" />
                        <th className="px-6 py-2 text-right text-sm font-semibold text-gray-500">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {filteredWorkspaces.map((ws) => {
                        const stats = workspaceStats[ws.id] || { users: 0, documents: 0, requestsOpen: 0 };
                        return (
                          <tr
                            key={ws.id}
                            onClick={() => setSelectedWorkspace(ws)}
                            className="hover:bg-orange-50/50 transition-colors cursor-pointer group"
                          >
                            {tableColumns.orderedVisibleColumns.map(key => (
                              <td key={key} className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                {renderPartnerCell(key, ws, { stats, orgNames })}
                              </td>
                            ))}
                            <td aria-hidden="true"></td>
                            <td className="px-6 py-2.5 text-right">
                              {/* Editar/gerenciar = clique na linha (ação dominante, §9.1). Ações aqui são só o que sobra. */}
                              <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                                <ActionIconButton
                                  kind="view"
                                  icon={<Link2 className="w-4 h-4" />}
                                  title="Link de Acesso"
                                  onClick={() => { setSelectedWorkspace(ws); setTokenModalOpen(true); }}
                                />
                                <ActionIconButton
                                  kind="view"
                                  title="Visualizar como Parceiro"
                                  onClick={() => { setSelectedWorkspace(ws); setPreviewOpen(true); }}
                                />
                                <ActionIconButton
                                  kind="lock"
                                  icon={ws.is_active ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                                  tone={ws.is_active ? 'attention' : 'neutral'}
                                  title={ws.is_active ? 'Suspender' : 'Reativar'}
                                  onClick={(e) => handleToggleActiveInline(ws, e)}
                                />
                                <ActionIconButton
                                  kind="delete"
                                  title="Remover Parceiro"
                                  onClick={() => handleDeleteWorkspace(ws)}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* MODAL: ATIVAR NOVO WORKSPACE */}
      {isNewWorkspaceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-gray-200 max-w-md w-full p-6 rounded-2xl flex flex-col gap-4 shadow-2xl relative">
            <h3 className="text-md font-bold text-gray-900">Habilitar Portal do Parceiro</h3>
            
            <form onSubmit={handleCreateWorkspace} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500">Fornecedor / Prestador de Serviço</label>
                <select
                  required
                  value={newWorkspaceSupplierId}
                  onChange={(e) => setNewWorkspaceSupplierId(e.target.value)}
                  className="bg-white border border-gray-300 rounded-[6px] px-3 h-9 text-form-input text-gray-800 focus:outline-none enabled:hover:border-gray-400"
                >
                  <option value="">Selecione um prestador...</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {getSupplierDisplayName(s, appSettingsService.get().supplierNameDisplay)}{!organizationId ? ` — ${s.organization_name || 'Todas as Organizações'}` : ''}
                    </option>
                  ))}
                </select>
                {!organizationId && newWorkspaceSupplierId && !suppliers.find(s => s.id === newWorkspaceSupplierId)?.organization_id && (
                  <p className="text-xs text-blue-600 pt-1">
                    Este fornecedor é global ("Todas as Organizações") — o parceiro será ativado como global também, visível em qualquer organização.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 mt-2">
                <Button variant="ghost" type="button" onClick={() => setIsNewWorkspaceModalOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" className="bg-orange-500 hover:bg-orange-600 text-white">
                  Ativar Workspace
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PAINEL: CONVIDAR / EDITAR INTEGRANTE — lateral (UI_PATTERNS: criar e editar
          registro = Sheet). Era um modal central só para convidar; editar não existia. */}
      <Sheet open={isInviteUserModalOpen} onClose={fecharPainelIntegrante} size="md">
        <SheetHeader onClose={fecharPainelIntegrante}>
          <SheetTitle>{editingPartnerUser ? 'Editar integrante' : 'Convidar integrante'}</SheetTitle>
          <SheetDescription>
            {editingPartnerUser
              ? 'O e-mail é o login do integrante e não muda aqui. Para trocar, exclua e convide de novo.'
              : 'O integrante recebe um e-mail para criar a senha e passa a entrar em /portal-parceiro com o e-mail e a senha.'}
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={handleInviteUser} className="flex-1 flex flex-col min-h-0">
          <SheetPanel className="px-6 py-6">
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              {/* Contato que o fornecedor já tem em Minha organização › Meus Fornecedores
                  (pedido de 16/10/2026). Card porque tem estado e ação próprios (§30). */}
              {!editingPartnerUser && (
                <div className="col-span-2 rounded-[10px] border border-gray-100 bg-gray-50 p-4 space-y-2" data-testid="convite-contato-fornecedor">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-4 h-4 text-orange-500 shrink-0" />
                      <h3 className="text-sm font-semibold text-gray-900 truncate">
                        Contato em Meus Fornecedores{contatoConvite?.fornecedor ? ` · ${contatoConvite.fornecedor}` : ''}
                      </h3>
                    </div>
                    {(situacaoContato === 'disponivel' || situacaoContato === 'sem-email') && contatoConvite && !formIgualAoContato(inviteUser, contatoConvite) && (
                      <button
                        type="button"
                        onClick={usarContatoNoConvite}
                        className="shrink-0 h-8 px-3 rounded-[6px] border border-orange-200 bg-white text-[13px] font-medium text-orange-700 hover:bg-orange-50 transition-all active:scale-95"
                      >
                        Usar este contato
                      </button>
                    )}
                  </div>

                  {situacaoContato === 'carregando' ? (
                    <p className="text-sm text-gray-500">Buscando o contato do fornecedor...</p>
                  ) : situacaoContato === 'sem-cadastro' ? (
                    <p className="text-sm text-gray-500">Não foi possível ler o cadastro do fornecedor deste parceiro. Preencha os campos abaixo.</p>
                  ) : contatoConvite && (
                    <>
                      <div className="text-sm text-gray-700 space-y-0.5">
                        <p>{contatoConvite.nome || <span className="text-gray-400">Sem nome de contato</span>}</p>
                        <p>{contatoConvite.email || <span className="text-gray-400">Sem e-mail</span>}</p>
                        {contatoConvite.telefone && <p>{contatoConvite.telefone}</p>}
                      </div>
                      {situacaoContato === 'ja-integrante' && (
                        <p className="text-xs text-amber-700">
                          Este contato já é integrante deste parceiro. Para convidar outra pessoa, preencha os campos abaixo.
                        </p>
                      )}
                      {situacaoContato === 'sem-email' && (
                        <p className="text-xs text-amber-700">
                          O fornecedor não tem e-mail cadastrado. Cadastre em Minha organização › Meus Fornecedores › Endereços e contatos, ou informe o e-mail de login abaixo.
                        </p>
                      )}
                      {situacaoContato === 'disponivel' && !contatoConvite.nome && (
                        <p className="text-xs text-gray-500">
                          Sem "Nome do contato" no cadastro (Meus Fornecedores › Dados gerais): informe o nome da pessoa abaixo.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="space-y-1.5 col-span-2">
                <label className="text-xs font-semibold text-slate-500">Nome completo</label>
                <input
                  required
                  value={inviteUser.name}
                  onChange={(e) => editarCampoDoConvite('name', e.target.value)}
                  placeholder="Nome do integrante..."
                  className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-800 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 disabled:text-gray-500 disabled:cursor-not-allowed enabled:hover:border-gray-400 disabled:bg-gray-50"
                />
                {conviteAuto.has('name') && <p className="text-xs text-gray-400">Preenchido automaticamente</p>}
              </div>
              <div className="space-y-1.5 col-span-2">
                <label className="text-xs font-semibold text-slate-500">E-mail de login</label>
                <input
                  required
                  type="email"
                  value={inviteUser.email}
                  onChange={(e) => editarCampoDoConvite('email', e.target.value)}
                  placeholder="email@parceiro.com"
                  disabled={!!editingPartnerUser}
                  title={editingPartnerUser ? 'O e-mail é o login do integrante. Para trocar, exclua e convide de novo.' : undefined}
                  className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-800 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 disabled:text-gray-500 disabled:cursor-not-allowed enabled:hover:border-gray-400 disabled:bg-gray-50"
                />
                {conviteAuto.has('email') && <p className="text-xs text-gray-400">Preenchido automaticamente</p>}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500">Celular / telefone</label>
                <input
                  value={inviteUser.phone}
                  onChange={(e) => editarCampoDoConvite('phone', e.target.value)}
                  placeholder="(00) 00000-0000"
                  className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-800 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 disabled:text-gray-500 disabled:cursor-not-allowed enabled:hover:border-gray-400 disabled:bg-gray-50"
                />
                {conviteAuto.has('phone') && <p className="text-xs text-gray-400">Preenchido automaticamente</p>}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500">Perfil / permissão</label>
                <select
                  value={inviteUser.role}
                  onChange={(e) => setInviteUser({ ...inviteUser, role: e.target.value as PartnerRole })}
                  className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-800 focus:outline-none focus:ring-4 focus:ring-orange-500/10 focus:border-orange-500 disabled:text-gray-500 disabled:cursor-not-allowed cursor-pointer enabled:hover:border-gray-400 disabled:bg-gray-50"
                >
                  <option value="ADMINISTRADOR">Administrador (Total)</option>
                  <option value="GESTOR">Gestor (Visualização)</option>
                  <option value="FINANCEIRO">Somente Financeiro</option>
                  <option value="OPERACIONAL">Operacional / Obras</option>
                </select>
              </div>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button variant="secondary" type="button" onClick={fecharPainelIntegrante}>
              Cancelar
            </Button>
            <Button type="submit" disabled={savingPartnerUser} className="bg-orange-500 hover:bg-orange-600 text-white">
              {editingPartnerUser ? 'Salvar' : 'Convidar Integrante'}
            </Button>
          </SheetFooter>
        </form>
      </Sheet>

      {/* MODAL: COMPARTILHAR DOCUMENTO */}
      {isShareDocModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-gray-200 max-w-md w-full p-6 rounded-2xl flex flex-col gap-4 shadow-2xl relative">
            <h3 className="text-md font-bold text-gray-900">Compartilhar Arquivo GED</h3>
            
            <form onSubmit={handleShareDoc} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500">Documento / Projeto</label>
                <select
                  required
                  value={docToShareId}
                  onChange={(e) => setDocToShareId(e.target.value)}
                  className="bg-white border border-gray-300 rounded-[6px] px-3 h-9 text-form-input text-gray-800 focus:outline-none enabled:hover:border-gray-400"
                >
                  <option value="">Selecione um documento...</option>
                  {recommendedDocs.length > 0 && (
                    <optgroup label="★ Recomendados para este fornecedor">
                      {recommendedDocs.map(d => (
                        <option key={d.id} value={d.id}>[{CATEGORIA_LABELS[d.categoria] || d.categoria}] {d.nome}</option>
                      ))}
                    </optgroup>
                  )}
                  {CATEGORIA_ORDER.filter((cat) => docsByCategoria[cat]?.length).map((cat) => (
                    <optgroup key={cat} label={CATEGORIA_LABELS[cat] || cat}>
                      {docsByCategoria[cat].map((d) => (
                        <option key={d.id} value={d.id}>{d.nome}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {recommendedDocs.length > 0 && (
                  <p className="text-xs text-gray-400 pt-1">
                    ★ = documento já vinculado a este fornecedor ou a uma obra onde ele tem contrato ativo.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 mt-2">
                <Button variant="ghost" type="button" onClick={() => setIsShareDocModalOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" className="bg-orange-500 hover:bg-orange-600 text-white">
                  Compartilhar Arquivo
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PROMOVER ANEXO A DOCUMENTO DO GED */}
      {promotingAttachmentPath && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-gray-200 max-w-md w-full p-6 rounded-2xl flex flex-col gap-4 shadow-2xl relative">
            <h3 className="text-md font-bold text-gray-900">Promover Anexo a Documento do GED</h3>
            <p className="text-xs text-gray-500 leading-relaxed">
              Cria um documento formal em Gestão de Documentos apontando para este mesmo arquivo,
              já vinculado ao fornecedor <strong>{selectedWorkspace?.supplier_name}</strong>. O anexo
              original da solicitação continua disponível normalmente.
            </p>

            <form onSubmit={handleConfirmPromote} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500">Nome do Documento</label>
                <input
                  required
                  value={promoteDocName}
                  onChange={(e) => setPromoteDocName(e.target.value)}
                  className="bg-white border border-gray-300 rounded-[6px] px-3.5 h-9 text-form-input text-gray-800 focus:outline-none focus:border-orange-500 enabled:hover:border-gray-400"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500">Categoria</label>
                <select
                  value={promoteDocCategoria}
                  onChange={(e) => setPromoteDocCategoria(e.target.value)}
                  className="bg-white border border-gray-300 rounded-[6px] px-3 h-9 text-form-input text-gray-800 focus:outline-none enabled:hover:border-gray-400"
                >
                  {CATEGORIA_ORDER.map((cat) => (
                    <option key={cat} value={cat}>{CATEGORIA_LABELS[cat]}</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 mt-2">
                <Button variant="ghost" type="button" onClick={() => setPromotingAttachmentPath(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={promoting} className="bg-orange-500 hover:bg-orange-600 text-white disabled:opacity-50">
                  {promoting ? 'Promovendo...' : 'Promover ao GED'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LINK DE ACESSO PÚBLICO (SEM LOGIN) */}
      {tokenModalOpen && selectedWorkspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-gray-200 max-w-lg w-full p-6 rounded-2xl flex flex-col gap-4 shadow-2xl relative">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-md font-bold text-gray-900">Link de Acesso ao Portal</h3>
                <p className="text-sm text-gray-400 font-medium mt-0.5">{selectedWorkspace.supplier_name}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setTokenModalOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>

            <p className="text-xs text-gray-500 leading-relaxed">
              Compartilhe este link com o fornecedor para que ele acesse o portal direto, sem
              precisar de senha ou cadastro prévio. Ele consegue ver documentos e contratos,
              enviar mensagens e abrir solicitações — só o envio de arquivos fica restrito ao
              acesso convidado (com login).
            </p>

            {/* Parceiro global + "Todas as organizações" no topo: nenhuma organização dona
                do link é derivável — escolha manual aqui em vez de bloquear a ação. */}
            {!derivedTokenOrgId && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-500">Organização responsável pelo link</label>
                <select
                  value={tokenOrgOverride}
                  onChange={(e) => setTokenOrgOverride(e.target.value)}
                  className="bg-white border border-gray-300 rounded-[6px] px-3 h-9 text-form-input text-gray-800 focus:outline-none enabled:hover:border-gray-400"
                >
                  <option value="">Selecione a organização...</option>
                  {Object.entries(orgNames).map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-400 pt-1">
                  Este parceiro é global (sem organização própria) e nenhuma organização
                  específica está selecionada no topo do sistema — escolha quem vai administrar
                  este link (gerar, regenerar, revogar).
                </p>
              </div>
            )}

            {tokenLoading ? (
              <div className="text-center py-6 text-xs text-gray-400">Carregando...</div>
            ) : situacaoDoLinkDoPortal(portalToken) === 'ativo' && portalToken ? (
              <>
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 flex flex-col gap-1">
                  <p className="text-xs font-mono text-gray-700 break-all">
                    {partnerPortalTokenService.buildPortalUrl(portalToken.token)}
                  </p>
                  <p className="text-[11px] text-gray-400">
                    Expira em: {new Date(portalToken.expires_at).toLocaleDateString('pt-BR')}
                    {portalToken.last_used_at && ` · Último acesso: ${new Date(portalToken.last_used_at).toLocaleDateString('pt-BR')}`}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button onClick={handleCopyPortalLink} className="flex-1 bg-orange-500 hover:bg-orange-600 text-white">
                    {tokenCopied ? 'Copiado!' : 'Copiar Link'}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={handleGenerateToken}
                    disabled={!effectiveTokenOrgId}
                    title={effectiveTokenOrgId ? 'Gerar um novo link (invalida o atual)' : 'Escolha a organização responsável acima'}
                  >
                    Regenerar
                  </Button>
                  <Button variant="ghost" onClick={handleRevokeToken} className="text-red-500 hover:bg-red-50" title="Revogar acesso">
                    Revogar
                  </Button>
                </div>
              </>
            ) : (
              <>
                {situacaoDoLinkDoPortal(portalToken) === 'vencido' && portalToken && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <p className="text-sm font-semibold text-amber-700">
                      Link expirado em {new Date(portalToken.expires_at).toLocaleDateString('pt-BR')}
                    </p>
                    <p className="text-xs text-gray-600 mt-0.5">O parceiro vê "Link inválido ou expirado". Gere um novo link e envie a ele.</p>
                  </div>
                )}
                <Button
                  onClick={handleGenerateToken}
                  disabled={!effectiveTokenOrgId}
                  title={effectiveTokenOrgId ? undefined : 'Escolha a organização responsável acima'}
                  className="bg-orange-500 hover:bg-orange-600 text-white disabled:opacity-50"
                >
                  {situacaoDoLinkDoPortal(portalToken) === 'vencido' ? 'Gerar novo link' : 'Gerar Link de Acesso'}
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: CONFIGURAR ABAS — espelha o painel do Portal do Fornecedor */}
      {showTabConfig && selectedWorkspace && (
        <ConfigAbasModal
          tituloId="config-abas-parceiro-titulo"
          titulo="Portal do Parceiro"
          subtitulo={`Abas visíveis para ${selectedWorkspace.supplier_name || 'o parceiro'}`}
          ids={PARTNER_PORTAL_TAB_IDS}
          rotulos={PARTNER_PORTAL_TAB_LABELS}
          icones={PORTAL_TAB_ICONS}
          habilitadas={enabledPortalTabs}
          onToggle={togglePortalTabVisibility}
          onClose={() => setShowTabConfig(false)}
        />
      )}

      {/* MODAL: CONFIGURAR ABAS DO CONTRATO — vale para todos os contratos do parceiro */}
      {showContractTabConfig && selectedWorkspace && (
        <ConfigAbasModal
          tituloId="config-abas-contrato-titulo"
          titulo="Detalhe do contrato"
          subtitulo={`Abas visíveis para ${selectedWorkspace.supplier_name || 'o parceiro'} em todos os contratos`}
          aviso={ocultaParaParceiro('contratos')
            ? 'A aba Contratos está oculta no portal. Esta configuração vale quando ela for liberada.'
            : undefined}
          ids={PARTNER_CONTRACT_TAB_IDS}
          rotulos={PARTNER_CONTRACT_TAB_LABELS}
          icones={CONTRACT_TAB_ICONS}
          habilitadas={enabledContractTabs}
          onToggle={toggleContractTabVisibility}
          onClose={() => setShowContractTabConfig(false)}
        />
      )}

      {/* PRÉ-VISUALIZAÇÃO: como o parceiro veria o próprio portal */}
      {previewOpen && selectedWorkspace && (
        <div className="fixed inset-0 z-[10000] bg-black">
          <button
            onClick={() => setPreviewOpen(false)}
            className="absolute top-3 right-3 z-[10001] flex items-center gap-1.5 px-3 py-1.5 bg-white text-gray-800 rounded-lg text-xs font-bold shadow-lg hover:bg-gray-100"
          >
            <X className="w-3.5 h-3.5" />
            Fechar Pré-visualização
          </button>
          <Suspense fallback={<div className="flex items-center justify-center h-screen bg-[#141414] text-white text-sm">Carregando pré-visualização...</div>}>
            <PartnerPortalPreview userEmail="" previewWorkspaceId={selectedWorkspace.id} onExitPreview={() => setPreviewOpen(false)} />
          </Suspense>
        </div>
      )}

      {/* Devolver medição — o motivo é obrigatório e viaja para o parceiro em
          `rejection_reason`; sem ele o fornecedor recebe a devolução sem saber
          o que corrigir. Painel lateral (UI_PATTERNS / §26): é entrada de dado,
          não interrupção crítica. */}
      <Sheet open={!!rejectTarget} onClose={() => { setRejectTarget(null); setRejectReason(''); }} size="md">
        <SheetHeader onClose={() => { setRejectTarget(null); setRejectReason(''); }}>
          <SheetTitle>Devolver medição{rejectTarget ? ` nº ${rejectTarget.numero}` : ''}</SheetTitle>
          <SheetDescription>A medição volta para "Pendente" e o parceiro vê o motivo no portal dele.</SheetDescription>
        </SheetHeader>
        <SheetPanel className="px-6 py-6 space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-500">Motivo da devolução</label>
            <textarea
              autoFocus
              rows={4}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ex: quantidades não conferem com o diário de obra."
              className="w-full px-4 py-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 resize-none enabled:hover:border-gray-400"
            />
          </div>
        </SheetPanel>
        <SheetFooter>
          <Button variant="secondary" onClick={() => { setRejectTarget(null); setRejectReason(''); }}>Cancelar</Button>
          <Button
            variant="danger"
            onClick={handleRejectMeasurement}
            disabled={!rejectReason.trim() || measurementBusy !== null}
          >
            Devolver medição
          </Button>
        </SheetFooter>
      </Sheet>

      {/* Liberar retenção — componente já existente (aba Financeiro do contrato),
          reusado sem alteração: um só lugar valida saldo e grava a liberação. */}
      {releaseContract && (
        <ContractRetentionReleaseModal
          isOpen={!!releaseContract}
          onClose={() => setReleaseContract(null)}
          contract={releaseContract}
          ledger={retentionLedgers[releaseContract.id] ?? null}
          onSuccess={() => {
            notify('Retenção liberada.');
            if (selectedWorkspace) carregarFinanceiro(selectedWorkspace.id, workspaceContracts);
          }}
        />
      )}

      {/* Toast — §13 */}
      {notification && (
        <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium ${
          notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}>
          <AlertCircle className="w-4 h-4 shrink-0" />
          {notification.message}
        </div>
      )}
    </div>
  );
};
