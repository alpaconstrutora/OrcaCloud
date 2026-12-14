// @vitest-environment jsdom
/**
 * Viabilidade da oportunidade do ponto de vista do investidor (avaliação de 30/11/2026): régua em cada indicador,
 * resumo da decisão no topo, riscos "Só uso interno" fora, evidências recolhidas, comparáveis sem coluna vazia,
 * a barra do repasse sem achatar a curva e o aviso ao publicar versão com VPL negativo.
 */
import React from 'react';
import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import ImovibPainelDoInvestidor, { fraseDaDecisao } from '../../components/investor/portal/ImovibPainelDoInvestidor';
import { reguaDosIndicadores } from '../../utils/imovibCalculoDaVersao';
import ListasDaVersao from '../../components/investor/portal/ListasDaVersao';
import { escalaPelaLinha } from '../../components/ImovibGraficos';
import { versaoPublicadaDoSnapshot, type VersaoPublicada } from '../../utils/imovibVersoes';
import { avisoDeRetornoAbaixoDaTaxa } from '../../utils/oportunidadeNumerosDaVersao';
import { secoesDoRelatorio } from '../../utils/imovibRelatorio';
import type { IndicadoresDoPainel } from '../../utils/imovibCalculoDaVersao';
import { baseStudy } from '../fixtures/imovibEstudos';

/** Os números da versão publicada do Garden em 30/11/2026. */
const garden: IndicadoresDoPainel = {
    tma: 12, vpl: -1533941.6, tirAnual: 1.67, margemLiquidaPct: 1.24, exposicaoMaxima: 13775469, mesDaExposicaoMaxima: 28,
    semExposicao: false, vgv: 25000000, lucroLiquido: 310903, payback: 'Mês 35', multiplo: 1.02,
};

const risco = (id: string, extra: Record<string, unknown> = {}) => ({
    id, study_id: 'e', category: 'mercado', description: `Risco ${id}`, probability: 3, impact: 3, status: 'aberto', mitigation: `Tratamento ${id}`, sort_order: 0, ...extra,
});

