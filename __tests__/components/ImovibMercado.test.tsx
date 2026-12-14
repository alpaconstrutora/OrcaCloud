// @vitest-environment jsdom
/**
 * Premissas › Mercado (Fase 7 do plano docs/planos/2026-11-11-imovib-viabilidade-de-excelencia.md):
 * comparáveis (7.1), estudo de mercado de origem (7.2), origem da VSO (7.3) e só leitura.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({
    updateStudy: vi.fn(),
    listarComparaveis: vi.fn(),
    salvarComparavel: vi.fn(),
    excluirComparavel: vi.fn(),
    listarEmpreendimentosParaVincular: vi.fn(),
    listarDueDiligence: vi.fn(),
    listarLeituras: vi.fn(),
    salvarLeituras: vi.fn(),
    removerLeitura: vi.fn(),
    atualizarLeitura: vi.fn(),
    marcarLeituraParaInvestidor: vi.fn(),
}));
const market = vi.hoisted(() => ({
    getTerrainStudy: vi.fn(), listCities: vi.fn(), listListings: vi.fn(), listNeighborhoods: vi.fn(),
    getCityConfig: vi.fn(), listarSaidasDoAr: vi.fn(), listarHistoricoDePreco: vi.fn(),
}));
vi.mock('../../services/imovibService', () => ({ imovibService: svc }));
vi.mock('../../services/opuraMarketService', () => ({ opuraMarketService: market }));
vi.mock('../../services/empreendimentoService', () => ({ empreendimentoService: { listRegulatoryZonesByImovibStudy: vi.fn().mockResolvedValue([]), getById: vi.fn().mockResolvedValue(null) } }));
vi.mock('../../services/cubService', () => ({ cubDoPadrao: vi.fn().mockRejectedValue(new Error('sem CUB')) }));
vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn(), functions: { invoke: vi.fn() } } }));

import ImovibPremisesForm from '../../components/ImovibPremisesForm';
import { ConfirmProvider } from '../../components/ui/confirm';
import { ToastProvider } from '../../components/ui/toast';
import { ImovibEdicaoProvider } from '../../hooks/useImovibEdicao';
import { baseStudy } from '../fixtures/imovibEstudos';

const estudo = (over: Record<string, unknown> = {}) => ({ ...baseStudy(over), organization_id: 'org', version: '1.0', created_at: '', updated_at: '' });
const tela = async (over: Record<string, unknown> = {}, somenteLeitura = false) => {
    const user = userEvent.setup();
    render(
        <ToastProvider>
            <ConfirmProvider>
                <ImovibEdicaoProvider value={somenteLeitura ? { pode: false, motivo: 'Sem permissão' } : { pode: true, motivo: '' }}>
                    <ImovibPremisesForm study={estudo(over) as never} onDataChanged={vi.fn()} />
                </ImovibEdicaoProvider>
            </ConfirmProvider>
        </ToastProvider>,
    );
    await user.click(screen.getByRole('tab', { name: /1\. Mercado/ }));
    return user;
};
// 40 unidades de 70 m² a R$ 10.000/m²: o estudo vende a R$ 10.000/m².
const COMPARAVEIS = [
    { id: 'a', study_id: 'estudo-teste', name: 'Residencial A', total_units: 100, sold_units: 40, launch_date: '2026-03-15', price_sqm: 9_000 },
    { id: 'b', study_id: 'estudo-teste', name: 'Residencial B', total_units: 300, sold_units: 60, launch_date: '2026-03-15', price_sqm: 11_000 },
];

beforeEach(() => {
    for (const f of [...Object.values(svc), ...Object.values(market)]) f.mockReset();
    svc.updateStudy.mockResolvedValue({});
    svc.listarComparaveis.mockResolvedValue(COMPARAVEIS);
    svc.listarEmpreendimentosParaVincular.mockResolvedValue([]);
    svc.listarDueDiligence.mockResolvedValue([]);
    svc.listarLeituras.mockResolvedValue([]);
    svc.salvarLeituras.mockImplementation(async (_id: string, ls: Record<string, unknown>[]) => ls.map((l, i) => ({ ...l, id: `l${i}`, lida_em: '2026-12-14T12:00:00Z' })));
    market.listCities.mockResolvedValue([{ id: 'c1', name: 'Cambuí', state: 'MG' }]);
    market.listListings.mockResolvedValue(ANUNCIOS);
    market.listNeighborhoods.mockResolvedValue([{ id: 'b1', name: 'Centro', cityId: 'c1' }, { id: 'b2', name: 'Jardim', cityId: 'c1' }]);
    market.getCityConfig.mockResolvedValue(null);
    market.listarSaidasDoAr.mockResolvedValue([]);
    market.listarHistoricoDePreco.mockResolvedValue([]);
});

// Praça de Cambuí: Centro com 5 apartamentos a R$ 6.000/m² e 5 a R$ 9.000/m² (Luxo na régua padrão).
let seq = 0;
const anuncio = (o: Record<string, unknown>) => ({
    id: `a${++seq}`, cityId: 'c1', neighborhoodId: 'b1', source: 'Sul Minas', propertyType: 'Apartamento', areaPrivate: 100, areaTotal: 120,
    bedrooms: 3, price: 600_000, pricePerM2: 6_000, constructionStandard: null, listingStatus: 'active',
    capturedAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-12T00:00:00Z', createdAt: '2026-12-01T00:00:00Z', ...o,
});
const ANUNCIOS = [
    ...Array.from({ length: 5 }, () => anuncio({})),
    ...Array.from({ length: 5 }, () => anuncio({ pricePerM2: 9_000, price: 900_000 })),
];

describe('Premissas › Mercado', () => {
    it('7.1 — posição do preço e VSO média; "Usar na curva de vendas" preenche a VSO e grava com "Salvar Premissas"', async () => {
        const user = await tela();
        const secao = screen.getByRole('region', { name: 'Comparáveis' });
        expect(await within(secao).findByText('Residencial A')).toBeTruthy();
        // Média ponderada: (100 × 9.000 + 300 × 11.000) / 400 = 10.500; estudo a 10.000 → −4,8%.
        expect(within(secao).getByText('-4,8%')).toBeTruthy();
        const usar = within(secao).getByRole('button', { name: 'Usar a VSO dos comparáveis na curva de vendas' });
        // A curva do estudo é linear: o botão avisa que a VSO mensal só vale na curva VSO.
        expect(usar.getAttribute('title')).toMatch(/A curva atual é linear/);
        await user.click(usar);
        expect(screen.getByText(/Origem: média dos comparáveis/)).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'Salvar Premissas' }));
        const gravado = svc.updateStudy.mock.calls[0][1];
        expect(gravado.vso_regional_source).toBe('comparaveis');
        expect(gravado.vso_regional_percent).toBeGreaterThan(0);
        expect(gravado.sales_vso_percent).toBe(gravado.vso_regional_percent);
    });

    it('posição do preço: o limiar do alerta está dito na tela', async () => {
        await tela();
        expect(screen.getByText(/alerta acima de ±15%/)).toBeTruthy();
    });

    it('7.3 — digitar a VSO marca a origem como digitada', async () => {
        const user = await tela({ vso_regional_percent: 3, vso_regional_source: 'comparaveis' });
        expect(screen.getByText(/Origem: média dos comparáveis/)).toBeTruthy();
        await user.clear(screen.getByLabelText('VSO Histórica Região (%)'));
        await user.type(screen.getByLabelText('VSO Histórica Região (%)'), '4');
        expect(screen.getByText(/Origem: digitada/)).toBeTruthy();
    });

    it('7.1 — novo comparável pelo drawer: o botão diz o que falta; criar grava e entra na tabela', async () => {
        svc.salvarComparavel.mockImplementation(async (c: Record<string, unknown>) => ({ ...c, id: 'c' }));
        const user = await tela();
        await user.click(screen.getByRole('button', { name: 'Novo comparável' }));
        const criar = screen.getByRole('button', { name: 'Criar comparável' });
        expect(criar.getAttribute('title')).toBe('Dê o nome do empreendimento.');
        await user.type(screen.getByLabelText('Empreendimento'), 'Residencial C');
        await user.type(screen.getByLabelText('Unidades totais'), '50');
        await user.type(screen.getByLabelText('Unidades vendidas'), '60');
        expect(criar.getAttribute('title')).toBe('Vendidas não pode passar do total.');
        await user.clear(screen.getByLabelText('Unidades vendidas'));
        await user.type(screen.getByLabelText('Unidades vendidas'), '20.5');
        expect(criar.getAttribute('title')).toBe('Unidades são números inteiros.');
        await user.clear(screen.getByLabelText('Unidades vendidas'));
        await user.type(screen.getByLabelText('Unidades vendidas'), '20');
        await user.click(criar);
        expect(svc.salvarComparavel).toHaveBeenCalledWith(expect.objectContaining({ name: 'Residencial C', total_units: 50, sold_units: 20, study_id: 'estudo-teste' }));
        expect(await screen.findByText('Residencial C')).toBeTruthy();
    });

    it('7.2 — sem vínculo, o estado vazio; com vínculo, o estudo de mercado e a absorção como hipótese', async () => {
        await tela();
        expect(screen.getByText(/não nasceu de um estudo de terreno salvo/)).toBeTruthy();
    });

    it('7.2 — com vínculo: nome, preço médio do raio e a absorção do Market', async () => {
        market.getTerrainStudy.mockResolvedValue({
            id: 't1', name: 'Terreno da Av. Brasil', createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-05T15:00:00Z', analysisRadiusMeters: 1000,
            estimatedAbsorptionVelocity: 6.5,
            radiusStats: { pricePerM2Avg: 9_800, totalListings: 42, ticketAvg: 650_000, areaAvg: 66.3 },
        });
        await tela({ opura_terrain_study_id: 't1' });
        expect(await screen.findByText('Terreno da Av. Brasil')).toBeTruthy();
        expect(screen.getByText('42')).toBeTruthy();
        // Pendência da Fase 7: dizer QUE absorção é essa — a gravada no Market, com a data.
        expect(screen.getByText(/Absorção gravada no estudo de mercado em 05\/11\/2026 \(hipótese do Market\): 6,5% ao mês/)).toBeTruthy();
        expect(screen.getByText(/salve o estudo no Market/i)).toBeTruthy();
        expect(market.getTerrainStudy).toHaveBeenCalledWith('t1');
    });

    it('só leitura: "Novo comparável" e "Usar na curva de vendas" desligados com o motivo; nada grava', async () => {
        await tela({}, true);
        const novo = screen.getByRole('button', { name: 'Novo comparável' });
        expect(novo.hasAttribute('disabled')).toBe(true);
        expect(novo.getAttribute('title')).toBe('Sem permissão');
        expect(screen.getByRole('button', { name: 'Usar a VSO dos comparáveis na curva de vendas' }).getAttribute('title')).toBe('Sem permissão');
        expect(svc.updateStudy).not.toHaveBeenCalled();
    });

    describe('Painel do mercado (plano 2026-12-14)', () => {
        const comLugar = { market_city_id: 'c1', market_neighborhood_id: 'b1' };

        it('sem Empreendimento: a praça e o bairro escolhidos no estudo; a posição do preço na régua e a concorrência', async () => {
            await tela(comLugar);
            const card = screen.getByRole('region', { name: 'Leitura do bairro (Ópura Market)' });
            expect(await within(card).findByText('R$ 10.000/m²', {}, { timeout: 3000 })).toBeTruthy();
            expect(within(card).getByText(/faixa Luxo/)).toBeTruthy();
            // Mediana do Centro: (6.000 + 9.000) / 2 = 7.500 → estudo +33,3%.
            expect(within(card).getByText(/estudo \+33,3%/)).toBeTruthy();
            expect(within(card).getByText('5 no bairro')).toBeTruthy();
            expect(within(card).getByText(/escolha a praça e o bairro do Market/)).toBeTruthy();
        });

        it('"Registrar leitura" grava a posição de hoje e a lista aparece acima dos comparáveis', async () => {
            const user = await tela(comLugar);
            const card = screen.getByRole('region', { name: 'Leitura do bairro (Ópura Market)' });
            await within(card).findByText(/faixa Luxo/, {}, { timeout: 3000 });
            await user.click(within(card).getByRole('button', { name: 'Registrar leitura' }));
            expect(svc.salvarLeituras).toHaveBeenCalledWith('estudo-teste', [expect.objectContaining({ leitura: 'posicao_do_estudo', titulo: 'Posição do preço do estudo' })], null);
            const secao = await screen.findByRole('button', { name: /Leituras do Painel do mercado/ });
            const comparaveis = screen.getByRole('region', { name: 'Comparáveis' });
            expect(secao.compareDocumentPosition(comparaveis) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });

        it('"Importar do Painel do mercado": marca o card, vê a prévia e grava a leitura congelada', async () => {
            const user = await tela(comLugar);
            const card = screen.getByRole('region', { name: 'Leitura do bairro (Ópura Market)' });
            await within(card).findByText(/faixa Luxo/, {}, { timeout: 3000 });
            await user.click(within(card).getByRole('button', { name: 'Importar do Painel do mercado' }));
            const importar = screen.getByRole('button', { name: /Importar leituras/ });
            expect(importar.closest('span')?.getAttribute('title')).toBe('Marque ao menos uma leitura disponível neste recorte.');
            await user.click(screen.getByRole('checkbox', { name: 'Importar Produto típico' }));
            await user.click(screen.getAllByRole('button', { name: 'Ver prévia' })[0]);
            expect(screen.getByRole('table', { name: 'Prévia: Indicadores do mercado' })).toBeTruthy();
            await user.click(screen.getByRole('button', { name: /Importar 1 leitura/ }));
            expect(svc.salvarLeituras).toHaveBeenCalledWith('estudo-teste', [expect.objectContaining({
                leitura: 'produto_tipico', n_anuncios: 10,
                recorte: expect.objectContaining({ praca: { id: 'c1', nome: 'Cambuí' }, bairro: { id: 'b1', nome: 'Centro' }, tipo: 'Apartamento' }),
            })], null);
        });

        it('leituras gravadas: título, recorte, data e a tabela', async () => {
            svc.listarLeituras.mockResolvedValue([{
                id: 'l1', study_id: 'estudo-teste', leitura: 'm2_por_bairro', titulo: 'R$/m² por bairro',
                recorte: { praca: { id: 'c1', nome: 'Cambuí' }, bairro: null, tipo: 'Apartamento', padrao: 'Todos' },
                tabela: { colunas: ['Bairro', 'R$/m² mediano'], linhas: [['Centro', 'R$ 7.500']] }, nota: null,
                n_anuncios: 10, lida_em: '2026-12-14T12:00:00Z', criado_por: null, ordem: 0, created_at: '2026-12-14T12:00:00Z',
            }]);
            const user = await tela(comLugar);
            await user.click(await screen.findByRole('button', { name: /Leituras do Painel do mercado · 1 leitura gravada/ }, { timeout: 3000 }));
            expect(screen.getByText(/Cambuí \(cidade toda\) · Apartamento · todos os padrões · lida em 14\/12\/2026 · 10 anúncios/)).toBeTruthy();
            expect(screen.getByRole('table', { name: 'R$/m² por bairro' })).toBeTruthy();
        });

        it('"Atualizar leituras" (F4): refaz com o recorte gravado; recorte que sumiu fica como estava, com o motivo', async () => {
            const gravada = (id: string, recorte: Record<string, unknown>) => ({
                id, study_id: 'estudo-teste', leitura: 'm2_por_bairro', titulo: `R$/m² por bairro ${id}`, recorte,
                tabela: { colunas: ['Bairro', 'R$/m² mediano'], linhas: [['Centro', 'R$ 5.000']] }, nota: null,
                n_anuncios: 3, lida_em: '2026-12-01T12:00:00Z', criado_por: null, ordem: 0, created_at: '2026-12-01T12:00:00Z',
            });
            svc.listarLeituras.mockResolvedValue([
                gravada('l1', { praca: { id: 'c1', nome: 'Cambuí' }, bairro: null, tipo: 'Apartamento', padrao: 'Todos' }),
                gravada('l2', { praca: { id: 'c1', nome: 'Cambuí' }, bairro: { id: 'b9', nome: 'Vila Apagada' }, tipo: 'Apartamento', padrao: 'Todos' }),
            ]);
            svc.atualizarLeitura.mockImplementation(async (id: string, l: Record<string, unknown>) => ({ ...gravada(id, {}), ...l, lida_em: '2026-12-14T15:00:00Z' }));
            const user = await tela(comLugar);
            const secao = await screen.findByRole('button', { name: /Leituras do Painel do mercado · 2 leituras gravadas/ }, { timeout: 3000 });
            // A seção lembra se ficou aberta (localStorage): o teste anterior pode tê-la deixado aberta.
            if (secao.getAttribute('aria-expanded') !== 'true') await user.click(secao);
            await user.click(screen.getByRole('button', { name: 'Atualizar leituras' }));
            const aviso = (await screen.findByText(/continua com a data antiga/)).closest('[role="status"]')!;
            expect(aviso.textContent).toContain('1 leitura não foi atualizada e continua com a data antiga');
            expect(aviso.textContent).toContain('R$/m² por bairro l2: O bairro Vila Apagada não existe mais no Market.');
            expect(svc.atualizarLeitura).toHaveBeenCalledTimes(1);
            expect(svc.atualizarLeitura).toHaveBeenCalledWith('l1', expect.objectContaining({
                leitura: 'm2_por_bairro', n_anuncios: 10, tabela: expect.objectContaining({ linhas: [['Centro', expect.stringMatching(/7\.500/), expect.any(String), '10']] }),
            }));
            expect(await screen.findByText(/atualizada em 14\/12\/2026 \(gravada em 01\/12\/2026\) · 10 anúncios/)).toBeTruthy();
            expect(screen.getByText(/Vila Apagada · Apartamento · todos os padrões · lida em 01\/12\/2026 · 3 anúncios/)).toBeTruthy();
        });

        it('"Mostrar ao investidor" (F5): desligada por padrão; marcar grava e o resumo conta', async () => {
            const gravada = {
                id: 'l1', study_id: 'estudo-teste', leitura: 'm2_por_bairro', titulo: 'R$/m² por bairro',
                recorte: { praca: { id: 'c1', nome: 'Cambuí' }, bairro: null, tipo: 'Apartamento', padrao: 'Todos' },
                tabela: { colunas: ['Bairro', 'R$/m² mediano'], linhas: [['Centro', 'R$ 7.500']] }, nota: null,
                n_anuncios: 10, lida_em: '2026-12-14T12:00:00Z', criado_por: null, ordem: 0, created_at: '2026-12-14T12:00:00Z', no_portal_investidor: false,
            };
            svc.listarLeituras.mockResolvedValue([gravada]);
            svc.marcarLeituraParaInvestidor.mockResolvedValue(undefined);
            const user = await tela(comLugar);
            const secao = await screen.findByRole('button', { name: /nenhuma ao investidor/ }, { timeout: 3000 });
            if (secao.getAttribute('aria-expanded') !== 'true') await user.click(secao);
            const caixa = screen.getByRole('checkbox', { name: 'Mostrar ao investidor: R$/m² por bairro' }) as HTMLInputElement;
            expect(caixa.checked).toBe(false);
            await user.click(caixa);
            expect(svc.marcarLeituraParaInvestidor).toHaveBeenCalledWith('l1', true);
            expect(caixa.checked).toBe(true);
            expect(await screen.findByRole('button', { name: /1 ao investidor/ })).toBeTruthy();
        });

        it('"Mostrar ao investidor" sem permissão: desligada com o motivo', async () => {
            svc.listarLeituras.mockResolvedValue([{
                id: 'l1', study_id: 'estudo-teste', leitura: 'm2_por_bairro', titulo: 'R$/m² por bairro',
                recorte: { praca: { id: 'c1', nome: 'Cambuí' }, bairro: null, tipo: 'Apartamento', padrao: 'Todos' },
                tabela: { colunas: ['Bairro'], linhas: [['Centro']] }, nota: null,
                n_anuncios: 10, lida_em: '2026-12-14T12:00:00Z', criado_por: null, ordem: 0, created_at: '2026-12-14T12:00:00Z', no_portal_investidor: true,
            }]);
            const user = await tela(comLugar, true);
            const secao = await screen.findByRole('button', { name: /1 ao investidor/ }, { timeout: 3000 });
            if (secao.getAttribute('aria-expanded') !== 'true') await user.click(secao);
            const caixa = screen.getByRole('checkbox', { name: 'Mostrar ao investidor: R$/m² por bairro' }) as HTMLInputElement;
            expect(caixa.disabled).toBe(true);
            expect(caixa.checked).toBe(true);
            expect(caixa.closest('label')?.getAttribute('title')).toBe('Sem permissão');
        });

        it('só leitura: registrar e importar desligados com o motivo', async () => {
            await tela(comLugar, true);
            const card = screen.getByRole('region', { name: 'Leitura do bairro (Ópura Market)' });
            await within(card).findByText(/faixa Luxo/, {}, { timeout: 3000 });
            for (const nome of ['Registrar leitura', 'Importar do Painel do mercado']) {
                const b = within(card).getByRole('button', { name: nome });
                expect(b.hasAttribute('disabled')).toBe(true);
                expect(b.closest('span')?.getAttribute('title')).toBe('Sem permissão');
            }
        });
    });
});
