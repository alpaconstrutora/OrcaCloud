// @vitest-environment jsdom
/**
 * TELA AMBIENTES (05/12/2026, plano `docs/planos/2026-12-05-tela-de-ambientes.md`): *"Tem mais de 100
 * ambientes em uma painel lateral estreito. Ficou muito confuso e de dificil navegação"* → *"tela
 * inteira"* → *"inclua o duplo clique para abrir a tela de ambientes com ele selecionado"*.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '../../components/ui/confirm';
import TelaAmbientes, { type PropsDaTelaAmbientes } from '../../components/blueprint/TelaAmbientes';
import { applyBatch, applyCommand, emptyModel, point, pointInPolygon, type BlueprintModel, type Command } from '../../utils/blueprintKernel';
import { COR_MARCADO, COR_SOB_O_MOUSE, type LinhaDoAmbiente } from '../../utils/blueprintAmbientesEmLote';
import { catalogoDeUsos, PALETA_DE_USOS, type UsoDaOrganizacao } from '../../utils/blueprintUsosDaOrganizacao';
import type { UsosDoAmbiente } from '../../hooks/useUsosDoAmbiente';
import type { EmpreendimentoDaTela } from '../../components/blueprint/TrazerUnidadesDoEmpreendimento';
import type { EmpreendimentoTower, EmpreendimentoUnit } from '../../types/empreendimento';
import { andarComDoisAptos } from '../fixtures/andarComDoisAptos';

const permissao = vi.hoisted(() => ({ motivo: null as string | null }));
vi.mock('../../hooks/useCatalogoDaFerramenta', () => ({ useMotivoSemEditarCatalogo: () => permissao.motivo }));

/** O catálogo sem banco: as linhas dadas, `salvar`/`excluir` espiões. */
function usosFalsos(linhas: UsoDaOrganizacao[] = []): UsosDoAmbiente & { salvar: ReturnType<typeof vi.fn>; excluir: ReturnType<typeof vi.fn> } {
  return {
    catalogo: catalogoDeUsos(linhas),
    carregando: false,
    erro: null,
    aviso: null,
    dispensarAviso: vi.fn(),
    salvar: vi.fn(async (u) => ({ id: u.id ?? 'novo', ordem: 0, ...u })),
    excluir: vi.fn(async () => undefined),
  };
}
const HOME: UsoDaOrganizacao = { id: 'u1', base: 'ESCRITORIO', rotulo: 'Home office', cor: '#fde68a', padrao: false, oculto: false, ordem: 0 };

/**
 * A planta da tela é o `BlueprintCanvas` (canvas 2D, sem pixels no jsdom): aqui ele é trocado por um falso que
 * guarda as props — cores, navegação e o clique no cômodo. O clique no canvas DE VERDADE está no teste do editor.
 */
type PropsDoCanvas = {
  tool: string;
  levelId: string | null;
  selectedIds: string[];
  componentes?: unknown[];
  coresDosAmbientes?: Map<string, string>;
  navegacao?: { seq: number; acao: string; em?: { x: number; y: number }; caixa?: { minX: number; minY: number; maxX: number; maxY: number } } | null;
  onClicarAmbiente?: (id: string) => void;
  onAddLimite?: (a: { x: number; y: number }, b: { x: number; y: number }, kind: string) => void;
  onAddPoligono?: (eixos: { a: { x: number; y: number }; b: { x: number; y: number } }[]) => void;
  onContornoDesenhado?: (anel: { x: number; y: number }[]) => void;
  onContornoRecusado?: (motivo: string) => void;
  espessuraMm?: number;
  rotulosDeAmbiente?: { spaceId: string; linhas: string[] }[];
  dica?: string;
  onSelecionar?: (ids: string[]) => void;
  onDelete?: () => void;
  onMoveBoundaryVertex?: (boundaryId: string, end: 'a' | 'b', to: { x: number; y: number }) => void;
  onMoverSelecao?: (wallIds: string[], boundaryIds: string[], structuralIds: string[], aguaIds: string[], delta: { x: number; y: number }) => void;
  ortogonal?: boolean;
  encaixesAtivos?: ReadonlySet<string>;
  aberturasEmDestaque?: ReadonlySet<string>;
};
const canvas = vi.hoisted(() => ({ props: null as null | PropsDoCanvas }));
vi.mock('../../components/blueprint/BlueprintCanvas', () => ({
  default: (p: PropsDoCanvas) => {
    canvas.props = p;
    return null;
  },
}));

function cena(): { m: BlueprintModel; sala: string; coz: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
  const [a, b] = [...m.spaces].sort((p, q) => Math.min(...p.ring.map((r) => r.x)) - Math.min(...q.ring.map((r) => r.x))).map((s) => s.id);
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: a, name: 'Sala' },
    { type: 'NameSpace', spaceId: b, name: 'Cozinha' },
  ]).model;
  return { m, sala: m.spaces.find((s) => s.name === 'Sala')!.id, coz: m.spaces.find((s) => s.name === 'Cozinha')!.id };
}

function montar(over: Partial<PropsDaTelaAmbientes> = {}) {
  const { m, sala, coz } = cena();
  const linhas: LinhaDoAmbiente[] = [
    { id: sala, nome: 'Sala', rotulo: 'Sala', etiquetaId: 'lbl_s', unidadeId: 'u101', uso: 'SALA', tipoDeAmbiente: null, areaM2: 11.4, perimetroM: 13.6 },
    { id: coz, nome: 'Cozinha', rotulo: 'Cozinha', etiquetaId: 'lbl_c', unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 11.4, perimetroM: 13.6 },
    { id: 'shaft', nome: '', rotulo: 'Ambiente 3', etiquetaId: null, unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 0.5, perimetroM: 2.8 },
  ];
  const props: PropsDaTelaAmbientes = {
    model: m,
    levelId: m.levels[0].id,
    linhas,
    unidades: [{ id: 'u101', rotulo: '101' }],
    pavimentos: [
      { id: m.levels[0].id, nome: 'Tipo' },
      { id: 'lvl_2', nome: 'Cobertura' },
    ],
    onTrocarPavimento: vi.fn(),
    onRun: vi.fn(),
    onRunBatch: vi.fn(() => ['u9']),
    foco: null,
    detalhes: (l) => <p>detalhes de {l.rotulo}</p>,
    erro: null,
    usos: usosFalsos(),
    ...over,
  };
  const r = render(
    <ConfirmProvider>
      <TelaAmbientes {...props} />
    </ConfirmProvider>,
  );
  const rerender = () =>
    r.rerender(
      <ConfirmProvider>
        <TelaAmbientes {...props} />
      </ConfirmProvider>,
    );
  return { ...r, rerender, props, sala, coz };
}

/** Os menus Uso ▾ e Unidade ▾ do ribbon (15/12/2026: as fileiras de botões viraram menus — o mesmo gesto). */
const menuDoRibbon = (nome: 'Uso' | 'Unidade') => within(screen.getByRole('toolbar', { name: 'Ferramentas dos ambientes' })).getByRole('button', { name: nome });
async function noMenu(user: ReturnType<typeof userEvent.setup>, nome: 'Uso' | 'Unidade', item: string) {
  await user.click(menuDoRibbon(nome));
  await user.click(screen.getByRole('button', { name: item }));
}

