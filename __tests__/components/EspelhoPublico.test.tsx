// @vitest-environment jsdom
/**
 * A página do comprador `/espelho/<token>` e a condição na ficha (E2 de
 * docs/planos/2026-12-02-espelho-publico-do-comprador.md). O desenho (three) fica de fora, como no teste do `Espelho3D`.
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../components/espelho3d/webglDisponivel', () => ({ webglDisponivel: () => true, reduzMovimento: () => true }));
vi.mock('../../components/espelho3d/Espelho3DCena', () => ({
    default: (p: { onSelecionar: (id: string | null) => void }) => (
        <>
            <button type="button" onClick={() => p.onSelecionar('302')}>tocar 302</button>
            <button type="button" onClick={() => p.onSelecionar('101')}>tocar 101</button>
        </>
    ),
}));
vi.mock('../../components/paginaDeVenda/FachadaQueAcende', () => ({
    default: (p: { nomeDoEmpreendimento: string; unidades: unknown[]; pagina: { paradas: string[] } }) => (
        <section aria-label="Página de venda">{p.nomeDoEmpreendimento} · {p.unidades.length} unidades · {p.pagina.paradas.length} paradas</section>
    ),
}));
vi.mock('../../services/espelhoPublicoService', async (importOriginal) => {
    const real = await importOriginal<typeof import('../../services/espelhoPublicoService')>();
    return { ...real, espelhoPublicoService: { ler: vi.fn() } };
});

import EspelhoPublico from '../../components/espelhoPublico/EspelhoPublico';
import { espelhoPublicoService, type EspelhoPublico as Dados } from '../../services/espelhoPublicoService';
import type { ImovelDoEstoque } from '../../utils/espelhoDoEstoque';
import { paginaDeVendaPublicaBruta } from '../fixtures/paginaDeVendaPublica';

const ler = espelhoPublicoService.ler as unknown as ReturnType<typeof vi.fn>;
const imovel = (id: string, floor: number, status: string, extra: Partial<ImovelDoEstoque> = {}): ImovelDoEstoque => ({
    id, name: id, type: 'APARTMENT', parent_id: 'predio', status: status as never, block: 'A', floor, private_area: 80, ...extra,
});
const DADOS: Dados = {
    empreendimento: { id: 'predio', nome: 'Garden Cambuhy', incorporadora: 'Alpa', logo_url: null },
    corretor: { nome: 'Geraldo', creci: '12345-F', tem_telefone: true },
    imoveis: [imovel('101', 1, 'SOLD'), imovel('302', 3, 'AVAILABLE', { price: 1_403_359.64 }), imovel('303', 3, 'AVAILABLE')],
    torres: [], plantas: [], decorado: [],
    condicao: {
        etapas: [
            { rotulo: 'Sinal', percentual: 13, parcelas: 1, periodicidade: 'ATO' },
            { rotulo: 'Mensais', percentual: 12, parcelas: 7, periodicidade: 'MENSAL' },
            { rotulo: 'Trimestrais', percentual: 10, parcelas: 2, periodicidade: 'TRIMESTRAL' },
            { rotulo: 'Chaves / financiamento', percentual: 65, parcelas: 1, periodicidade: 'CHAVES' },
        ],
        observacao: 'INCC até as chaves.',
    },
};
const sp = (s: string | null | undefined) => (s ?? '').replace(/ /g, ' ');

// Chaves: devolver o mock faria o Vitest chamá-lo como limpeza depois do teste.
beforeEach(() => { ler.mockReset(); });

describe('EspelhoPublico', () => {
    it('Página de venda (F2): publicada, a cena abre a página antes do 3D; sem ela, o 3D abre direto', async () => {
        ler.mockResolvedValue({ ...DADOS, pagina_de_venda: paginaDeVendaPublicaBruta() });
        const { unmount } = render(<EspelhoPublico token={'a'.repeat(64)} />);
        const cena = await screen.findByRole('region', { name: 'Página de venda' });
        expect(cena.textContent).toBe('Garden Cambuhy · 2 unidades · 1 paradas');
        expect(cena.compareDocumentPosition(screen.getByTestId('espelho-publico-resumo')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        unmount();
        ler.mockResolvedValue(DADOS);
        render(<EspelhoPublico token={'a'.repeat(64)} />);
        await screen.findByTestId('espelho-publico-resumo');
        expect(screen.queryByRole('region', { name: 'Página de venda' })).toBeNull();
    });

    it('cabeçalho, resumo e corretor; a ficha da disponível mostra preço e condição em R$', async () => {
        ler.mockResolvedValue(DADOS);
        render(<EspelhoPublico token={'a'.repeat(64)} />);
        expect(await screen.findByRole('heading', { name: 'Garden Cambuhy' })).toBeTruthy();
        expect(screen.getByTestId('espelho-publico-resumo').textContent).toBe('33,3% vendido · 2 livres');
        expect(screen.getByTestId('espelho-publico-corretor').textContent).toBe('Seu corretor: Geraldo · CRECI 12345-F');

        fireEvent.click(await screen.findByRole('button', { name: 'tocar 302' }));
        const condicao = screen.getByTestId('ficha-condicao');
        expect(within(condicao).getAllByRole('listitem').map((li) => sp(li.textContent))).toEqual([
            'Sinal · 13% · R$ 182.436,75',
            'Mensais · 12% · 7 × R$ 24.057,59',
            'Trimestrais · 10% · 2 × R$ 70.167,98',
            'Chaves / financiamento · 65% · R$ 912.183,77',
        ]);
        expect(condicao.textContent).toContain('INCC até as chaves.');
    });

    it('unidade sem preço: "Consulte o corretor" e sem condição', async () => {
        ler.mockResolvedValue({ ...DADOS, imoveis: [imovel('101', 1, 'SOLD'), imovel('302', 3, 'AVAILABLE')] });
        render(<EspelhoPublico token={'a'.repeat(64)} />);
        fireEvent.click(await screen.findByRole('button', { name: 'tocar 302' }));
        expect(screen.getByText('Consulte o corretor')).toBeTruthy();
        expect(screen.queryByTestId('ficha-condicao')).toBeNull();
    });

    it('link revogado ou inexistente: pede um novo ao corretor', async () => {
        ler.mockResolvedValue(null);
        render(<EspelhoPublico token={'b'.repeat(64)} />);
        expect(await screen.findByText('Este link não está mais ativo')).toBeTruthy();
        expect(screen.getByText('Peça um novo link ao seu corretor.')).toBeTruthy();
    });

    it('falha de rede: diz para tentar de novo, sem acusar o link', async () => {
        ler.mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<EspelhoPublico token={'c'.repeat(64)} />);
        expect(await screen.findByText('Não foi possível abrir o empreendimento')).toBeTruthy();
    });
});
