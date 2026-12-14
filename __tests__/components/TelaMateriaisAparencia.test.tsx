// @vitest-environment jsdom
/**
 * Frente 3a, aparência (10/12/2026): a tela Materiais edita a HACHURA e a OPACIDADE NO 3D do material, gravadas em
 * `propriedades` sem apagar as outras chaves. Dados sintéticos.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TelaMateriais from '../../components/blueprint/TelaMateriais';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { Material } from '../../utils/blueprintMateriais';

const material = (over: Partial<Material> = {}): Material => ({
  id: 'm1',
  organizationId: 'org',
  codigo: 'INT-VIDRO-X',
  nome: 'Vidro de teste',
  fonte: 'INTERNA',
  unidade: 'm²',
  custo: 0,
  fabricante: null,
  densidadeKgM3: null,
  condutividadeWmK: null,
  cor: null,
  funcao: null,
  espessuraPadraoMm: null,
  propriedades: { outra: 1 },
  active: true,
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  ...over,
});

function montar(m: Material) {
  const onAtualizar = vi.fn(async () => {});
  render(
    <ConfirmProvider>
      <TelaMateriais
        materiais={[m]}
        carregando={false}
        indisponivel={null}
        usosPorCodigo={new Map()}
        onCriar={vi.fn(async () => {})}
        onAtualizar={onAtualizar}
        onDesativar={vi.fn(async () => {})}
        onSemear={vi.fn(async () => {})}
      />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Editar material' }));
  return onAtualizar;
}

describe('TelaMateriais — aparência do material', () => {
  it('sem padrão escolhido, escala e giro não aparecem', () => {
    montar(material());
    expect(screen.getByLabelText('Padrão de corte do material')).toHaveValue('');
    expect(screen.queryByLabelText('Escala do padrão de corte (%)')).toBeNull();
    expect(screen.queryByLabelText('Giro do padrão de corte (°)')).toBeNull();
  });

  it('grava hachura e opacidade em propriedades, preservando as outras chaves', async () => {
    const onAtualizar = montar(material());
    fireEvent.change(screen.getByLabelText('Padrão de corte do material'), { target: { value: 'DIAGONAL' } });
    expect(screen.getByLabelText('Escala do padrão de corte (%)')).toHaveValue(100);
    expect(screen.getByLabelText('Giro do padrão de corte (°)')).toHaveValue(0);
    fireEvent.change(screen.getByLabelText('Opacidade no 3D (%)'), { target: { value: '30' } });
    fireEvent.click(screen.getByTestId('salvar-material'));
    await waitFor(() => expect(onAtualizar).toHaveBeenCalled());
    const [, dados] = onAtualizar.mock.calls[0] as unknown as [string, { propriedades: Record<string, unknown> }];
    expect(dados.propriedades).toEqual({ outra: 1, hachura: { padrao: 'DIAGONAL', escalaPct: 100, rotacaoGraus: 0 }, opacidadePct: 30 });
  });

  it('"Nenhuma" tira a hachura e mantém as outras chaves', async () => {
    const onAtualizar = montar(material({ propriedades: { outra: 1, hachura: { padrao: 'CRUZADA', escalaPct: 50, rotacaoGraus: 45 } } }));
    expect(screen.getByLabelText('Padrão de corte do material')).toHaveValue('CRUZADA');
    fireEvent.change(screen.getByLabelText('Padrão de corte do material'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('salvar-material'));
    await waitFor(() => expect(onAtualizar).toHaveBeenCalled());
    const [, dados] = onAtualizar.mock.calls[0] as unknown as [string, { propriedades: Record<string, unknown> }];
    expect(dados.propriedades).toEqual({ outra: 1 });
  });

  it('padrão de SUPERFÍCIE (fachada e 3D) grava em hachuraSuperficie, à parte do padrão de corte', async () => {
    const onAtualizar = montar(material({ propriedades: { outra: 1, hachura: { padrao: 'CRUZADA', escalaPct: 50, rotacaoGraus: 45 } } }));
    expect(screen.getByLabelText('Padrão de superfície do material')).toHaveValue('');
    expect(screen.queryByLabelText('Escala do padrão de superfície (%)')).toBeNull();
    fireEvent.change(screen.getByLabelText('Padrão de superfície do material'), { target: { value: 'DIAGONAL' } });
    fireEvent.change(screen.getByLabelText('Escala do padrão de superfície (%)'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Giro do padrão de superfície (°)'), { target: { value: '90' } });
    fireEvent.click(screen.getByTestId('salvar-material'));
    await waitFor(() => expect(onAtualizar).toHaveBeenCalled());
    const [, dados] = onAtualizar.mock.calls[0] as unknown as [string, { propriedades: Record<string, unknown> }];
    expect(dados.propriedades).toEqual({
      outra: 1,
      hachura: { padrao: 'CRUZADA', escalaPct: 50, rotacaoGraus: 45 },
      hachuraSuperficie: { padrao: 'DIAGONAL', escalaPct: 200, rotacaoGraus: 90 },
    });
  });
});
