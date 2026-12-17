// @vitest-environment jsdom
/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md, Task 3): as seções da página a
 * partir do que a RPC entrega — abertura, frases, local, números com a régua, cronograma e riscos.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('leaflet', () => ({ default: {} }));
vi.mock('../../components/paginaDeVenda/FachadaQueAcende', () => ({
    default: (p: { nomeDoEmpreendimento: string; unidades: unknown[]; pagina: { paradas: string[] } }) => (
        <section aria-label="Página de venda">{p.nomeDoEmpreendimento} · {p.unidades.length} unidades · {p.pagina.paradas.length} paradas</section>
    ),
}));

import LandingDaOportunidade from '../../components/landing/LandingDaOportunidade';
import type { DadosDaLanding } from '../../services/landingDaOportunidadeService';
import { paginaDeVendaPublicaBruta } from '../fixtures/paginaDeVendaPublica';

type Ativa = Extract<DadosDaLanding, { estado: 'ativa' }>;

let reduzMovimento = false;
beforeEach(() => {
    reduzMovimento = false;
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
        matches: q.includes('prefers-reduced-motion') ? reduzMovimento : false,
        media: q, onchange: null,
        addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
        constructor(private cb: IntersectionObserverCallback) {}
        observe(el: Element) { this.cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
        unobserve() {}
        disconnect() {}
    };
});
afterEach(() => { document.head.querySelectorAll('meta[name="robots"]').forEach(m => m.remove()); });

const curvaS = Array.from({ length: 60 }, (_, i) => ({ name: `Mês ${i + 1}` }));

function dados(over: Partial<Ativa> = {}, local: Record<string, unknown> | null = { cidade: 'Campinas', uf: 'SP', endereco: 'Rua das Flores, 100', bairro: 'Cambuí' }): Ativa {
    return {
        estado: 'ativa',
        oportunidade: {
            id: 'o1', title: 'Garden Cambuhy', subtitle: 'S', opportunity_type: 'incorporacao',
            capa_midias: [{ url: 'https://x/render.jpg', tipo: 'IMAGEM', segundos: null }],
            local: local as never,
            landing: { frases: ['Idealizamos o morar.', 'Construímos o legado.'] },
        },
        versao: {
            relatorio: {
                riscos: [
                    { id: 'r1', category: 'mercado', description: 'Velocidade de vendas', probability: 2, impact: 2, mitigation: 'Tabela flexível', status: 'aberto' },
                    { id: 'r2', category: 'prazo', description: 'Atraso na aprovação', probability: 4, impact: 5, mitigation: 'Protocolo antecipado', status: 'aberto' },
                ] as never,
            },
            versao: { label: 'V1' },
            calculo: {
                indicadores: { tma: 12, vpl: 4883252, tirAnual: 22, margemLiquidaPct: 18, semExposicao: false, vgv: 60000000, lucroLiquido: 10800000, payback: 'Mês 29' },
                graficos: {
                    curvaS,
                    marcos: [
                        { id: 'lancamento', rotulo: 'Lançamento', mes: 6, data: '2027-06' },
                        { id: 'aquisicao', rotulo: 'Aquisição do terreno', mes: 1, data: '2027-01' },
                        { id: 'aprovacao', rotulo: 'Aprovação do projeto', mes: null, data: null },
                        { id: 'entrega', rotulo: 'Entrega', mes: 48, data: null },
                    ] as never,
                },
            },
        },
        destinatario: { nome: 'Ana', telefone: null },
        ...over,
    };
}

const montar = (d: Ativa) => render(<LandingDaOportunidade dados={d} rodape={<div>rodapé</div>} />);

