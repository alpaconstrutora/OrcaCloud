// types/empreendimento.ts
// Módulo Empreendimentos (Incorporação) — entidade central que possui 1..N obras (projects).
// Hierarquia: Empreendimento → Torres (= obra) → Unidades (pavimento = floor) + Áreas Comuns.

// EM_OPERACAO vem DEPOIS de ENTREGUE e não é o fim: o edifício entregue passa a ser
// operado (condomínio). ENCERRADO continua sendo outra coisa — incorporação encerrada.
export type EmpreendimentoStatus =
    | 'PLANEJAMENTO' | 'LANCAMENTO' | 'EM_OBRAS' | 'ENTREGUE' | 'EM_OPERACAO' | 'ENCERRADO';

// Antes era um union fixo (VERTICAL/HORIZONTAL/MISTO/COND_LOGISTICO/COND_INDUSTRIAL).
// Agora é o `slug` de um registro em `empreendimento_types` (catálogo gerenciável em
// Configurações do Sistema — ver services/empreendimentoTypeService.ts). Os 5 tipos do
// sistema usam esses mesmos slugs, então dados antigos continuam válidos sem migração.
export type EmpreendimentoTipo = string;

// Objetivo (21/11/2026): decide quais espelhos a ficha mostra — Vendas esconde o de
// Locações, Locação esconde o de Vendas, Misto mostra os dois, Serviço (obra/prestação para
// terceiro, desde 21/11/2026) não mostra nenhum. Ver utils/empreendimentoObjetivo.ts.
export type EmpreendimentoObjetivo = 'VENDAS' | 'LOCACAO' | 'MISTO' | 'SERVICO' | 'IMOBILIZADO';

export type FloorTipo =
    | 'SUBSOLO' | 'TERREO' | 'MEZANINO' | 'TIPO' | 'COBERTURA' | 'TECNICO' | 'GARAGEM' | 'OUTRO';

export type UnitPositionType = 'FRENTE' | 'LATERAL' | 'FUNDOS';
export type UnitSunOrientation = 'NORTE' | 'SUL' | 'LESTE' | 'OESTE';
export type UnitViewType = 'SEM_VISTA' | 'PARCIAL' | 'PLENA';
export type UnitStatus = 'DISPONIVEL' | 'RESERVADO' | 'PERMUTADO' | 'VENDIDO';
// Eixo de LOCAÇÃO — separado de UnitStatus (venda) de propósito: uma unidade pode
// estar publicada em Vendas e em Locações ao mesmo tempo, e um status não pode
// sobrescrever o outro. Ver migration 20270815000003.
export type RentalUnitStatus = 'DISPONIVEL' | 'RESERVADO' | 'LOCADO' | 'MANUTENCAO';
// Circulação separada em vertical (escada, elevador, shaft) e horizontal (hall, corredor) desde 28/11/2026
// (migration aplicar_20271128996500).
export type CommonAreaCategory = 'LAZER' | 'COMUM' | 'TECNICA' | 'CIRCULACAO_VERTICAL' | 'CIRCULACAO_HORIZONTAL' | 'GARAGEM' | 'OUTRO';

export interface Empreendimento {
    id: string;
    organization_id: string;
    /** Empresa (companies) dona do empreendimento — define o regime tributário
     *  usado na geração de Tributos a Pagar das Locações dos seus imóveis. */
    company_id?: string | null;
    name: string;
    code?: string;
    status: EmpreendimentoStatus;
    tipo?: EmpreendimentoTipo | null;
    /** Vendas, Locação ou Misto. A coluna nasce MISTO; nulo (registro antigo em cache) conta como Misto. */
    objetivo?: EmpreendimentoObjetivo | null;

    // Vínculo vivo com o estudo Imovib
    imovib_study_id?: string | null;
    last_synced_at?: string | null;

    /** LOTEAMENTO (B3): o estudo da Planta Inteligente que originou este empreendimento. */
    blueprint_study_id?: string | null;
    /**
     * Distância entre cada par de torres (28/10/2026), m — `{ torre_a, torre_b, distancia_m }`, lida por
     * `lerDistancias` (utils/empreendimentoDistanciasEntreTorres). A Planta confere e o Gerar massa usa.
     */
    distancias_entre_torres?: unknown;

    // Obra principal (projects.id). Não substitui o vínculo por torre
    // (EmpreendimentoTower.project_id), que é o correto no multi-torre.
    project_id?: string | null;

