// @vitest-environment jsdom
/**
 * "Receber" do detalhe do pedido no computador (teste real da fase 3a, 04/12/2026): com só o
 * retido pendente, ele seguia ligado (o celular já mostrava "Aguardando a decisão da
 * qualidade…"). Agora fica desligado e diz o motivo no `title` do invólucro (alcançável).
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import BotaoReceberPedido from '../../components/suprimentos/BotaoReceberPedido';
import { MOTIVO_AGUARDANDO_RETIDO } from '../../lib/recebimento';

describe('BotaoReceberPedido', () => {
    it('ligado: abre a conferência', () => {
        const onReceber = vi.fn();
        render(<BotaoReceberPedido aguardaRetido={false} onReceber={onReceber} />);
        const botao = screen.getByRole('button', { name: 'Receber' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(false);
        fireEvent.click(botao);
        expect(onReceber).toHaveBeenCalledTimes(1);
    });

    it('só o retido pendente: desligado, com o motivo no invólucro', () => {
        const onReceber = vi.fn();
        render(<BotaoReceberPedido aguardaRetido onReceber={onReceber} />);
        const botao = screen.getByRole('button', { name: 'Receber' }) as HTMLButtonElement;
        expect(botao.disabled).toBe(true);
        expect(botao.closest('[title]')?.getAttribute('title')).toBe(MOTIVO_AGUARDANDO_RETIDO);
        fireEvent.click(botao);
        expect(onReceber).not.toHaveBeenCalled();
    });
});
