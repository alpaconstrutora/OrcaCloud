/**
 * lib/recebimento.ts — a regra do recebimento (celular, link e computador; a Edge
 * `pedido-recebimento` usa como verdade). docs/planos/2026-11-27-recebimento-mobile.md.
 */
import { describe, it, expect } from 'vitest';
import {
    podeReceber, motivoParaNaoReceber, saldoPorItem, montarLinhas, statusDoRecebimento,
    statusDoPedidoApos, divergenciasDe, relatorioLegado, caminhoDoComprovante, ErroDeRecebimento,
    quantidadeQueConta, fichaMaterialCompleta, motivosDaFvm, resultadoDaFicha, haRetidoPendente, aguardandoDecisaoDoRetido, MOTIVO_AGUARDANDO_RETIDO, rotuloDoProblema,
    retidoSemDecisao, retidoPendentePorItem,
    type QualidadeDoLote, type NotaDoRecibo, type EntradaDoItem,
} from '../lib/recebimento';

const ITENS = [
    { code: 'C1', description: 'Cimento', unit: 'sc', quantity: 10 },
    { code: 'A1', description: 'Areia', unit: 'm3', quantity: 4 },
];

describe('podeReceber (CIF já "Em Trânsito"; FOB só retirado)', () => {
    it.each([
        ['Em Trânsito', false, true], ['Entregue', false, true], ['Separação', false, false], ['Confirmado', false, false],
        ['Recebido', false, false], ['Divergência', false, false],
        ['Entregue', true, true], ['Em Trânsito', true, false], ['Confirmado', true, false],
    ])('%s (FOB=%s) → %s', (status, fob, esperado) => {
        expect(podeReceber(status, fob)).toBe(esperado);
    });

    it('motivo de não poder', () => {
        expect(motivoParaNaoReceber('Entregue', false)).toBeNull();
        expect(motivoParaNaoReceber('Recebido', false)).toBe('Este pedido já foi conferido.');
        expect(motivoParaNaoReceber('Confirmado', true)).toBe('Registre a retirada antes de conferir.');
        expect(motivoParaNaoReceber('Separação', false)).toBe('O fornecedor ainda não despachou este pedido.');
    });
});

describe('saldoPorItem', () => {
    it('sem conferência anterior = quantidade do pedido', () => {
        expect(saldoPorItem(ITENS, [])).toEqual([10, 4]);
    });

    it('desconta só as conferências PARCIAIS, pelo índice', () => {
        const saldo = saldoPorItem(ITENS, [
            { status: 'Parcial', itens: [{ indice: 0, code: 'C1', quantidadeRecebida: 6 }, { indice: 1, code: 'A1', quantidadeRecebida: 4 }] },
            { status: 'Recebido', itens: [{ indice: 0, code: 'C1', quantidadeRecebida: 10 }] },
        ]);
        expect(saldo).toEqual([4, 0]);
    });

    it('conferência antiga sem índice casa pelo código, sem usar o mesmo item duas vezes', () => {
        const dois = [{ code: 'X', quantity: 5 }, { code: 'X', quantity: 5 }];
        const saldo = saldoPorItem(dois, [{ status: 'Parcial', itens: [{ code: 'X', quantidadeRecebida: 2 }, { code: 'X', quantidadeRecebida: 3 }] }]);
        expect(saldo).toEqual([3, 2]);
    });
});

