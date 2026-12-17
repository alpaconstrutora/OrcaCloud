// @vitest-environment jsdom
/**
 * A casca "Prédio que gira" (docs/planos/2026-12-17-predio-que-gira.md, P0) com um palco simulado: lista, filtros,
 * ficha, e lista ↔ palco nos dois sentidos.
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PredioQueGira, { type PalcoDoGiroProps } from '../../components/paginaDeVenda/PredioQueGira';
import type { UnidadeDaPagina } from '../../utils/paginaDeVenda/fachadaQueAcende';

const u = (id: string, andar: number, situacao: UnidadeDaPagina['situacao'], extra: Partial<UnidadeDaPagina> = {}): UnidadeDaPagina => ({
  id, nome: id, tipologia: 'Tipo 1', area_privativa: 80, andar, quartos: 2, suites: 1, vagas: 1, situacao, preco: null, ...extra,
});
const UNIDADES = [u('101', 1, 'disponivel', { preco: 700000 }), u('102', 1, 'vendida', { tipologia: 'Tipo 2' }), u('201', 2, 'reservada')];

let ultimo: PalcoDoGiroProps | null = null;
const Palco = (p: PalcoDoGiroProps) => {
  ultimo = p;
  return <button type="button" onClick={() => p.onSelecionar('102')}>tocar 102 no prédio</button>;
};

beforeEach(() => {
  ultimo = null;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
});

const montar = () => render(<PredioQueGira nomeDoEmpreendimento="Residencial Teste" unidades={UNIDADES}
  plantas={[{ tipologia_chave: 'tipo 1', imagem_url: 'https://x/t1.webp' }]} palco={p => <Palco {...p} />} />);

describe('PredioQueGira', () => {
  it('resumo e lista do andar de cima para o de baixo, com o preço só da disponível', () => {
    montar();
    expect(screen.getByTestId('giro-resumo').textContent).toBe('1 disponível de 3');
    const itens = within(screen.getByRole('list', { name: 'Lista de unidades' })).getAllByRole('button');
    expect(itens.map(b => b.querySelector('b')?.textContent)).toEqual(['Apartamento 201', 'Apartamento 101', 'Apartamento 102']);
    expect(itens[1].textContent).toContain('R$');
    expect(itens[2].textContent).not.toContain('R$');
  });

  it('filtro por situação estreita a lista e manda ao palco quem fica de fora', () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: /Disponíveis · 1/ }));
    expect(within(screen.getByRole('list', { name: 'Lista de unidades' })).getAllByRole('button')).toHaveLength(1);
    expect([...ultimo!.foraDoFiltro].sort()).toEqual(['102', '201']);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(ultimo!.foraDoFiltro.size).toBe(0);
  });

  it('escolher na lista abre a ficha (planta, valor) e o palco recebe a escolhida; voltar devolve a lista', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: /Apartamento 101/ }));
    const ficha = screen.getByTestId('ficha-101');
    expect(within(ficha).getByRole('heading', { name: 'Apartamento 101' })).toBeTruthy();
    expect(within(ficha).getByRole('img').getAttribute('src')).toBe('https://x/t1.webp');
    expect(ficha.textContent).toContain('quartos, 1 suíte');
    expect(ultimo!.selecionada).toBe('101');
    fireEvent.click(screen.getByRole('button', { name: 'Todas as unidades' }));
    expect(screen.getByRole('list', { name: 'Lista de unidades' })).toBeTruthy();
    expect(ultimo!.selecionada).toBeNull();
  });

  it('tocar no prédio abre a ficha; vendida sem valor; Esc fecha', () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'tocar 102 no prédio' }));
    const ficha = screen.getByTestId('ficha-102');
    expect(ficha.textContent).toContain('Vendido');
    expect(ficha.textContent).not.toContain('Valor');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('ficha-102')).toBeNull();
  });
});