describe('régua dos indicadores e resumo', () => {
    it('Garden (VPL negativo): VPL diz quanto falta, TIR e margem abaixo, payback "mês X de Y"', () => {
        const r = reguaDosIndicadores(garden, 36);
        expect(r.vpl).toEqual({ tom: 'atencao', texto: 'quanto falta para render a taxa mínima de 12% a.a., em valor de hoje' });
        expect(r.tir).toEqual({ tom: 'atencao', texto: 'abaixo da taxa mínima de 12% a.a.' });
        expect(r.margem.texto).toBe('abaixo da faixa usual da incorporação (15% a 25% do VGV)');
        expect(r.payback).toBe('Mês 35 de 36');
    });

    it('projeto bom: acima da taxa e na faixa usual', () => {
        const r = reguaDosIndicadores({ ...garden, vpl: 900000, tirAnual: 22, margemLiquidaPct: 18 }, 40);
        expect(r.vpl.tom).toBe('bom');
        expect(r.vpl.texto).toMatch(/^quanto rende acima da taxa mínima/);
        expect(r.tir.texto).toBe('acima da taxa mínima de 12% a.a.');
        expect(r.margem.texto).toBe('na faixa usual da incorporação (15% a 25% do VGV)');
        expect(reguaDosIndicadores({ ...garden, margemLiquidaPct: 31 }, 40).margem.texto).toMatch(/^acima da faixa usual/);
    });

    it('a frase do resumo diz o retorno contra a taxa mínima, a margem e quando o capital volta', () => {
        expect(fraseDaDecisao(garden, 36)).toBe('Nesta versão do estudo, o projeto rende 1,67% a.a., abaixo da taxa mínima de 12% a.a., com margem líquida de 1,24% sobre o VGV e o capital investido volta no mês 35 de 36.');
        expect(fraseDaDecisao({ ...garden, tirAnual: null, vpl: -1 }, 36)).toMatch(/não volta ao positivo/);
    });

    it('sem TIR não é sempre ruim: sem exposição ou VPL positivo a qualquer taxa (auditoria de 03/12/2026)', () => {
        const semExposicao = { ...garden, tirAnual: null, vpl: 5_000_000, semExposicao: true };
        expect(fraseDaDecisao(semExposicao, 36)).toMatch(/caixa nunca fica negativo/);
        expect(reguaDosIndicadores(semExposicao, 36).tir).toEqual({ tom: 'bom', texto: 'o caixa nunca fica negativo: não há capital a remunerar' });
        const qualquerTaxa = { ...garden, tirAnual: null, vpl: 5_000_000, semExposicao: false };
        expect(fraseDaDecisao(qualquerTaxa, 36)).toMatch(/acima de qualquer taxa/);
        expect(reguaDosIndicadores(qualquerTaxa, 36).tir.tom).toBe('bom');
        expect(reguaDosIndicadores({ ...garden, tirAnual: null, vpl: -1, semExposicao: false }, 36).tir.texto).toBe('o caixa não volta ao positivo');
    });

    it('no portal: resumo no topo, "Simular meu aporte" só com o atalho, "E se…" no lugar de "Simulação"', () => {
        const study = baseStudy();
        const v: VersaoPublicada = { study: study as never, cenarios: [], relatorio: { riscos: [] }, versao: { id: 'v', label: 'V', created_at: '2026-11-30T12:00:00Z' }, organizacao: { name: null, logo_url: null }, calculo: null };
        const simular = vi.fn();
        const { rerender } = render(<ImovibPainelDoInvestidor versaoPublicada={v} study={study} cenarios={[]} accent="portal" semTitulo vazioVisivel={false} onSimularAporte={simular} />);
        const kpis = screen.getByRole('region', { name: 'Indicadores da versão' });
        expect(within(kpis).getByText(/^Nesta versão do estudo, o projeto rende/)).toBeTruthy();
        fireEvent.click(within(kpis).getByRole('button', { name: 'Simular meu aporte' }));
        expect(simular).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('region', { name: 'E se…' })).toBeTruthy();
        expect(screen.queryByRole('region', { name: 'Simulação' })).toBeNull();
        // Ordem: cronograma antes do caixa, caixa antes da sensibilidade.
        const titulos = screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent);
        expect(titulos.indexOf('Cronograma e vendas')).toBeLessThan(titulos.indexOf('Caixa do projeto'));
        expect(titulos.indexOf('Caixa do projeto')).toBeLessThan(titulos.indexOf('O que mais mexe no resultado'));
        rerender(<ImovibPainelDoInvestidor versaoPublicada={v} study={study} cenarios={[]} accent="portal" semTitulo vazioVisivel={false} />);
        expect(screen.queryByRole('button', { name: 'Simular meu aporte' })).toBeNull();
    });
});

describe('curva de caixa: a barra do repasse não achata as outras', () => {
    it('a escala segue a linha do acumulado e diz qual barra passou', () => {
        const dados = [
            { name: 'nov/26', net: -3224662, acc: -3224662 },
            { name: 'fev/29', net: -500000, acc: -13775469 },
            { name: 'mar/29', net: 12251860, acc: -1523609 },
            { name: 'abr/29', net: 1834513, acc: 310904 },
        ];
        const e = escalaPelaLinha(dados);
        expect(e.piso).toBe(-15000000);
        expect(e.teto).toBe(5000000);
        expect(e.cortados.map(c => c.name)).toEqual(['mar/29']);
    });
});

