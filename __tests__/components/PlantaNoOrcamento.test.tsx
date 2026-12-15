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
vi.mock('../../services/plantaDoOrcamento', () => ({
  carregarPlantaDoOrcamento: (...a: unknown[]) => carregarPlantaDoOrcamento(...a),
}));

// O painel tem a sua suíte (PainelOrcamento.test.tsx, "aberto no orçamento"); aqui basta um dublê que
// aplica como ele aplicaria: as linhas DIRETAS da prévia (o de-para vai pela tela, por nível — F3).
const NOVA = {
  id: 'bp:std-1:camada:p1:c1',
  group: 'Planta Inteligente',
  phase: '5 Alvenaria',
  subPhase: '',
  quantity: 12,
  calculationMemory: { variables: { snapshot: 'snap-2' } },
} as unknown as BudgetEntry;
vi.mock('../../components/blueprint/PainelOrcamento', () => ({
  default: ({ noEditor }: { noEditor?: { aplicar: (n: BudgetEntry[], s: string) => unknown } }) => {
    const [erro, setErro] = React.useState('');
    return (
      <div>
        <button
          type="button"
          onClick={() => {
            try {
              noEditor?.aplicar([NOVA], 'std-1');
              setErro('aplicou');
            } catch (e) {
              setErro((e as Error).message);
            }
          }}
        >
          aplicar-dublê
        </button>
        {erro && <p>{erro}</p>}
      </div>
    );
  },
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
    fechado,
  }: {
    onVoltar: () => void;
    onAbrirDePara: () => void;
    aplicar: (p: { por: BudgetEntry[]; tirar: string[] }, s: string) => { adicionadas: number; atualizadas: number; removidas: number };
    fechado: boolean;
  }) => {
    const [saida, setSaida] = React.useState('');
    return (
      <section aria-label="Levantamento da Planta">
        <p>{fechado ? 'tela-fechada' : 'tela-aberta'}</p>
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
        {saida && <p>{saida}</p>}
        <button type="button" onClick={onAbrirDePara}>
          De-para e envio
        </button>
        <button type="button" onClick={onVoltar}>
          Voltar ao orçamento
        </button>
      </section>
    );
  },
}));

import { usePlantaNoOrcamento } from '../../components/PlantaNoOrcamento';
import BudgetRibbon, { type BudgetRibbonProps } from '../../components/BudgetRibbon';
import { BudgetRow } from '../../components/BudgetRow';

const PLANTA = {
  study: { id: 'std-1', name: 'Planta Teste', organization_id: 'org-1', project_id: 'orc-1', status: 'PUBLICADO' },
  ultimoSnapshotId: 'snap-2',
  ultimaRevisao: 2,
};

const linha = (id: string, extra: Partial<BudgetEntry> = {}) =>
  ({ id, group: 'G', phase: 'F', subPhase: '', quantity: 1, ...extra }) as unknown as BudgetEntry;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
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

  it('sem planta: desligado, dizendo por quê e por onde vincular', async () => {
    carregarPlantaDoOrcamento.mockResolvedValue(null);
    render(<Editor budgetInicial={[]} settingsIniciais={SETTINGS} />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Planta' })).toHaveAttribute('title', expect.stringMatching(/Nenhuma planta .*Analisar › Quantidades › Orçamento/)),
    );
    expect(screen.getByRole('button', { name: 'Planta' })).toBeDisabled();
  });

  it('o drawer substitui só as linhas DIRETAS da planta: o de-para (por nível) e as medidas à mão ficam; caminho na EAP', async () => {
    const budget = [
      linha('manual'),
      linha('bp:std-1:camada:velha', { calculationMemory: { variables: { snapshot: 'snap-1' } } }),
      linha('bp:std-1:map-1:torre~comum', { calculationMemory: { variables: { snapshot: 'snap-2' } } }),
      linha('bp:std-1:med:forma-1'),
    ];
    render(<Editor budgetInicial={budget} settingsIniciais={SETTINGS} />);
    // A planta publicou a versão 2 e as linhas são da 1: o aviso aparece.
    expect(await screen.findByText('versão nova 2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    await userEvent.click(within(screen.getByRole('region', { name: 'Levantamento da Planta' })).getByRole('button', { name: 'De-para e envio' }));
    const drawer = await screen.findByRole('dialog', { name: /Planta → Orçamento/ });
    await userEvent.click(within(drawer).getByRole('button', { name: 'aplicar-dublê' }));

    const ids = within(screen.getByTestId('linhas')).getAllByRole('listitem').map((li) => li.textContent);
    expect(ids).toEqual(['manual', 'bp:std-1:map-1:torre~comum', 'bp:std-1:med:forma-1', 'bp:std-1:camada:p1:c1']);
    expect(screen.getByTestId('eap').textContent).toContain('["Planta Inteligente",["5 Alvenaria"]]');
    // As linhas agora são da versão publicada: o aviso some.
    expect(screen.queryByText(/versão nova/)).toBeNull();
  });

  it('primeiro envio: a planta é procurada de novo SEM desmontar o drawer (a prévia e o aviso ficam)', async () => {
    // Achado do roteiro de tela (13/12): a primeira linha da planta passa a citá-la, o hook procura a planta de novo
    // e, ao voltar a "procurando", o drawer sumia e voltava zerado — sem a prévia e sem o aviso do que foi aplicado.
    render(<Editor budgetInicial={[linha('manual')]} settingsIniciais={SETTINGS} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    await userEvent.click(screen.getByRole('button', { name: 'De-para e envio' }));
    const drawer = await screen.findByRole('dialog', { name: /Planta → Orçamento/ });
    await userEvent.click(within(drawer).getByRole('button', { name: 'aplicar-dublê' }));

    await waitFor(() => expect(carregarPlantaDoOrcamento).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    expect(within(screen.getByRole('dialog', { name: /Planta → Orçamento/ })).getByText('aplicou')).toBeInTheDocument();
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

  it('orçamento fechado: aplicar recusa com o motivo, nada muda', async () => {
    const budget = [linha('bp:std-1:velha')];
    render(<Editor budgetInicial={budget} settingsIniciais={{ ...SETTINGS, budgetStatus: 'Fechado' } as ProjectSettings} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Planta' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Planta' }));
    await userEvent.click(screen.getByRole('button', { name: 'De-para e envio' }));
    await userEvent.click(await screen.findByRole('button', { name: 'aplicar-dublê' }));
    expect(await screen.findByText(/fechado: reabra-o/)).toBeInTheDocument();
    expect(within(screen.getByTestId('linhas')).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['bp:std-1:velha']);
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
    render(<BudgetRibbon {...props({ disponivel: false, ajuda: 'Nenhuma planta aqui', onAbrir: vi.fn(), onAtualizar: vi.fn(), versaoNova: null })} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Orçamento' }));
    const botao = screen.getByRole('button', { name: 'Planta' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Nenhuma planta aqui');
    expect(screen.queryByText('Planta: versão nova')).toBeNull();
  });

  it('versão nova: aviso no topo com "Atualizar", que vai direto ao de-para e envio (não à tela do levantamento)', async () => {
    const onAbrir = vi.fn();
    const onAtualizar = vi.fn();
    render(<BudgetRibbon {...props({ disponivel: true, ajuda: 'ok', onAbrir, onAtualizar, versaoNova: 4 })} />);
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
