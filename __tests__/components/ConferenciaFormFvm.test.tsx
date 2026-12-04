// @vitest-environment jsdom
/**
 * Qualidade SiAC fase 3a — a ficha do material na conferência do recebimento (`ConferenciaForm`):
 * "Conferir", lote / "A granel, sem lote", respostas, "Nota fiscal" / "Sem nota fiscal",
 * "+ outro lote", devolvido com "o resto vem depois", marca do comprador e do recebedor, link.
 * docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md (Task 6).
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: {} }));
const sugestoes = vi.fn(async () => [] as unknown[]);
vi.mock('../../services/qualidadeSiacService', () => ({
    qualidadeSiacService: { sugestoesDeRecebimentos: (...a: unknown[]) => sugestoes(...(a as [])) },
}));

import ConferenciaForm from '../../components/suprimentos/recebimento/ConferenciaForm';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { FonteRecebimento, MaterialDoSgq, PedidoAberto } from '../../services/recebimentoFonte';
import { MOTIVO_SO_APP_LOGADO, MOTIVO_SEM_NOTA_FISCAL, MOTIVO_SEM_NOTA_SEM_JUSTIFICATIVA } from '../../lib/recebimento';

const FICHA = [
    { id: 'f1', descricao: 'Embalagem íntegra', criterio: 'Sem rasgos', metodo: 'Visual', obrigatorio: true },
    { id: 'f2', descricao: 'Validade', criterio: 'Dentro do prazo', metodo: 'Rótulo', obrigatorio: true },
];
const CIMENTO: MaterialDoSgq = { id: 'mat-cim', nome: 'Cimento Portland', ativo: true, tem_ficha: true, codigos: ['C1'], ficha: FICHA };
const AREIA: MaterialDoSgq = { id: 'mat-areia', nome: 'Areia média', ativo: true, tem_ficha: false, codigos: ['A1'], ficha: null };

const BASE: PedidoAberto = {
    id: 'po1', numero: 'PC-001', org_id: 'o1', org_nome: 'Alpa', obra: 'Garden', fornecedor: 'Casa do Cimento',
    status: 'Em Trânsito', fob: false, previsao: null, versao: 3, notas_recebimento: null, data_retirada: null,
    retirado_por: null,
    itens: [
        { indice: 0, code: 'C1', description: 'Cimento', unit: 'sc', quantity: 10 },
        { indice: 1, code: 'A1', description: 'Areia', unit: 'm3', quantity: 4 },
    ],
    colaboradores: [], conferencias: [], divergencias: [], documentos: [],
};

/** Pedido com o item 0 marcado pelo comprador como Cimento (com ficha). */
const comCimento = (over: Partial<PedidoAberto> = {}, quantidade = 10): PedidoAberto => ({
    ...BASE,
    sgq_id: 'o1', ficha_bloqueada: null, nota_sugerida: null, materiais_do_sgq: [CIMENTO, AREIA],
    itens: [
        { ...BASE.itens[0], quantity: quantidade, controlledItemId: 'mat-cim', material: CIMENTO, ficha_bloqueada: null, so_app_logado: false },
        { ...BASE.itens[1], controlledItemId: null, material: null, ficha_bloqueada: null, so_app_logado: false },
    ],
    ...over,
});

function fonte(modo: 'logado' | 'link' = 'logado'): FonteRecebimento & { receber: ReturnType<typeof vi.fn> } {
    return {
        modo,
        listar: vi.fn(), abrir: vi.fn(),
        receber: vi.fn(async () => ({ receiptId: 'r1', status: 'Recebido' as const, statusPedido: 'Recebido', versao: 4, jaExistia: false, financeiro: null })),
        registrarRetirada: vi.fn(), enviarDocumento: vi.fn(), assinar: vi.fn(async () => ({})),
    } as unknown as FonteRecebimento & { receber: ReturnType<typeof vi.fn> };
}

