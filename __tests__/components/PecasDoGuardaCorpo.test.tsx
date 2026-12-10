// @vitest-environment jsdom
/**
 * Guarda-corpo por peças (10/12/2026): a seção "Peças" do painel do guarda-corpo — detalhar pela lista padrão, incluir
 * pelo drawer, refazer, excluir e o aviso de peça sem tamanho. Dados sintéticos.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ConfirmProvider } from '../../components/ui/confirm';
import PecasDoGuardaCorpo from '../../components/blueprint/PecasDoGuardaCorpo';
import { pecasPadrao } from '../../utils/blueprintGuardaCorpoPecas';
import type { PecaDoGuardaCorpo } from '../../utils/blueprintKernel';

function montar(pecas: PecaDoGuardaCorpo[] | undefined, alturaMm = 1100) {
  const onMudar = vi.fn();
  render(
    <ConfirmProvider>
      <PecasDoGuardaCorpo pecas={pecas} tipo="GUARDA_CORPO" vedacao="VIDRO" alturaMm={alturaMm} materiais={[]} onMudar={onMudar} />
    </ConfirmProvider>,
  );
  return onMudar;
}
const padrao = () => pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100);
const confirmar = async (rotulo: string) => fireEvent.click(await screen.findByRole('button', { name: rotulo }));

describe('PecasDoGuardaCorpo', () => {
  it('sem lista: "Detalhar peças" monta a lista padrão; "Incluir peça" desligado diz por quê', () => {
    const onMudar = montar(undefined);
    const incluir = screen.getByRole('button', { name: 'Incluir peça' });
    expect(incluir).toBeDisabled();
    expect(incluir.closest('[title]')?.getAttribute('title')).toBe('Detalhe as peças primeiro');
    fireEvent.click(screen.getByRole('button', { name: 'Detalhar peças' }));
    expect(onMudar).toHaveBeenCalledWith(padrao());
  });

  it('com lista: a tabela mostra nome, arranjo e material; "Refazer pelo tipo" confirma antes', async () => {
    const onMudar = montar([...padrao().slice(0, 2), { ...padrao()[2], material: 'AL-1' }]);
    const tabela = screen.getByRole('table');
    expect(within(tabela).getByText('Corrimão')).toBeTruthy();
    expect(within(tabela).getByText('Painel')).toBeTruthy();
    expect(within(tabela).getByText('AL-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refazer pelo tipo' }));
    expect(onMudar).not.toHaveBeenCalled();
    await confirmar('Refazer');
    expect(onMudar).toHaveBeenCalledWith(padrao());
  });

  it('"Incluir peça" pelo drawer: uma Repetida nova, com id depois do maior', () => {
    const onMudar = montar(padrao());
    fireEvent.click(screen.getByRole('button', { name: 'Incluir peça' }));
    fireEvent.change(screen.getByLabelText('Nome da peça'), { target: { value: 'Suporte' } });
    fireEvent.change(screen.getByLabelText('Arranjo da peça'), { target: { value: 'REPETIDA' } });
    fireEvent.change(screen.getByLabelText('Início da peça (mm)'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Referência do início'), { target: { value: 'PISO' } });
    fireEvent.change(screen.getByLabelText('Fim da peça (mm)'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Referência do fim'), { target: { value: 'TOPO' } });
    fireEvent.change(screen.getByLabelText('Largura da peça (mm)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Comprimento da peça (mm)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Espaçamento máximo (mm)'), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar peça' }));
    expect(onMudar).toHaveBeenCalledWith([
      ...padrao(),
      { id: 'p4', nome: 'Suporte', arranjo: 'REPETIDA', de: { ref: 'PISO', mm: 0 }, ate: { ref: 'TOPO', mm: 40 }, larguraMm: 20, comprimentoMm: 20, espacamentoMm: 600 },
    ]);
  });

  it('o drawer recusa peça que termina antes de começar, e diz por quê', () => {
    const onMudar = montar(padrao());
    fireEvent.click(screen.getByRole('button', { name: 'Incluir peça' }));
    fireEvent.change(screen.getByLabelText('Nome da peça'), { target: { value: 'Errada' } });
    fireEvent.change(screen.getByLabelText('Início da peça (mm)'), { target: { value: '900' } });
    fireEvent.change(screen.getByLabelText('Referência do início'), { target: { value: 'PISO' } });
    fireEvent.change(screen.getByLabelText('Fim da peça (mm)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Referência do fim'), { target: { value: 'TOPO' } });
    fireEvent.change(screen.getByLabelText('Largura da peça (mm)'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar peça' }));
    expect(screen.getByRole('alert').textContent).toBe('A peça termina antes de começar com o guarda-corpo de 110 cm.');
    expect(onMudar).not.toHaveBeenCalled();
  });

  it('excluir confirma e tira a peça; excluir a última volta ao desenho simples', async () => {
    const onMudar = montar(padrao());
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Vidro' }));
    await confirmar('Excluir');
    expect(onMudar).toHaveBeenLastCalledWith(padrao().filter((p) => p.nome !== 'Vidro'));
  });

  it('a última peça excluída chama com null', async () => {
    const onMudar = montar(padrao().slice(0, 1));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Corrimão' }));
    await confirmar('Excluir');
    expect(onMudar).toHaveBeenLastCalledWith(null);
  });

  it('peça sem tamanho na altura atual: o aviso no painel', () => {
    montar([{ id: 'p1', nome: 'Rodapé', arranjo: 'CONTINUA', de: { ref: 'PISO', mm: 0 }, ate: { ref: 'PISO', mm: 400 }, larguraMm: 20 }], 300);
    expect(screen.getByText('Rodapé: sem altura com o guarda-corpo de 30 cm')).toBeTruthy();
  });

  it('"Voltar ao desenho simples" confirma e chama com null', async () => {
    const onMudar = montar(padrao());
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao desenho simples' }));
    await confirmar('Voltar');
    expect(onMudar).toHaveBeenCalledWith(null);
  });

  it('com 12 peças, "Incluir peça" desliga e diz por quê (o kernel recusa a 13ª) — revisão final, I-2', () => {
    const doze = Array.from({ length: 12 }, (_, i) => ({ ...padrao()[0], id: `p${i + 1}`, nome: `Peça ${i + 1}` }));
    montar(doze);
    const incluir = screen.getByRole('button', { name: 'Incluir peça' });
    expect(incluir).toBeDisabled();
    expect(incluir.closest('[title]')?.getAttribute('title')).toBe('No máximo 12 peças por guarda-corpo');
  });
});
