// @vitest-environment jsdom
/**
 * Qualidade SiAC fase 3a — Task 5: o comprador marca, por item do pedido, qual material
 * controlado (lista do SGQ da organização do pedido) o item é. O recebimento (Task 6) exige a
 * ficha do material quando o item está marcado.
 *
 * - O campo "Material controlado" vem preenchido pela sugestão (código do item entre os códigos
 *   do material, ou recebimentos anteriores) — confirmar grava `controlledItemId`.
 * - Reabrir e salvar de novo NÃO apaga a marca (`PedidoItemGravado` carrega o campo).
 * - SGQ sem materiais controlados → o campo não aparece (ausente, não desligado).
 * - Organização: a da obra do pedido novo (sem obra, a do topo — REGRA #5); pedido existente,
 *   a do próprio pedido.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

const OBRAS = [{ id: 'obra-1', name: 'Obra Alfa', organization_id: 'org-1', settings: {} }];
const ORCAMENTO = [
    { id: 'b1', quantity: 8, sinapiItem: { code: 'ORC-2', description: 'Brita 1', unit: 'M3', price: 30, type: 'INPUT' } },
];

const MATERIAIS = vi.hoisted(() => ({
    lista: [] as Array<Record<string, unknown>>,
    anteriores: [] as Array<Record<string, unknown>>,
}));
const material = (id: string, nome: string, codigos: string[]) => ({
    id, organization_id: 'org-1', tipo: 'MATERIAL', nome, etapa: null, origem: 'PROPRIO', anexo4_numero: null,
    chave_padrao: null, substitui_item_id: null, situacao: 'ATIVO', justificativa: null, procedure_document_id: null,
    training_course_id: null, ordem: 1, codigos,
});

vi.mock('../../services/qualidadeSiacService', () => ({
    qualidadeSiacService: {
        materiaisParaPedido: vi.fn(async () => MATERIAIS.lista),
        sugestoesDeRecebimentos: vi.fn(async () => MATERIAIS.anteriores),
    },
}));
vi.mock('../../services/pedidoPreferenciasService', () => ({
    pedidoPreferenciasService: { ler: vi.fn(async () => ({ empresa: {}, pessoal: {} })) },
}));
vi.mock('../../services/supplierService', () => ({
    supplierService: { listSuppliers: vi.fn(async () => [{ id: 'forn-1', name: 'Fornecedor Um' }]) },
    getSupplierDisplayName: (s: { name: string }) => s.name,
}));
vi.mock('../../services/projectService', () => ({
    projectService: {
        listProjects: vi.fn(async () => OBRAS),
        loadProject: vi.fn(async (id: string) => ({ ...OBRAS.find(o => o.id === id)!, budget: [] })),
    },
}));
vi.mock('../../services/empreendimentoService', () => ({
    empreendimentoService: {
        list: vi.fn(async () => []),
        mapObrasToEmpreendimentos: vi.fn(async () => ({})),
    },
}));
vi.mock('../../services/budgetResolver', () => ({ resolveProjectBudget: vi.fn(async () => ({ budget: ORCAMENTO })) }));
vi.mock('../../services/orderService', () => ({
    orderService: {
        listOrders: vi.fn(async () => []),
        getOrderById: vi.fn(async () => null),
        updateOrder: vi.fn(async () => ({ version: 2 })),
        createOrder: vi.fn(async () => ({ id: 'novo' })),
    },
}));
vi.mock('../../services/sinapiService', () => ({ sinapiService: { getItemsByCodes: vi.fn(async () => []) } }));
vi.mock('../../services/financialRegistryService', () => ({
    financialRegistryService: { listPaymentAccounts: vi.fn(async () => []), listPlanoContas: vi.fn(async () => []) },
}));
vi.mock('../../services/costCenterService', () => ({ costCenterService: { list: vi.fn(async () => []) } }));
vi.mock('../../services/orderNumberRegenService', () => ({
    getOrderNumberLockReason: vi.fn(async () => null),
    regenerateOrderNumber: vi.fn(async () => 'X'),
}));
vi.mock('../../hooks/useEquivalencias', () => ({ useEquivalencias: () => ({ equivalencias: new Map(), recarregar: () => undefined }) }));
vi.mock('../../hooks/useOrgContext', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../hooks/useOrgContext')>()),
    useOrgContext: () => ({ orgId: 'org-topo' }),
}));
vi.mock('../../components/SupplierSelect', () => ({
    default: ({ onChange }: { onChange: (id: string) => void }) => <button type="button" onClick={() => onChange('forn-1')}>escolher fornecedor</button>,
}));
vi.mock('../../components/CostCenterSelect', () => ({ default: () => <div /> }));
vi.mock('../../components/PlanoContasSelect', () => ({ default: () => <div /> }));
vi.mock('../../components/DatabasePickerModal', () => ({ default: () => null }));

import { orderService } from '../../services/orderService';
import { qualidadeSiacService } from '../../services/qualidadeSiacService';
import SupplyChainOrderForm from '../../components/SupplyChainOrderForm';
import { ConfirmProvider } from '../../components/ui/confirm';
import { marcaAoSalvar, comMarca } from '../../utils/qualidadeSiac';

function campo(rotulo: string): HTMLSelectElement {
    const label = screen.getAllByText(rotulo).find(el => el.tagName === 'LABEL');
    if (!label) throw new Error(`rótulo "${rotulo}" não encontrado`);
    return label.parentElement!.querySelector('select, input') as HTMLSelectElement;
}

const linhaDaLista = (texto: string) => {
    const tabela = screen.getByText('Itens do pedido').closest('.overflow-hidden')!;
    return within(tabela as HTMLElement).getByText(texto).closest('tr')!;
};

async function novoPedidoComBrita() {
    render(
        <ConfirmProvider>
            <SupplyChainOrderForm onBack={() => {}} onSave={() => {}} />
        </ConfirmProvider>
    );
    await waitFor(() => expect(campo('Obra').querySelector('option[value="obra-1"]')).toBeTruthy());
    fireEvent.change(campo('Obra'), { target: { value: 'obra-1' } });
    fireEvent.click(await screen.findByRole('button', { name: /Item do orçamento/ }));
    fireEvent.click(within((await screen.findByText('Brita 1')).closest('tr')!).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Adicionar 1 item/ }));
    await waitFor(() => expect(screen.queryByText('Itens do orçamento da obra')).toBeNull());
}

async function salvarNovo() {
    fireEvent.click(screen.getByText('escolher fornecedor'));
    fireEvent.change(campo('Data de Entrega'), { target: { value: '2026-12-10' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar pedido/ }));
    await waitFor(() => expect(orderService.createOrder).toHaveBeenCalled());
    return (vi.mocked(orderService.createOrder).mock.calls[0][0] as { items: Array<Record<string, unknown>> }).items;
}

describe('Pedido › material controlado no item', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        MATERIAIS.lista = [material('mat-brita', 'Brita', ['ORC-2']), material('mat-areia', 'Areia', [])];
        MATERIAIS.anteriores = [];
    });

    it('a sugestão aparece no item (código do item entre os códigos do material) e confirmar grava controlledItemId', async () => {
        await novoPedidoComBrita();
        // A lista vem do SGQ da organização DA OBRA do pedido novo (não do topo).
        expect(qualidadeSiacService.materiaisParaPedido).toHaveBeenCalledWith('org-1');
        expect(within(linhaDaLista('Brita 1')).queryByText('controlado')).toBeNull();

        fireEvent.click(within(linhaDaLista('Brita 1')).getAllByRole('button')[0]);
        const campoMaterial = screen.getByLabelText('Material controlado') as HTMLInputElement;
        expect(campoMaterial.value).toBe('Brita');
        expect(screen.getByText(/^Sugerido pelo código/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Salvar Alterações/ }));

        await waitFor(() => expect(within(linhaDaLista('Brita 1')).getByText('controlado')).toBeTruthy());
        const itens = await salvarNovo();
        expect(itens).toEqual([expect.objectContaining({ code: 'ORC-2', controlledItemId: 'mat-brita', total: 240 })]);
    });

    it('sem confirmar no item, a sugestão não vira marca', async () => {
        await novoPedidoComBrita();
        const itens = await salvarNovo();
        expect(itens[0]).not.toHaveProperty('controlledItemId');
    });

    it('avulso: sugestão pelos recebimentos anteriores (mesma descrição) e trocar à mão pelo seletor', async () => {
        MATERIAIS.anteriores = [{ code: null, description: 'areia média lavada', controlledItemId: 'mat-areia', em: '2026-11-01T10:00:00Z' }];
        await novoPedidoComBrita();
        fireEvent.click(screen.getByRole('button', { name: /Item avulso/ }));
        fireEvent.change(screen.getByPlaceholderText('Descrição do material ou serviço'), { target: { value: 'Areia média lavada' } });
        const campoMaterial = screen.getByLabelText('Material controlado') as HTMLInputElement;
        expect(campoMaterial.value).toBe('Areia');

        // Escolher outro material no seletor pesquisável.
        fireEvent.change(campoMaterial, { target: { value: 'bri' } });
        fireEvent.click(await screen.findByRole('option', { name: /Brita/ }));
        expect((screen.getByLabelText('Material controlado') as HTMLInputElement).value).toBe('Brita');
        // Unidade do modal (o único <select> com a lista de unidades).
        const unidade = screen.getAllByRole('combobox').find(e => e.tagName === 'SELECT' && e.querySelector('option[value="m³"]')) as HTMLSelectElement;
        fireEvent.change(unidade, { target: { value: 'm³' } });
        fireEvent.click(screen.getByRole('button', { name: /Adicionar Item/ }));
        await waitFor(() => expect(within(linhaDaLista('Areia média lavada')).getByText('controlado')).toBeTruthy());

        const itens = await salvarNovo();
        expect(itens).toEqual(expect.arrayContaining([
            expect.objectContaining({ description: 'Areia média lavada', controlledItemId: 'mat-brita', avulso: true }),
        ]));
    });

    it('reabrir e salvar mantém a marca dos itens (orçamento e avulso) e o total continua número', async () => {
        vi.mocked(orderService.listOrders).mockResolvedValue([{
            id: 'p1', number: 'PC-1', supplierId: 'forn-1', projectId: 'obra-1', organizationId: 'org-1',
            status: 'Rascunho', version: 1, deliveryDate: '2026-12-10',
            items: [
                { code: 'ORC-2', description: 'Brita 1', unit: 'M3', quantity: 8, unitPrice: 30, total: 240, controlledItemId: 'mat-brita' },
                { code: '', description: 'Areia média', unit: 'm³', quantity: 2, unitPrice: 100, total: 200, avulso: true, controlledItemId: 'mat-areia' },
                { code: '', description: 'Prego', unit: 'kg', quantity: 1, unitPrice: 10, total: 10, avulso: true },
            ],
        }] as never);
        render(
            <ConfirmProvider>
                <SupplyChainOrderForm onBack={() => {}} onSave={() => {}} editingOrderId="p1" />
            </ConfirmProvider>
        );
        await waitFor(() => expect(within(linhaDaLista('Brita 1')).getByText('controlado')).toBeTruthy());
        expect(within(linhaDaLista('Areia média')).getByText('controlado')).toBeTruthy();
        expect(within(linhaDaLista('Prego')).queryByText('controlado')).toBeNull();
        // Pedido existente: a organização é a do próprio pedido.
        expect(qualidadeSiacService.materiaisParaPedido).toHaveBeenCalledWith('org-1');
        // …e nunca a do topo enquanto o pedido ainda carrega.
        expect(qualidadeSiacService.materiaisParaPedido).not.toHaveBeenCalledWith('org-topo');

        fireEvent.click(screen.getByRole('button', { name: /Salvar pedido/ }));
        await waitFor(() => expect(orderService.updateOrder).toHaveBeenCalled());
        const itens = (vi.mocked(orderService.updateOrder).mock.calls[0][1] as { items: Array<Record<string, unknown>> }).items;
        expect(itens).toEqual([
            expect.objectContaining({ code: 'ORC-2', controlledItemId: 'mat-brita', total: 240 }),
            expect.objectContaining({ description: 'Areia média', controlledItemId: 'mat-areia', total: 200 }),
            expect.objectContaining({ description: 'Prego', total: 10 }),
        ]);
        expect(itens[2]).not.toHaveProperty('controlledItemId');
        for (const i of itens) expect(typeof i.total).toBe('number');
    });

    it('SGQ sem materiais controlados: o campo não aparece no item', async () => {
        MATERIAIS.lista = [];
        await novoPedidoComBrita();
        fireEvent.click(within(linhaDaLista('Brita 1')).getAllByRole('button')[0]);
        expect(await screen.findByPlaceholderText('Descrição do material ou serviço')).toBeTruthy();
        expect(screen.queryByLabelText('Material controlado')).toBeNull();
        expect(screen.queryByText('Material controlado')).toBeNull();
    });
});

describe('marca do item ao salvar (edição do item no detalhe e no formulário)', () => {
    it('marca já decidida vale como está; sem decisão vale a sugestão; sem nada, a chave nem entra', () => {
        expect(marcaAoSalvar('mat-1', null)).toBe('mat-1');
        expect(marcaAoSalvar(null, { id: 'mat-2' })).toBeNull();
        expect(marcaAoSalvar(undefined, { id: 'mat-2' })).toBe('mat-2');
        expect(marcaAoSalvar(undefined, null)).toBeUndefined();
    });

    it('campo fora da tela (coluna Descrição escondida no detalhe): a sugestão não vira marca; a decidida fica', () => {
        expect(marcaAoSalvar(undefined, { id: 'mat-2' }, false)).toBeUndefined();
        expect(marcaAoSalvar('mat-1', { id: 'mat-2' }, false)).toBe('mat-1');
        expect(marcaAoSalvar(null, { id: 'mat-2' }, false)).toBeNull();
        expect(marcaAoSalvar(undefined, { id: 'mat-2' }, true)).toBe('mat-2');
    });

    it('comMarca: undefined não mexe no item (salvar de novo não apaga); valor grava, null desmarca', () => {
        const item = { code: 'A', total: 10, controlledItemId: 'mat-1' as string | null };
        expect(comMarca(item, undefined)).toBe(item);
        expect(comMarca({ code: 'B', total: 5 }, 'mat-3')).toEqual({ code: 'B', total: 5, controlledItemId: 'mat-3' });
        expect(comMarca(item, null)).toEqual({ code: 'A', total: 10, controlledItemId: null });
    });
});
