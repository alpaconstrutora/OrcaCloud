// @vitest-environment jsdom
/**
 * "Chamar corretor" na ficha do comprador (E3 de docs/planos/2026-12-02-espelho-publico-do-comprador.md): celular
 * obrigatório (A2), autorização marcada, o lead é gravado pelo servidor e só então o WhatsApp do corretor aparece.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/espelhoPublicoService', async (importOriginal) => {
    const real = await importOriginal<typeof import('../../services/espelhoPublicoService')>();
    return { ...real, espelhoPublicoService: { chamarCorretor: vi.fn() } };
});

import ChamarCorretor from '../../components/espelhoPublico/ChamarCorretor';
import { espelhoPublicoService } from '../../services/espelhoPublicoService';

const chamar = espelhoPublicoService.chamarCorretor as unknown as ReturnType<typeof vi.fn>;
const montar = (temTelefone = true) =>
    render(<ChamarCorretor token="tok" corretor={{ nome: 'Geraldo', tem_telefone: temTelefone }} empreendimento="Garden" propertyId="302" unidade="302" />);

// Chaves: devolver o mock faria o Vitest chamá-lo como limpeza depois do teste.
beforeEach(() => { chamar.mockReset(); });

describe('ChamarCorretor', () => {
    it('corretor sem WhatsApp: botão desligado e o motivo escrito', () => {
        montar(false);
        expect(screen.getByRole('button', { name: /Chamar corretor/ })).toBeDisabled();
        expect(screen.getByText('O corretor ainda não tem WhatsApp cadastrado.')).toBeTruthy();
    });

    it('pede o celular e a autorização; Enviar fica desligado com o motivo até os dois', () => {
        montar();
        fireEvent.click(screen.getByRole('button', { name: /Chamar corretor/ }));
        const enviar = screen.getByRole('button', { name: /Enviar e falar no WhatsApp/ });
        expect(enviar).toBeDisabled();
        expect(screen.getByTestId('chamar-motivo').textContent).toBe('Informe um celular com DDD, como (11) 98765-4321.');

        fireEvent.change(screen.getByLabelText('Celular com DDD'), { target: { value: '11987654321' } });
        expect((screen.getByLabelText('Celular com DDD') as HTMLInputElement).value).toBe('(11) 98765-4321');
        expect(screen.getByTestId('chamar-motivo').textContent).toBe('Marque a autorização de contato para continuar.');

        fireEvent.click(screen.getByRole('checkbox'));
        expect(enviar).toBeEnabled();
        expect(screen.queryByTestId('chamar-motivo')).toBeNull();
    });

    it('envia com o texto do consentimento e mostra o WhatsApp do corretor com a mensagem', async () => {
        chamar.mockResolvedValue({ ok: true, whatsapp: 'https://wa.me/5511912345678' });
        montar();
        fireEvent.click(screen.getByRole('button', { name: /Chamar corretor/ }));
        fireEvent.change(screen.getByLabelText('Celular com DDD'), { target: { value: '11987654321' } });
        fireEvent.change(screen.getByLabelText('Seu nome (opcional)'), { target: { value: 'Ana' } });
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: /Enviar e falar no WhatsApp/ }));

        await waitFor(() => expect(chamar).toHaveBeenCalledWith('tok', {
            celular: '(11) 98765-4321', nome: 'Ana', propertyId: '302',
            consentimento: 'Autorizo o corretor Geraldo a me contatar por WhatsApp e telefone sobre o Garden, usando o celular que informei só para este atendimento.',
        }));
        const link = await screen.findByRole('link', { name: /Abrir o WhatsApp/ });
        expect(decodeURIComponent(link.getAttribute('href')!)).toBe('https://wa.me/5511912345678?text=Olá! Vi a unidade 302 do Garden no espelho 3D e quero saber mais.');
        expect(screen.getByText('Pronto! Geraldo recebeu o seu contato.')).toBeTruthy();
    });

    it('recusa do servidor (limite, link morto) aparece como está', async () => {
        chamar.mockResolvedValue({ ok: false, motivo: 'Muitos pedidos de contato em pouco tempo. Tente de novo mais tarde.' });
        montar();
        fireEvent.click(screen.getByRole('button', { name: /Chamar corretor/ }));
        fireEvent.change(screen.getByLabelText('Celular com DDD'), { target: { value: '11987654321' } });
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: /Enviar e falar no WhatsApp/ }));
        expect((await screen.findByRole('alert')).textContent).toBe('Muitos pedidos de contato em pouco tempo. Tente de novo mais tarde.');
        expect(screen.queryByRole('link', { name: /Abrir o WhatsApp/ })).toBeNull();
    });
});