    // Dados gerais / regularização
    matricula?: string;
    construtora?: string;          // distinta da incorporadora (developer_name)
    responsavel_tecnico?: string;
    crea_cau?: string;
    numero_processo?: string;

    // Endereço de divulgação / oficial (separado do terreno)
    endereco_street?: string;
    endereco_number?: string;
    endereco_complement?: string;
    endereco_neighborhood?: string;
    endereco_city?: string;
    endereco_state?: string;
    endereco_zip_code?: string;

    // SPE
    spe_razao_social?: string;
    spe_cnpj?: string;
    spe_nome_fantasia?: string;

    // Condomínio (ÒPURA Pós-Entrega, F0) — o MESMO edifício depois da entrega.
    // `condominio_cnpj` NÃO é `spe_cnpj`: a SPE incorporou, o condomínio opera. É
    // por aqui que a segregação de caixa se ancora quando o financeiro condominial
    // entrar (dinheiro de condomínio não encosta em razão de construtora).
    condominio_cnpj?: string | null;
    condominio_razao_social?: string | null;
    condominio_instalado_em?: string | null;
    sindico_client_id?: string | null;
    /** Fechar rateio exige a aprovação do síndico vigente (Portal do Síndico F3,
     *  gatilho `trg_rateio_exige_aprovacao`). Desligado por padrão. */
    rateio_exige_aprovacao_sindico?: boolean | null;
    /** Organização que OPERA o condomínio (21/10/2026). NULL = a do empreendimento.
     *  Use `utils/orgDoCondominio`, nunca `organization_id`, nas telas do condomínio. */
    condominio_org_id?: string | null;
    /** Conta do condomínio (27/11/2026): lançamento NOVO na org do condomínio que chega sem
     *  conta recebe esta (gatilho `trg_condominio_conta_padrao`). Grava pela Ficha. */
    condominio_payment_account_id?: string | null;
    sindico_mandato_inicio?: string | null;
    /** Mandato tem fim, e síndico vencido não representa o condomínio. */
    sindico_mandato_fim?: string | null;

    // Terreno
    terreno_street?: string;
    terreno_number?: string;
    terreno_complement?: string;
    terreno_neighborhood?: string;
    terreno_city?: string;
    terreno_state?: string;
    terreno_zip_code?: string;
    terreno_area?: number;
    // 'Regular (Retangular)' | 'Irregular (Geometria complexa)' — mesmo vocabulário de plant_terrains.terrain_type
    terreno_tipo?: string;
    terreno_frente?: number;
    terreno_fundos?: number;
    terreno_profundidade?: number;
    terreno_lateral_direita?: number;
    terreno_lateral_esquerda?: number;
    /** Para onde a FRENTE (o lado da rua) está voltada: azimute em graus do norte, horário (26/10/2026). */
    terreno_frente_azimute?: number | null;
    /** Graus decimais, negativo ao sul / a oeste (26/10/2026). */
    terreno_latitude?: number | null;
    terreno_longitude?: number | null;

    // Comercial
    vgv_total?: number;
    commercial_building_id?: string | null;  // edifício-pai no módulo Comercial (agrupa as unidades publicadas p/ venda)
    commercial_rental_building_id?: string | null;  // edifício-pai no módulo Locações (agrupa as unidades publicadas p/ aluguel)
    developer_name?: string;
    manager?: string;
    launch_date?: string;
    expected_delivery_date?: string;

    metadata?: Record<string, unknown>;
    created_at: string;
    updated_at: string;

    // Relacionamentos (carregados sob demanda)
    towers?: EmpreendimentoTower[];
    common_areas?: EmpreendimentoCommonArea[];
}

export type EmpreendimentoInsert = Omit<Empreendimento, 'id' | 'created_at' | 'updated_at' | 'towers' | 'common_areas'>;
export type EmpreendimentoUpdate = Partial<EmpreendimentoInsert>;

