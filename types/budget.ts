export enum ProjectPhase {
    PARAMETRIC = 'PARAMETRIC',
    ANALYTIC = 'ANALYTIC',
    DASHBOARD = 'DASHBOARD'
}

export enum SinapiType {
    COMPOSITION = 'COMPOSITION',
    INPUT = 'INPUT',
    SERVICE = 'SERVICE'
}

export enum SinapiCategory {
    MAO_DE_OBRA = 'MÃ£o de Obra',
    MATERIAL = 'Material',
    EQUIPAMENTO = 'Equipamento'
}

export interface CompositionComponent {
    code: string;
    description: string;
    unit: string;
    price: number;
    type: SinapiType;
    quantity: number;
    category?: SinapiCategory | string;
    nature?: string;
}

export interface SinapiItem {
    code: string;
    description: string;
    unit: string;
    price: number;
    type: SinapiType;
    category: string;
    nature?: SinapiCategory;
    composition?: CompositionComponent[];
    isOverride?: boolean;
    source?: 'SINAPI' | 'PrÃ³pria';
    database_id?: string;
    isFavorite?: boolean;
}

export interface CustomDatabase {
    id: string;
    name: string;
    description?: string;
    created_at: string;
    updated_at?: string;
}

/** Unidade em que o lancamento e MOSTRADO/digitado (equivalencia de unidades,
 *  21/11/2026). `BudgetEntry.quantity` segue SEMPRE na unidade do item. */
export interface UnidadeInformada {
    unidade: string;
    unidadeBase: string;
    /** 1 `unidade` = `fator` x `unidadeBase`: gravado no lancamento, nao relido do cadastro. */
    fator: number;
}

export interface BudgetEntry {
    id: string;
    sinapiItem: SinapiItem;
    quantity: number;
    /** Quando presente e valida, a tela mostra quantidade e preco nesta unidade. */
    unidadeInformada?: UnidadeInformada;
    phase: string;
    subPhase?: string;
    group: string;
    bdi?: number;
    isFavorite?: boolean;
    costCenterId?: string;
    discipline?: string;
    location?: {
        block?: string;
        tower?: string;
        floor?: string;
        /** Unidade do predio ("101"): levantamento da Planta por unidade (F3 dos 5 niveis, 15/12/2026). */
        unit?: string;
        room?: string;
    };
    responsible?: string;
    status?: 'Rascunho' | 'Em revisão' | 'Aguardando aprovação' | 'Aprovado' | 'Congelado' | 'Substituído' | 'Cancelado';
    notes?: string;
    attachments?: {
        name: string;
        url?: string;
        type?: string;
        uploadedAt?: string;
    }[];
    precisionClass?: 'A' | 'B' | 'C' | 'D' | 'E';
    /**
     * Planta Inteligente (F3c dos 5 niveis, 15/12/2026): item e/ou etapa trocados NESTE orcamento, na tela do
     * levantamento. So esta linha muda (o de-para da organizacao nao); "Atualizar para esta versao" mantem o trocado.
     */
    trocadoNoOrcamento?: { item?: boolean; etapa?: boolean };
    /**
     * Planta Inteligente (C4 de materiais-em-composicoes, 16/12/2026): a linha entrou na unidade da PLANTA, que nao e a
     * da composicao, e SEM preco ate alguem conferir (a pessoa escolheu "Enviar na unidade da Planta"). `unidade` = a da
     * composicao no catalogo.
     */
    unidadeDiferenteDaComposicao?: { unidade: string };
    calculationMemory?: {
        formula?: string;
        variables?: Record<string, number | string>;
        result?: number;
        justification?: string;
        approved?: boolean;
        approvedBy?: string;
        approvedAt?: string;
    };
}

export interface WBSPhase {
    id: string;
    name: string;
    subPhases: string[];
}

export interface WBSGroup {
    id: string;
    name: string;
    phases: WBSPhase[];
}
