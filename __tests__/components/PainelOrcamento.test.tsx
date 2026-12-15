// @vitest-environment jsdom
/**
 * RF-122 — o painel que leva o quantitativo para o orçamento.
 *
 * Mesma classe de defeito que os testes do editor perseguem: **ação apresentada
 * ao usuário que não funciona**. Aqui os dois candidatos óbvios são "Aplicar"
 * habilitado num estudo sem obra vinculada (não há orçamento onde escrever) e
 * divergência de unidade que o painel calcula mas não mostra — o usuário
 * concluiria que o de-para está valendo quando ele foi recusado.
 */
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import type { BlueprintStudy } from '../../types/blueprint';

const listMappings = vi.fn();
const preverLancamentos = vi.fn();

// Dúblê do catálogo: expõe o TERMO com que foi aberto — é o que a P2.56
// promete (abrir já buscando a palavra certa da medida).
vi.mock('../../components/DatabasePickerModal', () => ({
  default: ({ isOpen, termoInicial, onSelect }: { isOpen: boolean; termoInicial?: string; onSelect: (i: { code: string }) => void }) =>
    isOpen ? (
      <div>
        <span data-testid="termo-do-catalogo">{termoInicial}</span>
        <button type="button" onClick={() => onSelect({ code: '87251' })}>escolher-item-dublê</button>
      </div>
    ) : null,
}));

/**
 * A COBERTURA que a prévia passou a trazer (P2.55).
 *
 * ⚠️ Dublê único, e não um por caso: o painel lê `previa.cobertura` para dizer
 * quantas medidas da planta têm preço, e um caso que esqueça o campo quebra a
 * tela — foi o que aconteceu ao acrescentar o bloco.
 */
const COBERTURA = { linhas: [], medidasComQuantidade: 0, comPreco: 0, totalEstimado: 0, faltando: [] };
const aplicarNoProjeto = vi.fn();
const saveMapping = vi.fn(async () => ({}) as never);
const deleteMapping = vi.fn(async () => {});
const listSnapshots = vi.fn();
const listOrcamentosDaOrganizacao = vi.fn();
const referenciaDoOrcamento = vi.fn(async () => ({ state: 'MG', chargeType: 'DESONERADO', referenceDate: '2026-10-01' }));
const setStudyProject = vi.fn();
const recordAudit = vi.fn(async () => {});
const orcamentoFechado = vi.fn();
const linhasQueSaemComVinculo = vi.fn();
const eapDoOrcamento = vi.fn();
const sugerirDePara = vi.fn();
const confirmarSugestoes = vi.fn();

vi.mock('../../services/blueprintBudgetService', () => ({
  listMappings: (...a: unknown[]) => listMappings(...a),
  saveMapping: (...a: unknown[]) => saveMapping(...a),
  deleteMapping: (...a: unknown[]) => deleteMapping(...a),
  preverLancamentos: (...a: unknown[]) => preverLancamentos(...a),
  aplicarNoProjeto: (...a: unknown[]) => aplicarNoProjeto(...a),
  orcamentoFechado: (...a: unknown[]) => orcamentoFechado(...a),
  referenciaDoOrcamento: (...a: unknown[]) => referenciaDoOrcamento(...a),
  linhasQueSaemComVinculo: (...a: unknown[]) => linhasQueSaemComVinculo(...a),
  eapDoOrcamento: (...a: unknown[]) => eapDoOrcamento(...a),
  sugerirDePara: (...a: unknown[]) => sugerirDePara(...a),
  confirmarSugestoes: (...a: unknown[]) => confirmarSugestoes(...a),
}));

// Destino (F1, 13/12/2026): planta → Empreendimento → obra → orçamento. Por
// padrão, com vínculo = VINCULADO; sem vínculo = planta solta (seletor manual).
const carregarDestinoDaPlanta = vi.fn();
const criarOrcamentoDaObra = vi.fn();
vi.mock('../../services/blueprintDestinoDoOrcamento', () => ({
  carregarDestinoDaPlanta: (...a: unknown[]) => carregarDestinoDaPlanta(...a),
}));
vi.mock('../../services/orcamentoDaObraService', () => ({
  criarOrcamentoDaObra: (...a: unknown[]) => criarOrcamentoDaObra(...a),
}));
const destinoPadrao = async ({ project_id }: { project_id: string | null }) =>
  project_id
    ? { situacao: 'VINCULADO', empreendimento: null, obra: null, orcamentos: [], orcamento: { id: project_id, name: 'Residencial Alfa' }, legadoObra: false }
    : { situacao: 'SEM_EMPREENDIMENTO', empreendimento: null, obra: null, orcamentos: [], orcamento: null, legadoObra: false };
const EMP = { id: 'emp_1', name: '011 - Garden Cambuhy' };
const OBRA = { id: 'obra_1', name: 'Garden Cambuhy' };

// E9.2: o cadastro de composição por peça mora no painel; aqui ele começa vazio.
vi.mock('../../services/blueprintComposicaoService', () => ({
  listarComposicoes: vi.fn().mockResolvedValue([]),
  salvarComposicao: vi.fn(),
  apagarComposicao: vi.fn(),
}));

vi.mock('../../services/blueprintService', () => ({
  listSnapshots: (...a: unknown[]) => listSnapshots(...a),
  listOrcamentosDaOrganizacao: (...a: unknown[]) => listOrcamentosDaOrganizacao(...a),
  setStudyProject: (...a: unknown[]) => setStudyProject(...a),
  recordAudit: (...a: unknown[]) => recordAudit(...a),
}));

const study: BlueprintStudy = {
  id: 'std_1',
  organization_id: 'org_1',
  project_id: null,
  name: 'Planta de teste',
  unit_system: 'METRIC',
  status: 'RASCUNHO',
  created_by: null,
  created_at: '',
  updated_at: '',
};

const MAPEAMENTO = {
  id: 'map_1',
  organization_id: 'org_1',
  medida: 'AREA_PISO',
  item_code: '87251',
  phase: '',
  budget_group: 'Planta Inteligente',
  agrupamento: 'TOTAL' as const,
  filtro_ambiente: [],
  active: true,
};

const CONTEXTO = {
  studyId: 'std_1',
  studyName: 'Planta de teste',
  snapshotId: 'snap_1',
  snapshotHash: 'abcdef0123456789',
  revision: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  listMappings.mockResolvedValue([MAPEAMENTO]);
  listSnapshots.mockResolvedValue([{ id: 'snap_1' }]);
  aplicarNoProjeto.mockResolvedValue({ removidas: 0, adicionadas: 1, total: 1 });
  listOrcamentosDaOrganizacao.mockResolvedValue([{ id: 'prj_1', name: 'Residencial Alfa' }]);
  setStudyProject.mockResolvedValue({ ...study, project_id: 'prj_1' });
  orcamentoFechado.mockResolvedValue(false);
  carregarDestinoDaPlanta.mockImplementation(destinoPadrao);
  linhasQueSaemComVinculo.mockResolvedValue([]);
  eapDoOrcamento.mockResolvedValue([]);
});

