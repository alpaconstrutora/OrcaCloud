import { PaymentInstallment } from "./financial";

export enum PropertyStatus {
    AVAILABLE = 'AVAILABLE',
    SOLD = 'SOLD',
    RENTED = 'RENTED',
    RESERVED = 'RESERVED',
    MAINTENANCE = 'MAINTENANCE',
    EXCHANGED = 'EXCHANGED',
    STUDY = 'STUDY'
}

export interface Property {
    id: string;
    organization_id?: string;
    project_id?: string;
    name: string;
    type: 'APARTMENT' | 'HOUSE' | 'LAND' | 'COMMERCIAL' | 'BUILDING';
    purpose?: 'SALE' | 'RENTAL' | 'BOTH';
    address: string;
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    zip_code?: string;
    area: number;
    private_area?: number;
    common_area?: number;
    total_area?: number;
    price: number;
    initial_price?: number;
    table_price?: number;
    rental_price?: number;
    current_price?: number;
    price_index?: 'INCC' | 'IPCA' | 'CUB';
    price_base_date?: string;
    status: PropertyStatus;
    specs: {
        bedrooms?: number;
        bathrooms?: number;
        suites?: number;
        parkingSpaces?: number;
        floor?: number;
        typology?: string;
        matrixConfig?: TowerMatrixConfig[];
        connectedTowers?: boolean;
        connectionDirection?: 'HORIZONTAL' | 'VERTICAL';
        grid_x?: number;
        grid_y?: number;
        };
    block?: string;
    floor?: number;
    typology?: string;
    bedrooms?: number;
    bathrooms?: number;
    parking_spaces?: number;
    sun_position?: string;
    features?: string[];
    images?: string[];
    floor_plan_url?: string;
    client_id?: string;
    /** Empresa (companies) dona do imóvel — define o regime tributário na geração
     *  de Tributos a Pagar e é o primeiro degrau da resolução do LOCADOR na
     *  minuta de locação. Migration 20270826000002. */
    company_id?: string;
    /** Registro do imóvel — identificam a unidade na cláusula de objeto e na de
     *  encargos do contrato de locação. Migration 20270842000001. */
    registration_number?: string;
    registry_office?: string;
    iptu_registration?: string;
    parent_id?: string;
    position_type?: 'FRONT' | 'LATERAL' | 'BACK';
    view_type?: 'NONE' | 'PARTIAL' | 'FULL';
    sun_orientation?: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
    visible_to_broker?: boolean;
    /** false = oculta nas telas de oferta (switch "Publicar" do Espelho de Vendas). */
    visible_in_sales?: boolean;
    created_at?: string;
}

// Precificação de VENDA (Venda de Unidades › "Inteligência de preços").
// Distribui um VGV-alvo entre as unidades do edifício por participação.
//
// ⚠️ A partir de 2026-09-12 o score de VENDA é **área × ajustes da aba
// Inteligência**, e nada mais — o mesmo corte que Locação recebeu em 11/09.
// Os pesos embutidos do modelo hedônico (andar, posição, vista, orientação
// solar) saíram do modal e do cálculo a pedido do usuário: quem quiser valorizar
// pavimento, posição ou vista cria uma REGRA na aba Inteligência, onde o
// critério fica explícito e visível na coluna "Regras da Inteligência".
//
// `include_exchanged` FICA: não é peso de atributo, é o recorte de quais
// unidades compõem o bolo do VGV (unidade permutada entra ou não na conta).
export interface SalesPricingConfig {
    target_vgv: number;
    include_exchanged?: boolean;
}

// Modelo hedônico com pesos embutidos. Desde 2026-09-12 só a **Imovib**
// (`ImovibSalesMapTab` → `pricingService.calculateHedonicPrices`) usa isto:
// as instâncias de um estudo de viabilidade não têm regras da aba Inteligência
// (as regras são por `building_property_id` do Comercial), então lá o modelo
// continua sendo o único jeito de diferenciar unidades. Venda de Unidades e
// Locações NÃO usam mais — ver `SalesPricingConfig` e `RentalPricingConfig`.
export interface HedonicPricingConfig {
    target_vgv: number;
    floor_coefficient: number;
    include_exchanged?: boolean;
    position_weights: {
        FRONT: number;
        LATERAL: number;
        BACK: number;
        };
    view_weights: {
        NONE: number;
        PARTIAL: number;
        FULL: number;
        };
    orientation_weights: {
        NORTH: number;
        SOUTH: number;
        EAST: number;
        WEST: number;
        };
}

