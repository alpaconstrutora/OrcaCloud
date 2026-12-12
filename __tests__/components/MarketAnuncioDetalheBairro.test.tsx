// @vitest-environment jsdom
/**
 * Detalhe do anúncio: escolher o bairro à mão (12/12/2026). O site da Sul Minas
 * não publica bairro; o usuário confere no link original e escolhe aqui.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MarketAnuncioDetalhe from '../../components/market/MarketAnuncioDetalhe';

const anuncio = {
  id: 'l1', cityId: 'c1', neighborhoodId: null, neighborhoodNameRaw: null, organizationId: 'o1',
  propertyType: 'Casa', price: 430000, source: 'Site imobiliariasulminas.com.br', sourceUrl: 'https://imobiliariasulminas.com.br/imovel/casa/',
  latitude: null, longitude: null, geoPrecision: null,
} as never;
const cidades = [{ id: 'c1', name: 'Cambuí', state: 'MG' }] as never;
const bairros = [
  { id: 'b2', cityId: 'c1', name: 'Vila Mariana', centroidLat: -22.6, centroidLng: -46.05 },
  { id: 'b1', cityId: 'c1', name: 'Agua Comprida', centroidLat: null, centroidLng: null },
  { id: 'x', cityId: 'outra', name: 'Bairro de outra cidade', centroidLat: null, centroidLng: null },
] as never;

function abrir(extra: Partial<React.ComponentProps<typeof MarketAnuncioDetalhe>> = {}) {
  const onGravarBairro = vi.fn().mockResolvedValue(undefined);
  render(<MarketAnuncioDetalhe anuncio={anuncio} cities={cidades} neighborhoods={bairros} onClose={() => {}} onGravarBairro={onGravarBairro} {...extra} />);
  return onGravarBairro;
}

describe('Detalhe do anúncio — bairro à mão', () => {
  it('lista só os bairros da cidade, em ordem, marcando os sem ponto', () => {
    abrir();
    const opcoes = Array.from((screen.getByLabelText('Escolher o bairro') as HTMLSelectElement).options).map((o) => o.textContent);
    expect(opcoes).toEqual(['Selecione…', 'Agua Comprida (sem ponto)', 'Vila Mariana']);
  });

  it('botão desligado diz o motivo; escolhido, grava o bairro', async () => {
    const onGravarBairro = abrir();
    const botao = screen.getByText('Gravar bairro') as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(botao.title).toBe('Escolha o bairro na lista.');
    fireEvent.change(screen.getByLabelText('Escolher o bairro'), { target: { value: 'b2' } });
    expect(botao.disabled).toBe(false);
    fireEvent.click(botao);
    await waitFor(() => expect(onGravarBairro).toHaveBeenCalledTimes(1));
    expect(onGravarBairro.mock.calls[0][1]).toMatchObject({ id: 'b2', name: 'Vila Mariana' });
  });

  it('anúncio de outra organização (ou global) não mostra o campo', () => {
    abrir({ motivoSemAjuste: 'Este anúncio é de outra organização: selecione-a no topo da tela.' });
    expect(screen.queryByLabelText('Escolher o bairro')).toBeNull();
  });
});