describe('LandingDaOportunidade', () => {
    it('abre com o nome, o tipo e a cidade', () => {
        montar(dados());
        const abertura = screen.getByRole('region', { name: 'Abertura' });
        expect(within(abertura).getByRole('heading', { level: 1 }).textContent).toBe('Garden Cambuhy');
        expect(abertura.textContent).toContain('Campinas, SP');
        expect(abertura.textContent).toContain('Incorporação');
        expect(screen.getByText('rodapé')).toBeTruthy();
    });

    it('capa em vídeo abre como vídeo', () => {
        const d = dados();
        d.oportunidade = { ...d.oportunidade, capa_midias: [{ url: 'https://x/voo.mp4', tipo: 'VIDEO', segundos: null }] };
        montar(d);
        expect(document.querySelector('[data-testid="midia-da-abertura"]')?.tagName).toBe('VIDEO');
    });

    it('mostra as frases do gestor', () => {
        montar(dados());
        expect(screen.getByText('Idealizamos o morar.')).toBeTruthy();
        expect(screen.getByText('Construímos o legado.')).toBeTruthy();
    });

    it('números com a régua do portal', () => {
        montar(dados());
        const n = screen.getByRole('region', { name: 'Os números' });
        expect(n.textContent).toContain('acima da taxa mínima de 12% a.a.');
        expect(n.textContent).toContain('Mês 29 de 60');
        expect(n.textContent).toContain('na faixa usual da incorporação');
    });

    it('cronograma em ordem de mês, só marcos com mês', () => {
        montar(dados());
        const c = screen.getByRole('region', { name: 'Cronograma' });
        const itens = within(c).getAllByRole('listitem').map(li => li.textContent ?? '');
        expect(itens).toHaveLength(3);
        expect(itens[0]).toContain('Aquisição do terreno');
        expect(itens[0]).toContain('jan/2027');
        expect(itens[1]).toContain('Lançamento');
        expect(itens[2]).toContain('Entrega');
        expect(itens[2]).toContain('mês 48');
    });

    it('riscos do mais severo ao menos, com a mitigação', () => {
        montar(dados());
        const r = screen.getByRole('region', { name: 'Riscos' });
        const itens = within(r).getAllByRole('listitem').map(li => li.textContent ?? '');
        expect(itens[0]).toContain('Atraso na aprovação');
        expect(itens[0]).toContain('Protocolo antecipado');
        expect(itens[1]).toContain('Velocidade de vendas');
    });

    it('sem coordenada: só o endereço, sem mapa', () => {
        montar(dados());
        const l = screen.getByRole('region', { name: 'Onde fica' });
        expect(l.textContent).toContain('Rua das Flores, 100');
        expect(l.textContent).toContain('Cambuí');
        expect(document.querySelector('[data-testid="mapa-da-landing"]')).toBeNull();
    });

    it('sem endereço nem cidade: sem "Onde fica"', () => {
        montar(dados({}, null));
        expect(screen.queryByRole('region', { name: 'Onde fica' })).toBeNull();
    });

    it('sem versão: sem números, cronograma e riscos', () => {
        montar(dados({ versao: null }));
        for (const nome of ['Os números', 'Cronograma', 'Riscos']) expect(screen.queryByRole('region', { name: nome })).toBeNull();
        expect(screen.getByRole('region', { name: 'Abertura' })).toBeTruthy();
    });

    it('fora dos buscadores enquanto montada', () => {
        const { unmount } = montar(dados());
        expect(document.head.querySelector('meta[name="robots"][content="noindex"]')).not.toBeNull();
        unmount();
        expect(document.head.querySelector('meta[name="robots"][content="noindex"]')).toBeNull();
    });

    it('com movimento reduzido, a abertura não aproxima', () => {
        const { unmount } = montar(dados());
        expect(document.querySelector('[data-testid="midia-da-abertura"]')?.className).toContain('landing-aproxima');
        unmount();
        reduzMovimento = true;
        montar(dados());
        expect(document.querySelector('[data-testid="midia-da-abertura"]')?.className ?? '').not.toContain('landing-aproxima');
    });
    it('E2: com vistas, "Escolha a vista" vem depois das frases e antes de "Onde fica"', () => {
        const d = dados();
        d.oportunidade = {
            ...d.oportunidade,
            landing: {
                frases: ['Idealizamos o morar.'],
                vistas: [
                    { id: 'v1', nome: 'Vista aérea', imagem_url: 'https://x/aerea.jpg', pontos: [{ area_id: 'p', x: 0.2, y: 0.3 }] },
                    { id: 'v2', nome: 'Fachada', imagem_url: 'https://x/fachada.jpg', pontos: [] },
                ],
            },
            areas_de_lazer: [{ id: 'p', nome: 'Piscina', descricao: null, area: null }],
        };
        montar(d);
        const vistas = screen.getByRole('region', { name: 'Vistas' });
        const proposta = screen.getByRole('region', { name: 'A proposta' });
        const local = screen.getByRole('region', { name: 'Onde fica' });
        expect(proposta.compareDocumentPosition(vistas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(vistas.compareDocumentPosition(local) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(within(vistas).getByRole('button', { name: 'Piscina' })).toBeTruthy();
    });

    it('E3: com unidades_da_fachada na resposta, a unidade aparece acesa na fachada', () => {
        const d = dados();
        d.oportunidade = {
            ...d.oportunidade,
            landing: {
                vistas: [{
                    id: 'v1', nome: 'Fachada', imagem_url: 'https://x/fachada.jpg', pontos: [],
                    fachadas: [{ id: 'f1', tower_id: 't1', cantos: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], andar_de: 1, andar_ate: 1, colunas: 1, celulas: [['u1']] }],
                }],
            },
            unidades_da_fachada: [{ id: 'u1', nome: '101', tipologia: null, area_privativa: null, andar: 1, situacao: 'disponivel', preco: null }],
        };
        montar(d);
        const vistas = screen.getByRole('region', { name: 'Vistas' });
        expect(within(vistas).getByRole('button', { name: 'Unidade 101, Disponível' })).toBeTruthy();
    });

    it('Página de venda (F2): publicada, a cena vem logo depois da abertura e antes das frases; sem ela, nada', () => {
        const d = dados();
        d.oportunidade = { ...d.oportunidade, landing: { frases: ['Idealizamos o morar.'] }, pagina_de_venda: paginaDeVendaPublicaBruta(), local: { empreendimento_nome: 'Residencial Teste' } };
        const { unmount } = montar(d);
        const cena = screen.getByRole('region', { name: 'Página de venda' });
        expect(cena.textContent).toBe('Residencial Teste · 2 unidades · 1 paradas');
        expect(cena.compareDocumentPosition(screen.getByRole('region', { name: 'A proposta' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        unmount();
        montar({ ...d, oportunidade: { ...d.oportunidade, pagina_de_venda: paginaDeVendaPublicaBruta({ publicada: false }) } });
        expect(screen.queryByRole('region', { name: 'Página de venda' })).toBeNull();
    });

    it('E2: sem vistas, sem a seção', () => {
        montar(dados());
        expect(screen.queryByRole('region', { name: 'Vistas' })).toBeNull();
    });
});
