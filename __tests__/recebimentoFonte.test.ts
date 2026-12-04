/**
 * services/recebimentoFonte.ts — uma fonte, dois modos (app logado × link /celular).
 * docs/planos/2026-11-27-recebimento-mobile.md, Fases 4 e 5.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({
    rpc: vi.fn(),
    invoke: vi.fn(),
    uploadToSignedUrl: vi.fn(),
    bucket: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
    supabase: {
        rpc: m.rpc,
        functions: { invoke: m.invoke },
        storage: { from: (b: string) => { m.bucket(b); return { uploadToSignedUrl: m.uploadToSignedUrl }; } },
    },
}));
vi.mock('../utils/comprimirFoto', () => ({ comprimirFoto: async (f: File) => f }));

import { criarFonteRecebimento, fraseDoFinanceiro, ErroDoRecebimento, anterioresDoPedido, type PedidoAberto } from '../services/recebimentoFonte';
import { saldoPorItem, type QualidadeDoLote } from '../lib/recebimento';

const TOKEN = 'abcDEF_123-xyzxyzxyzxyzxyzxyzxyzxyzxyzxyz';
const ok = (data: unknown) => ({ data, error: null });
/** Erro como o supabase-js devolve de uma Edge (FunctionsHttpError com a Response em `context`). */
const erroDaEdge = (status: number, error: string) => ({
    data: null,
    error: { context: { status, json: async () => ({ error }) } },
});

beforeEach(() => {
    m.rpc.mockReset(); m.invoke.mockReset(); m.uploadToSignedUrl.mockReset(); m.bucket.mockReset();
});

describe('leitura', () => {
    it('logado: recebimento_listar com a org do topo; abrir por recebimento_abrir', async () => {
        m.rpc.mockResolvedValue(ok([]));
        const f = criarFonteRecebimento({ orgId: 'org1' });
        expect(f.modo).toBe('logado');
        await f.listar();
        await f.abrir('po1');
        expect(m.rpc.mock.calls).toEqual([
            ['recebimento_listar', { p_org: 'org1' }],
            ['recebimento_abrir', { p_order: 'po1' }],
        ]);
    });

    it('logado em "Todas": p_org null', async () => {
        m.rpc.mockResolvedValue(ok(null));
        expect(await criarFonteRecebimento({ orgId: null }).listar()).toEqual([]);
        expect(m.rpc).toHaveBeenCalledWith('recebimento_listar', { p_org: null });
    });

    it('link: celular_recebimento_* com o token', async () => {
        m.rpc.mockResolvedValue(ok([]));
        const f = criarFonteRecebimento({ token: TOKEN });
        expect(f.modo).toBe('link');
        await f.listar();
        await f.abrir('po1');
        expect(m.rpc.mock.calls).toEqual([
            ['celular_recebimento_listar', { p_token: TOKEN }],
            ['celular_recebimento_abrir', { p_token: TOKEN, p_order: 'po1' }],
        ]);
    });

    it('link: recusa do token avisa aoRecusar; outro 42501 não', async () => {
        const aoRecusar = vi.fn();
        m.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'link inválido ou vencido' } });
        await expect(criarFonteRecebimento({ token: TOKEN, aoRecusar }).listar()).rejects.toBeInstanceOf(ErroDoRecebimento);
        expect(aoRecusar).toHaveBeenCalledTimes(1);
        m.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'pedido não encontrado ou sem permissão' } });
        await expect(criarFonteRecebimento({ token: TOKEN, aoRecusar }).abrir('x')).rejects.toThrow('pedido não encontrado');
        expect(aoRecusar).toHaveBeenCalledTimes(1);
    });
});