describe('TelaAmbientes', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  // Pedido de 08/12/2026: "a trava de 90 graus nao esta funcionando na tela de ambiente?" — a tela não recebia a trava
  // do editor (F8 / "Trava 90°", ligada por padrão): o desenho ficava sempre solto, e só o Shift travava.
  it('⚠️ a planta da tela usa a MESMA trava 90° e o mesmo ímã do editor; o botão aparece ao desenhar', async () => {
    const user = userEvent.setup();
    const onAlternarOrtogonal = vi.fn();
    const encaixesAtivos = new Set(['EXTREMIDADE', 'INTERSECAO']);
    montar({ ortogonal: true, onAlternarOrtogonal, encaixesAtivos });
    expect(canvas.props?.ortogonal).toBe(true);
    expect(canvas.props?.encaixesAtivos).toBe(encaixesAtivos);
    expect(screen.queryByRole('button', { name: /Trava 90°/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
    const trava = screen.getByRole('button', { name: /Trava 90°/ });
    expect(trava).toHaveAttribute('aria-pressed', 'true');
    await user.click(trava);
    expect(onAlternarOrtogonal).toHaveBeenCalledTimes(1);
  });

  // Pedido de 07/12/2026: "a totalização da área leva em conta apenas a área útil [...] crie mais um somatório chamado área total
  // levando em conta as áreas das paredes e soleiras também". Total = contorno do pavimento pela face EXTERNA das paredes
  // (8000×3000 de eixo + 75 de cada lado = 8150×3150 = 25,67 m²) — a mesma área construída do painel lateral.
  // Pedido de 07/12/2026 (print das linhas das unidades): "Os ambientes ainda continua mostrando somente a somatória sem paredes
  // e soleiras?" — a linha da unidade mostra também a privativa (eixo + paredes de fachada e de área comum inteiras), e a da
  // área comum o resto do pavimento. Sala 4000×3000 de eixo + 75 nos 3 lados de fora + 75 na parede da cozinha (sem unidade =
  // área comum, entra inteira) = 12 + 0,825 + 0,225 = 13,05 m²; a cozinha fica com 25,67 − 13,05 = 12,62 m².
  it('a linha de cada unidade e a da área comum mostram também a área total, com paredes e soleiras', () => {
    const { m, sala, coz } = cena();
    let x = applyCommand(m, { type: 'AddUnidade', numero: '101' }).model;
    const u = x.unidades[0].id;
    x = applyCommand(x, { type: 'SetUnidadeDoAmbiente', spaceId: sala, unidadeId: u }).model;
    const linha = (id: string, nome: string, unidadeId: string | null): LinhaDoAmbiente => ({ id, nome, rotulo: nome, etiquetaId: null, unidadeId, uso: null, tipoDeAmbiente: null, areaM2: 11.4, perimetroM: 13.6 });
    montar({ model: x, linhas: [linha(sala, 'Sala', u), linha(coz, 'Cozinha', null)], unidades: [{ id: u, rotulo: '101' }] });
    const cabecalho = (rotulo: string) => screen.getByText(rotulo, { selector: 'span.font-semibold' }).parentElement!;
    expect(cabecalho('101').textContent).toContain('11,40 m² úteis');
    expect(cabecalho('101').textContent).toContain('13,05 m² total');
    expect(cabecalho('Área comum / sem unidade').textContent).toContain('12,62 m² total');
    expect(within(cabecalho('101')).getByText('13,05 m² total').getAttribute('title')).toMatch(/paredes e soleiras/);
  });

  it('o cabeçalho mostra, além das úteis, a área total com paredes e soleiras', () => {
    montar();
    const resumo = screen.getByText('úteis').parentElement!;
    expect(resumo.textContent).toContain('23,30 m² úteis');
    expect(resumo.textContent).toContain('25,67 m² total');
    expect(screen.getByText('total').getAttribute('title')).toMatch(/paredes e soleiras/);
  });

  // Pedido de 07/12/2026: "somatório de quantidade de ambientes e somatório de área na linha das unidades".
  it('a linha de cada unidade mostra quantos ambientes e a soma da área', () => {
    montar();
    const cabecalho = (rotulo: string) => screen.getByText(rotulo, { selector: 'span.font-semibold' }).parentElement!;
    const pedacos = (rotulo: string) => [...cabecalho(rotulo).children].map((c) => c.textContent);
    expect(pedacos('101')).toEqual(expect.arrayContaining(['1 ambiente', '11,40 m² úteis']));
    expect(pedacos('Área comum / sem unidade')).toEqual(expect.arrayContaining(['2 ambientes', '11,90 m² úteis']));
  });

  // Pedido de 07/12/2026: "recolher à esquerda a tela da planta e expandir o painel com a lista".
  it('recolher a planta: a lista ocupa a largura toda, a escolha fica guardada e Mostrar devolve', async () => {
    const user = userEvent.setup();
    const r = montar();
    await user.click(screen.getByRole('button', { name: 'Recolher a planta' }));
    expect(screen.getByTestId('planta-dos-ambientes')).toHaveClass('hidden');
    expect(screen.getByTestId('coluna-da-lista').style.width).toBe('');
    expect(screen.getByTestId('coluna-da-lista')).toHaveClass('flex-1');
    expect(screen.queryByRole('separator', { name: /Largura da lista/ })).toBeNull();
    r.unmount();
    montar();
    expect(screen.getByTestId('planta-dos-ambientes')).toHaveClass('hidden');
    await user.click(screen.getByRole('button', { name: 'Mostrar a planta' }));
    expect(screen.getByTestId('planta-dos-ambientes')).not.toHaveClass('hidden');
    expect(screen.getByTestId('coluna-da-lista').style.width).not.toBe('');
  });

  it('durante a divisão pelas portas não dá para recolher a planta (é nela que se marca), e o botão diz por quê', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    const recolher = screen.getByRole('button', { name: 'Recolher a planta' });
    expect(recolher).toBeDisabled();
    expect(recolher.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/área comum na planta/));
  });

  it('abrir a divisão pelas portas com a planta recolhida mostra a planta (é nela que se marca)', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('button', { name: 'Recolher a planta' }));
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    expect(screen.getByTestId('planta-dos-ambientes')).not.toHaveClass('hidden');
  });

  it('abre agrupada por unidade: "101" e "Área comum / sem unidade"', () => {
    montar();
    expect(screen.getByTitle('101')).toBeInTheDocument();
    expect(screen.getByTitle('Área comum / sem unidade')).toBeInTheDocument();
  });

  it('filtro Situação › Pequenos mostra só o de 0,5 m²', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('button', { name: /Situação/ }));
    await user.click(screen.getByRole('menuitemradio', { name: /Pequenos/ }));
    expect(screen.getByLabelText('Selecionar Ambiente 3')).toBeInTheDocument();
    expect(screen.queryByLabelText('Selecionar Sala')).not.toBeInTheDocument();
  });

  it('marcar dois e atribuir à 101 em lote = um runBatch com dois SetUnidadeDoAmbiente', async () => {
    const user = userEvent.setup();
    const { props, coz } = montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByLabelText('Selecionar Ambiente 3'));
    expect(screen.getByText(/2 selecionados/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Unidade', { selector: 'select' }), 'u101');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(props.onRunBatch).toHaveBeenCalledTimes(1);
    expect(props.onRunBatch).toHaveBeenCalledWith([
      { type: 'SetUnidadeDoAmbiente', spaceId: coz, unidadeId: 'u101', nome: 'Cozinha' },
      { type: 'SetUnidadeDoAmbiente', spaceId: 'shaft', unidadeId: 'u101', nome: 'Ambiente 3' },
    ]);
  });

  it('nova unidade no lote: cria a 305 e atribui com o id criado', async () => {
    const user = userEvent.setup();
    const { props, coz } = montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Unidade', { selector: 'select' }), '__nova__');
    await user.type(screen.getByLabelText('Número da nova unidade'), '305');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(props.onRunBatch).toHaveBeenNthCalledWith(1, [{ type: 'AddUnidade', numero: '305' }]);
    expect(props.onRunBatch).toHaveBeenNthCalledWith(2, [{ type: 'SetUnidadeDoAmbiente', spaceId: coz, unidadeId: 'u9', nome: 'Cozinha' }]);
  });

  it('Aplicar desligado diz o motivo quando nada vai mudar', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    const aplicar = screen.getByRole('button', { name: 'Aplicar' });
    expect(aplicar).toBeDisabled();
    expect(aplicar.closest('[title]')).toHaveAttribute('title', 'Escolha a unidade, o uso ou o piso para aplicar');
  });

  it('erro do kernel no lote aparece acima da tabela e a gaveta continua aberta', async () => {
    const user = userEvent.setup();
    montar({
      onRunBatch: vi.fn(() => {
        throw new Error('travado por outro usuário');
      }),
    });
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Uso', { selector: 'select' }), 'COZINHA');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('travado por outro usuário');
    expect(screen.getByRole('button', { name: 'Aplicar' })).toBeInTheDocument();
  });

  it('nova unidade que não volta criada: erro, gaveta aberta e nada mais é gravado', async () => {
    const user = userEvent.setup();
    const { props } = montar({ onRunBatch: vi.fn(() => []) });
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Unidade', { selector: 'select' }), '__nova__');
    await user.type(screen.getByLabelText('Número da nova unidade'), '305');
    await user.selectOptions(screen.getByLabelText('Uso', { selector: 'select' }), 'COZINHA');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(props.onRunBatch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(/unidade 305 não foi criada/i);
    expect(screen.getByRole('button', { name: 'Aplicar' })).toBeInTheDocument();
  });

  it('unidade criada mas a atribuição recusada: avisa, a gaveta passa a usar a criada e reaplicar não cria outra', async () => {
    const user = userEvent.setup();
    let chamada = 0;
    const onRunBatch = vi.fn((cs: Command[]) => {
      chamada++;
      if (chamada === 1) return ['u9'];
      if (chamada === 2) throw new Error('travado por outro usuário');
      return [];
    });
    const { coz } = montar({ onRunBatch: onRunBatch as unknown as PropsDaTelaAmbientes['onRunBatch'] });
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    await user.selectOptions(screen.getByLabelText('Unidade', { selector: 'select' }), '__nova__');
    await user.type(screen.getByLabelText('Número da nova unidade'), '305');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Unidade 305 criada.*não foram atribuídos.*travado por outro usuário/);
    expect(screen.queryByLabelText('Número da nova unidade')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onRunBatch).toHaveBeenCalledTimes(3);
    expect(onRunBatch).toHaveBeenLastCalledWith([{ type: 'SetUnidadeDoAmbiente', spaceId: coz, unidadeId: 'u9', nome: 'Cozinha' }]);
  });

  it('menu de uso: desligado sem marcação, com o motivo; o contador diz quantos faltam', () => {
    montar();
    const b = menuDoRibbon('Uso');
    expect(b).toBeDisabled();
    expect(b.closest('[title]')).toHaveAttribute('title', 'Marque um ou mais ambientes na planta ou na lista');
    expect(screen.getByText('1 de 3 classificados')).toBeInTheDocument();
  });

  it('classificar pelo botão: um runBatch e o próximo a classificar fica marcado e centralizado', async () => {
    const user = userEvent.setup();
    const { props } = montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await noMenu(user, 'Uso', 'Classificar como Cozinha');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: 'lbl_c', uso: 'COZINHA' }]);
    // Ordem: 101 (Sala) → sem unidade (Ambiente 3, Cozinha). Depois da Cozinha volta ao começo: Ambiente 3.
    expect(screen.getByLabelText('Selecionar Ambiente 3')).toBeChecked();
    expect(screen.getByLabelText('Selecionar Cozinha')).not.toBeChecked();
    expect(canvas.props?.navegacao?.acao).toBe('CENTRALIZAR');
  });

  it('uso recusado pelo botão: a marcação fica e o erro aparece', async () => {
    const user = userEvent.setup();
    montar({
      onRunBatch: vi.fn(() => {
        throw new Error('travado por outro usuário');
      }),
    });
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await noMenu(user, 'Uso', 'Classificar como Cozinha');
    expect(screen.getByRole('alert')).toHaveTextContent('travado por outro usuário');
    expect(screen.getByLabelText('Selecionar Cozinha')).toBeChecked();
  });

  it('classificou o último: desmarca e avisa que o pavimento está todo classificado', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByLabelText('Selecionar Ambiente 3'));
    await noMenu(user, 'Uso', 'Classificar como Outro');
    expect(screen.getByRole('status')).toHaveTextContent('Todos os ambientes deste pavimento estão classificados');
    expect(screen.getByLabelText('Selecionar Cozinha')).not.toBeChecked();
    expect(screen.getByLabelText('Selecionar Ambiente 3')).not.toBeChecked();
  });

  it('uso na linha = um runBatch com o comando daquele ambiente', async () => {
    const user = userEvent.setup();
    const { props } = montar();
    await user.selectOptions(screen.getByLabelText('Uso do ambiente Cozinha'), 'COZINHA');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: 'lbl_c', uso: 'COZINHA' }]);
  });

  it('renomear na linha grava NameSpace', async () => {
    const user = userEvent.setup();
    const { props, sala } = montar();
    await user.click(screen.getByRole('button', { name: 'Renomear Sala' }));
    const campo = screen.getByLabelText('Nome do ambiente Sala');
    await user.clear(campo);
    await user.type(campo, 'Estar{Enter}');
    expect(props.onRun).toHaveBeenCalledWith({ type: 'NameSpace', spaceId: sala, name: 'Estar' });
  });

  it('renomear para vazio não grava: a etiqueta guarda o uso e a unidade', async () => {
    const user = userEvent.setup();
    const { props } = montar();
    await user.click(screen.getByRole('button', { name: 'Renomear Sala' }));
    const campo = screen.getByLabelText('Nome do ambiente Sala');
    await user.clear(campo);
    await user.type(campo, '   {Enter}');
    expect(props.onRun).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Renomear Sala' })).toBeInTheDocument();
  });

  it('sem foco, a busca guardada vale (esconde o que não casa)', () => {
    localStorage.setItem('blueprint:tela-ambientes:busca', JSON.stringify('xyz'));
    montar();
    expect(screen.queryByLabelText('Selecionar Cozinha')).not.toBeInTheDocument();
  });

  it('foco (duplo clique): busca e filtro guardados limpos, caixa marcada, linha rolada até a vista', () => {
    localStorage.setItem('blueprint:tela-ambientes:busca', JSON.stringify('xyz'));
    localStorage.setItem('blueprint:tela-ambientes:filtro', JSON.stringify('PEQUENOS'));
    const { coz } = cena();
    montar({ foco: { seq: 1, ids: [coz] } });
    expect(screen.getByLabelText('Selecionar Cozinha')).toBeChecked();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    // O duplo clique enquadra o cômodo COM a vizinhança (a Cozinha vai de x 4000 a 8000).
    const nav = canvas.props?.navegacao;
    expect(nav?.acao).toBe('ENQUADRAR');
    expect(nav?.caixa?.minX).toBeLessThan(4000);
    expect(nav?.caixa?.maxX).toBeGreaterThan(8000);
  });

  it('a planta abre enquadrada no pavimento e reenquadra ao trocar de pavimento', async () => {
    const user = userEvent.setup();
    montar();
    expect(canvas.props?.navegacao?.acao).toBe('ENQUADRAR');
    expect(canvas.props?.navegacao?.caixa).toBeUndefined();
    const seq = canvas.props!.navegacao!.seq;
    await user.selectOptions(screen.getByLabelText('Pavimento'), 'lvl_2');
    expect(canvas.props?.navegacao?.acao).toBe('ENQUADRAR');
    expect(canvas.props!.navegacao!.seq).toBeGreaterThan(seq);
  });

  it('Desfazer e Refazer na linha de botões (16/12/2026: "faltam botões como desfazer e refazer")', async () => {
    const user = userEvent.setup();
    const desfazer = vi.fn();
    const refazer = vi.fn();
    montar({ historico: { onDesfazer: desfazer, onRefazer: refazer, podeDesfazer: true, podeRefazer: false, bloqueio: null } });
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(desfazer).toHaveBeenCalledTimes(1);
    const r = screen.getByRole('button', { name: 'Refazer' });
    expect(r).toBeDisabled();
    expect(r.closest('[title]')).toHaveAttribute('title', 'Nada a refazer');
  });

  it('Desfazer desligado diz por quê: nada a desfazer, ou outra pessoa no ramo', () => {
    const base = { onDesfazer: vi.fn(), onRefazer: vi.fn(), podeDesfazer: false, podeRefazer: false };
    const { unmount } = montar({ historico: { ...base, bloqueio: null } });
    expect(screen.getByRole('button', { name: 'Desfazer' }).closest('[title]')).toHaveAttribute('title', 'Nada a desfazer');
    unmount();
    montar({ historico: { ...base, podeDesfazer: true, bloqueio: 'Desligado enquanto há outra pessoa neste ramo' } });
    const d = screen.getByRole('button', { name: 'Desfazer' });
    expect(d).toBeDisabled();
    expect(d.closest('[title]')).toHaveAttribute('title', 'Desligado enquanto há outra pessoa neste ramo');
  });

  it('a planta recebe as camadas do editor (móveis, louças, desenho de fundo)', () => {
    const componentes = [{ id: 'cmp_1' }];
    montar({ camadas: { componentes } as unknown as PropsDaTelaAmbientes['camadas'] });
    expect(canvas.props?.componentes).toBe(componentes);
  });

  it('a planta esconde e atenua o que as camadas da planta escondem e atenuam (16/12/2026: "Louças e bancadas")', () => {
    const ocultos = new Set(['cmp_loucas']);
    const atenuados = new Set(['cmp_fundo']);
    montar({ camadas: { ocultos, atenuados, terrenoEmMeioTom: true } as unknown as PropsDaTelaAmbientes['camadas'] });
    const p = canvas.props as unknown as { ocultos?: ReadonlySet<string>; atenuados?: ReadonlySet<string>; terrenoEmMeioTom?: boolean };
    expect(p.ocultos).toBe(ocultos);
    expect(p.atenuados).toBe(atenuados);
    expect(p.terrenoEmMeioTom).toBe(true);
  });

  it('a seleção vazia do canvas é a MESMA a cada render (um [] novo redesenharia a planta sem parar)', () => {
    const { rerender } = montar();
    const antes = canvas.props!.selectedIds;
    rerender();
    expect(canvas.props!.selectedIds).toBe(antes);
  });

  it('a tabela mostra as linhas na ordem em que o próximo anda: unidade, sem unidade por último, nome natural', () => {
    montar();
    const nomes = screen.getAllByRole('checkbox', { name: /^Selecionar (?!todas)/i }).map((c) => c.getAttribute('aria-label'));
    expect(nomes).toEqual(['Selecionar Sala', 'Selecionar Ambiente 3', 'Selecionar Cozinha']);
  });

  it('com busca, classificar o último à vista avisa que faltam outros fora da busca', async () => {
    const user = userEvent.setup();
    localStorage.setItem('blueprint:tela-ambientes:busca', JSON.stringify('cozinha'));
    montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await noMenu(user, 'Uso', 'Classificar como Cozinha');
    expect(screen.getByRole('status')).toHaveTextContent('Todos os ambientes à vista estão classificados — falta 1 fora da busca e do filtro.');
  });

  it('planta grande: o canvas mostra o pavimento com a ferramenta Ambiente; clicar no cômodo marca e desmarca a linha', () => {
    const { props, sala } = montar();
    expect(canvas.props?.tool).toBe('ambiente');
    expect(canvas.props?.levelId).toBe(props.levelId);
    act(() => canvas.props!.onClicarAmbiente!(sala));
    expect(screen.getByLabelText('Selecionar Sala')).toBeChecked();
    expect(canvas.props?.coresDosAmbientes?.get(sala)).toBe(COR_MARCADO);
    const seq = canvas.props?.navegacao?.seq ?? 0;
    act(() => canvas.props!.onClicarAmbiente!(sala));
    expect(screen.getByLabelText('Selecionar Sala')).not.toBeChecked();
    // Quem clicou na planta já está olhando para o cômodo: a vista não se mexe.
    expect(canvas.props?.navegacao?.seq ?? 0).toBe(seq);
  });

  it('passar o mouse na linha acende o cômodo na planta; sair da lista apaga', () => {
    const { coz } = montar();
    fireEvent.mouseOver(screen.getByRole('button', { name: 'Renomear Cozinha' }));
    expect(canvas.props?.coresDosAmbientes?.get(coz)).toBe(COR_SOB_O_MOUSE);
    fireEvent.mouseLeave(screen.getByTestId('lista-dos-ambientes'));
    expect(canvas.props?.coresDosAmbientes?.get(coz)).not.toBe(COR_SOB_O_MOUSE);
  });

  it('marcar pela caixa da lista centraliza o cômodo na planta', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    const nav = canvas.props?.navegacao;
    expect(nav?.acao).toBe('CENTRALIZAR');
    // A Cozinha é a sala da direita (x de 4000 a 8000 mm).
    expect(nav?.em?.x).toBeGreaterThan(4000);
    expect(nav?.em?.x).toBeLessThan(8000);
  });

  it('a gaveta de detalhes mostra o perímetro (saiu da tabela)', async () => {
    const user = userEvent.setup();
    montar();
    expect(screen.queryByRole('columnheader', { name: /Perímetro/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('row', { name: /Ver detalhes de Cozinha/ }));
    expect(screen.getByRole('dialog', { name: 'Cozinha' })).toHaveTextContent('perímetro 13,60 m');
  });

  it('clicar na linha abre a gaveta de detalhes', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('row', { name: /Ver detalhes de Cozinha/ }));
    expect(screen.getByText('detalhes de Cozinha')).toBeInTheDocument();
  });

  it('trocar de pavimento avisa o editor e limpa a seleção', async () => {
    const user = userEvent.setup();
    const { props } = montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    expect(screen.getByText(/1 selecionado/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Pavimento'), 'lvl_2');
    expect(props.onTrocarPavimento).toHaveBeenCalledWith('lvl_2');
    expect(screen.queryByText(/1 selecionado/)).not.toBeInTheDocument();
  });

  it('a célula de unidade não abre a gaveta ao ser usada', async () => {
    const user = userEvent.setup();
    const { props, coz } = montar();
    const sel = screen.getByLabelText('Unidade do ambiente Cozinha');
    await user.selectOptions(sel, 'u101');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetUnidadeDoAmbiente', spaceId: coz, unidadeId: 'u101', nome: 'Cozinha' }]);
    expect(screen.queryByText('detalhes de Cozinha')).not.toBeInTheDocument();
  });
});

