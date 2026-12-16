// @vitest-environment jsdom
/**
 * F4 (13/12/2026) — o lado da Engenharia da ponte Planta → Orçamento: a linha diz que veio da Planta, o
 * ribbon do orçamento abre o MESMO drawer da Planta (aplicando no editor aberto) e avisa quando a planta
 * publicou versão depois do último envio. Dados sintéticos — o repositório é público.
 */
import React, { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { DndContext } from '@dnd-kit/core';
import { SortableContext } from '@dnd-kit/sortable';
import type { BudgetEntry, ProjectSettings, WBSGroup } from '../../types';
import { ConfirmProvider } from '../../components/ui/confirm';

const carregarPlantaDoOrcamento = vi.fn();
vi.mock('../../services/plantaDoOrcamento', async (original) => ({
  ...(await original<typeof import('../../services/plantaDoOrcamento')>()),
  carregarPlantaDoOrcamento: (...a: unknown[]) => carregarPlantaDoOrcamento(...a),
}));

// O painel tem a sua suíte (PainelOrcamento.test.tsx); aqui ele é só o conteúdo do drawer "De-para" — desde a F3b
// nenhum envio sai dele.
vi.mock('../../components/blueprint/PainelOrcamento', () => ({
  default: (props: Record<string, unknown>) => <p>{`painel-de-para${'noEditor' in props || 'onAbrirNoOrcamento' in props ? ' com envio' : ''}`}</p>,
}));

// A tela do levantamento tem a suíte dela (TelaLevantamentoDaPlanta.test.tsx); aqui, um dublê com as saídas e o
// envio por nível: grava a linha da torre e tira a global, como o plano de uma troca de nível faria.
const POR_TORRE = {
  id: 'bp:std-1:map-1:torre~comum',
  group: 'Planta Inteligente',
  phase: '6 Revestimento',
  subPhase: '',
  quantity: 7,
  calculationMemory: { variables: { snapshot: 'snap-2' } },
} as unknown as BudgetEntry;
vi.mock('../../components/TelaLevantamentoDaPlanta', () => ({
  TelaLevantamentoDaPlanta: ({
    onVoltar,
    onAbrirDePara,
    aplicar,
    trocar,
    fechado,
    recarga,
  }: {
    trocar: (t: { tipo: 'ETAPA'; group: string; phase: string }, ids: Set<string>, versao: Map<string, BudgetEntry>, s: string) => { trocadas: number };
    recarga: number;
    onVoltar: () => void;
    onAbrirDePara: () => void;
    aplicar: (p: { por: BudgetEntry[]; tirar: string[] }, s: string) => { adicionadas: number; atualizadas: number; removidas: number };
    fechado: boolean;
  }) => {
    const [saida, setSaida] = React.useState('');
    return (
      <section aria-label="Levantamento da Planta">
        <p>{fechado ? 'tela-fechada' : 'tela-aberta'}</p>
        <p>{`recarga ${recarga}`}</p>
        <button
          type="button"
          onClick={() => {
            try {
              const r = aplicar({ por: [POR_TORRE], tirar: ['bp:std-1:map-1:total'] }, 'std-1');
              setSaida(`+${r.adicionadas} ~${r.atualizadas} -${r.removidas}`);
            } catch (e) {
              setSaida((e as Error).message);
            }
          }}
        >
          enviar-por-nível-dublê
        </button>
        <button
          type="button"
          onClick={() => {
            try {
              const r = trocar({ tipo: 'ETAPA', group: 'Alvenaria', phase: 'Reboco' }, new Set(['bp:std-1:map-1:total', 'manual']), new Map(), 'std-1');
              setSaida(`trocadas ${r.trocadas}`);
            } catch (e) {
              setSaida((e as Error).message);
            }
          }}
        >
          trocar-etapa-dublê
        </button>
        {saida && <p>{saida}</p>}
        <button type="button" onClick={onAbrirDePara}>
          De-para
        </button>
        <button type="button" onClick={onVoltar}>
          Voltar ao orçamento
        </button>
      </section>
    );
  },
}));

import { usePlantaNoOrcamento } from '../../components/PlantaNoOrcamento';
import { pedirAberturaDoLevantamento } from '../../utils/aberturaDoLevantamento';
import BudgetRibbon, { type BudgetRibbonProps } from '../../components/BudgetRibbon';
import { BudgetRow } from '../../components/BudgetRow';

const PLANTA = {
  study: { id: 'std-1', name: 'Planta Teste', organization_id: 'org-1', project_id: 'orc-1', status: 'PUBLICADO' },
  ligacao: 'VINCULADA',
  ultimoSnapshotId: 'snap-2',
  ultimaRevisao: 2,
};

const linha = (id: string, extra: Partial<BudgetEntry> = {}) =>
  ({ id, group: 'G', phase: 'F', subPhase: '', quantity: 1, ...extra }) as unknown as BudgetEntry;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  carregarPlantaDoOrcamento.mockResolvedValue(PLANTA);
});

