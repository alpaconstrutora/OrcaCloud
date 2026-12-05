import React from 'react';
import Layout from './components/Layout';
import Auth from './components/Auth';
import ResetPassword, { LinkDeAcessoInvalido } from './components/ResetPassword';
import LoginGateway from './components/LoginGateway';
// Estático como o Auth (não lazy): é a primeira tela de uma rota de entrada, e um
// Suspense ali viraria um piscar de loader antes do formulário.
import PortalLogin from './components/portal/PortalLogin';
import InvestorLogin from './components/portal/InvestorLogin';
import { entradaDoPortal, entradaDaUrlAtual, rotaDeEntradaDoPortal } from './lib/entradasDoPortal';
import { tokenDoCelularDaUrl } from './services/celular/celularLinkService';

const AIChat      = React.lazy(() => import('./components/AIChat'));
const ProjectModal = React.lazy(() => import('./components/ProjectModal'));
import { supabase } from './lib/supabase';
import { proPublicoAtivo, destinoDaContaSoPro, contaSoPro } from './utils/proPublico';
import { atsService } from './services/atsService';
import { Loader2, Lock, Shield, WifiOff } from 'lucide-react';

// Portal do Colaborador sob demanda, como os outros portais: antes vinha no pacote
// principal, que todo usuário do app baixa. O portão dispara o download junto com a
// validação do token (sem cascata), e os dois carregamentos são a mesma tela.
const importarPortalColaborador = () => import('./components/LaborPortal');
const PortalView = React.lazy(() => importarPortalColaborador().then(m => ({ default: m.PortalView })));

const CarregandoPortalColaborador: React.FC = () => (
  <div className="h-[100dvh] flex items-center justify-center bg-portal-chao" role="status">
    <Loader2 className="w-6 h-6 animate-spin motion-reduce:animate-none text-portal-grafite" aria-hidden="true" />
    <span className="sr-only">Carregando o portal</span>
  </div>
);

