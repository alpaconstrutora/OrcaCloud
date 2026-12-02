// @vitest-environment jsdom
/**
 * Áreas comuns do Empreendimento (28/11/2026, docs/planos/2026-11-28-areas-comuns-circulacao.md):
 * cadastrar ligada ao pavimento-modelo e ratear nas unidades com prévia antes → depois.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const svc = vi.hoisted(() => ({
  listCommonAreas: vi.fn(),
  createCommonArea: vi.fn(),
  updateCommonArea: vi.fn(),
  deleteCommonArea: vi.fn(),
  updateUnit: vi.fn(),
}));
vi.mock('../../services/empreendimentoService', () => ({ empreendimentoService: svc }));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => true) }));
const salvar = vi.hoisted(() => vi.fn());
vi.mock('file-saver', () => ({ saveAs: salvar }));

import { AreasComunsSecao } from '../../components/empreendimento/AreasComunsSecao';

const torre = { id: 'tA', empreendimento_id: 'emp-1', name: 'Torre A', sort_order: 0, created_at: '', updated_at: '' };
const tipo = { id: 'tipo', tower_id: 'tA', name: 'Tipo', tipo: 'TIPO', floor_number: 1, repeat_count: 10, sort_order: 1, created_at: '', updated_at: '' };
const un = (id: string, private_area: number, common_area?: number) =>
  ({ id, tower_id: 'tA', name: id, private_area, common_area, status: 'DISPONIVEL', sort_order: 0, created_at: '', updated_at: '' });
const hall = { id: 'c1', empreendimento_id: 'emp-1', tower_id: 'tA', floor_id: 'tipo', name: 'Hall', category: 'CIRCULACAO_HORIZONTAL', area: 3, created_at: '', updated_at: '' };

function montar(onUnidadesAtualizadas = vi.fn()) {
  render(
    <AreasComunsSecao
      empreendimentoId="emp-1"
      towers={[torre] as never}
      floorsByTower={{ tA: [tipo] } as never}
      unitsByTower={{ tA: [un('101', 50, 1), un('102', 50)] } as never}
      onUnidadesAtualizadas={onUnidadesAtualizadas}
    />,
  );
  return onUnidadesAtualizadas;
}

describe('Áreas comuns', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.values(svc).forEach(f => f.mockReset());
    svc.listCommonAreas.mockResolvedValue([hall]);
  });

  it('área do pavimento-modelo multiplica pelas repetições, no total da linha e no cartão da categoria', async () => {
    montar();
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    // 3 m² × 10 andares
    expect(screen.getAllByText('30,00').length).toBeGreaterThan(0);
    expect(screen.getByText('30,00 m²')).toBeInTheDocument();
    // as unidades somam 1 m² de área comum: o cartão avisa a diferença
    expect(screen.getByText(/Faltam 29,00 m² do rateio/)).toBeInTheDocument();
    // uma torre e nenhuma área sem torre: nada a escolher, sem seletor
    expect(screen.queryByTestId('seletor-de-torre')).not.toBeInTheDocument();
  });

  it('nova área comum: atalho preenche nome e categoria; grava ligada ao pavimento-modelo', async () => {
    svc.createCommonArea.mockImplementation(async (a: object) => ({ id: 'c2', created_at: '', updated_at: '', ...a }));
    montar();
    await screen.findByText('Hall');
    fireEvent.click(screen.getByRole('button', { name: /Nova área comum/ }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Atalhos de área comum' })).getByRole('button', { name: 'Escada' }));
    expect(screen.getByLabelText('Nome *')).toHaveValue('Escada');
    expect(screen.getByLabelText('Categoria')).toHaveValue('CIRCULACAO_VERTICAL');
    // uma torre só: já vem escolhida
    fireEvent.change(screen.getByLabelText('Pavimento'), { target: { value: 'tipo' } });
    fireEvent.change(screen.getByLabelText('Área por andar (m²)'), { target: { value: '8,5' } });
    expect(screen.getByTestId('total-do-form')).toHaveTextContent('85,00 m²');
    fireEvent.click(screen.getByRole('button', { name: /Salvar área comum/ }));
    await waitFor(() => expect(svc.createCommonArea).toHaveBeenCalledWith(expect.objectContaining({
      empreendimento_id: 'emp-1', name: 'Escada', category: 'CIRCULACAO_VERTICAL', tower_id: 'tA', floor_id: 'tipo', floor: 1, area: 8.5,
    })));
    // Espera o formulário FECHAR antes de procurar "Escada": com ele aberto, o único "Escada" na tela é o botão de
    // atalho, que o findByText pegava e que sumia logo depois (falhou no CI da main, #5747, 02/12/2026).
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Atalhos de área comum' })).not.toBeInTheDocument());
    expect(screen.getByText('Escada')).toBeInTheDocument();
  });

  it('ratear: prévia antes → depois e grava common_area e total_area de quem muda', async () => {
    svc.updateUnit.mockImplementation(async (id: string, u: object) => ({ ...un(id, 50), ...u }));
    const onUnidades = montar();
    await screen.findByText('Hall');
    fireEvent.click(screen.getByRole('button', { name: /Ratear nas unidades/ }));
    const aplicar = await screen.findByRole('button', { name: /Aplicar rateio em 2 unidade/ });
    expect(screen.getAllByText('15,00').length).toBe(2);
    fireEvent.click(aplicar);
    await waitFor(() => expect(svc.updateUnit).toHaveBeenCalledTimes(2));
    expect(svc.updateUnit).toHaveBeenCalledWith('101', { common_area: 15, total_area: 65 });
    expect(svc.updateUnit).toHaveBeenCalledWith('102', { common_area: 15, total_area: 65 });
    await waitFor(() => expect(onUnidades).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: '101', common_area: 15 })])));
  });

  it('Exportar baixa a planilha das áreas comuns; Importar abre o painel', async () => {
    montar();
    await screen.findByText('Hall');
    fireEvent.click(screen.getByRole('button', { name: /^Exportar$/ }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.any(Blob), 'areas-comuns.xlsx'));
    fireEvent.click(screen.getByRole('button', { name: /^Importar$/ }));
    expect(await screen.findByText('Importar áreas comuns')).toBeInTheDocument();
  });

  it('sem área com metragem, o rateio fica desligado e diz por quê', async () => {
    svc.listCommonAreas.mockResolvedValue([]);
    montar();
    await screen.findByText('Nenhuma área comum cadastrada');
    const botao = screen.getByRole('button', { name: /Ratear nas unidades/ });
    expect(botao).toBeDisabled();
    expect(botao.parentElement).toHaveAttribute('title', expect.stringMatching(/Cadastre áreas comuns/));
  });

  // Sem térreo cadastrado, o andar mais baixo é a referência (+0,00) — a conta da tabela de Pavimentos.
  it('coluna Elevação: a do pavimento-modelo, do 1º ao último andar (29/11/2026)', async () => {
    montar();
    await screen.findByText('Hall');
    expect(screen.getByTestId('elevacao-da-area')).toHaveTextContent(/^\+0,00 → \+27,00 m \(calc\.\)$/);
  });

  it('escolher o pavimento puxa a elevação; igual à dele grava null, outra grava como digitada', async () => {
    svc.createCommonArea.mockImplementation(async (a: object) => ({ id: 'c2', created_at: '', updated_at: '', ...a }));
    montar();
    await screen.findByText('Hall');
    fireEvent.click(screen.getByRole('button', { name: /Nova área comum/ }));
    fireEvent.change(screen.getByLabelText('Nome *'), { target: { value: 'Corredor' } });
    fireEvent.change(screen.getByLabelText('Pavimento'), { target: { value: 'tipo' } });
    expect(screen.getByLabelText('Elevação (m)')).toHaveValue('+0,00');
    expect(screen.getByTestId('dica-da-elevacao')).toHaveTextContent('A do pavimento');
    fireEvent.change(screen.getByLabelText('Elevação (m)'), { target: { value: '+3,20' } });
    expect(screen.getByTestId('dica-da-elevacao')).toHaveTextContent('Digitada');
    fireEvent.click(screen.getByRole('button', { name: /Salvar área comum/ }));
    await waitFor(() => expect(svc.createCommonArea).toHaveBeenCalledWith(expect.objectContaining({ name: 'Corredor', elevacao_m: 3.2 })));

    fireEvent.click(screen.getByRole('button', { name: /Nova área comum/ }));
    fireEvent.change(screen.getByLabelText('Nome *'), { target: { value: 'Escada' } });
    fireEvent.change(screen.getByLabelText('Pavimento'), { target: { value: 'tipo' } });
    fireEvent.click(screen.getByRole('button', { name: /Salvar área comum/ }));
    await waitFor(() => expect(svc.createCommonArea).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Escada', elevacao_m: null })));
  });

  it('avisa o pai da lista carregada (os totais da aba Unidades usam a área comum daqui)', async () => {
    const onAreasChange = vi.fn();
    render(
      <AreasComunsSecao empreendimentoId="emp-1" towers={[torre] as never} floorsByTower={{ tA: [tipo] } as never}
        unitsByTower={{ tA: [] } as never} onUnidadesAtualizadas={vi.fn()} onAreasChange={onAreasChange} />,
    );
    await waitFor(() => expect(onAreasChange).toHaveBeenCalledWith([hall]));
  });

  it('uma torre por vez (29/11/2026): o seletor filtra a tabela e os cards; "Sem torre" mostra as do empreendimento; a nova nasce na escolhida', async () => {
    const torreB = { ...torre, id: 'tB', name: 'Torre B', sort_order: 1 };
    const guarita = { ...hall, id: 'c3', tower_id: null, floor_id: null, name: 'Guarita', category: 'LAZER', area: 12 };
    svc.listCommonAreas.mockResolvedValue([hall, guarita]);
    render(
      <AreasComunsSecao
        empreendimentoId="emp-1"
        towers={[torre, torreB] as never}
        floorsByTower={{ tA: [tipo], tB: [] } as never}
        unitsByTower={{ tA: [un('101', 50)], tB: [] } as never}
        onUnidadesAtualizadas={vi.fn()}
      />,
    );
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    expect(screen.queryByText('Guarita')).not.toBeInTheDocument();
    const seletor = within(screen.getByTestId('seletor-de-torre'));
    expect(seletor.getByRole('button', { name: 'Torre A · 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(seletor.getByRole('button', { name: 'Torre B · 0' })).toBeInTheDocument();

    // Torre A: o resumo é só dela (Hall 3 m² × 10)
    expect(screen.getByText('30,00 m²')).toBeInTheDocument();
    // Guia §19.1.1: o seletor vem ANTES do resumo que ele define, e a seção não tem caixa própria.
    expect(screen.getByTestId('seletor-de-torre').compareDocumentPosition(screen.getByTestId('resumo-de-areas-comuns'))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('secao-areas-comuns').className).not.toContain('border');
    expect(screen.queryByText('12,00 m²')).not.toBeInTheDocument();

    fireEvent.click(seletor.getByRole('button', { name: 'Sem torre · 1' }));
    expect(await screen.findByText('Guarita')).toBeInTheDocument();
    expect(screen.queryByText('Hall')).not.toBeInTheDocument();
    expect(screen.getByText('12,00 m²')).toBeInTheDocument();
    expect(screen.queryByText('30,00 m²')).not.toBeInTheDocument();

    fireEvent.click(seletor.getByRole('button', { name: 'Torre B · 0' }));
    // a torre vazia também mostra o atalho do estado vazio
    fireEvent.click(screen.getAllByRole('button', { name: /Nova área comum/ })[0]);
    expect(screen.getByLabelText('Torre')).toHaveValue('tB');
  });

  it('"Sem torre" só aparece quando há área sem torre (29/11/2026: "Empreendimento · 0" parecia uma torre)', async () => {
    const torreB = { ...torre, id: 'tB', name: 'Torre B', sort_order: 1 };
    render(
      <AreasComunsSecao empreendimentoId="emp-1" towers={[torre, torreB] as never} floorsByTower={{ tA: [tipo], tB: [] } as never}
        unitsByTower={{ tA: [], tB: [] } as never} onUnidadesAtualizadas={vi.fn()} />,
    );
    await screen.findByText('Hall');
    const seletor = within(screen.getByTestId('seletor-de-torre'));
    expect(seletor.getAllByRole('button').map(b => b.textContent)).toEqual(['Torre A · 1', 'Torre B · 0']);
  });
});
