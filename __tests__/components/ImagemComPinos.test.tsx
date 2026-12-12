// @vitest-environment jsdom
/**
 * IMAGEM COM PINOS (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md): só leitura (o toque seleciona) e
 * edição — clique põe o pino, arrastar move, setas movem; o motivo desliga o "pôr".
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ImagemComPinos, { type PinoNaImagem } from '../../components/ui/ImagemComPinos';

const PINOS: PinoNaImagem[] = [
    { id: 'a', x: 0.1, y: 0.2, rotulo: 'Piscina' },
    { id: 'b', x: 0.5, y: 0.5, rotulo: 'sem área', pendente: true },
];

beforeEach(() => {
    // A imagem ocupa 200 × 100 px a partir de (0, 0).
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
});
afterEach(() => vi.restoreAllMocks());

describe('ImagemComPinos', () => {
    it('só leitura: pinos numerados na posição em %; o toque seleciona; clicar na imagem não põe pino', () => {
        const onSelecionar = vi.fn();
        render(<ImagemComPinos imagemUrl="u.jpg" alt="Implantação" pinos={PINOS} selecionado="a" onSelecionar={onSelecionar} />);
        const [a, b] = screen.getAllByTestId('pino');
        expect(a.textContent).toBe('1');
        expect(a.getAttribute('aria-label')).toBe('1. Piscina');
        expect(a.getAttribute('aria-pressed')).toBe('true');
        expect(a.style.left).toBe('10%');
        expect(a.style.top).toBe('20%');
        expect(b.className).toContain('bg-gray-400');
        fireEvent.click(b);
        expect(onSelecionar).toHaveBeenCalledWith('b');
        fireEvent.click(screen.getByTestId('imagem-com-pinos'), { clientX: 50, clientY: 50 });
        expect(onSelecionar).toHaveBeenCalledTimes(1);
    });

    it('edição: o clique na imagem põe o pino em fração da imagem; com motivo, não põe', () => {
        const onCriar = vi.fn();
        const { rerender } = render(<ImagemComPinos imagemUrl="u.jpg" alt="i" pinos={PINOS} edicao={{ onCriar, onMover: vi.fn() }} />);
        fireEvent.click(screen.getByTestId('imagem-com-pinos'), { clientX: 100, clientY: 25 });
        expect(onCriar).toHaveBeenCalledWith({ x: 0.5, y: 0.25 });
        rerender(<ImagemComPinos imagemUrl="u.jpg" alt="i" pinos={PINOS} edicao={{ onCriar, onMover: vi.fn(), motivo: 'Cadastre as áreas.' }} />);
        fireEvent.click(screen.getByTestId('imagem-com-pinos'), { clientX: 100, clientY: 25 });
        expect(onCriar).toHaveBeenCalledTimes(1);
    });

    it('edição: arrastar o pino o move e solta em onMover; o clique do mesmo gesto não seleciona nem põe pino', () => {
        const onMover = vi.fn();
        const onCriar = vi.fn();
        const onSelecionar = vi.fn();
        render(<ImagemComPinos imagemUrl="u.jpg" alt="i" pinos={PINOS} onSelecionar={onSelecionar} edicao={{ onCriar, onMover }} />);
        const a = screen.getAllByTestId('pino')[0];
        fireEvent.pointerDown(a, { pointerId: 1, clientX: 20, clientY: 20 });
        fireEvent.pointerMove(a, { pointerId: 1, clientX: 150, clientY: 50 });
        expect(a.style.left).toBe('75%');
        fireEvent.pointerUp(a, { pointerId: 1, clientX: 150, clientY: 50 });
        fireEvent.click(a);
        expect(onMover).toHaveBeenCalledWith('a', { x: 0.75, y: 0.5 });
        expect(onSelecionar).not.toHaveBeenCalled();
        expect(onCriar).not.toHaveBeenCalled();
    });

    it('edição: um toque sem arrastar seleciona; as setas movem (Shift = passo maior), presas na imagem', () => {
        const onMover = vi.fn();
        const onSelecionar = vi.fn();
        render(<ImagemComPinos imagemUrl="u.jpg" alt="i" pinos={PINOS} onSelecionar={onSelecionar} edicao={{ onCriar: vi.fn(), onMover }} />);
        const a = screen.getAllByTestId('pino')[0];
        fireEvent.pointerDown(a, { pointerId: 2, clientX: 20, clientY: 20 });
        fireEvent.pointerUp(a, { pointerId: 2, clientX: 21, clientY: 20 });
        fireEvent.click(a);
        expect(onSelecionar).toHaveBeenCalledWith('a');
        expect(onMover).not.toHaveBeenCalled();
        fireEvent.keyDown(a, { key: 'ArrowRight' });
        expect(onMover).toHaveBeenLastCalledWith('a', { x: 0.11, y: 0.2 });
        fireEvent.keyDown(a, { key: 'ArrowUp', shiftKey: true });
        expect(onMover).toHaveBeenLastCalledWith('a', { x: 0.1, y: 0.15 });
        fireEvent.keyDown(screen.getAllByTestId('pino')[1], { key: 'ArrowLeft', shiftKey: true });
        expect(onMover).toHaveBeenLastCalledWith('b', { x: 0.45, y: 0.5 });
    });

    it('edição: o pino vai sem transição (o index.css anima `all` em todo button e o arraste ficava atrás do ponteiro)', () => {
        const { rerender } = render(<ImagemComPinos imagemUrl="u.jpg" alt="i" pinos={PINOS} edicao={{ onCriar: vi.fn(), onMover: vi.fn() }} />);
        for (const pino of screen.getAllByTestId('pino')) expect(pino.className).toContain('transition-none');
        rerender(<ImagemComPinos imagemUrl="u.jpg" alt="i" pinos={PINOS} />);
        for (const pino of screen.getAllByTestId('pino')) expect(pino.className).not.toContain('transition-none');
    });
});