/** O editor reduzido ao que o hook mexe: orçamento e settings em estado, como o AppRouter guarda. */
function Editor({ budgetInicial, settingsIniciais }: { budgetInicial: BudgetEntry[]; settingsIniciais: ProjectSettings }) {
  const [budget, setBudget] = useState(budgetInicial);
  const [settings, setSettings] = useState(settingsIniciais);
  const planta = usePlantaNoOrcamento({ projectId: 'orc-1', budget, settings, onUpdateBudget: setBudget, onUpdateSettings: setSettings });
  return (
    <ConfirmProvider>
      <button type="button" disabled={!planta.ribbon?.disponivel} title={planta.ribbon?.ajuda} onClick={planta.ribbon?.onAbrir}>
        Planta
      </button>
      {planta.ribbon?.versaoNova != null && (
        <button type="button" onClick={planta.ribbon.onAtualizar}>
          versão nova {planta.ribbon.versaoNova}
        </button>
      )}
      <p data-testid="ribbon-planta">{`${planta.ribbon?.nome ?? '-'} | ${planta.ribbon?.semVinculo ?? 'vinculada'}`}</p>
      <ul data-testid="linhas">{budget.map((e) => <li key={String(e.id)}>{String(e.id)}</li>)}</ul>
      <pre data-testid="eap">{JSON.stringify((settings.wbs as WBSGroup[]).map((g) => [g.name, g.phases.map((f) => f.name)]))}</pre>
      {planta.paineis}
    </ConfirmProvider>
  );
}

const SETTINGS = { wbs: [], linkedProjectId: 'obra-1' } as unknown as ProjectSettings;

