// @vitest-environment jsdom
/**
 * Processos — a tela de editar modelo e o botão de aprovação por nível.
 * docs/planos/2026-10-04-processos-modelo-dono-alcada.md
 *
 * O service é simulado (o motor tem o próprio teste em
 * __tests__/processServiceModeloAlcada.test.ts); aqui se prova o que só a tela
 * faz: mostrar "Sem dono", abrir o modelo gravado no formulário, recusar
 * salvar modelo automático sem dono COM o motivo, mandar as etapas com id, e
 * mostrar o nível 2 desabilitado — com o motivo — para quem aprovou o nível 1.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, afterEach, beforeEach } from 'vitest';

const TEMPLATE = {
    id: 'tpl', name: 'Aprovação de pagamento de fornecedor', category: 'Financeiro',
    status: 'ATIVO', version: 1, criticality: 'MEDIA', trigger_type: 'EVENTO', trigger_event_key: 'purchase_order.received',
    created_at: '', updated_at: '',
};
const USO = { organization_id: 'org', process_template_id: 'tpl', ativo: true, owner_user_id: null, trigger_min_amount: null };
const ETAPAS = [
    { id: 's1', process_template_id: 'tpl', name: 'Conferência Fiscal', step_type: 'document', order_index: 0, is_required: true,
      requires_document: true, can_skip: false, sla_hours: 24, condition: null, created_at: '', updated_at: '' },
    { id: 's2', process_template_id: 'tpl', name: 'Aprovação Financeira', step_type: 'approval', order_index: 1, is_required: true,
      requires_document: false, can_skip: false, sla_hours: 48, condition: null, created_at: '', updated_at: '' },
];
const MEMBROS = [{ userId: 'u-ana', name: 'Ana', email: 'ana@x' }, { userId: 'u-eu', name: 'Eu', email: 'eu@x' }];

const svc = vi.hoisted(() => ({
    listTemplateUses: vi.fn(), listTemplatesInUse: vi.fn(), openTemplate: vi.fn(), saveTemplateUse: vi.fn(),
    listTemplates: vi.fn(), getTemplateSteps: vi.fn(), updateTemplate: vi.fn(), createTemplate: vi.fn(),
    listAssignableMembers: vi.fn(), listGroups: vi.fn(), listMyPendingSteps: vi.fn(), listMyPendingApprovals: vi.fn(),
    getInstance: vi.fn(), listComments: vi.fn(), approveStep: vi.fn(), submitStepApproval: vi.fn(),
}));

vi.mock('../../services/processService', async () => {
    const real = await vi.importActual<typeof import('../../services/processService')>('../../services/processService');
    return { processService: svc, problemaDoModelo: real.problemaDoModelo };
});
vi.mock('../../services/taskService', () => ({ taskService: {} }));
vi.mock('../../services/supplierService', () => ({ supplierService: { listSuppliers: vi.fn(async () => []) } }));
vi.mock('../../hooks/useOrgContext', () => ({
    useOrgWriteTarget: () => ({ resolveWriteOrg: vi.fn(async () => ({ kind: 'org', orgId: 'org' })), orgTargetModal: null }),
}));
const sessao = vi.hoisted(() => ({ email: 'desenvolvedor@alpaconstrutora.com.br' }));
vi.mock('../../store/useStore', () => ({ useStore: (sel: (s: unknown) => unknown) => sel({
    projects: [], organizations: [{ id: 'org', name: 'Org Um' }, { id: 'org2', name: 'Org Dois' }], session: { user: { email: sessao.email } },
}) }));

import ProcessosModule from '../../components/ProcessosModule';
import { ConfirmProvider } from '../../components/ui/confirm';

const montar = (organizationId = 'org') => render(
    <ConfirmProvider><ProcessosModule organizationId={organizationId} userId="u-eu" userEmail="eu@x" /></ConfirmProvider>,
);

beforeEach(() => {
    for (const f of Object.values(svc)) f.mockReset();
    svc.listTemplates.mockResolvedValue([TEMPLATE]);
    svc.getTemplateSteps.mockResolvedValue(ETAPAS);
    svc.updateTemplate.mockResolvedValue(undefined);
    svc.saveTemplateUse.mockResolvedValue(undefined);
    svc.listTemplateUses.mockResolvedValue([USO]);
    svc.openTemplate.mockImplementation(async (template, organizationId) => ({ template, steps: ETAPAS, organizationId, uso: USO, usoDasEtapas: [] }));
    sessao.email = 'desenvolvedor@alpaconstrutora.com.br';
    svc.listAssignableMembers.mockResolvedValue(MEMBROS);
    svc.listGroups.mockResolvedValue([]);
    svc.listMyPendingSteps.mockResolvedValue([]);
    svc.listMyPendingApprovals.mockResolvedValue([]);
    svc.listComments.mockResolvedValue([]);
});
afterEach(cleanup);

describe('Processos — editar modelo', () => {
    it('modelo automático sem dono aparece com o aviso; editar abre o modelo gravado', async () => {
        montar();
        fireEvent.click(screen.getByRole('button', { name: /Templates/ }));
        expect(await screen.findByText(/Sem dono: atrasos vão para os administradores/)).toBeTruthy();
        expect(screen.getByText(/Automático: Pedido de compra recebido/)).toBeTruthy();

        fireEvent.click(screen.getByTitle('Editar modelo'));
        expect(await screen.findByText('Editar modelo · v1')).toBeTruthy();
        // O formulário é preenchido no efeito de abertura — um tique depois do título.
        expect(await screen.findByDisplayValue('Conferência Fiscal')).toBeTruthy();
        expect((screen.getByDisplayValue('48') as HTMLInputElement)).toBeTruthy();
        expect(screen.getByText('Uso em Org Um')).toBeTruthy();
    });

    it('salvar automático sem dono mostra o motivo e não grava; com dono grava só o uso, sem subir a versão do modelo', async () => {
        montar();
        fireEvent.click(screen.getByRole('button', { name: /Templates/ }));
        fireEvent.click(await screen.findByTitle('Editar modelo'));
        await screen.findByDisplayValue('Conferência Fiscal');

        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        expect(await screen.findByText(/escolha o dono/)).toBeTruthy();
        expect(svc.saveTemplateUse).not.toHaveBeenCalled();

        // O seletor de dono é o que tem o placeholder "Escolha o dono…".
        const dono = screen.getAllByRole('combobox').find(s => (s as HTMLSelectElement).options[0]?.text === 'Escolha o dono…') as HTMLSelectElement;
        await waitFor(() => expect(dono.options.length).toBeGreaterThan(1));
        fireEvent.change(dono, { target: { value: 'u-ana' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

        await waitFor(() => expect(svc.saveTemplateUse).toHaveBeenCalledTimes(1));
        const [org, id, uso, etapas] = svc.saveTemplateUse.mock.calls[0];
        expect([org, id]).toEqual(['org', 'tpl']);
        expect(uso).toMatchObject({ ativo: true, owner_user_id: 'u-ana' });
        expect(etapas.map((e: { id: string; sla_hours?: number }) => [e.id, e.sla_hours])).toEqual([['s1', 24], ['s2', 48]]);
        expect(svc.updateTemplate).not.toHaveBeenCalled();
    });

    it('acesso total muda a etapa: grava o modelo e o uso', async () => {
        svc.openTemplate.mockImplementation(async (template, organizationId) => ({ template, steps: ETAPAS, organizationId, uso: { ...USO, owner_user_id: 'u-ana' }, usoDasEtapas: [] }));
        montar();
        fireEvent.click(screen.getByRole('button', { name: /Templates/ }));
        fireEvent.click(await screen.findByTitle('Editar modelo'));
        fireEvent.change(await screen.findByDisplayValue('Conferência Fiscal'), { target: { value: 'Conferir nota' } });
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(svc.saveTemplateUse).toHaveBeenCalledTimes(1));
        expect(svc.updateTemplate.mock.calls[0][0]).toBe('tpl');
        expect(svc.updateTemplate.mock.calls[0][2].map((e: { name: string }) => e.name)).toEqual(['Conferir nota', 'Aprovação Financeira']);
    });

    it('sem acesso total: o modelo fica travado com o motivo, e o uso da organização continua editável', async () => {
        sessao.email = 'gestor@x';
        montar();
        fireEvent.click(screen.getByRole('button', { name: /Templates/ }));
        const novo = await screen.findByRole('button', { name: /Novo template/ }) as HTMLButtonElement;
        expect([novo.disabled, novo.title]).toEqual([true, 'Vale para todas as organizações: só o acesso total cria, edita ou apaga']);
        fireEvent.click(screen.getByTitle('Editar modelo'));
        const etapa = await screen.findByDisplayValue('Conferência Fiscal') as HTMLInputElement;
        expect([etapa.disabled, etapa.title]).toEqual([true, novo.title]);

        fireEvent.click(screen.getByRole('checkbox', { name: 'Usar este modelo nesta organização' }));
        fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
        await waitFor(() => expect(svc.saveTemplateUse).toHaveBeenCalledTimes(1));
        expect(svc.saveTemplateUse.mock.calls[0][2]).toMatchObject({ ativo: false });
        expect(svc.updateTemplate).not.toHaveBeenCalled();
    });

    it('em "Todas" o modelo aparece uma vez, com quem o usa; organização sem uso diz que não usa', async () => {
        svc.listTemplateUses.mockResolvedValue([USO, { ...USO, organization_id: 'org2' }]);
        montar('');
        fireEvent.click(screen.getByRole('button', { name: /Templates/ }));
        expect(await screen.findByText('Em uso em: Org Dois, Org Um')).toBeTruthy();
        expect(screen.getAllByText(TEMPLATE.name)).toHaveLength(1);
        cleanup();

        svc.listTemplateUses.mockResolvedValue([]);
        montar('org3');
        fireEvent.click(screen.getByRole('button', { name: /Templates/ }));
        expect(await screen.findByText('Esta organização não usa')).toBeTruthy();
    });
});

describe('Processos — aprovação por nível', () => {
    const instancia = (chain: unknown[]) => ({
        id: 'i1', organization_id: 'org', title: 'Pedido PC-1', template_name: 'Pagamento', status: 'AGUARDANDO_APROVACAO',
        current_step_id: 'st', steps: [{
            id: 'st', process_instance_id: 'i1', template_step_id: 's2', name: 'Aprovação Financeira', step_type: 'approval',
            order_index: 0, status: 'EM_ANDAMENTO', approval_status: 'PENDENTE', approval_required_levels: 2,
            approval_chain: chain, amount: 10000, responsible_user_id: 'u-eu',
        }],
    });
    const abrir = async () => {
        svc.listMyPendingSteps.mockResolvedValue([{ id: 'st', process_instance_id: 'i1', name: 'Aprovação Financeira',
            instance_title: 'Pedido PC-1', instance_status: 'AGUARDANDO_APROVACAO', instance_priority: 'MEDIA', step_type: 'approval', status: 'EM_ANDAMENTO' }]);
        montar();
        fireEvent.click(await screen.findByText('Pedido PC-1'));
    };

    it('quem aprovou o nível 1 vê o nível 2 desabilitado, com o motivo', async () => {
        svc.getInstance.mockResolvedValue(instancia([{ level: 1, role: 'Gestor', action: 'APROVADO', approved_by: 'eu@x', approved_at: '' }]));
        await abrir();
        const botao = await screen.findByRole('button', { name: 'Aprovar nível 2 de 2' });
        expect((botao as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText('Você aprovou o nível 1. O nível 2 precisa de outra pessoa.')).toBeTruthy();
        expect(screen.getByText(/Valor R\$\s*10\.000,00 · alçada de 2 níveis/)).toBeTruthy();
    });

    it('outra pessoa aprova o nível 2: o botão chama approveStep sem nível fixo', async () => {
        svc.getInstance.mockResolvedValue(instancia([{ level: 1, role: 'Gestor', action: 'APROVADO', approved_by: 'ana@x', approved_at: '' }]));
        svc.approveStep.mockResolvedValue(undefined);
        await abrir();
        const botao = await screen.findByRole('button', { name: 'Aprovar nível 2 de 2' });
        expect((botao as HTMLButtonElement).disabled).toBe(false);
        fireEvent.click(botao);
        await waitFor(() => expect(svc.approveStep).toHaveBeenCalledWith('st', 'i1', 'eu@x'));
    });
});
