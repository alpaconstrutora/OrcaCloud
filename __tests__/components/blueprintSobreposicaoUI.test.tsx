// @vitest-environment jsdom
/**
 * SOBREPOSIÇÃO no editor — o controle que deixa a decisão reversível.
 *
 * O aviso da criação (`ModalSobreposicao`) pergunta uma vez, e chegar nele exige
 * clique no CANVAS, que é opaco em jsdom. O que dá para exercitar aqui é o outro
 * caminho, e ele é o que importa depois: abrir um estudo que JÁ tem um pilar
 * embutido, selecionar a peça pela lista de Componentes — que é DOM, não canvas
 * — e mudar quem cede.
 *
 * Isso cobre a promessa que a aba Quantitativos faz na linha de disputa
 * ("selecione uma das duas peças e escolha quem cede"). Aviso que aponta para
 * uma ação inexistente é pior do que aviso nenhum.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlueprintStudy } from '../../types/blueprint';
import { ConfirmProvider } from '../../components/ui/confirm';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// O painel de versões lê o cliente do provedor (`useQueryClient`) — como no app, que o monta no `index.tsx`.
const clienteDeConsulta = new QueryClient({ defaultOptions: { queries: { retry: false } } });

// ⚠️ TETO DE TEMPO MAIOR, e o motivo medido em 07/09/2026.
//
// Cada caso deste arquivo monta o BlueprintEditor INTEIRO. Isolado, o arquivo
// roda em 2,6 s para 6 casos (~430 ms cada) — folgado. Na suíte completa, com
// os workers disputando CPU, casos isolados passavam de 5 s e o vitest os
// derrubava com "Test timed out", sempre em arquivos diferentes a cada rodada.
//
// Não é lentidão de lógica nem regressão: é contenção. O teto de 5 s do padrão
// é apertado para um teste que monta um editor de plantas com canvas, e subi-lo
// AQUI (e não globalmente) mantém a trava curta em todo o resto da suíte.
vi.setConfig({ testTimeout: 30_000 });

const RAMO_LIMPO = {
  id: 'brc_1',
  study_id: 'std_1',
  organization_id: 'org_1',
  name: 'principal',
  parent_snapshot_id: null as string | null,
  base_revision: 0,
  draft_payload: null,
  draft_kernel_version: null,
  draft_hash: null,
  draft_saved_at: null,
  created_by: null,
  created_at: '',
  updated_at: '',
};

const loadBranchModel = vi.fn(async () => null as unknown);

vi.mock('../../services/blueprintService', () => ({
  loadBranchModel: (...a: unknown[]) => loadBranchModel(...(a as [])),
  getSnapshotIdentity: vi.fn(async () => null),
  getBranch: vi.fn(async () => RAMO_LIMPO),
  saveDraft: vi.fn(async () => 'hash'),
  publishSnapshot: vi.fn(async () => 'snap_1'),
  listSnapshots: vi.fn(async () => []),
  getQuantitySnapshot: vi.fn(async () => null),
  computeAndStoreQuantities: vi.fn(async () => null),
  listOrcamentosDaOrganizacao: vi.fn(async () => [{ id: 'prj_1', name: 'Residencial Alfa' }]),
  setStudyProject: vi.fn(async () => ({})),
}));

// As preferências da planta elétrica leem do banco (TanStack Query); aqui o desenho é o padrão.
vi.mock('../../hooks/usePreferenciasEletricas', async () => {
  const { EXIBICAO_ELETRICA_PADRAO } = await import('../../utils/preferencias/resolver');
  // Contrato COMPLETO do hook (um mock parcial deixou `linhasDaPrancha` indefinido e o PainelVersoes lançou).
  return {
    usePreferenciasEletricas: () => ({
      tela: EXIBICAO_ELETRICA_PADRAO,
      prancha: EXIBICAO_ELETRICA_PADRAO,
      linhasDaTela: [],
      linhasDaPrancha: [],
      carregando: false,
      erro: null,
      alterar: async () => {},
    }),
  };
});

// O que a planta EXIBE (Vista › Exibir) é preferência do usuário no banco: serviço de dublê, sem rede nem aviso.
vi.mock('../../services/preferenciasService', () => ({
  preferenciasService: {
    listarDoUsuario: vi.fn(async () => []),
    listarDaPrancha: vi.fn(async () => []),
    gravar: vi.fn(async () => {}),
    gravarVarios: vi.fn(async () => {}),
    apagarDoEstudo: vi.fn(async () => {}),
  },
}));

// Regras e tabelas da organização: sem dublê, iam ao banco de verdade e respondiam DEPOIS do fim do teste — o
// `setState` caía num jsdom já desmontado ("window is not defined") e o CI saía vermelho com todos os testes verdes.
vi.mock('../../services/blueprintRuleSetService', () => ({
  blueprintRuleSetService: { list: vi.fn(async () => []), save: vi.fn(async () => ({})) },
}));
vi.mock('../../services/blueprintTabelaService', () => ({
  blueprintTabelaService: { list: vi.fn(async () => []), create: vi.fn(async () => ({})), update: vi.fn(async () => ({})), remove: vi.fn(async () => {}) },
}));

vi.mock('../../services/blueprintKitService', () => ({
  listarKits: vi.fn(async () => []),
  salvarKit: vi.fn(),
  apagarKit: vi.fn(),
}));
// F1 (13/12/2026): destino do orçamento pelo Empreendimento. Aqui, planta solta.
vi.mock('../../services/blueprintDestinoDoOrcamento', () => ({
  carregarDestinoDaPlanta: vi.fn(async () => ({ situacao: 'SEM_EMPREENDIMENTO', empreendimento: null, obra: null, orcamentos: [], orcamento: null, legadoObra: false })),
}));

vi.mock('../../services/blueprintBudgetService', () => ({
  listMappings: vi.fn(async () => []),
  saveMapping: vi.fn(async () => ({})),
  deleteMapping: vi.fn(async () => {}),
  preverLancamentos: vi.fn(async () => null),
  referenciaDoOrcamento: vi.fn(async () => ({})),
  linhasQueSaemComVinculo: vi.fn(async () => []),
  eapDoOrcamento: vi.fn(async () => []),
  sugerirDePara: vi.fn(async () => ({ sugestoes: [], puladas: [], wbs: [] })),
  confirmarSugestoes: vi.fn(async () => 0),
  aplicarNoProjeto: vi.fn(async () => ({ removidas: 0, adicionadas: 0, total: 0 })),
}));

const NIVEL = { id: 'lvl_1', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 };

/**
 * O caso do relato: parede de 4 m e um pilar 20×40 embutido no eixo dela.
 * O pedaço disputado é 0,084 m³ — ver `blueprintSobreposicao.test.ts`.
 */