export interface EmpreendimentoTower {
    id: string;
    empreendimento_id: string;
    project_id?: string | null;
    imovib_block_id?: string | null;
    /** LOTEAMENTO (B3): o `uid` da Quadra no payload canônico — uid, nunca id. */
    blueprint_quadra_uid?: string | null;
    /** Estudo de Massa (M3): uid do Bloco que originou esta torre. */
    blueprint_bloco_uid?: string | null;
    name: string;
    floors_count?: number;
    units_per_floor?: number;
    /** Pé-direito padrão dos pavimentos, em metros (27/10/2026); vale para o pavimento sem `pe_direito_m`. */
    pe_direito_padrao_m?: number | null;
    /** Elevação do térreo, em metros (27/10/2026): a referência dos pavimentos sem elevação digitada; null = 0. */
    elevacao_terreo_m?: number | null;
    /**
     * Como a Planta Inteligente arruma as unidades no pavimento (28/10/2026): pela Posição/Orientação (sem elas, o
     * número) ou pela ordem das setas ↑↓. O padrão do Empreendimento; na Planta, cada usuário pode trocar para si.
     */
    ordem_das_unidades_na_planta?: OrdemDasUnidadesNaPlanta;
    construction_cost_sqm?: number;
    sales_price_sqm?: number;
    sort_order?: number;
    created_at: string;
    updated_at: string;
    units?: EmpreendimentoUnit[];
}

/**
 * 'POSICAO' = Posição/Orientação (sem elas, o número); 'SETAS' = a ordem das setas (sort_order); 'ARRASTO' (28/10/2026)
 * = a vaga arrastada na planta baixa (`EmpreendimentoUnit.vaga_na_planta`).
 */
export type OrdemDasUnidadesNaPlanta = 'POSICAO' | 'SETAS' | 'ARRASTO';

export type EmpreendimentoTowerInsert = Omit<EmpreendimentoTower, 'id' | 'created_at' | 'updated_at' | 'units'>;
export type EmpreendimentoTowerUpdate = Partial<EmpreendimentoTowerInsert>;

export interface EmpreendimentoFloor {
    id: string;
    tower_id: string;
    name: string;
    tipo: FloorTipo;
    floor_number: number;
    repeat_count: number;
    units_per_floor?: number | null;
    prefix?: string | null;
    /** Pé-direito (piso a piso) em metros (27/10/2026); null = o padrão da torre. */
    pe_direito_m?: number | null;
    /** Elevação digitada do pavimento (do 1º, quando se repete), em metros (27/10/2026); null = calculada. */
    elevacao_m?: number | null;
    sort_order: number;
    created_at: string;
    updated_at: string;
}

export type EmpreendimentoFloorInsert = Omit<EmpreendimentoFloor, 'id' | 'created_at' | 'updated_at'>;
export type EmpreendimentoFloorUpdate = Partial<EmpreendimentoFloorInsert>;

export interface EmpreendimentoUnit {
    id: string;
    tower_id: string;
    floor_id?: string | null;
    floor_tipo?: FloorTipo | null;
    imovib_unit_id?: string | null;
    imovib_instance_id?: string | null;
    /** LOTEAMENTO (B3): o `uid` do Lote no payload canônico — uid, nunca id. */
    blueprint_lote_uid?: string | null;
    /** Estudo de Massa (M3): "<uid do bloco>:<pavimento>:<posição>" — unidade derivada, placeholder. */
    blueprint_massa_chave?: string | null;
    /** Quadra do lote, como no memorial ("A", "01"). Texto: "12-A" não é número. */
    quadra?: string | null;
    /** Número do lote, como no memorial ("12", "12-A"). */
    lote?: string | null;
    /** Testada (frente) em metros, derivada do desenho. */
    testada_m?: number | null;
    /** Lados do lote com papel e confrontante, derivados do desenho. */
    confrontantes?: { papel: string; confrontante: string | null; comprimentoM: number }[] | null;
    name: string;
    floor?: number;
    /** Elevação DIGITADA na unidade, em metros (29/11/2026); null = segue o pavimento (`utils/empreendimentoElevacao.ts`). */
    elevacao_m?: number | null;
    typology?: string;
    private_area?: number;
    common_area?: number;
    total_area?: number;
    bedrooms?: number;
    bathrooms?: number;
    suites?: number;
    parking_spaces?: number;
    position_type?: UnitPositionType | null;
    sun_orientation?: UnitSunOrientation | null;
    view_type?: UnitViewType | null;
    price?: number;                            // VGV / preço de VENDA
    status: UnitStatus;                        // eixo de VENDA
    rental_price?: number;                     // aluguel-alvo mensal (eixo de LOCAÇÃO, não é o VGV)
    rental_status?: RentalUnitStatus;           // eixo de LOCAÇÃO — independente de `status`
    is_vendavel?: boolean;
    commercial_property_id?: string | null;   // ponte p/ Venda de Ativos (purpose='SALE')
    rental_property_id?: string | null;        // ponte p/ Locações (purpose='RENTAL') — eixo independente
    /** A vaga da unidade no pavimento da massa da Planta, arrastada na planta baixa (28/10/2026); null = sem vaga. */
    vaga_na_planta?: number | null;
    sort_order?: number;
    // Escrita reversa do motor de Areas NBR 12721 (F4) — so-leitura no Comercial,
    // alimentados exclusivamente pela versao calculada/aprovada/travada do motor.
    fracao_ideal_decimal?: number | null;
    fracao_ideal_thousandths?: number | null;
    /**
     * De onde a fração veio, e as duas origens NÃO se equivalem:
     * `MOTOR` é derivada (recalculável); `CONVENCAO` é transcrição de documento
     * registrado e só muda por averbação. O motor nunca sobrescreve CONVENCAO —
     * há trava no banco (`trg_fracao_ideal_protege_convencao`).
     */
    fracao_ideal_origem?: 'MOTOR' | 'CONVENCAO' | null;
    /** De qual documento a fração foi transcrita. */
    fracao_ideal_fonte?: string | null;
    fracao_ideal_transcrita_em?: string | null;
    area_real_total_m2?: number | null;
    /** Quando a fração veio da Planta pela última vez (o nome é do Motor antigo; a coluna ficou). */
    area_engine_synced_at?: string | null;
    /** Versão publicada da Planta de onde vieram fracao_ideal_* e area_real_total_m2 (Fase 9 das Áreas NBR). */
    nbr12721_snapshot_id?: string | null;
    /** Unidade do prédio da Planta correspondente (`UnidadeDoPredio.chave`) — ligada na devolução das frações. */
    blueprint_unidade_chave?: string | null;
    created_at: string;
    updated_at: string;
}