// Precificação de LOCAÇÃO. O eixo de valor é o aluguel (rental_price), não o VGV.
// Dois modos:
//  - PER_SQM: aluguel = base_per_sqm × score. Cada unidade é precificada
//    independentemente das outras.
//  - TARGET_TOTAL: distribui target_total_rent (aluguel mensal total do prédio)
//    entre as unidades por score.
//
// ⚠️ A partir de 2026-09-11 o score de LOCAÇÃO é **área × ajustes da aba
// Inteligência**, e nada mais. Os pesos embutidos do modelo hedônico (andar,
// posição, vista, orientação solar) e o toggle de permutadas saíram da tela e do
// cálculo a pedido do usuário: quem quiser valorizar pavimento, posição ou vista
// cria uma REGRA para isso na aba Inteligência, onde o critério fica explícito,
// versionado e visível na coluna "Regras da Inteligência". Dois lugares para
// dizer a mesma coisa produziam preço que ninguém sabia explicar.
//
// Venda de Unidades recebeu o mesmo corte em 2026-09-12 (`SalesPricingConfig`
// acima). O modelo hedônico (`HedonicPricingConfig`) sobrevive só na Imovib.
export interface RentalPricingConfig {
    mode: 'PER_SQM' | 'TARGET_TOTAL';
    base_per_sqm: number;      // usado no modo PER_SQM
    target_total_rent: number; // usado no modo TARGET_TOTAL
}

// ── Regras de ajuste percentual (aba "Inteligência" de Gestão de Unidades) ──
// Cada regra é uma linha da tabela: característica + condição + percentual.
// O percentual NÃO sobrescreve o aluguel por fora — entra como fator
// multiplicativo no score, SOMANDO-se aos percentuais das outras regras que
// casarem com a mesma unidade (5% + 3% => fator 1,08). Tanto em LOCAÇÃO quanto
// em VENDA é o ÚNICO ajuste sobre a área (ver RentalPricingConfig e
// SalesPricingConfig acima).
// Migration: aplicar_20270905000030_rental_pricing_rules.sql
export type RentalPricingRuleOperator =
    | 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq' | 'between'
    | 'contains' | 'not_contains' | 'is_set' | 'is_not_set';

export interface RentalPricingRule {
    id: string;
    organization_id: string;
    /** Ref. lógica a commercial_properties(id) — o edifício aberto. Sem FK no banco. */
    building_property_id: string;
    /**
     * Nome humano da regra (primeira coluna da tabela). Opcional no tipo porque
     * a coluna nasceu depois das regras já cadastradas (migration ...028, com
     * backfill = attribute_label); a tela exige no cadastro novo.
     */
    name?: string | null;
    /** Campo físico da unidade (`private_area`, `floor`, …) ou `carac:<uuid>` do catálogo. */
    attribute_key: string;
    /** Rótulo congelado no cadastro — mantém a regra legível se a característica sumir. */
    attribute_label: string;
    operator: RentalPricingRuleOperator;
    value_num?: number | null;
    /** Só usado por `between`. */
    value_num2?: number | null;
    value_text?: string | null;
    /** Negativo = desconto. */
    adjust_pct: number;
    active: boolean;
    sort_order: number;
    created_at: string;
    updated_at: string;
}

export type RentalPricingRuleInsert =
    Omit<RentalPricingRule, 'id' | 'created_at' | 'updated_at'>;
export type RentalPricingRuleUpdate =
    Partial<Omit<RentalPricingRuleInsert, 'organization_id' | 'building_property_id'>>;

// ── Registro do que a Inteligência aplicou ─────────────────────────────────
// Tabela `pricing_rule_applications` (migration aplicar_20270921000012). Uma
// linha por (property_id, purpose): a ÚLTIMA aplicação, não histórico.

/** De qual espelho veio a aplicação — Locações ou Venda de Ativos. */
export type PricingPurpose = 'RENTAL' | 'SALE';

/** Estratégia do motor no momento do Aplicar. */
export type PricingApplicationMode = 'PER_SQM' | 'TARGET_TOTAL' | 'TARGET_VGV';

/** Uma regra congelada no momento do Aplicar, com o quanto ela pesou em R$. */
export interface AppliedRuleSnapshot {
    rule_id: string;
    /** Nome exibido congelado — mantém a linha legível se a regra sumir. */
    name: string;
    attribute_label: string;
    pct: number;
    amount: number;
}

export interface PricingRuleApplication {
    id: string;
    organization_id: string;
    building_property_id: string;
    property_id: string;
    purpose: PricingPurpose;
    mode: PricingApplicationMode;
    /** Preço gravado na unidade por esta aplicação. */
    price: number;
    /** Contrafactual exato: preço que a unidade teria sem NENHUMA regra. */
    base_price: number;
    /** `price - base_price`. Negativo sem regra na unidade é esperado no modo de alvo total. */
    total_amount: number;
    total_pct: number;
    rules: AppliedRuleSnapshot[];
    applied_at: string;
    applied_by?: string | null;
    created_at?: string;
    updated_at?: string;
}

export type PricingRuleApplicationInsert =
    Omit<PricingRuleApplication, 'id' | 'applied_at' | 'created_at' | 'updated_at'>
    & { applied_at?: string };