describe('montarLinhas + status', () => {
    it('tudo recebido → Recebido; pedido fica Recebido; nenhuma divergência', () => {
        const linhas = montarLinhas(ITENS, [10, 4], [{ indice: 0, recebida: 10 }, { indice: 1, recebida: 4 }]);
        expect(statusDoRecebimento(linhas)).toBe('Recebido');
        expect(statusDoPedidoApos('Recebido')).toBe('Recebido');
        expect(divergenciasDe(linhas)).toEqual([]);
        expect(relatorioLegado(linhas)).toBeNull();
    });

    it('a menor SEM "o resto vem depois" → Divergência faltando, com a quantidade que faltou (paridade com o modal antigo)', () => {
        const linhas = montarLinhas(ITENS, [10, 4], [{ indice: 0, recebida: 7 }, { indice: 1, recebida: 4 }]);
        expect(statusDoRecebimento(linhas)).toBe('Divergência');
        expect(divergenciasDe(linhas)).toEqual([{ orderItemCode: 'C1', description: 'Cimento', unit: 'sc', issue: 'faltando', quantity: 3, notes: null }]);
    });

    it('quebrado → Divergência quebrado', () => {
        const linhas = montarLinhas(ITENS, [10, 4], [{ indice: 0, recebida: 8, problema: 'quebrado', obs: '2 sacos rasgados' }, { indice: 1, recebida: 4 }]);
        expect(statusDoRecebimento(linhas)).toBe('Divergência');
        expect(divergenciasDe(linhas)[0]).toMatchObject({ issue: 'quebrado', quantity: 2, notes: '2 sacos rasgados' });
    });

    it('a menor COM "o resto vem depois" → Parcial; pedido fica Entregue; sem divergência', () => {
        const linhas = montarLinhas(ITENS, [10, 4], [{ indice: 0, recebida: 6, restoDepois: true }, { indice: 1, recebida: 4 }]);
        expect(statusDoRecebimento(linhas)).toBe('Parcial');
        expect(statusDoPedidoApos('Parcial')).toBe('Entregue');
        expect(divergenciasDe(linhas)).toEqual([]);
    });

    it('segunda conferência: só os itens com saldo, esperando o saldo', () => {
        const saldo = saldoPorItem(ITENS, [{ status: 'Parcial', itens: [{ indice: 0, quantidadeRecebida: 6 }, { indice: 1, quantidadeRecebida: 4 }] }]);
        const linhas = montarLinhas(ITENS, saldo, [{ indice: 0, recebida: 4 }]);
        expect(linhas).toHaveLength(1);
        expect(linhas[0]).toMatchObject({ indice: 0, pedida: 4, recebida: 4 });
        expect(statusDoRecebimento(linhas)).toBe('Recebido');
    });

    it('uma divergência pesa mais que o parcial', () => {
        const linhas = montarLinhas(ITENS, [10, 4], [{ indice: 0, recebida: 6, restoDepois: true }, { indice: 1, recebida: 1 }]);
        expect(statusDoRecebimento(linhas)).toBe('Divergência');
        expect(divergenciasDe(linhas).map(d => d.orderItemCode)).toEqual(['A1']);
    });

    it('descrição e unidade vêm do pedido, não da entrada', () => {
        const linhas = montarLinhas(ITENS, [10, 4], [
            { indice: 0, recebida: 10, ...({ description: 'forjada' } as object) },
            { indice: 1, recebida: 4 },
        ]);
        expect(linhas[0].description).toBe('Cimento');
    });
});

describe('montarLinhas recusa entrada inválida', () => {
    const casos: [string, Parameters<typeof montarLinhas>[2], RegExp][] = [
        ['índice fora do pedido', [{ indice: 5, recebida: 1 }], /não existe/],
        ['item repetido', [{ indice: 0, recebida: 1 }, { indice: 0, recebida: 1 }, { indice: 1, recebida: 4 }], /duas vezes/],
        ['item com saldo sem conferência', [{ indice: 0, recebida: 10 }], /Falta conferir o item 2/],
        ['quantidade negativa', [{ indice: 0, recebida: -1 }, { indice: 1, recebida: 4 }], /inválida/],
        ['quantidade NaN', [{ indice: 0, recebida: Number.NaN }, { indice: 1, recebida: 4 }], /inválida/],
        ['acima do saldo', [{ indice: 0, recebida: 11 }, { indice: 1, recebida: 4 }], /mais do que o saldo/],
        ['resto depois sem falta', [{ indice: 0, recebida: 10, restoDepois: true }, { indice: 1, recebida: 4 }], /só vale para item recebido a menor/],
        ['resto depois + problema', [{ indice: 0, recebida: 5, restoDepois: true, problema: 'quebrado' }, { indice: 1, recebida: 4 }], /não os dois/],
        ['problema desconhecido', [{ indice: 0, recebida: 5, problema: 'sumiu' as never }, { indice: 1, recebida: 4 }], /Problema inválido/],
    ];
    it.each(casos)('%s', (_n, entradas, msg) => {
        expect(() => montarLinhas(ITENS, [10, 4], entradas)).toThrow(ErroDeRecebimento);
        expect(() => montarLinhas(ITENS, [10, 4], entradas)).toThrow(msg);
    });

    it('item já todo recebido não entra', () => {
        expect(() => montarLinhas(ITENS, [0, 4], [{ indice: 0, recebida: 1 }, { indice: 1, recebida: 4 }])).toThrow(/já foi todo recebido/);
    });
});

it('rótulo do problema da divergência: minúsculo, no meio da frase (inclui "reprovado" da FVM)', () => {
    expect(['faltando', 'quebrado', 'reprovado'].map(rotuloDoProblema)).toEqual(['faltou', 'quebrado', 'reprovado']);
    expect(rotuloDoProblema('outro')).toBe('outro');
    expect(rotuloDoProblema(null)).toBe('');
});

