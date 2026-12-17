// @vitest-environment jsdom
/**
 * A TORRE NA TELA DE AMBIENTES (14/12/2026, F0.4 do plano docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md).
 * Pedido: *"Outra maneira de também criar as torres é na tela de ambientes … Ao importar do empreendimento já vem a
 * informação da torre. E podemos também ao informar a unidade de cada ambiente, também informar a torre"*.
 * Duas torres coladas num pavimento só: a 101 (Torre A) à esquerda, a 201 (Torre B) à direita e o corredor no meio,
 * encostando nas duas. Dados sintéticos.
 */
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '../../components/ui/confirm';
import TelaAmbientes, { type PropsDaTelaAmbientes } from '../../components/blueprint/TelaAmbientes';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../../utils/blueprintKernel';
import type { LinhaDoAmbiente } from '../../utils/blueprintAmbientesEmLote';
import { catalogoDeUsos } from '../../utils/blueprintUsosDaOrganizacao';
import type { EmpreendimentoDaTela } from '../../components/blueprint/TrazerUnidadesDoEmpreendimento';
import type { EmpreendimentoTower } from '../../types/empreendimento';
import type { TorresDaTelaAmbientes } from '../../hooks/useTorresNaTelaAmbientes';
import { situacoesDosPavimentos, type TorreDosVinculos } from '../../utils/blueprintAndaresNaPlanta';

vi.mock('../../components/blueprint/BlueprintCanvas', () => ({ default: () => null }));
afterEach(cleanup);

function cena(corredorSemNome = false) {
  let m: BlueprintModel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 12000, 0), w(12000, 0, 12000, 3000), w(12000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000), w(8000, 0, 8000, 3000)]).model;
  const porX = (x: number) => m.spaces.find((s) => s.ring.every((p) => p.x >= x && p.x <= x + 4000))!.id;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: porX(0), name: 'Sala A' },
    ...(corredorSemNome ? [] : [{ type: 'NameSpace', spaceId: porX(4000), name: 'Corredor' } as Command]),
    { type: 'NameSpace', spaceId: porX(8000), name: 'Sala B' },
  ]).model;
  const sp = (nome: string) => m.spaces.find((s) => s.name === nome)!;
  const lbl = (nome: string) => m.labels.find((l) => l.uid === sp(nome).labelUid)!.id;
  m = applyBatch(m, [
    { type: 'AddUnidade', numero: '101', labelIds: [lbl('Sala A')] },
    { type: 'AddUnidade', numero: '201', labelIds: [lbl('Sala B')] },
  ]).model;
  const un = (numero: string) => m.unidades!.find((u) => u.numero === numero)!;
  return { m, sp, un, corredorId: porX(4000) };
}

const torreDoCadastro = (id: string, name: string, chave: string, numero: string) => ({ id, name, units: [{ id: `un-${id}`, name: numero, floor: 1, blueprint_unidade_chave: chave }] }) as unknown as EmpreendimentoTower;

