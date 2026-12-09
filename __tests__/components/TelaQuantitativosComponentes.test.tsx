// @vitest-environment jsdom
/**
 * Aba COMPONENTES (08/12/2026): o quadro por tipo — janelas, portas, varandas, guarda-corpos, móveis… — com
 * quantidade, modelo, medidas e onde está. Agrupado pelo grupo; clique na linha seleciona a peça no desenho.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TelaQuantitativos from '../../components/blueprint/TelaQuantitativos';
import { POLITICA_PADRAO, applyBatch, applyCommand, computeQuantities, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';

function sala(): BlueprintModel {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
  const cima = m.walls[2].id;
  m = applyBatch(m, [
    { type: 'AddOpening', wallId: cima, kind: 'window', offsetMm: 100, widthMm: 1200, heightMm: 1000, sillMm: 1100, esquadria: { nome: 'J1', itemCode: '', descricao: '' } },
    { type: 'AddOpening', wallId: cima, kind: 'window', offsetMm: 2000, widthMm: 1200, heightMm: 1000, sillMm: 1100, esquadria: { nome: 'J1', itemCode: '', descricao: '' } },
    { type: 'AddOpening', wallId: m.walls[3].id, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 },
  ]).model;
  return applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
}

const tela = (m: BlueprintModel, onSelecionarPeca?: (id: string) => void) =>
  render(
    <TelaQuantitativos model={m} quant={computeQuantities(m, POLITICA_PADRAO)} revisao={0} oficial={null} gerando={false} onGerar={() => {}} dirty={false} onSelecionarPeca={onSelecionarPeca} />,
  );

describe('TelaQuantitativos › Componentes', () => {
  it('lista por tipo, agrupada, com quantidade, medidas e onde; o clique seleciona a peça', async () => {
    localStorage.clear();
    const m = sala();
    const selecionar = vi.fn();
    tela(m, selecionar);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: /componentes/i }));
    const linha = (texto: RegExp) => screen.getAllByRole('row').find((r) => texto.test(r.textContent ?? '') && !/^\s*Janelas/.test(r.textContent ?? ''));
    const j1 = linha(/J1/)!;
    expect(j1).toHaveTextContent('120 × 100 cm · peitoril 110 cm');
    expect(j1).toHaveTextContent('2,40 m²');
    expect(j1).toHaveTextContent('Térreo: Sala');
    // Os cabeçalhos dos grupos.
    expect(screen.getAllByRole('row').some((r) => /Janelas/.test(r.textContent ?? '') && !/J1/.test(r.textContent ?? ''))).toBe(true);
    expect(screen.getAllByRole('row').some((r) => /Portas/.test(r.textContent ?? '') && !/80 × 210/.test(r.textContent ?? ''))).toBe(true);
    await user.click(j1);
    expect(selecionar).toHaveBeenCalledWith(m.openings[0].id);
  });

  it('AGRUPAR POR QUALQUER COLUNA (09/12/2026): o seletor oferece todas as colunas; por Medidas, o cabeçalho é a medida e soma as unidades', async () => {
    localStorage.clear();
    tela(sala());
    await userEvent.setup().click(screen.getByRole('tab', { name: /componentes/i }));
    const seletor = screen.getByLabelText('Agrupar os componentes') as HTMLSelectElement;
    expect([...seletor.options].map((o) => o.textContent)).toEqual(['Agrupar', 'Grupo', 'Tipo', 'Modelo / descrição', 'Medidas', 'Quantidade', 'Total', 'Onde']);
    fireEvent.change(seletor, { target: { value: 'medidas' } });
    const cabecalho = screen.getAllByRole('button').find((b) => /120 × 100 cm · peitoril 110 cm/.test(b.textContent ?? ''));
    expect(cabecalho).toBeTruthy();
    expect(cabecalho!.textContent).toMatch(/2 un/);
  });

  it('por Modelo, o que não declara modelo cai em "Sem modelo"; por Onde, o local é o cabeçalho', async () => {
    localStorage.clear();
    tela(sala());
    await userEvent.setup().click(screen.getByRole('tab', { name: /componentes/i }));
    const seletor = screen.getByLabelText('Agrupar os componentes') as HTMLSelectElement;
    fireEvent.change(seletor, { target: { value: 'modelo' } });
    expect(screen.getAllByRole('button').some((b) => /Sem modelo/.test(b.textContent ?? ''))).toBe(true);
    fireEvent.change(seletor, { target: { value: 'onde' } });
    const onde = screen.getAllByRole('button').find((b) => /^\s*Térreo: Sala/.test(b.textContent ?? ''));
    expect(onde?.textContent).toMatch(/3 un/);
  });

  it('sem nenhum componente, a aba diz por quê', async () => {
    localStorage.clear();
    const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    tela(m);
    await userEvent.setup().click(screen.getByRole('tab', { name: /componentes/i }));
    expect(screen.getByText('Nenhum componente novo no desenho')).toBeTruthy();
  });
});