async function montar(over: Partial<BlueprintStudy> = {}) {
  const { default: PainelOrcamento } = await import(
    '../../components/blueprint/PainelOrcamento'
  );
  const { ConfirmProvider } = await import('../../components/ui/confirm');
  render(
    <ConfirmProvider>
      <PainelOrcamento study={{ ...study, ...over }} revisao={1} dirty={false} />
    </ConfirmProvider>,
  );
  await waitFor(() => expect(listMappings).toHaveBeenCalled());
}

describe('PainelOrcamento · o que o painel oferece', () => {
  it('lista os mapeamentos existentes pelo rótulo da medida, não pelo id', async () => {
    await montar();
    // "AREA_PISO" não é linguagem de quem monta orçamento.
    const linha = (await screen.findByRole('button', { name: /remover mapeamento/i }))
      .closest('li')!;
    expect(within(linha).getByText(/Área de piso/i)).toBeInTheDocument();
    expect(within(linha).getByText(/87251/)).toBeInTheDocument();
  });

  it('⚠️ sem de-para nenhum, a prévia CONTINUA oferecida: é ela que mostra o que falta e libera a sugestão', async () => {
    // Regressão (F5, caso Garden 13/12/2026): a prévia ficava desligada com zero de-para e zero composição
    // ("não há o que prever"). Só que é a prévia que mostra a cobertura e o botão "Sugerir itens" — a
    // organização que começa do zero nunca chegava ao primeiro de-para.
    listMappings.mockResolvedValue([]);
    preverLancamentos.mockResolvedValue({
      entries: [],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 0,
      cobertura: {
        linhas: [],
        medidasComQuantidade: 1,
        comPreco: 0,
        totalEstimado: 0,
        faltando: [{ medidaId: 'AREA_PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 120, estado: 'SEM_MAPEAMENTO', itemCode: '', precoUnitario: null, valor: null }],
      },
    });
    await montar({ project_id: 'prj_1' });

    const previa = screen.getByRole('button', { name: /prévia/i });
    await waitFor(() => expect(previa).toBeEnabled());
    expect(screen.queryByText(/não há o que prever/i)).not.toBeInTheDocument();
    await userEvent.click(previa);
    expect(await screen.findByRole('button', { name: 'Sugerir itens (1)' })).toBeInTheDocument();
  });

  it('DIVERGÊNCIA RECUSADA APARECE — é o motivo de a prévia existir', async () => {
    // Se a recusa não aparecesse, o usuário veria "nenhuma linha gerada" e
    // concluiria que a planta está vazia, quando o problema é o de-para.
    preverLancamentos.mockResolvedValue({
      entries: [],
      divergencias: [
        {
          mapeamentoId: 'map_1',
          medida: 'AREA_PISO',
          itemCode: '87251',
          motivo:
            '"Área de piso" produz M2, mas o item 87251 é cotado em "M". Nenhuma linha foi gerada.',
        },
      ],
      contexto: CONTEXTO,
      totalEstimado: 0,
      cobertura: COBERTURA,
    });

    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));

    // "linha(s)", e não "mapeamento(s)": desde as camadas de parede (01/09/2026)
    // a recusa também vem de material vinculado no DESENHO, que não passa por
    // mapeamento nenhum — o rótulo antigo mandaria o usuário procurar no de-para
    // um item que não está lá.
    expect(await screen.findByText(/1 linha\(s\) recusada\(s\)/i)).toBeInTheDocument();
    expect(screen.getByText(/cotado em "M"/)).toBeInTheDocument();
  });

  it('sem obra vinculada, Aplicar não fica habilitado', async () => {
    // O estudo sem `project_id` não tem orçamento onde escrever. Oferecer o botão
    // habilitado seria prometer uma ação que só pode falhar.
    preverLancamentos.mockResolvedValue({
      entries: [
        {
          id: 'bp:std_1:camada:c1',
          sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 },
          quantity: 10.97,
          phase: '',
          group: 'Planta Inteligente',
        },
      ],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 548.5,
      cobertura: COBERTURA,
    });

    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));

    const aplicar = await screen.findByRole('button', { name: /aplicar no orçamento/i });
    expect(aplicar).toBeDisabled();
    expect(await screen.findByText(/escolha o orçamento/i)).toBeInTheDocument();
  });

  it('com obra vinculada, Aplicar chama o serviço e relata a substituição', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [
        {
          id: 'bp:std_1:camada:c1',
          sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 },
          quantity: 10.97,
          phase: '',
          group: 'Planta Inteligente',
        },
      ],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 548.5,
      cobertura: COBERTURA,
    });
    aplicarNoProjeto.mockResolvedValue({ removidas: 3, adicionadas: 1, total: 4 });

    await montar({ project_id: 'prj_1' });
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    const aplicar = await screen.findByRole('button', { name: /aplicar no orçamento/i });
    // Liga depois de conferir o que sai com vínculo (F2).
    await waitFor(() => expect(aplicar).toBeEnabled());
    await userEvent.click(aplicar);

    await waitFor(() => expect(aplicarNoProjeto).toHaveBeenCalledWith('prj_1', expect.any(Array), CONTEXTO, 'DIRETO'));
    // Substituir 3 linhas é informação que o usuário precisa VER, não deduzir.
    expect(await screen.findByText(/substituindo 3/i)).toBeInTheDocument();
  });

  it('com destino, a prévia orça pela UF/encargos/competência DO ORÇAMENTO', async () => {
    // Até 13/12/2026 a prévia usava o preço padrão do catálogo e a linha chegava
    // ao orçamento com um valor diferente do que o BudgetEditor mostra.
    preverLancamentos.mockResolvedValue({ entries: [], divergencias: [], contexto: CONTEXTO, totalEstimado: 0, cobertura: COBERTURA });
    await montar({ project_id: 'prj_1' });
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));

    await waitFor(() =>
      expect(preverLancamentos).toHaveBeenCalledWith('snap_1', undefined, { state: 'MG', chargeType: 'DESONERADO', referenceDate: '2026-10-01' }),
    );
    expect(referenciaDoOrcamento).toHaveBeenCalledWith('prj_1');
  });

  it('sem destino, a prévia usa o padrão do catálogo (não inventa UF)', async () => {
    preverLancamentos.mockResolvedValue({ entries: [], divergencias: [], contexto: CONTEXTO, totalEstimado: 0, cobertura: COBERTURA });
    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));

    await waitFor(() => expect(preverLancamentos).toHaveBeenCalledWith('snap_1', undefined, {}));
    expect(referenciaDoOrcamento).not.toHaveBeenCalled();
  });

  it('sem versão publicada, a prévia explica por quê', async () => {
    // Quantitativo não sai de rascunho. Falhar sem dizer isso mandaria o usuário
    // procurar defeito no de-para.
    listSnapshots.mockResolvedValue([]);
    await montar();

    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    expect(await screen.findByText(/não sai de rascunho/i)).toBeInTheDocument();
    expect(preverLancamentos).not.toHaveBeenCalled();
  });

  it('mudar o de-para invalida a prévia na tela', async () => {
    // Prévia antiga ao lado de de-para novo é pior que prévia nenhuma: parece
    // conferida e não é.
    preverLancamentos.mockResolvedValue({
      entries: [
        {
          id: 'bp:std_1:camada:c1',
          sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 },
          quantity: 10.97,
          phase: '',
          group: 'Planta Inteligente',
        },
      ],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 548.5,
      cobertura: COBERTURA,
    });

    await montar({ project_id: 'prj_1' });
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    expect(await screen.findByText(/Total estimado/i)).toBeInTheDocument();

    listMappings.mockResolvedValue([]);
    await userEvent.click(screen.getByRole('button', { name: /remover mapeamento/i }));

    await waitFor(() => expect(screen.queryByText(/Total estimado/i)).not.toBeInTheDocument());
  });

  it('a medida escolhida explica o que é, e mostra a dimensão', async () => {
    // Sem a dimensão à vista, escolher item de unidade compatível vira tentativa
    // e erro contra a trava.
    await montar();
    expect(screen.getByRole('option', { name: /Área de piso \(M2\)/i })).toBeInTheDocument();
    expect(screen.getByText(/NÃO é a área de eixo/i)).toBeInTheDocument();
  });
});

