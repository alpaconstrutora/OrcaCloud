// Módulo ÒPURA Processos — tipos do motor de orquestração template→instância→etapa.
// A etapa é polimórfica por step_type e DELEGA para approvalService/taskService/
// documentService (ver PLANO_MODULO_PROCESSOS.md). Nada aqui reimplementa aprovação,
// tarefa ou documento.

export type ProcessTemplateStatus = 'RASCUNHO' | 'ATIVO' | 'INATIVO' | 'ARQUIVADO';
export type ProcessCriticality = 'BAIXA' | 'MEDIA' | 'ALTA';
export type ProcessTriggerType = 'MANUAL' | 'EVENTO';
export type ProcessStepType = 'approval' | 'task' | 'document' | 'validation' | 'manual';
export type ProcessResponsibleType = 'USER' | 'DEPARTMENT' | 'ROLE';
export type ProcessPriority = 'BAIXA' | 'MEDIA' | 'ALTA';

export type ProcessInstanceStatus =
    | 'EM_ANDAMENTO' | 'AGUARDANDO_RESPONSAVEL' | 'AGUARDANDO_APROVACAO'
    | 'AGUARDANDO_DOCUMENTO' | 'BLOQUEADO' | 'ATRASADO' | 'DEVOLVIDO'
    | 'CONCLUIDO' | 'CANCELADO';

export type ProcessInstanceStepStatus = 'PENDENTE' | 'EM_ANDAMENTO' | 'CONCLUIDO' | 'REPROVADO' | 'PULADO';

/** Rótulo em português de cada status de instância — um vocabulário só, para o módulo e para quem mostra processos fora dele (Torre P2P, Central). */
export const INSTANCE_STATUS_LABEL: Record<ProcessInstanceStatus, string> = {
    EM_ANDAMENTO: 'Em andamento', AGUARDANDO_RESPONSAVEL: 'Aguardando responsável',
    AGUARDANDO_APROVACAO: 'Aguardando aprovação', AGUARDANDO_DOCUMENTO: 'Aguardando documento',
    BLOQUEADO: 'Bloqueado', ATRASADO: 'Atrasado', DEVOLVIDO: 'Devolvido',
    CONCLUIDO: 'Concluído', CANCELADO: 'Cancelado',
};

/**
 * Modelo de processo: um cadastro só, para todas as organizações (19/12/2026). Só o acesso total altera.
 * O que é de cada organização (usa ou não, dono, valor mínimo, responsáveis) está em `ProcessTemplateUse`.
 */
export interface ProcessTemplate {
    id: string;
    name: string;
    description?: string | null;
    category?: string | null;
    status: ProcessTemplateStatus;
    version: number;
    criticality: ProcessCriticality;
    default_sla_hours?: number | null;
    trigger_type: ProcessTriggerType;
    /** Chave do evento que dispara a instância (ex.: 'purchase_order.received'). Só usada quando trigger_type='EVENTO'. */
    trigger_event_key?: string | null;
    created_at: string;
    updated_at: string;
    archived_at?: string | null;
}

/** Uso de um modelo por uma organização. Sem linha = a organização não usa o modelo, e nenhum evento dela abre processo. */
export interface ProcessTemplateUse {
    organization_id: string;
    process_template_id: string;
    ativo: boolean;
    /** Recebe o aviso quando uma etapa vence sem responsável nem escalado. */
    owner_user_id?: string | null;
    /** Valor mínimo para o evento abrir processo (16/10/2026). Nulo = todo evento abre. */
    trigger_min_amount?: number | null;
}

/** Responsável e escalado de uma etapa do modelo, por organização. Sem linha = a etapa nasce sem responsável. */
export interface ProcessTemplateStepUse {
    organization_id: string;
    template_step_id: string;
    default_responsible_type?: ProcessResponsibleType | null;
    default_responsible_id?: string | null;
    /** F3: quem é avisado quando a etapa vence + `escalation_after_hours`. NULL = sem escalonamento. */
    escalation_user_id?: string | null;
    escalation_after_hours?: number | null;
}

// ── Condição por etapa (Passo 4 do plano 2026-09-28) ──────────────────────
// Decide se a etapa ENTRA NO CAMINHO. Avaliada em utils/processCondition.ts.
// Não confundir com a faixa de valor da alçada (approvalService).
export type ProcessConditionField = 'amount' | 'project_id' | 'supplier_id';
export type ProcessConditionOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq' | 'in';
export interface ProcessCondition {
    field: ProcessConditionField;
    op: ProcessConditionOp;
    value: number | string | Array<number | string>;
}
/** O que a instância sabe sobre si na hora de avaliar. Campo ausente = a etapa executa. */
export interface ProcessConditionContext {
    amount?: number | null;
    project_id?: string | null;
    supplier_id?: string | null;
}

export interface ProcessTemplateStep {
    id: string;
    process_template_id: string;
    name: string;
    description?: string | null;
    step_type: ProcessStepType;
    order_index: number;
    is_required: boolean;
    sla_hours?: number | null;
    requires_document: boolean;
    can_skip: boolean;
    /** Só executa quando… (null = sempre). Copiada para a instância ao iniciar. */
    condition?: ProcessCondition | null;
    created_at: string;
    updated_at: string;
}