function montar(pedido: PedidoAberto, f = fonte(), extra: Partial<React.ComponentProps<typeof ConferenciaForm>> = {}) {
    const saldo = pedido.itens.map(i => i.quantity);
    render(
        <ConfirmProvider>
            <ConferenciaForm fonte={f} pedido={pedido} saldo={saldo} onCancelar={() => {}} onGravado={() => {}} {...extra} />
        </ConfirmProvider>,
    );
    return f;
}

/** O botão de confirmar (o único com "recebimento"/"divergência" no nome) e o `title` do invólucro. */
const confirmar = () => screen.getByRole('button', { name: /recebimento|divergência/i });
const motivoDoConfirmar = () => confirmar().parentElement?.getAttribute('title') ?? '';

/** Abre a ficha (celular: tela cheia), preenche e volta. */
function preencherFicha(opts: { lote?: string; granel?: boolean; respostas: Record<string, 'Conforme' | 'Não conforme' | 'Não se aplica'>; reprovada?: string; destino?: 'Devolvido' | 'Retido aguardando decisão'; problema?: string }, qual = 0) {
    fireEvent.click(screen.getAllByRole('button', { name: 'Conferir' })[qual]);
    if (opts.granel) fireEvent.click(screen.getByLabelText('A granel, sem lote'));
    if (opts.lote) fireEvent.change(screen.getByLabelText('Lote'), { target: { value: opts.lote } });
    for (const [descricao, resposta] of Object.entries(opts.respostas)) {
        const grupo = screen.getByRole('group', { name: new RegExp(descricao) });
        fireEvent.click(within(grupo).getByLabelText(resposta));
    }
    if (opts.reprovada) fireEvent.change(screen.getByLabelText('Quantidade reprovada'), { target: { value: opts.reprovada } });
    if (opts.destino) fireEvent.click(screen.getByLabelText(opts.destino));
    if (opts.problema) fireEvent.change(screen.getByLabelText('Problema'), { target: { value: opts.problema } });
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
}

beforeEach(() => { sugestoes.mockReset(); sugestoes.mockResolvedValue([]); });