/**
 * Decomposição EXATA de um preço calculado pelo motor (aluguel ou venda).
 *
 * `base` é o contrafactual: o preço que a unidade teria se nenhuma regra da aba
 * Inteligência existisse. No modo proporcional (PER_SQM) é `preço ÷ (1 + %)`; nos
 * modos de alvo total o motor redistribui um bolo fixo, então `base` só sai
 * certo recalculando a distribuição inteira sem regras — é o que
 * `calculateRentsWithSplit`/`calculatePricesWithSplit` fazem.
 */
export interface PricingSplit {
    price: number;
    base: number;
    /** `price - base`. */
    total: number;
    /** Soma dos percentuais que casaram com ESTA unidade. */
    totalPct: number;
    mode: PricingApplicationMode;
}

export interface GridCellConfig {
    x: number;
    y: number;
    unitIndex: number;
    position_type: 'FRONT' | 'LATERAL' | 'BACK' | 'NONE';
    sun_orientation?: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
    is_manual_orientation?: boolean;
}

export interface TowerNumberingConfig {
    type: 'FLOOR_BASED' | 'SEQUENTIAL';
    startNumber: number;
    prefix?: string;
    suffix?: string;
}

export interface TowerMatrixConfig {
    id: string;
    name: string;
    floors: number;
    unitsWidth: number;
    unitsDepth: number;
    gridCells: GridCellConfig[];
    numberingConfig?: TowerNumberingConfig;
    top_orientation?: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
}

/**
 * Uma unidade que compõe uma negociação/contrato comercial (tabela
 * `commercial_deal_units`). Um contrato de locação pode reunir apartamento +
 * vaga + box sob um único inquilino; cada linha carrega o valor daquela unidade
 * e a soma alimenta `PropertyDeal.value`.
 */
export interface DealUnit {
    id?: string;
    deal_id?: string;
    property_id: string;
    organization_id?: string;
    value: number;
    /** A unidade principal é a que espelha `PropertyDeal.property_id`. */
    is_primary?: boolean;
    /** Campo transitório de UI (nome da unidade) — nunca vai ao banco. */
    _propertyName?: string;
}

/**
 * Um comprador (ou locatário) de uma negociação comercial (tabela
 * `commercial_deal_buyers`). Um imóvel pode ser comprado por casal, sócios ou
 * pai + filho sob um único contrato — e **todos têm o mesmo peso**: não existe
 * "comprador principal" no produto (decisão do usuário, 2026-09-12). Contrato,
 * proposta, checklist de documentos e assinatura trabalham com a lista inteira.
 */
export interface DealBuyer {
    id?: string;
    deal_id?: string;
    client_id: string;
    organization_id?: string;
    /**
     * Ponteiro INTERNO de compatibilidade: marca qual linha está espelhada em
     * `commercial_deals.client_id` (coluna que o código legado — contrato,
     * tributos, workflow, portal — ainda lê como "o cliente"). Nunca é exibido
     * nem escolhido pelo usuário; `dealBuyersOf` o atribui ao primeiro da lista.
     */
    is_primary?: boolean;
    /** Campo transitório de UI (nome do cliente) — nunca vai ao banco. */
    _clientName?: string;
}