export type EmpreendimentoUnitInsert = Omit<EmpreendimentoUnit, 'id' | 'created_at' | 'updated_at'>;
export type EmpreendimentoUnitUpdate = Partial<EmpreendimentoUnitInsert>;

// ── Ocupações (ÒPURA Pós-Entrega, F0) ────────────────────────────────────────
// Propriedade ≠ ocupação ≠ responsabilidade financeira: três relações distintas
// entre uma pessoa e uma unidade, uma LINHA por papel. Um proprietário pode não
// morar; um morador pode não pagar.
// Plano: docs/planos/2026-08-13-opura-condominios-avaliacao.md
export type OccupancyRole =
    | 'PROPRIETARIO'            // é dono; pode não morar
    | 'INQUILINO'               // ocupa por locação
    | 'MORADOR'                 // mora sem ser dono nem locatário
    | 'RESPONSAVEL_FINANCEIRO'; // recebe a cobrança do condomínio — único por unidade vigente

export interface UnitOccupancy {
    id: string;
    unit_id: string;
    /** A pessoa é `clients` — herda a dedup por CPF/CNPJ e é a âncora de login do Portal do Condômino. */
    client_id: string;
    /** Herdado do empreendimento pelo trigger `trg_unit_occupancies_org`; nunca vem do seletor do topo. */
    organization_id: string;
    role: OccupancyRole;
    started_at: string;
    /** NULO = vigente. Encerrar não apaga: a ocupação é histórico. */
    ended_at?: string | null;
    /**
     * Contrato de locação que originou a ocupação. NULO = cadastrada à mão.
     * Numa cadeia de renovação aponta para o contrato VIVO (o mais recente).
     * É esta coluna que torna "Importar de Locações" repetível sem duplicar.
     */
    source_contract_id?: string | null;
    notes?: string | null;
    created_at: string;
    updated_at: string;
}

/** `organization_id` sai do insert de propósito: quem decide é o trigger, não a tela. */
export type UnitOccupancyInsert =
    Omit<UnitOccupancy, 'id' | 'organization_id' | 'created_at' | 'updated_at'>;
export type UnitOccupancyUpdate = Partial<Omit<UnitOccupancyInsert, 'unit_id'>>;

/** Ocupação já resolvida com o nome da pessoa e da unidade, para a tabela. */
export interface UnitOccupancyRow extends UnitOccupancy {
    _client_name: string;
    _client_document?: string | null;
    _client_email?: string | null;
    _unit_name: string;
    _tower_name: string;
    _fracao_ideal?: number | null;
}

// ── Características Adicionais da unidade (aba condicional por tipo) ───────
// Catálogo configurável — a 3ª/4ª/10ª característica entra pela tela, sem
// migration. `applies_to_tipos` guarda slugs de `empreendimento_types.slug`;
// vazio = aplica a qualquer tipo de empreendimento.
export type UnitCharacteristicInputType = 'SELECT' | 'MULTI_SELECT' | 'TEXT' | 'NUMBER' | 'BOOLEAN';

