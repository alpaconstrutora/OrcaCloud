// @vitest-environment jsdom
/**
 * Torres & Unidades em SUB-ABAS (25/11/2026): "tem varias sessoes deixando a tela longa com tabela em cima de tabela.
 * Se o torre tiver 200 unidades cada imagine o tamanho da tela" — docs/planos/2026-11-25-torres-unidades-sub-abas.md.
 * Terreno · Torres · Unidades (uma torre por vez) · Vista da janela · Tipologias (Plantas + Decorado).
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const svc = vi.hoisted(() => ({
  listTowers: vi.fn(),
  listFloorsDasTorres: vi.fn(),
  listUnits: vi.fn(),
  updateUnit: vi.fn(),
  updateTower: vi.fn(),
  update: vi.fn(),
  listCommonAreas: vi.fn(async () => []),
}));
const confirmar = vi.hoisted(() => vi.fn(async () => false));
vi.mock('../../services/empreendimentoService', () => ({ empreendimentoService: svc }));
vi.mock('../../services/blueprintTerrenoDaPlanta', () => ({ terrenoDaPlantaVinculada: vi.fn(async () => null) }));
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => confirmar }));
// As seções que não são o assunto aqui viram marcadores (cada uma tem o seu teste).
vi.mock('../../components/empreendimento/FloorEditor', async orig => ({
  ...(await orig<object>()),
  default: ({ tower }: { tower: { name: string } }) => <div data-testid="floor-editor">Pavimentos de {tower.name}</div>,
}));
vi.mock('../../components/empreendimento/VistasDaTorreSecao', () => ({
  default: ({ towerName }: { towerName: string }) => <div data-testid="vistas">Vistas de {towerName}</div>,
}));
vi.mock('../../components/empreendimento/MapaDoLazerSecao', () => ({
  default: () => <div data-testid="mapa-do-lazer">Mapa do lazer</div>,
}));
vi.mock('../../components/empreendimento/PlantasPorTipologiaSecao', () => ({
  default: ({ torreId }: { torreId?: string | null }) => <div data-testid="plantas">torre {String(torreId)}</div>,
}));
vi.mock('../../components/empreendimento/DecoradoPorTipologiaSecao', () => ({
  default: ({ torreId }: { torreId?: string | null }) => <div data-testid="decorado">torre {String(torreId)}</div>,
}));

import { TowerEditor } from '../../components/empreendimento/TowerEditor';
import { registrarPendencia } from '../../lib/guardaDeSaida';

const EMP = { id: 'emp-1', organization_id: 'org-1', name: '011 - Garden Cambuhy', commercial_building_id: null };
const torre = (id: string, name: string) => ({ id, empreendimento_id: 'emp-1', name, sort_order: 0, created_at: '', updated_at: '' });
const und = (id: string, tower_id: string, floor: number) => ({ id, tower_id, name: id, floor, sort_order: 0, status: 'DISPONIVEL', created_at: '', updated_at: '' });
const pav = (id: string, tower_id: string, n: number) => ({ id, tower_id, name: `Pavimento ${n}`, floor_number: n, repeat_count: 1, units_per_floor: 4, tipo: 'TIPO', sort_order: n });

const UNIDADES: Record<string, unknown[]> = {
  tA: [und('101', 'tA', 1), und('102', 'tA', 1), und('201', 'tA', 2)],
  tB: [und('B01', 'tB', 1)],
};

const montar = (empreendimento: unknown = EMP) =>
  render(<TowerEditor empreendimentoId="emp-1" organizationId="org-1" empreendimento={empreendimento as never} />);
/** Como os estudos montam: sem o empreendimento. */
const montarSemEmpreendimento = () => render(<TowerEditor empreendimentoId="emp-1" organizationId="org-1" />);
const aba = (nome: RegExp) => screen.getByRole('tab', { name: nome });