// Acesso público via token — sem login
const PortalTokenGate: React.FC<{ token: string }> = ({ token }) => {
  const [state, setState] = React.useState<'loading' | 'ok' | 'error'>('loading');
  const [empId, setEmpId] = React.useState('');
  const [orgId, setOrgId] = React.useState('');

  React.useEffect(() => {
    importarPortalColaborador().catch(() => { /* o React.lazy tenta de novo e mostra o erro */ });
    atsService.validatePortalToken(token)
      .then(res => {
        if (res.valid && res.employee_id && res.org_id) {
          setEmpId(res.employee_id);
          setOrgId(res.org_id);
          setState('ok');
        } else {
          setState('error');
        }
      })
      .catch(() => setState('error'));
  }, [token]);

  if (state === 'loading') return <CarregandoPortalColaborador />;

  if (state === 'error') return (
    <div className="h-[100dvh] flex items-center justify-center bg-portal-chao px-5">
      <div className="max-w-xs text-center space-y-2">
        <Lock className="w-8 h-8 mx-auto mb-3 text-portal-grafite" aria-hidden="true" />
        <h1 className="text-lg font-bold text-portal-grafite">Link inválido ou expirado</h1>
        <p className="text-sm text-portal-secundario">Peça um novo link ao seu gestor.</p>
      </div>
    </div>
  );

  return (
    <div className="h-screen bg-white overflow-hidden">
      {/* O token é repassado porque os RPCs da Academia recortam por ele
          (nunca por employee_id cru, que seria enumerável). */}
      <React.Suspense fallback={<CarregandoPortalColaborador />}>
        <PortalView employeeId={empId} orgId={orgId} portalToken={token} onLogout={() => { window.location.href = '/'; }} />
      </React.Suspense>
    </div>
  );
};
// Portal do Cliente via token público
// `onLogout` só vem no login por e-mail (16/10/2026): a mesma casca do link, com
// "Sair" no menu de conta. Pelo link não há sessão para encerrar.
const ClientPortalTokenGate: React.FC<{ token: string; onLogout?: () => void }> = ({ token, onLogout }) => {
  const [state, setState] = React.useState<'loading' | 'ok' | 'error' | 'expirou-lembrado'>('loading');
  // Lido UMA vez, na montagem: se o carregamento roda de novo (StrictMode, troca de
  // token), o lembrado já apagado não pode virar "Link inválido" por cima do aviso.
  const [eraLembrado] = React.useState(() => acessoLembrado() === token);

  // Instalável como "Portal do Cliente", não como o app interno (manifest do build
  // abre em "/", o login interno). iPhone/iPad: SEM manifest — o ícone guarda o
  // endereço da página, com o link. Plano 2026-11-30-portal-cliente-link-whatsapp-qr-instalar, parte 3.
  React.useEffect(() => {
    const volta = trocarManifesto(ehAparelhoApple() ? null : '/portal-cliente.webmanifest');
    // Instalou pelo menu do navegador (sem o botão do portal): lembra o link, senão
    // o app instalado abre no login. Quem entrou por senha (`onLogout`) já tem sessão.
    const aoInstalar = () => { if (!onLogout) lembrarAcesso(token); };
    window.addEventListener('appinstalled', aoInstalar);
    return () => { volta(); window.removeEventListener('appinstalled', aoInstalar); };
  }, [token, onLogout]);
  const [clientData, setClientData] = React.useState<any>(null);
  const [projectSettings, setProjectSettings] = React.useState<any>(null);
  const [orgId, setOrgId] = React.useState('');

  React.useEffect(() => {
    (async () => {
      try {
        const res = await clientPortalService.getPortalData(token);
        if (!res.valid || !res.client) {
          // O BANCO recusou (revogado ou link novo gerado): o lembrado não vale mais.
          // Falha de rede cai no catch e NÃO apaga — sem sinal, o cliente não perde o acesso.
          if (eraLembrado) { esquecerAcesso(); setState('expirou-lembrado'); return; }
          setState('error'); return;
        }
        const cli = res.client;
        setOrgId(cli.organization_id);
        // Mapeia campos snake_case → camelCase que ClientArea espera
        setClientData({
          id: cli.id,
          name: cli.name,
          // Apelido — a saudação do topo do portal ("Olá, ___"). Este mapa é
          // campo a campo: coluna nova de `clients` que o portal precise ver
          // tem de entrar aqui também, senão chega da RPC e morre no caminho.
          nickname: cli.nickname,
          email: cli.email,
          phone: cli.phone,
          document: cli.document,
          type: cli.type,
          address: cli.address,
          address_number: cli.address_number,
          neighborhood: cli.neighborhood,
          zip_code: cli.zip_code,
          city: cli.city,
          state: cli.state,
          category: cli.category,
          organization_id: cli.organization_id,
          clientDocuments: cli.client_documents ?? cli.clientDocuments ?? [],
          financialInfo: cli.financial_info ?? cli.financialInfo ?? null,
          diaryEntries: cli.diary_entries ?? cli.diaryEntries ?? [],
          scheduleInfo: cli.schedule_info ?? cli.scheduleInfo ?? null,
          aiInsight: cli.ai_insight ?? cli.aiInsight ?? null,
          visualGallery: cli.visual_gallery ?? cli.visualGallery ?? [],
          // Fonte canônica das abas visíveis: prioriza portal_tabs da RPC
          // (clients.portal_tabs), com fallback ao legado no próprio cliente.
          portalTabs: (res.portal_tabs ?? cli.portal_tabs ?? cli.portalTabs) ?? undefined,
        });
        // Monta settings: usa projeto vinculado se disponível, e injeta portal_tabs em qualquer caso
        const baseSettings = res.project
          ? { ...res.project.settings, id: res.project.id, name: res.project.name }
          : {};
        // portal_tabs da RPC tem precedência (busca também em outros projetos da org como fallback)
        if (res.portal_tabs !== undefined && res.portal_tabs !== null) {
          (baseSettings as any).clientPortalTabs = res.portal_tabs;
        }
        setProjectSettings(baseSettings);
        setState('ok');
      } catch {
        setState('error');
      }
    })();
  }, [token]);

  if (state === 'loading') return (
    <div className="h-screen flex items-center justify-center bg-blue-50">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-black text-blue-700 uppercase tracking-widest">Carregando portal...</p>
      </div>
    </div>
  );

  if (state === 'expirou-lembrado') return (
    <div className="h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center space-y-3 p-8 max-w-sm">
        <p className="text-4xl">🔒</p>
        <p className="text-lg font-semibold text-slate-800">Este acesso expirou</p>
        <p className="text-sm text-slate-500">Peça um novo link à construtora. Se você tem e-mail e senha do portal, pode entrar por eles.</p>
        <button type="button" onClick={() => window.location.replace('/portal-cliente')}
          className="h-11 px-5 rounded-[10px] bg-slate-900 text-white text-sm font-medium">
          Entrar com e-mail e senha
        </button>
      </div>
    </div>
  );

  if (state === 'error') return (
    <div className="h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center space-y-3 p-8">
        <p className="text-4xl">🔒</p>
        <p className="text-lg font-black text-slate-800">Link inválido ou expirado</p>
        <p className="text-sm text-slate-500">Solicite um novo link à construtora.</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <React.Suspense fallback={<div className="h-screen flex items-center justify-center"><div className="w-6 h-6 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>}>
        <ClientArea
          settings={projectSettings || { name: '', location: '', standard: '', cubRate: 0, area: 0, bdi: 0, ls: 0, database: '', referenceMonth: '', socialChargesMode: '', wbs: [] }}
          budget={[]}
          profile={{ group: 'CLIENTE', role: '' }}
          clientProfile={clientData}
          organizationId={orgId}
          portalToken={token}
          onClientSelect={() => {}}
          isPreview
          onLogout={onLogout}
        />
      </React.Suspense>
    </div>
  );
};

import PublicOrderView from './components/PublicOrderView';
import PublicProposalView from './components/PublicProposalView';
import { tokenDoEspelhoPublico } from './services/espelhoPublicoService';
import { tokenDaLanding } from './utils/landingDaOportunidade';
import { PublicEspecificacoesView } from './components/PublicEspecificacoesView';
import { clientPortalService } from './services/clientPortalService';
import { brokerPortalService } from './services/brokerPortalService';
import InvestorPortalTokenGate from './components/investor/portal/InvestorPortalTokenGate';
import { partnerPortalTokenService } from './services/partnerPortalTokenService';
import { supplierPortalTokenService } from './services/supplierPortalTokenService';
const ClientArea = React.lazy(() => import('./components/ClientArea').then(m => ({ default: m.ClientArea })));
const BrokerPortal = React.lazy(() => import('./components/BrokerPortal'));
const CelularTokenGate = React.lazy(() => import('./components/celular/CelularTokenGate'));
// Portal de Crédito — casca própria, fora do <Layout>: o credor não é membro de
// organização nenhuma, então nada do app interno se aplica a ele.
const LenderPortal = React.lazy(() => import('./components/credit/portal/LenderPortal'));
const PartnerPortalPublic = React.lazy(() => import('./components/partner/PartnerPortal').then(m => ({ default: m.PartnerPortal })));
const SupplierDashboardPublic = React.lazy(() => import('./components/SupplierDashboard'));
// Portal de Treinamentos — casca própria, fora do <Layout>: o treinando
// (colaborador ou terceirizado) não é membro de organização; entra por e-mail.
const TrainingPortal = React.lazy(() => import('./components/training/TrainingPortal'));
// Portal do Síndico (20/10/2026): casca própria, carrega os dados por token.
const SindicoPortal = React.lazy(() => import('./components/sindico/SindicoPortal'));
// ÒPURA Pro público (/pro, 14/11/2026): casca própria, fora do <Layout> — o autônomo de fora
// usa SÓ o Pro. docs/planos/2026-11-14-opura-pro-publico.md
const ProPublico = React.lazy(() => import('./components/pro/ProPublico'));

// Portal do Investidor via token público — components/investor/portal/InvestorPortalTokenGate.tsx (29/11/2026).

// Portal do Corretor via token público
const BrokerPortalTokenGate: React.FC<{ token: string; onLogout?: () => void }> = ({ token, onLogout }) => {
  const [state, setState] = React.useState<'loading' | 'ok' | 'error'>('loading');
  const [brokerData, setBrokerData] = React.useState<any>(null);
  const [orgId, setOrgId] = React.useState('');

  React.useEffect(() => {
    brokerPortalService.getPortalData(token)
      .then(res => {
        if (!res.valid || !res.broker) { setState('error'); return; }
        setBrokerData(res.broker);
        setOrgId(res.org_id || res.broker.organization_id || '');
        setState('ok');
      })
      .catch(() => setState('error'));
  }, [token]);

  if (state === 'loading') return (
    <div className="h-screen flex items-center justify-center bg-indigo-50">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-black text-indigo-700 uppercase tracking-widest">Carregando portal...</p>
      </div>
    </div>
  );

  if (state === 'error') return (
    <div className="h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center space-y-3 p-8">
        <p className="text-4xl">🔒</p>
        <p className="text-lg font-black text-slate-800">Link inválido ou expirado</p>
        <p className="text-sm text-slate-500">Solicite um novo link à construtora.</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <React.Suspense fallback={<div className="h-screen flex items-center justify-center"><div className="w-6 h-6 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" /></div>}>
        <BrokerPortal
          profile={{ group: 'CORRETOR', role: '', email: brokerData.email }}
          organizationId={orgId}
          portalToken={token}
          initialBroker={brokerData}
          isPreview
          onLogout={onLogout}
        />
      </React.Suspense>
    </div>
  );
};

// Portal do Parceiro via token público
const PartnerPortalTokenGate: React.FC<{ token: string }> = ({ token }) => {
  const [state, setState] = React.useState<'loading' | 'ok' | 'error'>('loading');

  React.useEffect(() => {
    partnerPortalTokenService.getPortalData(token)
      .then(res => setState(res.valid && res.workspace ? 'ok' : 'error'))
      .catch(() => setState('error'));
  }, [token]);

  if (state === 'loading') return (
    <div className="h-screen flex items-center justify-center bg-[#141414]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-black text-orange-400 uppercase tracking-widest">Carregando portal...</p>
      </div>
    </div>
  );

  if (state === 'error') return (
    <div className="h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center space-y-3 p-8">
        <p className="text-4xl">🔒</p>
        <p className="text-lg font-black text-slate-800">Link inválido ou expirado</p>
        <p className="text-sm text-slate-500">Solicite um novo link à construtora.</p>
      </div>
    </div>
  );

  return (
    <React.Suspense fallback={<div className="h-screen flex items-center justify-center bg-[#141414]"><div className="w-6 h-6 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>}>
      <PartnerPortalPublic userEmail="" portalToken={token} />
    </React.Suspense>
  );
};

// Portal do Fornecedor via token público — mesmo formato do Portal do Parceiro,
// reaproveitando o próprio SupplierDashboard (que já roda em modo token via `portalToken`).
const SupplierPortalTokenGate: React.FC<{ token: string; onLogout?: () => void }> = ({ token, onLogout }) => {
  const [state, setState] = React.useState<'loading' | 'ok' | 'error'>('loading');
  const [supplier, setSupplier] = React.useState<import('./types').Supplier | null>(null);

  React.useEffect(() => {
    supplierPortalTokenService.getPortalData(token)
      .then(res => {
        if (res.valid && res.supplier) {
          setSupplier(res.supplier);
          setState('ok');
        } else {
          setState('error');
        }
      })
      .catch(() => setState('error'));
  }, [token]);

  if (state === 'loading') return (
    <div className="h-screen flex items-center justify-center bg-[#F2F2F4]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-[#E1553C] border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-black text-[#C24428] uppercase tracking-widest">Carregando portal...</p>
      </div>
    </div>
  );

  if (state === 'error') return (
    <div className="h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center space-y-3 p-8">
        <p className="text-4xl">🔒</p>
        <p className="text-lg font-black text-slate-800">Link inválido ou expirado</p>
        <p className="text-sm text-slate-500">Solicite um novo link à construtora.</p>
      </div>
    </div>
  );

  // Fora do <Layout> (guard roda antes dele). Desde 2026-08-19 o gutter §20.2
  // vem da própria casca standalone do portal (igual ao Portal do Investidor e
  // ao Portal do Cliente) — não duplicar aqui.
  return (
    <div className="min-h-screen bg-gray-50">
      <React.Suspense fallback={<div className="h-screen flex items-center justify-center"><div className="w-6 h-6 border-4 border-[#E1553C] border-t-transparent rounded-full animate-spin" /></div>}>
        <SupplierDashboardPublic supplierProfile={supplier} portalToken={token} isPreview onLogout={onLogout} />
      </React.Suspense>
    </div>
  );
};
import { ContractModal } from './components/ContractModal';
import { INITIAL_PROJECT_SETTINGS } from './constants';
import { BudgetEntry, ProjectSettings, Organization, Contract, Client, ProfileGroup } from './types';
import { useStore, sairPorAvisoDeOutraAba } from './store/useStore';
import { destinoDoLinkDeNotificacao } from './utils/linkNotificacao';
import { useToast } from './hooks/useToast';
import { usePersistenceSync } from './hooks/usePersistenceSync';
import { useAuthSync } from './hooks/useAuthSync';
import { loginFeitoNestaAba } from './lib/loginNestaAba';
import { tipoDoLinkDeAcesso, linkDeAcesso } from './lib/linkDeAcesso';
import { useProjectOperations } from './hooks/useProjectOperations';
import { useOrgContext } from './hooks/useOrgContext';
import AppRouter from './components/AppRouter';
import { ErrorBoundary } from './components/ErrorBoundary';
// Espelho público do comprador (E2, docs/planos/2026-12-02-espelho-publico-do-comprador.md): link do corretor, sem login.
const EspelhoPublico = React.lazy(() => import('./components/espelhoPublico/EspelhoPublico'));
const LandingPublica = React.lazy(() => import('./components/landing/LandingPublica'));
const PublicPlantChecker = React.lazy(() => import('./components/public/PublicPlantChecker').then(m => ({ default: m.PublicPlantChecker })));
const PublicCertificadoChecker = React.lazy(() => import('./components/public/PublicCertificadoChecker').then(m => ({ default: m.PublicCertificadoChecker })));
const PublicDocumentoChecker = React.lazy(() => import('./components/public/PublicDocumentoChecker').then(m => ({ default: m.PublicDocumentoChecker })));
// Assinatura interna sem certificado (docs/planos/2026-11-21-assinatura-eletronica-interna.md):
// validação pública (QR do manifesto) e página da testemunha (link pessoal).
const PublicAssinaturaChecker = React.lazy(() => import('./components/public/PublicAssinaturaChecker').then(m => ({ default: m.PublicAssinaturaChecker })));
const PublicAssinaturaLink = React.lazy(() => import('./components/public/PublicAssinaturaLink').then(m => ({ default: m.PublicAssinaturaLink })));
const AssinaturaDoMembroPeloLink = React.lazy(() => import('./components/assinatura/AssinaturaDoMembroPeloLink').then(m => ({ default: m.AssinaturaDoMembroPeloLink })));
import { trocarManifesto } from './lib/manifestoDaPagina';
import { ehAparelhoApple } from './lib/instalarPortal';
import { acessoLembrado, lembrarAcesso, esquecerAcesso, tokenDaEntradaDoPortal } from './lib/acessoLembradoPortalCliente';
import { PWAInstallPrompt, OfflineIndicator } from './components/PWAInstallPrompt';
import { AvisoVersaoNova } from './components/AvisoVersaoNova';
import { useTabRouter } from './hooks/useTabRouter';
import { syncViewToUrl } from './lib/tabRouter';
import { useConfirm } from './components/ui/confirm';
import { haPendenciaDeSaida, limparPendencias, CONFIRMAR_SAIDA } from './lib/guardaDeSaida';

const App: React.FC = () => {
  const {
    activeView, setActiveView,
    isProjectModalOpen, setIsProjectModalOpen,
    projectModalMode,
    projectId, setProjectId,
    session, setSession,
    loadingSession, setLoadingSession,
    selectedLoginGroup, setSelectedLoginGroup, selectLoginGroupForRoute,
    currentProfile, setCurrentProfile,
    clients, setClients,
    investorProfile, setInvestorProfile,
    clientProfile, setClientProfile,
    supplierProfile, setSupplierProfile,
    portalTokenDoLogin, setPortalTokenDoLogin,
    isNotificationOpen, setIsNotificationOpen,
    projectSettings, setProjectSettings,
    budget, setBudget,
    isAIChatOpen, setIsAIChatOpen,
    organizations, setOrganizations,
    projects, allProjects, setProjects,
    managementTab, setManagementTab,
    authError, setAuthError,
    isValidating, setIsValidating,
    profileSynchronized, setProfileSynchronized,
    isRehydrating, setIsRehydrating,
    activeClientId, setActiveClientId,
    favorites, setFavorites,
    suppliesOrderMode, setSuppliesOrderMode,
    activeOrganizationId, setActiveOrganizationId,
    fetchProjects, fetchClients, fetchOrganizations,
    fetchCompanies,
    projectsLoading,
  } = useStore();

  // Organização do seletor do topo, já com a herança de empresa/obra resolvida.
  // É a autoridade sobre qual organização o sistema usa — ver hooks/useOrgContext.tsx.
  const { orgId: contextOrgId } = useOrgContext();

  // Local state for UI flow
  const [isResettingPassword, setIsResettingPassword] = React.useState(false);
  const [projectModalInitialClassification, setProjectModalInitialClassification] = React.useState<'OBRA' | 'ORCAMENTO' | 'PLANEJAMENTO' | 'DIARIO' | undefined>(undefined);
  const [editingOrganizationId, setEditingOrganizationId] = React.useState<string | null>(null);
  const [isCreatingOrganization, setIsCreatingOrganization] = React.useState(false);
  const [isCreatingQuotation, setIsCreatingQuotation] = React.useState(false);
  const [editingQuotationId, setEditingQuotationId] = React.useState<string | null>(null);
  const [selectedQuotationId, setSelectedQuotationId] = React.useState<string | null>(
    localStorage.getItem('app_selected_quotation_id')
  );
  const [isCreatingContract, setIsCreatingContract] = React.useState(false);
  const [selectedContractId, setSelectedContractId] = React.useState<string | null>(
    localStorage.getItem('app_selected_contract_id')
  );
  const [editingContract, setEditingContract] = React.useState<Contract | null>(null);
  const [contractsVersion, setContractsVersion] = React.useState(0);

  const { localToast, showToast } = useToast();

  // "Novo pedido" é tela da aba Suprimentos › Pedidos (AppRouter), no lugar da
  // lista. Sair da aba cancela a criação — senão voltar a ela reabriria o
  // formulário vazio no lugar da lista.
  const [isCreatingOrder, setIsCreatingOrder] = React.useState(false);
  React.useEffect(() => {
    if (activeView !== 'supplies-orders') setIsCreatingOrder(false);
  }, [activeView]);
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(
    localStorage.getItem('app_selected_order_id')
  );
  const [pendingSupplierOrderId, setPendingSupplierOrderId] = React.useState<string | null>(null);
  const [pendingSupplierOrderViewMode, setPendingSupplierOrderViewMode] = React.useState<'details' | 'logistics' | undefined>(undefined);
  const [isCreatingImovibStudy, setIsCreatingImovibStudy] = React.useState(
    localStorage.getItem('app_is_creating_imovib') === 'true'
  );
  const [editingImovibStudyId, setEditingImovibStudyId] = React.useState<string | null>(
    localStorage.getItem('app_editing_imovib_id')
  );
  const [viewingImovibStudyId, setViewingImovibStudyId] = React.useState<string | null>(
    localStorage.getItem('app_viewing_imovib_id')
  );

  // Troca de módulo com edição não salva (lib/guardaDeSaida.ts): menu lateral,
  // paleta e menu de perfil passam por aqui (Layout.onChangeView) e o
  // voltar/avançar do navegador pelo useTabRouter — os dois perguntam antes.
  const confirmGlobal = useConfirm();
  const confirmarSaida = React.useCallback(() => confirmGlobal(CONFIRMAR_SAIDA), [confirmGlobal]);
  const trocarDeTela = React.useCallback(async (view: string) => {
    if (view !== activeView && haPendenciaDeSaida()) {
      if (!(await confirmarSaida())) return;
      limparPendencias();
    }
    setActiveView(view);
  }, [activeView, confirmarSaida, setActiveView]);

  // Multi-tab routing: sync URL hash → state and handle cross-tab auth events.
  // O "Sair" de outra aba NÃO pode ser `logout` puro: ele reenvia o aviso e as abas
  // ficavam se derrubando sem fim (16/11/2026, __tests__/sairEcoEntreAbas.test.ts).
  useTabRouter(activeView, setActiveView, sairPorAvisoDeOutraAba, confirmarSaida);

  // Ensure the URL hash reflects the current view on first render.
  React.useEffect(() => {
    syncViewToUrl(activeView);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNavigate = React.useCallback((link: string) => {
    setIsNotificationOpen(false);
    if (link.includes('/supplier-portal')) {
      setActiveView('supplier-area');
      const params = new URLSearchParams(link.split('?')[1]);
      const orderId = params.get('order');
      if (orderId) {
        setPendingSupplierOrderId(orderId);
        setPendingSupplierOrderViewMode('details');
      }
    } else {
      // `/contas-a-receber?tx=` e `/contas-a-pagar?tx=` abrem a tela já no
      // título (deep-link do store); o resto só troca de tela, como antes.
      const destino = destinoDoLinkDeNotificacao(link);
      if (destino?.foco) useStore.getState().navigateToFocus(destino.view, destino.foco.ref, destino.foco.source);
      else if (destino?.pedidoId) { setSelectedOrderId(destino.pedidoId); setActiveView(destino.view); }
      else if (destino?.abaLocacoes) {
        // A aba de Locações mora no próprio módulo (localStorage + evento): grava
        // antes de abrir a tela e avisa o módulo se ele já estiver aberto.
        localStorage.setItem('rentals_active_tab', destino.abaLocacoes);
        window.dispatchEvent(new CustomEvent('rentals:abrir-aba', { detail: destino.abaLocacoes }));
        setActiveView(destino.view);
      }
      else if (destino) setActiveView(destino.view);
    }
  }, [setActiveView, setIsNotificationOpen, setSelectedOrderId]);

  React.useEffect(() => {
    if (session?.user?.id) {
      fetchProjects();
    }
    // `organizations` saiu das dependências junto com o parâmetro: a busca não
    // usava a lista, mas a identidade do array mudava quando
    // `fetchOrganizations` resolvia — e o efeito refazia 1,2 MB de `projects`.
  }, [projectId, fetchProjects, session?.user?.id, activeOrganizationId]);

  React.useEffect(() => {
    // Sem activeOrganizationId ("Todas as organizações"), NÃO bloquear a
    // leitura — companyService.list() já omite o filtro org_id quando
    // undefined, deixando a RLS decidir o que o usuário pode ver (REGRA
    // OBRIGATÓRIA #5 do CLAUDE.md). Sem isso, o seletor de empresa da
    // sidebar nunca buscava as empresas quando nenhuma organização estava
    // selecionada, mostrando só a que já estava salva em cache.
    if (session?.user?.id) {
      fetchCompanies();
    }
  }, [session?.user?.id, activeOrganizationId, fetchCompanies]);

  usePersistenceSync({
    projectSettings, budget, projectId, session, isRehydrating, activeView,
    selectedQuotationId, selectedContractId, selectedOrderId,
    isCreatingImovibStudy, editingImovibStudyId, viewingImovibStudyId,
    favorites, setFavorites,
    setSelectedQuotationId, setSelectedContractId, setSelectedOrderId,
    setIsCreatingImovibStudy, setEditingImovibStudyId, setViewingImovibStudyId,
    setIsRehydrating, setProjectId, setProjectSettings, setBudget
  });

  const {
    isSaving,
    orgTargetModal: projectOrgTargetModal,
    handleNewProject,
    handleEditActiveProject,
    handleUpsertProject,
    handleSaveProject,
    handleDeleteProject,
    handleDeleteProjectFromList,
    handleDuplicateProject,
    handleImportProject,
    handleExportProject,
    handleLoadProject,
    handleLoadAndEditProject,
    handleUpsertOrganization,
    handleDeleteOrganization,
    handleContractSubmit
  } = useProjectOperations({
    organizations, projects: projects as { id: string; name: string; settings?: ProjectSettings }[], projectSettings, projectModalMode, projectId, budget, activeOrganizationId: contextOrgId, activeView, session,
    fetchProjects, fetchOrganizations, setProjectSettings, setBudget, setProjectId,
    setIsProjectModalOpen, setProjectModalInitialClassification, showToast, setActiveView,
    editingOrganizationId, setIsCreatingOrganization, setEditingOrganizationId,
    editingContract, setIsCreatingContract, setEditingContract, setContractsVersion
  });

  useAuthSync({
    session, setSession, setLoadingSession, selectedLoginGroup, setSelectedLoginGroup, selectLoginGroupForRoute,
    setAuthError, setIsResettingPassword, profileSynchronized, setProfileSynchronized,
    currentProfile, setCurrentProfile, setIsValidating, setInvestorProfile, setClientProfile,
    setSupplierProfile, setPortalTokenDoLogin, fetchProjects, fetchClients, fetchOrganizations,
    projectId, clientProfile, investorProfile, handleLoadProject
  });

  // Active Settings Memo
  const settingsWithId = React.useMemo(() => ({
    ...(projectSettings || INITIAL_PROJECT_SETTINGS),
    id: projectId || undefined
  }), [projectSettings, projectId]);

  const toggleFavorite = (e: React.MouseEvent | React.TouchEvent, code: string) => {
    e.stopPropagation();
    setFavorites(prev => prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]);
  };

  const handleUpdateSettings = (newSettings: ProjectSettings) => setProjectSettings(newSettings);
  const handleUpdateBudget = (newBudget: BudgetEntry[]) => setBudget(newBudget);

  // ─────────────────────────────────────────────────────────────────────────────
  // ⚠️ TODOS os hooks precisam rodar ANTES do primeiro `return` de guard.
  //
  // Antes, cada token de portal era um useMemo seguido do seu próprio `return`,
  // e o useState/useEffect do overlay ficavam DEPOIS dos guards de autenticação.
  // Resultado: a contagem de hooks mudava entre renders. O caso que quebrava em
  // produção era o mais comum de todos — o carregamento normal:
  //   render 1: loadingSession=true  → nenhum guard dispara → roda TODOS os hooks
  //   render 2: loadingSession=false, session=null → `return <Auth/>` no meio
  //             → os hooks do overlay não rodam → menos hooks que no render 1
  //             → React #300 ("Rendered fewer hooks than expected") → tela branca.
  // Por isso a tela branca aparecia logo após limpar o storage/deslogar.
  // ─────────────────────────────────────────────────────────────────────────────

  // Tokens de portais públicos — derivados de window.location, estáveis no ciclo
  // de vida da página (por isso deps vazias).
  /* eslint-disable react-hooks/exhaustive-deps */
  const portalToken = React.useMemo(() => {
    if (window.location.pathname === '/portal') {
      return new URLSearchParams(window.location.search).get('token');
    }
    return null;
  }, []);

  // O do endereço manda; sem ele, o link lembrado no aparelho (portal instalado na
  // tela inicial abre em /portal-cliente sem token) — lib/acessoLembradoPortalCliente.ts.
  const clientPortalToken = React.useMemo(
    () => tokenDaEntradaDoPortal(window.location.pathname, window.location.search),
    [],
  );

  const brokerPortalToken = React.useMemo(() => {
    if (window.location.pathname === '/portal-corretor') {
      return new URLSearchParams(window.location.search).get('token');
    }
    return null;
  }, []);

  const investorPortalToken = React.useMemo(() => {
    if (window.location.pathname === '/portal-investidor') {
      return new URLSearchParams(window.location.search).get('token');
    }
    return null;
  }, []);


  const partnerPortalToken = React.useMemo(() => {
    if (window.location.pathname === '/portal-parceiro') {
      return new URLSearchParams(window.location.search).get('token');
    }
    return null;
  }, []);

  const supplierPortalToken = React.useMemo(() => {
    if (window.location.pathname === '/portal-fornecedor') {
      return new URLSearchParams(window.location.search).get('token');
    }
    return null;
  }, []);

  // Link do celular (/celular?token=): Minhas Tarefas sem login. `null` = o endereço NÃO é
  // /celular; '' = é /celular mas sem token utilizável (o gate mostra a recusa sem chamar RPC).
  const celularToken = React.useMemo(() => {
    const { pathname, search } = window.location;
    if (pathname !== '/celular' && pathname !== '/celular/') return null;
    return tokenDoCelularDaUrl(pathname, search) ?? '';
  }, []);

  // ÒPURA Pro público: o endereço /pro monta a casca do Pro (guard abaixo, antes do login).
  // Só com VITE_PRO_PUBLICO=1 (utils/proPublico.ts); desligado, /pro cai no app normal.
  const enderecoDoPro = React.useMemo(() => proPublicoAtivo(window.location.pathname), []);

  // Conta criada pelo Pro (user_metadata.origem = 'pro') não tem nada no resto do ÒPURA:
  // qualquer outro endereço volta para /pro. Conta interna nunca é redirecionada.
  React.useEffect(() => {
    const destino = destinoDaContaSoPro(window.location.pathname, session?.user);
    if (destino) window.location.replace(destino);
  }, [session]);

  // Escolha de portal que sobrou de outra sessão neste navegador não pode validar (e
  // derrubar) a conta do Pro: no /pro não há portal.
  React.useEffect(() => {
    if (enderecoDoPro && selectedLoginGroup && contaSoPro(session?.user)) setSelectedLoginGroup(null);
  }, [enderecoDoPro, selectedLoginGroup, setSelectedLoginGroup, session]);

  const sindicoPortalToken = React.useMemo(() => {
    if (window.location.pathname === '/portal-sindico') {
      return new URLSearchParams(window.location.search).get('token');
    }
    return null;
  }, []);

  const orderShareToken = React.useMemo(() => {
    const match = window.location.pathname.match(/^\/pedido\/([0-9a-f-]{36})$/i);
    return match ? match[1] : null;
  }, []);

  const proposalShareToken = React.useMemo(() => {
    const match = window.location.pathname.match(/^\/proposta\/([0-9a-f-]{36})$/i);
    return match ? match[1] : null;
  }, []);

  const espelhoPublicoToken = React.useMemo(() => tokenDoEspelhoPublico(window.location.pathname), []);
  // Landing da oportunidade (docs/planos/2026-12-04-oportunidade-landing-design.md): link pessoal, sem login.
  const landingToken = React.useMemo(() => tokenDaLanding(window.location.pathname), []);

  const officesShareProjectId = React.useMemo(() => {
    const match = window.location.pathname.match(/^\/especificacoes-cliente\/([0-9a-f-]{36})$/i);
    return match ? match[1] : null;
  }, []);

  const publicPlantDocId = React.useMemo(() => {
    const match = window.location.pathname.match(/^\/publico\/validar-planta\/([0-9a-f-]{36})$/i);
    return match ? match[1] : null;
  }, []);

  // Validação pública do certificado da Academia (destino do QR). Precisa
  // ficar AQUI, junto dos demais useMemo, antes de qualquer `return` de guard.
  const publicCertificadoCodigo = React.useMemo(() => {
    const match = window.location.pathname.match(/^\/publico\/validar-certificado\/([0-9a-f-]{36})$/i);
    return match ? match[1] : null;
  }, []);

  // Validação pública de documento emitido (ofício) — destino do QR do PDF (F5).
  const publicDocumentoId = React.useMemo(() => {
    const match = window.location.pathname.match(/^\/publico\/validar-documento\/([0-9a-f-]{36})$/i);
    return match ? match[1] : null;
  }, []);

  // Assinatura interna: validação pública (QR do manifesto) e link da testemunha.
  const publicAssinaturaId = React.useMemo(() => {
    const match = window.location.pathname.match(/^\/publico\/validar-assinatura\/([0-9a-f-]{36})$/i);
    return match ? match[1] : null;
  }, []);
  // O fragmento (#s=…&t=…) é lido AQUI, na 1ª renderização: o roteador de abas
  // (syncViewToUrl, num efeito) reescreve o hash para #/central antes de a página
  // lazy montar.
  const linkDeAssinatura = React.useMemo(
    () => (/^\/assinar\/?$/.test(window.location.pathname) ? window.location.hash : null), []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const showOverlay = loadingSession || !profileSynchronized || isValidating || projectsLoading;

  // Escape hatch: se o overlay continuar ativo por muito tempo, o backend
  // provavelmente está indisponível (ex.: Postgres travado → 522/503). Sem
  // isto o app fica preso em "Sincronizando..." para sempre, sem avisar o
  // usuário. Após OVERLAY_STUCK_MS mostramos uma tela de erro com "Tentar
  // novamente" em vez do loading infinito.
  const OVERLAY_STUCK_MS = 15000;
  const [overlayStuck, setOverlayStuck] = React.useState(false);
  React.useEffect(() => {
    if (!showOverlay) { setOverlayStuck(false); return; }
    const timer = setTimeout(() => setOverlayStuck(true), OVERLAY_STUCK_MS);
    return () => clearTimeout(timer);
  }, [showOverlay]);

  // ── Entrada própria dos portais (sem token) = login por e-mail e senha ─────────
  // /portal-parceiro (03/10/2026), /portal-treinamentos (15/10) e, desde 16/10,
  // /portal-cliente, /portal-fornecedor e /portal-corretor; /portal-sindico (20/10) e
  // /portal-investidor (16/11) — o mapa é `lib/entradasDoPortal.ts`. Sem token, a rota
  // abre a página de login PRÓPRIA do portal (`PortalLogin`; o Investidor,
  // `InvestorLogin`), em vez do seletor. Também é para onde o convite e o
  // "esqueci a senha" apontam (#type=invite|recovery): o ResetPassword abre, e ao
  // concluir o grupo já é o do portal, então a pessoa cai nele.
  // Quando força: sem sessão, vindo do link, ou com sessão e nenhum portal
  // escolhido (quem recarregou a página já logado). Quem está logado em OUTRO
  // portal não é tocado. Reafirma a cada mudança de grupo: o listener de auth
  // (useAuthSync) zera o grupo no evento inicial sem sessão, logo DEPOIS do
  // primeiro ajuste — medido no navegador em 03/10, uma vez só não segurava.
  //
  // ⚠️ Escolhe o portal SÓ EM MEMÓRIA (`selectLoginGroupForRoute`), nunca grava no
  // navegador. Até a correção de 03/10/2026 gravava: quem abriu o link do convite
  // ficava com o portal do parceiro marcado, e a conta interna dele (reservada
  // para Desenvolvedor) entrava pela tela do parceiro, era recusada, saía e voltava
  // à mesma tela — "entra e cai". Um login recusado troca o endereço para "/"
  // (efeito logo abaixo). O cartão do seletor também troca o endereço para a rota
  // (`onSelectGroup`), então "Sair" do portal volta a esta mesma página.
  //
  // ⚠️ O endereço é lido NA HORA (`entradaDaUrlAtual()`), a cada execução — nunca
  // memorizado. A recusa abaixo troca o endereço para "/", e este efeito precisa ver
  // a troca para parar de forçar o portal (16/10/2026: memorizado, a tela voltava
  // ao login do mesmo portal com o endereço em "/" e o seletor nunca aparecia).
  React.useEffect(() => {
    // Sem entrada própria no endereço, ou com ?token= (o gate do link manda).
    const entrada = entradaDaUrlAtual();
    if (!entrada) return;
    // Tipo do link capturado na carga — o Supabase já apagou o hash (lib/linkDeAcesso.ts).
    const vindoDoConvite = !!tipoDoLinkDeAcesso;
    if (loadingSession && !vindoDoConvite) return;
    // Com sessão e sem portal escolhido, só força se o login foi feito NESTA aba
    // (quem recarregou a página). Sessão vinda de outra aba não é empurrada para
    // este portal — ver lib/loginNestaAba.ts.
    const deveForcar = vindoDoConvite || !session || (!selectedLoginGroup && loginFeitoNestaAba(session?.user?.email));
    if (deveForcar && selectedLoginGroup !== entrada.grupo) selectLoginGroupForRoute(entrada.grupo);
  }, [loadingSession, session, selectedLoginGroup, selectLoginGroupForRoute]);

  // Login recusado numa entrada própria (conta que não é daquele portal): a tela
  // de "Erro de Acesso" mostra o motivo e o useAuthSync desconecta em 3 s. Sai da
  // rota já, para que depois disso apareça o seletor de portais em vez de voltar
  // à mesma tela de login.
  React.useEffect(() => {
    if (authError && entradaDaUrlAtual()) {
      window.history.replaceState(null, '', '/');
    }
  }, [authError]);

  // Link de convite/redefinição que o servidor recusou (já usado ou vencido): o
  // retorno vem com #error=…&error_code=otp_expired, sem `type`. Em vez de cair
  // calado num login, mostra o motivo uma vez.
  const [linkInvalidoDispensado, setLinkInvalidoDispensado] = React.useState(false);

  // "Sair" de um portal com casca própria: encerra a sessão sem mudar o endereço —
  // o efeito da entrada própria (acima) re-força o grupo e a página de login do
  // portal volta sozinha.
  const sairDoPortal = () => { setSelectedLoginGroup(null); setSession(null); supabase.auth.signOut(); };

  // ── Guards públicos (ordem preservada) ───────────────────────────────────────
  // ⚠️ `/portal-condomino` NÃO existe mais (23/09/2026). O Portal do Condômino
  // era o caminho anterior a 01/09, com link por OCUPAÇÃO; desde então o
  // condômino entra pela aba Condomínio do PORTAL DO CLIENTE, e na aposentadoria
  // a base tinha 0 links ativos. Link antigo que ainda circule cai no app
  // normal (tela de login), não numa rota quebrada.
  if (enderecoDoPro) return (
    <React.Suspense fallback={<div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>}>
      <ProPublico />
    </React.Suspense>
  );
  if (portalToken) return <PortalTokenGate token={portalToken} />;
  if (clientPortalToken) return <ClientPortalTokenGate token={clientPortalToken} />;
  if (brokerPortalToken) return <BrokerPortalTokenGate token={brokerPortalToken} />;
  if (investorPortalToken) return <InvestorPortalTokenGate token={investorPortalToken} />;
  if (partnerPortalToken) return <PartnerPortalTokenGate token={partnerPortalToken} />;
  if (supplierPortalToken) return <SupplierPortalTokenGate token={supplierPortalToken} />;
  // ⚠️ `celularToken === ''` TAMBÉM entra: /celular sem token cai na recusa, não no login.
  if (celularToken !== null) return (
    <React.Suspense fallback={<div className="min-h-[100dvh] bg-[#eef2ff] flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>}>
      <CelularTokenGate token={celularToken} />
    </React.Suspense>
  );
  if (sindicoPortalToken) return (
    <React.Suspense fallback={<div className="h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
      <SindicoPortal token={sindicoPortalToken} />
    </React.Suspense>
  );
  if (orderShareToken) return <PublicOrderView token={orderShareToken} />;
  if (proposalShareToken) return <PublicProposalView token={proposalShareToken} />;
  if (espelhoPublicoToken) return (
    <React.Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
      <EspelhoPublico token={espelhoPublicoToken} />
    </React.Suspense>
  );
  if (landingToken) return (
    <React.Suspense fallback={<div className="min-h-screen bg-[#0e0d0b] flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#c8a96a]" /></div>}>
      <LandingPublica token={landingToken} />
    </React.Suspense>
  );
  if (officesShareProjectId) return <PublicEspecificacoesView projetoId={officesShareProjectId} />;
  if (publicPlantDocId) return (
    <React.Suspense fallback={<div className="min-h-screen bg-slate-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>}>
      <PublicPlantChecker />
    </React.Suspense>
  );
  if (publicCertificadoCodigo) return (
    <React.Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
      <PublicCertificadoChecker />
    </React.Suspense>
  );
  if (publicDocumentoId) return (
    <React.Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
      <PublicDocumentoChecker />
    </React.Suspense>
  );
  if (publicAssinaturaId) return (
    <React.Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
      <PublicAssinaturaChecker />
    </React.Suspense>
  );
  if (linkDeAssinatura !== null) return (
    <React.Suspense fallback={<div className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
      <PublicAssinaturaLink hash={linkDeAssinatura} />
    </React.Suspense>
  );

  // ── Guards de autenticação ───────────────────────────────────────────────────
  if (linkDeAcesso.erro && !linkInvalidoDispensado && !isResettingPassword) return (
    <LinkDeAcessoInvalido onContinuar={() => setLinkInvalidoDispensado(true)} />
  );
  if (isResettingPassword) return (
    <ResetPassword
      email={session?.user?.email}
      emailDoLink={linkDeAcesso.email}
      tipo={tipoDoLinkDeAcesso === 'invite' ? 'invite' : 'recovery'}
      onComplete={() => setIsResettingPassword(false)}
    />
  );
  if (!loadingSession && !selectedLoginGroup) return (
    <LoginGateway
      onSelectGroup={(grupo) => {
        // Portal com entrada própria: o endereço vira a rota ANTES de escolher o
        // grupo, para o cartão e o acesso direto caírem no mesmo caminho (o efeito
        // da rota, acima, passa a sustentar o grupo depois de sair ou ser recusado).
        // replaceState, não pushState: o seletor não é uma página para "voltar";
        // o app não escuta popstate para o pathname, e os efeitos de recusa já
        // usam replaceState('/').
        const rota = rotaDeEntradaDoPortal(grupo);
        if (rota && window.location.pathname !== rota) window.history.replaceState(null, '', rota);
        setSelectedLoginGroup(grupo);
      }}
    />
  );
  if (!loadingSession && !session) {
    // Portais com entrada própria (Cliente, Fornecedor, Parceiro, Corretor,
    // Treinamentos — 16/10/2026; Síndico 20/10; Investidor 16/11) têm página de login
    // exclusiva, sem "Voltar para Portais": a saída para o seletor é só a recusa
    // (efeito acima).
    // Investidor: entrada própria em /portal-investidor (16/11/2026,
    // docs/planos/2026-11-16-portal-investidor-rota-propria.md), mas com a tela
    // própria animada entrar ↔ criar conta (#364) — checada ANTES do PortalLogin.
    if (selectedLoginGroup === ProfileGroup.INVESTOR) return <InvestorLogin />;
    const entrada = entradaDoPortal(selectedLoginGroup);
    if (entrada) return <PortalLogin entrada={entrada} />;
    return <Auth group={selectedLoginGroup || undefined} onBack={() => setSelectedLoginGroup(null)} />;
  }
  if (authError) return (
    <div className="h-screen w-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center gap-4">
      <Shield className="w-12 h-12 text-red-500" />
      <h2 className="text-xl font-bold">Erro de Acesso</h2>
      <p className="text-slate-600 max-w-md">{authError}</p>
      <button
        onClick={() => { setSelectedLoginGroup(null); setSession(null); supabase.auth.signOut(); }}
        className="px-6 py-2 bg-blue-600 text-white rounded-lg font-bold"
      >
        Voltar ao Início
      </button>
    </div>
  );

  // ── Cliente, Fornecedor e Corretor por e-mail = a casca do LINK ─────────────
  // 16/10/2026 (docs/planos/2026-10-16-portais-login-exclusivo-convite.md): o
  // validateAccess resolveu o token do portal da própria pessoa (RPC
  // `portal_token_para_mim`), e a casca é a mesma do acesso por link — RPCs
  // SECURITY DEFINER, fora do <Layout>. Antes, esses grupos caíam no AppRouter
  // lendo tabelas diretas, que a RLS só libera a membro de organização: quem era
  // de fora via o portal vazio (e o Fornecedor, sem menu).
  // `profileSynchronized` garante que o token é desta sessão; sem token com a
  // validação concluída não acontece (isValid implica token), mas o guard evita
  // abrir a casca com `token=""`.
  if (
    (selectedLoginGroup === ProfileGroup.CLIENT || selectedLoginGroup === ProfileGroup.SUPPLIER || selectedLoginGroup === ProfileGroup.BROKER
      || selectedLoginGroup === ProfileGroup.SINDICO)
    && (!profileSynchronized || !portalTokenDoLogin)
  ) {
    return (
      <div className="min-h-screen bg-[#F2F2F4] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }
  if (selectedLoginGroup === ProfileGroup.CLIENT && portalTokenDoLogin) {
    return <ClientPortalTokenGate token={portalTokenDoLogin} onLogout={sairDoPortal} />;
  }
  if (selectedLoginGroup === ProfileGroup.SUPPLIER && portalTokenDoLogin) {
    return <SupplierPortalTokenGate token={portalTokenDoLogin} onLogout={sairDoPortal} />;
  }
  if (selectedLoginGroup === ProfileGroup.BROKER && portalTokenDoLogin) {
    return <BrokerPortalTokenGate token={portalTokenDoLogin} onLogout={sairDoPortal} />;
  }
  // Investidor (16/11/2026): o login por e-mail abre a casca do link (portal_token_para_mim('investidor')).
  // O e-mail reservado da conta interna entra sem token e segue pelo app — por isso o guard espera só a
  // sincronização (não o token), para não mostrar o app por um instante antes da casca.
  if (selectedLoginGroup === ProfileGroup.INVESTOR && !profileSynchronized) {
    return (
      <div className="min-h-screen bg-[#F2F2F4] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }
  if (selectedLoginGroup === ProfileGroup.INVESTOR && portalTokenDoLogin) {
    return <InvestorPortalTokenGate token={portalTokenDoLogin} onLogout={sairDoPortal} />;
  }
  if (selectedLoginGroup === ProfileGroup.SINDICO && portalTokenDoLogin) {
    return (
      <React.Suspense fallback={<div className="h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
        <SindicoPortal token={portalTokenDoLogin} onLogout={sairDoPortal} />
      </React.Suspense>
    );
  }

  // ── Portal de Crédito (instituição financeira) — antes do Layout ────────────
  // `profileSynchronized` garante que validateAccess já confirmou o convite
  // (fn_my_credit_rooms). Sem organização, sem sidebar, sem obra: só o room.
  if (selectedLoginGroup === ProfileGroup.LENDER) {
    if (!profileSynchronized) {
      return (
        <div className="min-h-screen bg-[#F2F2F4] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      );
    }
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#F2F2F4] flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
        <LenderPortal
          userEmail={session?.user?.email || ''}
          onLogout={() => { setSelectedLoginGroup(null); setSession(null); supabase.auth.signOut(); }}
        />
      </React.Suspense>
    );
  }

  // ── Portal do Parceiro (login por e-mail) ────────────────────────────────────
  // Mesma casca própria do acesso pelo link (cabeçalho "Partner Portal" + menu do
  // parceiro). Até 03/10/2026 entrava pelo AppRouter, DENTRO do <Layout>: o
  // parceiro via a sidebar do Òpura e o seletor de organizações (print do
  // usuário). O "Sair" vem do menu de conta do próprio portal.
  if (selectedLoginGroup === ProfileGroup.PARTNER) {
    if (!profileSynchronized) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      );
    }
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
        <PartnerPortalPublic
          userEmail={session?.user?.email || ''}
          onLogout={() => { setSelectedLoginGroup(null); setSession(null); supabase.auth.signOut(); }}
        />
      </React.Suspense>
    );
  }

  // ── Portal de Treinamentos (login por e-mail) ────────────────────────────────
  // Casca própria (header "Portal de Treinamentos" + menu do treinando), fora do
  // <Layout>: o treinando não tem organização ativa nem sidebar do ÒPURA.
  if (selectedLoginGroup === ProfileGroup.TRAINEE) {
    if (!profileSynchronized) {
      return (
        <div className="min-h-screen bg-[#F2F2F4] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      );
    }
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#F2F2F4] flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}>
        <TrainingPortal
          userEmail={session?.user?.email || ''}
          onLogout={() => { setSelectedLoginGroup(null); setSession(null); supabase.auth.signOut(); }}
        />
      </React.Suspense>
    );
  }

  // ── Layout principal ─────────────────────────────────────────────────────────
  // Editar projeto ocupa o lugar do conteúdo roteado (ver o comentário no JSX).
  const editandoProjeto = isProjectModalOpen && projectModalMode === 'edit';

  return (
    <Layout
      activeView={activeView}
      onChangeView={trocarDeTela}
      projectName={settingsWithId.name || ''}
      onEditProject={handleEditActiveProject}
      onSaveProject={handleSaveProject}
      onDeleteProject={handleDeleteProject}
      isSaving={isSaving}
      profile={{ ...currentProfile, email: session?.user?.email }}
      onNavigate={handleNavigate}
      isNotificationOpen={isNotificationOpen}
      setIsNotificationOpen={setIsNotificationOpen}
    >
      {/* Overlay de loading — transição CSS, nunca desmontado */}
      <div
        style={{
          position: 'fixed', inset: 0, zIndex: 99999,
          backgroundColor: 'rgba(248, 250, 252, 0.8)',
          backdropFilter: 'blur(8px)',
          opacity: showOverlay ? 1 : 0,
          pointerEvents: showOverlay ? 'auto' : 'none',
          transition: 'opacity 300ms ease-in-out',
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}
      >
        {overlayStuck ? (
          <div className="flex flex-col items-center gap-4 max-w-sm text-center px-6">
            <WifiOff className="w-10 h-10 text-red-500" />
            <p className="text-sm font-black uppercase tracking-[0.15em] text-slate-600">Falha de conexão com o servidor</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Não foi possível sincronizar com o ÒPURA. O servidor pode estar
              temporariamente indisponível. Verifique sua conexão e tente novamente.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-1 px-6 py-2 bg-blue-600 text-white rounded-lg font-bold text-sm hover:bg-blue-700 transition-colors"
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Sincronizando Opura...</p>
          </div>
        )}
      </div>

      {/* Roteamento de conteúdo.
          Editar projeto é TELA — troca de conteúdo in-flow dentro do <main>, não
          sobreposição (nem `fixed`, nem `Sheet`; ver UI_PATTERNS.md e
          docs/planos/2026-09-04-obras-editar-tela-empreendimento-centro-custo.md).
          O roteador é ESCONDIDO e não desmontado: preserva o estado da lista e
          evita refetch ao voltar. */}
      <ErrorBoundary>
      {/* ⚠️ `h-full` NÃO é decoração. Este div envolve o roteador inteiro, e um
          pai de altura automática faz `height: 100%` não resolver em NENHUMA
          tela abaixo dele — a porcentagem cai para `auto` e a tela encolhe até
          a altura do próprio conteúdo. Entrou sem altura em 04/09/2026 (271626d)
          e derrubou o editor de Planta Inteligente: canvas e painel lateral
          passaram a terminar na mesma linha, ~250px, com meia tela em branco
          embaixo. Quem for esconder o roteador de novo, troque a classe, não a
          altura. */}
      <div className={editandoProjeto ? 'hidden' : 'h-full'}>
      <AppRouter
        activeView={activeView}
        setActiveView={setActiveView}
        currentProfile={currentProfile}
        settingsWithId={settingsWithId}
        budget={budget}
        projects={projects}
        allProjects={allProjects}
        organizations={organizations}
        projectId={projectId}
        session={session as import('@supabase/supabase-js').Session | null}
        activeOrganizationId={activeOrganizationId}
        setActiveOrganizationId={setActiveOrganizationId}
        clientProfile={clientProfile}
        investorProfile={investorProfile}
        supplierProfile={supplierProfile}
        clients={clients}
        setClientProfile={setClientProfile}
        favorites={favorites}
        contractsVersion={contractsVersion}
        setContractsVersion={setContractsVersion}
        managementTab={managementTab}
        setManagementTab={setManagementTab}
        projectsLoading={projectsLoading}
        selectedOrderId={selectedOrderId}
        setSelectedOrderId={setSelectedOrderId}
        pendingSupplierOrderViewMode={pendingSupplierOrderViewMode}
        setPendingSupplierOrderViewMode={setPendingSupplierOrderViewMode}
        selectedQuotationId={selectedQuotationId}
        setSelectedQuotationId={setSelectedQuotationId}
        editingQuotationId={editingQuotationId}
        setEditingQuotationId={setEditingQuotationId}
        selectedContractId={selectedContractId}
        setSelectedContractId={setSelectedContractId}
        editingContract={editingContract}
        setEditingContract={setEditingContract}
        isCreatingOrder={isCreatingOrder}
        setIsCreatingOrder={setIsCreatingOrder}
        isCreatingQuotation={isCreatingQuotation}
        setIsCreatingQuotation={setIsCreatingQuotation}
        isCreatingContract={isCreatingContract}
        setIsCreatingContract={setIsCreatingContract}
        isCreatingImovibStudy={isCreatingImovibStudy}
        setIsCreatingImovibStudy={setIsCreatingImovibStudy}
        editingImovibStudyId={editingImovibStudyId}
        setEditingImovibStudyId={setEditingImovibStudyId}
        viewingImovibStudyId={viewingImovibStudyId}
        setViewingImovibStudyId={setViewingImovibStudyId}
        isCreatingOrganization={isCreatingOrganization}
        setIsCreatingOrganization={setIsCreatingOrganization}
        editingOrganizationId={editingOrganizationId}
        setEditingOrganizationId={setEditingOrganizationId}
        handleNavigate={handleNavigate}
        handleNewProject={handleNewProject}
        handleLoadProject={handleLoadProject}
        handleLoadAndEditProject={handleLoadAndEditProject}
        handleDuplicateProject={handleDuplicateProject}
        handleImportProject={handleImportProject}
        handleExportProject={handleExportProject}
        handleDeleteProjectFromList={handleDeleteProjectFromList}
        handleDeleteOrganization={handleDeleteOrganization}
        handleUpsertOrganization={handleUpsertOrganization}
        handleSaveProject={handleSaveProject}
        handleUpdateSettings={handleUpdateSettings}
        handleUpdateBudget={handleUpdateBudget}
        handleContractSubmit={handleContractSubmit}
        toggleFavorite={toggleFavorite}
        fetchClients={fetchClients}
        setProjectId={setProjectId}
      />
      </div>
      </ErrorBoundary>

      {/* Modais globais — lazy: só carregam quando necessários */}
      <React.Suspense fallback={null}>
        <AIChat isOpen={isAIChatOpen} onClose={() => setIsAIChatOpen(false)} budget={budget} settings={settingsWithId} />
      </React.Suspense>

      {projectOrgTargetModal}
      {/* Criação continua sobreposta; edição renderiza em fluxo, no lugar do
          roteador escondido acima. Quem decide é o próprio `mode`. */}
      <React.Suspense fallback={editandoProjeto
        ? <div className="py-16 text-center text-sm text-gray-400">Carregando…</div>
        : null}>
        <ProjectModal
          isOpen={isProjectModalOpen}
          onClose={() => setIsProjectModalOpen(false)}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          onSubmit={handleUpsertProject as (data: any) => void}
          initialData={projectModalMode === 'edit' ? projectSettings as any : undefined}
          mode={projectModalMode as any}
          // A obra em edição — o formulário precisa do id para gravar vínculo em
          // tabelas de fora de `projects` (centro de custo, empreendimento).
          projectId={projectModalMode === 'edit' ? (projectId ?? undefined) : undefined}
          initialClassification={projectModalInitialClassification}
          // A organização vem do seletor do topo (com herança de empresa/obra), NUNCA
          // de `organizations[0]` — esse fallback fazia a obra nascer na primeira
          // organização da lista em vez da selecionada, sem avisar ninguém.
          organizationId={contextOrgId ?? undefined}
          organizations={organizations.map(o => ({ id: o.id, name: o.name }))}
        />
      </React.Suspense>

      <ContractModal
        isOpen={isCreatingContract}
        onClose={() => { setIsCreatingContract(false); setEditingContract(null); }}
        onSubmit={handleContractSubmit as unknown as (data: Partial<Contract>, options?: { keepOpen?: boolean }) => Promise<void>}
        projectId={projectId || ''}
        organizationId={activeOrganizationId || undefined}
        initialData={editingContract || undefined}
        domain="SUPRIMENTOS"
      />

      {/* E-mail do representante da empresa: /?assinar=<id> abre a assinatura interna. */}
      <React.Suspense fallback={null}>
        <AssinaturaDoMembroPeloLink />
      </React.Suspense>

      {/* PWA */}
      <OfflineIndicator />
      <PWAInstallPrompt />
      <AvisoVersaoNova />

      {/* Toast global */}
      {localToast && (
        <div className="fixed bottom-6 right-6 z-[99999] animate-in slide-in-from-bottom-5 duration-300">
          <div className={`px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 ${localToast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}>
            <div className="bg-white/20 p-1.5 rounded-full">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <p className="font-bold text-sm">{localToast.message}</p>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default App;