export interface ProcessInstance {
    id: string;
    organization_id: string;
    process_template_id: string;
    template_version: number;
    title: string;
    description?: string | null;
    status: ProcessInstanceStatus;
    priority: ProcessPriority;
    criticality: ProcessCriticality;
    current_step_id?: string | null;
    requester_user_id?: string | null;
    owner_user_id?: string | null;
    department_id?: string | null;
    project_id?: string | null;
    supplier_id?: string | null;
    client_id?: string | null;
    contract_id?: string | null;
    purchase_order_id?: string | null;
    /** Título financeiro de origem (eventos do Financeiro — `aplicar_20271016400000`). */
    internal_transaction_id?: string | null;
    /** Boleto de origem (evento `boleto.approved`). */
    boleto_id?: string | null;
    started_at: string;
    due_at?: string | null;
    completed_at?: string | null;
    cancelled_at?: string | null;
    /** F3: bloqueio manual — motivo obrigatório; o status anterior volta ao desbloquear. */
    blocked_reason?: string | null;
    status_before_block?: ProcessInstanceStatus | null;
    created_at: string;
    updated_at: string;
}

/** Membro da organização que pode ser responsável/escalado de uma etapa (precisa de login vinculado). */
export interface ProcessAssignableMember {
    userId: string | null;
    name: string;
    email: string;
}

export interface ProcessInstanceStep {
    id: string;
    process_instance_id: string;
    /** Etapa do modelo de onde veio. NULL quando ela foi removida do modelo depois (a etapa da instância é cópia completa). */
    template_step_id: string | null;
    name: string;
    step_type: ProcessStepType;
    order_index: number;
    status: ProcessInstanceStepStatus;
    responsible_user_id?: string | null;
    task_id?: string | null;
    document_id?: string | null;
    approval_status: 'RASCUNHO' | 'PENDENTE' | 'APROVADO' | 'REJEITADO';
    approval_chain: unknown[];
    approval_required_levels: number;
    amount?: number | null;
    /** Cópia do SLA (h) da etapa do modelo no início do processo — o prazo nasce daqui, então editar o modelo não muda processo em curso. */
    sla_hours?: number | null;
    /** Snapshot da condição do template quando a instância nasceu (Passo 4). Falsa em advanceToNextStep → 'PULADO'. */
    condition?: ProcessCondition | null;
    /** F3.2: snapshot do responsável do template. DEPARTMENT/ROLE = grupo; um membro assume e vira `responsible_user_id`. */
    responsible_type?: ProcessResponsibleType | null;
    responsible_ref_id?: string | null;
    /** F3: snapshot do escalonamento do template; marcas de idempotência do sweep (`fn_process_sla_sweep`). */
    escalation_user_id?: string | null;
    escalation_after_hours?: number | null;
    overdue_notified_at?: string | null;
    escalated_at?: string | null;
    started_at?: string | null;
    due_at?: string | null;
    completed_at?: string | null;
    rejection_reason?: string | null;
    created_at: string;
    updated_at: string;
}

export interface ProcessComment {
    id: string;
    process_instance_id: string;
    step_id?: string | null;
    user_id?: string | null;
    comment: string;
    visibility: 'INTERNO' | 'PUBLICO';
    created_at: string;
}

export interface ProcessAuditLog {
    id: string;
    process_instance_id: string;
    user_id?: string | null;
    action: string;
    old_value?: unknown;
    new_value?: unknown;
    metadata: Record<string, unknown>;
    created_at: string;
}

/** Instância com suas etapas — usado nas telas de detalhe e execução. */
export interface ProcessInstanceWithSteps extends ProcessInstance {
    steps: ProcessInstanceStep[];
    template_name?: string;
}

/** Etapa pendente com o contexto da instância — usado em "Pendente comigo". */
export interface PendingStepItem extends ProcessInstanceStep {
    instance_title: string;
    instance_status: ProcessInstanceStatus;
    instance_priority: ProcessPriority;
    /** F3.2 — etapa chegou por um grupo do usuário (ninguém assumiu ainda): nome do grupo. */
    via_group?: string | null;
}

/**
 * F3.2 — departamento (`company_departments`) ou cargo (`org_roles`) usado como
 * responsável de etapa. Quem pertence é marcado em Processos › Equipes
 * (`process_group_members`), sobre os membros com login.
 */
export interface ProcessGroup {
    type: 'DEPARTMENT' | 'ROLE';
    id: string;
    name: string;
    organizationId: string;
    companyName: string;
    memberUserIds: string[];
}

/** Linha do dashboard de gargalos — agregado por nome de etapa (fn_process_bottlenecks). */
export interface ProcessStepBottleneck {
    step_name: string;
    step_type: ProcessStepType;
    avg_hours: number | null;
    completed_count: number;
    active_count: number;
    overdue_count: number;
}

