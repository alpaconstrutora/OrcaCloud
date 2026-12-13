// @vitest-environment jsdom
/**
 * EDITORES DE MODELO DE GUARDA-CORPO, MURO E VAGA (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 * A casca comum da 3c com o formulário de cada família: o comum (guarda-corpo: tipo, vedação, item, peças; muro: tipo e
 * mureta; vaga: tipo) e as medidas de cada variação. O modelo ANTIGO (sem `grupo`) abre como a 1ª variação de um grupo
 * com o nome dele e grava sem perder campo. Dados sintéticos.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../components/espelho3d/webglDisponivel', () => ({ webglDisponivel: () => false }));

import EditorDeModeloDeGuardaCorpo from '../../components/blueprint/EditorDeModeloDeGuardaCorpo';
import EditorDeModeloDeMuro from '../../components/blueprint/EditorDeModeloDeMuro';
import EditorDeModeloDeVaga from '../../components/blueprint/EditorDeModeloDeVaga';
import { ConfirmProvider } from '../../components/ui/confirm';
import { pecasPadrao } from '../../utils/blueprintGuardaCorpoPecas';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';

const tipo = (id: string, nome: string, propriedades: TipoDoCatalogo['propriedades']): TipoDoCatalogo => ({ id, organizationId: 'o1', familia: propriedades.familia, nome, propriedades, active: true });

beforeEach(() => localStorage.clear());

type Editor = typeof EditorDeModeloDeGuardaCorpo;
function montar(Componente: Editor, inicial: TipoDoCatalogo | null, tipos: TipoDoCatalogo[] = inicial ? [inicial] : []) {
  const onGravar = vi.fn(async (_g: GravacaoDoCatalogo) => {});
  render(
    <ConfirmProvider>
      <Componente tipos={tipos} inicial={inicial} usos={() => 0} onGravar={onGravar} onFechar={vi.fn()} />
    </ConfirmProvider>,
  );
  return { onGravar, user: userEvent.setup() };
}
const botaoGravar = (chave: string) => screen.getByTestId(`gravar-modelo-${chave}`) as HTMLButtonElement;

describe('EditorDeModeloDeGuardaCorpo', () => {
  const pecas = pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50);
  const ANTIGO = tipo('g1', 'GC da varanda', { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: 'X-1', descricao: 'Guarda-corpo de vidro', pecas });

  it('modelo antigo (sem grupo) abre como a 1ª variação e grava sem perder campo', async () => {
    const { onGravar, user } = montar(EditorDeModeloDeGuardaCorpo, ANTIGO);
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('GC da varanda');
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('GC da varanda');
    expect(screen.getByLabelText('Altura da variação 1 (mm)')).toHaveValue('1100');
    expect(screen.getByLabelText('Código do item')).toHaveValue('X-1');
    expect(screen.getByLabelText('Vedação')).toHaveValue('VIDRO');
    await user.click(botaoGravar('de-guarda-corpo'));
    const g = onGravar.mock.calls[0][0];
    expect(g).toMatchObject({ familia: 'GUARDA_CORPO', organizationId: 'o1', criar: [], excluir: [] });
    expect(g.atualizar).toEqual([{ id: 'g1', nome: 'GC da varanda', propriedades: { ...ANTIGO.propriedades, grupo: 'GC da varanda' }, antes: { nome: 'GC da varanda', propriedades: ANTIGO.propriedades } }]);
  });

  it('novo: "Adicionar variação" cresce 10 cm na altura e nomeia pela altura', async () => {
    const { onGravar, user } = montar(EditorDeModeloDeGuardaCorpo, null);
    await user.type(screen.getByLabelText('Nome do modelo'), 'GC vidro');
    await user.selectOptions(screen.getByLabelText('Vedação'), 'VIDRO');
    await user.click(screen.getByRole('button', { name: /Adicionar variação/ }));
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('GC vidro · 110');
    expect(screen.getByLabelText('Nome da variação 2')).toHaveValue('GC vidro · 120');
    await user.click(botaoGravar('de-guarda-corpo'));
    const g = onGravar.mock.calls[0][0];
    expect(g.criar.map((c) => [c.nome, c.propriedades])).toEqual([
      ['GC vidro · 110', { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '', grupo: 'GC vidro' }],
      ['GC vidro · 120', { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1200, espessuraMm: 50, itemCode: '', descricao: '', grupo: 'GC vidro' }],
    ]);
  });

  it('o nome da variação mostra o nome inteiro ao passar o mouse (o campo pode cortar o sufixo)', async () => {
    const { user } = montar(EditorDeModeloDeGuardaCorpo, null);
    await user.type(screen.getByLabelText('Nome do modelo'), 'ZZ TESTE GC vidro');
    await user.click(screen.getByRole('button', { name: /Adicionar variação/ }));
    expect(screen.getByLabelText('Nome da variação 2')).toHaveAttribute('title', 'ZZ TESTE GC vidro · 120');
  });

  it('peças: a seção mostra a contagem; "Detalhar peças" põe a lista padrão na gravação', async () => {
    const { onGravar, user } = montar(EditorDeModeloDeGuardaCorpo, null);
    await user.type(screen.getByLabelText('Nome do modelo'), 'GC metal');
    const secao = screen.getByRole('button', { name: /Peças do guarda-corpo/ });
    expect(secao.textContent).toMatch(/sem peças/);
    await user.click(secao);
    await user.click(screen.getByRole('button', { name: 'Detalhar peças' }));
    expect(screen.getByRole('button', { name: /Peças do guarda-corpo/ }).textContent).toMatch(/4 peças/);
    await user.click(botaoGravar('de-guarda-corpo'));
    expect(onGravar.mock.calls[0][0].criar[0].propriedades).toMatchObject({ pecas: pecasPadrao('GUARDA_CORPO', 'METALICO', 1100, 50) });
  });

  it('altura fora da faixa: o Gravar desliga e diz o motivo; a prévia pede para completar', async () => {
    const { user } = montar(EditorDeModeloDeGuardaCorpo, null);
    await user.type(screen.getByLabelText('Nome do modelo'), 'GC');
    const altura = screen.getByLabelText('Altura da variação 1 (mm)');
    await user.clear(altura);
    await user.type(altura, '50');
    expect(botaoGravar('de-guarda-corpo').disabled).toBe(true);
    expect(botaoGravar('de-guarda-corpo').parentElement!.getAttribute('title')).toBe("'GC · 5': altura entre 10 e 300 cm");
    await user.clear(altura);
    expect(screen.getByText('Complete altura e espessura para ver a prévia.')).toBeTruthy();
  });

  it('a prévia é da variação escolhida (vista de frente)', () => {
    montar(EditorDeModeloDeGuardaCorpo, ANTIGO);
    expect(screen.getByRole('img', { name: 'Vista de frente de GC da varanda' })).toBeTruthy();
  });
});

describe('EditorDeModeloDeMuro', () => {
  it('mureta com grade: o campo da mureta aparece com a padrão; mureta acima do muro desliga o Gravar', async () => {
    const { onGravar, user } = montar(EditorDeModeloDeMuro as unknown as Editor, null);
    await user.type(screen.getByLabelText('Nome do modelo'), 'Divisa');
    expect(screen.queryByLabelText('Altura da mureta (mm)')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Tipo de muro'), 'MURETA_COM_GRADE');
    expect(screen.getByLabelText('Altura da mureta (mm)')).toHaveValue('600');
    const altura = screen.getByLabelText('Altura da variação 1 (mm)');
    await user.clear(altura);
    await user.type(altura, '500');
    expect(botaoGravar('de-muro').parentElement!.getAttribute('title')).toBe("'Divisa · 50': a mureta (60 cm) tem de ficar abaixo da altura do muro");
    await user.clear(altura);
    await user.type(altura, '2000');
    await user.click(botaoGravar('de-muro'));
    expect(onGravar.mock.calls[0][0].criar).toEqual([
      { nome: 'Divisa · 200', propriedades: { familia: 'MURO', tipo: 'MURETA_COM_GRADE', alturaMm: 2000, espessuraMm: 150, alturaDaMuretaMm: 600, grupo: 'Divisa' } },
    ]);
  });

  it('modelo antigo de alvenaria grava sem perder campo', async () => {
    const antigo = tipo('m1', 'Muro de alvenaria 2,00 m · 15 cm', { familia: 'MURO', tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 });
    const { onGravar, user } = montar(EditorDeModeloDeMuro as unknown as Editor, antigo);
    await user.click(botaoGravar('de-muro'));
    expect(onGravar.mock.calls[0][0].atualizar[0].propriedades).toEqual({ ...antigo.propriedades, grupo: 'Muro de alvenaria 2,00 m · 15 cm' });
  });
});

describe('EditorDeModeloDeVaga', () => {
  it('novo: o tipo traz as medidas do tipo; o nome leva largura × comprimento', async () => {
    const { onGravar, user } = montar(EditorDeModeloDeVaga as unknown as Editor, null);
    await user.type(screen.getByLabelText('Nome do modelo'), 'PCD');
    await user.selectOptions(screen.getByLabelText('Tipo de vaga'), 'PCD');
    expect(screen.getByLabelText('Largura da variação 1 (mm)')).toHaveValue('3700');
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('PCD · 370 × 500');
    expect(screen.getByRole('img', { name: 'Planta de PCD · 370 × 500' })).toBeTruthy();
    await user.click(botaoGravar('de-vaga'));
    expect(onGravar.mock.calls[0][0].criar).toEqual([{ nome: 'PCD · 370 × 500', propriedades: { familia: 'VAGA', tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000, grupo: 'PCD' } }]);
  });

  it('editando, trocar o tipo não mexe nas medidas gravadas', async () => {
    const antigo = tipo('v1', 'Vaga comum', { familia: 'VAGA', tipo: 'COMUM', larguraMm: 2400, comprimentoMm: 4800 });
    const { user } = montar(EditorDeModeloDeVaga as unknown as Editor, antigo);
    await user.selectOptions(screen.getByLabelText('Tipo de vaga'), 'IDOSO');
    const linha = screen.getByLabelText('Largura da variação 1 (mm)');
    expect(linha).toHaveValue('2400');
    expect(within(document.body).getByLabelText('Comprimento da variação 1 (mm)')).toHaveValue('4800');
  });
});
