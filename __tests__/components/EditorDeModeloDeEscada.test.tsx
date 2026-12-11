// @vitest-environment jsdom
/**
 * EDITOR DE MODELOS DE ESCADA (frente 3c, 11/12/2026). Comum: tipo (escada/rampa) e espelho alvo; a largura é de cada
 * variação. A prévia desenha o lance reto com os degraus que o espelho dá num pé-direito de 2,80 m.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import EditorDeModeloDeEscada from '../../components/blueprint/EditorDeModeloDeEscada';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';

function montar(inicial: TipoDoCatalogo | null = null) {
  const onGravar = vi.fn(async () => {});
  render(
    <ConfirmProvider>
      <EditorDeModeloDeEscada tipos={[]} inicial={inicial} usos={() => 0} onGravar={onGravar} onFechar={vi.fn()} />
    </ConfirmProvider>,
  );
  return { onGravar, user: userEvent.setup() };
}
const gravar = () => screen.getByTestId('gravar-modelo-de-escada') as HTMLButtonElement;

describe('EditorDeModeloDeEscada', () => {
  it('largura 50 cm: o Gravar desliga e diz o motivo', async () => {
    const { user } = montar();
    await user.type(screen.getByLabelText('Nome do modelo'), 'E1');
    expect(gravar().disabled).toBe(false);
    const largura = screen.getByLabelText('Largura da variação 1 (mm)');
    await user.clear(largura);
    await user.type(largura, '500');
    expect(gravar().disabled).toBe(true);
    expect(gravar().parentElement!.getAttribute('title')).toMatch(/largura entre 60 e 300 cm/);
  });

  it('a prévia mostra os degraus do espelho alvo (17,5 cm em 2,80 m = 16)', () => {
    montar();
    expect(screen.getByText(/16 degraus/)).toBeInTheDocument();
    expect(screen.getAllByTestId('degrau-da-previa')).toHaveLength(16);
  });

  it('grava com o tipo e o espelho comuns', async () => {
    const { onGravar, user } = montar();
    await user.type(screen.getByLabelText('Nome do modelo'), 'E1');
    await user.click(gravar());
    expect(onGravar).toHaveBeenCalledWith({
      organizationId: null,
      familia: 'ESCADA',
      criar: [{ nome: 'E1 · 120', propriedades: { familia: 'ESCADA', tipo: 'ESCADA', alvoEspelhoMm: 175, larguraMm: 1200, grupo: 'E1' } }],
      atualizar: [],
      excluir: [],
    });
  });
});
