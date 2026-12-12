import { describe, it, expect } from 'vitest';
import {
    SINDICO_FINANCEIRO_SUBABA_IDS, SINDICO_FINANCEIRO_SUBABA_LABELS, SINDICO_PORTAL_TAB_IDS, SINDICO_PORTAL_TAB_LABELS,
    resolverAbaDoSindico, resolverSubAbaDoFinanceiro, ORDEM_DO_CELULAR_SINDICO, abasDoCelularSindico,
} from '../utils/sindicoPortalTabs';

describe('sindicoPortalTabs', () => {
    it('toda aba tem rótulo', () => {
        expect(Object.keys(SINDICO_PORTAL_TAB_LABELS).sort()).toEqual([...SINDICO_PORTAL_TAB_IDS].sort());
    });
    it('aba salva inexistente cai na primeira', () => {
        expect(resolverAbaDoSindico('financeiro')).toBe('financeiro');
        expect(resolverAbaDoSindico('nao-existe')).toBe('visao');
        expect(resolverAbaDoSindico(null)).toBe('visao');
    });
    it('a aba do caixa se chama Financeiro (24/10/2026), não mais Prestação de contas', () => {
        expect(SINDICO_PORTAL_TAB_LABELS.financeiro).toBe('Financeiro');
    });
    it('sub-abas do Financeiro: toda uma tem rótulo; salva inexistente cai no resumo', () => {
        expect(Object.keys(SINDICO_FINANCEIRO_SUBABA_LABELS).sort()).toEqual([...SINDICO_FINANCEIRO_SUBABA_IDS].sort());
        expect(SINDICO_FINANCEIRO_SUBABA_LABELS.prestacao).toBe('Prestação de contas');
        expect(resolverSubAbaDoFinanceiro('pagar')).toBe('pagar');
        expect(resolverSubAbaDoFinanceiro('x')).toBe('resumo');
        expect(resolverSubAbaDoFinanceiro(undefined)).toBe('resumo');
    });
    // Plano 2026-11-29-portal-sindico-celular, F1 (decisão do usuário de 29/11).
    it('celular: Visão geral, Financeiro, Chamados e Avisos na barra; o resto no "Mais"', () => {
        const { barra, mais } = abasDoCelularSindico();
        expect(barra).toEqual(['visao', 'financeiro', 'chamados', 'avisos']);
        expect(mais).toEqual(['unidades', 'assembleias', 'documentos', 'manutencao', 'equipamentos']);
    });
    it('celular: toda aba do portal aparece uma vez — nenhuma some no celular', () => {
        const { barra, mais } = abasDoCelularSindico();
        expect([...barra, ...mais].sort()).toEqual([...SINDICO_PORTAL_TAB_IDS].sort());
        expect([...ORDEM_DO_CELULAR_SINDICO].sort()).toEqual([...SINDICO_PORTAL_TAB_IDS].sort());
    });
});
