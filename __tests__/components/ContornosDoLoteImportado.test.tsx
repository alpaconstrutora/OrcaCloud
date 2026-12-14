// @vitest-environment jsdom
/**
 * A LISTA DOS CONTORNOS DO LOTE (09/12/2026) — a tela comum aos importadores (DXF, PDF, SketchUp). Pedido: vários
 * contornos fechados → "escolher na tela": lista com a área, o maior já marcado como terreno do estudo, e uma caixa
 * para criar os demais como lotes do loteamento.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ContornosDoLoteImportado from '../../components/blueprint/ContornosDoLoteImportado';

const ret = (x: number, w: number, h: number) => [{ x, y: 0 }, { x: x + w, y: 0 }, { x: x + w, y: h }, { x, y: h }];

describe('ContornosDoLoteImportado', () => {
  it('lista cada contorno com área e perímetro, e o rádio marca o escolhido', () => {
    const onTerreno = vi.fn();
    render(<ContornosDoLoteImportado aneis={[ret(0, 10000, 20000), ret(30000, 5000, 5000)]} abertos={[]} terreno={0} onTerreno={onTerreno} criarLotes={false} onCriarLotes={() => {}} jaTemTerreno={false} />);
    expect(screen.getByText(/200,00 m²/)).toBeTruthy();
    expect(screen.getByText(/25,00 m²/)).toBeTruthy();
    expect((screen.getByLabelText(/Contorno 1/) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText(/Contorno 2/));
    expect(onTerreno).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByLabelText(/Nenhum como terreno/));
    expect(onTerreno).toHaveBeenCalledWith(null);
  });

  it('a caixa dos lotes conta os demais; com um contorno só, fica desligada e diz por quê', () => {
    const onCriarLotes = vi.fn();
    const { rerender } = render(<ContornosDoLoteImportado aneis={[ret(0, 10000, 20000), ret(30000, 5000, 5000)]} abertos={[]} terreno={0} onTerreno={() => {}} criarLotes={false} onCriarLotes={onCriarLotes} jaTemTerreno={false} />);
    fireEvent.click(screen.getByLabelText(/Criar os demais como lotes do loteamento \(1\)/));
    expect(onCriarLotes).toHaveBeenCalledWith(true);
    rerender(<ContornosDoLoteImportado aneis={[ret(0, 10000, 20000)]} abertos={[]} terreno={0} onTerreno={() => {}} criarLotes={false} onCriarLotes={onCriarLotes} jaTemTerreno={false} />);
    const caixa = screen.getByLabelText(/Criar os demais como lotes/) as HTMLInputElement;
    expect(caixa.disabled).toBe(true);
    expect(caixa.closest('label')?.getAttribute('title')).toMatch(/só um contorno/i);
  });

  it('avisa que o terreno atual será substituído, e quanto falta para fechar o que não fecha', () => {
    render(<ContornosDoLoteImportado aneis={[ret(0, 10000, 20000)]} abertos={[[{ x: 0, y: 0 }, { x: 10000, y: 0 }, { x: 10000, y: 5000 }, { x: 1000, y: 5000 }]]} terreno={0} onTerreno={() => {}} criarLotes={false} onCriarLotes={() => {}} jaTemTerreno />);
    expect(screen.getByTestId('contornos-lote-substitui').textContent).toMatch(/pergunta se substitui o atual/);
    expect(screen.getByTestId('contornos-lote-abertos').textContent).toMatch(/1 contorno não fecha — faltam 5,10 m/);
  });
});
