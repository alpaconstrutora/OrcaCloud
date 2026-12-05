// @vitest-environment jsdom
/**
 * LANDING DA OPORTUNIDADE E2 (docs/planos/2026-12-04-oportunidade-landing-e2-plano.md, Task 3): a seção "Escolha a
 * vista" — troca de vista, pontos de lazer na posição marcada, cartão, movimento reduzido e imagem que não carrega.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import LandingVistas from '../../components/landing/LandingVistas';
import type { AreaDeLazer, VistaDaLanding } from '../../utils/landingDaOportunidade';

let reduz = false;
beforeEach(() => {
    reduz = false;
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
        matches: q.includes('prefers-reduced-motion') ? reduz : false,
        addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const piscina: AreaDeLazer = { id: 'p', nome: 'Piscina', descricao: 'Raia de 25 m com deck.', area: 120 };
const salao: AreaDeLazer = { id: 's', nome: 'Salão de festas', descricao: null, area: null };
const aerea: VistaDaLanding = {
    id: 'v1', nome: 'Vista aérea', imagem_url: 'https://x/aerea.jpg', video_url: 'https://x/aerea.mp4',
    pontos: [{ area_id: 'p', x: 0.25, y: 0.4 }, { area_id: 'sumiu', x: 0.5, y: 0.5 }],
};
const fachada: VistaDaLanding = { id: 'v2', nome: 'Fachada', imagem_url: 'https://x/fachada.jpg', pontos: [{ area_id: 's', x: 0.7, y: 0.8 }] };

const imagemAtiva = () => screen.getByTestId('vista-ativa').querySelector('img') as HTMLImageElement;

describe('LandingVistas', () => {
    it('sem vistas, nada', () => {
        const { container } = render(<LandingVistas vistas={[]} areas={[]} />);
        expect(container.firstChild).toBeNull();
    });

    it('duas vistas: escolher a 2ª troca a imagem e marca o botão', () => {
        render(<LandingVistas vistas={[aerea, fachada]} areas={[piscina, salao]} />);
        expect(screen.getByRole('heading', { name: 'Escolha a vista' })).toBeTruthy();
        const botao = screen.getByRole('button', { name: 'Fachada' });
        expect(botao.getAttribute('aria-pressed')).toBe('false');
        fireEvent.click(botao);
        expect(botao.getAttribute('aria-pressed')).toBe('true');
        expect(imagemAtiva().getAttribute('src')).toBe('https://x/fachada.jpg');
        expect(screen.getByRole('button', { name: 'Salão de festas' })).toBeTruthy();
    });

    it('uma vista só: sem a lista de escolha', () => {
        render(<LandingVistas vistas={[fachada]} areas={[salao]} />);
        expect(screen.queryByRole('heading', { name: 'Escolha a vista' })).toBeNull();
        expect(imagemAtiva().getAttribute('src')).toBe('https://x/fachada.jpg');
    });

    it('o ponto fica na posição marcada (em %); ponto de área que não chegou não aparece', () => {
        reduz = true;
        render(<LandingVistas vistas={[aerea]} areas={[piscina]} />);
        const ponto = screen.getByRole('button', { name: 'Piscina' });
        expect(ponto.style.left).toBe('25%');
        expect(ponto.style.top).toBe('40%');
        expect(screen.getAllByRole('button').filter(b => b.dataset.ponto != null)).toHaveLength(1);
    });

    it('tocar no ponto abre o cartão; Esc fecha e devolve o foco', () => {
        render(<LandingVistas vistas={[aerea]} areas={[piscina]} />);
        const ponto = screen.getByRole('button', { name: 'Piscina' });
        fireEvent.click(ponto);
        const cartao = screen.getByRole('dialog', { name: 'Piscina' });
        expect(cartao.textContent).toContain('Raia de 25 m com deck.');
        expect(cartao.textContent).toContain('120 m²');
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(ponto);
    });

    it('trocar de vista fecha o cartão', () => {
        render(<LandingVistas vistas={[aerea, fachada]} areas={[piscina, salao]} />);
        fireEvent.click(screen.getByRole('button', { name: 'Piscina' }));
        fireEvent.click(screen.getByRole('button', { name: 'Fachada' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('com movimento: vídeo da vista e aproximação; movimento reduzido: só a imagem, parada', () => {
        const { container, unmount } = render(<LandingVistas vistas={[aerea]} areas={[piscina]} />);
        expect(container.querySelector('video')?.getAttribute('src')).toBe('https://x/aerea.mp4');
        expect(container.querySelector('.landing-vista-aproxima')).not.toBeNull();
        unmount();
        reduz = true;
        const r = render(<LandingVistas vistas={[aerea]} areas={[piscina]} />);
        expect(r.container.querySelector('video')).toBeNull();
        expect(r.container.querySelector('.landing-vista-aproxima')).toBeNull();
        expect(r.container.querySelector('.landing-ponto-pulso')).toBeNull();
    });

    it('imagem que não carrega tira a vista; a última que falha leva a seção junto', () => {
        reduz = true;
        const { container } = render(<LandingVistas vistas={[aerea, fachada]} areas={[piscina, salao]} />);
        fireEvent.click(screen.getByRole('button', { name: 'Fachada' }));
        fireEvent.error(imagemAtiva());
        expect(screen.queryByRole('button', { name: 'Fachada' })).toBeNull();
        expect(imagemAtiva().getAttribute('src')).toBe('https://x/aerea.jpg');
        fireEvent.error(imagemAtiva());
        expect(container.firstChild).toBeNull();
    });
    it('revisão final: vídeo com proporção diferente da imagem não aparece (os pontos foram marcados na imagem)', () => {
        const { container } = render(<LandingVistas vistas={[aerea]} areas={[piscina]} />);
        const img = imagemAtiva();
        Object.defineProperty(img, 'naturalWidth', { value: 1920, configurable: true });
        Object.defineProperty(img, 'naturalHeight', { value: 1200, configurable: true });
        fireEvent.load(img);
        const video = container.querySelector('video') as HTMLVideoElement;
        Object.defineProperty(video, 'videoWidth', { value: 1920, configurable: true });
        Object.defineProperty(video, 'videoHeight', { value: 1080, configurable: true });
        fireEvent.loadedMetadata(video);
        expect(container.querySelector('video')).toBeNull();
    });

    it('revisão final: vídeo com a mesma proporção continua', () => {
        const { container } = render(<LandingVistas vistas={[aerea]} areas={[piscina]} />);
        const video = container.querySelector('video') as HTMLVideoElement;
        Object.defineProperty(video, 'videoWidth', { value: 1280, configurable: true });
        Object.defineProperty(video, 'videoHeight', { value: 800, configurable: true });
        fireEvent.loadedMetadata(video);
        const img = imagemAtiva();
        Object.defineProperty(img, 'naturalWidth', { value: 1920, configurable: true });
        Object.defineProperty(img, 'naturalHeight', { value: 1200, configurable: true });
        fireEvent.load(img);
        expect(container.querySelector('video')).not.toBeNull();
    });
});

// ── E3: fachadas e unidades (docs/planos/2026-12-05-oportunidade-landing-e3-plano.md, Task 3) ──────────────────────
import type { UnidadeDaFachada } from '../../utils/landingFachada';

const QUADRADO = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const u1: UnidadeDaFachada = { id: 'u1', nome: '101', tipologia: '2 dormitórios', area_privativa: 75, andar: 1, situacao: 'disponivel', preco: 500000 };
const u2: UnidadeDaFachada = { id: 'u2', nome: '102', tipologia: '2 dormitórios', area_privativa: 75, andar: 1, situacao: 'vendida', preco: null };
const u3: UnidadeDaFachada = { id: 'u3', nome: '103', tipologia: '3 dormitórios', area_privativa: 90, andar: 1, situacao: 'reservada', preco: null };
const comFachada = (o: Partial<VistaDaLanding> = {}): VistaDaLanding => ({
    id: 'vf', nome: 'Fachada', imagem_url: 'https://x/f.jpg', pontos: [],
    fachadas: [{ id: 'f1', tower_id: 't1', cantos: QUADRADO, andar_de: 1, andar_ate: 1, colunas: 3, celulas: [['u1', 'u2', 'u3']] }],
    ...o,
});
const celula = (nome: string) => screen.getByRole('button', { name: nome });

describe('LandingVistas — fachada (E3)', () => {
    it('as unidades aparecem na situação de hoje, com o rótulo "Situação de hoje"', () => {
        render(<LandingVistas vistas={[comFachada()]} areas={[]} unidades={[u1, u2, u3]} />);
        expect(celula('Unidade 101, Disponível').getAttribute('data-situacao')).toBe('disponivel');
        expect(celula('Unidade 102, Vendida').getAttribute('data-situacao')).toBe('vendida');
        expect(celula('Unidade 103, Reservada').getAttribute('data-situacao')).toBe('reservada');
        expect(screen.getByText('Situação de hoje')).toBeTruthy();
    });

    it('a disponível abre o cartão com tipologia, área, andar, situação e preço de tabela', () => {
        render(<LandingVistas vistas={[comFachada()]} areas={[]} unidades={[u1, u2, u3]} />);
        fireEvent.click(celula('Unidade 101, Disponível'));
        const cartao = screen.getByRole('dialog', { name: 'Unidade 101' });
        expect(cartao.textContent).toContain('2 dormitórios');
        expect(cartao.textContent).toContain('75 m² privativos');
        expect(cartao.textContent).toContain('1º andar');
        expect(cartao.textContent).toContain('Disponível');
        expect(cartao.textContent?.replace(/\s/g, ' ')).toContain('R$ 500.000,00');
    });

    it('a vendida abre o cartão sem preço', () => {
        render(<LandingVistas vistas={[comFachada()]} areas={[]} unidades={[u1, u2, u3]} />);
        fireEvent.click(celula('Unidade 102, Vendida'));
        const cartao = screen.getByRole('dialog', { name: 'Unidade 102' });
        expect(cartao.textContent).toContain('Vendida');
        expect(cartao.textContent).not.toContain('R$');
    });

    it('Enter na célula abre o cartão; Esc fecha e devolve o foco à célula', () => {
        render(<LandingVistas vistas={[comFachada()]} areas={[]} unidades={[u1, u2, u3]} />);
        const c = celula('Unidade 103, Reservada');
        c.focus();
        fireEvent.keyDown(c, { key: 'Enter' });
        expect(screen.getByRole('dialog', { name: 'Unidade 103' })).toBeTruthy();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(c);
    });

    it('célula de unidade que o servidor não devolveu não é desenhada (RF 1)', () => {
        render(<LandingVistas vistas={[comFachada()]} areas={[]} unidades={[u1]} />);
        expect(screen.getAllByRole('button', { name: /^Unidade / })).toHaveLength(1);
    });

    it('fachada de cantos cruzados não desenha nada nem mostra a situação de hoje (RF 2)', () => {
        const cruzada = comFachada();
        cruzada.fachadas[0].cantos = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }];
        render(<LandingVistas vistas={[cruzada]} areas={[]} unidades={[u1, u2, u3]} />);
        expect(screen.queryAllByRole('button', { name: /^Unidade / })).toHaveLength(0);
        expect(screen.queryByText('Situação de hoje')).toBeNull();
    });

    it('lazer e fachada na mesma vista: um cartão por vez; ponto com id igual ao da unidade abre só o lazer (RF 4)', () => {
        const mesmoId: AreaDeLazer = { id: 'u1', nome: 'Piscina', descricao: null, area: null };
        render(<LandingVistas vistas={[comFachada({ pontos: [{ area_id: 'u1', x: 0.5, y: 0.9 }] })]} areas={[mesmoId]} unidades={[u1, u2, u3]} />);
        fireEvent.click(celula('Unidade 101, Disponível'));
        expect(screen.getByRole('dialog', { name: 'Unidade 101' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Piscina' }));
        expect(screen.getAllByRole('dialog')).toHaveLength(1);
        expect(screen.getByRole('dialog', { name: 'Piscina' })).toBeTruthy();
        expect(celula('Unidade 101, Disponível').getAttribute('aria-expanded')).toBe('false');
    });

    it('com movimento as unidades acendem; com movimento reduzido, não', () => {
        const { unmount } = render(<LandingVistas vistas={[comFachada()]} areas={[]} unidades={[u1, u2, u3]} />);
        expect(celula('Unidade 101, Disponível').getAttribute('class')).toContain('landing-celula-acende');
        unmount();
        reduz = true;
        render(<LandingVistas vistas={[comFachada()]} areas={[]} unidades={[u1, u2, u3]} />);
        expect(celula('Unidade 101, Disponível').getAttribute('class') ?? '').not.toContain('landing-celula-acende');
    });
});

describe('LandingVistas — celular (E3, achado no localhost)', () => {
    it('a lista "Escolha a vista" rola dentro dela: a grade não cresce até caber todos os botões (página estourava 520 px em 390)', () => {
        render(<LandingVistas vistas={[comFachada({ id: 'a', nome: 'Vista aérea' }), comFachada({ id: 'b', nome: 'Salão de festas' })]} areas={[]} unidades={[]} />);
        const nav = screen.getByRole('navigation');
        const grade = nav.parentElement as HTMLElement;
        expect(grade.className).toContain('grid-cols-1');
        expect(nav.className).toContain('min-w-0');
        expect((nav.nextElementSibling as HTMLElement).className).toContain('min-w-0');
    });
});
