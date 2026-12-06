import React from 'react';
import { abrirArquivoAssinado, baixarArquivoAssinado, BUCKET_DOCUMENTOS } from '../lib/storageAssinado';
import { ImagemAssinada, VideoAssinado } from './ui/ImagemAssinada';
import { moverEntreAbas } from './ui/abasPeloTeclado';
import ActionIconButton from './ui/ActionIconButton';
import {
    ArrowLeft, FileText, Calendar, Shield, DollarSign,
    Layers, Plus, History, CheckCircle2, AlertCircle,
    MoreHorizontal, ArrowUpRight, TrendingUp, BarChart3,
    Edit3, PlusCircle, Clock,
    Camera, ExternalLink, HandCoins, CreditCard, X,
    Video, Image as ImageIcon, Send, FileDown,
    Package, Pencil, Settings, Search,
    ClipboardList, MapPin, Users, XCircle as XCircleIcon, Loader2, MoveHorizontal, PencilLine, CalendarClock,
    Scale, AlertTriangle, ListPlus
} from 'lucide-react';
import { ContractModal, ContractFormSection } from './ContractModal';
import {
    Contract, ContractItem, ContractAddendum,
    ContractMeasurement, ContractMeasurementItem, BudgetEntry, ProjectSettings,
    ContractUtilityBill, SinapiItem, CustomDatabase, SinapiType,
    ContractGuarantee, ContractPenalty, ContractRetentionLedger, ContractRetentionRelease, GuaranteeKind, PenaltyKind,
    ContractRiskAssessment, ContractLaborQuestionnaire, ContractPrecedentCondition, ContractDocumentRequirement,
    DocumentRequirementPhase, ContractAcceptance, ContractTechnicalResponsibility, ContractEvaluation,
    AcceptanceKind, ArtType, ContractSupplyMatrixItem, ContractInterface
} from '../types';
import { contractService, podeFaturarContratoComercial, type ParcelaDoContrato } from '../services/contractService';
import AlterarValorParcelaSheet, { descreverAlteracaoManual } from './contracts/AlterarValorParcelaSheet';
import AlterarVencimentoParcelaSheet, { descreverVencimentoManual } from './contracts/AlterarVencimentoParcelaSheet';
import CorrigirDivergenciaSheet from './contracts/CorrigirDivergenciaSheet';
import GerarParcelasSheet from './contracts/GerarParcelasSheet';
import { conferirParcelas, motivoContratoFechado } from '../utils/conferenciaParcelasContrato';
import { parcelaBaixada } from '../utils/contratoParcelaVariavel';
import { contractIndexService, IndexName } from '../services/contractIndexService';
import { contractGuaranteeService } from '../services/contractGuaranteeService';
import { contractPenaltyService } from '../services/contractPenaltyService';
import { contractRiskService } from '../services/contractRiskService';
import { contractLaborQuestionnaireService, LABOR_ALERT_THRESHOLD } from '../services/contractLaborQuestionnaireService';
import { contractAcceptanceService } from '../services/contractAcceptanceService';
import { contractTechnicalResponsibilityService } from '../services/contractTechnicalResponsibilityService';
import { contractEvaluationService } from '../services/contractEvaluationService';
import { contractSupplyMatrixService } from '../services/contractSupplyMatrixService';
import ContractGuaranteeModal from './ContractGuaranteeModal';
import ContractPenaltyModal from './ContractPenaltyModal';
import ContractRetentionReleaseModal from './ContractRetentionReleaseModal';
import ContractRiskModal from './ContractRiskModal';
import ContractLaborQuestionnaireModal from './ContractLaborQuestionnaireModal';
import ContractDocumentRequirementModal from './ContractDocumentRequirementModal';
import ContractAcceptanceModal from './ContractAcceptanceModal';
import ContractTechnicalResponsibilityModal from './ContractTechnicalResponsibilityModal';
import ContractEvaluationModal from './ContractEvaluationModal';
import ContractSupplyMatrixModal from './ContractSupplyMatrixModal';
import ContractInterfaceModal from './ContractInterfaceModal';
import { useConfirm } from './ui/confirm';
import MoverContratoOrganizacaoModal from './MoverContratoOrganizacaoModal';
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState, useResizableColumns } from './ui/TableUtils';
import { preencherComHtmlSanitizado } from './ui/HtmlSanitizado';

// Aba Itens do contrato — planilha de itens contratados (ui_ux_guia_unificado.md §2).
// "(C)" = contratado, "(O)" = orçado (WBS) — siglas ficam maiúsculas mesmo em
// sentence case, exceção do §6.2.
const ITEMS_COLUMNS: ColumnConfig[] = [
    { key: 'wbs', label: 'WBS / item', sortable: true },
    { key: 'description', label: 'Descrição', sortable: true },
    { key: 'unit', label: 'Unid.', sortable: true },
    { key: 'quantity', label: 'Qtd.', sortable: true },
    { key: 'unit_c', label: 'Unit. (C)', sortable: true },
    { key: 'unit_o', label: 'Unit. (O)', sortable: true },
    { key: 'total_c', label: 'Total (C)', sortable: true },
    { key: 'total_o', label: 'Total (O)', sortable: true },
    { key: 'saving', label: 'Economia', sortable: true },
    { key: 'actions', label: 'Ações', sortable: false },
];

// Alinhamento e realce de coluna da planilha de itens — o realce distingue o
// que é contratado (neutro) do que vem do orçamento (azul) e do saldo (verde).
const ITEM_COL_ALIGN: Record<string, string> = {
    unit: 'text-center', quantity: 'text-right', unit_c: 'text-right',
    unit_o: 'text-right', total_c: 'text-right', total_o: 'text-right', saving: 'text-right',
};
const ITEM_COL_TINT: Record<string, string> = {
    unit_o: 'text-blue-600 bg-blue-50/30',
    total_o: 'text-blue-600 bg-blue-50/30',
    saving: 'text-emerald-600 bg-emerald-50/30',
};

// Aba Financeiro — tabela "Lançamentos Financeiros" (ui_ux_guia_unificado.md §2).
const FINANCE_COLUMNS: ColumnConfig[] = [
    { key: 'date', label: 'Data', sortable: true },
    { key: 'description', label: 'Descrição', sortable: true },
    { key: 'source', label: 'Origem', sortable: true },
    { key: 'status', label: 'Status', sortable: true },
    { key: 'amount', label: 'Valor', sortable: true },
    // Alterar valor (19/10/2026) e vencimento (24/10/2026) da parcela — estrutural, não ordena (§2/§6.3).
    { key: 'actions', label: 'Ações', sortable: false },
];
const FINANCE_DATA_COLUMNS = FINANCE_COLUMNS.filter(c => c.key !== 'actions');
// Larguras iniciais da tabela de Parcelas (Financeiro › Parcelas). Descrição é o
// texto livre — o resto é vocabulário curto. Data e Valor levam a 2ª linha "Alterado
// manualmente" quando a parcela foi editada à mão; Ações tem dois botões.
const FINANCE_COL_WIDTHS: Record<string, number> = {
    date: 190, description: 440, source: 150, status: 140, amount: 190, actions: 110,
};

// Só as modalidades de OBRA/suprimentos. As de locação (seguro-fiança, cessão
// fiduciária, sem garantia) têm tela própria — Gerenciar Negociação › Garantias
// Locatícias — porque o ciclo de vida delas é outro (versionamento, art. 43,
// caução como passivo). `contractGuaranteeService.list` já filtra scope='OBRA'.
const GUARANTEE_KIND_LABELS: Partial<Record<GuaranteeKind, string>> = {
    RC_GERAL: 'RC Geral',
    RC_PROFISSIONAL: 'RC Profissional',
    SEGURO_GARANTIA: 'Seguro-Garantia',
    FIANCA: 'Fiança Bancária',
    CAUCAO: 'Caução',
    EQUIPAMENTOS: 'Equipamentos/Veículos',
    AMBIENTAL: 'Riscos Ambientais',
    GARANTIA_ADIANTAMENTO: 'Garantia de Adiantamento',
};

// Rótulos de penalidade/fase/recebimento/liberação vivem em lib/contractLabels
// desde 10/09/2026 — o Portal do Parceiro mostra as mesmas coisas e tem de
// dizer as mesmas palavras.
import {
    PENALTY_KIND_LABELS, PENALTY_STATUS_LABELS, PENALTY_STATUS_COLORS, DOC_PHASE_LABELS,
    ACCEPTANCE_KIND_LABELS, RETENTION_RELEASE_KIND_LABELS,
} from '../lib/contractLabels';
import { contractTemplateService, ContractTemplate as DBContractTemplate, renderTemplate, buildVariableMap } from '../services/contractTemplateService';
import { documentTemplateService, DocumentTemplate } from '../services/documentTemplateService';
import EmitDocumentModal from './EmitDocumentModal';
import ContractDocumentsTab from './contracts/ContractDocumentsTab';
import { contractDocumentVersionService } from '../services/contractDocumentVersionService';
import DocxTemplateManager from './DocxTemplateManager';
import { customDatabaseService } from '../services/customDatabaseService';
import { projectService } from '../services/projectService';
import { supabase } from '../lib/supabase';
import BudgetPickerModal from './BudgetPickerModal';
import ContractMeasurementModal from './ContractMeasurementModal';
import ContractAddendumModal from './ContractAddendumModal';
import UtilityBillModal from './UtilityBillModal';
import DatabasePickerModal from './DatabasePickerModal';
import { organizationService } from '../services/organizationService';
import { exportService } from '../services/exportService';
import { supplierService } from '../services/supplierService';
import { Organization } from '../types';
import Button from './ui/Button';
import { KpiCard } from './ui/KpiCard';
import { TabsBar } from './ui/TabsBar';
import StandardTable, { type StandardTableColumn } from './ui/StandardTable';