describe('ConferenciaForm — ficha do material (FVM)', () => {
    it('sem item marcado: igual a hoje — sem "Conferir", sem nota fiscal, corpo sem qualidade nem nota', async () => {
        const f = montar(BASE);
        expect(screen.queryByRole('button', { name: 'Conferir' })).toBeNull();
        expect(screen.queryByLabelText('Nota fiscal')).toBeNull();
        expect(screen.queryByText('Material controlado')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar recebimento total' }));
        await vi.waitFor(() => expect(f.receber).toHaveBeenCalledTimes(1));
        const corpo = f.receber.mock.calls[0][0];
        expect(corpo).not.toHaveProperty('nota');
        expect(corpo.itens).toEqual([
            { indice: 0, recebida: 10, problema: null, restoDepois: false, obs: null },
            { indice: 1, recebida: 4, problema: null, restoDepois: false, obs: null },
        ]);
    });

    it('SGQ com materiais mas nada marcado: o corpo continua o de hoje', async () => {
        const f = montar({ ...BASE, materiais_do_sgq: [CIMENTO, AREIA], itens: BASE.itens.map(i => ({ ...i, controlledItemId: null })) });
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar recebimento total' }));
        await vi.waitFor(() => expect(f.receber).toHaveBeenCalledTimes(1));
        const corpo = f.receber.mock.calls[0][0];
        expect(corpo).not.toHaveProperty('nota');
        for (const it of corpo.itens) expect(it).not.toHaveProperty('qualidade');
    });

    it('com ficha: desligado até ficha, lote e nota fiscal; depois grava lote, respostas e NF', async () => {
        const f = montar(comCimento());
        expect(screen.getByText('Material controlado')).toBeTruthy();
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toMatch('Preencha a ficha de verificação do item 1 (Cimento).');

        preencherFicha({ respostas: { 'Embalagem íntegra': 'Conforme', 'Validade': 'Conforme' } });
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toMatch('Informe o lote do item 1 (Cimento) ou marque "A granel, sem lote".');

        preencherFicha({ lote: 'L-778', respostas: {} });
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toBe(MOTIVO_SEM_NOTA_FISCAL);

        fireEvent.change(screen.getByLabelText('Nota fiscal'), { target: { value: '000123' } });
        expect(confirmar()).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar recebimento total' }));
        await vi.waitFor(() => expect(f.receber).toHaveBeenCalledTimes(1));
        const corpo = f.receber.mock.calls[0][0];
        expect(corpo.nota).toEqual({ notaFiscal: '000123', semNota: false, semNotaJustificativa: null });
        expect(corpo.itens[0].qualidade).toEqual([{
            controlledItemId: 'mat-cim', lote: 'L-778', semLote: false, validade: null, quantidade: 10,
            fichaResultado: 'aprovado', quantidadeReprovada: 0, destino: null, problema: null,
            respostas: [
                { checklistItemId: 'f1', responseStatus: 'conforme', notes: null },
                { checklistItemId: 'f2', responseStatus: 'conforme', notes: null },
            ],
        }]);
        expect(corpo.itens[1]).not.toHaveProperty('qualidade');
    });

    it('nota fiscal vem sugerida pela NF-e do pedido', () => {
        montar(comCimento({ nota_sugerida: '000456789' }));
        expect(screen.getByLabelText('Nota fiscal')).toHaveValue('000456789');
    });

    it('"Sem nota fiscal" sem justificativa: desligado com o motivo; com justificativa, liga', () => {
        montar(comCimento());
        preencherFicha({ granel: true, respostas: { 'Embalagem íntegra': 'Conforme', 'Validade': 'Conforme' } });
        fireEvent.click(screen.getByLabelText('Sem nota fiscal'));
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toBe(MOTIVO_SEM_NOTA_SEM_JUSTIFICATIVA);
        fireEvent.change(screen.getByLabelText('Justificativa da compra sem nota fiscal'), { target: { value: 'Compra no balcão' } });
        expect(confirmar()).toBeEnabled();
    });

    it('"não se aplica" exige observação', () => {
        montar(comCimento({ nota_sugerida: '1' }));
        preencherFicha({ lote: 'L-1', respostas: { 'Embalagem íntegra': 'Conforme', 'Validade': 'Não se aplica' } });
        expect(motivoDoConfirmar()).toMatch('Ficha do item 1 (Cimento): "não se aplica" exige observação.');
    });

    it('devolvido 20 de 200 com "o resto vem depois": recebimento parcial, corpo com o lote devolvido', async () => {
        const f = montar(comCimento({ nota_sugerida: '55' }, 200));
        preencherFicha({
            lote: 'L-9', respostas: { 'Embalagem íntegra': 'Não conforme', 'Validade': 'Conforme' },
            reprovada: '20', destino: 'Devolvido', problema: 'Sacos rasgados',
        });
        // Sem a marca: devolvido sem reposição = divergência.
        expect(confirmar()).toHaveTextContent('Registrar com divergências');
        fireEvent.click(screen.getByLabelText('O resto vem depois'));
        expect(confirmar()).toHaveTextContent('Registrar recebimento parcial');
        fireEvent.click(confirmar());
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Registrar parcial' }));
        await vi.waitFor(() => expect(f.receber).toHaveBeenCalledTimes(1));
        const it0 = f.receber.mock.calls[0][0].itens[0];
        expect(it0).toMatchObject({ indice: 0, recebida: 200, problema: null, restoDepois: true });
        expect(it0.qualidade).toEqual([{
            controlledItemId: 'mat-cim', lote: 'L-9', semLote: false, validade: null, quantidade: 200,
            fichaResultado: 'reprovado', quantidadeReprovada: 20, destino: 'devolvido', problema: 'Sacos rasgados',
            respostas: [
                { checklistItemId: 'f1', responseStatus: 'nao_conforme', notes: null },
                { checklistItemId: 'f2', responseStatus: 'conforme', notes: null },
            ],
        }]);
    });

    it('retido aguardando decisão: recebimento parcial', () => {
        montar(comCimento({ nota_sugerida: '55' }, 200));
        preencherFicha({
            lote: 'L-9', respostas: { 'Embalagem íntegra': 'Não conforme', 'Validade': 'Conforme' },
            reprovada: '20', destino: 'Retido aguardando decisão', problema: 'Umidade',
        });
        expect(confirmar()).toHaveTextContent('Registrar recebimento parcial');
        expect(confirmar()).toBeEnabled();
    });

    it('"+ outro lote": dois lotes somando além do recebido → desligado; somando certo → cada um com a sua ficha', async () => {
        const f = montar(comCimento({ nota_sugerida: '55' }));
        fireEvent.click(screen.getByRole('button', { name: '+ outro lote' }));
        fireEvent.change(screen.getByLabelText('Quantidade do lote 1 do item 1'), { target: { value: '6' } });
        fireEvent.change(screen.getByLabelText('Quantidade do lote 2 do item 1'), { target: { value: '6' } });
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toMatch('a ficha tem de cobrir toda a quantidade recebida do item 1 (Cimento) (12 de 10)');

        fireEvent.change(screen.getByLabelText('Quantidade do lote 2 do item 1'), { target: { value: '4' } });
        preencherFicha({ lote: 'L-1', respostas: { 'Embalagem íntegra': 'Conforme', 'Validade': 'Conforme' } }, 0);
        preencherFicha({ lote: 'L-2', respostas: { 'Embalagem íntegra': 'Conforme', 'Validade': 'Conforme' } }, 1);
        expect(confirmar()).toBeEnabled();
        fireEvent.click(confirmar());
        await vi.waitFor(() => expect(f.receber).toHaveBeenCalledTimes(1));
        const lotes = f.receber.mock.calls[0][0].itens[0].qualidade;
        expect(lotes.map((q: { lote: string; quantidade: number }) => [q.lote, q.quantidade])).toEqual([['L-1', 6], ['L-2', 4]]);
    });

    it('pelo link: item com ficha mostra o motivo exato e não deixa confirmar', () => {
        const pedido = comCimento();
        pedido.itens[0] = { ...pedido.itens[0], material: { ...CIMENTO, ficha: null }, so_app_logado: true };
        pedido.materiais_do_sgq = [{ ...CIMENTO, ficha: null }, AREIA];
        montar(pedido, fonte('link'));
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toBe(MOTIVO_SO_APP_LOGADO);
        const conferir = screen.getByRole('button', { name: 'Conferir' });
        expect(conferir).toBeDisabled();
        expect(conferir.parentElement?.getAttribute('title')).toBe(MOTIVO_SO_APP_LOGADO);
        expect(screen.queryByLabelText('Nota fiscal')).toBeNull();
    });

    it('ficha bloqueada (não membro do SGQ): "Conferir" desligado com o motivo', () => {
        const bloqueio = 'A ficha é do sistema da qualidade da Alpa — peça acesso a ela';
        const pedido = comCimento({ ficha_bloqueada: bloqueio });
        pedido.itens[0] = { ...pedido.itens[0], material: { ...CIMENTO, ficha: null }, ficha_bloqueada: bloqueio };
        montar(pedido);
        const conferir = screen.getByRole('button', { name: 'Conferir' });
        expect(conferir).toBeDisabled();
        expect(conferir.parentElement?.getAttribute('title')).toBe(bloqueio);
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toMatch(bloqueio);
    });

    it('item marcado pelo comprador não se desmarca; material sem ficha vai como lote "sem_ficha", sem nota fiscal', async () => {
        const pedido = comCimento();
        pedido.itens[0] = { ...pedido.itens[0], controlledItemId: 'mat-areia', material: AREIA };
        const f = montar(pedido);
        expect(screen.getByText('Material controlado')).toBeTruthy();
        expect(screen.getByText('Areia média')).toBeTruthy();
        // Só o item 2 (sem marca) oferece marcar; o 1 não tem campo nem botão de tirar a marca.
        expect(screen.getAllByRole('button', { name: 'Marcar como material controlado' })).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'Conferir' })).toBeNull();
        expect(screen.queryByLabelText('Nota fiscal')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar recebimento total' }));
        await vi.waitFor(() => expect(f.receber).toHaveBeenCalledTimes(1));
        expect(f.receber.mock.calls[0][0].itens[0].qualidade).toEqual([{
            controlledItemId: 'mat-areia', lote: null, semLote: false, validade: null, quantidade: 10,
            fichaResultado: 'sem_ficha', quantidadeReprovada: 0, destino: null, problema: null, respostas: [],
        }]);
        expect(f.receber.mock.calls[0][0]).not.toHaveProperty('nota');
    });

    it('sugestão "marcar?" pelo código (marca nunca decidida); marcar manda o lote do material', async () => {
        const pedido: PedidoAberto = { ...BASE, materiais_do_sgq: [CIMENTO, AREIA] };
        const f = montar(pedido);
        // item 1 (C1) e item 2 (A1) batem pelo código.
        expect(screen.getByText(/“Areia média” é material controlado — marcar\?/)).toBeTruthy();
        const sugestao = screen.getByText(/“Areia média” é material controlado/).closest('div')!;
        fireEvent.click(within(sugestao).getByRole('button', { name: 'Marcar' }));
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar recebimento total' }));
        await vi.waitFor(() => expect(f.receber).toHaveBeenCalledTimes(1));
        const corpo = f.receber.mock.calls[0][0];
        expect(corpo.itens[0]).not.toHaveProperty('qualidade');
        expect(corpo.itens[1].qualidade).toEqual([expect.objectContaining({ controlledItemId: 'mat-areia', quantidade: 4, fichaResultado: 'sem_ficha' })]);
    });

    it('comprador desmarcou de propósito (null): sem sugestão, mas o recebedor ainda pode marcar', () => {
        const pedido: PedidoAberto = { ...BASE, materiais_do_sgq: [CIMENTO, AREIA], itens: BASE.itens.map(i => ({ ...i, controlledItemId: null })) };
        montar(pedido);
        expect(screen.queryByText(/é material controlado — marcar\?/)).toBeNull();
        expect(screen.getAllByRole('button', { name: 'Marcar como material controlado' })).toHaveLength(2);
    });

    it('recebedor marca material com ficha: a ficha passa a ser exigida', () => {
        const pedido: PedidoAberto = { ...BASE, materiais_do_sgq: [CIMENTO, AREIA], itens: BASE.itens.map(i => ({ ...i, controlledItemId: null })) };
        montar(pedido);
        fireEvent.click(screen.getAllByRole('button', { name: 'Marcar como material controlado' })[0]);
        const campo = screen.getByRole('combobox', { name: 'Material controlado' });
        fireEvent.focus(campo);
        fireEvent.change(campo, { target: { value: 'Cimento' } });
        fireEvent.click(screen.getByRole('option', { name: /Cimento Portland/ }));
        expect(confirmar()).toBeDisabled();
        expect(motivoDoConfirmar()).toMatch('Preencha a ficha de verificação do item 1 (Cimento).');
        expect(screen.getByRole('button', { name: 'Conferir' })).toBeEnabled();
    });

    it('no computador a ficha abre num painel lateral (Sheet) fora do modal, e avisa quem abriu', () => {
        const aberta = vi.fn();
        montar(comCimento(), fonte(), { semCabecalho: true, onFichaAberta: aberta });
        fireEvent.click(screen.getByRole('button', { name: 'Conferir' }));
        const painel = screen.getByRole('dialog', { name: 'Ficha de verificação' });
        expect(painel.closest('[data-conferencia-form]')).toBeNull();
        expect(within(painel).getByLabelText('Lote')).toBeTruthy();
        expect(aberta).toHaveBeenLastCalledWith(true);
        // O formulário continua montado atrás (não troca de tela como no celular).
        expect(screen.getByLabelText('Nota fiscal')).toBeTruthy();
    });
});