describe('PainelOrcamento · vincular a obra', () => {
  it('SEM VÍNCULO, A TELA OFERECE ONDE VINCULAR', async () => {
    // Regressão de desenho: `createStudy` aceitava `projectId` e NENHUMA tela o
    // passava, então `project_id` nascia nulo e nunca mudava. O botão "Aplicar"
    // existia, ficava permanentemente desabilitado, e a explicação apontava para
    // uma ação que não havia onde executar.
    await montar();

    const seletor = await screen.findByLabelText(/orçamento a vincular/i);
    expect(seletor).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Residencial Alfa' })).toBeInTheDocument();
  });

  it('vincular habilita o caminho e não recarrega a tela inteira', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [
        {
          id: 'bp:std_1:camada:c1',
          sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 },
          quantity: 10.97,
          phase: '',
          group: 'Planta Inteligente',
        },
      ],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 548.5,
      cobertura: COBERTURA,
    });

    await montar();
    const user = userEvent.setup();

    // Espera a OPÇÃO, não o seletor: a lista chega depois do destino resolvido.
    await screen.findByRole('option', { name: 'Residencial Alfa' });
    await user.selectOptions(screen.getByLabelText(/orçamento a vincular/i), 'prj_1');
    await user.click(screen.getByRole('button', { name: /^vincular$/i }));

    await waitFor(() => expect(setStudyProject).toHaveBeenCalledWith('std_1', 'prj_1'));
    // O aviso some sem o módulo pai precisar recarregar a lista de estudos (§22).
    await waitFor(() =>
      expect(screen.queryByLabelText(/orçamento a vincular/i)).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: /prévia/i }));
    expect(await screen.findByRole('button', { name: /aplicar no orçamento/i })).toBeEnabled();
  });

  it('sem orçamento na organização, diz o que fazer em vez de só listar vazio', async () => {
    listOrcamentosDaOrganizacao.mockResolvedValue([]);
    await montar();
    expect(await screen.findByText(/Crie o orçamento primeiro/i)).toBeInTheDocument();
  });

  it('REVISÃO 0 NÃO É "A VERSÃO 0" — é a ausência de versão', async () => {
    // Dizer "a prévia usa a versão 0" manda o usuário procurar um snapshot que
    // nunca existiu.
    const { default: PainelOrcamento } = await import(
      '../../components/blueprint/PainelOrcamento'
    );
    const { ConfirmProvider } = await import('../../components/ui/confirm');
    render(
      <ConfirmProvider>
        <PainelOrcamento study={study} revisao={0} dirty />
      </ConfirmProvider>,
    );

    expect(await screen.findByText(/Nenhuma versão publicada ainda/i)).toBeInTheDocument();
    expect(screen.queryByText(/usa a versão 0/i)).not.toBeInTheDocument();
  });
});


/**
 * A TRAVA DO ORÇAMENTO FECHADO (06/09/2026).
 *
 * Até esta data `aplicarNoProjeto` lia `projects.budget`, substituía as linhas
 * do prefixo `bp:` e gravava — sem olhar para `settings.budgetStatus`. A tela de
 * Orçamento trava a edição quando o status é 'Fechado' (`BudgetEditor`,
 * `isLocked`), então a pessoa fechava o orçamento, o editor travava, e
 * republicar a planta reescrevia por baixo: dinheiro mudando em silêncio.
 *
 * A trava de verdade é do SERVIÇO — e é ela que impede o dano mesmo se outra
 * tela chamar. O que estes casos cobrem é a outra metade: avisar ANTES, para
 * ninguém montar o de-para, conferir a prévia e só descobrir no clique.
 */
describe('PainelOrcamento · orçamento fechado', () => {
  const UMA_LINHA = {
    entries: [
      {
        id: 'bp:std_1:camada:c1',
        sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 },
        quantity: 10.97,
        phase: '',
        group: 'Planta Inteligente',
      },
    ],
    divergencias: [],
    contexto: CONTEXTO,
    totalEstimado: 548.5,
    cobertura: COBERTURA,
  };

  async function comPrevia() {
    preverLancamentos.mockResolvedValue(UMA_LINHA);
    await montar({ project_id: 'prj_1' });
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    return screen.findByRole('button', { name: /aplicar no orçamento/i });
  }

  it('AVISA e desabilita quando o destino está fechado', async () => {
    orcamentoFechado.mockResolvedValue(true);
    const aplicar = await comPrevia();

    await waitFor(() => expect(aplicar).toBeDisabled());
    // O aviso diz o que fazer, não só que não dá: sem a saída, quem lê fica sem
    // ação — e a saída é deliberadamente FORA daqui.
    expect(screen.getByText(/reabra-o na tela de Orçamento/i)).toBeInTheDocument();
  });

  it('e o serviço NÃO é chamado — a tela não tenta e falha depois', async () => {
    orcamentoFechado.mockResolvedValue(true);
    const aplicar = await comPrevia();
    await waitFor(() => expect(aplicar).toBeDisabled());

    await userEvent.click(aplicar).catch(() => {});
    expect(aplicarNoProjeto).not.toHaveBeenCalled();
  });

  it('em andamento continua aplicando — nada regrediu', async () => {
    orcamentoFechado.mockResolvedValue(false);
    const aplicar = await comPrevia();

    await waitFor(() => expect(aplicar).toBeEnabled());
    expect(screen.queryByText(/reabra-o na tela de Orçamento/i)).not.toBeInTheDocument();
    await userEvent.click(aplicar);
    await waitFor(() => expect(aplicarNoProjeto).toHaveBeenCalled());
  });

  it('se a CONSULTA falhar, a tela não trava — a trava do serviço basta', async () => {
    // Bloquear por uma leitura que caiu seria pior que deixar seguir: o serviço
    // recusa de qualquer jeito, e um botão desabilitado sem motivo visível é
    // indistinguível de defeito.
    orcamentoFechado.mockRejectedValue(new Error('rede'));
    const aplicar = await comPrevia();

    await waitFor(() => expect(aplicar).toBeEnabled());
    expect(screen.queryByText(/reabra-o na tela de Orçamento/i)).not.toBeInTheDocument();
  });

});

