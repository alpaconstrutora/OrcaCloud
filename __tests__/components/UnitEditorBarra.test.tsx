// @vitest-environment jsdom
/**
 * Aba Unidades (29/11/2026, docs/planos/2026-11-29-unidades-barra-e-elevacao.md): "temos botões espalhados em três
 * linhas. Vamos colocar todos em uma barra de botões padrão do app … Adicione também uma barra de pesquisa"; "retirar a
 * coluna comum m2"; a elevação do pavimento vem sozinha, com digitação manual permitida.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const svc = vi.hoisted(() => ({ listUnits: vi.fn(), updateUnit: vi.fn(), updateTower: vi.fn() }));
vi.mock('../../services/empreendimentoService', () => ({ empreendimentoService: svc }));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

import UnitEditor from '../../components/empreendimento/UnitEditor';

const TORRE = { id: 't1', empreendimento_id: 'e1', name: 'Torre A', pe_direito_padrao_m: 3, created_at: '', updated_at: '' };
const und = (id: string, floor: number, extra: Record<string, unknown> = {}) =>
  ({ id, tower_id: 't1', name: id, floor, typology: 'Tipo 1', private_area: 50, common_area: 9, sort_order: 0, status: 'DISPONIVEL', created_at: '', updated_at: '', ...extra });
const nomesNaTela = () =>
  screen.getAllByRole('row').map(r => within(r).queryAllByRole('cell')[1]?.textContent ?? '').filter(t => /^\d{3}$/.test(t));
const busca = () => screen.getByRole('textbox', { name: /Buscar unidade/ });

describe('Unidades › barra única', () => {
  beforeEach(() => {
    localStorage.clear();
    svc.listUnits.mockReset();
    svc.updateUnit.mockReset();
    svc.updateUnit.mockImplementation(async (id: string, p: object) => ({ id, ...p }));
    svc.listUnits.mockResolvedValue([und('101', 1), und('102', 1, { typology: 'Cobertura' }), und('201', 2)]);
  });

  it('todos os botões numa barra só, com a busca; sem a coluna Comum m²', async () => {
    render(<UnitEditor tower={TORRE as never} acoesDaBarra={<button type="button">Exportar</button>} />);
    await waitFor(() => expect(nomesNaTela()).toHaveLength(3));
    const barra = within(screen.getByTestId('barra-de-unidades'));
    expect(barra.getByRole('textbox', { name: /Buscar unidade/ })).toBeInTheDocument();
    expect(barra.getByRole('combobox', { name: 'Agrupar as unidades' })).toBeInTheDocument();
    expect(barra.getByRole('button', { name: 'Configurar colunas' })).toBeInTheDocument();
    expect(barra.getByRole('button', { name: 'Ajustar largura das colunas ao conteúdo' })).toBeInTheDocument();
    expect(barra.getByRole('button', { name: /^Planta/ })).toBeInTheDocument();
    for (const nome of [/^Exportar$/, /Gerar dos pavimentos/, /Gerar em série/, /Nova unidade/]) {
      expect(barra.getByRole('button', { name: nome })).toBeInTheDocument();
    }
    const cabecalhos = screen.getAllByRole('columnheader').map(th => th.textContent ?? '');
    expect(cabecalhos.some(t => t.startsWith('Comum'))).toBe(false);
  });

  it('sem unidades, a barra continua (é dela que se gera)', async () => {
    svc.listUnits.mockResolvedValue([]);
    render(<UnitEditor tower={TORRE as never} />);
    expect(await screen.findByText('Nenhuma unidade cadastrada nesta torre.')).toBeInTheDocument();
    expect(within(screen.getByTestId('barra-de-unidades')).getByRole('button', { name: /Nova unidade/ })).toBeEnabled();
  });

  it('a busca filtra (sem acento/caixa), o total acompanha e as setas desligam com o motivo', async () => {
    render(<UnitEditor tower={TORRE as never} />);
    await waitFor(() => expect(nomesNaTela()).toHaveLength(3));
    fireEvent.change(busca(), { target: { value: 'COBERTURA' } });
    expect(nomesNaTela()).toEqual(['102']);
    expect(screen.getByText('Total (1 unid.)')).toBeInTheDocument();
    const subir = screen.getByRole('button', { name: 'Subir na ordem do pavimento' });
    expect(subir).toBeDisabled();
    expect(subir.parentElement).toHaveAttribute('title', 'Limpe a busca para mudar a ordem do pavimento');
    fireEvent.change(busca(), { target: { value: 'zzz' } });
    expect(screen.getByTestId('busca-sem-resultado')).toHaveTextContent('Nenhuma unidade encontrada para “zzz”');
    fireEvent.click(screen.getByRole('button', { name: 'Limpar a busca' }));
    expect(nomesNaTela()).toHaveLength(3);
  });

  it('só leitura: busca e agrupar seguem; gerar e nova desligam', async () => {
    render(<UnitEditor tower={TORRE as never} somenteLeitura="Sem permissão" />);
    await waitFor(() => expect(nomesNaTela()).toHaveLength(3));
    const barra = within(screen.getByTestId('barra-de-unidades'));
    expect(barra.getByRole('textbox', { name: /Buscar unidade/ })).toBeEnabled();
    expect(barra.getByRole('combobox', { name: 'Agrupar as unidades' })).toBeEnabled();
    expect(barra.getByRole('button', { name: /Nova unidade/ })).toBeDisabled();
    expect(barra.getByRole('button', { name: /Gerar em série/ })).toBeDisabled();
  });
});

describe('Unidades › elevação manual (29/11/2026)', () => {
  beforeEach(() => {
    localStorage.clear();
    svc.listUnits.mockReset();
    svc.updateUnit.mockReset();
    svc.updateUnit.mockImplementation(async (id: string, p: object) => ({ id, ...p }));
  });

  it('a digitada aparece como manual; sem ela, a do pavimento', async () => {
    svc.listUnits.mockResolvedValue([und('101', 1, { elevacao_m: 3.15 }), und('201', 2)]);
    render(<UnitEditor tower={TORRE as never} />);
    await waitFor(() => expect(screen.getAllByTestId('elevacao-da-unidade')).toHaveLength(2));
    expect(screen.getAllByTestId('elevacao-da-unidade').map(e => e.textContent)).toEqual(['+3,15 m (manual)', '+3,00 m (calc.)']);
  });

  it('edição em linha: o campo vem com a do pavimento; trocar o andar puxa a nova; igual grava null, outra grava', async () => {
    // A torre sem cadastro de pavimentos tira os andares das unidades: o 2 existe porque há a 201.
    svc.listUnits.mockResolvedValue([und('101', 1), und('201', 2)]);
    render(<UnitEditor tower={TORRE as never} />);
    await waitFor(() => expect(nomesNaTela()).toEqual(['101', '201']));
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    const campo = screen.getByRole('textbox', { name: 'Elevação (m)' });
    // Sem térreo, o andar mais baixo (1) é a referência: +0,00; o 2 fica 3,00 m acima.
    expect(campo).toHaveValue('+0,00');
    const linha = campo.closest('tr')!;
    fireEvent.change(within(linha).getAllByRole('spinbutton')[0], { target: { value: '2' } });
    expect(campo).toHaveValue('+3,00');
    fireEvent.click(within(linha).getAllByRole('button')[0]);
    await waitFor(() => expect(svc.updateUnit).toHaveBeenCalledWith('101', expect.objectContaining({ floor: 2, elevacao_m: null })));
    // A gravação fecha a edição DEPOIS de responder: reabrir antes disso (CI carregado, 29/11/2026) era fechado por ela.
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Elevação (m)' })).not.toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Elevação (m)' }), { target: { value: '6,40' } });
    fireEvent.click(within(screen.getByRole('textbox', { name: 'Elevação (m)' }).closest('tr')!).getAllByRole('button')[0]);
    await waitFor(() => expect(svc.updateUnit).toHaveBeenLastCalledWith('101', expect.objectContaining({ elevacao_m: 6.4 })));
  });
});
