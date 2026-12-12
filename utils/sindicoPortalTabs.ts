import { dividirNaBarra } from './barraDoCelular';

/**
 * Ids das abas do Portal do Síndico — fonte única, fora do componente (molde:
 * utils/trainingPortalTabs.ts). A ordem é a do menu.
 * Plano: docs/planos/2026-10-20-portal-do-sindico.md
 */
export const SINDICO_PORTAL_TAB_IDS = [
    // Assembleias logo depois de Avisos (26/11/2026, B2): convocar publica o aviso no
    // mural, e a ata cai em Documentos — a aba fica entre as duas.
    'visao', 'unidades', 'chamados', 'financeiro', 'avisos', 'assembleias', 'documentos', 'manutencao', 'equipamentos',
] as const;
export type SindicoPortalTabId = typeof SINDICO_PORTAL_TAB_IDS[number];

export const SINDICO_PORTAL_TAB_LABELS: Record<SindicoPortalTabId, string> = {
    visao: 'Visão geral',
    unidades: 'Unidades',
    chamados: 'Chamados',
    // Era "Prestação de contas" (só os rateios); virou o Financeiro do
    // condomínio em 24/10/2026, e a prestação de contas é uma sub-aba dele.
    financeiro: 'Financeiro',
    avisos: 'Avisos',
    assembleias: 'Assembleias',
    documentos: 'Documentos',
    manutencao: 'Manutenção',
    equipamentos: 'Equipamentos',
};

/** Aba salva que não existe mais cai na primeira. */
export function resolverAbaDoSindico(valor: string | null | undefined): SindicoPortalTabId {
    return (SINDICO_PORTAL_TAB_IDS as readonly string[]).includes(valor ?? '')
        ? (valor as SindicoPortalTabId)
        : 'visao';
}

/**
 * Sub-abas do Financeiro (plano docs/planos/2026-10-24-portal-sindico-financeiro.md).
 * "Prestação de contas" é a antiga aba inteira: os rateios, com aprovar/devolver.
 */
// Contratos e Fornecedores (G3, 26/11/2026) ficam logo depois das contas: o contrato
// gera as parcelas de Contas a pagar.
export const SINDICO_FINANCEIRO_SUBABA_IDS = ['resumo', 'pagar', 'receber', 'contratos', 'fornecedores', 'prestacao', 'contas', 'extrato'] as const;
export type SindicoFinanceiroSubAbaId = typeof SINDICO_FINANCEIRO_SUBABA_IDS[number];

export const SINDICO_FINANCEIRO_SUBABA_LABELS: Record<SindicoFinanceiroSubAbaId, string> = {
    resumo: 'Resumo do mês',
    pagar: 'Contas a pagar',
    receber: 'Contas a receber',
    prestacao: 'Prestação de contas',
    contas: 'Contas bancárias',
    extrato: 'Extrato e conciliação',
    contratos: 'Contratos',
    fornecedores: 'Fornecedores',
};

export function resolverSubAbaDoFinanceiro(valor: string | null | undefined): SindicoFinanceiroSubAbaId {
    return (SINDICO_FINANCEIRO_SUBABA_IDS as readonly string[]).includes(valor ?? '')
        ? (valor as SindicoFinanceiroSubAbaId)
        : 'resumo';
}

/**
 * Celular (plano docs/planos/2026-11-29-portal-sindico-celular.md, F1): a ordem é a
 * prioridade na rua — o que o síndico abre primeiro no celular. As 4 primeiras vão na
 * barra (decisão do usuário, 29/11/2026) e as demais no "Mais", pela régua comum aos
 * portais (`dividirNaBarra`: com 9 abas, 4 + "Mais"). Toda aba entra: o celular imita o
 * computador, nenhuma seção some.
 */
export const ORDEM_DO_CELULAR_SINDICO: readonly SindicoPortalTabId[] = [
    'visao', 'financeiro', 'chamados', 'avisos',
    'unidades', 'assembleias', 'documentos', 'manutencao', 'equipamentos',
];

export function abasDoCelularSindico(): { barra: SindicoPortalTabId[]; mais: SindicoPortalTabId[] } {
    return dividirNaBarra(SINDICO_PORTAL_TAB_IDS, ORDEM_DO_CELULAR_SINDICO);
}
