// @vitest-environment jsdom
/**
 * Configurações › Rotinas automáticas › Réguas de cobrança.
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3, decisões 1–3).
 *
 * O que trava:
 *   1. a lista mostra nome, para quem, as etapas e a situação de cada régua;
 *   2. a régua de CLIENTES não abre o Sheet: tem o atalho para Financeiro › Cobrança automática (§18.1);
 *   3. "Nova régua" grava na organização do topo, desligada, com as etapas de exemplo;
 *   4. sem "Cobrança automática · editar": botões de gravar desligados, com o motivo;
 *   5. topo em "Todas": coluna Organização; a leitura não é bloqueada (listReguas(null)).
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { EtapaCobranca, ReguaCobranca } from '../../services/dunningService';

const listReguas = vi.fn();
const upsertRegua = vi.fn();
const criarEtapasDeExemplo = vi.fn();
const upsertEtapa = vi.fn();
vi.mock('../../services/dunningService', async (orig) => {
    const real = await orig<typeof import('../../services/dunningService')>();
    return {
        ...real,
        dunningService: {
            listReguas: (...a: unknown[]) => listReguas(...a),
            upsertRegua: (...a: unknown[]) => upsertRegua(...a),
            criarEtapasDeExemplo: (...a: unknown[]) => criarEtapasDeExemplo(...a),
            upsertEtapa: (...a: unknown[]) => upsertEtapa(...a),
            deleteEtapa: vi.fn(),
            deleteRegua: vi.fn(),
        },
    };
});

import ReguasCobrancaSection from '../../components/settings/ReguasCobrancaSection';
import { ConfirmProvider } from '../../components/ui/confirm';
import { useStore } from '../../store/useStore';

const etapa = (p: Partial<EtapaCobranca>): EtapaCobranca => ({
    id: 'e', organization_id: 'org-a', regua_id: 'r', name: 'Etapa', days_offset: 0, trigger_hour: 8, canais: ['email'],
    subject_template: 'A', body_template: 'B', whatsapp_template: null, repetir_a_cada_dias: null, repetir_vezes: null,
    is_active: true, sort_order: 10, ...p,
});
const REGUAS: ReguaCobranca[] = [
    { id: 'r-cli', organization_id: 'org-a', nome: 'Cobrança de clientes', alvo: 'titulo_receber', ativa: true, destinatarios: [],
        etapas: [etapa({ id: 'c1', days_offset: -7 }), etapa({ id: 'c2', days_offset: 3 })] },
    { id: 'r-tar', organization_id: 'org-a', nome: 'Tarefas atrasadas', alvo: 'tarefa_equipe', ativa: false, destinatarios: [],
        etapas: [etapa({ id: 't1', regua_id: 'r-tar', days_offset: 3, repetir_a_cada_dias: 7 })] },
];

function comPapel(role: string, permissions: Record<string, unknown> = {}, activeOrganizationId: string | null = 'org-a') {
    const membro = (id: string) => ({ id: `m-${id}`, name: 'Ana', email: 'ana@x.com', role, joinedAt: '', userId: 'u-ana', permissions });
    useStore.setState({
        activeOrganizationId,
        activeEmpresaId: null,
        organizations: [
            { id: 'org-a', name: 'Construtora A', address: {}, members: [membro('a'), { id: 'm-b', name: 'Beto', email: 'beto@x.com', role: 'member', joinedAt: '', userId: 'u-beto', permissions: {} }] },
            { id: 'org-b', name: 'Construtora B', address: {}, members: [membro('b')] },
        ] as never,
        currentProfile: { ...useStore.getState().currentProfile, email: 'ana@x.com' },
        session: null,
        activeView: 'settings',
    });
}

const montar = () => render(<ConfirmProvider><ReguasCobrancaSection recolhivel={false} /></ConfirmProvider>);

describe('ReguasCobrancaSection', () => {
    beforeEach(() => {
        localStorage.clear();
        listReguas.mockReset().mockResolvedValue(REGUAS.map(r => ({ ...r })));
        upsertRegua.mockReset().mockImplementation(async (r: ReguaCobranca) => ({ ...r, id: r.id ?? 'r-nova', etapas: undefined }));
        criarEtapasDeExemplo.mockReset().mockImplementation(async ({ id, organization_id }: { id: string; organization_id: string }) => [
            etapa({ id: 'x1', regua_id: id, organization_id, name: 'Vence em 3 dias', days_offset: -3 }),
            etapa({ id: 'x2', regua_id: id, organization_id, name: 'Vence hoje', days_offset: 0 }),
        ]);
        upsertEtapa.mockReset();
    });

    it('lista as réguas: para quem, etapas e situação', async () => {
        comPapel('owner');
        montar();
        const linha = (await screen.findByText('Tarefas atrasadas')).closest('tr')!;
        expect(within(linha).getByText('Tarefas de equipe')).toBeTruthy();
        expect(within(linha).getByText('1 etapa · 3 dias depois')).toBeTruthy();
        expect((within(linha).getByRole('checkbox', { name: /Régua Tarefas atrasadas/ }) as HTMLInputElement).checked).toBe(false);
        expect(listReguas).toHaveBeenCalledWith('org-a');
        expect(screen.queryByRole('columnheader', { name: /Organização/ })).toBeNull();
    });

    it('régua de clientes: atalho para Financeiro, sem Sheet', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        const linha = (await screen.findByText('Cobrança de clientes')).closest('tr')!;
        expect(within(linha).getByText('Clientes (títulos a receber)')).toBeTruthy();
        expect(within(linha).queryByRole('checkbox')).toBeNull();   // situação só leitura aqui
        await user.click(within(linha).getByText('Cobrança de clientes'));
        expect(screen.queryByRole('dialog')).toBeNull();
        await user.click(within(linha).getByRole('button', { name: /Editar em Financeiro › Cobrança automática/ }));
        expect(useStore.getState().activeView).toBe('dunning');
    });

    it('"Nova régua" grava na organização do topo, desligada, com as etapas de exemplo', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        await screen.findByText('Tarefas atrasadas');
        await user.click(screen.getByRole('button', { name: 'Nova régua' }));
        const dialogo = await screen.findByRole('dialog');
        // o alvo se escolhe no Sheet, ao criar; o nome padrão acompanha
        expect((within(dialogo).getByLabelText('Nome da régua') as HTMLInputElement).value).toBe('Tarefas de equipe atrasadas');
        await user.selectOptions(within(dialogo).getByLabelText('Para quem'), 'conta_pagar');
        expect((within(dialogo).getByLabelText('Nome da régua') as HTMLInputElement).value).toBe('Contas a pagar');
        // quem cria já vem marcado como destinatário (o app já sabe quem é)
        expect((within(dialogo).getByRole('checkbox', { name: 'Ana' }) as HTMLInputElement).checked).toBe(true);
        await user.click(within(dialogo).getByRole('button', { name: 'Criar régua' }));
        await waitFor(() => expect(upsertRegua).toHaveBeenCalled());
        expect(upsertRegua.mock.calls[0][0]).toMatchObject({
            organization_id: 'org-a', alvo: 'conta_pagar', ativa: false, nome: 'Contas a pagar', destinatarios: ['u-ana'],
        });
        await waitFor(() => expect(criarEtapasDeExemplo).toHaveBeenCalledWith({ id: 'r-nova', organization_id: 'org-a', alvo: 'conta_pagar' }));
        // continua aberto, agora editando a régua criada, com as etapas
        expect(await within(dialogo).findByText('Vence em 3 dias')).toBeTruthy();
        expect(within(dialogo).getByText('Vence hoje')).toBeTruthy();
    });

    it('a linha de outra régua abre o Sheet com as etapas', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        await user.click(await screen.findByText('Tarefas atrasadas'));
        const dialogo = await screen.findByRole('dialog');
        expect(within(dialogo).getByDisplayValue('Tarefas atrasadas')).toBeTruthy();
        expect(within(dialogo).getByText(/3 dias depois do prazo, às 08:00, por e-mail; repete a cada 7 dias/)).toBeTruthy();
    });

    it('sem a permissão: gravar desligado, com o motivo', async () => {
        comPapel('member');
        const user = userEvent.setup();
        montar();
        const linha = (await screen.findByText('Tarefas atrasadas')).closest('tr')!;
        const nova = screen.getByRole('button', { name: 'Nova régua' }) as HTMLButtonElement;
        expect(nova.disabled).toBe(true);
        expect(nova.closest('[title]')?.getAttribute('title')).toMatch(/Cobrança automática · editar/);
        const sw = within(linha).getByRole('checkbox', { name: /Régua Tarefas atrasadas/ }) as HTMLInputElement;
        expect(sw.disabled).toBe(true);
        await user.click(within(linha).getByText('Tarefas atrasadas'));
        const dialogo = await screen.findByRole('dialog');
        const salvar = within(dialogo).getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement;
        expect(salvar.disabled).toBe(true);
        expect(salvar.closest('[title]')?.getAttribute('title')).toMatch(/Cobrança automática · editar/);
        expect((within(dialogo).getByRole('button', { name: 'Nova etapa' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('topo em "Todas": lê sem filtro e mostra a organização', async () => {
        comPapel('owner', {}, null);
        listReguas.mockResolvedValue([...REGUAS, { id: 'r-b', organization_id: 'org-b', nome: 'Contas da B', alvo: 'conta_pagar', ativa: true, destinatarios: [], etapas: [] }]);
        montar();
        const linhaB = (await screen.findByText('Contas da B')).closest('tr')!;
        expect(listReguas).toHaveBeenCalledWith(null);
        expect(screen.getByRole('columnheader', { name: /Organização/ })).toBeTruthy();
        expect(within(linhaB).getByText('Construtora B')).toBeTruthy();
    });
});
