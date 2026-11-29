// @vitest-environment jsdom
/**
 * Portal do Investidor, 1º lote da "primeira impressão" (28/11/2026) — plano
 * docs/planos/2026-11-28-portal-investidor-captacao.md, itens 12, 13, 14 e 19:
 * - 19: seção sem conteúdo (riscos, comparáveis, due diligence, cenários) não aparece para o investidor; o gestor
 *   vê o aviso, para saber o que falta;
 * - 12: o motivo do "Tenho interesse" desligado está na tela, não só no `title` (no celular não há mouse);
 * - 13: sem "p.p. a.m.", "motor" nem "exposição máxima" do lado do investidor;
 * - 14: o comunicado do relatório mensal abre o relatório; antes mandava a uma "seção Documentos" que o investidor
 *   nem sempre tem no menu.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect } from 'vitest';

const abrir = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../../lib/storageAssinado', async (orig) => ({ ...(await orig<typeof import('../../lib/storageAssinado')>()), abrirDocumentoDoPortal: abrir }));
vi.mock('../../components/ImovibGraficosParaPdf', () => ({ gerarRelatorioCompleto: vi.fn() }));
vi.mock('../../services/investorPortalTokenService', () => ({
    investorPortalTokenService: { submitInterestByToken: vi.fn(), acknowledgeByToken: vi.fn() },
    RespostaRecusadaError: class extends Error {},
}));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;

import ListasDaVersao from '../../components/investor/portal/ListasDaVersao';
import ImovibPainelDoInvestidor from '../../components/investor/portal/ImovibPainelDoInvestidor';
import PortalOpportunities from '../../components/investor/portal/PortalOpportunities';
import PortalAnnouncements from '../../components/investor/portal/PortalAnnouncements';
import { dadosDoTornado } from '../../utils/imovibGraficos';
import { UNIDADE_DA_VARIAVEL_POR_EXTENSO } from '../../utils/imovibVariacoes';
import { comunicadoDoRelatorioMensal, corpoDoComunicado, relatorioDoComunicado } from '../../utils/relatorioMensalDoInvestidor';
import type { VersaoPublicada } from '../../utils/imovibVersoes';
import { baseStudy } from '../fixtures/imovibEstudos';

const semNada = { relatorio: { riscos: [], comparaveis: [], dueDiligence: [] } } as never;
const versao = (cenarios: unknown[] = []): VersaoPublicada => ({
    study: baseStudy() as never,
    cenarios: cenarios as never,
    relatorio: {},
    versao: { id: 'v1', label: 'Comitê de novembro', created_at: '2026-11-15T13:40:00Z' },
    organizacao: { name: 'Alpa', logo_url: null },
});

describe('item 19: seção vazia não aparece para o investidor', () => {
    it('investidor: sem riscos, comparáveis nem due diligence, nada de "O estudo não registrou"', () => {
        const { container } = render(<ListasDaVersao versaoPublicada={semNada} />);
        expect(container.textContent).toBe('');
    });

    it('gestor: vê o aviso de cada seção vazia, dizendo que o investidor não a vê', () => {
        render(<ListasDaVersao versaoPublicada={semNada} vazioVisivel />);
        expect(screen.getByText(/O estudo não registrou riscos nesta versão\. O investidor não vê esta seção/)).toBeTruthy();
        expect(screen.getByText(/não registrou comparáveis/)).toBeTruthy();
    });

    it('com riscos, só a seção de riscos aparece para o investidor', () => {
        const comRisco = { relatorio: { riscos: [{ id: 'r1', category: 'mercado', description: 'Vendas lentas', probability: 2, impact: 3, mitigation: 'Permuta', status: 'aberto' }] } } as never;
        render(<ListasDaVersao versaoPublicada={comRisco} />);
        expect(screen.getByRole('region', { name: 'Riscos' })).toBeTruthy();
        expect(screen.queryByRole('region', { name: 'Mercado: empreendimentos comparáveis' })).toBeNull();
        expect(screen.queryByText(/não registrou/)).toBeNull();
    });

    it('sem cenário salvo, o cartão Cenários some para o investidor e fica para o gestor', () => {
        const v = versao();
        const { unmount } = render(<ImovibPainelDoInvestidor versaoPublicada={v} study={v.study} cenarios={[]} accent="portal" vazioVisivel={false} />);
        expect(screen.queryByText('Cenários')).toBeNull();
        expect(screen.queryByText('Nenhum cenário salvo nesta versão')).toBeNull();
        unmount();
        render(<ImovibPainelDoInvestidor versaoPublicada={v} study={v.study} cenarios={[]} accent="portal" vazioVisivel />);
        expect(screen.getByText('Nenhum cenário salvo nesta versão')).toBeTruthy();
    });
});

describe('item 13: sem jargão do lado do investidor', () => {
    it('painel do link: "Capital máximo aplicado", sem "motor" nem "congelada"', () => {
        const v = versao();
        const { container } = render(<ImovibPainelDoInvestidor versaoPublicada={v} study={v.study} cenarios={[]} accent="portal" />);
        expect(screen.getByText('Capital máximo aplicado')).toBeTruthy();
        expect(screen.getByText('Versão Comitê de novembro · números fechados em 15/11/2026')).toBeTruthy();
        expect(container.textContent).not.toMatch(/motor|congelad|Exposição máxima/);
    });

    it('painel do gestor continua no vocabulário do Imovib', () => {
        const v = versao();
        render(<ImovibPainelDoInvestidor versaoPublicada={v} study={v.study} cenarios={[]} />);
        expect(screen.getByText('Exposição máxima')).toBeTruthy();
        expect(screen.getByText('Versão Comitê de novembro · congelada em 15/11/2026')).toBeTruthy();
    });

    it('sensibilidade: "ponto % ao mês" no lugar de "p.p. a.m."', () => {
        const barras = [{ variavel: 'indice_obra', rotulo: 'Índice da obra', base: 100, acima: 80, abaixo: 120, pior: 80, melhor: 120 }] as never;
        const choques = { preco: 10, custo_obra: 10, terreno: 10, velocidade_vendas: 6, prazo_obra: 6, juros_financiamento: 1, indice_obra: 0.1, distrato: 5 };
        expect(dadosDoTornado(barras, 'vpl', choques)[0].nome).toContain('p.p. a.m.');
        const [b] = dadosDoTornado(barras, 'vpl', choques, UNIDADE_DA_VARIAVEL_POR_EXTENSO);
        expect(b.nome).toBe('Índice da obra ±0,1 ponto % ao mês');
        expect(b.rotuloCima).not.toMatch(/p\.p\./);
    });
});

describe('item 12: o motivo do botão desligado está na tela', () => {
    it('sem valor: "Informe quanto você pretende investir." em texto, com o botão desligado', async () => {
        const user = userEvent.setup();
        const op = { id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'estudo', is_published: true } as never;
        render(<PortalOpportunities opportunities={[op]} portalToken="tok" />);
        await user.click(screen.getByText('Garden 01'));
        const detalhe = screen.getByRole('region', { name: 'Detalhes de Garden 01' });
        expect(within(detalhe).getByText('Informe quanto você pretende investir.').tagName).toBe('P');
        expect((within(detalhe).getByRole('button', { name: /Tenho interesse/ }) as HTMLButtonElement).disabled).toBe(true);
    });
});

describe('item 14: o comunicado do relatório mensal abre o relatório', () => {
    const relatorio = { name: 'Relatório Mensal — 10/2026', organization_id: 'alpa', url: 'documents/r.pdf', category: 'relatorio' };
    const antigo = {
        id: 'a1', organization_id: 'alpa', type: 'comunicado', published_at: '2026-11-01',
        title: 'Relatório Mensal — 10/2026 disponível',
        body: 'O seu relatório de evolução física e financeira referente a 10/2026 está disponível na seção Documentos do seu portal.',
    };

    it('o texto novo não fala de seção nenhuma', () => {
        const c = comunicadoDoRelatorioMensal('11/2026');
        expect(c.title).toBe('Relatório Mensal — 11/2026 disponível');
        expect(c.body).not.toMatch(/seção Documentos/);
        expect(c.body).toMatch(/Abrir relatório/);
    });

    it('acha o relatório pelo nome e pela organização; de outra org, ou sem arquivo, não', () => {
        expect(relatorioDoComunicado(antigo, [relatorio])).toBe(relatorio);
        expect(relatorioDoComunicado(antigo, [{ ...relatorio, organization_id: 'outra' }])).toBeNull();
        expect(relatorioDoComunicado(antigo, [{ ...relatorio, url: null }])).toBeNull();
        expect(relatorioDoComunicado({ ...antigo, title: 'Assembleia' }, [relatorio])).toBeNull();
    });

    it('comunicado antigo com relatório: botão "Abrir relatório" e o texto deixa de apontar para a seção', async () => {
        const user = userEvent.setup();
        render(<PortalAnnouncements announcements={[antigo]} reports={[relatorio]} portalToken="tok" onAcknowledged={() => {}} />);
        expect(screen.queryByText(/seção Documentos/)).toBeNull();
        await user.click(screen.getByRole('button', { name: /Abrir relatório/ }));
        expect(abrir).toHaveBeenCalledWith({ portal: 'investidor', token: 'tok', referencia: 'documents/r.pdf' });
    });

    it('sem relatório do investidor naquele mês: sem botão e o texto fica como veio', () => {
        render(<PortalAnnouncements announcements={[antigo]} reports={[]} portalToken="tok" onAcknowledged={() => {}} />);
        expect(screen.queryByRole('button', { name: /Abrir relatório/ })).toBeNull();
        expect(corpoDoComunicado(antigo.body, false)).toBe(antigo.body);
    });
});

describe('item 16: de quando são os números do Acompanhamento', () => {
    it('"2026-11" vira "11/2026"; o que não for mês, nada', async () => {
        const { mesDoMovimento } = await import('../../utils/acompanhamentoDoInvestidor');
        expect(mesDoMovimento('2026-11')).toBe('11/2026');
        expect(mesDoMovimento(null)).toBeNull();
        expect(mesDoMovimento(undefined)).toBeNull();
        expect(mesDoMovimento('ontem')).toBeNull();
    });
});

describe('item 18: margem de segurança da sensibilidade', () => {
    // Barras congeladas da versão do Garden 01 (16/11/2026), choque de 10% no preço e no custo da obra.
    const barras = [
        { variavel: 'preco', rotulo: 'Preço', base: 706_968, acima: 1_550_971, abaixo: -137_034, pior: -137_034, melhor: 1_550_971, perdeAMetrica: false },
        { variavel: 'custo_obra', rotulo: 'Custo da obra', base: 706_968, acima: 266_663, abaixo: 1_147_274, pior: 266_663, melhor: 1_147_274, perdeAMetrica: false },
    ] as never;
    const choques = { preco: 10, custo_obra: 10, terreno: 10, velocidade_vendas: 6, prazo_obra: 3, juros_financiamento: 2, indice_obra: 0.2, distrato: 5 };

    it('preço: zera dentro do choque, por interpolação (cerca de 8,4%); custo: aguenta os 10%', async () => {
        const { margemDeSeguranca } = await import('../../utils/imovibSensibilidade');
        const { fraseDaMargem } = await import('../../components/investor/portal/ImovibPainelDoInvestidor');
        const p = margemDeSeguranca(barras, choques, 'preco');
        expect(p).toMatchObject({ situacao: 'zera', sentido: 'cai' });
        expect((p as { pct: number }).pct).toBeCloseTo(8.376, 2);
        expect(fraseDaMargem(p)).toBe('O preço de venda pode cair cerca de 8,4% antes de o projeto render menos que a taxa mínima.');
        const c = margemDeSeguranca(barras, choques, 'custo_obra');
        expect(c).toMatchObject({ situacao: 'aguenta', sentido: 'sobe' });
        expect(fraseDaMargem(c)).toBe('Mesmo com o custo da obra 10% maior, o projeto ainda rende acima da taxa mínima.');
    });

    it('VPL da base já negativo: nenhuma frase de margem', async () => {
        const { margemDeSeguranca } = await import('../../utils/imovibSensibilidade');
        const { fraseDaMargem } = await import('../../components/investor/portal/ImovibPainelDoInvestidor');
        const ruim = [{ variavel: 'preco', rotulo: 'Preço', base: -5, acima: 10, abaixo: -20, pior: -20, melhor: 10, perdeAMetrica: false }] as never;
        expect(fraseDaMargem(margemDeSeguranca(ruim, choques, 'preco'))).toBeNull();
    });
});