describe('usePlantaNoOrcamento — o botão "Planta" do orçamento', () => {
  it('acha a planta pelo orçamento aberto (id, obra-pai e as linhas que já vieram dela)', async () => {
    const budget = [linha('manual'), linha('bp:std-1:velha', { calculationMemory: { variables: { snapshot: 'snap-1' } } })];
    render(<Editor budgetInicial={budget} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    expect(carregarPlantaDoOrcamento).toHaveBeenCalledWith({ id: 'orc-1', linkedProjectId: 'obra-1', budget });
    expect(screen.getByRole('button', { name: 'Planta' })).toHaveAttribute('title', expect.stringMatching(/Planta Teste/));
  });

  it('o nome da planta vai ao ribbon; a achada pelo Empreendimento diz que não é vínculo, e a dica explica', async () => {
    render(<Editor budgetInicial={[]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByTestId('ribbon-planta')).toHaveTextContent('Planta Teste | vinculada'));
  });

  it('planta achada só pelo Empreendimento da obra: o ribbon marca "não vinculada" e a dica diz por quê', async () => {
    carregarPlantaDoOrcamento.mockResolvedValue({ ...PLANTA, ligacao: 'PELO_EMPREENDIMENTO' });
    render(<Editor budgetInicial={[]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByTestId('ribbon-planta')).toHaveTextContent('Planta Teste | pelo empreendimento, não vinculada'));
    expect(screen.getByRole('button', { name: 'Planta' })).toHaveAttribute('title', expect.stringMatching(/não está vinculada a ele.*Analisar › Quantidades › Orçamento.*o levantamento por nível/));
  });

  it('sem planta: desligado, dizendo por quê e por onde vincular', async () => {
    carregarPlantaDoOrcamento.mockResolvedValue(null);
    render(<Editor budgetInicial={[]} settingsIniciais={SETTINGS} />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Planta' })).toHaveAttribute('title', expect.stringMatching(/Nenhuma planta .*Analisar › Quantidades › Orçamento/)),
    );
    expect(screen.getByRole('button', { name: 'Planta' })).toBeDisabled();
  });

  it('F3b: "De-para" abre o drawer só do de-para (sem envio); fechar faz a tela refazer a prévia', async () => {
    render(<Editor budgetInicial={[linha('manual')]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    expect(screen.getByText('recarga 0')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'De-para' }));
    const drawer = await screen.findByRole('dialog', { name: /De-para da planta/ });
    expect(within(drawer).getByText('painel-de-para')).toBeInTheDocument();
    await userEvent.click(within(drawer).getAllByRole('button', { name: /Fechar/ }).at(-1)!);
    expect(await screen.findByText('recarga 1')).toBeInTheDocument();
  });

  it('primeiro envio pela tela: a planta é procurada de novo SEM desmontar a tela (o aviso do que foi feito fica)', async () => {
    // Achado do roteiro de tela (13/12): a primeira linha da planta passa a citá-la, o hook procura a planta de novo
    // e, ao voltar a "procurando", o que estava aberto sumia e voltava zerado.
    render(<Editor budgetInicial={[linha('manual')]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    await userEvent.click(screen.getByRole('button', { name: 'enviar-por-nível-dublê' }));

    await waitFor(() => expect(carregarPlantaDoOrcamento).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    expect(screen.getByText('+1 ~0 -0')).toBeInTheDocument();
  });

  it('F3b: "Abrir no orçamento" da Planta — o orçamento pedido abre direto na tela, uma vez só', async () => {
    pedirAberturaDoLevantamento('orc-outro');
    const { unmount } = render(<Editor budgetInicial={[]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    // Pedido para OUTRO orçamento: este não abre a tela (e não consome o pedido alheio).
    expect(screen.queryByRole('region', { name: 'Levantamento da Planta' })).toBeNull();
    unmount();

    pedirAberturaDoLevantamento('orc-1');
    const segundo = render(<Editor budgetInicial={[]} settingsIniciais={SETTINGS} />);
    expect(await screen.findByRole('region', { name: 'Levantamento da Planta' })).toBeInTheDocument();
    segundo.unmount();

    render(<Editor budgetInicial={[]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    expect(screen.queryByRole('region', { name: 'Levantamento da Planta' })).toBeNull();
  });

  it('F2/F3: "Planta" abre a tela do levantamento (sem o drawer); "Voltar" fecha; "Atualizar" da versão nova também abre a tela', async () => {
    render(<Editor budgetInicial={[linha('bp:std-1:velha', { calculationMemory: { variables: { snapshot: 'snap-1' } } })]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    expect(screen.getByRole('button', { name: 'Planta' })).toHaveAttribute('title', expect.stringMatching(/levantamento por nível/));
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    expect(screen.getByRole('region', { name: 'Levantamento da Planta' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao orçamento' }));
    expect(screen.queryByRole('region', { name: 'Levantamento da Planta' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'versão nova 2' }));
    expect(screen.getByRole('region', { name: 'Levantamento da Planta' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('F3: o envio da tela grava por id — tira a global, põe a da torre — e não toca no resto (manual, medido, direto, outro nível)', async () => {
    const budget = [
      linha('manual'),
      linha('bp:std-1:map-1:total', { calculationMemory: { variables: { snapshot: 'snap-1' } } }),
      linha('bp:std-1:map-1:pav~L1'),
      linha('bp:std-1:med:forma-1'),
      linha('bp:std-1:camada:p1:c1'),
      linha('bp:std-9:map-1:total'),
    ];
    render(<Editor budgetInicial={budget} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    expect(screen.getByText('tela-aberta')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'enviar-por-nível-dublê' }));

    expect(await screen.findByText('+1 ~0 -1')).toBeInTheDocument();
    const ids = within(screen.getByTestId('linhas')).getAllByRole('listitem').map((li) => li.textContent);
    expect(ids).toEqual([
      'manual',
      'bp:std-1:map-1:pav~L1',
      'bp:std-1:med:forma-1',
      'bp:std-1:camada:p1:c1',
      'bp:std-9:map-1:total',
      'bp:std-1:map-1:torre~comum',
    ]);
    expect(screen.getByTestId('eap').textContent).toContain('["Planta Inteligente",["6 Revestimento"]]');
  });

  it('F3c: a troca da tela muda só a linha da planta deste orçamento (a manual não), e a etapa nova entra na EAP', async () => {
    render(<Editor budgetInicial={[linha('manual'), linha('bp:std-1:map-1:total')]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    await userEvent.click(screen.getByRole('button', { name: 'trocar-etapa-dublê' }));
    expect(await screen.findByText('trocadas 1')).toBeInTheDocument();
    // A manual fica em G › F; a da planta foi para Alvenaria › Reboco, que entrou na EAP.
    expect(screen.getByTestId('eap').textContent).toBe('[["G",["F"]],["Alvenaria",["Reboco"]]]');
  });

  it('F3: orçamento fechado — a tela recebe "fechado" e o envio dela recusa, nada muda', async () => {
    const budget = [linha('bp:std-1:map-1:total')];
    render(<Editor budgetInicial={budget} settingsIniciais={{ ...SETTINGS, budgetStatus: 'Fechado' } as ProjectSettings} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    expect(screen.getByText('tela-fechada')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'enviar-por-nível-dublê' }));
    expect(await screen.findByText(/fechado: reabra-o/)).toBeInTheDocument();
    expect(within(screen.getByTestId('linhas')).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['bp:std-1:map-1:total']);
  });

});

describe('BudgetRibbon — grupo Planta Inteligente e o aviso de versão nova', () => {
  const props = (planta: BudgetRibbonProps['planta']): BudgetRibbonProps =>
    ({
      rotuloBasePreco: 'SINAPI',
      isLocked: false,
      totalComBdi: 0,
      custoDireto: 0,
      bdi: 0,
      bdiZerado: false,
      pendencias: { itens: 0, semMemoria: 0, semClasse: 0 },
      nVersoes: 0,
      historicoVisivel: false,
      cpuViewMode: 'inline',
      mostrarNaturezas: false,
      telaCheia: false,
      planta,
      ...Object.fromEntries(
        ['onAbrirPendencias', 'onNovoGrupo', 'onExpandirTudo', 'onRecolherTudo', 'onModelosEap', 'onImportarEap', 'onExportarEap', 'onLimparEap', 'onBdi', 'onAlternarHistorico', 'onSalvarVersao', 'onParametrico', 'onOrcadoRealizado', 'onCpuViewMode', 'onAlternarNaturezas', 'onAlternarTelaCheia'].map((k) => [k, vi.fn()]),
      ),
    }) as BudgetRibbonProps;

  it('aba Orçamento: botão "Planta" desligado com o motivo', async () => {
    render(<BudgetRibbon {...props({ disponivel: false, ajuda: 'Nenhuma planta aqui', semVinculo: null, onAbrir: vi.fn(), onAtualizar: vi.fn(), versaoNova: null })} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Orçamento' }));
    const botao = screen.getByRole('button', { name: 'Planta' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Nenhuma planta aqui');
    expect(screen.queryByText('Planta: versão nova')).toBeNull();
  });

  it('o botão mostra o NOME da planta (não só na dica); sem vínculo, o grupo diz', async () => {
    render(<BudgetRibbon {...props({ disponivel: true, nome: 'Planta Teste', ajuda: 'ok', semVinculo: 'pelo empreendimento, não vinculada', onAbrir: vi.fn(), onAtualizar: vi.fn(), versaoNova: null })} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Orçamento' }));
    const botao = screen.getByRole('button', { name: 'Planta Planta Teste' });
    expect(botao).toHaveTextContent('Planta Teste');
    expect(screen.getByRole('group', { name: 'Planta Inteligente · pelo empreendimento, não vinculada' })).toContainElement(botao);
  });

  it('versão nova: aviso no topo com "Atualizar", que vai direto ao de-para e envio (não à tela do levantamento)', async () => {
    const onAbrir = vi.fn();
    const onAtualizar = vi.fn();
    render(<BudgetRibbon {...props({ disponivel: true, ajuda: 'ok', semVinculo: null, onAbrir, onAtualizar, versaoNova: 4 })} />);
    expect(screen.getByText('Planta: versão nova').parentElement).toHaveAttribute('title', expect.stringMatching(/versão 4 depois do último envio/));
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(onAtualizar).toHaveBeenCalledTimes(1);
    expect(onAbrir).not.toHaveBeenCalled();
  });
});

describe('BudgetRow — a coluna Base diz que a linha veio da Planta', () => {
  const montarLinha = (item: BudgetEntry) => {
    const noop = vi.fn();
    render(
      <ConfirmProvider>
        <DndContext>
          <SortableContext items={[String(item.id)]}>
            <table>
              <tbody>
                <BudgetRow
                  item={item}
                  itemIndex={0}
                  subIdDisplay="1.1.1"
                  onUpdateQuantity={noop}
                  onUpdatePrice={noop}
                  onUpdateBDI={noop}
                  onSaveComposition={noop}
                  onSaveToCustomDB={noop}
                  onDeleteItem={noop}
                  onDuplicateItem={noop}
                  globalBDI={0}
                />
              </tbody>
            </table>
          </SortableContext>
        </DndContext>
      </ConfirmProvider>,
    );
  };
  const sinapiItem = { code: '87251', description: 'Piso', unit: 'M2', price: 50, type: 'COMPOSITION' };

  it.each([
    ['bp:std-1:map-1:total', 'Planta', /gerada do quantitativo/],
    ['bp:std-1:med:forma-1', 'Planta · medido', /medida à mão/],
  ])('%s → "%s"', (id, rotulo, ajuda) => {
    montarLinha(linha(id, { sinapiItem } as Partial<BudgetEntry>));
    const marca = screen.getByText(rotulo);
    expect(marca).toHaveAttribute('title', expect.stringMatching(ajuda));
    expect(marca).toHaveClass('text-sm', 'font-normal');
  });

  it('linha digitada à mão: só a base (sem marca da Planta)', () => {
    montarLinha(linha('manual', { sinapiItem } as Partial<BudgetEntry>));
    expect(screen.queryByText(/^Planta/)).toBeNull();
  });
});
