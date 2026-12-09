// @vitest-environment jsdom
/**
 * MODELOS DE COMPONENTES (09/12/2026) — abas Portas e Janelas. O cadastro de esquadria (`blueprint_opening_types`) só
 * nascia do "salvar como tipo" no painel da peça, e não havia onde editar, renomear ou desativar. Agora a aba lista os
 * modelos do tipo dela, cria e edita num drawer, desativa, exclui (confirmando) e semeia os padrões.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import TabelaDeModelosDeEsquadria from '../../components/blueprint/TabelaDeModelosDeEsquadria';
import { ConfirmProvider } from '../../components/ui/confirm';
import { SEMENTES_DE_ESQUADRIA, faltamSementesDeEsquadria } from '../../utils/blueprintModelosSemente';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

const esq = (id: string, nome: string, kind: TipoDeEsquadria['kind'], widthMm: number, heightMm: number, sillMm = 0): TipoDeEsquadria => ({
  id, organizationId: 'o1', nome, kind, widthMm, heightMm, sillMm, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null, active: true, createdAt: '', updatedAt: '',
});
const TIPOS = [esq('p1', 'P1', 'door', 800, 2100), esq('j1', 'J1', 'window', 1200, 1200, 1000), esq('c1', 'PC', 'sliding', 2000, 2100)];

function montar(over: Partial<React.ComponentProps<typeof TabelaDeModelosDeEsquadria>> = {}) {
  const props = {
    tipos: TIPOS,
    kinds: ['door', 'sliding'] as const,
    usos: new Map([['door:P1', 3]]),
    carregando: false,
    onSalvar: vi.fn(async () => {}),
    onAtivar: vi.fn(async () => {}),
    onExcluir: vi.fn(async () => {}),
    onSemear: vi.fn(async () => {}),
    ...over,
  };
  render(
    <ConfirmProvider>
      <TabelaDeModelosDeEsquadria {...props} />
    </ConfirmProvider>,
  );
  return props;
}

describe('semente de portas e janelas', () => {
  it('traz os modelos combinados', () => {
    expect(SEMENTES_DE_ESQUADRIA.map((s) => s.nome)).toEqual([
      'Porta 60 × 210', 'Porta 70 × 210', 'Porta 80 × 210', 'Porta 90 × 210', 'Porta de correr 2 folhas 200 × 210',
      'Janela 100 × 120', 'Janela 120 × 120', 'Janela 150 × 120', 'Janela 200 × 120', 'Basculante 60 × 60',
    ]);
    expect(SEMENTES_DE_ESQUADRIA.find((s) => s.nome === 'Basculante 60 × 60')).toMatchObject({ kind: 'window', widthMm: 600, heightMm: 600, sillMm: 1500 });
    expect(faltamSementesDeEsquadria([{ nome: 'porta 80 × 210' }]).some((s) => s.nome === 'Porta 80 × 210')).toBe(false);
  });
});

describe('aba Portas', () => {
  it('lista só os kinds da aba, com as medidas e quantas peças do desenho usam', () => {
    montar();
    expect(screen.getByText('P1')).toBeTruthy();
    expect(screen.getByText('PC')).toBeTruthy();
    expect(screen.queryByText('J1')).toBeNull();
    expect(screen.getByTestId('usos-esquadria-p1').textContent).toBe('3');
  });

  it('semear grava só as portas que faltam', async () => {
    const { onSemear } = montar();
    await userEvent.setup().click(screen.getByTestId('semear-esquadrias'));
    const nomes = (onSemear.mock.calls[0][0] as { nome: string }[]).map((s) => s.nome);
    expect(nomes).toContain('Porta 60 × 210');
    expect(nomes).not.toContain('Janela 100 × 120');
  });

  it('editar abre o drawer com as medidas e grava pelo id', async () => {
    const user = userEvent.setup();
    const { onSalvar } = montar();
    await user.click(screen.getByTitle('Editar P1'));
    const painel = await screen.findByTestId('modelo-de-esquadria');
    const largura = within(painel).getByLabelText('Largura (mm)');
    expect(largura).toHaveValue('800');
    await user.clear(largura);
    await user.type(largura, '820');
    await user.click(screen.getByTestId('gravar-modelo-de-esquadria'));
    expect(onSalvar).toHaveBeenCalledWith('p1', expect.objectContaining({ nome: 'P1', kind: 'door', widthMm: 820, heightMm: 2100 }));
  });

  it('novo: nasce sem nome e o Gravar diz o que falta', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('button', { name: /novo modelo/i }));
    const gravar = screen.getByTestId('gravar-modelo-de-esquadria') as HTMLButtonElement;
    expect(gravar.disabled).toBe(true);
    expect(gravar.parentElement!.getAttribute('title')).toBe('Dê um nome ao modelo');
  });

  it('excluir confirma antes, dizendo que o desenho fica como está', async () => {
    const user = userEvent.setup();
    const { onExcluir } = montar();
    await user.click(screen.getByTitle('Excluir P1'));
    const dialogo = (await screen.findByText(/Excluir o modelo "P1"/)).closest('[role="dialog"]') as HTMLElement;
    expect(dialogo.textContent).toMatch(/3 peça\(s\)/);
    await user.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    expect(onExcluir).toHaveBeenCalledWith('p1');
  });
});
