// @vitest-environment jsdom
/**
 * Itens 17 e 25 do plano docs/planos/2026-11-28-portal-investidor-captacao.md (decisões do usuário em 29/11/2026).
 * - 25: "título em Oportunidades é nome interno; título do empreendimento vem do Empreendimento ("Garden Cambuhy").
 *   Deve mostrar automaticamente." → o investidor lê o nome do empreendimento, sem o código ("011 - ").
 * - 17: aviso de risco no topo da apresentação e na capa do PDF do investidor (o PDF interno não leva).
 */
import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('html2canvas', () => ({ default: async () => { throw new Error('sem captura no jsdom'); } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import ApresentacaoDaOportunidade from '../../components/investor/ApresentacaoDaOportunidade';
import { gerarRelatorioCompleto } from '../../components/ImovibGraficosParaPdf';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import { nomeParaOInvestidor } from '../../utils/nomeParaOInvestidor';
import { AVISO_DE_RISCO } from '../../constants/avisoDeRisco';
import { calculoDaVersao } from '../../utils/imovibCalculoDaVersao';
import { congeladoDaVersao } from '../../utils/imovibVersoes';
import { baseStudy } from '../fixtures/imovibEstudos';

const garden = (local: Record<string, unknown> | null) => naVitrine({
    id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'viabilidade', opportunity_type: 'incorporacao', is_published: true,
    indicadores_da_versao: { vgv: 11_648_000, lucroLiquido: 2_377_356.9, exposicaoMaxima: 6_059_583.32, semExposicao: false, tma: 12, vpl: 706_968, tirAnual: 19 },
    resultados_da_versao: { duracao: 36 },
    local, thumbnail_url: 'https://midia/capa.jpg',
} as never);
const versao = { id: 'v1', label: 'Comitê', created_at: '2026-11-15T13:40:00Z' };
const dados = () => ({ study: baseStudy() as never, comparaveis: [], riscos: [], cenarios: [], dueDiligence: [], socios: [], hoje: '2026-11-15' });

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('item 25 › nome que o investidor lê', () => {
    it('o do empreendimento, sem o código interno na frente', () => {
        expect(nomeParaOInvestidor({ title: 'Garden 01', local: { cidade: null, uf: null, obra_id: null, empreendimento_nome: '011 - Garden Cambuhy', empreendimento_codigo: '011' } })).toBe('Garden Cambuhy');
    });
    it('nome sem o código na frente fica como está; sem código, também', () => {
        expect(nomeParaOInvestidor({ title: 'X', local: { cidade: null, uf: null, obra_id: null, empreendimento_nome: 'Garden Cambuhy', empreendimento_codigo: '011' } })).toBe('Garden Cambuhy');
        expect(nomeParaOInvestidor({ title: 'X', local: { cidade: null, uf: null, obra_id: null, empreendimento_nome: '011 - Garden', empreendimento_codigo: null } })).toBe('011 - Garden');
    });
    it('sem empreendimento ligado (ou nome vazio), o título da oportunidade', () => {
        expect(nomeParaOInvestidor({ title: 'Garden 01', local: null })).toBe('Garden 01');
        expect(nomeParaOInvestidor({ title: 'Garden 01', local: { cidade: null, uf: null, obra_id: null, empreendimento_nome: '  ' } })).toBe('Garden 01');
    });
    it('a apresentação usa o nome do empreendimento', () => {
        render(<ApresentacaoDaOportunidade op={garden({ cidade: 'Cambuí', uf: 'MG', empreendimento_nome: '011 - Garden Cambuhy', empreendimento_codigo: '011' })} semSimulador />);
        expect(screen.getByRole('img', { name: 'Imagem de destaque de Garden Cambuhy' })).toBeTruthy();
    });
});

describe('item 17 › aviso de risco', () => {
    it('no topo da apresentação: a 1ª frase à vista e o resto em "Ler o aviso completo"', () => {
        render(<ApresentacaoDaOportunidade op={garden({ cidade: 'Cambuí', uf: 'MG' })} semSimulador />);
        const aviso = screen.getByRole('region', { name: 'Aviso de risco' });
        expect(within(aviso).getByText(AVISO_DE_RISCO.paragrafos[0])).toBeTruthy();
        fireEvent.click(within(aviso).getByText('Ler o aviso completo'));
        for (const p of AVISO_DE_RISCO.paragrafos.slice(1)) expect(within(aviso).getByText(p)).toBeTruthy();
        // Vem logo depois da capa, antes de qualquer outra seção.
        const regioes = screen.getAllByRole('region').map(r => r.getAttribute('aria-label'));
        expect(regioes.slice(0, 2)).toEqual(['Capa', 'Aviso de risco']);
    });

    it('o PDF do investidor leva o aviso na capa; o interno, não', async () => {
        const c = calculoDaVersao(dados(), versao);
        const doInvestidor = await gerarRelatorioCompleto(dados(), { edicao: 'investidor', versao, congelado: congeladoDaVersao(c, 'investidor') });
        expect(doInvestidor.output()).toContain('Aviso de risco');
        const interno = await gerarRelatorioCompleto(dados(), { versao, congelado: congeladoDaVersao(c, 'interna') });
        expect(interno.output()).not.toContain('Aviso de risco');
    });
});
