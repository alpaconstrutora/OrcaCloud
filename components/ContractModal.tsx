import MoneyCentsInput from './ui/MoneyCentsInput';
import React from 'react';
import { createPortal } from 'react-dom';
import SupplierSelect from './SupplierSelect';
import ClientSelect, { type ClientOption } from './ClientSelect';
import { onlyObras, onlyOrcamentos } from '../utils/projectClassification';
import Button from './ui/Button';
import { X, FileText, Calendar, Building2, DollarSign, Shield, Tag, Briefcase, Loader2, AlertCircle, HandCoins, MapPin, ClipboardList, Users, ArrowRightLeft } from 'lucide-react';
import HierarchicalSelect from './HierarchicalSelect';
import PlanoContasSelect from './PlanoContasSelect';
import CostCenterSelect from './CostCenterSelect';
import { Contract, ContractInstallment, Supplier, CostCenter, ChartOfAccount, ContractStatus, ContractType, ContractNature, ContractTypeRecord } from '../types';
import { PaymentAccount } from '../types/financial';
import { supplierService } from '../services/supplierService';
import { clientService as crmClientService } from '../services/clientService';
import { financialRegistryService } from '../services/financialRegistryService';
import { contaPeloCentroDeCusto } from '../lib/contaPeloCentroDeCusto';
import { projectService } from '../services/projectService';
import { laborService } from '../services/laborService';
import { contractTypeService } from '../services/contractTypeService';
import { empreendimentoService } from '../services/empreendimentoService';
import ContractScopeManager from './ContractScopeManager';
import ContractGuaranteeModal from './ContractGuaranteeModal';
import { KeyRound, RefreshCw } from 'lucide-react';
import ActionIconButton from './ui/ActionIconButton';
import { supabase } from '../lib/supabase';
import { useStore } from '../store/useStore';
import { useDefaultWriteOrgId, useWritableOrganizations } from '../hooks/useOrgContext';
import { generateDocumentNumber, MissingCodeError, DocType } from '../services/documentNumbering';
import { getNumberLockReason, regenerateContractNumber } from '../services/contractNumberRegenService';
import { useConfirm } from './ui/confirm';
import {
    gerarCronogramaContrato,
    lerParametrosDoCronograma,
    somaDoCronograma,
    PERIODICIDADES_CONTRATO,
    TIPO_ENTRADA,
    type ParametrosCronograma,
} from '../utils/contractInstallments';
// Editar o valor de uma linha com juros (Price/SAC): juros ficam, principal acompanha.
import { comNovoValor } from '../utils/conferenciaParcelasContrato';
import { DEFAULT_PAYMENT_TYPES, labelForInstallmentType } from '../constants/paymentTypes';
import { MODOS_VALOR_PARCELA, modoValorParcela } from '../utils/contratoParcelaVariavel';

/**
 * Seções do formulário, uma chave por bloco. Quando ele é renderizado como aba
 * dentro do `ContractDetailView` (`variant="inline"`), a aba diz por `sections`
 * quais blocos quer — é assim que "Valores", "Condições de Pagamento" e "Centro
 * de Custo e Orçamento" saíram da aba Resumo e foram para a aba Financeiro
 * (pedido do usuário em 2026-09-06), sem duplicar campo.
 *
 * Antes eram três grupos fixos (`identificacao` | `valores` | `vinculos`); o
 * recorte pedido corta no meio deles (Centro de Custo ia junto com Obra e
 * Cronograma), então a granularidade desceu para o bloco.
 *
 * No modo `drawer` (criação) `sections` é ignorado e todos os blocos aparecem
 * empilhados, como sempre foi.
 */
export type ContractFormSection =
    | 'identificacao' | 'escopo' | 'partes'
    | 'valores' | 'pagamento' | 'locacao'
    | 'centro_custo' | 'obra' | 'cronograma' | 'status_documento';

interface ContractModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (data: Partial<Contract>, options?: { keepOpen?: boolean }) => Promise<void>;
    projectId: string;
    organizationId?: string;
    initialData?: Partial<Contract>;
    direction?: 'OUTGOING' | 'INCOMING';
    onToast?: (message: string, type: 'success' | 'error') => void;
    // Rótulos do cabeçalho — sobrescrevem o texto padrão "Serviço" para outros domínios (ex.: Vendas).
    titleNew?: string;
    moduleLabel?: string;
    // Só 'SUPRIMENTOS' habilita a máscara de Configurações › Nomenclatura › Numeração de
    // Contratos. Serviços e Vendas continuam com o formato legado (3 dígitos).
    domain?: 'SUPRIMENTOS' | 'SERVICOS' | 'VENDAS' | 'LOCACAO';
    // 'drawer' (padrão) = painel lateral sobre overlay, usado na criação e na
    // edição a partir da lista. 'inline' = sem overlay nem cabeçalho próprio,
    // para ser embutido como aba da tela de detalhe do contrato.
    variant?: 'drawer' | 'inline';
    // Só usado quando variant='inline': quais blocos do formulário renderizar.
    // Omitido = todos.
    sections?: ContractFormSection[];
    // Só inline: cada bloco no seu próprio card branco (aba Resumo, pedido de
    // 17/10/2026 — "separar os cards como na aba Itens do Contrato"). Sem ela, os
    // blocos são seções do mesmo card (§30).
    cardPorSecao?: boolean;
    // Só inline: barra de ações da tela-mãe (§5.3). Quando vem, o "Salvar
    // alterações" é desenhado nela, à esquerda, e submete o formulário pelo
    // atributo `form` — o estado (salvando, desabilitado) continua daqui.
    barraDeAcoes?: HTMLElement | null;
    // Abre o diálogo "Mover contrato de organização" (ContractDetailView). Só
    // quando fornecida a seção `identificacao` ganha o campo "Organização", ao
    // lado de Número do Contrato — dono do contrato já existente, não o
    // seletor de criação (`needsOrgPicker`, abaixo). Omitida nos outros
    // chamadores do ContractModal (drawer de criação/edição, Vendas,
    // Garantia): lá o campo continua fora, como antes.
    onMoverOrganizacao?: () => void;
}

// Gatilho dos seletores hierárquicos (Centro de Custo, Conta Financeira, Plano de
// Contas) no mesmo recorte h-9 dos outros campos do formulário — o tamanho 'md'
// do HierarchicalSelect é py-4 + rounded-2xl (54px), fora do §16/§30.
const SELETOR_H9 = 'h-9 bg-white border border-gray-300 rounded-[6px] pl-3 pr-2 hover:border-blue-200';

