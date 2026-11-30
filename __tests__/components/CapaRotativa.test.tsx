// @vitest-environment jsdom
/**
 * Capa com várias mídias (30/11/2026, pedidos do usuário): imagens e vídeos se alternam sozinhos pelo tempo de cada
 * um, com pausar e pontos; sem degradê sobre a imagem. Mais o utilitário puro (utils/capaDaOportunidade.ts).
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ApresentacaoDaOportunidade from '../../components/investor/ApresentacaoDaOportunidade';
import { naVitrine } from '../../utils/oportunidadeNumerosDaVersao';
import { lerMidiasDaCapa, midiasDaCapa, primeiraImagem, tempoNaTela } from '../../utils/capaDaOportunidade';

const op = (capa_midias: unknown) => naVitrine({
    id: 'op1', organization_id: 'org', title: 'Garden 01', status: 'viabilidade', is_published: true,
    indicadores_da_versao: null, resultados_da_versao: null, local: null, capa_midias,
} as never);

describe('capa: utilitário', () => {
    it('lê a lista, descarta o que veio torto e acha o tipo pela extensão', () => {
        expect(lerMidiasDaCapa([{ url: ' https://x/a.jpg ', tipo: 'IMAGEM', segundos: 4 }, { url: '' }, { url: 'https://x/b.mp4' }, null, { url: 'https://x/c.png', segundos: 500 }])).toEqual([
            { url: 'https://x/a.jpg', tipo: 'IMAGEM', segundos: 4 },
            { url: 'https://x/b.mp4', tipo: 'VIDEO', segundos: null },
            { url: 'https://x/c.png', tipo: 'IMAGEM', segundos: 60 },
        ]);
        expect(lerMidiasDaCapa('lixo')).toEqual([]);
        // Sem tempo continua sem tempo (Number(null) é 0 e virava 2 s).
        expect(lerMidiasDaCapa([{ url: 'https://x/v.mp4', tipo: 'VIDEO', segundos: null }])[0].segundos).toBeNull();
    });
    it('sem lista, a capa de antes; a 1ª imagem e o tempo de cada uma', () => {
        expect(midiasDaCapa({ thumbnail_url: 'https://x/t.jpg' })).toEqual([{ url: 'https://x/t.jpg', tipo: 'IMAGEM', segundos: null }]);
        expect(midiasDaCapa({ fotos: [{ url: 'https://x/f.jpg' }] })).toEqual([{ url: 'https://x/f.jpg', tipo: 'IMAGEM', segundos: null }]);
        expect(midiasDaCapa({})).toEqual([]);
        expect(primeiraImagem([{ url: 'v.mp4', tipo: 'VIDEO', segundos: null }, { url: 'i.jpg', tipo: 'IMAGEM', segundos: null }])).toBe('i.jpg');
        expect(primeiraImagem([{ url: 'v.mp4', tipo: 'VIDEO', segundos: null }])).toBeNull();
        expect(tempoNaTela({ url: 'i.jpg', tipo: 'IMAGEM', segundos: null })).toBe(6);
        expect(tempoNaTela({ url: 'v.mp4', tipo: 'VIDEO', segundos: null })).toBeNull();
    });
});

describe('capa da Apresentação', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    const visivel = () => {
        const grupo = screen.getByRole('group', { name: 'Mídias da capa' });
        return [...grupo.children].findIndex(c => c.getAttribute('aria-hidden') === 'false');
    };

    it('troca sozinha pelo tempo de cada mídia; pausar para; os pontos escolhem', () => {
        render(<ApresentacaoDaOportunidade op={op([
            { url: 'https://x/a.jpg', tipo: 'IMAGEM', segundos: 3 },
            { url: 'https://x/b.jpg', tipo: 'IMAGEM', segundos: null },
        ])} />);
        expect(visivel()).toBe(0);
        act(() => { vi.advanceTimersByTime(2900); });
        expect(visivel()).toBe(0);
        act(() => { vi.advanceTimersByTime(200); });
        expect(visivel()).toBe(1);
        // A 2ª não tem tempo: o padrão de 6 s.
        act(() => { vi.advanceTimersByTime(6000); });
        expect(visivel()).toBe(0);

        fireEvent.click(screen.getByRole('button', { name: 'Pausar a troca da capa' }));
        act(() => { vi.advanceTimersByTime(20000); });
        expect(visivel()).toBe(0);
        fireEvent.click(screen.getByRole('button', { name: 'Mostrar a mídia 2 de 2' }));
        expect(visivel()).toBe(1);
        expect(screen.getByRole('button', { name: 'Continuar a troca da capa' })).toBeTruthy();
    });

    it('vídeo sem tempo passa ao terminar; o vídeo é mudo', () => {
        render(<ApresentacaoDaOportunidade op={op([
            { url: 'https://x/v.mp4', tipo: 'VIDEO', segundos: null },
            { url: 'https://x/a.jpg', tipo: 'IMAGEM', segundos: 5 },
        ])} />);
        const video = screen.getByLabelText('Vídeo de destaque de Garden 01 (1 de 2)') as HTMLVideoElement;
        expect(video.muted).toBe(true);
        act(() => { vi.advanceTimersByTime(30000); });
        expect(visivel()).toBe(0);
        fireEvent.ended(video);
        expect(visivel()).toBe(1);
    });

    it('uma mídia só: sem pontos nem pausar; mídia que não carrega some; sem degradê', () => {
        const { container } = render(<ApresentacaoDaOportunidade op={op([{ url: 'https://x/a.jpg', tipo: 'IMAGEM', segundos: null }, { url: 'https://x/quebrada.jpg', tipo: 'IMAGEM', segundos: null }])} />);
        const capa = screen.getByRole('region', { name: 'Capa' });
        fireEvent.error(within(capa).getByAltText('Imagem de destaque de Garden 01 (2 de 2)'));
        expect(within(capa).getByAltText('Imagem de destaque de Garden 01')).toBeTruthy();
        expect(within(capa).queryByRole('button', { name: /Pausar a troca/ })).toBeNull();
        // Sem o degradê branco (30/11/2026: "ficou péssimo"); a mídia ocupa o quadro inteiro.
        expect(container.querySelector('[class*="from-white"]')).toBeNull();
    });
});
