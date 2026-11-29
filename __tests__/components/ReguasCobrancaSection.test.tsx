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
const criarEtapas = vi.fn();
const upsertEtapa = vi.fn();
vi.mock('../../services/dunningService', async (orig) => {
    const real = await orig<typeof import('../../services/dunningService')>();
    return {
        ...real,
        dunningService: {
            listReguas: (...a: unknown[]) => listReguas(...a),
            upsertRegua: (...a: unknown[]) => upsertRegua(...a),
            criarEtapas: (...a: unknown[]) => criarEtapas(...a),
            upsertEtapa: (...a: unknown[]) => upsertEtapa(...a),
            deleteEtapa: vi.fn(),
            deleteRegua: vi.fn(),
        },
    };
});

import ReguasCobrancaSection from '../../components/cobranca/ReguasCobrancaSection';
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
    { id: 'r-con', organization_id: 'org-a', nome: 'Boletos de fornecedor', alvo: 'conta_pagar', ativa: true, destinatarios: ['u-ana'],
        etapas: [etapa({ id: 'p1', regua_id: 'r-con', days_offset: -3 })] },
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

// 29/11 — decisão do usuário: réguas de TAREFAS em Configurações › Rotinas automáticas; contas a pagar
// (financeiro) em Financeiro › Cobrança automática. A mesma seção, com o tipo fixo de cada tela.
const montar = (alvo: 'tarefa_equipe' | 'conta_pagar' = 'tarefa_equipe') =>
    render(<ConfirmProvider><ReguasCobrancaSection alvo={alvo} /></ConfirmProvider>);