describe('PainelOrcamento · cobertura', () => {
  /**
   * COBERTURA (P2.55) — o silêncio que o bloco quebra.
   *
   * ⚠️ O total da prévia soma o que TEM item. O que a planta mede e ninguém
   * mapeou não aparece nem como divergência, e sem este bloco o total pareceria
   * completo.
   */
  it('diz quantas medidas têm preço e lista o que ficou fora, da maior para a menor', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 1000,
      cobertura: {
        linhas: [],
        medidasComQuantidade: 3,
        comPreco: 1,
        totalEstimado: 1000,
        faltando: [
          { medidaId: 'AREA_PAREDE_DUAS_FACES', rotulo: 'Área de parede (duas faces)', dimensao: 'M2', quantidade: 1240, estado: 'SEM_MAPEAMENTO', itemCode: '', precoUnitario: null, valor: null },
          { medidaId: 'CONTAGEM_PORTAS', rotulo: 'Portas', dimensao: 'UN', quantidade: 35, estado: 'ITEM_AUSENTE', itemCode: '99999', precoUnitario: null, valor: null },
        ],
      },
    });

    await montar();
    await userEvent.setup().click(await screen.findByRole('button', { name: /prévia/i }));
    const bloco = await screen.findByTestId('cobertura-orcamento');
    expect(bloco).toHaveTextContent('1 de 3 medida(s) da planta têm preço');
    const lista = within(bloco).getByTestId('cobertura-faltando');
    // A maior quantidade primeiro — é o que prioriza.
    expect(lista.textContent).toMatch(/Área de parede[\s\S]*Portas/);
    expect(lista).toHaveTextContent('1.240 m2');
    expect(lista).toHaveTextContent('sem item vinculado');
    // O item que existe no de-para mas sumiu do catálogo aparece com o código.
    expect(lista).toHaveTextContent('item fora do catálogo (99999)');
  });
});

/**
 * VINCULAR ITEM DIRETO DA LINHA (P2.56).
 *
 * O caminho antigo (escolher a medida no select e digitar o código) continua.
 * O que se trava aqui é o atalho: quem leu "Área de parede 556 m² · sem item"
 * não deveria reencontrar a medida numa lista de 40 nem inventar o termo de
 * busca.
 */
describe('PainelOrcamento · vincular item pela cobertura', () => {
  const COM_FALTA = {
    entries: [],
    divergencias: [],
    contexto: CONTEXTO,
    totalEstimado: 0,
    cobertura: {
      linhas: [],
      medidasComQuantidade: 1,
      comPreco: 0,
      totalEstimado: 0,
      faltando: [
        { medidaId: 'COMPRIMENTO_RODAPE', rotulo: 'Comprimento de rodapé', dimensao: 'M', quantidade: 109, estado: 'SEM_MAPEAMENTO', itemCode: '', precoUnitario: null, valor: null },
      ],
    },
  };

  it('abre o catálogo com o TERMO da medida e salva o de-para com a medida certa', async () => {
    const user = userEvent.setup();
    preverLancamentos.mockResolvedValue(COM_FALTA);
    await montar();
    await user.click(await screen.findByRole('button', { name: /prévia/i }));

    await user.click(await screen.findByRole('button', { name: /Vincular item a Comprimento de rodap/ }));
    // ⚠️ O catálogo abre buscando "RODAPE", não vazio.
    expect(screen.getByTestId('termo-do-catalogo')).toHaveTextContent('RODAPÉ');

    await user.click(screen.getByRole('button', { name: /escolher-item-dubl/ }));
    await waitFor(() => expect(saveMapping).toHaveBeenCalled());
    expect(saveMapping.mock.calls[0][0]).toMatchObject({ medida: 'COMPRIMENTO_RODAPE', item_code: '87251', active: true });
  });
});

describe('PainelOrcamento · bloco das partes da esquadria (frente 3a)', () => {
  it('a prévia mostra as partes da esquadria num bloco próprio, separado das outras linhas', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [
        { id: 'bp:std_1:esquadria:p1', sinapiItem: { code: 'KIT-PORTA', description: 'Porta', unit: 'UN', price: 50 }, quantity: 2, phase: '', group: 'Esquadrias' },
        { id: 'bp:std_1:esquadria-parte:VIDRO:VID-6', sinapiItem: { code: 'VID-6', description: 'Vidro', unit: 'M2', price: 50 }, quantity: 2.87, phase: '', group: 'Esquadrias — partes' },
      ],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 243.5,
      cobertura: COBERTURA,
    });
    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    const bloco = await screen.findByRole('rowheader', { name: 'Esquadrias — partes' });
    const linhas = screen.getAllByRole('row');
    const i = linhas.findIndex((r) => r.contains(bloco));
    expect(linhas[i + 1]).toHaveTextContent('VID-6');
    expect(linhas.slice(0, i).some((r) => /KIT-PORTA/.test(r.textContent ?? ''))).toBe(true);
  });
});

describe('PainelOrcamento · bloco das peças do guarda-corpo', () => {
  it('a prévia mostra as peças do guarda-corpo num bloco próprio, depois do das partes da esquadria', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [
        { id: 'bp:std_1:guarda-corpo-peca:REPETIDA:MT-1', sinapiItem: { code: 'MT-1', description: 'Montante', unit: 'UN', price: 30 }, quantity: 3, phase: '', group: 'Guarda-corpos — peças' },
        { id: 'bp:std_1:esquadria-parte:VIDRO:VID-6', sinapiItem: { code: 'VID-6', description: 'Vidro', unit: 'M2', price: 50 }, quantity: 2.87, phase: '', group: 'Esquadrias — partes' },
        { id: 'bp:std_1:esquadria:p1', sinapiItem: { code: 'KIT-PORTA', description: 'Porta', unit: 'UN', price: 50 }, quantity: 2, phase: '', group: 'Esquadrias' },
      ],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 333.5,
      cobertura: COBERTURA,
    });
    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    const pecas = await screen.findByRole('rowheader', { name: 'Guarda-corpos — peças' });
    const partes = screen.getByRole('rowheader', { name: 'Esquadrias — partes' });
    const linhas = screen.getAllByRole('row');
    const i = linhas.findIndex((r) => r.contains(pecas));
    expect(linhas[i + 1]).toHaveTextContent('MT-1');
    expect(linhas.findIndex((r) => r.contains(partes))).toBeLessThan(i);
    expect(linhas.slice(0, i).some((r) => /KIT-PORTA/.test(r.textContent ?? ''))).toBe(true);
  });
});

