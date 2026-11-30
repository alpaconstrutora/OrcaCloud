// @vitest-environment jsdom
// "Imagens do empreendimento" ampliam ao clicar (24/11/2026). ApresentacaoDaOportunidade é a MESMA tela para o
// gestor (Oportunidades › Detalhes) e para o investidor (Portal do Investidor › Oportunidades › Apresentação).
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ApresentacaoDaOportunidade from '../../components/investor/ApresentacaoDaOportunidade';

const op = {
    title: 'Garden 01',
    status: 'viabilidade',
    opportunity_type: 'incorporacao',
    captacaoReal: { meta: null },
    fotos: [
        { url: 'https://exemplo.test/planta-1.jpg', legenda: 'Planta — Tipo 1' },
        { url: 'https://exemplo.test/planta-2.jpg', legenda: 'Planta — Tipo 2' },
    ],
} as any;

describe('Imagens do empreendimento — ampliar', () => {
    it('clicar na imagem abre o visualizador nela; setas trocam; Esc fecha', () => {
        render(<ApresentacaoDaOportunidade op={op} />);
        expect(screen.queryByRole('dialog')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Ampliar Planta — Tipo 2' }));
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect((screen.getByTestId('visualizador-imagem') as HTMLImageElement).src).toBe('https://exemplo.test/planta-2.jpg');
        expect(screen.getByTestId('visualizador-posicao').textContent).toContain('2 de 2');

        fireEvent.keyDown(window, { key: 'ArrowRight' });
        expect((screen.getByTestId('visualizador-imagem') as HTMLImageElement).src).toBe('https://exemplo.test/planta-1.jpg');
        fireEvent.click(screen.getByRole('button', { name: 'Imagem anterior' }));
        expect(screen.getByTestId('visualizador-posicao').textContent).toContain('2 de 2');

        expect(screen.getByRole('link', { name: /Tamanho real/ }).getAttribute('href')).toBe('https://exemplo.test/planta-2.jpg');

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('botão Fechar fecha', () => {
        render(<ApresentacaoDaOportunidade op={op} />);
        fireEvent.click(screen.getByRole('button', { name: 'Ampliar Planta — Tipo 1' }));
        fireEvent.click(screen.getByRole('button', { name: 'Fechar a imagem' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('carrossel (29/11/2026): uma faixa com todas as imagens, setas e um ponto por imagem; na primeira, voltar desligado com o motivo', () => {
        render(<ApresentacaoDaOportunidade op={op} />);
        const faixa = screen.getByRole('list', { name: 'Carrossel de imagens' });
        expect(faixa.querySelectorAll('[role="listitem"]').length).toBe(2);
        const voltar = screen.getByRole('button', { name: 'Ver imagens anteriores' }) as HTMLButtonElement;
        expect(voltar.disabled).toBe(true);
        expect(voltar.title).toBe('Já está na primeira imagem');
        expect(screen.getByRole('button', { name: 'Ir para Planta — Tipo 1' }).getAttribute('aria-current')).toBe('true');
        expect(screen.getByRole('button', { name: 'Ir para Planta — Tipo 2' })).toBeTruthy();
    });

    it('uma imagem só: sem setas nem pontos', () => {
        render(<ApresentacaoDaOportunidade op={{ ...op, fotos: [op.fotos[0]] }} />);
        expect(screen.queryByRole('button', { name: 'Ver próximas imagens' })).toBeNull();
        expect(screen.queryByRole('button', { name: /^Ir para/ })).toBeNull();
        expect(screen.getByRole('button', { name: 'Ampliar Planta — Tipo 1' })).toBeTruthy();
    });

    it('ampliada, a imagem de uma tipologia mostra o painel com área privativa e unidades; a sem tipologia, não (30/11/2026)', () => {
        const comTipologia = { ...op, fotos: [
            { url: 'https://exemplo.test/fachada.jpg', legenda: 'Fachada' },
            { url: 'https://exemplo.test/planta-1.jpg', legenda: 'Planta — Tipo 1', tipologia: 'Tipo 1' },
        ] };
        render(<ApresentacaoDaOportunidade op={comTipologia} tipologias={[{ tipologia: 'Tipo 1', areaPrivativa: 81, unidades: 3 }]} />);
        fireEvent.click(screen.getByRole('button', { name: 'Ampliar Planta — Tipo 1' }));
        const lateral = screen.getByTestId('visualizador-lateral');
        expect(lateral.textContent).toContain('Tipo 1');
        expect(lateral.textContent).toContain('81 m²');
        expect(lateral.textContent).toContain('3 unidades');
        fireEvent.click(screen.getByRole('button', { name: 'Imagem anterior' }));
        expect(screen.queryByTestId('visualizador-lateral')).toBeNull();
    });
});