describe('TelaAmbientes · uso na planta, lista ajustável e barra dos marcados (06/12/2026)', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  const linhasDe = (id: string) => canvas.props?.rotulosDeAmbiente?.find((r) => r.spaceId === id)?.linhas;

  it('a planta escreve o USO (ou "a classificar"); o nome original fica de fora por padrão', () => {
    const { coz, props } = montar({ nomeOriginal: false });
    const sala = props.linhas[0];
    expect(linhasDe(sala.id)).toEqual(['Sala']);
    expect(linhasDe(coz)).toEqual(['a classificar']);
    expect(linhasDe('shaft')).toEqual(['a classificar']);
  });

  it('com "Nome original do ambiente" ligado, o nome vem abaixo do uso', () => {
    const { coz } = montar({ nomeOriginal: true });
    expect(linhasDe(coz)).toEqual(['a classificar', 'Cozinha']);
    expect(linhasDe('shaft')).toEqual(['a classificar', 'Ambiente 3']);
  });

  it('o menu Exibir da tela liga e desliga o nome original', async () => {
    const user = userEvent.setup();
    const onAlternarNomeOriginal = vi.fn();
    montar({ nomeOriginal: false, onAlternarNomeOriginal });
    await user.click(screen.getByRole('button', { name: /Exibir/ }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Nome original do ambiente/ }));
    expect(onAlternarNomeOriginal).toHaveBeenCalledTimes(1);
  });

  // 15/12/2026, regra "nada de dica fixa": parada, a planta não tem rodapé (nem a dica de parede, nem a de marcar).
  // A dica só aparece com uma ferramenta ligada (Dividir, Criar…), enquanto ela vale.
  it('parada, a planta não tem rodapé de dica; com uma ferramenta ligada, a dica dela aparece', async () => {
    const user = userEvent.setup();
    montar({ onAddSeparador: vi.fn() });
    expect(canvas.props?.dica).toBe('');
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    expect(canvas.props?.dica).toMatch(/Clique as duas pontas/);
  });

  it('a barra dos marcados fica no fluxo, acima da lista — nada fixo por cima da planta', async () => {
    const user = userEvent.setup();
    const { container } = montar();
    await user.click(screen.getByLabelText('Selecionar Sala'));
    const barra = screen.getByText(/1 selecionado/).closest('[data-testid="marcados"]');
    expect(barra).not.toBeNull();
    expect(screen.getByTestId('coluna-da-lista').contains(barra)).toBe(true);
    // A barra antiga era `fixed bottom-6` no meio da janela, por cima da planta e do fim da lista.
    expect(container.querySelector('.fixed.bottom-6')).toBeNull();
    expect(screen.getByRole('button', { name: 'Editar em lote' })).toBeInTheDocument();
  });

  it('a largura da lista se ajusta pelo puxador (teclado) e fica guardada', () => {
    montar();
    const coluna = screen.getByTestId('coluna-da-lista');
    // 620 px de tabela + os 8 px do puxador (a tabela não perde largura com ele).
    expect(coluna.style.width).toBe('628px');
    fireEvent.keyDown(screen.getByRole('separator', { name: 'Largura da lista de ambientes' }), { key: 'ArrowLeft' });
    expect(coluna.style.width).toBe('644px');
    expect(localStorage.getItem('blueprint:larguraDaListaDeAmbientes')).toBe('644');
  });

  it('o puxador continua com o foco depois de cada tecla (segue alargando)', async () => {
    const user = userEvent.setup();
    montar();
    const puxador = screen.getByRole('separator', { name: 'Largura da lista de ambientes' });
    puxador.focus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByTestId('coluna-da-lista').style.width).toBe('660px');
    expect(document.activeElement).toBe(screen.getByRole('separator', { name: 'Largura da lista de ambientes' }));
  });

  it('a barra dos marcados quebra a linha na lista estreita (não passa da coluna)', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByLabelText('Selecionar Sala'));
    const barra = screen.getByTestId('marcados');
    expect(barra.className).toMatch(/flex-wrap/);
    expect(screen.getByText(/1 selecionado/).className).toMatch(/min-w-0/);
  });
});

