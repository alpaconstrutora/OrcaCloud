// @vitest-environment jsdom
/**
 * EtapaForm — formulário de UMA etapa de régua de cobrança, o mesmo em Financeiro › Cobrança
 * automática e em Configurações › Rotinas automáticas. Plano: docs/planos/2026-11-29-reguas-cobranca.md.
 *
 * O que trava:
 *   1. "Quando" (antes / no dia / depois) + N vira o days_offset certo (negativo antes);
 *   2. WhatsApp marcado exige o texto do WhatsApp (mensagem em português, nada grava);
 *   3. repetição grava os dois campos (a cada N dias, mais X vezes; X vazio = null);
 *   4. botão de variável insere {{chave}} no campo em que o usuário estava;
 *   5. sem permissão: salvar desligado e o motivo à vista;
 *   6. editar não fecha ao salvar (§25); criar fecha.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect } from 'vitest';
import EtapaForm, { etapaEmBranco } from '../../components/cobranca/EtapaForm';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { EtapaCobranca } from '../../services/dunningService';

const base = (p: Partial<EtapaCobranca> = {}): EtapaCobranca => ({
    ...etapaEmBranco('titulo_receber', 'org-a'), name: 'Lembrete', ...p,
});

function montar(p: Partial<React.ComponentProps<typeof EtapaForm>> = {}) {
    const onSalvar = p.onSalvar ?? vi.fn(async (e: EtapaCobranca) => ({ ...e, id: e.id ?? 'nova' }));
    const onCancelar = p.onCancelar ?? vi.fn();
    render(
        <ConfirmProvider>
            <EtapaForm alvo="titulo_receber" etapa={base()} podeEditar motivo={null} {...p} onSalvar={onSalvar} onCancelar={onCancelar} />
        </ConfirmProvider>,
    );
    return { onSalvar: onSalvar as ReturnType<typeof vi.fn>, onCancelar: onCancelar as ReturnType<typeof vi.fn> };
}

const salvar = () => screen.getByRole('button', { name: /^Salvar|^Criar etapa/ });

describe('EtapaForm', () => {
    it('"N dias antes" grava offset negativo; "no dia" grava 0 e esconde o número; "depois" positivo', async () => {
        const user = userEvent.setup();
        const { onSalvar } = montar();
        await user.selectOptions(screen.getByLabelText('Quando'), 'antes');
        const dias = screen.getByLabelText('Dias');
        await user.clear(dias);
        await user.type(dias, '5');
        await user.click(salvar());
        await waitFor(() => expect(onSalvar).toHaveBeenCalledTimes(1));
        expect(onSalvar.mock.calls[0][0].days_offset).toBe(-5);

        await user.selectOptions(screen.getByLabelText('Quando'), 'no_dia');
        expect(screen.queryByLabelText('Dias')).toBeNull();
        await user.click(salvar());
        await waitFor(() => expect(onSalvar).toHaveBeenCalledTimes(2));
        expect(onSalvar.mock.calls[1][0].days_offset).toBe(0);

        await user.selectOptions(screen.getByLabelText('Quando'), 'depois');
        await user.clear(screen.getByLabelText('Dias'));
        await user.type(screen.getByLabelText('Dias'), '12');
        await user.click(salvar());
        await waitFor(() => expect(onSalvar).toHaveBeenCalledTimes(3));
        expect(onSalvar.mock.calls[2][0].days_offset).toBe(12);
    });

    it('hora de 0 a 23 e o resumo da etapa por extenso', async () => {
        const user = userEvent.setup();
        montar({ etapa: base({ days_offset: -2, trigger_hour: 9 }) });
        expect(screen.getByLabelText('Hora (Brasília)').querySelectorAll('option')).toHaveLength(24);
        await user.click(screen.getByLabelText('WhatsApp'));
        expect(screen.getByText('2 dias antes do vencimento, às 09:00, por e-mail e WhatsApp')).toBeTruthy();
    });

    it('WhatsApp marcado exige o texto do WhatsApp', async () => {
        const user = userEvent.setup();
        const { onSalvar } = montar();
        await user.click(screen.getByLabelText('WhatsApp'));
        expect(screen.getByText(/sai pelo número do ÒPURA; a mensagem começa com o nome da empresa/i)).toBeTruthy();
        await user.click(salvar());
        expect((await screen.findByRole('alert')).textContent).toMatch(/Escreva o texto do WhatsApp/);
        expect(onSalvar).not.toHaveBeenCalled();

        await user.type(screen.getByLabelText('Texto do WhatsApp'), 'Seu boleto vence logo');
        await user.click(salvar());
        await waitFor(() => expect(onSalvar).toHaveBeenCalled());
        expect(onSalvar.mock.calls[0][0]).toMatchObject({ canais: ['email', 'whatsapp'], whatsapp_template: 'Seu boleto vence logo' });
    });

    it('sem canal nenhum não grava', async () => {
        const user = userEvent.setup();
        const { onSalvar } = montar();
        await user.click(screen.getByLabelText('E-mail'));
        await user.click(salvar());
        expect((await screen.findByRole('alert')).textContent).toMatch(/pelo menos um canal/);
        expect(onSalvar).not.toHaveBeenCalled();
    });

    it('repetição grava a cada N dias e mais X vezes; X vazio = enquanto estiver em aberto', async () => {
        const user = userEvent.setup();
        const { onSalvar } = montar();
        await user.click(screen.getByLabelText('Repetir'));
        await user.clear(screen.getByLabelText('A cada (dias)'));
        await user.type(screen.getByLabelText('A cada (dias)'), '7');
        await user.type(screen.getByLabelText('Mais quantas vezes'), '3');
        await user.click(salvar());
        await waitFor(() => expect(onSalvar).toHaveBeenCalledTimes(1));
        expect(onSalvar.mock.calls[0][0]).toMatchObject({ repetir_a_cada_dias: 7, repetir_vezes: 3 });

        await user.clear(screen.getByLabelText('Mais quantas vezes'));
        await user.click(salvar());
        await waitFor(() => expect(onSalvar).toHaveBeenCalledTimes(2));
        expect(onSalvar.mock.calls[1][0]).toMatchObject({ repetir_a_cada_dias: 7, repetir_vezes: null });
        expect(screen.getByText(/repete a cada 7 dias enquanto estiver em aberto/)).toBeTruthy();
    });

    it('variável entra no campo em que o usuário estava, na posição do cursor', async () => {
        const user = userEvent.setup();
        const { onSalvar } = montar({ etapa: base({ subject_template: 'Vence ', body_template: 'Olá' }) });
        const assunto = screen.getByLabelText('Assunto do e-mail') as HTMLInputElement;
        await user.click(assunto);
        assunto.setSelectionRange(6, 6);
        fireEvent.mouseDown(screen.getByRole('button', { name: '{{vencimento}}' }));
        await user.click(screen.getByRole('button', { name: '{{vencimento}}' }));
        expect(assunto.value).toBe('Vence {{vencimento}}');
        await user.click(salvar());
        await waitFor(() => expect(onSalvar).toHaveBeenCalled());
        expect(onSalvar.mock.calls[0][0].subject_template).toBe('Vence {{vencimento}}');
        expect(onSalvar.mock.calls[0][0].body_template).toBe('Olá');
    });

    it('os botões de variável são os do alvo (tarefa de equipe tem {{responsavel}}, não {{nome}})', () => {
        montar({ alvo: 'tarefa_equipe', etapa: { ...etapaEmBranco('tarefa_equipe', 'org-a'), name: 'x' } });
        expect(screen.getByRole('button', { name: '{{responsavel}}' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: '{{nome}}' })).toBeNull();
    });

    it('sem permissão: salvar desligado com o motivo', () => {
        montar({ podeEditar: false, motivo: 'Peça a permissão "Cobrança automática · editar".' });
        const botao = salvar() as HTMLButtonElement;
        expect(botao.disabled).toBe(true);
        expect(botao.closest('[title]')?.getAttribute('title')).toMatch(/Cobrança automática · editar/);
        expect(screen.getByText(/Peça a permissão/)).toBeTruthy();
    });

    it('editar não fecha ao salvar; criar fecha', async () => {
        const user = userEvent.setup();
        const edicao = montar({ etapa: base({ id: 'e1' }) });
        await user.type(screen.getByLabelText('Nome da etapa'), ' 2');
        await user.click(salvar());
        await waitFor(() => expect(edicao.onSalvar).toHaveBeenCalled());
        expect(edicao.onCancelar).not.toHaveBeenCalled();
    });

    it('criar fecha depois de gravar', async () => {
        const user = userEvent.setup();
        const criacao = montar();
        await user.click(screen.getByRole('button', { name: 'Criar etapa' }));
        await waitFor(() => expect(criacao.onCancelar).toHaveBeenCalled());
    });
});