describe('PainelOrcamento · bloco das partes da escada (frente 3c, entrega 2)', () => {
  it('a prévia mostra as partes da escada num bloco próprio, depois das peças do guarda-corpo', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [
        { id: 'bp:std_1:escada-parte:DEGRAU:GR', sinapiItem: { code: 'GR', description: 'Granito', unit: 'M2', price: 80 }, quantity: 4.2, phase: '', group: 'Escadas — partes' },
        { id: 'bp:std_1:guarda-corpo-peca:REPETIDA:MT-1', sinapiItem: { code: 'MT-1', description: 'Montante', unit: 'UN', price: 30 }, quantity: 3, phase: '', group: 'Guarda-corpos — peças' },
        { id: 'bp:std_1:esquadria:p1', sinapiItem: { code: 'KIT-PORTA', description: 'Porta', unit: 'UN', price: 50 }, quantity: 2, phase: '', group: 'Esquadrias' },
      ],
      divergencias: [],
      contexto: CONTEXTO,
      totalEstimado: 526,
      cobertura: COBERTURA,
    });
    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    const escada = await screen.findByRole('rowheader', { name: 'Escadas — partes' });
    const pecas = screen.getByRole('rowheader', { name: 'Guarda-corpos — peças' });
    const linhas = screen.getAllByRole('row');
    const i = linhas.findIndex((r) => r.contains(escada));
    expect(linhas[i + 1]).toHaveTextContent('GR');
    expect(linhas.findIndex((r) => r.contains(pecas))).toBeLessThan(i);
    expect(linhas.slice(0, i).some((r) => /KIT-PORTA/.test(r.textContent ?? ''))).toBe(true);
  });
});

describe('PainelOrcamento · divergência parcial (rampa fora de uma linha gerada, 12/12/2026)', () => {
  it('a rampa que ficou fora NÃO conta como linha recusada: vai num aviso à parte; a recusa de verdade segue contada', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [
        { id: 'bp:std_1:escada-parte:DEGRAU:GR', sinapiItem: { code: 'GR', description: 'Granito', unit: 'UN', price: 80 }, quantity: 15, phase: '', group: 'Escadas — partes' },
      ],
      divergencias: [
        { mapeamentoId: 'escada-parte:DEGRAU:GR:rampa', medida: 'ESCADA', itemCode: 'GR', motivo: 'rampa: a rampa só se mede em m², mas o item GR (degrau) é cotado em "UN".', parcial: true },
        { mapeamentoId: 'map_1', medida: 'AREA_PISO', itemCode: '87251', motivo: '"Área de piso" produz M2, mas o item 87251 é cotado em "M". Nenhuma linha foi gerada.' },
      ],
      contexto: CONTEXTO,
      totalEstimado: 1200,
      cobertura: COBERTURA,
    });
    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    expect(await screen.findByText(/1 linha\(s\) recusada\(s\)/i)).toBeInTheDocument();
    expect(screen.getByText(/1 linha\(s\) gerada\(s\) com parte de fora/i)).toBeInTheDocument();
    expect(screen.getByText(/a rampa só se mede em m²/)).toBeInTheDocument();
  });

  it('só divergência parcial: nenhum "recusada"', async () => {
    preverLancamentos.mockResolvedValue({
      entries: [
        { id: 'bp:std_1:escada-parte:DEGRAU:GR', sinapiItem: { code: 'GR', description: 'Granito', unit: 'UN', price: 80 }, quantity: 15, phase: '', group: 'Escadas — partes' },
      ],
      divergencias: [
        { mapeamentoId: 'escada-parte:DEGRAU:GR:rampa', medida: 'ESCADA', itemCode: 'GR', motivo: 'rampa: a rampa só se mede em m².', parcial: true },
      ],
      contexto: CONTEXTO,
      totalEstimado: 1200,
      cobertura: COBERTURA,
    });
    await montar();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    expect(await screen.findByText(/com parte de fora/i)).toBeInTheDocument();
    expect(screen.queryByText(/recusada/i)).toBeNull();
  });
});

