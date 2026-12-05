// @vitest-environment jsdom
/**
 * Qualidade SiAC, fase 3a — Task 7: aba "Não conformidades" (`NaoConformidades`)
 * (docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md, Task 7).
 * Serviços simulados: aqui se prova o que a TELA faz com o que eles devolvem.
 *
 *  (a) material retido aparece ACIMA da tabela ("Retido aguardando decisão"), com "Decidir";
 *  (b) "Decidir" desligado sem `canReleaseQualitySystem` na organização DONA do material, com
 *      `MOTIVO_SEM_LIBERACAO` no `title` alcançável; ligado para quem tem;
 *  (c) decidir chama `decidirRetido` (Devolver; Aceitar com restrição exige o texto);
 *  (d) decisão que fecha o pedido (Entregue → Recebido) aplica os efeitos do status; sem fechar, não;
 *  (e) NC de recebimento: Sheet com o tratamento da fase 2 — encerrar SEM foto (o aviso no lugar)
 *      chama `encerrarNC`; verificar eficácia chama `registrarEficacia`;
 *  (f) NC de OE só leva à OE (deep-link para o Controle Operacional), sem tratar aqui.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { ItemControlado, NcDaQualidade } from '../../types/qualidadeSiac';
import { motivoSemDecidirRetido } from '../../utils/permissaoQualidadeSiac';

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

const ncsDaQualidade = vi.fn();
const decidirRetido = vi.fn();
const pedidoDoLote = vi.fn();
vi.mock('../../services/qualidadeSiacService', () => ({
    qualidadeSiacService: {
        ncsDaQualidade: (...a: unknown[]) => ncsDaQualidade(...a),
        decidirRetido: (...a: unknown[]) => decidirRetido(...a),
        pedidoDoLote: (...a: unknown[]) => pedidoDoLote(...a),
    },
}));

const aplicarEfeitosDoStatus = vi.fn();
vi.mock('../../services/orderService', () => ({
    orderService: { aplicarEfeitosDoStatus: (...a: unknown[]) => aplicarEfeitosDoStatus(...a) },
}));

const lerNC = vi.fn();
const encerrarNC = vi.fn();
const registrarEficacia = vi.fn();
const listarHistoricoNC = vi.fn();
const enviarFotoEvidencia = vi.fn();
vi.mock('../../services/workOrderService', () => ({
    workOrderService: {
        lerNC: (...a: unknown[]) => lerNC(...a),
        encerrarNC: (...a: unknown[]) => encerrarNC(...a),
        registrarEficacia: (...a: unknown[]) => registrarEficacia(...a),
        listarHistoricoNC: (...a: unknown[]) => listarHistoricoNC(...a),
        enviarFotoEvidencia: (...a: unknown[]) => enviarFotoEvidencia(...a),
    },
}));

import { useStore } from '../../store/useStore';
import { ConfirmProvider } from '../../components/ui/confirm';
import { NaoConformidades } from '../../components/qualidade/NaoConformidades';
import { AVISO_SEM_FOTO_NC_RECEBIMENTO } from '../../components/NaoConformidadeTratamento';

const ncRecebimento = (p: Partial<NcDaQualidade>): NcDaQualidade => ({
    id: 'nc-r', origem: 'RECEBIMENTO', work_order_id: null, receipt_quality_id: 'q-1', organization_id: 'org-a',
    organizacao: 'Construtora A', controlled_item_id: 'm1', item_nome: 'Cimento CP-II', item_tipo: 'MATERIAL',
    fornecedor: 'Votorantim', obra: 'Residencial Sol', pedido_numero: 'PC-01-0007', description: '20 sacos empedrados',
    severity: 'moderate', status: 'open', eficacia: null, created_at: '2026-12-03T10:00:00Z', closed_at: null,
    destino: 'devolvido', quantidade_reprovada: 20, restricao: null, ...p,
});

const ncOE = (p: Partial<NcDaQualidade> = {}): NcDaQualidade => ({
    id: 'nc-oe', origem: 'OE', work_order_id: 'wo-1', receipt_quality_id: null, organization_id: 'org-a',
    organizacao: 'Construtora A', controlled_item_id: 's1', item_nome: 'Alvenaria', item_tipo: 'SERVICO',
    fornecedor: null, obra: 'Residencial Sol', pedido_numero: null, description: 'Prumo fora da tolerância',
    severity: 'major', status: 'in_treatment', eficacia: null, created_at: '2026-12-02T10:00:00Z', closed_at: null,
    destino: null, quantidade_reprovada: null, restricao: null, ...p,
});

const material = (p: Partial<ItemControlado> = {}): ItemControlado => ({
    id: 'm1', organization_id: 'org-a', tipo: 'MATERIAL', nome: 'Cimento CP-II', etapa: null, origem: 'PROPRIO',
    anexo4_numero: null, chave_padrao: null, substitui_item_id: null, situacao: 'ATIVO', justificativa: null,
    procedure_document_id: null, training_course_id: null, ordem: 1, codigos: [], ...p,
});

/** A NC completa como `non_conformances` a devolve (o que o tratamento lê). */
const ncCompleta = (p: Record<string, unknown> = {}) => ({
    id: 'nc-r', work_order_id: null, receipt_quality_id: 'q-1', description: '20 sacos empedrados', severity: 'moderate',
    status: 'open', due_date: null, corrective_action: null, causa: null, eficacia: null, eficacia_em: null,
    eficacia_por: null, eficacia_motivo: null, resolution_evidence_id: null, created_at: '2026-12-03T10:00:00Z',
    closed_at: null, ...p,
});

