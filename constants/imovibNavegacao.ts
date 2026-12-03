import type { ImovibAba, ImovibSubAba } from '../utils/imovibMotor';
import type { ImovibStudy } from '../types';

/**
 * Nomes das abas e sub-abas do estudo, como aparecem na tela — usados no "Corrigir em …" dos avisos
 * do motor e dos achados da auditoria. Antes moravam no ImovibAvisosBanner (só Premissas tinha sub-aba).
 */
export const ROTULO_DA_ABA: Record<ImovibAba, string> = {
    executive_summary: 'Resumo Executivo',
    premises: 'Premissas',
    capex: 'Orçamento (CAPEX)',
    espelho: 'Espelho de vendas',
    receitas: 'Receitas',
    capital: 'Capital',
    viability_dynamic: 'Dinâmica',
    risk_scenarios: 'Sensibilidade e Risco',
    versoes: 'Versões',
    acompanhamento: 'Acompanhamento',
};

export const ROTULO_DA_SUB_ABA: Record<ImovibSubAba, string> = {
    identificacao: 'Identificação',
    mercado: 'Mercado',
    cronograma: 'Cronograma',
    terreno: 'Terreno',
    memorial: 'Memorial',
    obra: 'Custo de obra',
    rubricas: 'Rubricas',
    impostos: 'Impostos',
    posobra: 'Pós-obra e estoque',
    financiamento: 'Financiamento e permutas',
    fontes: 'Outras fontes',
    aportes: 'Aportes',
    socios: 'Sócios',
    preco: 'Preço e VGV',
    espelho: 'Espelho de vendas',
    curva: 'Curva, perfil e distrato',
};

/** "Orçamento (CAPEX) › Custo de obra". O alias 'espelho' já é a sub-aba: não repete. */
export const rotuloDoLugar = (aba: ImovibAba, subAba?: ImovibSubAba): string =>
    subAba && aba !== 'espelho' ? `${ROTULO_DA_ABA[aba]} › ${ROTULO_DA_SUB_ABA[subAba]}` : ROTULO_DA_ABA[aba];

/**
 * Onde cada premissa escalar do estudo se edita (aba e sub-aba) — o mapa único das telas que apontam para a origem
 * de um valor: a aba Fórmulas ("Editar em …", pedido de 02/12/2026) e a Auditoria (premissas no padrão).
 * Teste: __tests__/imovibFormulas.test.ts (toda variável das fórmulas tem lugar aqui).
 */
export const ONDE_SE_EDITA: Partial<Record<keyof ImovibStudy, { aba: ImovibAba; subAba?: ImovibSubAba }>> = {
    land_cost: { aba: 'premises', subAba: 'terreno' },
    acquisition_month: { aba: 'premises', subAba: 'cronograma' },
    sales_start_month: { aba: 'premises', subAba: 'cronograma' },
    sales_duration_months: { aba: 'premises', subAba: 'cronograma' },
    construction_start_month: { aba: 'premises', subAba: 'cronograma' },
    construction_duration_months: { aba: 'premises', subAba: 'cronograma' },
    discount_rate: { aba: 'viability_dynamic' },
    inflation_rate: { aba: 'viability_dynamic' },
    tax_rate: { aba: 'viability_dynamic' },
    brokerage_fee: { aba: 'viability_dynamic' },
    tax_regime: { aba: 'capex', subAba: 'impostos' },
    funding_debt_percent: { aba: 'capital', subAba: 'financiamento' },
    financing_rate_annual: { aba: 'capital', subAba: 'financiamento' },
    swap_physical_percent: { aba: 'capital', subAba: 'financiamento' },
    swap_financial_percent: { aba: 'capital', subAba: 'financiamento' },
    revenue_downpayment_percent: { aba: 'receitas', subAba: 'curva' },
    revenue_construction_percent: { aba: 'receitas', subAba: 'curva' },
    revenue_handover_percent: { aba: 'receitas', subAba: 'curva' },
    revenue_intermediate_percent: { aba: 'receitas', subAba: 'curva' },
    revenue_post_handover_percent: { aba: 'receitas', subAba: 'curva' },
    cancellation_rate_percent: { aba: 'receitas', subAba: 'curva' },
    sales_curve_type: { aba: 'receitas', subAba: 'curva' },
    sales_vso_percent: { aba: 'receitas', subAba: 'curva' },
    default_rate_percent: { aba: 'receitas', subAba: 'curva' },
    revenue_mode: { aba: 'receitas', subAba: 'preco' },
    revenue_simplified_unit_price: { aba: 'receitas', subAba: 'preco' },
    capex_mode: { aba: 'capex', subAba: 'obra' },
    capex_simplified_cost_sqm: { aba: 'capex', subAba: 'obra' },
    capex_simplified_area_sqm: { aba: 'capex', subAba: 'obra' },
    common_area_cost_sqm: { aba: 'capex', subAba: 'obra' },
};
