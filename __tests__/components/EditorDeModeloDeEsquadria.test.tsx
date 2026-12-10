// @vitest-environment jsdom
/**
 * EDITOR DE MODELOS DE ESQUADRIA — 3b (09/12/2026). Pedido: "um editor de componentes do mesmo jeito que o revit tem
 * editor de … família". O modelo ("P1") agrupa variações ("P1 · 70", "P1 · 80"): o comum (tipo, peitoril, folhas,
 * item de orçamento) vale para todas, a largura e a altura são de cada uma. A prévia mostra a variação escolhida.
 */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../components/blueprint/PreviaDaEsquadria', () => ({
  default: (p: { esquadria: { nome: string; widthMm: number } }) => <p data-testid="previa">{`${p.esquadria.nome} · ${p.esquadria.widthMm}`}</p>,
}));

import EditorDeModeloDeEsquadria, { type GravacaoDoGrupo } from '../../components/blueprint/EditorDeModeloDeEsquadria';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

const esq = (id: string, nome: string, widthMm: number, grupo: string | null, kind: TipoDeEsquadria['kind'] = 'door'): TipoDeEsquadria => ({
  id, organizationId: 'o1', nome, kind, widthMm, heightMm: 2100, sillMm: 0, embutida: false, itemCode: 'ESQ-1', descricao: 'Porta', vidro: null,
  configuracao: null, grupo, active: true, createdAt: '', updatedAt: '',
});
const TIPOS = [esq('a', 'P1 · 70', 700, 'P1'), esq('b', 'P1 · 80', 800, 'P1'), esq('j', 'J1', 1200, null, 'window'), esq('l', 'P9', 900, null)];

function montar(inicial: TipoDeEsquadria | null) {
  const onGravar = vi.fn(async (_g: GravacaoDoGrupo) => {});
  const onFechar = vi.fn();
  render(
    <ConfirmProvider>
      <EditorDeModeloDeEsquadria tipos={TIPOS} kinds={['door', 'sliding']} inicial={inicial} usos={new Map([['door:P1 · 70', 2]])} onGravar={onGravar} onFechar={onFechar} />
    </ConfirmProvider>,
  );
  return { onGravar, onFechar, user: userEvent.setup() };
}
const gravar = () => screen.getByTestId('gravar-modelo-de-esquadria') as HTMLButtonElement;

describe('EditorDeModeloDeEsquadria', () => {
  it('abre o grupo com as variações; mudar o comum muda todas, a largura de cada uma fica', async () => {
    const { onGravar, user } = montar(TIPOS[1]);
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('P1');
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('P1 · 70');
    expect(screen.getByLabelText('Nome da variação 2')).toHaveValue('P1 · 80');
    // A prévia abre na variação que foi clicada para editar.
    expect(screen.getByTestId('previa').textContent).toBe('P1 · 80 · 800');
    const codigo = screen.getByLabelText('Código do item');
    await user.clear(codigo);
    await user.type(codigo, 'ESQ-7');
    await user.click(gravar());
    const g = onGravar.mock.calls[0][0];
    expect(g.linhas).toEqual([
      { id: 'a', dados: expect.objectContaining({ nome: 'P1 · 70', widthMm: 700, itemCode: 'ESQ-7', grupo: 'P1' }) },
      { id: 'b', dados: expect.objectContaining({ nome: 'P1 · 80', widthMm: 800, itemCode: 'ESQ-7', grupo: 'P1' }) },
    ]);
    expect(g.antes.map((t) => t.id)).toEqual(['a', 'b']);
    expect(g.excluidos).toEqual([]);
    expect(g.organizationId).toBe('o1');
  });

  it('"Adicionar variação" sugere a próxima largura e o nome; a prévia passa a ela', async () => {
    const { onGravar, user } = montar(TIPOS[0]);
    await user.click(screen.getByRole('button', { name: 'Adicionar variação' }));
    expect(screen.getByLabelText('Nome da variação 3')).toHaveValue('P1 · 90');
    expect(screen.getByLabelText('Largura da variação 3 (mm)')).toHaveValue('900');
    expect(screen.getByTestId('previa').textContent).toBe('P1 · 90 · 900');
    await user.click(gravar());
    expect(onGravar.mock.calls[0][0].linhas[2]).toEqual({ id: null, dados: expect.objectContaining({ nome: 'P1 · 90', widthMm: 900, grupo: 'P1' }) });
  });

  it('renomear o modelo leva junto o nome das variações que começam por ele', async () => {
    const { onGravar, user } = montar(TIPOS[0]);
    const nome = screen.getByLabelText('Nome do modelo');
    await user.clear(nome);
    await user.type(nome, 'PX');
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('PX · 70');
    await user.click(gravar());
    expect(onGravar.mock.calls[0][0].linhas.map((l) => [l.id, l.dados.nome, l.dados.grupo])).toEqual([['a', 'PX · 70', 'PX'], ['b', 'PX · 80', 'PX']]);
  });

  it('nome repetido na organização: o Gravar desliga e diz o porquê', async () => {
    const { user } = montar(TIPOS[0]);
    const nome = screen.getByLabelText('Nome da variação 2');
    await user.clear(nome);
    await user.type(nome, 'J1');
    expect(gravar().disabled).toBe(true);
    expect(gravar().parentElement!.getAttribute('title')).toBe("Já existe um modelo 'J1' na organização");
  });

  it('modelo sem variações: o grupo nasce com o nome dele, e o nome da peça não muda', async () => {
    const { onGravar, user } = montar(TIPOS[3]);
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('P9');
    expect(screen.getByLabelText('Nome da variação 1')).toHaveValue('P9');
    await user.click(gravar());
    expect(onGravar.mock.calls[0][0].linhas).toEqual([{ id: 'l', dados: expect.objectContaining({ nome: 'P9', grupo: 'P9' }) }]);
  });

  it('remover uma variação gravada confirma (dizendo quantas peças a usam) e ela vai para a exclusão ao gravar', async () => {
    const { onGravar, user } = montar(TIPOS[0]);
    await user.click(screen.getByRole('button', { name: 'Remover P1 · 70' }));
    const dialogo = (await screen.findByText(/Remover a variação "P1 · 70"/)).closest('[role="dialog"]') as HTMLElement;
    expect(dialogo.textContent).toMatch(/2 peça\(s\)/);
    await user.click(within(dialogo).getByRole('button', { name: 'Remover' }));
    expect(screen.queryByDisplayValue('P1 · 70')).toBeNull();
    await user.click(gravar());
    expect(onGravar.mock.calls[0][0]).toMatchObject({ excluidos: ['a'], linhas: [{ id: 'b' }] });
  });

  it('novo: nasce sem nome, com uma variação, e o Gravar diz o que falta', () => {
    montar(null);
    expect(screen.getByLabelText('Nome da variação 1')).toBeTruthy();
    expect(gravar().disabled).toBe(true);
    expect(gravar().parentElement!.getAttribute('title')).toBe('Dê um nome ao modelo');
  });
});