const PEDIDO = { id: 'po-7', number: 'PC-01-0007', supplier_id: 'sup-1', organization_id: 'org-a', empresa_id: null, project_id: 'p1' };

/** Ana na Construtora A: `papel` e permissões dela lá. */
const ana = (role: string, permissions: Record<string, unknown> = {}) => useStore.setState({
    session: { user: { id: 'u-ana', email: 'ana@alpa.com' } } as never,
    organizations: [
        { id: 'org-a', name: 'Construtora A', address: {}, members: [{ id: 'm-1', userId: 'u-ana', name: 'Ana', email: 'ana@alpa.com', role, permissions }] },
    ] as never,
});

const montar = (itens: ItemControlado[] = [material()]) => render(
    <ConfirmProvider>
        <NaoConformidades sgqs={['org-a']} itens={itens} nomesDasOrgs={{ 'org-a': 'Construtora A' }} />
    </ConfirmProvider>,
);

/** O `title` do invólucro que diz por que o botão está desligado. */
const motivo = (el: HTMLElement) => el.closest('[title]')?.getAttribute('title') ?? '';

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    ncsDaQualidade.mockResolvedValue([]);
    decidirRetido.mockResolvedValue(undefined);
    pedidoDoLote.mockResolvedValue({ ...PEDIDO, status: 'Entregue' });
    aplicarEfeitosDoStatus.mockResolvedValue({});
    lerNC.mockResolvedValue(ncCompleta());
    encerrarNC.mockResolvedValue(undefined);
    registrarEficacia.mockResolvedValue(undefined);
    listarHistoricoNC.mockResolvedValue([]);
    ana('admin');
});