describe('gravação pela Edge pedido-recebimento', () => {
    const itens = [{ indice: 0, recebida: 5 }];

    it('logado, sem foto: só a ação receber, sem token', async () => {
        m.invoke.mockResolvedValue(ok({ receiptId: 'r1', status: 'Recebido', statusPedido: 'Recebido', versao: 4, jaExistia: false, financeiro: null }));
        const r = await criarFonteRecebimento({ orgId: null }).receber({ orderId: 'po1', receiptId: 'r1', versao: 3, itens, notas: null, foto: null });
        expect(m.invoke).toHaveBeenCalledWith('pedido-recebimento', { body: { acao: 'receber', orderId: 'po1', receiptId: 'r1', versao: 3, itens, notas: null, foto: null } });
        expect(r.status).toBe('Recebido');
    });

    it('FVM: leva a nota do recibo e os lotes (itens[].qualidade) no corpo, como a Edge lê', async () => {
        m.invoke.mockResolvedValue(ok({ receiptId: 'r1', status: 'Parcial', statusPedido: 'Entregue', versao: 4, jaExistia: false, financeiro: null }));
        const lote: QualidadeDoLote = {
            controlledItemId: 'mat-cimento', lote: 'L-778', semLote: false, validade: '2027-03-01', quantidade: 200,
            fichaResultado: 'reprovado', quantidadeReprovada: 20, destino: 'devolvido', problema: 'Sacos rasgados',
            respostas: [{ checklistItemId: 'ci1', responseStatus: 'nao_conforme', notes: 'rasgado' }],
        };
        const itensFvm = [{ indice: 0, recebida: 200, restoDepois: true, qualidade: [lote] }];
        const nota = { notaFiscal: '000123456', semNota: false, semNotaJustificativa: null };
        await criarFonteRecebimento({ orgId: null }).receber({ orderId: 'po1', receiptId: 'r1', versao: 3, itens: itensFvm, notas: null, foto: null, nota });
        expect(m.invoke).toHaveBeenCalledWith('pedido-recebimento', {
            body: { acao: 'receber', orderId: 'po1', receiptId: 'r1', versao: 3, itens: itensFvm, notas: null, foto: null, nota },
        });
    });

    it('FVM: sem nota (null) não manda a chave — a Edge antiga e o pedido sem material seguem iguais', async () => {
        m.invoke.mockResolvedValue(ok({ receiptId: 'r1', status: 'Recebido', statusPedido: 'Recebido', versao: 4, jaExistia: false, financeiro: null }));
        await criarFonteRecebimento({ orgId: null }).receber({ orderId: 'po1', receiptId: 'r1', versao: 3, itens, notas: null, foto: null, nota: null });
        expect(Object.keys(m.invoke.mock.calls[0][1].body)).not.toContain('nota');
    });

    it('link, com foto: sobe por URL assinada no bucket receipts e manda o path; token no corpo', async () => {
        m.invoke
            .mockResolvedValueOnce(ok({ path: 'po1/receipt_r1.jpg', token: 'tk-envio' }))
            .mockResolvedValueOnce(ok({ receiptId: 'r1', status: 'Parcial', statusPedido: 'Entregue', versao: 4, jaExistia: false, financeiro: null }));
        m.uploadToSignedUrl.mockResolvedValue({ error: null });
        const foto = new File(['x'], 'f.jpg', { type: 'image/jpeg' });
        await criarFonteRecebimento({ token: TOKEN }).receber({ orderId: 'po1', receiptId: 'r1', versao: 3, itens, notas: 'ok', foto });
        expect(m.invoke.mock.calls[0]).toEqual(['pedido-recebimento', { body: { acao: 'comprovante_subir', orderId: 'po1', receiptId: 'r1', token: TOKEN } }]);
        expect(m.bucket).toHaveBeenCalledWith('receipts');
        expect(m.uploadToSignedUrl).toHaveBeenCalledWith('po1/receipt_r1.jpg', 'tk-envio', foto, { contentType: 'image/jpeg' });
        expect(m.invoke.mock.calls[1][1].body).toMatchObject({ acao: 'receber', foto: 'po1/receipt_r1.jpg', token: TOKEN });
    });

    it('409 vira ErroDoRecebimento com a mensagem da Edge e status 409', async () => {
        m.invoke.mockResolvedValue(erroDaEdge(409, 'Este pedido foi alterado por outra pessoa. Recarregue e tente de novo.'));
        const p = criarFonteRecebimento({ orgId: null }).registrarRetirada({ orderId: 'po1', versao: 1, data: '2026-11-27', employeeId: 'e1' });
        await expect(p).rejects.toMatchObject({ status: 409, message: 'Este pedido foi alterado por outra pessoa. Recarregue e tente de novo.' });
    });

    it('link: 403 "link inválido ou vencido" da Edge derruba o gate', async () => {
        const aoRecusar = vi.fn();
        m.invoke.mockResolvedValue(erroDaEdge(403, 'link inválido ou vencido'));
        await expect(criarFonteRecebimento({ token: TOKEN, aoRecusar }).assinar('po1', ['a'])).rejects.toBeInstanceOf(ErroDoRecebimento);
        expect(aoRecusar).toHaveBeenCalledTimes(1);
    });

    it('documento: sobe no bucket do pedido e registra com categoria', async () => {
        m.invoke
            .mockResolvedValueOnce(ok({ path: 'po1/u_nf.pdf', token: 'tk' }))
            .mockResolvedValueOnce(ok({ documento: { id: 'd1' } }));
        m.uploadToSignedUrl.mockResolvedValue({ error: null });
        const nf = new File(['%PDF'], 'nf.pdf', { type: 'application/pdf' });
        await criarFonteRecebimento({ orgId: null }).enviarDocumento({ orderId: 'po1', file: nf, categoria: 'NOTA_FISCAL', descricao: null });
        expect(m.invoke.mock.calls[0][1].body).toEqual({ acao: 'documento_subir', orderId: 'po1', nome: 'nf.pdf', tamanho: 4 });
        expect(m.bucket).toHaveBeenCalledWith('purchase-order-documents');
        expect(m.invoke.mock.calls[1][1].body).toEqual({ acao: 'documento_registrar', orderId: 'po1', path: 'po1/u_nf.pdf', nome: 'nf.pdf', tamanho: 4, tipo: 'application/pdf', categoria: 'NOTA_FISCAL', descricao: null });
    });

    it('assinar sem paths não chama a Edge', async () => {
        expect(await criarFonteRecebimento({ orgId: null }).assinar('po1', [])).toEqual({});
        expect(m.invoke).not.toHaveBeenCalled();
    });
});