export interface PropertyDeal {
    id: string;
    organization_id?: string;
    /** Código sequencial de 3 dígitos (001, 002, ...) gerado automaticamente por
     *  organização entre as negociações de Venda de Ativos (type='SALE'). Estável:
     *  atribuído na criação e nunca reaproveitado. */
    code?: string;
    /** Unidade PRINCIPAL do contrato. Mantida por compatibilidade com todo o
     *  código que lê a coluna direta (Dashboard, Corretor, BI, Espelho); a lista
     *  completa vive em `units`. */
    property_id: string;
    /** Todas as unidades do contrato. Derivada de `commercial_deal_units` na
     *  leitura e persistida por `commercialService.saveDeal` na escrita — NÃO é
     *  coluna de `commercial_deals`. Quando presente, manda em `property_id`
     *  (a is_primary) e em `value` (a soma). */
    units?: DealUnit[];
    /** UM dos compradores — ponteiro de compatibilidade para o código que lê a
     *  coluna direta (contrato, tributos, workflow, portal). Não é "o
     *  principal": os compradores têm o mesmo peso e a lista completa vive em
     *  `buyers`. Ao escrever, `saveDeal` grava aqui o primeiro da lista. */
    client_id: string;
    /** Todos os compradores da negociação, com o mesmo peso. Derivada de
     *  `commercial_deal_buyers` na leitura e persistida por
     *  `commercialService.saveDeal` na escrita — NÃO é coluna de
     *  `commercial_deals`. Quando presente, manda em `client_id`. */
    buyers?: DealBuyer[];
    linked_project_id?: string;
    type: 'SALE' | 'RENTAL' | 'SERVICE';
    value: number;
    status: 'IN_NEGOTIATION' | 'PENDING' | 'WAITING_PAYMENT' | 'RESERVA' | 'CONTRATO' | 'ASSINATURA' | 'COMPLETED' | 'CANCELLED';
    date: string;
    contract_number?: string;
    notes?: string;
    payment_method?: string;
    installments?: number;
    /** Locação: valor mensal do contrato (a parcela). `value` é a soma das
     *  unidades — no aluguel ela funciona como valor mensal SUGERIDO. */
    installment_value?: number;
    /** Locação: valor total do contrato. SEMPRE `installment_value * installments`
     *  (campo read-only na UI). A única exceção é o ajuste por desconto aplicado
     *  em parcelas já lançadas, confirmado pelo usuário.
     *  Coluna própria porque `value` é reescrita pela soma das unidades. */
    contract_total_value?: number;
    /** Venda parcelada com juros: taxa mensal em % (ex.: 1.5 = 1,5% a.m.). Gravada
     *  pelo "Montar plano" do DealModal (Financeiro); nula = sem juros. */
    interest_rate_monthly?: number | null;
    /** Sistema de amortização do parcelamento com juros (Price = parcela fixa;
     *  SAC = amortização constante). Nulo = sem juros. */
    amortization_system?: 'PRICE' | 'SAC' | null;
    /** Preço SEM juros (entrada + principal financiado) — base que o "Montar
     *  plano" usa para refazer o cálculo ao reabrir a negociação; o Valor Total
     *  do Contrato já inclui os juros. Nulo = sem juros. */
    price_before_interest?: number | null;
    down_payment?: number;
    /** Forma de pagamento, tipo de parcela e observação da Entrada — mesmos campos por parcela em custom_installments, espelhados aqui porque a Entrada não é um item do array (é o campo down_payment). */
    down_payment_payment_type?: PaymentInstallment['paymentType'];
    down_payment_installment_type?: PaymentInstallment['installmentType'];
    down_payment_notes?: string;
    payment_due_date?: string;
    /** Centro de Custo da negociação (`cost_centers_v2`). Definido na aba Forma
     *  de Pagamento e propagado para as parcelas em Contas a Receber. */
    cost_center_id?: string | null;
    /** Plano de Contas da negociação (`plano_de_contas`). Dimensão DIFERENTE de
     *  `cost_center_id` — ver migration 20270822000013. */
    plano_de_contas_id?: string | null;
    /** Origem/canal do negócio (ex.: Direto, Portal, Imobiliária) — alimenta "Fontes de Locação"/Vendas */
    origin_channel?: string;
    /**
     * Só locação. Defasagem em meses entre a competência (auferimento do aluguel)
     * e o vencimento da parcela. Postecipado (aluguel do mês vence no mês seguinte) = 1;
     * 0 = competência no próprio mês do vencimento; negativo = antecipado. Usado só no
     * regime de competência para datar os tributos gerados (taxPayableService).
     */
    rental_competencia_offset_months?: number;
    /**
     * Só locação. Tributos que o cliente retém na fonte ('pis' | 'cofins' | 'inss' | 'irrf').
     * O retido nasce como RETIDO em Tributos a Pagar e a parcela concilia pelo
     * líquido (valor_esperado). Nulo/vazio = nada retido, concilia pelo bruto.
     * 'irrf' só é gerado quando marcado (inquilino PJ + locador PF, confirmado na aba Financeiro).
     */
    tributos_retidos?: string[] | null;
    /** Só locação. Locador como cliente cadastrado — o Tipo de pessoa dele (PF/PJ)
     *  decide a retenção de IRRF (utils/retencaoIrrfLocacao). */
    locador_client_id?: string | null;
    /** Só locação. Fim da vigência (YYYY-MM-DD) — vira contracts.end_date e delimita as parcelas. */
    end_date?: string;
    /** Só locação. Periodicidade do faturamento; default Mensal em createFromDeal. */
    billing_cycle?: 'Mensal' | 'Bimestral' | 'Trimestral' | 'Semestral' | 'Anual';
    /** Só locação. Índice de reajuste — MESMOS nomes de contract_index_values.index_name. */
    reajuste_index?: string;
    /** Checklist de documentos do cliente/comprador (mapa chave→marcado). As chaves
     *  variam conforme o tipo de pessoa (PF/PJ) — ver DEAL_DOC_CHECKLIST em DealModal. */
    doc_checklist?: Record<string, boolean>;
    broker_id?: string;
    broker_name?: string;
    broker_commission_pct?: number;
    broker_commission_value?: number;
    broker_payment_due_date?: string;
    broker_payment_method?: string;
    custom_installments?: PaymentInstallment[];
    created_at?: string;
    // Assinatura eletrônica (ZapSign)
    signature_token?: string;
    signature_status?: 'NONE' | 'PENDING' | 'SIGNED' | 'REFUSED';
    signature_url?: string;
    signature_completed_at?: string;
    signed_contract_url?: string;
    // Distrato / Cancelamento
    cancellation_reason?: string;
    cancellation_date?: string;
    cancellation_refund_amount?: number;
}