describe('risco "Só uso interno" não vai ao investidor', () => {
    const snapshot = { ...baseStudy(), relatorio: { riscos: [risco('negocio'), risco('pendencia', { so_interno: true })] } };

    it('a versão do investidor (prévia do gestor) tira os internos', () => {
        const vp = versaoPublicadaDoSnapshot(snapshot as never, { id: 'v', label: 'V', created_at: '2026-11-30T12:00:00Z' }, { name: null, logo_url: null });
        expect((vp.relatorio.riscos ?? []).map(r => r.id)).toEqual(['negocio']);
    });

    it('o relatório do investidor também; o interno mostra todos', () => {
        const d = { study: baseStudy(), comparaveis: [], riscos: snapshot.relatorio.riscos as never, cenarios: [], dueDiligence: [], socios: [], hoje: '2026-11-30' };
        const linhas = (edicao?: 'investidor') => secoesDoRelatorio(d as never, edicao ? { edicao } : {}).find(s => s.id === 'riscos')!.tabelas![0].linhas.length;
        expect(linhas('investidor')).toBe(1);
        expect(linhas()).toBe(2);
    });

    it('a função do portal filtra so_interno antes de recortar a lista', () => {
        const pasta = resolve(__dirname, '../../supabase/migrations');
        const arq = readdirSync(pasta)
            .filter(f => f.endsWith('.sql') && /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.fn_investor_portal_get_versao\(/i.test(readFileSync(`${pasta}/${f}`, 'utf-8')))
            .sort((a, b) => (a.match(/\d{14}/)?.[0] ?? '').localeCompare(b.match(/\d{14}/)?.[0] ?? ''))
            .pop()!;
        const sql = readFileSync(`${pasta}/${arq}`, 'utf-8').replace(/--.*$/gm, '');
        expect(sql).toMatch(/WHERE NOT COALESCE\(\(x ->> 'so_interno'\)::boolean, FALSE\)/);
    });
});

describe('riscos e evidências na tela', () => {
    const vp = {
        relatorio: {
            riscos: [risco('baixo', { probability: 1, impact: 2 }), risco('alto', { probability: 4, impact: 4, mitigation: 'Tabela revisada com o Comercial' })],
            comparaveis: [{ id: 'c1', study_id: 'e', name: 'Apto 2 quartos', price_sqm: 5925.93, sold_units: null, total_units: null, distance_km: null, appreciation_pct: null, launch_date: null }],
            dueDiligence: [
                { id: 'd1', item_key: 'a', label: 'Matrícula', status: 'ok', notes: null, sort_order: 0 },
                { id: 'd2', item_key: 'b', label: 'APP', status: 'nao_se_aplica', notes: null, sort_order: 1 },
            ],
        },
    } as unknown as VersaoPublicada;

    it('riscos do mais severo ao menos, com "Como é tratado"', () => {
        render(<ListasDaVersao versaoPublicada={vp} />);
        const itens = within(screen.getByRole('region', { name: 'Riscos' })).getAllByRole('listitem');
        expect(itens[0]).toHaveTextContent('Risco alto');
        expect(itens[0]).toHaveTextContent('Como é tratado: Tabela revisada com o Comercial');
        expect(itens[1]).toHaveTextContent('Risco baixo');
    });

    it('evidências recolhidas com o resumo; comparáveis só com as colunas preenchidas', () => {
        render(<ListasDaVersao versaoPublicada={vp} detalhamento={<p>detalhe</p>} />);
        expect(screen.getByText('Evidências do estudo')).toBeTruthy();
        expect(screen.getByText('1 comparável de mercado · due diligence: 2 de 2 itens conferidos · orçamento, fluxo anual e premissas')).toBeTruthy();
        const cabecalhos = within(screen.getByRole('region', { name: 'Mercado: empreendimentos comparáveis' })).getAllByRole('columnheader').map(th => th.textContent);
        expect(cabecalhos).toEqual(['Empreendimento', 'Preço/m²']);
    });
});

describe('leituras do Painel do mercado: ao investidor só as marcadas (F5, 14/12/2026)', () => {
    const leitura = (id: string, no_portal_investidor: boolean) => ({
        id, study_id: 'e', leitura: 'm2_por_bairro', titulo: `R$/m² por bairro ${id}`, criado_por: 'alguem@empresa', ordem: 0, created_at: '2026-12-14T12:00:00Z',
        recorte: { praca: { id: 'c1', nome: 'Cambuí' }, bairro: { id: 'b1', nome: 'Centro' }, tipo: 'Apartamento', padrao: 'Todos' },
        tabela: { colunas: ['Bairro', 'R$/m² mediano'], linhas: [['Centro', 'R$ 6.198']] }, nota: 'Medianas.', n_anuncios: 49, lida_em: '2026-12-14T12:00:00Z',
        no_portal_investidor,
    });
    const snapshot = { ...baseStudy(), relatorio: { leituras: [leitura('marcada', true), leitura('interna', false)] } };

    it('a versão do investidor (prévia do gestor) leva só as marcadas, sem quem gravou', () => {
        const vp = versaoPublicadaDoSnapshot(snapshot as never, { id: 'v', label: 'V', created_at: '2026-12-14T12:00:00Z' }, { name: null, logo_url: null });
        expect((vp.relatorio.leituras ?? []).map(l => l.id)).toEqual(['marcada']);
        expect('criado_por' in (vp.relatorio.leituras ?? [])[0]).toBe(false);
    });

    it('o relatório do investidor também; o interno mostra todas', () => {
        const d = { study: baseStudy(), comparaveis: [], riscos: [], cenarios: [], dueDiligence: [], socios: [], leituras: snapshot.relatorio.leituras as never, hoje: '2026-12-14' };
        const tabelas = (edicao?: 'investidor') => secoesDoRelatorio(d as never, edicao ? { edicao } : {}).find(s => s.id === 'mercado')!.tabelas!.map(t => t.titulo);
        expect(tabelas('investidor')).toEqual([expect.stringMatching(/^R\$\/m² por bairro marcada · /)]);
        expect(tabelas()).toHaveLength(2);
    });

    it('no portal: nas evidências, com recorte, data e a tabela congelada', async () => {
        const vp = { relatorio: { leituras: [leitura('marcada', true)] } } as unknown as VersaoPublicada;
        render(<ListasDaVersao versaoPublicada={vp} />);
        expect(screen.getByText('1 leitura do mercado')).toBeTruthy();
        const bloco = screen.getByRole('region', { name: 'Mercado: leituras dos anúncios da região' });
        expect(within(bloco).getByText(/Cambuí › Centro · Apartamento · todos os padrões · Ópura Market, lido em 14\/12\/2026 · 49 anúncios/)).toBeTruthy();
        expect(within(within(bloco).getByRole('table', { name: 'R$/m² por bairro marcada' })).getByText('R$ 6.198')).toBeTruthy();
    });

    it('gestor sem leitura marcada vê onde marcar; investidor não vê a seção', () => {
        const vazio = { relatorio: { leituras: [] } } as unknown as VersaoPublicada;
        const { unmount } = render(<ListasDaVersao versaoPublicada={vazio} vazioVisivel />);
        expect(screen.getByText(/Nenhuma leitura do Painel do mercado marcada "Mostrar ao investidor"/)).toBeTruthy();
        unmount();
        render(<ListasDaVersao versaoPublicada={vazio} />);
        expect(screen.queryByRole('region', { name: 'Mercado: leituras dos anúncios da região' })).toBeNull();
    });
});

describe('publicar com VPL negativo avisa', () => {
    it('texto do aviso só com VPL negativo', () => {
        expect(avisoDeRetornoAbaixoDaTaxa({ vpl: 100, tirAnual: 20 })).toBeNull();
        expect(avisoDeRetornoAbaixoDaTaxa(null)).toBeNull();
        expect(avisoDeRetornoAbaixoDaTaxa({ vpl: -1533942, tirAnual: 1.67 })?.replace(/\s/g, ' '))
            .toBe('Nesta versão o VPL é -R$ 1.533.942 e a TIR é 1,67% a.a.: o investidor verá um retorno abaixo da taxa mínima. Publicar mesmo assim?');
    });
});