describe('ReguasCobrancaSection', () => {
    beforeEach(() => {
        localStorage.clear();
        listReguas.mockReset().mockResolvedValue(REGUAS.map(r => ({ ...r })));
        upsertRegua.mockReset().mockImplementation(async (r: ReguaCobranca) => ({ ...r, id: r.id ?? 'r-nova', etapas: undefined }));
        // Grava as etapas do rascunho como vieram (devolve com id do banco).
        criarEtapas.mockReset().mockImplementation(async (r: { id: string; organization_id: string }, lista: EtapaCobranca[]) =>
            lista.map((e, i) => ({ ...e, id: `g${i}`, regua_id: r.id, organization_id: r.organization_id })));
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

    // 29/11 (decisão do usuário: "Não quero regra em dois lugares"): esta lista é uma aba de
    // Financeiro › Cobrança automática; a régua de clientes tem a aba própria e não se repete aqui.
    it('só as réguas do tipo da tela: em tarefas, nem a de clientes nem a de contas a pagar', async () => {
        comPapel('owner');
        montar('tarefa_equipe');
        await screen.findByText('Tarefas atrasadas');
        expect(screen.queryByText('Cobrança de clientes')).toBeNull();
        expect(screen.queryByText('Boletos de fornecedor')).toBeNull();
        expect(screen.getByText('Réguas de tarefas')).toBeTruthy();
    });

    it('em contas a pagar: só as de contas a pagar', async () => {
        comPapel('owner');
        montar('conta_pagar');
        await screen.findByText('Boletos de fornecedor');
        expect(screen.queryByText('Tarefas atrasadas')).toBeNull();
        expect(screen.queryByText('Cobrança de clientes')).toBeNull();
    });

    // 29/11 — "Entregue totalmente editável… Para de entregar sistema engessado": na criação a etapa de
    // exemplo é só um RASCUNHO editável; nada fica para "depois de criar".
    it('"Nova régua": a etapa de exemplo já vem na lista, editável, e "Nova etapa" funciona antes de gravar', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        await screen.findByText('Tarefas atrasadas');
        await user.click(screen.getByRole('button', { name: 'Nova régua' }));
        const dialogo = await screen.findByRole('dialog');
        // o tipo é o da tela: nada de escolher "Para quem"
        expect(within(dialogo).queryByRole('combobox', { name: 'Para quem' })).toBeNull();
        expect((within(dialogo).getByLabelText('Nome da régua') as HTMLInputElement).value).toBe('Tarefas de equipe atrasadas');
        expect(within(dialogo).queryByText(/Depois de criar/)).toBeNull();
        const linha = (await within(dialogo).findByText('Tarefa atrasada')).closest('tr')!;
        expect((within(linha).getByRole('button', { name: 'Editar etapa' }) as HTMLButtonElement).disabled).toBe(false);
        expect((within(linha).getByRole('button', { name: 'Excluir etapa' }) as HTMLButtonElement).disabled).toBe(false);
        expect((within(dialogo).getByRole('button', { name: 'Nova etapa' }) as HTMLButtonElement).disabled).toBe(false);
        // abrir a etapa do rascunho mostra o formulário completo
        await user.click(within(linha).getByRole('button', { name: 'Editar etapa' }));
        expect(await within(dialogo).findByLabelText('Nome da etapa')).toBeTruthy();
    });

    it('"Criar régua" grava a régua e as etapas COMO FICARAM no rascunho (aqui: a de exemplo apagada)', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        await screen.findByText('Tarefas atrasadas');
        await user.click(screen.getByRole('button', { name: 'Nova régua' }));
        const dialogo = await screen.findByRole('dialog');
        const linha = (await within(dialogo).findByText('Tarefa atrasada')).closest('tr')!;
        await user.click(within(linha).getByRole('button', { name: 'Excluir etapa' }));
        expect(within(dialogo).queryByText('Tarefa atrasada')).toBeNull();
        await user.click(within(dialogo).getByRole('button', { name: 'Criar régua' }));
        await waitFor(() => expect(upsertRegua).toHaveBeenCalled());
        expect(upsertRegua.mock.calls[0][0]).toMatchObject({
            organization_id: 'org-a', alvo: 'tarefa_equipe', ativa: false, nome: 'Tarefas de equipe atrasadas',
        });
        await waitFor(() => expect(criarEtapas).toHaveBeenCalled());
        expect(criarEtapas.mock.calls[0][0]).toMatchObject({ id: 'r-nova', organization_id: 'org-a' });
        expect(criarEtapas.mock.calls[0][1]).toEqual([]);
    });

    it('"Criar régua" sem mexer grava a etapa de exemplo (sem id inventado)', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar();
        await screen.findByText('Tarefas atrasadas');
        await user.click(screen.getByRole('button', { name: 'Nova régua' }));
        const dialogo = await screen.findByRole('dialog');
        await within(dialogo).findByText('Tarefa atrasada');
        await user.click(within(dialogo).getByRole('button', { name: 'Criar régua' }));
        await waitFor(() => expect(criarEtapas).toHaveBeenCalled());
        const [gravadas] = [criarEtapas.mock.calls[0][1] as EtapaCobranca[]];
        expect(gravadas).toHaveLength(1);
        expect(gravadas[0]).toMatchObject({ name: 'Tarefa atrasada', days_offset: 3, repetir_a_cada_dias: 7 });
        expect(gravadas[0].id).toBeUndefined();
        // continua aberto, agora editando a régua criada, com a etapa gravada
        expect(await within(dialogo).findByRole('button', { name: 'Salvar alterações' })).toBeTruthy();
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

    it('contas a pagar: "Nova régua" já marca quem cria como destinatário', async () => {
        comPapel('owner');
        const user = userEvent.setup();
        montar('conta_pagar');
        await screen.findByText('Boletos de fornecedor');
        await user.click(screen.getByRole('button', { name: 'Nova régua' }));
        const dialogo = await screen.findByRole('dialog');
        expect((within(dialogo).getByLabelText('Nome da régua') as HTMLInputElement).value).toBe('Contas a pagar');
        expect((within(dialogo).getByRole('checkbox', { name: 'Ana' }) as HTMLInputElement).checked).toBe(true);
        await user.click(within(dialogo).getByRole('button', { name: 'Criar régua' }));
        await waitFor(() => expect(upsertRegua).toHaveBeenCalled());
        expect(upsertRegua.mock.calls[0][0]).toMatchObject({ alvo: 'conta_pagar', destinatarios: ['u-ana'] });
    });

    it('topo em "Todas": lê sem filtro e mostra a organização', async () => {
        comPapel('owner', {}, null);
        listReguas.mockResolvedValue([...REGUAS, { id: 'r-b', organization_id: 'org-b', nome: 'Tarefas da B', alvo: 'tarefa_equipe', ativa: true, destinatarios: [], etapas: [] }]);
        montar();
        const linhaB = (await screen.findByText('Tarefas da B')).closest('tr')!;
        expect(listReguas).toHaveBeenCalledWith(null);
        expect(screen.getByRole('columnheader', { name: /Organização/ })).toBeTruthy();
        expect(within(linhaB).getByText('Construtora B')).toBeTruthy();
    });
});
