import { describe, expect, it } from 'vitest';
import { agruparEspelho, opcoesDeAgruparEspelho, ordenarEspelho, type LeitorDoEspelho } from '../utils/espelhoVendasGrupos';
import { CHAVE_VAZIA } from '../utils/agruparLinhas';

// docs/planos/2026-11-28-espelho-vendas-agrupar.md
const LEITOR: LeitorDoEspelho = {
    publicar: u => u.id !== 'b',
    statusComercial: u => (u.id === 'c' ? 'Não publicado' : 'Disponível'),
    rotulosDeStatus: { DISPONIVEL: 'Disponível', RESERVADO: 'Reservado', VENDIDO: 'Vendido', PERMUTADO: 'Permutado' },
};
const u = (id: string, campos: Record<string, unknown> = {}) => ({ id, name: id, status: 'DISPONIVEL', ...campos });

describe('agruparEspelho', () => {
    it('Status na ordem do ciclo (não alfabética) e total = soma do preço de tabela', () => {
        const lista = [u('a', { status: 'VENDIDO', price: 300 }), u('b', { status: 'DISPONIVEL', price: 100 }), u('c', { status: 'RESERVADO', price: 200 }), u('d', { status: 'DISPONIVEL', price: 50 })];
        const gs = agruparEspelho(lista, 'status', 'asc', LEITOR);
        expect(gs.map(g => g.label)).toEqual(['Disponível', 'Reservado', 'Vendido']);
        expect(gs[0].total).toBe(150);
    });

    it('total com o preço do Comercial quando o leitor o fornece (a unidade publicada não guarda preço)', () => {
        const lista = [u('a', { status: 'DISPONIVEL', price: null }), u('b', { status: 'DISPONIVEL', price: 100 })];
        const gs = agruparEspelho(lista, 'status', 'asc', { ...LEITOR, preco: x => (x.id === 'a' ? 500 : x.price) });
        expect(gs[0].total).toBe(600);
    });

    it('Publicar e Vendável: "sim" primeiro; vendável vazio conta como vendável', () => {
        const lista = [u('b'), u('a', { is_vendavel: null }), u('c', { is_vendavel: false })];
        expect(agruparEspelho(lista, 'publicar', 'asc', LEITOR).map(g => g.label)).toEqual(['Publicar', 'Não publicar']);
        const v = agruparEspelho(lista, 'vendavel', 'asc', LEITOR);
        expect(v.map(g => [g.label, g.itens.map(i => i.id)])).toEqual([['Vendável', ['b', 'a']], ['Não vendável', ['c']]]);
    });

    it('Vagas numérica com singular/plural; sem valor vai para o fim; Decrescente inverte', () => {
        const lista = [u('a', { parking_spaces: 2 }), u('b', { parking_spaces: 1 }), u('c', {})];
        expect(agruparEspelho(lista, 'vagas', 'asc', LEITOR).map(g => g.label)).toEqual(['1 vaga', '2 vagas', 'Sem vagas informadas']);
        expect(agruparEspelho(lista, 'vagas', 'desc', LEITOR).map(g => g.key)).toEqual(['2', '1', CHAVE_VAZIA]);
    });

    it('Status (Comercial) pelo texto da coluna, inclusive "Não publicado"', () => {
        expect(agruparEspelho([u('a'), u('c')], 'statusComercial', 'asc', LEITOR).map(g => g.label)).toEqual(['Disponível', 'Não publicado']);
    });

    it('opções: Lote troca Torre/Pavimento/Dormitórios/Vagas/Banheiros por Quadra', () => {
        expect(opcoesDeAgruparEspelho(true).map(o => o.value)).toEqual(['publicar', 'vendavel', 'quadra', 'area', 'status', 'statusComercial']);
        expect(opcoesDeAgruparEspelho(false).map(o => o.value)).toContain('pavimento');
        // Torre saiu (30/11/2026): a tabela mostra uma torre por vez.
        expect(opcoesDeAgruparEspelho(false).map(o => o.value)).not.toContain('torre');
    });
});

describe('ordenarEspelho', () => {
    it('sem coluna: a ordem do serviço; com coluna: natural pt-BR, vazio sempre por último', () => {
        const lista = [u('102'), u('1001'), u('101', { floor: null })];
        expect(ordenarEspelho(lista, null, 'asc', LEITOR).map(x => x.id)).toEqual(['102', '1001', '101']);
        expect(ordenarEspelho(lista, 'name', 'asc', LEITOR).map(x => x.id)).toEqual(['101', '102', '1001']);
        expect(ordenarEspelho(lista, 'name', 'desc', LEITOR).map(x => x.id)).toEqual(['1001', '102', '101']);
        const andares = [u('a', { floor: 2 }), u('b', {}), u('c', { floor: 1 })];
        expect(ordenarEspelho(andares, 'floor', 'desc', LEITOR).map(x => x.id)).toEqual(['a', 'c', 'b']);
    });

    it('Status pela ordem do ciclo', () => {
        const lista = [u('a', { status: 'VENDIDO' }), u('b', { status: 'DISPONIVEL' }), u('c', { status: 'RESERVADO' })];
        expect(ordenarEspelho(lista, 'status', 'asc', LEITOR).map(x => x.id)).toEqual(['b', 'c', 'a']);
    });
});