describe('Qualidade — aba Não conformidades (fase 3a)', () => {
    it('(a) retido aguardando decisão aparece ACIMA da tabela, com "Decidir"; a tabela tem as NCs', async () => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ id: 'nc-ret', destino: 'retido', receipt_quality_id: 'q-ret' }), ncOE()]);
        montar();
        await waitFor(() => expect(ncsDaQualidade).toHaveBeenCalledWith('org-a'));
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        expect(within(bloco).getByText(/Cimento CP-II/)).toBeTruthy();
        expect(within(bloco).getByText(/20 reprovad/)).toBeTruthy();
        expect(within(bloco).getByRole('button', { name: /Decidir/ })).toBeTruthy();
        const tabela = screen.getByRole('table');
        // nada abaixo de tabela: o bloco vem antes dela no documento
        expect(bloco.compareDocumentPosition(tabela) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(within(tabela).getByText('Prumo fora da tolerância')).toBeTruthy();
        expect(within(tabela).getByText('20 sacos empedrados')).toBeTruthy();
        expect(within(tabela).getByText('Votorantim')).toBeTruthy();
    });

    it('(b) sem "Qualidade — aprovar inspeção" na organização dona do material: "Decidir" desligado com o motivo', async () => {
        ana('member', { canReleaseQualitySystem: false });
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido' })]);
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        const decidir = within(bloco).getByRole('button', { name: /Decidir/ }) as HTMLButtonElement;
        expect(decidir.disabled).toBe(true);
        // Motivo próprio do retido (não o da inspeção de serviço), com a organização dona do SGQ.
        expect(motivo(decidir)).toBe(motivoSemDecidirRetido('Construtora A'));
        expect(motivo(decidir)).toBe('Sem permissão para decidir o material retido: peça a permissão "Qualidade — aprovar inspeção" em Construtora A a um administrador.');
        await userEvent.click(decidir);
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('(b) com a permissão na organização dona do material: "Decidir" ligado', async () => {
        ana('member', { canReleaseQualitySystem: true });
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido' })]);
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        expect((within(bloco).getByRole('button', { name: /Decidir/ }) as HTMLButtonElement).disabled).toBe(false);
    });

    it('(c) Devolver: confirma e chama decidirRetido(lote, "devolvido"); recarrega a lista', async () => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido' })]);
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        await userEvent.click(within(bloco).getByRole('button', { name: /Decidir/ }));
        const sheet = await screen.findByRole('dialog', { name: /Decidir o material retido/ });
        await userEvent.click(within(sheet).getByRole('button', { name: 'Devolver' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Devolver o material' }));
        await waitFor(() => expect(decidirRetido).toHaveBeenCalledWith('q-1', 'devolvido'));
        await waitFor(() => expect(ncsDaQualidade).toHaveBeenCalledTimes(2));
    });

    it('(c) Aceitar com restrição: desligado sem o texto (diz por quê); com ele, chama decidirRetido com a restrição', async () => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido' })]);
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        await userEvent.click(within(bloco).getByRole('button', { name: /Decidir/ }));
        const sheet = await screen.findByRole('dialog', { name: /Decidir o material retido/ });
        const aceitar = within(sheet).getByRole('button', { name: 'Aceitar com restrição' }) as HTMLButtonElement;
        expect(aceitar.disabled).toBe(true);
        expect(motivo(aceitar)).toMatch(/restrição/i);
        await userEvent.type(within(sheet).getByLabelText(/^Restrição/), 'Usar só em contrapiso');
        expect(aceitar.disabled).toBe(false);
        await userEvent.click(aceitar);
        await userEvent.click(await screen.findByRole('button', { name: 'Aceitar o material' }));
        await waitFor(() => expect(decidirRetido).toHaveBeenCalledWith('q-1', 'aceito_restricao', 'Usar só em contrapiso'));
    });

    /** Abre a confirmação da decisão (sem confirmar) e devolve o texto dela. */
    const textoDaConfirmacao = async (quantidade: number, botao: 'Devolver' | 'Aceitar com restrição') => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido', quantidade_reprovada: quantidade })]);
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        await userEvent.click(within(bloco).getByRole('button', { name: /Decidir/ }));
        const sheet = await screen.findByRole('dialog', { name: /Decidir o material retido/ });
        if (botao === 'Aceitar com restrição') await userEvent.type(within(sheet).getByLabelText(/^Restrição/), 'Usar só em contrapiso');
        await userEvent.click(within(sheet).getByRole('button', { name: botao }));
        const confirmar = await screen.findByRole('button', { name: botao === 'Devolver' ? 'Devolver o material' : 'Aceitar o material' });
        return (confirmar.closest('[role="dialog"], [role="alertdialog"]') ?? document.body).textContent ?? '';
    };

    it('(c) confirmação de aceitar concorda com a quantidade: 1 no singular (teste real 04/12)', async () => {
        expect(await textoDaConfirmacao(1, 'Aceitar com restrição')).toContain('1 de Cimento CP-II passa a contar como recebido, com a restrição registrada.');
    });

    it('(c) confirmação de aceitar no plural com mais de 1', async () => {
        expect(await textoDaConfirmacao(20, 'Aceitar com restrição')).toContain('20 de Cimento CP-II passam a contar como recebidos, com a restrição registrada.');
    });

    it('(c) confirmação de devolver também concorda: 1 volta e vira saldo', async () => {
        expect(await textoDaConfirmacao(1, 'Devolver')).toContain('1 de Cimento CP-II volta ao fornecedor e vira saldo do pedido');
    });

    it('(c) confirmação de devolver no plural', async () => {
        expect(await textoDaConfirmacao(20, 'Devolver')).toContain('20 de Cimento CP-II voltam ao fornecedor e viram saldo do pedido');
    });

    it('(d) a decisão fechou o pedido (Entregue → Recebido): aplica os efeitos do status "Recebido"', async () => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido' })]);
        pedidoDoLote
            .mockResolvedValueOnce({ ...PEDIDO, status: 'Entregue' })
            .mockResolvedValueOnce({ ...PEDIDO, status: 'Recebido' });
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        await userEvent.click(within(bloco).getByRole('button', { name: /Decidir/ }));
        const sheet = await screen.findByRole('dialog', { name: /Decidir o material retido/ });
        await userEvent.click(within(sheet).getByRole('button', { name: 'Devolver' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Devolver o material' }));
        await waitFor(() => expect(aplicarEfeitosDoStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 'po-7', number: 'PC-01-0007' }), 'Recebido'));
        expect(pedidoDoLote).toHaveBeenCalledWith('q-1');
        expect(aplicarEfeitosDoStatus).toHaveBeenCalledTimes(1);
    });

    it('(d) o pedido continuou aberto (ou já estava fechado): nenhum efeito de status', async () => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido' })]);
        pedidoDoLote.mockResolvedValue({ ...PEDIDO, status: 'Entregue' });
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        await userEvent.click(within(bloco).getByRole('button', { name: /Decidir/ }));
        const sheet = await screen.findByRole('dialog', { name: /Decidir o material retido/ });
        await userEvent.click(within(sheet).getByRole('button', { name: 'Devolver' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Devolver o material' }));
        await waitFor(() => expect(decidirRetido).toHaveBeenCalled());
        await waitFor(() => expect(pedidoDoLote).toHaveBeenCalledTimes(2));
        expect(aplicarEfeitosDoStatus).not.toHaveBeenCalled();
    });

    /** Decide "Devolver" no retido da lista e devolve o elemento do aviso (toast) que aparecer. */
    const devolverEVerAviso = async (texto: RegExp) => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({ destino: 'retido' })]);
        montar();
        const bloco = await screen.findByRole('region', { name: 'Retido aguardando decisão' });
        await userEvent.click(within(bloco).getByRole('button', { name: /Decidir/ }));
        const sheet = await screen.findByRole('dialog', { name: /Decidir o material retido/ });
        await userEvent.click(within(sheet).getByRole('button', { name: 'Devolver' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Devolver o material' }));
        return screen.findByText(texto);
    };

    it('(d) leitura de ANTES falhou e o pedido está Recebido depois: avisa (erro) para conferir os efeitos em Compras, sem aplicá-los', async () => {
        pedidoDoLote
            .mockRejectedValueOnce(new Error('rede'))
            .mockResolvedValueOnce({ ...PEDIDO, status: 'Recebido' });
        const aviso = await devolverEVerAviso(/Material devolvido\./);
        expect(aviso.textContent).toContain('Não foi possível conferir o status do pedido PC-01-0007 antes da decisão');
        expect(aviso.textContent).toContain('confira em Compras os efeitos do pedido (aviso ao fornecedor, parcelas a pagar, processo)');
        expect(aviso.className).toContain('bg-red-600');
        expect(aplicarEfeitosDoStatus).not.toHaveBeenCalled();
    });

    it('(d) parcelas a pagar falharam ao fechar o pedido: aviso de erro (não verde)', async () => {
        pedidoDoLote
            .mockResolvedValueOnce({ ...PEDIDO, status: 'Entregue' })
            .mockResolvedValueOnce({ ...PEDIDO, status: 'Recebido' });
        aplicarEfeitosDoStatus.mockResolvedValue({ financeiro: { falhou: 'sem condição de pagamento' } });
        const aviso = await devolverEVerAviso(/Parcelas a pagar não geradas: sem condição de pagamento/);
        expect(aviso.className).toContain('bg-red-600');
    });

    it('(d) fechou o pedido e tudo certo: aviso verde', async () => {
        pedidoDoLote
            .mockResolvedValueOnce({ ...PEDIDO, status: 'Entregue' })
            .mockResolvedValueOnce({ ...PEDIDO, status: 'Recebido' });
        const aviso = await devolverEVerAviso(/O pedido PC-01-0007 passou a Recebido\./);
        expect(aviso.className).toContain('bg-emerald-600');
    });

    it('(e) NC de recebimento: encerra no Sheet sem foto (aviso no lugar) e registra a eficácia', async () => {
        ncsDaQualidade.mockResolvedValue([ncRecebimento({})]);
        montar();
        const tabela = await screen.findByRole('table');
        await userEvent.click(await within(tabela).findByText('20 sacos empedrados'));
        const sheet = await screen.findByRole('dialog', { name: /Não conformidade de recebimento/ });
        await waitFor(() => expect(lerNC).toHaveBeenCalledWith('nc-r'));
        await userEvent.click(await within(sheet).findByRole('button', { name: 'Encerrar NC' }));

        const encerrar = await screen.findByRole('dialog', { name: 'Encerrar não conformidade' });
        expect(within(encerrar).queryByLabelText(/Foto da correção/)).toBeNull();
        expect(within(encerrar).getByText(AVISO_SEM_FOTO_NC_RECEBIMENTO)).toBeTruthy();
        await userEvent.type(within(encerrar).getByLabelText(/^Causa/), 'Estoque do fornecedor úmido');
        await userEvent.type(within(encerrar).getByLabelText(/^Ação corretiva/), 'Lote devolvido e fornecedor notificado');
        lerNC.mockResolvedValue(ncCompleta({ status: 'closed', causa: 'Estoque do fornecedor úmido', corrective_action: 'Lote devolvido e fornecedor notificado', eficacia: 'pendente', closed_at: '2026-12-04T10:00:00Z' }));
        await userEvent.click(within(encerrar).getByRole('button', { name: 'Encerrar' }));
        await waitFor(() => expect(encerrarNC).toHaveBeenCalledWith('nc-r', { causa: 'Estoque do fornecedor úmido', acaoCorretiva: 'Lote devolvido e fornecedor notificado' }));
        expect(enviarFotoEvidencia).not.toHaveBeenCalled();

        // recarregada (encerrada, eficácia pendente): verificar eficácia
        const detalhe = screen.getByRole('dialog', { name: /Não conformidade de recebimento/ });
        await userEvent.click(await within(detalhe).findByRole('button', { name: 'Verificar eficácia' }));
        const eficacia = await screen.findByRole('dialog', { name: 'Verificar eficácia' });
        await userEvent.click(within(eficacia).getByRole('button', { name: 'Eficaz' }));
        await waitFor(() => expect(registrarEficacia).toHaveBeenCalledWith('nc-r', true));
    });

    it('(f) NC de OE só leva à OE: deep-link para o Controle Operacional, sem Sheet de tratamento aqui', async () => {
        const navigateToFocus = vi.fn();
        useStore.setState({ navigateToFocus } as never);
        ncsDaQualidade.mockResolvedValue([ncOE()]);
        montar();
        const tabela = await screen.findByRole('table');
        await userEvent.click(await within(tabela).findByText('Prumo fora da tolerância'));
        expect(navigateToFocus).toHaveBeenCalledWith('operacional', 'wo-1', 'QUALIDADE_NC');
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(lerNC).not.toHaveBeenCalled();
    });

    it('falha ao ler as NCs de um sistema da qualidade: diz que não leu (nunca lista vazia calada)', async () => {
        ncsDaQualidade.mockRejectedValue(new Error('Sem acesso ao sistema da qualidade desta organização.'));
        montar();
        expect(await screen.findByText(/Não foi possível ler as não conformidades: Sem acesso/)).toBeTruthy();
    });
});
