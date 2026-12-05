/**
 * Regras da Edge `pedido-recebimento` (validação do corpo e tradução de erro).
 * docs/planos/2026-11-27-recebimento-mobile.md, Fase 3.
 */
import { describe, it, expect } from 'vitest';
import { validarPedido, acaoDaCota, respostaDoErro, pathDoDocumento, MENSAGEM_CONFLITO, loteParaNucleo, notaParaNucleo, marcaDoItemDoPedido } from '../supabase/functions/pedido-recebimento/regras';

const PEDIDO = '0a1b2c3d-1111-4222-8333-444455556666';
const REC = '9f8e7d6c-1111-4222-8333-444455556666';
const TOKEN = 'abcDEF_123-xyzxyzxyzxyzxyzxyzxyzxyzxyzxyz';

describe('validarPedido', () => {
    it('receber válido (com e sem token); itens normalizados', () => {
        const r = validarPedido({ acao: 'receber', orderId: PEDIDO, receiptId: REC, versao: 3, notas: '  ok  ',
            itens: [{ indice: 0, recebida: 6, restoDepois: true }, { indice: 1, recebida: 4, problema: 'quebrado', obs: ' 1 ' }] });
        expect(r).toEqual({ ok: true, pedido: { acao: 'receber', token: null, orderId: PEDIDO, receiptId: REC, versao: 3, notas: 'ok', foto: null, nota: null,
            itens: [{ indice: 0, recebida: 6, problema: null, restoDepois: true, obs: null }, { indice: 1, recebida: 4, problema: 'quebrado', restoDepois: false, obs: '1' }] } });
        const t = validarPedido({ acao: 'receber', token: TOKEN, orderId: PEDIDO, receiptId: REC, versao: 0, itens: [{ indice: 0, recebida: 1 }], foto: `${PEDIDO}/receipt_${REC}.jpg` });
        expect(t.ok && t.pedido.token).toBe(TOKEN);
    });

    it.each([
        ['sem corpo', null, 'Corpo inválido.'],
        ['token curto', { acao: 'receber', token: 'abc', orderId: PEDIDO }, 'Link inválido.'],
        ['pedido não-uuid', { acao: 'receber', orderId: 'x' }, 'Pedido inválido.'],
        ['ação desconhecida', { acao: 'apagar', orderId: PEDIDO }, 'Ação inválida.'],
        ['receber sem receiptId', { acao: 'receber', orderId: PEDIDO, versao: 1, itens: [{ indice: 0, recebida: 1 }] }, 'Conferência sem identificador.'],
        ['receber sem versão', { acao: 'receber', orderId: PEDIDO, receiptId: REC, itens: [{ indice: 0, recebida: 1 }] }, 'Versão do pedido inválida.'],
        ['receber sem itens', { acao: 'receber', orderId: PEDIDO, receiptId: REC, versao: 1, itens: [] }, 'Itens da conferência inválidos.'],
        ['item com quantidade texto', { acao: 'receber', orderId: PEDIDO, receiptId: REC, versao: 1, itens: [{ indice: 0, recebida: '5' }] }, 'Itens da conferência inválidos.'],
        ['item com problema estranho', { acao: 'receber', orderId: PEDIDO, receiptId: REC, versao: 1, itens: [{ indice: 0, recebida: 1, problema: 'sumiu' }] }, 'Itens da conferência inválidos.'],
        ['retirada com data ruim', { acao: 'retirada', orderId: PEDIDO, versao: 1, data: '27/11/2026', employeeId: REC }, 'Data da retirada inválida.'],
        ['retirada sem colaborador', { acao: 'retirada', orderId: PEDIDO, versao: 1, data: '2026-11-27' }, 'Informe quem retirou.'],
        ['documento .exe', { acao: 'documento_subir', orderId: PEDIDO, nome: 'virus.exe', tamanho: 10 }, null],
        ['documento grande', { acao: 'documento_subir', orderId: PEDIDO, nome: 'nf.pdf', tamanho: 50 * 1024 * 1024 }, null],
        ['registrar fora da pasta', { acao: 'documento_registrar', orderId: PEDIDO, path: 'outro/x.pdf', nome: 'nf.pdf', tamanho: 10, categoria: 'NOTA_FISCAL' }, 'Arquivo fora da pasta do pedido.'],
        ['registrar com ..', { acao: 'documento_registrar', orderId: PEDIDO, path: `${PEDIDO}/../x.pdf`, nome: 'nf.pdf', tamanho: 10, categoria: 'NOTA_FISCAL' }, 'Arquivo fora da pasta do pedido.'],
        ['registrar categoria estranha', { acao: 'documento_registrar', orderId: PEDIDO, path: `${PEDIDO}/a_nf.pdf`, nome: 'nf.pdf', tamanho: 10, categoria: 'XPTO' }, 'Categoria inválida.'],
        ['assinar sem paths', { acao: 'assinar', orderId: PEDIDO, paths: [] }, 'Arquivos inválidos.'],
    ])('recusa: %s', (_n, corpo, erro) => {
        const r = validarPedido(corpo);
        expect(r.ok).toBe(false);
        if (erro && !r.ok) expect(r.erro).toBe(erro);
    });

    it('documento_registrar e assinar válidos', () => {
        expect(validarPedido({ acao: 'documento_registrar', orderId: PEDIDO, path: `${PEDIDO}/a_nf.pdf`, nome: 'nf.pdf', tamanho: 10, categoria: 'NOTA_FISCAL', tipo: 'application/pdf' }).ok).toBe(true);
        const a = validarPedido({ acao: 'assinar', orderId: PEDIDO, paths: ['a', 'a', 'b'] });
        expect(a.ok && a.pedido.acao === 'assinar' && a.pedido.paths).toEqual(['a', 'b']);
    });
});

