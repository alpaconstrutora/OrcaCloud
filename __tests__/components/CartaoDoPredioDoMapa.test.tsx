// @vitest-environment jsdom
/**
 * O cartão do prédio do mapa (fase 3 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): a altura e de onde veio,
 * o campo com o motivo quando não dá para gravar, "Voltar à do mapa" só na corrigida, o resultado e o Esc.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CartaoDoPredioDoMapa from '../../components/blueprint/CartaoDoPredioDoMapa';
import type { PredioDoMapa } from '../../utils/blueprintPrediosDoMapa';

const anel = [{ lat: 0, lon: 0 }, { lat: 0, lon: 0.0001 }, { lat: 0.0001, lon: 0 }];
const ESTIMADO: PredioDoMapa = { id: 'w', anel, alturaM: 6, origemDaAltura: 'ESTIMADA', nome: null, classe: 'house' };
const MATRIZ: PredioDoMapa = { id: 'm', anel, alturaM: 22, origemDaAltura: 'MANUAL', nome: 'Matriz', classe: 'church', alturaDoMapa: { alturaM: 8.5, origem: 'ESTIMADA' } };

const montar = (predio: PredioDoMapa, onCorrigir = vi.fn().mockResolvedValue(undefined), onFechar = vi.fn()) => {
  render(<CartaoDoPredioDoMapa predio={predio} areaM2={143.6} onCorrigir={onCorrigir} onFechar={onFechar} />);
  return { onCorrigir, onFechar };
};

describe('CartaoDoPredioDoMapa', () => {
  it('estimada: diz de onde veio; "Voltar" desligado com o motivo; gravar a mesma altura também diz por quê', () => {
    montar(ESTIMADO);
    expect(screen.getByText('Prédio do mapa')).toBeTruthy();
    expect(screen.getByText('144 m² de contorno · house')).toBeTruthy();
    expect(screen.getByTestId('altura-do-predio').textContent).toBe('Altura: 6 m — estimada pela área (o mapa não tem a altura).');
    const voltar = screen.getByTestId('voltar-altura-do-mapa');
    expect(voltar).toBeDisabled();
    expect(voltar.getAttribute('title')).toBe('A altura não foi corrigida à mão: já é a do mapa.');
    const gravar = screen.getByTestId('gravar-altura-do-predio');
    expect(gravar).toBeDisabled();
    expect(gravar.getAttribute('title')).toBe('É a altura que ele já tem.');
    fireEvent.change(screen.getByTestId('campo-altura-do-predio'), { target: { value: '0,5' } });
    expect(gravar.getAttribute('title')).toBe('A altura precisa estar entre 1 e 300 m.');
    fireEvent.change(screen.getByTestId('campo-altura-do-predio'), { target: { value: '' } });
    expect(gravar.getAttribute('title')).toBe('Digite a altura em metros.');
  });

  it('grava com vírgula e diz o que gravou', async () => {
    const { onCorrigir } = montar(ESTIMADO);
    fireEvent.change(screen.getByTestId('campo-altura-do-predio'), { target: { value: '12,5' } });
    fireEvent.click(screen.getByTestId('gravar-altura-do-predio'));
    await waitFor(() => expect(screen.getByTestId('resultado-altura-do-predio').textContent).toBe('Altura gravada: 12,5 m.'));
    expect(onCorrigir).toHaveBeenCalledWith(12.5);
  });

  it('corrigida: diz a do mapa; "Voltar à do mapa" manda null; erro aparece como alerta', async () => {
    const onCorrigir = vi.fn().mockRejectedValue(new Error('sem conexão'));
    montar(MATRIZ, onCorrigir);
    expect(screen.getByText('Matriz')).toBeTruthy();
    expect(screen.getByTestId('altura-do-predio').textContent).toBe('Altura: 22 m — corrigida à mão; o mapa dá 8,5 m, estimada.');
    fireEvent.click(screen.getByTestId('voltar-altura-do-mapa'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Não gravou: sem conexão.'));
    expect(onCorrigir).toHaveBeenCalledWith(null);
  });

  it('Esc e o X fecham', () => {
    const { onFechar } = montar(ESTIMADO);
    fireEvent.keyDown(screen.getByTestId('campo-altura-do-predio'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onFechar).toHaveBeenCalledTimes(2);
  });
});