export interface ImovibCapexItem {
    id: string;
    study_id: string;
    category: string;
    subcategory?: string;
    name: string;
    value_type: 'currency' | 'percent';
    value: number;
    /**
     * Sobre o que o % incide e quando a saída acontece (migration
     * aplicar_20271012100000): 'terreno' → mês 1; 'obra' → ao longo da obra;
     * 'vgv' → junto com a receita. Opcional para ler linha anterior à coluna —
     * `baseDaRubrica` (hooks/useImovibMath.ts) deduz pela categoria.
     */
    base?: ImovibCapexBase;
    /**
     * Quando a rubrica sai (migration aplicar_20271112110000, item 5.5). Vazio =
     * pela base, como antes. Rubrica em % do VGV ignora: é dedução da receita.
     */
    timing?: ImovibCapexTiming | null;
    /** `pos_obra`: em quantos meses depois do fim da obra (vazio = 12). */
    timing_months?: number | null;
    created_at: string;
    updated_at: string;
}

export type ImovibCapexBase = 'vgv' | 'obra' | 'terreno';

export type ImovibCapexTiming = 'aquisicao' | 'pre_obra' | 'lancamento' | 'obra' | 'vendas' | 'pos_obra';

/** Item da due diligence do terreno (migration aplicar_20271112120000, item 5.9). */
export interface ImovibLandChecklistItem {
    id: string;
    study_id: string;
    item_key: string;
    label: string;
    status: 'pendente' | 'ok' | 'problema' | 'nao_se_aplica';
    notes?: string | null;
    sort_order: number;
    checked_at?: string | null;
    /** Usuário (auth) que mudou a situação por último. */
    checked_by?: string | null;
    /** aplicar_20271121951000: alta/crítica sem "ok" trava gate do comitê. */
    criticidade?: 'baixa' | 'media' | 'alta' | 'critica';
    responsavel?: string | null;
    /** AAAA-MM-DD. */
    prazo?: string | null;
    /** Pré-preenchido pela leitura da matrícula (IA) — o jurídico valida. */
    ai_extracted?: boolean;
    ai_confidence?: number | null;
    ai_source_excerpt?: string | null;
    ai_extracted_at?: string | null;
}

/** Parcela do terreno (item 5.2): mês do estudo e % do custo do terreno. */
export interface ImovibParcelaDoTerreno { month: number; percent: number; }

/** Cenário salvo do estudo (migration aplicar_20271111900000). `choques`: {variavel: delta}, ver utils/imovibVariacoes.ts. */
export interface ImovibScenario {
    id: string;
    study_id: string;
    name: string;
    kind: 'pessimista' | 'otimista' | 'personalizado';
    choques: Partial<Record<'preco' | 'custo_obra' | 'terreno' | 'velocidade_vendas' | 'prazo_obra' | 'juros_financiamento' | 'indice_obra' | 'distrato', number>>;
    sort_order: number;
    created_at?: string;
}

/** Risco da matriz do estudo (migrations aplicar_20271111910000 e aplicar_20271121950000). */
export interface ImovibRisk {
    id: string;
    study_id: string;
    category: 'fundiario' | 'juridico' | 'ambiental' | 'urbanistico' | 'tecnico' | 'mercado' | 'financeiro'
        | 'tributario' | 'societario' | 'reputacional' | 'prazo' | 'vendas' | 'construcao' | 'outro';
    description: string;
    causa?: string | null;
    consequencia?: string | null;
    /** 1 a 5. */
    probability: number;
    /** 1 a 5. */
    impact: number;
    tendencia?: 'subindo' | 'estavel' | 'descendo' | null;
    mitigation?: string | null;
    contingencia?: string | null;
    owner?: string | null;
    /** Data (AAAA-MM-DD) para a resposta ao risco. */
    prazo?: string | null;
    status: 'aberto' | 'em_mitigacao' | 'mitigado' | 'aceito' | 'materializado' | 'encerrado';
    /** Pendência interna da equipe: não vai ao investidor (aplicar_20271130960000). A versão congela a marca. */
    so_interno?: boolean;
    sort_order: number;
    created_at?: string;
    /** Risco do Módulo Riscos para onde este foi levado (Fase 7.6); preenchido só por levarRiscoAoModulo. */
    project_risk_id?: string | null;
}

/**
 * Outra fonte de capital do estudo (migration aplicar_20271111980000): entra no
 * mês `entry_month` e sai a juros (cronograma de utils/debtAmortization.ts) ou
 * por participação nas distribuições. Cálculo: utils/imovibFontes.ts.
 */
export interface ImovibFundingSource {
    id: string;
    study_id: string;
    name: string;
    kind: 'mutuo' | 'cri' | 'scp' | 'investidor' | 'outro';
    amount: number;
    /** Mês do estudo em que o dinheiro entra (1 = primeiro). */
    entry_month: number;
    remuneration: 'juros' | 'participacao';
    /** % ao ano (remuneração a juros). */
    rate_annual?: number | null;
    /** % de cada distribuição (remuneração por participação). */
    profit_share_percent?: number | null;
    amortization: 'BULLET' | 'PRICE' | 'SAC';
    /** Parcelas mensais, contando a carência. */
    term_months?: number | null;
    /** Meses sem amortizar o principal (os juros são pagos). */
    grace_months?: number | null;
    sort_order: number;
    created_at?: string;
}