function comPilarEmbutido() {
  return {
    levels: [NIVEL],
    walls: [
      {
        id: 'wal_0001',
        levelId: NIVEL.id,
        a: { x: 0, y: 0 },
        b: { x: 4000, y: 0 },
        thicknessMm: 150,
        heightMm: 2800,
      },
    ],
    openings: [],
    boundaries: [],
    structures: [
      {
        id: 'str_0001',
        levelId: NIVEL.id,
        kind: 'PILAR' as const,
        pontos: [{ x: 2000, y: 0 }],
        larguraMm: 200,
        profundidadeMm: 400,
        alturaMm: 2800,
        baseMm: 0,
        circular: false,
        rotacaoDeg: 0,
        rotulo: null,
      },
    ],
    labels: [],
    spaces: [],
    areaEscrituraMm2: null,
    seq: { wal: 1, lvl: 1, str: 1 },
  };
}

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

beforeEach(() => {
  localStorage.clear();
  loadBranchModel.mockResolvedValue(comPilarEmbutido());
  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (Element.prototype as any).scrollIntoView = vi.fn();
});

async function montar() {
  const { default: BlueprintEditor } = await import('../../components/blueprint/BlueprintEditor');
  render(
    <QueryClientProvider client={clienteDeConsulta}>
    <ConfirmProvider>
      <BlueprintEditor study={study} branchId="brc_1" onBack={() => {}} />
    </ConfirmProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument());
  // O modelo chega por promessa: espera o primeiro grupo existir antes de abrir.
  await waitFor(() => expect(document.querySelector('button[aria-controls^="componentes-"]')).toBeTruthy());
  expandirGrupos();
}

/**
 * 17/09/2026: os grupos da lista de Componentes nascem RECOLHIDOS ("por padrão
 * deve ser recolhidos"); estes testes selecionam pela lista, então abrem tudo.
 */