function montar(over: { torres?: Partial<TorresDaTelaAmbientes> | null; corredorNaB?: boolean; soDaB?: boolean; corredorSemNome?: boolean } = {}) {
  const { m, sp, un, corredorId } = cena(over.corredorSemNome);
  const etiquetaDoCorredor = m.spaces.find((s) => s.id === corredorId)!.labelUid ?? '';
  const linha = (nome: string, unidadeId: string | null): LinhaDoAmbiente => ({ id: sp(nome).id, nome, rotulo: nome, etiquetaId: 'x', unidadeId, uso: null, tipoDeAmbiente: null, areaM2: 12, perimetroM: 14 });
  const empreendimento: EmpreendimentoDaTela = {
    nome: 'Residencial Teste',
    torres: [torreDoCadastro('A', 'Torre A', un('101').uid, '101'), torreDoCadastro('B', 'Torre B', un('201').uid, '201')],
    pavimentosPorTorre: new Map(),
    carregando: false,
    erro: null,
    onLigar: vi.fn(async () => 0),
  };
  const vinculos: TorreDosVinculos[] = [
    // soDaB (17/12/2026): o Térreo ligado só à Torre B — a Sala A (101) desenhada nele é da outra torre.
    { torreId: 'A', nome: 'Torre A', andaresDoCadastro: [{ numero: 0, nome: 'Térreo' }], vinculos: new Map(over.soDaB ? [] : [[0, m.levels[0].uid]]), ambientes: new Set() },
    { torreId: 'B', nome: 'Torre B', andaresDoCadastro: [{ numero: 0, nome: 'Térreo' }], vinculos: new Map([[0, m.levels[0].uid]]), ambientes: new Set(over.corredorNaB ? [etiquetaDoCorredor] : []) },
  ];
  const onEscolher = vi.fn(async () => undefined);
  const torres: TorresDaTelaAmbientes | null =
    over.torres === null ? null : { torres: vinculos, situacoes: situacoesDosPavimentos(vinculos), erro: null, bloqueio: null, onEscolher, ...over.torres };
  const props: PropsDaTelaAmbientes = {
    model: m,
    levelId: m.levels[0].id,
    linhas: [
      linha('Sala A', un('101').id),
      over.corredorSemNome ? { ...linha('Sala A', null), id: corredorId, nome: '', rotulo: 'Ambiente 2', etiquetaId: null } : linha('Corredor', null),
      linha('Sala B', un('201').id),
    ],
    unidades: [
      { id: un('101').id, rotulo: '101' },
      { id: un('201').id, rotulo: '201' },
    ],
    pavimentos: [{ id: m.levels[0].id, nome: 'Térreo' }],
    onTrocarPavimento: vi.fn(),
    onRun: vi.fn(),
    onRunBatch: vi.fn(() => []),
    foco: null,
    detalhes: () => null,
    erro: null,
    usos: { catalogo: catalogoDeUsos([]), carregando: false, erro: null, aviso: null, dispensarAviso: vi.fn(), salvar: vi.fn(), excluir: vi.fn() },
    empreendimento,
    torres,
  };
  const tela = render(
    <ConfirmProvider>
      <TelaAmbientes {...props} />
    </ConfirmProvider>,
  );
  const remontar = (model: BlueprintModel) =>
    tela.rerender(
      <ConfirmProvider>
        <TelaAmbientes {...props} model={model} />
      </ConfirmProvider>,
    );
  return { props, onEscolher, remontar, corredorEtiqueta: etiquetaDoCorredor };
}