export type ImovibCapexItemInsert = Omit<ImovibCapexItem, 'id' | 'created_at' | 'updated_at'>;

// ImovibRegulatoryZone removido: o Mapa Regulatório mora no empreendimento
// (EmpreendimentoRegulatoryZone em types/empreendimento.ts, migration 20270218000002).

export interface ImovibStudy {
    id: string;
    organization_id: string;
    name: string;
    /** Edição de versão em aberto (plano 2026-11-19-imovib-versoes-editar-excluir). Só as RPCs imovib_versao_* gravam. */
    edicao_versao?: { version_id: string; version_label: string; started_by: string; started_by_name: string | null; started_at: string } | null;
    /** Aba Comitê ligada (aplicar_20271130900000; padrão true). Fica fora das versões congeladas. */
    comite_ativo?: boolean;
    /** Regra das distribuições (aplicar_20271130910000; padrão 'simples'). Só a simples é calculada (utils/imovibDistribuicao.ts). */
    distribution_type?: 'simples' | 'preferencial';
    cnpj?: string;
    developer?: string;
    manager?: string;
    version: string;
    segment?: string;
    sub_classification?: string;
    phase?: string;
    zoning?: string;
    needs_eiv?: boolean;
    spe_cnpj?: string;
    developer_name?: string;
    project_manager?: string;
    base_date?: string;
    development_modality?: string;
    zoning_info?: string;
    ca_basic?: number;
    ca_max?: number;
    occupancy_rate?: number;
    occupancy_rate_max?: number;
    land_frontage?: number;
    land_shape_raw?: string;
    efficiency_percent?: number;
    opportunity_cost_percent?: number;
    inflation_index_obra?: string | null;
    inflation_index_vendas?: string | null;
    location_macro?: string;
    location_micro?: string;
    location_score?: number;
    demand_deficit?: string;
    competitors_analysis?: string;
    vso_regional_percent?: number;
    swot_analysis?: Record<string, unknown>;
    target_audience?: string;
    land_cost?: number;
    revenue_downpayment_percent?: number;
    revenue_construction_percent?: number;
    revenue_handover_percent?: number;
    // Curva de vendas e recebimento por safra (migration aplicar_20271111800000).
    // Vazio = padrão de IMOVIB_DEFAULTS.
    sales_curve_type?: 'linear' | 'lancamento' | 'vso' | 'custom' | null;
    sales_launch_percent?: number | null;
    sales_launch_months?: number | null;
    sales_vso_percent?: number | null;
    sales_curve_custom?: number[] | null;
    revenue_intermediate_percent?: number | null;
    revenue_intermediate_interval_months?: number | null;
    revenue_post_handover_percent?: number | null;
    post_handover_months?: number | null;
    post_handover_rate_monthly?: number | null;
    handover_delay_months?: number | null;
    cancellation_lag_months?: number | null;
    cancellation_refund_percent?: number | null;
    cancellation_resale?: boolean | null;
    /** Deságio da revenda da unidade distratada, % (migration aplicar_20271111850000). */
    cancellation_resale_discount_percent?: number | null;
    /** % ao mês. Vazio = inflation_rate. */
    sales_index_rate_monthly?: number | null;
    cost_index_rate_monthly?: number | null;
    default_rate_percent?: number | null;
    cancellation_rate_percent?: number | null;
    funding_equity_percent?: number;
    funding_debt_percent?: number;
    swap_financial_percent?: number | null;
    swap_physical_percent?: number | null;
    capex_mode?: 'simplified' | 'detailed';
    capex_simplified_cost_sqm?: number;
    capex_simplified_area_sqm?: number;
    /**
     * VGV: 'detailed' (padrão — espelho de vendas ou área × preço/m² da torre) ou 'simplified' (unidades à venda ×
     * revenue_simplified_unit_price). Migration aplicar_20271202900000. Simplificado sem preço = o detalhado (motor).
     */
    revenue_mode?: 'simplified' | 'detailed' | null;
    /** Preço médio de venda por unidade (R$) do VGV simplificado. */
    revenue_simplified_unit_price?: number | null;
    /** Custo por m² das áreas comuns do Empreendimento (aba Áreas comuns); nulo = só área. Plano 2026-11-29. */
    common_area_cost_sqm?: number | null;
    /** Quando o template de rubricas do CAPEX foi aplicado. Preenchido = nunca reaplicar. */
    capex_seeded_at?: string | null;
    terreno_frente?: number;
    terreno_fundos?: number;
    terreno_lateral_direita?: number;
    terreno_lateral_esquerda?: number;
    terreno_area?: number;
    duration_months?: number;
    construction_duration_months?: number;
    sales_duration_months?: number;
    construction_start_month?: number;
    sales_start_month?: number;
    inflation_rate?: number;
    discount_rate?: number;
    sales_velocity?: number;
    tax_rate?: number;
    brokerage_fee?: number;
    financing_percent?: number;
    financing_rate_annual?: number;
    // Regras do financiamento, caixa mínimo e origem da TMA (migration
    // aplicar_20271111970000). Vazio = padrão de IMOVIB_DEFAULTS.
    financing_release_lag_months?: number | null;
    /** % do VGV vendável vendido antes da primeira liberação. */
    financing_min_sales_percent?: number | null;
    financing_interest_mode?: 'capitaliza' | 'paga_mensal' | null;
    financing_amortization?: 'receitas' | 'repasse' | null;
    /** Caixa mínimo da SPE, R$ (aportes e distribuições). */
    min_cash_balance?: number | null;
    /** De onde vem a TMA (texto livre). */
    discount_rate_basis?: string | null;
    // Marcos, terreno parcelado, curva de desembolso e estoque (migration
    // aplicar_20271112100000, itens 5.1–5.3 e 5.6). Vazio = padrão de IMOVIB_DEFAULTS.
    acquisition_month?: number | null;
    approval_month?: number | null;
    incorporation_registry_month?: number | null;
    land_payment_schedule?: ImovibParcelaDoTerreno[] | null;
    cost_curve_type?: 'linear' | 'curva_s' | 'custom' | null;
    /** Pesos mensais da curva personalizada, em % (somam 100). */
    cost_curve_custom?: number[] | null;
    /** R$ por unidade em estoque por mês, depois do fim da obra. */
    stock_carrying_cost_unit_month?: number | null;
    /** Regime tributário (migration aplicar_20271112200000, item 6.2). Vazio = 'manual'. */
    tax_regime?: 'manual' | 'ret' | 'ret_his' | 'presumido' | 'real' | null;
    /** Alíquotas do estudo (chaves de HIPOTESES_TRIBUTARIAS, em %); ausente = padrão. */
    tax_hypotheses?: Partial<Record<string, number>> | null;
    /** Estudo de terreno do Ópura Market de origem (migration aplicar_20271112310000, item 7.2). */
    opura_terrain_study_id?: string | null;
    /**
     * Praça e bairro do Ópura Market do estudo SEM Empreendimento vinculado (aplicar_20271214100000).
     * Com vínculo, o lugar vem do endereço do Empreendimento (utils/imovibLugarDoMercado.ts).
     */
    market_city_id?: string | null;
    market_neighborhood_id?: string | null;
    /** De onde veio a VSO da região (item 7.3). Vazio = digitada. */
    vso_regional_source?: 'digitada' | 'comparaveis' | 'market' | null;
    /** Veículo da incorporação (migration aplicar_20271112400000, item 9.1). Vazio = não informado. */
    legal_vehicle?: 'propria' | 'spe' | 'scp' | null;
    /** Patrimônio de afetação. Vazio = não informado (o motor trata como sem afetação). */
    patrimonio_afetacao?: boolean | null;
    /** Fonte e data de cada premissa, por campo (migration aplicar_20271112500000, item 10.1). */
    premise_notes?: Record<string, { fonte?: string | null; data?: string | null }> | null;
    /** Parecer (item 10.3): preenchido por uma pessoa; o sistema não escolhe. */
    recommendation?: 'aprovar' | 'aprovar_com_condicoes' | 'renegociar' | 'reprovar' | null;
    recommendation_notes?: string | null;
    recommended_by?: string | null;
    recommended_at?: string | null;
    /** Quem registrou (gravado pelo banco, do usuário logado — migration aplicar_20271112980000). */
    recommended_by_user_id?: string | null;
    /** Os indicadores que embasaram o parecer: VGV, VPL, TIR, margem, exposição. */
    recommendation_snapshot?: { vgv: number; vpl: number; tirAnual: number | null; margemLiquidaPct: number | null; exposicaoMaxima: number } | null;
    /** Último parecer da IA sobre a Auditoria (Edge imovib-auditoria-ia, aplicar_20271201900000). Interno: não vai ao investidor. */
    auditoria_ia?: import('../utils/imovibParecerIa').ParecerDaIa | null;
    /** Mínimos dos critérios do parecer; vazio = padrão do sistema (exposição: sem critério). */
    hurdle_irr_spread?: number | null;
    hurdle_margin_percent?: number | null;
    hurdle_max_exposure?: number | null;
    created_at: string;
    updated_at: string;
    blocks?: ImovibBlock[];
    /** Outras fontes de capital (imovib_funding_sources), montadas pelo imovibService. */
    funding_sources?: ImovibFundingSource[];
    capex_items?: ImovibCapexItem[];
    /**
     * Espelho de vendas (imovib_unit_instances). Quando o bloco tem espelho, o VGV
     * dele sai do preço de cada unidade (permutadas fora); sem espelho, de área
     * privativa vendável × preço/m² do bloco — ver computeImovibMath.
     */
    unit_instances?: ImovibUnitInstance[];
    /** Origem da estrutura (em memória, não é coluna) — ver ImovibEstrutura. */
    estrutura?: ImovibEstrutura;
}