// ─── Avulso helpers ────────────────────────────────────────────────────────────
interface AvulsoItem { code: string; description: string; unit: string; quantity: number; unitPrice: number; }
const AVULSO_EMPTY: AvulsoItem = { code: '', description: '', unit: '', quantity: 1, unitPrice: 0 };
const toCurrencyDigits = (v: number) => String(Math.round(v * 100));
const fromCurrencyDigits = (d: string) => parseInt(d || '0', 10) / 100;
const displayCurrencyDigits = (d: string) => {
    const n = parseInt(d || '0', 10);
    return (n / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const DEFAULT_UNITS = ['kg', 'm', 'm²', 'm³', 'l', 'pç', 'un', 'bd', 'br', 'h', 'svç', 'vb'];
const UNITS_KEY = 'opura_units';
const loadUnits = (): string[] => { try { const s = localStorage.getItem(UNITS_KEY); return s ? JSON.parse(s) : [...DEFAULT_UNITS]; } catch { return [...DEFAULT_UNITS]; } };
const persistUnits = (u: string[]) => localStorage.setItem(UNITS_KEY, JSON.stringify(u));
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Abas do detalhe do contrato. A edição não tem aba própria: os campos vivem
 * dentro de "Resumo" (`ContractModal` em `variant="inline"`, sem `section`, o
 * que renderiza o formulário inteiro). Antes disso era um drawer que FECHAVA
 * esta tela para abrir (ver `AppRouter.tsx`, prop `onEdit`) — o `UI_PATTERNS.md`
 * §3 manda contrato ser página dedicada, não painel.
 */
type ContractDetailTab =
    | 'overview_resumo' | 'overview_execucao' | 'overview_riscos'
    | 'items' | 'addendums' | 'measurements' | 'financeiro'
    | 'penalties' | 'evaluation' | 'emissao';

/**
 * A antiga aba "Visão Geral" empilhava 17 blocos numa tela só — o usuário
 * apontou (2026-08-31) que estava confuso de ler. Os blocos foram repartidos em
 * três grupos, que viraram três abas no MESMO trilho de cima (a pedido dele;
 * o §19.2 sugeriria árvore lateral para 2 níveis, mas a escolha foi manter a
 * toolbar existente).
 */
type OverviewGroup = 'resumo' | 'execucao' | 'riscos';

const OVERVIEW_TAB_GROUPS: Record<string, OverviewGroup> = {
    overview_resumo: 'resumo',
    overview_execucao: 'execucao',
    overview_riscos: 'riscos',
};

/**
 * O formulário do contrato (`ContractModal` embutido) aparece em TRÊS abas, com
 * blocos disjuntos — nenhum campo é editável em dois lugares:
 *
 * - Resumo: identificação (com Tipo de Contrato e Natureza), escopo, partes,
 *   locação, obra e cronograma;
 * - Financeiro: Valores, Condições de Pagamento e Centro de Custo e Orçamento
 *   (movidos do Resumo a pedido do usuário em 2026-09-06, para o dinheiro do
 *   contrato viver ao lado dos lançamentos que ele gera);
 * - Emissão: status do contrato e upload do contrato assinado (GED).
 *
 * As duas instâncias salvam o contrato inteiro (o `formData` de cada uma nasce
 * do mesmo `contract`), então gravar de uma aba não zera campo da outra.
 */
const RESUMO_FORM_SECTIONS: ContractFormSection[] = [
    'identificacao', 'escopo', 'partes', 'locacao', 'obra', 'cronograma',
];
const FINANCEIRO_FORM_SECTIONS: ContractFormSection[] = [
    'valores', 'pagamento', 'centro_custo',
];
// Status do contrato e upload do contrato assinado (GED): editáveis na aba
// Emissão, ao lado do documento e da assinatura eletrônica — não no Resumo.
const EMISSAO_FORM_SECTIONS: ContractFormSection[] = ['status_documento'];

type FinanceSubTab = 'dados' | 'parcelas';
// Sub-abas de "Itens do Contrato" (19/10/2026): as matrizes ficavam abaixo dos
// itens e, com muitos itens, sumiam no fim da página.
// Plano: docs/planos/2026-10-19-contrato-itens-subabas-matrizes.md
type ItemsSubTab = 'itens' | 'fornecimento' | 'interfaces';
const ITEMS_SUB_TABS: ItemsSubTab[] = ['itens', 'fornecimento', 'interfaces'];

// Matriz de fornecimento (Anexo II) — quem fornece, transporta, guarda e instala cada item.
const SUPPLY_MATRIX_COLUMNS: StandardTableColumn[] = [
    { key: 'item', label: 'Item', sortable: true, width: 260 },
    { key: 'supplies', label: 'Fornece', sortable: true, width: 170 },
    { key: 'transports', label: 'Transporta', sortable: true, width: 170 },
    { key: 'stores', label: 'Guarda', sortable: true, width: 170 },
    { key: 'installs', label: 'Instala', sortable: true, width: 170 },
    { key: 'admissible_loss', label: 'Perda admissível', sortable: true, width: 160 },
];
// Matriz de interfaces (Anexo I) — eventos que dependem de mais de uma parte.
const INTERFACE_COLUMNS: StandardTableColumn[] = [
    { key: 'interface_event', label: 'Evento', sortable: true, width: 300 },
    { key: 'primary_responsible', label: 'Responsável principal', sortable: true, width: 200 },
    { key: 'support', label: 'Apoio', sortable: true, width: 180 },
    { key: 'deadline_trigger', label: 'Prazo / gatilho', sortable: true, width: 180 },
    { key: 'evidence', label: 'Evidência', sortable: true, width: 200 },
];

const OVERVIEW_TABS = [
    { id: 'overview_resumo', label: 'Resumo', icon: Layers },
    { id: 'overview_execucao', label: 'Execução & Entrega', icon: ClipboardList },
    { id: 'overview_riscos', label: 'Riscos & Conformidade', icon: Shield },
] as const;

interface ContractDetailViewProps {
    contractId: string;
    onBack: () => void;
    budget: BudgetEntry[];
    organizationId?: string;
    /**
     * @deprecated Não é mais chamada. A edição virou as abas `edit_*` desta
     * própria tela; no Suprimentos esta callback FECHAVA o detalhe para abrir o
     * drawer, que é justamente o que as abas eliminaram. Continua aceita para
     * não quebrar quem ainda a passa (`AppRouter`, `SalesModule`,
     * `ServiceContractsModule`, `ServicesCommercialModule`).
     */
    onEdit?: (contract: Contract) => void;
    /** Contrato nascido de um chamado de Pós-Obra & Garantia (2026-10-11): link de volta. */
    onOpenWarrantyClaim?: (id: string) => void;
}

const ContractDetailView: React.FC<ContractDetailViewProps> = ({ contractId, onBack, budget, organizationId: orgIdProp, onOpenWarrantyClaim }) => {
    const confirm = useConfirm();
    // Usado pelas abas Retenção de Garantia, Penalidades e Avaliação de Desempenho.
    const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    const [contract, setContract] = React.useState<Contract | null>(null);
    const [items, setItems] = React.useState<ContractItem[]>([]);
    const [addendums, setAddendums] = React.useState<ContractAddendum[]>([]);
    const [measurements, setMeasurements] = React.useState<ContractMeasurement[]>([]);
    const [activeBudget, setActiveBudget] = React.useState<BudgetEntry[]>(budget || []);
    const [projectBudget, setProjectBudget] = React.useState<BudgetEntry[]>([]);
    const [utilityBills, setUtilityBills] = React.useState<ContractUtilityBill[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [activeTab, setActiveTab] = React.useState<ContractDetailTab>('overview_resumo');
    // Ponto de encaixe do "Salvar alterações" do formulário embutido do Resumo na
    // barra de ações (§5.3) — pedido de 17/10/2026, ver ContractModal `barraDeAcoes`.
    const [barraResumo, setBarraResumo] = React.useState<HTMLDivElement | null>(null);
    // Idem na aba Financeiro › Dados Gerais (pedido de 17/10/2026: cards como no Resumo).
    const [barraFinanceiro, setBarraFinanceiro] = React.useState<HTMLDivElement | null>(null);
    const [isBudgetPickerOpen, setIsBudgetPickerOpen] = React.useState(false);
    const [avulsoModalConfig, setAvulsoModalConfig] = React.useState<{ open: boolean; editingId: string | null; initial: AvulsoItem | null }>({ open: false, editingId: null, initial: null });
    const [isMeasurementModalOpen, setIsMeasurementModalOpen] = React.useState(false);
    const [editingMeasurement, setEditingMeasurement] = React.useState<ContractMeasurement | null>(null);
    const [editingMeasurementItems, setEditingMeasurementItems] = React.useState<ContractMeasurementItem[]>([]);
    const [isAddendumModalOpen, setIsAddendumModalOpen] = React.useState(false);
    const [isUtilityBillModalOpen, setIsUtilityBillModalOpen] = React.useState(false);
    const [editingUtilityBill, setEditingUtilityBill] = React.useState<ContractUtilityBill | null>(null);
    const [organization, setOrganization] = React.useState<Organization | null>(null);
    const [moverOrgAberto, setMoverOrgAberto] = React.useState(false);
    const [projectSettings, setProjectSettings] = React.useState<ProjectSettings | null>(null);
    const [exporting, setExporting] = React.useState(false);
    const [syncingFinance, setSyncingFinance] = React.useState(false);
    const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const [contractTemplates, setContractTemplates] = React.useState<DBContractTemplate[]>([]);
    const [docxTemplates, setDocxTemplates] = React.useState<DocumentTemplate[]>([]);
    const [emitModalOpen, setEmitModalOpen] = React.useState(false);
    // Remonta o painel de documentos da aba Emissão quando uma versão nasce
    // fora dele ("Gerar pelo modelo" e o PDF do sistema gravam a versão).
    const [docsReloadKey, setDocsReloadKey] = React.useState(0);
    const [docxManagerOpen, setDocxManagerOpen] = React.useState(false);
    const [templatePdfModal, setTemplatePdfModal] = React.useState(false);
    const [generatingTemplatePdf, setGeneratingTemplatePdf] = React.useState(false);
    const [reajusteModal, setReajusteModal] = React.useState(false);
    const [reajusteBase, setReajusteBase] = React.useState('');
    const [reajusteAtual, setReajusteAtual] = React.useState('');
    const [reajusteNotes, setReajusteNotes] = React.useState('');
    const [applyingReajuste, setApplyingReajuste] = React.useState(false);
    const [reajusteSuggestion, setReajusteSuggestion] = React.useState<{ base: number; atual: number; baseMonth: string; atualMonth: string } | null>(null);
    const [counterpartyName, setCounterpartyName] = React.useState<string | null>(null);
    const [rejectModal, setRejectModal] = React.useState<{ measurementId: string } | null>(null);
    const [rejectReason, setRejectReason] = React.useState('');
    const [measurementActionBusy, setMeasurementActionBusy] = React.useState<string | null>(null);
    const [financialEntries, setFinancialEntries] = React.useState<ParcelaDoContrato[]>([]);
    const [loadingFinancialEntries, setLoadingFinancialEntries] = React.useState(false);
    // Parcela aberta no painel "Alterar valor da parcela".
    const [parcelaEmEdicao, setParcelaEmEdicao] = React.useState<ParcelaDoContrato | null>(null);
    const [vencimentoEmEdicao, setVencimentoEmEdicao] = React.useState<ParcelaDoContrato | null>(null);
    // Financeiro › Parcelas: corrigir divergência / gerar parcelas (26/10/2026).
    const [corrigindoDivergencia, setCorrigindoDivergencia] = React.useState(false);
    const [gerandoParcelas, setGerandoParcelas] = React.useState(false);
    const financeColumns = useTableColumns(FINANCE_COLUMNS, 'contractFinanceEntriesColumns');
    // §6.1 — largura arrastável pelo divisor do cabeçalho + auto-ajuste sob comando.
    const financeWidths = useResizableColumns(FINANCE_COL_WIDTHS, 'contractFinanceEntriesColWidths');
    // §3 — busca persistida (nunca useState simples para termo de busca)
    const [financeSearch, setFinanceSearch] = usePersistedState<string>('contractFinance:search', '');
    // Sub-abas da aba Financeiro: condições do contrato × parcelas lançadas.
    const [financeSubTabSalva, setFinanceSubTab] = usePersistedState<FinanceSubTab>('contractFinance:subTab', 'dados');
    // Valor persistido fora do vocabulário cai em "Dados Gerais" — senão a aba abriria vazia.
    const financeSubTab: FinanceSubTab = financeSubTabSalva === 'parcelas' ? 'parcelas' : 'dados';
    const itemsColumns = useTableColumns(ITEMS_COLUMNS, 'contractItemsColumns');
    // Sub-aba de "Itens do Contrato". Valor persistido fora do vocabulário cai em "Itens".
    const [itemsSubTabSalva, setItemsSubTab] = usePersistedState<ItemsSubTab>('contractItems:subTab', 'itens');
    const itemsSubTab: ItemsSubTab = ITEMS_SUB_TABS.includes(itemsSubTabSalva) ? itemsSubTabSalva : 'itens';
    // §3 — busca persistida (nunca useState simples para termo de busca)
    const [itemsSearch, setItemsSearch] = usePersistedState<string>('contractItems:search', '');

    // Fase 5 — Seguros/Garantias, Penalidades e Retenção faseada (PLANO_MODULO_CONTRATOS_GAPS.md)
    const [guarantees, setGuarantees] = React.useState<ContractGuarantee[]>([]);
    const [penalties, setPenalties] = React.useState<ContractPenalty[]>([]);
    const [retentionLedger, setRetentionLedger] = React.useState<ContractRetentionLedger | null>(null);
    const [retentionReleases, setRetentionReleases] = React.useState<ContractRetentionRelease[]>([]);
    const [guaranteeModal, setGuaranteeModal] = React.useState<{ open: boolean; editing: ContractGuarantee | null }>({ open: false, editing: null });
    const [penaltyModal, setPenaltyModal] = React.useState(false);
    const [releaseModal, setReleaseModal] = React.useState(false);
    const [fase5Busy, setFase5Busy] = React.useState(false);

    // Fase 6 — Governança da Contratação (PLANO_MODULO_CONTRATOS_GAPS.md)
    const [riskAssessment, setRiskAssessment] = React.useState<ContractRiskAssessment | null>(null);
    const [laborQuestionnaire, setLaborQuestionnaire] = React.useState<ContractLaborQuestionnaire | null>(null);
    const [precedentConditions, setPrecedentConditions] = React.useState<ContractPrecedentCondition[]>([]);
    const [documentRequirements, setDocumentRequirements] = React.useState<ContractDocumentRequirement[]>([]);
    const [riskModal, setRiskModal] = React.useState(false);
    const [laborModal, setLaborModal] = React.useState(false);
    const [docReqModal, setDocReqModal] = React.useState<{ open: boolean; editing: ContractDocumentRequirement | null }>({ open: false, editing: null });
    const [fase6Busy, setFase6Busy] = React.useState(false);

    // Fase 7 — Ciclo de Vida & Encerramento (PLANO_MODULO_CONTRATOS_GAPS.md)
    const [acceptances, setAcceptances] = React.useState<ContractAcceptance[]>([]);
    const [technicalResponsibilities, setTechnicalResponsibilities] = React.useState<ContractTechnicalResponsibility[]>([]);
    const [evaluations, setEvaluations] = React.useState<ContractEvaluation[]>([]);
    const [acceptanceModal, setAcceptanceModal] = React.useState<{ open: boolean; kind: AcceptanceKind }>({ open: false, kind: 'PROVISORIO' });
    const [technicalModal, setTechnicalModal] = React.useState<{ open: boolean; editing: ContractTechnicalResponsibility | null }>({ open: false, editing: null });
    const [evaluationModal, setEvaluationModal] = React.useState(false);

    // Fase 8 — Detalhamento Técnico & SST (PLANO_MODULO_CONTRATOS_GAPS.md)
    const [supplyMatrixItems, setSupplyMatrixItems] = React.useState<ContractSupplyMatrixItem[]>([]);
    const [contractInterfaces, setContractInterfaces] = React.useState<ContractInterface[]>([]);
    const [supplyMatrixModal, setSupplyMatrixModal] = React.useState<{ open: boolean; editing: ContractSupplyMatrixItem | null }>({ open: false, editing: null });
    const [interfaceModal, setInterfaceModal] = React.useState<{ open: boolean; editing: ContractInterface | null }>({ open: false, editing: null });

    // Um timer só: cada aviso novo reinicia a contagem — antes o timer de um
    // aviso anterior derrubava o novo antes da hora.
    const notificationTimer = React.useRef<number | undefined>(undefined);
    // Bucket `documents` é privado: abrir = URL assinada, aba aberta no clique.
    const abrirDocumento = (valor?: string | null) => {
        abrirArquivoAssinado(BUCKET_DOCUMENTOS, valor)
            .catch(err => notify(err instanceof Error ? err.message : 'Não foi possível abrir o arquivo.', 'error'));
    };

    const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
        setNotification({ message, type });
        window.clearTimeout(notificationTimer.current);
        notificationTimer.current = window.setTimeout(() => setNotification(null), 4500);
    };
    React.useEffect(() => () => window.clearTimeout(notificationTimer.current), []);

    React.useEffect(() => {
        let cancelled = false;
        const run = async () => {
            await loadContractData();
        };
        run();
        return () => { cancelled = true; };
    }, [contractId]);

    const { totalBudgeted, totalContracted, hasDivergence } = React.useMemo(() => {
        let budgeted = 0;
        let contracted = 0;
        items.forEach(item => {
            contracted += item.total_price;
            const bItem = activeBudget.find(b => b.id === item.budget_item_id);
            budgeted += bItem ? (bItem.sinapiItem.price * item.quantity) : item.total_price;
        });

        // Divergence between items sum and budget sum OR between contract header and budget sum
        // ONLY trigger if there are items to prevent zeroing empty contracts
        const div = items.length > 0 && (Math.abs(budgeted - (contract?.original_value || 0)) > 0.01 || Math.abs(budgeted - contracted) > 0.01);

        return { totalBudgeted: budgeted, totalContracted: contracted, hasDivergence: div };
    }, [items, activeBudget, contract]);

    // Item do ORÇAMENTO = aponta para uma linha do orçamento da obra; todo o resto
    // é AVULSO — mesma regra de Suprimentos › Pedidos (SupplyChainOrderForm). O
    // avulso grava 'AVULSO' ou o próprio código em `budget_item_id`. Sem orçamento
    // carregado não dá para cruzar, e só a marca explícita conta como avulso.
    const ehAvulso = React.useCallback((item: ContractItem) => {
        if (!item.budget_item_id || item.budget_item_id === 'AVULSO') return true;
        return activeBudget.length > 0 && !activeBudget.some(b => b.id === item.budget_item_id);
    }, [activeBudget]);
    const itensDoOrcamento = React.useMemo(() => items.filter(i => !ehAvulso(i)), [items, ehAvulso]);
    const itensAvulsos = React.useMemo(() => items.filter(ehAvulso), [items, ehAvulso]);
    const abrirAvulso = (item: ContractItem | null) => setAvulsoModalConfig(item ? {
        open: true,
        editingId: item.id,
        initial: { code: item.budget_item_id === 'AVULSO' ? '' : (item.budget_item_id || ''), description: item.description, unit: item.unit, quantity: item.quantity, unitPrice: item.unit_price },
    } : { open: true, editingId: null, initial: null });

    // §6.3 — a planilha de itens ordena por qualquer coluna de valor único,
    // inclusive as derivadas do orçamento (Unit./Total (O), Economia).
    const sortedItems = React.useMemo(() => {
        const unitBudgeted = (item: ContractItem) =>
            activeBudget.find(b => b.id === item.budget_item_id)?.sinapiItem.price ?? null;

        const value = (item: ContractItem, col: string): string | number | null => {
            const uo = unitBudgeted(item);
            switch (col) {
                case 'wbs': return (!item.budget_item_id || item.budget_item_id === 'AVULSO') ? 'Avulso' : item.budget_item_id;
                case 'description': return item.description || '';
                case 'unit': return item.unit || '';
                case 'quantity': return item.quantity;
                case 'unit_c': return item.unit_price;
                case 'total_c': return item.total_price;
                case 'unit_o': return uo;
                case 'total_o': return uo === null ? null : uo * item.quantity;
                case 'saving': return uo === null ? null : (uo - item.unit_price) * item.quantity;
                default: return null;
            }
        };

        const termo = itemsSearch.trim().toLowerCase();
        const base = termo
            ? itensDoOrcamento.filter(i =>
                (i.description || '').toLowerCase().includes(termo) ||
                (i.budget_item_id || '').toLowerCase().includes(termo) ||
                (i.unit || '').toLowerCase().includes(termo))
            : itensDoOrcamento;

        const col = itemsColumns.sortColumn;
        if (!col) return base;
        const dir = itemsColumns.sortDirection === 'asc' ? 1 : -1;
        return [...base].sort((a, b) => {
            const va = value(a, col);
            const vb = value(b, col);
            // Itens sem vínculo com o orçamento (—) vão sempre para o fim, em
            // qualquer direção — ordenar "vazio" junto com número mente sobre o dado.
            if (va === null && vb === null) return 0;
            if (va === null) return 1;
            if (vb === null) return -1;
            if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
            return String(va).localeCompare(String(vb)) * dir;
        });
    }, [itensDoOrcamento, activeBudget, itemsSearch, itemsColumns.sortColumn, itemsColumns.sortDirection]);

    const vi = itemsColumns.visibleColumns;

    const budgetDifferences = React.useMemo(() => {
        if (!contract || !contract.budget_snapshot || projectBudget.length === 0) return [];
        
        const diffs: {
            code: string;
            description: string;
            unit: string;
            snapshotQty: number;
            snapshotPrice: number;
            currentQty: number;
            currentPrice: number;
            type: 'quantity_changed' | 'price_changed' | 'removed' | 'added';
        }[] = [];

        const snapMap = new Map<string, BudgetEntry>();
        activeBudget.forEach(item => {
            const key = item.sinapiItem?.code || item.id || '';
            if (key) snapMap.set(key, item);
        });

        const currentMap = new Map<string, BudgetEntry>();
        projectBudget.forEach(item => {
            const key = item.sinapiItem?.code || item.id || '';
            if (key) currentMap.set(key, item);
        });

        // Verifica itens do snapshot
        activeBudget.forEach(item => {
            const key = item.sinapiItem?.code || item.id || '';
            const currentItem = currentMap.get(key);

            if (!currentItem) {
                diffs.push({
                    code: item.sinapiItem?.code || '',
                    description: item.sinapiItem?.description || 'Item sem descrição',
                    unit: item.sinapiItem?.unit || 'UN',
                    snapshotQty: item.quantity,
                    snapshotPrice: item.sinapiItem?.price || 0,
                    currentQty: 0,
                    currentPrice: 0,
                    type: 'removed'
                });
            } else {
                const qtyDiff = Math.abs(item.quantity - currentItem.quantity) > 0.001;
                const priceDiff = Math.abs((item.sinapiItem?.price || 0) - (currentItem.sinapiItem?.price || 0)) > 0.001;

                if (qtyDiff || priceDiff) {
                    diffs.push({
                        code: item.sinapiItem?.code || '',
                        description: item.sinapiItem?.description || '',
                        unit: item.sinapiItem?.unit || '',
                        snapshotQty: item.quantity,
                        snapshotPrice: item.sinapiItem?.price || 0,
                        currentQty: currentItem.quantity,
                        currentPrice: currentItem.sinapiItem?.price || 0,
                        type: qtyDiff ? 'quantity_changed' : 'price_changed'
                    });
                }
            }
        });

        // Verifica itens adicionados no atual
        projectBudget.forEach(item => {
            const key = item.sinapiItem?.code || item.id || '';
            if (!snapMap.has(key)) {
                diffs.push({
                    code: item.sinapiItem?.code || '',
                    description: item.sinapiItem?.description || '',
                    unit: item.sinapiItem?.unit || '',
                    snapshotQty: 0,
                    snapshotPrice: 0,
                    currentQty: item.quantity,
                    currentPrice: item.sinapiItem?.price || 0,
                    type: 'added'
                });
            }
        });

        return diffs;
    }, [activeBudget, projectBudget, contract]);

    const loadContractData = async () => {
        try {
            setLoading(true);
            const [c, i, a, m, u, g, pen, ledger, releases, risk, labor, precedent, docReqs, acc, tech, evals, supplyItems, ifaces] = await Promise.all([
                contractService.getContractById(contractId),
                contractService.listContractItems(contractId),
                contractService.listAddendums(contractId),
                contractService.listMeasurements(contractId),
                contractService.listUtilityBills(contractId),
                contractGuaranteeService.list(contractId),
                contractPenaltyService.list(contractId),
                contractService.getRetentionLedger(contractId),
                contractService.listRetentionReleases(contractId),
                contractRiskService.get(contractId),
                contractLaborQuestionnaireService.get(contractId),
                contractService.listPrecedentConditions(contractId),
                contractService.listDocumentRequirements(contractId),
                contractAcceptanceService.list(contractId),
                contractTechnicalResponsibilityService.list(contractId),
                contractEvaluationService.list(contractId),
                contractSupplyMatrixService.listItems(contractId),
                contractSupplyMatrixService.listInterfaces(contractId)
            ]);
            setContract(c);
            setItems(i);
            setAddendums(a);
            setMeasurements(m);
            setUtilityBills(u);
            setGuarantees(g);
            setPenalties(pen);
            setRetentionLedger(ledger);
            setRetentionReleases(releases);
            setRiskAssessment(risk);
            setLaborQuestionnaire(labor);
            setPrecedentConditions(precedent);
            setDocumentRequirements(docReqs);
            setAcceptances(acc);
            setTechnicalResponsibilities(tech);
            setEvaluations(evals);
            setSupplyMatrixItems(supplyItems);
            setContractInterfaces(ifaces);

            if (c) {
                setLoadingFinancialEntries(true);
                contractService.listFinancialEntries(c)
                    .then(setFinancialEntries)
                    .catch(err => console.error('Erro ao carregar lançamentos financeiros:', err))
                    .finally(() => setLoadingFinancialEntries(false));
            }

            // 0. Load counterparty name (client for OUTGOING, supplier for INCOMING)
            if ((c as any).direction === 'OUTGOING' && (c as any).client_id) {
                import('../services/serviceClientService').then(({ serviceClientService }) => {
                    serviceClientService.getById((c as any).client_id).then(cl => { if (cl) setCounterpartyName(cl.name); }).catch(() => {});
                });
            } else if (c?.supplier_id) {
                supplierService.getById(c.supplier_id).then(s => { if (s) setCounterpartyName(s.name); }).catch(() => {});
            }

            // 1. Try to load project settings if obra is linked
            const sourceProjectId = c?.budget_id || c?.project_id;
            let projectBudgetLoaded = false;
            if (sourceProjectId) {
                try {
                    const projectData = await projectService.loadProject(sourceProjectId);
                    if (projectData) {
                        setProjectSettings({
                            ...projectData.settings,
                            id: projectData.id,
                            name: projectData.name,
                            organizationId: projectData.organization_id || projectData.settings?.organizationId
                        });

                        // Always load budget from linked project
                        if (projectData.budget && projectData.budget.length > 0) {
                            setProjectBudget(projectData.budget);
                            projectBudgetLoaded = true;
                            // Refresh snapshot in background only if not already present
                            if (!c?.budget_snapshot) {
                                void supabase.from('contracts')
                                    .update({ budget_snapshot: projectData.budget })
                                    .eq('id', contractId)
                                    .then(() => {});
                            }
                        }
                    }
                } catch (err) {
                    console.error("Erro ao carregar dados do projeto:", err);
                }
            }
            // Definição do activeBudget de comparação do contrato:
            // prioritariamente o snapshot congelado do contrato, senão o do projeto como fallback.
            const snap = (c as any)?.budget_snapshot;
            if (Array.isArray(snap) && snap.length > 0) {
                setActiveBudget(snap);
            } else if (projectBudgetLoaded) {
                // Se não tem snapshot ainda, o activeBudget recebe o orçamento carregado da obra
                const { data: proj } = await supabase.from('projects').select('budget').eq('id', sourceProjectId).single();
                if (proj?.budget) {
                    setActiveBudget(proj.budget);
                }
            }

            // 2. Always try to load organization if contract has it (or orgIdProp as fallback)
            const resolvedOrgId = c?.organization_id || orgIdProp;
            if (resolvedOrgId) {
                try {
                    const orgs = await organizationService.listOrganizations();
                    const org = orgs.find((o) => o.id === resolvedOrgId);
                    if (org) setOrganization(org);
                    // Carrega templates de contrato para geração de PDF
                    contractTemplateService.list(resolvedOrgId).then(ts => setContractTemplates(ts)).catch(() => {});
                    // Carrega modelos de documento (.docx) para emissão por modelo
                    documentTemplateService.list(resolvedOrgId)
                        .then(ts => setDocxTemplates(ts))
                        .catch(err => console.error('[docxTemplates] erro ao carregar:', err));
                } catch (err) {
                    console.error("Erro ao carregar organização:", err);
                }
            }
        } catch (error) {
            console.error("Erro ao carregar dados do contrato:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleApproveAddendum = async (id: string) => {
        const ok = await confirm({
            title: 'Aprovar aditivo?',
            message: 'Isso alterará permanentemente o valor/prazo do contrato.',
            variant: 'warning',
            confirmLabel: 'Aprovar',
        });
        if (!ok) return;
        try {
            await contractService.approveAddendum(id, 'Admin');
            await loadContractData();
            notify("Aditivo aprovado com sucesso!", "success");
        } catch (error) {
            console.error("Erro ao aprovar aditivo:", error);
            notify("Erro ao aprovar aditivo.", "error");
        }
    };

    const handleExportReport = async () => {
        if (!contract || !projectSettings || !organization) {
            notify("Dados insuficientes para gerar o relatório.", "error");
            return;
        }

        try {
            setExporting(true);

            // 1. Fetch items for ALL measurements
            // This is needed because the photo annex needs the item descriptions and quantities
            const measurementsWithItems = await Promise.all(
                measurements.map(async (m) => {
                    const mItems = await contractService.getMeasurementItems(m.id);
                    // Map items with descriptions from the contract items list
                    const enrichedItems = mItems.map(mi => {
                        const contractItem = items.find(ci => ci.id === mi.contract_item_id);
                        return {
                            ...mi,
                            contract_item_description: contractItem?.description || 'Item não identificado'
                        };
                    });
                    return { ...m, items: enrichedItems };
                })
            );

            await exportService.generateContractFinancialReportPDF(
                contract,
                items,
                measurementsWithItems,
                addendums,
                organization,
                projectSettings
            );
        } catch (error: unknown) {
            console.error("Erro ao exportar relatório:", error);
            notify(`Erro ao gerar PDF: ${error instanceof Error ? error.message : 'Erro desconhecido'}`, "error");
        } finally {
            setExporting(false);
        }
    };

    const handleEditMeasurement = async (measurement: ContractMeasurement) => {
        try {
            const mItems = await contractService.getMeasurementItems(measurement.id);
            setEditingMeasurement(measurement);
            setEditingMeasurementItems(mItems);
            setIsMeasurementModalOpen(true);
        } catch (error) {
            console.error("Erro ao carregar itens da medição:", error);
            notify("Erro ao carregar detalhes da medição.", "error");
        }
    };

    const handleSubmitMeasurementForReview = async (id: string) => {
        setMeasurementActionBusy(id);
        try {
            const updated = await contractService.submitMeasurementForReview(id);
            setMeasurements(prev => prev.map(m => m.id === id ? updated : m));
            notify('Medição enviada para conferência.', 'success');
        } catch (e) {
            notify(`Erro: ${e instanceof Error ? e.message : 'Tente novamente.'}`, 'error');
        } finally {
            setMeasurementActionBusy(null);
        }
    };

    const handleApproveMeasurement = async (id: string) => {
        setMeasurementActionBusy(id);
        try {
            const updated = await contractService.approveMeasurement(id, 'Usuário');
            setMeasurements(prev => prev.map(m => m.id === id ? updated : m));
            notify('Medição aprovada! Lançamento financeiro gerado.', 'success');
        } catch (e) {
            notify(`Erro: ${e instanceof Error ? e.message : 'Tente novamente.'}`, 'error');
        } finally {
            setMeasurementActionBusy(null);
        }
    };

    const handleRejectMeasurement = async () => {
        if (!rejectModal) return;
        if (!rejectReason.trim()) { notify('Informe o motivo da rejeição.', 'error'); return; }
        setMeasurementActionBusy(rejectModal.measurementId);
        try {
            const updated = await contractService.rejectMeasurement(rejectModal.measurementId, rejectReason.trim());
            setMeasurements(prev => prev.map(m => m.id === rejectModal.measurementId ? updated : m));
            notify('Medição devolvida para correção.', 'info');
            setRejectModal(null);
            setRejectReason('');
        } catch (e) {
            notify(`Erro: ${e instanceof Error ? e.message : 'Tente novamente.'}`, 'error');
        } finally {
            setMeasurementActionBusy(null);
        }
    };

    const [selectedHistoryItem, setSelectedHistoryItem] = React.useState<ContractItem | null>(null);
    const [itemHistory, setItemHistory] = React.useState<{ measurement: ContractMeasurement, item: ContractMeasurementItem }[]>([]);

    const handleViewItemHistory = async (item: ContractItem) => {
        if (!contract) return;
        try {
            setLoading(true);
            const allMeasurements = await contractService.listMeasurements(contract.id);
            const allItems = await Promise.all(
                allMeasurements.map(m => contractService.getMeasurementItems(m.id))
            );
            const history: { measurement: ContractMeasurement, item: ContractMeasurementItem }[] = [];
            allMeasurements.forEach((m, i) => {
                const matching = allItems[i].find(mi => mi.contract_item_id === item.id);
                if (matching) history.push({ measurement: m, item: matching });
            });
            setItemHistory(history.sort((a, b) => new Date(b.measurement.measurement_date).getTime() - new Date(a.measurement.measurement_date).getTime()));
            setSelectedHistoryItem(item);
        } catch (error) {
            console.error("Erro ao carregar histórico do item:", error);
            notify("Erro ao carregar histórico.", "error"); // §13 — toast, não alert() nativo
        } finally {
            setLoading(false);
        }
    };

    const handleAdjustToBudget = async () => {
        if (!contract) return;

        if (items.length === 0) {
            notify("Não é possível ajustar o contrato sem itens. Por favor, importe os itens do orçamento primeiro.", "error");
            return;
        }

        if (!activeBudget.length) return;

        let totalBudgeted = 0;
        items.forEach(item => {
            const bItem = activeBudget.find(b => b.id === item.budget_item_id);
            totalBudgeted += bItem ? (bItem.sinapiItem.price * item.quantity) : item.total_price;
        });

        const ok = await confirm({
            title: 'Ajustar itens pelo orçamento?',
            message: `Todos os itens do contrato voltam aos valores originais do orçamento (WBS). Novo total do contrato: R$ ${totalBudgeted.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.`,
            variant: 'warning',
            confirmLabel: 'Ajustar',
        });
        if (!ok) return;
        try {
            setLoading(true);

            const updatePromises = items.map(item => {
                const bItem = activeBudget.find(b => b.id === item.budget_item_id);
                if (!bItem) return Promise.resolve();
                const newPrice = bItem.sinapiItem.price;
                const newTotal = newPrice * item.quantity;
                return contractService.updateContractItem(item.id, {
                    unit_price: newPrice,
                    total_price: newTotal
                });
            });

            await Promise.all(updatePromises);

            await contractService.updateContract(contract.id, {
                original_value: totalBudgeted,
                current_value: totalBudgeted
            });

            await loadContractData();
            notify("Contrato ajustado com sucesso pelo orçamento!", "success");
        } catch (error) {
            console.error("Erro ao ajustar contrato:", error);
            notify("Erro ao ajustar contrato.", "error");
        } finally {
            setLoading(false);
        }
    };

    // §14 — useConfirm() global, não o modal local askConfirm/pendingConfirm.
    // §22 — remove do array local em vez de recarregar o contrato inteiro; os
    // totais da aba (orçado/contratado/economia) derivam de `items`, e
    // `deleteContractItem` é um DELETE puro, sem trigger que recalcule o contrato.
    /**
     * Matrizes de fornecimento e interfaces (sub-abas de Itens do Contrato): salvar
     * no modal relê SÓ as duas matrizes (§22) — antes recarregava o contrato inteiro.
     */
    const recarregarMatrizes = async () => {
        if (!contractId) return;
        try {
            const [itens, interfaces] = await Promise.all([
                contractSupplyMatrixService.listItems(contractId),
                contractSupplyMatrixService.listInterfaces(contractId),
            ]);
            setSupplyMatrixItems(itens);
            setContractInterfaces(interfaces);
        } catch (err) {
            console.error('Erro ao recarregar as matrizes do contrato:', err);
        }
    };

    const handleDeleteSupplyMatrixItem = async (row: ContractSupplyMatrixItem) => {
        const ok = await confirm({ title: 'Excluir item da matriz?', message: row.item, variant: 'danger', confirmLabel: 'Excluir' });
        if (!ok) return;
        try {
            await contractSupplyMatrixService.removeItem(row.id);
            setSupplyMatrixItems(prev => prev.filter(i => i.id !== row.id));
            notify('Item excluído da matriz de fornecimento.', 'success');
        } catch (err) {
            notify(err instanceof Error && err.message ? err.message : 'Não foi possível excluir o item.', 'error');
        }
    };

    const handleDeleteInterface = async (row: ContractInterface) => {
        const ok = await confirm({ title: 'Excluir interface?', message: row.interface_event, variant: 'danger', confirmLabel: 'Excluir' });
        if (!ok) return;
        try {
            await contractSupplyMatrixService.removeInterface(row.id);
            setContractInterfaces(prev => prev.filter(i => i.id !== row.id));
            notify('Interface excluída.', 'success');
        } catch (err) {
            notify(err instanceof Error && err.message ? err.message : 'Não foi possível excluir a interface.', 'error');
        }
    };

    const handleDeleteItem = async (itemId: string) => {
        const ok = await confirm({
            title: 'Remover item do contrato?',
            message: 'Esta ação afetará o saldo contratual e não pode ser desfeita.',
            variant: 'danger',
            confirmLabel: 'Remover',
        });
        if (!ok) return;
        try {
            await contractService.deleteContractItem(itemId);
            setItems(prev => prev.filter(i => i.id !== itemId));
            notify("Item removido com sucesso!", "success");
        } catch (error) {
            console.error("Erro ao remover item do contrato:", error);
            notify("Erro ao remover item. Tente novamente.", "error");
        }
    };

    const handleSelectBudgetItem = async (budgetItems: BudgetEntry[]) => {
        if (!contract || budgetItems.length === 0) return;

        try {
            await Promise.all(budgetItems.map(budgetItem =>
                contractService.addContractItem({
                    contract_id: contractId,
                    budget_item_id: budgetItem.id || budgetItem.sinapiItem?.code || 'WBS',
                    description: budgetItem.sinapiItem?.description || 'Item sem descrição',
                    unit: budgetItem.sinapiItem?.unit || 'UNID',
                    quantity: budgetItem.quantity || 1,
                    unit_price: budgetItem.sinapiItem?.price || 0,
                    total_price: (budgetItem.quantity || 1) * (budgetItem.sinapiItem?.price || 0)
                })
            ));

            const updatedItems = await contractService.listContractItems(contractId);
            setItems(updatedItems);
            setIsBudgetPickerOpen(false);
            if (budgetItems.length > 1) notify(`${budgetItems.length} itens importados com sucesso!`, 'success');
        } catch (error) {
            console.error("Erro ao importar item do orçamento:", error);
            notify("Erro ao importar item. Tente novamente.", "error");
        }
    };

    const handleConfirmAvulso = async (item: AvulsoItem, editingId: string | null) => {
        if (!contract) return;
        try {
            if (editingId !== null) {
                // Pelo id: a busca antiga pela POSIÇÃO entre os `budget_item_id =
                // 'AVULSO'` não achava o avulso gravado com código (ele guarda o código).
                const target = items.find(i => i.id === editingId);
                if (target) {
                    await contractService.updateContractItem(target.id, {
                        description: item.description,
                        unit: item.unit,
                        quantity: item.quantity,
                        unit_price: item.unitPrice,
                        total_price: item.quantity * item.unitPrice,
                        budget_item_id: item.code || 'AVULSO',
                    });
                }
            } else {
                await contractService.addContractItem({
                    contract_id: contractId,
                    budget_item_id: item.code || 'AVULSO',
                    description: item.description,
                    unit: item.unit,
                    quantity: item.quantity,
                    unit_price: item.unitPrice,
                    total_price: item.quantity * item.unitPrice,
                });
            }
            const updatedItems = await contractService.listContractItems(contractId);
            setItems(updatedItems);
            setAvulsoModalConfig({ open: false, editingId: null, initial: null });
            notify('Item avulso salvo com sucesso!', 'success');
        } catch (error) {
            console.error('Erro ao salvar item avulso:', error);
            notify('Erro ao salvar item avulso.', 'error');
        }
    };

    /** Por que "Aplicar reajuste" não pode rodar. `null` = pode. */
    const motivoSemReajuste = !contract ? null
        : !contract.reajuste_index || contract.reajuste_index === 'Sem Reajuste'
            ? 'Contrato sem índice de reajuste — escolha o índice no formulário abaixo.'
            : !['Ativo', 'Assinado'].includes(contract.status)
                ? `Só contrato Ativo ou Assinado pode ser reajustado (este está "${contract.status}").`
                : null;

    /** Abre o modal de reajuste já com os índices sugeridos (Configurações › Índices). */
    const abrirReajuste = async () => {
        if (!contract?.reajuste_index) return;
        setReajusteModal(true);
        setReajusteSuggestion(null);
        try {
            const orgId = contract.organization_id;
            const dataBase = contract.reajuste_data_base ?? contract.start_date;
            const [baseRow, atualRow] = await Promise.all([
                contractIndexService.getClosestTo(contract.reajuste_index as IndexName, dataBase, orgId),
                contractIndexService.getClosestTo(contract.reajuste_index as IndexName, new Date().toISOString().slice(0, 10), orgId),
            ]);
            if (baseRow && atualRow && baseRow.id !== atualRow.id) {
                setReajusteSuggestion({
                    base: baseRow.value, atual: atualRow.value,
                    baseMonth: baseRow.reference_month, atualMonth: atualRow.reference_month,
                });
                setReajusteBase(baseRow.value.toString());
                setReajusteAtual(atualRow.value.toString());
            }
        } catch { /* sugestão é opcional */ }
    };

    const handleApplyReajuste = async () => {
        if (!contract) return;
        const base = parseFloat(reajusteBase.replace(',', '.'));
        const atual = parseFloat(reajusteAtual.replace(',', '.'));
        if (isNaN(base) || base <= 0 || isNaN(atual) || atual <= 0) {
            notify('Informe índices válidos (maiores que zero).', 'error');
            return;
        }
        setApplyingReajuste(true);
        try {
            const updated = await contractService.applyReajuste(contract.id, base, atual, reajusteNotes || undefined);
            setContract(updated);
            await recarregarParcelas(updated).catch(() => undefined);
            setReajusteModal(false);
            setReajusteBase('');
            setReajusteAtual('');
            setReajusteNotes('');
            notify(`Reajuste aplicado. Novo valor: R$ ${updated.current_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, 'success');
        } catch (e) {
            notify(`Erro ao aplicar reajuste: ${e instanceof Error ? e.message : 'Tente novamente.'}`, 'error');
        } finally {
            setApplyingReajuste(false);
        }
    };

    const handleGeneratePDFFromTemplate = async (template: DBContractTemplate) => {
        if (!contract) return;
        setGeneratingTemplatePdf(true);
        try {
            const varMap = buildVariableMap(
                contract,
                organization?.name ?? (contract.supplier_id ? 'Fornecedor' : undefined),
                projectSettings?.name
            );
            const rendered = renderTemplate(template.body_html, varMap);

            // Gera PDF usando jsPDF + html2canvas (via div oculto)
            const { jsPDF } = await import('jspdf');
            const doc = new jsPDF({ unit: 'mm', format: 'a4' });
            const container = window.document.createElement('div');
            container.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;background:#fff;padding:40px;font-family:Arial;font-size:12px;line-height:1.6;color:#000';
            // O HTML vem de `contract_templates.body_html`, cuja policy de escrita é
            // `is_org_member(...)` — qualquer membro da organização. `innerHTML` não
            // executa <script>, mas executa <img onerror> e <svg onload>, e este
            // container fica fora da tela (left:-9999px): a vítima não veria nada.
            // E o `style`/`class` que a sanitização mantém também valem aqui: sem
            // contenção, um `position:fixed;inset:0` do modelo cobriria a tela de
            // quem gera o PDF enquanto o html2canvas fotografa (achado F70). A
            // contenção é aplicada DEPOIS do `cssText` acima — não troque a ordem.
            preencherComHtmlSanitizado(container, rendered);
            window.document.body.appendChild(container);
            try {
                const { default: html2canvas } = await import('html2canvas');
                const { coresCompativeisNaCopia } = await import('../utils/html2canvasCores');
                // Tailwind v4 = cores oklch; html2canvas 1.4 aborta sem isto (utils/html2canvasCores.ts).
                const canvas = await html2canvas(container, { scale: 2, useCORS: true, onclone: (_d, raiz) => { coresCompativeisNaCopia(raiz, { semSombra: true }); } });
                const imgData = canvas.toDataURL('image/jpeg', 0.95);
                const pageW = doc.internal.pageSize.getWidth();
                const pageH = doc.internal.pageSize.getHeight();
                const imgW = pageW - 20;
                const imgH = (canvas.height * imgW) / canvas.width;
                let y = 10;
                let remaining = imgH;
                while (remaining > 0) {
                    doc.addImage(imgData, 'JPEG', 10, y, imgW, imgH);
                    remaining -= (pageH - 20);
                    if (remaining > 0) { doc.addPage(); y = 10 - (imgH - remaining); }
                }
            } finally {
                window.document.body.removeChild(container);
            }
            doc.save(`Contrato_${contract.number}_${template.name}.pdf`);
            setTemplatePdfModal(false);
            notify('PDF gerado com sucesso!', 'success');
        } catch (e) {
            notify(`Erro ao gerar PDF: ${e instanceof Error ? e.message : 'Tente novamente.'}`, 'error');
        } finally {
            setGeneratingTemplatePdf(false);
        }
    };

    const handleDownloadPDF = async () => {
        if (!contract || !projectSettings || !organization) {
            notify("Dados insuficientes para emitir o contrato.", "error");
            return;
        }

        try {
            setLoading(true);
            const { blob, fileName } = await exportService.generateServiceContractPDF(
                contract,
                items,
                organization,
                projectSettings
            );
            // O PDF do sistema (layout fixo, sem modelo) também vira versão — antes
            // só baixava e ficava fora da tabela de documentos. Origem SISTEMA
            // (migration aplicar_20271004000010_cdv_source_sistema.sql).
            try {
                await contractDocumentVersionService.addVersionFromBlob({
                    ownerType: 'CONTRACT',
                    ownerId: contract.id,
                    contractId: contract.id,
                    organizationId: contract.organization_id ?? null,
                    blob,
                    fileName,
                    source: 'SISTEMA',
                    kind: 'MINUTA',
                    name: 'Contrato — PDF do sistema',
                    notes: `Gerado pelo layout padrão do sistema em ${new Date().toLocaleString('pt-BR')}.`,
                });
                setDocsReloadKey(k => k + 1);
                notify('PDF do sistema gerado, salvo como versão (rascunho) e baixado. Use "Emitir" para liberá-lo ao portal.', 'success');
            } catch (saveErr) {
                notify(`PDF gerado e baixado, mas NÃO foi salvo como versão: ${saveErr instanceof Error ? saveErr.message : 'erro desconhecido'}`, 'error');
            }
        } catch (error: unknown) {
            console.error("Erro ao emitir contrato:", error);
            notify(`Erro na operação: ${error instanceof Error ? error.message : 'Erro desconhecido'}`, "error");
        } finally {
            setLoading(false);
        }
    };

    const handleSyncFinance = async () => {
        if (!contract) return;
        if (!contract.original_value || contract.original_value <= 0) {
            notify("Contrato sem valor definido — edite o contrato e informe o valor antes de lançar.", "error");
            return;
        }
        setSyncingFinance(true);
        try {
            const { count } = await contractService.syncContractToFinance(contract);
            if (count === 0) {
                notify("Nenhuma entrada gerada — verifique valor e datas do contrato.", "error");
            } else if (contract.is_recurring) {
                const horizon = contract.end_date ? 'até o fim do contrato' : 'próximos 12 ciclos';
                notify(`Financeiro atualizado: parcelas geradas a partir do próximo vencimento (${horizon})`, "success");
            } else {
                notify(`Financeiro atualizado: ${count} lançamento${count > 1 ? 's' : ''} criado${count > 1 ? 's' : ''}`, "success");
            }
            // A aba Financeiro lista o que acabou de ser gerado — sem recarregar,
            // ela seguia no empty state até reabrir o contrato.
            if (count > 0) await recarregarParcelas(contract);
        } catch (e) {
            // Mensagem do serviço quando existe (ex: locação faturada pela
            // negociação) — "tente novamente" ali seria enganoso, porque repetir
            // nunca vai funcionar.
            notify(e instanceof Error && e.message ? e.message : "Erro ao lançar no financeiro. Tente novamente.", "error");
        } finally {
            setSyncingFinance(false);
        }
    };

    /**
     * Relê as parcelas SEM o spinner (§22): a tabela continua na tela, com a
     * rolagem onde estava, e só os valores mudam. Usada depois de alterar valor,
     * de Lançar Financeiro e de salvar os Dados Gerais — os dois últimos
     * re-sincronizam a série e a lista ficava velha até reabrir o contrato.
     */
    const recarregarParcelas = async (c: Contract = contract!): Promise<ParcelaDoContrato[]> => {
        if (!c) return financialEntries;
        try {
            const lista = await contractService.listFinancialEntries(c);
            setFinancialEntries(lista);
            return lista;
        } catch (err) {
            console.error('Erro ao recarregar lançamentos financeiros:', err);
            return financialEntries;
        }
    };

    /**
     * Financeiro › Parcelas › Alterar vencimento (24/10/2026). Grava a data (a parcela
     * fica marcada — os syncs do contrato mantêm esta data) e recarrega a lista. Não
     * mexe no cronograma dos Dados Gerais: o vencimento não muda o valor acordado.
     * Plano: docs/planos/2026-10-24-contrato-alterar-vencimento-da-parcela.md.
     */
    const handleSalvarVencimentoParcela = async (parcela: ParcelaDoContrato, novaData: string) => {
        if (!contract) return;
        await contractService.updateFinancialEntry(parcela.id, { due_date: novaData });
        await recarregarParcelas(contract);
        notify('Vencimento da parcela alterado.', 'success');
    };

    /**
     * Financeiro › Parcelas › Alterar valor (19/10/2026). Grava o valor da parcela
     * (marcada como alterada à mão — os syncs do contrato a preservam) e, em
     * contrato À Vista ou Parcelado, pergunta se o valor do contrato acompanha:
     * mesma pergunta da Negociação (DealModal.perguntarCorrigirTotalContrato).
     * Recorrente e medição não têm "total" a casar — a parcela muda sozinha.
     * Plano: docs/planos/2026-10-19-contrato-alterar-valor-da-parcela.md.
     */
    const handleSalvarValorParcela = async (parcela: ParcelaDoContrato, novoValor: number) => {
        if (!contract) return;
        await contractService.updateFinancialEntry(parcela.id, { amount: novoValor });
        const lista = await recarregarParcelas(contract);
        notify('Valor da parcela alterado.', 'success');

        const fmtR = (n: number) => `R$ ${fmt(n)}`;
        const atual = Number(contract.original_value) || 0;
        const ativas = lista.filter(e => e.status !== 'CANCELLED');
        let proposto: number | null = null;
        let updates: Partial<Contract> | null = null;

        if (parcela.source_system === 'CONTRACT_PARCELADO' && !contract.is_recurring) {
            // Total do contrato = soma BRUTA das parcelas (o desconto não muda o acordado).
            proposto = Number(ativas
                .filter(e => e.source_system === 'CONTRACT_PARCELADO')
                .reduce((s, e) => s + Number(e.original_amount ?? e.amount ?? 0), 0)
                .toFixed(2));
            // O cronograma dos Dados Gerais acompanha: `:p<n>` é a n-ésima parcela.
            const n = Number(/:p(\d+)$/.exec(parcela.reference_id ?? '')?.[1]);
            const cronograma = [...(contract.payment_schedule ?? [])];
            if (n >= 1 && n <= cronograma.length) cronograma[n - 1] = { ...cronograma[n - 1], value: novoValor };
            updates = { original_value: proposto, payment_schedule: cronograma };
        } else if (parcela.source_system === 'CONTRACT_AVISTA' && !contract.is_recurring) {
            proposto = novoValor;
            updates = { original_value: novoValor };
        }
        if (proposto == null || !updates || !(atual > 0) || Math.abs(proposto - atual) < 0.01) return;

        const ok = await confirm({
            title: 'Ajustar o valor do contrato?',
            message: parcela.source_system === 'CONTRACT_AVISTA'
                ? `A cobrança à vista passou a ser ${fmtR(proposto)}, e o valor do contrato é ${fmtR(atual)}. `
                    + `Atualizar o valor do contrato para ${fmtR(proposto)}? `
                    + 'Mantenha como está se a alteração for pontual e o valor acordado não mudou.'
                : `Com a alteração, a soma das parcelas passa a ser ${fmtR(proposto)}, e o valor do contrato é ${fmtR(atual)}. `
                    + `Atualizar o valor do contrato (e a parcela no cronograma dos Dados Gerais) para ${fmtR(proposto)}? `
                    + 'Mantenha como está se a alteração for pontual e o valor acordado não mudou.',
            variant: 'default',
            confirmLabel: 'Atualizar valor do contrato',
            cancelLabel: 'Manter valor',
        });
        if (!ok) return;
        try {
            const updated = await contractService.updateContract(contract.id, updates);
            setContract(updated);
            await recarregarParcelas(updated);
            notify(`Valor do contrato atualizado para ${fmtR(proposto)}.`, 'success');
        } catch (e) {
            notify(e instanceof Error && e.message ? e.message : 'Não foi possível atualizar o valor do contrato.', 'error');
        }
    };

    /**
     * As parcelas batem com o Valor Atual do contrato? (pedido de 26/10/2026 — regra
     * em utils/conferenciaParcelasContrato; recorrente e medição não se conferem).
     */
    const conferencia = React.useMemo(() => contract
        ? conferirParcelas(
            contract,
            financialEntries,
            addendums.map(a => ({ number: a.number, value_impact: Number(a.value_impact || 0), status: a.status })),
            // Comercial ainda sem assinatura/minuta não lança títulos: sem eles a conferência mentiria.
            { podeLancar: podeFaturarContratoComercial(contract) },
        )
        : null, [contract, financialEntries, addendums]);
    // Concluído/Encerrado: a divergência aparece, mas corrigir/gerar fica desligado com o motivo.
    const motivoFechado = contract ? motivoContratoFechado(contract) : null;

    /** Correção/gerador gravados: troca o contrato e relê as parcelas sem o spinner (§22). */
    const aposCorrecao = async (atualizado: Contract, mensagem: string) => {
        setContract(atualizado);
        await recarregarParcelas(atualizado);
        notify(mensagem, 'success');
    };

    const totalMeasurements = measurements.reduce((sum, m) => sum + (m.total_value || 0), 0);
    const physicalProgress = contract ? (totalMeasurements / (contract.current_value || 1)) * 100 : 0;

    const timeProgress = React.useMemo(() => {
        if (!contract || !contract.start_date || !contract.end_date) return 0;
        const start = new Date(contract.start_date + 'T12:00:00').getTime();
        const end = new Date(contract.end_date + 'T12:00:00').getTime();
        const now = new Date().getTime();
        if (now < start) return 0;
        if (now > end) return 100;
        const total = end - start;
        if (total <= 0) return 100;
        return ((now - start) / total) * 100;
    }, [contract?.start_date, contract?.end_date]);

    const addendumsMetrics = React.useMemo(() => {
        if (!contract) return { totalImpact: 0, percentage: 0 };
        const totalImpact = addendums
            .filter(a => a.status === 'Aprovado')
            .reduce((sum, a) => sum + (a.value_impact || 0), 0);
        const percentage = (totalImpact / (contract.original_value || 1)) * 100;
        return { totalImpact, percentage };
    }, [addendums, contract?.original_value]);

    // Grupo da antiga "Visão Geral" que a aba ativa representa (undefined nas
    // demais abas). `showOv` decide bloco a bloco quem aparece.
    const ovGroup: OverviewGroup | undefined = OVERVIEW_TAB_GROUPS[activeTab];
    const showOv = (g: OverviewGroup) => ovGroup === g;

    // O layout original é 2/3 + 1/3. Repartido em grupos, uma das colunas pode
    // ficar vazia — "Riscos" só tem Divergência de Escopo na principal (e ela
    // depende de haver divergência), e "Execução" só tem Dados do Serviço na
    // lateral (só OUTGOING). Nesses casos as duas colunas viram uma só, senão
    // sobra 2/3 de tela em branco ao lado de quatro cards espremidos.
    const ovTemPrincipal: Record<OverviewGroup, boolean> = {
        resumo: true,
        execucao: true,
        riscos: budgetDifferences.length > 0,
    };
    const ovTemLateral: Record<OverviewGroup, boolean> = {
        resumo: true,
        execucao: (contract as any)?.direction === 'OUTGOING',
        riscos: true,
    };
    const ovColunaUnica = !!ovGroup && (!ovTemPrincipal[ovGroup] || !ovTemLateral[ovGroup]);

    // A barra §5.3 só aparece se a aba ativa tiver ação própria — as mesmas
    // condições dos botões dentro dela. Botão novo na barra = condição nova aqui.
    const podeGerarObra = (contract as any)?.direction === 'OUTGOING' && !contract?.project_id
        && ['Assinado', 'Ativo'].includes(contract?.status ?? '');
    const temAcoesDaAba = activeTab === 'items' || activeTab === 'emissao' || activeTab === 'financeiro'
        || activeTab === 'overview_resumo'
        || contractTemplates.length > 0 || podeGerarObra;

    const activities = React.useMemo(() => {
        const m = measurements.map(item => ({
            id: item.id,
            date: new Date(item.created_at || item.measurement_date),
            title: `Medição #${item.number}`,
            description: `Status: ${item.status}`,
            type: 'measurement'
        }));
        const a = addendums.map(item => ({
            id: item.id,
            date: new Date(item.created_at || ''),
            title: `Aditivo ${item.number}`,
            description: item.description,
            type: 'addendum'
        }));
        const u = utilityBills.map(item => ({
            id: item.id,
            date: new Date((item.created_at || item.reference_month + 'T12:00:00')),
            title: `Fatura de Consumo`,
            description: `Mês Ref: ${new Date(item.reference_month).toLocaleDateString('pt-BR', {month: 'short', year: 'numeric'})} | Status: ${item.status}`,
            type: 'utility'
        }));
        return [...m, ...a, ...u].sort((x, y) => y.date.getTime() - x.date.getTime());
    }, [measurements, addendums, utilityBills]);

    if (loading || !contract) {
        return (
            /* §11 — spinner canônico do guia */
            <div className="text-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                <p className="mt-2 text-gray-500">Carregando...</p>
            </div>
        );
    }

    // "Modelos de documento" é TELA: substitui o conteúdo deste contrato no
    // mesmo lugar (in-flow, como esta própria tela substitui a lista de
    // contratos), e o "voltar" dela devolve para cá.
    if (docxManagerOpen) {
        const orgDoContrato = contract.organization_id || organization?.id || orgIdProp || '';
        return (
            <DocxTemplateManager
                organizationId={orgDoContrato}
                onClose={() => {
                    setDocxManagerOpen(false);
                    documentTemplateService.list(orgDoContrato).then(setDocxTemplates).catch(() => {});
                }}
            />
        );
    }

    return (
        /* §20.1 — 24px do cabeçalho até o cromo; as barras de cromo empilhadas
           (abas §19.1 → botões §5.3) levam mb-3 entre si. */
        <div className="space-y-6 animate-in fade-in duration-300 pb-4">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                    <button
                        onClick={onBack}
                        className="p-2.5 bg-white border border-gray-200 rounded-[6px] text-gray-500 hover:text-blue-600 hover:border-blue-200 transition-all shadow-sm active:scale-95 group"
                    >
                        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                    </button>
                    <div>
                        {/* §16/§6.2: sentence case — sem caixa alta nem tracking largo */}
                        <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-medium text-blue-600">{contract.number}</span>
                            <span className="w-1 h-1 bg-gray-300 rounded-full" />
                            <span className="text-xs font-medium text-gray-400">{contract.contract_type}</span>
                        </div>
                        <h1 className="text-2xl font-black text-gray-900 tracking-tight leading-tight">{contract.title}</h1>
                        {contract.warranty_claim_id && (
                            <p className="text-xs text-gray-500 mt-1">
                                Origem:{' '}
                                {onOpenWarrantyClaim ? (
                                    <button className="text-blue-600 hover:underline" onClick={() => onOpenWarrantyClaim(contract.warranty_claim_id!)}>
                                        Chamado de garantia (Pós-Obra)
                                    </button>
                                ) : 'Chamado de garantia (Pós-Obra)'}
                            </p>
                        )}
                    </div>
                </div>
                <div className="flex flex-col items-end">
                    <p className="text-xs font-medium text-gray-400">Saldo contratual</p>
                    <p className="text-lg font-medium text-gray-900 tracking-tight">
                        R$ {(contract.current_value - totalMeasurements).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </p>
                </div>
            </div>

            <MoverContratoOrganizacaoModal
                open={moverOrgAberto}
                onClose={() => setMoverOrgAberto(false)}
                contrato={contract}
                nomeOrgAtual={organization?.name}
                onMovido={async (_destino, nomeDestino) => {
                    setMoverOrgAberto(false);
                    notify(`Contrato movido para ${nomeDestino}.`, 'success');
                    await loadContractData();
                }}
            />

            {/* §19.1 — trilho cinza DENTRO de card branco, flex-wrap (nunca
                overflow-x-auto), abas h-7. Aba ativa é ESTADO DE NAVEGAÇÃO
                (bg-white text-blue-600 shadow-sm), não o azul sólido de ação. */}
            <div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div role="tablist" onKeyDown={moverEntreAbas} className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
                    {/* Recorrente e não-recorrente têm as MESMAS abas (pedido de
                        2026-09-28); o recorrente só acrescenta "Faturas de
                        Consumo". Antes o recorrente tinha só Resumo/Execução/Riscos,
                        e ficava sem onde editar valores, status e documento. */}
                    {[
                        // "Itens do Contrato" vem logo depois de "Resumo" — é a
                        // continuação natural da leitura do contrato, antes das
                        // abas de acompanhamento (execução, riscos).
                        OVERVIEW_TABS[0],
                        { id: 'items', label: 'Itens do Contrato', icon: FileText },
                        // Financeiro e Medições logo depois dos Itens (pedido de 17/10/2026):
                        // o dinheiro do contrato fica junto do que foi contratado.
                        { id: 'financeiro', label: 'Financeiro', icon: DollarSign },
                        { id: 'measurements', label: (contract as any).direction === 'OUTGOING' ? 'Faturamento (M/F)' : 'Medições (M/F)', icon: BarChart3 },
                        ...OVERVIEW_TABS.slice(1),
                        { id: 'addendums', label: 'Aditivos (VA/PR)', icon: History },
                        { id: 'penalties', label: 'Penalidades', icon: AlertCircle },
                        { id: 'evaluation', label: 'Avaliação de Desempenho', icon: BarChart3 },
                        { id: 'emissao', label: 'Emissão', icon: FileDown },
                    ].map((tab) => (
                        <button type="button" role="tab" aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1}
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as ContractDetailTab)}
                            className={`outline-none focus-visible:ring-2 focus-visible:ring-blue-500 flex items-center gap-1.5 px-3 h-7 pointer-coarse:h-8 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${activeTab === tab.id
                                ? 'bg-white text-blue-600 shadow-sm'
                                : 'text-gray-700 hover:text-gray-900'
                                }`}
                        >
                            <tab.icon className="w-3.5 h-3.5" />
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* §5.3 — barra de ações do escopo da aba ativa. Só existe quando a
                aba tem ação própria: vazia, era moldura sem conteúdo (§30). */}
            {temAcoesDaAba && (
            <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
                <div className="flex flex-wrap items-center gap-2">
                    {/* Resumo: o "Salvar alterações" do formulário embutido entra aqui,
                        primeiro da barra (à esquerda), por portal. */}
                    {activeTab === 'overview_resumo' && <div ref={setBarraResumo} className="contents" />}
                    {/* Ações da planilha de itens — escopo da aba ativa (§5.3) */}
                    {activeTab === 'items' && (
                        <>
                            {/* Sub-abas — trilho `bare` dentro desta barra, como no Financeiro. */}
                            <TabsBar<ItemsSubTab>
                                nivel={2}
                                tabs={[
                                    { id: 'itens', label: 'Itens', badge: items.length },
                                    { id: 'fornecimento', label: 'Matriz de fornecimento', badge: supplyMatrixItems.length },
                                    { id: 'interfaces', label: 'Matriz de interfaces', badge: contractInterfaces.length },
                                ]}
                                value={itemsSubTab}
                                onChange={setItemsSubTab}
                            />
                            {itemsSubTab === 'itens' && (
                                <button
                                    onClick={() => setIsBudgetPickerOpen(true)}
                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-blue-200 text-blue-700 rounded-[6px] hover:bg-blue-50 transition-all font-medium text-[13px] active:scale-95 shrink-0"
                                >
                                    <PlusCircle className="w-[15px] h-[15px]" /> Importar do orçamento
                                </button>
                            )}
                            {itemsSubTab === 'fornecimento' && (
                                <button
                                    onClick={() => setSupplyMatrixModal({ open: true, editing: null })}
                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-blue-200 text-blue-700 rounded-[6px] hover:bg-blue-50 transition-all font-medium text-[13px] active:scale-95 shrink-0"
                                >
                                    <Plus className="w-[15px] h-[15px]" /> Adicionar item
                                </button>
                            )}
                            {itemsSubTab === 'interfaces' && (
                                <button
                                    onClick={() => setInterfaceModal({ open: true, editing: null })}
                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-blue-200 text-blue-700 rounded-[6px] hover:bg-blue-50 transition-all font-medium text-[13px] active:scale-95 shrink-0"
                                >
                                    <Plus className="w-[15px] h-[15px]" /> Adicionar interface
                                </button>
                            )}
                        </>
                    )}
                    {/* Ações de emissão — escopo da aba Emissão (§5.3) */}
                    {activeTab === 'emissao' && (
                        <>
                            <button
                                onClick={() => setEmitModalOpen(true)}
                                disabled={loading}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-blue-200 text-blue-700 rounded-[6px] hover:bg-blue-50 transition-all font-medium text-[13px] active:scale-95 shrink-0 disabled:opacity-50"
                            >
                                <FileDown className="w-[15px] h-[15px]" />
                                {/* Era "Emitir Contrato (.docx)": o botão GERA e baixa; quem
                                    emite (libera ao portal) é o "Emitir" da tabela. */}
                                Gerar pelo modelo
                            </button>
                            <button
                                onClick={() => setDocxManagerOpen(true)}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 transition-all font-medium text-[13px] active:scale-95 shrink-0"
                            >
                                <FileText className="w-[15px] h-[15px]" />
                                Modelos de Documento
                            </button>
                        </>
                    )}
                    {contractTemplates.length > 0 && (
                        <button
                            onClick={() => setTemplatePdfModal(true)}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-blue-200 text-blue-700 rounded-[6px] hover:bg-blue-50 transition-all font-medium text-[13px] active:scale-95 shrink-0"
                            title="Gerar PDF usando modelo de contrato HTML"
                        >
                            <FileText className="w-[15px] h-[15px]" />
                            PDF via Modelo
                        </button>
                    )}

                    {/* Não há botão "Editar": os campos são editáveis direto na aba
                        Resumo. Um atalho para "ir editar" seria um clique a mais
                        para chegar onde o usuário já está. */}

                    {/* Sub-abas do Financeiro — trilho `bare` dentro desta barra
                        §5.3 (§19.1), em vez de um segundo card de abas empilhado. */}
                    {activeTab === 'financeiro' && (
                        <TabsBar<FinanceSubTab>
                            nivel={2}
                            tabs={[
                                { id: 'dados', label: 'Dados Gerais' },
                                { id: 'parcelas', label: 'Parcelas', badge: financialEntries.length },
                            ]}
                            value={financeSubTab}
                            onChange={setFinanceSubTab}
                        />
                    )}
                    {/* Financeiro › Dados Gerais: o "Salvar alterações" do formulário
                        embutido entra aqui, logo depois das sub-abas, por portal. */}
                    {activeTab === 'financeiro' && financeSubTab === 'dados' && (
                        <div ref={setBarraFinanceiro} className="contents" />
                    )}

                    {/* §5.3 — escopo da aba ativa. No Financeiro, só na sub-aba
                        Parcelas, que é onde os lançamentos aparecem; ela de
                        propósito NÃO repete este botão (§18) — o empty state manda
                        usar esta barra. */}
                    {activeTab === 'financeiro' && financeSubTab === 'parcelas' && (
                        <button
                            onClick={handleSyncFinance}
                            disabled={syncingFinance}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-white border border-emerald-200 text-emerald-700 rounded-[6px] hover:bg-emerald-50 transition-all font-medium text-[13px] active:scale-95 shrink-0 disabled:opacity-50"
                            title="Lançar / Re-lançar este contrato no módulo financeiro"
                        >
                            <DollarSign className="w-[15px] h-[15px]" />
                            {syncingFinance ? 'Lançando...' : 'Lançar Financeiro'}
                        </button>
                    )}

                    {/* Gerar Obra — visível apenas para contratos OUTGOING assinados/ativos sem obra vinculada */}
                    {podeGerarObra && (
                        <button
                            onClick={async () => {
                                const ok = await confirm({
                                    title: 'Gerar obra?',
                                    message: 'Gerar obra vinculada a este contrato?',
                                    variant: 'warning',
                                    confirmLabel: 'Gerar',
                                });
                                if (!ok) return;
                                try {
                                    const { projectId } = await contractService.generateObra(contract.id);
                                    setContract({ ...contract, project_id: projectId });
                                    notify('Obra gerada com sucesso! Acesse em Engenharia → Obras.', 'success');
                                } catch (e) {
                                    notify(`Erro: ${e instanceof Error ? e.message : 'Tente novamente.'}`, 'error');
                                }
                            }}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-emerald-600 text-white rounded-[6px] hover:bg-emerald-700 transition-all active:scale-95 shrink-0 font-medium text-[13px]"
                        >
                            <Layers className="w-[15px] h-[15px]" />
                            Gerar Obra
                        </button>
                    )}
                </div>

            </div>
            )}

            {hasDivergence && (
                <div className="bg-amber-50 border border-amber-100 p-4 rounded-[10px] flex items-center justify-between gap-4 animate-in fade-in slide-in-from-top-4 duration-300 shadow-sm">
                    <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-amber-100 rounded-[6px] flex items-center justify-center shrink-0">
                            <AlertCircle className="w-5 h-5 text-amber-600" />
                        </div>
                        <div>
                            <p className="text-sm font-medium text-amber-900">Divergência orçamentária detectada</p>
                            <p className="text-xs font-medium text-amber-700 leading-relaxed">
                                O valor total do contrato difere do planejado no orçamento.<br />
                                Contrato: <span className="text-amber-900">R$ {contract?.original_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span> |
                                Orçamento: <span className="text-amber-900">R$ {totalBudgeted.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={handleAdjustToBudget}
                        className="h-9 px-3.5 bg-amber-600 text-white text-[13px] font-medium rounded-[6px] hover:bg-amber-700 transition-all active:scale-95 shrink-0 flex items-center gap-1.5"
                    >
                        <TrendingUp className="w-[15px] h-[15px]" /> Ajustar pelo orçado
                    </button>
                </div>
            )}

            {/* Tab: Visão Geral */}
            {ovGroup && (
                <div className={`grid gap-4 animate-in slide-in-from-bottom-4 duration-300 ${ovColunaUnica ? 'grid-cols-1' : 'grid-cols-3'}`}>
                    <div className={ovColunaUnica ? 'space-y-3' : 'col-span-2 space-y-3'}>
                        {/* Status & Timing */}
                        {showOv('resumo') && (
                        <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm space-y-4">
                            <div className="flex justify-between items-center">
                                <h3 className="text-xs font-medium text-gray-900 flex items-center gap-2 text-blue-600">
                                    <Clock className="w-4 h-4" /> Resumo de Execução
                                </h3>
                                <div className="flex gap-2">
                                    <span className="px-3 py-1 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium">
                                        ID: {contract.id.slice(0, 8)}
                                    </span>
                                </div>
                            </div>

                            <div className="grid grid-cols-4 gap-4">
                                <div className="space-y-1">
                                    <p className="text-xs font-medium text-gray-400">{contract.is_recurring ? 'Ciclo' : 'Vigência Total'}</p>
                                    <p className="text-sm font-medium text-gray-700">
                                        {contract.is_recurring ? contract.billing_cycle : `${Math.ceil((new Date(contract.end_date!).getTime() - new Date(contract.start_date).getTime()) / (1000 * 60 * 60 * 24))} Dias`}
                                    </p>
                                </div>
                                <div className="space-y-1">
                                    <p className="text-xs font-medium text-gray-400">Data Início</p>
                                    <p className="text-sm font-medium text-gray-700">{new Date(contract.start_date + 'T12:00:00').toLocaleDateString('pt-BR')}</p>
                                </div>
                                <div className="space-y-1">
                                    <p className="text-xs font-medium text-gray-400">{contract.is_recurring ? 'Dia do Vencimento' : 'Data Término'}</p>
                                    <p className="text-sm font-medium text-gray-700">{contract.is_recurring ? `Todo dia ${contract.due_day}` : (contract.end_date ? new Date(contract.end_date + 'T12:00:00').toLocaleDateString('pt-BR') : 'N/A')}</p>
                                </div>
                                {!contract.is_recurring && (
                                    <div className="space-y-1">
                                        <p className="text-xs font-medium text-gray-400">Tempo Decorrido</p>
                                        <p className="text-sm font-medium text-blue-600">{timeProgress.toFixed(1)}%</p>
                                    </div>
                                )}
                            </div>

                            {/* Progress Bars */}
                            {!contract.is_recurring && (
                                <div className="space-y-3 pt-2">
                                    <div className="space-y-1">
                                        <div className="flex justify-between items-end">
                                        <p className="text-xs font-medium text-gray-400">Progresso Físico-Financeiro</p>
                                        <p className="text-sm font-medium text-gray-900">{physicalProgress.toFixed(1)}%</p>
                                    </div>
                                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden border border-gray-50 p-0.5">
                                        <div
                                            className={`h-full rounded-full shadow-inner transition-all duration-1000 ${physicalProgress > 100 ? 'bg-red-500' : 'bg-blue-600'}`}
                                            style={{ width: `${Math.min(physicalProgress, 100)}%` }}
                                        />
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <div className="flex justify-between items-end">
                                        <p className="text-xs font-medium text-gray-400">Execução do Prazo</p>
                                        <p className="text-sm font-medium text-gray-900">{timeProgress.toFixed(1)}%</p>
                                    </div>
                                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden border border-gray-50 p-0.5">
                                        <div
                                            className={`h-full rounded-full shadow-inner transition-all duration-1000 ${timeProgress > 100 ? 'bg-red-500' : 'bg-gray-900'}`}
                                            style={{ width: `${Math.min(timeProgress, 100)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                            )}
                        </div>
                        )}

                        {/* Diff Visual do Orçamento */}
                        {/* Formulário do contrato, embutido no Resumo (o antigo modal
                            "Ajustar Contrato"). Mora na coluna principal, abaixo do
                            Resumo de Execução, com o card de valores ao lado — antes
                            ficava embaixo da grade, na largura toda, e o painel da
                            direita, mais alto, deixava um vão vazio sob o Resumo de
                            Execução. Os blocos de dinheiro (valores, pagamento, centro
                            de custo) vivem na aba Financeiro — ver RESUMO_FORM_SECTIONS. */}
                        {showOv('resumo') && (
                                <ContractModal
                                    key={`resumo-${contract.organization_id}`}
                                    isOpen
                                    variant="inline"
                                    sections={RESUMO_FORM_SECTIONS}
                                    cardPorSecao
                                    barraDeAcoes={barraResumo}
                                    initialData={contract}
                                    projectId={contract.project_id ?? ''}
                                    organizationId={contract.organization_id ?? orgIdProp}
                                    direction={(contract as any).direction}
                                    domain={(contract as any).domain}
                                    onClose={() => { /* embutido: não há o que fechar */ }}
                                    onToast={notify}
                                    onMoverOrganizacao={() => setMoverOrgAberto(true)}
                                    onSubmit={async (data) => {
                                        const updated = await contractService.updateContract(contract.id, data);
                                        setContract(updated);
                                    }}
                                />
                        )}

                        {showOv('riscos') && budgetDifferences.length > 0 && (
                            <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-4 animate-in fade-in slide-in-from-top-4 duration-300">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <TrendingUp className="w-5 h-5 text-amber-500" />
                                        <div>
                                            <h3 className="text-xs font-bold text-gray-900 text-amber-600">Divergência de Escopo (Obra vs Contrato)</h3>
                                            <p className="text-xs text-gray-400 font-medium">O orçamento atual da obra diverge das premissas originais do contrato.</p>
                                        </div>
                                    </div>
                                    <span className="px-2.5 py-1 bg-amber-50 text-amber-700 rounded-lg text-xs font-bold">
                                        {budgetDifferences.length} alteração(ões)
                                    </span>
                                </div>

                                <div className="overflow-x-auto border border-gray-50 rounded-[10px]">
                                    <table className="w-full text-left text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                <th className="px-6 py-2 border-r border-gray-100 text-left">Item</th>
                                                <th className="px-6 py-2 border-r border-gray-100 text-right">Orçado original</th>
                                                <th className="px-6 py-2 border-r border-gray-100 text-right">Atual na obra</th>
                                                <th className="px-6 py-2 text-center">Tipo de alteração</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-50 text-gray-600">
                                            {budgetDifferences.map((diff, i) => (
                                                <tr key={i} className="hover:bg-gray-50/50">
                                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                        <p className="font-semibold text-gray-800">{diff.description}</p>
                                                        <p className="text-xs text-gray-400 font-normal">{diff.code || 'AVULSO'} · {diff.unit}</p>
                                                    </td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right tabular-nums">
                                                        {diff.type === 'added' ? '—' : (
                                                            <>
                                                                <p className="font-medium text-gray-700">{diff.snapshotQty.toLocaleString()} {diff.unit}</p>
                                                                <p className="text-xs text-gray-400">R$ {diff.snapshotPrice.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                                                            </>
                                                        )}
                                                    </td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right tabular-nums">
                                                        {diff.type === 'removed' ? '—' : (
                                                            <>
                                                                <p className="font-medium text-gray-700">{diff.currentQty.toLocaleString()} {diff.unit}</p>
                                                                <p className="text-xs text-gray-400">R$ {diff.currentPrice.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                                                            </>
                                                        )}
                                                    </td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-center">
                                                        <span className={`text-xs font-normal ${
                                                            diff.type === 'quantity_changed' ? 'text-amber-700' :
                                                            diff.type === 'price_changed' ? 'text-blue-700' :
                                                            diff.type === 'removed' ? 'text-red-700' :
                                                            'text-emerald-700'
                                                        }`}>
                                                            {diff.type === 'quantity_changed' ? 'Qtd Alterada' :
                                                             diff.type === 'price_changed' ? 'Preço Alt.' :
                                                             diff.type === 'removed' ? 'Removido' : 'Adicionado'}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Escopo do Serviço (OUTGOING only) */}
                        {showOv('execucao') && (contract as any).direction === 'OUTGOING' && (
                            (contract as any).description || (contract as any).services_included || (contract as any).services_excluded
                        ) && (
                            <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <h3 className="text-xs font-medium text-gray-900 flex items-center gap-2">
                                    <ClipboardList className="w-4 h-4 text-blue-600" /> Escopo do Serviço
                                </h3>
                                {(contract as any).description && (
                                    <div>
                                        <p className="text-xs font-medium text-gray-400 mb-2">Objeto / Descrição</p>
                                        <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{(contract as any).description}</p>
                                    </div>
                                )}
                                {((contract as any).services_included || (contract as any).services_excluded) && (
                                    <div className="grid grid-cols-2 gap-6 pt-4 border-t border-gray-50">
                                        {(contract as any).services_included && (
                                            <div>
                                                <p className="text-xs font-medium text-emerald-600 mb-2 flex items-center gap-1">
                                                    <CheckCircle2 className="w-3 h-3" /> Serviços Inclusos
                                                </p>
                                                <p className="text-sm text-gray-700 whitespace-pre-line">{(contract as any).services_included}</p>
                                            </div>
                                        )}
                                        {(contract as any).services_excluded && (
                                            <div>
                                                <p className="text-xs font-medium text-red-500 mb-2 flex items-center gap-1">
                                                    <XCircleIcon className="w-3 h-3" /> Serviços Excluídos
                                                </p>
                                                <p className="text-sm text-gray-700 whitespace-pre-line">{(contract as any).services_excluded}</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Recent Activity / Timeline Placeholder */}
                        {showOv('execucao') && (
                        <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                            <h3 className="text-xs font-medium text-gray-900 flex items-center gap-2">
                                <History className="w-4 h-4 text-blue-600" /> Histórico Recente
                            </h3>
                            <div className="space-y-4">
                                {activities.length === 0 ? (
                                    <p className="text-xs text-gray-400 font-medium px-4 py-8 text-center italic">Nenhuma atividade registrada ainda.</p>
                                ) : activities.slice(0, 5).map((activity, i) => (
                                    <div key={activity.id || i} className="flex items-start gap-4 p-4 hover:bg-gray-50 rounded-[10px] transition-all border border-transparent hover:border-gray-100">
                                        <div className={`p-2 ${activity.type === 'measurement' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600'} rounded-[6px] shrink-0`}>
                                            <CheckCircle2 className="w-4 h-4" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-medium text-gray-800">{activity.title}</p>
                                            <div className="flex items-center gap-2">
                                                <p className="text-xs text-gray-400 font-medium">{activity.description}</p>
                                                <span className="w-1 h-1 bg-gray-200 rounded-full" />
                                                <p className="text-xs text-gray-400 font-medium">{activity.date.toLocaleDateString('pt-BR')}</p>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                        )}

                        {/* Pré-mobilização & Ordem de Início (Fase 6.3 — Cl.4, Manual §11) */}
                        {showOv('execucao') && contract && (
                            <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-medium text-gray-900 flex items-center gap-2">
                                        <ClipboardList className="w-4 h-4 text-blue-600" /> Pré-mobilização
                                    </h3>
                                    {contract.start_order_issued_at ? (
                                        <span className="text-xs text-emerald-600">
                                            Ordem emitida em {new Date(contract.start_order_issued_at + 'T12:00:00').toLocaleDateString('pt-BR')}
                                        </span>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={fase6Busy || precedentConditions.some(p => p.required && !p.satisfied)}
                                            onClick={async () => {
                                                setFase6Busy(true);
                                                try {
                                                    await contractService.issueStartOrder(contract.id, contract.responsible_email || contract.internal_responsible || 'N/D');
                                                    await loadContractData();
                                                    notify('Ordem de Início emitida.', 'success');
                                                } catch (err: unknown) {
                                                    notify(err instanceof Error ? err.message : 'Erro ao emitir Ordem de Início.', 'error');
                                                } finally {
                                                    setFase6Busy(false);
                                                }
                                            }}
                                            className="text-xs font-medium text-blue-600 hover:text-blue-800 disabled:text-gray-300 disabled:cursor-not-allowed"
                                        >
                                            Emitir Ordem de Início
                                        </button>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    {precedentConditions.map(cond => (
                                        <button
                                            key={cond.id}
                                            type="button"
                                            disabled={fase6Busy || !!contract.start_order_issued_at}
                                            onClick={async () => {
                                                setFase6Busy(true);
                                                try { await contractService.togglePrecedentCondition(cond.id, !cond.satisfied); await loadContractData(); }
                                                finally { setFase6Busy(false); }
                                            }}
                                            className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 hover:bg-gray-100 rounded-[6px] transition-colors disabled:cursor-not-allowed"
                                        >
                                            <span className="flex items-center gap-2">
                                                <CheckCircle2 className={`w-4 h-4 ${cond.satisfied ? 'text-emerald-500' : 'text-gray-300'}`} />
                                                <span className="text-sm text-gray-700">{cond.item}</span>
                                            </span>
                                            <span className="text-xs text-gray-400">{cond.responsible}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Matriz Documental (Fase 6.4 — Anexo V, Manual §14) */}
                        {showOv('execucao') && contract && (
                            <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-medium text-gray-900 flex items-center gap-2">
                                        <FileText className="w-4 h-4 text-blue-600" /> Matriz Documental
                                    </h3>
                                    <button type="button" onClick={() => setDocReqModal({ open: true, editing: null })} className="text-xs font-medium text-blue-600 hover:text-blue-800">
                                        + Adicionar
                                    </button>
                                </div>
                                {documentRequirements.length === 0 ? (
                                    <p className="text-xs text-gray-400">Nenhum documento condicionante cadastrado (Anexo V).</p>
                                ) : (
                                    <div className="space-y-1.5">
                                        {documentRequirements.map(doc => {
                                            const today = new Date().toISOString().split('T')[0];
                                            const expired = doc.phase === 'MENSAL' && (!doc.last_valid_until || doc.last_valid_until < today);
                                            return (
                                                <button
                                                    key={doc.id}
                                                    type="button"
                                                    onClick={() => setDocReqModal({ open: true, editing: doc })}
                                                    className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 hover:bg-gray-100 rounded-[6px] transition-colors"
                                                >
                                                    <span className="text-sm text-gray-700 flex items-center gap-2">
                                                        {doc.document}
                                                        {doc.is_sst_critical && <span className="text-xs text-amber-600">SST</span>}
                                                    </span>
                                                    <span className="flex items-center gap-3">
                                                        <span className="text-xs text-gray-400">{DOC_PHASE_LABELS[doc.phase]}</span>
                                                        <span className={`text-sm font-normal ${expired ? 'text-red-600' : 'text-emerald-600'}`}>{expired ? 'Vencido' : 'Em dia'}</span>
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Recebimento Provisório/Definitivo (Fase 7.1 — Cl.21, Manual §18) */}
                        {showOv('execucao') && contract && (() => {
                            const hasProvisorio = acceptances.some(a => a.kind === 'PROVISORIO');
                            const hasDefinitivo = acceptances.some(a => a.kind === 'DEFINITIVO');
                            const nextKind: AcceptanceKind = hasProvisorio ? 'DEFINITIVO' : 'PROVISORIO';
                            return (
                                <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-xs font-medium text-gray-900 flex items-center gap-2">
                                            <CheckCircle2 className="w-4 h-4 text-blue-600" /> Recebimento
                                        </h3>
                                        {!hasDefinitivo && (
                                            <button type="button" onClick={() => setAcceptanceModal({ open: true, kind: nextKind })} className="text-xs font-medium text-blue-600 hover:text-blue-800">
                                                Emitir {nextKind === 'DEFINITIVO' ? 'Definitivo' : 'Provisório'}
                                            </button>
                                        )}
                                    </div>
                                    {acceptances.length === 0 ? (
                                        <p className="text-xs text-gray-400">Nenhum termo de recebimento emitido.</p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {acceptances.map(a => (
                                                <div key={a.id} className="p-3 bg-gray-50 rounded-[6px]">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-sm text-gray-700">{ACCEPTANCE_KIND_LABELS[a.kind]}</span>
                                                        <span className="text-xs text-gray-400">{new Date(a.issued_at + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                                    </div>
                                                    {a.pending_items.length > 0 && (
                                                        <p className="text-xs text-amber-600 mt-1">{a.pending_items.length} pendência(s)</p>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                    </div>

                    <div className="space-y-3">
                        {/* Card financeiro — fica em leitura mesmo com o formulário
                            embutido logo abaixo: é agregado (medido, retido, saldo a
                            faturar), não campo editável. Os cards Partes/Configurações
                            que ficavam aqui saíram ao virar duplicata do formulário. */}
                        {showOv('resumo') && (
                        <div className="bg-white p-5 rounded-[10px] border border-gray-100 shadow-sm space-y-4">
                            {/* Mesma linguagem dos outros cards da tela (branco, borda
                                cinza) e as cores semânticas do KpiCard: medido azul,
                                retido âmbar, saldo verde. Era um card #0B1727 com
                                círculo decorativo — fora da paleta do app. */}
                            <div>
                                <p className="text-xs font-medium text-gray-500 mb-1">Valor Atual do Contrato</p>
                                <h4 className="text-2xl font-medium text-gray-900 tracking-tight">
                                    R$ {fmt(contract.current_value)}
                                </h4>
                                <div className="flex items-center gap-1.5 mt-1 text-emerald-600">
                                    <TrendingUp className="w-4 h-4" />
                                    <span className="text-xs font-medium">
                                        {addendumsMetrics.percentage > 0 ? '+' : ''}{addendumsMetrics.percentage.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% em Aditivos
                                    </span>
                                </div>
                            </div>

                            <div className="space-y-2 pt-3 border-t border-gray-100">
                                <div className="flex justify-between items-center text-xs">
                                    <span className="text-gray-500 font-medium">Valor Original</span>
                                    <span className="font-medium text-gray-900">R$ {fmt(contract.original_value)}</span>
                                </div>
                                {(contract as any).labor_value > 0 && (
                                    <div className="flex justify-between items-center text-xs">
                                        <span className="text-gray-500 font-medium">↳ Mão de Obra</span>
                                        <span className="font-medium text-gray-700">R$ {fmt((contract as any).labor_value)}</span>
                                    </div>
                                )}
                                {(contract as any).materials_value > 0 && (
                                    <div className="flex justify-between items-center text-xs">
                                        <span className="text-gray-500 font-medium">↳ Materiais</span>
                                        <span className="font-medium text-gray-700">R$ {fmt((contract as any).materials_value)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between items-center text-xs">
                                    <span className="text-gray-500 font-medium">Total Medido</span>
                                    <span className="font-medium text-blue-600">R$ {fmt(totalMeasurements)}</span>
                                </div>
                                <div className="flex justify-between items-center text-xs">
                                    <span className="text-gray-500 font-medium">Retenções</span>
                                    <span className="font-medium text-amber-600">R$ {fmt(totalMeasurements * (contract.retention_rate / 100))}</span>
                                </div>
                                <div className="flex justify-between items-center text-xs pt-2 border-t border-gray-100">
                                    <span className="text-emerald-700 font-medium">Saldo a Faturar</span>
                                    <span className="font-medium text-emerald-700">R$ {fmt(contract.current_value - totalMeasurements)}</span>
                                </div>
                            </div>

                            {/* Reajuste — o botão saiu por engano em 02/09/2026 (bb85a3e5, junto com o
                                card Configurações) e o modal ficou sem quem o abrisse. O índice em
                                si continua sendo escolhido no formulário. */}
                            <div className="space-y-2 pt-3 border-t border-gray-100">
                                <div className="flex justify-between items-center text-xs">
                                    <span className="text-gray-500 font-medium">Índice de Reajuste</span>
                                    <span className="font-medium text-gray-900">{contract.reajuste_index || '—'}</span>
                                </div>
                                {contract.reajuste_data_base && (
                                    <div className="flex justify-between items-center text-xs">
                                        <span className="text-gray-500 font-medium">Data-base</span>
                                        <span className="font-medium text-gray-900">{new Date(contract.reajuste_data_base.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                    </div>
                                )}
                                {contract.reajuste_proximo && (
                                    <div className="flex justify-between items-center text-xs">
                                        <span className="text-gray-500 font-medium">Próximo reajuste</span>
                                        <span className="font-medium text-gray-900">{new Date(contract.reajuste_proximo.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                    </div>
                                )}
                                <span title={motivoSemReajuste ?? undefined} className="block">
                                    <button
                                        type="button"
                                        onClick={abrirReajuste}
                                        disabled={!!motivoSemReajuste}
                                        className="w-full flex items-center justify-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 transition-all font-medium text-[13px] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <TrendingUp className="w-[15px] h-[15px]" />
                                        Aplicar reajuste
                                    </button>
                                </span>
                            </div>

                            {/* Secundário: emitir o dossiê é consulta, não a ação principal do contrato. */}
                            <button
                                type="button"
                                onClick={handleExportReport}
                                disabled={exporting}
                                className="w-full flex items-center justify-center gap-1.5 h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] hover:bg-gray-50 transition-all font-medium text-[13px] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {exporting ? (
                                    <>
                                        <Loader2 className="w-[15px] h-[15px] animate-spin" />
                                        Gerando Dossiê...
                                    </>
                                ) : (
                                    <>
                                        <FileText className="w-[15px] h-[15px]" />
                                        Emitir Relatório Completo
                                    </>
                                )}
                            </button>
                        </div>
                        )}

                        {/* Dados do Serviço (OUTGOING only) */}
                        {showOv('execucao') && (contract as any).direction === 'OUTGOING' && (
                            (contract as any).sla_days || (contract as any).warranty_months ||
                            (contract as any).execution_address || (contract as any).internal_responsible ||
                            (contract as any).client_responsible
                        ) && (
                            <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <h4 className="text-xs font-medium text-gray-400 px-2 flex items-center gap-2">
                                    <ClipboardList className="w-3.5 h-3.5" /> Dados do Serviço
                                </h4>
                                {(contract as any).internal_responsible && (
                                    <div className="p-3 bg-gray-50 rounded-[10px] flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Resp. Interno</span>
                                        <span className="text-xs font-semibold text-gray-800">{(contract as any).internal_responsible}</span>
                                    </div>
                                )}
                                {(contract as any).client_responsible && (
                                    <div className="p-3 bg-gray-50 rounded-[10px] flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Resp. Cliente</span>
                                        <span className="text-xs font-semibold text-gray-800">{(contract as any).client_responsible}</span>
                                    </div>
                                )}
                                {(contract as any).sla_days && (
                                    <div className="p-3 bg-blue-50 rounded-[10px] flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">SLA de Atendimento</span>
                                        <span className="text-xs font-bold text-blue-600">{(contract as any).sla_days} dias</span>
                                    </div>
                                )}
                                {(contract as any).warranty_months && (
                                    <div className="p-3 bg-blue-50 rounded-[10px] flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Garantia</span>
                                        <span className="text-xs font-bold text-blue-600">{(contract as any).warranty_months} meses</span>
                                    </div>
                                )}
                                {(contract as any).execution_address && (
                                    <div className="p-3 bg-gray-50 rounded-[10px]">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <MapPin className="w-3 h-3 text-gray-400" />
                                            <span className="text-xs font-medium text-gray-400">Endereço</span>
                                        </div>
                                        <p className="text-xs font-medium text-gray-800">{(contract as any).execution_address}</p>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Seguros & Garantias (Fase 5.1 — CP-08/CP-10/Cl.24/Anexo VIII) */}
                        {showOv('riscos') && contract && (
                            <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <div className="flex items-center justify-between px-2">
                                    <h4 className="text-xs font-medium text-gray-400 flex items-center gap-2">
                                        <Shield className="w-3.5 h-3.5" /> Seguros & Garantias
                                    </h4>
                                    <button
                                        type="button"
                                        onClick={() => setGuaranteeModal({ open: true, editing: null })}
                                        className="text-xs font-medium text-blue-600 hover:text-blue-800"
                                    >
                                        + Adicionar
                                    </button>
                                </div>
                                {guarantees.length === 0 ? (
                                    <p className="text-xs text-gray-400 px-2 py-1">Nenhum seguro ou garantia cadastrado.</p>
                                ) : (
                                    guarantees.map(g => {
                                        const today = new Date().toISOString().split('T')[0];
                                        const expired = g.status === 'VIGENTE' && g.valid_until && g.valid_until < today;
                                        const statusColor = expired ? 'text-red-600' : g.status === 'VIGENTE' ? 'text-green-700'
                                            : g.status === 'CANCELADA' ? 'text-red-600' : g.status === 'SUBSTITUIDA' ? 'text-gray-500' : 'text-amber-700';
                                        const statusLabel = expired ? 'Vencida' : g.status === 'VIGENTE' ? 'Vigente'
                                            : g.status === 'CANCELADA' ? 'Cancelada' : g.status === 'SUBSTITUIDA' ? 'Substituída' : 'Vencida';
                                        return (
                                            <button
                                                key={g.id}
                                                type="button"
                                                onClick={() => setGuaranteeModal({ open: true, editing: g })}
                                                className="w-full text-left p-3 bg-gray-50 hover:bg-gray-100 rounded-[10px] transition-colors"
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-xs font-semibold text-gray-800">{GUARANTEE_KIND_LABELS[g.kind] || g.kind}</span>
                                                    <span className={`text-sm font-normal ${statusColor}`}>{statusLabel}</span>
                                                </div>
                                                <div className="flex items-center justify-between mt-1">
                                                    <span className="text-xs text-gray-500">{g.insurer || 'Sem seguradora informada'}</span>
                                                    {g.valid_until && (
                                                        <span className="text-xs text-gray-400">até {new Date(g.valid_until + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        )}

                        {/* Classificação de Risco (Fase 6.1 — Manual §3) */}
                        {showOv('riscos') && contract && (
                            <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <div className="flex items-center justify-between px-2">
                                    <h4 className="text-xs font-medium text-gray-400 flex items-center gap-2">
                                        <AlertCircle className="w-3.5 h-3.5" /> Classificação de Risco
                                    </h4>
                                    <button type="button" onClick={() => setRiskModal(true)} className="text-xs font-medium text-blue-600 hover:text-blue-800">
                                        {riskAssessment ? 'Reavaliar' : 'Avaliar'}
                                    </button>
                                </div>
                                {riskAssessment ? (
                                    <button type="button" onClick={() => setRiskModal(true)} className="w-full text-left p-3 bg-gray-50 hover:bg-gray-100 rounded-[10px] transition-colors flex items-center justify-between">
                                        <span className="text-xs text-gray-500">Pontuação {riskAssessment.score}</span>
                                        <span className={`text-sm font-normal ${riskAssessment.level === 'R3' ? 'text-red-600' : riskAssessment.level === 'R2' ? 'text-amber-600' : 'text-emerald-600'}`}>{riskAssessment.level}</span>
                                    </button>
                                ) : (
                                    <p className="text-xs text-gray-400 px-2 py-1">Ainda não avaliado (Manual §3).</p>
                                )}
                            </div>
                        )}

                        {/* Questionário de Risco Trabalhista (Fase 6.2 — Manual §8, Anexo H) — só para Mão de Obra */}
                        {showOv('riscos') && contract && contract.nature === 'Mão de Obra' && (
                            <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <div className="flex items-center justify-between px-2">
                                    <h4 className="text-xs font-medium text-gray-400 flex items-center gap-2">
                                        <Users className="w-3.5 h-3.5" /> Risco Trabalhista
                                    </h4>
                                    <button type="button" onClick={() => setLaborModal(true)} className="text-xs font-medium text-blue-600 hover:text-blue-800">
                                        {laborQuestionnaire ? 'Revisar' : 'Responder'}
                                    </button>
                                </div>
                                {laborQuestionnaire ? (
                                    <button type="button" onClick={() => setLaborModal(true)} className="w-full text-left p-3 bg-gray-50 hover:bg-gray-100 rounded-[10px] transition-colors flex items-center justify-between">
                                        <span className="text-xs text-gray-500">Alertas</span>
                                        <span className={`text-sm font-normal ${laborQuestionnaire.alert_count >= LABOR_ALERT_THRESHOLD ? 'text-red-600' : 'text-emerald-600'}`}>
                                            {laborQuestionnaire.alert_count}{laborQuestionnaire.alert_count >= LABOR_ALERT_THRESHOLD && !laborQuestionnaire.legal_opinion_url ? ' — exige parecer' : ''}
                                        </span>
                                    </button>
                                ) : (
                                    <p className="text-xs text-gray-400 px-2 py-1">Questionário obrigatório para mão de obra (Manual §8).</p>
                                )}
                            </div>
                        )}

                        {/* Responsabilidade Técnica (Fase 7.2 — Cl.10, Anexo E) */}
                        {showOv('riscos') && contract && (
                            <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-3">
                                <div className="flex items-center justify-between px-2">
                                    <h4 className="text-xs font-medium text-gray-400 flex items-center gap-2">
                                        <FileText className="w-3.5 h-3.5" /> Responsabilidade Técnica
                                    </h4>
                                    <button type="button" onClick={() => setTechnicalModal({ open: true, editing: null })} className="text-xs font-medium text-blue-600 hover:text-blue-800">
                                        + Adicionar
                                    </button>
                                </div>
                                {technicalResponsibilities.length === 0 ? (
                                    <p className="text-xs text-gray-400 px-2 py-1">Nenhuma ART/RRT/TRT cadastrada.</p>
                                ) : (
                                    technicalResponsibilities.map(t => {
                                        const today = new Date().toISOString().split('T')[0];
                                        const expired = t.status === 'VALIDA' && t.valid_until && t.valid_until < today;
                                        const statusColor = expired ? 'text-red-600' : t.status === 'VALIDA' ? 'text-emerald-600' : 'text-gray-500';
                                        const statusLabel = expired ? 'Vencida' : t.status === 'VALIDA' ? 'Válida' : t.status === 'SUSPENSA' ? 'Suspensa' : t.status === 'CANCELADA' ? 'Cancelada' : 'Baixada';
                                        return (
                                            <button
                                                key={t.id}
                                                type="button"
                                                onClick={() => setTechnicalModal({ open: true, editing: t })}
                                                className="w-full text-left p-3 bg-gray-50 hover:bg-gray-100 rounded-[10px] transition-colors"
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-xs font-semibold text-gray-800">{t.art_type} — {t.professional_name}</span>
                                                    <span className={`text-sm font-normal ${statusColor}`}>{statusLabel}</span>
                                                </div>
                                                {t.valid_until && (
                                                    <span className="text-xs text-gray-400">até {new Date(t.valid_until + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                                                )}
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        )}

                    </div>
                </div>
            )}

            {/* Tab: Emissão */}
            {activeTab === 'emissao' && (
                <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-300">
                    {/* Status do contrato. Veio da aba Resumo: é aqui que o
                        documento é versionado, emitido e enviado para
                        assinatura, então é aqui que se muda o status. */}
                    <ContractModal
                        key={`emissao-${contract.organization_id}`}
                        isOpen
                        variant="inline"
                        sections={EMISSAO_FORM_SECTIONS}
                        initialData={contract}
                        projectId={contract.project_id ?? ''}
                        organizationId={contract.organization_id ?? orgIdProp}
                        direction={(contract as any).direction}
                        domain={(contract as any).domain}
                        onClose={() => { /* embutido: não há o que fechar */ }}
                        onToast={notify}
                        onSubmit={async (data) => {
                            const updated = await contractService.updateContract(contract.id, data);
                            setContract(updated);
                        }}
                    />

                    {/* Documento do contrato — UM lugar só. Versões do contrato
                        e de cada aditivo, na tabela contract_document_versions,
                        em qualquer status (antes: MinutaVersionsPanel, escritor
                        legado do JSONB minuta_versions, só no status "Minuta",
                        mais um upload "Contrato Assinado (GED)" no formulário
                        acima — dois uploads do mesmo arquivo sem ligação).
                        ⚠️ Não volte a montar o painel legado junto deste: o
                        antigo escreve direto em minuta_versions, e este reprojeta
                        o JSONB a partir da tabela — a versão criada pelo antigo
                        some na próxima projeção.
                        Plano: docs/planos/2026-10-03-emissao-documento-unico.md */}
                    <ContractDocumentsTab
                        key={docsReloadKey}
                        contract={contract}
                        onNotify={notify}
                        onChanged={async () => {
                            const updated = await contractService.getContractById(contract.id);
                            if (updated) setContract(updated);
                        }}
                    />

                    {/* Assinatura eletrônica — assina a versão EMITIDA mais
                        recente do contrato, não um arquivo à parte. O PDF
                        assinado volta pelo webhook do sign-contract em
                        signed_contract_url e aparece aqui só para leitura. */}
                    <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-4">
                        <h4 className="text-xs font-medium text-gray-400 px-2">Assinatura Eletrônica</h4>
                        <p className="text-sm text-gray-600 px-2">
                            Documento importante: ZapSign, abaixo. Para assinar sem custo, dentro do portal, use o
                            ícone de assinatura na versão, na tabela acima.
                        </p>
                        <SignaturePanel
                            contract={contract}
                            onSend={async (signers) => {
                                try {
                                    // listByOwner vem por v decrescente: a 1ª emitida é a mais recente.
                                    const versoes = await contractDocumentVersionService.listByOwner('CONTRACT', contract.id);
                                    const alvo = versoes.find(v => v.emitted);
                                    if (!alvo) {
                                        notify('Emita uma versão do documento do contrato antes de enviar para assinatura.', 'error');
                                        return;
                                    }
                                    // A mesma versão não vai aos dois provedores ao mesmo tempo.
                                    if (alvo.assinatura_envelope_id && (alvo.signature_status === 'SENT' || alvo.signature_status === 'SIGNED')) {
                                        notify(`A versão v${alvo.v} já está ${alvo.signature_status === 'SIGNED' ? 'assinada' : 'em assinatura'} no portal.`, 'error');
                                        return;
                                    }
                                    notify('Enviando para ZapSign…', 'info');
                                    // Bucket privado: baixa por URL assinada (storage_path, ou o caminho
                                    // extraído da URL pública antiga gravada em `url`).
                                    const blob = await baixarArquivoAssinado(BUCKET_DOCUMENTOS, alvo.storage_path || alvo.url);
                                    const base64 = await new Promise<string>((res, rej) => {
                                        const fr = new FileReader();
                                        fr.onload = () => res((fr.result as string).split(',')[1]);
                                        fr.onerror = rej;
                                        fr.readAsDataURL(blob);
                                    });
                                    await contractService.sendForSignature(
                                        contract.id,
                                        contract.organization_id,
                                        base64,
                                        `Contrato ${contract.number} — ${contract.title} (v${alvo.v})`,
                                        signers
                                    );
                                    const updated = await contractService.getContractById(contract.id);
                                    if (updated) setContract(updated);
                                    notify('Contrato enviado para assinatura!', 'success');
                                } catch (e) {
                                    notify(`Erro: ${e instanceof Error ? e.message : 'Tente novamente.'}`, 'error');
                                }
                            }}
                            onRefreshStatus={async () => {
                                if (!contract.signature_token) return;
                                try {
                                    await contractService.getSignatureStatus(contract.signature_token);
                                    const updated = await contractService.getContractById(contract.id);
                                    if (updated) setContract(updated);
                                    notify('Status atualizado.', 'info');
                                } catch (e) {
                                    notify(`Erro ao consultar status: ${e instanceof Error ? e.message : ''}`, 'error');
                                }
                            }}
                        />
                    </div>
                </div>
            )}

            {/* Tab: Itens do Contrato */}
            {activeTab === 'items' && (
                <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-300">
                    {itemsSubTab === 'itens' && (<>
                    {/* §4 — KpiCard canônico, uma cor semântica por métrica.
                        Antes eram três cards reimplementados à mão. */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-3">
                        <KpiCard shadow={false} size="sm" label="Total orçado (WBS)" color="blue"
                            icon={<Layers className="w-4 h-4" />}
                            value={`R$ ${totalBudgeted.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} />
                        <KpiCard shadow={false} size="sm" label="Total contratado" color="indigo"
                            icon={<FileText className="w-4 h-4" />}
                            value={`R$ ${totalContracted.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} />
                        {(() => {
                            const diff = totalBudgeted - totalContracted;
                            const percent = totalBudgeted > 0 ? (diff / totalBudgeted) * 100 : 0;
                            return (
                                <KpiCard
                                    shadow={false}
                                    size="sm"
                                    label={diff >= 0 ? 'Economia gerada' : 'Excesso de custo'}
                                    color={diff >= 0 ? 'emerald' : 'red'}
                                    icon={<TrendingUp className="w-4 h-4" />}
                                    value={`${diff >= 0 ? '+' : ''} R$ ${diff.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${percent.toFixed(1)}%)`}
                                />
                            );
                        })()}
                    </div>

                    {/* §5.2 — toolbar e tabela num único card (escala compacta §16) */}
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden flex flex-col">
                        {/* §5.2 — toolbar acoplada: busca à esquerda, controles de
                            coluna à direita. As ações da planilha moram na barra de
                            botões §5.3, acima. */}
                        <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row gap-2.5 items-center">
                            <div className="flex items-center gap-2 px-2 shrink-0">
                                <Layers className="w-4 h-4 shrink-0 text-blue-600" />
                                <h3 className="text-sm font-semibold text-gray-900">Itens do orçamento</h3>
                                {itensDoOrcamento.length > 0 && (
                                    <span className="text-sm font-normal text-gray-400 whitespace-nowrap">
                                        {itensDoOrcamento.length} {itensDoOrcamento.length === 1 ? 'item' : 'itens'}
                                    </span>
                                )}
                            </div>
                            <div className="flex-1 relative w-full">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Buscar por código WBS, descrição ou unidade..."
                                    value={itemsSearch}
                                    onChange={(e) => setItemsSearch(e.target.value)}
                                    className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                />
                            </div>
                            <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                <ColumnConfigButton
                                    columns={ITEMS_COLUMNS.filter(c => c.key !== 'actions')}
                                    visibleColumns={itemsColumns.visibleColumns}
                                    showColumnConfig={itemsColumns.showColumnConfig}
                                    onToggleShow={() => itemsColumns.setShowColumnConfig(!itemsColumns.showColumnConfig)}
                                    onToggleColumn={itemsColumns.toggleColumn}
                                    onReset={itemsColumns.resetColumns}
                                />
                            </div>
                        </div>

                        {/* §12 — empty state fora da tabela: dentro do card acoplado (§5.2)
                            vai sem moldura própria, e fora da célula não conflita com o §7 */}
                        {itensDoOrcamento.length === 0 ? (
                            <div className="text-center py-12">
                                <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum item do orçamento</h3>
                                <p className="text-sm text-gray-500 mb-6">Importe itens do orçamento da obra. Itens fora do orçamento vão em "Itens avulsos", abaixo.</p>
                                <button onClick={() => setIsBudgetPickerOpen(true)} className="text-blue-600 text-sm font-medium hover:underline">
                                    Importar do orçamento
                                </button>
                            </div>
                        ) : sortedItems.length === 0 ? (
                            <div className="text-center py-12">
                                <Search className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum item encontrado</h3>
                                <p className="text-sm text-gray-500">Tente ajustar o termo da busca.</p>
                            </div>
                        ) : (
                        /* §6.5 — rolagem própria para o thead sticky funcionar */
                        <div className="overflow-auto max-h-[70vh]">
                            <table className="w-full text-left border-collapse">
                                {/* §6.2 sentence case + §6.3 toda coluna ordenável + §6.6 px-6 e
                                    border-r em todo cabeçalho. Siglas (WBS, C, O) seguem
                                    maiúsculas — exceção do §6.2. */}
                                <thead>
                                    <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        {ITEMS_COLUMNS.filter(c => c.key !== 'actions' && vi.includes(c.key)).map(c => (
                                            <SortableHeader
                                                key={c.key}
                                                colKey={c.key}
                                                label={c.label}
                                                uppercase={false}
                                                sortColumn={itemsColumns.sortColumn}
                                                sortDirection={itemsColumns.sortDirection}
                                                onSort={itemsColumns.handleColumnSort}
                                                className={`px-6 py-2 border-r border-gray-100 ${ITEM_COL_ALIGN[c.key] || 'text-left'} ${ITEM_COL_TINT[c.key] || ''}`}
                                            />
                                        ))}
                                        {/* §6 — "Ações" é <th> cru: precisa repetir text-table-header/font-semibold */}
                                        <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {sortedItems.map((item) => (
                                        <tr key={item.id} className="hover:bg-blue-50/50 transition-colors group">
                                            {/* §8: código/AVULSO viram texto simples — sem pílula, fundo ou uppercase */}
                                            {vi.includes('wbs') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal">
                                                    {item.budget_item_id === 'AVULSO' || (!item.budget_item_id) ? (
                                                        <span className="flex items-center gap-1.5 text-orange-600">
                                                            <Package className="w-3.5 h-3.5 shrink-0" /> Avulso
                                                        </span>
                                                    ) : (
                                                        <span className="text-gray-600">{item.budget_item_id}</span>
                                                    )}
                                                </td>
                                            )}
                                            {vi.includes('description') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100">
                                                    <div className="flex flex-col">
                                                        <p className="text-sm font-normal text-gray-700 leading-tight">{item.description}</p>
                                                        <div className="flex items-center gap-3 mt-1">
                                                            <p className="text-xs text-gray-400 font-medium">ID: {item.id.slice(0, 8)}</p>
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleViewItemHistory(item);
                                                                }}
                                                                className="flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors"
                                                                title="Ver Histórico de Medições"
                                                            >
                                                                <History className="w-3 h-3" /> Histórico
                                                            </button>
                                                        </div>
                                                    </div>
                                                </td>
                                            )}
                                            {vi.includes('unit') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-center text-sm font-normal text-gray-600">
                                                    {item.unit}
                                                </td>
                                            )}
                                            {vi.includes('quantity') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-normal text-gray-600">
                                                    {item.quantity.toLocaleString()}
                                                </td>
                                            )}
                                            {/* §7: valor financeiro é o único caso com font-medium */}
                                            {vi.includes('unit_c') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-medium text-gray-800">
                                                    R$ {item.unit_price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                </td>
                                            )}
                                            {vi.includes('unit_o') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right bg-blue-50/10 text-sm font-medium text-blue-600">
                                                    {(() => {
                                                        const bItem = activeBudget.find(b => b.id === item.budget_item_id);
                                                        if (!bItem) return <span className="font-normal text-gray-400">—</span>;
                                                        return <>R$ {bItem.sinapiItem.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</>;
                                                    })()}
                                                </td>
                                            )}
                                            {vi.includes('total_c') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-medium text-gray-800">
                                                    R$ {item.total_price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                </td>
                                            )}
                                            {vi.includes('total_o') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right bg-blue-50/10 text-sm font-medium text-blue-600">
                                                    {(() => {
                                                        const bItem = activeBudget.find(b => b.id === item.budget_item_id);
                                                        if (!bItem) return <span className="font-normal text-gray-400">—</span>;
                                                        const totalBudgeted = bItem.sinapiItem.price * item.quantity;
                                                        return <>R$ {totalBudgeted.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</>;
                                                    })()}
                                                </td>
                                            )}
                                            {vi.includes('saving') && (
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right bg-emerald-50/10">
                                                    {(() => {
                                                        const bItem = activeBudget.find(b => b.id === item.budget_item_id);
                                                        if (!bItem) return <span className="text-sm font-normal text-gray-400">—</span>;
                                                        const saving = (bItem.sinapiItem.price - item.unit_price) * item.quantity;
                                                        const percent = ((bItem.sinapiItem.price - item.unit_price) / bItem.sinapiItem.price) * 100;
                                                        return (
                                                            <div className="flex flex-col items-end">
                                                                <p className={`text-sm font-medium ${saving >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                                                    {saving >= 0 ? '+' : ''} R$ {saving.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                                </p>
                                                                <p className={`text-xs font-medium ${saving >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                                                                    {saving >= 0 ? '↓' : '↑'} {Math.abs(percent).toFixed(1)}%
                                                                </p>
                                                            </div>
                                                        );
                                                    })()}
                                                </td>
                                            )}
                                            {/* §9 — coluna de ações SEMPRE visível (nada de opacity-0 group-hover) */}
                                            <td className="px-6 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                    {/* Item do orçamento: quantidade e preço vêm da importação.
                                                        Avulso se edita na seção "Itens avulsos", abaixo. */}
                                                    <ActionIconButton
                                                        kind="edit"
                                                        tone="attention"
                                                        onClick={() => { /* desabilitado — ver title */ }}
                                                        title="Item importado do orçamento: edição ainda não disponível — remova e importe de novo para mudar"
                                                        disabled
                                                    />
                                                    <ActionIconButton kind="delete" title="Remover Item" onClick={() => handleDeleteItem(item.id)} />
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        )}
                    </div>

                    {/* Itens avulsos — fora do orçamento da obra. Seção própria, como em
                        Suprimentos › Pedidos (pedido de 2026-09-30): régua acoplada
                        §5.2 com título, contagem e a ação da seção; tabela no mesmo card. */}
                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                        <div className="p-2 border-b border-gray-100 bg-white flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 px-2">
                                <Package className="w-4 h-4 shrink-0 text-orange-500" />
                                <h3 className="text-sm font-semibold text-gray-900">Itens avulsos</h3>
                                {itensAvulsos.length > 0 && (
                                    <span className="text-sm font-normal text-gray-400 whitespace-nowrap">
                                        {itensAvulsos.length} {itensAvulsos.length === 1 ? 'item' : 'itens'}
                                    </span>
                                )}
                            </div>
                            {/* §17 compacto; laranja = ação desta seção, não a primária da tela (igual a Pedidos) */}
                            <button
                                type="button"
                                onClick={() => abrirAvulso(null)}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-[6px] text-[13px] font-medium transition-all active:scale-95 shrink-0"
                            >
                                <Plus className="w-[15px] h-[15px]" />
                                Item avulso
                            </button>
                        </div>
                        {itensAvulsos.length === 0 ? (
                            <div className="text-center py-12">
                                <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                <h4 className="text-base font-bold text-gray-900 mb-2">Nenhum item avulso</h4>
                                <p className="text-sm text-gray-500">Use o botão acima para incluir itens que não estão no orçamento da obra.</p>
                            </div>
                        ) : (
                            <div className="overflow-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                            <th className="px-6 py-2 border-r border-gray-100">Código</th>
                                            <th className="px-6 py-2 border-r border-gray-100">Descrição</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-center">Unid.</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-right">Qtd.</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-right">Preço unit.</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-right">Total</th>
                                            <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {itensAvulsos.map(item => (
                                            <tr key={item.id} className="hover:bg-blue-50/50 transition-colors">
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">
                                                    {item.budget_item_id && item.budget_item_id !== 'AVULSO' ? item.budget_item_id : '—'}
                                                </td>
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">{item.description}</td>
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-center text-sm font-normal text-gray-600">{item.unit}</td>
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-normal text-gray-600">{item.quantity.toLocaleString('pt-BR')}</td>
                                                {/* §7: valor financeiro é o único caso com font-medium */}
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-medium text-gray-800">
                                                    R$ {item.unit_price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                </td>
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-medium text-gray-800">
                                                    R$ {item.total_price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                </td>
                                                <td className="px-6 py-2.5 text-right">
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        <ActionIconButton kind="edit" tone="attention" title="Editar item avulso" onClick={() => abrirAvulso(item)} />
                                                        <ActionIconButton kind="delete" title="Remover item" onClick={() => handleDeleteItem(item.id)} />
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    </>)}

                    {/* Matriz de fornecimento (Fase 8.1 — Anexo II, Cl.11) — sub-aba própria. */}
                    {itemsSubTab === 'fornecimento' && (
                        <StandardTable<ContractSupplyMatrixItem>
                            storageKey="contract:supplyMatrix"
                            searchScope={contract?.id}
                            columns={SUPPLY_MATRIX_COLUMNS}
                            rows={supplyMatrixItems}
                            rowKey={r => r.id}
                            searchText={r => [r.item, r.supplies, r.transports, r.stores, r.installs, r.admissible_loss].filter(Boolean).join(' ')}
                            searchPlaceholder="Buscar por item ou responsável..."
                            sortValue={(key, r) => ((r as unknown as Record<string, string | undefined>)[key] ?? '').toLowerCase()}
                            renderCell={(key, r) => {
                                const v = (r as unknown as Record<string, string | undefined>)[key];
                                return (
                                    <span className={`block truncate text-sm font-normal ${key === 'item' ? 'text-gray-700' : 'text-gray-600'}`} title={v || undefined}>
                                        {v || '—'}
                                    </span>
                                );
                            }}
                            actions={{
                                width: 110,
                                render: r => (
                                    <div className="flex items-center justify-end gap-1.5">
                                        <ActionIconButton kind="edit" title="Editar item da matriz" onClick={() => setSupplyMatrixModal({ open: true, editing: r })} />
                                        <ActionIconButton kind="delete" title="Excluir item da matriz" onClick={() => handleDeleteSupplyMatrixItem(r)} />
                                    </div>
                                ),
                            }}
                            empty={{
                                icon: <Package className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                                title: 'Nenhum item na matriz de fornecimento',
                                subtitle: 'Use "Adicionar item" para registrar quem fornece, transporta, guarda e instala cada item (Anexo II).',
                            }}
                        />
                    )}

                    {/* Matriz de interfaces (Fase 8.1 — Anexo I) — sub-aba própria. Era uma
                        lista de botões cinza; agora é tabela, como a matriz de fornecimento. */}
                    {itemsSubTab === 'interfaces' && (
                        <StandardTable<ContractInterface>
                            storageKey="contract:interfaces"
                            searchScope={contract?.id}
                            columns={INTERFACE_COLUMNS}
                            rows={contractInterfaces}
                            rowKey={r => r.id}
                            searchText={r => [r.interface_event, r.primary_responsible, r.support, r.deadline_trigger, r.evidence].filter(Boolean).join(' ')}
                            searchPlaceholder="Buscar por evento ou responsável..."
                            sortValue={(key, r) => ((r as unknown as Record<string, string | undefined>)[key] ?? '').toLowerCase()}
                            renderCell={(key, r) => {
                                const v = (r as unknown as Record<string, string | undefined>)[key];
                                return (
                                    <span className={`block truncate text-sm font-normal ${key === 'interface_event' ? 'text-gray-700' : 'text-gray-600'}`} title={v || undefined}>
                                        {v || '—'}
                                    </span>
                                );
                            }}
                            actions={{
                                width: 110,
                                render: r => (
                                    <div className="flex items-center justify-end gap-1.5">
                                        <ActionIconButton kind="edit" title="Editar interface" onClick={() => setInterfaceModal({ open: true, editing: r })} />
                                        <ActionIconButton kind="delete" title="Excluir interface" onClick={() => handleDeleteInterface(r)} />
                                    </div>
                                ),
                            }}
                            empty={{
                                icon: <ArrowUpRight className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                                title: 'Nenhuma interface cadastrada',
                                subtitle: 'Use "Adicionar interface" para registrar os eventos que dependem de mais de uma parte e quem responde por eles (Anexo I).',
                            }}
                        />
                    )}
                </div>
            )}

            {/* Tab: Aditivos */}
            {activeTab === 'addendums' && (
                <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-300">
                    <div className="flex justify-between items-center mb-2">
                        <div>
                            <h3 className="text-xl font-medium text-gray-900 tracking-tight flex items-center gap-3">
                                Aditivos Contratuais <span className="text-sm font-normal text-blue-600">{addendums.length} total</span>
                            </h3>
                            <p className="text-xs font-medium text-gray-400 mt-1">Gestão de alterações de valor, prazo e escopo.</p>
                        </div>
                        <button
                            onClick={() => setIsAddendumModalOpen(true)}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all active:scale-95 shrink-0 font-medium text-[13px] group"
                        >
                            <Plus className="w-4 h-4 group-hover:rotate-90 transition-transform" />
                            Solicitar Novo Aditivo
                        </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {addendums.length === 0 ? (
                            <div className="col-span-2 bg-white rounded-[10px] p-20 text-center border-2 border-dashed border-gray-100">
                                <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-6">
                                    <History className="w-10 h-10 text-gray-200" />
                                </div>
                                <h3 className="text-xl font-medium text-gray-900 tracking-tight">Sem histórico de aditivos</h3>
                                <p className="text-gray-400 text-sm mt-2 font-medium">Este contrato ainda mantém seus termos originais.</p>
                            </div>
                        ) : addendums.map((addendum) => (
                            <div key={addendum.id} className="bg-white p-8 rounded-[10px] border border-gray-100 shadow-sm hover:shadow-xl hover:shadow-blue-900/5 transition-all group relative overflow-hidden">
                                <div className={`absolute top-0 right-0 w-32 h-32 bg-${addendum.status === 'Aprovado' ? 'emerald' : 'amber'}-500/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-700`} />

                                <div className="flex justify-between items-start mb-6 relative z-10">
                                    <div>
                                        <p className="text-xs font-medium text-blue-500 mb-1">Aditivo {addendum.number}</p>
                                        <h4 className="text-lg font-medium text-gray-900 leading-tight">{addendum.description}</h4>
                                    </div>
                                    <span className={`px-2 py-1 rounded-lg text-xs font-medium ${addendum.status === 'Aprovado' ? 'bg-emerald-100 text-emerald-800' :
                                        addendum.status === 'Pendente' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'
                                        }`}>
                                        {addendum.status}
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-4 mb-8 bg-gray-50 p-6 rounded-[10px] relative z-10">
                                    <div className="space-y-1">
                                        <p className="text-xs font-medium text-gray-400">Impacto Financeiro</p>
                                        <p className={`text-lg font-medium tracking-tighter ${addendum.value_impact > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                                            {addendum.value_impact > 0 ? '+' : ''} R$ {addendum.value_impact.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-xs font-medium text-gray-400">Nova Data Término</p>
                                        <p className="text-lg font-medium text-gray-900 tracking-tighter">
                                            {addendum.new_end_date ? new Date(addendum.new_end_date + 'T12:00:00').toLocaleDateString('pt-BR') : 'N/A'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between text-xs font-medium text-gray-400 border-t border-gray-50 pt-4 relative z-10">
                                    <div className="flex flex-col gap-1">
                                        <span className="opacity-60">Solicitado em:</span>
                                        <span className="text-gray-900">{new Date(addendum.created_at || '').toLocaleDateString('pt-BR')}</span>
                                    </div>
                                    {addendum.status === 'Aprovado' ? (
                                        <div className="flex items-center gap-2 text-emerald-600 bg-emerald-50 px-4 py-2 rounded-[6px]">
                                            <CheckCircle2 className="w-3 h-3" />
                                            <span>Aprovado em {new Date(addendum.approved_at || '').toLocaleDateString('pt-BR')}</span>
                                        </div>
                                    ) : (
                                        <button
                                            onClick={() => handleApproveAddendum(addendum.id)}
                                            className="h-9 px-3.5 bg-emerald-600 text-white rounded-[6px] hover:bg-emerald-700 transition-all font-medium text-[13px] active:scale-95 shrink-0 flex items-center gap-1.5"
                                        >
                                            <CheckCircle2 className="w-3 h-3" />
                                            Aprovar Aditivo
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Tab: Medições */}
            {activeTab === 'measurements' && (
                <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-300">
                    <div className="flex justify-between items-center mb-2">
                        <div>
                            <h3 className="text-xl font-medium text-gray-900 tracking-tight flex items-center gap-3">
                                Diário de Medições <span className="text-sm font-normal text-emerald-600">{measurements.length} registradas</span>
                            </h3>
                            <p className="text-xs font-medium text-gray-400 mt-1">Acompanhamento da execução física e liberação de pagamentos.</p>
                        </div>
                        <button
                            onClick={() => {
                                setEditingMeasurement(null);
                                setEditingMeasurementItems([]);
                                setIsMeasurementModalOpen(true);
                            }}
                            className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all active:scale-95 shrink-0 font-medium text-[13px] group"
                        >
                            <BarChart3 className="w-4 h-4 group-hover:scale-110 transition-transform" />
                            Nova Medição de Período
                        </button>
                    </div>

                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden flex flex-col">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                    <th className="px-6 py-2 border-r border-gray-100 text-left">ID / período</th>
                                    <th className="px-6 py-2 border-r border-gray-100 text-left">Status</th>
                                    <th className="px-6 py-2 border-r border-gray-100 text-right">Valor medido</th>
                                    <th className="px-6 py-2 border-r border-gray-100 text-right">Retenções</th>
                                    <th className="px-6 py-2 border-r border-gray-100 text-right">Valor líquido</th>
                                    <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50 text-gray-700">
                                {measurements.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="px-8 py-20 text-center">
                                            <p className="text-sm font-bold text-gray-400">Nenhuma medição realizada para este contrato.</p>
                                        </td>
                                    </tr>
                                ) : measurements.map((m) => (
                                    <tr key={m.id} className="hover:bg-blue-50/20 transition-all group">
                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                            <div className="flex items-center gap-4">
                                                <div className="w-10 h-10 bg-gray-50 rounded-[6px] flex items-center justify-center text-gray-400 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-sm">
                                                    <BarChart3 className="w-5 h-5" />
                                                </div>
                                                <div>
                                                    <p className="text-xs font-medium text-blue-500 mb-0.5">Medição #{m.number}</p>
                                                    <p className="text-sm font-medium text-gray-900 group-hover:text-blue-600 transition-colors">
                                                        {new Date(m.period_start + 'T12:00:00').toLocaleDateString('pt-BR')} a {new Date(m.period_end + 'T12:00:00').toLocaleDateString('pt-BR')}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-6 font-normal text-sm">
                                            <div className="flex flex-col gap-1">
                                                <span className={`inline-flex px-2 py-1 rounded-lg text-[13px] font-medium w-fit ${
                                                    m.status === 'Paga' ? 'bg-green-100 text-green-800' :
                                                    m.status === 'Processada' ? 'bg-blue-100 text-blue-800' :
                                                    m.status === 'Em Análise' ? 'bg-purple-100 text-purple-800' :
                                                    m.status === 'Cancelada' ? 'bg-gray-100 text-gray-500' :
                                                    'bg-amber-100 text-amber-800'
                                                }`}>
                                                    {m.status}
                                                </span>
                                                {m.rejection_reason && (
                                                    <span className="text-xs text-red-500 font-medium max-w-[160px] truncate" title={m.rejection_reason}>
                                                        ↩ {m.rejection_reason}
                                                    </span>
                                                )}
                                                {m.approved_by && m.status === 'Processada' && (
                                                    <span className="text-xs text-blue-500 font-medium">
                                                        ✓ {m.approved_by}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-6 text-right font-normal text-sm text-gray-700">
                                            R$ {m.total_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-6 py-6 text-right font-normal text-sm text-red-600">
                                            - R$ {m.retention_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right">
                                            <p className="text-base font-medium text-gray-900 tracking-tighter">R$ {m.net_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                                        </td>
                                        <td className="px-6 py-6 border-l border-gray-50">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {/* Workflow de aprovação — só para contratos por medição */}
                                                {contract.billing_mode === 'MEDICAO' && m.status === 'Pendente' && (
                                                    <button
                                                        onClick={e => { e.stopPropagation(); handleSubmitMeasurementForReview(m.id); }}
                                                        disabled={measurementActionBusy === m.id}
                                                        className="flex items-center gap-1 px-3 py-1.5 bg-purple-600 text-white rounded-lg text-xs font-medium hover:bg-purple-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                                                        title="Enviar para conferência/aprovação"
                                                    >
                                                        <Send className="w-3 h-3" /> Enviar
                                                    </button>
                                                )}
                                                {contract.billing_mode === 'MEDICAO' && m.status === 'Em Análise' && (
                                                    <>
                                                        <button
                                                            onClick={e => { e.stopPropagation(); handleApproveMeasurement(m.id); }}
                                                            disabled={measurementActionBusy === m.id}
                                                            className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                                                            title="Aprovar medição e liberar financeiro"
                                                        >
                                                            <CheckCircle2 className="w-3 h-3" /> Aprovar
                                                        </button>
                                                        <button
                                                            onClick={e => { e.stopPropagation(); setRejectModal({ measurementId: m.id }); setRejectReason(''); }}
                                                            disabled={measurementActionBusy === m.id}
                                                            className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-600 border border-red-200 rounded-lg text-xs font-medium hover:bg-red-600 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap"
                                                            title="Rejeitar e devolver para correção"
                                                        >
                                                            <XCircleIcon className="w-3 h-3" /> Rejeitar
                                                        </button>
                                                    </>
                                                )}
                                                {m.invoice_url && (
                                                    <button
                                                        type="button"
                                                        onClick={e => { e.stopPropagation(); abrirDocumento(m.invoice_url); }}
                                                        className="w-8 h-8 rounded-lg flex items-center justify-center bg-gray-50 text-emerald-600 hover:bg-emerald-600 hover:text-white transition-all shadow-sm border border-emerald-100/50"
                                                        title="Ver Nota Fiscal (NF)"
                                                    >
                                                        <FileText className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                {m.status === 'Pendente' && (
                                                    <button
                                                        onClick={e => { e.stopPropagation(); handleEditMeasurement(m); }}
                                                        className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-300 hover:text-blue-600 hover:bg-white transition-all shadow-sm"
                                                        title="Editar medição"
                                                    >
                                                        <Edit3 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            {measurements.length > 1 && (() => {
                                const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
                                const totVal = measurements.reduce((s, m) => s + (m.total_value || 0), 0);
                                const totRet = measurements.reduce((s, m) => s + (m.retention_value || 0), 0);
                                const totNet = measurements.reduce((s, m) => s + (m.net_value || 0), 0);
                                return (
                                    <tfoot>
                                        <tr className="border-t-2 border-gray-200 bg-gray-50/80">
                                            {/* §7.2 — py-2.5 também na linha de totais */}
                                            <td className="px-6 py-2.5 text-sm font-medium text-gray-500">
                                                Total ({measurements.length} medições)
                                            </td>
                                            <td />
                                            <td className="px-6 py-2.5 text-right text-sm font-medium text-gray-900">
                                                R$ {fmt(totVal)}
                                            </td>
                                            <td className="px-6 py-2.5 text-right text-sm font-medium text-red-600">
                                                - R$ {fmt(totRet)}
                                            </td>
                                            <td className="px-6 py-2.5 text-right text-sm font-medium text-gray-900">
                                                R$ {fmt(totNet)}
                                            </td>
                                            <td />
                                        </tr>
                                    </tfoot>
                                );
                            })()}
                        </table>
                    </div>
                </div>
            )}

            {/* Tab: Financeiro (lançamentos gerados pelo contrato) */}
            {activeTab === 'financeiro' && (() => {
                const statusLabel: Record<string, string> = {
                    PENDING: 'Pendente', PAID: 'Pago', CONCILIATED: 'Conciliado', CANCELLED: 'Cancelado'
                };
                // §8 — status é texto colorido simples: sem pílula, sem fundo, sem uppercase.
                const statusClass: Record<string, string> = {
                    PENDING: 'text-amber-700',
                    PAID: 'text-green-800',
                    CONCILIATED: 'text-blue-700',
                    CANCELLED: 'text-gray-500',
                };
                const sourceLabel: Record<string, string> = {
                    CONTRACT_AVISTA: 'À Vista', CONTRACT_PARCELADO: 'Parcela', CONTRACT_RECURRING: 'Recorrência', CONTRACT_MEASUREMENT: 'Medição',
                };
                const totalGeral = financialEntries.reduce((s, e) => s + (e.amount || 0), 0);
                const totalPago = financialEntries.filter(e => e.status === 'PAID' || e.status === 'CONCILIATED').reduce((s, e) => s + (e.amount || 0), 0);
                const totalPendente = financialEntries.filter(e => e.status === 'PENDING').reduce((s, e) => s + (e.amount || 0), 0);

                // §5.1 — busca por descrição, origem e status.
                const termo = financeSearch.trim().toLowerCase();
                const filteredEntries = termo
                    ? financialEntries.filter(e =>
                        (e.description || '').toLowerCase().includes(termo) ||
                        (sourceLabel[e.source_system] || e.source_system).toLowerCase().includes(termo) ||
                        (statusLabel[e.status] || e.status).toLowerCase().includes(termo))
                    : financialEntries;

                // §6.3 — toda coluna de valor único ordena pelo cabeçalho.
                const sortedEntries = [...filteredEntries].sort((a, b) => {
                    const col = financeColumns.sortColumn;
                    const dir = financeColumns.sortDirection === 'asc' ? 1 : -1;
                    if (!col) return a.transaction_date.localeCompare(b.transaction_date);
                    if (col === 'amount') return (a.amount - b.amount) * dir;
                    if (col === 'date') return a.transaction_date.localeCompare(b.transaction_date) * dir;
                    const txt: Record<string, string> = {
                        description: (a.description || ''), source: sourceLabel[a.source_system] || a.source_system,
                        status: statusLabel[a.status] || a.status,
                    };
                    const txtB: Record<string, string> = {
                        description: (b.description || ''), source: sourceLabel[b.source_system] || b.source_system,
                        status: statusLabel[b.status] || b.status,
                    };
                    return (txt[col] || '').localeCompare(txtB[col] || '') * dir;
                });
                const visibleFinCols = financeColumns.visibleColumns;

                return (
                    // Dados Gerais: 12px entre os cards, o ritmo do Resumo (5bdda9b8).
                    <div className={`${financeSubTab === 'dados' ? 'space-y-3' : 'space-y-6'} animate-in slide-in-from-bottom-4 duration-300`}>
                        {/* Sub-aba Dados Gerais: condições financeiras do contrato —
                            Valores, Condições de Pagamento e Centro de Custo e
                            Orçamento. Editáveis aqui (e só aqui): é o que define os
                            lançamentos da sub-aba Parcelas. Tipo de Contrato e
                            Natureza classificam o contrato, não o dinheiro: vivem
                            no Resumo. */}
                        {financeSubTab === 'dados' && (
                        <ContractModal
                            key={`financeiro-${contract.organization_id}`}
                            isOpen
                            variant="inline"
                            sections={FINANCEIRO_FORM_SECTIONS}
                            cardPorSecao
                            barraDeAcoes={barraFinanceiro}
                            initialData={contract}
                            projectId={contract.project_id ?? ''}
                            organizationId={contract.organization_id ?? orgIdProp}
                            direction={(contract as any).direction}
                            domain={(contract as any).domain}
                            onClose={() => { /* embutido: não há o que fechar */ }}
                            onToast={notify}
                            onSubmit={async (data) => {
                                const updated = await contractService.updateContract(contract.id, data);
                                setContract(updated);
                                // Salvar re-sincroniza as parcelas (À Vista/Parcelado) —
                                // a sub-aba Parcelas mostra o resultado sem reabrir.
                                await recarregarParcelas(updated);
                            }}
                        />
                        )}

                        {/* Retenção de Garantia (Fase 5.2 — CP-08/Cl.18) — era aba
                            própria; vive aqui desde 2026-09-28, junto das
                            condições financeiras do contrato. */}
                        {financeSubTab === 'dados' && (
                        // Card próprio, no mesmo desenho dos blocos do formulário acima
                        // (pedido de 17/10/2026: "separe os cards como na aba Resumo").
                        <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-4">
                            <div className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3">
                                <div className="flex items-center gap-2">
                                    <HandCoins className="w-4 h-4 text-blue-600" />
                                    <h3 className="text-sm font-semibold text-gray-900">Retenção de Garantia</h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setReleaseModal(true)}
                                    disabled={!retentionLedger || retentionLedger.balance <= 0}
                                    title={!retentionLedger || retentionLedger.balance <= 0 ? 'Não há saldo retido para liberar.' : undefined}
                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    Liberar Retenção
                                </button>
                            </div>
                            <p className="text-xs text-gray-500">Valores retidos do contrato até liberação (provisória ou definitiva).</p>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <KpiCard label="RETIDO" value={`R$ ${fmt(retentionLedger?.total_retained ?? 0)}`} icon={<HandCoins className="w-5 h-5" />} color="gray" />
                                <KpiCard label="LIBERADO" value={`R$ ${fmt(retentionLedger?.total_released ?? 0)}`} icon={<CheckCircle2 className="w-5 h-5" />} color="emerald" />
                                <KpiCard label="SALDO RETIDO" value={`R$ ${fmt(retentionLedger?.balance ?? 0)}`} icon={<HandCoins className="w-5 h-5" />} color="amber" />
                            </div>

                            <div className="rounded-[10px] border border-gray-100 overflow-hidden">
                                {retentionReleases.length === 0 ? (
                                    <div className="text-center py-12">
                                        <HandCoins className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                        <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma liberação registrada</h3>
                                        <p className="text-sm text-gray-500">Use "Liberar Retenção" quando houver saldo retido.</p>
                                    </div>
                                ) : (
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                <th className="px-6 py-2 border-r border-gray-100 text-left">Tipo</th>
                                                <th className="px-6 py-2 border-r border-gray-100 text-left">Data</th>
                                                <th className="px-6 py-2 text-right">Valor</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-200">
                                            {retentionReleases.map(r => (
                                                <tr key={r.id} className="hover:bg-blue-50/50 transition-colors">
                                                    <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">
                                                        {RETENTION_RELEASE_KIND_LABELS[r.kind]}
                                                    </td>
                                                    <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">
                                                        {new Date(r.released_at + 'T12:00:00').toLocaleDateString('pt-BR')}
                                                    </td>
                                                    <td className="px-6 py-2.5 text-right text-sm font-medium text-gray-800">R$ {fmt(r.amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                        )}

                        {/* Sub-aba Parcelas: os lançamentos gerados pelo contrato.
                            §18 — a ação de lançar mora na barra de botões §5.3
                            ("Lançar Financeiro"); repetir aqui era o mesmo botão duas vezes. */}
                        {financeSubTab === 'parcelas' && (<>
                        <div className="mb-2">
                            <h3 className="text-xl font-medium text-gray-900 tracking-tight flex items-center gap-3">
                                Lançamentos Financeiros <span className="text-sm font-normal text-emerald-600">{financialEntries.length} registro(s)</span>
                            </h3>
                            <p className="text-xs font-medium text-gray-400 mt-1">Boletos, parcelas e valores gerados a partir deste contrato no módulo Financeiro.</p>
                        </div>

                        <div className={`grid grid-cols-1 md:grid-cols-2 ${conferencia?.aplica ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-4 mb-3`}>
                            <KpiCard label="TOTAL LANÇADO" value={`R$ ${fmt(totalGeral)}`} icon={<DollarSign className="w-5 h-5" />} color="blue" />
                            <KpiCard label="PAGO / CONCILIADO" value={`R$ ${fmt(totalPago)}`} icon={<CheckCircle2 className="w-5 h-5" />} color="emerald" />
                            <KpiCard label="PENDENTE" value={`R$ ${fmt(totalPendente)}`} icon={<Clock className="w-5 h-5" />} color="amber" />
                            {/* Parcelas × Valor Atual (26/10/2026): recorrente e medição não têm total a casar. */}
                            {conferencia?.aplica && (
                                <KpiCard
                                    label="SALDO VS. CONTRATO"
                                    value={conferencia.situacao === 'confere' ? 'Confere'
                                        : conferencia.situacao === 'faltam' ? `Faltam R$ ${fmt(conferencia.saldo)}`
                                        : `Excedem R$ ${fmt(-conferencia.saldo)}`}
                                    sub={`Contrato R$ ${fmt(conferencia.valorContrato)} · Parcelas R$ ${fmt(conferencia.somaParcelas)}`}
                                    icon={<Scale className="w-5 h-5" />}
                                    color={conferencia.situacao === 'confere' ? 'emerald' : 'red'}
                                />
                            )}
                        </div>

                        {/* Aviso de divergência — com a causa provável e a correção a um clique. */}
                        {conferencia?.aplica && conferencia.situacao !== 'confere' && (
                            <div className="flex flex-col md:flex-row md:items-center gap-3 px-4 py-3 mb-3 bg-red-50 border border-red-100 rounded-[10px]">
                                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                                <p className="flex-1 text-sm text-red-700">
                                    {conferencia.situacao === 'faltam'
                                        ? `As parcelas somam R$ ${fmt(conferencia.somaParcelas)} e o contrato vale R$ ${fmt(conferencia.valorContrato)}: faltam R$ ${fmt(conferencia.saldo)} em parcelas.`
                                        : `As parcelas somam R$ ${fmt(conferencia.somaParcelas)} e o contrato vale R$ ${fmt(conferencia.valorContrato)}: excedem em R$ ${fmt(-conferencia.saldo)}.`}
                                    {conferencia.aditivosSemParcela.length > 0 && (
                                        <> {conferencia.aditivosSemParcela.length === 1 ? 'O aditivo' : 'Os aditivos'}{' '}
                                            {conferencia.aditivosSemParcela.map(a => `${a.numero} (+R$ ${fmt(a.valor)})`).join(', ')}{' '}
                                            {conferencia.aditivosSemParcela.length === 1 ? 'mudou o valor do contrato e não virou parcela.' : 'mudaram o valor do contrato e não viraram parcela.'}</>
                                    )}
                                </p>
                                {/* span: botão desligado não mostra o title em todo navegador */}
                                <span className="inline-flex shrink-0" title={motivoFechado ?? undefined}>
                                    <button
                                        type="button"
                                        onClick={() => setCorrigindoDivergencia(true)}
                                        disabled={!!motivoFechado}
                                        className="flex items-center gap-1.5 h-9 px-3.5 bg-white text-red-700 border border-red-200 rounded-[6px] text-[13px] font-medium hover:bg-red-100 transition-all active:scale-95 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
                                    >
                                        <Scale className="w-[15px] h-[15px]" />
                                        Corrigir divergência
                                    </button>
                                </span>
                            </div>
                        )}

                        {/* §5.2 — toolbar acoplada: busca à esquerda, colunas à direita, tabela no mesmo card */}
                        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                            <div className="p-2 border-b border-gray-100 bg-white flex flex-col md:flex-row gap-2.5 items-center">
                                <div className="flex-1 relative w-full">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                    <input
                                        type="text"
                                        placeholder="Buscar por descrição, origem ou status..."
                                        value={financeSearch}
                                        onChange={(e) => setFinanceSearch(e.target.value)}
                                        className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                                {/* Gerador (26/10/2026): pelo Valor Atual, mantendo as pagas. Recorrente/medição não. */}
                                {conferencia?.aplica && (
                                    <span className="inline-flex shrink-0" title={motivoFechado ?? 'Gerar as parcelas a partir do valor do contrato (as pagas ficam)'}>
                                        <button
                                            type="button"
                                            onClick={() => setGerandoParcelas(true)}
                                            disabled={!!motivoFechado}
                                            className="flex items-center gap-1.5 h-9 px-3.5 bg-white text-blue-700 border border-gray-200 rounded-[6px] text-[13px] font-medium hover:bg-blue-50 transition-all active:scale-95 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
                                        >
                                            <ListPlus className="w-[15px] h-[15px]" />
                                            Gerar parcelas
                                        </button>
                                    </span>
                                )}
                                <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
                                    <ColumnConfigButton
                                        columns={FINANCE_DATA_COLUMNS}
                                        visibleColumns={financeColumns.visibleColumns}
                                        showColumnConfig={financeColumns.showColumnConfig}
                                        onToggleShow={() => financeColumns.setShowColumnConfig(!financeColumns.showColumnConfig)}
                                        onToggleColumn={financeColumns.toggleColumn}
                                        onReset={financeColumns.resetColumns}
                                    />
                                    {/* §6.1.2 — auto-ajuste SOB COMANDO; arrastar o divisor do
                                        cabeçalho redimensiona, duplo clique restaura o padrão. */}
                                    <button
                                        type="button"
                                        onClick={() => financeWidths.autoFit()}
                                        className="p-1.5 pointer-coarse:p-2 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
                                        title="Ajustar largura das colunas ao conteúdo"
                                    >
                                        <MoveHorizontal className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            {loadingFinancialEntries ? (
                                <div className="text-center py-12">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                                    <p className="mt-2 text-gray-500">Carregando...</p>
                                </div>
                            ) : financialEntries.length === 0 ? (
                                <div className="text-center py-12">
                                    <DollarSign className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum lançamento financeiro</h3>
                                    <p className="text-sm text-gray-500">Use "Lançar Financeiro" na barra de ações para gerar as parcelas/boletos.</p>
                                </div>
                            ) : sortedEntries.length === 0 ? (
                                <div className="text-center py-12">
                                    <Search className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum lançamento encontrado</h3>
                                    <p className="text-sm text-gray-500">Tente ajustar o termo da busca.</p>
                                </div>
                            ) : (
                                <div className="overflow-auto max-h-[70vh]">
                                    <table
                                        ref={financeWidths.tableRef}
                                        data-fixas={1}
                                        className={`text-left ${financeWidths.transborda ? 'tabela-fixa' : 'border-collapse'}`}
                                        style={{
                                            tableLayout: 'fixed',
                                            width: FINANCE_DATA_COLUMNS.filter(c => visibleFinCols.includes(c.key)).reduce((t, c) => t + financeWidths.getWidth(c.key), 0)
                                                + financeWidths.getWidth('actions'),
                                            minWidth: '100%',
                                        }}
                                    >
                                        {/* §6.1.1 — espaçador ANTES de "Ações": a folga do minWidth fica no meio. */}
                                        <colgroup>
                                            {FINANCE_DATA_COLUMNS.filter(c => visibleFinCols.includes(c.key)).map(c => (
                                                <col key={c.key} data-col-key={c.key} style={{ width: `${financeWidths.getWidth(c.key)}px` }} />
                                            ))}
                                            <col />
                                            <col data-col-key="actions" style={{ width: `${financeWidths.getWidth('actions')}px` }} />
                                        </colgroup>
                                        <thead>
                                            <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                                {FINANCE_DATA_COLUMNS.filter(c => visibleFinCols.includes(c.key)).map(c => (
                                                    <SortableHeader
                                                        key={c.key}
                                                        colKey={c.key}
                                                        label={c.label}
                                                        uppercase={false}
                                                        sortColumn={financeColumns.sortColumn}
                                                        sortDirection={financeColumns.sortDirection}
                                                        onSort={financeColumns.handleColumnSort}
                                                        className={`px-6 py-2 border-r border-gray-100 last:border-r-0 ${c.key === 'amount' ? 'text-right' : 'text-left'}`}
                                                    >
                                                        <financeWidths.ResizeHandle colKey={c.key} />
                                                    </SortableHeader>
                                                ))}
                                                <th aria-hidden="true" className="border-r border-gray-100"></th>
                                                <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-700">Ações</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-200">
                                            {sortedEntries.map((e) => {
                                                const alteracao = descreverAlteracaoManual(e);
                                                const alteracaoVencimento = descreverVencimentoManual(e);
                                                // Botão desligado sempre diz o motivo (span: o ActionIconButton
                                                // desligado tem pointer-events-none e esconderia o title).
                                                const motivoTravado = (oQue: 'o valor' | 'o vencimento') => parcelaBaixada(e)
                                                    ? `Parcela já paga ou conciliada — estorne no financeiro antes de alterar ${oQue}.`
                                                    : e.status !== 'PENDING'
                                                        ? `Parcela cancelada — não há ${oQue === 'o valor' ? 'valor' : 'vencimento'} a alterar.`
                                                        : null;
                                                const travadoValor = motivoTravado('o valor');
                                                const travadoVencimento = motivoTravado('o vencimento');
                                                return (
                                                <tr key={e.id} className="hover:bg-blue-50/50 transition-colors group">
                                                    {visibleFinCols.includes('date') && (
                                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600">
                                                            {new Date(e.transaction_date + 'T12:00:00').toLocaleDateString('pt-BR')}
                                                            {/* Identificação do vencimento alterado à mão (24/10/2026):
                                                                quem, quando e a data que o contrato tinha gerado, no hover. */}
                                                            {alteracaoVencimento && (
                                                                <span className="flex items-center gap-1 text-xs font-normal text-amber-700 mt-0.5" title={alteracaoVencimento}>
                                                                    <CalendarClock className="w-3 h-3 shrink-0" />
                                                                    Alterado manualmente
                                                                </span>
                                                            )}
                                                        </td>
                                                    )}
                                                    {visibleFinCols.includes('description') && (
                                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">{e.description || '—'}</td>
                                                    )}
                                                    {visibleFinCols.includes('source') && (
                                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600">
                                                            {sourceLabel[e.source_system] || e.source_system}
                                                        </td>
                                                    )}
                                                    {visibleFinCols.includes('status') && (
                                                        <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                            <span className={`text-sm font-normal ${statusClass[e.status] || 'text-gray-600'}`}>
                                                                {statusLabel[e.status] || e.status}
                                                            </span>
                                                        </td>
                                                    )}
                                                    {visibleFinCols.includes('amount') && (
                                                        <td className={`px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right text-sm font-medium ${e.direction === 'CREDIT' ? 'text-emerald-600' : 'text-gray-800'}`}>
                                                            {e.direction === 'DEBIT' ? '- ' : ''}R$ {fmt(e.amount)}
                                                            {/* Identificação da parcela alterada à mão (pedido de 19/10/2026):
                                                                quem, quando e o valor que o contrato tinha gerado, no hover. */}
                                                            {alteracao && (
                                                                <span className="flex items-center justify-end gap-1 text-xs font-normal text-amber-700 mt-0.5" title={alteracao}>
                                                                    <PencilLine className="w-3 h-3 shrink-0" />
                                                                    Alterado manualmente
                                                                </span>
                                                            )}
                                                        </td>
                                                    )}
                                                    <td aria-hidden="true" className="border-r border-gray-100"></td>
                                                    <td className="px-6 py-2.5 text-right">
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            {travadoVencimento ? (
                                                                <span className="inline-flex" title={travadoVencimento}>
                                                                    <ActionIconButton kind="reschedule" title={travadoVencimento} disabled />
                                                                </span>
                                                            ) : (
                                                                <ActionIconButton kind="reschedule" title="Alterar vencimento" onClick={() => setVencimentoEmEdicao(e)} />
                                                            )}
                                                            {travadoValor ? (
                                                                <span className="inline-flex" title={travadoValor}>
                                                                    <ActionIconButton kind="edit" title={travadoValor} disabled />
                                                                </span>
                                                            ) : (
                                                                <ActionIconButton kind="edit" title="Alterar valor" onClick={() => setParcelaEmEdicao(e)} />
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                                );
                                            })}
                                        </tbody>
                                        {conferencia?.aplica && (
                                            <tfoot>
                                                <tr className="bg-gray-50 border-t-2 border-gray-200">
                                                    <td colSpan={FINANCE_DATA_COLUMNS.filter(c => visibleFinCols.includes(c.key)).length + 2} className="px-6 py-2.5 text-sm text-gray-700">
                                                        <span className="text-xs font-semibold text-gray-500 mr-2">Total</span>
                                                        Parcelas <span className="font-medium text-gray-800">R$ {fmt(conferencia.somaParcelas)}</span>
                                                        {' · '}Contrato <span className="font-medium text-gray-800">R$ {fmt(conferencia.valorContrato)}</span>
                                                        {' · '}Saldo{' '}
                                                        <span className={`font-medium ${conferencia.situacao === 'confere' ? 'text-emerald-700' : 'text-red-600'}`}>
                                                            {conferencia.situacao === 'confere' ? 'confere'
                                                                : conferencia.situacao === 'faltam' ? `faltam R$ ${fmt(conferencia.saldo)}`
                                                                : `excedem R$ ${fmt(-conferencia.saldo)}`}
                                                        </span>
                                                    </td>
                                                </tr>
                                            </tfoot>
                                        )}
                                    </table>
                                </div>
                            )}
                        </div>

                        {/* Faturas de Consumo (só contrato recorrente) — era aba
                            própria; vive aqui desde 2026-09-28, junto dos
                            lançamentos que o contrato gera. */}
                        {contract.is_recurring && (
                        <div className="space-y-6">
                            <div className="flex justify-between items-center mb-2">
                                <div>
                                    <h3 className="text-xl font-medium text-gray-900 tracking-tight flex items-center gap-3">
                                        Histórico de Consumo <span className="text-sm font-normal text-blue-600">{utilityBills.length} faturas</span>
                                    </h3>
                                    <p className="text-xs font-medium text-gray-400 mt-1">Gerencie os pagamentos mensais deste contrato recorrente.</p>
                                </div>
                                <button
                                    onClick={() => {
                                        setEditingUtilityBill(null);
                                        setIsUtilityBillModalOpen(true);
                                    }}
                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all active:scale-95 shrink-0 font-medium text-[13px] group"
                                >
                                    <Plus className="w-4 h-4 group-hover:scale-110 transition-transform" />
                                    Lançar Fatura
                                </button>
                            </div>

                            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden flex flex-col">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                            <th className="px-6 py-2 border-r border-gray-100 text-left">Mês ref.</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-left">Status</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-left">Vencimento</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-right">Consumo</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-right">Valor total</th>
                                            <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-50 text-gray-700">
                                        {utilityBills.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className="px-8 py-20 text-center">
                                                    <p className="text-sm font-bold text-gray-400">Nenhuma fatura registrada para este contrato.</p>
                                                </td>
                                            </tr>
                                        ) : utilityBills.map((bill) => (
                                            <tr key={bill.id} className="hover:bg-blue-50/20 transition-all group">
                                                <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-10 h-10 bg-gray-50 rounded-[6px] flex items-center justify-center text-gray-400 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-sm">
                                                            <BarChart3 className="w-5 h-5" />
                                                        </div>
                                                        <div>
                                                            <p className="text-sm font-medium text-gray-900 group-hover:text-blue-600 transition-colors">
                                                                {/* Meio-dia local: 'AAAA-MM-01' puro vira meia-noite UTC e, no fuso do Brasil, o mês anterior. */}
                                                                {new Date(String(bill.reference_month).slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-6 font-normal text-sm">
                                                    <span className={`px-2 py-1 rounded-lg text-table-body font-medium ${bill.status === 'Pago' ? 'bg-green-100 text-green-800' :
                                                        bill.status === 'Atrasado' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                                                        }`}>
                                                        {bill.status}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-6 font-normal text-sm text-gray-700">
                                                    {bill.due_date ? new Date(bill.due_date + 'T12:00:00').toLocaleDateString('pt-BR') : 'N/A'}
                                                </td>
                                                <td className="px-6 py-6 text-right font-normal text-sm text-gray-700">
                                                    {bill.consumption_metric ? bill.consumption_metric.toLocaleString('pt-BR') : '-'}
                                                </td>
                                                <td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-right">
                                                    <p className="text-base font-medium text-gray-900 tracking-tighter">R$ {bill.total_value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                                                </td>
                                                <td className="px-6 py-6 border-l border-gray-50 flex items-center gap-2">
                                                    <ActionIconButton
                                                        kind="edit"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setEditingUtilityBill(bill);
                                                            setIsUtilityBillModalOpen(true);
                                                        }}
                                                    />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        )}
                        </>)}
                    </div>
                );
            })()}

            {/* Tab: Penalidades (Fase 5.3 — CP-09/CP-10/Cl.23/Cl.31) */}
            {activeTab === 'penalties' && contract && (() => {
                const penaltyStatusColor = PENALTY_STATUS_COLORS;
                const penaltyStatusLabel = PENALTY_STATUS_LABELS;
                return (
                    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-300">
                        <div className="mb-2">
                            <h3 className="text-xl font-medium text-gray-900 tracking-tight flex items-center gap-3">
                                <AlertCircle className="w-5 h-5 text-red-500" /> Penalidades <span className="text-sm font-normal text-red-600">{penalties.length} registro(s)</span>
                            </h3>
                            <p className="text-xs font-medium text-gray-400 mt-1">Moratórias, compensatórias e ocorrências de SST/compliance deste contrato.</p>
                        </div>

                        <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                            <div className="p-2 border-b border-gray-100 bg-white flex items-center justify-end">
                                <button
                                    type="button"
                                    onClick={() => setPenaltyModal(true)}
                                    className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95 shrink-0"
                                >
                                    <Plus className="w-[15px] h-[15px]" /> Notificar Penalidade
                                </button>
                            </div>
                            {penalties.length === 0 ? (
                                <div className="text-center py-12">
                                    <AlertCircle className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma penalidade registrada</h3>
                                    <p className="text-sm text-gray-500">Use "Notificar Penalidade" para abrir uma ocorrência.</p>
                                </div>
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                            <th className="px-6 py-2 border-r border-gray-100 text-left">Tipo</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-left">Motivo</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-left">Status</th>
                                            <th className="px-6 py-2 border-r border-gray-100 text-right">Valor</th>
                                            <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-500">Ações</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-200">
                                        {penalties.map(p => (
                                            <tr key={p.id} className="hover:bg-red-50/20 transition-all">
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">{PENALTY_KIND_LABELS[p.kind]}</td>
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700 max-w-xs truncate">{p.reason}</td>
                                                <td className="px-6 py-2.5 border-r border-gray-100">
                                                    <span className={`text-sm font-normal ${penaltyStatusColor[p.status]}`}>{penaltyStatusLabel[p.status]}</span>
                                                </td>
                                                <td className="px-6 py-2.5 border-r border-gray-100 text-right text-sm font-medium text-gray-800">R$ {fmt(p.amount)}</td>
                                                <td className="px-6 py-2.5 text-right">
                                                    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                        {p.status === 'NOTIFICADA' && (
                                                            <>
                                                                <button
                                                                    onClick={async () => { setFase5Busy(true); try { await contractPenaltyService.cure(p.id); await loadContractData(); } finally { setFase5Busy(false); } }}
                                                                    disabled={fase5Busy}
                                                                    className="text-xs font-medium text-emerald-600 hover:text-emerald-800 disabled:opacity-50"
                                                                >
                                                                    Aceitar Cura
                                                                </button>
                                                                <button
                                                                    onClick={async () => { setFase5Busy(true); try { await contractPenaltyService.apply(p.id); await loadContractData(); } finally { setFase5Busy(false); } }}
                                                                    disabled={fase5Busy}
                                                                    className="text-xs font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                                                                >
                                                                    Aplicar
                                                                </button>
                                                            </>
                                                        )}
                                                        {(p.status === 'NOTIFICADA' || p.status === 'CANCELADA') && (
                                                            <ActionIconButton
                                                                kind="delete"
                                                                title="Excluir Penalidade"
                                                                disabled={fase5Busy}
                                                                onClick={async () => {
                                                                    const ok = await confirm({
                                                                        title: 'Excluir penalidade?',
                                                                        message: `"${PENALTY_KIND_LABELS[p.kind]}" de R$ ${fmt(p.amount)}. Esta ação não pode ser desfeita.`,
                                                                        variant: 'danger',
                                                                        confirmLabel: 'Excluir',
                                                                    });
                                                                    if (!ok) return;
                                                                    setFase5Busy(true);
                                                                    try { await contractPenaltyService.remove(p.id); await loadContractData(); }
                                                                    finally { setFase5Busy(false); }
                                                                }}
                                                            />
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                );
            })()}

            {/* Tab: Avaliação de Desempenho (Fase 7.3 — Manual §17) */}
            {activeTab === 'evaluation' && contract && (
                <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-300">
                    <div className="mb-2">
                        <h3 className="text-xl font-medium text-gray-900 tracking-tight flex items-center gap-3">
                            <BarChart3 className="w-5 h-5 text-violet-500" /> Avaliação de Desempenho <span className="text-sm font-normal text-violet-600">{evaluations.length} registro(s)</span>
                        </h3>
                        <p className="text-xs font-medium text-gray-400 mt-1">Notas periódicas de desempenho do fornecedor neste contrato.</p>
                    </div>

                    <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                        <div className="p-2 border-b border-gray-100 bg-white flex items-center justify-end">
                            <button
                                type="button"
                                onClick={() => setEvaluationModal(true)}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 transition-all font-medium text-[13px] active:scale-95 shrink-0"
                            >
                                <Plus className="w-[15px] h-[15px]" /> Nova Avaliação
                            </button>
                        </div>
                        {evaluations.length === 0 ? (
                            <div className="text-center py-12">
                                <BarChart3 className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                                <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhuma avaliação registrada</h3>
                                <p className="text-sm text-gray-500">Use "Nova Avaliação" para registrar uma nota periódica.</p>
                            </div>
                        ) : (
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                                        <th className="px-6 py-2 border-r border-gray-100 text-left">Período</th>
                                        <th className="px-6 py-2 text-right">Nota</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {evaluations.map(ev => (
                                        <tr key={ev.id} className="hover:bg-blue-50/50 transition-colors">
                                            <td className="px-6 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">
                                                {ev.period || '—'}{ev.critical_occurrence ? ' · ocorrência crítica' : ''}
                                            </td>
                                            <td className="px-6 py-2.5 text-right">
                                                <span className={`text-sm font-normal ${ev.weighted < 2 ? 'text-red-600' : ev.weighted < 3 ? 'text-amber-600' : 'text-emerald-600'}`}>{ev.weighted.toFixed(2)}</span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            )}

            {/* Modals */}
            {avulsoModalConfig.open && (
                <AvulsoItemModal
                    initial={avulsoModalConfig.initial}
                    onConfirm={(item) => handleConfirmAvulso(item, avulsoModalConfig.editingId)}
                    onClose={() => setAvulsoModalConfig({ open: false, editingId: null, initial: null })}
                />
            )}

            <BudgetPickerModal
                isOpen={isBudgetPickerOpen}
                onClose={() => setIsBudgetPickerOpen(false)}
                onSelect={handleSelectBudgetItem}
                budget={activeBudget}
                wbs={projectSettings?.wbs}
            />

            {isMeasurementModalOpen && contract && (
                <ContractMeasurementModal
                    isOpen={isMeasurementModalOpen}
                    onClose={() => {
                        setIsMeasurementModalOpen(false);
                        setEditingMeasurement(null);
                        setEditingMeasurementItems([]);
                    }}
                    contract={contract}
                    items={items}
                    addendums={addendums.filter(a => a.status === 'Aprovado')}
                    onSuccess={loadContractData}
                    initialData={editingMeasurement || undefined}
                    initialItems={editingMeasurementItems}
                />
            )}

            {isAddendumModalOpen && contract && (
                <ContractAddendumModal
                    isOpen={isAddendumModalOpen}
                    onClose={() => setIsAddendumModalOpen(false)}
                    contract={contract}
                    onSuccess={loadContractData}
                />
            )}

            {isUtilityBillModalOpen && contract && (
                <UtilityBillModal
                    isOpen={isUtilityBillModalOpen}
                    onClose={() => {
                        setIsUtilityBillModalOpen(false);
                        setEditingUtilityBill(null);
                    }}
                    contract={contract}
                    onSuccess={loadContractData}
                    initialData={editingUtilityBill || undefined}
                />
            )}

            {contract && (
                <ContractGuaranteeModal
                    isOpen={guaranteeModal.open}
                    onClose={() => setGuaranteeModal({ open: false, editing: null })}
                    contract={contract}
                    onSuccess={loadContractData}
                    initialData={guaranteeModal.editing}
                />
            )}

            {contract && (
                <ContractPenaltyModal
                    isOpen={penaltyModal}
                    onClose={() => setPenaltyModal(false)}
                    contract={contract}
                    onSuccess={loadContractData}
                />
            )}

            {contract && (
                <ContractRetentionReleaseModal
                    isOpen={releaseModal}
                    onClose={() => setReleaseModal(false)}
                    contract={contract}
                    ledger={retentionLedger}
                    onSuccess={loadContractData}
                />
            )}

            {/* Financeiro › Parcelas › Alterar valor (19/10/2026). */}
            <AlterarValorParcelaSheet
                parcela={parcelaEmEdicao}
                onClose={() => setParcelaEmEdicao(null)}
                onSalvar={handleSalvarValorParcela}
            />

            {/* Financeiro › Parcelas › Corrigir divergência / Gerar parcelas (26/10/2026). */}
            {contract && conferencia?.aplica && (
                <>
                    <CorrigirDivergenciaSheet
                        open={corrigindoDivergencia}
                        contrato={contract}
                        conferencia={conferencia}
                        parcelas={financialEntries}
                        aditivos={addendums}
                        onClose={() => setCorrigindoDivergencia(false)}
                        onAplicado={aposCorrecao}
                    />
                    <GerarParcelasSheet
                        open={gerandoParcelas}
                        contrato={contract}
                        valorContrato={conferencia.valorContrato}
                        parcelas={financialEntries}
                        onClose={() => setGerandoParcelas(false)}
                        onAplicado={aposCorrecao}
                    />
                </>
            )}

            {/* Financeiro › Parcelas › Alterar vencimento (24/10/2026). */}
            <AlterarVencimentoParcelaSheet
                parcela={vencimentoEmEdicao}
                onClose={() => setVencimentoEmEdicao(null)}
                onSalvar={handleSalvarVencimentoParcela}
            />

            {contract && (
                <ContractRiskModal
                    isOpen={riskModal}
                    onClose={() => setRiskModal(false)}
                    contract={contract}
                    onSuccess={loadContractData}
                    initialData={riskAssessment}
                />
            )}

            {contract && (
                <ContractLaborQuestionnaireModal
                    isOpen={laborModal}
                    onClose={() => setLaborModal(false)}
                    contract={contract}
                    onSuccess={loadContractData}
                    initialData={laborQuestionnaire}
                />
            )}

            {contract && (
                <ContractDocumentRequirementModal
                    isOpen={docReqModal.open}
                    onClose={() => setDocReqModal({ open: false, editing: null })}
                    contract={contract}
                    onSuccess={loadContractData}
                    initialData={docReqModal.editing}
                />
            )}

            {contract && (
                <ContractAcceptanceModal
                    isOpen={acceptanceModal.open}
                    onClose={() => setAcceptanceModal({ open: false, kind: 'PROVISORIO' })}
                    contract={contract}
                    onSuccess={loadContractData}
                    defaultKind={acceptanceModal.kind}
                />
            )}

            {contract && (
                <ContractTechnicalResponsibilityModal
                    isOpen={technicalModal.open}
                    onClose={() => setTechnicalModal({ open: false, editing: null })}
                    contract={contract}
                    onSuccess={loadContractData}
                    initialData={technicalModal.editing}
                />
            )}

            {contract && (
                <ContractEvaluationModal
                    isOpen={evaluationModal}
                    onClose={() => setEvaluationModal(false)}
                    contract={contract}
                    supplierId={contract.supplier_id}
                    onSuccess={loadContractData}
                />
            )}

            {contract && (
                <ContractSupplyMatrixModal
                    isOpen={supplyMatrixModal.open}
                    onClose={() => setSupplyMatrixModal({ open: false, editing: null })}
                    contract={contract}
                    onSuccess={recarregarMatrizes}
                    initialData={supplyMatrixModal.editing}
                />
            )}

            {contract && (
                <ContractInterfaceModal
                    isOpen={interfaceModal.open}
                    onClose={() => setInterfaceModal({ open: false, editing: null })}
                    contract={contract}
                    onSuccess={recarregarMatrizes}
                    initialData={interfaceModal.editing}
                />
            )}

            {selectedHistoryItem && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 md:p-12 animate-in fade-in duration-300">
                    <div className="absolute inset-0 bg-gray-900/60 backdrop-blur-md" onClick={() => setSelectedHistoryItem(null)} />

                    <div className="bg-white w-full max-w-4xl rounded-[10px] shadow-2xl overflow-hidden relative z-10 flex flex-col max-h-[85vh]">
                        {/* Header */}
                        <div className="bg-[#0B1727] p-8 text-white relative shrink-0">
                            <div className="flex justify-between items-start">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 bg-blue-600 rounded-[6px] shadow-lg shadow-blue-500/20">
                                            <History className="w-5 h-5 text-white" />
                                        </div>
                                        <div>
                                            <p className="text-xs font-medium text-blue-400">Rastreabilidade de Item</p>
                                            <h2 className="text-2xl font-black tracking-tight leading-tight">{selectedHistoryItem.description}</h2>
                                        </div>
                                    </div>
                                    <p className="text-gray-400 font-medium text-xs mt-2">ID: {selectedHistoryItem.id}</p>
                                </div>
                                <button
                                    onClick={() => setSelectedHistoryItem(null)}
                                    className="p-3 bg-white/5 hover:bg-white/10 rounded-[6px] transition-all text-gray-400 hover:text-white border border-white/10"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="grid grid-cols-3 gap-6 mt-8 p-4 bg-white/5 rounded-[10px] border border-white/10">
                                <div>
                                    <p className="text-xs font-medium text-gray-400 mb-1">Total Contratado</p>
                                    <p className="text-lg font-medium">{selectedHistoryItem.quantity.toLocaleString()} {selectedHistoryItem.unit}</p>
                                </div>
                                <div>
                                    <p className="text-xs font-medium text-blue-400 mb-1">Total Medido</p>
                                    <p className="text-lg font-medium text-blue-400">
                                        {itemHistory.reduce((acc, h) => acc + h.item.quantity_executed, 0).toLocaleString()} {selectedHistoryItem.unit}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs font-medium text-emerald-400 mb-1">Saldo Remanescente</p>
                                    <p className="text-lg font-medium text-emerald-400">
                                        {(selectedHistoryItem.quantity - itemHistory.reduce((acc, h) => acc + h.item.quantity_executed, 0)).toLocaleString()} {selectedHistoryItem.unit}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* List */}
                        <div className="flex-1 overflow-y-auto p-8 bg-gray-50">
                            <div className="space-y-4">
                                {itemHistory.length === 0 ? (
                                    <div className="text-center py-20">
                                        <History className="w-12 h-12 text-gray-200 mx-auto mb-4" />
                                        <p className="text-gray-400 font-bold">Nenhuma medição encontrada para este item.</p>
                                    </div>
                                ) : itemHistory.map((h, idx) => (
                                    <div key={h.measurement.id} className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm flex justify-between items-center group hover:border-blue-200 transition-all">
                                        <div className="flex items-center gap-4">
                                            <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center font-medium text-xs">
                                                #{h.measurement.number}
                                            </div>
                                            <div>
                                                <p className="text-sm font-medium text-gray-900 tracking-tight">
                                                    Executado: <span className="text-blue-600">{h.item.quantity_executed.toLocaleString()} {selectedHistoryItem.unit}</span>
                                                </p>
                                                <div className="flex items-center gap-3 text-xs text-gray-400 font-medium">
                                                    <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {new Date(h.measurement.measurement_date).toLocaleDateString('pt-BR')}</span>
                                                    <span>Alocado: R$ {h.item.value_executed.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex flex-col gap-3">
                                            {h.item.attachment_urls && h.item.attachment_urls.length > 0 ? (
                                                <div className="flex flex-wrap gap-3">
                                                    {h.item.attachment_urls.map((url, idx) => (
                                                        <div key={idx} className="flex items-center gap-2 bg-gray-50 p-2 rounded-[10px] border border-gray-100 group/item">
                                                            {url.match(/\.(mp4|webm|ogg)$/i) ? (
                                                                <div className="relative group/vid">
                                                                    <VideoAssinado
                                                                        bucket={BUCKET_DOCUMENTOS}
                                                                        valor={url}
                                                                        className="w-16 h-12 object-cover rounded-lg border border-gray-100"
                                                                    />
                                                                    <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 group-hover/vid:opacity-100 transition-opacity rounded-lg">
                                                                        <Video className="w-3 h-3 text-white" />
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <ImagemAssinada
                                                                    bucket={BUCKET_DOCUMENTOS}
                                                                    valor={url}
                                                                    className="w-16 h-12 object-cover rounded-lg border border-gray-100 hover:scale-110 transition-transform cursor-pointer"
                                                                    onClick={() => abrirDocumento(url)}
                                                                    alt="Medição"
                                                                />
                                                            )}

                                                            <button
                                                                type="button"
                                                                onClick={() => abrirDocumento(url)}
                                                                className="flex items-center gap-2 px-3 py-2 bg-blue-50 text-blue-700 rounded-[6px] text-xs font-medium hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                                                            >
                                                                {url.match(/\.(mp4|webm|ogg)$/i) ? <Video className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                                                                Ver
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <span className="text-xs font-medium text-gray-400 italic">Sem anexo</span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="p-8 bg-white border-t border-gray-100 shrink-0 text-center">
                            <button
                                onClick={() => setSelectedHistoryItem(null)}
                                className="px-10 py-3 bg-gray-900 text-white rounded-[10px] font-medium text-[13px] hover:bg-blue-600 transition-all shadow-xl shadow-gray-200"
                            >
                                Fechar Histórico
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Notification toast */}
            {notification && (
                <div className={`fixed bottom-6 right-6 z-[300] max-w-sm px-6 py-4 rounded-[10px] shadow-2xl font-medium text-sm animate-in fade-in slide-in-from-bottom-4 duration-300 flex items-center gap-3 ${
                    notification.type === 'success' ? 'bg-emerald-600 text-white' :
                    notification.type === 'error' ? 'bg-red-600 text-white' :
                    'bg-gray-900 text-white'
                }`}>
                    <span>{notification.message}</span>
                    {/* Fica sobre o canto inferior direito — onde mora o "Salvar
                        alterações" do formulário embutido —, então dá para
                        dispensar na hora, sem esperar o timer. */}
                    <button
                        onClick={() => { window.clearTimeout(notificationTimer.current); setNotification(null); }}
                        className="shrink-0 opacity-70 hover:opacity-100 transition-opacity"
                        aria-label="Fechar aviso"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* §14 — a confirmação destrutiva é o useConfirm() global; o modal
                inline `pendingConfirm` que existia aqui foi removido. */}

            {/* Modal: PDF via Template */}
            {templatePdfModal && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-gray-900/50 backdrop-blur-sm">
                    <div className="bg-white rounded-[10px] shadow-2xl p-8 max-w-sm w-full space-y-5 border border-gray-100">
                        <div>
                            <h3 className="text-base font-semibold text-gray-900">Gerar PDF via Modelo</h3>
                            <p className="text-xs text-gray-400 mt-1">As variáveis serão preenchidas automaticamente com os dados do contrato.</p>
                        </div>
                        <div className="space-y-2">
                            {contractTemplates.map(t => (
                                <button
                                    key={t.id}
                                    onClick={() => handleGeneratePDFFromTemplate(t)}
                                    disabled={generatingTemplatePdf}
                                    className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-blue-50 border border-gray-100 hover:border-blue-200 rounded-[10px] text-left transition-colors disabled:opacity-50"
                                >
                                    <div>
                                        <p className="text-sm font-medium text-gray-900">{t.name}</p>
                                        {t.description && <p className="text-xs text-gray-400 mt-0.5">{t.description}</p>}
                                    </div>
                                    <FileDown size={15} className="text-blue-600 shrink-0" />
                                </button>
                            ))}
                        </div>
                        {generatingTemplatePdf && (
                            <p className="text-xs text-blue-600 text-center animate-pulse">Gerando PDF…</p>
                        )}
                        <button
                            onClick={() => setTemplatePdfModal(false)}
                            disabled={generatingTemplatePdf}
                            className="w-full py-2.5 bg-gray-100 text-gray-600 rounded-[6px] text-sm font-medium hover:bg-gray-200 disabled:opacity-50"
                        >
                            Cancelar
                        </button>
                    </div>
                </div>
            )}

            {/* Modal: Emitir documento via modelo .docx (.docx / PDF) */}
            {emitModalOpen && contract && (
                <EmitDocumentModal
                    organizationId={contract.organization_id || organization?.id || orgIdProp || ''}
                    contract={contract}
                    organization={organization}
                    onClose={() => setEmitModalOpen(false)}
                    onManageTemplates={() => { setEmitModalOpen(false); setDocxManagerOpen(true); }}
                    onFallbackPdf={() => { setEmitModalOpen(false); handleDownloadPDF(); }}
                    notify={notify}
                    // O documento gerado entra como rascunho no painel de
                    // documentos da aba Emissão — sem subir o arquivo de novo.
                    persistVersion
                    onVersionSaved={() => setDocsReloadKey(k => k + 1)}
                />
            )}
            {/* "Modelos de documento" não é montado aqui: é tela, e substitui o
                conteúdo deste contrato no early return antes do return principal. */}

            {/* Modal de Reajuste */}
            {reajusteModal && contract && (
                <div className="fixed inset-0 z-[200]">
                    <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => { setReajusteModal(false); setReajusteBase(''); setReajusteAtual(''); setReajusteNotes(''); }} />
                    <div className="absolute top-0 right-0 bottom-0 flex flex-col bg-white shadow-2xl w-full max-w-lg overflow-hidden border-l border-gray-200 animate-in slide-in-from-right duration-300">
                        {/* Header */}
                        <div className="border-b border-gray-100 bg-gray-50/50 flex justify-between items-start gap-6 shrink-0 px-8 py-6">
                            <div className="flex items-start gap-5 flex-1 min-w-0">
                                <div className="flex flex-col items-center gap-2 shrink-0">
                                    <div className="bg-blue-600 p-2.5 rounded-[6px] text-white shadow-lg shadow-blue-100 flex items-center justify-center w-12 h-12">
                                        <TrendingUp className="w-6 h-6" />
                                    </div>
                                    <div className="text-xs font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-100 shadow-sm text-center">
                                        AJUSTE
                                    </div>
                                </div>
                                <div className="flex-1 min-w-0 flex flex-col gap-1">
                                    <div className="flex items-center gap-3 flex-wrap">
                                        <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">Aplicar Reajuste</h2>
                                        <div className="flex items-center gap-1.5 px-2 py-0.5 bg-gray-100 rounded-md border border-gray-200 shadow-sm">
                                            <span className="text-[9px] font-black text-gray-400">Índice:</span>
                                            <span className="text-xs font-medium text-blue-600">{contract.reajuste_index}</span>
                                        </div>
                                    </div>
                                    <p className="text-sm text-gray-500 font-medium leading-tight">
                                        Informe os índices para calcular e aplicar o reajuste contratual.
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => { setReajusteModal(false); setReajusteBase(''); setReajusteAtual(''); setReajusteNotes(''); }}
                                className="text-gray-400 hover:text-gray-600 p-2 rounded-full hover:bg-gray-100 transition-colors"
                            >
                                <X className="w-6 h-6" />
                            </button>
                        </div>
                        {/* Body */}
                        <div className="px-8 py-6 space-y-4">
                            {reajusteSuggestion && (
                                <div className="p-3 bg-blue-50 rounded-[6px] text-xs text-blue-700 space-y-0.5">
                                    <p className="font-semibold">Valores preenchidos automaticamente do banco:</p>
                                    <p>Base: {reajusteSuggestion.base.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({reajusteSuggestion.baseMonth.slice(0, 7)})</p>
                                    <p>Atual: {reajusteSuggestion.atual.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({reajusteSuggestion.atualMonth.slice(0, 7)})</p>
                                </div>
                            )}
                            <div className="space-y-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1">Índice Base (data de referência)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={reajusteBase}
                                        onChange={e => setReajusteBase(e.target.value)}
                                        placeholder="ex: 2850.00"
                                        className="w-full rounded-[6px] border border-gray-300 px-4 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1">Índice Atual (hoje)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={reajusteAtual}
                                        onChange={e => setReajusteAtual(e.target.value)}
                                        placeholder="ex: 3010.00"
                                        className="w-full rounded-[6px] border border-gray-300 px-4 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                    />
                                </div>
                                {reajusteBase && reajusteAtual && parseFloat(reajusteBase) > 0 && parseFloat(reajusteAtual) > 0 && (
                                    <div className="p-3 bg-blue-50 rounded-[6px] text-xs text-blue-700">
                                        Fator: {(parseFloat(reajusteAtual) / parseFloat(reajusteBase)).toFixed(5)} ·{' '}
                                        {!contract.is_recurring && contract.payment_term_type === 'Parcelado'
                                            // Parcelado reajusta só o saldo (utils/reajusteParcelado.ts) —
                                            // o novo valor depende de quais parcelas estão em aberto.
                                            ? 'Sobem só as parcelas a vencer em aberto (pagas e com valor alterado à mão ficam como estão); o valor do contrato aumenta pelo acréscimo delas.'
                                            : `Novo valor: R$ ${(contract.current_value * parseFloat(reajusteAtual) / parseFloat(reajusteBase)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                                    </div>
                                )}
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1">Observação (opcional)</label>
                                    <input
                                        type="text"
                                        value={reajusteNotes}
                                        onChange={e => setReajusteNotes(e.target.value)}
                                        placeholder="ex: INCC-M Janeiro/2027"
                                        className="w-full rounded-[6px] border border-gray-300 px-4 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400"
                                    />
                                </div>
                            </div>
                        </div>
                        {/* Footer */}
                        <div className="flex items-center justify-end gap-3 px-8 py-5 border-t border-gray-100">
                            <button
                                onClick={() => { setReajusteModal(false); setReajusteBase(''); setReajusteAtual(''); setReajusteNotes(''); }}
                                className="px-5 py-2.5 bg-gray-100 text-gray-600 rounded-[6px] text-sm font-medium hover:bg-gray-200 transition-colors"
                            >
                                Cancelar
                            </button>
                            <Button
                                onClick={handleApplyReajuste}
                                disabled={applyingReajuste}
                            >
                                {applyingReajuste ? 'Aplicando…' : 'Aplicar Reajuste'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de rejeição de medição */}
            {rejectModal && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
                    <div className="bg-white rounded-[10px] shadow-2xl w-full max-w-md p-6 space-y-4">
                        <h3 className="text-base font-semibold text-gray-900">Rejeitar Medição</h3>
                        <p className="text-sm text-gray-500">Informe o motivo para devolver a medição ao emitente.</p>
                        <textarea
                            autoFocus
                            rows={3}
                            value={rejectReason}
                            onChange={e => setRejectReason(e.target.value)}
                            placeholder="Ex: Quantidades não conferem com o diário de obra..."
                            className="w-full rounded-[6px] border border-gray-300 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 resize-none bg-white enabled:hover:border-gray-400"
                        />
                        <div className="flex gap-3">
                            <button
                                onClick={() => { setRejectModal(null); setRejectReason(''); }}
                                className="flex-1 py-2.5 bg-gray-100 text-gray-600 rounded-[6px] text-sm font-medium hover:bg-gray-200 transition-colors"
                            >
                                Cancelar
                            </button>
                            <Button
                                variant="danger"
                                onClick={handleRejectMeasurement}
                                disabled={!rejectReason.trim() || measurementActionBusy !== null}
                                className="flex-1"
                            >
                                Confirmar Rejeição
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

// ─── UnitManagerModal ─────────────────────────────────────────────────────────
interface UnitManagerModalProps { units: string[]; onClose: (updated: string[]) => void; }
const UnitManagerModal: React.FC<UnitManagerModalProps> = ({ units: init, onClose }) => {
    const [units, setUnits] = React.useState<string[]>(init);
    const [newUnit, setNewUnit] = React.useState('');
    const [editingIdx, setEditingIdx] = React.useState<number | null>(null);
    const [editVal, setEditVal] = React.useState('');
    const [error, setError] = React.useState('');

    const handleAdd = () => {
        const t = newUnit.trim();
        if (!t) { setError('Digite uma unidade.'); return; }
        if (units.map(u => u.toLowerCase()).includes(t.toLowerCase())) { setError('Unidade já existe.'); return; }
        setUnits(prev => [...prev, t]);
        setNewUnit('');
        setError('');
    };

    const handleEditSave = () => {
        const t = editVal.trim();
        if (!t || editingIdx === null) return;
        setUnits(prev => prev.map((u, i) => i === editingIdx ? t : u));
        setEditingIdx(null);
    };

    const handleClose = () => { persistUnits(units); onClose(units); };

    return (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={handleClose}>
            <div className="bg-white rounded-[10px] shadow-2xl w-full max-w-sm mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="px-6 py-5 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                    <div>
                        <h2 className="text-base font-black text-gray-900">Gerenciar Unidades</h2>
                        <p className="text-xs font-bold text-gray-400 mt-0.5">Unidades de medida</p>
                    </div>
                    <button onClick={handleClose} className="p-2 hover:bg-gray-100 rounded-[6px] transition-all text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
                </div>
                <div className="p-6 space-y-4">
                    <div className="flex gap-2">
                        <input
                            type="text"
                            value={newUnit}
                            onChange={e => { setNewUnit(e.target.value); setError(''); }}
                            onKeyDown={e => e.key === 'Enter' && handleAdd()}
                            placeholder="Nova unidade..."
                            className="flex-1 rounded-[6px] border border-gray-300 px-3 h-9 text-sm focus:ring-2 focus:ring-blue-400 outline-none bg-white enabled:hover:border-gray-400"
                        />
                        <Button size="sm" onClick={handleAdd} className="whitespace-nowrap">
                            <Plus className="w-3.5 h-3.5" /> Adicionar
                        </Button>
                    </div>
                    {error && <p className="text-xs text-red-500 -mt-2">{error}</p>}
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {units.map((unit, i) => (
                            <div key={i} className="flex items-center gap-2 bg-gray-50 rounded-[6px] px-3 py-2">
                                {editingIdx === i ? (
                                    <input autoFocus type="text" value={editVal} onChange={e => setEditVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleEditSave()} className="flex-1 text-sm font-bold border border-blue-300 rounded-lg px-2 py-0.5 outline-none focus:ring-2 focus:ring-blue-400 bg-white" />
                                ) : (
                                    <span className="flex-1 text-sm font-bold text-gray-800">{unit}</span>
                                )}
                                {editingIdx === i ? (
                                    <button onClick={handleEditSave} className="p-1.5 pointer-coarse:p-2 text-blue-500 hover:bg-blue-50 rounded-lg transition-all"><CheckCircle2 className="w-3.5 h-3.5" /></button>
                                ) : (
                                    <ActionIconButton kind="edit" size="sm" onClick={() => { setEditingIdx(i); setEditVal(unit); }} />
                                )}
                                <ActionIconButton kind="delete" size="sm" onClick={() => setUnits(prev => prev.filter((_, j) => j !== i))} />
                            </div>
                        ))}
                    </div>
                </div>
                <div className="px-6 pb-6 flex justify-end">
                    <button onClick={handleClose} className="px-5 py-2.5 bg-gray-900 hover:bg-gray-800 text-white rounded-[6px] text-sm font-black transition-all">Concluído</button>
                </div>
            </div>
        </div>
    );
};

// ─── AvulsoItemModal ──────────────────────────────────────────────────────────
interface AvulsoItemModalProps {
    initial: AvulsoItem | null;
    onConfirm: (item: AvulsoItem) => void;
    onClose: () => void;
}

const AvulsoItemModal: React.FC<AvulsoItemModalProps> = ({ initial, onConfirm, onClose }) => {
    const isEditing = initial !== null;
    const [form, setForm] = React.useState<AvulsoItem>(initial ?? AVULSO_EMPTY);
    const [priceDigits, setPriceDigits] = React.useState(() => initial ? toCurrencyDigits(initial.unitPrice) : '0');
    const [units, setUnits] = React.useState<string[]>(loadUnits);
    const [showUnitManager, setShowUnitManager] = React.useState(false);
    const [pickerOpen, setPickerOpen] = React.useState(false);
    const [formError, setFormError] = React.useState<string | null>(null);
    const [saveToBase, setSaveToBase] = React.useState(false);
    const [databases, setDatabases] = React.useState<CustomDatabase[]>([]);
    const [selectedDatabaseId, setSelectedDatabaseId] = React.useState<string>('');
    const [savingToBase, setSavingToBase] = React.useState(false);

    React.useEffect(() => {
        if (saveToBase && databases.length === 0) {
            customDatabaseService.listDatabases().then(dbs => {
                setDatabases(dbs);
                if (dbs.length === 1) setSelectedDatabaseId(dbs[0].id);
            });
        }
    }, [saveToBase]);

    const handlePickerSelect = (item: SinapiItem) => {
        const price = item.price || 0;
        setForm({ code: item.code, description: item.description, unit: item.unit, quantity: 1, unitPrice: price });
        setPriceDigits(toCurrencyDigits(price));
        setPickerOpen(false);
    };

    const handleConfirm = async () => {
        if (!form.description.trim()) { setFormError('Descrição obrigatória.'); return; }
        if (!form.unit.trim()) { setFormError('Unidade obrigatória.'); return; }
        if (form.quantity <= 0) { setFormError('Quantidade deve ser maior que zero.'); return; }
        if (saveToBase && !selectedDatabaseId) { setFormError('Selecione uma base de dados para salvar.'); return; }
        setFormError(null);

        if (saveToBase && selectedDatabaseId) {
            setSavingToBase(true);
            try {
                await customDatabaseService.saveItem({
                    code: form.code || `AVULSO-${Math.random().toString(36).substr(2, 6).toUpperCase()}`,
                    description: form.description,
                    unit: form.unit,
                    price: form.unitPrice,
                    type: SinapiType.SERVICE,
                    category: 'Própria',
                    database_id: selectedDatabaseId,
                });
            } catch (e) {
                console.error('Erro ao salvar na base própria:', e);
            } finally {
                setSavingToBase(false);
            }
        }

        onConfirm({ ...form });
    };

    const totalItem = form.quantity * form.unitPrice;

    return (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={onClose}>
            <div className="bg-white rounded-[10px] shadow-2xl w-full max-w-lg mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="px-8 py-6 bg-orange-50 border-b border-orange-100 flex items-center justify-between">
                    <div>
                        <h2 className="text-lg font-black text-gray-900">{isEditing ? 'Editar Item Avulso' : 'Adicionar Item Avulso'}</h2>
                        <p className="text-xs font-bold text-orange-500 mt-0.5">Item não vinculado ao orçamento</p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-orange-100 rounded-[6px] transition-all text-gray-400 hover:text-gray-600">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-8 space-y-5">
                    {/* Database picker button */}
                    <button
                        type="button"
                        onClick={() => setPickerOpen(true)}
                        className="w-full flex items-center justify-center gap-2 bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-700 rounded-[6px] py-3 text-sm font-black transition-all"
                    >
                        <Search className="w-4 h-4" />
                        Buscar na base de dados (SINAPI / Própria)
                    </button>
                    <p className="text-xs text-gray-400 -mt-3">Ou preencha os campos abaixo manualmente.</p>

                    <div className="h-px bg-gray-100" />

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Código <span className="text-gray-300 font-normal normal-case">(opcional)</span></label>
                            <input
                                type="text"
                                value={form.code}
                                onChange={e => setForm(f => ({ ...f, code: e.target.value }))}
                                placeholder="Ex: 00001"
                                className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-orange-400 outline-none font-mono bg-white enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Unidade *</label>
                            <div className="flex gap-2">
                                <select
                                    value={units.includes(form.unit) ? form.unit : form.unit ? '__custom__' : ''}
                                    onChange={e => { if (e.target.value !== '__custom__') setForm(f => ({ ...f, unit: e.target.value })); }}
                                    className="flex-1 rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-orange-400 outline-none bg-white enabled:hover:border-gray-400"
                                >
                                    <option value="">Selecione...</option>
                                    {units.map(u => <option key={u} value={u}>{u}</option>)}
                                    {form.unit && !units.includes(form.unit) && <option value="__custom__">{form.unit}</option>}
                                </select>
                                <button
                                    type="button"
                                    onClick={() => setShowUnitManager(true)}
                                    title="Gerenciar unidades"
                                    className="p-2.5 rounded-[6px] border border-gray-200 text-gray-400 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 transition-all shrink-0"
                                >
                                    <Settings className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        <div className="col-span-2">
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Descrição *</label>
                            <input
                                type="text"
                                value={form.description}
                                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                                placeholder="Descrição do material ou serviço"
                                className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-orange-400 outline-none bg-white enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Quantidade *</label>
                            <input
                                type="number"
                                min={0.001}
                                step="any"
                                value={form.quantity}
                                onChange={e => setForm(f => ({ ...f, quantity: parseFloat(e.target.value) || 0 }))}
                                onFocus={e => e.target.select()}
                                className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-orange-400 outline-none bg-white enabled:hover:border-gray-400"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1.5">Preço Unitário (R$)</label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-gray-400 pointer-events-none select-none">R$</span>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={displayCurrencyDigits(priceDigits)}
                                    onChange={e => {
                                        const digits = (e.target.value.replace(/\D/g, '') || '').replace(/^0+/, '') || '0';
                                        setPriceDigits(digits);
                                        setForm(f => ({ ...f, unitPrice: fromCurrencyDigits(digits) }));
                                    }}
                                    className="w-full pl-9 rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-orange-400 outline-none text-right font-bold bg-white enabled:hover:border-gray-400"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Salvar na base própria */}
                    <div className="border border-gray-100 rounded-[6px] p-4 space-y-3 bg-gray-50">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={saveToBase}
                                onChange={e => setSaveToBase(e.target.checked)}
                                className="w-4 h-4 rounded accent-orange-500 cursor-pointer"
                            />
                            <span className="text-xs font-bold text-gray-600">Salvar na base de dados própria</span>
                        </label>
                        {saveToBase && (
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1.5">Base de dados *</label>
                                {databases.length === 0 ? (
                                    <p className="text-xs text-gray-400 italic">Carregando bases...</p>
                                ) : (
                                    <select
                                        value={selectedDatabaseId}
                                        onChange={e => setSelectedDatabaseId(e.target.value)}
                                        className="w-full rounded-[6px] border border-gray-300 h-9 px-3 text-sm focus:ring-2 focus:ring-orange-400 outline-none bg-white enabled:hover:border-gray-400"
                                    >
                                        <option value="">Selecione uma base...</option>
                                        {databases.map(db => (
                                            <option key={db.id} value={db.id}>{db.name}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                        )}
                    </div>

                    {formError && (
                        <p className="text-xs text-red-600 flex items-center gap-1.5 bg-red-50 px-3 py-2 rounded-lg">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            {formError}
                        </p>
                    )}

                    {form.quantity > 0 && form.unitPrice > 0 && (
                        <div className="flex justify-between items-center bg-orange-50 rounded-[6px] px-4 py-3">
                            <span className="text-xs font-bold text-orange-700">Total do Item</span>
                            <span className="text-sm font-black text-orange-700">
                                R$ {totalItem.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                            </span>
                        </div>
                    )}
                </div>

                <div className="px-8 pb-8 flex gap-3 justify-end">
                    <button type="button" onClick={onClose} className="px-6 py-2.5 rounded-[6px] border border-gray-200 text-sm font-bold text-gray-600 hover:bg-gray-50 transition-all">
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={savingToBase}
                        className="flex items-center gap-2 px-6 py-2.5 rounded-[6px] bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-black transition-all shadow-lg shadow-orange-500/20"
                    >
                        {isEditing ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                        {savingToBase ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Adicionar Item'}
                    </button>
                </div>
            </div>

            {showUnitManager && (
                <UnitManagerModal
                    units={units}
                    onClose={updated => { setUnits(updated); setShowUnitManager(false); }}
                />
            )}

            <DatabasePickerModal
                isOpen={pickerOpen}
                onClose={() => setPickerOpen(false)}
                onSelect={handlePickerSelect}
                title="Buscar Material / Serviço"
                subtitle="Selecione um item da base de dados para adicionar ao contrato."
                zIndex={210}
            />
        </div>
    );
};
// ─────────────────────────────────────────────────────────────────────────────

// ─── SignaturePanel ───────────────────────────────────────────────────────────
interface SignaturePanelProps {
    contract: Contract;
    onSend: (signers: { name: string; email: string; phone?: string }[]) => Promise<void>;
    onRefreshStatus: () => Promise<void>;
}

const SIGNATURE_STATUS_LABEL: Record<string, string> = {
    PENDING: 'Pendente', SENT: 'Enviado — Aguardando assinatura',
    SIGNED: 'Assinado', EXPIRED: 'Expirado', CANCELLED: 'Cancelado',
};
const SIGNATURE_STATUS_COLOR: Record<string, string> = {
    PENDING: 'bg-amber-100 text-amber-700',
    SENT: 'bg-blue-100 text-blue-700',
    SIGNED: 'bg-emerald-100 text-emerald-700',
    EXPIRED: 'bg-red-100 text-red-600',
    CANCELLED: 'bg-gray-100 text-gray-500',
};

const SignaturePanel: React.FC<SignaturePanelProps> = ({ contract, onSend, onRefreshStatus }) => {
    const [showForm, setShowForm] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [signers, setSigners] = React.useState([{ name: '', email: '', phone: '' }]);

    const hasSig = !!contract.signature_status;
    const isSigned = contract.signature_status === 'SIGNED';

    const addSigner = () => setSigners(s => [...s, { name: '', email: '', phone: '' }]);
    const removeSigner = (i: number) => setSigners(s => s.filter((_, idx) => idx !== i));
    const updateSigner = (i: number, field: string, value: string) =>
        setSigners(s => s.map((sg, idx) => idx === i ? { ...sg, [field]: value } : sg));

    const handleSend = async () => {
        const valid = signers.every(s => s.name.trim() && s.email.trim());
        if (!valid) return;
        setBusy(true);
        try {
            await onSend(signers.filter(s => s.name && s.email).map(s => ({
                name: s.name, email: s.email, phone: s.phone || undefined,
            })));
            setShowForm(false);
        } finally { setBusy(false); }
    };

    // signed_contract_url = PDF assinado devolvido pelo ZapSign (webhook do
    // sign-contract). Contratos antigos podem tê-lo do upload "GED" que saiu
    // da tela — continua aberto aqui, só para leitura.
    // Pode ser URL do ZapSign (externa, abre como está) ou arquivo do bucket
    // `documents`, agora privado (assina na hora) — abrirArquivoAssinado decide.
    const pdfAssinado = contract.signed_contract_url ? (
        <button type="button"
            onClick={() => { abrirArquivoAssinado(BUCKET_DOCUMENTOS, contract.signed_contract_url).catch(err => console.error('[SignaturePanel] abrir PDF assinado:', err)); }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-800">
            <ExternalLink className="w-4 h-4" /> Abrir contrato assinado (PDF)
        </button>
    ) : null;

    if (isSigned) return (
        <div className="space-y-3">
        <div className="flex items-center gap-3 p-3 rounded-[6px] bg-emerald-50 border border-emerald-100">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="flex-1">
                <p className="text-xs font-semibold text-emerald-700">Contrato Assinado Eletronicamente</p>
                {contract.signature_completed_at && (
                    <p className="text-xs text-emerald-600 mt-0.5">
                        {new Date(contract.signature_completed_at).toLocaleString('pt-BR')}
                    </p>
                )}
            </div>
        </div>
        {pdfAssinado}
        </div>
    );

    return (
        <div className="space-y-3 border-t border-gray-100 pt-4">
            {pdfAssinado}
            {/* Sem rótulo próprio: o card da aba Emissão já tem o título
                "Assinatura Eletrônica" — repetido aqui, saía duas vezes. */}
            {hasSig && (
                <div className="flex items-center justify-end">
                    <button onClick={() => { setBusy(true); onRefreshStatus().finally(() => setBusy(false)); }} disabled={busy}
                        className="text-xs text-blue-600 hover:underline disabled:opacity-50">
                        {busy ? 'Atualizando…' : '↻ Atualizar status'}
                    </button>
                </div>
            )}

            {hasSig && contract.signature_status && (
                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${SIGNATURE_STATUS_COLOR[contract.signature_status] ?? ''}`}>
                    {SIGNATURE_STATUS_LABEL[contract.signature_status] ?? contract.signature_status}
                </div>
            )}

            {contract.signature_url && contract.signature_status === 'SENT' && (
                <a href={contract.signature_url} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs text-blue-600 hover:underline">
                    <ExternalLink size={12} /> Link de assinatura
                </a>
            )}

            {!hasSig && !showForm && (
                <button onClick={() => setShowForm(true)}
                    className="w-full py-2.5 bg-blue-600 text-white rounded-[6px] text-sm font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2">
                    <Send size={14} /> Enviar para Assinatura (ZapSign)
                </button>
            )}

            {showForm && (
                <div className="space-y-3 p-4 bg-gray-50 rounded-[10px]">
                    <p className="text-xs font-semibold text-gray-500">Signatários</p>
                    {signers.map((s, i) => (
                        <div key={i} className="grid grid-cols-3 gap-2 items-end">
                            <input value={s.name} onChange={e => updateSigner(i, 'name', e.target.value)}
                                placeholder="Nome *" className="rounded-[6px] border border-gray-300 px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400" />
                            <input value={s.email} onChange={e => updateSigner(i, 'email', e.target.value)}
                                placeholder="E-mail *" type="email" className="rounded-[6px] border border-gray-300 px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400" />
                            <div className="flex gap-1">
                                <input value={s.phone} onChange={e => updateSigner(i, 'phone', e.target.value)}
                                    placeholder="WhatsApp" className="flex-1 rounded-[6px] border border-gray-300 px-3 h-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white enabled:hover:border-gray-400" />
                                {signers.length > 1 && (
                                    <button onClick={() => removeSigner(i)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg">
                                        <X size={14} />
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                    <button onClick={addSigner} className="text-[13px] text-blue-600 hover:underline">+ Adicionar signatário</button>
                    <div className="flex gap-2 pt-1">
                        <button onClick={() => setShowForm(false)} className="flex-1 py-2 bg-gray-100 text-gray-600 rounded-[6px] text-sm font-medium">Cancelar</button>
                        <button onClick={handleSend} disabled={busy || !signers.every(s => s.name && s.email)}
                            className="flex-1 py-2 bg-blue-600 text-white rounded-[6px] text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                            {busy ? 'Enviando…' : 'Enviar'}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ContractDetailView;
