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

describe('EditorDeModeloDeEscada · materiais das partes (entrega 2)', () => {
  const mat = (codigo: string) =>
    ({ id: codigo, organizationId: 'o1', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: '#654321', funcao: null, espessuraPadraoMm: null, propriedades: {}, active: true, createdAt: '', updatedAt: '' }) as import('../../utils/blueprintMateriais').Material;
  const abrir = () => {
    const onGravar = vi.fn(async (_g: import('../../utils/blueprintGravarModeloDoCatalogo').GravacaoDoCatalogo) => {});
    render(
      <ConfirmProvider>
        <EditorDeModeloDeEscada tipos={[]} inicial={null} usos={() => 0} materiais={[mat('GR'), mat('MAD')]} onGravar={onGravar} onFechar={vi.fn()} />
      </ConfirmProvider>,
    );
    return { onGravar, user: userEvent.setup() };
  };

  it('a prévia em planta pinta a escada com a cor do material do degrau', async () => {
    const { user } = abrir();
    const fundo = () => screen.getByRole('img', { name: /Planta de/ }).querySelector('polygon')!.getAttribute('fill');
    expect(fundo()).toBe('#ffffff');
    await user.selectOptions(screen.getByLabelText('Material de Degrau'), 'GR');
    expect(fundo()).toBe('#654321');
  });

  it('escada: degrau e espelho; rampa: só piso, e o espelho escondido continua gravado', async () => {
    const { onGravar, user } = abrir();
    await user.type(screen.getByLabelText('Nome do modelo'), 'E1');
    await user.selectOptions(screen.getByLabelText('Material de Degrau'), 'GR');
    await user.selectOptions(screen.getByLabelText('Material de Espelho'), 'MAD');
    await user.selectOptions(screen.getByLabelText('Tipo de escada'), 'RAMPA');
    expect(screen.getByLabelText('Material de Piso')).toHaveValue('GR');
    expect(screen.queryByLabelText('Material de Espelho')).toBeNull();
    await user.click(gravar());
    expect(onGravar.mock.calls[0][0].criar[0].propriedades).toMatchObject({ tipo: 'RAMPA', materiais: { DEGRAU: 'GR', ESPELHO: 'MAD' } });
  });
});