it('caminho do comprovante: pasta = pedido (política do bucket receipts)', () => {
    expect(caminhoDoComprovante('po1', 'r1')).toBe('po1/receipt_r1.jpg');
});

// ── Qualidade SiAC fase 3a: FVM no recebimento (docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md, Task 3) ──
// Regra irmã: supabase/migrations/aplicar_20271204910000_qualidade_fase3a_nucleo.sql (núcleo e
// _recebimento_saldo_do_pedido) — os textos dos motivos são os MESMOS do núcleo.
describe('FVM no recebimento', () => {
    const MAT = '11111111-1111-4111-8111-111111111111';
    const OUTRO = '33333333-3333-4333-8333-333333333333';
    const CK1 = '22222222-2222-4222-8222-222222222221';
    const CK2 = '22222222-2222-4222-8222-222222222222';
    const FICHA = [{ id: CK1 }, { id: CK2 }];
    const NOTA: NotaDoRecibo = { notaFiscal: '123', semNota: false, semNotaJustificativa: null };
    const CIM = [{ code: 'C1', description: 'Cimento', unit: 'sc', quantity: 200, controlledItemId: MAT }];
    const ROT = 'item 1 (Cimento)';
    const LINK = 'Confira este material pelo app logado ou no computador';

    const lote = (o: Partial<QualidadeDoLote> = {}): QualidadeDoLote => ({
        controlledItemId: MAT, lote: 'L-778', semLote: false, validade: null, quantidade: 200,
        fichaResultado: 'aprovado', quantidadeReprovada: 0, destino: null, problema: null,
        respostas: [
            { checklistItemId: CK1, responseStatus: 'conforme', notes: null },
            { checklistItemId: CK2, responseStatus: 'conforme', notes: null },
        ],
        ...o,
    });
    const reprovado = (destino: 'devolvido' | 'retido', qtd: number, o: Partial<QualidadeDoLote> = {}) => lote({
        fichaResultado: 'reprovado', quantidadeReprovada: qtd, destino, problema: 'Sacos úmidos',
        respostas: [
            { checklistItemId: CK1, responseStatus: 'nao_conforme', notes: null },
            { checklistItemId: CK2, responseStatus: 'conforme', notes: null },
        ],
        ...o,
    });

    describe('quantidadeQueConta = recebida − devolvida − retida sem decisão', () => {
        it('200 com 20 devolvidos e 10 retidos → 170', () => {
            expect(quantidadeQueConta(200, [reprovado('devolvido', 20, { quantidade: 100 }), reprovado('retido', 10, { quantidade: 100 })])).toBe(170);
        });
        it('aceito com restrição conta; sem lotes = recebida', () => {
            expect(quantidadeQueConta(200, [reprovado('retido', 10, { destino: 'aceito_restricao' })])).toBe(200);
            expect(quantidadeQueConta(200, [])).toBe(200);
        });
    });

    describe('saldoPorItem com os lotes das conferências anteriores', () => {
        const anterior = (lotes: Partial<QualidadeDoLote>[]) => [{ status: 'Parcial', itens: [{ indice: 0, code: 'C1', quantidadeRecebida: 200, lotes }] }];
        it('devolvido com reposição volta ao saldo', () => {
            expect(saldoPorItem(CIM, anterior([{ destino: 'devolvido', quantidadeReprovada: 20 }]))).toEqual([20]);
        });
        it('retido pendente fica FORA do saldo (não volta enquanto não se decide)', () => {
            expect(saldoPorItem(CIM, anterior([{ destino: 'retido', quantidadeReprovada: 10 }]))).toEqual([0]);
        });
        it('retido decidido: devolver vira saldo; aceitar com restrição não', () => {
            expect(saldoPorItem(CIM, anterior([{ destino: 'devolvido', quantidadeReprovada: 10 }]))).toEqual([10]);
            expect(saldoPorItem(CIM, anterior([{ destino: 'aceito_restricao', quantidadeReprovada: 10 }]))).toEqual([0]);
        });
    });

    describe('status e divergências', () => {
        it('retido pendente → Parcial (pedido Entregue), sem divergência', () => {
            const linhas = montarLinhas(CIM, [200], [{ indice: 0, recebida: 200, qualidade: [reprovado('retido', 10)] }]);
            expect(statusDoRecebimento(linhas)).toBe('Parcial');
            expect(statusDoPedidoApos(statusDoRecebimento(linhas))).toBe('Entregue');
            expect(divergenciasDe(linhas)).toEqual([]);
        });

        it('retido pendente VENCE a divergência de outro item, e a falta/quebra vira saldo (sem divergência)', () => {
            const dois = [...CIM, { code: 'A1', description: 'Areia', unit: 'm3', quantity: 4 }];
            const linhas = montarLinhas(dois, [200, 4], [{ indice: 0, recebida: 200, qualidade: [reprovado('retido', 10)] }, { indice: 1, recebida: 1 }]);
            expect(statusDoRecebimento(linhas)).toBe('Parcial');
            expect(divergenciasDe(linhas)).toEqual([]);
            const quebrado = montarLinhas(dois, [200, 4], [{ indice: 0, recebida: 200, qualidade: [reprovado('retido', 10)] }, { indice: 1, recebida: 1, problema: 'quebrado' }]);
            expect(statusDoRecebimento(quebrado)).toBe('Parcial');
            expect(divergenciasDe(quebrado)).toEqual([]);
            expect(relatorioLegado(quebrado)).toBeNull();
        });

        it('regressão — sem retido pendente, falta e quebra seguem divergência', () => {
            const dois = [...CIM, { code: 'A1', description: 'Areia', unit: 'm3', quantity: 4 }];
            const linhas = montarLinhas(dois, [200, 4], [{ indice: 0, recebida: 200, qualidade: [lote()] }, { indice: 1, recebida: 1, problema: 'quebrado' }]);
            expect(statusDoRecebimento(linhas, { retidoAnterior: false })).toBe('Divergência');
            expect(divergenciasDe(linhas, { retidoAnterior: false }).map(d => [d.orderItemCode, d.issue, d.quantity])).toEqual([['A1', 'quebrado', 3]]);
        });

        it('devolvido SEM reposição → Divergência "reprovado" com a quantidade devolvida e o código do item', () => {
            const linhas = montarLinhas(CIM, [200], [{ indice: 0, recebida: 200, qualidade: [reprovado('devolvido', 20)] }]);
            expect(statusDoRecebimento(linhas)).toBe('Divergência');
            expect(divergenciasDe(linhas)).toEqual([{ orderItemCode: 'C1', description: 'Cimento', unit: 'sc', issue: 'reprovado', quantity: 20, notes: 'Sacos úmidos' }]);
            expect(relatorioLegado(linhas)).toEqual([{ code: 'C1', description: 'Cimento', issue: 'reprovado', quantity: 20 }]);
        });

        it('devolvido COM "a reposição vem depois" → Parcial, sem divergência (recebido inteiro também aceita a marca)', () => {
            const linhas = montarLinhas(CIM, [200], [{ indice: 0, recebida: 200, restoDepois: true, qualidade: [reprovado('devolvido', 20)] }]);
            expect(statusDoRecebimento(linhas)).toBe('Parcial');
            expect(divergenciasDe(linhas)).toEqual([]);
        });

        it('devolvido sem reposição + retido em outro item → Parcial, e o devolvido vira SALDO (sem "reprovado" — senão ficaria aberto em dobro)', () => {
            const dois = [...CIM, { code: 'B1', description: 'Bloco', unit: 'un', quantity: 100, controlledItemId: MAT }];
            const linhas = montarLinhas(dois, [200, 100], [
                { indice: 0, recebida: 200, qualidade: [reprovado('devolvido', 20)] },
                { indice: 1, recebida: 100, qualidade: [reprovado('retido', 5, { quantidade: 100 })] },
            ]);
            expect(statusDoRecebimento(linhas)).toBe('Parcial');
            expect(divergenciasDe(linhas)).toEqual([]);
            expect(relatorioLegado(linhas)).toBeNull();
            // Gravada Parcial, o devolvido volta ao saldo (o núcleo soma igual em _recebimento_saldo_do_pedido).
            expect(saldoPorItem(dois, [{ status: 'Parcial', itens: [
                { indice: 0, code: 'C1', quantidadeRecebida: 200, lotes: [{ destino: 'devolvido', quantidadeReprovada: 20 }] },
                { indice: 1, code: 'B1', quantidadeRecebida: 100, lotes: [{ destino: 'retido', quantidadeReprovada: 5 }] },
            ] }])).toEqual([20, 0]);
        });

        describe('retido pendente de conferência ANTERIOR segura o pedido aberto', () => {
            const conf1 = [{ status: 'Parcial', itens: [{ indice: 0, code: 'C1', quantidadeRecebida: 100, lotes: [{ destino: 'retido' as const, quantidadeReprovada: 10 }] }] }];

            it('haRetidoPendente: só retido sem decisão conta (decidido ou devolvido não)', () => {
                expect(haRetidoPendente(conf1)).toBe(true);
                expect(haRetidoPendente([])).toBe(false);
                expect(haRetidoPendente([{ status: 'Parcial', itens: [{ indice: 0, quantidadeRecebida: 100, lotes: [{ destino: 'aceito_restricao', quantidadeReprovada: 10 }] }] }])).toBe(false);
                expect(haRetidoPendente([{ status: 'Parcial', itens: [{ indice: 0, quantidadeRecebida: 100, lotes: [{ destino: 'devolvido', quantidadeReprovada: 10 }] }] }])).toBe(false);
                expect(haRetidoPendente([{ status: 'Parcial', itens: [{ indice: 0, quantidadeRecebida: 100 }] }])).toBe(false);
            });

            it('conf. 1: 100 de 200 com "o resto vem depois" e 10 retidos; conf. 2 recebe os 100 restantes ok → Parcial (não Recebido)', () => {
                const saldo = saldoPorItem(CIM, conf1);
                expect(saldo).toEqual([100]);
                const linhas = montarLinhas(CIM, saldo, [{ indice: 0, recebida: 100, qualidade: [lote({ quantidade: 100 })] }]);
                expect(statusDoRecebimento(linhas)).toBe('Recebido');
                expect(statusDoRecebimento(linhas, { retidoAnterior: true })).toBe('Parcial');
                expect(statusDoPedidoApos(statusDoRecebimento(linhas, { retidoAnterior: true }))).toBe('Entregue');
                expect(divergenciasDe(linhas, { retidoAnterior: true })).toEqual([]);
            });

            it('sem saldo e só retido pendente: aguardando a decisão da qualidade (não há o que conferir)', () => {
                const tudo = [{ status: 'Parcial', itens: [{ indice: 0, code: 'C1', quantidadeRecebida: 200, lotes: [{ destino: 'retido' as const, quantidadeReprovada: 10 }] }] }];
                expect(saldoPorItem(CIM, tudo)).toEqual([0]);
                expect(aguardandoDecisaoDoRetido(saldoPorItem(CIM, tudo), tudo)).toBe(true);
                expect(MOTIVO_AGUARDANDO_RETIDO).toBe('Aguardando a decisão da qualidade sobre o material retido.');
                // Com saldo, confere normalmente; sem retido pendente, não é este caso.
                expect(aguardandoDecisaoDoRetido(saldoPorItem(CIM, conf1), conf1)).toBe(false);
                expect(aguardandoDecisaoDoRetido([0], [])).toBe(false);
            });

            it('retidoSemDecisao (lotes de um item) e retidoPendentePorItem: só o retido sem decisão, por item do pedido (teste real 04/12)', () => {
                expect(retidoSemDecisao([{ destino: 'retido', quantidadeReprovada: 2 }, { destino: 'devolvido', quantidadeReprovada: 3 }, { destino: 'retido', quantidadeReprovada: 1 }])).toBe(3);
                expect(retidoSemDecisao([{ destino: 'aceito_restricao', quantidadeReprovada: 2 }])).toBe(0);
                expect(retidoSemDecisao(null)).toBe(0);
                const DOIS = [...CIM, { code: 'B1', description: 'Brita', unit: 'm3', quantity: 10 }];
                const confs = [
                    { status: 'Parcial', itens: [
                        { indice: 0, code: 'C1', quantidadeRecebida: 100, lotes: [{ destino: 'retido' as const, quantidadeReprovada: 10 }] },
                        { indice: 1, code: 'B1', quantidadeRecebida: 10, lotes: [{ destino: 'aceito_restricao' as const, quantidadeReprovada: 4 }] },
                    ] },
                    // conferência antiga sem índice casa pelo código, como no saldo
                    { status: 'Parcial', itens: [{ code: 'C1', quantidadeRecebida: 100, lotes: [{ destino: 'retido' as const, quantidadeReprovada: 5 }] }] },
                ];
                expect(retidoPendentePorItem(DOIS, confs)).toEqual([15, 0]);
                expect(retidoPendentePorItem(DOIS, [])).toEqual([0, 0]);
            });

            it('retido anterior também vence a divergência: falta e quebra viram saldo, sem divergência', () => {
                const linhas = montarLinhas(CIM, [100], [{ indice: 0, recebida: 60 }]);
                expect(statusDoRecebimento(linhas)).toBe('Divergência');
                expect(divergenciasDe(linhas).map(d => d.issue)).toEqual(['faltando']);
                expect(statusDoRecebimento(linhas, { retidoAnterior: true })).toBe('Parcial');
                expect(divergenciasDe(linhas, { retidoAnterior: true })).toEqual([]);
                const quebrado = montarLinhas(CIM, [100], [{ indice: 0, recebida: 60, problema: 'quebrado' }]);
                expect(divergenciasDe(quebrado, { retidoAnterior: true })).toEqual([]);
                expect(relatorioLegado(quebrado, { retidoAnterior: true })).toBeNull();
            });

            it('devolvido sem reposição com retido anterior → Parcial, devolvido como saldo, sem "reprovado"', () => {
                const linhas = montarLinhas(CIM, [100], [{ indice: 0, recebida: 100, qualidade: [reprovado('devolvido', 20, { quantidade: 100 })] }]);
                expect(statusDoRecebimento(linhas)).toBe('Divergência');
                expect(statusDoRecebimento(linhas, { retidoAnterior: true })).toBe('Parcial');
                expect(divergenciasDe(linhas, { retidoAnterior: true })).toEqual([]);
                expect(relatorioLegado(linhas, { retidoAnterior: true })).toBeNull();
            });
        });

        it('devolvido "com reposição" numa conferência que FECHA (Divergência por outro item) → a reposição não vem: "reprovado" do item', () => {
            const dois = [...CIM, { code: 'A1', description: 'Areia', unit: 'm3', quantity: 4 }];
            const linhas = montarLinhas(dois, [200, 4], [
                { indice: 0, recebida: 200, restoDepois: true, qualidade: [reprovado('devolvido', 20)] },
                { indice: 1, recebida: 4, problema: 'quebrado' },
            ]);
            expect(statusDoRecebimento(linhas)).toBe('Divergência');
            expect(divergenciasDe(linhas).map(d => [d.orderItemCode, d.issue, d.quantity])).toEqual([['C1', 'reprovado', 20], ['A1', 'quebrado', 0]]);
            const aMenor = montarLinhas(dois, [200, 4], [
                { indice: 0, recebida: 200, restoDepois: true, qualidade: [reprovado('devolvido', 20)] },
                { indice: 1, recebida: 1 },
            ]);
            expect(statusDoRecebimento(aMenor)).toBe('Divergência');
            expect(divergenciasDe(aMenor).map(d => [d.orderItemCode, d.issue])).toEqual([['C1', 'reprovado'], ['A1', 'faltando']]);
        });

        it('espelho: só o devolvido com reposição (o resto recebido) → Parcial, sem "reprovado"', () => {
            const dois = [...CIM, { code: 'A1', description: 'Areia', unit: 'm3', quantity: 4 }];
            const linhas = montarLinhas(dois, [200, 4], [
                { indice: 0, recebida: 200, restoDepois: true, qualidade: [reprovado('devolvido', 20)] },
                { indice: 1, recebida: 4 },
            ]);
            expect(statusDoRecebimento(linhas)).toBe('Parcial');
            expect(divergenciasDe(linhas)).toEqual([]);
        });

        it('a linha leva a marca do pedido e os lotes', () => {
            const [l] = montarLinhas(CIM, [200], [{ indice: 0, recebida: 200, qualidade: [lote()] }]);
            expect(l.controlledItemId).toBe(MAT);
            expect(l.qualidade).toEqual([lote()]);
        });
    });

    describe('fichaMaterialCompleta (motivos em português; vazio = ok)', () => {
        it('ficha completa, com NF → nenhum motivo; "A granel, sem lote" vale no lugar do lote', () => {
            expect(fichaMaterialCompleta(FICHA, lote(), NOTA, 'APP', ROT)).toEqual([]);
            expect(fichaMaterialCompleta(FICHA, lote({ lote: null, semLote: true }), NOTA, 'APP', ROT)).toEqual([]);
            expect(fichaMaterialCompleta(FICHA, reprovado('retido', 10), NOTA, 'APP', ROT)).toEqual([]);
        });
        it('sem lote', () => {
            expect(fichaMaterialCompleta(FICHA, lote({ lote: '  ' }), NOTA, 'APP', ROT))
                .toEqual(['Informe o lote do item 1 (Cimento) ou marque "A granel, sem lote".']);
        });
        it('sem NF; "Sem nota fiscal" sem justificativa; com justificativa passa', () => {
            expect(fichaMaterialCompleta(FICHA, lote(), null, 'APP', ROT))
                .toEqual(['Informe o número da nota fiscal ou marque "Sem nota fiscal" com a justificativa.']);
            expect(fichaMaterialCompleta(FICHA, lote(), { notaFiscal: null, semNota: true, semNotaJustificativa: ' ' }, 'APP', ROT))
                .toEqual(['Sem nota fiscal: escreva a justificativa.']);
            expect(fichaMaterialCompleta(FICHA, lote(), { notaFiscal: null, semNota: true, semNotaJustificativa: 'Remessa da obra vizinha' }, 'APP', ROT)).toEqual([]);
        });
        it('"não se aplica" sem observação', () => {
            const l = lote({ respostas: [{ checklistItemId: CK1, responseStatus: 'nao_aplicavel', notes: ' ' }, { checklistItemId: CK2, responseStatus: 'conforme', notes: null }] });
            expect(fichaMaterialCompleta(FICHA, l, NOTA, 'APP', ROT)).toEqual(['Ficha do item 1 (Cimento): "não se aplica" exige observação.']);
            const ok = lote({ respostas: [{ checklistItemId: CK1, responseStatus: 'nao_aplicavel', notes: 'Sem embalagem' }, { checklistItemId: CK2, responseStatus: 'conforme', notes: null }] });
            expect(fichaMaterialCompleta(FICHA, ok, NOTA, 'APP', ROT)).toEqual([]);
        });
        it('não conforme sem destino (ou sem quantidade reprovada, ou sem problema)', () => {
            const msg = 'Item não conforme no item 1 (Cimento): informe a quantidade reprovada (até a do lote), o destino (Devolvido ou Retido aguardando decisão) e o problema.';
            expect(fichaMaterialCompleta(FICHA, reprovado('retido', 10, { destino: null }), NOTA, 'APP', ROT)).toEqual([msg]);
            expect(fichaMaterialCompleta(FICHA, reprovado('retido', 0), NOTA, 'APP', ROT)).toEqual([msg]);
            expect(fichaMaterialCompleta(FICHA, reprovado('retido', 201), NOTA, 'APP', ROT)).toEqual([msg]);
            expect(fichaMaterialCompleta(FICHA, reprovado('devolvido', 10, { problema: '' }), NOTA, 'APP', ROT)).toEqual([msg]);
        });
        it('item da ficha sem resposta; resultado que não confere; aprovado com destino; ficha não preenchida', () => {
            expect(fichaMaterialCompleta(FICHA, lote({ respostas: [{ checklistItemId: CK1, responseStatus: 'conforme', notes: null }] }), NOTA, 'APP', ROT))
                .toEqual(['Responda todos os itens da ficha de verificação do item 1 (Cimento).']);
            expect(fichaMaterialCompleta(FICHA, reprovado('retido', 10, { fichaResultado: 'aprovado', quantidadeReprovada: 0, destino: null }), NOTA, 'APP', ROT))
                .toEqual(['O resultado da ficha do item 1 (Cimento) não confere com as respostas.']);
            expect(fichaMaterialCompleta(FICHA, lote({ destino: 'retido' }), NOTA, 'APP', ROT))
                .toEqual(['Ficha aprovada no item 1 (Cimento) não tem quantidade reprovada nem destino.']);
            expect(fichaMaterialCompleta(FICHA, lote({ fichaResultado: null }), NOTA, 'APP', ROT)[0])
                .toBe('Preencha a ficha de verificação do item 1 (Cimento).');
            expect(fichaMaterialCompleta(FICHA, null, NOTA, 'APP', ROT)).toEqual(['Preencha a ficha de verificação do item 1 (Cimento).']);
        });
        it('origem LINK → só o motivo exato do núcleo, com ou sem ficha preenchida', () => {
            expect(fichaMaterialCompleta(FICHA, lote(), NOTA, 'LINK')).toEqual([LINK]);
            expect(fichaMaterialCompleta(FICHA, null, null, 'LINK')).toEqual([LINK]);
        });
        it('material SEM ficha: nada pedido (nem pelo link); lote com ficha preenchida é recusado', () => {
            const semFicha = lote({ fichaResultado: 'sem_ficha', lote: null, respostas: [] });
            expect(fichaMaterialCompleta(null, semFicha, null, 'APP', ROT)).toEqual([]);
            expect(fichaMaterialCompleta(null, semFicha, null, 'LINK', ROT)).toEqual([]);
            expect(fichaMaterialCompleta(null, lote(), null, 'APP', ROT))
                .toEqual(['O material do item 1 (Cimento) não tem ficha de verificação — recarregue a conferência.']);
        });
        it('resultadoDaFicha: algum não conforme → reprovado', () => {
            expect(resultadoDaFicha(lote().respostas)).toBe('aprovado');
            expect(resultadoDaFicha(reprovado('retido', 1).respostas)).toBe('reprovado');
        });
    });

    describe('motivosDaFvm (a conferência inteira, na ordem do núcleo)', () => {
        const FICHAS = { [MAT]: FICHA, [OUTRO]: null };
        const linhasCom = (e: Partial<EntradaDoItem>, itens = CIM) => montarLinhas(itens, itens.map(i => i.quantity), [{ indice: 0, recebida: 200, ...e }]);

        it('conferência completa → nenhum motivo; item sem marca e sem lotes → nada', () => {
            expect(motivosDaFvm(linhasCom({ qualidade: [lote()] }), FICHAS, NOTA, 'APP')).toEqual([]);
            expect(motivosDaFvm(montarLinhas(ITENS, [10, 4], [{ indice: 0, recebida: 10 }, { indice: 1, recebida: 4 }]), FICHAS, null, 'APP')).toEqual([]);
        });
        it('item marcado no pedido sem lotes → motivo do núcleo; pelo LINK, o motivo exato', () => {
            expect(motivosDaFvm(linhasCom({}), FICHAS, NOTA, 'APP'))
                .toEqual(['Item marcado como material controlado no pedido: confira o item 1 (Cimento) com a ficha do material.']);
            expect(motivosDaFvm(linhasCom({}), FICHAS, NOTA, 'LINK')).toEqual([LINK]);
        });
        it('marcado com material SEM ficha: o lote sem_ficha basta, também pelo link', () => {
            const itens = [{ ...CIM[0], controlledItemId: OUTRO }];
            const semFicha = lote({ controlledItemId: OUTRO, fichaResultado: 'sem_ficha', lote: null, respostas: [] });
            expect(motivosDaFvm(linhasCom({ qualidade: [semFicha] }, itens), FICHAS, null, 'LINK')).toEqual([]);
        });
        it('lotes que não somam a recebida; material trocado; dois materiais; lote com quantidade zero', () => {
            expect(motivosDaFvm(linhasCom({ qualidade: [lote({ quantidade: 150 })] }), FICHAS, NOTA, 'APP'))
                .toEqual(['Item marcado como material controlado no pedido: a ficha tem de cobrir toda a quantidade recebida do item 1 (Cimento) (150 de 200).']);
            const semMarca = [{ ...CIM[0], controlledItemId: null }];
            expect(motivosDaFvm(linhasCom({ qualidade: [lote({ quantidade: 150 }), lote({ quantidade: 100 })] }, semMarca), FICHAS, NOTA, 'APP'))
                .toEqual(['Os lotes do item 1 (Cimento) têm de somar a quantidade recebida (250 de 200).']);
            expect(motivosDaFvm(linhasCom({ qualidade: [lote({ controlledItemId: OUTRO })] }), FICHAS, NOTA, 'APP'))
                .toEqual(['Item marcado como material controlado no pedido: o material conferido no item 1 (Cimento) não é o do pedido.']);
            expect(motivosDaFvm(linhasCom({ qualidade: [lote({ quantidade: 100 }), lote({ controlledItemId: OUTRO, quantidade: 100 })] }, semMarca), FICHAS, NOTA, 'APP'))
                .toEqual(['Os lotes do item 1 (Cimento) têm de ser de um material controlado só.']);
            expect(motivosDaFvm(linhasCom({ qualidade: [lote({ quantidade: 200 }), lote({ quantidade: 0 })] }), FICHAS, NOTA, 'APP'))
                .toEqual(['Quantidade de lote inválida no item 1 (Cimento).']);
        });
        it('"+ outro lote": dois lotes somando a recebida; a nota é pedida uma vez só, por último', () => {
            const dois = [lote({ quantidade: 120 }), lote({ quantidade: 80, lote: '' })];
            expect(motivosDaFvm(linhasCom({ qualidade: dois }), FICHAS, null, 'APP')).toEqual([
                'Informe o lote do item 1 (Cimento) ou marque "A granel, sem lote".',
                'Informe o número da nota fiscal ou marque "Sem nota fiscal" com a justificativa.',
            ]);
        });
        it('material desconhecido (fora do mapa: outro SGQ, serviço) fica para o núcleo responder — com lotes ou marcado sem lotes', () => {
            const x = '44444444-4444-4444-8444-444444444444';
            expect(motivosDaFvm(linhasCom({ qualidade: [lote({ controlledItemId: x })] }, [{ ...CIM[0], controlledItemId: null }]), FICHAS, null, 'APP')).toEqual([]);
            expect(motivosDaFvm(linhasCom({}, [{ ...CIM[0], controlledItemId: x }]), FICHAS, null, 'LINK')).toEqual([]);
        });
        it('material sem ficha com vários lotes preenchidos: o motivo aparece uma vez', () => {
            const itens = [{ ...CIM[0], controlledItemId: OUTRO }];
            const doisLotes = [lote({ controlledItemId: OUTRO, quantidade: 120 }), lote({ controlledItemId: OUTRO, quantidade: 80 })];
            expect(motivosDaFvm(linhasCom({ qualidade: doisLotes }, itens), FICHAS, null, 'APP'))
                .toEqual(['O material do item 1 (Cimento) não tem ficha de verificação — recarregue a conferência.']);
        });
    });
});