it('acaoDaCota: uploads contam como "subir"', () => {
    expect(acaoDaCota('receber')).toBe('receber');
    expect(acaoDaCota('retirada')).toBe('retirada');
    expect(acaoDaCota('assinar')).toBe('assinar');
    expect(acaoDaCota('comprovante_subir')).toBe('subir');
    expect(acaoDaCota('documento_subir')).toBe('subir');
    expect(acaoDaCota('documento_registrar')).toBe('subir');
});

describe('respostaDoErro', () => {
    it.each([
        [{ code: '42501', message: 'link inválido ou vencido' }, 403, 'link inválido ou vencido', false],
        [{ code: '22023', message: 'O item 2 recebeu mais do que o saldo (4).' }, 400, 'O item 2 recebeu mais do que o saldo (4).', false],
        [{ code: '40001', message: 'CONFLICT: x' }, 409, MENSAGEM_CONFLITO, false],
        [{ code: '54000', message: 'Limite' }, 429, 'Limite', false],
        [{ code: '23514', message: 'Confira este material pelo app logado ou no computador' }, 400, 'Confira este material pelo app logado ou no computador', false],
        [{ code: 'XX000', message: 'boom' }, 500, 'Falha ao registrar o recebimento. Tente de novo.', true],
    ])('%o → %s', (erro, status, msg, logar) => {
        expect(respostaDoErro(erro)).toEqual({ status, corpo: { error: msg }, logar });
    });

    it('23514 de CHECK de tabela (mensagem crua do Postgres, em inglês) não vai à tela: texto padrão, e vai ao log', () => {
        for (const message of [
            'new row for relation "purchase_receipt_item_quality" violates check constraint "purchase_receipt_item_quality_quantidade_check"',
            'value for domain x violates check constraint "x_check"',
            'new row violates row-level security policy',
        ]) {
            expect(respostaDoErro({ code: '23514', message })).toEqual({ status: 400, corpo: { error: 'Conferência recusada.' }, logar: true });
        }
    });
});

it('pathDoDocumento: pasta = pedido', () => {
    expect(pathDoDocumento(PEDIDO, 'u', 'nf.pdf')).toBe(`${PEDIDO}/u_nf.pdf`);
});

