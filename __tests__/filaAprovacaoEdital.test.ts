import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * E4 (28/11): a fila de aprovação rotula o edital de assembleia pelo TIPO do documento.
 * O banco (`_fila_aprovacao_itens`) devolve `origem = 'OFICIO'` para todo doc_gen_documento;
 * `approvalService.listActionQueue` lê o tipo e troca a origem do edital; a tela usa
 * `rotuloDoTipoNaFila` no Tipo e o rótulo da origem no Origem. Ofício segue "Ofício".
 */
const m = vi.hoisted(() => ({
    fila: [] as Record<string, unknown>[],
    tipos: [] as { id: string; tipo_documental: string }[],
    consultas: [] as { tabela: string; in?: unknown[] }[],
    falhar: false,
}));

vi.mock('../lib/supabase', () => ({
    supabase: {
        rpc: async (fn: string) => (fn === 'fn_central_controle_bootstrap'
            ? { data: { action_queue: { ok: true, data: m.fila } }, error: null }
            : { data: m.fila, error: null }),
        from: (tabela: string) => {
            const c: { tabela: string; in?: unknown[] } = { tabela };
            m.consultas.push(c);
            const b = {
                select: () => b,
                in: (_col: string, ids: unknown[]) => { c.in = ids; return b; },
                then: (ok: (r: unknown) => unknown) => Promise.resolve(m.falhar
                    ? { data: null, error: { message: 'sem acesso' } } : { data: m.tipos, error: null }).then(ok),
            };
            return b;
        },
    },
}));

import { approvalService } from '../services/approvalService';
import { centralControleService } from '../services/centralControleService';
import { origemDaFila, rotuloDoTipoNaFila } from '../utils/filaAprovacao';

const ROTULOS = { doc_gen_documento: 'Ofício', transaction: 'Transação' };
const linha = (id: string, entity = 'doc_gen_documento', origem = 'OFICIO') =>
    ({ id, entity, origem, title: id, approval_status: 'PENDENTE', approval_chain: [], approval_required_levels: 1 });

beforeEach(() => { m.fila = []; m.tipos = []; m.consultas = []; m.falhar = false; });

describe('fila de aprovação — edital × ofício', () => {
    it('edital vira origem EDITAL_ASSEMBLEIA; ofício e título ficam como vieram (uma consulta, só dos documentos)', async () => {
        m.fila = [linha('of1'), linha('ed1'), linha('t1', 'transaction', 'BOLETO')];
        m.tipos = [{ id: 'of1', tipo_documental: 'OFICIO' }, { id: 'ed1', tipo_documental: 'EDITAL_ASSEMBLEIA' }];
        const itens = await approvalService.listActionQueue('org-1');
        expect(m.consultas).toEqual([{ tabela: 'doc_gen_documentos', in: ['of1', 'ed1'] }]);
        expect(itens.map(i => i.origem)).toEqual(['OFICIO', 'EDITAL_ASSEMBLEIA', 'BOLETO']);
        expect(itens.map(i => rotuloDoTipoNaFila(i, ROTULOS))).toEqual(['Ofício', 'Edital de assembleia', 'Transação']);
        expect(itens.map(i => origemDaFila(i))).toEqual(['Ofício', 'Edital de assembleia', 'Boleto']);
    });

    it('sem documento na fila, não consulta; falha ao ler o tipo não derruba a fila', async () => {
        m.fila = [linha('t1', 'transaction', 'BOLETO')];
        await approvalService.listActionQueue('org-1');
        expect(m.consultas).toEqual([]);
        m.fila = [linha('ed1')];
        m.falhar = true;
        const itens = await approvalService.listActionQueue('org-1');
        expect(itens.map(i => i.origem)).toEqual(['OFICIO']);
    });
});

describe('Central (bootstrap): o mesmo rótulo pelo tipo', () => {
    it('action_queue do bootstrap também troca a origem do edital', async () => {
        m.fila = [linha('of1'), linha('ed1')];
        m.tipos = [{ id: 'ed1', tipo_documental: 'EDITAL_ASSEMBLEIA' }];
        const r = await centralControleService.bootstrap('org-1');
        const fila = (r as unknown as { action_queue: { ok: boolean; data: { id: string; origem: string; approval_chain: unknown[] }[] } }).action_queue;
        expect(fila.ok).toBe(true);
        expect(fila.data.map(i => i.origem)).toEqual(['OFICIO', 'EDITAL_ASSEMBLEIA']);
        expect(fila.data.map(i => rotuloDoTipoNaFila({ entity: 'doc_gen_documento', origem: i.origem }, ROTULOS)))
            .toEqual(['Ofício', 'Edital de assembleia']);
        expect(fila.data.every(i => Array.isArray(i.approval_chain))).toBe(true);
    });
});