export const ContractModal: React.FC<ContractModalProps> = ({
    isOpen,
    onClose,
    onSubmit,
    projectId,
    organizationId: organizationIdProp,
    initialData,
    direction,
    onToast,
    titleNew,
    moduleLabel,
    domain,
    variant = 'drawer',
    sections,
    cardPorSecao = false,
    barraDeAcoes,
    onMoverOrganizacao,
}) => {
    const inline = variant === 'inline';
    const cardsSeparados = inline && cardPorSecao;
    // Raiz de cada bloco: card próprio (Resumo) ou seção do card único (§30).
    const secaoCls = cardsSeparados
        ? 'bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-4'
        : 'space-y-4';
    const formId = `contrato-form-${React.useId().replace(/:/g, '')}`;
    // No drawer todos os blocos aparecem. Embutido: só os pedidos — ou todos,
    // se `sections` for omitido.
    const showGroup = (g: ContractFormSection) => !inline || !sections || sections.includes(g);
    // Quando "Todas as Organizações" está selecionado no seletor global, organizationIdProp vem undefined.
    // Contrato não pode existir sem organização — exigimos a escolha aqui dentro.
    const { organizations: storeOrganizations, projects: storeObras } = useStore();
    // Opções do seletor interno: só as organizações em que ESTE usuário pode
    // gravar. `useStore().organizations` lista organizações das quais ele não é
    // membro (a RLS de `organizations` é mais frouxa que a das tabelas de
    // dados) — escolher uma delas devolvia `42501 new row violates row-level
    // security policy` no INSERT do contrato. `storeOrganizations` continua
    // servindo para NOMEAR a organização já resolvida, que pode ser qualquer uma.
    const writableOrganizations = useWritableOrganizations();
    // Topo apontando para uma organização, ou "Todas" com uma única gravável:
    // o alvo não é ambíguo e não se pergunta nada (REGRA #5).
    const defaultOrgId = useDefaultWriteOrgId();
    const confirm = useConfirm();

    // A prop `projectId` é o projeto do seletor GLOBAL do topo, que pode ser
    // orçamento, planejamento ou diário — não só obra. Contrato só aceita OBRA
    // (CLAUDE.md regra #3, na camada de ESCRITA). Semeada crua, ela fazia o campo
    // nascer apontando para um planejamento que o dropdown (onlyObras) nem lista:
    // o usuário via o select vazio, mas o id ia junto no submit e a numeração
    // CT-{empreendimento}-{obra}-{seq} estourava exigindo empreendimento de um
    // planejamento. `useStore().projects` já é só obra.
    const seedProjectId = React.useMemo(
        () => (projectId && storeObras.some(p => p.id === projectId) ? projectId : ''),
        [projectId, storeObras],
    );

    const [pickedOrgId, setPickedOrgId] = React.useState<string>('');
    const organizationId = organizationIdProp || pickedOrgId || initialData?.organization_id || defaultOrgId || undefined;
    const needsOrgPicker = !organizationIdProp && !initialData?.id && !defaultOrgId;
    const activeOrgName = storeOrganizations.find(o => o.id === organizationId)?.name;
    /** O contrato pertence a UMA organização (REGRA #5 do CLAUDE.md), então centro de custo,
     *  plano de contas e empreendimento só listam os dela. Sem dizer qual, "só aparece um
     *  centro de custo" parecia bug (24/10/2026, CTS-010-036-0002 do Condomínio Galeria
     *  Altavista, que tem 2 centros de custo cadastrados). */
    const avisoOrganizacao = (oQue: string) => organizationId && activeOrgName ? (
        <p className="text-xs text-gray-400 ml-1">
            Mostrando {oQue} de: <span className="font-semibold text-gray-500">{activeOrgName}</span>
        </p>
    ) : null;
    const [formData, setFormData] = React.useState<Partial<Contract>>({
        number: '',
        title: '',
        description: '',
        contract_type: 'Empreitada Global',
        nature: 'Fornecimento',
        start_date: new Date().toISOString().split('T')[0],
        end_date: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
        status: 'Rascunho',
        original_value: 0,
        retention_rate: 0,
        reajuste_index: 'INCC',
        payment_method: 'Boleto Bancário',
        payment_installments: 1,
        project_id: (seedProjectId || initialData?.project_id || '') as string,
        budget_id: initialData?.budget_id,
        is_recurring: false,
        billing_cycle: 'Mensal',
        due_day: 10,
        ...initialData
    });

    const [projects, setProjects] = React.useState<{ id: string; name: string; settings?: { classification?: string } }[]>([]);
    const [showGuaranteeModal, setShowGuaranteeModal] = React.useState(false);

    /**
     * Cronograma do contrato PARCELADO (não recorrente).
     *
     * O usuário informa o que pensa — entrada, quantas parcelas, de quanto em
     * quanto tempo, a partir de quando (`gerador`) — e `gerarCronogramaContrato`
     * expande em linhas (`installmentSchedule`), que é o que vai para
     * `payment_schedule` e daí para Contas a Receber/Pagar. Na gaveta as linhas
     * continuam editáveis uma a uma: os campos são o ponto de partida, a lista é a
     * verdade. Embutido (Financeiro › Dados Gerais) a lista não aparece — mora só
     * na sub-aba Parcelas (24/10/2026).
     * Ao reabrir um contrato, os campos são lidos de volta do cronograma salvo
     * (`lerParametrosDoCronograma`), sem coluna nova no banco.
     *
     * Até 2026-09-21 só havia "Nº de Parcelas": uma série mensal a partir da
     * data de início, sem entrada nem periodicidade — e a data era somada com
     * `Date.setMonth`, que transborda 31/jan em 03/mar.
     */
    type GeradorParcelas = Omit<ParametrosCronograma, 'total'>;
    const hojeISO = () => new Date().toISOString().split('T')[0];
    const geradorPadrao = (d: Partial<Contract> | undefined): GeradorParcelas => ({
        entrada: 0,
        vencimentoEntrada: d?.start_date || hojeISO(),
        parcelas: Math.max(1, d?.payment_installments ?? 1),
        periodicidade: 'Mensal',
        primeiroVencimento: d?.start_date || hojeISO(),
    });
    const geradorDe = (d: Partial<Contract> | undefined): GeradorParcelas =>
        lerParametrosDoCronograma(d?.payment_schedule) ?? geradorPadrao(d);
    const [gerador, setGerador] = React.useState<GeradorParcelas>(() => geradorDe(initialData));

    const [installmentSchedule, setInstallmentSchedule] = React.useState<ContractInstallment[]>(() => {
        if (initialData?.payment_schedule?.length) return initialData.payment_schedule;
        if (initialData?.payment_term_type === 'Parcelado') {
            return gerarCronogramaContrato({ ...geradorPadrao(initialData), total: initialData.original_value ?? 0 });
        }
        return [];
    });

    /**
     * O que os aditivos aprovados (e reajustes) somaram ao contrato: Atual − Original de quando
     * a tela abriu. As parcelas devem somar o VALOR ATUAL (decisão do usuário, 26/10/2026 —
     * Financeiro › Parcelas confere por ele); comparar e regerar pelo Original desfazia a
     * correção feita lá (o complemento de um aditivo sumia ao "Redistribuir").
     */
    const acrescimoDoContrato = initialData && !initialData.is_recurring
        ? Number(initialData.current_value ?? initialData.original_value ?? 0) - Number(initialData.original_value ?? 0)
        : 0;
    const valorAtualDoContrato = (formData.original_value ?? 0) + acrescimoDoContrato;

    /** Regera o cronograma a partir dos campos + Valor Atual (Original + aditivos). */
    const regerarCronograma = (g: GeradorParcelas, total = valorAtualDoContrato) =>
        setInstallmentSchedule(gerarCronogramaContrato({ ...g, total }));

    /** Muda um campo do gerador: espelha o nº em `payment_installments` e regera as linhas. */
    const atualizarGerador = (patch: Partial<GeradorParcelas>) => {
        const g = { ...gerador, ...patch };
        setGerador(g);
        if (patch.parcelas !== undefined) setFormData(prev => ({ ...prev, payment_installments: g.parcelas }));
        regerarCronograma(g);
    };

    const [suppliers, setSuppliers] = React.useState<Supplier[]>([]);
    const [crmClients, setCrmClients] = React.useState<ClientOption[]>([]);
    const [costCenters, setCostCenters] = React.useState<CostCenter[]>([]);
    const [planoContas, setPlanoContas] = React.useState<CostCenter[]>([]);
    const [employees, setEmployees] = React.useState<{ id: string; name: string; role?: string }[]>([]);
    const [chartOfAccounts, setChartOfAccounts] = React.useState<ChartOfAccount[]>([]);
    const [contractTypes, setContractTypes] = React.useState<ContractTypeRecord[]>([]);
    const [empreendimentos, setEmpreendimentos] = React.useState<{ id: string; name: string }[]>([]);
    const [paymentAccounts, setPaymentAccounts] = React.useState<PaymentAccount[]>([]);
    const [isSubmitting, setIsSubmitting] = React.useState(false);
    const [scopePickerOpen, setScopePickerOpen] = React.useState(false);
    const [scopeManagerOpen, setScopeManagerOpen] = React.useState(false);
    const [showClientCreate, setShowClientCreate] = React.useState(false);
    const [newClientName, setNewClientName] = React.useState('');
    const [newClientDoc, setNewClientDoc] = React.useState('');
    const [newClientType, setNewClientType] = React.useState<'PJ' | 'PF'>('PJ');
    const [savingClient, setSavingClient] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [isFetchingNumber, setIsFetchingNumber] = React.useState(false);
    const [numberError, setNumberError] = React.useState<string | null>(null);
    const [isCheckingNumber, setIsCheckingNumber] = React.useState(false);
    const numberInputRef = React.useRef<string>(formData.number ?? '');
    // Qual botão disparou o submit — "Salvar e Permanecer" não fecha o painel
    // depois de salvar (só disponível ao ajustar um contrato de Suprimentos).
    const submitModeRef = React.useRef<'exit' | 'stay'>('exit');
    // Conta que a regra do centro de custo preencheu (lib/contaPeloCentroDeCusto) —
    // trocar o centro só mexe nela, nunca na conta escolhida à mão.
    const contaAutoRef = React.useRef<string | null>(null);

    // Reset do formulário só no MOMENTO EM QUE O MODAL ABRE (isOpen: false → true),
    // nunca de novo enquanto ele já está aberto. Antes dependia de [isOpen,
    // organizationIdProp]: se o contexto global de organização resolvesse de forma
    // assíncrona (ou o usuário trocasse a organização no topo) DEPOIS do modal já
    // aberto, organizationIdProp mudava de valor e o efeito reexecutava, apagando
    // tudo que o usuário já tinha preenchido — incluindo, na prática, o clique que
    // o usuário estava dando num campo naquele instante.
    React.useEffect(() => {
        if (!isOpen || initialData?.id) return;
        setNumberError(null);
        setPickedOrgId('');
        numberInputRef.current = '';
        setFormData({
            number: '',
            title: '',
            description: '',
            contract_type: 'Empreitada Global',
            nature: 'Fornecimento',
            start_date: new Date().toISOString().split('T')[0],
            end_date: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
            status: 'Rascunho',
            original_value: 0,
            retention_rate: 0,
            reajuste_index: 'INCC',
            payment_method: 'Boleto Bancário',
            payment_installments: 1,
            project_id: seedProjectId,
            is_recurring: false,
            billing_cycle: 'Mensal',
            due_day: 10,
            ...initialData,
        });
        setInstallmentSchedule([]);
        setGerador(geradorPadrao(initialData));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    // Carrega as listas (Centro de Custo, Plano de Contas, Fornecedores, etc.) toda
    // vez que a organização EFETIVA muda — inclui pickedOrgId (organização escolhida
    // no seletor interno do modal quando o topo está em "Todas as Organizações").
    // Antes disparava só com organizationIdProp: ao escolher a organização aqui
    // dentro, essas listas nunca recarregavam e ficavam vazias (RF quando o topo
    // está em "Todas" — ver REGRA OBRIGATÓRIA #5 do CLAUDE.md).
    React.useEffect(() => {
        if (isOpen) loadDependencies();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, organizationId]);

    // Initialize installment schedule when switching to Parcelado
    const prevTermType = React.useRef(formData.payment_term_type);
    React.useEffect(() => {
        if (formData.payment_term_type === 'Parcelado' && prevTermType.current !== 'Parcelado' && installmentSchedule.length === 0) {
            regerarCronograma(gerador);
        }
        prevTermType.current = formData.payment_term_type;
    }, [formData.payment_term_type]);

    // Auto-fill execution address from selected obra location
    React.useEffect(() => {
        if (!formData.project_id || initialData?.id) return;
        const obra = projects.find(p => p.id === formData.project_id);
        if (!obra) return;
        const s = obra.settings as any;
        if (!s) return;
        setFormData(prev => ({
            ...prev,
            execution_street:       s.street        || prev.execution_street,
            execution_number:       s.number        || prev.execution_number,
            execution_neighborhood: s.neighborhood  || prev.execution_neighborhood,
            execution_city:         s.city          || prev.execution_city,
            execution_state:        s.state         || prev.execution_state,
            execution_zip:          s.zipCode       || prev.execution_zip,
        }));
    }, [formData.project_id, projects]);

    // Auto-fetch next sequential number for new contracts — sequence separada por direction
    const contractDirection = direction ?? (initialData?.direction as string | undefined);

    // Numeração de Contratos — Configurações do Sistema › Nomenclatura.
    // Suprimentos e Serviços SEMPRE passam pelo motor novo, independente de
    // ter obra selecionada — a máscara é configurável por organização, então
    // só ELA sabe se {Obra}/{Empreendimento} são exigidos. Gatear aqui em
    // `!!formData.project_id` (como era antes) fazia um contrato SEM obra cair
    // no formato legado de 3 dígitos calado, mesmo quando a máscara configurada
    // nem usava {Obra} — bug real, reportado em 2026-08-18 (contratos "013"/"014"
    // saíram só com o sequencial apesar da máscara ter Empreendimento+Centro de
    // Custo+Fornecedor). Se a máscara usar {Obra}/{Empreendimento} e o
    // contrato não tiver obra vinculada, esse pedaço simplesmente some do
    // número — a geração NUNCA bloqueia (decisão revista em 2026-08-18).
    // Os QUATRO domínios usam a Nomenclatura (2026-08-31). Vendas e Locação
    // ficaram de fora até aqui ("fora do escopo" de 2026-08-17) e o efeito
    // prático era que Venda de Ativos › Contratos e Locações › Contratos
    // abriam no formato legado de 3 dígitos, SEM o botão de regerar número —
    // que é justamente o que faltava nesses módulos.
    const DOC_TYPE_POR_DOMINIO: Record<string, DocType> = {
        SUPRIMENTOS: 'SUPPLY_CONTRACT',
        SERVICOS: 'SERVICE_CONTRACT',
        VENDAS: 'UNIT_SALE_CONTRACT',
        LOCACAO: 'RENTAL_CONTRACT',
    };
    const useNewNumbering = !!domain && !!DOC_TYPE_POR_DOMINIO[domain];
    const numberingDocType: DocType = DOC_TYPE_POR_DOMINIO[domain ?? ''] ?? 'SUPPLY_CONTRACT';

    // ── "Regerar número" (contrato JÁ existente) ────────────────────────────
    // O número nasce na criação e não muda ao salvar uma edição (é a identidade
    // do documento — está no papel assinado e nas referências do financeiro).
    // Mas trocar centro de custo/empreendimento faz o número deixar de refletir
    // a máscara, então existe esta ação MANUAL. Trava depois que o número saiu
    // para fora — regra completa em fn_contract_number_lock_reason (banco).
    const [numberLockReason, setNumberLockReason] = React.useState<string | null>(null);
    const [isRegenerating, setIsRegenerating] = React.useState(false);
    const podeRegerar = useNewNumbering && !!initialData?.id && numberLockReason === null;

    React.useEffect(() => {
        if (!isOpen || !initialData?.id || !useNewNumbering) { setNumberLockReason(null); return; }
        let cancelled = false;
        getNumberLockReason(initialData.id)
            .then(r => { if (!cancelled) setNumberLockReason(r); })
            // Falha ao consultar a trava não pode liberar o botão: na dúvida, bloqueia.
            .catch(() => { if (!cancelled) setNumberLockReason('Não foi possível verificar se o número pode ser alterado.'); });
        return () => { cancelled = true; };
    }, [isOpen, initialData?.id, useNewNumbering]);

    const handleRegenerateNumber = async () => {
        if (!initialData?.id || !organizationId) return;
        if (!await confirm({
            title: 'Regerar o número deste contrato?',
            message: `O número atual (${initialData.number ?? '—'}) será substituído por um novo, gerado pela máscara vigente em Configurações do Sistema › Nomenclatura. O anterior fica registrado no histórico.\n\nA troca é gravada na hora — não depende de "Salvar", e cancelar a edição depois não a desfaz.`,
            variant: 'warning',
            confirmLabel: 'Regerar',
        })) return;

        setIsRegenerating(true);
        setNumberError(null);
        try {
            const novo = await regenerateContractNumber(initialData.id, numberingDocType, organizationId, {
                projectId: (formData.project_id as string) || undefined,
                // Vendas/Locação numeram por EMPREENDIMENTO (máscaras CTV/CTL) e
                // não têm obra — sem isto o número sairia só com o sequencial.
                empreendimentoId: (formData.empreendimento_id as string) || undefined,
                clientId: (formData.client_id as string) || undefined,
                supplierId: (formData.supplier_id as string) || undefined,
                costCenterId: (formData.cost_center_id as string) || undefined,
            });
            numberInputRef.current = novo;
            setFormData(prev => ({ ...prev, number: novo }));
            onToast?.(`Número regerado: ${novo}`, 'success');
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            setNumberError(msg);
            onToast?.(msg, 'error');
        } finally {
            setIsRegenerating(false);
        }
    };

    React.useEffect(() => {
        if (!isOpen || initialData?.id || !organizationId) return;
        // Modo novo: o número só é reservado no submit (consumir sequencial ao
        // simplesmente abrir o modal, ou ao trocar de obra, deixaria buracos).
        if (useNewNumbering) {
            numberInputRef.current = '';
            setFormData(prev => ({ ...prev, number: '' }));
            setNumberError(null);
            return;
        }
        let cancelled = false;
        (async () => {
            setIsFetchingNumber(true);
            numberInputRef.current = '';
            setFormData(prev => ({ ...prev, number: '' }));
            try {
                let numQuery = supabase
                    .from('contracts')
                    .select('number')
                    .eq('organization_id', organizationId);
                if (contractDirection === 'OUTGOING') {
                    numQuery = numQuery.eq('direction', 'OUTGOING');
                } else {
                    numQuery = (numQuery as any).or('direction.eq.INCOMING,direction.is.null');
                }
                const { data: rows } = await numQuery;
                if (cancelled) return;
                const usedNums = new Set(
                    (rows ?? []).map(r => parseInt(r.number ?? '', 10)).filter(n => !isNaN(n))
                );
                let nextNum = 1;
                while (usedNums.has(nextNum)) nextNum++;
                const n = String(nextNum).padStart(3, '0');
                numberInputRef.current = n;
                setFormData(prev => ({ ...prev, number: n }));
            } catch (e) {
                console.error('Erro ao buscar próximo número de contrato:', e);
            } finally {
                if (!cancelled) setIsFetchingNumber(false);
            }
        })();
        return () => { cancelled = true; };
    }, [isOpen, initialData, organizationId, useNewNumbering]);

    // Recarrega listas dependentes de organização (fornecedores/clientes/etc.) quando o usuário
    // escolhe a organização no seletor interno (modo "Todas as Organizações").
    React.useEffect(() => {
        if (isOpen && needsOrgPicker && pickedOrgId) {
            loadDependencies();
        }
    }, [pickedOrgId]);

    React.useEffect(() => {
        if (initialData) {
            if (initialData.number) numberInputRef.current = initialData.number;
            setFormData(prev => ({ ...prev, ...initialData }));
            setGerador(geradorDe(initialData));
            if (initialData.payment_schedule?.length) {
                setInstallmentSchedule(initialData.payment_schedule);
            } else if (initialData.payment_term_type === 'Parcelado') {
                setInstallmentSchedule(gerarCronogramaContrato({ ...geradorPadrao(initialData), total: initialData.original_value ?? 0 }));
            } else {
                setInstallmentSchedule([]);
            }
        }
    }, [initialData]);

    const loadDependencies = async () => {
        setIsSubmitting(true);
        try {
            const [s, cl, cc, pc, ca, p, emps, pa, ct, empr] = await Promise.all([
                supplierService.listSuppliers(organizationId),
                crmClientService.listClients(organizationId),
                financialRegistryService.listCostCenters(organizationId),
                financialRegistryService.listPlanoContas(organizationId),
                financialRegistryService.listChartOfAccounts(organizationId),
                // 'ALL': o modal usa onlyObras() para "Obra Relacionada" E onlyOrcamentos()
                // para "Orçamento de Referência" — precisa dos dois tipos.
                projectService.listProjects({ organizationId, includeOrphans: true, classifications: 'ALL' }),
                laborService.listEmployees(organizationId).catch(() => [] as { id: string; name: string; role?: string }[]),
                financialRegistryService.listPaymentAccounts(organizationId).catch(() => [] as PaymentAccount[]),
                contractTypeService.listTypes(organizationId).catch(() => [] as ContractTypeRecord[]),
                empreendimentoService.list(organizationId).catch(() => [] as { id: string; name: string }[])
            ]);
            setSuppliers(s);
            setCrmClients((cl as any[]).map(c => ({ id: c.id, name: c.name, document: c.document, email: c.email, city: c.city, state: c.state })));
            setCostCenters(cc);
            setPlanoContas(pc);
            setChartOfAccounts(ca);
            setProjects(p);
            setEmployees((emps as any[]).filter(e => e.status !== 'DEMITIDO').map(e => ({ id: e.id, name: e.name, role: e.role })));
            setPaymentAccounts(pa);
            setContractTypes(ct);
            setEmpreendimentos((empr as { id: string; name: string }[]).map(e => ({ id: e.id, name: e.name })));
        } catch (error) {
            console.error("Erro ao carregar dependências do contrato:", error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleNumberBlur = async () => {
        if (useNewNumbering) return; // gerado no submit, campo é somente-leitura
        if (!numberInputRef.current) return;
        let value = numberInputRef.current.trim();

        // Auto-pad numeric input to 3 digits
        if (/^\d{1,3}$/.test(value)) {
            value = value.padStart(3, '0');
            numberInputRef.current = value;
            setFormData(prev => ({ ...prev, number: value }));
        }

        // Validate format
        if (!/^\d{3}$/.test(value)) {
            setNumberError('Formato inválido. Use 3 dígitos (ex: 001, 042, 123).');
            return;
        }

        // Unicidade garantida pelo unique index do banco ao salvar
    };

    // Projeto de sistema já sai no projectService — utils/systemProjects.ts.
    // O filtro antigo era por exclusão (lista de "não-obra"), o que deixava
    // passar projeto SEM classificação como se fosse obra — ver
    // utils/projectClassification.ts.
    const obrasList = onlyObras(projects);
    const orcamentosList = onlyOrcamentos(projects);

    // Contrato ANTIGO com `project_id` que não é obra (planejamento/orçamento que
    // vazou do seletor global antes de 4f30632). A semente saneada não alcança o
    // modo edição — ali o `...initialData` do estado inicial sobrescreve tudo —,
    // então o select ficava VAZIO com o id sujo ainda no formData, e o submit
    // regravava o mesmo vínculo. Em vez de limpar calado (destruiria um vínculo
    // legítimo quando a lista só não carregou, ou é de outra organização), o id
    // ganha uma opção própria, marcada, para o usuário ver e corrigir.
    const vinculoObraInvalido = React.useMemo(() => {
        const id = formData.project_id;
        if (!id || projects.length === 0) return null;
        if (obrasList.some(p => p.id === id)) return null;
        const achado = projects.find(p => p.id === id);
        return { id, label: achado ? `${achado.name} — não é obra` : 'Projeto de outra organização' };
    }, [formData.project_id, projects, obrasList]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!organizationId) {
            setError('Selecione a organização para criar este contrato.');
            return;
        }

        const isNewContract = !initialData?.id;

        if (!useNewNumbering) {
            const currentNumber = (numberInputRef.current || formData.number || '');
            if (!currentNumber || !/^\d{3}$/.test(currentNumber)) {
                setNumberError('Formato inválido. Use 3 dígitos (ex: 001, 042, 123).');
                return;
            }
        }

        setIsSubmitting(true);
        try {
            const payload = { ...formData, organization_id: organizationId };

            // Reserva o sequencial só agora — trocar de obra antes do submit
            // não deve queimar números.
            if (useNewNumbering && isNewContract) {
                try {
                    payload.number = await generateDocumentNumber(numberingDocType, organizationId, {
                        projectId: (payload.project_id as string) || undefined,
                        // Vendas/Locação numeram por EMPREENDIMENTO (CTV/CTL), não por obra.
                        empreendimentoId: (payload.empreendimento_id as string) || undefined,
                        clientId: (payload.client_id as string) || undefined,
                        supplierId: (payload.supplier_id as string) || undefined,
                        costCenterId: (payload.cost_center_id as string) || undefined,
                    });
                } catch (numErr: unknown) {
                    const numMsg = numErr instanceof MissingCodeError
                        ? numErr.message
                        : (numErr instanceof Error ? numErr.message : String(numErr));
                    setNumberError(numMsg);
                    setIsSubmitting(false);
                    return;
                }
            }
            if (payload.is_recurring) {
                payload.payment_installments = undefined;
            } else {
                payload.billing_cycle = undefined;
                payload.due_day = undefined;
                // Valor variável só existe em contrato recorrente (a opção nem aparece fora dele).
                if (payload.installment_value_mode === 'VARIAVEL') payload.installment_value_mode = 'FIXO';
            }
            if (payload.payment_term_type === 'Parcelado' && !payload.is_recurring) {
                payload.payment_schedule = installmentSchedule;
            } else {
                payload.payment_schedule = undefined;
            }
            // Sanitize all UUID fields: any _id key with empty string fails Postgres UUID cast
            for (const key of Object.keys(payload) as (keyof typeof payload)[]) {
                if (key.endsWith('_id') && (payload[key] as unknown) === '') {
                    (payload as Record<string, unknown>)[key] = undefined;
                }
            }
            // Sanitize DATE fields: empty string would fail Postgres date cast
            if (!payload.end_date) payload.end_date = undefined;
            if (!payload.start_date) payload.start_date = undefined;
            const keepOpen = submitModeRef.current === 'stay';
            await onSubmit(payload, { keepOpen });
            onToast?.(initialData?.id ? 'Contrato atualizado com sucesso!' : 'Contrato criado com sucesso!', 'success');
        } catch (err: unknown) {
            const msg = err instanceof Error
                ? err.message
                : (err && typeof err === 'object' && 'message' in err)
                    ? String((err as { message: unknown }).message)
                    : String(err);
            console.error("Erro ao processar contrato:", err);
            // Constraint de número duplicado — incrementa automaticamente e tenta de novo.
            // No modo novo o sequencial é atômico (RPC no banco); uma colisão aqui seria
            // sinal de outro problema, não de corrida — não faz sentido "sugerir" um 001.
            if (!(useNewNumbering && isNewContract) && (msg.includes('contracts_outgoing_num_unique') || msg.includes('contracts_incoming_num_unique'))) {
                try {
                    const dir = contractDirection;
                    let q = supabase.from('contracts').select('number').eq('organization_id', organizationId ?? '');
                    if (dir === 'OUTGOING') q = q.eq('direction', 'OUTGOING');
                    else q = (q as any).or('direction.eq.INCOMING,direction.is.null');
                    const { data: rows } = await q;
                    const used = new Set((rows ?? []).map((r: any) => parseInt(r.number ?? '', 10)).filter((n: number) => !isNaN(n)));
                    let next = 1;
                    while (used.has(next)) next++;
                    const nextNum = String(next).padStart(3, '0');
                    numberInputRef.current = nextNum;
                    setFormData(prev => ({ ...prev, number: nextNum }));
                    setNumberError(`Número em uso. Sugerido: ${nextNum}`);
                } catch { /* ignore */ }
            } else {
                setError(msg || "Erro desconhecido ao salvar contrato.");
                onToast?.(msg || 'Erro ao salvar contrato.', 'error');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const isOutgoing = direction === 'OUTGOING' || (formData.direction ?? initialData?.direction) === 'OUTGOING';

    // A conta só aparece (e só é gravada pela tela) no contrato de saída — no de
    // entrada a regra não preenche um campo que o usuário não vê.
    const trocarCentroDeCusto = (v: string) => {
        if (!isOutgoing) { setFormData({ ...formData, cost_center_id: v }); return; }
        const r = contaPeloCentroDeCusto({
            contaAtual: formData.payment_account_id, contaPreenchidaAntes: contaAutoRef.current,
            contaDoCentro: costCenters.find(c => c.id === v)?.payment_account_id,
            contasDisponiveis: paymentAccounts.map(a => a.id),
        });
        contaAutoRef.current = r.preenchida;
        setFormData({ ...formData, cost_center_id: v, payment_account_id: r.conta ?? undefined });
    };

    const handleCreateClient = async () => {
        if (!newClientName.trim() || !organizationId) return;
        setSavingClient(true);
        try {
            const client = await crmClientService.saveClient({
                organization_id: organizationId,
                name: newClientName.trim(),
                document: newClientDoc.trim() || undefined,
                type: newClientType,
            } as any);
            const simple = { id: client.id, name: client.name, document: (client as any).document };
            setCrmClients(prev => [...prev, simple].sort((a, b) => a.name.localeCompare(b.name)));
            setFormData(prev => ({ ...prev, client_id: client.id }));
            setShowClientCreate(false);
            setNewClientName('');
            setNewClientDoc('');
        } catch (e) {
            console.error('Erro ao criar cliente:', e);
        } finally {
            setSavingClient(false);
        }
    };

    if (!isOpen) return null;

    /* Cronograma — no drawer mora na coluna lateral (1/3); embutido na aba,
       entra no card branco como terceira seção do mesmo formulário, em 3
       colunas (data/select de 1600px de largura não ganha nada). */
    const cronogramaBlock = showGroup('cronograma') ? (
        <div className={secaoCls}>
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                <Calendar className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-gray-900">Cronograma</h3>
            </div>
            <div className={inline ? 'grid grid-cols-3 gap-x-6 gap-y-4' : 'space-y-4'}>
                <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-500 ml-1">Data Início</label>
                    <input
                        type="date"
                        required
                        value={formData.start_date}
                        onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                        className={`w-full px-3 h-9 ${inline ? 'bg-white border border-gray-300' : 'bg-white border border-gray-300'} rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all hover:border-blue-200`}
                    />
                </div>
                <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-500 ml-1">
                        {formData.is_recurring ? "Data Fim (Limite Opcional)" : "Data Fim (Previsão)"}
                    </label>
                    <input
                        type="date"
                        required={!formData.is_recurring}
                        value={formData.end_date || ''}
                        onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                        className={`w-full px-3 h-9 ${inline ? 'bg-white border border-gray-300' : 'bg-white border border-gray-300'} rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all hover:border-blue-200`}
                    />
                </div>
                <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-500 ml-1">Índice Reajuste</label>
                    <select
                        value={formData.reajuste_index}
                        onChange={(e) => setFormData({ ...formData, reajuste_index: e.target.value })}
                        className={`w-full px-3 h-9 ${inline ? 'bg-white border border-gray-300' : 'bg-white border border-gray-300'} rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all hover:border-blue-200 select-none`}
                    >
                        <option value="INCC">INCC</option>
                        <option value="IPCA">IPCA</option>
                        <option value="IGP-M">IGP-M</option>
                        <option value="Outros">Outros</option>
                        <option value="Sem Reajuste">Sem Reajuste</option>
                    </select>
                </div>
            </div>
        </div>
    ) : null;

    return (
        <>
        <div className={inline ? '' : 'fixed inset-0 z-[100]'}>
            {!inline && (
                <div className="absolute inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300" onClick={onClose} />
            )}
            <div className={inline
                ? 'flex flex-col'
                : 'absolute top-0 right-0 bottom-0 flex flex-col bg-white shadow-2xl w-full max-w-5xl overflow-hidden border-l border-gray-200 animate-in slide-in-from-right duration-300'}>
                {/* Header — embutido como aba, o cabeçalho e o "voltar" são os da
                    tela de detalhe do contrato; um segundo título aqui duplicaria
                    contexto já visível (§18 do guia de UI). */}
                {!inline && (
                <div className="border-b border-gray-100 bg-gray-50/50 flex justify-between items-start gap-6 shrink-0 px-8 py-6">
                    <div className="flex items-start gap-5 flex-1 min-w-0">
                        <div className="flex flex-col items-center gap-2 shrink-0">
                            <div className="bg-blue-600 p-2.5 rounded-[6px] text-white shadow-lg shadow-blue-100 flex items-center justify-center w-12 h-12">
                                <FileText className="w-6 h-6" />
                            </div>
                            <div className="text-xs font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-100 shadow-sm text-center">
                                {initialData?.id ? 'EDIT' : 'NOVO'}
                            </div>
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <div className="flex items-center gap-3 flex-wrap">
                                <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">
                                    {initialData?.id ? 'Ajustar Contrato' : (titleNew ?? (isOutgoing ? 'Novo Contrato de Serviço' : 'Novo Contrato'))}
                                </h2>
                                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-gray-100 rounded-md border border-gray-200 shadow-sm">
                                    <span className="text-[11px] font-medium text-gray-500">Módulo:</span>
                                    <span className="text-xs font-medium text-gray-700">
                                        {moduleLabel ?? (isOutgoing ? 'Contratos de Serviço ao Cliente' : 'Gestão Estratégica de Suprimentos')}
                                    </span>
                                </div>
                            </div>
                            <p className="text-sm text-gray-500 font-medium leading-tight">
                                {initialData?.id ? 'Atualize as informações do contrato selecionado.' : 'Preencha os dados para criar um novo contrato.'}
                            </p>
                        </div>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={onClose}
                        className="text-gray-400 hover:text-gray-600 rounded-full"
                    >
                        <X className="w-6 h-6" />
                    </Button>
                </div>
                )}

                {/* Form Body — drawer: 2 colunas (2:1) com scroll próprio.
                    Inline: bloco único que cresce na página, e a antiga coluna
                    lateral vira a barra de rodapé com o botão de salvar. */}
                {/* Rodapé vazio (Salvar na barra do topo, sem erro): o form não leva
                    space-y — no Tailwind v4 ele dá margem a todo filho que não é o ÚLTIMO,
                    e o rodapé escondido continua sendo o último: sobravam 12px embaixo. */}
                <form id={formId} onSubmit={handleSubmit} className={inline ? (barraDeAcoes && !error ? '' : 'space-y-3') : 'flex-1 overflow-hidden flex flex-col md:flex-row'}>
                    {/* Main Section (2/3 no drawer) */}
                    <div className={inline
                        ? (cardsSeparados ? 'space-y-3' : 'bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-8')
                        : 'flex-[2] overflow-y-auto p-10 space-y-8 scrollbar-hide border-r border-gray-100 bg-white'}>
                        {/* Section: Identificação */}
                        {showGroup('identificacao') && (
                        <div className={secaoCls}>
                            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                                <div className="flex items-center gap-2">
                                    <Tag className="w-4 h-4 text-blue-600" />
                                    <h3 className="text-sm font-semibold text-gray-900">Identificação do Contrato</h3>
                                </div>
                                <div className="flex items-center gap-3">
                                    <span className="text-xs font-medium text-gray-500">É um contrato recorrente?</span>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input 
                                            type="checkbox" 
                                            className="sr-only peer"
                                            checked={formData.is_recurring}
                                            onChange={(e) => setFormData({
                                                ...formData,
                                                is_recurring: e.target.checked,
                                                // Clear end_date when switching to recurring (it's optional for recurring)
                                                end_date: e.target.checked ? undefined : formData.end_date,
                                            })}
                                        />
                                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                                    </label>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                {needsOrgPicker && (
                                    <div className="col-span-2 space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Organização *</label>
                                        <div className="relative group">
                                            <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                                            <select
                                                required
                                                value={pickedOrgId}
                                                onChange={(e) => setPickedOrgId(e.target.value)}
                                                className="w-full pl-9 pr-3 h-9 bg-amber-50 border border-amber-200 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer"
                                            >
                                                <option value="">Selecione a organização deste contrato</option>
                                                {writableOrganizations.map(org => (
                                                    <option key={org.id} value={org.id}>{org.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <p className="text-xs text-amber-600 ml-1">
                                            "Todas as Organizações" está selecionado — escolha em qual organização este contrato deve ser criado.
                                        </p>
                                    </div>
                                )}
                                {/* Dona do contrato — decide de onde vêm centro de custo, plano de
                                    contas e empreendimento (avisoOrganizacao, abaixo). Só no contrato
                                    JÁ existente (o seletor acima cobre a criação) e só onde o chamador
                                    liga o "Mover" (25/10/2026 — antes ficava solto no cabeçalho da tela,
                                    fora do card de identificação). */}
                                {!needsOrgPicker && initialData?.id && activeOrgName && onMoverOrganizacao && (
                                    <div className="col-span-2 space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Organização</label>
                                        <div className="flex items-center justify-between gap-3 px-3 h-9 bg-gray-50 border border-gray-100 rounded-[6px]">
                                            <span className="flex items-center gap-2 text-sm font-semibold text-gray-900 truncate">
                                                <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
                                                {activeOrgName}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={onMoverOrganizacao}
                                                className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline shrink-0 pointer-coarse:py-2 pointer-coarse:-my-2"
                                                title="Mover este contrato, com títulos e documentos, para outra organização"
                                            >
                                                <ArrowRightLeft className="w-3 h-3" /> Mover
                                            </button>
                                        </div>
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Número do Contrato</label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            required={!useNewNumbering}
                                            readOnly={useNewNumbering}
                                            maxLength={useNewNumbering ? undefined : 3}
                                            placeholder={useNewNumbering ? 'Gerado ao salvar' : (isFetchingNumber ? 'Carregando...' : '001')}
                                            // `formData.number` primeiro: em contrato novo ele é '' (cai no
                                            // placeholder "Gerado ao salvar"), e ao REGERAR ele carrega o
                                            // número recém-gravado — ler só `initialData` deixaria a tela
                                            // mostrando o número antigo depois de regerar.
                                            value={useNewNumbering ? (formData.number || initialData?.number || '') : (formData.number ?? '')}
                                            onChange={(e) => {
                                                if (useNewNumbering) return;
                                                numberInputRef.current = e.target.value;
                                                setNumberError(null);
                                                setFormData({ ...formData, number: e.target.value });
                                            }}
                                            onBlur={handleNumberBlur}
                                            // Valor sempre escuro, mesmo automático/só-leitura: cinza-claro
                                            // lê como placeholder vazio (guia §32). Quem diz que é
                                            // automático é o botão de regerar e o motivo da trava.
                                            className={`w-full px-3 h-9 bg-white border rounded-[6px] text-sm font-semibold font-mono text-gray-900 focus:outline-none focus:ring-2 transition-all ${numberError ? 'border-red-400 focus:ring-red-500/10 focus:border-red-500' : 'border-gray-300 focus:ring-blue-500/10 focus:border-blue-500'} read-only:bg-gray-50`}
                                        />
                                        {isCheckingNumber && (
                                            <div className="absolute right-4 top-1/2 -translate-y-1/2">
                                                <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                                            </div>
                                        )}
                                        {/* Regerar número — só em contrato JÁ existente, e só enquanto
                                            ele não saiu para fora (emitido/enviado p/ assinatura/assinado). */}
                                        {useNewNumbering && initialData?.id && !isCheckingNumber && (
                                            <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                                <ActionIconButton
                                                    kind="edit"
                                                    icon={isRegenerating
                                                        ? <Loader2 className="w-4 h-4 animate-spin" />
                                                        : <RefreshCw className="w-4 h-4" />}
                                                    title={numberLockReason ?? 'Regerar número pela máscara atual'}
                                                    disabled={!podeRegerar || isRegenerating}
                                                    onClick={handleRegenerateNumber}
                                                />
                                            </div>
                                        )}
                                    </div>
                                    {useNewNumbering && initialData?.id && numberLockReason && (
                                        <p className="text-xs text-gray-400 ml-1">{numberLockReason}</p>
                                    )}
                                    {numberError && (
                                        <p className="text-xs text-red-500 ml-1 flex items-center gap-1">
                                            <AlertCircle className="w-3 h-3" /> {numberError}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Título / Objeto</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Título resumido do contrato"
                                        value={formData.title}
                                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                                <div className="col-span-2 space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">
                                        Número do Contrato do {isOutgoing ? 'Cliente' : 'Fornecedor'} (Opcional)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder={`Número atribuído pelo ${isOutgoing ? 'cliente' : 'fornecedor'} a este contrato, se houver`}
                                        value={formData.client_contract_number || ''}
                                        onChange={(e) => setFormData({ ...formData, client_contract_number: e.target.value })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                                {isOutgoing ? (
                                    <div className="col-span-2 space-y-1.5">
                                        <div className="flex items-center justify-between ml-1">
                                            <label className="text-xs font-semibold text-slate-500">Cliente / Contratante</label>
                                            {!showClientCreate && (
                                                <button type="button" onClick={() => setShowClientCreate(true)} className="text-xs font-medium text-blue-600 hover:text-blue-800">
                                                    + Novo Cliente
                                                </button>
                                            )}
                                        </div>
                                        {showClientCreate ? (
                                            <div className="p-4 bg-blue-50 border border-blue-100 rounded-[10px] space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
                                                <p className="text-xs font-semibold text-blue-700">Cadastrar novo cliente</p>
                                                <div className="flex bg-white rounded-[6px] border border-blue-200 p-1 gap-1">
                                                    {(['PJ', 'PF'] as const).map(t => (
                                                        <button key={t} type="button" onClick={() => setNewClientType(t)}
                                                            className={`flex-1 py-2 rounded-[6px] text-xs font-semibold transition-all ${newClientType === t ? 'bg-blue-600 text-white' : 'text-gray-700 hover:text-gray-900'}`}>
                                                            {t === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}
                                                        </button>
                                                    ))}
                                                </div>
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="Nome / Razão Social *"
                                                    value={newClientName}
                                                    onChange={e => setNewClientName(e.target.value)}
                                                    className="w-full px-4 h-9 bg-white border border-blue-200 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                                />
                                                <input
                                                    type="text"
                                                    placeholder={newClientType === 'PJ' ? 'CNPJ (opcional)' : 'CPF (opcional)'}
                                                    value={newClientDoc}
                                                    onChange={e => setNewClientDoc(e.target.value)}
                                                    className="w-full px-4 h-9 bg-white border border-blue-200 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                                />
                                                <div className="flex gap-2">
                                                    <Button type="button" variant="primary" onClick={handleCreateClient} disabled={!newClientName.trim() || savingClient}
                                                        className="flex-1 py-2.5 rounded-[6px] text-button font-semibold">
                                                        {savingClient ? 'Salvando…' : 'Salvar Cliente'}
                                                    </Button>
                                                    <Button type="button" variant="secondary" onClick={() => { setShowClientCreate(false); setNewClientName(''); setNewClientDoc(''); }}
                                                        className="px-4 py-2.5 rounded-[6px] text-button font-medium">
                                                        Cancelar
                                                    </Button>
                                                </div>
                                            </div>
                                        ) : (
                                            <ClientSelect
                                                clients={crmClients}
                                                value={formData.client_id || ''}
                                                onChange={(v) => setFormData({ ...formData, client_id: v })}
                                                placeholder={crmClients.length === 0 ? 'Nenhum cliente — clique em + Novo Cliente' : 'Selecione o cliente'}
                                                triggerClassName="w-full h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                        )}
                                    </div>
                                ) : (
                                    <div className="col-span-2 space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Fornecedor / Contratado</label>
                                        <SupplierSelect
                                            suppliers={suppliers}
                                            value={formData.supplier_id || ''}
                                            onChange={(v) => setFormData({ ...formData, supplier_id: v })}
                                            placeholder="Selecione um fornecedor"
                                            size="sm"
                                        />
                                    </div>
                                )}
                                {/* Tipo de Contrato e Natureza — classificam o
                                    contrato, não o dinheiro dele: moraram em
                                    "Valores e Classificação" (aba Financeiro) e
                                    voltaram para a identificação, na aba Resumo.
                                    A Natureza é o que liga a seção Locação, que
                                    já vive no Resumo. */}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Tipo de Contrato</label>
                                    <select
                                        required
                                        value={formData.contract_type}
                                        onChange={(e) => setFormData({ ...formData, contract_type: e.target.value as ContractType })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                    >
                                        {isOutgoing && (
                                            <optgroup label="Serviços ao Cliente">
                                                {contractTypes.filter(t => t.category === 'Serviços').map(t => (
                                                    <option key={t.id} value={t.name}>{t.name}</option>
                                                ))}
                                            </optgroup>
                                        )}
                                        <optgroup label="Suprimentos">
                                            {contractTypes.filter(t => t.category === 'Suprimentos').map(t => (
                                                <option key={t.id} value={t.name}>{t.name}</option>
                                            ))}
                                        </optgroup>
                                        <optgroup label="Geral">
                                            {contractTypes.filter(t => t.category === 'Geral').map(t => (
                                                <option key={t.id} value={t.name}>{t.name}</option>
                                            ))}
                                        </optgroup>
                                    </select>
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Natureza</label>
                                    <select
                                        required
                                        value={formData.nature}
                                        onChange={(e) => setFormData({ ...formData, nature: e.target.value as ContractNature })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                    >
                                        <option value="Fornecimento">Fornecimento</option>
                                        <option value="Serviço">Serviço</option>
                                        <option value="Mão de Obra">Mão de Obra</option>
                                        <option value="Locação">Locação</option>
                                        <option value="Outros">Outros</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        )}

                        {/* Section: Status do contrato — na tela de detalhe vive na
                            aba Emissão, acima dos documentos e da assinatura.
                            O upload "Contrato Assinado (GED)" que ficava aqui
                            saiu: duplicava as versões de documento da mesma aba,
                            e o ZapSign assinava o arquivo do GED em vez da versão
                            emitida. O documento do contrato agora só entra como
                            versão (contract_document_versions); signed_contract_url
                            é só o PDF assinado que o webhook do sign-contract grava. */}
                        {showGroup('status_documento') && (
                        <div className={secaoCls}>
                            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                <FileText className="w-4 h-4 text-blue-600" />
                                <h3 className="text-sm font-semibold text-gray-900">Status do contrato</h3>
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                {/* Campo curto: meia linha (§30), não a linha inteira. */}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Status do Contrato</label>
                                    <div className="relative group">
                                        <select
                                            required
                                            value={formData.status || 'Rascunho'}
                                            onChange={(e) => setFormData({ ...formData, status: e.target.value as ContractStatus })}
                                            className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                        >
                                            <option value="Rascunho">Rascunho (interno)</option>
                                            <option value="Minuta">Minuta (visível ao cliente)</option>
                                            <option value="Revisão">Revisão</option>
                                            <option value="Enviado">Enviado</option>
                                            <option value="Aprovado">Aprovado</option>
                                            <option value="Assinado">Assinado</option>
                                            <option value="Ativo">Ativo</option>
                                            <option value="Concluído">Concluído</option>
                                            <option value="Suspenso">Suspenso</option>
                                            <option value="Encerrado">Encerrado</option>
                                            <option value="Cancelado">Cancelado</option>
                                        </select>
                                    </div>
                                </div>
                            </div>
                        </div>
                        )}

                        {/* Section: Escopo (OUTGOING only) */}
                        {showGroup('escopo') && isOutgoing && (
                            <div className={secaoCls}>
                                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <ClipboardList className="w-4 h-4 text-blue-600" />
                                    <h3 className="text-sm font-semibold text-gray-900">Escopo do Serviço</h3>
                                </div>
                                <div className="grid grid-cols-1 gap-6">
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between ml-1">
                                            <label className="text-xs font-semibold text-slate-500">Escopo / Objeto do Contrato</label>
                                            <div className="flex gap-2">
                                                <button type="button" onClick={() => setScopePickerOpen(true)}
                                                    className="text-xs font-medium text-blue-600 hover:text-blue-800 pointer-coarse:py-2 pointer-coarse:-my-2">
                                                    Buscar Salvo
                                                </button>
                                                <span className="text-gray-200">|</span>
                                                <button type="button" onClick={() => setScopeManagerOpen(true)}
                                                    className="text-xs font-medium text-gray-400 hover:text-gray-700 pointer-coarse:py-2 pointer-coarse:-my-2">
                                                    Gerenciar
                                                </button>
                                            </div>
                                        </div>
                                        <textarea
                                            rows={3}
                                            placeholder="Descreva o objeto e escopo detalhado dos serviços contratados"
                                            value={formData.description || ''}
                                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                            className="w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all resize-none enabled:hover:border-gray-400"
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500 ml-1">Serviços Inclusos</label>
                                            <textarea
                                                rows={3}
                                                placeholder="Liste os serviços incluídos no contrato"
                                                value={formData.services_included || ''}
                                                onChange={(e) => setFormData({ ...formData, services_included: e.target.value })}
                                                className="w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all resize-none enabled:hover:border-gray-400"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500 ml-1">Serviços Excluídos</label>
                                            <textarea
                                                rows={3}
                                                placeholder="Liste os serviços NÃO incluídos no contrato"
                                                value={formData.services_excluded || ''}
                                                onChange={(e) => setFormData({ ...formData, services_excluded: e.target.value })}
                                                className="w-full px-3 py-2 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all resize-none enabled:hover:border-gray-400"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Section: Partes e Execução (OUTGOING only) */}
                        {showGroup('partes') && isOutgoing && (
                            <div className={secaoCls}>
                                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <Users className="w-4 h-4 text-blue-600" />
                                    <h3 className="text-sm font-semibold text-gray-900">Partes e Execução</h3>
                                </div>
                                <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Responsável Interno</label>
                                        {employees.length > 0 ? (
                                            <select
                                                value={formData.internal_responsible || ''}
                                                onChange={e => setFormData({ ...formData, internal_responsible: e.target.value })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                            >
                                                <option value="">Selecione o responsável</option>
                                                {employees.map(e => (
                                                    <option key={e.id} value={e.name}>
                                                        {e.name}{e.role ? ` — ${e.role}` : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        ) : (
                                            <input
                                                type="text"
                                                placeholder="Nome do responsável pela empresa"
                                                value={formData.internal_responsible || ''}
                                                onChange={e => setFormData({ ...formData, internal_responsible: e.target.value })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                        )}
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Responsável do Cliente</label>
                                        <input
                                            type="text"
                                            placeholder="Nome do responsável no cliente"
                                            value={formData.client_responsible || ''}
                                            onChange={(e) => setFormData({ ...formData, client_responsible: e.target.value })}
                                            className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                        />
                                    </div>
                                    <div className="col-span-2 space-y-3">
                                        <div className="flex items-center gap-2 ml-1">
                                            <MapPin className="w-3.5 h-3.5 text-blue-500" />
                                            <label className="text-xs font-semibold text-slate-500">Endereço de Execução</label>
                                        </div>
                                        <div className="grid grid-cols-[1fr_120px] gap-3">
                                            <input
                                                type="text"
                                                placeholder="Logradouro (rua, avenida…)"
                                                value={formData.execution_street || ''}
                                                onChange={(e) => setFormData({ ...formData, execution_street: e.target.value })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                            <input
                                                type="text"
                                                placeholder="Número"
                                                value={formData.execution_number || ''}
                                                onChange={(e) => setFormData({ ...formData, execution_number: e.target.value })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                        </div>
                                        <div className="grid grid-cols-[1fr_1fr_80px_100px] gap-3">
                                            <input
                                                type="text"
                                                placeholder="Bairro"
                                                value={formData.execution_neighborhood || ''}
                                                onChange={(e) => setFormData({ ...formData, execution_neighborhood: e.target.value })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                            <input
                                                type="text"
                                                placeholder="Cidade"
                                                value={formData.execution_city || ''}
                                                onChange={(e) => setFormData({ ...formData, execution_city: e.target.value })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                            <input
                                                type="text"
                                                placeholder="UF"
                                                maxLength={2}
                                                value={formData.execution_state || ''}
                                                onChange={(e) => setFormData({ ...formData, execution_state: e.target.value.toUpperCase() })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium uppercase focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                            <input
                                                type="text"
                                                placeholder="CEP"
                                                maxLength={9}
                                                value={formData.execution_zip || ''}
                                                onChange={(e) => setFormData({ ...formData, execution_zip: e.target.value })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">SLA (Dias de Resposta)</label>
                                        <div className="relative group">
                                            <input
                                                type="number"
                                                min="0"
                                                placeholder="Ex: 2"
                                                value={formData.sla_days ?? ''}
                                                onChange={(e) => setFormData({ ...formData, sla_days: parseInt(e.target.value) || undefined })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">Dias</span>
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Garantia Contratual</label>
                                        <div className="relative group">
                                            <input
                                                type="number"
                                                min="0"
                                                placeholder="Ex: 12"
                                                value={formData.warranty_months ?? ''}
                                                onChange={(e) => setFormData({ ...formData, warranty_months: parseInt(e.target.value) || undefined })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                            />
                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">Meses</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Section: Classificação e Valores */}
                        {showGroup('valores') && (
                        <div className={secaoCls}>
                            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                <DollarSign className="w-4 h-4 text-blue-600" />
                                <h3 className="text-sm font-semibold text-gray-900">Valores</h3>
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">
                                        {!formData.is_recurring
                                            ? 'Valor Original (Base)'
                                            : modoValorParcela(formData) === 'VARIAVEL'
                                                ? 'Valor Estimado por Ciclo (Opcional)'
                                                : 'Valor por Ciclo (Opcional)'}
                                    </label>
                                    <div className="relative group">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">R$</span>
                                        <MoneyCentsInput
                                            required={!formData.is_recurring}
                                            placeholder={formData.is_recurring ? 'Variável — preencha se souber' : '0,00'}
                                            value={formData.original_value || ''}
                                            onChange={(v) => {
                                                const val = v === '' ? 0 : Number(v);
                                                setFormData({ ...formData, original_value: val });
                                            }}
                                            className="w-full pl-9 pr-3 h-9 bg-blue-50/30 border border-blue-100/50 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all"
                                        />
                                    </div>
                                </div>
                                {isOutgoing && (
                                    <>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500 ml-1">Valor Mão de Obra (Opcional)</label>
                                            <div className="relative group">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">R$</span>
                                                <MoneyCentsInput placeholder="0,00"
                                                    value={formData.labor_value || ''}
                                                    onChange={v => setFormData({ ...formData, labor_value: v === '' ? undefined : Number(v) })}
                                                    className="w-full pl-9 pr-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-semibold text-slate-500 ml-1">Valor Materiais (Opcional)</label>
                                            <div className="relative group">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">R$</span>
                                                <MoneyCentsInput placeholder="0,00"
                                                    value={formData.materials_value || ''}
                                                    onChange={v => setFormData({ ...formData, materials_value: v === '' ? undefined : Number(v) })}
                                                    className="w-full pl-9 pr-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                />
                                            </div>
                                        </div>
                                    </>
                                )}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Retenção de Garantia (%)</label>
                                    <div className="relative group">
                                        <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.1"
                                            value={formData.retention_rate || ''}
                                            onChange={(e) => {
                                                const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                                setFormData({ ...formData, retention_rate: val });
                                            }}
                                            className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                        />
                                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">%</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        )}

                        {/* Section: Pagamento */}
                        {showGroup('pagamento') && (
                        <div className={secaoCls}>
                            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                <HandCoins className="w-4 h-4 text-blue-600" />
                                <h3 className="text-sm font-semibold text-gray-900">Condições de Pagamento</h3>
                            </div>
                            {/* Embutido (aba Financeiro › Dados Gerais) em 3 colunas: Forma,
                                Condição e Prazo são campos curtos e ficavam 2+1, com meia
                                linha vazia (§30). Blocos largos usam col-span-full. */}
                            <div className={`grid ${inline ? 'grid-cols-3' : 'grid-cols-2'} gap-x-6 gap-y-4`}>
                                {/* Modalidade de faturamento */}
                                <div className="col-span-full space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Modalidade de Faturamento</label>
                                    <div className="flex gap-2 flex-wrap">
                                        {([
                                            { value: undefined, label: 'Padrão' },
                                            { value: 'MEDICAO', label: 'Por Medição' },
                                            { value: 'ETAPA', label: 'Por Etapa' },
                                            { value: 'SINAL_PARCELAS', label: 'Sinal + Parcelas' },
                                            { value: 'COST_PLUS', label: 'Administração' },
                                        ] as const).map(opt => (
                                            <button
                                                key={opt.label}
                                                type="button"
                                                onClick={() => setFormData(prev => ({ ...prev, billing_mode: opt.value as any }))}
                                                className={`h-9 px-3.5 rounded-[6px] text-[13px] font-medium border transition-all ${
                                                    (formData.billing_mode ?? undefined) === opt.value
                                                        ? 'bg-blue-600 text-white border-blue-600'
                                                        : 'bg-gray-50 text-gray-500 border-gray-100 hover:border-blue-300'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                    {formData.billing_mode === 'MEDICAO' && (
                                        <div className="mt-3 p-4 bg-blue-50 border border-blue-100 rounded-[10px] space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
                                            <p className="text-xs font-semibold text-blue-700">Exigências para liberar pagamento</p>
                                            <div className="space-y-1.5">
                                                {([
                                                    { key: 'require_invoice' as const, label: 'Nota Fiscal obrigatória' },
                                                    { key: 'require_evidence' as const, label: 'Evidência fotográfica obrigatória' },
                                                    { key: 'require_approval' as const, label: 'Aprovação manual obrigatória' },
                                                ]).map(({ key, label }) => (
                                                    <label key={key} className="flex items-center gap-3 cursor-pointer group">
                                                        <input
                                                            type="checkbox"
                                                            checked={(formData.release_requirements as any)?.[key] ?? false}
                                                            onChange={e => setFormData(prev => ({
                                                                ...prev,
                                                                release_requirements: {
                                                                    require_invoice: false,
                                                                    require_evidence: false,
                                                                    require_approval: false,
                                                                    ...(prev.release_requirements ?? {}),
                                                                    [key]: e.target.checked,
                                                                },
                                                            }))}
                                                            className="w-4 h-4 rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                                                        />
                                                        <span className="text-xs font-medium text-blue-800">{label}</span>
                                                    </label>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Forma de Pagamento</label>
                                    <select
                                        required
                                        value={formData.payment_method}
                                        onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                    >
                                        <option value="Boleto Bancário">Boleto Bancário</option>
                                        <option value="Pix">Pix</option>
                                        <option value="Cartão de Crédito">Cartão de Crédito</option>
                                        <option value="Cartão de Débito">Cartão de Débito</option>
                                        <option value="Transferência Bancária">Transferência Bancária</option>
                                        <option value="Dinheiro">Dinheiro</option>
                                    </select>
                                </div>
                                {isOutgoing && (
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Conta de Recebimento</label>
                                        <div className="relative group">
                                            <select
                                                value={formData.payment_account_id || ''}
                                                onChange={(e) => setFormData({ ...formData, payment_account_id: e.target.value || undefined })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                            >
                                                <option value="">Selecione a conta da organização</option>
                                                {paymentAccounts.map(acc => (
                                                    <option key={acc.id} value={acc.id}>
                                                        {acc.name}{acc.bank ? ` — ${acc.bank}` : ''}{acc.account_number ? ` (${acc.account_number})` : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                )}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Condição de Pagamento</label>
                                    <div className="flex h-9 pointer-coarse:h-10 bg-gray-50 rounded-[6px] p-0.5 border border-gray-100">
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, payment_term_type: 'Vista' })}
                                            className={`flex-1 px-3 rounded-[4px] text-[13px] font-medium transition-all ${formData.payment_term_type === 'Vista' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                                        >
                                            À Vista
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, payment_term_type: 'Parcelado' })}
                                            className={`flex-1 px-3 rounded-[4px] text-[13px] font-medium transition-all ${formData.payment_term_type === 'Parcelado' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-700 hover:text-gray-900'}`}
                                        >
                                            Parcelado
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Prazo de Pagamento (Dias)</label>
                                    <div className="relative group">
                                        <input
                                            type="number"
                                            min="0"
                                            value={formData.payment_days ?? ''}
                                            onChange={(e) => setFormData({ ...formData, payment_days: parseInt(e.target.value) || 0 })}
                                            className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                        />
                                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">Dias</span>
                                    </div>
                                </div>

                                {formData.payment_term_type === 'Parcelado' && !formData.is_recurring && (() => {
                                    const total = valorAtualDoContrato;
                                    const soma = somaDoCronograma(installmentSchedule);
                                    const divergente = Math.abs(soma - total) > 0.01;
                                    const parcelasDoPlano = installmentSchedule.filter(l => l.installment_type !== TIPO_ENTRADA);
                                    const valorParcela = parcelasDoPlano[0]?.value ?? 0;
                                    const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
                                    const rotuloTipo = (tipo?: string | null) =>
                                        tipo === TIPO_ENTRADA ? 'Entrada' : (labelForInstallmentType(DEFAULT_PAYMENT_TYPES, tipo ?? undefined) || '—');
                                    const campo = 'w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all hover:border-blue-200 disabled:bg-slate-50 disabled:cursor-not-allowed';
                                    // Venda com juros (Price/SAC): as linhas vêm do "Montar plano" da
                                    // negociação, com juros/principal por parcela. Estes campos regeram
                                    // parcelas IGUAIS e SEM juros — mexer neles apagaria os juros em
                                    // silêncio (plano 2026-11-10-juros-parcelamento-pendencias, item 4).
                                    // Ficam travados, com o motivo escrito abaixo.
                                    const cronogramaComJuros = installmentSchedule.some(l => (Number(l.interest) || 0) > 0);
                                    const jurosDoCronograma = installmentSchedule.reduce((t, l) => t + (Number(l.interest) || 0), 0);
                                    const motivoJuros = cronogramaComJuros
                                        ? 'As parcelas têm juros (Price/SAC) do plano da negociação — mudar entrada, nº, periodicidade ou vencimento aqui regeraria parcelas sem juros. Refaça em Gerenciar Negociação › Financeiro › "Montar plano".'
                                        : undefined;
                                    return (
                                    <div className="space-y-4 animate-in fade-in slide-in-from-left-2 duration-300 col-span-full">
                                        {/* O que o usuário pensa: entrada + N parcelas de X em X meses. Os
                                            campos regeram o cronograma abaixo; as linhas continuam editáveis
                                            uma a uma (utils/contractInstallments.ts). Malha do §30: campo
                                            curto em grade, nunca em coluna única. */}
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-500 ml-1">Entrada (Opcional)</label>
                                                <div className="relative group">
                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">R$</span>
                                                    <MoneyCentsInput
                                                        placeholder="0,00"
                                                        value={gerador.entrada || ''}
                                                        onChange={(v) => atualizarGerador({ entrada: v === '' ? 0 : Number(v) })}
                                                        disabled={cronogramaComJuros}
                                                        title={motivoJuros}
                                                        className={`${campo} pl-9`}
                                                    />
                                                </div>
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-500 ml-1">Vencimento da Entrada</label>
                                                <input
                                                    type="date"
                                                    value={gerador.vencimentoEntrada}
                                                    disabled={cronogramaComJuros || !(gerador.entrada > 0)}
                                                    title={motivoJuros}
                                                    onChange={(e) => atualizarGerador({ vencimentoEntrada: e.target.value })}
                                                    className={`${campo} text-gray-900 disabled:cursor-not-allowed`}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-500 ml-1">Nº de Parcelas</label>
                                                <div className="relative group">
                                                    <input
                                                        type="number"
                                                        min="1"
                                                        step="1"
                                                        value={gerador.parcelas}
                                                        onChange={(e) => atualizarGerador({ parcelas: Math.max(1, parseInt(e.target.value) || 1) })}
                                                        disabled={cronogramaComJuros}
                                                        title={motivoJuros}
                                                        className={campo}
                                                    />
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">X</span>
                                                </div>
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-500 ml-1">Periodicidade</label>
                                                <select
                                                    value={gerador.periodicidade}
                                                    onChange={(e) => atualizarGerador({ periodicidade: e.target.value as GeradorParcelas['periodicidade'] })}
                                                    disabled={cronogramaComJuros}
                                                    title={motivoJuros}
                                                    className={`${campo} appearance-none cursor-pointer`}
                                                >
                                                    {PERIODICIDADES_CONTRATO.map(p => (
                                                        <option key={p.value} value={p.value}>{p.value}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-500 ml-1">1º Vencimento das Parcelas</label>
                                                <input
                                                    type="date"
                                                    value={gerador.primeiroVencimento}
                                                    onChange={(e) => atualizarGerador({ primeiroVencimento: e.target.value })}
                                                    disabled={cronogramaComJuros}
                                                    title={motivoJuros}
                                                    className={campo}
                                                />
                                            </div>
                                        </div>
                                        {cronogramaComJuros ? (
                                        <p className="text-xs text-gray-600 ml-1">
                                            {parcelasDoPlano.length} parcelas com juros (R$ {fmt(jurosDoCronograma)} de juros no total). {motivoJuros}
                                        </p>
                                        ) : (
                                        <p className="text-xs text-gray-500 ml-1">
                                            {gerador.entrada > 0 ? `Entrada de R$ ${fmt(Math.min(gerador.entrada, total))} + ` : ''}
                                            {gerador.parcelas}× {gerador.periodicidade.toLowerCase()} de R$ {fmt(valorParcela)}
                                            {total <= 0 ? ' — informe o Valor Original para calcular as parcelas.' : ''}
                                            {gerador.entrada >= total && total > 0 ? ' — a entrada cobre o valor todo; as parcelas ficaram zeradas.' : ''}
                                        </p>
                                        )}

                                        {/* Embutido (Financeiro › Dados Gerais): a lista das parcelas mora
                                            só na sub-aba Parcelas (pedido de 24/10/2026 — aparecia nos dois
                                            lugares). Aqui ficam os campos que montam o plano; o aviso de soma
                                            divergente continua, senão mudar o Valor Original deixaria o
                                            cronograma antigo em silêncio (ele não se regera sozinho). */}
                                        {/* 26/10/2026: sem "Redistribuir" aqui — ele regerava tudo pelo total e
                                            ignorava parcela paga. A correção mora em Financeiro › Parcelas, que
                                            parte dos títulos (pagas ficam, valor/vencimento manual preservados). */}
                                        {inline && installmentSchedule.length > 0 && divergente && (
                                            <p className="text-xs text-red-500 ml-1">
                                                Soma das parcelas (R$ {fmt(soma)}) difere do valor do contrato (R$ {fmt(total)}, com aditivos).
                                                {' '}Corrija em Financeiro › Parcelas › "Corrigir divergência".
                                            </p>
                                        )}

                                        {!inline && installmentSchedule.length > 0 && (
                                            <div className="space-y-1.5">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-semibold text-slate-500 ml-1">Cronograma de Parcelas</label>
                                                    <button
                                                        type="button"
                                                        onClick={() => regerarCronograma(gerador)}
                                                        disabled={cronogramaComJuros}
                                                        title={motivoJuros}
                                                        className="text-xs text-blue-600 hover:text-blue-800 font-medium disabled:text-gray-500 disabled:cursor-not-allowed disabled:hover:text-gray-500"
                                                    >
                                                        Redistribuir igualmente
                                                    </button>
                                                </div>
                                                <div className="rounded-[10px] border border-gray-100 overflow-hidden">
                                                    <div className="grid grid-cols-[40px_1fr_1fr_1fr] bg-gray-50 border-b border-gray-100 px-4 py-2 text-xs font-semibold text-gray-500">
                                                        <span>#</span>
                                                        <span>Tipo</span>
                                                        <span>Vencimento</span>
                                                        <span className="text-right">Valor (R$)</span>
                                                    </div>
                                                    <div className="divide-y divide-gray-50 max-h-64 overflow-y-auto">
                                                        {installmentSchedule.map((inst, i) => (
                                                            <div key={i} className="grid grid-cols-[40px_1fr_1fr_1fr] items-center px-4 py-2 gap-2 hover:bg-gray-50 transition-colors">
                                                                <span className="text-xs font-semibold text-gray-500">{i + 1}</span>
                                                                <span className="block truncate text-sm font-normal text-gray-700" title={rotuloTipo(inst.installment_type)}>{rotuloTipo(inst.installment_type)}</span>
                                                                <input
                                                                    type="date"
                                                                    value={inst.date}
                                                                    onChange={e => {
                                                                        const updated = [...installmentSchedule];
                                                                        updated[i] = { ...updated[i], date: e.target.value };
                                                                        setInstallmentSchedule(updated);
                                                                    }}
                                                                    className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-[6px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                                />
                                                                <MoneyCentsInput
                                                                    value={inst.value}
                                                                    onChange={v => {
                                                                        const updated = [...installmentSchedule];
                                                                        updated[i] = comNovoValor(updated[i], v === '' ? 0 : Number(v));
                                                                        setInstallmentSchedule(updated);
                                                                    }}
                                                                    className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-[6px] text-sm text-right font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                                                />
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <div className="grid grid-cols-[40px_1fr_1fr_1fr] bg-gray-50 border-t border-gray-100 px-4 py-2">
                                                        <span className="col-span-3 text-xs font-semibold text-gray-500">Total</span>
                                                        <span className={`text-right text-[13px] font-semibold ${divergente ? 'text-red-600' : 'text-green-600'}`}>
                                                            R$ {fmt(soma)}
                                                        </span>
                                                    </div>
                                                </div>
                                                {divergente && (
                                                    <p className="text-xs text-red-500 ml-1">
                                                        Soma das parcelas difere do valor do contrato (R$ {fmt(total)})
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    );
                                })()}

                                {formData.is_recurring && (
                                    <>
                                        <div className="space-y-1.5 animate-in fade-in slide-in-from-left-2 duration-300">
                                            <label className="text-xs font-semibold text-slate-500 ml-1">Periodicidade</label>
                                            <select
                                                required
                                                value={formData.billing_cycle || 'Mensal'}
                                                onChange={(e) => setFormData({ ...formData, billing_cycle: e.target.value as Contract['billing_cycle'] })}
                                                className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                            >
                                                <option value="Mensal">Mensal</option>
                                                <option value="Bimestral">Bimestral</option>
                                                {/* Trimestral entrou em 2026-09-21 (migration 20270921000031 refez o CHECK de billing_cycle). */}
                                                <option value="Trimestral">Trimestral</option>
                                                <option value="Semestral">Semestral</option>
                                                <option value="Anual">Anual</option>
                                            </select>
                                        </div>
                                        <div className="space-y-1.5 animate-in fade-in slide-in-from-left-2 duration-300">
                                            <label className="text-xs font-semibold text-slate-500 ml-1">Dia de Vencimento</label>
                                            <div className="relative group">
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max="31"
                                                    required
                                                    value={formData.due_day}
                                                    onChange={(e) => setFormData({ ...formData, due_day: parseInt(e.target.value) || 10 })}
                                                    className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all hover:border-blue-200"
                                                />
                                            </div>
                                        </div>
                                        {/* Valor das parcelas (17/10/2026, docs/planos/2026-10-17-contrato-valor-fixo-ou-por-medicao.md):
                                            serviço pago por medição — faxina por diária, por exemplo — tem parcela que
                                            varia mês a mês; o valor do contrato vira estimativa. */}
                                        <div className="col-span-full space-y-1.5 animate-in fade-in slide-in-from-left-2 duration-300">
                                            <label className="text-xs font-semibold text-slate-500 ml-1">Valor das parcelas</label>
                                            <div className="flex gap-2 flex-wrap">
                                                {MODOS_VALOR_PARCELA.map(opt => (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        aria-pressed={modoValorParcela(formData) === opt.value}
                                                        onClick={() => setFormData(prev => ({ ...prev, installment_value_mode: opt.value }))}
                                                        className={`h-9 px-3.5 rounded-[6px] text-[13px] font-medium border transition-all ${
                                                            modoValorParcela(formData) === opt.value
                                                                ? 'bg-blue-600 text-white border-blue-600'
                                                                : 'bg-gray-50 text-gray-500 border-gray-100 hover:border-blue-300'
                                                        }`}
                                                    >
                                                        {opt.label}
                                                    </button>
                                                ))}
                                            </div>
                                            <p className="text-xs text-gray-500 ml-1">
                                                {MODOS_VALOR_PARCELA.find(m => m.value === modoValorParcela(formData))?.ajuda}
                                            </p>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>

                        )}

                        {/* Section: Locação (só quando nature = Locação) */}
                        {showGroup('locacao') && formData.nature === 'Locação' && (
                            <div className={secaoCls}>
                                <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <KeyRound className="w-4 h-4 text-emerald-600" />
                                    <h3 className="text-sm font-semibold text-gray-900">Locação</h3>
                                </div>
                                <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Fiador (opcional)</label>
                                        <input
                                            type="text"
                                            value={formData.guarantor_name || ''}
                                            onChange={(e) => setFormData({ ...formData, guarantor_name: e.target.value })}
                                            placeholder="Nome do fiador"
                                            className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all hover:border-blue-200"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-slate-500 ml-1">Multa Rescisória (nº de aluguéis)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.5"
                                            value={formData.rescission_penalty_months ?? ''}
                                            onChange={(e) => setFormData({ ...formData, rescission_penalty_months: e.target.value === '' ? undefined : parseFloat(e.target.value) })}
                                            placeholder="Ex.: 3"
                                            className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all hover:border-blue-200"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Garantia (caução / fiança / seguro)</label>
                                    {initialData?.id ? (
                                        <button
                                            type="button"
                                            onClick={() => setShowGuaranteeModal(true)}
                                            className="w-full h-9 px-3.5 bg-emerald-50 border border-emerald-100 rounded-[6px] text-[13px] font-medium text-emerald-700 hover:bg-emerald-100 transition-all flex items-center justify-center gap-1.5"
                                        >
                                            <Shield className="w-4 h-4" /> Adicionar / gerenciar garantia
                                        </button>
                                    ) : (
                                        <p className="text-xs font-medium text-gray-400 px-1">Salve o contrato para registrar a caução/fiança.</p>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Section: Centros de Custo e Orçamento */}
                        {showGroup('centro_custo') && (
                        <div className={secaoCls}>
                            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                <Briefcase className="w-4 h-4 text-blue-600" />
                                <h3 className="text-sm font-semibold text-gray-900">Centro de Custo e Orçamento</h3>
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Centro de Custo</label>
                                    <CostCenterSelect
                                        costCenters={costCenters}
                                        value={formData.cost_center_id || ''}
                                        onChange={trocarCentroDeCusto}
                                        placeholder="Nenhum centro vinculado"
                                        hoverCls="hover:bg-blue-50"
                                        size="sm"
                                        triggerClassName={SELETOR_H9}
                                    />
                                    {avisoOrganizacao('centros de custo')}
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Conta Financeira</label>
                                    <HierarchicalSelect
                                        items={chartOfAccounts}
                                        value={formData.category_id || ''}
                                        onChange={(v) => setFormData({ ...formData, category_id: v })}
                                        valueField="id"
                                        placeholder="Nenhuma conta vinculada"
                                        hoverCls="hover:bg-blue-50"
                                        panelVariant="drawer"
                                        drawerTitle="Selecionar Conta Financeira"
                                        size="sm"
                                        triggerClassName={SELETOR_H9}
                                    />
                                </div>
                                {/* Dimensão distinta de Centro de Custo (cost_centers_v2) e de Conta
                                    Financeira (financial_categories, acima) — plano_de_contas
                                    (Minha Organização > Plano de Contas). */}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Plano de Contas</label>
                                    <PlanoContasSelect
                                        planoContas={planoContas}
                                        value={formData.plano_de_contas_id || ''}
                                        onChange={(v) => setFormData({ ...formData, plano_de_contas_id: v })}
                                        placeholder="Nenhuma conta vinculada"
                                        hoverCls="hover:bg-blue-50"
                                        size="sm"
                                        triggerClassName={SELETOR_H9}
                                    />
                                    {avisoOrganizacao('o plano de contas')}
                                </div>
                                {/* Vínculo DIRETO, independente da obra: contrato sem obra
                                    (despesa administrativa) também pode ter empreendimento. */}
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Empreendimento (Opcional)</label>
                                    <div className="relative group">
                                        <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                                        <select
                                            value={formData.empreendimento_id || ''}
                                            onChange={(e) => setFormData({ ...formData, empreendimento_id: e.target.value || null })}
                                            className="w-full pl-9 pr-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                        >
                                            <option value="">Nenhum empreendimento vinculado</option>
                                            {empreendimentos.map(e => (
                                                <option key={e.id} value={e.id}>{e.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    {/* Primeiro caso do aviso: o usuário via "só 3 empreendimentos" e achava
                                        que era bug, quando os outros pertencem a outra organização do grupo. */}
                                    {avisoOrganizacao('empreendimentos')}
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Obra Relacionada (Opcional)</label>
                                    <div className="relative group">
                                        <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                                        <select
                                            value={formData.project_id || ''}
                                            onChange={(e) => setFormData({ ...formData, project_id: e.target.value })}
                                            className="w-full pl-9 pr-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer enabled:hover:border-gray-400"
                                        >
                                            <option value="">Nenhuma (despesa administrativa)</option>
                                            {vinculoObraInvalido && (
                                                <option value={vinculoObraInvalido.id}>⚠ {vinculoObraInvalido.label}</option>
                                            )}
                                            {obrasList.map(p => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    {vinculoObraInvalido && (
                                        <p className="text-xs text-amber-600 ml-1">
                                            Este contrato está vinculado a um projeto que não é obra. Escolha a obra correta,
                                            ou "Nenhuma" se for despesa administrativa.
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Orçamento de Referência (Opcional)</label>
                                    <div className="relative group">
                                        <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
                                        <select
                                            value={formData.budget_id || ''}
                                            onChange={(e) => setFormData({ ...formData, budget_id: e.target.value || undefined })}
                                            className="w-full pl-9 pr-3 h-9 bg-blue-50/30 border border-blue-100/50 rounded-[6px] text-sm font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all appearance-none cursor-pointer"
                                        >
                                            <option value="">Mesmo da obra ou nenhum</option>
                                            {orcamentosList.map(p => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div className="col-span-2 space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Classificação Fiscal (Opcional)</label>
                                    <input
                                        type="text"
                                        placeholder="Enquadramento indicado ao módulo Fiscal (ex: cessão de mão de obra)"
                                        value={formData.fiscal_classification || ''}
                                        onChange={(e) => setFormData({ ...formData, fiscal_classification: e.target.value })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                            </div>
                        </div>

                        )}

                        {/* Section: Identificação da Obra (Fase 5.4 — CP-02) */}
                        {showGroup('obra') && (
                        <div className={secaoCls}>
                            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                <MapPin className="w-4 h-4 text-blue-600" />
                                <h3 className="text-sm font-semibold text-gray-900">Identificação da Obra</h3>
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Gestor da Obra</label>
                                    <input
                                        type="text"
                                        placeholder="Nome do gestor responsável"
                                        value={formData.manager_name || ''}
                                        onChange={(e) => setFormData({ ...formData, manager_name: e.target.value })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-500 ml-1">Fiscal do Contrato</label>
                                    <input
                                        type="text"
                                        placeholder="Nome do fiscal responsável"
                                        value={formData.inspector_name || ''}
                                        onChange={(e) => setFormData({ ...formData, inspector_name: e.target.value })}
                                        className="w-full px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                                    />
                                </div>
                            </div>
                        </div>
                        )}
                        {inline && cronogramaBlock}
                    </div>

                    {/* Sidebar Summary (1/3 no drawer) — embutido, vira o rodapé
                        solto abaixo do card: exposição em texto + salvar acompanham
                        todas as abas (o Cronograma já foi para o card branco). */}
                    {/* Com o Salvar na barra do topo (portal) e sem erro, este rodapé fica
                        VAZIO e some (ver o className do form). O portal não depende da
                        caixa daqui: `hidden` não o esconde. */}
                    <div className={inline
                        ? (barraDeAcoes && !error ? 'hidden' : 'space-y-3')
                        : 'flex-1 overflow-y-auto p-10 bg-gray-50 space-y-8 flex flex-col shrink-0'}>
                        {!inline && cronogramaBlock}

                        {/* Exposição Financeira — no drawer é o card azul do pé da
                            coluna. Embutido, o valor já está no card "Valor Atual do
                            Contrato" da própria tela (§18) — vira uma linha de texto
                            no rodapé, ao lado do botão de salvar. */}
                        {!inline && (
                        <div className="p-6 bg-blue-600 rounded-[10px] text-white shadow-xl shadow-blue-200 mt-auto">
                            <h4 className="text-xs font-medium opacity-70 mb-2">Exposição Financeira</h4>
                            <div className="flex items-baseline gap-2">
                                <span className="text-xl font-medium tracking-tighter">R$</span>
                                <span className="text-3xl font-medium tracking-tighter">
                                    {formData.original_value?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                            </div>
                            <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between text-xs font-medium opacity-80">
                                <span>Retenção Prevista:</span>
                                <span>R$ {((formData.original_value || 0) * (formData.retention_rate || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                            </div>
                        </div>
                        )}

                        {error && (
                            <div className="p-4 bg-red-50 border border-red-100 rounded-[10px] flex items-center gap-3 text-red-600 animate-in fade-in slide-in-from-top-2 mb-4">
                                <AlertCircle className="w-5 h-5 shrink-0" />
                                <p className="text-xs font-medium leading-tight">{error}</p>
                            </div>
                        )}

                        {inline && barraDeAcoes ? createPortal(
                            /* Pedido de 17/10/2026: salvar na barra do topo, à esquerda
                               (como "Importar do orçamento" na aba Itens). Fora do <form>
                               no DOM — `form={formId}` faz o submit. */
                            <>
                                <button
                                    type="submit"
                                    form={formId}
                                    onClick={() => { submitModeRef.current = 'stay'; }}
                                    disabled={isSubmitting || isFetchingNumber || !organizationId}
                                    className={`flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] transition-all active:scale-95 ${(isSubmitting || isFetchingNumber || !organizationId)
                                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                        : 'bg-blue-600 text-white hover:bg-blue-700'
                                        }`}
                                >
                                    {isSubmitting
                                        ? <Loader2 className="w-[15px] h-[15px] animate-spin" />
                                        : <Shield className="w-[15px] h-[15px]" />}
                                    {isSubmitting ? 'Salvando...' : 'Salvar alterações'}
                                </button>
                                <p className="text-xs text-gray-500">
                                    Exposição financeira <span className="font-medium text-gray-800">R$ {formData.original_value?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                    <span className="mx-2 text-gray-300">·</span>
                                    Retenção prevista <span className="font-medium text-gray-800">R$ {((formData.original_value || 0) * (formData.retention_rate || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                </p>
                            </>,
                            barraDeAcoes,
                        ) : inline ? (
                            /* §17 — botão primário compacto; numa aba não existe
                               "sair", então o par Permanecer/Sair do drawer não
                               se aplica aqui. */
                            <div className="flex flex-wrap items-center justify-end gap-4">
                                <p className="mr-auto text-xs text-gray-500">
                                    Exposição financeira <span className="font-medium text-gray-800">R$ {formData.original_value?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                    <span className="mx-2 text-gray-300">·</span>
                                    Retenção prevista <span className="font-medium text-gray-800">R$ {((formData.original_value || 0) * (formData.retention_rate || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                                </p>
                                <button
                                    type="submit"
                                    onClick={() => { submitModeRef.current = 'stay'; }}
                                    disabled={isSubmitting || isFetchingNumber || !organizationId}
                                    className={`flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] transition-all active:scale-95 ${(isSubmitting || isFetchingNumber || !organizationId)
                                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                        : 'bg-blue-600 text-white hover:bg-blue-700'
                                        }`}
                                >
                                    {isSubmitting
                                        ? <Loader2 className="w-[15px] h-[15px] animate-spin" />
                                        : <Shield className="w-[15px] h-[15px]" />}
                                    {isSubmitting ? 'Salvando...' : 'Salvar alterações'}
                                </button>
                            </div>
                        ) : domain === 'SUPRIMENTOS' && initialData?.id ? (
                            /* §17 — botões compactos h-9. O par continua: um salva
                               sem fechar, o outro salva e fecha. */
                            <div className="flex flex-col sm:flex-row gap-2 justify-end">
                                <button
                                    type="submit"
                                    onClick={() => { submitModeRef.current = 'stay'; }}
                                    disabled={isSubmitting || isFetchingNumber || !organizationId}
                                    className={`flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] transition-all active:scale-95 ${(isSubmitting || isFetchingNumber || !organizationId)
                                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                        : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
                                        }`}
                                >
                                    {isSubmitting && submitModeRef.current === 'stay'
                                        ? <Loader2 className="w-[15px] h-[15px] animate-spin" />
                                        : <Shield className="w-[15px] h-[15px] text-gray-500" />}
                                    {isSubmitting && submitModeRef.current === 'stay' ? 'Salvando...' : 'Salvar e permanecer'}
                                </button>
                                <button
                                    type="submit"
                                    onClick={() => { submitModeRef.current = 'exit'; }}
                                    disabled={isSubmitting || isFetchingNumber || !organizationId}
                                    className={`flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] transition-all active:scale-95 ${(isSubmitting || isFetchingNumber || !organizationId)
                                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                        : 'bg-blue-600 text-white hover:bg-blue-700'
                                        }`}
                                >
                                    {isSubmitting && submitModeRef.current === 'exit'
                                        ? <Loader2 className="w-[15px] h-[15px] animate-spin" />
                                        : <Shield className="w-[15px] h-[15px]" />}
                                    {isSubmitting && submitModeRef.current === 'exit' ? 'Salvando...' : 'Salvar e sair'}
                                </button>
                            </div>
                        ) : (
                            <div className="flex justify-end">
                                <button
                                    type="submit"
                                    onClick={() => { submitModeRef.current = 'exit'; }}
                                    disabled={isSubmitting || isFetchingNumber || !organizationId}
                                    className={`flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] transition-all active:scale-95 ${(isSubmitting || isFetchingNumber || !organizationId)
                                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                        : 'bg-blue-600 text-white hover:bg-blue-700'
                                        }`}
                                >
                                    {isSubmitting
                                        ? <Loader2 className="w-[15px] h-[15px] animate-spin" />
                                        : <Shield className="w-[15px] h-[15px]" />}
                                    {isSubmitting ? 'Salvando...' : (initialData ? 'Confirmar ajustes' : 'Efetuar cadastro')}
                                </button>
                            </div>
                        )}
                    </div>
                </form>
            </div>
        </div>

        {/* Scope picker */}
        {scopePickerOpen && organizationId && (
            <ContractScopeManager
                organizationId={organizationId}
                mode="pick"
                onClose={() => setScopePickerOpen(false)}
                onSelect={s => setFormData(prev => ({ ...prev, description: s.content }))}
            />
        )}

        {/* Scope manager */}
        {scopeManagerOpen && organizationId && (
            <ContractScopeManager
                organizationId={organizationId}
                mode="manage"
                onClose={() => setScopeManagerOpen(false)}
            />
        )}

        {/* Garantia de locação (caução / fiança / seguro) — exige contrato salvo */}
        {showGuaranteeModal && initialData?.id && organizationId && (
            <ContractGuaranteeModal
                isOpen={showGuaranteeModal}
                onClose={() => setShowGuaranteeModal(false)}
                onSuccess={() => setShowGuaranteeModal(false)}
                contract={{ ...formData, id: initialData.id, organization_id: organizationId } as Contract}
            />
        )}
        </>
    );
};