/** Chaves de evento do P2P que o motor de Processos escuta (costura — ver PLANO_MODULO_PROCESSOS.md §6). */
export type ProcessEventKey =
    /** `orderService.updateOrder` — pedido marcado Recebido (nasce no nó Recebimento). */
    | 'purchase_order.received'
    /** `orderService.updateOrder` — pedido marcado Divergência (nasce no nó Recebimento). */
    | 'purchase_order.divergence'
    /** `orderService.approveOrder` — alçada devolveu APROVADO (nasce no nó Pedido). Passo 3 do plano 2026-09-28. */
    | 'purchase_order.approved'
    /** `nfeService.approveAndLink`/`linkExistingTransaction` — NF-e vinculada a título de um pedido (nasce no nó Nota Fiscal). */
    | 'nfe.linked'
    /** Recebimento PARCIAL sem o pedido inteiro virar Divergência (nó Recebimento): desde 28/11/2026 dispara na
     *  conferência "o resto vem depois" (Edge `pedido-recebimento` → `pedidoStatusEfeitos`, opção `conferenciaParcial`),
     *  para acompanhar o saldo com o fornecedor. Falta/problema de item é Divergência do pedido (`purchase_order.divergence`). */
    | 'purchase_receipt.divergence'
    /** `payableService.updateStatus('PAGO')` / `bankReconciliationService.createMatch` — título DEBIT de um pedido baixado (nasce no nó Contas a Pagar). */
    | 'internal_transaction.paid'
    // ── Financeiro (Torre do Financeiro, docs/planos/2026-10-16-torre-fluxo-financeiro.md) ──
    // Valem para título de QUALQUER origem; `internal_transaction.paid` acima continua só de pedido.
    /** `boletoService.aprovarECriarInvoice` — o boleto foi aprovado e o título nasceu dele (nasce no nó Boletos capturados). */
    | 'boleto.approved'
    /** `financialApprovalService` — a alçada do título a pagar fechou em APROVADO, inclusive a liberação abaixo do piso (nasce no nó Alçada). */
    | 'payable.approved'
    /** `payableService` (baixa manual), `boletoService.marcarPago` e a conciliação no app — título DEBIT baixado (nasce no nó Pagamento). */
    | 'payable.settled'
    /** `receivableService` (baixa manual) e a conciliação no app — título CREDIT recebido (nasce no nó Cobrança). */
    | 'receivable.settled'
    /** Varredura de vencidos (Edge `process-overdue-sweep`, de hora em hora) — título DEBIT aberto com vencimento passado; UMA vez por título (nasce no nó Contas a Pagar). */
    | 'payable.overdue'
    /** Idem para título CREDIT — leva à cobrança (nasce no nó Contas a Receber). */
    | 'receivable.overdue';

/** Rótulo de cada evento para a tela do modelo ("Dispara quando…"). */
export const PROCESS_EVENT_LABEL: Record<ProcessEventKey, string> = {
    'purchase_order.approved':     'Pedido de compra aprovado',
    'purchase_order.received':     'Pedido de compra recebido',
    'purchase_order.divergence':   'Pedido de compra com divergência',
    'purchase_receipt.divergence': 'Recebimento com divergência de item',
    'nfe.linked':                  'NF-e vinculada a título do pedido',
    'internal_transaction.paid':   'Título do pedido pago',
    'boleto.approved':             'Boleto aprovado (título criado)',
    'payable.approved':            'Título a pagar aprovado na alçada',
    'payable.settled':             'Título a pagar baixado',
    'receivable.settled':          'Título a receber recebido',
    'payable.overdue':             'Título a pagar vencido',
    'receivable.overdue':          'Título a receber vencido',
};

/** Cabeçalho do modelo que a tela cria/edita. */
export type ProcessTemplateHeader = Pick<ProcessTemplate, 'name' | 'trigger_type'> & {
    category?: string | null;
    trigger_event_key?: string | null;
};

/** Uso do modelo pela organização, como a tela envia ao salvar. */
export type ProcessTemplateUseDraft = Pick<ProcessTemplateUse, 'ativo' | 'owner_user_id' | 'trigger_min_amount'>;

/**
 * Etapa como a tela envia ao salvar: a parte do modelo e a da organização (responsável e escalado).
 * O `id` de etapa nova nasce na tela, para o responsável poder apontar para ela.
 */
export type ProcessTemplateStepDraft = Pick<ProcessTemplateStep, 'id' | 'name' | 'step_type' | 'requires_document'>
    & Partial<Pick<ProcessTemplateStep, 'condition' | 'sla_hours'>>
    & Partial<Pick<ProcessTemplateStepUse, 'default_responsible_type' | 'default_responsible_id' | 'escalation_user_id' | 'escalation_after_hours'>>;

/** Modelo em edição: o modelo, as etapas e o uso pela organização escolhida (nulo = ela não usa). */
export interface ModeloEmEdicao {
    template: ProcessTemplate;
    steps: ProcessTemplateStep[];
    organizationId: string;
    uso: ProcessTemplateUseDraft | null;
    usoDasEtapas: ProcessTemplateStepUse[];
}
