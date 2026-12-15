// @vitest-environment jsdom
/**
 * PÁGINA DE VENDA F0 (docs/planos/2026-12-15-pagina-de-venda.md): a cena "Fachada que acende" — abertura, um cartão
 * por parada que abre pela rolagem, o fecho com o total e o toque numa unidade, com e sem movimento reduzido.
 */
import React from 'react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import FachadaQueAcende from '../../components/paginaDeVenda/FachadaQueAcende';
import {
    paginaVazia, roteiro, type PaginaFachadaQueAcende, type UnidadeDaPagina,
} from '../../utils/paginaDeVenda/fachadaQueAcende';

let reduz = false;
beforeEach(() => {
    reduz = false;
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
        matches: q.includes('prefers-reduced-motion') ? reduz : false,
        addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
});
afterEach(cleanup);

const imagem = (url: string) => ({ url, path: null, url_celular: null, path_celular: null });
const pagina: PaginaFachadaQueAcende = {
    ...paginaVazia(),
    publicada: true,
    imagens: { noite: imagem('https://x/noite.webp'), acesa: imagem('https://x/acesa.webp'), dia: imagem('https://x/dia.webp') },
    largura: 1920, altura: 1080,
    fachadas: [{
        id: 'f1', tower_id: 't1', andar_de: 1, andar_ate: 2, colunas: 2,
        cantos: [{ x: 0.25, y: 0.2 }, { x: 0.75, y: 0.2 }, { x: 0.75, y: 0.6 }, { x: 0.25, y: 0.6 }],
        celulas: [['201', '202'], ['101', '102']],
    }],
    paradas: ['101', '202'],
};
const unidade = (id: string, situacao: UnidadeDaPagina['situacao'], preco: number | null = null): UnidadeDaPagina => ({
    id, nome: id, tipologia: id.endsWith('1') ? 'Tipo 3' : 'Tipo 4', area_privativa: 127, andar: Number(id[0]),
    quartos: 3, suites: 1, vagas: 2, situacao, preco,
});
const unidades = [unidade('101', 'disponivel', 850000), unidade('102', 'vendida'), unidade('201', 'reservada'), unidade('202', 'disponivel')];
const plantas = [{ tipologia_chave: 'tipo 3', imagem_url: 'https://x/tipo3.webp' }];

/** Leva a rolagem à fração `p` da seção (a seção mede `(telas + 1)` alturas de janela). */
function rolar(p: number) {
    const secao = screen.getByTestId('fachada-que-acende');
    const r = roteiro(2, true);
    const altura = (r.telas + 1) * 800;
    secao.getBoundingClientRect = () => ({ top: -p * (altura - 800), height: altura } as DOMRect);
    act(() => { window.dispatchEvent(new Event('scroll')); });
}

const visivel = (testid: string) => screen.getByTestId(testid).getAttribute('aria-hidden') === 'false';

describe('FachadaQueAcende', () => {
    it('sem as imagens da noite, nada', () => {
        const { container } = render(<FachadaQueAcende pagina={{ ...pagina, imagens: { noite: null, acesa: null, dia: null } }}
            unidades={unidades} plantas={plantas} nomeDoEmpreendimento="Edifício Exemplo" />);
        expect(container.firstChild).toBeNull();
    });

    it('abre com o nome do empreendimento e nenhum cartão; a seção cresce com as paradas', () => {
        render(<FachadaQueAcende pagina={pagina} unidades={unidades} plantas={plantas} nomeDoEmpreendimento="Edifício Exemplo" />);
        expect(screen.getByRole('heading', { level: 1, name: 'Edifício Exemplo' })).toBeTruthy();
        expect(screen.getByText(/a noite cai/)).toBeTruthy();
        expect(visivel('cartao-101')).toBe(false);
        expect(visivel('cartao-202')).toBe(false);
        expect(screen.getByTestId('fachada-que-acende').style.height).toBe(`${(roteiro(2, true).telas + 1) * 100}vh`);
    });

    it('rolar até a 1ª parada abre o cartão do 101 com área, quartos, vagas, planta e preço', () => {
        render(<FachadaQueAcende pagina={pagina} unidades={unidades} plantas={plantas} nomeDoEmpreendimento="Edifício Exemplo" />);
        const r = roteiro(2, true);
        rolar((r.primeira + 0.1) / r.telas);
        expect(visivel('cartao-101')).toBe(true);
        const cartao = screen.getByTestId('cartao-101');
        expect(cartao.textContent).toContain('Apartamento 101');
        expect(cartao.textContent).toContain('1º andar · Tipo 3');
        expect(cartao.textContent).toContain('Disponível');
        expect(cartao.textContent).toContain('3quartos, 1 suíte');
        expect(cartao.textContent).toContain('2vagas');
        expect(cartao.textContent).toMatch(/R\$\s?850\.000/);
        expect(cartao.querySelector('img')?.getAttribute('src')).toBe('https://x/tipo3.webp');
        // A 2ª parada: o 202, sem preço → "sob consulta"; sem planta do Tipo 4 → sem figura.
        rolar((r.primeira + r.passo + 0.1) / r.telas);
        expect(visivel('cartao-101')).toBe(false);
        expect(visivel('cartao-202')).toBe(true);
        expect(screen.getByTestId('cartao-202').textContent).toContain('sob consulta');
        expect(screen.getByTestId('cartao-202').querySelector('img')).toBeNull();
    });

    it('no fecho: total e disponíveis; tocar numa unidade abre o cartão dela e o botão fecha', () => {
        render(<FachadaQueAcende pagina={pagina} unidades={unidades} plantas={plantas} nomeDoEmpreendimento="Edifício Exemplo" />);
        rolar(1);
        expect(screen.getByText('4 apartamentos')).toBeTruthy();
        expect(screen.getByText('2 disponíveis')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Apartamento 102, Vendido' }));
        const tocado = screen.getByTestId('cartao-tocado-102');
        expect(tocado.textContent).toContain('Vendido');
        expect(tocado.textContent).not.toContain('Valor');
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        expect(screen.queryByTestId('cartao-tocado-102')).toBeNull();
    });

    it('fora do fecho as unidades não são tocáveis', () => {
        render(<FachadaQueAcende pagina={pagina} unidades={unidades} plantas={plantas} nomeDoEmpreendimento="Edifício Exemplo" />);
        rolar(0);
        const celula = screen.getByRole('button', { name: 'Apartamento 101, Disponível', hidden: true });
        expect(celula.getAttribute('tabindex')).toBe('-1');
    });

    it('com movimento reduzido funciona igual; parada de unidade que o servidor não devolveu some', () => {
        reduz = true;
        render(<FachadaQueAcende pagina={{ ...pagina, paradas: ['101', '202'] }} unidades={unidades.filter(u => u.id !== '202')}
            plantas={plantas} nomeDoEmpreendimento="Edifício Exemplo" />);
        expect(screen.queryByTestId('cartao-202')).toBeNull();
        expect(screen.getByTestId('fachada-que-acende').style.height).toBe(`${(roteiro(1, true).telas + 1) * 100}vh`);
    });
});
