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
