// @vitest-environment jsdom
/**
 * Financeiro › Cobrança automática — a régua de CLIENTES (continua sendo editada aqui; decisão 1
 * do plano docs/planos/2026-11-29-reguas-cobranca.md).
 *
 * O que trava:
 *   1. sem "Cobrança automática · editar" na organização: todo botão de gravar desligado, com o motivo;
 *   2. com a permissão: "Nova etapa" abre o formulário e grava na organização do topo;
 *   3. Histórico: o canal (E-mail / WhatsApp) e os status novos por extenso ("Cliente sem contato",
 *      "Na fila do WhatsApp"); lê só os envios da régua de clientes.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { DunningEvent, EtapaCobranca, ReguaCobranca } from '../../services/dunningService';

const listRules = vi.fn();
const listReguasDeClientes = vi.fn();
const listReguas = vi.fn();
const listEvents = vi.fn();
const upsertRule = vi.fn();
const upsertRegua = vi.fn();
const triggerManual = vi.fn();
vi.mock('../../services/dunningService', async (orig) => {
    const real = await orig<typeof import('../../services/dunningService')>();
    return {
        ...real,
        dunningService: {
            listRules: (...a: unknown[]) => listRules(...a),
            listReguasDeClientes: (...a: unknown[]) => listReguasDeClientes(...a),
            listReguas: (...a: unknown[]) => listReguas(...a),
            listEvents: (...a: unknown[]) => listEvents(...a),
            upsertRule: (...a: unknown[]) => upsertRule(...a),
            upsertRegua: (...a: unknown[]) => upsertRegua(...a),
            deleteRule: vi.fn(),
            seedDefaults: vi.fn(),
            triggerManual: (...a: unknown[]) => triggerManual(...a),
        },
    };
});

import DunningModule from '../../components/DunningModule';
import { ConfirmProvider } from '../../components/ui/confirm';
import { useStore } from '../../store/useStore';

const etapa = (p: Partial<EtapaCobranca> = {}): EtapaCobranca => ({
    id: 'e1', organization_id: 'org-a', regua_id: 'r-cli', name: 'Lembrete 7 dias antes', days_offset: -7, trigger_hour: 9,
    canais: ['email'], subject_template: 'A', body_template: 'B', whatsapp_template: null,
    repetir_a_cada_dias: null, repetir_vezes: null, is_active: true, sort_order: 10, ...p,
});
const reguaCli: ReguaCobranca = { id: 'r-cli', organization_id: 'org-a', nome: 'Cobrança de clientes', alvo: 'titulo_receber', ativa: true, destinatarios: [] };

function comPapel(role: string, permissions: Record<string, unknown> = {}) {
    useStore.setState({
        activeOrganizationId: 'org-a',
        activeEmpresaId: null,
        organizations: [{ id: 'org-a', name: 'Construtora A', address: {}, members: [{ id: 'm1', name: 'Ana', email: 'ana@x.com', role, joinedAt: '', userId: 'u1', permissions }] }] as never,
        currentProfile: { ...useStore.getState().currentProfile, email: 'ana@x.com' },
        session: null,
    });
}

const montar = () => render(<ConfirmProvider><DunningModule /></ConfirmProvider>);

describe('DunningModule', () => {
    beforeEach(() => {
        localStorage.clear();
        listRules.mockReset().mockResolvedValue([etapa()]);
        listReguasDeClientes.mockReset().mockResolvedValue([reguaCli]);
        listReguas.mockReset().mockResolvedValue([
            { ...reguaCli, etapas: [etapa()] },
            { id: 'r-tar', organization_id: 'org-a', nome: 'Tarefas atrasadas', alvo: 'tarefa_equipe', ativa: false, destinatarios: [],
                etapas: [etapa({ id: 't1', regua_id: 'r-tar', days_offset: 3, repetir_a_cada_dias: 7 })] },
            { id: 'r-con', organization_id: 'org-a', nome: 'Boletos de fornecedor', alvo: 'conta_pagar', ativa: true, destinatarios: ['u1'],
                etapas: [etapa({ id: 'p1', regua_id: 'r-con', days_offset: -3 })] },
        ]);
        listEvents.mockReset().mockResolvedValue([]);
        upsertRule.mockReset().mockImplementation(async (e: EtapaCobranca) => ({ ...e, id: e.id ?? 'nova' }));
        upsertRegua.mockReset();
        triggerManual.mockReset();
    });

    it('sem a permissão de editar: gravar desligado, com o motivo', async () => {
        comPapel('member');
        montar();
        await screen.findByText('Lembrete 7 dias antes');
        await waitFor(() => expect(listRules).toHaveBeenCalledWith('org-a'));
        for (const nome of ['Nova etapa', 'Executar agora']) {
            const b = screen.getByRole('button', { name: nome }) as HTMLButtonElement;
            expect(b.disabled).toBe(true);
            expect(b.closest('[title]')?.getAttribute('title')).toMatch(/Cobrança automática · editar/);
        }
        const interruptor = screen.getByRole('checkbox', { name: /Etapa Lembrete 7 dias antes/ }) as HTMLInputElement;
        expect(interruptor.disabled).toBe(true);
        const editar = screen.getByRole('button', { name: /Ver etapa/ });
        // editar continua abrindo (para ler), mas o formulário não grava
        await userEvent.setup().click(editar);
        expect((await screen.findByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('owner sem nada gravado: "Nova etapa" grava na organização do topo', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        await screen.findByText('Lembrete 7 dias antes');
        await user.click(screen.getByRole('button', { name: 'Nova etapa' }));
        await user.type(await screen.findByLabelText('Nome da etapa'), 'Faltam 2 dias');
        await user.click(screen.getByRole('button', { name: 'Criar etapa' }));
        await waitFor(() => expect(upsertRule).toHaveBeenCalled());
        expect(upsertRule.mock.calls[0][0]).toMatchObject({ organization_id: 'org-a', name: 'Faltam 2 dias' });
        expect(await screen.findByText('Faltam 2 dias')).toBeTruthy();
    });

    it('Histórico mostra o canal e os status novos por extenso', async () => {
        comPapel('owner');
        const ev = (p: Partial<DunningEvent>): DunningEvent => ({
            id: 'ev', organization_id: 'org-a', transaction_id: null, rule_id: 'e1', channel: 'email', status: 'sent',
            sent_at: '2026-11-29T12:00:00Z', party_name: 'João', amount: 100, due_date: '2026-11-30', ...p,
        });
        listEvents.mockResolvedValue([
            ev({ id: 'a', status: 'sem_contato', channel: 'whatsapp', error_message: 'sem telefone cadastrado', party_name: 'Maria' }),
            ev({ id: 'b', status: 'na_fila', channel: 'whatsapp', destinatario: '5535999990000', party_name: 'Pedro' }),
            ev({ id: 'c', status: 'sent', channel: 'email', destinatario: 'joao@x.com' }),
        ]);
        const user = userEvent.setup();
        montar();
        await user.click(await screen.findByRole('tab', { name: 'Histórico' }));
        const linhaMaria = (await screen.findByText('Maria')).closest('tr')!;
        expect(within(linhaMaria).getByText('Cliente sem contato')).toBeTruthy();
        expect(within(linhaMaria).getByText('WhatsApp')).toBeTruthy();
        expect(within(linhaMaria).getByText('sem telefone cadastrado')).toBeTruthy();
        expect(within(screen.getByText('Pedro').closest('tr')!).getByText('Na fila do WhatsApp')).toBeTruthy();
        expect(within(screen.getByText('João').closest('tr')!).getByText('E-mail')).toBeTruthy();
        // Financeiro: o histórico é das réguas financeiras (clientes e contas a pagar); tarefas não entram.
        expect(listEvents).toHaveBeenCalledWith('org-a', expect.objectContaining({ alvos: ['titulo_receber', 'conta_pagar'] }));
    });

    // 29/11 — decisão do usuário: o financeiro fica no Financeiro (clientes e contas a pagar); as réguas de
    // TAREFAS ficam em Configurações › Rotinas automáticas ("Tarefas não tem nenhuma relação com financeiro").
    it('aba "Contas a pagar": só as réguas de contas a pagar — tarefas não aparecem no Financeiro', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        expect(await screen.findByRole('tab', { name: 'Clientes' })).toBeTruthy();
        expect(screen.queryByRole('tab', { name: /Tarefas/ })).toBeNull();
        await user.click(screen.getByRole('tab', { name: 'Contas a pagar' }));
        expect(await screen.findByText('Boletos de fornecedor')).toBeTruthy();
        expect(screen.queryByText('Tarefas atrasadas')).toBeNull();
        expect(screen.queryByText('Cobrança de clientes')).toBeNull();
        expect(screen.getByRole('button', { name: /Nova régua/ })).toBeTruthy();
        expect(listReguas).toHaveBeenCalledWith('org-a');
    });
});