describe('Torres & Unidades › sub-abas', () => {
  beforeEach(() => {
    localStorage.clear();
    confirmar.mockClear();
    svc.listTowers.mockResolvedValue([torre('tA', 'Torre A'), torre('tB', 'Torre B')]);
    svc.listFloorsDasTorres.mockResolvedValue([pav('p1', 'tA', 1), pav('p2', 'tA', 2)]);
    svc.listUnits.mockImplementation(async (id: string) => UNIDADES[id] ?? []);
    svc.listCommonAreas.mockResolvedValue([]);
  });
  afterEach(() => registrarPendencia('teste', false));

  it('card da torre sem "Nº de pavimentos": conta o cadastro de pavimentos, ou os andares das unidades', async () => {
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toHaveTextContent('4'));
    fireEvent.click(aba(/Torres/));
    await screen.findByTestId('secao-torres');
    // Uma torre por vez (29/11/2026): o card da 1ª, aberto; a outra pelo seletor.
    const a = screen.getByTestId('pavimentos-da-torre');
    expect(a).toHaveTextContent('2 pav.');
    expect(a).toHaveAttribute('title', expect.stringMatching(/cadastro de pavimentos/));
    expect(screen.getByTestId('secao-pavimentos')).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('seletor-de-torre')).getByRole('button', { name: /Torre B/ }));
    const b = await waitFor(() => { const el = screen.getByTestId('pavimentos-da-torre'); expect(el).toHaveTextContent('1 pav.'); return el; });
    expect(b).toHaveAttribute('title', expect.stringMatching(/andares das unidades/));
    expect(screen.getAllByTestId('pavimentos-da-torre')).toHaveLength(1);
    expect(screen.queryByText(/sem pavimentos/)).not.toBeInTheDocument();
  });

  it('abre em Terreno; cada aba mostra só a sua seção', async () => {
    montar();
    expect(await screen.findByTestId('secao-terreno')).toBeInTheDocument();
    await waitFor(() => expect(aba(/Unidades/)).toBeInTheDocument());
    expect(screen.queryByTestId('secao-torres')).not.toBeInTheDocument();

    fireEvent.click(aba(/Torres/));
    expect(await screen.findByTestId('secao-torres')).toBeInTheDocument();
    expect(screen.queryByTestId('secao-terreno')).not.toBeInTheDocument();
    expect(screen.queryByTestId('secao-unidades')).not.toBeInTheDocument();

    fireEvent.click(aba(/Tipologias/));
    expect(await screen.findByTestId('plantas')).toBeInTheDocument();
    // Decorado tem sub-aba própria desde 29/11/2026.
    expect(screen.queryByTestId('decorado')).not.toBeInTheDocument();
    expect(screen.queryByTestId('secao-torres')).not.toBeInTheDocument();

    fireEvent.click(aba(/Decorado/));
    expect(await screen.findByTestId('decorado')).toBeInTheDocument();
    expect(screen.queryByTestId('plantas')).not.toBeInTheDocument();
  });

  it('Tipologias e Decorado com o seletor de torre (29/11/2026): a seção recebe a torre escolhida', async () => {
    montar();
    await waitFor(() => expect(aba(/Tipologias/)).toBeInTheDocument());
    for (const [nome, id] of [[/Tipologias/, 'plantas'], [/Decorado/, 'decorado']] as const) {
      fireEvent.click(aba(nome));
      expect(await screen.findByTestId(id)).toHaveTextContent('torre tA');
      fireEvent.click(within(screen.getByTestId('seletor-de-torre')).getByRole('button', { name: /Torre B/ }));
      await waitFor(() => expect(screen.getByTestId(id)).toHaveTextContent('torre tB'));
      fireEvent.click(within(screen.getByTestId('seletor-de-torre')).getByRole('button', { name: /Torre A/ }));
    }
  });

  it('com uma torre só não há seletor, e Tipologias mostra o empreendimento todo', async () => {
    svc.listTowers.mockResolvedValue([torre('tA', 'Torre A')]);
    montar();
    await waitFor(() => expect(aba(/Tipologias/)).toBeInTheDocument());
    fireEvent.click(aba(/Tipologias/));
    expect(await screen.findByTestId('plantas')).toHaveTextContent('torre null');
    expect(screen.queryByTestId('seletor-de-torre')).not.toBeInTheDocument();
  });

  it('Torres (29/11/2026): sem a linha do card da torre — pavimentos no resumo à direita, ações antes de Nova torre', async () => {
    svc.listUnits.mockImplementation(async (id: string) =>
      (UNIDADES[id] ?? []).map(u => ({ ...(u as object), private_area: id === 'tA' ? 50 : 80 })));
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toHaveTextContent('4'));
    fireEvent.click(aba(/Torres/));
    const linha = await screen.findByTestId('escopo-de-torres');
    const resumo = within(linha).getByTestId('resumo-da-torre');
    const pavs = within(resumo).getByTestId('pavimentos-da-torre');
    expect(pavs).toHaveTextContent('2 pav.');
    // Os pavimentos abrem o resumo: vêm antes das áreas.
    expect(resumo).toHaveTextContent(/^2 pav\.·150 m² privativa/);
    // Editar e excluir moram na linha, antes de "Nova torre"; o nome da torre não se repete (está no seletor).
    const editar = within(linha).getByRole('button', { name: 'Editar torre' });
    const novaTorre = within(linha).getByRole('button', { name: /Nova torre/ });
    expect(editar.compareDocumentPosition(novaTorre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('nome-da-torre')).not.toBeInTheDocument();
    // Editar abre os campos acima dos Pavimentos.
    fireEvent.click(editar);
    const campos = await screen.findByTestId('editar-torre');
    expect(within(campos).getByPlaceholderText('Nome da torre')).toHaveValue('Torre A');
    expect(campos.compareDocumentPosition(screen.getByTestId('secao-pavimentos')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Torres com uma torre só: o nome dela abre a linha (não há seletor)', async () => {
    svc.listTowers.mockResolvedValue([torre('tA', 'Torre A')]);
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toBeInTheDocument());
    fireEvent.click(aba(/Torres/));
    const linha = await screen.findByTestId('escopo-de-torres');
    expect(within(linha).getByTestId('nome-da-torre')).toHaveTextContent('Torre A');
    expect(within(linha).getByTestId('pavimentos-da-torre')).toHaveTextContent('2 pav.');
  });

  it('Unidades: uma torre por vez, com o seletor; os pavimentos já vieram sem abrir a aba Torres', async () => {
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toHaveTextContent('4'));
    fireEvent.click(aba(/Unidades/));
    const secao = await screen.findByTestId('secao-unidades');
    // Os 2 pavimentos da Torre A (4 un. cada) — antes só existiam depois de abrir o card da torre.
    expect(await within(secao).findByRole('button', { name: /Gerar dos pavimentos \(8\)/ })).not.toBeDisabled();
    expect(await within(secao).findByText('201')).toBeInTheDocument();
    const seletor = within(screen.getByTestId('seletor-de-torre'));
    expect(seletor.getByRole('button', { name: 'Torre A · 3' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(seletor.getByRole('button', { name: 'Torre B · 1' }));
    expect(await within(secao).findByText('B01')).toBeInTheDocument();
    expect(within(secao).queryByText('201')).not.toBeInTheDocument();
  });

  it('Total geral (todas as torres) na aba Unidades, acima da tabela — e, desde 29/11/2026, também em Torres', async () => {
    // Áreas para o resumo (sem área nenhuma ele não aparece): Torre A 3 × 50 m² + Hall 10 m²; Torre B 1 × 80 m².
    svc.listUnits.mockImplementation(async (id: string) =>
      (UNIDADES[id] ?? []).map(u => ({ ...(u as object), private_area: id === 'tA' ? 50 : 80 })));
    svc.listCommonAreas.mockResolvedValue([
      { id: 'c1', empreendimento_id: 'emp-1', tower_id: 'tA', floor_id: 'p1', name: 'Hall', category: 'CIRCULACAO_HORIZONTAL', area: 10, created_at: '', updated_at: '' },
    ]);
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toHaveTextContent('4'));
    fireEvent.click(aba(/Torres/));
    await screen.findByTestId('secao-torres');
    // Desde 29/11/2026 a aba Torres tem o mesmo resumo (e o total do empreendimento) da aba Unidades.
    expect(within(screen.getByTestId('escopo-de-torres')).getByTestId('total-geral')).toBeInTheDocument();
    fireEvent.click(aba(/Unidades/));
    // Desde 29/11/2026 (guia §19.1.1) o resumo segue a torre escolhida; o total geral é o complemento.
    // Enxuto desde 29/11/2026: sem a contagem de unidades (já está no botão da torre e na sub-aba).
    const resumo = await screen.findByTestId('resumo-da-torre');
    expect(resumo).not.toHaveTextContent('unidades');
    expect(screen.getByTestId('seletor-de-torre')).toHaveTextContent('Torre A · 3');
    // A área da torre como soma, e o total do empreendimento no fim (230 + 10).
    expect(resumo).toHaveTextContent('150 m² privativa+10 m² comum=160 m²');
    expect(screen.getByTestId('total-geral')).toHaveTextContent('empreendimento 240 m²');
    // O seletor vem ANTES dos números que ele define (ANATOMIA do guia).
    expect(screen.getByTestId('seletor-de-torre').compareDocumentPosition(resumo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(screen.getByTestId('seletor-de-torre')).getByRole('button', { name: /Torre B/ }));
    // Torre B: só privativa (uma parte, sem "="); o total do empreendimento não muda.
    await waitFor(() => expect(screen.getByTestId('resumo-da-torre')).toHaveTextContent(/^80 m² privativa/));
    expect(screen.getByTestId('resumo-da-torre')).not.toHaveTextContent('=');
    expect(screen.getByTestId('total-geral')).toHaveTextContent('empreendimento 240 m²');
    // Acima da tabela de unidades (guia §6.14): vem antes no documento.
    // O total vem do pai (já carregado); a tabela, do UnitEditor, que ainda carrega — esperar por ela (na CI, mais
    // lenta, o querySelector chegou antes da tabela e deu null).
    const tabela = await waitFor(() => {
      const t = screen.getByTestId('secao-unidades').querySelector('table');
      expect(t).not.toBeNull();
      return t!;
    });
    expect(screen.getByTestId('escopo-de-unidades').compareDocumentPosition(tabela) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Torres com o desenho de Unidades (29/11/2026): seletor à esquerda, resumo da torre à direita, Nova torre no fim', async () => {
    svc.listUnits.mockImplementation(async (id: string) =>
      (UNIDADES[id] ?? []).map(u => ({ ...(u as object), private_area: id === 'tA' ? 50 : 80 })));
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toHaveTextContent('4'));
    fireEvent.click(aba(/Torres/));
    const linha = await screen.findByTestId('escopo-de-torres');
    const seletor = within(linha).getByTestId('seletor-de-torre');
    const resumo = within(linha).getByTestId('resumo-da-torre');
    const novaTorre = within(linha).getByRole('button', { name: /Nova torre/ });
    expect(resumo).toHaveTextContent('150 m² privativa');
    expect(seletor.compareDocumentPosition(resumo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(resumo.compareDocumentPosition(novaTorre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Sem o título "Torres · 2 torres" (a sub-aba já diz) e sem repetir unidades/áreas no card da torre.
    expect(screen.queryByRole('heading', { name: 'Torres' })).not.toBeInTheDocument();
    expect(screen.getByTestId('secao-torres')).not.toHaveTextContent('unid.');
    fireEvent.click(within(seletor).getByRole('button', { name: /Torre B/ }));
    await waitFor(() => expect(screen.getByTestId('resumo-da-torre')).toHaveTextContent(/^1 pav.·80 m² privativa/));
  });

  it('Unidades: Exportar/Importar planilha do empreendimento inteiro (28/11/2026)', async () => {
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toHaveTextContent('4'));
    fireEvent.click(aba(/Unidades/));
    await screen.findByTestId('secao-unidades');
    // Na barra única da tabela desde 29/11/2026.
    const barra = await screen.findByTestId('barra-de-unidades');
    expect(within(barra).getByRole('button', { name: 'Exportar planilha' })).toBeEnabled();
    fireEvent.click(within(barra).getByRole('button', { name: 'Importar planilha' }));
    expect(await screen.findByText('Importar unidades')).toBeInTheDocument();
  });

  it('Vista da janela segue a torre escolhida', async () => {
    montar();
    await waitFor(() => expect(aba(/Vista da janela/)).toBeInTheDocument());
    fireEvent.click(aba(/Vista da janela/));
    expect(await screen.findByTestId('vistas')).toHaveTextContent('Vistas de Torre A');
    fireEvent.click(within(screen.getByTestId('seletor-de-torre')).getByRole('button', { name: /Torre B/ }));
    await waitFor(() => expect(screen.getByTestId('vistas')).toHaveTextContent('Vistas de Torre B'));
  });

  it('a aba escolhida fica guardada: remontar volta nela', async () => {
    const { unmount } = montar();
    await waitFor(() => expect(aba(/Unidades/)).toBeInTheDocument());
    fireEvent.click(aba(/Torres/));
    await screen.findByTestId('secao-torres');
    unmount();
    montar();
    expect(await screen.findByTestId('secao-torres')).toBeInTheDocument();
  });

  it('Áreas comuns (28/11/2026): sub-aba do empreendimento, com as áreas de todas as torres', async () => {
    // O pai também carrega (totais), então a lista vale para as duas chamadas.
    svc.listCommonAreas.mockResolvedValue([
      { id: 'c1', empreendimento_id: 'emp-1', tower_id: 'tA', floor_id: 'p1', name: 'Hall', category: 'CIRCULACAO_HORIZONTAL', area: 10, created_at: '', updated_at: '' },
    ]);
    montar();
    await waitFor(() => expect(aba(/Áreas comuns/)).toBeInTheDocument());
    fireEvent.click(aba(/Áreas comuns/));
    expect(await screen.findByTestId('secao-areas-comuns')).toBeInTheDocument();
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    expect(svc.listCommonAreas).toHaveBeenCalledWith('emp-1');
  });

  it('Áreas comuns vem logo depois de Unidades (29/11/2026)', async () => {
    montar();
    await waitFor(() => expect(aba(/Tipologias/)).toBeInTheDocument());
    expect(screen.getAllByRole('tab').map(t => t.textContent?.replace(/\d+$/, ''))).toEqual(
      ['Terreno', 'Torres', 'Unidades', 'Áreas comuns', 'Mapa do lazer', 'Vista da janela', 'Tipologias', 'Decorado'],
    );
  });

  it('Mapa do lazer (E5, 05/12/2026): logo depois de Áreas comuns, abre a seção do empreendimento inteiro', async () => {
    montar();
    await waitFor(() => expect(aba(/Mapa do lazer/)).toBeInTheDocument());
    fireEvent.click(aba(/Mapa do lazer/));
    expect(await screen.findByTestId('mapa-do-lazer')).toBeInTheDocument();
  });

  it('Total geral: a área comum é a da aba Áreas comuns, sem as vendáveis (29/11/2026)', async () => {
    svc.listCommonAreas.mockResolvedValue([
      { id: 'c1', empreendimento_id: 'emp-1', tower_id: 'tA', floor_id: 'p1', name: 'Hall', category: 'CIRCULACAO_HORIZONTAL', area: 12.5, created_at: '', updated_at: '' },
      { id: 'c2', empreendimento_id: 'emp-1', tower_id: null, name: 'Piscina', category: 'LAZER', area: 40, created_at: '', updated_at: '' },
      { id: 'c3', empreendimento_id: 'emp-1', tower_id: null, name: 'Loja', category: 'OUTRO', area: 99, is_vendavel: true, created_at: '', updated_at: '' },
    ]);
    montar();
    await waitFor(() => expect(aba(/Unidades/)).toHaveTextContent('4'));
    fireEvent.click(aba(/Unidades/));
    await waitFor(() => expect(screen.getByTestId('total-geral')).toHaveTextContent('52,5 m²'));
    // Na torre: só as áreas comuns DELA (o Hall); a Piscina, sem torre, fica no total.
    expect(screen.getByTestId('resumo-da-torre')).toHaveTextContent('12,5 m² comum');
  });

  it('sem o empreendimento (estudos): só Torres e Unidades', async () => {
    montarSemEmpreendimento();
    await waitFor(() => expect(aba(/Unidades/)).toBeInTheDocument());
    expect(screen.getAllByRole('tab').map(t => t.textContent?.replace(/\d+$/, ''))).toEqual(['Torres', 'Unidades']);
    expect(await screen.findByTestId('secao-torres')).toBeInTheDocument();
  });

  it('com edição pendente, trocar de aba pergunta antes — e fica onde está se não confirmar', async () => {
    montar();
    await screen.findByTestId('secao-terreno');
    registrarPendencia('teste', true);
    fireEvent.click(aba(/Torres/));
    await waitFor(() => expect(confirmar).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('secao-terreno')).toBeInTheDocument();
    expect(screen.queryByTestId('secao-torres')).not.toBeInTheDocument();
  });
});
