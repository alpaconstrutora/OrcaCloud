// @vitest-environment jsdom
/**
 * A CASCA COMUM DO EDITOR DE MODELOS (frente 3c, 11/12/2026) — o mesmo editor serve a esquadria, o móvel/louça e a
 * escada: nome do modelo, o formulário comum da família, a tabela de variações, a prévia e o Gravar que diz o motivo.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import EditorDeModeloComVariacoes from '../../components/blueprint/EditorDeModeloComVariacoes';
import { ConfirmProvider } from '../../components/ui/confirm';

function montar(over: Partial<React.ComponentProps<typeof EditorDeModeloComVariacoes>> = {}) {
  const props: React.ComponentProps<typeof EditorDeModeloComVariacoes> = {
    titulo: 'Novo modelo',
    descricao: 'O comum vale para todas.',
    chave: 'de-teste',
    nomeDoGrupo: 'Vaso R',
    onNomeDoGrupo: vi.fn(),
    comum: <p>formulário comum</p>,
    colunas: [{ chave: 'largura', rotulo: 'Largura', unidade: 'mm' }],
    linhas: [
      { id: 'a', nome: 'Vaso R · 40', valores: { largura: '400' }, usos: 3 },
      { id: null, nome: 'Vaso R · 45', valores: { largura: '450' }, usos: 0 },
    ],
    onMudarLinha: vi.fn(),
    onNovaVariacao: vi.fn(),
    onExcluirVariacao: vi.fn(),
    selecionada: 0,
    onSelecionar: vi.fn(),
    nomeDaPrevia: 'Vaso R · 40',
    previa: <p data-testid="previa">prévia</p>,
    motivo: null,
    onGravar: vi.fn(async () => {}),
    onFechar: vi.fn(),
    ...over,
  };
  render(
    <ConfirmProvider>
      <EditorDeModeloComVariacoes {...props} />
    </ConfirmProvider>,
  );
  return { props, user: userEvent.setup() };
}

describe('EditorDeModeloComVariacoes', () => {
  it('Gravar desligado diz o motivo no title e no texto', () => {
    montar({ motivo: 'Dê um nome ao modelo' });
    const b = screen.getByTestId('gravar-modelo-de-teste') as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.parentElement).toHaveAttribute('title', 'Dê um nome ao modelo');
    expect(screen.getByText('Dê um nome ao modelo')).toBeInTheDocument();
  });

  it('mostra o comum, a prévia e as colunas; editar chama onMudarLinha com a chave', async () => {
    const { props, user } = montar();
    expect(screen.getByText('formulário comum')).toBeInTheDocument();
    expect(screen.getByTestId('previa')).toBeInTheDocument();
    expect(screen.getByText('Largura (mm)')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Largura da variação 2 (mm)'), '0');
    expect(props.onMudarLinha).toHaveBeenLastCalledWith(1, 'largura', '4500');
    await user.type(screen.getByLabelText('Nome da variação 1'), 'x');
    expect(props.onMudarLinha).toHaveBeenLastCalledWith(0, 'nome', 'Vaso R · 40x');
  });

  it('"Adicionar variação" chama onNovaVariacao', async () => {
    const { props, user } = montar();
    await user.click(screen.getByRole('button', { name: 'Adicionar variação' }));
    expect(props.onNovaVariacao).toHaveBeenCalled();
  });

  it('excluir variação gravada pede confirmação, dizendo quantas peças a usam; a nova sai direto', async () => {
    const { props, user } = montar();
    await user.click(screen.getByRole('button', { name: 'Remover Vaso R · 40' }));
    const dialogo = (await screen.findByText(/Remover a variação "Vaso R · 40"/)).closest('[role="dialog"]') as HTMLElement;
    expect(dialogo.textContent).toMatch(/3 peça\(s\)/);
    expect(props.onExcluirVariacao).not.toHaveBeenCalled();
    await user.click(within(dialogo).getByRole('button', { name: 'Remover' }));
    expect(props.onExcluirVariacao).toHaveBeenCalledWith(0);
    await user.click(screen.getByRole('button', { name: 'Remover Vaso R · 45' }));
    expect(props.onExcluirVariacao).toHaveBeenLastCalledWith(1);
  });

  it('o Gravar que falha mostra o erro', async () => {
    const { user } = montar({ onGravar: vi.fn(async () => { throw new Error('sem permissão'); }) });
    await user.click(screen.getByTestId('gravar-modelo-de-teste'));
    expect(await screen.findByText('sem permissão')).toBeInTheDocument();
  });
});