export type ImovibStudyInsert = Omit<ImovibStudy, 'id' | 'created_at' | 'updated_at' | 'blocks' | 'estrutura' | 'funding_sources'>;
export type ImovibStudyUpdate = Partial<ImovibStudyInsert>;

export interface ImovibBlock {
    id: string;
    study_id: string;
    name: string;
    construction_cost_sqm: number;
    sales_price_sqm: number;
    created_at?: string;
    updated_at?: string;
    units?: ImovibUnit[];
    /**
     * Torre do empreendimento de onde a estrutura deste bloco é LIDA (só em memória,
     * não é coluna). Ver utils/imovibEstrutura.ts.
     */
    tower_id?: string | null;
}

/**
 * De onde veio a estrutura (blocos/tipologias) do estudo — montado em memória por
 * imovibService, não é coluna. `empreendimento`: lida do empreendimento vinculado
 * (que a recebe da Planta Inteligente). `estudo`: estudo sem vínculo, estrutura
 * antiga das tabelas do próprio estudo, só leitura (decisão de 2026-10-19).
 */
export interface ImovibEstrutura {
    origem: 'empreendimento' | 'estudo';
    empreendimento_id?: string;
    empreendimento_nome?: string;
    /** Planta Inteligente do empreendimento (link direto `#/blueprint?studyId=`). */
    blueprint_study_id?: string | null;
    /** Área do terreno do empreendimento (a que a Planta grava). */
    terreno_area?: number | null;
    torres: number;
    unidades: number;
    /** Nomes dos blocos antigos do estudo que nenhuma torre reivindica — fora do cálculo. */
    blocos_fora_do_calculo: string[];
    /**
     * Soma das áreas comuns NÃO vendáveis da aba Áreas comuns do Empreendimento (m²) — plano
     * docs/planos/2026-11-29-imovib-areas-comuns-do-empreendimento.md. Entra na área construída; o custo é
     * `common_area_cost_sqm` do estudo.
     */
    area_comum?: number;
}