describe('TelaAmbientes · usos do cadastro (06/12/2026)', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('os usos do menu vêm do catálogo: renomeado, escondido fora, criado depois dos padrão', async () => {
    const user = userEvent.setup();
    montar({
      usos: usosFalsos([
        { id: 'p1', base: 'ESCRITORIO', rotulo: 'Escritório da casa', cor: '#fbcfe8', padrao: true, oculto: false, ordem: 0 },
        { id: 'p2', base: 'GARAGEM', rotulo: 'Garagem', cor: '#d6d3d1', padrao: true, oculto: true, ordem: 0 },
        HOME,
      ]),
    });
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(menuDoRibbon('Uso'));
    expect(screen.getByRole('button', { name: 'Classificar como Escritório da casa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Classificar como Home office' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Classificar como Garagem' })).not.toBeInTheDocument();
  });

  it('classificar com um uso criado grava o uso de base e o id dele', async () => {
    const user = userEvent.setup();
    const { props } = montar({ usos: usosFalsos([HOME]) });
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await noMenu(user, 'Uso', 'Classificar como Home office');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: 'lbl_c', uso: 'ESCRITORIO', usoDoCatalogo: 'u1' }]);
  });

  it('linha com uso criado mostra o rótulo dele; com uso excluído pede para escolher e conta como a classificar', () => {
    const { props } = montar({ usos: usosFalsos([HOME]) });
    const [sala, coz, shaft] = props.linhas;
    const linhas: LinhaDoAmbiente[] = [{ ...sala, uso: 'ESCRITORIO', usoDoCatalogo: 'u1' }, coz, { ...shaft, uso: 'SALA', usoDoCatalogo: 'apagado' }];
    cleanup();
    montar({ usos: usosFalsos([HOME]), linhas });
    expect(screen.getByLabelText('Uso do ambiente Sala')).toHaveDisplayValue('Home office');
    expect(screen.getByLabelText('Uso do ambiente Ambiente 3')).toHaveDisplayValue('(uso excluído — escolha o uso)');
    expect(screen.getByText('1 de 3 classificados')).toBeInTheDocument();
    expect(canvas.props?.rotulosDeAmbiente?.find((r) => r.spaceId === sala.id)?.linhas).toEqual(['Home office']);
    expect(canvas.props?.rotulosDeAmbiente?.find((r) => r.spaceId === 'shaft')?.linhas).toEqual(['uso excluído']);
  });

  it('Gerenciar usos › Novo uso: cria com a base escolhida e uma cor da paleta', async () => {
    const user = userEvent.setup();
    const usos = usosFalsos();
    montar({ usos });
    await user.click(screen.getByRole('button', { name: 'Gerenciar usos' }));
    await user.click(screen.getByRole('button', { name: 'Novo uso' }));
    await user.type(screen.getByLabelText('Nome do uso'), 'Academia');
    await user.selectOptions(screen.getByLabelText('Se comporta como'), 'OUTRO');
    await user.click(screen.getByRole('button', { name: 'Salvar uso' }));
    expect(usos.salvar).toHaveBeenCalledWith({ base: 'OUTRO', rotulo: 'Academia', cor: PALETA_DE_USOS[0], padrao: false, oculto: false });
  });

  it('Gerenciar usos › editar um padrão: renomeia sem trocar a base (o campo fica travado)', async () => {
    const user = userEvent.setup();
    const usos = usosFalsos();
    montar({ usos });
    await user.click(screen.getByRole('button', { name: 'Gerenciar usos' }));
    await user.click(screen.getByRole('button', { name: 'Editar Sala' }));
    expect(screen.getByLabelText('Se comporta como')).toBeDisabled();
    const nome = screen.getByLabelText('Nome do uso');
    await user.clear(nome);
    await user.type(nome, 'Living');
    await user.click(screen.getByRole('button', { name: 'Salvar uso' }));
    expect(usos.salvar).toHaveBeenCalledWith({ base: 'SALA', rotulo: 'Living', cor: '#fed7aa', padrao: true, oculto: false });
  });

  it('Gerenciar usos: os padrão não têm Excluir; o criado tem, e mostra quantos ambientes do estudo o usam', async () => {
    const user = userEvent.setup();
    const { m } = cena();
    const lbl = m.labels.find((l) => l.name === 'Sala')!;
    const comHome = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: lbl.id, uso: 'ESCRITORIO', usoDoCatalogo: 'u1' }).model;
    montar({ usos: usosFalsos([HOME]), model: comHome });
    await user.click(screen.getByRole('button', { name: 'Gerenciar usos' }));
    expect(screen.queryByRole('button', { name: 'Excluir Sala' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir Home office' })).toBeInTheDocument();
    expect(screen.getByTestId('ambientes-do-uso-u1')).toHaveTextContent('1');
  });

  it('cópia unida (18/12/2026): a etiqueta com o id antigo conta no tipo que ficou', async () => {
    const user = userEvent.setup();
    const { m } = cena();
    const lbl = m.labels.find((l) => l.name === 'Sala')!;
    const comAntigo = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: lbl.id, uso: 'ESCRITORIO', usoDoCatalogo: 'antigo' }).model;
    montar({ usos: usosFalsos([{ ...HOME, idsUnidos: ['antigo'] }]), model: comAntigo });
    await user.click(screen.getByRole('button', { name: 'Gerenciar usos' }));
    expect(screen.getByTestId('ambientes-do-uso-u1')).toHaveTextContent('1');
  });

  it('sem acesso total: vê os usos, mas criar, editar e excluir ficam desligados dizendo por quê', async () => {
    permissao.motivo = 'só o acesso total';
    const user = userEvent.setup();
    montar({ usos: usosFalsos([HOME]) });
    await user.click(screen.getByRole('button', { name: 'Gerenciar usos' }));
    const novo = screen.getByRole('button', { name: 'Novo uso' });
    expect(novo).toBeDisabled();
    expect(novo.parentElement).toHaveAttribute('title', 'só o acesso total');
    expect(screen.getByRole('button', { name: 'Editar Home office. só o acesso total' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Excluir Home office. só o acesso total' })).toBeDisabled();
    permissao.motivo = null;
  });

  it('excluir um uso criado: confirma, devolve os ambientes do estudo a "a classificar" num lote e apaga do cadastro', async () => {
    const user = userEvent.setup();
    const { m } = cena();
    const lbl = m.labels.find((l) => l.name === 'Sala')!;
    const comHome = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: lbl.id, uso: 'ESCRITORIO', usoDoCatalogo: 'u1' }).model;
    const usos = usosFalsos([HOME]);
    const { props } = montar({ usos, model: comHome });
    await user.click(screen.getByRole('button', { name: 'Gerenciar usos' }));
    await user.click(screen.getByRole('button', { name: 'Excluir Home office' }));
    expect(screen.getByText(/1 ambiente deste ramo volta a "a classificar"/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: lbl.id, uso: null }]);
    expect(usos.excluir).toHaveBeenCalledWith('u1');
  });

  it('excluir: lote recusado (ambiente travado) não apaga o uso', async () => {
    const user = userEvent.setup();
    const { m } = cena();
    const lbl = m.labels.find((l) => l.name === 'Sala')!;
    const comHome = applyCommand(m, { type: 'SetSpaceLabelProps', labelId: lbl.id, uso: 'ESCRITORIO', usoDoCatalogo: 'u1' }).model;
    const usos = usosFalsos([HOME]);
    montar({
      usos,
      model: comHome,
      onRunBatch: vi.fn(() => {
        throw new Error('Ambiente travado por outro usuário');
      }),
    });
    await user.click(screen.getByRole('button', { name: 'Gerenciar usos' }));
    await user.click(screen.getByRole('button', { name: 'Excluir Home office' }));
    await user.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(usos.excluir).not.toHaveBeenCalled();
    expect(within(screen.getByRole('dialog', { name: /Usos de ambiente/ })).getByRole('alert')).toHaveTextContent('Ambiente travado por outro usuário');
  });

  // ── P3 (06/12/2026): *"Coluna unidade esta vazia … trazer as unidades de empreendimento"* ─────────────────

  it('menu Unidade: aplica a unidade aos marcados num lote e limpa a marcação', async () => {
    const user = userEvent.setup();
    const { props, coz } = montar();
    expect(menuDoRibbon('Unidade')).toBeDisabled();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByLabelText('Selecionar Ambiente 3'));
    await noMenu(user, 'Unidade', 'Atribuir à unidade 101');
    expect(props.onRunBatch).toHaveBeenCalledWith([
      { type: 'SetUnidadeDoAmbiente', spaceId: coz, unidadeId: 'u101', nome: 'Cozinha' },
      { type: 'SetUnidadeDoAmbiente', spaceId: 'shaft', unidadeId: 'u101', nome: 'Ambiente 3' },
    ]);
    expect(screen.queryByTestId('marcados')).not.toBeInTheDocument();
  });

  it('menu Unidade: "Área comum" tira a unidade', async () => {
    const user = userEvent.setup();
    const { props, sala } = montar();
    await user.click(screen.getByLabelText('Selecionar Sala'));
    await noMenu(user, 'Unidade', 'Atribuir à área comum');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetUnidadeDoAmbiente', spaceId: sala, unidadeId: null, nome: 'Sala' }]);
  });

  it('sem empreendimento vinculado: "Trazer unidades" desligado dizendo por quê', () => {
    montar({ empreendimento: null });
    const b = screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' });
    expect(b).toBeDisabled();
    expect(b.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Vincule o estudo a um empreendimento/));
  });

  function empreendimentoFalso(over: Partial<EmpreendimentoDaTela> = {}): EmpreendimentoDaTela & { onLigar: ReturnType<typeof vi.fn> } {
    const u = (id: string, name: string, floor: number, extra: Partial<EmpreendimentoUnit> = {}) =>
      ({ id, name, floor, tower_id: 't1', status: 'DISPONIVEL', typology: '2 dorm.', ...extra }) as EmpreendimentoUnit;
    const torres = [
      { id: 't1', empreendimento_id: 'e1', name: 'Torre A', units: [u('e101', '101', 1), u('e102', '102', 1), u('e201', '201', 2)] },
    ] as EmpreendimentoTower[];
    return { nome: 'Residencial Garden', torres, pavimentosPorTorre: new Map(), carregando: false, erro: null, onLigar: vi.fn(async () => 0), ...over };
  }

  it('Trazer unidades: torre e andar (sugerido pelo pavimento), a que já existe fica de fora, uma AddUnidade por nova', async () => {
    const user = userEvent.setup();
    const emp = empreendimentoFalso();
    const { props, rerender } = montar({ empreendimento: emp, pavimentos: [{ id: 'x', nome: 'Pavimento 1' }], levelId: 'x', unidades: [{ id: 'u101', rotulo: '101' }] });
    // o modelo do estudo já tem a 101
    props.model = applyBatch(props.model, [{ type: 'AddUnidade', numero: '101' }]).model;
    rerender();
    await user.click(screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' }));
    const sheet = screen.getByRole('dialog', { name: /Trazer unidades/ });
    expect(within(sheet).getByLabelText('Andar')).toHaveValue('1');
    expect(within(sheet).getByLabelText('Selecionar 102')).toBeChecked();
    await user.click(within(sheet).getByRole('button', { name: 'Trazer 1 unidade' }));
    expect(props.onRunBatch).toHaveBeenLastCalledWith([{ type: 'AddUnidade', numero: '102', tipologia: '2 dorm.' }]);
  });

  it('várias torres: abre na torre citada no nome do pavimento, não sempre na primeira (07/12/2026)', async () => {
    const user = userEvent.setup();
    const u = (id: string, name: string, tower: string) => ({ id, name, floor: 1, tower_id: tower, status: 'DISPONIVEL' }) as EmpreendimentoUnit;
    const torres = [
      { id: 't1', empreendimento_id: 'e1', name: 'Torre A', units: [u('a101', '101', 't1')] },
      { id: 't2', empreendimento_id: 'e1', name: 'Torre B', units: [u('b101', 'B-101', 't2')] },
    ] as EmpreendimentoTower[];
    montar({ empreendimento: empreendimentoFalso({ torres }), pavimentos: [{ id: 'x', nome: 'Tipo 1 Torre B' }], levelId: 'x' });
    await user.click(screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' }));
    const sheet = screen.getByRole('dialog', { name: /Trazer unidades/ });
    expect(within(sheet).getByLabelText('Torre')).toHaveValue('t2');
    expect(within(sheet).getByLabelText('Selecionar B-101')).toBeChecked();
  });

  /** O editor de verdade: aplica o lote ao modelo e devolve os ids criados; o modelo novo chega por prop. */
  function montarComEditor(over: Partial<PropsDaTelaAmbientes> = {}) {
    let proximo: BlueprintModel | null = null;
    const onRunBatch = vi.fn((cs: Command[]) => {
      const res = applyBatch(r.props.model, cs);
      proximo = res.model;
      return res.diff.created;
    });
    const r = montar({ onRunBatch, ...over });
    const entregar = async (m: BlueprintModel | null = proximo) => {
      r.props.model = m!;
      await act(async () => r.rerender());
    };
    return { ...r, entregar };
  }

  it('depois do lote, liga a unidade criada (pelo id que o lote devolveu) e a que já existia pelo número', async () => {
    const user = userEvent.setup();
    const emp = empreendimentoFalso();
    const r = montarComEditor({ empreendimento: emp, pavimentos: [{ id: 'x', nome: 'Pavimento 1' }], levelId: 'x' });
    r.props.model = applyBatch(r.props.model, [{ type: 'AddUnidade', numero: '101' }]).model;
    r.rerender();
    await user.click(screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' }));
    await user.click(within(screen.getByRole('dialog', { name: /Trazer unidades/ })).getByRole('button', { name: 'Trazer 1 unidade' }));
    expect(emp.onLigar).not.toHaveBeenCalled(); // espera o modelo novo
    await r.entregar();
    const uid = (n: string) => r.props.model.unidades!.find((x) => x.numero === n)!.uid;
    expect(emp.onLigar).toHaveBeenCalledTimes(1);
    expect(emp.onLigar).toHaveBeenCalledWith(
      expect.arrayContaining([
        { unitId: 'e101', chave: uid('101') },
        { unitId: 'e102', chave: uid('102') },
      ]),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(/1 unidade trazida/);
  });

  it('o modelo novo chega SEM a unidade criada (desfeita, outra pessoa): não espera, liga só a que já existia e avisa', async () => {
    const user = userEvent.setup();
    const emp = empreendimentoFalso();
    const r = montarComEditor({ empreendimento: emp, pavimentos: [{ id: 'x', nome: 'Pavimento 1' }], levelId: 'x' });
    const com101 = applyBatch(r.props.model, [{ type: 'AddUnidade', numero: '101' }]).model;
    r.props.model = com101;
    r.rerender();
    await user.click(screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' }));
    await user.click(within(screen.getByRole('dialog', { name: /Trazer unidades/ })).getByRole('button', { name: 'Trazer 1 unidade' }));
    await r.entregar({ ...com101 }); // outro objeto, sem a 102
    expect(emp.onLigar).toHaveBeenCalledWith([{ unitId: 'e101', chave: com101.unidades![0].uid }]);
    expect(screen.getAllByRole('alert').some((a) => /1 unidade nova ficou sem ligação/.test(a.textContent ?? ''))).toBe(true);
    // e não liga depois, quando aparecer uma "102" qualquer
    await r.entregar(applyBatch(com101, [{ type: 'AddUnidade', numero: '102' }]).model);
    expect(emp.onLigar).toHaveBeenCalledTimes(1);
  });

  it('"será ligada" se desmarca: a pessoa recusa o par proposto pelo número', async () => {
    const user = userEvent.setup();
    const emp = empreendimentoFalso();
    const r = montarComEditor({ empreendimento: emp, pavimentos: [{ id: 'x', nome: 'Pavimento 1' }], levelId: 'x' });
    r.props.model = applyBatch(r.props.model, [{ type: 'AddUnidade', numero: '101' }]).model;
    r.rerender();
    await user.click(screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' }));
    const sheet = screen.getByRole('dialog', { name: /Trazer unidades/ });
    expect(within(sheet).getByText(/já existe \(101\) — será ligada/)).toBeInTheDocument();
    await user.click(within(sheet).getByLabelText('Selecionar 101'));
    await user.click(within(sheet).getByRole('button', { name: 'Trazer 1 unidade' }));
    await r.entregar();
    expect(emp.onLigar).toHaveBeenCalledWith([{ unitId: 'e102', chave: expect.any(String) }]);
  });

  it('leitor do estudo / sem permissão das Áreas NBR: "Trazer unidades" desligado com o motivo', () => {
    montar({ empreendimento: empreendimentoFalso({ bloqueio: 'Você é leitor deste estudo' }) });
    const b = screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' });
    expect(b).toBeDisabled();
    expect(b.closest('[title]')).toHaveAttribute('title', 'Você é leitor deste estudo');
  });

  it('lote recusado: o erro aparece no painel e nada é ligado', async () => {
    const user = userEvent.setup();
    const emp = empreendimentoFalso();
    montar({
      empreendimento: emp,
      onRunBatch: vi.fn(() => {
        throw new Error('Já existe a unidade "102"');
      }),
    });
    await user.click(screen.getByRole('button', { name: 'Trazer unidades do Empreendimento' }));
    const sheet = screen.getByRole('dialog', { name: /Trazer unidades/ });
    await user.click(within(sheet).getByRole('button', { name: /^Trazer \d+ unidades?$/ }));
    expect(within(screen.getByRole('dialog', { name: /Trazer unidades/ })).getByRole('alert')).toHaveTextContent('Já existe a unidade "102"');
    expect(emp.onLigar).not.toHaveBeenCalled();
  });
});

describe('TelaAmbientes · catálogo não lido (revisão de 06/12/2026)', () => {
  it('o erro de leitura aparece na tela, e criar uso fica travado dizendo por quê', async () => {
    const user = userEvent.setup();
    montar({ usos: { ...usosFalsos(), erro: 'Não foi possível ler os usos de ambiente — valem os usos padrão. (x)' } });
    expect(screen.getAllByRole('alert').some((a) => /Não foi possível ler os usos/.test(a.textContent ?? ''))).toBe(true);
    await user.click(screen.getByRole('button', { name: /Gerenciar usos/ }));
    const novo = screen.getByRole('button', { name: /Novo uso/ });
    expect(novo).toBeDisabled();
    expect(novo.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/recarregue/i));
  });
});

describe('TelaAmbientes · fileira "Unidade:" (revisão de 06/12/2026)', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('mostra as unidades deste pavimento e as sem cômodo; esconde a que tem cômodos só noutro lugar', async () => {
    const user = userEvent.setup();
    const base = cena().m;
    const m = applyBatch(base, [
      { type: 'AddUnidade', numero: '301', labelIds: [base.labels[0].id] },
      { type: 'AddUnidade', numero: '401' },
    ]).model;
    const [u301, u401] = m.unidades!;
    montar({
      model: m,
      unidades: [
        { id: 'u101', rotulo: '101' },
        { id: u301.id, rotulo: '301' },
        { id: u401.id, rotulo: '401' },
      ],
    });
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(menuDoRibbon('Unidade'));
    expect(screen.getByRole('button', { name: 'Atribuir à unidade 101' })).toBeInTheDocument(); // a Sala é dela
    expect(screen.getByRole('button', { name: 'Atribuir à unidade 401' })).toBeInTheDocument(); // sem cômodo: recém-trazida
    expect(screen.queryByRole('button', { name: 'Atribuir à unidade 301' })).not.toBeInTheDocument();
  });

  it('muitas unidades: o menu lista todas (rola) e aplica aos marcados — não há mais o seletor à parte', async () => {
    const user = userEvent.setup();
    const unidades = Array.from({ length: 13 }, (_, i) => ({ id: `u${i}`, rotulo: `${101 + i}` }));
    const { props, coz } = montar({ unidades });
    expect(screen.queryByLabelText('Unidade dos marcados')).toBeNull();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await noMenu(user, 'Unidade', 'Atribuir à unidade 103');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetUnidadeDoAmbiente', spaceId: coz, unidadeId: 'u2', nome: 'Cozinha' }]);
  });
});

// 07/12/2026: o Ctrl+Z de uma exclusão que não conseguiu recriar o uso diz por quê, na faixa dos usos.
describe('TelaAmbientes · aviso do uso que não voltou', () => {
  it('mostra o aviso do catálogo', () => {
    montar({ usos: { ...usosFalsos(), aviso: 'O Ctrl+Z trouxe de volta ambientes do uso "Home office", mas não foi possível recriá-lo' } });
    expect(screen.getAllByRole('alert').some((a) => /não foi possível recriá-lo/.test(a.textContent ?? ''))).toBe(true);
  });
  it('com erro E aviso, os dois aparecem — o aviso não some atrás do erro', () => {
    montar({ usos: { ...usosFalsos(), erro: 'Falha ao ler os usos', aviso: 'O Ctrl+Z trouxe de volta ambientes do uso "Home office", mas não foi possível recriá-lo' } });
    const textos = screen.getAllByRole('alert').map((a) => a.textContent ?? '');
    expect(textos.some((t) => /Falha ao ler os usos/.test(t))).toBe(true);
    expect(textos.some((t) => /não foi possível recriá-lo/.test(t))).toBe(true);
  });
  it('o aviso tem como fechar', async () => {
    const user = userEvent.setup();
    const usos = { ...usosFalsos(), aviso: 'O Ctrl+Z trouxe de volta ambientes do uso "Home office", mas não foi possível recriá-lo' };
    montar({ usos });
    await user.click(screen.getByRole('button', { name: 'Dispensar o aviso dos usos' }));
    expect(usos.dispensarAviso).toHaveBeenCalled();
  });
});

/**
 * DIVIDIR PELAS PORTAS (07/12/2026). Decisões do usuário: ele marca a área comum na planta (o app sugere) e escolhe a
 * unidade de cada grupo num resumo antes de aplicar.
 */
describe('TelaAmbientes · dividir as unidades pelas portas', () => {
  /** `preparar` mexe no andar antes de abrir a tela (unidades a mais, cômodo sem nome…). */
  function montarAndar(preparar: (m: BlueprintModel, id: (nome: string) => string) => BlueprintModel = (m) => m) {
    const { m, levelId, id } = andarComDoisAptos();
    const m1 = preparar(applyCommand(m, { type: 'AddUnidade', numero: '101' }).model, id);
    const u101 = m1.unidades.find((u) => u.numero === '101')!.id;
    const linhas: LinhaDoAmbiente[] = m1.spaces.map((s, i) => ({ id: s.id, nome: s.name ?? '', rotulo: s.name || `Cômodo ${i + 1}`, etiquetaId: null, unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 10, perimetroM: 13 }));
    let atual = m1;
    const onRunBatch = vi.fn((cs: Command[]) => {
      const r = applyBatch(atual, cs);
      atual = r.model;
      return r.diff.created;
    });
    const r = montar({ model: m1, levelId, linhas, unidades: m1.unidades.map((u) => ({ id: u.id, rotulo: u.numero })), pavimentos: [{ id: levelId, nome: 'Tipo' }], onRunBatch });
    return { ...r, id, u101, onRunBatch, modelo: () => atual };
  }
  const abrirResumo = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    await user.click(screen.getByRole('button', { name: 'Dividir o resto pelas portas' }));
    return screen.getByRole('region', { name: 'Dividir pelas portas' });
  };
  /** A unidade do grupo é um campo com busca (07/12/2026: centenas de unidades num select). */
  const escolherUnidade = async (user: ReturnType<typeof userEvent.setup>, painel: HTMLElement, letra: string, rotulo: string) => {
    const campo = within(painel).getByLabelText(`Unidade do grupo ${letra}`);
    await user.click(campo);
    await user.clear(campo);
    await user.type(campo, rotulo);
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: rotulo }));
  };
  const daUnidade = (m: BlueprintModel, unidadeId: string, ...spaceIds: string[]) =>
    spaceIds.reduce((x, spaceId) => applyCommand(x, { type: 'SetUnidadeDoAmbiente', spaceId, unidadeId }).model, m);

  // Revisão de 07/12/2026.
  it('pavimento cópia do tipo: Dividir desligado dizendo onde dividir', () => {
    montarAndar((m) => ({ ...m, levels: m.levels.map((l) => ({ ...l, tipoDeId: 'lvl_tipo' })) }));
    const botao = screen.getByRole('button', { name: 'Dividir pelas portas' });
    expect(botao).toBeDisabled();
    expect(botao.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/cópia do tipo.*divida no pavimento tipo/));
  });

  it('o desenho mudou com o resumo aberto: volta à área comum avisando (os grupos eram do desenho antigo)', async () => {
    const user = userEvent.setup();
    const r = montarAndar();
    await abrirResumo(user);
    r.props.model = applyCommand(r.props.model, { type: 'AddUnidade', numero: '999' }).model;
    r.rerender();
    const painel = screen.getByRole('region', { name: 'Dividir pelas portas' });
    expect(painel).toHaveTextContent(/1 de 2/);
    expect(painel).toHaveTextContent(/O desenho mudou/);
  });

  it('unidades novas criadas mas o lote dos cômodos recusado: diz o que ficou e volta à área comum', async () => {
    const user = userEvent.setup();
    const r = montarAndar();
    const painel = await abrirResumo(user);
    await escolherUnidade(user, painel, 'A', 'Área comum');
    await escolherUnidade(user, painel, 'B', 'Nova unidade');
    await user.type(within(painel).getByLabelText('Número da nova unidade do grupo B'), '102');
    const real = r.onRunBatch.getMockImplementation()!;
    r.onRunBatch.mockImplementation((cs: Command[]) => {
      if (cs[0].type === 'SetUnidadeDoAmbiente') throw new Error('recusado pelo kernel');
      return real(cs);
    });
    await user.click(within(painel).getByRole('button', { name: 'Aplicar a divisão' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Unidade 102 criada, mas os cômodos não foram atribuídos: recusado pelo kernel/);
    expect(screen.getByRole('region', { name: 'Dividir pelas portas' })).toHaveTextContent(/1 de 2/);
  });

  it('com unidade nova, o aviso diz que são dois Ctrl+Z; sem, um', async () => {
    const user = userEvent.setup();
    const { u101 } = montarAndar();
    let painel = await abrirResumo(user);
    await escolherUnidade(user, painel, 'A', '101');
    await escolherUnidade(user, painel, 'B', 'Nova unidade');
    await user.type(within(painel).getByLabelText('Número da nova unidade do grupo B'), '102');
    await user.click(within(painel).getByRole('button', { name: 'Aplicar a divisão' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/Ctrl\+Z duas vezes desfaz/);
    painel = await abrirResumo(user);
    await escolherUnidade(user, painel, 'A', '101');
    await escolherUnidade(user, painel, 'B', 'Área comum');
    await user.click(within(painel).getByRole('button', { name: 'Aplicar a divisão' }));
    expect(screen.getByRole('status')).toHaveTextContent(/Ctrl\+Z desfaz/);
    expect(screen.getByRole('status')).not.toHaveTextContent(/duas vezes/);
  });

  it('número da unidade nova começa vazio (com exemplo), e Aplicar diz que falta', async () => {
    const user = userEvent.setup();
    const painel = await (montarAndar(), abrirResumo(user));
    const numero = within(painel).getByLabelText('Número da nova unidade do grupo A');
    expect(numero).toHaveValue('');
    expect(numero).toHaveAttribute('placeholder', expect.stringMatching(/ex\./i));
    expect(within(painel).getByRole('button', { name: 'Aplicar a divisão' }).closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Informe o número/));
  });

  it('no resumo a planta escreve o grupo de cada cômodo, a dica explica as cores e os botões vêm antes da tabela', async () => {
    const user = userEvent.setup();
    const { id } = montarAndar();
    const painel = await abrirResumo(user);
    const linhasDe = (spaceId: string) => canvas.props!.rotulosDeAmbiente!.find((x) => x.spaceId === spaceId)!.linhas;
    expect(linhasDe(id('Sala A'))[0]).toBe('Grupo A');
    expect(linhasDe(id('Dorm B'))[0]).toBe('Grupo B');
    expect(linhasDe(id('Corredor'))[0]).toBe('Área comum');
    expect(canvas.props!.dica).toMatch(/Cada cor é um grupo/);
    const aplicar = within(painel).getByRole('button', { name: 'Aplicar a divisão' });
    expect(aplicar.compareDocumentPosition(within(painel).getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a busca filtra as unidades; texto solto sem escolher deixa Aplicar desligado dizendo por quê', async () => {
    const user = userEvent.setup();
    montarAndar((m) => applyCommand(applyCommand(m, { type: 'AddUnidade', numero: '102' }).model, { type: 'AddUnidade', numero: '201' }).model);
    const painel = await abrirResumo(user);
    const campo = within(painel).getByLabelText('Unidade do grupo A');
    await user.click(campo);
    await user.clear(campo);
    await user.type(campo, '10');
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['101', '102']);
    await user.clear(campo);
    await user.type(campo, 'xyz');
    await user.click(within(painel).getByText(/grupos? de cômodos/));
    expect(within(painel).getByRole('button', { name: 'Aplicar a divisão' }).closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Escolha na lista a unidade do grupo A/));
  });

  // Pendente de 07/12/2026: digitar o nome EXATO e clicar Aplicar pedia dois cliques (o 1º só vinculava no blur).
  it('digitar o nome exato da unidade já a escolhe: Aplicar funciona no primeiro clique', async () => {
    const user = userEvent.setup();
    const { onRunBatch } = montarAndar();
    const painel = await abrirResumo(user);
    await escolherUnidade(user, painel, 'B', 'Área comum');
    const campo = within(painel).getByLabelText('Unidade do grupo A');
    await user.click(campo);
    await user.clear(campo);
    await user.type(campo, '101');
    // Ainda com o foco no campo (sem blur): o botão já está ligado quando o mouse desce sobre ele.
    expect(campo).toHaveFocus();
    expect(within(painel).getByRole('button', { name: 'Aplicar a divisão' })).toBeEnabled();
    await user.click(within(painel).getByRole('button', { name: 'Aplicar a divisão' }));
    expect(onRunBatch).toHaveBeenCalled();
  });

  // Revisão de 07/12/2026: aparar o texto engolia o espaço — "101 " virava "101" e não dava para seguir digitando.
  it('o espaço digitado depois do nome não é engolido (só o texto igual ao nome escolhe)', async () => {
    const user = userEvent.setup();
    montarAndar();
    const painel = await abrirResumo(user);
    const campo = within(painel).getByLabelText('Unidade do grupo A');
    await user.click(campo);
    await user.clear(campo);
    await user.type(campo, '101 ');
    expect(campo).toHaveValue('101 ');
  });

  it('a unidade que o grupo já tem vem primeiro na lista; nada a mudar avisa em vez de dizer "aplicada"', async () => {
    const user = userEvent.setup();
    const { onRunBatch } = montarAndar((m0, id) => {
      const m = applyCommand(m0, { type: 'AddUnidade', numero: '102' }).model;
      const u = (n: string) => m.unidades.find((x) => x.numero === n)!.id;
      return daUnidade(daUnidade(m, u('101'), id('Sala A'), id('Dorm A')), u('102'), id('Sala B'), id('Dorm B'));
    });
    const painel = await abrirResumo(user);
    await user.click(within(painel).getByLabelText('Unidade do grupo B'));
    const opcoes = within(screen.getByRole('listbox')).getAllByRole('option');
    // As fixas no topo, a que o grupo já tem logo depois.
    expect(opcoes.slice(0, 3).map((o) => o.textContent)).toEqual(['Nova unidade', 'Área comum', '102']);
    await user.keyboard('{Escape}');
    onRunBatch.mockClear();
    await user.click(within(painel).getByRole('button', { name: 'Aplicar a divisão' }));
    expect(onRunBatch).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(/Nada mudou/);
  });

  it('cômodo sem nome ganha a etiqueta com o rótulo da lista', async () => {
    const user = userEvent.setup();
    let semNome = '';
    const { onRunBatch } = montarAndar((m, id) => {
      semNome = id('Dorm B');
      return { ...m, spaces: m.spaces.map((s) => (s.id === semNome ? { ...s, name: undefined, labelUid: undefined } : s)) };
    });
    const painel = await abrirResumo(user);
    await escolherUnidade(user, painel, 'A', 'Área comum');
    await escolherUnidade(user, painel, 'B', 'Nova unidade');
    await user.type(within(painel).getByLabelText('Número da nova unidade do grupo B'), '102');
    await user.click(within(painel).getByRole('button', { name: 'Aplicar a divisão' }));
    const cmd = onRunBatch.mock.calls.flatMap((c) => c[0]).find((c) => c.type === 'SetUnidadeDoAmbiente' && c.spaceId === semNome);
    const i = canvas.props!.model.spaces.findIndex((s) => s.id === semNome);
    expect(cmd).toMatchObject({ nome: `Cômodo ${i + 1}` }); // o da lista, não o "Ambiente N" do kernel
  });

  it('abre com a área comum sugerida marcada na planta e explica o que fazer', async () => {
    const user = userEvent.setup();
    const { id } = montarAndar();
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    const painel = screen.getByRole('region', { name: 'Dividir pelas portas' });
    expect(painel).toHaveTextContent(/Marque na planta a área comum/);
    expect(canvas.props!.coresDosAmbientes!.get(id('Corredor'))).toBe(COR_MARCADO);
    expect(canvas.props!.coresDosAmbientes!.get(id('Sala A'))).not.toBe(COR_MARCADO);
    expect(painel).toHaveTextContent(/O app marcou 1 que reconheceu/);
    // Marcar mais um na planta muda a contagem dos marcados, não a do que o app sugeriu.
    act(() => canvas.props!.onClicarAmbiente!(id('Dorm B')));
    expect(painel).toHaveTextContent(/2 cômodos marcados como área comum/);
    expect(painel).toHaveTextContent(/O app marcou 1 que reconheceu/);
  });

  it('divide o resto em grupos, a unidade de cada um no resumo, e aplica: existente, nova e área comum', async () => {
    const user = userEvent.setup();
    const { id, u101, onRunBatch, modelo } = montarAndar();
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    await user.click(screen.getByRole('button', { name: 'Dividir o resto pelas portas' }));
    const painel = screen.getByRole('region', { name: 'Dividir pelas portas' });
    expect(within(painel).getAllByRole('row')).toHaveLength(3); // cabeçalho + 2 grupos
    expect(painel).toHaveTextContent(/Sala A.*Dorm A/);
    // Cada grupo pinta a planta com uma cor; a área comum fica cinza.
    const cores = canvas.props!.coresDosAmbientes!;
    expect(cores.get(id('Sala A'))).toBe(cores.get(id('Dorm A')));
    expect(cores.get(id('Sala A'))).not.toBe(cores.get(id('Sala B')));
    await escolherUnidade(user, painel, 'A', '101');
    await escolherUnidade(user, painel, 'B', 'Nova unidade');
    const numero = within(painel).getByLabelText('Número da nova unidade do grupo B');
    await user.clear(numero);
    await user.type(numero, '102');
    await user.click(within(painel).getByRole('button', { name: 'Aplicar a divisão' }));
    expect(onRunBatch.mock.calls[0][0]).toEqual([{ type: 'AddUnidade', numero: '102' }]);
    const m = modelo();
    const unidadeDe = (nome: string) => m.unidades.find((u) => u.etiquetaUids.includes(m.spaces.find((s) => s.id === id(nome))!.labelUid!))?.numero ?? null;
    expect([unidadeDe('Sala A'), unidadeDe('Dorm A'), unidadeDe('Sala B'), unidadeDe('Dorm B'), unidadeDe('Corredor')]).toEqual(['101', '101', '102', '102', null]);
    expect(screen.queryByRole('region', { name: 'Dividir pelas portas' })).toBeNull();
    expect(await screen.findByRole('status')).toHaveTextContent(/2 grupos/);
  });

  it('nova unidade com número que já existe: Aplicar desligado dizendo por quê', async () => {
    const user = userEvent.setup();
    montarAndar();
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    await user.click(screen.getByRole('button', { name: 'Dividir o resto pelas portas' }));
    const painel = screen.getByRole('region', { name: 'Dividir pelas portas' });
    await escolherUnidade(user, painel, 'A', 'Nova unidade');
    const numero = within(painel).getByLabelText('Número da nova unidade do grupo A');
    await user.clear(numero);
    await user.type(numero, '101');
    const aplicar = within(painel).getByRole('button', { name: 'Aplicar a divisão' });
    expect(aplicar).toBeDisabled();
    expect(aplicar.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/101.*já existe/));
  });

  it('trocar de pavimento no meio fecha a divisão (os grupos eram do outro)', async () => {
    const user = userEvent.setup();
    const r = montarAndar();
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    await user.click(screen.getByRole('button', { name: 'Dividir o resto pelas portas' }));
    r.props.levelId = 'lvl_outro';
    r.rerender();
    expect(screen.queryByRole('region', { name: 'Dividir pelas portas' })).toBeNull();
  });

  it('Cancelar sai sem mexer no desenho e desmarca', async () => {
    const user = userEvent.setup();
    const { onRunBatch } = montarAndar();
    await user.click(screen.getByRole('button', { name: 'Dividir pelas portas' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar a divisão' }));
    expect(screen.queryByRole('region', { name: 'Dividir pelas portas' })).toBeNull();
    expect(onRunBatch).not.toHaveBeenCalled();
    expect([...canvas.props!.coresDosAmbientes!.values()]).not.toContain(COR_MARCADO);
  });
});

/**
 * FERRAMENTAS DE AMBIENTE (07/12/2026) — pedido: *"implemente ferramentas para edição de ambientes. criação, edição,
 * exclusão, união, etc"*. Barra acima da planta: Dividir, Unir, Criar e Excluir, agindo nos marcados; os traços vão
 * para os handlers do editor (uma operação, um lugar).
 */
describe('TelaAmbientes · ferramentas de ambiente', () => {
  const marcar = (...ids: string[]) => act(() => ids.forEach((id) => canvas.props!.onClicarAmbiente!(id)));

  it('Dividir: a planta passa a traçar separador, o traço vai para o editor, e Esc sai', async () => {
    const user = userEvent.setup();
    const onAddSeparador = vi.fn();
    montar({ onAddSeparador });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    expect(canvas.props!.tool).toBe('separador');
    act(() => canvas.props!.onAddLimite!({ x: 2000, y: 0 }, { x: 2000, y: 3000 }, 'DIVISA'));
    // F2-4: o traço de eixo a eixo é aparado nas faces (paredes de 150: y = 75 e 2925) — nenhum trecho dentro da parede.
    expect(onAddSeparador).toHaveBeenCalledWith({ x: 2000, y: 75 }, { x: 2000, y: 2925 });
    await user.keyboard('{Escape}');
    expect(canvas.props!.tool).toBe('ambiente');
  });

  // Print de 08/12/2026: "dividi o ambiente circulação, veja linha tracejada e não dividiu o ambiente em dois". O ímã
  // prende o traço na FACE (y = 75 / 2925). Até o kernel 0.130.0 o arranjo via a parede pelo EIXO e o separador ia até
  // lá; desde a F2-4 (17/12/2026) ele fica na face, onde o ímã o pôs — o vazio entre os corpos já divide.
  it('⚠️ Dividir de FACE a FACE: o separador fica na face, onde o ímã o pôs, e divide', async () => {
    const user = userEvent.setup();
    const onAddSeparador = vi.fn();
    montar({ onAddSeparador });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    act(() => canvas.props!.onAddLimite!({ x: 2000, y: 75 }, { x: 2000, y: 2925 }, 'DIVISA'));
    expect(onAddSeparador).toHaveBeenCalledWith({ x: 2000, y: 75 }, { x: 2000, y: 2925 });
  });

  it('o separador de face a face da tentativa anterior (print depois do #994) já divide sozinho (vazios, kernel 0.131.0)', () => {
    // O "separador SOLTO" daquele print não existe mais: pelo vazio entre os corpos, a ponta na face fecha. O cômodo
    // já aparece dividido, e ninguém precisa traçar de novo por cima.
    const { m } = cena();
    const t = m.levels[0].id;
    const antes = m.spaces.filter((s) => s.levelId === t).length;
    const comVelho = applyCommand(m, { type: 'AddBoundary', levelId: t, a: point(2000, 75), b: point(2000, 2925), kind: 'DIVISA' }).model;
    expect(comVelho.spaces.filter((s) => s.levelId === t).length).toBe(antes + 1);
  });

  it('Dividir que NÃO divide (ponta solta no meio do cômodo) não grava e diz por quê', async () => {
    const user = userEvent.setup();
    const onAddSeparador = vi.fn();
    const r = montar({ onAddSeparador });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    act(() => canvas.props!.onAddLimite!({ x: 1000, y: 1500 }, { x: 2000, y: 1500 }, 'DIVISA'));
    expect(onAddSeparador).not.toHaveBeenCalled();
    expect(r.props.onRunBatch).not.toHaveBeenCalled();
    expect(screen.getByText(/não divide o cômodo/)).toBeInTheDocument();
    // A ferramenta continua: o usuário traça de novo.
    expect(canvas.props!.tool).toBe('separador');
  });

  it('Unir: desligado dizendo por quê; com parede entre eles pergunta o comprimento e aplica UM lote', async () => {
    const user = userEvent.setup();
    const { props, sala, coz } = montar();
    const unir = screen.getByRole('button', { name: 'Unir ambientes' });
    expect(unir).toBeDisabled();
    expect(unir.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/dois ou mais/));
    marcar(sala, coz);
    await user.click(screen.getByRole('button', { name: 'Unir ambientes' }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent(/3,00 m de parede/);
    expect(props.onRunBatch).not.toHaveBeenCalled();
    await user.click(within(dialogo).getByRole('button', { name: 'Unir' }));
    expect(props.onRunBatch).toHaveBeenCalledTimes(1);
    expect((props.onRunBatch as ReturnType<typeof vi.fn>).mock.calls[0][0]).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'DeleteWallStretch' })]));
  });

  it('Criar: retângulo na planta vira as paredes pelo editor; o ambiente novo fica marcado com o nome aberto', async () => {
    const user = userEvent.setup();
    let r!: ReturnType<typeof montar>;
    const onCriarRetangulo = vi.fn((eixos: { a: { x: number; y: number }; b: { x: number; y: number } }[]) => {
      const levelId = r.props.model.levels[0].id;
      r.props.model = applyBatch(r.props.model, eixos.map((e): Command => ({ type: 'AddWall', levelId, a: e.a, b: e.b, thicknessMm: 150, heightMm: 2800 }))).model;
    });
    r = montar({ onCriarRetangulo });
    await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
    expect(canvas.props!.tool).toBe('retangulo');
    const eixos = [
      { a: { x: 10000, y: 0 }, b: { x: 13000, y: 0 } },
      { a: { x: 13000, y: 0 }, b: { x: 13000, y: 2000 } },
      { a: { x: 13000, y: 2000 }, b: { x: 10000, y: 2000 } },
      { a: { x: 10000, y: 2000 }, b: { x: 10000, y: 0 } },
    ];
    act(() => canvas.props!.onAddPoligono!(eixos));
    expect(onCriarRetangulo).toHaveBeenCalledWith(eixos);
    const novo = r.props.model.spaces.find((s) => s.ring.every((p) => p.x >= 10000))!;
    r.props.linhas = [...r.props.linhas, { id: novo.id, nome: '', rotulo: 'Ambiente 4', etiquetaId: null, unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 6, perimetroM: 10 }];
    await act(async () => r.rerender());
    expect(canvas.props!.tool).toBe('ambiente');
    expect(canvas.props!.coresDosAmbientes!.get(novo.id)).toBe(COR_MARCADO);
    expect(screen.getByRole('textbox', { name: 'Nome do ambiente Ambiente 4' })).toHaveFocus();
  });

  // Pendência de 07/12/2026: com busca ou filtro ativos, o cômodo novo ficava fora da lista e o campo de nome não abria.
  it('Criar com busca ativa: o cômodo novo aparece na lista com o nome aberto', async () => {
    const user = userEvent.setup();
    let r!: ReturnType<typeof montar>;
    const onCriarRetangulo = vi.fn((eixos: { a: { x: number; y: number }; b: { x: number; y: number } }[]) => {
      const levelId = r.props.model.levels[0].id;
      r.props.model = applyBatch(r.props.model, eixos.map((e): Command => ({ type: 'AddWall', levelId, a: e.a, b: e.b, thicknessMm: 150, heightMm: 2800 }))).model;
    });
    r = montar({ onCriarRetangulo });
    await user.type(screen.getByPlaceholderText('Buscar ambiente, uso ou unidade…'), 'Sala');
    await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
    act(() =>
      canvas.props!.onAddPoligono!([
        { a: { x: 10000, y: 0 }, b: { x: 13000, y: 0 } },
        { a: { x: 13000, y: 0 }, b: { x: 13000, y: 2000 } },
        { a: { x: 13000, y: 2000 }, b: { x: 10000, y: 2000 } },
        { a: { x: 10000, y: 2000 }, b: { x: 10000, y: 0 } },
      ]),
    );
    const novo = r.props.model.spaces.find((s) => s.ring.every((p) => p.x >= 10000))!;
    r.props.linhas = [...r.props.linhas, { id: novo.id, nome: '', rotulo: 'Ambiente 4', etiquetaId: null, unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 6, perimetroM: 10 }];
    await act(async () => r.rerender());
    expect(screen.getByRole('textbox', { name: 'Nome do ambiente Ambiente 4' })).toHaveFocus();
    expect(screen.getByPlaceholderText('Buscar ambiente, uso ou unidade…')).toHaveValue('');
  });

  it('Excluir: confirma e tira nome, uso e unidade num lote; o cômodo com vizinho não leva parede', async () => {
    const user = userEvent.setup();
    const { props, coz } = montar();
    expect(screen.getByRole('button', { name: 'Excluir ambiente' })).toBeDisabled();
    marcar(coz);
    await user.click(screen.getByRole('button', { name: 'Excluir ambiente' }));
    const dialogo = await screen.findByRole('dialog');
    await user.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'NameSpace', spaceId: coz, name: '' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  // Pendentes de 07/12/2026: o Esc fechava a gaveta E saía da ferramenta ao mesmo tempo.
  it('Esc com a gaveta de detalhes aberta fecha só a gaveta; a ferramenta continua', async () => {
    const user = userEvent.setup();
    montar({ onAddSeparador: vi.fn() });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    await user.click(screen.getByRole('row', { name: /Ver detalhes de Cozinha/ }));
    expect(screen.getByText('detalhes de Cozinha')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('detalhes de Cozinha')).not.toBeInTheDocument();
    expect(canvas.props!.tool).toBe('separador');
    await user.keyboard('{Escape}');
    expect(canvas.props!.tool).toBe('ambiente');
  });

  // Revisão de 07/12/2026: no navegador o listener da ferramenta era recolocado antes de o Esc chegar ao window — o
  // campo de renomear tem de CONSUMIR o Esc (preventDefault), e a ferramenta só olha Esc não consumido.
  it('Esc no campo de renomear é consumido por ele (não chega à ferramenta)', async () => {
    const user = userEvent.setup();
    montar({ onAddSeparador: vi.fn() });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    await user.click(screen.getByRole('button', { name: 'Renomear Sala' }));
    const campo = screen.getByLabelText('Nome do ambiente Sala');
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      campo.dispatchEvent(esc);
    });
    expect(esc.defaultPrevented).toBe(true);
    expect(screen.queryByLabelText('Nome do ambiente Sala')).not.toBeInTheDocument();
    expect(canvas.props!.tool).toBe('separador');
  });

  it('a gaveta de um ambiente que sumiu (Ctrl+Z) não prende o Esc da ferramenta', async () => {
    const user = userEvent.setup();
    const r = montar({ onAddSeparador: vi.fn() });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    await user.click(screen.getByRole('row', { name: /Ver detalhes de Cozinha/ }));
    r.props.linhas = r.props.linhas.filter((l) => l.id !== r.coz);
    await act(async () => r.rerender());
    expect(screen.queryByText('detalhes de Cozinha')).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(canvas.props!.tool).toBe('ambiente');
  });

  it('recolher a planta sai da ferramenta (não se traça sem ver a planta)', async () => {
    const user = userEvent.setup();
    montar({ onAddSeparador: vi.fn() });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    await user.click(screen.getByRole('button', { name: 'Recolher a planta' }));
    await user.click(screen.getByRole('button', { name: 'Mostrar a planta' }));
    expect(canvas.props!.tool).toBe('ambiente');
    expect(screen.getByRole('button', { name: 'Dividir ambiente' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('a prévia do retângulo usa a espessura de parede do editor (é a que o Criar aplica)', async () => {
    const user = userEvent.setup();
    montar({ onCriarRetangulo: vi.fn(), espessuraMm: 200 });
    await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
    expect(canvas.props!.espessuraMm).toBe(200);
  });

  // Revisão de 07/12/2026.
  it('com uma ferramenta ligada, "Dividir pelas portas" fica desligado dizendo por quê', async () => {
    const user = userEvent.setup();
    montar({ onAddSeparador: vi.fn() });
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    const portas = screen.getByRole('button', { name: 'Dividir pelas portas' });
    expect(portas).toBeDisabled();
    expect(portas.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Saia da ferramenta/));
  });

  it('Dividir traça UM separador e volta a marcar; a marcação antiga sai (os cômodos mudaram de id)', async () => {
    const user = userEvent.setup();
    const { coz } = montar({ onAddSeparador: vi.fn() });
    marcar(coz);
    await user.click(screen.getByRole('button', { name: 'Dividir ambiente' }));
    expect(canvas.props!.dica).toMatch(/duas pontas/);
    act(() => canvas.props!.onAddLimite!({ x: 6000, y: 0 }, { x: 6000, y: 3000 }, 'DIVISA'));
    expect(canvas.props!.tool).toBe('ambiente');
    expect(canvas.props!.coresDosAmbientes!.get(coz)).not.toBe(COR_MARCADO);
  });

  // 07/12/2026: *"pode manter o que você criou e acrescente"* — além do retângulo de PAREDES, o ambiente novo
  // delimitado só por SEPARADORES (linha sem material), em retângulo ou em polígono livre. Um lote = um Ctrl+Z.
  describe('Criar por separadores', () => {
    // Este bloco mora num describe que não limpa o localStorage: a forma lembrada vazaria de um teste para o outro.
    beforeEach(() => localStorage.clear());
    /** `onRunBatch` de verdade: aplica no modelo da cena (o kernel recusa = lança, como o editor). */
    function montarComKernel(over: Partial<PropsDaTelaAmbientes> = {}) {
      let r!: ReturnType<typeof montar>;
      const onRunBatch = vi.fn((cs: Command[]) => {
        r.props.model = applyBatch(r.props.model, cs).model;
        return [];
      });
      r = montar({ onRunBatch, onCriarRetangulo: vi.fn(), ...over });
      return { r, onRunBatch };
    }
    const RETANGULO = [
      { a: { x: 500, y: 500 }, b: { x: 1500, y: 500 } },
      { a: { x: 1500, y: 500 }, b: { x: 1500, y: 1200 } },
      { a: { x: 1500, y: 1200 }, b: { x: 500, y: 1200 } },
      { a: { x: 500, y: 1200 }, b: { x: 500, y: 500 } },
    ];
    async function aposCriar(r: ReturnType<typeof montar>, em: { x: number; y: number }) {
      const novo = r.props.model.spaces.find((s) => pointInPolygon(s.ring, em) && !(s.holes ?? []).some((h) => pointInPolygon(h, em)))!;
      // Os ids dos cômodos são POSICIONAIS (o novo pode herdar o de um vizinho): a lista feita à mão tira o repetido,
      // como a do editor, que sai do modelo a cada mudança.
      r.props.linhas = [...r.props.linhas.filter((l) => l.id !== novo.id), { id: novo.id, nome: '', rotulo: 'Ambiente 4', etiquetaId: null, unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 0.7, perimetroM: 3.4 }];
      await act(async () => r.rerender());
      return novo;
    }

    it('a forma padrão continua o retângulo de PAREDES; as outras duas aparecem com a ferramenta ligada', async () => {
      const user = userEvent.setup();
      montar({ onCriarRetangulo: vi.fn() });
      expect(screen.queryByRole('radiogroup', { name: 'Forma do ambiente novo' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      const formas = screen.getByRole('radiogroup', { name: 'Forma do ambiente novo' });
      expect(within(formas).getByRole('radio', { name: 'Retângulo de paredes' })).toHaveAttribute('aria-checked', 'true');
      expect(within(formas).getByRole('radio', { name: 'Retângulo de separadores' })).toHaveAttribute('aria-checked', 'false');
      expect(within(formas).getByRole('radio', { name: 'Polígono de separadores' })).toHaveAttribute('aria-checked', 'false');
      expect(canvas.props!.tool).toBe('retangulo');
    });

    it('Retângulo de separadores: 4 separadores num lote só, sem parede; prévia fina; o cômodo novo fica marcado com o nome aberto', async () => {
      const user = userEvent.setup();
      const { r, onRunBatch } = montarComKernel();
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      await user.click(screen.getByRole('radio', { name: 'Retângulo de separadores' }));
      expect(canvas.props!.tool).toBe('retangulo');
      expect(canvas.props!.espessuraMm).toBe(0);
      const paredesAntes = r.props.model.walls.length;
      act(() => canvas.props!.onAddPoligono!(RETANGULO));
      expect(r.props.onCriarRetangulo).not.toHaveBeenCalled();
      expect(onRunBatch).toHaveBeenCalledTimes(1);
      const lote = onRunBatch.mock.calls[0][0] as Command[];
      expect(lote).toHaveLength(4);
      expect(lote.every((c) => c.type === 'AddBoundary' && c.kind === 'DIVISA' && c.levelId === r.props.levelId)).toBe(true);
      expect(r.props.model.walls).toHaveLength(paredesAntes);
      const novo = await aposCriar(r, { x: 1000, y: 850 });
      expect(canvas.props!.coresDosAmbientes!.get(novo.id)).toBe(COR_MARCADO);
      expect(screen.getByRole('textbox', { name: 'Nome do ambiente Ambiente 4' })).toHaveFocus();
    });

    it('Polígono de separadores: o contorno fechado vira um separador por lado (fechando no 1º canto) num lote só', async () => {
      const user = userEvent.setup();
      const { r, onRunBatch } = montarComKernel();
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      await user.click(screen.getByRole('radio', { name: 'Polígono de separadores' }));
      expect(canvas.props!.tool).toBe('contorno');
      // A dica do contorno muda a cada clique: quem a escreve é a planta.
      expect(canvas.props!.dica).toBeUndefined();
      const anel = [{ x: 500, y: 500 }, { x: 1800, y: 500 }, { x: 1800, y: 1000 }, { x: 1200, y: 1400 }, { x: 500, y: 1400 }];
      act(() => canvas.props!.onContornoDesenhado!(anel));
      expect(onRunBatch).toHaveBeenCalledTimes(1);
      const lote = onRunBatch.mock.calls[0][0] as Extract<Command, { type: 'AddBoundary' }>[];
      expect(lote.map((c) => [c.a, c.b])).toEqual(anel.map((p, i) => [p, anel[(i + 1) % anel.length]]));
      const novo = await aposCriar(r, { x: 1000, y: 900 });
      expect(canvas.props!.coresDosAmbientes!.get(novo.id)).toBe(COR_MARCADO);
      expect(screen.getByRole('textbox', { name: 'Nome do ambiente Ambiente 4' })).toHaveFocus();
    });

    // Revisão de 07/12/2026: o ponto do cômodo novo caía no cômodo SEM NOME que o contorno cerca — e era ele que ficava
    // marcado com o nome aberto. O nome ia para o cômodo errado.
    it('contorno em volta de um cômodo sem nome: o marcado é o NOVO (o de fora, com o furo), não o de dentro', async () => {
      const user = userEvent.setup();
      const { m: m0 } = cena();
      const t = m0.levels[0].id;
      const lado = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddBoundary', levelId: t, a: point(ax, ay), b: point(bx, by), kind: 'DIVISA' });
      const m = applyBatch(m0, [lado(500, 500, 1100, 500), lado(1100, 500, 1100, 1100), lado(1100, 1100, 500, 1100), lado(500, 1100, 500, 500)]).model;
      const { r } = montarComKernel({ model: m });
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      await user.click(screen.getByRole('radio', { name: 'Polígono de separadores' }));
      act(() => canvas.props!.onContornoDesenhado!([{ x: 200, y: 200 }, { x: 1600, y: 200 }, { x: 1600, y: 1300 }, { x: 200, y: 1300 }]));
      // (300, 300) fica na faixa entre o contorno e o cômodo de dentro — na Sala, é furo.
      const novo = r.props.model.spaces.find((s) => pointInPolygon(s.ring, { x: 300, y: 300 }) && !s.holes.some((h) => pointInPolygon(h, { x: 300, y: 300 })))!;
      expect(novo.holes).toHaveLength(1);
      const dentro = r.props.model.spaces.find((s) => pointInPolygon(s.ring, { x: 800, y: 800 }) && s.holes.length === 0)!;
      r.props.linhas = [...r.props.linhas.filter((l) => l.id !== novo.id), { id: novo.id, nome: '', rotulo: 'Ambiente 5', etiquetaId: null, unidadeId: null, uso: null, tipoDeAmbiente: null, areaM2: 1.18, perimetroM: 5 }];
      await act(async () => r.rerender());
      expect(canvas.props!.coresDosAmbientes!.get(novo.id)).toBe(COR_MARCADO);
      expect(canvas.props!.coresDosAmbientes!.get(dentro.id)).not.toBe(COR_MARCADO);
    });

    it('Polígono que cobre o nome de um cômodo não é criado (a regra do retângulo vale para as duas formas)', async () => {
      const user = userEvent.setup();
      const { onRunBatch } = montarComKernel();
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      await user.click(screen.getByRole('radio', { name: 'Polígono de separadores' }));
      act(() => canvas.props!.onContornoDesenhado!([{ x: 1000, y: 500 }, { x: 3000, y: 500 }, { x: 3000, y: 2500 }, { x: 1000, y: 2500 }]));
      expect(onRunBatch).not.toHaveBeenCalled();
      expect(screen.getByText(/cobre o nome de "Sala"/)).toBeInTheDocument();
    });

    it('contorno recusado pela planta (lados se cruzando): a tela diz por quê', async () => {
      const user = userEvent.setup();
      montarComKernel();
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      await user.click(screen.getByRole('radio', { name: 'Polígono de separadores' }));
      act(() => canvas.props!.onContornoRecusado!('O contorno não pode se cruzar — desenhe de novo, sem cruzar os lados.'));
      expect(screen.getByText(/não pode se cruzar/)).toBeInTheDocument();
    });

    it('a forma escolhida fica lembrada na próxima vez', async () => {
      const user = userEvent.setup();
      montar({ onCriarRetangulo: vi.fn() });
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      await user.click(screen.getByRole('radio', { name: 'Polígono de separadores' }));
      cleanup();
      montar({ onCriarRetangulo: vi.fn() });
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      expect(screen.getByRole('radio', { name: 'Polígono de separadores' })).toHaveAttribute('aria-checked', 'true');
    });

    it('sem o retângulo de paredes do editor, essa forma fica desligada dizendo por quê; as de separador seguem', async () => {
      const user = userEvent.setup();
      montar({ onCriarRetangulo: undefined });
      await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
      const paredes = screen.getByRole('radio', { name: 'Retângulo de paredes' });
      expect(paredes).toBeDisabled();
      expect(paredes.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Indisponível/));
      expect(screen.getByRole('radio', { name: 'Retângulo de separadores' })).toHaveAttribute('aria-checked', 'true');
    });
  });

  it('Criar: o retângulo que cobre o nome de um cômodo não é criado (o cômodo novo roubaria o nome, o uso e a unidade)', async () => {
    const user = userEvent.setup();
    const onCriarRetangulo = vi.fn();
    montar({ onCriarRetangulo });
    await user.click(screen.getByRole('button', { name: 'Criar ambiente' }));
    // A etiqueta da Sala (0..4000 × 0..3000) fica no centro, (2000, 1500).
    act(() =>
      canvas.props!.onAddPoligono!([
        { a: { x: 1000, y: 500 }, b: { x: 3000, y: 500 } },
        { a: { x: 3000, y: 500 }, b: { x: 3000, y: 2500 } },
        { a: { x: 3000, y: 2500 }, b: { x: 1000, y: 2500 } },
        { a: { x: 1000, y: 2500 }, b: { x: 1000, y: 500 } },
      ]),
    );
    expect(onCriarRetangulo).not.toHaveBeenCalled();
    expect(screen.getByText(/cobre o nome de "Sala"/)).toBeInTheDocument();
  });

  it('pavimento cópia do tipo: as quatro ferramentas desligadas dizendo onde editar', () => {
    const { m: m0, sala } = cena();
    const m = { ...m0, levels: m0.levels.map((l) => ({ ...l, tipoDeId: 'lvl_tipo' })) };
    montar({ model: m, onAddSeparador: vi.fn(), onCriarRetangulo: vi.fn() });
    marcar(sala);
    for (const nome of ['Dividir ambiente', 'Unir ambientes', 'Criar ambiente', 'Excluir ambiente']) {
      const b = screen.getByRole('button', { name: nome });
      expect(b, nome).toBeDisabled();
      expect(b.closest('[title]'), nome).toHaveAttribute('title', expect.stringMatching(/cópia do tipo/));
    }
  });

  /** A Sala (0–4 m) cortada por um separador em x = 1,5 m: Closet à esquerda (1,5 m, o menor), Sala à direita (2,5 m). */
  function comSeparador(ladoDireito = 3000) {
    const { m: m0 } = cena();
    const t = m0.levels[0].id;
    let m = applyCommand(m0, { type: 'AddBoundary', levelId: t, a: point(1500, 0), b: point(1500, 3000), kind: 'DIVISA' }).model;
    const em = (x: number) => m.spaces.find((s) => Math.min(...s.ring.map((p) => p.x)) < x && Math.max(...s.ring.map((p) => p.x)) > x)!.id;
    m = applyBatch(m, [
      { type: 'NameSpace', spaceId: em(500), name: 'Closet' },
      { type: 'NameSpace', spaceId: em(ladoDireito), name: 'Sala' },
    ]).model;
    const separador = m.boundaries.find((b) => b.kind === 'DIVISA')!.id;
    const parede = m.walls[0].id;
    return { m, separador, parede };
  }

  // O que ficou de fora das ferramentas (07/12/2026): mover e apagar separador só se fazia na planta principal.
  /** Os lotes do editor, de verdade o bastante para o kernel aplicar (a tela confere se juntam cômodos). */
  const comandosDaPontaDoSeparador = vi.fn((boundaryId: string, end: 'a' | 'b', to: { x: number; y: number }): Command[] => [{ type: 'MoveBoundaryVertex', boundaryId, end, to }]);
  const comandosDeDeslocarSeparadores = vi.fn((boundaryIds: string[], delta: { x: number; y: number }): Command[] => [
    { type: 'TranslateEntities', wallIds: [], boundaryIds, structuralIds: [], delta, manterJuncoes: false },
  ]);
  const ajuste = { comandosDaPontaDoSeparador, comandosDeDeslocarSeparadores };

  it('Ajustar separadores: só separador entra na seleção; ponta e linha vão para o editor; Esc sai', async () => {
    const user = userEvent.setup();
    const { m, separador, parede } = comSeparador();
    const { props } = montar({ model: m, ...ajuste });
    await user.click(screen.getByRole('button', { name: 'Ajustar separadores' }));
    expect(canvas.props!.tool).toBe('selecionar');
    act(() => canvas.props!.onSelecionar!([parede, separador]));
    expect(canvas.props!.selectedIds).toEqual([separador]);
    await act(async () => canvas.props!.onMoveBoundaryVertex!(separador, 'a', { x: 1800, y: 0 }));
    expect(comandosDaPontaDoSeparador).toHaveBeenCalledWith(separador, 'a', { x: 1800, y: 0 });
    expect(props.onRunBatch).toHaveBeenLastCalledWith([{ type: 'MoveBoundaryVertex', boundaryId: separador, end: 'a', to: { x: 1800, y: 0 } }]);
    await act(async () => canvas.props!.onMoverSelecao!([], [separador], [], [], { x: 200, y: 0 }));
    expect(comandosDeDeslocarSeparadores).toHaveBeenCalledWith([separador], { x: 200, y: 0 });
    await user.keyboard('{Escape}');
    expect(canvas.props!.tool).toBe('ambiente');
    expect(canvas.props!.selectedIds).toEqual([]);
  });

  it('Ajustar separadores: apagar o que junta dois nomes pergunta quem fica e aplica UM lote', async () => {
    const user = userEvent.setup();
    const { m, separador } = comSeparador();
    const { props } = montar({ model: m, ...ajuste });
    await user.click(screen.getByRole('button', { name: 'Ajustar separadores' }));
    const apagar = screen.getByRole('button', { name: 'Apagar separador' });
    expect(apagar).toBeDisabled();
    expect(apagar.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Clique num separador/));
    act(() => canvas.props!.onSelecionar!([separador]));
    await user.click(screen.getByRole('button', { name: 'Apagar separador' }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent(/Sala e Closet viram um ambiente só.*fica "Sala"/);
    expect(props.onRunBatch).not.toHaveBeenCalled();
    await user.click(within(dialogo).getByRole('button', { name: 'Apagar' }));
    const lote = (props.onRunBatch as ReturnType<typeof vi.fn>).mock.calls[0][0] as Command[];
    expect(lote.map((c) => c.type)).toEqual(['NameSpace', 'DeleteBoundary']);
    expect(canvas.props!.selectedIds).toEqual([]);
  });

  it('Ajustar separadores: o Delete da planta (onDelete) apaga sem perguntar quando nada se junta', async () => {
    const user = userEvent.setup();
    const { m: m0 } = cena();
    const t = m0.levels[0].id;
    // Separador solto (não fecha cômodo): apagar não junta nada.
    const m = applyCommand(m0, { type: 'AddBoundary', levelId: t, a: point(1000, 1000), b: point(2000, 1000), kind: 'DIVISA' }).model;
    const separador = m.boundaries[0].id;
    const { props } = montar({ model: m, ...ajuste });
    await user.click(screen.getByRole('button', { name: 'Ajustar separadores' }));
    act(() => canvas.props!.onSelecionar!([separador]));
    await act(async () => canvas.props!.onDelete!());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'DeleteBoundary', boundaryId: separador }]);
  });

  it('Ajustar separadores: sem separador no pavimento, desligado dizendo como criar', () => {
    montar(ajuste);
    const b = screen.getByRole('button', { name: 'Ajustar separadores' });
    expect(b).toBeDisabled();
    expect(b.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/Não há separador.*Dividir ambiente/));
  });

  // Revisão de 07/12/2026: deslocar também junta cômodos (o separador sai de onde fechava) — e calado, o nome que
  // ficava era o da etiqueta mais antiga. Mesma regra do apagar: pergunta, e fica o do maior.
  it('Ajustar separadores: deslocar a linha que junta dois nomes pergunta e põe NameSpace antes, num lote', async () => {
    const user = userEvent.setup();
    const { m, separador } = comSeparador();
    const { props } = montar({ model: m, ...ajuste });
    await user.click(screen.getByRole('button', { name: 'Ajustar separadores' }));
    act(() => canvas.props!.onSelecionar!([separador]));
    // Para dentro da Cozinha: Closet e Sala ficam sem nada entre eles.
    act(() => canvas.props!.onMoverSelecao!([], [separador], [], [], { x: 3000, y: 0 }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent(/Sala e Closet viram um ambiente só.*fica "Sala"/);
    await user.click(within(dialogo).getByRole('button', { name: 'Deslocar' }));
    const lote = (props.onRunBatch as ReturnType<typeof vi.fn>).mock.calls[0][0] as Command[];
    expect(lote.map((c) => c.type)).toEqual(['NameSpace', 'TranslateEntities']);
  });

  it('Ajustar separadores: a linha só anda de LADO (ao longo de si mesma ela se soltaria das paredes)', async () => {
    const user = userEvent.setup();
    const { m, separador } = comSeparador();
    const { props } = montar({ model: m, ...ajuste });
    await user.click(screen.getByRole('button', { name: 'Ajustar separadores' }));
    act(() => canvas.props!.onSelecionar!([separador]));
    await act(async () => canvas.props!.onMoverSelecao!([], [separador], [], [], { x: 200, y: 50 }));
    expect(comandosDeDeslocarSeparadores).toHaveBeenLastCalledWith([separador], { x: 200, y: 0 });
    expect(screen.queryByRole('dialog')).toBeNull();
    (props.onRunBatch as ReturnType<typeof vi.fn>).mockClear();
    await act(async () => canvas.props!.onMoverSelecao!([], [separador], [], [], { x: 0, y: 400 }));
    expect(props.onRunBatch).not.toHaveBeenCalled();
  });

  it('Ajustar separadores: clicar na alça sem arrastar não grava nada nem desmarca a lista', async () => {
    const user = userEvent.setup();
    const { m, separador } = comSeparador();
    const { props } = montar({ model: m, ...ajuste });
    await user.click(screen.getByRole('button', { name: 'Ajustar separadores' }));
    const b = m.boundaries.find((x) => x.id === separador)!;
    await act(async () => canvas.props!.onMoveBoundaryVertex!(separador, 'a', b.a));
    expect(props.onRunBatch).not.toHaveBeenCalled();
  });

  it('Ajustar separadores: sai do modo quando ele deixa de valer (pavimento cópia do tipo)', async () => {
    const user = userEvent.setup();
    const { m } = comSeparador();
    const r = montar({ model: m, ...ajuste });
    await user.click(screen.getByRole('button', { name: 'Ajustar separadores' }));
    expect(canvas.props!.tool).toBe('selecionar');
    r.props.model = { ...m, levels: m.levels.map((l) => ({ ...l, tipoDeId: 'lvl_tipo' })) };
    await act(async () => r.rerender());
    expect(canvas.props!.tool).toBe('ambiente');
    expect(screen.getByRole('button', { name: 'Ajustar separadores' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('Excluir o cômodo isolado: pergunta também pelas paredes', async () => {
    const user = userEvent.setup();
    const { m: m0 } = cena();
    const t = m0.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    const m = applyBatch(m0, [w(20000, 0, 23000, 0), w(23000, 0, 23000, 2000), w(23000, 2000, 20000, 2000), w(20000, 2000, 20000, 0)]).model;
    const guarita = m.spaces.find((s) => s.ring.every((p) => p.x >= 20000))!.id;
    const { props } = montar({ model: m });
    marcar(guarita);
    await user.click(screen.getByRole('button', { name: 'Excluir ambiente' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    const paredes = await screen.findByRole('dialog');
    expect(paredes).toHaveTextContent(/paredes/);
    await user.click(within(paredes).getByRole('button', { name: 'Apagar as paredes também' }));
    const lote = (props.onRunBatch as ReturnType<typeof vi.fn>).mock.calls[0][0] as Command[];
    expect(lote.filter((c) => c.type === 'DeleteWallStretch')).toHaveLength(4);
  });
});

// Pedido de 15/12/2026 (itens 3 e 4): "a tela de ambientes está fora do padrão da tela principal com menus e botões.
// Implemente igual" e "o mesmo botão de recolher planta, também para recolher lista de ambientes".
describe('TelaAmbientes — ribbon da planta e recolher a lista', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('os comandos moram num ribbon como o da planta: Ambientes, Unidades, Usos e Exibir', () => {
    montar();
    const ribbon = screen.getByRole('toolbar', { name: 'Ferramentas dos ambientes' });
    const grupo = (nome: string) => within(ribbon).getByRole('group', { name: nome });
    for (const b of ['Dividir ambiente', 'Unir ambientes', 'Criar ambiente', 'Excluir ambiente', 'Ajustar separadores']) {
      expect(within(grupo('Ambientes')).getByRole('button', { name: new RegExp(b) })).toBeInTheDocument();
    }
    expect(within(grupo('Unidades')).getByRole('button', { name: /Trazer unidades do Empreendimento/ })).toBeInTheDocument();
    expect(within(grupo('Unidades')).getByRole('button', { name: /Dividir pelas portas/ })).toBeInTheDocument();
    expect(within(grupo('Usos')).getByRole('button', { name: /Gerenciar usos/ })).toBeInTheDocument();
    expect(within(ribbon).getByRole('button', { name: 'Exibir' })).toBeInTheDocument();
    expect(within(ribbon).getByRole('combobox', { name: 'Pavimento' })).toBeInTheDocument();
  });

  it('o que a ferramenta ativa pergunta (forma, Trava 90°) vai na barra de opções, com o nome dela', async () => {
    const user = userEvent.setup();
    montar();
    expect(screen.queryByRole('region', { name: 'Opções da ferramenta' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Criar ambiente/ }));
    const opcoes = screen.getByRole('region', { name: 'Opções da ferramenta' });
    expect(opcoes).toHaveTextContent('Criar ambiente');
    expect(within(opcoes).getByRole('radiogroup', { name: 'Forma do ambiente novo' })).toBeInTheDocument();
    expect(within(opcoes).getByRole('button', { name: /Trava 90°/ })).toBeInTheDocument();
  });

  it('recolher a lista: a planta ocupa a largura toda, a escolha fica guardada e Mostrar devolve', async () => {
    const user = userEvent.setup();
    const r = montar();
    await user.click(screen.getByRole('button', { name: 'Recolher a lista' }));
    expect(screen.getByTestId('coluna-da-lista')).toHaveClass('hidden');
    expect(screen.getByTestId('lista-recolhida')).toBeInTheDocument();
    r.unmount();
    montar();
    expect(screen.getByTestId('coluna-da-lista')).toHaveClass('hidden');
    await user.click(screen.getByRole('button', { name: 'Mostrar a lista' }));
    expect(screen.getByTestId('coluna-da-lista')).not.toHaveClass('hidden');
    expect(screen.queryByTestId('lista-recolhida')).toBeNull();
  });

  it('nunca as duas recolhidas: com a lista recolhida, Recolher a planta fica desligado e diz por quê', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('button', { name: 'Recolher a lista' }));
    const recolher = screen.getByRole('button', { name: 'Recolher a planta' });
    expect(recolher).toBeDisabled();
    expect(recolher.closest('[title]')).toHaveAttribute('title', expect.stringMatching(/lista está recolhida/));
  });

  it('dividir pelas portas com a lista recolhida mostra a lista (o passo a passo mora nela)', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole('button', { name: 'Recolher a lista' }));
    await user.click(screen.getByRole('button', { name: /Dividir pelas portas/ }));
    expect(screen.getByTestId('coluna-da-lista')).not.toHaveClass('hidden');
  });
});

// ── TELA ENXUTA (15/12/2026): "Metade da tela ocupada com menus, botões, texto … pare com essa prática" ──────────────
// Uma linha de menu (pavimento · aba · resumo) e uma de botões (o ribbon); Uso e Unidade viram menus ▾ no ribbon; a dica
// fixa sai; o recolher da LISTA mora na lista; "Excluir vão" chega na tela com a mesma pergunta do editor.
describe('TelaAmbientes · tela enxuta', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });
  const ribbon = () => screen.getByRole('toolbar', { name: 'Ferramentas dos ambientes' });

  it('sem as fileiras Uso:/Unidade: e sem a dica fixa; o resumo mora na linha do menu', () => {
    montar();
    expect(screen.queryByRole('group', { name: 'Classificar o uso dos marcados' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Atribuir a unidade dos marcados' })).toBeNull();
    expect(screen.queryByText(/Clique num cômodo na planta/)).toBeNull();
    expect(within(ribbon()).getByText(/3 ambientes/)).toBeInTheDocument();
    expect(within(ribbon()).getByText('1 de 3 classificados')).toBeInTheDocument();
  });

  // 15/12/2026, 2ª volta: *"continua um dropdown acima da linha de menu"* — a 1ª linha tinha só o Pavimento e uma aba
  // solitária, e os menus Uso ▾/Unidade ▾/Exibir ▾ desciam com os botões (que quebravam em 2 linhas a 1366 px).
  it('linha de menu = Pavimento + Uso ▾ + Unidade ▾ + Exibir ▾ (sem aba solitária); linha de botões = só botões', () => {
    montar();
    const [menu, botoes] = Array.from(ribbon().children) as HTMLElement[];
    expect(within(ribbon()).queryByRole('tablist')).toBeNull();
    expect(within(menu).getByRole('combobox', { name: 'Pavimento' })).toBeInTheDocument();
    for (const nome of ['Uso', 'Unidade', 'Exibir']) {
      expect(within(menu).getByRole('button', { name: nome })).toBeInTheDocument();
      expect(within(botoes).queryByRole('button', { name: nome })).toBeNull();
    }
    expect(within(botoes).getByRole('button', { name: 'Dividir ambiente' })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Dividir ambiente' })).toBeNull();
  });

  it('o resumo nunca empurra a linha do menu: encolhe com reticências e o texto inteiro fica no title', () => {
    montar();
    const [menu] = Array.from(ribbon().children) as HTMLElement[];
    const resumo = within(menu).getByText(/3 ambientes/).closest('p')!;
    expect(resumo).toHaveClass('truncate');
    // O andamento logo depois da contagem: com o resumo cortado, é o que continua à vista.
    expect(resumo).toHaveAttribute('title', expect.stringMatching(/^3 ambientes · 1 de 3 classificados · /));
    expect(resumo.textContent).toMatch(/^3 ambientes · 1 de 3 classificados · /);
    expect(resumo.parentElement).toHaveClass('min-w-0');
  });

  it('menus Uso ▾ e Unidade ▾: desligados sem marcação, dizendo por quê', () => {
    montar();
    for (const nome of ['Uso', 'Unidade']) {
      const b = within(ribbon()).getByRole('button', { name: nome });
      expect(b).toBeDisabled();
      expect(b.closest('[title]')).toHaveAttribute('title', 'Marque um ou mais ambientes na planta ou na lista');
    }
  });

  it('Uso ▾ classifica os marcados; Unidade ▾ atribui a unidade (com Área comum)', async () => {
    const user = userEvent.setup();
    const { props, coz } = montar();
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await noMenu(user, 'Uso', 'Classificar como Cozinha');
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'SetSpaceLabelProps', labelId: 'lbl_c', uso: 'COZINHA' }]);
    await user.click(screen.getByLabelText('Selecionar Cozinha'));
    await user.click(within(ribbon()).getByRole('button', { name: 'Unidade' }));
    expect(screen.getByRole('button', { name: 'Atribuir à área comum' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Atribuir à unidade 101' }));
    expect(props.onRunBatch).toHaveBeenLastCalledWith(expect.arrayContaining([{ type: 'SetUnidadeDoAmbiente', spaceId: coz, unidadeId: 'u101', nome: 'Cozinha' }]));
  });

  // Print do app (15/12/2026): os botões quebravam em 2 linhas. O grupo dá o contexto — rótulo CURTO, nome completo.
  it('linha de botões com rótulos curtos; o nome acessível continua o completo', () => {
    montar();
    const curtos: [string, string][] = [
      ['Dividir ambiente', 'Dividir'],
      ['Unir ambientes', 'Unir'],
      ['Criar ambiente', 'Criar'],
      ['Ajustar separadores', 'Separadores'],
      ['Excluir ambiente', 'Excluir'],
      ['Trazer unidades do Empreendimento', 'Trazer'],
      ['Gerenciar usos', 'Gerenciar'],
    ];
    for (const [nome, rotulo] of curtos) expect(within(ribbon()).getByRole('button', { name: nome })).toHaveTextContent(new RegExp(`^${rotulo}$`));
  });

  it('"Recolher a lista" fica na barra da lista, não no canto da planta', () => {
    montar();
    expect(within(screen.getByTestId('coluna-da-lista')).getByRole('button', { name: 'Recolher a lista' })).toBeInTheDocument();
    expect(within(screen.getByTestId('planta-dos-ambientes')).queryByRole('button', { name: 'Recolher a lista' })).toBeNull();
  });

  // 17/12/2026: *"Ao remover vão o app deve se limitar a apenas ao vão. Nada de criar ou remover paredes existentes."*
  it('"Excluir vão": clicar no vão apaga só ele — um DeleteOpening num runBatch, sem pergunta e sem mexer em parede', async () => {
    const user = userEvent.setup();
    const { m } = cena();
    const parede = m.walls.find((w) => w.a.x === 0 && w.b.x === 8000)!.id;
    const comVao = applyCommand(m, { type: 'AddOpening', wallId: parede, kind: 'passage', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
    const vao = comVao.openings[0].id;
    const { props } = montar({ model: comVao, levelId: comVao.levels[0].id });
    await user.click(within(ribbon()).getByRole('button', { name: 'Excluir vão' }));
    expect(canvas.props?.tool).toBe('selecionar');
    await act(async () => canvas.props?.onSelecionar?.([vao, parede]));
    expect(props.onRunBatch).toHaveBeenCalledWith([{ type: 'DeleteOpening', openingId: vao }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(canvas.props?.selectedIds).toEqual([]);
  });

  // Prints do Garden (15/12/2026): a Circulação estava MARCADA e o vão selecionado; o "Excluir" vermelho do ribbon tirou
  // o uso da Circulação e o vão ficou. Ligar "Excluir vão" desmarca os ambientes — o Excluir de ambiente não age por baixo.
  it('ligar "Excluir vão" desmarca os ambientes: o Excluir de ambiente fica desligado', async () => {
    const user = userEvent.setup();
    const { m, sala } = cena();
    const parede = m.walls.find((w) => w.a.x === 0 && w.b.x === 8000)!.id;
    const comVao = applyCommand(m, { type: 'AddOpening', wallId: parede, kind: 'passage', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
    const salaNova = comVao.spaces.find((s) => s.id === sala)?.id ?? comVao.spaces[0].id;
    montar({ model: comVao, levelId: comVao.levels[0].id });
    act(() => canvas.props!.onClicarAmbiente!(salaNova));
    expect(within(ribbon()).getByRole('button', { name: 'Excluir ambiente' })).toBeEnabled();
    await user.click(within(ribbon()).getByRole('button', { name: 'Excluir vão' }));
    expect(within(ribbon()).getByRole('button', { name: 'Excluir ambiente' })).toBeDisabled();
  });

  // 15/12/2026: *"não consigo selecionar o vão, não mostra o vão selecionado"* — com a ferramenta ligada, a planta pinta
  // os vãos livres do pavimento (onde clicar); desligada, nenhum destaque.
  it('"Excluir vão" ligado: a planta destaca os vãos livres do pavimento, e só eles', async () => {
    const user = userEvent.setup();
    const { m } = cena();
    const parede = m.walls.find((w) => w.a.x === 0 && w.b.x === 8000)!.id;
    let comVao = applyCommand(m, { type: 'AddOpening', wallId: parede, kind: 'passage', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
    comVao = applyCommand(comVao, { type: 'AddOpening', wallId: parede, kind: 'door', offsetMm: 5000, widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
    const vao = comVao.openings.find((o) => o.kind === 'passage')!.id;
    montar({ model: comVao, levelId: comVao.levels[0].id });
    expect(canvas.props?.aberturasEmDestaque ?? new Set()).toEqual(new Set());
    await user.click(within(ribbon()).getByRole('button', { name: 'Excluir vão' }));
    expect(canvas.props?.aberturasEmDestaque).toEqual(new Set([vao]));
  });

  it('"Excluir vão" sem vão livre no pavimento: desligado dizendo por quê', () => {
    montar();
    const b = within(ribbon()).getByRole('button', { name: 'Excluir vão' });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('title', 'Não há vão livre neste pavimento');
  });
});
