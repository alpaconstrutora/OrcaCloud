import type { ApprovalStep } from './financial.ts'; // .ts: também carregado pelo Deno (processMotor → Edge Functions)

/**
 * Um item do pedido carrega DOIS pares de preço:
 *
 *   · `unitPrice`/`total` — REFERÊNCIA: o que o comprador previa (orçamento/SINAPI,
 *     preço da RFQ, ou o digitado no item avulso). Nunca é alterado por cotação
 *     nem por negociação.
 *   · `quotedUnitPrice`/`quotedTotal` — COTADO: o que o fornecedor cobra. Vem do
 *     mapa de cotação quando o pedido nasce de lá; senão fica vazio (`null`/
 *     ausente) para o fornecedor preencher no portal, ou o comprador no app.
 *
 * Quem decide "qual vale" é `utils/pedidoItemValor.ts` — cotado quando houver,
 * senão referência. Invariante de escrita: quem grava `quotedUnitPrice` grava
 * `quotedTotal` junto (`round2(quantity × quotedUnitPrice)`); `0` cotado é
 * cotação válida, só `null`/ausente é "sem cotação".
 */
export interface PurchaseOrderItem {
    code: string;
    description: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    total: number;
    quotedUnitPrice?: number | null;
    quotedTotal?: number | null;
    /**
     * Material controlado marcado pelo comprador (Qualidade SiAC fase 3a) — id de
     * `quality_controlled_items` (MATERIAL) do SGQ da organização do pedido. O recebimento
     * confere a ficha desse material; quem recebe não desmarca nem troca. O núcleo
     * (`_recebimento_registrar_core`) confere por ÍNDICE do item, nunca pelo código.
     */
    controlledItemId?: string | null;
}

/**
 * A empresa que está comprando, como o FORNECEDOR precisa vê-la: o que vai na
 * nota fiscal. É um recorte de `Company` (razão social, CNPJ, inscrições e um
 * endereço já em linha) — nunca a linha inteira, que carrega governança e
 * limites de alçada que não são assunto do fornecedor.
 */
export interface PurchaseOrderComprador {
    razaoSocial: string;
    nomeFantasia?: string;
    cnpj?: string;
    inscricaoEstadual?: string;
    inscricaoMunicipal?: string;
    /** Fiscal; se vazio, operacional. Já formatado em uma linha ('' = nenhum). */
    endereco: string;
}

/** `effective_status` de `vw_payables` — a view é a dona da regra. */
export type ParcelaStatus =
    | 'PAGO' | 'VENCIDO' | 'PREVISTO' | 'APROVADO' | 'PARCIAL'
    | 'RENEGOCIADO' | 'CANCELADO' | 'EMITIDO' | 'ENVIADO';

/** Uma parcela real do pedido em `internal_transactions` (Contas a Pagar). */
export interface ParcelaDoPedido {
    id: string;
    /** 1..n, numerada por vencimento. */
    numero: number;
    totalParcelas: number;
    /** 'YYYY-MM-DD' — formatar com âncora de meio-dia (parseDate/fmtDate). */
    dueDate: string;
    amount: number;
    paymentDate?: string;
    status: ParcelaStatus;
    /** Nº do recibo de pagamento ATIVO (o credor assina), se já emitido.
     *  aplicar_20270928000120. */
    reciboNumero?: number;
}

/**
 * O que o FORNECEDOR vê da aba Financeiro do pedido: as condições que o
 * comprador definiu em Suprimentos › Pedidos › Financeiro e as parcelas reais.
 * Sem conta de pagamento, centro de custo, plano de contas ou aprovação — são
 * dimensões internas do comprador (decisão do usuário, 2026-09-17).
 */
export interface PedidoFinanceiro {
    condicoes: {
        paymentMethod?: string;
        paymentTermType?: 'Vista' | 'Parcelado';
        paymentDays?: number;
        paymentInstallments?: number;
        notes?: string;
    };
    parcelas: ParcelaDoPedido[];
}

/** Linha da aba Financeiro do portal: um pedido + seu financeiro. */
export interface PedidoComFinanceiro {
    orderId: string;
    number?: string;
    projectName: string;
    status: PurchaseOrder['status'];
    /** Σ items[].total — informativo; os KPIs somam PARCELAS. */
    total: number;
    financeiro: PedidoFinanceiro;
}