describe('Tela Ambientes — a torre de cada ambiente', () => {
  it('a linha da unidade diz a torre dela (a do Comercial)', () => {
    montar();
    // A linha do grupo (agrupado por Unidade, o padrão): o rótulo com a torre no título.
    expect(screen.getByTitle('101 · Torre A')).toBeInTheDocument();
    expect(screen.getByTitle('201 · Torre B')).toBeInTheDocument();
  });

  it('a coluna Torre mostra a torre de cada ambiente sem precisar agrupar (pedido: "a tela ambientes ainda nao mostra torre")', () => {
    const { props } = montar();
    const [salaA, corredor, salaB] = props.linhas.map((l) => l.id);
    expect(screen.getByRole('columnheader', { name: /Torre/ })).toBeInTheDocument();
    expect(screen.getByTestId(`torre-${salaA}`)).toHaveTextContent('Torre A');
    expect(screen.getByTestId(`torre-${salaB}`)).toHaveTextContent('Torre B');
    // 17/12/2026: o corredor que encosta nas duas torres não é mais "dividido" — sem escolha, sem torre.
    expect(screen.getByLabelText('Torre do ambiente Corredor')).toHaveDisplayValue('Sem torre');
    expect(screen.getByTestId(`torre-${corredor}`)).toBe(screen.getByLabelText('Torre do ambiente Corredor'));
  });

  it('o resumo acima da tabela conta os sem torre — o corredor sem escolha, sem palpite pelas vizinhas', () => {
    montar();
    expect(screen.getByTestId('ambientes-sem-torre')).toHaveTextContent('1 sem torre');
    expect(screen.queryByTestId('ambientes-divididos')).not.toBeInTheDocument();
  });

  it('Trazer unidades: andar cujas unidades já estão no estudo e ligadas diz, à vista, que não há o que trazer', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('button', { name: /Trazer unidades do Empreendimento/ }));
    expect(await screen.findByTestId('trazer-nada-a-fazer')).toHaveTextContent('não há o que trazer');
    expect(screen.getByText('já no estudo e ligada (101)')).toBeInTheDocument();
  });

  it('o menu Unidade e as opções de Unidade dizem a torre', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByLabelText('Selecionar Corredor'));
    await user.click(within(screen.getByRole('toolbar', { name: 'Ferramentas dos ambientes' })).getByRole('button', { name: 'Unidade' }));
    expect(screen.getByRole('button', { name: 'Atribuir à unidade 101' })).toHaveTextContent('101 · Torre A');
    const seletor = screen.getByLabelText('Unidade do ambiente Corredor');
    expect([...(seletor as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Área comum / sem unidade', '101 · Torre A', '201 · Torre B']);
  });

  it('o corredor que encosta nas duas torres, sem escolha, aparece sem torre nos detalhes', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('row', { name: /Ver detalhes de Corredor/ }));
    // Na gaveta de detalhes (o título diz a torre) — não o texto da coluna, que agora é seletor.
    expect(await within(await screen.findByRole('dialog')).findByText(/· Sem torre/)).toBeInTheDocument();
  });

  it('Editar em lote › Torre: escolher a Torre B para o corredor grava só a torre que muda', async () => {
    const user = userEvent.setup();
    const { onEscolher, props, corredorEtiqueta } = montar();
    await user.click(screen.getByLabelText('Selecionar Corredor'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Torre', { selector: 'select' }), 'B');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(props.onRunBatch).not.toHaveBeenCalled();
    expect(onEscolher).toHaveBeenCalledTimes(1);
    const mudancas = (onEscolher.mock.calls[0] as unknown as [Map<string, Set<string>>])[0];
    expect([...mudancas.keys()]).toEqual(['B']);
    expect([...mudancas.get('B')!]).toEqual([corredorEtiqueta]);
  });

  it('pavimento de uma torre só (17/12/2026): a área comum da OUTRA torre se escolhe aqui; tirar a escolha = "Torre B (do pavimento)"', async () => {
    const user = userEvent.setup();
    const { onEscolher, corredorEtiqueta, props } = montar({ soDaB: true });
    const [salaA, corredor] = props.linhas.map((l) => l.id);
    // Sem escolha, o corredor é do pavimento; a Sala A, da unidade (Torre A).
    expect(screen.getByTestId(`torre-${corredor}`)).toHaveDisplayValue('Torre B (do pavimento)');
    expect(screen.getByTestId(`torre-${corredor}`)).toHaveAttribute('title', 'Torre B (pelo pavimento)');
    expect(screen.getByTestId(`torre-${salaA}`)).toHaveTextContent('Torre A');
    await user.click(screen.getByLabelText('Selecionar Corredor'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    const campo = screen.getByLabelText('Torre', { selector: 'select' });
    expect(campo).toBeEnabled();
    expect([...(campo as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Não alterar', 'Torre B (do pavimento)', 'Torre A', 'Torre B']);
    await user.selectOptions(campo, 'A');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    const mudancas = (onEscolher.mock.calls[0] as unknown as [Map<string, Set<string>>])[0];
    expect([...mudancas.get('A')!]).toEqual([corredorEtiqueta]);
  });

  it('escolhida, o corredor passa a ser da torre (e "Sem torre" a tira)', async () => {
    const user = userEvent.setup();
    const { onEscolher } = montar({ corredorNaB: true });
    await user.click(screen.getByRole('row', { name: /Ver detalhes de Corredor/ }));
    expect(await screen.findByText(/Torre B \(escolhida\)/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByLabelText('Selecionar Corredor'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Torre', { selector: 'select' }), 'Sem torre');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    const mudancas = (onEscolher.mock.calls[0] as unknown as [Map<string, Set<string>>])[0];
    expect([...mudancas.get('B')!]).toEqual([]);
  });

  it('a coluna Torre do ambiente sem unidade é um seletor, como Uso e Unidade (pedido 17/12/2026: "na coluna Torre continuo sem poder alterar")', async () => {
    const user = userEvent.setup();
    const { onEscolher, props, corredorEtiqueta } = montar();
    const campo = screen.getByLabelText('Torre do ambiente Corredor') as HTMLSelectElement;
    expect([...campo.options].map((o) => o.text)).toEqual(['Sem torre', 'Torre A', 'Torre B']);
    await user.selectOptions(campo, 'A');
    expect(props.onRunBatch).not.toHaveBeenCalled();
    const mudancas = (onEscolher.mock.calls[0] as unknown as [Map<string, Set<string>>])[0];
    expect([...mudancas.keys()]).toEqual(['A']);
    expect([...mudancas.get('A')!]).toEqual([corredorEtiqueta]);
  });

  it('a coluna Torre: escolhida aparece selecionada; ambiente de unidade fica só texto (a torre vem da unidade)', () => {
    const { props } = montar({ corredorNaB: true });
    expect(screen.getByLabelText('Torre do ambiente Corredor')).toHaveDisplayValue('Torre B');
    expect(screen.queryByLabelText('Torre do ambiente Sala A')).not.toBeInTheDocument();
    expect(screen.getByTestId(`torre-${props.linhas[0].id}`)).toHaveAttribute('title', expect.stringContaining('vem da unidade'));
  });

  it('a coluna Torre num ambiente SEM nome: a escolha dá a ele o nome que a tela mostra e grava a torre nessa etiqueta', async () => {
    const user = userEvent.setup();
    const { onEscolher, props, remontar } = montar({ corredorSemNome: true });
    let depois: BlueprintModel = props.model;
    (props.onRunBatch as ReturnType<typeof vi.fn>).mockImplementation((cs: Command[]) => {
      const r = applyBatch(props.model, cs);
      depois = r.model;
      return r.diff.created;
    });
    await user.selectOptions(screen.getByLabelText('Torre do ambiente Ambiente 2'), 'A');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'NameSpace', spaceId: props.linhas[1].id, name: 'Ambiente 2' }]);
    expect(onEscolher).not.toHaveBeenCalled();
    await act(async () => remontar(depois));
    const uid = depois.labels.find((l) => l.name === 'Ambiente 2')!.uid;
    const mudancas = (onEscolher.mock.calls[0] as unknown as [Map<string, Set<string>>])[0];
    expect([...mudancas.get('A')!]).toEqual([uid]);
  });

  it('ambiente de unidade: a Torre fica desligada dizendo por quê', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByLabelText('Selecionar Sala A'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    expect(screen.getByLabelText('Torre', { selector: 'select' })).toBeDisabled();
    expect(screen.getByText(/A torre de ambiente de unidade vem da unidade/)).toBeInTheDocument();
  });

  it('pôr o corredor numa unidade no mesmo lote desliga a Torre', async () => {
    const user = userEvent.setup();
    const { props } = montar();
    await user.click(screen.getByLabelText('Selecionar Corredor'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Unidade', { selector: 'select' }), props.unidades[0].id);
    expect(screen.getByLabelText('Torre', { selector: 'select' })).toBeDisabled();
    expect(screen.getByText(/Com unidade, a torre vem da unidade/)).toBeInTheDocument();
  });

  it('leitor: a Torre fica desligada com o motivo', async () => {
    const user = userEvent.setup();
    montar({ torres: { bloqueio: 'Você é leitor deste estudo: pode ver tudo, mas não alterar.' } });
    await user.click(screen.getByLabelText('Selecionar Corredor'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    expect(screen.getByLabelText('Torre', { selector: 'select' })).toBeDisabled();
    expect(screen.getByText(/Você é leitor deste estudo/)).toBeInTheDocument();
    // Na coluna, o leitor vê a torre em texto, com o motivo no título.
    expect(screen.queryByLabelText('Torre do ambiente Corredor')).not.toBeInTheDocument();
  });

  it('sem Empreendimento de torres: a tela não fala de torre', async () => {
    const user = userEvent.setup();
    montar({ torres: null });
    expect(screen.queryByText(/· Torre A/)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Torre/ })).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Selecionar Corredor'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    expect(screen.queryByLabelText('Torre', { selector: 'select' })).not.toBeInTheDocument();
  });
});
