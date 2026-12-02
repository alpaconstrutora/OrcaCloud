// @vitest-environment jsdom
/**
 * Resumo › Calcular pelo alvo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md, Entrega 3).
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

import ImovibCalcularPeloAlvoSheet from '../../components/ImovibCalcularPeloAlvoSheet';
import { ConfirmProvider } from '../../components/ui/confirm';
import { indicadoresDoAlvo } from '../../utils/imovibAlvo';
import { baseStudy } from '../fixtures/imovibEstudos';

const estudo = (over: Record<string, unknown> = {}) => ({ ...baseStudy(over), organization_id: 'org', version: '1.0', created_at: '', updated_at: '' }) as any;

function tela(s = estudo()) {
    const onIrPara = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmProvider><ImovibCalcularPeloAlvoSheet open onClose={onClose} study={s} onIrPara={onIrPara} /></ConfirmProvider>);
    return { onIrPara, onClose, user: userEvent.setup() };
}
const campoDoValor = () => screen.getByLabelText(/Valor que eu quero/) as HTMLInputElement;
const botao = () => screen.getByRole('button', { name: /Calcular/ }) as HTMLButtonElement;

describe('Calcular pelo alvo', () => {
    it('abre na TIR com o valor de hoje no campo', () => {
        const s = estudo();
        tela(s);
        const tir = indicadoresDoAlvo(s).tir!;
        expect(campoDoValor().value).toBe(String(Math.round(tir * 10) / 10).replace('.', ','));
        expect(screen.getByText(/Hoje:/).textContent).toContain('% a.a.');
    });

    it('sem valor, o botão desliga e diz por quê; payback pede mês inteiro', async () => {
        const { user } = tela();
        await user.clear(campoDoValor());
        expect(botao().disabled).toBe(true);
        expect(botao().parentElement!.getAttribute('title')).toBe('Digite o valor que quer para o indicador.');
        await user.selectOptions(screen.getByLabelText('Indicador'), 'payback');
        await user.clear(campoDoValor());
        await user.type(campoDoValor(), '20,5');
        expect(botao().parentElement!.getAttribute('title')).toBe('O payback é um mês: digite um número inteiro a partir de 1.');
    });

    it('calcula uma linha por alavanca, com o efeito nos indicadores e o atalho para onde se edita', async () => {
        const s = estudo();
        const { user, onIrPara, onClose } = tela(s);
        await user.clear(campoDoValor());
        await user.type(campoDoValor(), String(Math.round(indicadoresDoAlvo(s).tir! + 3)));
        await user.click(botao());
        const tabela = await screen.findByRole('table');
        const linhas = within(tabela).getAllByRole('row').slice(1);
        expect(linhas.length).toBe(7);
        const preco = linhas.find(l => l.textContent!.includes('Preço de venda'))!;
        expect(preco.textContent).toMatch(/\+\d/);
        expect(preco.textContent).toContain('/m²');
        await user.click(within(preco).getByRole('button', { name: /Ir para/ }));
        expect(onClose).toHaveBeenCalled();
        expect(onIrPara).toHaveBeenCalledWith('receitas', 'preco');
    });

    it('VGV: só o preço', async () => {
        const { user } = tela();
        await user.selectOptions(screen.getByLabelText('Indicador'), 'vgv');
        await user.clear(campoDoValor());
        await user.type(campoDoValor(), '30000000');
        await user.click(botao());
        const linhas = within(await screen.findByRole('table')).getAllByRole('row').slice(1);
        expect(linhas.map(l => within(l).getAllByRole('cell')[0].querySelector('p')!.textContent)).toEqual(['Preço de venda']);
    });

    it('alvo que nenhuma alavanca alcança na faixa: diz "Não chega lá entre …"', async () => {
        const { user } = tela();
        await user.clear(campoDoValor());
        await user.type(campoDoValor(), '900');
        await user.click(botao());
        const tabela = await screen.findByRole('table');
        expect(within(tabela).getAllByText(/Não chega lá entre/).length).toBeGreaterThan(0);
    });
});

describe('Calcular pelo alvo aberto por um critério da Auditoria', () => {
    it('abre no indicador do critério com o mínimo exigido no campo', () => {
        render(<ConfirmProvider><ImovibCalcularPeloAlvoSheet open onClose={vi.fn()} study={estudo()} inicial={{ indicador: 'margem', valor: 15 }} /></ConfirmProvider>);
        expect((screen.getByLabelText('Indicador') as HTMLSelectElement).value).toBe('margem');
        expect(campoDoValor().value).toBe('15');
    });
});

describe('Calcular pelo alvo — exposição máxima', () => {
    it('aceita o valor com o sinal do Resumo e diz "ficar em no máximo"', async () => {
        const s = estudo();
        const { user } = tela(s);
        await user.selectOptions(screen.getByLabelText('Indicador'), 'exposicao');
        const hoje = indicadoresDoAlvo(s).exposicao;
        await user.clear(campoDoValor());
        await user.type(campoDoValor(), `-${Math.round(hoje * 0.9)}`);
        await user.click(botao());
        expect(await screen.findByText(/a exposição máxima de caixa ficar em no máximo/)).toBeTruthy();
        const tabela = screen.getByRole('table');
        expect(within(tabela).getByText('Exposição')).toBeTruthy();
        expect(within(tabela).queryByText('Múltiplo')).toBeNull();
        // O indicador pedido é a primeira coluna depois da alavanca (a tabela larga não o esconde na borda).
        expect(within(tabela).getAllByRole('columnheader').map(h => h.textContent)[1]).toBe('Exposição');
    });
});