export type ImovibBlockInsert = Omit<ImovibBlock, 'id' | 'created_at' | 'updated_at' | 'units' | 'tower_id'>;
export type ImovibBlockUpdate = Partial<ImovibBlockInsert>;

export interface ImovibUnit {
    id: string;
    block_id: string;
    name: string;
    quantity: number;
    private_area: number;
    common_area: number;
    pavimentos?: number;
    is_vendavel?: boolean;
    created_at?: string;
    updated_at?: string;
}

export type ImovibUnitInsert = Omit<ImovibUnit, 'id' | 'created_at' | 'updated_at'>;
export type ImovibUnitUpdate = Partial<ImovibUnitInsert>;

export interface ImovibUnitInstance {
    id: string;
    study_id: string;
    block_id: string;
    unit_id?: string | null;
    name: string;
    floor: number;
    private_area: number;
    position_type: 'FRENTE' | 'LATERAL' | 'FUNDOS';
    sun_orientation: 'NORTE' | 'SUL' | 'LESTE' | 'OESTE';
    price: number;
    status: 'DISPONÍVEL' | 'RESERVADO' | 'PERMUTADO' | 'VENDIDO';
    created_at: string;
    updated_at: string;
    /** Derivado na leitura (estudo vinculado a empreendimento): fora do VGV — não é coluna. Plano 2026-11-19-espelho-vendavel-vgv. */
    fora_do_vgv?: 'nao_vendavel' | 'sem_unidade';
}

export type ImovibUnitInstanceInsert = Omit<ImovibUnitInstance, 'id' | 'created_at' | 'updated_at' | 'fora_do_vgv'>;

/**
 * Leitura congelada do Painel do mercado no estudo (imovib_market_readings,
 * aplicar_20271214100000; plano docs/planos/2026-12-14-imovib-mercado-do-painel.md).
 * `recorte` é um RecorteDaLeitura e `tabela` uma TabelaDoRelatorio (utils/opuraMarketLeituras.ts).
 */
export interface ImovibLeituraDoMercado {
    id: string;
    study_id: string;
    leitura: string;
    titulo: string;
    recorte: Record<string, unknown>;
    tabela: { titulo?: string; colunas: string[]; linhas: string[][] };
    nota: string | null;
    n_anuncios: number;
    lida_em: string;
    criado_por: string | null;
    ordem: number;
    created_at: string;
    /** "Mostrar ao investidor" (aplicar_20271214300000, F5): entra no portal e no PDF do investidor a partir da próxima versão. */
    no_portal_investidor?: boolean;
}