function expandirGrupos() {
  for (let i = 0; i < 5; i++) {
    const fechados = [...document.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"][aria-controls^="componentes-"]')];
    if (fechados.length === 0) break;
    for (const b of fechados) fireEvent.click(b);
  }
}

describe('BlueprintEditor · sobreposição entre componentes', () => {
  it('o controle de quem cede aparece na peça que atravessa outra', async () => {
    const usuario = userEvent.setup();
    await montar();

    // Seleciona o pilar pela LISTA — o canvas não responde em jsdom.
    await usuario.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));

    const caixa = await screen.findByRole('checkbox', { name: /Cede o volume sobreposto/ });
    expect(caixa).not.toBeChecked();
    // O número tem de estar na tela: é ele que sustenta a decisão.
    expect(screen.getByText(/0,084 m³/)).toBeTruthy();
    expect(screen.getByText(/duas vezes/)).toBeTruthy();
  });

  it('marcar o controle passa a dizer que o volume saiu daqui', async () => {
    const usuario = userEvent.setup();
    await montar();

    await usuario.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    await usuario.click(await screen.findByRole('checkbox', { name: /Cede o volume sobreposto/ }));

    await waitFor(() =>
      expect(screen.getByText(/saem daqui e ficam só na outra peça/)).toBeTruthy(),
    );
    expect(
      screen.getByRole('checkbox', { name: /Cede o volume sobreposto/ }),
    ).toBeChecked();
  });

  it('peça JÁ EXISTENTE oferece o corte, e ele NÃO destrói a parede', async () => {
    const usuario = userEvent.setup();
    await montar();

    await usuario.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));

    // ⚠️ O BOTÃO PRECISA EXISTIR PARA PEÇA ANTIGA. O aviso da criação só aparece
    // uma vez; sem esta ação, a planta já desenhada não tinha como ser cortada —
    // foi o que fez o usuário relatar a mesma sobreposição três vezes.
    await usuario.click(await screen.findByRole('button', { name: /Cortar a parede/ }));

    // ⚠️ E O CORTE NÃO PARTE A PAREDE. Ele grava a RELAÇÃO "esta parede é
    // interrompida por este pilar", que é recalculada a cada leitura. Partir de
    // verdade foi o que produziu vão órfão quando o pilar era reposicionado com
    // o snap — o defeito que o usuário fotografou em 01/09/2026.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Parede 2/ })).toBeNull(),
    );
    expect(screen.getByRole('button', { name: /^Parede 1/ })).toBeTruthy();

    // A prova de que a decisão foi gravada: a parede passa a dizer que cede.
    await usuario.click(screen.getByRole('button', { name: /^Parede 1/ }));
    await waitFor(() =>
      expect(
        screen.getByRole('checkbox', { name: /Cede o volume sobreposto/ }),
      ).toBeChecked(),
    );
  });

  it('BOTÃO MORTO: peça cuja parede JÁ cede não oferece cortar', async () => {
    const usuario = userEvent.setup();
    // Mesma cena, mas a parede já marcada — é o estado do estudo do usuário,
    // que vinha da versão anterior do recurso.
    const base = comPilarEmbutido();
    loadBranchModel.mockResolvedValue({
      ...base,
      walls: [{ ...base.walls[0], cedeSobreposicao: true }],
    });
    await montar();

    await usuario.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));

    // ⚠️ O botão NÃO pode aparecer: clicar mandaria um comando que não muda
    // nada, e foi assim que o usuário o encontrou — "botao cortar paredes nao
    // esta funcionando". Ele estava lá, e não tinha o que fazer.
    expect(screen.queryByRole('button', { name: /Cortar a parede/ })).toBeNull();
    // No lugar dele, o ESTADO: a peça já interrompe a parede.
    expect(await screen.findByText(/já interrompe/)).toBeTruthy();
  });

  it('depois de cortar, o botão some — é a prova de que funcionou', async () => {
    const usuario = userEvent.setup();
    await montar();

    await usuario.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    await usuario.click(await screen.findByRole('button', { name: /Cortar a parede/ }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Cortar a parede/ })).toBeNull(),
    );
    expect(screen.getByText(/já interrompe/)).toBeTruthy();
  });

  it('a parede sem sobreposição NÃO ganha o controle', async () => {
    const usuario = userEvent.setup();
    loadBranchModel.mockResolvedValue({
      ...comPilarEmbutido(),
      // Mesma parede, sem pilar nenhum.
      structures: [],
    });
    await montar();

    await usuario.click(await screen.findByRole('button', { name: /^Parede 1/ }));

    // Interruptor em toda parede seria ruído — e ruído que não faz nada, porque
    // sem disputa não há volume a ceder.
    expect(screen.queryByRole('checkbox', { name: /Cede o volume sobreposto/ })).toBeNull();
  });
});
