// @vitest-environment jsdom
/**
 * Painel Pavimentos agrupado por torre, uma linha por pavimento, ambientes dentro do pavimento (14/12/2026).
 * Plano: docs/planos/2026-12-14-painel-pavimentos-por-torre.md. Dados sintéticos.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
vi.mock('../../components/ui/confirm', () => ({ useConfirm: () => vi.fn(async () => false) }));
import PainelPavimentos, { type AmbientesDosPavimentos } from '../../components/blueprint/PainelPavimentos';
import { emptyModel, type BlueprintModel, type Level } from '../../utils/blueprintKernel';
import { situacaoDoPavimento, situacoesDosPavimentos, type TorreDosVinculos } from '../../utils/blueprintAndaresNaPlanta';

const nivel = (id: string, name: string, elevationMm: number, over: Partial<Level> = {}): Level =>
  ({ id, uid: `uid-${id}`, name, elevationMm, defaultHeightMm: 3000, ...over }) as Level;
const modelo = (levels: Level[]): BlueprintModel => ({ ...emptyModel(), levels });

const ANDARES = [0, 1, 2].map((n) => ({ numero: n, nome: n === 0 ? 'Térreo' : `Pavimento ${n}` }));
const torres = (a: [number, string][], b: [number, string][]): TorreDosVinculos[] => [
  { torreId: 'A', nome: 'Torre A', andaresDoCadastro: ANDARES, vinculos: new Map(a), ambientes: new Set() },
  { torreId: 'B', nome: 'Torre B', andaresDoCadastro: ANDARES, vinculos: new Map(b), ambientes: new Set() },
];

// Na ordem embaralhada do print: A e B misturadas. "Garagem" é das duas; "Teste" não está ligado.
const NIVEIS = [
  nivel('A2', 'Torre A · Pavimento 2', 5700),
  nivel('B2', 'Torre B · Pavimento 2', 5700),
  nivel('A1', 'Torre A · Pavimento 1', 2700),
  nivel('B1', 'Torre B · Pavimento 1', 2700),
  nivel('G', 'Garagem', 0),
  nivel('X', 'Teste', 5600),
];
const LIGADAS = torres([[0, 'uid-G'], [1, 'uid-A1'], [2, 'uid-A2']], [[0, 'uid-G'], [1, 'uid-B1'], [2, 'uid-B2']]);

interface Opcoes {
  modoVista?: boolean;
  nivelAtivoId?: string | null;
  ligadas?: TorreDosVinculos[] | null;
  niveisVisiveis?: string[];
  ambientes?: AmbientesDosPavimentos;
  onNiveisVisiveis?: (ids: string[]) => void;
}

function painel(o: Opcoes = {}) {
  const situacoes = o.ligadas === null ? null : situacoesDosPavimentos(o.ligadas ?? LIGADAS);
  return render(
    <PainelPavimentos
      model={modelo(NIVEIS)}
      modoVista={o.modoVista ?? false}
      nivelAtivoId={o.nivelAtivoId === undefined ? 'A1' : o.nivelAtivoId}
      onEscolherAtivo={() => {}}
      niveisVisiveis={o.niveisVisiveis ?? NIVEIS.map((l) => l.id)}
      onNiveisVisiveis={o.onNiveisVisiveis ?? (() => {})}
      run={() => []}
      adicionando={false}
      onAdicionando={() => {}}
      torres={situacoes ? { situacaoDe: (uid) => situacaoDoPavimento(situacoes, uid), onLigar: () => {}, motivoSemLigar: null } : undefined}
      ambientes={o.ambientes}
    />,
  );
}

const grupo = (nome: string) => screen.getByRole('button', { name: nome });
const pavimentosDe = (nome: string) => within(screen.getByRole('list', { name: `Pavimentos de ${nome}` }));

beforeEach(() => localStorage.clear());

describe('Pavimentos · agrupados por torre', () => {
  it('torre A, torre B, compartilhados e não ligados — de cima para baixo dentro de cada uma', () => {
    painel();
    const cabecalhos = [...document.querySelectorAll('[data-grupo]')].map((g) => g.getAttribute('data-grupo'));
    expect(cabecalhos).toEqual(['torre:A', 'torre:B', 'compartilhados', 'sem-torre']);
    const ordemA = pavimentosDe('Torre A').getAllByRole('radio').map((r) => r.getAttribute('aria-label'));
    expect(ordemA).toEqual(['Editar Torre A · Pavimento 2', 'Editar Torre A · Pavimento 1']);
    expect(pavimentosDe('Compartilhados').getByRole('radio', { name: 'Editar Garagem' })).toBeInTheDocument();
    expect(pavimentosDe('Não ligados aos andares').getByRole('radio', { name: 'Editar Teste' })).toBeInTheDocument();
  });

  it('dentro do grupo o nome sai sem o prefixo da torre (o inteiro fica no title e no rádio)', () => {
    painel();
    const linha = pavimentosDe('Torre B').getByRole('radio', { name: 'Editar Torre B · Pavimento 2' }).closest('li')!;
    const nome = within(linha).getByTitle('Torre B · Pavimento 2');
    expect(nome.textContent).toBe('Pavimento 2');
  });

  it('o cabeçalho fecha e abre o grupo; fechado fica guardado no navegador', () => {
    painel({ nivelAtivoId: 'A1' });
    fireEvent.click(grupo('Torre B'));
    expect(grupo('Torre B')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Pavimentos de Torre B' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('blueprint:pavimentos:gruposFechados') ?? '[]')).toEqual(['torre:B']);
    fireEvent.click(grupo('Torre B'));
    expect(screen.getByRole('list', { name: 'Pavimentos de Torre B' })).toBeInTheDocument();
  });

  it('o grupo do pavimento ativo abre sozinho, mesmo guardado fechado', () => {
    localStorage.setItem('blueprint:pavimentos:gruposFechados', JSON.stringify(['torre:A', 'torre:B']));
    painel({ nivelAtivoId: 'A1' });
    expect(grupo('Torre A')).toHaveAttribute('aria-expanded', 'true');
    expect(grupo('Torre B')).toHaveAttribute('aria-expanded', 'false');
  });

  it('nenhum pavimento ligado (o Garden de hoje), ou planta sem Empreendimento: lista plana, sem cabeçalho de grupo', () => {
    painel({ ligadas: torres([], []) });
    expect(document.querySelector('[data-grupo]')).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    expect(screen.getByTitle('Torre A · Pavimento 1').textContent).toBe('Torre A · Pavimento 1');
    painel({ ligadas: null });
    expect(document.querySelector('[data-grupo]')).toBeNull();
  });

  it('VISTAS: a caixa da torre mostra/esconde a torre inteira; nunca esconde tudo', () => {
    const onNiveisVisiveis = vi.fn();
    const { unmount } = painel({ modoVista: true, niveisVisiveis: ['A1', 'A2', 'G'], onNiveisVisiveis });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar todos os pavimentos de Torre A' }));
    expect(onNiveisVisiveis).toHaveBeenLastCalledWith(['G']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar todos os pavimentos de Torre B' }));
    expect(onNiveisVisiveis).toHaveBeenLastCalledWith(['A1', 'A2', 'G', 'B2', 'B1']);
    unmount();
    painel({ modoVista: true, niveisVisiveis: ['A1', 'A2'] });
    const soA = screen.getByRole('checkbox', { name: 'Mostrar todos os pavimentos de Torre A' });
    expect(soA).toBeDisabled();
    expect(soA.parentElement).toHaveAttribute('title', 'Pelo menos um pavimento fica à mostra nas vistas');
  });
});

describe('Pavimentos · uma linha só; os detalhes na seta', () => {
  it('fechada, a linha tem nome e cota — cota/pé-direito/paredes e a torre só com a seta', () => {
    painel({ nivelAtivoId: 'A1' });
    const linha = pavimentosDe('Torre B').getByRole('radio', { name: 'Editar Torre B · Pavimento 2' }).closest('li')!;
    expect(linha).toHaveTextContent('5.70 m');
    expect(within(linha).queryByText(/pé-direito/)).toBeNull();
    expect(screen.queryByTestId('torre-B2')).toBeNull();
    fireEvent.click(within(linha).getByRole('button', { name: 'Expandir detalhes de Torre B · Pavimento 2' }));
    expect(within(linha).getByText(/pé-direito 3\.00 m/)).toBeInTheDocument();
    expect(screen.getByTestId('torre-B2')).toHaveTextContent('Torre B · Pavimento 2');
  });

  it('o pavimento ativo nasce aberto', () => {
    painel({ nivelAtivoId: 'A1' });
    expect(screen.getByRole('button', { name: 'Recolher detalhes de Torre A · Pavimento 1' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Expandir detalhes de Torre A · Pavimento 2' })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('Pavimentos · ambientes dentro do pavimento (o resumo, nunca a lista)', () => {
  const ambientes = (over: Partial<AmbientesDosPavimentos> = {}): AmbientesDosPavimentos => ({
    contagemDe: (id) => ({ A1: 12, A2: 7 } as Record<string, number>)[id] ?? 0,
    doAtivo: <p>bloco do ativo</p>,
    avisosDoAtivo: 0,
    onAbrir: vi.fn(),
    ...over,
  });

  it('o ativo mostra o bloco do editor; outro mostra a contagem e "Abrir", que chama com o pavimento', () => {
    const amb = ambientes();
    painel({ nivelAtivoId: 'A1', ambientes: amb });
    expect(screen.getByTestId('ambientes-A1')).toHaveTextContent('bloco do ativo');
    fireEvent.click(screen.getByRole('button', { name: 'Expandir detalhes de Torre A · Pavimento 2' }));
    expect(screen.getByTestId('ambientes-A2')).toHaveTextContent('7 ambiente(s)');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir tela Ambientes de Torre A · Pavimento 2' }));
    expect(amb.onAbrir).toHaveBeenCalledWith('A2');
  });

  it('pavimento sem ambiente: "Abrir" desligado, e diz por quê', () => {
    painel({ nivelAtivoId: 'A1', ambientes: ambientes() });
    fireEvent.click(screen.getByRole('button', { name: 'Expandir detalhes de Torre B · Pavimento 1' }));
    const abrir = screen.getByRole('button', { name: 'Abrir tela Ambientes de Torre B · Pavimento 1' });
    expect(abrir).toBeDisabled();
    expect(abrir.parentElement).toHaveAttribute('title', 'Nenhum ambiente fechado neste pavimento');
  });

  it('avisos do ativo aparecem na linha fechada (⚠ N)', () => {
    painel({ nivelAtivoId: 'A1', ambientes: ambientes({ avisosDoAtivo: 3 }) });
    fireEvent.click(screen.getByRole('button', { name: 'Recolher detalhes de Torre A · Pavimento 1' }));
    expect(screen.getByTestId('avisos-A1')).toHaveTextContent('3');
    expect(screen.queryByTestId('avisos-A2')).toBeNull();
  });

  it('nas vistas não há ambientes', () => {
    painel({ modoVista: true, ambientes: ambientes({ avisosDoAtivo: 2 }) });
    // O ativo nasce aberto também nas vistas — e os detalhes não falam de ambiente.
    expect(screen.getByRole('button', { name: 'Recolher detalhes de Torre A · Pavimento 1' })).toBeInTheDocument();
    expect(screen.queryByTestId('ambientes-A1')).toBeNull();
    expect(screen.queryByTestId('avisos-A1')).toBeNull();
  });
});

describe('Pavimentos · repetir o tipo e ligar cada cópia a um andar (16/12/2026)', () => {
  // Pedido: "dê ao usuário a opção de ligar a cópia ao pavimento que ele quiser". Antes, as cópias nasciam no topo,
  // sem andar, e caíam em "Não ligados aos andares" — o usuário não via onde tinham sido criadas.
  const CINCO = [0, 1, 2, 3, 4].map((n) => ({ numero: n, nome: n === 0 ? 'Térreo' : `Pavimento ${n}` }));
  const VINCULOS: TorreDosVinculos[] = [
    { torreId: 'A', nome: 'Torre A', andaresDoCadastro: CINCO, vinculos: new Map([[0, 'uid-G'], [1, 'uid-A1'], [2, 'uid-A2']]), ambientes: new Set() },
    { torreId: 'B', nome: 'Torre B', andaresDoCadastro: CINCO, vinculos: new Map([[0, 'uid-G'], [1, 'uid-B1'], [2, 'uid-B2']]), ambientes: new Set() },
  ];

  function repetirB1(quantas: string) {
    const run = vi.fn((_c: unknown) => ['novo']);
    const onLigar = vi.fn(async () => {});
    const situacoes = situacoesDosPavimentos(VINCULOS);
    render(
      <PainelPavimentos
        model={modelo(NIVEIS)}
        modoVista={false}
        nivelAtivoId="B1"
        onEscolherAtivo={() => {}}
        niveisVisiveis={NIVEIS.map((l) => l.id)}
        onNiveisVisiveis={() => {}}
        run={run as never}
        adicionando={false}
        onAdicionando={() => {}}
        torres={{ situacaoDe: (uid) => situacaoDoPavimento(situacoes, uid), onLigar: () => {}, motivoSemLigar: null, copias: { vinculos: VINCULOS, onLigar } }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ações de Torre B · Pavimento 1' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Repetir como pavimento tipo/ }));
    fireEvent.change(screen.getByLabelText('Quantas cópias de Torre B · Pavimento 1'), { target: { value: quantas } });
    return { run, onLigar };
  }

  it('sugere os próximos andares livres da torre; a cópia ligada nasce com o nome e a cota do andar, e a ligação é gravada', async () => {
    const { run, onLigar } = repetirB1('3');
    expect((screen.getByLabelText('Andar da cópia 1') as HTMLSelectElement).value).toBe('B:3');
    expect((screen.getByLabelText('Andar da cópia 2') as HTMLSelectElement).value).toBe('B:4');
    expect((screen.getByLabelText('Andar da cópia 3') as HTMLSelectElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Repetir' }));
    const criados = run.mock.calls.map(([c]) => c as { name: string; elevationMm: number; tipoDeId: string; uid: string });
    expect(criados.map((c) => [c.name, c.elevationMm, c.tipoDeId])).toEqual([
      ['Torre B · Pavimento 3', 8700, 'B1'],
      ['Torre B · Pavimento 4', 11700, 'B1'],
      ['Torre B · Pavimento 1 1', 14700, 'B1'],
    ]);
    await vi.waitFor(() => expect(onLigar).toHaveBeenCalled());
    expect(onLigar).toHaveBeenCalledWith([
      { levelUid: criados[0].uid, torreId: 'B', andar: 3 },
      { levelUid: criados[1].uid, torreId: 'B', andar: 4 },
    ]);
  });

  it('o usuário escolhe outro andar, de qualquer torre; o ocupado diz quem está lá hoje', () => {
    const { run, onLigar } = repetirB1('1');
    const select = screen.getByLabelText('Andar da cópia 1') as HTMLSelectElement;
    expect([...select.options].find((o) => o.value === 'A:2')?.textContent).toBe('Torre A · Pavimento 2 (hoje: Torre A · Pavimento 2)');
    fireEvent.change(select, { target: { value: 'A:2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Repetir' }));
    expect(run.mock.calls.map(([c]) => (c as { name: string; elevationMm: number }).name)).toEqual(['Torre A · Pavimento 2']);
    expect(onLigar).toHaveBeenCalledWith([{ levelUid: (run.mock.calls[0][0] as { uid: string }).uid, torreId: 'A', andar: 2 }]);
  });

  it('duas cópias no mesmo andar: Repetir desligado dizendo por quê', () => {
    const { run } = repetirB1('2');
    fireEvent.change(screen.getByLabelText('Andar da cópia 2'), { target: { value: 'B:3' } });
    const botao = screen.getByRole('button', { name: 'Repetir' });
    expect(botao).toBeDisabled();
    expect(botao.getAttribute('title')).toBe('Duas cópias no mesmo andar: Torre B · Pavimento 3');
    fireEvent.click(botao);
    expect(run).not.toHaveBeenCalled();
  });
});