export interface UnitCharacteristicOption {
    value: string;
    label: string;
    color?: string;
}

export interface EmpreendimentoUnitCharacteristic {
    id: string;
    organization_id: string;
    name: string;
    slug: string;
    input_type: UnitCharacteristicInputType;
    /** Só usado por SELECT/MULTI_SELECT; TEXT/NUMBER/BOOLEAN ignoram. */
    options: UnitCharacteristicOption[];
    /** Slugs de `empreendimento_types.slug`. Vazio = aplica a QUALQUER tipo. */
    applies_to_tipos: string[];
    active: boolean;
    sort_order: number;
    created_at: string;
    updated_at: string;
}

export type EmpreendimentoUnitCharacteristicInsert =
    Omit<EmpreendimentoUnitCharacteristic, 'id' | 'created_at' | 'updated_at' | 'slug'> & { slug?: string };
export type EmpreendimentoUnitCharacteristicUpdate =
    Partial<Pick<EmpreendimentoUnitCharacteristic, 'name' | 'input_type' | 'options' | 'applies_to_tipos' | 'active' | 'sort_order'>>;

/** Valor de UMA característica em UMA unidade. Sempre array — SELECT/TEXT/NUMBER usam 1 elemento. */
export interface EmpreendimentoUnitCharacteristicValue {
    id: string;
    unit_id: string;
    characteristic_id: string;
    /** Herdado da unidade pelo trigger `trg_empr_unit_char_values_org`; nunca vem do seletor do topo. */
    organization_id: string;
    values: string[];
    created_at: string;
    updated_at: string;
}

/** Unidade "achatada" com torre + valores de característica, para a tabela única da aba. */
export interface UnitCharacteristicsRow extends EmpreendimentoUnit {
    _tower_name: string;
    _tower_id: string;
    /** characteristic_id → values */
    _caracteristicas: Record<string, string[]>;
}

export interface EmpreendimentoCommonArea {
    id: string;
    empreendimento_id: string;
    tower_id?: string | null;
    /** Pavimento-modelo (empreendimento_floors). `area` é a de UM andar; o total multiplica por repeat_count. */
    floor_id?: string | null;
    name: string;
    category: CommonAreaCategory;
    area?: number;
    floor?: number;
    /** Elevação DIGITADA, em metros (29/11/2026); null = segue o pavimento (`utils/empreendimentoElevacao.ts`). */
    elevacao_m?: number | null;
    description?: string;
    is_vendavel?: boolean;
    sort_order?: number;
    created_at: string;
    updated_at: string;
}

export type EmpreendimentoCommonAreaInsert = Omit<EmpreendimentoCommonArea, 'id' | 'created_at' | 'updated_at'>;
export type EmpreendimentoCommonAreaUpdate = Partial<EmpreendimentoCommonAreaInsert>;

// Mapa Regulatório — mora no empreendimento (fonte única), mostrado/editado também na
// Viabilidade e na Planta (migration 20270218000002). 21 parâmetros urbanísticos por zona.
export interface EmpreendimentoRegulatoryZone {
    id: string;
    empreendimento_id: string;
    organization_id: string;
    macroarea?: string;
    zona?: string;
    ca_minimo?: string;
    ca_basico?: string;
    ca_maximo?: string;
    taxa_ocupacao_maxima?: string;
    taxa_permeabilidade_minima?: string;
    gabarito_altura_maxima?: string;
    uso_permitido?: string;
    recuo_frente?: string;
    recuo_fundos?: string;
    recuo_lateral_direita?: string;
    recuo_lateral_esquerda?: string;
    gabarito_pavimentos?: string;
    regra_vagas?: string;
    vagas_por_unidade?: string;
    area_minima_unidade?: string;
    /** Desde 03/10/2026: os campos que a Planta Inteligente lê (antes só digitados à mão no estudo). */
    testada_minima?: string;
    area_minima_lote?: string;
    insolacao_minima?: string;
    afastamento_progressivo?: string;
    recuo_frente_escalonado?: string;
    lei_referencia?: string;
    documento_fonte?: string;
    nivel_confianca?: string;
    observacoes?: string;
    sort_order?: number;
    /** A zona que vale para o terreno (no máximo uma por empreendimento — índice único). 26/10/2026. */
    aplicavel?: boolean;
    created_at: string;
    updated_at: string;
}

