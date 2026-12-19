// @vitest-environment jsdom
/**
 * MODELOS DE COMPONENTES (09/12/2026) — abas Portas e Janelas. O cadastro de esquadria (`blueprint_opening_types`) só
 * nascia do "salvar como tipo" no painel da peça, e não havia onde editar, renomear ou desativar. Agora a aba lista os
 * modelos do tipo dela, cria e edita num drawer, desativa, exclui (confirmando) e semeia os padrões.
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../components/blueprint/PreviaDaEsquadria', () => ({ default: () => <p data-testid="previa" /> }));
import TabelaDeModelosDeEsquadria from '../../components/blueprint/TabelaDeModelosDeEsquadria';
import { ConfirmProvider } from '../../components/ui/confirm';
import { SEMENTES_DE_ESQUADRIA, faltamSementesDeEsquadria } from '../../utils/blueprintModelosSemente';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

vi.mock('../../hooks/useCatalogoDaFerramenta', () => ({ useMotivoSemEditarCatalogo: () => null }));

const esq = (id: string, nome: string, kind: TipoDeEsquadria['kind'], widthMm: number, heightMm: number, sillMm = 0, grupo: string | null = null): TipoDeEsquadria => ({
  id, nome, kind, widthMm, heightMm, sillMm, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null, grupo, active: true, createdAt: '', updatedAt: '',
});
const TIPOS = [
  esq('p1', 'P1', 'door', 800, 2100),
  esq('j1', 'J1', 'window', 1200, 1200, 1000),
  esq('c1', 'PC', 'sliding', 2000, 2100),
  esq('p2', 'P2 · 70', 'door', 700, 2100, 0, 'P2'),
  esq('p3', 'P2 · 80', 'door', 800, 2100, 0, 'P2'),
];

beforeEach(() => localStorage.clear());

function montar(over: Partial<React.ComponentProps<typeof TabelaDeModelosDeEsquadria>> = {}) {
  const props = {
    tipos: TIPOS,
    kinds: ['door', 'sliding'] as const,
    usos: new Map([['door:P1', 3]]),
    carregando: false,
    onGravar: vi.fn(async () => {}),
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
    // O nome aparece na linha, na coluna Modelo e no cabeçalho do grupo (o modelo sem variações é o próprio grupo).
    expect(screen.getAllByText('P1').length).toBeGreaterThan(0);
    expect(screen.getAllByText('PC').length).toBeGreaterThan(0);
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

  it('3b: editar uma variação abre o editor do modelo inteiro e grava pelo id de cada variação', async () => {
    const user = userEvent.setup();
    const { onGravar } = montar();
    await user.click(screen.getByTitle('Editar P2 · 80'));
    const painel = await screen.findByTestId('modelo-de-esquadria');
    expect(within(painel).getByLabelText('Nome do modelo')).toHaveValue('P2');
    const largura = within(painel).getByLabelText('Largura da variação 2 (mm)');
    expect(largura).toHaveValue('800');
    await user.clear(largura);
    await user.type(largura, '820');
    await user.click(screen.getByTestId('gravar-modelo-de-esquadria'));
    const g = (onGravar.mock.calls[0] as unknown as [{ linhas: { id: string | null; dados: { widthMm: number; grupo?: string | null } }[] }])[0];
    expect(g.linhas.map((l) => [l.id, l.dados.widthMm, l.dados.grupo])).toEqual([['p2', 700, 'P2'], ['p3', 820, 'P2']]);
    // Gravou: o editor fecha.
    expect(screen.queryByTestId('modelo-de-esquadria')).toBeNull();
  });

  it('3b: a tabela abre agrupada por modelo — as variações sob o nome do modelo; o modelo sem variações é o próprio grupo', () => {
    montar();
    const cabecalhos = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    expect(cabecalhos.some((t) => /^\s*P2.*2/.test(t))).toBe(true);
    expect(cabecalhos.some((t) => /^\s*P1/.test(t))).toBe(true);
    const seletor = screen.getByLabelText('Agrupar os modelos') as HTMLSelectElement;
    fireEvent.change(seletor, { target: { value: 'tipo' } });
    expect(screen.getAllByRole('button').some((b) => /^\s*Porta de correr/.test(b.textContent ?? ''))).toBe(true);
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

describe('materiais por parte (frente 3a)', () => {
  it('a tabela passa a biblioteca de materiais ao editor', async () => {
    const m = { id: 'v', organizationId: 'o1', codigo: 'PERF-AL', nome: 'Perfil de alumínio', fonte: 'PROPRIA', unidade: 'm', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: null, funcao: null, espessuraPadraoMm: null, propriedades: {}, active: true, createdAt: '', updatedAt: '' } as never;
    const p1 = { ...esq('p1', 'P1', 'door', 800, 2100), configuracao: { folhas: [{ mecanismo: 'ABRIR' as const, larguraPct: 100 }] }, materiais: {} };
    montar({ tipos: [p1], materiais: [m] });
    const user = userEvent.setup();
    await user.click(screen.getByTitle('Editar P1'));
    const opcoes = within(await screen.findByLabelText('Material do marco')).getAllByRole('option').map((o) => o.textContent);
    expect(opcoes.some((o) => o?.startsWith('Perfil de alumínio'))).toBe(true);
  });
});
