// @vitest-environment jsdom
/**
 * MATERIAIS EM COMPOSIÇÕES — C1 (16/12/2026): a seção "Propriedades de desenho" do insumo em Composições › Ver
 * detalhes. Lê e grava `custom_items.propriedades_desenho` pelo serviço (mockado). Dados sintéticos.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const servico = vi.hoisted(() => ({
  getPropriedadesDeDesenho: vi.fn(),
  salvarPropriedadesDeDesenho: vi.fn(),
}));
vi.mock('../../services/customDatabaseService', () => ({ customDatabaseService: servico }));

import PropriedadesDeDesenhoDoItem from '../../components/database/PropriedadesDeDesenhoDoItem';

const notify = vi.fn();
const montar = (motivoSemEditar: string | null = null) =>
  render(<PropriedadesDeDesenhoDoItem code="INT-TESTE-1" databaseId="base-1" motivoSemEditar={motivoSemEditar} notify={notify} />);

beforeEach(() => {
  vi.clearAllMocks();
  servico.salvarPropriedadesDeDesenho.mockResolvedValue(undefined);
});

describe('Propriedades de desenho do insumo (C1)', () => {
  it('mostra o resumo do que está gravado', async () => {
    servico.getPropriedadesDeDesenho.mockResolvedValue({ cor: '#c4a484', funcao: 'VEDACAO', espessuraPadraoMm: 140, condutividadeWmK: 0.9 });
    montar();
    expect(await screen.findByTestId('resumo-propriedades-de-desenho')).toHaveTextContent('Vedação · e 140 mm · λ 0,900 W/m·K');
    expect(servico.getPropriedadesDeDesenho).toHaveBeenCalledWith('INT-TESTE-1', 'base-1');
  });

  it('sem nada gravado diz que não há; editar e salvar grava o JSON plano', async () => {
    servico.getPropriedadesDeDesenho.mockResolvedValue(null);
    montar();
    expect(await screen.findByTestId('sem-propriedades-de-desenho')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('editar-propriedades-de-desenho'));
    fireEvent.change(screen.getByLabelText('Densidade do material'), { target: { value: '2300' } });
    fireEvent.change(screen.getByLabelText('Padrão de corte do material'), { target: { value: 'DIAGONAL' } });
    fireEvent.click(screen.getByTestId('salvar-propriedades-de-desenho'));
    await waitFor(() => expect(servico.salvarPropriedadesDeDesenho).toHaveBeenCalled());
    expect(servico.salvarPropriedadesDeDesenho).toHaveBeenCalledWith('INT-TESTE-1', 'base-1', {
      densidadeKgM3: 2300,
      hachura: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 0 },
    });
    expect(await screen.findByTestId('resumo-propriedades-de-desenho')).toHaveTextContent('ρ 2.300 kg/m³ · corte:');
    expect(notify).toHaveBeenCalledWith('Propriedades de desenho salvas.', 'success');
  });

  it('valor inválido não grava e diz por quê', async () => {
    servico.getPropriedadesDeDesenho.mockResolvedValue(null);
    montar();
    await screen.findByTestId('sem-propriedades-de-desenho');
    fireEvent.click(screen.getByTestId('editar-propriedades-de-desenho'));
    fireEvent.change(screen.getByLabelText('Opacidade no 3D (%)'), { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('salvar-propriedades-de-desenho'));
    expect(await screen.findByTestId('erros-propriedades-de-desenho')).toHaveTextContent('opacidade tem de ser inteira entre 10 e 100 %');
    expect(servico.salvarPropriedadesDeDesenho).not.toHaveBeenCalled();
  });

  it('gravação recusada (RLS, 0 linhas) aparece como erro, nunca como "salvo"', async () => {
    servico.getPropriedadesDeDesenho.mockResolvedValue(null);
    servico.salvarPropriedadesDeDesenho.mockRejectedValue(new Error('O item não está na base própria ou você não pode editá-lo.'));
    montar();
    await screen.findByTestId('sem-propriedades-de-desenho');
    fireEvent.click(screen.getByTestId('editar-propriedades-de-desenho'));
    fireEvent.change(screen.getByLabelText('Densidade do material'), { target: { value: '10' } });
    fireEvent.click(screen.getByTestId('salvar-propriedades-de-desenho'));
    expect(await screen.findByTestId('erros-propriedades-de-desenho')).toHaveTextContent('não pode editá-lo');
    expect(notify).not.toHaveBeenCalled();
  });

  it('insumo do SINAPI: o editar fica desligado e diz o motivo', async () => {
    servico.getPropriedadesDeDesenho.mockResolvedValue(null);
    montar('Insumo do SINAPI: copie para a base própria para definir as propriedades de desenho.');
    await screen.findByTestId('sem-propriedades-de-desenho');
    const editar = screen.getByTestId('editar-propriedades-de-desenho');
    expect(editar).toBeDisabled();
    expect(editar.closest('span[title]')).toHaveAttribute('title', 'Insumo do SINAPI: copie para a base própria para definir as propriedades de desenho.');
  });
});