it('fraseDoFinanceiro', () => {
    expect(fraseDoFinanceiro(null)).toBeNull();
    expect(fraseDoFinanceiro({ gerou: 3 })).toBe('3 parcelas a pagar geradas.');
    expect(fraseDoFinanceiro({ gerou: 1 })).toBe('1 parcela a pagar gerada.');
    expect(fraseDoFinanceiro({ pulou: 'sem-nota', motivo: 'x' })).toBe('Parcelas a pagar: aguardando a nota fiscal.');
    expect(fraseDoFinanceiro({ falhou: 'boom' })).toMatch(/não foram geradas agora/);
    expect(fraseDoFinanceiro({ pulou: 'status', motivo: 'x' })).toBeNull();
});

describe('anterioresDoPedido — as conferências gravadas no formato do saldo (com os lotes)', () => {
    const pedido = (conferencias: PedidoAberto['conferencias']): PedidoAberto => ({
        id: 'po1', numero: 'PC-001', org_id: 'o1', org_nome: 'Alpa', obra: 'Garden', fornecedor: 'Casa do Cimento',
        status: 'Entregue', fob: false, previsao: null, versao: 5, notas_recebimento: null, data_retirada: null, retirado_por: null,
        itens: [
            { indice: 0, code: 'C1', description: 'Cimento', unit: 'sc', quantity: 200, controlledItemId: 'mat-cimento' },
            { indice: 1, code: 'P1', description: 'Prego', unit: 'kg', quantity: 10 },
        ],
        colaboradores: [], conferencias, divergencias: [], documentos: [],
    });
    const lote = (destino: string | null, reprovada: number) => ({
        id: `q-${destino}`, controlled_item_id: 'mat-cimento', material: 'Cimento Portland', lote: 'L-1', sem_lote: false,
        validade: null, quantidade: 100, ficha_resultado: destino ? 'reprovado' : 'aprovado', quantidade_reprovada: reprovada,
        destino, problema: destino ? 'rasgado' : null, restricao: null, decidido_em: null,
    });
    const conferencia = (itens: PedidoAberto['conferencias'][number]['itens']) => ({
        id: 'r1', status: 'Parcial', recebido_em: '2026-12-04T10:00:00Z', notas: null, foto: null, origem: 'APP' as const,
        recebido_por: 'Ana', nota_fiscal: '123', sem_nota: false, sem_nota_justificativa: null, itens,
    });

    it('converte os lotes (snake_case do banco) e o devolvido volta ao saldo; retido pendente não', () => {
        const p = pedido([conferencia([
            { indice: 0, code: 'C1', description: 'Cimento', unit: 'sc', pedida: 200, recebida: 200, problema: null, obs: null,
              lotes: [lote('devolvido', 20), lote('retido', 10)] },
            { indice: 1, code: 'P1', description: 'Prego', unit: 'kg', pedida: 10, recebida: 10, problema: null, obs: null },
        ])]);
        const anteriores = anterioresDoPedido(p);
        expect(anteriores[0].itens[0]).toEqual({
            indice: 0, code: 'C1', quantidadeRecebida: 200,
            lotes: [{ destino: 'devolvido', quantidadeReprovada: 20 }, { destino: 'retido', quantidadeReprovada: 10 }],
        });
        expect(anteriores[0].itens[1].lotes).toEqual([]);
        expect(saldoPorItem(p.itens, anteriores)).toEqual([20, 0]);
    });

    it('banco sem a 910000 (conferência sem lotes): igual a antes', () => {
        const p = pedido([conferencia([
            { indice: 0, code: 'C1', description: 'Cimento', unit: 'sc', pedida: 200, recebida: 150, problema: null, obs: null },
        ])]);
        expect(saldoPorItem(p.itens, anterioresDoPedido(p))).toEqual([50, 10]);
    });
});

