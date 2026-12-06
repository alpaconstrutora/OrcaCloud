import React from 'react';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import { X, ArrowLeft, Building2, MapPin, Ruler, FileText, Cloud, Search, ChevronDown, TrendingUp, Calendar, Hash, Layers, Settings2, Users, Check } from 'lucide-react';
import { TipoObra, RegimeObra, TechnicalConfig, ProjectTypeTemplate, OBRA_STATUSES, ObraStatus } from '../types/project';
import { BASE_CUB_RATES, CUB_STANDARDS_DATA } from '../constants';
import { clientService } from '../services/clientService';
import { projectService } from '../services/projectService';
import { investorService } from '../services/investorService';
import { obraTypeService, ObraType } from '../services/obraTypeService';
import { projectTypeTemplatesService } from '../services/projectTypeTemplatesService';
import { laborService, Employee } from '../services/laborService';
import { Client, Investor, Empreendimento, CostCenterV2 } from '../types';
import { supabase } from '../lib/supabase';
import { useStore } from '../store/useStore';
import CityStateSelect from './CityStateSelect';
import CostCenterSelect from './CostCenterSelect';
import Button from './ui/Button';
import SaveStatus from './ui/SaveStatus';
import { useConfirm } from './ui/confirm';
import { empreendimentoService } from '../services/empreendimentoService';
import { empreendimentoLinksService } from '../services/empreendimentoLinksService';
import { costCenterService } from '../services/costCenterService';
import MoneyCentsInput from './ui/MoneyCentsInput';

export interface NewProjectData {
  id?: string;
  name: string;
  client: string;
  clientId?: string;
  obraPropria?: boolean;
  location: string;
  standard: string;
  area: number;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  notes: string;
  database: string;
  referenceMonth: string;
  socialChargesMode: string;
  bdi: number;
  autoSave?: boolean;
  budgetStatus?: 'Em Andamento' | 'Fechado';
  obraStatus?: ObraStatus;
  budgetType?: 'ANALYTIC' | 'PARAMETRIC';
  linkedProjectName?: string;
  linkedProjectId?: string;
  investorId?: string;
  investor?: string;
  classification?: 'OBRA' | 'ORCAMENTO' | 'PLANEJAMENTO' | 'DIARIO';
  startDate?: string;
  endDate?: string;
  startDateReal?: string;
  endDateReal?: string;
  responsibleTeam?: string;
  code?: string;
  organizationId?: string;
  empresaId?: string;
  tipo?: 'Reforma' | 'Manutenção' | 'Greenfield' | 'Administração' | 'Condomínio';
  tipoObra?: TipoObra;
  regimeObra?: RegimeObra;
  technicalConfig?: TechnicalConfig;
  // Gestão financeira
  valorEstimado?: number;
  valorContratado?: number;
  margemAlvo?: number;
  modalidade?: 'publica' | 'privada';
  // Equipe
  mestreObras?: string;
  encarregado?: string;
  tecnicoSeguranca?: string;
  almoxarife?: string;
  // Registro documental
  artRrt?: string;
  alvara?: string;
  matriculaCNO?: string;
}

