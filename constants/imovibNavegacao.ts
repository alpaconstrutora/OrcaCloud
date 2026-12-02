import type { ImovibAba, ImovibSubAba } from '../utils/imovibMotor';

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