export type EmpreendimentoRegulatoryZoneInsert = Omit<EmpreendimentoRegulatoryZone, 'id' | 'created_at' | 'updated_at'>;
export type EmpreendimentoRegulatoryZoneUpdate = Partial<EmpreendimentoRegulatoryZoneInsert>;

export type EmpreendimentoWithChildren = Empreendimento & {
    towers: EmpreendimentoTower[];
    common_areas: EmpreendimentoCommonArea[];
};

/**
 * Arquitetura → Empreendimento: o relatório dos syncs da Planta Inteligente (estudo de
 * massa e loteamento). Nasceu como "ArquiteturaSyncReport" na ponte do Planta AI v1, removida
 * em 19/10/2026 (docs/planos/2026-10-19-remover-planta-ai.md); o formato ficou.
 */
export interface ArquiteturaSyncReport {
    towersCreated: number;
    towersUpdated: number;
    unitsCreated: number;
    unitsUpdated: number;
    /** Unidades do lado da arquitetura — distinto de unitsCreated/unitsUpdated, que contam
     *  só o que o sync mudaria. */
    scenarioUnits: number;
    /** Torres cuja origem sumiu da arquitetura — nunca auto-deletadas. */
    orphanTowers: EmpreendimentoTower[];
    /** Unidades cuja origem sumiu — nunca auto-deletadas. */
    orphanUnits: EmpreendimentoUnit[];
    warnings: string[];
    /** O estudo vinculado ainda não tem versão publicada. Ausente = false. */
    semVersaoPublicada?: boolean;
    /** Campos em conflito que o próximo envio manda à Curadoria (não são gravados). Ausente = 0.
     *  towersUpdated/unitsUpdated contam só o que é gravado. */
    conflitosNovos?: number;
    /** Conflitos já na Curadoria, aguardando decisão. Ausente = 0. */
    conflitosNaCuradoria?: number;
    /** Conflitos rejeitados na Curadoria: o valor do empreendimento fica. Ausente = 0. */
    conflitosRejeitados?: number;
    /** Só no resultado do envio: conflitos novos que este envio mandou à Curadoria. */
    conflitosEnviados?: number;
}

// ── Histórico / trilha de auditoria ─────────────────────────────────────────
// Tabela empreendimento_audit_logs (migration 20270839000000). Imutável: o app
// só insere e lê. Escrita em services/empreendimentoAuditService.ts.

export type EmpreendimentoAuditEntity =
    | 'empreendimento' | 'tower' | 'floor' | 'unit' | 'common_area'
    | 'regulatory_zone' | 'obra_link' | 'area_project' | 'study_link'
    | 'commercial' | 'rental' | 'proposal' | 'cost_center';

export type EmpreendimentoAuditAction =
    | 'create' | 'update' | 'delete' | 'link' | 'unlink'
    | 'sync' | 'publish' | 'pull' | 'approve' | 'reject' | 'export';

export type EmpreendimentoAuditSource =
    | 'app' | 'sync_imovib' | 'sync_planta' | 'sync_blueprint' | 'sync_massa' | 'curadoria'
    | 'comercial' | 'locacao' | 'area_engine';

export interface EmpreendimentoAuditLog {
    id: string;
    organization_id: string;
    empreendimento_id: string;
    entity_type: EmpreendimentoAuditEntity;
    entity_id: string | null;
    /** Nome legível no momento do evento — a entidade pode não existir mais. */
    entity_label: string | null;
    action: EmpreendimentoAuditAction;
    /** Preenchido só em 'update': um evento por campo alterado. */
    field_name: string | null;
    old_value: unknown;
    new_value: unknown;
    metadata: Record<string, unknown>;
    reason: string | null;
    source: EmpreendimentoAuditSource;
    user_id: string | null;
    user_email: string | null;
    created_at: string;
}

/** Entrada de escrita. `organization_id` e o usuário são resolvidos pelo service. */
export interface EmpreendimentoAuditInput {
    empreendimentoId: string;
    /** Opcional: se ausente, o service busca (com cache) a org do empreendimento. */
    organizationId?: string | null;
    entityType: EmpreendimentoAuditEntity;
    entityId?: string | null;
    entityLabel?: string | null;
    action: EmpreendimentoAuditAction;
    fieldName?: string | null;
    oldValue?: unknown;
    newValue?: unknown;
    metadata?: Record<string, unknown>;
    reason?: string | null;
    source?: EmpreendimentoAuditSource;
}
