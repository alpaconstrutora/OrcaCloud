// @vitest-environment jsdom
/**
 * Palco de vistas fixas do "Prédio que gira" (docs/planos/2026-12-17-predio-que-gira.md, P1) dentro da casca: a lista
 * gira até a vista da unidade, o toque na unidade abre a ficha, setas e pontos trocam de vista, o filtro esmaece.
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import PredioQueGira from '../../components/paginaDeVenda/PredioQueGira';
import PalcoDasVistas from '../../components/paginaDeVenda/PalcoDasVistas';
import type { FachadaDaVista } from '../../utils/landingFachada';
import type { UnidadeDaPagina } from '../../utils/paginaDeVenda/fachadaQueAcende';
import type { VistaDoGiro } from '../../utils/paginaDeVenda/giroVistas';

const u = (id: string, andar: number, situacao: UnidadeDaPagina['situacao']): UnidadeDaPagina => ({
  id, nome: id, tipologia: 'Tipo 1', area_privativa: 80, andar, quartos: 2, suites: 1, vagas: 1, situacao, preco: null,
});
const UNIDADES = [u('101', 1, 'disponivel'), u('102', 1, 'vendida'), u('201', 2, 'disponivel')];
const fachada = (celulas: (string | null)[][]): FachadaDaVista => ({
  id: 'f', tower_id: 't1', cantos: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }],
  andar_de: 1, andar_ate: celulas.length, colunas: celulas[0].length, celulas,
});
const vista = (n: number, nome: string, fachadas: FachadaDaVista[]): VistaDoGiro => ({
  id: `v${n}`, nome, imagem: { url: `https://x/${n}.webp`, path: null, url_celular: `https://x/${n}-m.webp`, path_celular: null },
  largura: 1600, altura: 900, fachadas,
});
// 201 só aparece na vista "Fundos".
const VISTAS = [vista(1, 'Frente', [fachada([['101', '102']])]), vista(2, 'Lateral', [fachada([['102']])]), vista(3, 'Fundos', [fachada([['201'], ['101']])])];

let reduz = true;
beforeEach(() => {
  reduz = true;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: q.includes('reduce') ? reduz : false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

const montar = () => render(<PredioQueGira nomeDoEmpreendimento="Residencial Teste" unidades={UNIDADES} plantas={[]}
  palco={p => <PalcoDasVistas {...p} vistas={VISTAS} />} />);
const ativa = () => document.querySelector('.pg-vista[data-ativa="true"]')?.getAttribute('data-testid');

describe('PalcoDasVistas', () => {
  it('abre na 1ª vista, pinta as unidades pela situação e só monta a atual e as vizinhas', () => {
    montar();
    expect(ativa()).toBe('vista-0');
    expect(screen.getByRole('group', { name: 'Vista 1 de 3: Frente' })).toBeInTheDocument();
    const celulas = screen.getByTestId('vista-0').querySelectorAll('polygon');
    expect([...celulas].map(c => [c.getAttribute('data-unidade'), c.getAttribute('data-situacao')])).toEqual([['101', 'disponivel'], ['102', 'vendida']]);
    expect(screen.getByTestId('vista-0').querySelector('img')?.getAttribute('src')).toBe('https://x/1.webp');
  });

  it('escolher na lista gira até a vista em que a unidade aparece', () => {
    montar();
    fireEvent.click(within(screen.getByRole('list', { name: 'Lista de unidades' })).getByText('Apartamento 201'));
    expect(ativa()).toBe('vista-2');
    expect(screen.getByTestId('vista-2').querySelector('[data-unidade="201"]')).toHaveAttribute('data-selecionada', 'true');
  });

  it('tocar na unidade abre a ficha; setas e pontos trocam de vista', () => {
    montar();
    fireEvent.click(screen.getByTestId('vista-0').querySelector('[data-unidade="102"]')!);
    expect(screen.getByTestId('ficha-102')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima vista' }));
    expect(ativa()).toBe('vista-1');
    fireEvent.click(screen.getByRole('button', { name: 'Vista anterior' }));
    fireEvent.click(screen.getByRole('button', { name: 'Vista anterior' }));
    expect(ativa()).toBe('vista-2');
    fireEvent.click(screen.getByRole('button', { name: 'Ir para Frente' }));
    expect(ativa()).toBe('vista-0');
  });

  it('arrastar troca de vista sem abrir a unidade', () => {
    montar();
    const grupo = screen.getByRole('group', { name: /Vista 1 de 3/ });
    const celula = screen.getByTestId('vista-0').querySelector('[data-unidade="101"]')!;
    fireEvent.pointerDown(grupo, { clientX: 300, pointerId: 1 });
    fireEvent.pointerUp(celula, { clientX: 200, pointerId: 1 });
    fireEvent.click(celula);
    expect(ativa()).toBe('vista-1');
    expect(screen.queryByTestId('ficha-101')).not.toBeInTheDocument();
  });

  it('o filtro esmaece quem não passa', () => {
    montar();
    fireEvent.click(screen.getByRole('radio', { name: /Vendidos/ }));
    expect(screen.getByTestId('vista-0').querySelector('[data-unidade="101"]')).toHaveAttribute('data-fora', 'true');
    expect(screen.getByTestId('vista-0').querySelector('[data-unidade="102"]')).not.toHaveAttribute('data-fora');
  });

  it('sem movimento reduzido, passa de vista sozinho até o primeiro toque', () => {
    reduz = false;
    vi.useFakeTimers();
    try {
      montar();
      act(() => { vi.advanceTimersByTime(3600); });
      expect(ativa()).toBe('vista-1');
      fireEvent.pointerDown(screen.getByRole('group', { name: /Vista 2 de 3/ }), { clientX: 10, pointerId: 2 });
      act(() => { vi.advanceTimersByTime(10000); });
      expect(ativa()).toBe('vista-1');
    } finally {
      vi.useRealTimers();
    }
  });
});