// ── Qualidade SiAC fase 3a: ficha do material (lotes) e nota fiscal no corpo do receber ──
describe('validarPedido — qualidade e nota (fase 3a)', () => {
    const MAT = '11111111-1111-4111-8111-111111111111';
    const CK = '22222222-2222-4222-8222-222222222221';
    const LOTE = {
        controlledItemId: MAT.toUpperCase(), lote: ' L-778 ', semLote: false, validade: '2027-01-31', quantidade: 200,
        fichaResultado: 'reprovado', quantidadeReprovada: 20, destino: 'devolvido', problema: ' Sacos úmidos ',
        respostas: [{ checklistItemId: CK, responseStatus: 'nao_conforme', notes: ' molhado ' }],
    };
    const receber = (item: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
        validarPedido({ acao: 'receber', orderId: PEDIDO, receiptId: REC, versao: 1, itens: [{ indice: 0, recebida: 200, ...item }], ...extra });

    it('aceita a qualidade, normalizada (uuid minúsculo, textos aparados)', () => {
        const r = receber({ qualidade: [LOTE] }, { nota: { notaFiscal: ' 000123 ', semNota: false } });
        expect(r.ok).toBe(true);
        if (!r.ok || r.pedido.acao !== 'receber') return;
        expect(r.pedido.itens[0].qualidade).toEqual([{
            controlledItemId: MAT, lote: 'L-778', semLote: false, validade: '2027-01-31', quantidade: 200,
            fichaResultado: 'reprovado', quantidadeReprovada: 20, destino: 'devolvido', problema: 'Sacos úmidos',
            respostas: [{ checklistItemId: CK, responseStatus: 'nao_conforme', notes: 'molhado' }],
        }]);
        expect(r.pedido.nota).toEqual({ notaFiscal: '000123', semNota: false, semNotaJustificativa: null });
    });

    it('validade real em ano bissexto passa', () => {
        expect(receber({ qualidade: [{ ...LOTE, validade: '2028-02-29' }] }).ok).toBe(true);
    });

    it('lote de material sem ficha: só a marca (campos omitidos viram o padrão)', () => {
        const r = receber({ qualidade: [{ controlledItemId: MAT, quantidade: 200, fichaResultado: 'sem_ficha' }] });
        expect(r.ok && r.pedido.acao === 'receber' && r.pedido.itens[0].qualidade).toEqual([{
            controlledItemId: MAT, lote: null, semLote: false, validade: null, quantidade: 200,
            fichaResultado: 'sem_ficha', quantidadeReprovada: 0, destino: null, problema: null, respostas: [],
        }]);
    });

    it('item sem qualidade continua sem a chave (corpo de hoje, igual)', () => {
        const r = receber({});
        expect(r.ok && r.pedido.acao === 'receber' && 'qualidade' in r.pedido.itens[0]).toBe(false);
    });

    it.each([
        ['qualidade não é lista', { qualidade: 'x' }],
        ['material não-uuid', { qualidade: [{ ...LOTE, controlledItemId: 'abc' }] }],
        ['quantidade texto', { qualidade: [{ ...LOTE, quantidade: '200' }] }],
        ['resultado estranho', { qualidade: [{ ...LOTE, fichaResultado: 'talvez' }] }],
        ['destino aceito com restrição (só pela decisão)', { qualidade: [{ ...LOTE, destino: 'aceito_restricao' }] }],
        ['validade fora do formato', { qualidade: [{ ...LOTE, validade: '31/01/2027' }] }],
        ['validade impossível (mês 13)', { qualidade: [{ ...LOTE, validade: '2026-13-45' }] }],
        ['validade impossível (31/02)', { qualidade: [{ ...LOTE, validade: '2027-02-31' }] }],
        ['semLote texto', { qualidade: [{ ...LOTE, semLote: 'sim' }] }],
        ['resposta com status estranho', { qualidade: [{ ...LOTE, respostas: [{ checklistItemId: CK, responseStatus: 'ok' }] }] }],
        ['resposta sem item da ficha', { qualidade: [{ ...LOTE, respostas: [{ responseStatus: 'conforme' }] }] }],
        ['lotes demais', { qualidade: Array.from({ length: 51 }, () => LOTE) }],
    ])('recusa qualidade: %s', (_n, item) => {
        expect(receber(item)).toEqual({ ok: false, erro: 'Itens da conferência inválidos.' });
    });

    it.each([
        ['nota não é objeto', 'NF 1', 'Nota fiscal inválida.'],
        ['semNota texto', { semNota: 'sim' }, 'Nota fiscal inválida.'],
        ['número da nota não é texto', { notaFiscal: 123 }, 'Nota fiscal inválida.'],
        ['sem nota sem justificativa', { semNota: true, semNotaJustificativa: '  ' }, 'Sem nota fiscal: escreva a justificativa.'],
    ])('recusa nota: %s', (_n, nota, erro) => {
        expect(receber({}, { nota })).toEqual({ ok: false, erro });
    });

    it('nota vazia = sem nota informada (null)', () => {
        const r = receber({}, { nota: { notaFiscal: ' ', semNota: false } });
        expect(r.ok && r.pedido.acao === 'receber' && r.pedido.nota).toBeNull();
    });

    it('serializa para as chaves que o núcleo lê', () => {
        const r = receber({ qualidade: [LOTE] });
        if (!r.ok || r.pedido.acao !== 'receber') throw new Error('esperava ok');
        expect(loteParaNucleo(r.pedido.itens[0].qualidade![0])).toEqual({
            controlled_item_id: MAT, lote: 'L-778', sem_lote: false, validade: '2027-01-31', quantidade: 200,
            ficha_resultado: 'reprovado', quantidade_reprovada: 20, destino: 'devolvido', problema: 'Sacos úmidos',
            respostas: [{ checklist_item_id: CK, response_status: 'nao_conforme', notes: 'molhado' }],
        });
        expect(notaParaNucleo({ notaFiscal: null, semNota: true, semNotaJustificativa: 'Remessa' }))
            .toEqual({ nota_fiscal: null, sem_nota: true, sem_nota_justificativa: 'Remessa' });
    });
});

it('marcaDoItemDoPedido: só uuid vale como marca (como o núcleo lê)', () => {
    expect(marcaDoItemDoPedido({ code: 'C1', controlledItemId: '11111111-1111-4111-8111-11111111111A' })).toBe('11111111-1111-4111-8111-11111111111a');
    expect(marcaDoItemDoPedido({ code: 'C1', controlledItemId: 'cimento' })).toBeNull();
    expect(marcaDoItemDoPedido({ code: 'C1' })).toBeNull();
    expect(marcaDoItemDoPedido(null)).toBeNull();
});