describe('PainelOrcamento · destino pelo Empreendimento (F1)', () => {
  it('planta do Empreendimento com UM orçamento na obra: mostra o caminho e confirma num clique', async () => {
    carregarDestinoDaPlanta.mockImplementation(async ({ project_id }: { project_id: string | null }) =>
      project_id
        ? { situacao: 'VINCULADO', empreendimento: EMP, obra: OBRA, orcamentos: [], orcamento: { id: 'orc_1', name: 'Garden' }, legadoObra: false }
        : { situacao: 'CONFIRMAR', empreendimento: EMP, obra: OBRA, orcamentos: [{ id: 'orc_1', name: 'Garden' }], orcamento: { id: 'orc_1', name: 'Garden' }, legadoObra: false },
    );
    setStudyProject.mockResolvedValue({ ...study, project_id: 'orc_1' });
    await montar();
    const user = userEvent.setup();

    const secao = await screen.findByTestId('destino-do-orcamento');
    expect(within(secao).getByText('011 - Garden Cambuhy › Garden Cambuhy › Garden')).toBeInTheDocument();
    await user.click(within(secao).getByRole('button', { name: /usar este orçamento/i }));

    await waitFor(() => expect(setStudyProject).toHaveBeenCalledWith('std_1', 'orc_1'));
    expect(await screen.findByText(/Destino:/)).toBeInTheDocument();
    expect(await screen.findByText(/vinculada ao orçamento "Garden"/)).toBeInTheDocument();
  });

  it('obra sem orçamento: cria pendurado na obra (nome sugerido) e já vincula', async () => {
    carregarDestinoDaPlanta.mockImplementation(async ({ project_id }: { project_id: string | null }) =>
      project_id
        ? { situacao: 'VINCULADO', empreendimento: EMP, obra: OBRA, orcamentos: [], orcamento: { id: 'orc_novo', name: 'Garden Cambuhy — Planta' }, legadoObra: false }
        : { situacao: 'CRIAR_ORCAMENTO', empreendimento: EMP, obra: OBRA, orcamentos: [], orcamento: null, legadoObra: false },
    );
    criarOrcamentoDaObra.mockResolvedValue({ id: 'orc_novo', name: 'Garden Cambuhy — Planta' });
    setStudyProject.mockResolvedValue({ ...study, project_id: 'orc_novo' });
    await montar();
    const user = userEvent.setup();

    expect(await screen.findByLabelText(/nome do novo orçamento/i)).toHaveValue('Garden Cambuhy — Planta');
    await user.click(screen.getByRole('button', { name: /criar orçamento/i }));

    await waitFor(() => expect(criarOrcamentoDaObra).toHaveBeenCalledWith('obra_1', 'Garden Cambuhy — Planta'));
    await waitFor(() => expect(setStudyProject).toHaveBeenCalledWith('std_1', 'orc_novo'));
  });

  it('nome vazio: Criar desligado e diz por quê', async () => {
    carregarDestinoDaPlanta.mockResolvedValue({ situacao: 'CRIAR_ORCAMENTO', empreendimento: EMP, obra: OBRA, orcamentos: [], orcamento: null, legadoObra: false });
    await montar();
    const user = userEvent.setup();
    await user.clear(await screen.findByLabelText(/nome do novo orçamento/i));
    const botao = screen.getByRole('button', { name: /criar orçamento/i });
    expect(botao).toBeDisabled();
    expect(botao.parentElement).toHaveAttribute('title', 'Dê um nome ao orçamento');
  });

  it('Empreendimento sem obra: não cria obra aqui, aponta o Empreendimento', async () => {
    carregarDestinoDaPlanta.mockResolvedValue({ situacao: 'SEM_OBRA', empreendimento: EMP, obra: null, orcamentos: [], orcamento: null, legadoObra: false });
    await montar();
    const link = await screen.findByRole('link', { name: /abrir o empreendimento/i });
    expect(link).toHaveAttribute('href', '#/empreendimentos?id=emp_1');
    expect(screen.queryByRole('button', { name: /criar orçamento/i })).not.toBeInTheDocument();
  });

  it('vínculo antigo com a OBRA: avisa e pede confirmar o orçamento — Aplicar não vai para a obra', async () => {
    carregarDestinoDaPlanta.mockResolvedValue({ situacao: 'CONFIRMAR', empreendimento: null, obra: OBRA, orcamentos: [{ id: 'orc_1', name: 'Garden' }], orcamento: { id: 'orc_1', name: 'Garden' }, legadoObra: true });
    preverLancamentos.mockResolvedValue({
      entries: [{ id: 'bp:std_1:camada:c1', sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 }, quantity: 1, phase: '', group: 'G' }],
      divergencias: [], contexto: CONTEXTO, totalEstimado: 50, cobertura: COBERTURA,
    });
    await montar({ project_id: 'obra_1' });
    expect(await screen.findByText(/estava ligada à obra/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    expect(await screen.findByRole('button', { name: /aplicar no orçamento/i })).toBeDisabled();
  });

  it('vários orçamentos na obra: escolhe na lista da obra (não na da organização)', async () => {
    carregarDestinoDaPlanta.mockResolvedValue({
      situacao: 'ESCOLHER', empreendimento: EMP, obra: OBRA,
      orcamentos: [{ id: 'a', name: 'Executivo' }, { id: 'b', name: 'Torre B' }], orcamento: null, legadoObra: false,
    });
    await montar();
    expect(await screen.findByRole('option', { name: 'Executivo' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Residencial Alfa' })).not.toBeInTheDocument();
    expect(listOrcamentosDaOrganizacao).not.toHaveBeenCalled();
  });
});

/**
 * O QUE O ENVIO TIRA E JÁ TINHA COISA PENDURADA (F2, 13/12/2026).
 *
 * Reenviar a planta substitui as linhas que ela gerou antes. A que volta com o mesmo id não perde nada;
 * a que SOME deixa o item de contrato, a compra ou o cronograma apontando para nada. A tela tem de dizer
 * isso antes do clique — e o clique tem de pedir confirmação.
 */
describe('PainelOrcamento · linhas que saem com vínculo', () => {
  const PREVIA = {
    entries: [{ id: 'bp:std_1:camada:c1', sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 }, quantity: 1, phase: '', group: 'G' }],
    divergencias: [], contexto: CONTEXTO, totalEstimado: 50, cobertura: COBERTURA,
  };
  const SAEM = [
    { id: 'bp:std_1:map_9:total', descricao: 'Alvenaria antiga', vinculos: ['contrato', 'cronograma'] },
    { id: 'bp:std_1:map_8:total', descricao: 'Forro de gesso', vinculos: ['compras'] },
  ];

  async function comPrevia() {
    preverLancamentos.mockResolvedValue(PREVIA);
    await montar({ project_id: 'prj_1' });
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    return screen.findByRole('button', { name: /aplicar no orçamento/i });
  }

  it('confere o destino com as linhas da prévia, no escopo do derivado', async () => {
    await comPrevia();
    await waitFor(() => expect(linhasQueSaemComVinculo).toHaveBeenCalledWith('prj_1', PREVIA.entries, 'std_1', 'DIRETO'));
  });

  it('lista o que sai com vínculo ANTES do clique, e o clique pede confirmação', async () => {
    linhasQueSaemComVinculo.mockResolvedValue(SAEM);
    const aplicar = await comPrevia();

    const bloco = await screen.findByTestId('saem-com-vinculo');
    expect(within(bloco).getByText(/2 linha\(s\) saem do orçamento com vínculo: 1 em contrato, 1 no plano de compras, 1 no cronograma/)).toBeInTheDocument();
    expect(within(bloco).getByText(/Alvenaria antiga · contrato, cronograma/)).toBeInTheDocument();

    await waitFor(() => expect(aplicar).toBeEnabled());
    await userEvent.click(aplicar);
    const dialogo = await screen.findByRole('dialog');
    // Cancelar: nada é gravado.
    await userEvent.click(within(dialogo).getByRole('button', { name: /cancelar/i }));
    expect(aplicarNoProjeto).not.toHaveBeenCalled();

    await userEvent.click(aplicar);
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /aplicar no orçamento/i }));
    await waitFor(() => expect(aplicarNoProjeto).toHaveBeenCalledTimes(1));
  });

  it('sem nada pendurado, aplica direto — sem pergunta à toa', async () => {
    const aplicar = await comPrevia();
    await waitFor(() => expect(aplicar).toBeEnabled());
    await userEvent.click(aplicar);
    await waitFor(() => expect(aplicarNoProjeto).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('saem-com-vinculo')).not.toBeInTheDocument();
  });

  it('se a conferência CAIR, não afirma "nada pendurado": avisa e pede confirmação', async () => {
    linhasQueSaemComVinculo.mockRejectedValue(new Error('rede'));
    const aplicar = await comPrevia();
    expect(await screen.findByText(/Não deu para conferir o que sai do orçamento/i)).toBeInTheDocument();
    await waitFor(() => expect(aplicar).toBeEnabled());
    await userEvent.click(aplicar);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(aplicarNoProjeto).not.toHaveBeenCalled();
  });

  it('enquanto confere, Aplicar fica desligado e diz por quê', async () => {
    linhasQueSaemComVinculo.mockReturnValue(new Promise(() => {}));
    const aplicar = await comPrevia();
    expect(aplicar).toBeDisabled();
    expect(aplicar.parentElement).toHaveAttribute('title', expect.stringMatching(/conferindo o que sai/i));
  });
});

/**
 * F3 (13/12/2026) — sugerir e confirmar o de-para. O app PROPÕE item e etapa; nada é gravado antes de "Confirmar
 * selecionadas", e confirmar refaz a prévia (a cobertura sobe na tela).
 */