describe('EditorDeModeloDeEsquadria · materiais por parte (frente 3a)', () => {
  const mat = (codigo: string, nome: string, unidade: string) =>
    ({ id: codigo, organizationId: 'o1', codigo, nome, fonte: 'PROPRIA', unidade, custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: null, funcao: null, espessuraPadraoMm: null, propriedades: {}, active: true, createdAt: '', updatedAt: '' }) as unknown as import('../../utils/blueprintMateriais').Material;
  const MATS = [mat('PERF-AL', 'Perfil de alumínio', 'm'), mat('FOLHA-MAD', 'Folha de madeira', 'un'), mat('VID-6', 'Vidro 6 mm', 'm²')];
  const FOLHA = { folhas: [{ mecanismo: 'ABRIR' as const, larguraPct: 100 }] };
  const com = (over: Partial<TipoDeEsquadria>): TipoDeEsquadria => ({ ...esq('x', 'P5 · 80', 800, 'P5'), configuracao: FOLHA, materiais: {}, ...over });
  const abrir = (tipos: TipoDeEsquadria[], inicial: TipoDeEsquadria) => {
    const onGravar = vi.fn(async (_g: GravacaoDoGrupo) => {});
    render(
      <ConfirmProvider>
        <EditorDeModeloDeEsquadria tipos={tipos} kinds={['door']} inicial={inicial} usos={new Map()} materiais={MATS} onGravar={onGravar} onFechar={vi.fn()} />
      </ConfirmProvider>,
    );
    return { onGravar, user: userEvent.setup() };
  };

  it('só as partes que as folhas do modelo produzem: porta de 1 folha cega → marco e folha', () => {
    const t = com({});
    abrir([t], t);
    expect(screen.getByText('Materiais por parte')).toBeInTheDocument();
    expect(screen.getByLabelText('Material do marco')).toBeInTheDocument();
    expect(screen.getByLabelText('Material da folha')).toBeInTheDocument();
    expect(screen.queryByLabelText('Material do vidro')).toBeNull();
    expect(screen.queryByLabelText('Material da travessa da bandeira')).toBeNull();
  });

  it('o material do marco vai para TODAS as variações gravadas', async () => {
    const a = com({ id: 'a', nome: 'P5 · 70', widthMm: 700 });
    const b = com({ id: 'b', nome: 'P5 · 80' });
    const { onGravar, user } = abrir([a, b], b);
    await user.selectOptions(screen.getByLabelText('Material do marco'), 'PERF-AL');
    await user.click(gravar());
    const g = onGravar.mock.calls[0][0];
    expect(g.linhas.map((l) => l.dados.materiais)).toEqual([{ CAIXILHO: 'PERF-AL' }, { CAIXILHO: 'PERF-AL' }]);
  });

  it('material por parte sem folhas desenhadas: o Gravar fica desligado e diz o motivo', () => {
    const t = com({ configuracao: null, materiais: { VIDRO: 'VID-6' } });
    abrir([t], t);
    expect(gravar()).toBeDisabled();
    expect(gravar().parentElement).toHaveAttribute('title', 'Configure as folhas para orçar as partes');
    // A parte com código continua à vista para ser limpa.
    expect(screen.getByLabelText('Material do vidro')).toBeInTheDocument();
  });
});