// ── Employee combobox ──────────────────────────────────────────────────────────
const EmployeeCombobox: React.FC<{
  label: string;
  value: string;
  employees: Employee[];
  onChange: (val: string) => void;
}> = ({ label, value, employees, onChange }) => {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = React.useMemo(() => {
    const q = query.toLowerCase();
    return employees
      .filter(e => e.status === 'ATIVO')
      .filter(e => !q || e.name.toLowerCase().includes(q) || (e.role || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [employees, query]);

  const displayValue = value || '';

  return (
    <div ref={ref} className="relative">
      <label className="block text-xs font-semibold text-slate-500 mb-1">{label}</label>
      <div className="relative">
        <input
          type="text"
          placeholder={`Buscar ou digitar ${label.toLowerCase()}`}
          className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none pr-8 bg-white enabled:hover:border-gray-400"
          value={open ? query : displayValue}
          onFocus={() => { setOpen(true); setQuery(''); }}
          onChange={e => { setQuery(e.target.value); onChange(e.target.value); }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {employees.length > 0 && (
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
        )}
      </div>
      {open && filtered.length > 0 && (
        <div className="absolute z-50 top-full mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          {filtered.map(emp => (
            <button
              key={emp.id}
              type="button"
              onMouseDown={() => { onChange(emp.name); setQuery(''); setOpen(false); }}
              className="w-full text-left px-3 py-2.5 hover:bg-blue-50 flex items-center gap-2.5 border-b border-gray-50 last:border-0"
            >
              <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-black shrink-0">
                {emp.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-800 truncate">{emp.name}</p>
                {emp.role && <p className="text-xs text-gray-400 truncate">{emp.role}</p>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const TIPO_OBRA_LABELS: Record<TipoObra, string> = {
  residencial_multifamiliar: 'Residencial Multifamiliar (Prédio)',
  casa: 'Casa Residencial',
  loja: 'Loja Comercial',
  sala: 'Sala Comercial / Escritório',
  galpao: 'Galpão Industrial / Logístico',
  reforma: 'Reforma / Manutenção',
  outro: 'Outro',
};

const REGIME_OBRA_LABELS: Record<RegimeObra, string> = {
  empreitada_global: 'Empreitada Global',
  administracao: 'Administração',
  preco_unitario: 'Preço Unitário',
  turn_key: 'Turn-Key',
};

const REQUIRED_DOCS_BY_TYPE: Record<TipoObra, { name: string; required: boolean }[]> = {
  residencial_multifamiliar: [
    { name: 'ART/RRT do Projeto', required: true },
    { name: 'ART/RRT da Execução', required: true },
    { name: 'Alvará de Construção', required: true },
    { name: 'Matrícula CNO', required: true },
    { name: 'Seguro de Obra (RCOC)', required: true },
    { name: 'AVCB', required: true },
    { name: 'Habite-se', required: true },
  ],
  casa: [
    { name: 'ART/RRT do Projeto', required: true },
    { name: 'ART/RRT da Execução', required: true },
    { name: 'Alvará de Construção', required: true },
    { name: 'Matrícula CNO', required: true },
    { name: 'Habite-se', required: true },
  ],
  loja: [
    { name: 'ART/RRT da Execução', required: true },
    { name: 'Alvará de Reforma/Construção', required: true },
    { name: 'AVCB', required: true },
    { name: 'Manual / Padrão da Franqueadora', required: false },
    { name: 'Autorização do Shopping', required: false },
  ],
  sala: [
    { name: 'ART/RRT da Execução', required: true },
    { name: 'Alvará de Reforma', required: true },
    { name: 'Autorização do Condomínio', required: true },
  ],
  galpao: [
    { name: 'ART/RRT Projeto Estrutural', required: true },
    { name: 'ART/RRT da Execução', required: true },
    { name: 'Alvará de Construção', required: true },
    { name: 'Matrícula CNO', required: true },
    { name: 'Licença Ambiental', required: true },
    { name: 'Licença Corpo de Bombeiros', required: true },
    { name: 'PPRA / PCMSO', required: true },
    { name: 'Habite-se / Auto de Conclusão', required: true },
  ],
  reforma: [
    { name: 'ART/RRT da Execução', required: true },
    { name: 'Alvará de Reforma', required: false },
    { name: 'Autorização do Condomínio', required: false },
  ],
  outro: [
    { name: 'ART/RRT da Execução', required: true },
  ],
};

// Abas do formulário de OBRA — §19.1 do guia. São quatro grupos de campos da
// MESMA obra, então o <h1> continua sendo "Editar Obra" e quem muda com a aba é
// o subtítulo (mesmo padrão de ClientForm.tsx e LaborEmployeeForm.tsx).
const OBRA_TABS = [
  { id: 'gerais', label: 'Dados gerais' },
  { id: 'organizacao', label: 'Organização' },
  { id: 'endereco', label: 'Endereço' },
  { id: 'financeiro', label: 'Financeiro' },
] as const;

type ObraTabId = typeof OBRA_TABS[number]['id'];

const OBRA_TAB_SUBTITLES: Record<ObraTabId, string> = {
  gerais: 'Identificação, tipo e regime, datas, equipe de campo e registro documental.',
  organizacao: 'Organização dona da obra e empresa do grupo que a executa.',
  endereco: 'Endereço completo do canteiro.',
  financeiro: 'Modalidade, margem, valores e os centros de custo da obra.',
};


/** Elementos que recebem foco pelo Tab — prisão de foco do modal de criação. */
const FOCAVEIS_DO_DIALOGO = 'a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
interface ProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: NewProjectData) => void;
  initialData?: NewProjectData;
  mode?: 'create' | 'edit';
  initialClassification?: 'OBRA' | 'ORCAMENTO' | 'PLANEJAMENTO' | 'DIARIO';
  organizationId?: string;
  organizations?: { id: string; name: string }[];
  empresaId?: string;
  /** Id da obra em edição. Necessário para os vínculos que NÃO moram em
   *  `projects.settings` — centro de custo e empreendimento gravam em tabelas
   *  próprias e precisam do id real. Ausente em modo criação. */
  projectId?: string;
  // clients removed from props
}

const ProjectModal: React.FC<ProjectModalProps> = ({ isOpen, onClose, onSubmit, initialData, mode = 'create', initialClassification, organizationId, organizations = [], empresaId, projectId }) => {
  const { companies, activeEmpresaId } = useStore();

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<'technical' | 'select' | 'address'>('technical');
  const [obraTab, setObraTab] = React.useState<ObraTabId>('gerais');
  const [clients, setClients] = React.useState<Client[]>([]);
  const [investors, setInvestors] = React.useState<Investor[]>([]);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [selectedOrgId, setSelectedOrgId] = React.useState<string | undefined>(undefined);
  const [selectedEmpresaId, setSelectedEmpresaId] = React.useState<string | undefined>(
    empresaId ?? activeEmpresaId ?? undefined
  );

  const [obraTypes, setObraTypes] = React.useState<ObraType[]>([]);
  // Template do tipo de obra selecionado — é dele que sai "Documentação exigida".
  const [tipoTemplate, setTipoTemplate] = React.useState<ProjectTypeTemplate | null>(null);
  const [projects, setProjects] = React.useState<any[]>([]);
  const [searchTerm, setSearchTerm] = React.useState('');
  const [projectCode, setProjectCode] = React.useState('');
  const [isFetchingCode, setIsFetchingCode] = React.useState(false);
  const [isClientListOpen, setIsClientListOpen] = React.useState(false);
  const [isInvestorListOpen, setIsInvestorListOpen] = React.useState(false);
  const [linkedProjectId, setLinkedProjectId] = React.useState<string | null>(null);

  // ── Importar do empreendimento (só OBRA) ────────────────────────────────────
  const [empreendimentos, setEmpreendimentos] = React.useState<Empreendimento[]>([]);
  const [empreendimentoParaImportar, setEmpreendimentoParaImportar] = React.useState('');
  const [importando, setImportando] = React.useState(false);
  /** Nome do empreendimento importado nesta sessão de edição — o card vive em
   *  "Dados gerais", mas preenche campos das abas Endereço e Organização, então
   *  sem esta confirmação a importação parece não ter feito nada. */
  const [importadoDe, setImportadoDe] = React.useState<string | null>(null);

  // ── Centros de custo da obra ────────────────────────────────────────────────
  // N por obra: `cost_centers_v2.project_id` não tem índice único (ao contrário
  // de `empreendimento_id`, que é 1:1).
  const [centrosDaObra, setCentrosDaObra] = React.useState<(CostCenterV2 & { grupo: string | null })[]>([]);
  const [centrosDisponiveis, setCentrosDisponiveis] = React.useState<CostCenterV2[]>([]);
  const [centroParaVincular, setCentroParaVincular] = React.useState('');
  const [novoCentroNome, setNovoCentroNome] = React.useState('');
  const [centroOcupado, setCentroOcupado] = React.useState(false);
  const [centroErro, setCentroErro] = React.useState<string | null>(null);
  const [formData, setFormData] = React.useState<NewProjectData>({
    name: '',
    client: '',
    clientId: undefined,
    investor: '',
    investorId: undefined,
    location: 'SP',
    standard: 'R8-N',
    area: 100,
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: 'SP',
    zipCode: '',
    notes: '',
    database: 'SINAPI',
    referenceMonth: '01/2025',
    socialChargesMode: 'Com Desoneração',
    bdi: 25.0,
    autoSave: true,
    budgetStatus: 'Em Andamento',
    obraStatus: 'Não Iniciado',
    budgetType: 'ANALYTIC',
    classification: 'ORCAMENTO',
    startDate: '',
    endDate: '',
    startDateReal: '',
    endDateReal: '',
    responsibleTeam: '',
    tipo: undefined,
    tipoObra: undefined,
    regimeObra: undefined,
    technicalConfig: undefined,
    valorEstimado: undefined,
    valorContratado: undefined,
    margemAlvo: undefined,
    modalidade: undefined,
    mestreObras: '',
    encarregado: '',
    tecnicoSeguranca: '',
    almoxarife: '',
    artRrt: '',
    alvara: '',
    matriculaCNO: '',
  });

  // §25 do guia — editar não fecha mais ao salvar (docs/planos/2026-08-27-...).
  // Sem um setField único neste form (cada campo grava direto via setFormData),
  // dirty é detectado por diff contra o último snapshot salvo/carregado, em vez
  // de instrumentar cada onChange — mais seguro num arquivo deste tamanho.
  const lastSavedFormDataRef = React.useRef<NewProjectData>(formData);
  // Organização, empresa e código NÃO moram em `formData` — são estado à parte,
  // e o diff acima não os enxergava: trocar a organização e sair não avisava
  // nada, e com o botão primário desabilitado por `!dirty` (§25) viraria botão
  // morto. Snapshot próprio para os três.
  const lastSavedExtrasRef = React.useRef<{ orgId?: string; empresaId?: string; code: string }>({ code: '' });
  // §25 — `savedAt` é timestamp, não boolean: saves consecutivos precisam
  // reabrir a janela de "Salvo" mesmo sem `dirty` mudar no meio. Setá-lo também
  // é o que faz o rodapé re-renderizar depois que o snapshot do ref muda.
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  const dirty = mode === 'edit' && (
    JSON.stringify(formData) !== JSON.stringify(lastSavedFormDataRef.current)
    || selectedOrgId !== lastSavedExtrasRef.current.orgId
    || selectedEmpresaId !== lastSavedExtrasRef.current.empresaId
    || projectCode !== lastSavedExtrasRef.current.code
  );
  const confirmDialog = useConfirm();
  const handleRequestClose = React.useCallback(async () => {
    if (dirty) {
      const ok = await confirmDialog({
        title: 'Sair sem salvar?',
        message: 'Há alterações não salvas. Se sair agora, elas serão perdidas.',
        variant: 'warning',
        confirmLabel: 'Sair e descartar',
        cancelLabel: 'Continuar editando',
      });
      if (!ok) return;
    }
    onClose();
  }, [dirty, confirmDialog, onClose]);


  React.useEffect(() => {
    if (isOpen) {
      // 'ALL': esta lista alimenta o seletor de projeto-pai (linkedProjectId),
      // que precisa enxergar obra, orçamento e planejamento.
      projectService.listProjects({ classifications: 'ALL' }).then(setProjects).catch(console.error);
      // Fetch clients directly here to ensure fresh data
      clientService.listClients().then(setClients).catch(console.error);
      investorService.listInvestors().then(setInvestors).catch(console.error);
      const empOrgId = selectedEmpresaId ? undefined : (organizationId || selectedOrgId);
      laborService.listEmployees(empOrgId, selectedEmpresaId).then(setEmployees).catch(console.error);
      const orgId = organizationId || selectedOrgId;
      obraTypeService.list(orgId ?? null).then(setObraTypes).catch(console.error);
    }
  }, [isOpen]);

  // Documentação exigida vem do TEMPLATE do tipo de obra (Engenharia ›
  // Templates de Obra), com a org tendo prioridade sobre o padrão do sistema.
  // Antes esta tela lia uma constante do próprio arquivo, então editar o
  // template não mudava nada aqui — ver docs/planos/2026-09-05-templates-por-tipo-de-obra.md.
  React.useEffect(() => {
    if (!isOpen || !formData.tipoObra) { setTipoTemplate(null); return; }
    let cancelado = false;
    const orgId = organizationId || selectedOrgId;
    projectTypeTemplatesService
      .getTemplate(formData.tipoObra as TipoObra, orgId ?? null)
      .then(t => { if (!cancelado) setTipoTemplate(t); })
      .catch(() => { if (!cancelado) setTipoTemplate(null); });
    return () => { cancelado = true; };
  }, [isOpen, formData.tipoObra, organizationId, selectedOrgId]);

  // `REQUIRED_DOCS_BY_TYPE` fica como rede: tipo de obra customizado ainda sem
  // template (ou falha de rede) continua mostrando a lista que a tela já
  // mostrava, em vez de esvaziar o painel.
  const docsExigidos = React.useMemo<{ name: string; required: boolean }[]>(() => {
    if (!formData.tipoObra) return [];
    if (tipoTemplate?.required_docs?.length) return tipoTemplate.required_docs;
    return REQUIRED_DOCS_BY_TYPE[formData.tipoObra as TipoObra] ?? [];
  }, [formData.tipoObra, tipoTemplate]);

  // Fetch suggested code for new OBRA / PLANEJAMENTO creation
  React.useEffect(() => {
    if (isOpen && mode === 'create' && organizationId) {
      if (initialClassification === 'OBRA') {
        setIsFetchingCode(true);
        const fetchCode = async () => {
          try {
            const { data, error } = await supabase.rpc('get_next_project_code', { p_org_id: organizationId });
            if (error) throw error;
            if (data) setProjectCode(data as string);
          } catch (err) {
            console.error(err);
          } finally {
            setIsFetchingCode(false);
          }
        };
        fetchCode();
      } else if (initialClassification === 'PLANEJAMENTO' || initialClassification === 'DIARIO') {
        setIsFetchingCode(true);
        const rpcName = initialClassification === 'DIARIO' ? 'get_next_diario_code' : 'get_next_planejamento_code';
        const fetchCode = async () => {
          try {
            const { data, error } = await supabase.rpc(rpcName, { p_org_id: organizationId });
            if (error) throw error;
            if (data) setProjectCode(data as string);
          } catch (err) {
            console.error(err);
          } finally {
            setIsFetchingCode(false);
          }
        };
        fetchCode();
      }
    } else if (isOpen && mode === 'edit' && initialData?.code) {
      setProjectCode(initialData.code);
    } else if (!isOpen) {
      setProjectCode('');
    }
  }, [isOpen, mode, initialClassification, organizationId, initialData?.code]);

  // Helper to sanitize old status values to new ones
  const sanitizeStatus = (data: NewProjectData): NewProjectData => {
    const sanitized = { ...data };

    // Budget Status Mapping
    if (sanitized.budgetStatus) {
      const bs = sanitized.budgetStatus.toString().toUpperCase();
      if (bs === 'EM ANÁLISE' || bs === 'EM ANDAMENTO') sanitized.budgetStatus = 'Em Andamento';
      else if (bs === 'APROVADO' || bs === 'FECHADO' || bs === 'CONCLUÍDO') sanitized.budgetStatus = 'Fechado';
      else if (!['Em Andamento', 'Fechado'].includes(sanitized.budgetStatus)) sanitized.budgetStatus = 'Em Andamento';
    }

    // Obra Status Mapping
    if (sanitized.obraStatus) {
      const os = sanitized.obraStatus.toString().toUpperCase();
      if (os === 'NÃO INICIADA' || os === 'NÃO INICIADO') sanitized.obraStatus = 'Não Iniciado';
      else if (os === 'EM ANDAMENTO') sanitized.obraStatus = 'Em andamento';
      else if (os === 'CONCLUÍDA' || os === 'CONCLUIDA' || os === 'CONCLUÍDO') sanitized.obraStatus = 'Concluída';
      else if (!['Não Iniciado', 'Em andamento', 'Concluída'].includes(sanitized.obraStatus)) sanitized.obraStatus = 'Não Iniciado';
    }

    return sanitized;
  };

  // 1. Initial Data Population (Runs on mount/key change)
  React.useEffect(() => {
    if (isOpen) {
      // Abrir outra obra sempre começa em "Dados gerais" — herdar a aba da obra
      // anterior faria a tela abrir num grupo de campos que não é o esperado.
      setObraTab('gerais');
      setImportadoDe(null);
      setEmpreendimentoParaImportar('');
      if (initialData) {
        const sanitized = sanitizeStatus(initialData);

        // Force classification from prop if it's missing in data
        if (!sanitized.classification && initialClassification) {
          sanitized.classification = initialClassification;
        }

        const orgInicial = (initialData as any).organizationId || organizationId;
        const empresaInicial = (initialData as any).empresaId || empresaId || activeEmpresaId || undefined;
        setFormData(sanitized);
        lastSavedFormDataRef.current = sanitized;
        lastSavedExtrasRef.current = { orgId: orgInicial, empresaId: empresaInicial, code: initialData.code || '' };
        setSelectedOrgId(orgInicial);
        setSelectedEmpresaId(empresaInicial);

        // Immediate link check if projects are already here
        if (initialClassification !== 'OBRA' && initialData.linkedProjectId) {
          const projectToLink = projects.find(p => p.id === initialData.linkedProjectId);
          if (projectToLink) {
            setLinkedProjectId(projectToLink.id);
          }
        }
      } else {
        setFormData({
          name: '',
          client: '',
          clientId: undefined,
          investor: '',
          investorId: undefined,
          location: 'SP',
          standard: 'R8-N',
          area: 100,
          street: '',
          number: '',
          complement: '',
          neighborhood: '',
          city: '',
          state: 'SP',
          zipCode: '',
          notes: '',
          database: 'SINAPI',
          referenceMonth: '01/2025',
          socialChargesMode: 'Com Desoneração',
          bdi: 25.0,
          autoSave: true,
          budgetStatus: 'Em Andamento',
          obraStatus: 'Não Iniciado',
          budgetType: 'ANALYTIC',
          classification: initialClassification || 'ORCAMENTO',
          startDate: '',
          endDate: '',
          startDateReal: '',
          endDateReal: '',
          responsibleTeam: '',
          tipo: undefined,
          tipoObra: undefined,
          regimeObra: undefined,
          technicalConfig: undefined,
        });
        setLinkedProjectId(null);
      }
    }
  }, [isOpen]); // Only run when modal opens (handled by key in App.tsx)

  // 2. Background Link Synchronization (Only when projects arrive)
  React.useEffect(() => {
    if (isOpen && initialClassification !== 'OBRA' && projects.length > 0 && initialData?.linkedProjectId && !linkedProjectId) {
      const projectToLink = projects.find(p => p.id === initialData.linkedProjectId);
      if (projectToLink) {
        setLinkedProjectId(projectToLink.id);
        // We update formData only once if it hasn't been modified or if we strictly need to sync parent data
        setFormData(prev => ({
          ...prev,
          linkedProjectId: projectToLink.id,
          linkedProjectName: projectToLink.name,
          client: projectToLink.settings?.client || prev.client,
          clientId: projectToLink.settings?.clientId || prev.clientId,
          investor: projectToLink.settings?.investor || prev.investor,
          investorId: projectToLink.settings?.investorId || prev.investorId,
          street: projectToLink.settings?.street || prev.street,
          number: projectToLink.settings?.number || prev.number,
          complement: projectToLink.settings?.complement || prev.complement,
          neighborhood: projectToLink.settings?.neighborhood || prev.neighborhood,
          city: projectToLink.settings?.city || prev.city,
          state: projectToLink.settings?.state || prev.state,
          zipCode: projectToLink.settings?.zipCode || prev.zipCode,
          location: projectToLink.settings?.location || prev.location,
          startDate: projectToLink.settings?.startDate || prev.startDate,
          endDate: projectToLink.settings?.endDate || prev.endDate
        }));
      }
    }
  }, [isOpen, projects.length, initialClassification, initialData?.linkedProjectId]);


  // 3. Empreendimentos disponíveis para importar (só na tela de OBRA).
  // Organização ausente ("Todas") NÃO bloqueia a leitura — a RLS recorta.
  React.useEffect(() => {
    if (!isOpen || initialClassification !== 'OBRA') return;
    empreendimentoService
      .list(selectedOrgId || organizationId || undefined)
      .then(setEmpreendimentos)
      .catch(console.error);
  }, [isOpen, initialClassification, selectedOrgId, organizationId]);

  // 4. Centros de custo da obra. §22 — depois de vincular/criar/desvincular,
  // recarrega SÓ esta seção; nada mais na tela depende dela.
  const recarregarCentros = React.useCallback(async () => {
    if (!projectId) { setCentrosDaObra([]); setCentrosDisponiveis([]); return; }
    try {
      const [vinculados, disponiveis] = await Promise.all([
        costCenterService.listByProject(projectId),
        costCenterService.listLinkableForProject(selectedOrgId || organizationId || null),
      ]);
      setCentrosDaObra(vinculados);
      setCentrosDisponiveis(disponiveis);
      setCentroErro(null);
    } catch (err) {
      setCentroErro(err instanceof Error ? err.message : 'Falha ao carregar os centros de custo.');
    }
  }, [projectId, selectedOrgId, organizationId]);

  React.useEffect(() => {
    if (isOpen && mode === 'edit' && initialClassification === 'OBRA') void recarregarCentros();
  }, [isOpen, mode, initialClassification, recarregarCentros]);

  // Criação é sobreposição (modal): foco entra no diálogo ao abrir e volta a quem abriu ao
  // fechar; Tab fica preso dentro; Esc = Cancelar (crítica de Engenharia › Planejamento,
  // 2026-11-14, item 5). Só o Esc nascido DENTRO do diálogo: gaveta interna aberta por portal
  // trata o seu próprio Esc, e o evento sintético dela também sobe até aqui.
  const dialogoCriarRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!isOpen || mode !== 'create') return;
    const quemAbriu = document.activeElement as HTMLElement | null;
    const raiz = dialogoCriarRef.current;
    const alvo = raiz?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled])')
      ?? raiz?.querySelector<HTMLElement>(FOCAVEIS_DO_DIALOGO);
    alvo?.focus();
    // Num quadro depois: no fechamento o botão de origem pode ter sido redesenhado (nó novo) —
    // aí o foco vai para o "Novo …" da lista, marcado com data-abre-novo-projeto.
    return () => {
      requestAnimationFrame(() => {
        const alvoVolta = quemAbriu?.isConnected ? quemAbriu : document.querySelector<HTMLElement>('[data-abre-novo-projeto]');
        alvoVolta?.focus();
      });
    };
  }, [isOpen, mode]);
  const teclaNoDialogoCriar = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const raiz = dialogoCriarRef.current;
    if (!raiz || !raiz.contains(e.target as Node) || e.defaultPrevented) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      void handleRequestClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const focaveis = [...raiz.querySelectorAll<HTMLElement>(FOCAVEIS_DO_DIALOGO)].filter(el => el.offsetParent !== null);
    if (focaveis.length === 0) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  };

  if (!isOpen) return null;

  const orgDaObra = selectedOrgId || organizationId || undefined;

  // ── Importar do empreendimento ──────────────────────────────────────────────
  // Mesma precedência de CriarObraDoEmpreendimento.tsx: endereço de divulgação
  // e, quando vazio, o do terreno.
  const handleImportarEmpreendimento = async () => {
    const emp = empreendimentos.find(e => e.id === empreendimentoParaImportar);
    if (!emp || importando) return;

    const temEndereco = [formData.street, formData.number, formData.neighborhood, formData.city, formData.zipCode]
      .some(v => (v || '').trim());
    if (temEndereco) {
      const ok = await confirmDialog({
        title: 'Substituir o endereço da obra?',
        message: `Importar "${emp.name}" substitui rua, número, complemento, bairro, cidade, UF e CEP pelos dados do empreendimento.`,
        variant: 'warning',
        confirmLabel: 'Substituir',
        cancelLabel: 'Manter o atual',
      });
      if (!ok) return;
    }

    setImportando(true);
    try {
      setFormData(prev => ({
        ...prev,
        name: prev.name.trim() || emp.name,
        street: emp.endereco_street || emp.terreno_street || '',
        number: emp.endereco_number || emp.terreno_number || '',
        complement: emp.endereco_complement || emp.terreno_complement || '',
        neighborhood: emp.endereco_neighborhood || emp.terreno_neighborhood || '',
        city: emp.endereco_city || emp.terreno_city || '',
        state: emp.endereco_state || emp.terreno_state || prev.state,
        location: emp.endereco_state || emp.terreno_state || prev.location,
        zipCode: emp.endereco_zip_code || emp.terreno_zip_code || '',
      }));
      // Cascata de organização: tudo abaixo do empreendimento fica na org dele.
      if (emp.organization_id) setSelectedOrgId(emp.organization_id);
      setImportadoDe(emp.name);

      // Vincular só é possível com a obra já gravada — e só quando o
      // empreendimento ainda não tem obra principal (não se rouba vínculo).
      if (mode === 'edit' && projectId && !emp.project_id) {
        const vincular = await confirmDialog({
          title: 'Vincular esta obra ao empreendimento?',
          message: `"${emp.name}" ainda não tem obra principal. Com o vínculo, as telas que derivam o empreendimento a partir da obra passam a mostrá-lo.`,
          confirmLabel: 'Vincular',
          cancelLabel: 'Só importar os dados',
        });
        if (vincular) {
          await empreendimentoLinksService.setObraPrincipal(emp.id, projectId);
          setEmpreendimentos(prev => prev.map(e => (e.id === emp.id ? { ...e, project_id: projectId } : e)));
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setImportando(false);
    }
  };

  // ── Centros de custo ────────────────────────────────────────────────────────
  const handleVincularCentro = async () => {
    if (!projectId || !centroParaVincular || centroOcupado) return;
    setCentroOcupado(true);
    try {
      await costCenterService.linkToProject(centroParaVincular, projectId);
      setCentroParaVincular('');
      await recarregarCentros();
    } catch (err) {
      setCentroErro(err instanceof Error ? err.message : 'Falha ao vincular o centro de custo.');
    } finally {
      setCentroOcupado(false);
    }
  };

  const handleCriarCentro = async () => {
    if (!projectId || centroOcupado) return;
    const nome = novoCentroNome.trim();
    if (!nome) { setCentroErro('Informe o nome do centro de custo.'); return; }
    if (!orgDaObra) { setCentroErro('Escolha a organização da obra antes de criar o centro de custo.'); return; }
    setCentroOcupado(true);
    try {
      await costCenterService.createForProject({ projectId, organizationId: orgDaObra, name: nome });
      setNovoCentroNome('');
      await recarregarCentros();
    } catch (err) {
      setCentroErro(err instanceof Error ? err.message : 'Falha ao criar o centro de custo.');
    } finally {
      setCentroOcupado(false);
    }
  };

  const handleDesvincularCentro = async (centro: CostCenterV2) => {
    if (centroOcupado) return;
    const ok = await confirmDialog({
      title: 'Desvincular o centro de custo?',
      message: 'O centro de custo continua existindo com todos os lançamentos — só deixa de representar o caixa desta obra.',
      variant: 'warning',
      confirmLabel: 'Desvincular',
      cancelLabel: 'Manter',
    });
    if (!ok) return;
    setCentroOcupado(true);
    try {
      await costCenterService.unlinkFromProject(centro.id);
      await recarregarCentros();
    } catch (err) {
      setCentroErro(err instanceof Error ? err.message : 'Falha ao desvincular o centro de custo.');
    } finally {
      setCentroOcupado(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      // O nome vive em "Dados gerais": submeter de outra aba sem ele não pode
      // falhar em silêncio — traz o usuário para o campo que falta.
      setActiveTab('technical');
      setObraTab('gerais');
      return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onSubmit({
        ...formData,
        linkedProjectId: linkedProjectId || undefined,
        linkedProjectName: linkedProjectId ? projects.find(p => p.id === linkedProjectId)?.name : undefined,
        code: ((formData.classification === 'OBRA' || formData.classification === 'PLANEJAMENTO' || formData.classification === 'DIARIO') && projectCode.trim()) ? projectCode.trim() : undefined,
        organizationId: selectedOrgId,
        empresaId: selectedEmpresaId,
      });
    } finally {
      setIsSubmitting(false);
    }
    // §25 do guia — quem fecha em modo edição é o pai (useProjectOperations
    // não chama setIsProjectModalOpen(false) mais nesse caminho). Aqui só
    // atualiza o snapshot de dirty-check com o que acabou de ser salvo.
    if (mode === 'edit') {
      lastSavedFormDataRef.current = formData;
      lastSavedExtrasRef.current = { orgId: selectedOrgId, empresaId: selectedEmpresaId, code: projectCode };
      setSavedAt(Date.now());
    }
    if (mode === 'create') {
      // Só a criação zera o formulário. Em edição, §25 mantém a tela aberta —
      // limpar `projectCode` aqui (era incondicional) apagava da tela o código
      // que acabara de ser salvo.
      setProjectCode('');
      setFormData({
        name: '',
        client: '',
        clientId: undefined,
        investor: '',
        investorId: undefined,
        location: 'SP',
        standard: 'R8-N',
        area: 100,
        street: '',
        number: '',
        complement: '',
        neighborhood: '',
        city: '',
        state: 'SP',
        zipCode: '',
        notes: '',
        database: 'SINAPI',
        referenceMonth: '01/2025',
        socialChargesMode: 'Com Desoneração',
        bdi: 25.0,
        autoSave: true,
        budgetStatus: 'Em Andamento',
        obraStatus: 'Não Iniciado',
        budgetType: 'ANALYTIC',
        classification: initialClassification || 'ORCAMENTO',
        startDate: '',
        endDate: '',
        startDateReal: '',
        endDateReal: '',
        responsibleTeam: '',
        tipo: undefined
      });
      setLinkedProjectId(null);
      // §25 — só a criação volta para a primeira aba. Em edição a tela continua
      // aberta na aba em que o usuário estava; devolvê-lo para "Dados gerais"
      // a cada save desfaria o próprio motivo de não fechar.
      setActiveTab('technical');
      setObraTab('gerais');
    }
  };

  return (
    <div className={
      mode === 'edit'
        // TELA, não sobreposição: o conteúdo entra no fluxo do <main>, que é quem
        // rola. Era `absolute inset-0` — e `absolute` dentro de um container
        // rolável ancora no topo do CONTEÚDO, não da parte visível, então o painel
        // ficava com uma tela de altura e a lista reaparecia ao rolar ("não
        // preenche 100% da página"). Ver docs/planos/2026-09-04-obras-editar-*.
        ? ''
        : 'absolute inset-0 z-50 flex items-center justify-center p-12 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200'
    }>

      <div
        ref={mode === 'create' ? dialogoCriarRef : undefined}
        role={mode === 'create' ? 'dialog' : undefined}
        aria-modal={mode === 'create' ? true : undefined}
        aria-labelledby={mode === 'create' ? 'titulo-novo-projeto' : undefined}
        onKeyDown={mode === 'create' ? teclaNoDialogoCriar : undefined}
        className={
        mode === 'edit'
          ? ''
          : 'relative bg-white rounded-[10px] shadow-2xl w-full h-full flex flex-col animate-in fade-in zoom-in-95 duration-200 overflow-hidden border border-gray-200'
      }>

        {/* Header */}
        {mode === 'edit' ? (
          // Cabeçalho de tela — h1 + p direto, sem card/hero (padrão §20 do guia de
          // UI). Sem padding horizontal: o gutter de 24px do <main> já é o do §20.2.
          <div className="pb-5 border-b border-gray-100">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleRequestClose}
                className="p-3 bg-white border border-gray-100 rounded-2xl text-gray-400 hover:text-blue-600 hover:border-blue-100 transition-all shadow-sm active:scale-95 group shrink-0"
              >
                <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
              </button>
              <div>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">
                  {(formData.classification as string) === 'OBRA' ? 'Editar Obra' : (formData.classification as string) === 'PLANEJAMENTO' ? 'Editar Planejamento' : (formData.classification as string) === 'DIARIO' ? 'Editar Diário' : 'Editar Dados do Orçamento'}
                </h1>
                <p className="text-gray-400 text-sm mt-1.5 font-medium">
                  {/* §19.1 — aba que troca o conteúdo inteiro sem trocar o texto do
                      cabeçalho deixa o cabeçalho mentindo. O <h1> continua "Editar
                      Obra" (é a mesma obra); quem acompanha a aba é o subtítulo. */}
                  {initialClassification === 'OBRA'
                    ? OBRA_TAB_SUBTITLES[obraTab]
                    : (formData.classification as string) === 'PLANEJAMENTO' ? 'Atualize as informações do planejamento selecionado.' : 'Atualize as informações do orçamento selecionado.'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="border-b border-gray-100 bg-gray-50/50 flex justify-between items-start gap-6 shrink-0 px-12 py-8">
            <div className="flex items-start gap-5 flex-1 min-w-0">
              {/* Bloco de Identidade: Ícone */}
              {/* Sem o selo "OBRA/PLAN/DIAR/BUDG" (sigla em inglês, mono, caixa alta) nem o chip
                  "Tipo: …": o título logo ao lado já diz o que se está criando (crítica de
                  Planejamento 2026-11-14, item 6). */}
              <div className="flex flex-col items-center gap-2 shrink-0">
                <div className="bg-blue-600 p-2.5 rounded-xl text-white shadow-lg shadow-blue-100 flex items-center justify-center w-12 h-12">
                  <Building2 className="w-6 h-6" />
                </div>
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 id="titulo-novo-projeto" className="text-xl font-extrabold text-gray-900 tracking-tight flex items-center gap-2">
                    {(formData.classification as string) === 'OBRA' ? 'Nova Obra' : (formData.classification as string) === 'PLANEJAMENTO' ? 'Novo Planejamento' : (formData.classification as string) === 'DIARIO' ? 'Novo Diário' : 'Novo Orçamento'}
                  </h2>
                </div>
                <p className="text-sm text-gray-500 font-medium leading-tight max-w-4xl">
                  {initialClassification === 'OBRA'
                    ? OBRA_TAB_SUBTITLES[obraTab]
                    : (formData.classification as string) === 'PLANEJAMENTO'
                      ? 'Dados do planejamento. O cronograma você monta depois de criar, ao abrir o planejamento.'
                      : (formData.classification as string) === 'DIARIO'
                        ? 'Dados do diário. Os registros do dia você lança depois de criar.'
                        : 'Configure os detalhes e a localização do orçamento.'}
                </p>
              </div>
            </div>

            <button
              onClick={handleRequestClose}
              className="text-gray-400 hover:text-gray-600 p-2 rounded-full hover:bg-gray-100 transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        )}

        {/* Tabs - Only show if NOT an 'OBRA' creation from Management */}
        {initialClassification !== 'OBRA' && (
          <div className="flex border-b border-gray-100">
            <button
              type="button"
              onClick={() => setActiveTab('technical')}
              className={`flex-1 py-3 text-sm font-semibold transition-colors border-b-2 ${activeTab === 'technical'
                ? 'border-blue-600 text-blue-600 bg-blue-50/30'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
            >
              {(formData.classification as string) === 'DIARIO' ? 'Configurações do Diário' : 'Configurações Técnicas'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('select')}
              className={`flex-1 py-3 text-sm font-semibold transition-colors border-b-2 flex items-center justify-center gap-2 relative ${activeTab === 'select'
                ? 'border-blue-600 text-blue-600 bg-blue-50/30'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
            >
              {(formData.classification as string) === 'OBRA' ? 'Vincular Budgets' : (formData.classification as string) === 'PLANEJAMENTO' ? 'Vincular Obra / Orçamento' : 'Vincular Obra'}
              {linkedProjectId ? (
                <div className="absolute top-1 right-2 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500 border border-white shadow-sm"></span>
                </div>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('address')}
              className={`flex-1 py-3 text-sm font-semibold transition-colors border-b-2 ${activeTab === 'address'
                ? 'border-blue-600 text-blue-600 bg-blue-50/30'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
            >
              Localização e Status
            </button>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className={mode === 'edit' ? '' : 'flex-1 flex flex-col overflow-hidden'}>
          <div className={mode === 'edit'
            ? 'space-y-6 pt-6'
            : 'flex-1 overflow-y-auto space-y-6 p-12'
          }>
            <div className={mode === 'edit' ? 'space-y-6' : 'contents'}>

            {initialClassification === 'OBRA' ? (
              <div className="space-y-6 animate-in fade-in duration-300">

                {/* Toolbar de abas — anatomia canônica §19.1 do guia (card branco,
                    aba ativa `bg-white text-blue-600 shadow-sm` sobre trilho
                    `bg-gray-50`). Um <form> só: a aba decide o que APARECE, não o
                    que é gravado — salvar de qualquer aba grava a obra inteira. */}
                <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm">
                  <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                    {OBRA_TABS.map(tab => (
                      <button role="tab" aria-selected={obraTab === tab.id} tabIndex={obraTab === tab.id ? 0 : -1}
                        key={tab.id}
                        type="button"
                        onClick={() => setObraTab(tab.id)}
                        className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
                          obraTab === tab.id ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {obraTab === 'gerais' && (<div className="space-y-6">
                {/* Importar do empreendimento — traz endereço e organização, com a
                    mesma precedência de CriarObraDoEmpreendimento.tsx (endereço de
                    divulgação e, faltando, o do terreno).
                    Fica DENTRO de "Dados gerais" — decisão do usuário em 05/09/2026,
                    depois de eu ter posto acima da barra de abas. Como ele preenche
                    campos que estão nas abas Endereço e Organização, a confirmação
                    abaixo diz o que entrou e onde: importar e não ver nada mudar é
                    o custo dessa posição, e é ele que a linha paga. */}
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-4">
                  <h3 className="text-sm font-bold text-indigo-700 flex items-center gap-2">
                    <Building2 className="w-4 h-4" />
                    Importar do empreendimento
                  </h3>
                  <p className="text-xs text-indigo-600/80 mt-1 mb-3">
                    Preenche endereço e organização a partir do empreendimento. O nome só é preenchido se estiver vazio.
                  </p>
                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-12 md:col-span-9">
                      <select
                        className="w-full rounded-[6px] border border-indigo-200 bg-white h-9 px-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                        value={empreendimentoParaImportar}
                        onChange={(e) => setEmpreendimentoParaImportar(e.target.value)}
                      >
                        <option value="">
                          {empreendimentos.length ? 'Selecione o empreendimento...' : 'Nenhum empreendimento disponível'}
                        </option>
                        {empreendimentos.map(emp => (
                          <option key={emp.id} value={emp.id}>
                            {emp.code ? `${emp.code} · ${emp.name}` : emp.name}
                            {emp.project_id ? ' — já tem obra principal' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-12 md:col-span-3">
                      <button
                        type="button"
                        onClick={handleImportarEmpreendimento}
                        disabled={!empreendimentoParaImportar || importando}
                        className="w-full rounded-lg bg-indigo-600 p-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {importando ? 'Importando...' : 'Importar dados'}
                      </button>
                    </div>
                  </div>

                  {importadoDe && (
                    <p className="mt-3 flex items-start gap-1.5 text-xs font-medium text-emerald-700">
                      <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>
                        Dados de "{importadoDe}" aplicados. O endereço está na aba <b>Endereço</b> e a
                        organização na aba <b>Organização</b> — nada foi gravado ainda; salve para confirmar.
                      </span>
                    </p>
                  )}
                </div>

                {/* Identificação. 12 colunas: com Organização e Empresa Executora
                    na aba própria, `grid-cols-2` deixava meia linha vazia ao lado
                    do Código — o mesmo vazio que o PropertyModal tirou em 3ae35e8. */}
                <div className="grid grid-cols-12 gap-4">
                  <div className="col-span-12 md:col-span-8">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      {initialData ? 'Nome da Obra' : 'Nova Obra'}
                    </label>
                    <div className="relative">
                      <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Ex: Prédio Residencial Vista Alegre"
                        className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-white enabled:hover:border-gray-400"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        autoFocus
                      />
                    </div>
                  </div>

                  {/* Code field — always editable */}
                  <div className="col-span-12 md:col-span-4">
                    <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5 text-blue-500" />
                      Código da Obra
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        placeholder={isFetchingCode ? 'Gerando código…' : 'Ex.: 001'}
                        className="w-full rounded-[6px] border border-gray-300 bg-white h-9 text-sm px-3 text-gray-900 tabular-nums placeholder:text-gray-500 outline-none transition-all focus:ring-2 focus:ring-blue-500 enabled:hover:border-gray-400"
                        value={projectCode}
                        onChange={(e) => setProjectCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        maxLength={6}
                      />
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {mode === 'create'
                        ? (projectCode ? 'Sugerido automaticamente. Você pode alterar antes de salvar.' : 'Em branco, o código é gerado ao salvar, na sequência da organização.')
                        : 'Você pode corrigir o código desta obra.'}
                    </p>
                  </div>

                  <div className="col-span-12">
                    <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                      <input
                        type="checkbox"
                        id="is-obra-propria-edit"
                        checked={!!formData.obraPropria}
                        onChange={(e) => {
                          const v = e.target.checked;
                          setFormData({ ...formData, obraPropria: v, ...(v ? { client: '', clientId: undefined } : {}) });
                        }}
                        className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                      />
                      <label htmlFor="is-obra-propria-edit" className="text-sm text-gray-700 font-medium select-none cursor-pointer">
                        Obra própria (sem cliente)
                      </label>
                    </div>
                    <p className="text-xs text-gray-500 mt-1 ml-1">
                      Obra construída pela própria empresa — não aparece em portal de cliente.
                    </p>
                  </div>

                  {!formData.obraPropria && (
                  <div className="col-span-12 md:col-span-6">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Cliente / Proprietário</label>
                    <div className="relative">
                      <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Ex: João Silva"
                        className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-white enabled:hover:border-gray-400"
                        value={formData.client}
                        onFocus={() => setIsClientListOpen(true)}
                        onBlur={() => setTimeout(() => setIsClientListOpen(false), 200)}
                        onChange={(e) => {
                          const val = e.target.value;
                          const client = clients.find(c => c.name === val);
                          if (client) {
                            setFormData({
                              ...formData,
                              client: val,
                              clientId: client.id,
                              street: client.address || formData.street,
                              neighborhood: client.neighborhood || formData.neighborhood,
                              city: client.city || formData.city,
                              state: client.state || formData.state
                            });
                          } else {
                            setFormData({ ...formData, client: val, clientId: undefined });
                          }
                        }}
                      />
                      <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                        {formData.client ? (
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setFormData({ ...formData, client: '', clientId: undefined });
                              setIsClientListOpen(true);
                            }}
                            className="p-1 pointer-coarse:p-2 text-gray-400 hover:text-red-500 rounded-full hover:bg-red-50 transition-colors"
                            title="Limpar seleção"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setIsClientListOpen(!isClientListOpen);
                            }}
                            className="p-1 pointer-coarse:p-2 text-gray-400 hover:text-blue-600 rounded-full hover:bg-blue-50 transition-colors"
                          >
                            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isClientListOpen ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </div>

                      {/* Custom Searchable Dropdown */}
                      {isClientListOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-48 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-200">
                          {clients.filter(c => c.name.toLowerCase().includes(formData.client.toLowerCase())).length > 0 ? (
                            clients
                              .filter(c => c.name.toLowerCase().includes(formData.client.toLowerCase()))
                              .map(client => (
                                <button
                                  key={client.id}
                                  type="button"
                                  className="w-full text-left px-4 py-2.5 hover:bg-blue-50 text-sm transition-colors border-b border-gray-50 last:border-0 flex flex-col"
                                  onClick={() => {
                                    setFormData({
                                      ...formData,
                                      client: client.name,
                                      clientId: client.id,
                                      street: client.address || formData.street,
                                      neighborhood: client.neighborhood || formData.neighborhood,
                                      city: client.city || formData.city,
                                      state: client.state || formData.state
                                    });
                                    setIsClientListOpen(false);
                                  }}
                                >
                                  <span className="font-bold text-gray-900">{client.name}</span>
                                  {client.email && <span className="text-xs text-gray-400">{client.email}</span>}
                                </button>
                              ))
                          ) : (
                            <div className="px-4 py-3 text-sm text-gray-500 text-center italic">
                              Nenhum cliente encontrado.
                              <br />
                              <span className="text-xs text-blue-500 cursor-pointer hover:underline" onMouseDown={(e) => {
                                e.preventDefault();
                                setFormData({ ...formData, client: '', clientId: undefined });
                                setIsClientListOpen(true);
                              }}>
                                Limpar busca para ver todos
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  )}

                  <div className="col-span-12 md:col-span-6">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Investidor Vinculado</label>
                    <div className="relative">
                      <TrendingUp className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Ex: Investidora ABC"
                        className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-purple-500 outline-none transition-all bg-white enabled:hover:border-gray-400"
                        value={formData.investor || ''}
                        onFocus={() => setIsInvestorListOpen(true)}
                        onBlur={() => setTimeout(() => setIsInvestorListOpen(false), 200)}
                        onChange={(e) => {
                          const val = e.target.value;
                          const investor = investors.find(i => i.name === val);
                          if (investor) {
                            setFormData({
                              ...formData,
                              investor: val,
                              investorId: investor.id
                            });
                          } else {
                            setFormData({ ...formData, investor: val, investorId: undefined });
                          }
                        }}
                      />
                      <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                        {formData.investor ? (
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setFormData({ ...formData, investor: '', investorId: undefined });
                              setIsInvestorListOpen(true);
                            }}
                            className="p-1 pointer-coarse:p-2 text-gray-400 hover:text-red-500 rounded-full hover:bg-red-50 transition-colors"
                            title="Limpar seleção"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setIsInvestorListOpen(!isInvestorListOpen);
                            }}
                            className="p-1 pointer-coarse:p-2 text-gray-400 hover:text-purple-600 rounded-full hover:bg-purple-50 transition-colors"
                          >
                            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isInvestorListOpen ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </div>

                      {/* Custom Searchable Dropdown for Investors */}
                      {isInvestorListOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-48 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-200">
                          {investors.filter(i => i.name.toLowerCase().includes((formData.investor || '').toLowerCase())).length > 0 ? (
                            investors
                              .filter(i => i.name.toLowerCase().includes((formData.investor || '').toLowerCase()))
                              .map(investor => (
                                <button
                                  key={investor.id}
                                  type="button"
                                  className="w-full text-left px-4 py-2.5 hover:bg-purple-50 text-sm transition-colors border-b border-gray-50 last:border-0 flex flex-col"
                                  onClick={() => {
                                    setFormData({
                                      ...formData,
                                      investor: investor.name,
                                      investorId: investor.id
                                    });
                                    setIsInvestorListOpen(false);
                                  }}
                                >
                                  <span className="font-bold text-gray-900">{investor.name}</span>
                                  {investor.email && <span className="text-xs text-gray-400">{investor.email}</span>}
                                </button>
                              ))
                          ) : (
                            <div className="px-4 py-3 text-sm text-gray-500 text-center italic">
                              Nenhum investidor encontrado.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                </div>

                {/* Tipo, Regime e Status — 12 colunas em vez de 2: numa página
                    cheia, `grid-cols-2` esticava cada campo a ~630px e deixava a
                    tela com cara de vazia (mesmo remédio do PropertyModal). */}
                <div className="grid grid-cols-12 gap-4 border-t border-gray-100 pt-6">
                  <div className="col-span-12 md:col-span-6">
                    <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-blue-500" />
                      Tipo de Obra
                    </label>
                    <select
                      className="w-full rounded-[6px] border border-blue-200 bg-blue-50/40 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none font-semibold text-sm text-blue-900"
                      value={formData.tipoObra || ''}
                      onChange={(e) => {
                        const novoTipo = (e.target.value as TipoObra) || undefined;
                        setFormData({
                          ...formData,
                          tipoObra: novoTipo,
                          technicalConfig: novoTipo ? { tipo: novoTipo } as TechnicalConfig : undefined,
                        });
                      }}
                    >
                      <option value="">Selecione o tipo de obra...</option>
                      {obraTypes.length > 0
                        ? obraTypes.map(t => (
                            <option key={t.slug} value={t.slug}>{t.name}</option>
                          ))
                        : (Object.keys(TIPO_OBRA_LABELS) as TipoObra[]).map(k => (
                            <option key={k} value={k}>{TIPO_OBRA_LABELS[k]}</option>
                          ))
                      }
                    </select>
                  </div>
                  <div className="col-span-12 md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Regime de Contratação</label>
                    <select
                      className="w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium text-sm enabled:hover:border-gray-400"
                      value={formData.regimeObra || ''}
                      onChange={(e) => setFormData({ ...formData, regimeObra: (e.target.value as RegimeObra) || undefined })}
                    >
                      <option value="">Selecione o regime...</option>
                      {(Object.keys(REGIME_OBRA_LABELS) as RegimeObra[]).map(k => (
                        <option key={k} value={k}>{REGIME_OBRA_LABELS[k]}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-12 md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Status da Obra</label>
                    <select
                      className="w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium text-sm enabled:hover:border-gray-400"
                      value={formData.obraStatus || 'Não Iniciado'}
                      onChange={(e) => setFormData({ ...formData, obraStatus: e.target.value as any })}
                    >
                      {/* Lista única em types/project.ts — o filtro avançado de Obras lê a mesma. */}
                      {OBRA_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </div>

                {/* Dados Técnicos Dinâmicos por Tipo de Obra */}
                {formData.tipoObra && formData.tipoObra !== 'outro' && (
                  <div className="border border-blue-100 rounded-xl bg-blue-50/30 p-5 space-y-4">
                    <h3 className="text-xs font-bold text-blue-600 flex items-center gap-2">
                      <Settings2 className="w-4 h-4" />
                      Dados Técnicos — {obraTypes.find(t => t.slug === formData.tipoObra)?.name ?? TIPO_OBRA_LABELS[formData.tipoObra as TipoObra]}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">

                      {/* Residencial Multifamiliar */}
                      {formData.tipoObra === 'residencial_multifamiliar' && (<>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Nº Pavimentos</label>
                          <input type="number" min={1} placeholder="Ex: 12"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.numeroPavimentos || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'residencial_multifamiliar', numeroPavimentos: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Nº Torres</label>
                          <input type="number" min={1} placeholder="Ex: 2"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.numeroTorres || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'residencial_multifamiliar', numeroTorres: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Nº Unidades</label>
                          <input type="number" min={1} placeholder="Ex: 48"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.numeroUnidades || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'residencial_multifamiliar', numeroUnidades: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Área Construída Total (m²)</label>
                          <input type="number" min={0} placeholder="Ex: 4200"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.areaConstruidaTotal || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'residencial_multifamiliar', areaConstruidaTotal: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Tipo Estrutural</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.tipoEstrutural || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'residencial_multifamiliar', tipoEstrutural: e.target.value || undefined } })}
                          >
                            <option value="">Selecione...</option>
                            <option value="concreto_armado">Concreto Armado</option>
                            <option value="metalica">Estrutura Metálica</option>
                            <option value="alvenaria_estrutural">Alvenaria Estrutural</option>
                          </select>
                        </div>
                      </>)}

                      {/* Casa Residencial */}
                      {formData.tipoObra === 'casa' && (<>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Área do Terreno (m²)</label>
                          <input type="number" min={0} placeholder="Ex: 360"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.areaTerreno || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'casa', areaTerreno: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Área Construída (m²)</label>
                          <input type="number" min={0} placeholder="Ex: 180"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.areaConstruida || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'casa', areaConstruida: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Nº Pavimentos</label>
                          <input type="number" min={1} placeholder="Ex: 2"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.numeroPavimentos || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'casa', numeroPavimentos: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div className="flex items-center gap-3 pt-2">
                          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                            <input type="checkbox"
                              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              checked={!!(formData.technicalConfig as any)?.condominioFechado}
                              onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'casa', condominioFechado: e.target.checked } })}
                            />
                            Condomínio fechado
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                            <input type="checkbox"
                              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              checked={!!(formData.technicalConfig as any)?.piscina}
                              onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'casa', piscina: e.target.checked } })}
                            />
                            Piscina
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                            <input type="checkbox"
                              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              checked={!!(formData.technicalConfig as any)?.energiaSolar}
                              onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'casa', energiaSolar: e.target.checked } })}
                            />
                            Energia Solar
                          </label>
                        </div>
                      </>)}

                      {/* Loja Comercial */}
                      {formData.tipoObra === 'loja' && (<>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Localidade</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.localidade || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'loja', localidade: e.target.value || undefined } })}
                          >
                            <option value="">Selecione...</option>
                            <option value="shopping">Shopping Center</option>
                            <option value="rua">Rua / Galeria</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Data de Inauguração</label>
                          <input type="date"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.dataInauguracao || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'loja', dataInauguracao: e.target.value || undefined } })}
                          />
                        </div>
                        <div className="col-span-2 flex items-center gap-6 pt-1">
                          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                            <input type="checkbox"
                              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              checked={!!(formData.technicalConfig as any)?.trabalhoNoturno}
                              onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'loja', trabalhoNoturno: e.target.checked } })}
                            />
                            Trabalho noturno permitido
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                            <input type="checkbox"
                              className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              checked={!!(formData.technicalConfig as any)?.marcenariaCorporativa}
                              onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'loja', marcenariaCorporativa: e.target.checked } })}
                            />
                            Marcenaria corporativa
                          </label>
                        </div>
                      </>)}

                      {/* Sala Comercial */}
                      {formData.tipoObra === 'sala' && (<>
                        <div className="col-span-2">
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Tipo de Ocupação</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.tipoOcupacao || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'sala', tipoOcupacao: e.target.value || undefined } })}
                          >
                            <option value="">Selecione...</option>
                            <option value="escritorio">Escritório Corporativo</option>
                            <option value="clinica">Clínica / Consultório</option>
                            <option value="coworking">Coworking</option>
                            <option value="outro">Outro</option>
                          </select>
                        </div>
                        <div className="col-span-2 flex flex-wrap items-center gap-x-6 gap-y-3 pt-1">
                          {[
                            { key: 'pisoElevado', label: 'Piso elevado' },
                            { key: 'forroModular', label: 'Forro modular' },
                            { key: 'cabeamentoEstruturado', label: 'Cabeamento estruturado' },
                            { key: 'cpd', label: 'CPD / Data room' },
                          ].map(({ key, label }) => (
                            <label key={key} className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                              <input type="checkbox"
                                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                checked={!!(formData.technicalConfig as any)?.[key]}
                                onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'sala', [key]: e.target.checked } })}
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                      </>)}

                      {/* Galpão */}
                      {formData.tipoObra === 'galpao' && (<>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Área Total (m²)</label>
                          <input type="number" min={0} placeholder="Ex: 5000"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.areaTotal || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'galpao', areaTotal: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Pé Direito (m)</label>
                          <input type="number" min={0} step={0.5} placeholder="Ex: 8"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.peDireito || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'galpao', peDireito: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Tipo de Estrutura</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.tipoEstrutura || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'galpao', tipoEstrutura: e.target.value || undefined } })}
                          >
                            <option value="">Selecione...</option>
                            <option value="pre_moldado">Pré-moldado</option>
                            <option value="metalica">Estrutura Metálica</option>
                            <option value="concreto">Concreto In Loco</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Nº de Docas</label>
                          <input type="number" min={0} placeholder="Ex: 4"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.numeroDOcas || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'galpao', numeroDOcas: Number(e.target.value) || undefined } })}
                          />
                        </div>
                        <div className="col-span-2 flex flex-wrap items-center gap-x-6 gap-y-3 pt-1">
                          {[
                            { key: 'ponteRolante', label: 'Ponte rolante' },
                            { key: 'subestacao', label: 'Subestação elétrica' },
                            { key: 'sprinklers', label: 'Sprinklers' },
                          ].map(({ key, label }) => (
                            <label key={key} className="flex items-center gap-2 cursor-pointer text-sm text-gray-600">
                              <input type="checkbox"
                                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                checked={!!(formData.technicalConfig as any)?.[key]}
                                onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'galpao', [key]: e.target.checked } })}
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                      </>)}

                      {/* Reforma */}
                      {formData.tipoObra === 'reforma' && (
                        <div className="col-span-2">
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Descrição do Escopo</label>
                          <textarea rows={2} placeholder="Descreva o escopo principal da reforma..."
                            className="w-full rounded-lg border border-gray-300 p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none bg-white enabled:hover:border-gray-400"
                            value={(formData.technicalConfig as any)?.descricao || ''}
                            onChange={(e) => setFormData({ ...formData, technicalConfig: { ...(formData.technicalConfig as any), tipo: 'reforma', descricao: e.target.value } })}
                          />
                        </div>
                      )}

                    </div>
                  </div>
                )}

                {/* Datas Reais */}
                <div className="border-t border-gray-100 pt-6">
                  <h3 className="text-sm font-bold text-gray-400 mb-4 flex items-center gap-2">
                    <Calendar className="w-4 h-4" />
                    Datas
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Início Previsto</label>
                      <input type="date" className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.startDate || ''}
                        onChange={(e) => setFormData({ ...formData, startDate: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Término Previsto</label>
                      <input type="date" className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.endDate || ''}
                        onChange={(e) => setFormData({ ...formData, endDate: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Início Real</label>
                      <input type="date" className="w-full rounded-[6px] border border-emerald-300 bg-emerald-50/30 h-9 px-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={formData.startDateReal || ''}
                        onChange={(e) => setFormData({ ...formData, startDateReal: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Término Real</label>
                      <input type="date" className="w-full rounded-[6px] border border-emerald-300 bg-emerald-50/30 h-9 px-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={formData.endDateReal || ''}
                        onChange={(e) => setFormData({ ...formData, endDateReal: e.target.value })} />
                    </div>
                  </div>
                </div>

                {/* Equipe de Campo */}
                <div className="border-t border-gray-100 pt-6">
                  <h3 className="text-sm font-bold text-gray-400 mb-4 flex items-center gap-2">
                    <Users className="w-4 h-4" />
                    Equipe de Campo
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {([
                      { key: 'mestreObras', label: 'Mestre de Obras' },
                      { key: 'encarregado', label: 'Encarregado' },
                      { key: 'tecnicoSeguranca', label: 'Técnico de Segurança' },
                      { key: 'almoxarife', label: 'Almoxarife' },
                    ] as { key: keyof NewProjectData; label: string }[]).map(({ key, label }) => (
                      <EmployeeCombobox
                        key={key}
                        label={label}
                        value={(formData[key] as string) || ''}
                        employees={employees}
                        onChange={(val) => setFormData({ ...formData, [key]: val })}
                      />
                    ))}
                  </div>
                </div>

                {/* Registro Documental */}
                <div className="border-t border-gray-100 pt-6">
                  <h3 className="text-sm font-bold text-gray-400 mb-4 flex items-center gap-2">
                    <FileText className="w-4 h-4" />
                    Registro Documental
                  </h3>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">ART/RRT nº</label>
                      <input
                        type="text" placeholder="Número da ART"
                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.artRrt || ''}
                        onChange={(e) => setFormData({ ...formData, artRrt: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Alvará nº</label>
                      <input
                        type="text" placeholder="Número do Alvará"
                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.alvara || ''}
                        onChange={(e) => setFormData({ ...formData, alvara: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Matrícula CNO</label>
                      <input
                        type="text" placeholder="Número CNO"
                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.matriculaCNO || ''}
                        onChange={(e) => setFormData({ ...formData, matriculaCNO: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Documentos obrigatórios pelo tipo de obra */}
                  {formData.tipoObra && docsExigidos.length > 0 && (
                    <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-4">
                      <p className="text-xs font-bold text-amber-700 uppercase tracking-wider mb-3">
                        Documentação exigida — {obraTypes.find(t => t.slug === formData.tipoObra)?.name ?? TIPO_OBRA_LABELS[formData.tipoObra as TipoObra]}
                      </p>
                      <div className="grid grid-cols-1 gap-1.5">
                        {docsExigidos.map((doc) => (
                          <div key={doc.name} className="flex items-center gap-2 text-sm">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${doc.required ? 'bg-red-500' : 'bg-gray-400'}`} />
                            <span className={doc.required ? 'text-gray-800 font-medium' : 'text-gray-500'}>
                              {doc.name}
                            </span>
                            {!doc.required && (
                              <span className="text-xs text-gray-400 font-medium">(se aplicável)</span>
                            )}
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-amber-600 mt-3">
                        Ponto vermelho = obrigatório · Cinza = condicional
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Observações</label>
                  <textarea
                    placeholder="Informações adicionais..."
                    rows={2}
                    className="w-full rounded-lg border border-gray-300 p-2.5 focus:ring-2 focus:ring-blue-500 outline-none resize-none bg-white enabled:hover:border-gray-400"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  ></textarea>
                </div>
                </div>)}

                {obraTab === 'organizacao' && (<div className="space-y-6">
                  {organizations.length > 1 || companies.length > 0 ? (
                    <div className="grid grid-cols-12 gap-4">
                      {/* Organização — só aparece com mais de uma; com uma só não há escolha a fazer. */}
                      {organizations.length > 1 && (
                        <div className="col-span-12 md:col-span-6">
                          <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                            Organização
                          </label>
                          <select
                            className="w-full rounded-[6px] border border-indigo-200 bg-indigo-50 h-9 px-3 focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-indigo-800 text-sm"
                            value={selectedOrgId || ''}
                            onChange={(e) => setSelectedOrgId(e.target.value || undefined)}
                          >
                            <option value="">Sem vínculo</option>
                            {organizations.map(org => (
                              <option key={org.id} value={org.id}>{org.name}</option>
                            ))}
                          </select>
                          <p className="text-xs text-gray-500 mt-1">Organização dona desta obra. Orçamento e planejamento derivados herdam a dela.</p>
                        </div>
                      )}

                      {/* Empresa do grupo — sempre visível quando há empresas cadastradas */}
                      {companies.length > 0 && (
                        <div className="col-span-12 md:col-span-6">
                          <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-blue-500" />
                            Empresa Executora
                          </label>
                          <select
                            className="w-full rounded-[6px] border border-blue-200 bg-blue-50 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none font-medium text-blue-800 text-sm"
                            value={selectedEmpresaId || ''}
                            onChange={(e) => setSelectedEmpresaId(e.target.value || undefined)}
                          >
                            <option value="">Sem vínculo</option>
                            {companies.map(c => (
                              <option key={c.id} value={c.id}>
                                {c.nome_fantasia ?? c.razao_social}{c.cnpj ? ` — ${c.cnpj}` : ''}
                              </option>
                            ))}
                          </select>
                          <p className="text-xs text-gray-500 mt-1">Empresa do grupo responsável por esta obra.</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">
                      Você é membro de uma única organização e não há empresas do grupo cadastradas — não há nada a escolher aqui.
                    </p>
                  )}
                </div>)}

                {obraTab === 'endereco' && (<div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-gray-400 mb-4 flex items-center gap-2">
                    <MapPin className="w-4 h-4" />
                    Localização da Obra
                  </h3>
                  <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-12 md:col-span-6">
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Rua / Logradouro</label>
                      <input
                        type="text"
                        className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.street}
                        onChange={(e) => setFormData({ ...formData, street: e.target.value })}
                      />
                    </div>
                    <div className="col-span-4 md:col-span-2">
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Nº</label>
                      <input
                        type="text"
                        className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.number}
                        onChange={(e) => setFormData({ ...formData, number: e.target.value })}
                      />
                    </div>
                    <div className="col-span-8 md:col-span-4">
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Bairro</label>
                      <input
                        type="text"
                        className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.neighborhood}
                        onChange={(e) => setFormData({ ...formData, neighborhood: e.target.value })}
                      />
                    </div>
                    <div className="col-span-12">
                      <CityStateSelect
                        cep={formData.zipCode}
                        stateCode={formData.state || formData.location}
                        cityName={formData.city}
                        onChange={({ cep, stateCode, cityName }) => setFormData({
                          ...formData,
                          zipCode: cep ?? '',
                          state: stateCode ?? '',
                          location: stateCode ?? '',
                          city: cityName ?? '',
                        })}
                        labelCls="block text-xs font-semibold text-slate-500 mb-1"
                        inputCls="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                      />
                    </div>
                  </div>
                </div>
                </div>)}

                {obraTab === 'financeiro' && (<div className="space-y-6">
                {/* Gestão Financeira */}
                <div>
                  <h3 className="text-sm font-bold text-gray-400 mb-4 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4" />
                    Gestão Financeira
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Modalidade</label>
                      <select
                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.modalidade || ''}
                        onChange={(e) => setFormData({ ...formData, modalidade: (e.target.value as any) || undefined })}
                      >
                        <option value="">Selecione...</option>
                        <option value="privada">Privada</option>
                        <option value="publica">Pública (Licitação)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Margem Alvo (%)</label>
                      <input
                        type="number" min={0} max={100} step={0.5} placeholder="Ex: 18"
                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.margemAlvo ?? ''}
                        onChange={(e) => setFormData({ ...formData, margemAlvo: e.target.value ? Number(e.target.value) : undefined })}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Valor Estimado (R$)</label>
                      <MoneyCentsInput
                        placeholder="Ex: 2.500.000,00"
                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.valorEstimado}
                        onChange={(v) => setFormData({ ...formData, valorEstimado: v ? Number(v) : undefined })}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Valor Contratado (R$)</label>
                      <MoneyCentsInput
                        placeholder="Ex: 2.350.000,00"
                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                        value={formData.valorContratado}
                        onChange={(v) => setFormData({ ...formData, valorContratado: v ? Number(v) : undefined })}
                      />
                    </div>
                  </div>
                </div>

                {/* Centros de Custo — os de "Minha Organização › Centro de Custo"
                    (`cost_centers_v2`), NÃO o Plano de Contas nem a Categoria
                    Financeira. Uma obra pode ter VÁRIOS: a coluna `project_id`
                    não tem índice único (20270907000000). */}
                <div className="border-t border-gray-100 pt-6">
                  <h3 className="text-sm font-bold text-gray-400 mb-4 flex items-center gap-2">
                    <Layers className="w-4 h-4" />
                    Centros de Custo
                  </h3>

                  {mode !== 'edit' ? (
                    <p className="text-sm text-gray-500">
                      O vínculo é gravado no cadastro de Centro de Custo, que precisa da obra já criada —
                      salve a obra e reabra para vincular.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {centroErro && <p className="text-sm text-red-600">{centroErro}</p>}

                      {centrosDaObra.length === 0 ? (
                        <p className="text-sm text-gray-500">
                          Nenhum centro de custo vinculado. Vincule um existente ou crie um novo —
                          a obra pode ter mais de um.
                        </p>
                      ) : (
                        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                          {centrosDaObra.map(centro => (
                            <li key={centro.id} className="flex items-center justify-between gap-3 px-3 py-2">
                              <div className="min-w-0">
                                <p className="text-sm text-gray-800 truncate">
                                  <span className="text-gray-500">{centro.code}</span> · {centro.name}
                                </p>
                                <p className="text-xs text-gray-400">
                                  {centro.grupo ?? 'Grupo de primeiro nível — não recebe lançamento'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDesvincularCentro(centro)}
                                disabled={centroOcupado}
                                className="shrink-0 text-xs font-medium text-red-600 transition-colors hover:text-red-700 disabled:opacity-50"
                              >
                                Desvincular
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="grid grid-cols-12 gap-3">
                        <div className="col-span-12 md:col-span-9">
                          <label className="block text-xs font-semibold text-slate-500 mb-1">
                            Vincular um centro de custo existente
                          </label>
                          {/* Drawer padrão de Centro de Custo (§7.1.1) — só os livres. */}
                          <CostCenterSelect
                            costCenters={centrosDisponiveis}
                            value={centroParaVincular}
                            onChange={setCentroParaVincular}
                            placeholder={centrosDisponiveis.length ? 'Selecione...' : 'Nenhum centro de custo livre'}
                            disabled={centrosDisponiveis.length === 0}
                            size="sm"
                            hoverCls="hover:bg-blue-50"
                          />
                        </div>
                        <div className="col-span-12 md:col-span-3 flex items-end">
                          <button
                            type="button"
                            onClick={handleVincularCentro}
                            disabled={!centroParaVincular || centroOcupado}
                            className="w-full rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Vincular
                          </button>
                        </div>

                        <div className="col-span-12 md:col-span-9">
                          <label className="block text-xs font-semibold text-slate-500 mb-1">
                            Ou criar um novo centro de custo
                          </label>
                          <input
                            type="text"
                            placeholder="Ex: Obra Vista Alegre — Execução"
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                            value={novoCentroNome}
                            onChange={(e) => setNovoCentroNome(e.target.value)}
                          />
                        </div>
                        <div className="col-span-12 md:col-span-3 flex items-end">
                          <button
                            type="button"
                            onClick={handleCriarCentro}
                            disabled={!novoCentroNome.trim() || centroOcupado}
                            className="w-full rounded-lg bg-blue-600 p-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Criar e vincular
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-gray-400">
                        O centro de custo novo nasce dentro do grupo "Obras" e já vinculado a esta obra;
                        o código é gerado automaticamente. Desvincular não apaga o centro de custo nem os
                        lançamentos dele.
                      </p>
                    </div>
                  )}
                </div>
                </div>)}

              </div>
            ) : (
              <>
                {activeTab === 'select' ? (
                  <div className="space-y-4 animate-in slide-in-from-right-2 duration-200 pb-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Buscar obra pelo nome ou cliente..."
                        className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-white enabled:hover:border-gray-400"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                      />
                    </div>

                    <div className="border border-gray-200 rounded-xl overflow-hidden max-h-[40vh] overflow-y-auto">
                      {projects.filter(p =>
                        ((p.settings?.classification === 'OBRA') || (formData.classification === 'PLANEJAMENTO' && p.settings?.classification === 'ORCAMENTO')) &&
                        (p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (p.settings?.client || '').toLowerCase().includes(searchTerm.toLowerCase()))
                      ).length === 0 ? (
                        <div className="p-8 text-center text-gray-500 italic text-sm">
                          Nenhuma obra cadastrada encontrada.
                        </div>
                      ) : (
                        <table className="w-full text-left">
                          <thead className="bg-white text-xs font-semibold text-gray-700">
                            <tr>
                              <th className="px-4 py-2">Projeto / Recurso</th>
                              <th className="px-4 py-2">Tipo</th>
                              <th className="px-4 py-2">Cliente</th>
                              <th className="px-4 py-2">Ação</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {projects.filter(p =>
                              ((p.settings?.classification === 'OBRA') || (formData.classification === 'PLANEJAMENTO' && p.settings?.classification === 'ORCAMENTO')) &&
                              (p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                                (p.settings?.client || '').toLowerCase().includes(searchTerm.toLowerCase()))
                            ).map(p => (
                              <tr key={p.id} className={`transition-all duration-200 ${linkedProjectId === p.id ? 'bg-green-50 ring-1 ring-inset ring-green-200' : 'hover:bg-blue-50/50'}`}>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <div className={`text-sm font-normal ${linkedProjectId === p.id ? 'text-green-800' : 'text-gray-700'}`}>{p.name}</div>
                                    {linkedProjectId === p.id && (
                                      <span className="text-sm font-normal text-green-700">Vinculado</span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className={`text-sm font-normal ${p.settings?.classification === 'OBRA' ? 'text-blue-700' : 'text-emerald-700'}`}>
                                    {p.settings?.classification === 'OBRA' ? 'Obra' : 'Orçamento'}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-table-body text-gray-500">
                                  {p.settings?.client || '-'}
                                </td>
                                <td className="px-4 py-3">
                                  {linkedProjectId === p.id ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setLinkedProjectId(null);
                                        setFormData(prev => ({
                                          ...prev,
                                          linkedProjectId: undefined,
                                          linkedProjectName: undefined
                                        }));
                                      }}
                                      className="text-sm font-normal px-2 py-1 rounded text-red-600 hover:bg-red-50 transition-all"
                                    >
                                      Desvincular
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (p.settings?.classification === 'OBRA' && formData.classification === 'ORCAMENTO') {
                                          const jaVinculado = projects.filter(proj =>
                                            (proj.settings?.classification === 'ORCAMENTO' || !proj.settings?.classification) &&
                                            !proj.code && !proj.settings?.code &&
                                            (proj.settings?.linkedProjectId === p.id || proj.settings?.linkedProjectName === p.name) &&
                                            proj.id !== initialData?.id
                                          );
                                          if (jaVinculado.length > 0) {
                                            alert(`A obra "${p.name}" já possui o orçamento "${jaVinculado[0].name}" vinculado. Cada obra pode ter no máximo um orçamento vinculado.`);
                                            return;
                                          }
                                        }
                                        setFormData({
                                          ...formData,
                                          name: formData.classification === 'PLANEJAMENTO' ? formData.name : p.name,
                                          client: p.settings?.client || '',
                                          clientId: p.settings?.clientId,
                                          location: p.settings?.location || 'SP',
                                          standard: p.settings?.standard || 'R8-N',
                                          area: p.settings?.area || 100,
                                          street: p.settings?.street || '',
                                          number: p.settings?.number || '',
                                          complement: p.settings?.complement || '',
                                          neighborhood: p.settings?.neighborhood || '',
                                          city: p.settings?.city || '',
                                          state: p.settings?.state || 'SP',
                                          zipCode: p.settings?.zipCode || '',
                                          notes: p.settings?.notes || '',
                                          database: p.settings?.database || 'SINAPI',
                                          referenceMonth: p.settings?.referenceMonth || '01/2025',
                                          socialChargesMode: p.settings?.socialChargesMode || 'Com Desoneração',
                                          bdi: p.settings?.bdi || 25.0,
                                          linkedProjectId: p.id,
                                          linkedProjectName: p.name,
                                          budgetType: formData.budgetType || p.settings?.budgetType || 'ANALYTIC',
                                          startDate: formData.startDate || p.settings?.startDate,
                                          endDate: formData.endDate || p.settings?.endDate
                                        });
                                        setLinkedProjectId(p.id);
                                        setActiveTab('technical');
                                      }}
                                      className="text-sm font-normal px-2 py-1 rounded text-blue-600 hover:bg-blue-50 transition-all"
                                    >
                                      Vincular
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                    <p className="text-xs text-gray-400">Selecione uma obra acima para herdar suas configurações e dados básicos.</p>
                  </div>
                ) : activeTab === 'technical' ? (
                  <div className="space-y-4 animate-in slide-in-from-left-2 duration-200 pb-2">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">
                          {(formData.classification as string) === 'OBRA' ? 'Nome da Obra' : (formData.classification as string) === 'PLANEJAMENTO' ? 'Nome do Planejamento' : (formData.classification as string) === 'DIARIO' ? 'Nome do Diário' : 'Nome do Orçamento'}
                        </label>
                        <div className="relative">
                          <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                          <input
                            type="text"
                            placeholder={(formData.classification as string) === 'OBRA' ? "Ex: Modelo de Prédio Residencial" : (formData.classification as string) === 'PLANEJAMENTO' ? "Ex: Cronograma Previsto - Jan/2026" : (formData.classification as string) === 'DIARIO' ? "Ex: Diário da Equipe de Pintura" : "Ex: Residencial Vista Alegre"}
                            className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-white enabled:hover:border-gray-400"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            autoFocus
                          />
                        </div>
                      </div>
                      <div>
                        {(formData.classification !== 'DIARIO' && formData.classification !== 'PLANEJAMENTO') && (
                          <>
                            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                              <input
                                type="checkbox"
                                id="is-obra-base"
                                checked={(formData.classification as string) === 'OBRA'}
                                onChange={(e) => {
                                  setFormData({ ...formData, classification: e.target.checked ? 'OBRA' : 'ORCAMENTO' });
                                }}
                                className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                              />
                              <label htmlFor="is-obra-base" className="text-sm text-gray-700 font-medium select-none cursor-pointer">
                                {formData.classification === 'OBRA' ? 'Cadastrar como Obra / Modelo' : 'Cadastrar como Orçamento'}
                              </label>
                            </div>
                            <p className="text-xs text-gray-500 mt-1 ml-1">
                              Marque para salvar como um modelo reutilizável.
                            </p>
                            {formData.classification === 'OBRA' && (
                              <>
                                <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200 mt-2">
                                  <input
                                    type="checkbox"
                                    id="is-obra-propria"
                                    checked={!!formData.obraPropria}
                                    onChange={(e) => {
                                      const v = e.target.checked;
                                      // Obra própria não tem cliente: limpa o vínculo ao marcar.
                                      setFormData({ ...formData, obraPropria: v, ...(v ? { client: '', clientId: undefined } : {}) });
                                    }}
                                    className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                                  />
                                  <label htmlFor="is-obra-propria" className="text-sm text-gray-700 font-medium select-none cursor-pointer">
                                    Obra própria (sem cliente)
                                  </label>
                                </div>
                                <p className="text-xs text-gray-500 mt-1 ml-1">
                                  Obra construída pela própria empresa — não aparece em portal de cliente.
                                </p>
                              </>
                            )}
                          </>
                        )}
                      </div>

                      {/* Código sequencial — visível para PLANEJAMENTO e DIARIO */}
                      {(formData.classification === 'PLANEJAMENTO' || formData.classification === 'DIARIO') && (
                        <div className="col-span-2 md:col-span-1">
                          <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                            <Hash className="w-3.5 h-3.5 text-blue-500" />
                            {formData.classification === 'DIARIO' ? 'Código do Diário' : 'Código do Planejamento'}
                          </label>
                          <input
                            type="text"
                            placeholder={isFetchingCode ? 'Gerando código…' : 'Ex.: 001'}
                            className="w-full rounded-[6px] border border-gray-300 bg-white h-9 text-sm px-3 text-gray-900 tabular-nums placeholder:text-gray-500 outline-none transition-all focus:ring-2 focus:ring-blue-500 enabled:hover:border-gray-400"
                            value={projectCode}
                            onChange={(e) => setProjectCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            maxLength={6}
                          />
                          <p className="text-xs text-gray-500 mt-1">
                            {mode === 'create'
                              ? (projectCode ? 'Gerado automaticamente. Você pode alterar antes de salvar.' : 'Em branco, o código é gerado ao salvar, na sequência da organização.')
                              : `Você pode corrigir o código deste ${formData.classification === 'DIARIO' ? 'diário' : 'planejamento'}.`}
                          </p>
                        </div>
                      )}
                      {/* Organização — quando há Obra/Orçamento vinculado (linkedProjectId),
                          a organização é HERDADA do pai (regra de cascata: tudo abaixo do
                          Empreendimento fica na mesma org). O seletor fica travado, exibindo
                          a org herdada, para o usuário não escolher outra e criar mistura. */}
                      {(() => {
                        const linkedParent = projects.find(p => p.id === linkedProjectId);
                        const inheritedOrgId = linkedParent?.organization_id || linkedParent?.settings?.organizationId;
                        const inheritedOrgName = organizations.find(o => o.id === inheritedOrgId)?.name;
                        if (linkedProjectId && inheritedOrgId) {
                          return (
                            <div className="col-span-2">
                              <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                                Organização
                              </label>
                              <div className="w-full rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5 font-medium text-indigo-800 text-sm flex items-center justify-between">
                                <span>{inheritedOrgName || 'Herdada da obra vinculada'}</span>
                                <span className="text-xs font-medium text-indigo-700">herdada da obra</span>
                              </div>
                            </div>
                          );
                        }
                        if (organizations.length > 1) {
                          return (
                            <div className="col-span-2">
                              <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                                Organização
                              </label>
                              <select
                                className="w-full rounded-[6px] border border-indigo-200 bg-indigo-50 h-9 px-3 focus:ring-2 focus:ring-indigo-500 outline-none font-medium text-indigo-800 text-sm"
                                value={selectedOrgId || ''}
                                onChange={(e) => setSelectedOrgId(e.target.value || undefined)}
                              >
                                <option value="">Sem vínculo</option>
                                {organizations.map(org => (
                                  <option key={org.id} value={org.id}>{org.name}</option>
                                ))}
                              </select>
                            </div>
                          );
                        }
                        return null;
                      })()}

                      {/* Empresa executora — visível quando há empresas do grupo */}
                      {companies.length > 0 && (
                        <div className="col-span-2">
                          <label className="block flex text-xs font-semibold text-slate-500 mb-1 items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-blue-500" />
                            Empresa Executora
                          </label>
                          <select
                            className="w-full rounded-[6px] border border-blue-200 bg-blue-50 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none font-medium text-blue-800 text-sm"
                            value={selectedEmpresaId || ''}
                            onChange={(e) => setSelectedEmpresaId(e.target.value || undefined)}
                          >
                            <option value="">Sem vínculo</option>
                            {companies.map(c => (
                              <option key={c.id} value={c.id}>
                                {c.nome_fantasia ?? c.razao_social}{c.cnpj ? ` — ${c.cnpj}` : ''}
                              </option>
                            ))}
                          </select>
                          <p className="text-xs text-gray-500 mt-1">
                            {formData.classification === 'PLANEJAMENTO' ? 'Empresa do grupo responsável por este planejamento.'
                              : formData.classification === 'DIARIO' ? 'Empresa do grupo responsável por este diário.'
                              : 'Empresa do grupo responsável por esta obra.'}
                          </p>
                        </div>
                      )}
                      {formData.obraPropria ? (
                        <div className="p-4 bg-indigo-50/50 rounded-xl border border-indigo-100/60">
                          <p className="text-sm font-bold text-indigo-800">Obra Própria</p>
                          <p className="text-xs text-indigo-600">Sem cliente vinculado. Desmarque "Obra própria" acima para definir um cliente.</p>
                        </div>
                      ) : (
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">
                          Cliente / Proprietário
                          {(formData.classification === 'ORCAMENTO' || formData.classification === 'PLANEJAMENTO' || formData.classification === 'DIARIO') && (
                            <span className="ml-1.5 text-xs font-normal text-amber-700">· herdado da obra</span>
                          )}
                        </label>
                        <div className="relative">
                          <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                          <input
                            type="text"
                            placeholder={formData.classification === 'OBRA' ? "Ex: João Silva" : "Vincule uma obra para definir o cliente"}
                            readOnly={formData.classification === 'ORCAMENTO' || formData.classification === 'PLANEJAMENTO' || formData.classification === 'DIARIO'}
                            className={`pl-10 w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 outline-none transition-all ${formData.classification === 'ORCAMENTO' || formData.classification === 'PLANEJAMENTO' || formData.classification === 'DIARIO'
                              ? 'bg-gray-50 text-gray-900 placeholder:text-gray-600 cursor-not-allowed border-dashed'
                              : 'focus:ring-2 focus:ring-blue-500'
                              } read-only:bg-gray-50`}
                            value={formData.client}
                            onFocus={() => setIsClientListOpen(true)}
                            onBlur={() => setTimeout(() => setIsClientListOpen(false), 200)}
                            onChange={(e) => {
                              if (formData.classification === 'ORCAMENTO') return;
                              const val = e.target.value;
                              const client = clients.find(c => c.name === val);
                              if (client) {
                                setFormData({
                                  ...formData,
                                  client: val,
                                  clientId: client.id,
                                  street: client.address || formData.street,
                                  neighborhood: client.neighborhood || formData.neighborhood,
                                  city: client.city || formData.city,
                                  state: client.state || formData.state
                                });
                              } else {
                                setFormData({ ...formData, client: val, clientId: undefined });
                              }
                            }}
                          />

                          {/* Custom Searchable Dropdown for Standard View */}
                          {isClientListOpen && formData.classification !== 'ORCAMENTO' && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-48 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-200">
                              {clients.filter(c => c.name.toLowerCase().includes(formData.client.toLowerCase())).length > 0 ? (
                                clients
                                  .filter(c => c.name.toLowerCase().includes(formData.client.toLowerCase()))
                                  .map(client => (
                                    <button
                                      key={client.id}
                                      type="button"
                                      className="w-full text-left px-4 py-2.5 hover:bg-blue-50 text-sm transition-colors border-b border-gray-50 last:border-0 flex flex-col"
                                      onClick={() => {
                                        setFormData({
                                          ...formData,
                                          client: client.name,
                                          clientId: client.id,
                                          street: client.address || formData.street,
                                          neighborhood: client.neighborhood || formData.neighborhood,
                                          city: client.city || formData.city,
                                          state: client.state || formData.state
                                        });
                                        setIsClientListOpen(false);
                                      }}
                                    >
                                      <span className="font-bold text-gray-900">{client.name}</span>
                                      {client.email && <span className="text-xs text-gray-400">{client.email}</span>}
                                    </button>
                                  ))
                              ) : (
                                <div className="px-4 py-3 text-sm text-gray-500 text-center italic">
                                  Nenhum cliente encontrado
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      )}
                    </div>

                    {formData.classification === 'ORCAMENTO' && (
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Tipo de Orçamento</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium enabled:hover:border-gray-400"
                            value={formData.budgetType || 'ANALYTIC'}
                            onChange={(e) => setFormData({ ...formData, budgetType: e.target.value as any })}
                          >
                            <option value="ANALYTIC">Orçamento Analítico</option>
                            <option value="PARAMETRIC">Orçamento Paramétrico</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Base de Dados</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium enabled:hover:border-gray-400"
                            value={formData.database}
                            onChange={(e) => setFormData({ ...formData, database: e.target.value })}
                          >
                            <option value="SINAPI">SINAPI</option>
                            <option value="Própria">Própria</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {formData.classification === 'PLANEJAMENTO' && (
                      <div className="grid grid-cols-2 gap-4 animate-in fade-in duration-300">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Data de Início</label>
                          <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                              type="date"
                              className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white enabled:hover:border-gray-400"
                              value={formData.startDate}
                              onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Data de Término</label>
                          <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                              type="date"
                              className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white enabled:hover:border-gray-400"
                              value={formData.endDate}
                              onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                            />
                          </div>
                        </div>
                        <div className="col-span-2">
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Equipe Responsável</label>
                          <div className="relative">
                            <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                              type="text"
                              placeholder="Ex: Equipe de Engenharia / Terceiros"
                              className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 px-3 placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white enabled:hover:border-gray-400"
                              value={formData.responsibleTeam}
                              onChange={(e) => setFormData({ ...formData, responsibleTeam: e.target.value })}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {formData.classification !== 'PLANEJAMENTO' && (
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Estado (UF)</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium enabled:hover:border-gray-400"
                            value={formData.location}
                            onChange={(e) => setFormData({ ...formData, location: e.target.value, state: e.target.value })}
                          >
                            <option value="">UF</option>
                            {Object.keys(BASE_CUB_RATES).sort().map(uf => (
                              <option key={uf} value={uf}>{uf}</option>
                            ))}
                          </select>
                        </div>
                        {formData.classification !== 'OBRA' && (
                          <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Referência</label>
                            <select
                              className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium enabled:hover:border-gray-400"
                              value={formData.referenceMonth}
                              onChange={(e) => setFormData({ ...formData, referenceMonth: e.target.value })}
                            >
                              {['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map(m => (
                                <option key={m} value={`${m}/2025`}>{m}/2025</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}

                    {formData.classification !== 'OBRA' && formData.classification !== 'PLANEJAMENTO' && formData.classification !== 'DIARIO' && (
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Encargos Sociais</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium enabled:hover:border-gray-400"
                            value={formData.socialChargesMode}
                            onChange={(e) => setFormData({ ...formData, socialChargesMode: e.target.value })}
                          >
                            <option value="Sem Desoneração">Sem Desoneração</option>
                            <option value="Com Desoneração">Com Desoneração</option>
                            <option value="Sem Encargos Sociais">Sem Encargos Sociais</option>
                          </select>
                        </div>
                        <div className={formData.budgetType === 'PARAMETRIC' ? 'col-span-1 border-blue-100' : 'col-span-1 border-blue-200'}>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">BDI Padrão (%)</label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.01"
                              className="w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none font-medium text-sm bg-white enabled:hover:border-gray-400"
                              value={formData.bdi}
                              onChange={(e) => setFormData({ ...formData, bdi: Number(e.target.value) })}
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs">%</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {formData.budgetType === 'PARAMETRIC' && (
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Área Estimada (m²)</label>
                          <div className="relative">
                            <Ruler className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                            <input
                              type="number"
                              min="1"
                              className="pl-10 w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none font-medium bg-white enabled:hover:border-gray-400"
                              value={formData.area}
                              onChange={(e) => setFormData({ ...formData, area: Number(e.target.value) })}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Padrão (CUB)</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium text-sm enabled:hover:border-gray-400"
                            value={formData.standard}
                            onChange={(e) => setFormData({ ...formData, standard: e.target.value })}
                          >
                            {Object.entries(CUB_STANDARDS_DATA).map(([key, data]) => (
                              <option key={key} value={key}>{data.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Opção de Salvamento Automático */}
                    <div className="flex items-center justify-between p-4 bg-blue-50/50 rounded-xl border border-blue-100/50 mt-2">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${formData.autoSave ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-400'}`}>
                          <Cloud className={`w-5 h-5 ${formData.autoSave ? 'animate-pulse' : ''}`} />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-gray-800">Salvamento Automático</h3>
                          <p className="text-xs text-gray-500">Sincroniza alterações na nuvem em tempo real.</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, autoSave: !formData.autoSave })}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ring-2 ring-offset-2 ${formData.autoSave ? 'bg-blue-600 ring-blue-500' : 'bg-gray-200 ring-transparent'
                          }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.autoSave ? 'translate-x-6' : 'translate-x-1'
                            }`}
                        />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 animate-in slide-in-from-right-2 duration-200 pb-2">
                    <div className="grid grid-cols-4 gap-4">
                      <div className="col-span-3">
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Logradouro / Rua</label>
                        <input
                          type="text"
                          placeholder="Rua, Avenida..."
                          className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                          value={formData.street}
                          onChange={(e) => setFormData({ ...formData, street: e.target.value })}
                        />
                      </div>
                      <div className="col-span-1">
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Número</label>
                        <input
                          type="text"
                          placeholder="Ex: 123"
                          className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                          value={formData.number}
                          onChange={(e) => setFormData({ ...formData, number: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Complemento</label>
                        <input
                          type="text"
                          placeholder="Apto, Bloco, Sala..."
                          className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                          value={formData.complement}
                          onChange={(e) => setFormData({ ...formData, complement: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Bairro</label>
                        <input
                          type="text"
                          placeholder="Nome do bairro"
                          className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                          value={formData.neighborhood}
                          onChange={(e) => setFormData({ ...formData, neighborhood: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-4">
                      <div className="col-span-5">
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Cidade</label>
                        <input
                          type="text"
                          placeholder="Ex: São Paulo"
                          className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                          value={formData.city}
                          onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        />
                      </div>
                      <div className="col-span-3">
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Estado (UF)</label>
                        <select
                          className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium enabled:hover:border-gray-400"
                          value={formData.state}
                          onChange={(e) => setFormData({ ...formData, state: e.target.value, location: e.target.value })}
                        >
                          <option value="">UF</option>
                          {Object.keys(BASE_CUB_RATES).sort().map(uf => (
                            <option key={uf} value={uf}>{uf}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-4">
                        <label className="block text-xs font-semibold text-slate-500 mb-1">CEP</label>
                        <input
                          type="text"
                          placeholder="00000-000"
                          className="w-full rounded-[6px] border border-gray-300 h-9 text-sm px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white enabled:hover:border-gray-400"
                          value={formData.zipCode}
                          onChange={(e) => setFormData({ ...formData, zipCode: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      {formData.classification !== 'OBRA' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Status do Orçamento</label>
                          <select
                            className="w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium text-sm enabled:hover:border-gray-400"
                            value={formData.budgetStatus || 'Em Andamento'}
                            onChange={(e) => setFormData({ ...formData, budgetStatus: e.target.value as any })}
                          >
                            <option value="Em Andamento">Em Andamento</option>
                            <option value="Fechado">Fechado</option>
                          </select>
                        </div>
                      )}
                      <div className={(formData.classification as string) === 'OBRA' ? 'col-span-2' : ''}>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Status da Obra</label>
                        <select
                          className="w-full rounded-[6px] border border-gray-300 h-9 px-3 focus:ring-2 focus:ring-blue-500 outline-none bg-white font-medium text-sm enabled:hover:border-gray-400"
                          value={formData.obraStatus || 'Não Iniciado'}
                          onChange={(e) => setFormData({ ...formData, obraStatus: e.target.value as any })}
                        >
                          <option value="Não Iniciado">Não Iniciado</option>
                          <option value="Em andamento">Em andamento</option>
                          <option value="Concluída">Concluída</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Observações</label>
                      <textarea
                        placeholder="Informações adicionais..."
                        rows={2}
                        className="w-full rounded-lg border border-gray-300 p-2.5 focus:ring-2 focus:ring-blue-500 outline-none resize-none bg-white enabled:hover:border-gray-400"
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      ></textarea>
                    </div>
                  </div>
                )}
              </>
            )}

            </div>
          </div>

          {/* Rodapé. Em edição é o rodapé canônico do §25: indicador de pendência
              à esquerda, "Voltar" (não "Cancelar" — o que já foi salvo fica
              salvo) e o primário desabilitado quando não há o que gravar. */}
          <div className={mode === 'edit'
            ? 'flex items-center justify-end gap-2 border-t border-gray-100 pt-4 mt-6'
            : 'bg-gray-50 border-t border-gray-100 flex items-center shrink-0 px-12 py-8 justify-between'
          }>
            {/* Era "Sincronização ativa: 01/2025 (SP)" em toda criação — não há sincronização: é a
                base de preços do orçamento. Só faz sentido em Orçamento (crítica 2026-11-14, item 6). */}
            {mode !== 'edit' && (formData.classification as string) === 'ORCAMENTO' ? (
              <div className="flex items-center gap-2 text-xs text-gray-500 bg-white px-3 py-1.5 rounded-full border border-gray-200 shadow-sm">
                <Cloud className="w-3.5 h-3.5" />
                Base SINAPI {formData.referenceMonth} · {formData.state || 'Geral'}
              </div>
            ) : mode !== 'edit' ? <span /> : null}
            {mode === 'edit' && <SaveStatus dirty={dirty} savedAt={savedAt} className="mr-auto" />}
            <div className="flex items-center gap-2">
              {mode === 'edit' ? (
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="h-9 px-3.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-[6px] transition-colors"
                >
                  Voltar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="h-9 px-3.5 bg-white border border-gray-300 text-gray-800 rounded-[6px] text-[13px] font-medium hover:bg-gray-50 transition-all"
                >
                  Cancelar
                </button>
              )}
              <Button
                type="submit"
                disabled={isSubmitting || (mode === 'edit' && !dirty)}
                className={mode === 'edit'
                  ? 'disabled:opacity-60 disabled:cursor-not-allowed'
                  : 'h-9 px-3.5 rounded-[6px] text-[13px] disabled:opacity-60 disabled:cursor-not-allowed'}
              >
                {isSubmitting ? 'Salvando...' : mode === 'create'
                  ? (formData.classification === 'OBRA' ? 'Criar Obra' : formData.classification === 'PLANEJAMENTO' ? 'Criar Planejamento' : 'Criar Orçamento')
                  : 'Salvar Alterações'}
              </Button>
            </div>
          </div>
        </form>
      </div >
    </div >
  );
};

export default ProjectModal;