describe('PainelOrcamento · sugerir e confirmar o de-para (F3)', () => {
  const FALTA = {
    entries: [],
    divergencias: [],
    contexto: CONTEXTO,
    totalEstimado: 0,
    cobertura: {
      linhas: [],
      medidasComQuantidade: 2,
      comPreco: 0,
      totalEstimado: 0,
      faltando: [
        { medidaId: 'AREA_PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 120, estado: 'SEM_MAPEAMENTO', itemCode: '', precoUnitario: null, valor: null },
        { medidaId: 'AREA_TELHADO', rotulo: 'Área de telhado', dimensao: 'M2', quantidade: 80, estado: 'SEM_MAPEAMENTO', itemCode: '', precoUnitario: null, valor: null },
      ],
    },
  };
  const EAP = [{ id: 'g', name: 'EAP Padrão', phases: [{ id: 'f9', name: '9 Revestimentos', subPhases: [] }] }];
  const SUGESTAO = {
    wbs: EAP,
    puladas: [{ medidaId: 'VOLUME_ALVENARIA', rotulo: 'Volume de alvenaria', porque: 'as camadas das paredes já têm código' }],
    sugestoes: [
      { medidaId: 'AREA_PISO', rotulo: 'Área de piso', dimensao: 'M2', quantidade: 120, item: { code: '1002', description: 'CONTRAPISO E=4CM', unit: 'M2', price: 40 }, semItemPorque: null, palpite: 'FORTE', etapa: { budget_group: 'EAP Padrão', phase: '9 Revestimentos', nova: false } },
      { medidaId: 'AREA_TELHADO', rotulo: 'Área de telhado', dimensao: 'M2', quantidade: 80, item: null, semItemPorque: 'a busca no catálogo não achou item', palpite: null, etapa: { budget_group: 'EAP Padrão', phase: 'Cobertura', nova: true } },
    ],
  };

  async function comSugestao() {
    const user = userEvent.setup();
    preverLancamentos.mockResolvedValue(FALTA);
    sugerirDePara.mockResolvedValue(SUGESTAO);
    confirmarSugestoes.mockImplementation(async (_org: string, c: unknown[]) => c.length);
    await montar({ project_id: 'prj_1' });
    await user.click(await screen.findByRole('button', { name: /prévia/i }));
    const sugerir = await screen.findByRole('button', { name: 'Sugerir itens (2)' });
    await waitFor(() => expect(sugerir).toBeEnabled());
    await user.click(sugerir);
    return { user, lista: await screen.findByTestId('sugestoes-do-de-para') };
  }

  it('propõe pelo destino; a sugestão sem item não marca e o pulado diz por quê; nada é gravado antes de confirmar', async () => {
    const { lista } = await comSugestao();
    expect(sugerirDePara).toHaveBeenCalledWith(FALTA, 'prj_1');
    expect(within(lista).getByText(/1002 · CONTRAPISO E=4CM · M2/)).toBeInTheDocument();
    expect(within(lista).getByRole('checkbox', { name: 'Confirmar Área de piso' })).toBeChecked();
    expect(within(lista).getByRole('checkbox', { name: 'Confirmar Área de telhado' })).toBeDisabled();
    expect(within(lista).getByText(/Sem sugestão: a busca no catálogo não achou item/)).toBeInTheDocument();
    expect(within(within(lista).getByRole('combobox', { name: 'Etapa de Área de telhado' })).getByRole('option', { name: 'EAP Padrão › Cobertura (nova)' })).toBeInTheDocument();
    expect(within(lista).getByTestId('sugestoes-puladas')).toHaveTextContent(/Volume de alvenaria \(as camadas das paredes já têm código\)/);
    expect(confirmarSugestoes).not.toHaveBeenCalled();
    expect(saveMapping).not.toHaveBeenCalled();
  });

  it('confirma as marcadas com item e etapa escolhidos, e refaz a prévia', async () => {
    const { user, lista } = await comSugestao();
    // Escolhe item para o telhado pelo catálogo (dublê devolve 87251) e muda a etapa do piso.
    await user.click(within(lista).getByRole('button', { name: 'Escolher item' }));
    await user.click(screen.getByRole('button', { name: /escolher-item-dubl/ }));
    await user.selectOptions(within(lista).getByRole('combobox', { name: 'Etapa de Área de piso' }), 'EAP Padrão\u0000Cobertura');
    const confirmar = within(lista).getByRole('button', { name: 'Confirmar selecionadas (2)' });
    preverLancamentos.mockClear();
    await user.click(confirmar);

    await waitFor(() => expect(confirmarSugestoes).toHaveBeenCalled());
    expect(confirmarSugestoes.mock.calls[0]).toEqual([
      'org_1',
      [
        { medidaId: 'AREA_PISO', itemCode: '1002', budget_group: 'EAP Padrão', phase: 'Cobertura' },
        { medidaId: 'AREA_TELHADO', itemCode: '87251', budget_group: 'EAP Padrão', phase: 'Cobertura' },
      ],
    ]);
    await waitFor(() => expect(preverLancamentos).toHaveBeenCalled());
    expect(await screen.findByText(/2 de-para gravado\(s\); a prévia foi refeita/)).toBeInTheDocument();
  });

  it('palpite FRACO vem desmarcado e avisa; escolher o item à mão marca e tira o aviso', async () => {
    const user = userEvent.setup();
    preverLancamentos.mockResolvedValue(FALTA);
    sugerirDePara.mockResolvedValue({
      ...SUGESTAO,
      sugestoes: [{ ...SUGESTAO.sugestoes[0], item: { code: '9', description: 'FORMAS PLASTICAS', unit: 'M2', price: 1 }, palpite: 'FRACO' }],
    });
    await montar({ project_id: 'prj_1' });
    await user.click(await screen.findByRole('button', { name: /prévia/i }));
    const sugerir = await screen.findByRole('button', { name: 'Sugerir itens (2)' });
    await waitFor(() => expect(sugerir).toBeEnabled());
    await user.click(sugerir);
    const lista = await screen.findByTestId('sugestoes-do-de-para');
    expect(within(lista).getByRole('checkbox', { name: 'Confirmar Área de piso' })).not.toBeChecked();
    expect(within(lista).getByText(/Palpite fraco/)).toBeInTheDocument();
    await user.click(within(lista).getByRole('button', { name: 'Trocar item' }));
    await user.click(screen.getByRole('button', { name: /escolher-item-dubl/ }));
    expect(within(lista).getByRole('checkbox', { name: 'Confirmar Área de piso' })).toBeChecked();
    expect(within(lista).queryByText(/Palpite fraco/)).toBeNull();
  });

  it('item sem preço na referência: o fraco diz POR QUÊ e a tela avisa que a linha entraria com R$ 0', async () => {
    const user = userEvent.setup();
    preverLancamentos.mockResolvedValue(FALTA);
    sugerirDePara.mockResolvedValue({
      ...SUGESTAO,
      sugestoes: [{ ...SUGESTAO.sugestoes[0], item: { code: '106218', description: 'GUARDA-CORPO DE VIDRO', unit: 'M2', price: 0 }, palpite: 'FRACO', fracoPorque: 'o item não tem preço na referência do orçamento' }],
    });
    await montar({ project_id: 'prj_1' });
    await user.click(await screen.findByRole('button', { name: /prévia/i }));
    const sugerir = await screen.findByRole('button', { name: 'Sugerir itens (2)' });
    await waitFor(() => expect(sugerir).toBeEnabled());
    await user.click(sugerir);
    const lista = await screen.findByTestId('sugestoes-do-de-para');
    expect(within(lista).getByRole('checkbox', { name: 'Confirmar Área de piso' })).not.toBeChecked();
    expect(within(lista).getByText(/Palpite fraco: o item não tem preço na referência do orçamento/)).toBeInTheDocument();
    expect(within(lista).getByText(/a linha entraria com R\$ 0/)).toBeInTheDocument();
  });

  it('sem nenhuma marcada, Confirmar fica desligado e diz por quê', async () => {
    const { user, lista } = await comSugestao();
    await user.click(within(lista).getByRole('checkbox', { name: 'Confirmar Área de piso' }));
    const confirmar = within(lista).getByRole('button', { name: 'Confirmar selecionadas (0)' });
    expect(confirmar).toBeDisabled();
    expect(confirmar.parentElement).toHaveAttribute('title', 'Marque ao menos uma sugestão com item');
  });

  it('sem orçamento de destino, Sugerir fica desligado dizendo por quê', async () => {
    const user = userEvent.setup();
    preverLancamentos.mockResolvedValue(FALTA);
    await montar();
    await user.click(await screen.findByRole('button', { name: /prévia/i }));
    const sugerir = await screen.findByRole('button', { name: 'Sugerir itens (2)' });
    expect(sugerir).toBeDisabled();
    expect(sugerir.parentElement).toHaveAttribute('title', expect.stringMatching(/Escolha o orçamento de destino/));
  });

  it('"Vincular item" à mão grava a etapa da EAP do destino, não mais fase vazia', async () => {
    const user = userEvent.setup();
    eapDoOrcamento.mockResolvedValue(EAP);
    preverLancamentos.mockResolvedValue(FALTA);
    await montar({ project_id: 'prj_1' });
    await waitFor(() => expect(eapDoOrcamento).toHaveBeenCalledWith('prj_1'));
    await user.click(await screen.findByRole('button', { name: /prévia/i }));
    await user.click(await screen.findByRole('button', { name: /Vincular item a Área de piso/ }));
    await user.click(screen.getByRole('button', { name: /escolher-item-dubl/ }));
    await waitFor(() => expect(saveMapping).toHaveBeenCalled());
    expect(saveMapping.mock.calls[0][0]).toMatchObject({ medida: 'AREA_PISO', budget_group: 'EAP Padrão', phase: '9 Revestimentos' });
  });
});

/**
 * F4 (13/12/2026) — o MESMO painel aberto pelo botão "Planta" do orçamento. Aplicar grava no estado do editor
 * (o auto-save leva ao banco); gravar direto no banco com o editor aberto perderia para esse auto-save.
 */
describe('PainelOrcamento · aberto no orçamento (F4)', () => {
  const PREVIA = {
    entries: [{ id: 'bp:std_1:camada:c1', sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 }, quantity: 10, phase: '', group: 'Planta Inteligente' }],
    divergencias: [],
    contexto: CONTEXTO,
    totalEstimado: 10,
    cobertura: COBERTURA,
  };

  async function montarNoEditor(orcamentoId: string, aplicar = vi.fn(() => ({ removidas: 2, adicionadas: 1 }))) {
    const { default: PainelOrcamento } = await import('../../components/blueprint/PainelOrcamento');
    const { ConfirmProvider } = await import('../../components/ui/confirm');
    render(
      <ConfirmProvider>
        <PainelOrcamento study={{ ...study, project_id: 'prj_1' }} revisao={1} dirty={false} noEditor={{ orcamentoId, aplicar }} />
      </ConfirmProvider>,
    );
    await waitFor(() => expect(listMappings).toHaveBeenCalled());
    return aplicar;
  }

  it('aplicar vai ao EDITOR (não ao banco), registra a auditoria e diz "no orçamento aberto"', async () => {
    preverLancamentos.mockResolvedValue(PREVIA);
    const aplicar = await montarNoEditor('prj_1');
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    const botao = await screen.findByRole('button', { name: /aplicar no orçamento/i });
    await waitFor(() => expect(botao).toBeEnabled());
    await userEvent.click(botao);

    await waitFor(() => expect(aplicar).toHaveBeenCalledWith(PREVIA.entries, 'std_1'));
    expect(aplicarNoProjeto).not.toHaveBeenCalled();
    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'ORCAMENTO_ATUALIZADO', targetId: 'prj_1' }));
    expect(await screen.findByText(/no orçamento aberto, substituindo 2/i)).toBeInTheDocument();
  });

  it('F3 (5 níveis): prévia mista — o drawer lista e aplica só as DIRETAS; o de-para vai pela tela, e o painel diz isso', async () => {
    const DE_PARA = { id: 'bp:std_1:map_1:total', sinapiItem: { code: '87251', description: 'Piso', unit: 'M2', price: 50 }, quantity: 99, phase: '', group: 'Planta Inteligente' };
    preverLancamentos.mockResolvedValue({ ...PREVIA, entries: [...PREVIA.entries, DE_PARA], totalEstimado: 10 + 99 * 50 });
    const aplicar = await montarNoEditor('prj_1');
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    expect(await screen.findByTestId('de-para-pela-tela')).toHaveTextContent(/1 linha\(s\) das medidas do de-para .*Levantamento da Planta/);
    const botao = await screen.findByRole('button', { name: /aplicar no orçamento/i });
    await waitFor(() => expect(linhasQueSaemComVinculo).toHaveBeenCalledWith('prj_1', PREVIA.entries, 'std_1', 'DIRETO'));
    await waitFor(() => expect(botao).toBeEnabled());
    await userEvent.click(botao);
    await waitFor(() => expect(aplicar).toHaveBeenCalledWith(PREVIA.entries, 'std_1'));
  });

  it('a planta manda para OUTRO orçamento: Aplicar desligado, dizendo qual', async () => {
    preverLancamentos.mockResolvedValue(PREVIA);
    const aplicar = await montarNoEditor('prj_outro');
    await userEvent.click(screen.getByRole('button', { name: /prévia/i }));
    const botao = await screen.findByRole('button', { name: /aplicar no orçamento/i });
    await waitFor(() => expect(linhasQueSaemComVinculo).toHaveBeenCalled());
    expect(botao).toBeDisabled();
    expect(botao.parentElement).toHaveAttribute('title', expect.stringMatching(/vinculada ao orçamento "Residencial Alfa", não a este/));
    expect(aplicar).not.toHaveBeenCalled();
  });
});