export interface PurchaseOrder {
    id: string;
    number?: string;
    supplierId: string;
    supplierName?: string;
    projectId: string;
    projectName?: string;
    empresaId?: string;
    /** Organização do pedido — só na leitura do comprador (lista de Pedidos de Compra). */
    organizationId?: string;
    organizationName?: string;
    /** Preenchido só pela RPC do portal (a RLS de `companies` barra o fornecedor). */
    comprador?: PurchaseOrderComprador;
    /** Idem: condições + parcelas, só pela RPC de detalhe do portal. */
    financeiro?: PedidoFinanceiro;
    projectClassification?: 'OBRA' | 'ORCAMENTO';
    linkedProjectName?: string;
    linkedProjectId?: string;
    deliveryDate: string;
    separationDate?: string;
    shippedDate?: string;
    actualDeliveryDate?: string;
    status: 'Rascunho' | 'Enviado' | 'Em Negociação' | 'Confirmado' | 'Separação' | 'Em Trânsito' | 'Entregue' | 'Recebido' | 'Divergência' | 'Cancelado';
    paymentMethod?: string;
    paymentTermType?: 'Vista' | 'Parcelado';
    paymentDays?: number;
    paymentInstallments?: number;
    isFinancialApproved?: boolean;
    deliveryMethod?: string;
    /** FOB: colaborador (RH) que retirou. Só gravação (`updateOrder`); a leitura
     *  é por `retiradaPedidoService`, porque a coluna é interna ao comprador. */
    retiradoPorEmployeeId?: string | null;
    deliveryLocation?: string;
    receivedAt?: string;
    receiptPhotoPath?: string;
    receiptNotes?: string;
    discrepancyReport?: {
        code: string;
        description: string;
        issue: 'quebrado' | 'faltando' | 'reprovado';
        quantity: number;
        notes?: string;
        }[];
    bankAccount?: string;
    // Legado: nome copiado em texto livre — mantido só para exibir pedidos
    // antigos. Pedidos novos gravam costCenterId (FK para cost_centers_v2);
    // o form também preenche este campo com o mesmo nome, para não quebrar
    // telas que ainda leem o texto (FinancialOrderDetails, financialService).
    costCenter?: string;
    costCenterId?: string;
    // Mesmo padrão de costCenter/costCenterId: chartOfAccounts (texto legado)
    // é derivado do nome do item selecionado em planoDeContasId (FK para
    // plano_de_contas — ver memória centro-custo-vs-plano-de-contas-canonico).
    chartOfAccounts?: string;
    planoDeContasId?: string;
    notes?: string;
    /** FALSE = as observações não são entregues ao fornecedor (portal/área logada). Default TRUE. */
    notesVisibleToSupplier?: boolean;
    /** Cotação que gerou o pedido (selectWinner) — aplicar_20271011000600. */
    quotationRequestId?: string | null;
    /** 'FAST' = Pedido Fast (foto da nota + obra); null = formulário. aplicar_20271114500000. Só leitura. */
    origem?: 'FAST' | null;
    /** Quem criou o pedido (no Fast, quem comprou). Gravado pelo banco; só leitura. */
    criadoPor?: string | null;
    /** Pedido Fast: o que a IA leu da foto (com o comprador congelado). Só leitura. */
    leituraIa?: import('../lib/pedidoFast').LeituraIaDoPedido | null;
    /** Nome do empreendimento da obra — só a RPC do portal preenche (a RLS de `empreendimentos` barra o fornecedor). */
    empreendimentoName?: string;
    items: PurchaseOrderItem[];
    version?: number;
    // Aprovação multinível unificada (approvalService). Independente de isFinancialApproved.
    approval_status?: 'RASCUNHO' | 'PENDENTE' | 'APROVADO' | 'REJEITADO';
    approval_chain?: ApprovalStep[];
    approval_required_levels?: 1 | 2;
    created_at?: string;
    updated_at?: string;
    status_updated_at?: string;
}

export interface QuotationRequestItem {
    code: string;
    description: string;
    unit: string;
    quantity: number;
    unitPrice?: number;
}

export interface QuotationRequest {
    id: string;
    number: string;
    projectId: string;
    projectName?: string;
    title: string;
    description?: string;
    deadline: string;
    status: 'Aberta' | 'Em Análise' | 'Concluída' | 'Cancelada';
    items: QuotationRequestItem[];
    invitedSupplierIds: string[];
    deliveryDate?: string;
    deliveryMethod?: string;
    deliveryLocation?: string;
    paymentMethod?: string;
    paymentTermType?: 'Vista' | 'Parcelado';
    paymentDays?: number;
    paymentInstallments?: number;
    created_at?: string;
    updated_at?: string;
}

export interface NegotiationEvent {
    timestamp: string;
    action: 'Proposta' | 'Contraproposta' | 'Contraproposta enviada' | 'Aceita' | 'Aceite de contraproposta' | 'Recusada' | 'Recusa de contraproposta';
    author: 'Fornecedor' | 'Comprador';
    changes: {
        items?: { code: string; oldPrice: number; newPrice: number }[];
        deliveryDate?: { old: string; new: string };
        deliveryMethod?: { old: string; new: string };
        paymentMethod?: { old: string; new: string };
        paymentTermType?: { old: string; new: string };
        paymentDays?: { old: number; new: number };
        paymentInstallments?: { old: number; new: number };
        };
    notes?: string;
}

export interface QuotationResponse {
    id: string;
    requestId: string;
    supplierId: string;
    supplierName?: string;
    supplierNickname?: string | null;
    items: {
        code: string;
        description: string;
        unit: string;
        quantity: number;
        unitPrice: number;
        total: number;
        notes?: string;
        }[];
    deliveryDate?: string;
    deliveryMethod?: string;
    deliveryLocation?: string;
    paymentMethod?: string;
    paymentTermType?: 'Vista' | 'Parcelado';
    paymentDays?: number;
    paymentInstallments?: number;
    status: 'Pendente' | 'Enviada' | 'Selecionada' | 'Recusada';
    negotiationStatus?: 'Original' | 'Contraproposta' | 'Nova Proposta' | 'Aceita' | 'Recusada';
    counterProposal?: {
        items: { code: string; unitPrice: number }[];
        deliveryDate?: string;
        deliveryMethod?: string;
        deliveryLocation?: string;
        paymentMethod?: string;
        paymentTermType?: 'Vista' | 'Parcelado';
        paymentDays?: number;
        paymentInstallments?: number;
        notes?: string;
        };
    negotiationHistory?: NegotiationEvent[];
    notes?: string;
    created_at?: string;
}
